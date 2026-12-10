import { randomUUID } from "node:crypto";

import { z } from "zod";

import {
  ROOM_IDS,
  roomDatesSchema,
  roomSchema,
  type GuestBooking,
  type Room,
  type RoomId,
} from "@dune-prime/core/domain/booking";
import { bookingCancelledEmail } from "@dune-prime/core/domain/booking-emails";
import { stayEmail, teamEmail, type StayNotice } from "@dune-prime/core/domain/emails";
import type { InquiryRecord } from "@dune-prime/core/domain/inquiry";
import {
  memberAnswerSchema,
  type MemberInquiryEntry,
} from "@dune-prime/core/domain/member-inquiry";
import {
  stayMessageSchema,
  teamEmailSchema,
  type SentEmail,
} from "@dune-prime/core/domain/message";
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
import {
  newPartnerSchema,
  partnerDetailsSchema,
  type Partner,
} from "@dune-prime/core/domain/partner";
import {
  addDays,
  moneySchema,
  productSchema,
  serialSearch,
  teamStaySchema,
  type Product,
  type Voucher,
} from "@dune-prime/core/domain/voucher";
import type {
  InquiryRepository,
  Logger,
  MemberInquiryRepository,
  PartnerRedemptions,
} from "@dune-prime/core/ports";
import { RateLimiter } from "@dune-prime/core/security/rateLimit";
import type { AuthService } from "@dune-prime/core/services/AuthService";
import type { AdminNight, BookingService } from "@dune-prime/core/services/BookingService";
import { BusyError } from "@dune-prime/core/services/password";
import type { PartnerService } from "@dune-prime/core/services/PartnerService";
import type { VoucherService } from "@dune-prime/core/services/VoucherService";

import type { BookingRefundError, BookingRefunds, BookingRefundState } from "./booking-refunds";
import type { Messenger } from "./messages";
import { type RefundError, type Refunds, type RefundState } from "./refunds";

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
  | "not_available"
  | "busy"
  | "no_mail"
  | "not_sent"
  | "name_taken"
  | RefundError
  | BookingRefundError;

type Failure = { ok: false; error: PanelError };
export type Result<T = object> = ({ ok: true } & T) | Failure;

const fail = (error: PanelError): Failure => ({ ok: false, error });
const done = { ok: true } as const;
const isId = (id: string) => z.uuid().safeParse(id).success;
const listVouchersSchema = z.object({
  openRequests: z.boolean().default(false),
  serial: z.string().max(40).default("").transform(serialSearch),
  page: z.number().int().min(1).max(10_000).default(1),
});
const listMemberInquiriesSchema = z.object({
  waiting: z.boolean().default(false),
  page: z.number().int().min(1).max(10_000).default(1),
});
const decisionSchema = z.enum(["confirmed", "declined", "cancelled"]);
const stayNoticeSchema = z.object({
  message: stayMessageSchema,
  notify: z.boolean().default(true),
});
/** The teammate's explicit tick on the confirmation step of a key or status change. */
const confirmedSchema = z.object({ confirmed: z.literal(true) });
const PARTNER_REDEMPTIONS_SHOWN = 100;
const targetSchema = z.enum(["inquiry", "order"]);
const refundSchema = z.object({
  amount: moneySchema,
  expected: z.coerce.number().int().min(0),
  attempt: z.uuid(),
  confirmed: z.literal(true),
});
const policyRefundSchema = refundSchema
  .pick({ attempt: true, confirmed: true })
  .extend({ requestedOn: z.iso.date() });
const reopenSchema = refundSchema.pick({ confirmed: true });
const correctionSchema = z.object({
  expected: z.coerce.number().int().min(0),
  recorded: z.coerce.number().int().min(0),
  confirmed: z.literal(true),
});

const calendarSchema = z.object({
  roomId: z.enum(ROOM_IDS).catch(ROOM_IDS[0]),
  month: z
    .string()
    .regex(/^20\d\d-(0[1-9]|1[0-2])$/)
    .optional()
    .catch(undefined),
});
const listBookingsSchema = z.object({
  past: z.boolean().default(false),
  page: z.number().int().min(1).max(10_000).default(1),
});
const cancelBookingSchema = stayNoticeSchema.extend({ confirmed: z.literal(true) });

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
    private readonly vouchers: VoucherService,
    private readonly messenger: Messenger,
    private readonly refunds: Refunds,
    private readonly memberInquiries: MemberInquiryRepository,
    private readonly partners: PartnerService,
    private readonly bookings: BookingService,
    private readonly bookingRefunds: BookingRefunds,
    private readonly logger: Logger,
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

  /** What is waiting for the team, for the navigation. */
  async counts(token: string | undefined): Promise<
    Result<{
      newInquiries: number;
      openRequests: number;
      waitingMemberInquiries: number;
      bookingConflicts: number;
    }>
  > {
    if (!(await this.admin(token))) return fail("unauthorized");
    const [inquiries, openRequests, waiting, bookingConflicts] = await Promise.all([
      this.inquiries.list({ status: "New", limit: 0, offset: 0 }),
      this.vouchers.countRequests(),
      this.memberInquiries.list({ waiting: true, limit: 0, offset: 0 }),
      this.bookings.countConflicts(),
    ]);
    return {
      ...done,
      newInquiries: inquiries.total,
      openRequests,
      waitingMemberInquiries: waiting.total,
      bookingConflicts,
    };
  }

  /** Members' one-to-one inquiries, each with the stay card it names. */
  async listMemberInquiries(
    token: string | undefined,
    query: unknown,
  ): Promise<
    Result<{
      inquiries: (MemberInquiryEntry & { card: Voucher | null })[];
      total: number;
      page: number;
      canRefund: boolean;
    }>
  > {
    if (!(await this.admin(token))) return fail("unauthorized");
    const parsed = listMemberInquiriesSchema.safeParse(query);
    if (!parsed.success) return fail("invalid");
    const { waiting, page } = parsed.data;
    const result = await this.memberInquiries.list({
      waiting,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    });
    const inquiries = await Promise.all(
      result.inquiries.map(async (inquiry) => ({
        ...inquiry,
        card: inquiry.orderId ? await this.vouchers.find(inquiry.orderId) : null,
      })),
    );
    return { ...done, inquiries, total: result.total, page, canRefund: this.refunds.ready };
  }

  /** The answer is shown to the member in "My account"; nothing is emailed. */
  async answerMemberInquiry(
    token: string | undefined,
    id: string,
    input: unknown,
  ): Promise<Result> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = memberAnswerSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    if (!isId(id)) return fail("not_found");
    const { answer, previous } = parsed.data;
    const reply = { answer, by: user.email, at: new Date().toISOString() };
    const saved = await this.memberInquiries.answer(id.toLowerCase(), reply, previous || null);
    return saved ? done : fail("not_available");
  }

  async listInquiries(
    token: string | undefined,
    query: unknown,
  ): Promise<
    Result<{
      inquiries: InquiryRecord[];
      total: number;
      page: number;
      emails: SentEmail[];
      canEmail: boolean;
    }>
  > {
    if (!(await this.admin(token))) return fail("unauthorized");
    const parsed = listInquiriesSchema.safeParse(query);
    if (!parsed.success) return fail("invalid");
    const { status, page } = parsed.data;
    const result = await this.inquiries.list({
      status,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    });
    const ids = result.inquiries.map((inquiry) => inquiry.id);
    const emails = await this.messenger.history("inquiry", ids);
    return { ...done, ...result, page, emails, canEmail: this.messenger.ready };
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

  async listProducts(token: string | undefined): Promise<Result<{ products: Product[] }>> {
    if (!(await this.admin(token))) return fail("unauthorized");
    return { ...done, products: await this.vouchers.products() };
  }

  /** Creates a voucher product, or with `id` changes it. */
  async saveProduct(token: string | undefined, input: unknown, id?: string): Promise<Result> {
    if (!(await this.admin(token))) return fail("unauthorized");
    const parsed = productSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    if (id !== undefined && !isId(id)) return fail("not_found");
    return (await this.vouchers.saveProduct(parsed.data, id)) ? done : fail("not_found");
  }

  /** `confirmed` is the teammate's explicit tick on the confirmation step. */
  async deleteProduct(token: string | undefined, id: string, confirmed: unknown): Promise<Result> {
    if (!(await this.admin(token))) return fail("unauthorized");
    if (confirmed !== true) return fail("invalid");
    const deleted = isId(id) && (await this.vouchers.deleteProduct(id.toLowerCase()));
    return deleted ? done : fail("not_found");
  }

  async listVouchers(
    token: string | undefined,
    query: unknown,
  ): Promise<
    Result<{
      vouchers: Voucher[];
      total: number;
      page: number;
      emails: SentEmail[];
      canEmail: boolean;
      canRefund: boolean;
    }>
  > {
    if (!(await this.admin(token))) return fail("unauthorized");
    const parsed = listVouchersSchema.safeParse(query);
    if (!parsed.success) return fail("invalid");
    const { openRequests, serial, page } = parsed.data;
    const result = await this.vouchers.list({
      openRequests,
      serial,
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    });
    const ids = result.vouchers.map((voucher) => voucher.id);
    const emails = await this.messenger.history("order", ids);
    const can = { canEmail: this.messenger.ready, canRefund: this.refunds.ready };
    return { ...done, ...result, page, emails, ...can };
  }

  /* `emailed` in the next two: null when no email was asked for, false when it was not sent. */

  async addStay(
    token: string | undefined,
    input: unknown,
  ): Promise<Result<{ emailed: boolean | null }>> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = teamStaySchema.safeParse(input);
    const notice = stayNoticeSchema.safeParse(input);
    if (!parsed.success || !notice.success) return fail("invalid");
    if (!(await this.vouchers.addStay(parsed.data))) return fail("not_available");
    const { message, notify } = notice.data;
    if (!notify) return { ...done, emailed: null };
    const emailed = await this.tellGuest(user, "recorded", message, async () => {
      const voucher = await this.vouchers.find(parsed.data.orderId);
      return voucher && { voucher, stay: parsed.data };
    });
    return { ...done, emailed };
  }

  async decideStay(
    token: string | undefined,
    id: string,
    decision: unknown,
    message?: unknown,
    /** Only a cancellation can be made without telling the guest. */
    notify: unknown = true,
    /** What to deduct, in USD; needed to confirm and ignored otherwise. */
    amount?: unknown,
  ): Promise<Result<{ emailed: boolean | null }>> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = decisionSchema.safeParse(decision);
    const words = stayMessageSchema.safeParse(message);
    const tell = z.boolean().safeParse(notify);
    if (!parsed.success || !words.success || !tell.success) return fail("invalid");
    const deduction = parsed.data === "confirmed" ? moneySchema.safeParse(amount) : undefined;
    if (deduction && !deduction.success) return fail("invalid");
    const changed = isId(id) && (await this.vouchers.decideStay(id, parsed.data, deduction?.data));
    if (!changed) return fail("not_available");
    if (parsed.data === "cancelled" && !tell.data) return { ...done, emailed: null };
    const stayId = id.toLowerCase();
    const emailed = await this.tellGuest(user, parsed.data, words.data, async () => {
      const voucher = await this.vouchers.findByStay(stayId);
      const stay = voucher?.stays.find((s) => s.id === stayId);
      return voucher && stay ? { voucher, stay } : null;
    });
    return { ...done, emailed };
  }

  /** The decision is already saved: whatever goes wrong here only means "not sent". */
  private async tellGuest(
    user: User,
    notice: StayNotice,
    message: string,
    find: () => Promise<{
      voucher: Voucher;
      stay: { checkIn: string; nights: number; amount: number };
    } | null>,
  ): Promise<boolean> {
    try {
      const found = await find();
      if (!found) return false;
      const { voucher, stay } = found;
      const about = { target: "order", targetId: voucher.id, message, sentBy: user.email } as const;
      const email = stayEmail(voucher, notice, stay, message, this.messenger.replyTo);
      return await this.messenger.send(about, email);
    } catch (error) {
      console.error("Stay notice failed:", error instanceof Error ? error.message : error);
      return false;
    }
  }

  /** An email the team writes to an inquiry's sender or a voucher's buyer. */
  async sendEmail(
    token: string | undefined,
    target: unknown,
    id: string,
    input: unknown,
  ): Promise<Result> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const kind = targetSchema.safeParse(target);
    const parsed = teamEmailSchema.safeParse(input);
    if (!kind.success || !parsed.success) return fail("invalid");
    if (!isId(id)) return fail("not_found");
    const recipient = await this.recipient(kind.data, id.toLowerCase());
    if (!recipient) return fail("not_found");
    if (!this.messenger.ready) return fail("no_mail");
    const { subject, message } = parsed.data;
    const { to, locale } = recipient;
    const sent = await this.messenger.send(
      { target: kind.data, targetId: id.toLowerCase(), message, sentBy: user.email },
      teamEmail(to, locale, subject, message, this.messenger.replyTo),
    );
    return sent ? done : fail("not_sent");
  }

  /** The address and language always come from the stored item, never from the browser. */
  private async recipient(target: "inquiry" | "order", id: string) {
    if (target === "inquiry") {
      const inquiry = await this.inquiries.find(id);
      return inquiry && { to: inquiry.email, locale: inquiry.locale };
    }
    const voucher = await this.vouchers.find(id);
    return voucher?.paidAt ? { to: voucher.buyer.email, locale: voucher.locale } : null;
  }

  /** `attempt` belongs to the one confirmation form this answer is shown in. */
  async refundState(
    token: string | undefined,
    orderId: string,
    requestedOn?: unknown,
  ): Promise<Result<RefundState & { attempt: string }>> {
    if (!(await this.admin(token))) return fail("unauthorized");
    if (!isId(orderId)) return fail("not_found");
    const date = z.iso.date().safeParse(requestedOn).data;
    const state = await this.refunds.state(orderId.toLowerCase(), date);
    return typeof state === "string" ? fail(state) : { ...done, ...state, attempt: randomUUID() };
  }

  /** Moves real money. `confirmed` is the teammate's explicit tick on the confirmation step. */
  async refund(
    token: string | undefined,
    orderId: string,
    input: unknown,
  ): Promise<Result<{ recorded: boolean }>> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = refundSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    if (!isId(orderId)) return fail("not_found");
    const { amount, expected, attempt } = parsed.data;
    const id = orderId.toLowerCase();
    const result = await this.refunds.refund(id, amount, expected, attempt, user.id);
    return typeof result === "string" ? fail(result) : { ...done, ...result };
  }

  /** Moves real money: the policy refund, whose amount is not for the browser to say. */
  async policyRefund(
    token: string | undefined,
    orderId: string,
    input: unknown,
  ): Promise<Result<{ recorded: boolean }>> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = policyRefundSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    if (!isId(orderId)) return fail("not_found");
    const id = orderId.toLowerCase();
    const { requestedOn, attempt } = parsed.data;
    const result = await this.refunds.policyRefund(id, requestedOn, attempt, user.id);
    return typeof result === "string" ? fail(result) : { ...done, ...result };
  }

  /** Opens a card closed for a policy refund that was not made. No money moves. */
  async reopenPolicyRefund(
    token: string | undefined,
    orderId: string,
    input: unknown,
  ): Promise<Result> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    if (!reopenSchema.safeParse(input).success) return fail("invalid");
    if (!isId(orderId)) return fail("not_found");
    const result = await this.refunds.reopen(orderId.toLowerCase(), user.id);
    return result === true ? done : fail(result);
  }

  /** Sets the refunded record to the provider's lower figure. No money moves. */
  async correctRefund(token: string | undefined, orderId: string, input: unknown): Promise<Result> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = correctionSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    if (!isId(orderId)) return fail("not_found");
    const { expected, recorded } = parsed.data;
    const result = await this.refunds.correct(orderId.toLowerCase(), expected, recorded, user.id);
    return result === true ? done : fail(result);
  }

  /*
   * Partner companies. Keys are shown once, in the answer of `createPartner` or
   * `rotatePartnerKey`, and never stored or logged; the log names the partner and the teammate.
   */

  async listPartners(token: string | undefined): Promise<Result<{ partners: Partner[] }>> {
    if (!(await this.admin(token))) return fail("unauthorized");
    return { ...done, partners: await this.partners.list() };
  }

  /** The partner with its most recent approved redemptions and the totals. */
  async getPartner(
    token: string | undefined,
    id: string,
  ): Promise<Result<{ partner: Partner; redemptions: PartnerRedemptions }>> {
    if (!(await this.admin(token))) return fail("unauthorized");
    const partner = isId(id) ? await this.partners.get(id.toLowerCase()) : null;
    if (!partner) return fail("not_found");
    const redemptions = await this.partners.redemptionsOf(partner.name, PARTNER_REDEMPTIONS_SHOWN);
    return { ...done, partner, redemptions };
  }

  /** `input`: { name, contactEmail, note }. The name cannot be changed afterwards. */
  async createPartner(
    token: string | undefined,
    input: unknown,
  ): Promise<Result<{ partner: Partner; key: string }>> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = newPartnerSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    const created = await this.partners.create(parsed.data);
    if (!created) return fail("name_taken");
    this.logger.info("Partner created from the panel", {
      partnerId: created.partner.id,
      by: user.id,
    });
    return { ...done, ...created };
  }

  /** `input`: { confirmed: true }. The old key stops working at once. */
  async rotatePartnerKey(
    token: string | undefined,
    id: string,
    input: unknown,
  ): Promise<Result<{ key: string }>> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    if (!confirmedSchema.safeParse(input).success) return fail("invalid");
    const key = isId(id) ? await this.partners.rotateKey(id.toLowerCase()) : null;
    if (!key) return fail("not_found");
    this.logger.info("Partner key replaced from the panel", {
      partnerId: id.toLowerCase(),
      by: user.id,
    });
    return { ...done, key };
  }

  /** `input`: { confirmed: true }. The API answers 401 from now on; approved redemptions stay. */
  async suspendPartner(token: string | undefined, id: string, input: unknown): Promise<Result> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    if (!confirmedSchema.safeParse(input).success) return fail("invalid");
    if (!isId(id) || !(await this.partners.suspend(id.toLowerCase()))) return fail("not_found");
    this.logger.info("Partner suspended from the panel", {
      partnerId: id.toLowerCase(),
      by: user.id,
    });
    return done;
  }

  async reactivatePartner(token: string | undefined, id: string, input: unknown): Promise<Result> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    if (!confirmedSchema.safeParse(input).success) return fail("invalid");
    if (!isId(id) || !(await this.partners.reactivate(id.toLowerCase()))) return fail("not_found");
    this.logger.info("Partner reactivated from the panel", {
      partnerId: id.toLowerCase(),
      by: user.id,
    });
    return done;
  }

  /** `input`: { contactEmail, note }. */
  async updatePartner(token: string | undefined, id: string, input: unknown): Promise<Result> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = partnerDetailsSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    if (!isId(id) || !(await this.partners.updateDetails(id.toLowerCase(), parsed.data))) {
      return fail("not_found");
    }
    this.logger.info("Partner details saved from the panel", {
      partnerId: id.toLowerCase(),
      by: user.id,
    });
    return done;
  }

  /* Room prices and bookings. */

  /** The rooms, and one room's nights in one month (`YYYY-MM`, this month in Dubai unless given). */
  async roomCalendar(
    token: string | undefined,
    query: unknown,
  ): Promise<
    Result<{ rooms: Room[]; roomId: RoomId; month: string; today: string; nights: AdminNight[] }>
  > {
    if (!(await this.admin(token))) return fail("unauthorized");
    const parsed = calendarSchema.safeParse(query);
    if (!parsed.success) return fail("invalid");
    const today = this.bookings.today();
    const { roomId, month = today.slice(0, 7) } = parsed.data;
    const first = `${month}-01`;
    // 31 days after the 1st is always in the next month.
    const last = addDays(`${addDays(first, 31).slice(0, 7)}-01`, -1);
    const [rooms, nights] = await Promise.all([
      this.bookings.rooms(),
      this.bookings.calendar(roomId, first, last),
    ]);
    rooms.sort((a, b) => ROOM_IDS.indexOf(a.id) - ROOM_IDS.indexOf(b.id));
    return { ...done, rooms, roomId, month, today, nights };
  }

  /** `input`: { id, annualRent (AED as typed, empty for none), multiplier, open }. */
  async saveRoom(token: string | undefined, input: unknown): Promise<Result> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = roomSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    await this.bookings.saveRoom(parsed.data);
    this.logger.info("Room saved from the panel", { ...parsed.data, by: user.id });
    return done;
  }

  /** "not_available" when asked to block a night that a booking has. */
  async setRoomDates(token: string | undefined, input: unknown): Promise<Result> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = roomDatesSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    if (!(await this.bookings.setDates(parsed.data))) return fail("not_available");
    this.logger.info("Room dates changed from the panel", { ...parsed.data, by: user.id });
    return done;
  }

  async listBookings(
    token: string | undefined,
    query: unknown,
  ): Promise<Result<{ bookings: GuestBooking[]; total: number; page: number }>> {
    if (!(await this.admin(token))) return fail("unauthorized");
    const parsed = listBookingsSchema.safeParse(query);
    if (!parsed.success) return fail("invalid");
    const { past, page } = parsed.data;
    const result = await this.bookings.list({ past, page, pageSize: PAGE_SIZE });
    return { ...done, ...result, page };
  }

  /** A paid booking. `attempt` belongs to the one refund form this answer is shown in. */
  async getBooking(
    token: string | undefined,
    id: string,
  ): Promise<
    Result<{
      booking: GuestBooking;
      today: string;
      canEmail: boolean;
      refund: BookingRefundState | BookingRefundError;
      attempt: string;
    }>
  > {
    if (!(await this.admin(token))) return fail("unauthorized");
    const found = isId(id) ? await this.bookings.find(id.toLowerCase()) : null;
    if (!found?.paidAt) return fail("not_found");
    const refund = await this.bookingRefunds.state(found.id);
    return {
      ...done,
      booking: found,
      today: this.bookings.today(),
      canEmail: this.messenger.ready,
      refund,
      attempt: randomUUID(),
    };
  }

  /**
   * Frees the dates; no money moves. `input`: { confirmed: true, message, notify }. `emailed` as
   * for stays: null when no email was asked for, false when it was not sent.
   */
  async cancelBooking(
    token: string | undefined,
    id: string,
    input: unknown,
  ): Promise<Result<{ emailed: boolean | null }>> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = cancelBookingSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    if (!isId(id)) return fail("not_found");
    const bookingId = id.toLowerCase();
    if (!(await this.bookings.cancel(bookingId))) return fail("not_available");
    this.logger.info("Booking cancelled from the panel", { bookingId, by: user.id });
    const { message, notify } = parsed.data;
    if (!notify) return { ...done, emailed: null };
    return { ...done, emailed: await this.tellCancelled(bookingId, message) };
  }

  /** The cancellation is already saved: whatever goes wrong here only means "not sent". */
  private async tellCancelled(id: string, message: string): Promise<boolean> {
    try {
      const booking = await this.bookings.find(id);
      if (!booking) return false;
      const email = bookingCancelledEmail(booking, message, this.messenger.replyTo);
      return await this.messenger.deliver(id, email);
    } catch (error) {
      console.error("Booking notice failed:", error instanceof Error ? error.message : error);
      return false;
    }
  }

  /** Moves real money. `confirmed` is the teammate's explicit tick on the confirmation step. */
  async refundBooking(
    token: string | undefined,
    id: string,
    input: unknown,
  ): Promise<Result<{ recorded: boolean }>> {
    const user = await this.admin(token);
    if (!user) return fail("unauthorized");
    const parsed = refundSchema.safeParse(input);
    if (!parsed.success) return fail("invalid");
    if (!isId(id)) return fail("not_found");
    const { amount, expected, attempt } = parsed.data;
    const key = id.toLowerCase();
    const result = await this.bookingRefunds.refund(key, amount, expected, attempt, user.id);
    return typeof result === "string" ? fail(result) : { ...done, ...result };
  }
}
