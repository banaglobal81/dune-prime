import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PostgresMemberInquiryRepository } from "../src/adapters/member-inquiries";
import { PostgresBookingRepository } from "../src/adapters/postgres-bookings";
import { PostgresPartnerRepository } from "../src/adapters/postgres-partners";
import { PostgresSentEmailRepository } from "../src/adapters/sent-emails";
import { PostgresUserRepository } from "../src/adapters/postgres-users";
import { PostgresInquiryRepository } from "../src/adapters/postgres";
import { PostgresVoucherRepository } from "../src/adapters/postgres-vouchers";
import { MIGRATIONS } from "../src/adapters/schema";
import { AuthService } from "../src/services/AuthService";
import type { InquiryRecord } from "../src/domain/inquiry";
import { silentLogger } from "../src/testing/fakes";

/**
 * Runs against a real database: set TEST_DATABASE_URL to an empty, disposable one.
 * Skipped otherwise.
 */
const url = process.env.TEST_DATABASE_URL;

const record = (overrides: Partial<InquiryRecord> = {}): InquiryRecord => ({
  id: randomUUID(),
  receivedAt: "2026-11-01T10:00:00.000Z",
  name: "Sara'); DROP TABLE inquiries; --",
  email: "sara@example.com",
  type: "investor",
  phone: "+971 501234567",
  message: "안녕하세요 こんにちは",
  locale: "ja",
  consentAt: "2026-11-01T09:59:00.000Z",
  source: { page: "/ja/", referrer: "https://example.com/", utm: { source: "line" } },
  status: "New",
  owner: { name: "Investor desk" },
  ...overrides,
});

describe.skipIf(!url)("PostgresInquiryRepository", () => {
  let repository: PostgresInquiryRepository;
  let admin: pg.Client;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(
      "DROP TABLE IF EXISTS bookings, room_dates, rooms, partners, member_inquiries, sent_emails, voucher_redemptions, voucher_stays, voucher_orders, voucher_products, google_identities, email_tokens, sessions, users, inquiries, schema_migrations",
    );
    repository = new PostgresInquiryRepository(url!, silentLogger);
  });

  afterAll(async () => {
    await repository.close();
    await admin.end();
  });

  it("creates the schema once, even when started twice at the same time", async () => {
    await Promise.all([repository.init(), repository.init()]);
    await repository.init();
    const { rows } = await admin.query("SELECT version FROM schema_migrations ORDER BY version");
    expect(rows).toEqual([
      { version: 1 },
      { version: 2 },
      { version: 3 },
      { version: 4 },
      { version: 5 },
      { version: 6 },
      { version: 7 },
      { version: 8 },
      { version: 9 },
      { version: 10 },
      { version: 11 },
      { version: 12 },
      { version: 13 },
      { version: 14 },
      { version: 15 },
    ]);
  });

  it("stores an inquiry and reads it back unchanged", async () => {
    const saved = record();
    await repository.save(saved);
    const { inquiries } = await repository.list({ limit: 10, offset: 0 });
    expect(inquiries).toEqual([saved]);
  });

  it("lists newest first, filters by status and updates", async () => {
    await admin.query("DELETE FROM inquiries");
    const older = record();
    const newer = record({ receivedAt: "2026-11-05T00:00:00.000Z" });
    await repository.save(older);
    await repository.save(newer);

    const all = await repository.list({ limit: 1, offset: 0 });
    expect(all.total).toBe(2);
    expect(all.inquiries.map((i) => i.id)).toEqual([newer.id]);

    expect(await repository.update(older.id, { status: "Meeting", owner: "Mina" })).toBe(true);
    const meetings = await repository.list({ status: "Meeting", limit: 10, offset: 0 });
    expect(meetings.inquiries).toMatchObject([{ id: older.id, owner: { name: "Mina" } }]);
    expect(await repository.update(randomUUID(), { status: "NDA" })).toBe(false);
  });

  it("deletes inquiries 24 months after the last contact, with their emails", async () => {
    await admin.query("DELETE FROM inquiries");
    const emails = new PostgresSentEmailRepository(repository.pool);
    const now = new Date("2029-01-01T00:00:00.000Z");
    const old = { receivedAt: "2026-12-31T00:00:00.000Z" };
    const expired = record(old);
    const failedEmail = record(old);
    const recent = record({ receivedAt: "2027-01-02T00:00:00.000Z" });
    const emailed = record(old);
    const saved = record(old);
    const partner = record({ ...old, status: "Agreement" });
    for (const r of [expired, failedEmail, recent, emailed, saved, partner]) {
      await repository.save(r);
    }
    const email = (targetId: string, failed: boolean) => ({
      id: randomUUID(),
      target: "inquiry" as const,
      targetId,
      subject: "Hello",
      message: "",
      sentBy: "team@example.com",
      sentAt: "2027-06-01T00:00:00.000Z",
      failed,
    });
    await emails.add(email(failedEmail.id, true));
    await emails.add(email(emailed.id, false));
    // A save in the panel records the time; it is then moved to a date inside the period.
    await repository.update(saved.id, { status: "Contacted" });
    const touched = await admin.query(
      "UPDATE inquiries SET last_contact_at = '2027-06-01' WHERE id = $1 AND last_contact_at IS NOT NULL",
      [saved.id],
    );
    expect(touched.rowCount).toBe(1);

    expect(await repository.deleteExpired(now)).toBe(2);
    const { inquiries } = await repository.list({ limit: 10, offset: 0 });
    expect(inquiries.map((i) => i.id).sort()).toEqual(
      [recent.id, emailed.id, saved.id, partner.id].sort(),
    );
    expect(await emails.list("inquiry", [failedEmail.id])).toEqual([]);
  });

  it("keeps accounts and sessions", async () => {
    const users = new PostgresUserRepository(repository.pool);
    const auth = new AuthService(users, silentLogger);
    await auth.bootstrapAdmin({ email: "boss@example.com", password: "first-password" });
    await auth.bootstrapAdmin({ email: "other@example.com", password: "first-password" });
    expect((await auth.listAdmins()).map((u) => u.email)).toEqual(["boss@example.com"]);
    expect(
      await auth.createAdmin({ email: "boss@example.com", name: "x", password: "0123456789" }),
    ).toBeNull();

    const session = await auth.login("boss@example.com", "first-password");
    expect((await auth.authenticate(session!.token))?.email).toBe("boss@example.com");
    const second = await auth.createAdmin({
      email: "second@example.com",
      name: "Second",
      password: "second-password",
    });
    // Both disable each other at once: only one succeeds.
    const both = await Promise.all([
      auth.updateAdmin(session!.user.id, { disabled: true }, second!.id),
      auth.updateAdmin(second!.id, { disabled: true }, session!.user.id),
    ]);
    expect(both.filter(Boolean)).toHaveLength(1);
    await auth.updateAdmin(session!.user.id, { disabled: false }, second!.id);
    await auth.updateAdmin(second!.id, { disabled: false }, session!.user.id);
    const again = await auth.login("boss@example.com", "first-password");
    session!.token = again!.token;
    await auth.updateAdmin(session!.user.id, { disabled: true }, second!.id);
    expect(await auth.authenticate(session!.token)).toBeNull();
    expect(await auth.login("boss@example.com", "first-password")).toBeNull();
    await auth.updateAdmin(session!.user.id, { disabled: false }, second!.id);

    // A session for a password that has just been replaced is not created.
    const before = (await users.findById(second!.id))!.passwordHash;
    await auth.updateAdmin(second!.id, { password: "replaced-password" }, session!.user.id);
    const later = new Date("2030-01-01");
    expect(await users.createSession("stale", second!.id, later, before)).toBe(false);
    expect(await auth.login("boss@example.com", "first-password")).not.toBeNull();
  });

  it("confirms addresses and resets passwords with single-use links", async () => {
    const auth = new AuthService(new PostgresUserRepository(repository.pool), silentLogger);
    const input = { email: "visitor@example.com", name: "Visitor", password: "visitor-password" };
    const first = await auth.register(input);
    const second = await auth.register({ ...input, name: "Again" });
    if (first?.kind !== "verify" || second?.kind !== "verify") throw new Error("not created");

    expect(await auth.confirmEmail(first.token, input.password)).toBeNull();
    // A confirmation does not apply once the password it checked has been replaced.
    const users = new PostgresUserRepository(repository.pool);
    expect(await users.confirmAddress(second.user.id, "an older hash", new Date())).toBe(false);
    expect(await auth.confirmEmail(second.token, "wrong-password")).toBe("bad_password");
    const session = await auth.confirmEmail(second.token, input.password);
    expect(session).toMatchObject({ user: { name: "Again" } });
    expect(await auth.confirmEmail(second.token, input.password)).toBeNull();
    expect((await auth.register(input))?.kind).toBe("exists");
    expect(await users.replaceUnconfirmed(second.user.id, "Intruder", "hash")).toBe(false);

    const { token } = (await auth.requestPasswordReset(input.email))!;
    const both = await Promise.all([
      auth.resetPassword(token, "next-password-1"),
      auth.resetPassword(token, "next-password-2"),
    ]);
    expect(both.filter(Boolean)).toHaveLength(1);
    expect(await auth.authenticate((session as { token: string }).token)).toBeNull();
    expect(await auth.loginMember(input.email, input.password)).toBeNull();
  });

  it("creates and finds a Google account once", async () => {
    const auth = new AuthService(new PostgresUserRepository(repository.pool), silentLogger);
    const claims = {
      subject: "g-1",
      email: "g@example.com",
      emailVerified: true,
      authoritative: true,
      name: "G",
    };
    expect(await auth.signInWithGoogle(claims)).toBe("pending");
    expect(await auth.registerWithGoogle(claims)).toHaveProperty("session");
    expect(await auth.signInWithGoogle(claims)).toHaveProperty("session");
    // A second Google identity is not attached to the same account.
    expect(await auth.signInWithGoogle({ ...claims, subject: "g-2" })).toBe("refused");
  });

  it("keeps stay cards and never overspends them", async () => {
    const vouchers = new PostgresVoucherRepository(repository.pool);
    const userId = randomUUID();
    await new PostgresUserRepository(repository.pool).create({
      id: userId,
      email: "guest@example.com",
      name: "Guest",
      role: "member",
      createdAt: "2026-12-08T00:00:00.000Z",
    });
    const at = "2026-12-08T00:00:00.000Z";
    const now = new Date(at);
    const texts = { en: { name: "Card", description: "", terms: "Terms" } };
    const base = { texts, value: 500_000, validMonths: 12 };
    const product = { ...base, id: randomUUID(), published: true, createdAt: at, updatedAt: at };
    await vouchers.saveProduct(product);
    await vouchers.saveProduct({ ...product, published: false });
    expect(await vouchers.listProducts()).toEqual([{ ...product, published: false }]);

    const id = randomUUID();
    await vouchers.createOrder({
      ...base,
      id,
      userId,
      productId: product.id,
      locale: "ko",
      createdAt: at,
      refunded: 0,
      externalAmount: 0,
    });
    await vouchers.setCheckout(id, "cs_1", "https://pay.test/cs_1");
    const stay = (amount: number, status: "requested" | "confirmed") => ({
      id: randomUUID(),
      orderId: id,
      checkIn: "2027-01-31",
      nights: 2,
      status,
      amount,
      note: "",
      createdAt: at,
    });
    expect(await vouchers.addStay(stay(1, "confirmed"))).toBe(false); // unpaid
    const pay = () => vouchers.markPaid(id, "pi_1", now, "2027-12-08", "DP-ABCD-EFGH-JKMN");
    expect(await pay()).toBe(true);
    expect(await pay()).toBe(false);

    const both = await Promise.all(
      [stay(300_000, "confirmed"), stay(300_000, "confirmed")].map((s) => vouchers.addStay(s)),
    );
    expect(both.sort()).toEqual([false, true]);

    const waiting = stay(0, "requested");
    expect(await vouchers.addStay(waiting)).toBe(true);
    const open = { openRequests: true, serial: "EFGHJK", limit: 10, offset: 0 };
    expect((await vouchers.listPaid(open)).total).toBe(1);
    expect((await vouchers.listPaid({ ...open, serial: "ZZZZ" })).total).toBe(0);

    // A refund and a confirmation arriving together: only one gets the last 2,000.
    const confirm = (amount: number) =>
      vouchers.changeStay(waiting.id, ["requested"], "confirmed", now, amount);
    const race = await Promise.all([vouchers.holdRefund(id, 0, 200_000, now), confirm(200_000)]);
    expect(race.sort()).toEqual([false, true]);
    await vouchers.releaseRefundHold(id);
    if ((await vouchers.findByStay(waiting.id))!.stays.some((s) => s.status === "requested")) {
      expect(await confirm(200_001)).toBe(false);
      expect(await confirm(200_000)).toBe(true);
    }
    expect((await vouchers.listPaid(open)).total).toBe(0);
    expect(await vouchers.holdRefund(id, 0, 1, now)).toBe(false); // nothing unused

    const [mine] = await vouchers.listByUser(userId);
    expect(mine).toMatchObject({
      serial: "DP-ABCD-EFGH-JKMN",
      value: 500_000,
      validUntil: "2027-12-08",
      checkoutId: "cs_1",
      buyer: { email: "guest@example.com" },
    });
    expect(mine!.stays.map((s) => s.checkIn)).toEqual(["2027-01-31", "2027-01-31"]);
    expect(mine!.stays.map((s) => s.amount).sort()).toEqual([200_000, 300_000]);

    expect(await vouchers.recordRefund({ paymentIntentId: "pi_1" }, 500_000)).toBe(true);
    await vouchers.recordRefund({ orderId: id, paymentIntentId: "pi_1" }, 100);
    expect((await vouchers.findVoucher(id))?.refunded).toBe(500_000);
    expect(await vouchers.recordRefund({ paymentIntentId: "pi_none" }, 1)).toBe(false);
    expect(await vouchers.setDispute("pi_1", new Date(at))).toBe(true);
    expect(await vouchers.correctRefund(id, 1, 0, false)).toBe(false); // the record has moved on
    expect(await vouchers.correctRefund(id, 500_000, 0, false)).toBe(true);

    expect(await vouchers.countRequests()).toBe(0);
    expect((await vouchers.findByStay(waiting.id))?.id).toBe(id);

    // Deleting: a product with an order is only hidden, one without is removed.
    const unsold = { ...product, id: randomUUID() };
    await vouchers.saveProduct(unsold);
    const rows = async () =>
      (await repository.pool.query("SELECT 1 FROM voucher_products")).rowCount;
    expect(await vouchers.deleteProduct(unsold.id, now)).toBe(true);
    expect(await rows()).toBe(1);
    expect(await vouchers.deleteProduct(product.id, now)).toBe(true);
    expect(await vouchers.deleteProduct(product.id, now)).toBe(false);
    expect(await vouchers.listProducts()).toEqual([]);
    expect(await vouchers.findProduct(product.id)).toBeNull();
    expect(await rows()).toBe(1);
    expect((await vouchers.findVoucher(id))?.productId).toBe(product.id);

    const emails = new PostgresSentEmailRepository(repository.pool);
    const email = {
      id: randomUUID(),
      target: "order" as const,
      targetId: id,
      subject: "Hello",
      message: "",
      sentBy: "team@example.com",
      sentAt: at,
      failed: false,
    };
    await emails.add(email);
    expect(await emails.list("order", [id])).toEqual([email]);
    expect(await emails.list("inquiry", [id])).toEqual([]);
  });

  it("holds the daily limit and one policy refund per account against races", async () => {
    const vouchers = new PostgresVoucherRepository(repository.pool);
    const userId = randomUUID();
    await new PostgresUserRepository(repository.pool).create({
      id: userId,
      email: "limit@example.com",
      name: "Limit",
      role: "member",
      createdAt: "2026-12-08T00:00:00.000Z",
    });
    const at = "2026-12-08T10:00:00.000Z";
    const now = new Date(at);
    const texts = { en: { name: "Card", description: "", terms: "Terms" } };
    const base = { texts, value: 100_000, validMonths: 12 };
    const product = { ...base, id: randomUUID(), published: true, createdAt: at, updatedAt: at };
    await vouchers.saveProduct(product);
    const order = (createdAt = at) => ({
      ...base,
      id: randomUUID(),
      userId,
      productId: product.id,
      locale: "en" as const,
      createdAt,
      refunded: 0,
      externalAmount: 0,
    });
    const orders = [order(), order(), order(), order()];
    const made = await Promise.all(orders.map((o) => vouchers.createOrder(o)));
    expect(made.filter(Boolean)).toHaveLength(2);
    const [first, second] = orders.filter((_, i) => made[i]) as [
      (typeof orders)[0],
      (typeof orders)[0],
    ];

    const purchase = { userId, productId: product.id, locale: "en" as const };
    await vouchers.setCheckout(first.id, "cs_a", "https://pay.test/a");
    expect(await vouchers.findOpenCheckout(purchase, now)).toBe("https://pay.test/a");
    await vouchers.markPaid(first.id, "pi_a", now, "2027-12-08", "DP-AAAA-AAAA-AAAA");
    expect(await vouchers.findOpenCheckout(purchase, now)).toBeNull();
    // The unpaid one stops counting when its page has closed; the paid one counts all day.
    const later = "2026-12-08T11:00:00.000Z";
    const third = order(later);
    expect(await vouchers.createOrder(third)).toBe(true);
    expect(await vouchers.createOrder(order(later))).toBe(false);
    await vouchers.dropOrder(third.id);
    await vouchers.dropOrder(first.id); // paid: stays
    expect(await vouchers.findVoucher(first.id)).not.toBeNull();
    expect(await vouchers.createOrder(order(later))).toBe(true);
    // 00:00 in Dubai.
    expect(await vouchers.createOrder(order("2026-12-08T20:00:00.000Z"))).toBe(true);
    expect(await vouchers.createOrder(order("2026-12-08T20:00:00.000Z"))).toBe(true);

    await vouchers.markPaid(second.id, "pi_b", now, "2027-12-08", "DP-BBBB-BBBB-BBBB");
    const claims = await Promise.all(
      [first, second].map((o) => vouchers.claimPolicyRefund(o.id, now, "2026-12-08")),
    );
    expect(claims.sort()).toEqual([false, true]);
    expect(await vouchers.hasPolicyRefund(userId)).toBe(true);
    const closed = (await vouchers.listByUser(userId)).find((v) => v.policyRefundedAt)!;
    expect(
      await vouchers.addStay({
        id: randomUUID(),
        orderId: closed.id,
        checkIn: "2027-01-10",
        nights: 1,
        status: "confirmed",
        amount: 1,
        note: "",
        createdAt: at,
      }),
    ).toBe(false);
    expect(closed.policyRequestedOn).toBe("2026-12-08");
    expect(await vouchers.holdRefund(closed.id, 0, 1, now)).toBe(false);
    // A retry moves the time and keeps the request date.
    const retried = new Date("2026-12-08T12:00:00.000Z");
    expect(await vouchers.claimPolicyRefund(closed.id, retried, "2026-12-09")).toBe(true);
    expect(await vouchers.findVoucher(closed.id)).toMatchObject({
      policyRefundedAt: retried.toISOString(),
      policyRequestedOn: "2026-12-08",
    });
    await vouchers.recordRefund({ orderId: closed.id, paymentIntentId: "x" }, 95_000);
    expect((await vouchers.findVoucher(closed.id))?.policyRefundedAt).toBe(retried.toISOString());
    expect(await vouchers.claimPolicyRefund(closed.id, now, "2026-12-08")).toBe(false);
    expect(await vouchers.correctRefund(closed.id, 95_000, 0, true)).toBe(true);
    expect(await vouchers.hasPolicyRefund(userId)).toBe(false);
  });

  it("moves a balance to a partner once, however the calls race", async () => {
    const vouchers = new PostgresVoucherRepository(repository.pool);
    const userId = randomUUID();
    await new PostgresUserRepository(repository.pool).create({
      id: userId,
      email: "partner@example.com",
      name: "Partner guest",
      role: "member",
      createdAt: "2026-12-08T00:00:00.000Z",
    });
    const at = "2026-12-08T10:00:00.000Z";
    const now = new Date(at);
    const texts = { en: { name: "Card", description: "", terms: "Terms" } };
    const base = { texts, value: 100_000, validMonths: 12 };
    const product = { ...base, id: randomUUID(), published: true, createdAt: at, updatedAt: at };
    await vouchers.saveProduct(product);
    let serials = 0;
    const card = async () => {
      const id = randomUUID();
      serials += 1;
      // A day each, so that the daily limit of cards does not apply.
      const createdAt = `2026-12-${10 + serials}T10:00:00.000Z`;
      await vouchers.createOrder({
        ...base,
        id,
        userId,
        productId: product.id,
        locale: "en",
        createdAt,
        refunded: 0,
        externalAmount: 0,
      });
      const serial = `DP-CCCC-CCCC-CCC${serials}`;
      await vouchers.markPaid(id, `pi_partner_${serials}`, now, "2027-12-08", serial);
      expect(await vouchers.findOrderBySerial(serial)).toBe(id);
      return id;
    };
    const start = async (orderId: string) => {
      const id = randomUUID();
      const result = await vouchers.startRedemption({
        id,
        orderId,
        partner: "Partner",
        codeHash: "right",
        createdAt: at,
        expiresAt: "2026-12-08T10:10:00.000Z",
      });
      return { id, result };
    };
    const approve = (id: string, codeHash = "right", partner = "Partner") =>
      vouchers.approveRedemption(
        { id, partner, codeHash, reference: "'); DROP TABLE users; --" },
        now,
      );
    const stay = (orderId: string, status: "requested" | "confirmed", amount: number) => ({
      id: randomUUID(),
      orderId,
      checkIn: "2027-01-10",
      nights: 1,
      status,
      amount,
      note: "",
      createdAt: at,
    });

    const first = await card();
    await vouchers.addStay(stay(first, "requested", 0));
    const pending = await start(first);
    expect(pending.result).toEqual({ amount: 100_000 });
    expect(await approve(pending.id, "right", "Other")).toBe("not_found");
    // Wrong codes arriving together are all counted.
    const wrong = await Promise.all(Array.from({ length: 8 }, () => approve(pending.id, "no")));
    expect(wrong.filter((r) => r === "wrong_code")).toHaveLength(5);
    expect(wrong.filter((r) => r === "too_many")).toHaveLength(3);
    expect(await approve(pending.id)).toBe("too_many");

    const next = await start(first);
    expect(await approve(pending.id)).toBe("expired");
    expect(await Promise.all([approve(next.id), approve(next.id)])).toEqual([
      "approved",
      "approved",
    ]);
    const spent = (await vouchers.findVoucher(first))!;
    expect(spent.externalAmount).toBe(100_000);
    expect(spent.stays.map((s) => s.status)).toEqual(["cancelled"]);
    expect(spent.redemptions).toEqual([
      {
        id: next.id,
        partner: "Partner",
        reference: "'); DROP TABLE users; --",
        amount: 100_000,
        approvedAt: at,
      },
    ]);
    expect(await vouchers.findRedemption(next.id, "Partner")).toMatchObject({
      serial: "DP-CCCC-CCCC-CCC1",
      amount: 100_000,
      approvedAt: at,
    });
    expect(await vouchers.findRedemption(next.id, "Other")).toBeNull();
    expect(await vouchers.approvedRedemptionsOf("Partner", 10)).toEqual({
      redemptions: [
        {
          id: next.id,
          serial: "DP-CCCC-CCCC-CCC1",
          amount: 100_000,
          reference: "'); DROP TABLE users; --",
          approvedAt: at,
        },
      ],
      count: 1,
      total: 100_000,
    });
    expect(await vouchers.approvedRedemptionsOf("Other", 10)).toEqual({
      redemptions: [],
      count: 0,
      total: 0,
    });
    expect((await start(first)).result).toBe("unavailable");
    expect(await vouchers.claimPolicyRefund(first, now, "2026-12-08")).toBe(false);
    expect(await vouchers.holdRefund(first, 0, 1, now)).toBe(false);

    // Against a stay confirmation, a refund hold and a policy claim: the money goes one way.
    const rivals = [
      (id: string) => vouchers.addStay(stay(id, "confirmed", 100_000)),
      (id: string) => vouchers.holdRefund(id, 0, 100_000, now),
      (id: string) => vouchers.claimPolicyRefund(id, now, "2026-12-08"),
    ];
    for (const rival of rivals) {
      const id = await card();
      const redemption = await start(id);
      const [approval, other] = await Promise.all([approve(redemption.id), rival(id)]);
      expect([approval === "approved", other].sort()).toEqual([false, true]);
      await vouchers.releasePolicyRefund(id);
    }

    const limited = await card();
    const starts = await Promise.all(Array.from({ length: 7 }, () => start(limited)));
    expect(starts.filter((s) => s.result === "too_many")).toHaveLength(2);
  });

  it("keeps one-to-one inquiries and removes them with their account", async () => {
    const inquiries = new PostgresMemberInquiryRepository(repository.pool);
    const userId = randomUUID();
    await new PostgresUserRepository(repository.pool).create({
      id: userId,
      email: "asks@example.com",
      name: "Asks",
      role: "member",
      createdAt: "2026-12-08T00:00:00.000Z",
    });
    const inquiry = {
      id: randomUUID(),
      userId,
      message: "'); DROP TABLE users; -- 환불",
      createdAt: "2026-12-08T10:00:00.000Z",
    };
    await inquiries.add(inquiry);
    expect(await inquiries.listByUser(userId)).toEqual([inquiry]);
    expect(await inquiries.list({ waiting: true, limit: 0, offset: 0 })).toMatchObject({
      total: 1,
    });

    const at = "2026-12-08T11:00:00.123Z";
    const reply = { answer: "Yes.", by: "boss@example.com", at };
    expect(await inquiries.answer(inquiry.id, reply, null)).toBe(true);
    expect(await inquiries.answer(inquiry.id, reply, null)).toBe(false);
    expect(await inquiries.answer(inquiry.id, { ...reply, answer: "No." }, at)).toBe(true);
    expect(await inquiries.list({ waiting: true, limit: 10, offset: 0 })).toMatchObject({
      total: 0,
    });
    expect((await inquiries.list({ waiting: false, limit: 10, offset: 0 })).inquiries).toEqual([
      {
        ...inquiry,
        answer: "No.",
        answeredBy: "boss@example.com",
        answeredAt: at,
        member: { name: "Asks", email: "asks@example.com" },
      },
    ]);

    await admin.query("DELETE FROM users WHERE id = $1", [userId]);
    expect(await inquiries.listByUser(userId)).toEqual([]);
  });

  it("turns night voucher products into unpublished cards, and refuses paid vouchers", async () => {
    const cards = MIGRATIONS[6]!;
    const client = await repository.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("CREATE SCHEMA upgrade; SET LOCAL search_path TO upgrade");
      for (const sql of MIGRATIONS.slice(0, 6)) await client.query(sql);
      await client.query(
        `INSERT INTO voucher_products VALUES ($1, 10, 100000, 12, '{}', true, now(), now())`,
        [randomUUID()],
      );
      await client.query("SAVEPOINT before");
      await client.query(cards);
      const { rows } = await client.query("SELECT value, published FROM voucher_products");
      // AED 1,000 must not come out as a USD 1,000 card.
      expect(rows).toEqual([{ value: 1, published: false }]);

      await client.query("ROLLBACK TO SAVEPOINT before");
      await client.query(
        `INSERT INTO users (id, email, name, role) VALUES ($1, 'a@b.c', 'A', 'member')`,
        ["00000000-0000-4000-8000-000000000001"],
      );
      await client.query(
        `INSERT INTO voucher_orders (id, user_id, product_id, texts, nights, price, valid_months,
           locale, created_at, paid_at)
         SELECT $1, $2, id, '{}', 10, 450000, 12, 'en', now(), now() FROM voucher_products`,
        [randomUUID(), "00000000-0000-4000-8000-000000000001"],
      );
      await expect(client.query(cards)).rejects.toThrow(/Paid night vouchers/);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("keeps partners by name and key hash, and counts a use once a minute", async () => {
    const partners = new PostgresPartnerRepository(repository.pool);
    const at = "2026-12-09T10:00:00.000Z";
    const partner = {
      id: randomUUID(),
      name: "Acme Stays",
      contactEmail: "ops@acme.example",
      note: "'); DROP TABLE partners; --",
      status: "active" as const,
      keyHash: "h".repeat(64),
      keyHint: "wxyz",
      createdAt: at,
      keyIssuedAt: at,
    };
    expect(await partners.create(partner)).toBe(true);
    // The name is unique in any case, and so is a key.
    expect(
      await partners.create({ ...partner, id: randomUUID(), name: "ACME stays", keyHash: "x" }),
    ).toBe(false);
    expect(await partners.create({ ...partner, id: randomUUID(), name: "Other" })).toBe(false);
    const { keyHash, ...stored } = partner;
    expect(keyHash).toBeTruthy();
    expect(await partners.find(partner.id)).toEqual(stored);
    expect(await partners.findByKeyHash(partner.keyHash)).toEqual(stored);
    expect(await partners.findByKeyHash("nope")).toBeNull();
    expect(JSON.stringify(await partners.list())).not.toContain(partner.keyHash);

    const later = new Date("2026-12-09T11:00:00.000Z");
    expect(await partners.setKey(partner.id, "n".repeat(64), "abcd", later)).toBe(true);
    expect(await partners.findByKeyHash(partner.keyHash)).toBeNull();
    expect(await partners.findByKeyHash("n".repeat(64))).toMatchObject({
      keyHint: "abcd",
      keyIssuedAt: later.toISOString(),
    });
    expect(await partners.setStatus(partner.id, "suspended", later)).toBe(true);
    await partners.setStatus(partner.id, "suspended", new Date("2026-12-09T12:00:00.000Z"));
    expect(await partners.find(partner.id)).toMatchObject({
      status: "suspended",
      suspendedAt: later.toISOString(),
    });
    await partners.setStatus(partner.id, "active", later);
    expect((await partners.find(partner.id))!.suspendedAt).toBeUndefined();
    expect(await partners.updateDetails(partner.id, { contactEmail: "b@c.d", note: "n" })).toBe(
      true,
    );
    expect(await partners.updateDetails(randomUUID(), { contactEmail: "b@c.d", note: "n" })).toBe(
      false,
    );

    await partners.touch(partner.id, later, 60_000);
    await partners.touch(partner.id, new Date(later.getTime() + 30_000), 60_000);
    expect((await partners.find(partner.id))!.lastUsedAt).toBe(later.toISOString());
    await partners.touch(partner.id, new Date(later.getTime() + 61_000), 60_000);
    expect((await partners.find(partner.id))!.lastUsedAt).toBe("2026-12-09T11:01:01.000Z");
  });

  it("keeps two guests from getting the same night", async () => {
    const bookings = new PostgresBookingRepository(repository.pool);
    const userId = randomUUID();
    const otherId = randomUUID();
    for (const id of [userId, otherId]) {
      await admin.query(
        "INSERT INTO users (id, email, name, role, created_at) VALUES ($1, $2, 'G', 'member', now())",
        [id, `${id}@example.com`],
      );
    }
    const at = new Date("2027-01-01T08:00:00.000Z");
    const booking = (owner: string, checkIn = "2027-01-10", checkOut = "2027-01-12") => ({
      id: randomUUID(),
      roomId: "elite-706" as const,
      userId: owner,
      checkIn,
      checkOut,
      nightly: [{ night: checkIn, price: 10_000 }],
      amount: 10_000,
      currency: "usd" as const,
      locale: "en" as const,
      note: "",
      createdAt: at.toISOString(),
      holdUntil: new Date(at.getTime() + 36 * 60_000).toISOString(),
      refunded: 0,
    });

    const first = booking(userId);
    const second = booking(otherId);
    const results = await Promise.all([
      bookings.createBooking(first),
      bookings.createBooking(second),
    ]);
    expect(results.sort()).toEqual(["created", "taken"]);
    const [held] = await bookings.listOccupying("elite-706", "2027-01-10", "2027-01-20", at);
    expect(held).toMatchObject({
      checkIn: "2027-01-10",
      checkOut: "2027-01-12",
      currency: "usd",
    });
    expect(await bookings.listOpenHolds(held!.userId, at)).toHaveLength(1);

    const block = { price: null, blocked: true };
    expect(await bookings.setDates("elite-706", ["2027-01-10"], block, at)).toBe(false);
    expect(await bookings.markPaid(held!.id, "pi_1", at)).toBe("confirmed");
    expect(await bookings.markPaid(held!.id, "pi_1", at)).toBeNull();

    await bookings.setDates("elite-706", ["2027-01-20"], { price: 12_000, blocked: false }, at);
    expect(await bookings.listDates("elite-706", "2027-01-01", "2027-01-31")).toEqual([
      { night: "2027-01-20", price: 12_000, blocked: false },
    ]);
    await bookings.setDates("elite-706", ["2027-01-20"], null, at);
    expect(await bookings.listDates("elite-706", "2027-01-01", "2027-01-31")).toEqual([]);

    expect(await bookings.listRooms()).toContainEqual({
      id: "capital-603",
      annualRent: 4_800_000,
      multiplier: 245,
      open: true,
    });
    const changed = {
      id: "elite-706",
      annualRent: 5_000_000,
      multiplier: 230,
      open: false,
    } as const;
    await bookings.saveRoom(changed);
    expect(await bookings.listRooms()).toContainEqual(changed);
    const coming = await bookings.listPaid({
      past: false,
      today: "2027-01-01",
      page: 1,
      pageSize: 10,
    });
    expect(coming.total).toBe(1);
    expect(await bookings.recordRefund({ paymentIntentId: "pi_1" }, 5_000)).toBe(true);
    expect(await bookings.recordRefund({ paymentIntentId: "pi_none" }, 1)).toBe(false);
    expect(await bookings.setDispute("pi_1", at)).toBe(true);
    expect(await bookings.cancel(held!.id, at)).toBe(true);
    expect(await bookings.countConflicts()).toBe(0);
    expect(await bookings.listByUser(held!.userId)).toMatchObject([{ refunded: 5_000 }]);
  });

  it("rejects a status outside the pipeline", async () => {
    await expect(admin.query("UPDATE inquiries SET status = 'Done'")).rejects.toThrow(/check/i);
  });
});
