import type { z } from "zod";

import type { User } from "@dune-prime/core/domain/user";
import type { Logger } from "@dune-prime/core/ports";
import type { RateLimiter } from "@dune-prime/core/security/rateLimit";
import type { AuthService } from "@dune-prime/core/services/AuthService";

import { isJson, readLimited, reply } from "./http";
import { readCookie, sessionCookies } from "./session-cookies";

const MAX_BODY_BYTES = 8 * 1024;

/** The checks every route for signed-in members shares. */
export function memberRequests(deps: {
  auth: AuthService;
  logger: Logger;
  secureCookies: boolean;
}) {
  const { auth, logger } = deps;
  const cookieName = sessionCookies(deps.secureCookies).name;

  async function guarded(path: string, work: () => Promise<Response>): Promise<Response> {
    try {
      return await work();
    } catch (error) {
      logger.error("Unhandled error", {
        error: error instanceof Error ? error.message : String(error),
        path,
      });
      return reply(500, { error: "server_error" });
    }
  }

  async function member(request: Request): Promise<User | null> {
    const token = readCookie(request, cookieName);
    const user = token ? await auth.authenticate(token) : null;
    return user?.role === "member" ? user : null;
  }

  /** A signed-in member's JSON request, within its limit, or the response that rejects it. */
  async function post<T>(
    request: Request,
    schema: z.ZodType<T>,
    limit: RateLimiter,
  ): Promise<{ user: User; data: T } | Response> {
    if (!isJson(request)) return reply(415, { error: "unsupported_media_type" });
    const user = await member(request);
    if (!user) return reply(401, { error: "signed_out" });
    const wait = limit.hit(user.id);
    if (wait) return reply(429, { error: "rate_limited" }, { "Retry-After": String(wait) });
    const text = await readLimited(request, MAX_BODY_BYTES);
    if (text === null) return reply(413, { error: "too_large" });
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return reply(400, { error: "invalid" });
    }
    const parsed = schema.safeParse(body);
    return parsed.success ? { user, data: parsed.data } : reply(400, { error: "invalid" });
  }

  return { guarded, member, post };
}
