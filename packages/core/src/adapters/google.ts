import { createPublicKey, createVerify, type JsonWebKey } from "node:crypto";

import type { GoogleClaims, GoogleProvider } from "../ports";

/** Google sign-in: OpenID Connect authorization code flow with PKCE (as in vel-seed, D-129). */
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["accounts.google.com", "https://accounts.google.com"];
const CLOCK_SKEW_MS = 60_000;

type Jwk = JsonWebKey & { kid?: string };

const json = (part: string) =>
  JSON.parse(Buffer.from(part, "base64url").toString()) as Record<string, unknown>;

/** Checks signature, issuer, audience, expiry and nonce of an id_token. Messages hold no token. */
export function verifyIdToken(
  idToken: string,
  keys: readonly Jwk[],
  expected: { clientId: string; nonce: string; now: number },
): GoogleClaims {
  const [head, body, signature, extra] = idToken.split(".");
  const refuse = (reason: string) => new Error(`Google id_token refused: ${reason}`);
  if (!head || !body || !signature || extra !== undefined) throw refuse("shape");
  const header = json(head);
  if (header.alg !== "RS256") throw refuse("algorithm");
  const key = keys.find((k) => k.kid === header.kid && k.kty === "RSA");
  if (!key) throw refuse("key");
  const valid = createVerify("RSA-SHA256")
    .update(`${head}.${body}`)
    .verify(createPublicKey({ key, format: "jwk" }), Buffer.from(signature, "base64url"));
  if (!valid) throw refuse("signature");
  const claims = json(body);
  if (!ISSUERS.includes(String(claims.iss))) throw refuse("issuer");
  if (claims.aud !== expected.clientId) throw refuse("audience");
  if (typeof claims.exp !== "number" || claims.exp * 1000 + CLOCK_SKEW_MS <= expected.now) {
    throw refuse("expired");
  }
  if (claims.nonce !== expected.nonce) throw refuse("nonce");
  const { sub, email, name } = claims;
  if (typeof sub !== "string" || !sub || typeof email !== "string" || !email) {
    throw refuse("identity");
  }
  return {
    subject: sub,
    email: email.toLowerCase(),
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    authoritative: email.toLowerCase().endsWith("@gmail.com") || typeof claims.hd === "string",
    name: typeof name === "string" ? name : "",
  };
}

export function createGoogleProvider(
  client: { clientId: string; clientSecret: string },
  request: typeof fetch = fetch,
  now: () => number = Date.now,
): GoogleProvider {
  async function keys(): Promise<Jwk[]> {
    const response = await request(KEYS_URL, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`Google keys ${response.status}`);
    return ((await response.json()) as { keys: Jwk[] }).keys;
  }

  return {
    authorizeUrl: ({ state, nonce, codeChallenge, redirectUri }) =>
      `${AUTH_URL}?${new URLSearchParams({
        client_id: client.clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid email profile",
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        prompt: "select_account",
      })}`,

    async exchange({ code, codeVerifier, nonce, redirectUri }) {
      const response = await request(TOKEN_URL, {
        method: "POST",
        body: new URLSearchParams({
          code,
          client_id: client.clientId,
          client_secret: client.clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          code_verifier: codeVerifier,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error(`Google token ${response.status}`);
      const { id_token: idToken } = (await response.json()) as { id_token?: string };
      if (!idToken) throw new Error("Google sent no id_token");
      return verifyIdToken(idToken, await keys(), {
        clientId: client.clientId,
        nonce,
        now: now(),
      });
    },
  };
}
