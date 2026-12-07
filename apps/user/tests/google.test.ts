import { generateKeyPairSync, createSign } from "node:crypto";

import { describe, expect, it } from "vitest";

import { createGoogleProvider, verifyIdToken } from "@dune-prime/core/adapters/google";
import { MemoryUserRepository } from "@dune-prime/core/adapters/memory-users";
import type { GoogleClaims, GoogleProvider } from "@dune-prime/core/ports";
import { AuthService } from "@dune-prime/core/services/AuthService";

import { createGoogleHandlers } from "../src/server/google";

const logger = { info: () => {}, warn: () => {}, error: () => {} };
const visitor: GoogleClaims = {
  subject: "g-1",
  email: "mina@example.com",
  emailVerified: true,
  authoritative: true,
  name: "Mina",
};
const site = "https://site.test";

function setup(claims: Partial<GoogleClaims> = {}) {
  const auth = new AuthService(new MemoryUserRepository(), logger);
  const provider: GoogleProvider = {
    authorizeUrl: ({ state }) => `https://google.test/?state=${state}`,
    exchange: async () => ({ ...visitor, ...claims }),
  };
  const app = createGoogleHandlers({
    auth,
    google: { provider, clientSecret: "test-secret" },
    siteUrl: site,
    logger,
    secureCookies: true,
  });
  return { auth, app };
}

const get = (url: string, cookie = "") => new Request(url, { headers: { cookie } });
const cookieFrom = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .filter((value) => !value!.endsWith("="))
    .join("; ");

/** Start, then come back from Google with the same state. */
async function signIn(app: ReturnType<typeof setup>["app"], locale = "ko", state?: string) {
  const start = await app.googleStart(get(`${site}/api/auth/google/start/?locale=${locale}`));
  const sent = new URL(start.headers.get("location")!).searchParams.get("state");
  const url = `${site}/api/auth/google/callback/?code=abc&state=${state ?? sent}`;
  return app.googleCallback(get(url, cookieFrom(start)));
}

const complete = (cookie: string, body: unknown) =>
  new Request(`${site}/api/auth/google/complete/`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });

describe("Google sign-in", () => {
  it("asks for consent before creating an account, then signs in directly", async () => {
    const { app, auth } = setup();
    const first = await signIn(app);
    expect(first.headers.get("location")).toBe(`${site}/ko/signup/google/`);
    const pending = cookieFrom(first);
    expect(pending).toContain("__Host-dp_google_pending=");
    expect(await (await app.googlePending(get(site, pending))).json()).toMatchObject({
      email: visitor.email,
    });

    expect((await app.googleComplete(complete(pending, { consent: false }))).status).toBe(400);
    const created = await app.googleComplete(complete(pending, { consent: true }));
    expect(created.status).toBe(201);
    expect(cookieFrom(created)).toContain("__Host-dp_member=");
    // No password was set, so none works.
    expect(await auth.loginMember(visitor.email, "")).toBeNull();

    const again = await signIn(app, "en");
    expect(again.headers.get("location")).toBe(`${site}/account/`);
    expect(cookieFrom(again)).toContain("__Host-dp_member=");
  });

  it("links a confirmed account with the same address", async () => {
    const { app, auth } = setup();
    const input = { email: visitor.email, name: "Mina", password: "a long password" };
    const registration = await auth.register(input);
    if (registration?.kind !== "verify") throw new Error("not created");
    await auth.confirmEmail(registration.token, input.password);
    expect((await signIn(app)).headers.get("location")).toBe(`${site}/ko/account/`);
  });

  it("does not link by address when Google does not run the mailbox", async () => {
    const { app, auth } = setup({ authoritative: false });
    const input = { email: visitor.email, name: "Mina", password: "a long password" };
    const registration = await auth.register(input);
    if (registration?.kind !== "verify") throw new Error("not created");
    await auth.confirmEmail(registration.token, input.password);
    expect((await signIn(app)).headers.get("location")).toBe(`${site}/ko/login/?error=google`);
  });

  it("never links an unconfirmed sign-up, a team account or an unverified address", async () => {
    const unfinished = setup();
    await unfinished.auth.register({ email: visitor.email, name: "x", password: "a password!!" });
    const team = setup();
    await team.auth.createAdmin({ email: visitor.email, name: "x", password: "a password!!" });
    const unverified = setup({ emailVerified: false });

    for (const [{ app }, error] of [
      [unfinished, "unfinished"],
      [team, "google"],
      [unverified, "google"],
    ] as const) {
      const response = await signIn(app);
      expect(response.headers.get("location")).toBe(`${site}/ko/login/?error=${error}`);
      expect(cookieFrom(response)).toBe("");
    }
  });

  it("refuses an answer that does not belong to this browser", async () => {
    const { app } = setup();
    expect((await signIn(app, "ko", "forged")).headers.get("location")).toBe(
      `${site}/ko/login/?error=google`,
    );
    const without = await app.googleCallback(get(`${site}/x?code=abc&state=abc`));
    expect(without.headers.get("location")).toBe(`${site}/login/?error=google`);
  });

  it("does not accept an altered pending cookie", async () => {
    const { app } = setup();
    const forged = `${cookieFrom(await signIn(app))}x`;
    expect((await app.googleComplete(complete(forged, { consent: true }))).status).toBe(401);
  });

  it("is off without credentials", async () => {
    const { auth } = setup();
    const app = createGoogleHandlers({ auth, siteUrl: site, logger, secureCookies: true });
    const response = await app.googleStart(get(`${site}/api/auth/google/start/`));
    expect(response.headers.get("location")).toBe(`${site}/login/?error=google`);
  });
});

describe("Google id_token", () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const keys = [{ ...publicKey.export({ format: "jwk" }), kid: "k1" }];
  const now = Date.now();
  const expected = { clientId: "client", nonce: "n", now };
  const token = (claims: object = {}, alg = "RS256") => {
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const data = `${part({ alg, kid: "k1" })}.${part({
      iss: "https://accounts.google.com",
      aud: "client",
      exp: now / 1000 + 600,
      nonce: "n",
      sub: "g-1",
      email: "Mina@Example.com",
      email_verified: true,
      ...claims,
    })}`;
    return `${data}.${createSign("RSA-SHA256").update(data).sign(privateKey, "base64url")}`;
  };

  it("reads a good token", () => {
    expect(verifyIdToken(token(), keys, expected)).toMatchObject({
      subject: "g-1",
      email: "mina@example.com",
      emailVerified: true,
      authoritative: false,
    });
  });

  it.each([
    ["Gmail", { email: "mina@gmail.com" }],
    ["Workspace", { hd: "example.com" }],
  ])("knows a %s mailbox is run by Google", (_name, claims) => {
    expect(verifyIdToken(token(claims), keys, expected).authoritative).toBe(true);
  });

  it.each([
    ["another audience", { aud: "other" }],
    ["another issuer", { iss: "https://evil.test" }],
    ["an old token", { exp: now / 1000 - 600 }],
    ["another nonce", { nonce: "m" }],
  ])("refuses %s", (_, claims) => {
    expect(() => verifyIdToken(token(claims), keys, expected)).toThrow(/refused/);
  });

  it("refuses a changed body or another algorithm", () => {
    const [head, , signature] = token().split(".");
    const body = token({ sub: "g-2" }).split(".")[1];
    expect(() => verifyIdToken(`${head}.${body}.${signature}`, keys, expected)).toThrow();
    expect(() => verifyIdToken(token({}, "HS256"), keys, expected)).toThrow(/algorithm/);
  });

  it("asks Google with PKCE", () => {
    const url = createGoogleProvider({ clientId: "client", clientSecret: "s" }).authorizeUrl({
      state: "st",
      nonce: "n",
      codeChallenge: "ch",
      redirectUri: `${site}/api/auth/google/callback/`,
    });
    expect(url).toContain("code_challenge=ch&code_challenge_method=S256");
    expect(url).not.toContain("client_secret");
  });
});
