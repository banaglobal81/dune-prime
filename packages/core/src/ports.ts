import type { Booking, GuestBooking, Room, RoomDate, RoomId } from "./domain/booking";
import type { InquiryRecord, InquiryStatus, SupportedLocale } from "./domain/inquiry";
import type { MemberInquiry, MemberInquiryEntry } from "./domain/member-inquiry";
import type { EmailTarget, SentEmail } from "./domain/message";
import type { Partner, PartnerStatus } from "./domain/partner";
import type { Role, TokenPurpose, User } from "./domain/user";
import type { Order, Product, Stay, StayStatus, Voucher } from "./domain/voucher";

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
  find(id: string): Promise<InquiryRecord | null>;
  /** Newest first, for the admin panel. */
  list(query: InquiryQuery): Promise<{ inquiries: InquiryRecord[]; total: number }>;
  /** False when there is no such inquiry. */
  update(id: string, change: { status?: InquiryStatus; owner?: string }): Promise<boolean>;
  /**
   * Deletes, with their sent emails, the inquiries whose last contact is more than 24 months
   * before `now`: receipt, a save in the panel or an email the provider accepted. Those at
   * `Agreement` (partners) are kept. Returns how many were deleted.
   */
  deleteExpired(now: Date): Promise<number>;
}

export interface InquiryQuery {
  status?: InquiryStatus;
  limit: number;
  offset: number;
}

export interface MemberInquiryRepository {
  add(inquiry: MemberInquiry): Promise<void>;
  /** A member's own, newest first (the latest 50). */
  listByUser(userId: string): Promise<MemberInquiry[]>;
  /** Newest first, for the admin panel. `waiting`: only those without an answer. */
  list(query: {
    waiting: boolean;
    limit: number;
    offset: number;
  }): Promise<{ inquiries: MemberInquiryEntry[]; total: number }>;
  /**
   * Writes or replaces the answer, only while the one stored was written at `previous` (null:
   * none yet), so two teammates cannot silently overwrite each other.
   */
  answer(
    id: string,
    reply: { answer: string; by: string; at: string },
    previous: string | null,
  ): Promise<boolean>;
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

export interface VoucherQuery {
  /** Only vouchers with a date request waiting for the team. */
  openRequests?: boolean;
  /** Part of a serial number, already passed through `serialSearch`. */
  serial?: string;
  limit: number;
  offset: number;
}

/** A redemption as the partner who started it sees it. */
export interface RedemptionRecord {
  id: string;
  orderId: string;
  serial: string;
  partner: string;
  /** The balance when started; once approved, what was moved. */
  amount: number;
  createdAt: string;
  expiresAt: string;
  /** These two are set together, on approval. */
  reference?: string;
  approvedAt?: string;
}

export interface NewRedemption {
  id: string;
  orderId: string;
  partner: string;
  /** The emailed code is never stored itself. */
  codeHash: string;
  createdAt: string;
  expiresAt: string;
}

export type ApprovalResult =
  "approved" | "not_found" | "wrong_code" | "too_many" | "expired" | "unavailable";

export interface VoucherRepository {
  /** In the order they were created. */
  listProducts(): Promise<Product[]>;
  findProduct(id: string): Promise<Product | null>;
  /** Creates the product, or replaces the one with this id (its creation time stays). */
  saveProduct(product: Product): Promise<void>;
  /**
   * Removes a product that no order refers to. One with orders is only marked deleted: it is no
   * longer listed or found, and its cards, which hold their own copy, are untouched.
   * False if there is no such product.
   */
  deleteProduct(id: string, at: Date): Promise<boolean>;
  /**
   * False, creating nothing, when the account is at the daily limit at `order.createdAt`: cards
   * paid that Dubai day plus unpaid orders whose payment page may still be paid. Checks and
   * writes in one step.
   */
  createOrder(order: Order): Promise<boolean>;
  /** Removes an order whose payment page the buyer never got. A paid one stays. */
  dropOrder(orderId: string): Promise<void>;
  setCheckout(orderId: string, checkoutId: string, url: string): Promise<void>;
  /** The newest unpaid payment page for the same purchase, opened at or after `since`. */
  findOpenCheckout(
    purchase: { userId: string; productId: string; locale: SupportedLocale },
    since: Date,
  ): Promise<string | null>;
  /** Whether any card of the account has had the policy refund. */
  hasPolicyRefund(userId: string): Promise<boolean>;
  /**
   * Closes the card for the policy refund, in one step. False when `policyRefundBlocks` has a
   * reason, including a simultaneous claim on another card of the account. True again for a card
   * already claimed with nothing recorded as refunded, so a lost answer can be tried again: the
   * time moves to `at`, the request date stays.
   */
  claimPolicyRefund(orderId: string, at: Date, requestedOn: string): Promise<boolean>;
  /** Opens the card again: no money moved. */
  releasePolicyRefund(orderId: string): Promise<void>;
  findVoucher(orderId: string): Promise<Voucher | null>;
  /** The voucher a stay belongs to. */
  findByStay(stayId: string): Promise<Voucher | null>;
  /** Date requests waiting for the team, on paid vouchers. */
  countRequests(): Promise<number>;
  /** True only the first time, however often the payment is reported. */
  markPaid(
    orderId: string,
    paymentIntentId: string,
    paidAt: Date,
    validUntil: string,
    serial: string,
  ): Promise<boolean>;
  /**
   * `total` is everything refunded so far; a smaller, late report changes nothing. Found by
   * the order id or the payment. False when neither is known.
   */
  recordRefund(ref: { orderId?: string; paymentIntentId: string }, total: number): Promise<boolean>;
  /**
   * Sets the refunded figure, lower included, only while it is still `from`. For a refund that
   * failed after it was recorded; `recordRefund` never lowers it.
   */
  correctRefund(orderId: string, from: number, to: number, reopen: boolean): Promise<boolean>;
  /** Null lifts the hold. False when the payment is not known. */
  setDispute(paymentIntentId: string, at: Date | null): Promise<boolean>;
  /** A visitor's paid vouchers, newest first. */
  listByUser(userId: string): Promise<Voucher[]>;
  /** Every paid voucher, newest first, for the panel. */
  listPaid(query: VoucherQuery): Promise<{ vouchers: Voucher[]; total: number }>;
  /*
   * The next three check and write in one step, so that simultaneous calls cannot spend or give
   * back more than the card holds. All refuse a card that is unpaid, closed or disputed, and the
   * stay methods a refunded one (a
   * stay may still be declined, withdrawn or cancelled on one).
   */
  /** A confirmed stay needs its amount in the balance, a request only a balance above zero. */
  addStay(stay: Stay): Promise<boolean>;
  /** Moves a stay on from one of `from`. Confirming deducts `amount`, which must be left. */
  changeStay(
    stayId: string,
    from: readonly StayStatus[],
    to: StayStatus,
    at: Date,
    amount?: number,
  ): Promise<boolean>;
  /**
   * Keeps `amount` out of the balance while it is being refunded, replacing an earlier hold.
   * False unless it is unused: confirmed deductions + `refunded` + `amount` within the value.
   */
  holdRefund(orderId: string, refunded: number, amount: number, at: Date): Promise<boolean>;
  releaseRefundHold(orderId: string): Promise<void>;
  /*
   * Partner redemptions. `startRedemption` and `approveRedemption` check and write in one step,
   * holding the card like the stay and refund methods above. A card that has been redeemed can no
   * longer be claimed for the policy refund or held for another refund.
   */
  findOrderBySerial(serial: string): Promise<string | null>;
  /**
   * Ends the card's earlier codes. "unavailable" for a card that cannot be used, is past its
   * validity at `createdAt` or has no balance; "too_many" at the hourly limit of starts.
   */
  startRedemption(
    redemption: NewRedemption,
  ): Promise<{ amount: number } | "unavailable" | "too_many">;
  /** Ends a pending code at `at`. */
  expireRedemption(id: string, at: Date): Promise<void>;
  /**
   * Moves the whole balance to the partner and cancels the card's waiting date requests. Wrong
   * codes are counted. An approved redemption answers "approved" again for the same code and
   * changes nothing.
   */
  approveRedemption(
    attempt: { id: string; partner: string; codeHash: string; reference: string },
    at: Date,
  ): Promise<ApprovalResult>;
  /** Null unless this partner started it. */
  findRedemption(id: string, partner: string): Promise<RedemptionRecord | null>;
  /** Newest first, at most `limit`; the totals cover every approved redemption of the partner. */
  approvedRedemptionsOf(partner: string, limit: number): Promise<PartnerRedemptions>;
}

export interface PartnerRedemptions {
  redemptions: {
    id: string;
    serial: string;
    amount: number;
    reference: string;
    approvedAt: string;
  }[];
  count: number;
  /** Sum of the approved amounts, in USD. */
  total: number;
}

export interface StoredPartner extends Partner {
  /** SHA-256 hex of the key. Never leaves the repository except as this input. */
  keyHash: string;
}

/** The partner registry. Methods that change one partner answer false when it does not exist. */
export interface PartnerRepository {
  /** False when the name (in any case) or the key hash is already taken. */
  create(partner: StoredPartner): Promise<boolean>;
  /** By name. */
  list(): Promise<Partner[]>;
  find(id: string): Promise<Partner | null>;
  findByKeyHash(keyHash: string): Promise<Partner | null>;
  setKey(id: string, keyHash: string, keyHint: string, at: Date): Promise<boolean>;
  /** Keeps the first suspension time when suspended again. */
  setStatus(id: string, status: PartnerStatus, at: Date): Promise<boolean>;
  updateDetails(id: string, details: { contactEmail: string; note: string }): Promise<boolean>;
  /** Sets last use to `at` unless it was set less than `minGapMs` earlier. */
  touch(id: string, at: Date, minGapMs: number): Promise<void>;
}

export interface BookingQuery {
  /** Stays that have ended or were cancelled, instead of the coming ones. */
  past: boolean;
  today: string;
  page: number;
  pageSize: number;
}

/**
 * Rooms and their bookings. `createBooking`, `markPaid` and `setDates` check and write in one step,
 * holding the room, so that two guests cannot get the same night.
 */
export interface BookingRepository {
  listRooms(): Promise<Room[]>;
  saveRoom(room: Room): Promise<void>;
  /** Nights with something special, from `from` to `to`. */
  listDates(roomId: RoomId, from: string, to: string): Promise<RoomDate[]>;
  /**
   * Adds a special price or a block to the nights, keeping the other; null removes both. False to
   * block a taken night.
   */
  setDates(
    roomId: RoomId,
    nights: string[],
    value: { price: number | null; blocked: boolean } | null,
    at: Date,
  ): Promise<boolean>;
  /** Bookings that take a night from `from` to `to` (see `occupies`). */
  listOccupying(roomId: RoomId, from: string, to: string, at: Date): Promise<GuestBooking[]>;
  /**
   * "taken" when a night is blocked or taken, "limit" when the guest has `MAX_OPEN_HOLDS` unpaid
   * bookings with their dates still kept.
   */
  createBooking(booking: Booking): Promise<"created" | "taken" | "limit">;
  /** The guest's unpaid bookings whose dates are still kept. */
  listOpenHolds(userId: string, at: Date): Promise<GuestBooking[]>;
  setCheckout(id: string, checkoutId: string, url: string): Promise<void>;
  /** Removes an unpaid booking. */
  dropBooking(id: string): Promise<void>;
  find(id: string): Promise<GuestBooking | null>;
  /** Paid ones, newest first. */
  listByUser(userId: string): Promise<GuestBooking[]>;
  /** Paid ones: coming stays by check-in, past and cancelled ones newest first. */
  listPaid(query: BookingQuery): Promise<{ bookings: GuestBooking[]; total: number }>;
  /** Paid bookings without dates that are not refunded in full. */
  countConflicts(): Promise<number>;
  /**
   * Null if it was paid before. "conflict" when a night has since been blocked or paid for by
   * another booking.
   */
  markPaid(id: string, paymentIntentId: string, at: Date): Promise<"confirmed" | "conflict" | null>;
  /** False unless it is paid and not yet cancelled. */
  cancel(id: string, at: Date): Promise<boolean>;
  /** `total` is everything given back so far; the larger figure wins. False for no such booking. */
  recordRefund(ref: { orderId?: string; paymentIntentId: string }, total: number): Promise<boolean>;
  setDispute(paymentIntentId: string, at: Date | null): Promise<boolean>;
}

export type PaymentEvent =
  | {
      type: "paid";
      /** Set for a room booking; stay cards have none. */
      kind?: "booking";
      orderId: string;
      paymentIntentId: string;
      amount: number;
      currency: string;
    }
  | { type: "refunded"; kind?: "booking"; orderId?: string; paymentIntentId: string; total: number }
  | { type: "disputed"; paymentIntentId: string; open: boolean };

/** A webhook message that the payment provider did not sign. */
export class BadSignatureError extends Error {}

export interface PaymentGateway {
  /** A hosted payment page for one order. */
  createCheckout(input: {
    kind?: "booking";
    orderId: string;
    name: string;
    amount: number;
    currency: string;
    email: string;
    locale: SupportedLocale;
    successUrl: string;
    cancelUrl: string;
    /** The page cannot be paid after this. */
    expiresAt: Date;
  }): Promise<{ id: string; url: string }>;
  /** Closes a payment page so that it can no longer be paid. Throws unless it was still open. */
  expireCheckout(checkoutId: string): Promise<void>;
  /** The payment of a checkout, or null while it has not been paid. */
  findPayment(checkoutId: string): Promise<Extract<PaymentEvent, { type: "paid" }> | null>;
  /** Throws `BadSignatureError` unless the provider signed it. Null for events that do not matter here. */
  readEvent(body: string, signature: string): PaymentEvent | null;
}

/** The provider turned the refund down: no money moved. Any other error leaves that unknown. */
export class RefundRefusedError extends Error {}

/** Giving money back, from the team panel. */
export interface RefundGateway {
  /** The money of a payment given back or on its way, as the provider has it now. */
  refunded(paymentIntentId: string): Promise<number>;
  /**
   * False when the provider reports the refund as failed; throws `RefundRefusedError` when it
   * refuses the request. The same `key` refunds once.
   */
  refund(input: {
    paymentIntentId: string;
    orderId: string;
    amount: number;
    key: string;
  }): Promise<boolean>;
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

export interface SentEmailRepository {
  add(email: SentEmail): Promise<void>;
  /** Oldest first. */
  list(target: EmailTarget, targetIds: string[]): Promise<SentEmail[]>;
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
