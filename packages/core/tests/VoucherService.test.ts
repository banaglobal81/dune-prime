import { beforeEach, describe, expect, it } from "vitest";

import { MemoryVoucherRepository } from "../src/adapters/memory-vouchers";
import { StripeGateway, StripeRefunds } from "../src/adapters/stripe";
import type { User } from "../src/domain/user";
import {
  addMonths,
  balanceOf,
  newSerial,
  voucherState,
  productSchema,
  type ProductInput,
} from "../src/domain/voucher";
import {
  BadSignatureError,
  RefundRefusedError,
  type PaymentEvent,
  type PaymentGateway,
} from "../src/ports";
import { VoucherService } from "../src/services/VoucherService";
import { silentLogger } from "../src/testing/fakes";

const BUYER = { id: "u1", email: "guest@example.com", name: "Guest", role: "member" } as User;
const INPUT: ProductInput = {
  value: 500_000,
  validMonths: 12,
  published: true,
  texts: { en: { name: "Card", description: "", terms: "Terms" } },
};
const urls = () => ({ successUrl: "https://x.test/ok", cancelUrl: "https://x.test/no" });

/** The webhook body is the event itself; the signature must be "good". */
class FakeGateway implements PaymentGateway {
  orderId = "";
  payment: Extract<PaymentEvent, { type: "paid" }> | null = null;
  expiresAt?: Date;
  fail = false;
  async createCheckout(input: { orderId: string; expiresAt: Date }) {
    if (this.fail) throw new Error("provider down");
    this.orderId = input.orderId;
    this.expiresAt = input.expiresAt;
    return { id: "cs_1", url: "https://pay.test/cs_1" };
  }
  async expireCheckout() {}
  async findPayment() {
    return this.payment;
  }
  readEvent(body: string, signature: string) {
    if (signature !== "good") throw new BadSignatureError("bad");
    return JSON.parse(body) as PaymentEvent;
  }
}

let gateway: FakeGateway;
let service: VoucherService;
let clock: Date;

beforeEach(() => {
  clock = new Date("2026-12-08T22:00:00Z"); // 9 December in Dubai
  gateway = new FakeGateway();
  const repository = new MemoryVoucherRepository(async () => BUYER);
  service = new VoucherService(repository, silentLogger, gateway, () => clock);
});

async function order(): Promise<string> {
  await service.saveProduct(INPUT);
  const [product] = await service.products();
  const request = { productId: product!.id, version: product!.updatedAt, locale: "en" as const };
  const result = await service.checkout(BUYER, request, urls);
  expect(result).toEqual({ url: "https://pay.test/cs_1" });
  return gateway.orderId;
}

const paid = (orderId: string, amount = INPUT.value): PaymentEvent => ({
  type: "paid",
  orderId,
  paymentIntentId: "pi_1",
  amount,
  currency: "usd",
});
const receive = (event: PaymentEvent) => service.receive(JSON.stringify(event), "good");
const mine = async () => (await service.myVouchers(BUYER.id))[0]!;

async function bought(): Promise<string> {
  const id = await order();
  await receive(paid(id));
  return id;
}

const balance = async () => balanceOf(await mine(), clock);
const record = (orderId: string, amount: number) =>
  service.addStay({ orderId, checkIn: "2027-02-01", nights: 1, note: "", amount });
const ask = (orderId: string, nights: number, checkIn = "2027-01-10") =>
  service.requestStay(BUYER.id, { orderId, checkIn, nights, note: "" });

describe("buying", () => {
  it("issues a voucher once, only when the signed payment arrives", async () => {
    const id = await order();
    expect(await service.myVouchers(BUYER.id)).toEqual([]);
    await expect(service.receive(JSON.stringify(paid(id)), "forged")).rejects.toThrow(
      BadSignatureError,
    );
    expect(await receive(paid(id))).toMatchObject({
      id,
      validUntil: "2027-12-09",
      serial: expect.stringMatching(/^DP(-[2-9A-HJKMNP-Z]{4}){3}$/),
    });
    expect(await receive(paid(id))).toBeNull();
    expect(await service.myVouchers(BUYER.id)).toHaveLength(1);
  });

  it("draws serial numbers from the whole unambiguous alphabet", () => {
    expect(newSerial(() => 0)).toBe("DP-2222-2222-2222");
    expect(newSerial((max) => max - 1)).toBe("DP-ZZZZ-ZZZZ-ZZZZ");
  });

  it("issues nothing when the amount differs from the order", async () => {
    const id = await order();
    expect(await receive(paid(id, 1))).toBeNull();
    expect(await service.myVouchers(BUYER.id)).toEqual([]);
  });

  it("refuses a product that changed or was withdrawn after the buyer saw it", async () => {
    await service.saveProduct(INPUT);
    const [product] = await service.products();
    clock = new Date(clock.getTime() + 1000);
    await service.saveProduct({ ...INPUT, value: 100_000 }, product!.id);
    const request = { productId: product!.id, version: product!.updatedAt, locale: "en" as const };
    expect(await service.checkout(BUYER, request, urls)).toBe("changed");
  });

  it("lets only the buyer confirm a payment whose message has not arrived", async () => {
    const id = await order();
    gateway.payment = paid(id) as Extract<PaymentEvent, { type: "paid" }>;
    expect(await service.confirm("someone-else", id)).toBeNull();
    expect(await service.confirm(BUYER.id, id)).toMatchObject({ id });
  });
});

describe("daily limit", () => {
  const minutes = (n: number) => (clock = new Date(clock.getTime() + n * 60_000));
  /** Another product each time, so that no open payment page is shown again. */
  async function attempt() {
    minutes(1);
    await service.saveProduct(INPUT);
    const product = (await service.products()).at(-1)!;
    const request = { productId: product.id, version: product.updatedAt, locale: "en" as const };
    return service.checkout(BUYER, request, urls);
  }
  const opened = { url: "https://pay.test/cs_1" };

  it("counts open payment pages until they close, and paid cards all day", async () => {
    clock = new Date("2026-12-08T10:00:00Z");
    expect(await attempt()).toEqual(opened);
    expect(gateway.expiresAt).toEqual(new Date(clock.getTime() + 31 * 60_000));
    const first = gateway.orderId;
    expect(await attempt()).toEqual(opened);
    expect(await attempt()).toBe("limit");
    await receive(paid(first));
    expect(await attempt()).toBe("limit");
    // The unpaid page has closed; the paid card still counts.
    minutes(40);
    expect(await attempt()).toEqual(opened);
    await receive({ ...paid(gateway.orderId), paymentIntentId: "pi_2" } as PaymentEvent);
    expect(await attempt()).toBe("limit");
    clock = new Date("2026-12-08T20:00:00Z"); // the next day in Dubai
    expect(await attempt()).toEqual(opened);
  });

  it("still counts a page opened before midnight", async () => {
    clock = new Date("2026-12-08T19:45:00Z"); // 23:45 in Dubai
    await attempt();
    await attempt();
    minutes(20);
    expect(await attempt()).toBe("limit");
  });

  it("shows an open page again instead of opening another", async () => {
    const id = await order();
    const [product] = await service.products();
    const request = { productId: product!.id, version: product!.updatedAt, locale: "en" as const };
    gateway.orderId = "";
    expect(await service.checkout(BUYER, request, urls)).toEqual(opened);
    expect(gateway.orderId).toBe("");
    await receive(paid(id));
    expect(await service.checkout(BUYER, request, urls)).toEqual(opened);
    expect(gateway.orderId).not.toBe("");
  });

  it("does not count a page the provider never opened", async () => {
    gateway.fail = true;
    await expect(attempt()).rejects.toThrow("provider down");
    await expect(attempt()).rejects.toThrow("provider down");
    gateway.fail = false;
    expect(await attempt()).toEqual(opened);
  });
});

describe("products", () => {
  it("takes any whole-dollar value within the bounds", () => {
    const value = (typed: string) => productSchema.safeParse({ ...INPUT, value: typed });
    expect(value("100").data?.value).toBe(10_000);
    expect(value("750").data?.value).toBe(75_000);
    expect(value("100000").data?.value).toBe(10_000_000);
    for (const bad of ["", "99", "100001", "500.5", "-500", "abc"]) {
      expect(value(bad).success).toBe(false);
    }
  });

  it("deletes a product, leaving the cards sold from it usable", async () => {
    const id = await bought();
    const [product] = await service.products();
    expect(await service.deleteProduct(product!.id)).toBe(true);
    expect(await service.products()).toEqual([]);
    expect(await service.deleteProduct(product!.id)).toBe(false);
    expect(await service.saveProduct(INPUT, product!.id)).toBe(false);
    const request = { productId: product!.id, version: product!.updatedAt, locale: "en" as const };
    expect(await service.checkout(BUYER, request, urls)).toBe("changed");
    expect(await ask(id, 1)).toBe(true);
    expect(await balance()).toBe(INPUT.value);
  });
});

describe("balance", () => {
  it("never lets deductions exceed the card", async () => {
    const id = await bought();
    // Requests cost nothing until confirmed, and nights are not limited by the card.
    expect(await ask(id, 20)).toBe(true);
    const request = (await mine()).stays[0]!;
    expect(await record(id, 400_000)).toBe(true);
    expect(await record(id, 100_001)).toBe(false);
    expect(await service.decideStay(request.id, "confirmed", 100_001)).toBe(false);
    expect(await service.decideStay(request.id, "confirmed")).toBe(false);
    expect(await service.decideStay(request.id, "confirmed", 100_000)).toBe(true);
    expect(await balance()).toBe(0);
    expect(voucherState(await mine(), "2027-01-01", clock)).toBe("used");
    expect(await ask(id, 1)).toBe(false);
  });

  it("deducts on confirmation and gives back on cancellation", async () => {
    const id = await bought();
    await ask(id, 3);
    const stay = (await mine()).stays[0]!;
    expect(await service.decideStay(stay.id, "confirmed", 120_000)).toBe(true);
    expect(await balance()).toBe(380_000);
    expect(await service.withdrawStay(BUYER.id, id, stay.id)).toBe(false);
    expect(await service.decideStay(stay.id, "cancelled")).toBe(true);
    expect(await balance()).toBe(500_000);
  });

  it("takes refunds off the balance, never below zero", async () => {
    const id = await bought();
    await record(id, 300_000);
    await receive({ type: "refunded", paymentIntentId: "pi_1", total: 100_000 });
    expect(await balance()).toBe(100_000);
    // Made at the provider, beyond what was unused.
    await receive({ type: "refunded", paymentIntentId: "pi_1", total: 400_000 });
    expect(await balance()).toBe(0);
  });

  it("holds an amount being refunded until the hold runs out", async () => {
    const id = await bought();
    await record(id, 100_000);
    expect(await service.holdRefund(id, 0, 400_001)).toBe(false);
    expect(await service.holdRefund(id, 0, 400_000)).toBe(true);
    expect(await record(id, 1)).toBe(false);
    clock = new Date(clock.getTime() + 11 * 60_000);
    expect(await record(id, 1)).toBe(true);
  });

  it("takes requests only from the owner, from today to the last valid night", async () => {
    const id = await bought();
    expect(await ask(id, 1, "2026-12-08")).toBe(false);
    expect(await ask(id, 2, "2027-12-09")).toBe(false);
    expect(await ask(id, 2, "9999-12-31")).toBe(false);
    expect(await ask(id, 1, "2027-12-09")).toBe(true);
    expect(
      await service.requestStay("other", {
        orderId: id,
        checkIn: "2027-01-01",
        nights: 1,
        note: "",
      }),
    ).toBe(false);
  });

  it("holds a refunded or disputed voucher", async () => {
    const id = await bought();
    await receive({ type: "disputed", paymentIntentId: "pi_1", open: true });
    expect(await ask(id, 1)).toBe(false);
    await receive({ type: "disputed", paymentIntentId: "pi_1", open: false });
    expect(await ask(id, 1)).toBe(true);
    await receive({ type: "refunded", paymentIntentId: "pi_1", total: INPUT.value });
    expect(await ask(id, 1)).toBe(false);
  });

  it("keeps a refund that arrives before the payment message", async () => {
    const id = await order();
    await receive({ type: "refunded", orderId: id, paymentIntentId: "pi_1", total: INPUT.value });
    await receive(paid(id));
    expect(await ask(id, 1)).toBe(false);
  });
});

describe("Stripe webhook", () => {
  const stripe = new StripeGateway({ secretKey: "sk_test_x", webhookSecret: "whsec_test" });

  it("reads a signed payment and rejects a wrong signature", async () => {
    const body = JSON.stringify({
      type: "checkout.session.completed",
      data: {
        object: {
          payment_status: "paid",
          payment_intent: "pi_1",
          metadata: { order_id: "o1" },
          amount_total: 500_000,
          currency: "usd",
        },
      },
    });
    const { default: Stripe } = await import("stripe");
    const signature = Stripe.webhooks.generateTestHeaderString({
      payload: body,
      secret: "whsec_test",
    });
    expect(stripe.readEvent(body, signature)).toEqual(paid("o1"));
    expect(() => stripe.readEvent(`${body} `, signature)).toThrow(BadSignatureError);
  });
});

describe("Stripe refunds", () => {
  it("tells a refusal from an answer that never came", async () => {
    const { default: Stripe } = await import("stripe");
    const refund = (error: Error) => {
      const client = { refunds: { create: () => Promise.reject(error) } };
      const refunds = new StripeRefunds("sk_test_x", client as never);
      return refunds.refund({ paymentIntentId: "pi_1", orderId: "o1", amount: 1, key: "k" });
    };
    const refused = new Stripe.errors.StripeInvalidRequestError({
      type: "invalid_request_error",
      message: "Insufficient balance",
    });
    await expect(refund(refused)).rejects.toThrow(RefundRefusedError);
    const lost = new Stripe.errors.StripeConnectionError({
      type: "api_error",
      message: "No answer",
    });
    await expect(refund(lost)).rejects.toBe(lost);
  });
});

describe("validity", () => {
  it("ends on the last day of a shorter month", () => {
    expect(addMonths("2026-12-31", 2)).toBe("2027-02-28");
  });
});

describe("partner redemption", () => {
  const minutes = (n: number) => (clock = new Date(clock.getTime() + n * 60_000));

  async function started() {
    const { serial } = await mine();
    const result = await service.startRedemption("Partner", serial!);
    if (typeof result === "string") throw new Error(result);
    return result;
  }
  const confirm = (id: string, code: string, partner = "Partner") =>
    service.confirmRedemption(partner, id, code, "order-1");
  const wrong = (code: string) => (code === "000000" ? "000001" : "000000");

  it("moves the whole balance once, cancels waiting requests and ends refunds", async () => {
    const orderId = await bought();
    await record(orderId, 100_000);
    await service.requestStay(BUYER.id, { orderId, checkIn: "2027-01-10", nights: 1, note: "" });
    const first = await started();
    expect(first.amount).toBe(400_000);
    expect(first.code).toMatch(/^\d{6}$/);

    const result = await confirm(first.id, first.code);
    expect(result).toMatchObject({ amount: 400_000, reference: "order-1" });
    // Repeating it answers the same and moves nothing.
    minutes(60);
    expect(await confirm(first.id, first.code)).toEqual(result);
    expect(await confirm(first.id, wrong(first.code))).toBe("wrong_code");

    const card = await mine();
    expect(card.externalAmount).toBe(400_000);
    expect(card.redemptions).toMatchObject([{ id: first.id, partner: "Partner" }]);
    expect(card.stays.map((s) => s.status).sort()).toEqual(["cancelled", "confirmed"]);
    expect(await balance()).toBe(0);
    expect(voucherState(card, service.today(), clock)).toBe("used");
    expect(await service.claimPolicyRefund(orderId, service.today())).toBe(false);
    expect(await service.holdRefund(orderId, 0, 1)).toBe(false);
    expect(await service.policyBlocks(card, 0, service.today())).toContain("external");
    expect(await service.startRedemption("Partner", card.serial!)).toBe("unavailable");

    // A cancelled stay returns its amount, which can be redeemed again but never refunded.
    const stay = card.stays.find((s) => s.status === "confirmed")!;
    await service.decideStay(stay.id, "cancelled");
    expect(await service.holdRefund(orderId, 0, 1)).toBe(false);
    const again = await started();
    expect(await confirm(again.id, again.code)).toMatchObject({ amount: 100_000 });
    expect((await mine()).externalAmount).toBe(500_000);
  });

  it("allows five attempts, and a newer or older code ends the one before", async () => {
    await bought();
    const first = await started();
    for (let i = 0; i < 5; i += 1) {
      expect(await confirm(first.id, wrong(first.code))).toBe("wrong_code");
    }
    expect(await confirm(first.id, first.code)).toBe("too_many");

    const second = await started();
    expect(await confirm(first.id, first.code)).toBe("expired");
    expect(await confirm(second.id, second.code, "Other")).toBe("not_found");
    expect(await service.findRedemption("Other", second.id)).toBeNull();
    expect(await service.findRedemption("Partner", second.id)).toMatchObject({ status: "pending" });
    minutes(10);
    expect(await confirm(second.id, second.code)).toBe("expired");
    expect(await service.findRedemption("Partner", second.id)).toMatchObject({ status: "expired" });
    expect((await mine()).externalAmount).toBe(0);
  });

  it("accepts five starts an hour per card, under any partner", async () => {
    await bought();
    const { serial } = await mine();
    for (let i = 0; i < 5; i += 1) await started();
    const typed = serial!.toLowerCase().replaceAll("-", " ");
    expect(await service.startRedemption("Other", typed)).toBe("too_many");
    minutes(60);
    expect(await service.startRedemption("Other", typed)).toHaveProperty("code");
  });

  it("accepts ten starts a day per card", async () => {
    await bought();
    const { serial } = await mine();
    for (let i = 0; i < 5; i += 1) await started();
    minutes(60);
    for (let i = 0; i < 5; i += 1) await started();
    minutes(60);
    expect(await service.startRedemption("Partner", serial!)).toBe("too_many");
    minutes(23 * 60);
    expect(await service.startRedemption("Partner", serial!)).toHaveProperty("code");
  });

  it("refuses unknown, disputed, refunded, closed and expired cards", async () => {
    const orderId = await bought();
    const { serial } = await mine();
    const start = () => service.startRedemption("Partner", serial!);
    expect(await service.startRedemption("Partner", "DP-2222-2222-2222")).toBe("not_found");
    expect(await service.startRedemption("Partner", "nonsense")).toBe("not_found");

    const pending = await started();
    await receive({ type: "disputed", paymentIntentId: "pi_1", open: true });
    expect(await start()).toBe("unavailable");
    expect(await confirm(pending.id, pending.code)).toBe("unavailable");
    await receive({ type: "disputed", paymentIntentId: "pi_1", open: false });

    await service.claimPolicyRefund(orderId, service.today());
    expect(await start()).toBe("unavailable");
    await service.releasePolicyRefund(orderId);

    // Even a part being refunded keeps the whole card from a partner.
    await service.holdRefund(orderId, 0, 1);
    expect(await start()).toBe("unavailable");
    await service.releaseRefundHold(orderId);

    clock = new Date("2028-01-01T00:00:00Z");
    expect(await start()).toBe("unavailable");
    clock = new Date("2026-12-09T00:00:00Z");
    await receive({ type: "refunded", paymentIntentId: "pi_1", total: 500_000 });
    expect(await start()).toBe("unavailable");
  });
});
