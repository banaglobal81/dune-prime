import { z } from "zod";

import { INQUIRER_TYPES, type InquirerType, type Owner } from "./domain/inquiry";
import { PASSWORD_MIN_LENGTH } from "./domain/user";

/**
 * Environment configuration. Every integration is optional: when its variables are
 * missing, the server falls back to logging, so it runs locally. The exception is the database
 * in production: without it inquiries would be lost, so start-up fails.
 * See .env.example for every variable.
 */

const ownerSchema = z.object({
  name: z.string().min(1),
  email: z.email().optional(),
});

const ownersSchema = z
  .string()
  .default("{}")
  .transform((raw, ctx) => {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "INQUIRY_OWNERS must be valid JSON" });
      return z.NEVER;
    }
  })
  .pipe(z.partialRecord(z.enum([...INQUIRER_TYPES, "default"]), ownerSchema));

/** "name:key,name2:key2". A name may repeat while its key is being replaced. */
const partnerKeysSchema = z
  .string()
  .default("")
  .transform((raw, ctx) => {
    const partners = raw
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const colon = entry.indexOf(":");
        if (colon < 0) return { name: "", key: "" };
        return { name: entry.slice(0, colon).trim(), key: entry.slice(colon + 1).trim() };
      });
    // The messages never repeat what was typed: it holds secrets. The name goes into emails.
    const valid = partners.every(
      ({ name, key }) =>
        /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,39}$/.test(name) && /^[\x21-\x7e]{32,}$/.test(key),
    );
    if (!valid || new Set(partners.map((p) => p.key)).size !== partners.length) {
      ctx.addIssue({
        code: "custom",
        message:
          "must be name:key pairs separated by commas; names of letters, digits, spaces, dots or dashes (40 at most), keys different and at least 32 characters",
      });
      return z.NEVER;
    }
    return partners;
  });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),

  // PostgreSQL, where inquiries are stored. Required in production.
  DATABASE_URL: z.string().optional(),

  // Email: Resend (HTTPS API) is preferred; SMTP is the alternative.
  MAIL_FROM: z.string().default("Dune Prime <hello@dunepr.com>"),
  MAIL_REPLY_TO: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),

  // Who each inquiry type is assigned to, shown in the admin panel
  INQUIRY_OWNERS: ownersSchema,

  // Cloudflare Turnstile
  TURNSTILE_SECRET_KEY: z.string().optional(),

  // Google sign-in on the website: both or neither.
  GOOGLE_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional(),

  // Card payments for stay vouchers (website only): both or neither.
  STRIPE_SECRET_KEY: z.string().trim().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().trim().optional(),

  // Refunds from the admin panel: a restricted key that can only make refunds.
  STRIPE_REFUND_KEY: z.string().trim().optional(),

  // Platforms that may redeem stay cards (website only).
  PARTNER_API_KEYS: partnerKeysSchema,

  // Abuse protection
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().positive().default(10),

  // First admin account, created at start-up while no admin exists.
  ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email()).optional(),
  ADMIN_PASSWORD: z.string().min(PASSWORD_MIN_LENGTH).optional(),
});

export interface AppConfig {
  env: "development" | "production" | "test";
  databaseUrl?: string;
  firstAdmin?: { email: string; password: string };
  mail: {
    from: string;
    replyTo?: string;
    resendApiKey?: string;
    smtp?: { host: string; port: number; secure: boolean; user?: string; pass?: string };
  };
  owners: Partial<Record<InquirerType | "default", Owner>>;
  turnstileSecret?: string;
  google?: { clientId: string; clientSecret: string };
  stripe?: { secretKey: string; webhookSecret: string };
  stripeRefundKey?: string;
  /** Platforms that may call the partner API; none when unset. */
  partnerKeys?: { name: string; key: string }[];
  rateLimit: { max: number; windowMs: number };
}

export function loadConfig(source: Record<string, string | undefined> = process.env): AppConfig {
  // Hosting dashboards often store unset variables as empty strings: treat those as "not set".
  const defined = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ""),
  );
  const parsed = envSchema.safeParse(defined);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === "production" && !env.DATABASE_URL) {
    throw new Error("Invalid environment configuration: DATABASE_URL is required in production");
  }

  if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
    throw new Error(
      "Invalid environment configuration: set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET",
    );
  }

  if (Boolean(env.STRIPE_SECRET_KEY) !== Boolean(env.STRIPE_WEBHOOK_SECRET)) {
    throw new Error(
      "Invalid environment configuration: set both STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET",
    );
  }

  return {
    env: env.NODE_ENV,
    databaseUrl: env.DATABASE_URL,
    firstAdmin:
      env.ADMIN_EMAIL && env.ADMIN_PASSWORD
        ? { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }
        : undefined,
    mail: {
      from: env.MAIL_FROM,
      replyTo: env.MAIL_REPLY_TO,
      resendApiKey: env.RESEND_API_KEY,
      smtp: env.SMTP_HOST
        ? {
            host: env.SMTP_HOST,
            port: env.SMTP_PORT,
            secure: env.SMTP_SECURE,
            user: env.SMTP_USER,
            pass: env.SMTP_PASS,
          }
        : undefined,
    },
    owners: env.INQUIRY_OWNERS,
    turnstileSecret: env.TURNSTILE_SECRET_KEY,
    google:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
        : undefined,
    stripe:
      env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET
        ? { secretKey: env.STRIPE_SECRET_KEY, webhookSecret: env.STRIPE_WEBHOOK_SECRET }
        : undefined,
    stripeRefundKey: env.STRIPE_REFUND_KEY,
    partnerKeys: env.PARTNER_API_KEYS,
    rateLimit: { max: env.RATE_LIMIT_MAX, windowMs: env.RATE_LIMIT_WINDOW_MINUTES * 60_000 },
  };
}
