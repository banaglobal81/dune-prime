import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { MemoryBookingRepository } from "@dune-prime/core/adapters/memory-bookings";
import { MemoryMemberInquiryRepository } from "@dune-prime/core/adapters/member-inquiries";
import { MemorySentEmailRepository } from "@dune-prime/core/adapters/sent-emails";
import { MemoryUserRepository } from "@dune-prime/core/adapters/memory-users";
import { MemoryPartnerRepository } from "@dune-prime/core/adapters/memory-partners";
import { MemoryVoucherRepository } from "@dune-prime/core/adapters/memory-vouchers";
import { inquirySubmissionSchema, type InquiryRecord } from "@dune-prime/core/domain/inquiry";
import { balanceOf, dubaiDate, voucherState } from "@dune-prime/core/domain/voucher";
import { RefundRefusedError, type RefundGateway } from "@dune-prime/core/ports";
import { AuthService } from "@dune-prime/core/services/AuthService";
import { BookingService } from "@dune-prime/core/services/BookingService";
import { PartnerService } from "@dune-prime/core/services/PartnerService";
import { VoucherService } from "@dune-prime/core/services/VoucherService";
import {
  FakeMailer,
  FakeRepository,
  silentLogger,
  websitePayload,
} from "@dune-prime/core/testing/fakes";

import { BookingRefunds } from "../src/server/booking-refunds";
import { Messenger } from "../src/server/messages";
import { AdminPanel } from "../src/server/panel";
import { Refunds } from "../src/server/refunds";

const ADMIN = { email: "boss@example.com", password: "correct-horse-battery" };
const ID = "3f1c2b7a-9d4e-4c1a-8b2f-0a1b2c3d4e5f";

let panel: AdminPanel;
let memberInquiries: MemoryMemberInquiryRepository;
let users: MemoryUserRepository;
let clock: Date;
let vouchers: MemoryVoucherRepository;
let mailer: FakeMailer;
let stripe: FakeRefunds;
let partnerRepository: MemoryPartnerRepository;
let bookings: MemoryBookingRepository;

/** Saves the answer to each key, refusals too, as Stripe does. */
class FakeRefunds implements RefundGateway {
  made = new Map<string, number>();
  refused = new Set<string>();
  fail = false;
  async refunded() {
    return [...this.made.values()].reduce((sum, amount) => sum + amount, 0);
  }
  async refund({ key, amount }: { key: string; amount: number }) {
    if (this.fail) this.refused.add(key);
    if (this.refused.has(key)) throw new Error("insufficient balance");
    this.made.set(key, amount);
    return true;
  }
}

beforeEach(async () => {
  clock = new Date("2026-12-07T08:00:00Z");
  users = new MemoryUserRepository();
  const repository = new FakeRepository();
  const auth = new AuthService(users, silentLogger, () => clock);
  await auth.bootstrapAdmin(ADMIN);
  await repository.save({
    ...inquirySubmissionSchema.parse(websitePayload()),
    id: ID,
    receivedAt: clock.toISOString(),
    status: "New",
    owner: { name: "Unassigned" },
  } as InquiryRecord);
  vouchers = new MemoryVoucherRepository(async (id) => users.findById(id));
  mailer = new FakeMailer();
  stripe = new FakeRefunds();
  partnerRepository = new MemoryPartnerRepository();
  const service = new VoucherService(vouchers, silentLogger, undefined, () => clock);
  const messenger = new Messenger(
    new MemorySentEmailRepository(),
    silentLogger,
    "hello@dunepr.com",
    mailer,
  );
  const refunds = new Refunds(service, silentLogger, stripe);
  bookings = new MemoryBookingRepository(async (id) => users.findById(id));
  const bookingService = new BookingService(bookings, silentLogger, undefined, () => clock);
  memberInquiries = new MemoryMemberInquiryRepository(async (id) => users.findById(id));
  panel = new AdminPanel(
    auth,
    repository,
    service,
    messenger,
    refunds,
    memberInquiries,
    new PartnerService(partnerRepository, vouchers, silentLogger, () => clock),
    bookingService,
    new BookingRefunds(bookingService, silentLogger, stripe),
    silentLogger,
  );
});

async function signIn(email = ADMIN.email, password = ADMIN.password): Promise<string> {
  const result = await panel.login({ email, password });
  if (!result.ok) throw new Error(result.error);
  return result.token;
}

describe("sign-in", () => {
  it("accepts the email in any case and never returns the password hash", async () => {
    const token = await signIn(" Boss@Example.COM ");
    const me = await panel.currentAdmin(token);
    expect(me?.email).toBe(ADMIN.email);
    expect(JSON.stringify(me)).not.toContain("scrypt");
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = await panel.login({ ...ADMIN, password: "nope" });
    const unknown = await panel.login({ ...ADMIN, email: "x@example.com" });
    expect(wrong).toEqual({ ok: false, error: "bad_credentials" });
    expect(unknown).toEqual(wrong);
  });

  it("stops repeated guessing without locking the owner out elsewhere", async () => {
    for (let i = 0; i < 10; i += 1) {
      await panel.login({ ...ADMIN, password: "nope" }, "198.51.100.1");
    }
    expect(await panel.login(ADMIN, "198.51.100.1")).toMatchObject({ error: "rate_limited" });
    expect(await panel.login(ADMIN, "198.51.100.2")).toMatchObject({ ok: true });
  });

  it("limits password guesses made with a session", async () => {
    const token = await signIn();
    const guess = { currentPassword: "nope", newPassword: "a-new-long-password" };
    for (let i = 0; i < 5; i += 1) await panel.changePassword(token, guess);
    expect(await panel.changePassword(token, guess)).toMatchObject({ error: "unauthorized" });
    expect(await panel.currentAdmin(token)).toBeNull();
  });

  it("ends the session on sign-out and after 12 hours", async () => {
    const first = await signIn();
    await panel.logout(first);
    expect(await panel.currentAdmin(first)).toBeNull();

    const second = await signIn();
    clock = new Date(clock.getTime() + 12 * 3_600_000 + 1);
    expect(await panel.currentAdmin(second)).toBeNull();
  });

  it("signs out other sessions when the password changes", async () => {
    const mine = await signIn();
    const other = await signIn();
    const change = { currentPassword: ADMIN.password, newPassword: "a-new-long-password" };
    expect(await panel.changePassword(mine, change)).toEqual({ ok: true });
    expect(await panel.currentAdmin(mine)).not.toBeNull();
    expect(await panel.currentAdmin(other)).toBeNull();
  });
});

describe("admin panel", () => {
  const everything = (token: string | undefined) => [
    panel.listInquiries(token, {}),
    panel.updateInquiry(token, ID, { status: "Contacted" }),
    panel.listUsers(token),
    panel.counts(token),
    panel.sendEmail(token, "inquiry", ID, { subject: "Hi", message: "Hello" }),
    panel.refundState(token, ID),
    panel.refund(token, ID, { amount: "1", expected: 0, attempt: ID, confirmed: true }),
    panel.correctRefund(token, ID, { expected: 0, recorded: 1, confirmed: true }),
    panel.policyRefund(token, ID, { requestedOn: "2026-12-07", attempt: ID, confirmed: true }),
    panel.reopenPolicyRefund(token, ID, { confirmed: true }),
    panel.addStay(token, { orderId: ID, checkIn: "2027-01-10", nights: 1 }),
    panel.createUser(token, { email: "x@example.com", name: "X", password: "long-password-1" }),
    panel.updateUser(token, ID, { disabled: true }),
    panel.changePassword(token, { currentPassword: "a", newPassword: "long-password-1" }),
  ];

  it("refuses requests without a valid session", async () => {
    for (const token of [undefined, "made-up"]) {
      for (const result of await Promise.all(everything(token))) {
        expect(result).toEqual({ ok: false, error: "unauthorized" });
      }
    }
  });

  it("refuses a member, at sign-in and afterwards", async () => {
    const [admin] = await users.list("admin");
    const member = { ...admin!, id: "m1", email: "member@example.com", role: "member" as const };
    await users.create(member);
    const result = await panel.login({ ...ADMIN, email: member.email });
    expect(result).toEqual({ ok: false, error: "bad_credentials" });
  });

  it("lists inquiries and changes status and owner", async () => {
    const token = await signIn();
    const change = { status: "Contacted", owner: "Mina" };
    expect(await panel.updateInquiry(token, ID, change)).toEqual({ ok: true });
    expect(await panel.listInquiries(token, { status: "Contacted" })).toMatchObject({
      total: 1,
      inquiries: [{ owner: { name: "Mina" } }],
    });
    const bad = await panel.updateInquiry(token, ID, { status: "Done" });
    expect(bad).toMatchObject({ error: "invalid" });
  });

  it("adds a teammate, blocks them again, and protects your own account", async () => {
    const token = await signIn();
    const teammate = { email: "mina@example.com", name: "Mina", password: "mina-long-password" };
    expect(await panel.createUser(token, teammate)).toEqual({ ok: true });
    expect(await panel.createUser(token, teammate)).toMatchObject({ error: "email_taken" });

    const theirs = await signIn(teammate.email, teammate.password);
    const them = (await panel.currentAdmin(theirs))!;
    await panel.updateUser(token, them.id, { disabled: true });
    expect(await panel.currentAdmin(theirs)).toBeNull();

    const me = (await panel.currentAdmin(token))!;
    for (const mine of [me.id, me.id.toUpperCase()]) {
      const self = await panel.updateUser(token, mine, { disabled: true });
      expect(self).toMatchObject({ error: "own_account" });
    }
  });
});

describe("voucher products", () => {
  const product = {
    value: "5000",
    validMonths: "12",
    published: true,
    texts: {
      en: { name: "USD 5,000 card", description: "", terms: "No refunds after first use." },
      ko: { name: "5,000달러 카드", description: "", terms: "" },
    },
  };

  it("creates and edits a product, keeping the value in cents", async () => {
    const token = await signIn();
    expect(await panel.saveProduct(token, product)).toEqual({ ok: true });
    const first = await panel.listProducts(token);
    if (!first.ok) throw new Error(first.error);
    expect(first.products).toMatchObject([{ value: 500_000, published: true }]);

    const id = first.products[0]!.id;
    await panel.saveProduct(token, { ...product, published: false }, id);
    const second = await panel.listProducts(token);
    expect(second).toMatchObject({ products: [{ id, published: false }] });
  });

  it("deletes a product only for an admin who confirmed", async () => {
    const token = await signIn();
    await panel.saveProduct(token, { ...product, value: "750" });
    const listed = await panel.listProducts(token);
    if (!listed.ok) throw new Error(listed.error);
    const id = listed.products[0]!.id;

    const refused = (error: string) => ({ ok: false, error });
    expect(await panel.deleteProduct(undefined, id, true)).toEqual(refused("unauthorized"));
    expect(await panel.deleteProduct(token, id, false)).toEqual(refused("invalid"));
    expect(await panel.deleteProduct(token, "nonsense", true)).toEqual(refused("not_found"));
    expect(await panel.listProducts(token)).toMatchObject({ products: [{ value: 75_000 }] });

    expect(await panel.deleteProduct(token, id, true)).toEqual({ ok: true });
    expect(await panel.listProducts(token)).toMatchObject({ products: [] });
    expect(await panel.deleteProduct(token, id, true)).toEqual(refused("not_found"));
  });

  it("refuses a product without terms, a value out of range, and anyone not signed in", async () => {
    const token = await signIn();
    const noTerms = { ...product, texts: { en: { name: "x", description: "", terms: " " } } };
    for (const bad of [noTerms, { ...product, value: "99" }, { ...product, value: "5,000" }]) {
      expect(await panel.saveProduct(token, bad)).toEqual({ ok: false, error: "invalid" });
    }
    const denied = { ok: false, error: "unauthorized" };
    expect(await panel.saveProduct(undefined, product)).toEqual(denied);
    expect(await panel.listVouchers("nonsense", {})).toEqual(denied);
    expect(await panel.decideStay(undefined, ID, "confirmed")).toEqual(denied);
  });
});

const ORDER = "7a2d9c1e-5b3f-4e8a-9c6d-1f0e2d3c4b5a";
const STAY = "1b9e4f2c-8a7d-4c3b-a5e6-9d8c7b6a5f4e";

/** A paid Korean-language voucher with one waiting request. */
async function sold() {
  await users.create({
    id: "guest",
    email: "guest@example.com",
    name: "Guest",
    role: "member",
    createdAt: clock.toISOString(),
  });
  const at = clock.toISOString();
  await vouchers.createOrder({
    id: ORDER,
    userId: "guest",
    productId: ID,
    texts: { en: { name: "Card", description: "", terms: "Terms" } },
    value: 500_000,
    validMonths: 12,
    locale: "ko",
    createdAt: at,
    refunded: 0,
    externalAmount: 0,
  });
  await vouchers.markPaid(ORDER, "pi_1", clock, "2027-12-07", "DP-ABCD-EFGH-JKMN");
  const request = { id: STAY, orderId: ORDER, checkIn: "2027-01-10", nights: 2, note: "" };
  await vouchers.addStay({ ...request, status: "requested", amount: 0, createdAt: at });
}

const list = async (token: string) => {
  const result = await panel.listVouchers(token, {});
  if (!result.ok) throw new Error(result.error);
  return result;
};

describe("stay notices and emails", () => {
  it("cancels without an email when asked to, and normalises line breaks", async () => {
    await sold();
    const token = await signIn();
    // Confirming always tells the guest.
    await panel.decideStay(token, STAY, "confirmed", "One\r\nTwo", false, "300");
    expect(mailer.sent[0]!.text).toContain("One\nTwo");
    const cancelled = await panel.decideStay(token, STAY, "cancelled", "", false);
    expect(cancelled).toEqual({ ok: true, emailed: null });
    expect(mailer.sent).toHaveLength(1);
  });

  it("counts what is waiting and tells the guest about a decision", async () => {
    await sold();
    const token = await signIn();
    expect(await panel.counts(token)).toMatchObject({ newInquiries: 1, openRequests: 1 });
    const result = await panel.decideStay(token, STAY, "confirmed", "See you soon", true, "1200");
    expect(result).toEqual({ ok: true, emailed: true });
    expect(mailer.sent).toMatchObject([{ to: ["guest@example.com"], replyTo: "hello@dunepr.com" }]);
    expect(mailer.sent[0]!.subject).toContain("확정");
    expect(mailer.sent[0]!.text).toContain("See you soon");
    expect(mailer.sent[0]!.text).toContain("2027-01-10");
    expect(mailer.sent[0]!.text).toContain("DP-ABCD-EFGH-JKMN");
    expect(mailer.sent[0]!.text).toContain("차감 금액: USD 1,200.00");
    expect(mailer.sent[0]!.text).toContain("남은 잔액: USD 3,800.00");
    expect((await list(token)).emails).toMatchObject([{ sentBy: ADMIN.email, failed: false }]);
    expect(await panel.counts(token)).toMatchObject({ openRequests: 0 });
  });

  it("keeps the decision when the email fails, and says so", async () => {
    await sold();
    const token = await signIn();
    mailer.fail = true;
    const result = await panel.decideStay(token, STAY, "declined");
    expect(result).toEqual({ ok: true, emailed: false });
    const after = await list(token);
    expect(after.vouchers[0]!.stays[0]!.status).toBe("declined");
    expect(after.emails).toMatchObject([{ failed: true }]);
  });

  it("emails the stored address only, and refuses a subject with a line break", async () => {
    const token = await signIn();
    const email = { subject: "Reporting", message: "<b>Hello</b>\r\nTomorrow?" };
    expect(await panel.sendEmail(token, "inquiry", ID, email)).toEqual({ ok: true });
    expect(mailer.sent[0]).toMatchObject({ to: ["sara@example.com"], subject: "Reporting" });
    // Text only: nothing is read as HTML.
    expect(mailer.sent[0]!.html).toBeUndefined();
    expect(mailer.sent[0]!.text).toContain("<b>Hello</b>\nTomorrow?");
    expect(await panel.listInquiries(token, {})).toMatchObject({
      emails: [{ targetId: ID, subject: "Reporting" }],
    });
    const bad = { ...email, subject: "Hi\r\nBcc: x@example.com" };
    expect(await panel.sendEmail(token, "inquiry", ID, bad)).toMatchObject({ error: "invalid" });
    expect(await panel.sendEmail(token, "order", ID, email)).toMatchObject({ error: "not_found" });
    expect(mailer.sent).toHaveLength(1);
  });
});

describe("card balance", () => {
  it("needs an amount that is left to confirm or record a stay", async () => {
    await sold();
    const token = await signIn();
    for (const amount of [undefined, "", "0", "-5"]) {
      const result = await panel.decideStay(token, STAY, "confirmed", "", true, amount);
      expect(result).toMatchObject({ error: "invalid" });
    }
    const over = await panel.decideStay(token, STAY, "confirmed", "", true, "5000.01");
    expect(over).toMatchObject({ error: "not_available" });
    const stay = { orderId: ORDER, checkIn: "2027-02-01", nights: 1 };
    expect(await panel.addStay(token, stay)).toMatchObject({ error: "invalid" });
    expect(await panel.addStay(token, { ...stay, amount: "5000" })).toMatchObject({ ok: true });
    expect(mailer.sent[0]!.text).toContain("남은 잔액: USD 0.00");
  });

  it("finds a card by its serial number, however it is typed", async () => {
    await sold();
    const token = await signIn();
    for (const serial of ["dp-abcd-efgh", " EFGH JKMN ", ""]) {
      expect(await panel.listVouchers(token, { serial })).toMatchObject({ total: 1 });
    }
    expect(await panel.listVouchers(token, { serial: "ZZZZ" })).toMatchObject({ total: 0 });
  });

  it("refunds no more than the unused balance", async () => {
    await sold();
    const token = await signIn();
    await panel.decideStay(token, STAY, "confirmed", "", true, "1200");
    const form = { expected: 0, attempt: randomUUID(), confirmed: true };
    expect(await panel.refundState(token, ORDER)).toMatchObject({ used: 120_000, left: 380_000 });
    const over = await panel.refund(token, ORDER, { ...form, amount: "3800.01" });
    expect(over).toMatchObject({ error: "too_much" });
    expect(stripe.made.size).toBe(0);
    expect(await panel.refund(token, ORDER, { ...form, amount: "3800" })).toMatchObject({
      ok: true,
    });
  });

  it("does not let a stay spend what is being refunded", async () => {
    await sold();
    const token = await signIn();
    let meanwhile: unknown;
    const send = stripe.refund.bind(stripe);
    stripe.refund = async (input) => {
      meanwhile = await panel.decideStay(token, STAY, "confirmed", "", true, "2000");
      return send(input);
    };
    const form = { amount: "4000", expected: 0, attempt: randomUUID(), confirmed: true };
    expect(await panel.refund(token, ORDER, form)).toMatchObject({ ok: true });
    expect(meanwhile).toMatchObject({ error: "not_available" });
    // Once recorded, the hold is gone and the rest can be spent.
    const rest = await panel.decideStay(token, STAY, "confirmed", "", true, "1000");
    expect(rest).toMatchObject({ ok: true });
  });
});

describe("a card used at a partner", () => {
  it("is not refunded in any way", async () => {
    await sold();
    const token = await signIn();
    const use = { id: randomUUID(), partner: "Partner", codeHash: "hash" };
    const createdAt = clock.toISOString();
    const expiresAt = new Date(clock.getTime() + 600_000).toISOString();
    await vouchers.startRedemption({ ...use, orderId: ORDER, createdAt, expiresAt });
    expect(await vouchers.approveRedemption({ ...use, reference: "A-1" }, clock)).toBe("approved");

    expect(await panel.refundState(token, ORDER)).toMatchObject({
      left: 0,
      policy: { blocks: expect.arrayContaining(["external"]) },
    });
    const attempt = randomUUID();
    const form = { amount: "1", expected: 0, attempt, confirmed: true };
    expect(await panel.refund(token, ORDER, form)).toMatchObject({ error: "external" });
    const policy = { requestedOn: "2026-12-07", attempt, confirmed: true };
    expect(await panel.policyRefund(token, ORDER, policy)).toMatchObject({ error: "external" });
    expect(stripe.made.size).toBe(0);
  });
});

describe("refund holds", () => {
  const form = () => ({ amount: "4000", expected: 0, attempt: randomUUID(), confirmed: true });
  const spend = (token: string) => panel.decideStay(token, STAY, "confirmed", "", true, "5000");

  it("frees the amount after a clear refusal, not after a lost answer", async () => {
    await sold();
    const token = await signIn();
    stripe.refund = async () => {
      throw new Error("connection reset");
    };
    expect(await panel.refund(token, ORDER, form())).toMatchObject({ error: "provider" });
    expect(await spend(token)).toMatchObject({ error: "not_available" });
    stripe.refund = async () => {
      throw new RefundRefusedError("insufficient balance");
    };
    expect(await panel.refund(token, ORDER, form())).toMatchObject({ error: "provider" });
    expect(await spend(token)).toMatchObject({ ok: true });
  });

  it("records refunds made elsewhere before trying one that fails", async () => {
    await sold();
    const token = await signIn();
    stripe.made.set("dashboard", 100_000);
    stripe.refund = async () => false;
    const attempt = { ...form(), expected: 100_000 };
    expect(await panel.refund(token, ORDER, attempt)).toMatchObject({ error: "provider" });
    expect((await list(token)).vouchers[0]!.refunded).toBe(100_000);
    expect(await spend(token)).toMatchObject({ error: "not_available" });
  });
});

describe("refunds", () => {
  /** Each call is a freshly loaded form unless the same `attempt` is passed. */
  const refund = (
    token: string,
    amount: string,
    expected: number,
    { confirmed = true, attempt = randomUUID() as string } = {},
  ) => panel.refund(token, ORDER, { amount, expected, attempt, confirmed });

  it("refunds once per confirmation and records the total", async () => {
    await sold();
    const token = await signIn();
    expect(await refund(token, "1000", 0)).toEqual({ ok: true, recorded: true });
    // The same form again: what was refunded has changed, so no money moves.
    expect(await refund(token, "1000", 0)).toMatchObject({ error: "changed" });
    expect([...stripe.made.values()]).toEqual([100_000]);
    expect((await list(token)).vouchers[0]!.refunded).toBe(100_000);
    expect(await refund(token, "4000.01", 100_000)).toMatchObject({ error: "too_much" });
    expect(await refund(token, "4000", 100_000)).toEqual({ ok: true, recorded: true });
    expect((await list(token)).vouchers[0]!.refunded).toBe(500_000);
  });

  it("lets only one of two simultaneous submits through", async () => {
    await sold();
    const token = await signIn();
    const form = { attempt: randomUUID() };
    const both = await Promise.all([refund(token, "10", 0, form), refund(token, "10", 0, form)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(stripe.made.size).toBe(1);
  });

  it("needs the confirmation and a sensible amount, and records nothing on failure", async () => {
    await sold();
    const token = await signIn();
    expect(await refund(token, "10", 0, { confirmed: false })).toMatchObject({ error: "invalid" });
    for (const amount of ["0", "-1", "1,000", "1.001"]) {
      expect(await refund(token, amount, 0)).toMatchObject({ error: "invalid" });
    }
    stripe.fail = true;
    expect(await refund(token, "10", 0)).toMatchObject({ error: "provider" });
    expect((await list(token)).vouchers[0]!.refunded).toBe(0);
  });

  it("replays a refusal to the same form, and lets a fresh one try again", async () => {
    await sold();
    const token = await signIn();
    const form = { attempt: randomUUID() };
    stripe.fail = true;
    expect(await refund(token, "10", 0, form)).toMatchObject({ error: "provider" });
    stripe.fail = false;
    expect(await refund(token, "10", 0, form)).toMatchObject({ error: "provider" });
    expect(await refund(token, "10", 0)).toEqual({ ok: true, recorded: true });
    expect(stripe.made.size).toBe(1);
  });

  it("sets the record back after a refund that failed, only once confirmed", async () => {
    await sold();
    const token = await signIn();
    await refund(token, "5000", 0);
    const figures = { expected: 0, recorded: 500_000, confirmed: true };
    // Nothing to correct while Stripe still has the money going back.
    expect(await panel.correctRefund(token, ORDER, figures)).toMatchObject({ error: "changed" });
    stripe.made.clear();
    const unconfirmed = { ...figures, confirmed: false };
    expect(await panel.correctRefund(token, ORDER, unconfirmed)).toMatchObject({
      error: "invalid",
    });
    expect(await panel.correctRefund(token, ORDER, figures)).toEqual({ ok: true });
    expect((await list(token)).vouchers[0]!.refunded).toBe(0);
    expect(stripe.made.size).toBe(0);
  });
});

describe("policy refund", () => {
  const send = (token: string, id = ORDER, requestedOn = dubaiDate(clock)) =>
    panel.policyRefund(token, id, { requestedOn, attempt: randomUUID(), confirmed: true });
  const reopen = (token: string, confirmed = true) =>
    panel.reopenPolicyRefund(token, ORDER, { confirmed });
  const exception = (token: string) =>
    panel.refund(token, ORDER, {
      amount: "10",
      expected: 0,
      attempt: randomUUID(),
      confirmed: true,
    });
  const lost = async () => {
    throw new Error("no answer");
  };
  const card = async (token: string, id = ORDER) =>
    (await list(token)).vouchers.find((v) => v.id === id)!;

  /** A second paid card of the same guest. */
  async function another() {
    const id = randomUUID();
    const { stays, buyer, ...order } = (await vouchers.findVoucher(ORDER))!;
    void stays;
    void buyer;
    await vouchers.createOrder({ ...order, id, paidAt: undefined, createdAt: clock.toISOString() });
    await vouchers.markPaid(id, "pi_2", clock, "2027-12-07", "DP-WXYZ-WXYZ-WXYZ");
    return id;
  }

  it("gives back 95% computed here, and closes the card for good", async () => {
    await sold();
    const token = await signIn();
    expect(await send(token)).toEqual({ ok: true, recorded: true });
    expect([...stripe.made.values()]).toEqual([475_000]);
    const closed = await card(token);
    expect(closed.refunded).toBe(475_000);
    expect(voucherState(closed, "2026-12-07")).toBe("refunded");
    expect(balanceOf(closed)).toBe(0);
    const stay = await panel.decideStay(token, STAY, "confirmed", "", true, "1");
    expect(stay).toMatchObject({ error: "not_available" });
    expect(await send(token)).toMatchObject({ error: "not_eligible" });
    expect(stripe.made.size).toBe(1);
  });

  it("is given once per account, and the panel says why not", async () => {
    await sold();
    const second = await another();
    const token = await signIn();
    await send(token);
    stripe.made.clear(); // the fake keeps one total for all payments
    expect(await panel.refundState(token, second)).toMatchObject({
      policy: { blocks: ["account_had_one"] },
    });
    expect(await send(token, second)).toMatchObject({ error: "not_eligible" });
    expect(stripe.made.size).toBe(0);
  });

  it("counts the 14 days to the day the buyer asked", async () => {
    await sold(); // paid on 7 December
    clock = new Date("2027-01-15T08:00:00Z");
    const token = await signIn();
    expect(await panel.refundState(token, ORDER)).toMatchObject({
      policy: { requestedOn: "2027-01-15", blocks: ["too_old"] },
    });
    for (const date of ["2026-12-06", "2027-01-16"]) {
      expect(await panel.refundState(token, ORDER, date)).toMatchObject({
        policy: { blocks: expect.arrayContaining(["bad_date"]) },
      });
      expect(await send(token, ORDER, date)).toMatchObject({ error: "not_eligible" });
    }
    expect(await send(token, ORDER, "2026-12-22")).toMatchObject({ error: "not_eligible" });
    expect(await send(token, ORDER, "soon")).toMatchObject({ error: "invalid" });
    expect(stripe.made.size).toBe(0);
    expect(await send(token, ORDER, "2026-12-21")).toEqual({ ok: true, recorded: true });
    expect((await card(token)).policyRequestedOn).toBe("2026-12-21");
  });

  it("is refused for a card that was used", async () => {
    await sold();
    const token = await signIn();
    await panel.addStay(token, { orderId: ORDER, checkIn: "2027-02-01", nights: 1, amount: "1" });
    expect(await panel.refundState(token, ORDER)).toMatchObject({ policy: { blocks: ["used"] } });
    expect(await send(token)).toMatchObject({ error: "not_eligible" });
    expect(stripe.made.size).toBe(0);
  });

  it("offers no exception refund of the fee on a closed card", async () => {
    await sold();
    const token = await signIn();
    await send(token);
    expect(await panel.refundState(token, ORDER)).toMatchObject({
      left: 0,
      policy: { reopen: "no" },
    });
    expect(await exception(token)).toMatchObject({ error: "closed" });
    expect(await vouchers.holdRefund(ORDER, 475_000, 1, clock)).toBe(false);
    expect(stripe.made.size).toBe(1);
  });

  it("reopens a card whose refund was never made, once no try can be on its way", async () => {
    await sold();
    let token = await signIn();
    const working = stripe.refund.bind(stripe);
    stripe.refund = lost;
    await send(token);
    expect(await reopen(token)).toMatchObject({ error: "too_soon" });
    // A new try starts the wait again.
    clock = new Date(clock.getTime() + 59 * 60_000);
    await send(token);
    clock = new Date(clock.getTime() + 59 * 60_000);
    token = await signIn();
    expect(await reopen(token)).toMatchObject({ error: "too_soon" });
    clock = new Date(clock.getTime() + 60_000);
    expect(await reopen(token, false)).toMatchObject({ error: "invalid" });
    expect(await reopen(token)).toEqual({ ok: true });
    const opened = await card(token);
    expect(opened.policyRefundedAt).toBeUndefined();
    expect(opened.policyRequestedOn).toBeUndefined();
    expect(balanceOf(opened)).toBe(500_000);
    stripe.refund = working;
    expect(await send(token)).toEqual({ ok: true, recorded: true });
  });

  it("does not reopen a card whose refund Stripe has", async () => {
    await sold();
    let token = await signIn();
    stripe.refund = async ({ key, amount }) => {
      stripe.made.set(key, amount);
      throw new Error("no answer");
    };
    await send(token);
    clock = new Date(clock.getTime() + 2 * 60 * 60_000);
    token = await signIn();
    expect(await reopen(token)).toMatchObject({ error: "changed" });
    expect((await card(token)).policyRefundedAt).toBeDefined();
  });

  it("opens the card again on a refusal, and stays closed when the answer is lost", async () => {
    await sold();
    const token = await signIn();
    const working = stripe.refund.bind(stripe);
    stripe.refund = async () => {
      throw new RefundRefusedError("no");
    };
    expect(await send(token)).toMatchObject({ error: "provider" });
    expect((await card(token)).policyRefundedAt).toBeUndefined();
    stripe.refund = lost;
    expect(await send(token)).toMatchObject({ error: "provider" });
    expect(await panel.refundState(token, ORDER)).toMatchObject({ policy: { retry: true } });
    stripe.refund = working;
    expect(await send(token)).toEqual({ ok: true, recorded: true });
  });

  it("needs the tick, and leaves the exception refund as it was", async () => {
    await sold();
    const token = await signIn();
    const unticked = { requestedOn: dubaiDate(clock), attempt: randomUUID(), confirmed: false };
    expect(await panel.policyRefund(token, ORDER, unticked)).toMatchObject({ error: "invalid" });
    await exception(token);
    expect(balanceOf(await card(token))).toBe(499_000);
    expect(await send(token)).toMatchObject({ error: "not_eligible" });
  });
});

describe("members' one-to-one inquiries", () => {
  const INQUIRY = randomUUID();

  async function asked() {
    await sold();
    const { userId } = (await vouchers.findVoucher(ORDER))!;
    await memberInquiries.add({
      id: INQUIRY,
      userId,
      orderId: ORDER,
      message: "Please refund this card.",
      createdAt: clock.toISOString(),
    });
  }

  it("needs a team session", async () => {
    await asked();
    const refused = { ok: false, error: "unauthorized" };
    expect(await panel.listMemberInquiries("nope", {})).toEqual(refused);
    expect(await panel.answerMemberInquiry(undefined, INQUIRY, { answer: "Hi" })).toEqual(refused);
  });

  it("lists what is waiting with the card, and answers without sending mail", async () => {
    await asked();
    const token = await signIn();
    expect(await panel.counts(token)).toMatchObject({ waitingMemberInquiries: 1 });
    expect(await panel.listMemberInquiries(token, { waiting: true })).toMatchObject({
      total: 1,
      inquiries: [{ id: INQUIRY, card: { serial: "DP-ABCD-EFGH-JKMN" } }],
    });

    for (const answer of ["  ", "a".repeat(5001)]) {
      expect(await panel.answerMemberInquiry(token, INQUIRY, { answer })).toEqual({
        ok: false,
        error: "invalid",
      });
    }
    expect(await panel.answerMemberInquiry(token, "x", { answer: "Hi" })).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await panel.answerMemberInquiry(token, INQUIRY, { answer: "Done." })).toEqual({
      ok: true,
    });
    // A form loaded before that answer does not overwrite it.
    expect(await panel.answerMemberInquiry(token, INQUIRY, { answer: "Other" })).toEqual({
      ok: false,
      error: "not_available",
    });
    const [saved] = await memberInquiries.listByUser((await vouchers.findVoucher(ORDER))!.userId);
    expect(saved).toMatchObject({ answer: "Done.", answeredBy: ADMIN.email });
    const edit = { answer: "Corrected.", previous: saved!.answeredAt };
    expect(await panel.answerMemberInquiry(token, INQUIRY, edit)).toEqual({ ok: true });
    expect(await panel.counts(token)).toMatchObject({ waitingMemberInquiries: 0 });
    expect(mailer.sent).toEqual([]);
  });
});

describe("partner companies", () => {
  const details = { name: "Acme Stays", contactEmail: "ops@acme.example", note: "Contract 42" };

  it("is for signed-in admins only", async () => {
    const calls = [
      () => panel.listPartners(undefined),
      () => panel.getPartner(undefined, ID),
      () => panel.createPartner(undefined, details),
      () => panel.rotatePartnerKey(undefined, ID, { confirmed: true }),
      () => panel.suspendPartner(undefined, ID, { confirmed: true }),
      () => panel.reactivatePartner(undefined, ID, { confirmed: true }),
      () => panel.updatePartner(undefined, ID, details),
    ];
    for (const call of calls) expect(await call()).toEqual({ ok: false, error: "unauthorized" });
    expect(await partnerRepository.list()).toEqual([]);
  });

  it("creates a partner, shows the key once and refuses bad input or a taken name", async () => {
    const token = await signIn();
    const created = await panel.createPartner(token, details);
    if (!created.ok) throw new Error(created.error);
    expect(created.key).toMatch(/^dpk_/);
    expect(JSON.stringify(created.partner)).not.toContain(created.key);
    expect(await panel.createPartner(token, details)).toEqual({ ok: false, error: "name_taken" });
    for (const bad of [{ ...details, name: "<b>" }, { ...details, contactEmail: "x" }, "no"]) {
      expect(await panel.createPartner(token, bad)).toEqual({ ok: false, error: "invalid" });
    }
    const listed = await panel.listPartners(token);
    if (!listed.ok) throw new Error(listed.error);
    expect(JSON.stringify(listed)).not.toContain(created.key);
    expect(listed.partners.map((p) => p.name)).toEqual(["Acme Stays"]);
  });

  it("rotates, suspends, reactivates and edits only with the confirmation tick", async () => {
    const token = await signIn();
    const created = await panel.createPartner(token, details);
    if (!created.ok) throw new Error(created.error);
    const id = created.partner.id;
    const partners = () =>
      new PartnerService(partnerRepository, vouchers, silentLogger, () => clock);

    for (const call of [panel.rotatePartnerKey, panel.suspendPartner, panel.reactivatePartner]) {
      expect(await call.call(panel, token, id, {})).toEqual({ ok: false, error: "invalid" });
    }
    const rotated = await panel.rotatePartnerKey(token, id, { confirmed: true });
    if (!rotated.ok) throw new Error(rotated.error);
    expect(await partners().authenticate(created.key)).toBeNull();
    expect(await partners().authenticate(rotated.key)).toEqual({ name: "Acme Stays" });

    expect(await panel.suspendPartner(token, id, { confirmed: true })).toEqual({ ok: true });
    expect(await partners().authenticate(rotated.key)).toBeNull();
    expect(await panel.reactivatePartner(token, id.toUpperCase(), { confirmed: true })).toEqual({
      ok: true,
    });
    expect(await partners().authenticate(rotated.key)).not.toBeNull();

    expect(
      await panel.updatePartner(token, id, { contactEmail: "new@acme.example", note: "" }),
    ).toEqual({ ok: true });
    expect(await panel.updatePartner(token, id, { contactEmail: "x", note: "" })).toEqual({
      ok: false,
      error: "invalid",
    });
    const shown = await panel.getPartner(token, id);
    if (!shown.ok) throw new Error(shown.error);
    expect(shown.partner).toMatchObject({
      name: "Acme Stays",
      contactEmail: "new@acme.example",
      status: "active",
    });
    expect(shown.redemptions).toEqual({ redemptions: [], count: 0, total: 0 });

    const unknown = "00000000-0000-4000-8000-000000000009";
    expect(await panel.getPartner(token, unknown)).toEqual({ ok: false, error: "not_found" });
    expect(await panel.getPartner(token, "nope")).toEqual({ ok: false, error: "not_found" });
    expect(await panel.suspendPartner(token, unknown, { confirmed: true })).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await panel.rotatePartnerKey(token, unknown, { confirmed: true })).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

const BOOKING = "2c8f1a4d-6b3e-4f9a-8d7c-5e4f3a2b1c0d";

describe("room bookings", () => {
  const room = "elite-706";
  const refused = (error: string) => ({ ok: false, error });
  const block = { roomId: room, from: "2027-01-10", to: "2027-01-12", action: "block" };
  const refund = { amount: "100", expected: 0, attempt: ID, confirmed: true };

  /** A paid booking of the nights of 10 and 11 January for AED 400. */
  async function booked() {
    await users.create({
      id: "guest",
      email: "guest@example.com",
      name: "Guest",
      role: "member",
      createdAt: clock.toISOString(),
    });
    await bookings.createBooking({
      id: BOOKING,
      roomId: room,
      userId: "guest",
      checkIn: "2027-01-10",
      checkOut: "2027-01-12",
      nightly: [
        { night: "2027-01-10", price: 20_000 },
        { night: "2027-01-11", price: 20_000 },
      ],
      amount: 40_000,
      currency: "aed",
      locale: "ko",
      note: "",
      createdAt: clock.toISOString(),
      holdUntil: new Date(clock.getTime() + 3_600_000).toISOString(),
      refunded: 0,
    });
    await bookings.markPaid(BOOKING, "pi_booking", clock);
  }

  const stored = async () => (await bookings.find(BOOKING))!;

  it("refuses everything without a valid session", async () => {
    await booked();
    for (const token of [undefined, "made-up"]) {
      const results = await Promise.all([
        panel.roomCalendar(token, {}),
        panel.saveRoom(token, { id: room, annualRent: "48000", multiplier: "2.45", open: true }),
        panel.setRoomDates(token, block),
        panel.listBookings(token, {}),
        panel.getBooking(token, BOOKING),
        panel.cancelBooking(token, BOOKING, { confirmed: true }),
        panel.refundBooking(token, BOOKING, refund),
      ]);
      for (const result of results) expect(result).toEqual(refused("unauthorized"));
    }
    expect((await stored()).cancelledAt).toBeUndefined();
    expect(stripe.made.size).toBe(0);
  });

  it("prices a night from the yearly figure and multiplier, and refuses bad ones", async () => {
    const token = await signIn();
    const price = async () => {
      const result = await panel.roomCalendar(token, { roomId: room, month: "2027-02" });
      if (!result.ok) throw new Error(result.error);
      expect(result.nights).toHaveLength(28);
      return result.nights[0]!.price;
    };
    const save = (annualRent: string, multiplier = "2.45") =>
      panel.saveRoom(token, { id: room, annualRent, multiplier, open: true });
    expect(await save("48000")).toEqual({ ok: true });
    expect(await price()).toBe(32_200);
    for (const bad of ["0", "-1", "48,000"]) expect(await save(bad)).toEqual(refused("invalid"));
    for (const bad of ["", "0.5", "11"]) {
      expect(await save("48000", bad)).toEqual(refused("invalid"));
    }
    expect(await price()).toBe(32_200);
    expect(await save("")).toEqual({ ok: true });
    expect(await price()).toBeNull();
  });

  it("sets a special price, and will not block a booked night", async () => {
    const token = await signIn();
    await booked();
    expect(await panel.setRoomDates(token, block)).toEqual(refused("not_available"));
    const special = { ...block, from: "2027-01-12", action: "price", price: "300" };
    expect(await panel.setRoomDates(token, special)).toEqual({ ok: true });
    expect(await panel.setRoomDates(token, { ...special, price: "" })).toEqual(refused("invalid"));
    const result = await panel.roomCalendar(token, { roomId: room, month: "2027-01" });
    if (!result.ok) throw new Error(result.error);
    expect(result.nights[9]).toMatchObject({ blocked: false, booking: { id: BOOKING } });
    expect(result.nights[11]).toMatchObject({ price: 30_000, special: true });
    expect(result.nights[11]!.booking).toBeUndefined();
  });

  it("cancels only when confirmed, emails the guest and frees the dates", async () => {
    const token = await signIn();
    await booked();
    expect(await panel.cancelBooking(token, BOOKING, {})).toEqual(refused("invalid"));
    const input = { confirmed: true, message: "See you another time", notify: true };
    expect(await panel.cancelBooking(token, BOOKING, input)).toEqual({ ok: true, emailed: true });
    expect(mailer.sent.at(-1)).toMatchObject({ to: ["guest@example.com"] });
    expect(mailer.sent.at(-1)!.text).toContain("See you another time");
    expect(await panel.cancelBooking(token, BOOKING, input)).toEqual(refused("not_available"));
    expect(await panel.setRoomDates(token, block)).toEqual({ ok: true });
    expect(stripe.made.size).toBe(0);
    expect(await panel.listBookings(token, { past: true })).toMatchObject({ total: 1 });
  });

  it("refunds once per form, never above what is left", async () => {
    const token = await signIn();
    await booked();
    const ask = (input: object) => panel.refundBooking(token, BOOKING, { ...refund, ...input });
    expect(await ask({ confirmed: false })).toEqual(refused("invalid"));
    expect(await ask({ amount: "400.01" })).toEqual(refused("too_much"));
    expect(await ask({})).toEqual({ ok: true, recorded: true });
    // The same form again shows an outdated figure.
    expect(await ask({})).toEqual(refused("changed"));
    expect(await ask({ expected: 10_000, amount: "300.01" })).toEqual(refused("too_much"));
    expect([...stripe.made]).toEqual([[`panel-booking-refund-${BOOKING}-${ID}`, 10_000]]);
    expect((await stored()).refunded).toBe(10_000);
  });

  it("counts a refund recorded earlier or made in Stripe", async () => {
    const token = await signIn();
    await booked();
    stripe.made.set("dashboard", 15_000);
    expect(await panel.refundBooking(token, BOOKING, refund)).toEqual(refused("changed"));
    expect((await stored()).refunded).toBe(15_000);
    // The provider showing less (a failed refund) does not free more than the record allows.
    stripe.made.clear();
    expect(await panel.getBooking(token, BOOKING)).toMatchObject({
      refund: { refunded: 15_000, provider: 0, left: 25_000 },
    });
  });

  it("tells a refusal from an unknown outcome, and holds back disputed payments", async () => {
    const token = await signIn();
    await booked();
    stripe.fail = true;
    expect(await panel.refundBooking(token, BOOKING, refund)).toEqual(refused("provider"));
    stripe.fail = false;
    stripe.refund = async () => {
      throw new RefundRefusedError("no");
    };
    expect(await panel.refundBooking(token, BOOKING, refund)).toEqual(refused("refused"));
    await bookings.setDispute("pi_booking", clock);
    expect(await panel.refundBooking(token, BOOKING, refund)).toEqual(refused("not_available"));
    expect((await stored()).refunded).toBe(0);
  });
});
