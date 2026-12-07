import { createHash, createHmac, randomBytes } from "node:crypto";

import { SUPPORTED_LOCALES, type SupportedLocale } from "@dune-prime/core/domain/inquiry";
import type { GoogleClaims, GoogleProvider, Logger } from "@dune-prime/core/ports";
import { clientIp } from "@dune-prime/core/security/client-ip";
import { RateLimiter } from "@dune-prime/core/security/rateLimit";
import { seal, unseal } from "@dune-prime/core/security/seal";
import type { AuthService, Session } from "@dune-prime/core/services/AuthService";

import { localizedPath, type RouteKey } from "../lib/i18n/routes";
import { isJson, readLimited, reply } from "./http";
import { readCookie, sessionCookies } from "./session-cookies";

export const GOOGLE_CALLBACK_PATH = "/api/auth/google/callback/";
const STATE_SECONDS = 10 * 60;
const PENDING_SECONDS = 15 * 60;

interface Deps {
  auth: AuthService;
  /** Absent until the client id and secret are set. */
  google?: { provider: GoogleProvider; clientSecret: string };
  /** Public origin; redirects and the callback URL are never taken from the request. */
  siteUrl: string;
  logger: Logger;
  secureCookies: boolean;
}

interface State {
  state: string;
  nonce: string;
  verifier: string;
  locale: SupportedLocale;
}

type Pending = GoogleClaims & { locale: SupportedLocale };

function consented(text: string | null): boolean {
  try {
    return (JSON.parse(text ?? "") as { consent?: unknown }).consent === true;
  } catch {
    return false;
  }
}

/**
 * GET /api/auth/google/{start,callback,pending}/ and POST /api/auth/google/complete/. The state,
 * nonce and PKCE verifier, and then a not-yet-registered identity, travel in signed HTTP-only
 * cookies.
 */
export function createGoogleHandlers(deps: Deps) {
  const { auth, google, siteUrl, logger, secureCookies } = deps;
  const limiter = new RateLimiter(30, STATE_SECONDS * 1000);
  const session = sessionCookies(secureCookies);
  const prefix = secureCookies ? "__Host-" : "";
  const STATE = `${prefix}dp_google_state`;
  const PENDING = `${prefix}dp_google_pending`;
  const key = google
    ? createHmac("sha256", google.clientSecret).update("dune-prime cookies").digest("hex")
    : "";
  const redirectUri = `${siteUrl}${GOOGLE_CALLBACK_PATH}`;

  const cookie = (name: string, value: string, seconds: number) =>
    `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${secureCookies ? "; Secure" : ""}`;

  function redirect(location: string, cookies: string[] = []): Response {
    const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
    for (const value of cookies) headers.append("Set-Cookie", value);
    return new Response(null, { status: 303, headers });
  }
  const page = (locale: SupportedLocale, route: RouteKey) =>
    `${siteUrl}${localizedPath(locale, route)}`;
  const fail = (locale: SupportedLocale, error: "google" | "unfinished") =>
    redirect(`${page(locale, "login")}?error=${error}`, [cookie(STATE, "", 0)]);

  /** To the account page, signed in. */
  function enter(locale: SupportedLocale, signedIn: Session): Response {
    const response = redirect(page(locale, "account"), [
      cookie(STATE, "", 0),
      cookie(PENDING, "", 0),
    ]);
    for (const value of session.signedIn(signedIn).getSetCookie()) {
      response.headers.append("Set-Cookie", value);
    }
    return response;
  }

  const localeOf = (value: string | null): SupportedLocale =>
    SUPPORTED_LOCALES.find((locale) => locale === value) ?? "en";

  const pending = (request: Request) =>
    google ? unseal<Pending>(key, "pending", readCookie(request, PENDING), Date.now()) : null;

  async function guarded(path: string, work: () => Promise<Response>, onError: () => Response) {
    try {
      return await work();
    } catch (error) {
      logger.error("Google sign-in failed", {
        error: error instanceof Error ? error.message : String(error),
        path,
      });
      return onError();
    }
  }

  return {
    googleStart: (request: Request) => {
      const locale = localeOf(new URL(request.url).searchParams.get("locale"));
      if (!google || limiter.hit(clientIp(request.headers) ?? "unknown")) {
        return Promise.resolve(fail(locale, "google"));
      }
      const secret = () => randomBytes(32).toString("base64url");
      const value: State = { state: secret(), nonce: secret(), verifier: secret(), locale };
      const url = google.provider.authorizeUrl({
        state: value.state,
        nonce: value.nonce,
        codeChallenge: createHash("sha256").update(value.verifier).digest("base64url"),
        redirectUri,
      });
      const sealed = seal(key, "state", value, Date.now() + STATE_SECONDS * 1000);
      return Promise.resolve(redirect(url, [cookie(STATE, sealed, STATE_SECONDS)]));
    },

    googleCallback: (request: Request) => {
      let locale: SupportedLocale = "en";
      return guarded(
        GOOGLE_CALLBACK_PATH,
        async () => {
          if (!google || limiter.hit(clientIp(request.headers) ?? "unknown")) {
            return fail(locale, "google");
          }
          const query = new URL(request.url).searchParams;
          const sent = unseal<State>(key, "state", readCookie(request, STATE), Date.now());
          if (!sent) return fail(locale, "google");
          locale = sent.locale;
          const code = query.get("code");
          // The state ties the answer to this browser. Cancelling at Google arrives here too.
          if (query.get("state") !== sent.state || !code) return fail(locale, "google");
          const claims = await google.provider.exchange({
            code,
            codeVerifier: sent.verifier,
            nonce: sent.nonce,
            redirectUri,
          });
          const result = await auth.signInWithGoogle(claims);
          if (result === "unfinished") return fail(locale, "unfinished");
          if (result === "refused") return fail(locale, "google");
          if (result !== "pending") return enter(locale, result.session);
          const value: Pending = { ...claims, locale };
          const sealed = seal(key, "pending", value, Date.now() + PENDING_SECONDS * 1000);
          return redirect(page(locale, "google"), [
            cookie(STATE, "", 0),
            cookie(PENDING, sealed, PENDING_SECONDS),
          ]);
        },
        () => fail(locale, "google"),
      );
    },

    googlePending: (request: Request) => {
      const identity = pending(request);
      return Promise.resolve(
        identity ? reply(200, { email: identity.email }) : reply(401, { error: "signed_out" }),
      );
    },

    googleComplete: (request: Request) =>
      guarded(
        "/api/auth/google/complete",
        async () => {
          if (!isJson(request)) return reply(415, { error: "unsupported_media_type" });
          const text = await readLimited(request, 1024);
          const identity = pending(request);
          if (!identity) return reply(401, { error: "signed_out" });
          if (!consented(text)) {
            return reply(400, { error: "invalid", fields: ["consent"] });
          }
          const result = await auth.registerWithGoogle(identity);
          if (typeof result === "string") return reply(409, { error: result });
          const headers = session.signedIn(result.session);
          headers.append("Set-Cookie", cookie(PENDING, "", 0));
          return reply(201, {}, headers);
        },
        () => reply(500, { error: "server_error" }),
      ),
  };
}
