import { accountEmail, type AccountEmail } from "@dune-prime/core/domain/emails";
import type { SupportedLocale } from "@dune-prime/core/domain/inquiry";
import {
  forgotPasswordSchema,
  memberLoginSchema,
  resetPasswordSchema,
  signupSchema,
  verifyEmailSchema,
  type User,
} from "@dune-prime/core/domain/user";
import type { Logger, Mailer, SpamGuard } from "@dune-prime/core/ports";
import { clientIp } from "@dune-prime/core/security/client-ip";
import { RateLimiter } from "@dune-prime/core/security/rateLimit";
import type { AuthService, Session } from "@dune-prime/core/services/AuthService";
import { BusyError } from "@dune-prime/core/services/password";

import { SIGNED_IN_COOKIE } from "../lib/account";
import { localizedPath, type RouteKey } from "../lib/i18n/routes";
import { isJson, readLimited, reply } from "./http";

const MAX_BODY_BYTES = 8 * 1024;
const WINDOW_MS = 15 * 60_000;

interface Deps {
  auth: AuthService;
  spamGuard: SpamGuard;
  mailer: Mailer;
  replyTo?: string;
  /** Public origin for emailed links; never taken from the request. */
  siteUrl: string;
  logger: Logger;
  /** True in production: the session cookie is then HTTPS-only and pinned to this host. */
  secureCookies: boolean;
}

/**
 * Visitor accounts: POST /api/auth/{signup,verify,login,logout,forgot,reset}/ and
 * GET /api/auth/session/. Sign-up and "forgot password" answer the same whether or not the
 * address has an account.
 * Only `member` accounts work here; the team signs in to the admin panel. Every POST must be
 * JSON, and there are no CORS headers, so another site cannot send one from a browser.
 */
export function createAuthHandlers(deps: Deps) {
  const { auth, spamGuard, mailer, replyTo, siteUrl, logger, secureCookies } = deps;
  // Nobody's inbox can be flooded, however many addresses the requests come from.
  const mails = new RateLimiter(3, 60 * 60_000);
  const forgots = new RateLimiter(5, WINDOW_MS);
  const links = new RateLimiter(10, WINDOW_MS);
  const signups = new RateLimiter(5, WINDOW_MS);
  // The same three limits as the admin panel (see apps/admin/src/server/panel.ts).
  const byPair = new RateLimiter(10, WINDOW_MS);
  const byIp = new RateLimiter(30, WINDOW_MS);
  const byEmail = new RateLimiter(100, WINDOW_MS);

  const cookieName = secureCookies ? "__Host-dp_member" : "dp_member";

  /** The session cookie, plus a readable flag that only switches the header link. */
  function cookies(token: string, expires: Date): Headers {
    const common = `Path=/; SameSite=Lax; Expires=${expires.toUTCString()}${secureCookies ? "; Secure" : ""}`;
    const headers = new Headers();
    headers.append("Set-Cookie", `${cookieName}=${token}; HttpOnly; ${common}`);
    headers.append("Set-Cookie", `${SIGNED_IN_COOKIE}=${token ? "1" : ""}; ${common}`);
    return headers;
  }
  const signedOutCookies = () => cookies("", new Date(0));
  const signedIn = (status: number, session: Session) =>
    reply(status, {}, cookies(session.token, session.expiresAt));

  const sessionToken = (request: Request) =>
    request.headers
      .get("cookie")
      ?.split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1) || undefined;

  async function member(token: string | undefined): Promise<User | null> {
    const user = token ? await auth.authenticate(token) : null;
    return user?.role === "member" ? user : null;
  }

  /** False once an address has had its emails for the hour. Checked before a link is replaced. */
  const mayMail = (email: string) => mails.hit(email) === 0;

  /**
   * Sends in the background: the answer must not be slower for an address that has an account.
   * The token travels after "#", which browsers do not send to servers or other sites.
   */
  function send(kind: AccountEmail, user: User, locale: SupportedLocale, token?: string): void {
    const route: RouteKey = kind === "exists" ? "forgot" : kind;
    const hash = token ? `token=${token}` : undefined;
    const link = `${siteUrl}${localizedPath(locale, route, hash)}`;
    mailer.send(accountEmail(kind, user.email, locale, link, replyTo)).catch((error: unknown) => {
      logger.error("Account email failed", {
        kind,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }

  /** Turns failures into answers instead of letting them throw. */
  async function guarded(path: string, work: () => Promise<Response>): Promise<Response> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof BusyError) return reply(503, { error: "unavailable" });
      logger.error("Unhandled error", {
        error: error instanceof Error ? error.message : String(error),
        path,
      });
      return reply(500, { error: "server_error" });
    }
  }

  /** The parsed JSON body, or the response that rejects the request. */
  async function body(request: Request): Promise<{ data: unknown } | Response> {
    if (!isJson(request)) return reply(415, { error: "unsupported_media_type" });
    const text = await readLimited(request, MAX_BODY_BYTES);
    if (text === null) return reply(413, { error: "too_large" });
    try {
      return { data: JSON.parse(text) };
    } catch {
      return reply(400, { error: "invalid", fields: [] });
    }
  }

  const tooMany = (seconds: number) =>
    reply(429, { error: "rate_limited" }, { "Retry-After": String(seconds) });

  const invalid = (issues: { path: PropertyKey[] }[]) =>
    reply(400, {
      error: "invalid",
      fields: [...new Set(issues.map((issue) => String(issue.path[0])))],
    });

  return {
    signup: (request: Request) =>
      guarded("/api/auth/signup", async () => {
        const ip = clientIp(request.headers);
        const wait = signups.hit(ip ?? "unknown");
        if (wait) return tooMany(wait);
        const read = await body(request);
        if (read instanceof Response) return read;
        const parsed = signupSchema.safeParse(read.data);
        if (!parsed.success) return invalid(parsed.error.issues);
        if (!(await spamGuard.verify(parsed.data.turnstileToken, ip))) {
          return reply(403, { error: "spam" });
        }
        const { email, name, password, locale } = parsed.data;
        if (!mayMail(email)) return reply(202, {});
        const result = await auth.register({ email, name, password });
        if (result?.kind === "verify") send("verify", result.user, locale, result.token);
        else if (result?.user.role === "member") send("exists", result.user, locale);
        return reply(202, {});
      }),

    verify: (request: Request) =>
      guarded("/api/auth/verify", async () => {
        const wait = links.hit(clientIp(request.headers) ?? "unknown");
        if (wait) return tooMany(wait);
        const read = await body(request);
        if (read instanceof Response) return read;
        const parsed = verifyEmailSchema.safeParse(read.data);
        if (!parsed.success) return invalid(parsed.error.issues);
        const session = await auth.confirmEmail(parsed.data.token, parsed.data.password);
        if (session === "bad_password") return reply(401, { error: "bad_credentials" });
        return session ? signedIn(200, session) : reply(410, { error: "link_expired" });
      }),

    forgot: (request: Request) =>
      guarded("/api/auth/forgot", async () => {
        const ip = clientIp(request.headers);
        const wait = forgots.hit(ip ?? "unknown");
        if (wait) return tooMany(wait);
        const read = await body(request);
        if (read instanceof Response) return read;
        const parsed = forgotPasswordSchema.safeParse(read.data);
        if (!parsed.success) return invalid(parsed.error.issues);
        if (!(await spamGuard.verify(parsed.data.turnstileToken, ip))) {
          return reply(403, { error: "spam" });
        }
        if (!mayMail(parsed.data.email)) return reply(202, {});
        const result = await auth.requestPasswordReset(parsed.data.email);
        if (result) send("reset", result.user, parsed.data.locale, result.token);
        return reply(202, {});
      }),

    reset: (request: Request) =>
      guarded("/api/auth/reset", async () => {
        const wait = links.hit(clientIp(request.headers) ?? "unknown");
        if (wait) return tooMany(wait);
        const read = await body(request);
        if (read instanceof Response) return read;
        const parsed = resetPasswordSchema.safeParse(read.data);
        if (!parsed.success) return invalid(parsed.error.issues);
        const session = await auth.resetPassword(parsed.data.token, parsed.data.password);
        return session ? signedIn(200, session) : reply(410, { error: "link_expired" });
      }),

    login: (request: Request) =>
      guarded("/api/auth/login", async () => {
        const read = await body(request);
        if (read instanceof Response) return read;
        const parsed = memberLoginSchema.safeParse(read.data);
        if (!parsed.success) return reply(401, { error: "bad_credentials" });
        const { email, password, locale } = parsed.data;
        const ip = clientIp(request.headers) ?? "unknown";
        // In this order: a blocked address must not use up the account's allowance.
        const wait = byIp.hit(ip) || byPair.hit(`${ip} ${email}`) || byEmail.hit(email);
        if (wait) return tooMany(wait);
        const result = await auth.loginMember(email, password);
        if (result && "session" in result) return signedIn(200, result.session);
        // An unconfirmed account answers like a wrong password (otherwise signing up and then
        // logging in would tell whether an address is registered) and gets a new link.
        if (result && mayMail(email)) {
          const { user, token } = await auth.verification(result.unverified);
          send("verify", user, locale, token);
        }
        return reply(401, { error: "bad_credentials" });
      }),

    logout: (request: Request) =>
      guarded("/api/auth/logout", async () => {
        if (!isJson(request)) return reply(415, { error: "unsupported_media_type" });
        const token = sessionToken(request);
        if (token) await auth.logout(token);
        return reply(200, {}, signedOutCookies());
      }),

    session: (request: Request) =>
      guarded("/api/auth/session", async () => {
        const user = await member(sessionToken(request));
        // An expired or ended session also takes the header back to "Log in".
        if (!user) return reply(401, { error: "signed_out" }, signedOutCookies());
        return reply(200, { user: { name: user.name, email: user.email } });
      }),
  };
}
