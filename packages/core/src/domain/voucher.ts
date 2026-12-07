import { z } from "zod";

import { SUPPORTED_LOCALES, type SupportedLocale } from "./inquiry";

/**
 * Stay vouchers: a product is a number of nights sold in advance. A paid order is the voucher.
 * Guests ask for dates; the team confirms them in the panel, which uses up nights.
 * Money is kept in fils (1 AED = 100 fils).
 */

export const CURRENCY = "aed";
/** Stripe refuses smaller AED charges. */
const MIN_PRICE = 200;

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
  nights: number;
  price: number;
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
  nights: number;
  price: number;
  validMonths: number;
  locale: SupportedLocale;
  /** When the buyer agreed to the terms and went to pay. */
  createdAt: string;
  checkoutId?: string;
  paymentIntentId?: string;
  paidAt?: string;
  /** Last day (Dubai) on which a night can start, as YYYY-MM-DD. */
  validUntil?: string;
  refunded: number;
  disputedAt?: string;
}

export interface Stay {
  id: string;
  orderId: string;
  /** YYYY-MM-DD */
  checkIn: string;
  nights: number;
  status: StayStatus;
  note: string;
  createdAt: string;
  decidedAt?: string;
}

export interface Voucher extends Order {
  stays: Stay[];
  buyer: { name: string; email: string };
}

const nightsIn = (voucher: Voucher, status: StayStatus) =>
  voucher.stays.reduce((sum, stay) => sum + (stay.status === status ? stay.nights : 0), 0);

export const confirmedNights = (voucher: Voucher) => nightsIn(voucher, "confirmed");
export const requestedNights = (voucher: Voucher) => nightsIn(voucher, "requested");
export const remainingNights = (voucher: Voucher) => voucher.nights - confirmedNights(voucher);

/** Paid, not given back and not contested: nights can be used. */
export const isUsable = (order: Order) =>
  Boolean(order.paidAt) && !order.disputedAt && order.refunded < order.price;

export type VoucherState = "pending" | "active" | "used" | "expired" | "refunded" | "disputed";

export function voucherState(voucher: Voucher, today: string): VoucherState {
  if (!voucher.paidAt) return "pending";
  if (voucher.refunded >= voucher.price) return "refunded";
  if (voucher.disputedAt) return "disputed";
  if (remainingNights(voucher) <= 0) return "used";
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

export const productSchema = z.object({
  nights: z.coerce.number().int().min(1).max(365),
  /** Typed in AED, kept in fils. */
  price: z
    .string()
    .trim()
    .regex(/^\d{1,6}(\.\d{1,2})?$/)
    .transform((value) => Math.round(Number(value) * 100))
    .pipe(z.number().min(MIN_PRICE)),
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

export const teamStaySchema = stayRequestSchema;
