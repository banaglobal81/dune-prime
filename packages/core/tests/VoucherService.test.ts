import { beforeEach, describe, expect, it } from "vitest";

import { MemoryVoucherRepository } from "../src/adapters/memory-vouchers";
import { StripeGateway } from "../src/adapters/stripe";
import type { User } from "../src/domain/user";
import { addMonths, remainingNights, type ProductInput } from "../src/domain/voucher";
import { BadSignatureError, type PaymentEvent, type PaymentGateway } from "../src/ports";
import { VoucherService } from "../src/services/VoucherService";
import { silentLogger } from "../src/testing/fakes";

const BUYER = { id: "u1", email: "guest@example.com", name: "Guest", role: "member" } as User;
const INPUT: ProductInput = {
  nights: 10,
  price: 500_000,
  validMonths: 12,
  published: true,
  texts: { en: { name: "10 nights", description: "", terms: "Terms" } },
};
const urls = () => ({ successUrl: "https://x.test/ok", cancelUrl: "https://x.test/no" });

/** The webhook body is the event itself; the signature must be "good". */
class FakeGateway implements PaymentGateway {
  orderId = "";
  payment: Extract<PaymentEvent, { type: "paid" }> | null = null;
  async createCheckout(input: { orderId: string }) {
    this.orderId = input.orderId;
    return { id: "cs_1", url: "https://pay.test/cs_1" };
  }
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

const paid = (orderId: string, amount = INPUT.price): PaymentEvent => ({
  type: "paid",
  orderId,
  paymentIntentId: "pi_1",
  amount,
  currency: "aed",
});
const receive = (event: PaymentEvent) => service.receive(JSON.stringify(event), "good");
const mine = async () => (await service.myVouchers(BUYER.id))[0]!;

async function bought(): Promise<string> {
  const id = await order();
  await receive(paid(id));
  return id;
}

const ask = (orderId: string, nights: number, checkIn = "2027-01-10") =>
  service.requestStay(BUYER.id, { orderId, checkIn, nights, note: "" });

describe("buying", () => {
  it("issues a voucher once, only when the signed payment arrives", async () => {
    const id = await order();
    expect(await service.myVouchers(BUYER.id)).toEqual([]);
    await expect(service.receive(JSON.stringify(paid(id)), "forged")).rejects.toThrow(
      BadSignatureError,
    );
    expect(await receive(paid(id))).toMatchObject({ id, validUntil: "2027-12-09" });
    expect(await receive(paid(id))).toBeNull();
    expect(await service.myVouchers(BUYER.id)).toHaveLength(1);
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
    await service.saveProduct({ ...INPUT, price: 600_000 }, product!.id);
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

describe("nights", () => {
  it("never lets requests and confirmations exceed what was bought", async () => {
    const id = await bought();
    expect(await ask(id, 7)).toBe(true);
    expect(await ask(id, 4)).toBe(false); // 7 waiting + 4 > 10
    const request = (await mine()).stays[0]!;
    // The team records a stay arranged by phone, leaving too little for the request.
    expect(await service.addStay({ orderId: id, checkIn: "2027-02-01", nights: 5, note: "" })).toBe(
      true,
    );
    expect(await service.decideStay(request.id, "confirmed")).toBe(false);
    expect(remainingNights(await mine())).toBe(5);
  });

  it("deducts on confirmation and gives back on cancellation", async () => {
    const id = await bought();
    await ask(id, 3);
    const stay = (await mine()).stays[0]!;
    expect(await service.decideStay(stay.id, "confirmed")).toBe(true);
    expect(remainingNights(await mine())).toBe(7);
    expect(await service.withdrawStay(BUYER.id, id, stay.id)).toBe(false);
    expect(await service.decideStay(stay.id, "cancelled")).toBe(true);
    expect(remainingNights(await mine())).toBe(10);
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
    await receive({ type: "refunded", paymentIntentId: "pi_1", total: INPUT.price });
    expect(await ask(id, 1)).toBe(false);
  });

  it("keeps a refund that arrives before the payment message", async () => {
    const id = await order();
    await receive({ type: "refunded", orderId: id, paymentIntentId: "pi_1", total: INPUT.price });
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
          currency: "aed",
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

describe("validity", () => {
  it("ends on the last day of a shorter month", () => {
    expect(addMonths("2026-12-31", 2)).toBe("2027-02-28");
  });
});
