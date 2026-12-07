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

export interface ProductView {
  id: string;
  version: string;
  nights: number;
  /** In fils. */
  price: number;
  validMonths: number;
  name: string;
  description: string;
  terms: string;
}

export interface StayView {
  id: string;
  checkIn: string;
  nights: number;
  status: "requested" | "confirmed" | "declined" | "cancelled";
}

export interface VoucherView {
  id: string;
  name: string;
  terms: string;
  nights: number;
  remaining: number;
  /** Nights that can still be asked for (those waiting for an answer are held). */
  available: number;
  validUntil: string;
  state: "active" | "used" | "expired" | "refunded" | "disputed";
  stays: StayView[];
}

export function formatPrice(locale: LanguageCode, fils: number): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency: "AED" }).format(fils / 100);
}

/** Replaces {name} placeholders of a catalog string. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}
