import { z } from "zod";

import type { InquiryRecord } from "@dune-prime/core/domain/inquiry";
import {
  changePasswordSchema,
  createUserSchema,
  listInquiriesSchema,
  loginSchema,
  toPublicUser,
  updateInquirySchema,
  updateUserSchema,
  type PublicUser,
  type User,
} from "@dune-prime/core/domain/user";
import type { InquiryRepository } from "@dune-prime/core/ports";
import { RateLimiter } from "@dune-prime/core/security/rateLimit";
import type { AuthService } from "@dune-prime/core/services/AuthService";
import { BusyError } from "@dune-prime/core/services/password";

export const PAGE_SIZE = 50;
const LOGIN_WINDOW_MS = 15 * 60_000;

export type PanelError =
  | "invalid"
  | "unauthorized"
  | "bad_credentials"
  | "rate_limited"
  | "not_found"
  | "email_taken"
  | "own_account"
  | "busy";

type Failure = { ok: false; error: PanelError };
export type Result<T = object> = ({ ok: true } & T) | Failure;

const fail = (error: PanelError): Failure => ({ ok: false, error });
const done = { ok: true } as const;
const isId = (id: string) => z.uuid().safeParse(id).success;

/** A flood of password hashing is answered, not thrown. */
async function whenFree<T>(work: () => Promise<T>): Promise<T | Failure> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof BusyError) return fail("busy");
    throw error;
  }
}

/**
 * Everything the admin panel can do. Every method except `login` takes the caller's session
 * token and checks it itself, because a server action is a public endpoint.
 */
export class AdminPanel {
  /*
   * Strict for one address guessing one account; wider per address (many accounts) and per
   * account (many addresses). The account limit is high so that a stranger who knows an
   * email cannot easily lock its owner out.
   */
  private readonly byPair = new RateLimiter(10, LOGIN_WINDOW_MS);
  private readonly byIp = new RateLimiter(30, LOGIN_WINDOW_MS);
  private readonly byEmail = new RateLimiter(100, LOGIN_WINDOW_MS);
  private readonly passwordChanges = new RateLimiter(5, LOGIN_WINDOW_MS);

  constructor(
    private readonly auth: AuthService,
    private readonly inquiries: InquiryRepository,
  ) {}

  async login(input: unknown, ip = "unknown"): Promise<Result<{ token: string; expiresAt: Date }>> {
    const parsed = loginSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    const { email, password } = parsed.data;
    // In this order: a blocked address must not use up the account's allowance.
    const blocked =
      this.byIp.hit(ip) || this.byPair.hit(`${ip} ${email}`) || this.byEmail.hit(email);
    if (blocked) return fail("rate_limited");
    return whenFree(async () => {
      const session = await this.auth.login(email, password);
      if (!session) return fail("bad_credentials");
      // Members will have their own sign-in; this one is for the team.
      if (session.user.role !== "admin") {
        await this.auth.logout(session.token);
        return fail("bad_credentials");
      }
      return { ...done, token: session.token, expiresAt: session.expiresAt };
    });
  }

  async logout(token: string | undefined): Promise<void> {
    if (token) await this.auth.logout(token);
  }

  /** The signed-in admin, or null. */
  async currentAdmin(token: string | undefined): Promise<PublicUser | null> {
    const user = await this.admin(token);
    return user ? toPublicUser(user) : null;
  }

  private async admin(token: string | undefined): Promise<User | null> {
    const user = token ? await this.auth.authenticate(token) : null;
    return user?.role === "admin" ? user : null;
  }

  async changePassword(token: string | undefined, input: unknown): Promise<Result> {
    const user = await this.admin(token);
    if (!token || !user) return fail("unauthorized");
    const parsed = changePasswordSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    // Someone holding a stolen session must not be able to guess the password with it.
    if (this.passwordChanges.hit(user.id)) {
      await this.auth.logout(token);
      return fail("unauthorized");
    }
    return whenFree(async () => {
      const { currentPassword, newPassword } = parsed.data;
      const changed = await this.auth.changePassword(user, token, currentPassword, newPassword);
      return changed ? done : fail("bad_credentials");
    });
  }

  async listInquiries(
    token: string | undefined,
    query: unknown,
  ): Promise<Result<{ inquiries: InquiryRecord[]; total: number; page: number }>> {
    if (!(await this.admin(token))) return fail("unauthorized");
    const parsed = listInquiriesSchema.safeParse(query);
    if (!parsed.success) return fail("invalid");
    const { status, page } = parsed.data;
    const result = await this.inquiries.list({
      status,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    });
    return { ...done, ...result, page };
  }

  async updateInquiry(token: string | undefined, id: string, input: unknown): Promise<Result> {
    if (!(await this.admin(token))) return fail("unauthorized");
    const parsed = updateInquirySchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    const found = isId(id) && (await this.inquiries.update(id, parsed.data));
    return found ? done : fail("not_found");
  }

  async listUsers(token: string | undefined): Promise<Result<{ users: PublicUser[] }>> {
    if (!(await this.admin(token))) return fail("unauthorized");
    return { ...done, users: (await this.auth.listAdmins()).map(toPublicUser) };
  }

  async createUser(token: string | undefined, input: unknown): Promise<Result> {
    if (!(await this.admin(token))) return fail("unauthorized");
    const parsed = createUserSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    return whenFree(async () =>
      (await this.auth.createAdmin(parsed.data)) ? done : fail("email_taken"),
    );
  }

  async updateUser(token: string | undefined, id: string, input: unknown): Promise<Result> {
    const actor = await this.admin(token);
    if (!actor) return fail("unauthorized");
    const parsed = updateUserSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    // The database treats ids case-insensitively, so compare them the same way.
    const target = id.toLowerCase();
    // Nobody locks themselves out, so at least one admin always remains.
    if (target === actor.id) return fail("own_account");
    return whenFree(async () => {
      const found = isId(target) && (await this.auth.updateAdmin(target, parsed.data, actor.id));
      return found ? done : fail("not_found");
    });
  }
}
