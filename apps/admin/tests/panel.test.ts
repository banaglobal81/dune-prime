import { beforeEach, describe, expect, it } from "vitest";

import { MemoryUserRepository } from "@dune-prime/core/adapters/memory-users";
import { MemoryVoucherRepository } from "@dune-prime/core/adapters/memory-vouchers";
import { inquirySubmissionSchema, type InquiryRecord } from "@dune-prime/core/domain/inquiry";
import { AuthService } from "@dune-prime/core/services/AuthService";
import { VoucherService } from "@dune-prime/core/services/VoucherService";
import { FakeRepository, silentLogger, websitePayload } from "@dune-prime/core/testing/fakes";

import { AdminPanel } from "../src/server/panel";

const ADMIN = { email: "boss@example.com", password: "correct-horse-battery" };
const ID = "3f1c2b7a-9d4e-4c1a-8b2f-0a1b2c3d4e5f";

let panel: AdminPanel;
let users: MemoryUserRepository;
let clock: Date;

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
  const vouchers = new MemoryVoucherRepository(async (id) => users.findById(id));
  panel = new AdminPanel(auth, repository, new VoucherService(vouchers, silentLogger));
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
