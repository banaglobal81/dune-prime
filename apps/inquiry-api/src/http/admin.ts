import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";

import { RateLimiter } from "./rateLimit.js";
import {
  changePasswordSchema,
  createUserSchema,
  listInquiriesSchema,
  loginSchema,
  toPublicUser,
  updateInquirySchema,
  updateUserSchema,
  type User,
} from "../domain/user.js";
import type { InquiryRepository, Logger } from "../ports.js";
import type { AuthService } from "../services/AuthService.js";
import { BusyError } from "../services/password.js";

export const PAGE_SIZE = 50;
const LOGIN_WINDOW_MS = 15 * 60_000;

type Env = { Variables: { user: User; token: string } };

interface AdminDeps {
  auth: AuthService;
  inquiryStore: InquiryRepository;
  clientIp: (c: Context) => string | undefined;
  logger: Logger;
}

async function body<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  const json: unknown = await c.req.json().catch(() => null);
  const parsed = schema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

const invalid = (c: Context) => c.json({ ok: false, error: "invalid" }, 400);
const notFound = (c: Context) => c.json({ ok: false, error: "not_found" }, 404);
const isId = (id: string) => z.uuid().safeParse(id).success;

/**
 * Sign-in and the admin API, used server-to-server by apps/admin with a bearer token.
 *   POST  /auth/login     POST /auth/logout    GET /auth/me     POST /auth/password
 *   GET   /admin/inquiries   PATCH /admin/inquiries/:id
 *   GET   /admin/users       POST  /admin/users    PATCH /admin/users/:id
 */
export function adminRoutes({ auth, inquiryStore, clientIp, logger }: AdminDeps) {
  const app = new Hono<Env>();
  /*
   * Strict for one address guessing one account; wider per address (many accounts) and per
   * account (many addresses). The account limit is high so that a stranger who knows an
   * email cannot easily lock its owner out.
   */
  const byPair = new RateLimiter(10, LOGIN_WINDOW_MS);
  const byIp = new RateLimiter(30, LOGIN_WINDOW_MS);
  const byEmail = new RateLimiter(100, LOGIN_WINDOW_MS);
  const passwordChanges = new RateLimiter(5, LOGIN_WINDOW_MS);

  app.onError((error, c) => {
    if (error instanceof BusyError) return c.json({ ok: false, error: "busy" }, 503);
    logger.error("Unhandled error", { error: error.message, path: c.req.path });
    return c.json({ ok: false, error: "server_error" }, 500);
  });

  const limit = bodyLimit({
    maxSize: 8 * 1024,
    onError: (c) => c.json({ ok: false, error: "too_large" }, 413),
  });
  app.use("/auth/*", limit);
  app.use("/admin/*", limit);

  const signedIn: MiddlewareHandler<Env> = async (c, next) => {
    const token = c.req.header("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    const user = token ? await auth.authenticate(token) : null;
    if (!token || !user) return c.json({ ok: false, error: "unauthorized" }, 401);
    c.set("user", user);
    c.set("token", token);
    c.header("Cache-Control", "no-store");
    await next();
  };
  const adminOnly: MiddlewareHandler<Env> = async (c, next) => {
    if (c.get("user").role !== "admin") return c.json({ ok: false, error: "forbidden" }, 403);
    await next();
  };

  app.post("/auth/login", async (c) => {
    const input = await body(c, loginSchema);
    if (!input) return invalid(c);
    const ip = clientIp(c) ?? "unknown";
    // In this order: a blocked address must not use up the account's allowance.
    const retryAfter =
      byIp.hit(ip) || byPair.hit(`${ip} ${input.email}`) || byEmail.hit(input.email);
    if (retryAfter > 0) {
      c.header("Retry-After", String(retryAfter));
      return c.json({ ok: false, error: "rate_limited" }, 429);
    }
    const session = await auth.login(input.email, input.password);
    if (!session) return c.json({ ok: false, error: "bad_credentials" }, 401);
    c.header("Cache-Control", "no-store");
    return c.json({
      ok: true,
      token: session.token,
      expiresAt: session.expiresAt.toISOString(),
      user: toPublicUser(session.user),
    });
  });

  app.post("/auth/logout", signedIn, async (c) => {
    await auth.logout(c.get("token"));
    return c.json({ ok: true });
  });

  app.get("/auth/me", signedIn, (c) => c.json({ ok: true, user: toPublicUser(c.get("user")) }));

  app.post("/auth/password", signedIn, async (c) => {
    const input = await body(c, changePasswordSchema);
    if (!input) return invalid(c);
    // Someone holding a stolen session must not be able to guess the password with it.
    if (passwordChanges.hit(c.get("user").id) > 0) {
      await auth.logout(c.get("token"));
      return c.json({ ok: false, error: "unauthorized" }, 401);
    }
    const changed = await auth.changePassword(
      c.get("user"),
      c.get("token"),
      input.currentPassword,
      input.newPassword,
    );
    return changed ? c.json({ ok: true }) : c.json({ ok: false, error: "bad_credentials" }, 400);
  });

  app.use("/admin/*", signedIn, adminOnly);

  app.get("/admin/inquiries", async (c) => {
    const query = listInquiriesSchema.safeParse(c.req.query());
    if (!query.success) return invalid(c);
    const { status, page } = query.data;
    const result = await inquiryStore.list({
      status,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    });
    return c.json({ ok: true, ...result, page, pageSize: PAGE_SIZE });
  });

  app.patch("/admin/inquiries/:id", async (c) => {
    const input = await body(c, updateInquirySchema);
    const id = c.req.param("id");
    if (!input) return invalid(c);
    const found = isId(id) && (await inquiryStore.update(id, input));
    return found ? c.json({ ok: true }) : notFound(c);
  });

  app.get("/admin/users", async (c) =>
    c.json({ ok: true, users: (await auth.listAdmins()).map(toPublicUser) }),
  );

  app.post("/admin/users", async (c) => {
    const input = await body(c, createUserSchema);
    if (!input) return invalid(c);
    const user = await auth.createAdmin(input);
    return user
      ? c.json({ ok: true, user: toPublicUser(user) }, 201)
      : c.json({ ok: false, error: "email_taken" }, 409);
  });

  app.patch("/admin/users/:id", async (c) => {
    const input = await body(c, updateUserSchema);
    // The database treats ids case-insensitively, so compare them the same way.
    const id = c.req.param("id").toLowerCase();
    if (!input) return invalid(c);
    // Nobody locks themselves out, so at least one admin always remains.
    if (id === c.get("user").id) return c.json({ ok: false, error: "own_account" }, 409);
    const found = isId(id) && (await auth.updateAdmin(id, input, c.get("user").id));
    return found ? c.json({ ok: true }) : notFound(c);
  });

  return app;
}
