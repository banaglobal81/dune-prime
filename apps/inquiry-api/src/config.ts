import { z } from "zod";

import { INQUIRER_TYPES, type InquirerType, type Owner } from "./domain/inquiry.js";
import { PASSWORD_MIN_LENGTH } from "./domain/user.js";

/**
 * Environment configuration. Every integration is optional: when its variables are
 * missing, the API falls back to logging, so it runs locally. The exception is the database
 * in production: without it inquiries would be lost, so start-up fails.
 * See .env.example for every variable.
 */

const list = z
  .string()
  .default("")
  .transform((value) =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );

const ownerSchema = z.object({
  name: z.string().min(1),
  email: z.email().optional(),
  whatsapp: z.string().optional(),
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

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  ALLOWED_ORIGINS: list,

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

  // Team alerts
  TEAM_ALERT_EMAILS: list,
  TEAM_ALERT_WHATSAPP: list,
  INQUIRY_OWNERS: ownersSchema,

  // WhatsApp Cloud API (Meta). Business-initiated messages need an approved template.
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_TEMPLATE: z.string().default("new_inquiry"),
  WHATSAPP_TEMPLATE_LANG: z.string().default("en"),
  WHATSAPP_API_VERSION: z.string().default("v21.0"),

  // Cloudflare Turnstile
  TURNSTILE_SECRET_KEY: z.string().optional(),

  // Abuse protection
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().positive().default(10),

  // First admin account, created at start-up while no admin exists.
  ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email()).optional(),
  ADMIN_PASSWORD: z.string().min(PASSWORD_MIN_LENGTH).optional(),

  // Shared with apps/admin so sign-in limits apply to the panel's visitor, not the panel.
  PANEL_SECRET: z.string().min(32).optional(),

  // Follow-up reminder job
  REMINDER_AFTER_HOURS: z.coerce.number().positive().default(24),
});

export interface AppConfig {
  env: "development" | "production" | "test";
  port: number;
  allowedOrigins: string[];
  databaseUrl?: string;
  firstAdmin?: { email: string; password: string };
  panelSecret?: string;
  mail: {
    from: string;
    replyTo?: string;
    resendApiKey?: string;
    smtp?: { host: string; port: number; secure: boolean; user?: string; pass?: string };
  };
  team: { emails: string[]; whatsapp: string[] };
  owners: Partial<Record<InquirerType | "default", Owner>>;
  whatsapp?: {
    token: string;
    phoneNumberId: string;
    template: string;
    language: string;
    apiVersion: string;
  };
  turnstileSecret?: string;
  rateLimit: { max: number; windowMs: number };
  reminderAfterHours: number;
}

const DEFAULT_ORIGINS = ["https://www.dunepr.com", "https://dunepr.com"];
const DEV_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"];

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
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

  const allowedOrigins = [
    ...(env.ALLOWED_ORIGINS.length ? env.ALLOWED_ORIGINS : DEFAULT_ORIGINS),
    ...(env.NODE_ENV === "production" ? [] : DEV_ORIGINS),
  ];

  const whatsapp =
    env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID
      ? {
          token: env.WHATSAPP_TOKEN,
          phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
          template: env.WHATSAPP_TEMPLATE,
          language: env.WHATSAPP_TEMPLATE_LANG,
          apiVersion: env.WHATSAPP_API_VERSION,
        }
      : undefined;

  return {
    env: env.NODE_ENV,
    port: env.PORT,
    allowedOrigins,
    databaseUrl: env.DATABASE_URL,
    panelSecret: env.PANEL_SECRET,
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
    team: { emails: env.TEAM_ALERT_EMAILS, whatsapp: env.TEAM_ALERT_WHATSAPP },
    owners: env.INQUIRY_OWNERS,
    whatsapp,
    turnstileSecret: env.TURNSTILE_SECRET_KEY,
    rateLimit: { max: env.RATE_LIMIT_MAX, windowMs: env.RATE_LIMIT_WINDOW_MINUTES * 60_000 },
    reminderAfterHours: env.REMINDER_AFTER_HOURS,
  };
}
