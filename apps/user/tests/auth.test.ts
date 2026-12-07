import { describe, expect, it } from "vitest";

import { MemoryUserRepository } from "@dune-prime/core/adapters/memory-users";
import { PASSWORD_MIN_LENGTH as CORE_MIN_LENGTH } from "@dune-prime/core/domain/user";
import type { EmailMessage, Mailer, SpamGuard } from "@dune-prime/core/ports";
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
const { email, password } = account;

function setup({ human = true, secureCookies = false } = {}) {
  let time = new Date("2026-12-08T00:00:00Z").getTime();
  const auth = new AuthService(new MemoryUserRepository(), logger, () => new Date(time));
  const spamGuard: SpamGuard = { name: "test", verify: async () => human };
  const outbox: EmailMessage[] = [];
  const mailer: Mailer = { name: "test", send: async (message) => void outbox.push(message) };
  const siteUrl = "https://site.test";
  const app = createAuthHandlers({ auth, spamGuard, mailer, siteUrl, logger, secureCookies });
  const wait = (hours: number) => (time += hours * 3_600_000);
  /** The link of the newest email, and the token it carries. */
  const link = () => outbox.at(-1)!.text.match(/https:\/\/\S+/)![0];
  const token = () => link().split("#token=")[1]!;
  return { auth, app, outbox, wait, link, token };
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://attacker.test/api/auth/", {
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

/** Signs up and confirms; returns the signed-in cookie. */
async function member({ app, token }: ReturnType<typeof setup>) {
  await app.signup(post(account));
  return cookieFrom(await app.verify(post({ token: token(), password })));
}

describe("sign-up and email confirmation", () => {
  it("sends a link, signs in only after it, then signs out", async () => {
    const site = setup();
    const created = await site.app.signup(
      post({ ...account, email: " Mina@Example.com ", locale: "ko" }),
    );
    expect(created.status).toBe(202);
    expect(created.headers.getSetCookie()).toEqual([]);
    expect(site.outbox[0]).toMatchObject({ to: [email] });
    // The link is built from the configured origin, not from the request.
    expect(site.link()).toMatch(/^https:\/\/site\.test\/ko\/verify-email\/#token=/);

    const confirmed = await site.app.verify(post({ token: site.token(), password }));
    const cookie = cookieFrom(confirmed);
    expect(cookie).toContain(`${SIGNED_IN_COOKIE}=1`);
    expect(await (await site.app.session(session(cookie))).json()).toEqual({
      ok: true,
      user: { name: "Mina", email },
    });
    expect((await site.app.verify(post({ token: site.token(), password }))).status).toBe(410);

    expect((await site.app.logout(post({}, { cookie }))).status).toBe(200);
    expect((await site.app.session(session(cookie))).status).toBe(401);
  });

  it("needs the password as well as the link, within 24 hours", async () => {
    const site = setup();
    await site.app.signup(post(account));
    const token = site.token();
    expect((await site.app.verify(post({ token, password: "someone else" }))).status).toBe(401);
    site.wait(25);
    expect((await site.app.verify(post({ token, password }))).status).toBe(410);
  });

  it("answers an unconfirmed log-in like a wrong password and sends a new link", async () => {
    const site = setup();
    await site.app.signup(post({ ...account, name: "https://evil.example" }));
    const first = site.token();
    const response = await site.app.login(post({ email, password }));
    expect(response.status).toBe(401);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(site.outbox).toHaveLength(2);
    // Nothing typed into the form is repeated in the email.
    expect(site.outbox[1]!.text).not.toContain("evil.example");
    expect((await site.app.verify(post({ token: first, password }))).status).toBe(410);
    expect((await site.app.verify(post({ token: site.token(), password }))).status).toBe(200);
  });

  it("keeps the last link working once the hourly emails are used up", async () => {
    const site = setup();
    for (let i = 0; i < 3; i += 1) await site.app.signup(post(account));
    const last = site.token();
    await site.app.signup(post({ ...account, password: "somebody else's" }));
    await site.app.login(post({ email, password }));
    expect(site.outbox).toHaveLength(3);
    expect((await site.app.verify(post({ token: last, password }))).status).toBe(200);
  });

  it("lets the owner of an address take over an unconfirmed sign-up", async () => {
    const site = setup();
    await site.app.signup(post({ ...account, password: "somebody else's" }));
    await site.app.signup(post(account));
    expect((await site.app.verify(post({ token: site.token(), password }))).status).toBe(200);
  });

  it("answers a taken email like a new one and tells only its owner", async () => {
    const site = setup();
    await member(site);
    const again = await site.app.signup(post({ ...account, password: "another password" }));
    expect(again.status).toBe(202);
    expect(site.link()).toBe("https://site.test/forgot-password/");
    expect((await site.app.login(post({ email, password }))).status).toBe(200);
  });
});

describe("password reset", () => {
  it("sets a new password once and ends other sessions", async () => {
    const site = setup();
    const old = await member(site);
    expect((await site.app.forgot(post({ email, locale: "ja" }))).status).toBe(202);
    expect(site.link()).toMatch(/\/ja\/reset-password\/#token=/);

    const token = site.token();
    const next = { token, password: "a brand new password" };
    expect((await site.app.reset(post({ ...next, password: "short" }))).status).toBe(400);
    expect((await site.app.reset(post(next))).status).toBe(200);
    expect((await site.app.reset(post(next))).status).toBe(410);
    expect((await site.app.session(session(old))).status).toBe(401);
    expect((await site.app.login(post({ email, password }))).status).toBe(401);
    expect((await site.app.login(post({ email, password: next.password }))).status).toBe(200);
  });

  it("expires after an hour", async () => {
    const site = setup();
    await member(site);
    await site.app.forgot(post({ email }));
    site.wait(2);
    const response = await site.app.reset(post({ token: site.token(), password: "new password!" }));
    expect(response.status).toBe(410);
  });

  it("says nothing about unknown or team addresses and mails neither", async () => {
    const site = setup();
    await site.auth.createAdmin({ ...account, email: "team@example.com" });
    for (const address of ["nobody@example.com", "team@example.com"]) {
      expect((await site.app.forgot(post({ email: address }))).status).toBe(202);
    }
    expect(site.outbox).toEqual([]);
  });
});

describe("account protection", () => {
  it("keeps the session cookie from scripts and pins it to the host in production", async () => {
    const site = setup({ secureCookies: true });
    await site.app.signup(post(account));
    const response = await site.app.verify(post({ token: site.token(), password }));
    const [token, flag] = response.headers.getSetCookie();
    expect(token).toMatch(/^__Host-dp_member=.+; HttpOnly; Path=\/; SameSite=Lax;.*; Secure$/);
    expect(flag).not.toContain("HttpOnly");
  });

  it("logs in with the right password only", async () => {
    const site = setup();
    await member(site);
    expect((await site.app.login(post({ email, password }))).status).toBe(200);
    expect((await site.app.login(post({ email, password: "wrong" }))).status).toBe(401);
    expect((await site.app.login(post({ email: "no@example.com", password }))).status).toBe(401);
  });

  it("refuses a team account and never creates one", async () => {
    const { app, auth, outbox } = setup();
    await auth.createAdmin({ ...account, email: "team@example.com" });
    const response = await app.login(post({ email: "team@example.com", password }));
    expect(response.status).toBe(401);
    expect(response.headers.getSetCookie()).toEqual([]);

    await app.signup(post({ ...account, email: "team@example.com" }));
    expect(outbox).toEqual([]);
    await app.signup(post({ ...account, role: "admin" }));
    expect((await auth.listAdmins()).map((u) => u.email)).toEqual(["team@example.com"]);
  });

  it("rejects bad fields, missing consent, bots and other content types", async () => {
    const { app } = setup();
    const bad = await app.signup(post({ ...account, password: "short", consent: false }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).fields).toEqual(["password", "consent"]);

    expect((await setup({ human: false }).app.signup(post(account))).status).toBe(403);
    expect((await setup({ human: false }).app.forgot(post({ email }))).status).toBe(403);
    const form = post(account, { "content-type": "text/plain" });
    expect((await app.signup(form)).status).toBe(415);
  });

  it("limits repeated attempts", async () => {
    const { app } = setup();
    const attempt = () => app.login(post({ email, password: "wrong" }));
    for (let i = 0; i < 10; i += 1) expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(429);
  });

  it("uses the same password length as the server", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(CORE_MIN_LENGTH);
  });
});
