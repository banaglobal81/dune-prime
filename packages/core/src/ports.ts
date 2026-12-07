import type { InquiryRecord, InquiryStatus } from "./domain/inquiry";
import type { Role, TokenPurpose, User } from "./domain/user";

/**
 * Interfaces the application depends on. Each has a real adapter (PostgreSQL,
 * Resend/SMTP, Turnstile) and a logging fallback in `src/adapters/`.
 */

export interface InquiryRepository {
  readonly name: string;
  /** Prepares the storage before first use (database migrations). */
  init?(): Promise<void>;
  /** Releases connections so a one-off job can exit. */
  close?(): Promise<void>;
  save(record: InquiryRecord): Promise<void>;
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
  emailVerifiedAt?: string;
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
  /*
   * The next two are single conditional writes, so that a sign-up and a confirmation arriving
   * together cannot leave a confirmed account with the other person's password.
   */
  /** New name and password, only while the address is unconfirmed. */
  replaceUnconfirmed(id: string, name: string, passwordHash: string): Promise<boolean>;
  /** Marks the address confirmed, only while `passwordHash` is still the password. */
  confirmAddress(id: string, passwordHash: string, at: Date): Promise<boolean>;
  /** Replaces the user's earlier link of the same purpose. */
  saveEmailToken(
    tokenHash: string,
    userId: string,
    purpose: TokenPurpose,
    expiresAt: Date,
  ): Promise<void>;
  /** The owner of an unexpired link, leaving it usable. */
  findByEmailToken(tokenHash: string, purpose: TokenPurpose, now: Date): Promise<User | null>;
  /** The same, but the link is used up: of two simultaneous calls only one gets the user. */
  takeEmailToken(tokenHash: string, purpose: TokenPurpose, now: Date): Promise<User | null>;
  deleteEmailTokens(userId: string): Promise<void>;
  /** The account a Google identity (its `sub`) is linked to. */
  findByGoogle(subject: string): Promise<User | null>;
  /** False if this identity, or another one for this account, is already linked. */
  linkGoogle(userId: string, subject: string): Promise<boolean>;
}

/** What Google says about a visitor, after its signature was checked. */
export interface GoogleClaims {
  subject: string;
  email: string;
  emailVerified: boolean;
  /** Google runs this mailbox (Gmail or Workspace), so the address cannot have changed hands. */
  authoritative: boolean;
  name: string;
}

export interface GoogleProvider {
  authorizeUrl(input: {
    state: string;
    nonce: string;
    codeChallenge: string;
    redirectUri: string;
  }): string;
  /** Throws for anything that does not check out. */
  exchange(input: {
    code: string;
    codeVerifier: string;
    nonce: string;
    redirectUri: string;
  }): Promise<GoogleClaims>;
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
