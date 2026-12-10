/** Shared by the booking routes and the pages that call them. All money is in fils (AED 1/100). */
import { usdCentsOfFils } from "@dune-prime/core/domain/dirham";

import type { LanguageCode } from "./languages";

export const formatAed = (locale: LanguageCode, fils: number) =>
  new Intl.NumberFormat(locale, { style: "currency", currency: "AED" }).format(fils / 100);

/** The price with its dollar figure: "AED 322.00 (≈ USD 87.68)". Payment is in dirhams. */
export function formatAedWithUsd(locale: LanguageCode, fils: number): string {
  const usd = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "code",
  }).format(usdCentsOfFils(fils) / 100);
  return `${formatAed(locale, fils)} (≈ ${usd})`;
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
 * The body of `BOOKING_API.checkout`: { roomId, checkIn, checkOut, amount, agreed: true, locale,
 * note }. `amount` is the total shown to the guest. Answers { url } of the payment page, or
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
  /** "conflict": paid, but the dates had gone; it will be refunded. */
  state: "confirmed" | "cancelled" | "conflict";
}

/** The answer of `BOOKING_API.mine` (401 when signed out): { bookings: BookingView[] }. */
export interface BookingList {
  bookings: BookingView[];
}
