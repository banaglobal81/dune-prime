import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { MemoryMemberInquiryRepository } from "@dune-prime/core/adapters/member-inquiries";
import { MemoryUserRepository } from "@dune-prime/core/adapters/memory-users";
import { MemoryVoucherRepository } from "@dune-prime/core/adapters/memory-vouchers";
import { MEMBER_MESSAGE_MAX as SERVER_MAX } from "@dune-prime/core/domain/member-inquiry";
import { AuthService } from "@dune-prime/core/services/AuthService";
import { hashPassword } from "@dune-prime/core/services/password";
import { VoucherService } from "@dune-prime/core/services/VoucherService";
import { silentLogger } from "@dune-prime/core/testing/fakes";

import { MEMBER_MESSAGE_MAX } from "../src/lib/member-inquiries";
import { createMemberInquiryHandlers } from "../src/server/member-inquiries";

const PASSWORD = "correct-horse-battery";
const URL_ = "http://site.test/api/member-inquiries/";

let app: ReturnType<typeof createMemberInquiryHandlers>;
let cookie: string;
let own: string;
let others: string;

beforeEach(async () => {
  const users = new MemoryUserRepository();
  const auth = new AuthService(users, silentLogger);
  const cards = new MemoryVoucherRepository(async (id) => users.findById(id));
  const passwordHash = await hashPassword(PASSWORD);
  const at = new Date().toISOString();

  /** A confirmed member with one paid card. */
  async function member(email: string, serial: string) {
    const id = randomUUID();
    await users.create({
      id,
      email,
      name: "Member",
      role: "member",
      passwordHash,
      emailVerifiedAt: at,
      createdAt: at,
    });
    const orderId = randomUUID();
    await cards.createOrder({
      id: orderId,
      userId: id,
      productId: randomUUID(),
      texts: { en: { name: "Card", description: "", terms: "Terms" } },
      value: 75_000,
      validMonths: 12,
      locale: "en",
      createdAt: at,
      refunded: 0,
      externalAmount: 0,
    });
    await cards.markPaid(orderId, `pi_${serial}`, new Date(), "2099-01-01", serial);
    return orderId;
  }

  own = await member("me@example.com", "DP-AAAA-AAAA-AAAA");
  others = await member("you@example.com", "DP-BBBB-BBBB-BBBB");
  const session = await auth.login("me@example.com", PASSWORD);
  cookie = `dp_member=${session!.token}`;
  // No payment gateway: inquiries do not depend on cards being on sale.
  app = createMemberInquiryHandlers({
    auth,
    vouchers: new VoucherService(cards, silentLogger),
    memberInquiries: new MemoryMemberInquiryRepository(async (id) => users.findById(id)),
    logger: silentLogger,
    secureCookies: false,
  });
});

const send = (body: object, headers: Record<string, string> = {}) =>
  app.send(
    new Request(URL_, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie, ...headers },
      body: JSON.stringify(body),
    }),
  );
const list = async () => (await app.list(new Request(URL_, { headers: { cookie } }))).json();

describe("one-to-one inquiries", () => {
  it("needs a session and a JSON request", async () => {
    expect((await app.list(new Request(URL_))).status).toBe(401);
    expect((await send({ message: "Hi" }, { cookie: "" })).status).toBe(401);
    expect((await send({ message: "Hi" }, { "Content-Type": "text/plain" })).status).toBe(415);
  });

  it("stores an inquiry about the member's own card only", async () => {
    expect((await send({ message: "Mine?", orderId: others })).status).toBe(409);
    expect((await send({ message: "  Refund, please.\r\n", orderId: own })).status).toBe(201);
    expect((await send({ message: "A question" })).status).toBe(201);
    expect(await list()).toMatchObject({
      cards: [{ id: own, serial: "DP-AAAA-AAAA-AAAA", name: "Card" }],
      inquiries: [
        { message: "A question", cardSerial: "", answer: "" },
        { message: "Refund, please.", cardSerial: "DP-AAAA-AAAA-AAAA" },
      ],
    });
  });

  it("limits the length and the number of requests", async () => {
    expect(MEMBER_MESSAGE_MAX).toBe(SERVER_MAX);
    expect((await send({ message: " " })).status).toBe(400);
    expect((await send({ message: "a".repeat(MEMBER_MESSAGE_MAX + 1) })).status).toBe(400);
    for (let i = 0; i < 8; i++) expect((await send({ message: "Hi" })).status).toBe(201);
    expect((await send({ message: "Hi" })).status).toBe(429);
  });
});
