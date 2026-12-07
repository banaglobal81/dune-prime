import { Hono } from "hono";
import { beforeEach, describe, expect, it } from "vitest";

import { adminRoutes } from "./admin.js";
import { addressKey, panelClientIp } from "./client-ip.js";
import { MemoryUserRepository } from "../adapters/memory-users.js";
import { inquirySubmissionSchema, type InquiryRecord } from "../domain/inquiry.js";
import { AuthService } from "../services/AuthService.js";
import { FakeRepository, silentLogger, websitePayload } from "../test/fakes.js";

const ADMIN = { email: "boss@example.com", password: "correct-horse-battery" };
const SECRET = "panel-secret-that-is-long-enough-1234";
const ID = "3f1c2b7a-9d4e-4c1a-8b2f-0a1b2c3d4e5f";

let app: Hono;
let users: MemoryUserRepository;
let repository: FakeRepository;
let clock: Date;

beforeEach(async () => {
  clock = new Date("2026-12-07T08:00:00Z");
  users = new MemoryUserRepository();
  repository = new FakeRepository();
  const auth = new AuthService(users, silentLogger, () => clock);
  await auth.bootstrapAdmin(ADMIN);
  const submission = inquirySubmissionSchema.parse(websitePayload());
  await repository.save({
    ...submission,
    id: ID,
    receivedAt: clock.toISOString(),
    status: "New",
    owner: { name: "Unassigned" },
  } as InquiryRecord);
  app = new Hono().route(
    "/",
    adminRoutes({
      auth,
      inquiryStore: repository,
      clientIp: (c) => panelClientIp(c, SECRET),
      logger: silentLogger,
    }),
  );
});

function call(method: string, path: string, body?: unknown, token?: string) {
  return app.request(path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function signIn(email = ADMIN.email, password = ADMIN.password): Promise<string> {
  const response = await call("POST", "/auth/login", { email, password });
  return ((await response.json()) as { token: string }).token;
}

describe("sign-in", () => {
  it("accepts the email in any case and never returns the password hash", async () => {
    const response = await call("POST", "/auth/login", { ...ADMIN, email: " Boss@Example.COM " });
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain("scrypt");
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const wrong = await call("POST", "/auth/login", { ...ADMIN, password: "nope" });
    const unknown = await call("POST", "/auth/login", { ...ADMIN, email: "x@example.com" });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  const from = (ip: string, body: unknown, extra: Record<string, string> = {}) =>
    app.request("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Real-IP": ip, ...extra },
      body: JSON.stringify(body),
    });

  it("stops repeated guessing without locking the owner out elsewhere", async () => {
    for (let i = 0; i < 10; i += 1) await from("198.51.100.1", { ...ADMIN, password: "nope" });
    expect((await from("198.51.100.1", ADMIN)).status).toBe(429);
    expect((await from("198.51.100.2", ADMIN)).status).toBe(200);
  });

  it("believes the panel's visitor address only with the shared secret", async () => {
    const wrong = { ...ADMIN, password: "nope" };
    const claim = (n: number, secret: string) => ({
      "X-Panel-Client-IP": `192.0.2.${n}`,
      "X-Panel-Secret": secret,
    });
    for (let i = 0; i < 10; i += 1) await from("198.51.100.9", wrong, claim(i, "guess"));
    expect((await from("198.51.100.9", ADMIN, claim(99, "guess"))).status).toBe(429);
    expect((await from("198.51.100.9", ADMIN, claim(99, SECRET))).status).toBe(200);
  });

  it("groups IPv6 by network and ignores junk", () => {
    expect(addressKey("2001:db8:1:2:aaaa::1")).toBe(addressKey("2001:0db8:0001:0002::9"));
    expect(addressKey("::ffff:203.0.113.5")).toBe("203.0.113.5");
    expect(addressKey("x".repeat(500))).toBeUndefined();
  });

  it("limits password guesses made with a session", async () => {
    const token = await signIn();
    const guess = { currentPassword: "nope", newPassword: "a-new-long-password" };
    for (let i = 0; i < 5; i += 1) await call("POST", "/auth/password", guess, token);
    expect((await call("POST", "/auth/password", guess, token)).status).toBe(401);
    expect((await call("GET", "/auth/me", undefined, token)).status).toBe(401);
  });

  it("ends the session on sign-out and after 12 hours", async () => {
    const first = await signIn();
    await call("POST", "/auth/logout", undefined, first);
    expect((await call("GET", "/auth/me", undefined, first)).status).toBe(401);

    const second = await signIn();
    clock = new Date(clock.getTime() + 12 * 3_600_000 + 1);
    expect((await call("GET", "/auth/me", undefined, second)).status).toBe(401);
  });

  it("signs out other sessions when the password changes", async () => {
    const mine = await signIn();
    const other = await signIn();
    const change = { currentPassword: ADMIN.password, newPassword: "a-new-long-password" };
    expect((await call("POST", "/auth/password", change, mine)).status).toBe(200);
    expect((await call("GET", "/auth/me", undefined, mine)).status).toBe(200);
    expect((await call("GET", "/auth/me", undefined, other)).status).toBe(401);
  });
});

describe("admin API", () => {
  it("refuses requests without a valid session", async () => {
    for (const [method, path] of [
      ["GET", "/admin/inquiries"],
      ["PATCH", `/admin/inquiries/${ID}`],
      ["GET", "/admin/users"],
      ["POST", "/admin/users"],
    ] as const) {
      expect((await call(method, path)).status, path).toBe(401);
      expect((await call(method, path, undefined, "made-up")).status, path).toBe(401);
    }
  });

  it("refuses a signed-in member", async () => {
    const [admin] = await users.list("admin");
    await users.create({ ...admin!, id: "m1", email: "member@example.com", role: "member" });
    const token = await signIn("member@example.com");
    expect((await call("GET", "/admin/inquiries", undefined, token)).status).toBe(403);
  });

  it("lists inquiries and changes status and owner", async () => {
    const token = await signIn();
    const change = { status: "Contacted", owner: "Mina" };
    expect((await call("PATCH", `/admin/inquiries/${ID}`, change, token)).status).toBe(200);
    const list = await call("GET", "/admin/inquiries?status=Contacted", undefined, token);
    expect(await list.json()).toMatchObject({ total: 1, inquiries: [{ owner: { name: "Mina" } }] });
    const bad = await call("PATCH", `/admin/inquiries/${ID}`, { status: "Done" }, token);
    expect(bad.status).toBe(400);
  });

  it("adds a teammate, blocks them again, and protects your own account", async () => {
    const token = await signIn();
    const teammate = { email: "mina@example.com", name: "Mina", password: "mina-long-password" };
    const created = await call("POST", "/admin/users", teammate, token);
    expect(created.status).toBe(201);
    expect((await call("POST", "/admin/users", teammate, token)).status).toBe(409);

    const { user } = (await created.json()) as { user: { id: string } };
    const theirs = await signIn(teammate.email, teammate.password);
    await call("PATCH", `/admin/users/${user.id}`, { disabled: true }, token);
    expect((await call("GET", "/auth/me", undefined, theirs)).status).toBe(401);

    const [me] = await users.list("admin");
    for (const mine of [me!.id, me!.id.toUpperCase()]) {
      const self = await call("PATCH", `/admin/users/${mine}`, { disabled: true }, token);
      expect(self.status).toBe(409);
    }
  });
});
