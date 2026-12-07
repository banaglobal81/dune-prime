import { z } from "zod";

import { INQUIRY_STATUSES } from "./inquiry";

/**
 * Accounts. The email address is the login id. `member` is a site visitor who registered on the
 * website; only `admin` can use the team panel.
 */
export const ROLES = ["admin", "member"] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  /** Absent for accounts that only sign in through an outside provider (Google, later). */
  passwordHash?: string;
  disabledAt?: string;
  createdAt: string;
}

/** What may leave the server. */
export type PublicUser = Omit<User, "passwordHash">;

export function toPublicUser({ passwordHash: _, ...user }: User): PublicUser {
  return user;
}

export const PASSWORD_MIN_LENGTH = 10;

const email = z.string().trim().toLowerCase().pipe(z.email().max(200));
const newPassword = z.string().min(PASSWORD_MIN_LENGTH).max(200);

export const loginSchema = z.object({ email, password: z.string().min(1).max(200) });
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword,
});
export const createUserSchema = z.object({
  email,
  name: z.string().trim().min(1).max(120),
  password: newPassword,
});
/** Sign-up on the website. Consent is required; its time is the account's `createdAt`. */
export const signupSchema = createUserSchema.extend({
  consent: z.literal(true),
  turnstileToken: z.string().max(4000).optional(),
});
export const updateUserSchema = z.object({
  disabled: z.boolean().optional(),
  password: newPassword.optional(),
});
export const updateInquirySchema = z.object({
  status: z.enum(INQUIRY_STATUSES).optional(),
  owner: z.string().trim().min(1).max(120).optional(),
});
export const listInquiriesSchema = z.object({
  status: z.enum(INQUIRY_STATUSES).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
