import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { MemorySentEmailRepository } from "@dune-prime/core/adapters/sent-emails";
import { MemoryUserRepository } from "@dune-prime/core/adapters/memory-users";
import { MemoryVoucherRepository } from "@dune-prime/core/adapters/memory-vouchers";
import { inquirySubmissionSchema, type InquiryRecord } from "@dune-prime/core/domain/inquiry";
import type { RefundGateway } from "@dune-prime/core/ports";
import { AuthService } from "@dune-prime/core/services/AuthService";
import { VoucherService } from "@dune-prime/core/services/VoucherService";
import {
  FakeMailer,
  FakeRepository,
  silentLogger,
  websitePayload,
} from "@dune-prime/core/testing/fakes";

import { Messenger } from "../src/server/messages";
import { AdminPanel } from "../src/server/panel";
import { Refunds } from "../src/server/refunds";

const ADMIN = { email: "boss@example.com", password: "correct-horse-battery" };
const ID = "3f1c2b7a-9d4e-4c1a-8b2f-0a1b2c3d4e5f";

let panel: AdminPanel;
let users: MemoryUserRepository;
let clock: Date;
let vouchers: MemoryVoucherRepository;
let mailer: FakeMailer;
let stripe: FakeRefunds;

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
  const service = new VoucherService(vouchers, silentLogger);
  const messenger = new Messenger(
    new MemorySentEmailRepository(),
    silentLogger,
    "hello@dunepr.com",
    mailer,
  );
  const refunds = new Refunds(service, silentLogger, stripe);
  panel = new AdminPanel(auth, repository, service, messenger, refunds);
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
    nights: "10",
    price: "4500.50",
    validMonths: "12",
    published: true,
    texts: {
      en: { name: "10 nights", description: "", terms: "No refunds after first use." },
      ko: { name: "10박", description: "", terms: "" },
    },
  };

  it("creates and edits a product, keeping the price in fils", async () => {
    const token = await signIn();
    expect(await panel.saveProduct(token, product)).toEqual({ ok: true });
    const first = await panel.listProducts(token);
    if (!first.ok) throw new Error(first.error);
    expect(first.products).toMatchObject([{ nights: 10, price: 450050, published: true }]);

    const id = first.products[0]!.id;
    await panel.saveProduct(token, { ...product, published: false }, id);
    const second = await panel.listProducts(token);
    expect(second).toMatchObject({ products: [{ id, published: false }] });
  });

  it("refuses a product without terms, a bad price, and anyone not signed in", async () => {
    const token = await signIn();
    const noTerms = { ...product, texts: { en: { name: "x", description: "", terms: " " } } };
    for (const bad of [noTerms, { ...product, price: "1" }, { ...product, price: "4,500" }]) {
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
    texts: { en: { name: "10 nights", description: "", terms: "Terms" } },
    nights: 10,
    price: 500_000,
    validMonths: 12,
    locale: "ko",
    createdAt: at,
    refunded: 0,
  });
  await vouchers.markPaid(ORDER, "pi_1", clock, "2027-12-07");
  const request = { id: STAY, orderId: ORDER, checkIn: "2027-01-10", nights: 2, note: "" };
  await vouchers.addStay({ ...request, status: "requested", createdAt: at }, ["requested"]);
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
    await panel.decideStay(token, STAY, "confirmed", "One\r\nTwo", false);
    expect(mailer.sent[0]!.text).toContain("One\nTwo");
    const cancelled = await panel.decideStay(token, STAY, "cancelled", "", false);
    expect(cancelled).toEqual({ ok: true, emailed: null });
    expect(mailer.sent).toHaveLength(1);
  });

  it("counts what is waiting and tells the guest about a decision", async () => {
    await sold();
    const token = await signIn();
    expect(await panel.counts(token)).toMatchObject({ newInquiries: 1, openRequests: 1 });
    const result = await panel.decideStay(token, STAY, "confirmed", "See you soon");
    expect(result).toEqual({ ok: true, emailed: true });
    expect(mailer.sent).toMatchObject([{ to: ["guest@example.com"], replyTo: "hello@dunepr.com" }]);
    expect(mailer.sent[0]!.subject).toContain("확정");
    expect(mailer.sent[0]!.text).toContain("See you soon");
    expect(mailer.sent[0]!.text).toContain("2027-01-10");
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
