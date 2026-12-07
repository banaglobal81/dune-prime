import { loginSchema, signupSchema, type User } from "@dune-prime/core/domain/user";
import type { Logger, SpamGuard } from "@dune-prime/core/ports";
import { clientIp } from "@dune-prime/core/security/client-ip";
import { RateLimiter } from "@dune-prime/core/security/rateLimit";
import type { AuthService, Session } from "@dune-prime/core/services/AuthService";
import { BusyError } from "@dune-prime/core/services/password";

import { SIGNED_IN_COOKIE } from "../lib/account";
import { isJson, readLimited, reply } from "./http";

const MAX_BODY_BYTES = 8 * 1024;
const WINDOW_MS = 15 * 60_000;

interface Deps {
  auth: AuthService;
  spamGuard: SpamGuard;
  logger: Logger;
  /** True in production: the session cookie is then HTTPS-only and pinned to this host. */
  secureCookies: boolean;
}

/**
 * Visitor accounts: POST /api/auth/{signup,login,logout}/ and GET /api/auth/session/.
 * Only `member` accounts work here; the team signs in to the admin panel. Every POST must be
 * JSON, and there are no CORS headers, so another site cannot send one from a browser.
 */
export function createAuthHandlers({ auth, spamGuard, logger, secureCookies }: Deps) {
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

  return {
    signup: (request: Request) =>
      guarded("/api/auth/signup", async () => {
        const ip = clientIp(request.headers);
        const wait = signups.hit(ip ?? "unknown");
        if (wait) return tooMany(wait);
        const read = await body(request);
        if (read instanceof Response) return read;
        const parsed = signupSchema.safeParse(read.data);
        if (!parsed.success) {
          const fields = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
          return reply(400, { error: "invalid", fields });
        }
        if (!(await spamGuard.verify(parsed.data.turnstileToken, ip))) {
          return reply(403, { error: "spam" });
        }
        const session = await auth.register(parsed.data);
        return session ? signedIn(201, session) : reply(409, { error: "email_taken" });
      }),

    login: (request: Request) =>
      guarded("/api/auth/login", async () => {
        const read = await body(request);
        if (read instanceof Response) return read;
        const parsed = loginSchema.safeParse(read.data);
        if (!parsed.success) return reply(401, { error: "bad_credentials" });
        const { email, password } = parsed.data;
        const ip = clientIp(request.headers) ?? "unknown";
        // In this order: a blocked address must not use up the account's allowance.
        const wait = byIp.hit(ip) || byPair.hit(`${ip} ${email}`) || byEmail.hit(email);
        if (wait) return tooMany(wait);
        const session = await auth.login(email, password, "member");
        if (!session) return reply(401, { error: "bad_credentials" });
        return signedIn(200, session);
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
