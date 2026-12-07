import { describe, expect, it } from "vitest";

import { MemoryUserRepository } from "@dune-prime/core/adapters/memory-users";
import { PASSWORD_MIN_LENGTH as CORE_MIN_LENGTH } from "@dune-prime/core/domain/user";
import type { SpamGuard } from "@dune-prime/core/ports";
import { AuthService } from "@dune-prime/core/services/AuthService";

import { PASSWORD_MIN_LENGTH, SIGNED_IN_COOKIE } from "../src/lib/account";
import { createAuthHandlers } from "../src/server/auth";

const logger = { info: () => {}, warn: () => {}, error: () => {} };
const account = {
  name: "Mina",
  email: "mina@example.com",
  password: "a long password",
  consent: true,
};

function setup({ human = true, secureCookies = false } = {}) {
  const auth = new AuthService(new MemoryUserRepository(), logger);
  const spamGuard: SpamGuard = { name: "test", verify: async () => human };
  return { auth, app: createAuthHandlers({ auth, spamGuard, logger, secureCookies }) };
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://site.test/api/auth/", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

/** The `Cookie` header a browser would send back. */
const cookieFrom = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

const session = (cookie: string) =>
  new Request("http://site.test/api/auth/session/", { headers: { cookie } });

describe("visitor accounts", () => {
  it("signs up, shows the account and signs out", async () => {
    const { app } = setup();
    const created = await app.signup(post({ ...account, email: " Mina@Example.com " }));
    expect(created.status).toBe(201);
    const cookie = cookieFrom(created);
    expect(cookie).toContain(`${SIGNED_IN_COOKIE}=1`);

    const mine = await app.session(session(cookie));
    expect(await mine.json()).toEqual({
      ok: true,
      user: { name: "Mina", email: "mina@example.com" },
    });

    expect((await app.logout(post({}, { cookie }))).status).toBe(200);
    expect((await app.session(session(cookie))).status).toBe(401);
  });

  it("keeps the session cookie from scripts and pins it to the host in production", async () => {
    const { app } = setup({ secureCookies: true });
    const [token, flag] = (await app.signup(post(account))).headers.getSetCookie();
    expect(token).toMatch(/^__Host-dp_member=.+; HttpOnly; Path=\/; SameSite=Lax;.*; Secure$/);
    expect(flag).not.toContain("HttpOnly");
  });

  it("logs in with the right password only", async () => {
    const { app } = setup();
    await app.signup(post(account));
    const { email, password } = account;
    expect((await app.login(post({ email, password }))).status).toBe(200);
    expect((await app.login(post({ email, password: "wrong" }))).status).toBe(401);
    expect((await app.login(post({ email: "no@example.com", password }))).status).toBe(401);
  });

  it("refuses a team account and never creates one", async () => {
    const { app, auth } = setup();
    await auth.createAdmin({ ...account, email: "team@example.com" });
    const response = await app.login(
      post({ email: "team@example.com", password: account.password }),
    );
    expect(response.status).toBe(401);
    expect(response.headers.getSetCookie()).toEqual([]);

    await app.signup(post({ ...account, role: "admin" }));
    expect((await auth.listAdmins()).map((u) => u.email)).toEqual(["team@example.com"]);
  });

  it("rejects a taken email, bad fields, missing consent, bots and other content types", async () => {
    const { app } = setup();
    await app.signup(post(account));
    expect((await app.signup(post(account))).status).toBe(409);

    const bad = await app.signup(post({ ...account, password: "short", consent: false }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).fields).toEqual(["password", "consent"]);

    expect((await setup({ human: false }).app.signup(post(account))).status).toBe(403);
    const form = post(account, { "content-type": "text/plain" });
    expect((await app.signup(form)).status).toBe(415);
  });

  it("limits repeated attempts", async () => {
    const { app } = setup();
    const attempt = () => app.login(post({ email: account.email, password: "wrong" }));
    for (let i = 0; i < 10; i += 1) expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(429);
  });

  it("uses the same password length as the server", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(CORE_MIN_LENGTH);
  });
});
