import type { InquiryRecord, InquiryStatus } from "./domain/inquiry.js";
import type { Role, User } from "./domain/user.js";

/**
 * Interfaces the application depends on. Each has a real adapter (PostgreSQL,
 * Resend/SMTP, WhatsApp, Turnstile) and a logging fallback in `src/adapters/`.
 */

/** A stored inquiry and when its follow-up reminder went out. */
export interface StoredInquiry {
  record: InquiryRecord;
  reminderSentAt?: string;
}

export interface InquiryRepository {
  readonly name: string;
  /** Prepares the storage before first use (database migrations). */
  init?(): Promise<void>;
  /** Releases connections so a one-off job can exit. */
  close?(): Promise<void>;
  save(record: InquiryRecord): Promise<void>;
  /** Inquiries still "New" that arrived before `receivedBefore` and have not been reminded yet. */
  findOverdue(receivedBefore: Date): Promise<StoredInquiry[]>;
  markReminded(inquiry: StoredInquiry, at: Date): Promise<void>;
  /** Newest first, for the admin panel. */
  list(query: InquiryQuery): Promise<{ inquiries: InquiryRecord[]; total: number }>;
  /** False when there is no such inquiry. */
  update(id: string, change: { status?: InquiryStatus; owner?: string }): Promise<boolean>;
}

export interface InquiryQuery {
  status?: InquiryStatus;
  limit: number;
  offset: number;
}

export interface UserChange {
  passwordHash?: string;
  /** Null enables a disabled account again. */
  disabledAt?: null;
}

export interface UserRepository {
  findByEmail(email: string): Promise<User | null>;
  findById(id: string): Promise<User | null>;
  list(role: Role): Promise<User[]>;
  /** False when the email is already taken. */
  create(user: User): Promise<boolean>;
  update(id: string, change: UserChange): Promise<void>;
  /** Disables an account, only while `actorId` is itself active. */
  disable(id: string, actorId: string, at: Date): Promise<boolean>;
  /**
   * Only a hash of the session token is stored. Creates nothing (false) if the account has
   * been disabled or its password changed since `passwordHash` was checked.
   */
  createSession(
    tokenHash: string,
    userId: string,
    expiresAt: Date,
    passwordHash: string | undefined,
  ): Promise<boolean>;
  findBySession(tokenHash: string, now: Date): Promise<User | null>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteUserSessions(userId: string, exceptTokenHash?: string): Promise<void>;
}

export interface EmailMessage {
  to: string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

export interface Mailer {
  readonly name: string;
  send(message: EmailMessage): Promise<void>;
}

export interface WhatsAppMessage {
  /** Recipient in international format, digits only or with "+". */
  to: string;
  /** Ordered values for the approved template's body placeholders. */
  params: string[];
}

export interface WhatsAppSender {
  readonly name: string;
  send(message: WhatsAppMessage): Promise<void>;
}

export interface SpamGuard {
  readonly name: string;
  /** Resolves true when the request looks human. */
  verify(token: string | undefined, ip: string | undefined): Promise<boolean>;
}

/** Minimal structured logger (JSON lines in production, readable in development). */
export interface Logger {
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
  error(message: string, data?: Record<string, unknown>): void;
}
