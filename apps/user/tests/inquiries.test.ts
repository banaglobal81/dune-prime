import { describe, expect, it } from "vitest";

import { createInquiryHandler } from "../src/server/inquiries";
import { InquiryService } from "@dune-prime/core/services/InquiryService";
import { TeamNotifier } from "@dune-prime/core/services/TeamNotifier";
import {
  FakeGuard,
  FakeMailer,
  FakeRepository,
  FakeWhatsApp,
  silentLogger,
  websitePayload,
} from "@dune-prime/core/testing/fakes";

function setup(options: { allow?: boolean; max?: number } = {}) {
  const repository = new FakeRepository();
  const mailer = new FakeMailer();
  const notifier = new TeamNotifier(
    mailer,
    new FakeWhatsApp(),
    { emails: ["team@dunepr.com"], whatsapp: [] },
    silentLogger,
  );
  const inquiries = new InquiryService({
    repository,
    mailer,
    notifier,
    spamGuard: new FakeGuard(options.allow ?? true),
    owners: {},
    logger: silentLogger,
  });
  const handle = createInquiryHandler({
    inquiries,
    rateLimit: { max: options.max ?? 5, windowMs: 60_000 },
    logger: silentLogger,
  });
  const send = (init: RequestInit) =>
    handle(new Request("https://dunepr.com/api/inquiries/", init));
  return { send, repository };
}

const post = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Real-IP": "203.0.113.7", ...headers },
  body: typeof body === "string" ? body : JSON.stringify(body),
});

describe("inquiry route", () => {
  it("accepts a valid inquiry and sends no CORS headers", async () => {
    const { send, repository } = setup();
    const res = await send(post(websitePayload()));
    expect(res.status).toBe(201);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(await res.json()).toMatchObject({ ok: true });
    expect(repository.rows).toHaveLength(1);
  });

  it("returns the invalid fields", async () => {
    const { send } = setup();
    const res = await send(post(websitePayload({ email: "bad" })));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "invalid", fields: ["email"] });
  });

  it("rejects malformed JSON and other content types", async () => {
    const { send } = setup();
    expect((await send(post("{not json"))).status).toBe(400);
    expect((await send(post("x", { "Content-Type": "text/plain" }))).status).toBe(415);
  });

  it("rejects a content type that only mentions JSON", async () => {
    const { send } = setup();
    const type = { "Content-Type": "text/plain; x=application/json" };
    expect((await send(post(websitePayload(), type))).status).toBe(415);
  });

  it("rejects bodies over 32 KB", async () => {
    const { send } = setup();
    const res = await send(post(websitePayload({ message: "x".repeat(40_000) })));
    expect(res.status).toBe(413);
  });

  it("returns 403 for spam", async () => {
    const { send, repository } = setup({ allow: false });
    const res = await send(post(websitePayload()));
    expect(res.status).toBe(403);
    expect(repository.rows).toHaveLength(0);
  });

  it("rate-limits by client IP", async () => {
    const { send } = setup({ max: 2 });
    const again = () => send(post(websitePayload()));
    expect((await again()).status).toBe(201);
    expect((await again()).status).toBe(201);
    const limited = await again();
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);

    const otherClient = await send(post(websitePayload(), { "X-Real-IP": "198.51.100.2" }));
    expect(otherClient.status).toBe(201);
  });

  it("returns 503 when the inquiry cannot be stored", async () => {
    const { send, repository } = setup();
    repository.failNextSave = true;
    expect((await send(post(websitePayload()))).status).toBe(503);
  });
});
