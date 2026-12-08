import { randomUUID } from "node:crypto";

import { beforeEach, describe, expect, it } from "vitest";

import { MemoryVoucherRepository } from "@dune-prime/core/adapters/memory-vouchers";
import { VoucherService } from "@dune-prime/core/services/VoucherService";
import { FakeMailer, silentLogger } from "@dune-prime/core/testing/fakes";

import { createPartnerHandlers } from "../src/server/partner";

const KEY = "a".repeat(32);
const OTHER_KEY = "b".repeat(32);
const SERIAL = "DP-AB23-CD45-EF67";
const keys = [
  { name: "Partner One", key: KEY },
  { name: "Partner Two", key: OTHER_KEY },
];

let mailer: FakeMailer;
let vouchers: VoucherService;
let app: ReturnType<typeof createPartnerHandlers>;

beforeEach(async () => {
  const cards = new MemoryVoucherRepository(async () => ({
    name: "Guest",
    email: "guest@example.com",
  }));
  const id = randomUUID();
  const at = new Date();
  await cards.createOrder({
    id,
    userId: "u1",
    productId: randomUUID(),
    texts: { en: { name: "Card", description: "", terms: "Terms" } },
    value: 50_000,
    validMonths: 12,
    locale: "ko",
    createdAt: at.toISOString(),
    refunded: 0,
    externalAmount: 0,
  });
  await cards.markPaid(id, "pi_1", at, "2099-01-01", SERIAL);
  mailer = new FakeMailer();
  vouchers = new VoucherService(cards, silentLogger);
  app = createPartnerHandlers({ keys, vouchers, mailer, logger: silentLogger });
});

const request = (body?: unknown, key = KEY, type = "application/json") =>
  new Request("http://site.test/api/partner/v1/redemptions/", {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": type },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

const result = async (response: Response) => [response.status, await response.json()];
const sentCode = () => /: (\d{6})$/m.exec(mailer.sent.at(-1)!.text)![1]!;

describe("partner API", () => {
  it("redeems a card with the emailed code", async () => {
    const start = await app.start(request({ serial: "dp ab23cd45-ef67" }));
    const pending = await start.json();
    expect(start.status).toBe(201);
    expect(pending).toEqual({
      redemptionId: expect.any(String),
      status: "pending",
      amount: 50_000,
      currency: "usd",
      expiresAt: expect.any(String),
    });
    const [email] = mailer.sent;
    expect(email!.to).toEqual(["guest@example.com"]);
    expect(email!.text).toContain("Partner One");
    expect(email!.text).toContain("DP-****-****-EF67");
    expect(email!.text).not.toContain(SERIAL);
    expect(email!.text).toContain("USD 500.00");
    const code = sentCode();
    expect(email!.subject).not.toContain(code);

    const id = pending.redemptionId as string;
    expect(await result(await app.find(request(), id))).toEqual([200, pending]);
    const body = { code, reference: "order-1" };
    const [status, approved] = await result(await app.confirm(request(body), id));
    expect(status).toBe(200);
    expect(approved).toEqual({
      redemptionId: id,
      status: "approved",
      serial: SERIAL,
      amount: 50_000,
      currency: "usd",
      reference: "order-1",
      approvedAt: expect.any(String),
    });
    expect(await result(await app.confirm(request(body), id))).toEqual([200, approved]);
    expect(await result(await app.find(request(), id))).toEqual([200, approved]);
    expect(await result(await app.start(request({ serial: SERIAL })))).toEqual([
      409,
      { error: "card_unavailable" },
    ]);
    expect((await app.find(request(undefined, OTHER_KEY), id)).status).toBe(404);
  });

  it("answers the documented errors", async () => {
    const error = async (response: Promise<Response>) => result(await response);
    for (const key of ["", "c".repeat(32), KEY.slice(1)]) {
      expect(await error(app.start(request({ serial: SERIAL }, key)))).toEqual([
        401,
        { error: "unauthorized" },
      ]);
    }
    const closed = createPartnerHandlers({ keys: [], vouchers, mailer, logger: silentLogger });
    expect((await closed.start(request({ serial: SERIAL }))).status).toBe(401);
    expect((await closed.find(request(), randomUUID())).status).toBe(401);
    expect((await closed.confirm(request({}), randomUUID())).status).toBe(401);

    const invalid = [400, { error: "invalid_request" }];
    expect(await error(app.start(request("{")))).toEqual(invalid);
    expect(await error(app.start(request({})))).toEqual(invalid);
    expect(await error(app.start(request({ serial: SERIAL }, KEY, "text/plain")))).toEqual(invalid);
    for (const body of [
      { code: "12345", reference: "r" },
      { code: "123456", reference: "" },
      { code: "123456", reference: "r".repeat(101) },
      { code: "123456", reference: "a\u0000b" },
    ]) {
      expect(await error(app.confirm(request(body), randomUUID()))).toEqual(invalid);
    }
    const missing = [404, { error: "not_found" }];
    const any = { code: "123456", reference: "r" };
    expect(await error(app.start(request({ serial: "DP-2222-2222-2222" })))).toEqual(missing);
    expect(await error(app.confirm(request(any), randomUUID()))).toEqual(missing);
    expect(await error(app.find(request(), "nonsense"))).toEqual(missing);

    const { redemptionId } = await (await app.start(request({ serial: SERIAL }))).json();
    const wrong = { code: sentCode() === "000000" ? "000001" : "000000", reference: "r" };
    for (let i = 0; i < 5; i += 1) {
      expect(await error(app.confirm(request(wrong), redemptionId))).toEqual([
        422,
        { error: "wrong_code" },
      ]);
    }
    expect(await error(app.confirm(request(wrong), redemptionId))).toEqual([
      429,
      { error: "too_many" },
    ]);
  });

  it("ends the code when it cannot be emailed", async () => {
    let id = "";
    const start = vouchers.startRedemption.bind(vouchers);
    vouchers.startRedemption = async (...args) => {
      const started = await start(...args);
      if (typeof started !== "string") id = started.id;
      return started;
    };
    mailer.fail = true;
    expect(await result(await app.start(request({ serial: SERIAL })))).toEqual([
      502,
      { error: "email_failed" },
    ]);
    expect(await (await app.find(request(), id)).json()).toMatchObject({ status: "expired" });
  });

  it("limits each partner's requests", async () => {
    for (let i = 0; i < 60; i += 1) await app.find(request(), randomUUID());
    const limited = await app.find(request(), randomUUID());
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
    expect((await app.find(request(undefined, OTHER_KEY), randomUUID())).status).toBe(404);
  });
});
