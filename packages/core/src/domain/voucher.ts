import { z } from "zod";

import { SUPPORTED_LOCALES, type SupportedLocale } from "./inquiry";

/**
 * Stay cards (called vouchers in the code): a stored balance bought in advance. A paid order is the
 * card. Guests ask for dates; the team confirms them in the panel and types the amount to deduct.
 * Money is kept in US cents.
 */

export const CURRENCY = "usd";
/** A card is worth any whole number of US dollars in this range, and costs what it is worth. */
export const MIN_CARD_VALUE = 100;
export const MAX_CARD_VALUE = 100_000;
/** Offered in the panel as one-click values. */
export const CARD_VALUES = [500, 1000, 5000, 10000] as const;
/** How long a refund being made from the panel keeps its amount out of the balance. */
export const REFUND_HOLD_MS = 10 * 60_000;

/** No 0, O, 1, I or L. */
const SERIAL_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** DP-XXXX-XXXX-XXXX. `pick(n)` returns a random whole number below n. */
export function newSerial(pick: (max: number) => number): string {
  const group = () =>
    Array.from({ length: 4 }, () => SERIAL_ALPHABET[pick(SERIAL_ALPHABET.length)]).join("");
  return `DP-${group()}-${group()}-${group()}`;
}

/** What was typed into the serial search, without case, spaces and dashes. */
export const serialSearch = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** US cents as shown in emails and the panel. */
export const usd = (cents: number) =>
  `USD ${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const STAY_STATUSES = ["requested", "confirmed", "declined", "cancelled"] as const;
export type StayStatus = (typeof STAY_STATUSES)[number];

export interface VoucherText {
  name: string;
  description: string;
  /** Conditions shown before payment: refunds, cancellation, which homes. */
  terms: string;
}

/** English is complete; any field another language leaves out is shown in English. */
export type VoucherTexts = { en: VoucherText } & Partial<
  Record<Exclude<SupportedLocale, "en">, Partial<VoucherText>>
>;

export function textFor(texts: VoucherTexts, locale: SupportedLocale): VoucherText {
  const own: Partial<VoucherText> = texts[locale] ?? {};
  return {
    name: own.name || texts.en.name,
    description: own.description || texts.en.description,
    terms: own.terms || texts.en.terms,
  };
}

export interface Product {
  id: string;
  /** Face value, which is also the price. */
  value: number;
  validMonths: number;
  texts: VoucherTexts;
  published: boolean;
  createdAt: string;
  /** Also the version a buyer saw: a purchase of an older one is refused. */
  updatedAt: string;
}

/** What was bought, copied from the product so that later edits do not change it. */
export interface Order {
  id: string;
  userId: string;
  productId: string;
  texts: VoucherTexts;
  value: number;
  validMonths: number;
  locale: SupportedLocale;
  /** When the buyer agreed to the terms and went to pay. */
  createdAt: string;
  checkoutId?: string;
  paymentIntentId?: string;
  paidAt?: string;
  /** Given when the card is paid. */
  serial?: string;
  /** Last day (Dubai) on which a night can start, as YYYY-MM-DD. */
  validUntil?: string;
  refunded: number;
  /** The amount of a panel refund in progress, which cannot be spent until `refundHoldUntil`. */
  refundHold?: number;
  refundHoldUntil?: string;
  disputedAt?: string;
}

export interface Stay {
  id: string;
  orderId: string;
  /** YYYY-MM-DD */
  checkIn: string;
  nights: number;
  status: StayStatus;
  /** Deducted from the card when confirmed; 0 for a stay that never was. */
  amount: number;
  note: string;
  createdAt: string;
  decidedAt?: string;
}

export interface Voucher extends Order {
  stays: Stay[];
  buyer: { name: string; email: string };
}

/** The deductions of confirmed stays. */
export const usedAmount = (stays: readonly Stay[]) =>
  stays.reduce((sum, stay) => sum + (stay.status === "confirmed" ? stay.amount : 0), 0);

export const heldAmount = (order: Order, now: Date) =>
  order.refundHoldUntil && order.refundHoldUntil > now.toISOString() ? (order.refundHold ?? 0) : 0;

/**
 * What can still be spent. Never negative: a refund made at the payment provider can be larger
 * than what was left.
 */
export const balanceOf = (voucher: Order & { stays: readonly Stay[] }, now = new Date()) =>
  Math.max(
    0,
    voucher.value - usedAmount(voucher.stays) - voucher.refunded - heldAmount(voucher, now),
  );

/** Paid, not wholly given back and not contested. */
export const isUsable = (order: Order) =>
  Boolean(order.paidAt) && !order.disputedAt && order.refunded < order.value;

export type VoucherState = "pending" | "active" | "used" | "expired" | "refunded" | "disputed";

export function voucherState(voucher: Voucher, today: string, now = new Date()): VoucherState {
  if (!voucher.paidAt) return "pending";
  if (voucher.refunded >= voucher.value) return "refunded";
  if (voucher.disputedAt) return "disputed";
  if (balanceOf(voucher, now) <= 0) return "used";
  return voucher.validUntil && today > voucher.validUntil ? "expired" : "active";
}

/** The calendar date in Dubai. */
export function dubaiDate(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(at);
}

export function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

/** The same day some months later, or that month's last day when it is shorter. */
export function addMonths(date: string, months: number): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

const text = (max: number) => z.string().trim().max(max);
const optionalText = z.object({ name: text(120), description: text(2000), terms: text(4000) });

/** Typed in USD, kept in cents. */
export const moneySchema = z
  .string()
  .trim()
  .regex(/^\d{1,7}(\.\d{1,2})?$/)
  .transform((value) => Math.round(Number(value) * 100))
  .pipe(z.number().min(1));

export const productSchema = z.object({
  /** Typed in whole USD, kept in cents. */
  value: z.coerce
    .number()
    .int()
    .min(MIN_CARD_VALUE)
    .max(MAX_CARD_VALUE)
    .transform((value) => value * 100),
  validMonths: z.coerce.number().int().min(1).max(60),
  published: z.boolean(),
  texts: z
    .object({
      en: z.object({
        name: text(120).min(1),
        description: text(2000),
        terms: text(4000).min(1),
      }),
      ko: optionalText,
      th: optionalText,
      zh: optionalText,
      ja: optionalText,
    })
    .partial({ ko: true, th: true, zh: true, ja: true }),
});
export type ProductInput = z.infer<typeof productSchema>;

const day = z.iso.date();
const stayNights = z.coerce.number().int().min(1).max(365);

export const checkoutSchema = z.object({
  productId: z.uuid(),
  version: z.string().max(40),
  agreed: z.literal(true),
  locale: z.enum(SUPPORTED_LOCALES),
});

export const stayRequestSchema = z.object({
  orderId: z.uuid(),
  checkIn: day,
  nights: stayNights,
  note: text(500).default(""),
});

/** A stay the team records, with what it costs. */
export const teamStaySchema = stayRequestSchema.extend({ amount: moneySchema });
