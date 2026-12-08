/** Shared by the voucher routes and the pages that call them. */
import type { LanguageCode } from "./languages";

export const VOUCHER_API = {
  products: "/api/vouchers/products/",
  mine: "/api/vouchers/mine/",
  checkout: "/api/vouchers/checkout/",
  confirm: "/api/vouchers/confirm/",
  stays: "/api/vouchers/stays/",
  withdraw: "/api/vouchers/stays/withdraw/",
} as const;

/* All money is in US cents. */

export interface ProductView {
  id: string;
  version: string;
  /** Face value of the card, which is also its price. */
  value: number;
  validMonths: number;
  name: string;
  description: string;
  terms: string;
}

/** The answer of `VOUCHER_API.products`. */
export interface ProductList {
  products: ProductView[];
  /** False while cards cannot be paid for online. */
  purchaseOpen: boolean;
  /** The signed-in member has had their one policy refund: new cards do not get it. */
  refundUsed: boolean;
}

export interface StayView {
  id: string;
  checkIn: string;
  nights: number;
  status: "requested" | "confirmed" | "declined" | "cancelled";
  /** Deducted from the card; 0 unless the stay is confirmed. */
  amount: number;
}

/** Use of the card on a partner platform, which moved its balance there. */
export interface PartnerUseView {
  id: string;
  partner: string;
  amount: number;
  /** ISO time of the approval. */
  approvedAt: string;
}

export interface VoucherView {
  id: string;
  /** DP-XXXX-XXXX-XXXX */
  serial: string;
  name: string;
  terms: string;
  value: number;
  /** What can still be spent. */
  balance: number;
  /** Money given back to the buyer, no longer on the card. */
  refunded: number;
  validUntil: string;
  /** Dates can be requested only while "active". */
  state: "active" | "used" | "expired" | "refunded" | "disputed";
  stays: StayView[];
  redemptions: PartnerUseView[];
}

/** The card face's colour, by value range (US cents). */
export function cardFinish(value: number): "sand" | "clay" | "lagoon" | "night" {
  if (value >= 1_000_000) return "night";
  if (value >= 500_000) return "lagoon";
  return value >= 100_000 ? "clay" : "sand";
}

export function formatPrice(locale: LanguageCode, cents: number): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }).format(cents / 100);
}

/** Replaces {name} placeholders of a catalog string. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}
