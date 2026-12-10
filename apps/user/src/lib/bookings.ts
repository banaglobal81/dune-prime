/**
 * Shared by the booking routes and the pages that call them. Prices are in fils (AED 1/100); a
 * booking's own amounts are in fils or US cents, by its currency.
 */
import type { BookingCurrency } from "@dune-prime/core/domain/booking";
import { usdCentsOfFils } from "@dune-prime/core/domain/dirham";

import type { LanguageCode } from "./languages";

export const formatMoney = (locale: LanguageCode, minor: number, currency: BookingCurrency) =>
  new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency.toUpperCase(),
    // "$" alone could be another country's dollar.
    ...(currency === "usd" && { currencyDisplay: "code" }),
  }).format(minor / 100);

export const formatAed = (locale: LanguageCode, fils: number) => formatMoney(locale, fils, "aed");

/**
 * A price with the currency to be paid first: "AED 322.00 (≈ USD 87.68)" or
 * "USD 87.68 (AED 322.00)".
 */
export function formatPrice(locale: LanguageCode, fils: number, pay: BookingCurrency): string {
  const aed = formatAed(locale, fils);
  const usd = formatMoney(locale, usdCentsOfFils(fils), "usd");
  return pay === "usd" ? `${usd} (${aed})` : `${aed} (≈ ${usd})`;
}

export const BOOKING_API = {
  rooms: "/api/bookings/rooms/",
  checkout: "/api/bookings/checkout/",
  confirm: "/api/bookings/confirm/",
  mine: "/api/bookings/mine/",
} as const;

export interface RoomCalendar {
  /** See `ROOM_IDS` in the core package. */
  id: "elite-706" | "capital-603";
  /** The price of each night by date (YYYY-MM-DD); null for a night that cannot be booked. */
  nights: Record<string, number | null>;
}

/** The answer of `BOOKING_API.rooms`. */
export interface RoomList {
  /** False while stays cannot be paid for online. */
  bookingOpen: boolean;
  /** The first and last night that can be booked (Dubai dates). */
  first: string;
  last: string;
  rooms: RoomCalendar[];
}

/**
 * The body of `BOOKING_API.checkout`: { roomId, checkIn, checkOut, amount, currency, agreed: true,
 * locale, note }. `amount` is the total in fils shown to the guest; `currency` is "aed" or "usd". Answers { url } of the payment page, or
 * 401 `signed_out`, 409 `taken` | `changed` | `limit`, 400 `invalid`, 429 `rate_limited`,
 * 503 `unavailable`.
 *
 * The payment page returns to the account page with `?booking=<id>`, which posts { bookingId } to
 * `BOOKING_API.confirm`.
 */

export interface BookingView {
  id: string;
  roomId: RoomCalendar["id"];
  roomName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  amount: number;
  refunded: number;
  currency: BookingCurrency;
  /** "conflict": paid, but the dates had gone; it will be refunded. */
  state: "confirmed" | "cancelled" | "conflict";
}

/** The answer of `BOOKING_API.mine` (401 when signed out): { bookings: BookingView[] }. */
export interface BookingList {
  bookings: BookingView[];
}
