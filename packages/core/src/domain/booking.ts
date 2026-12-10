import { z } from "zod";

import { SUPPORTED_LOCALES, type SupportedLocale } from "./inquiry";
import { addDays, moneySchema } from "./voucher";

/**
 * Room bookings: a guest picks dates of one of our homes and pays for them at once. Prices are in
 * UAE dirhams and kept in fils (1/100); the guest pays in dirhams or in US dollars. Every date is a
 * Dubai calendar date.
 */

/** Added to the `rooms` table by a migration; their texts and photos are on the website. */
export const ROOM_IDS = ["elite-706", "capital-603"] as const;
export type RoomId = (typeof ROOM_IDS)[number];

/** For payment pages, emails and the panel. */
export const ROOM_NAMES: Record<RoomId, string> = {
  "elite-706": "Elite Business Bay Residence, Unit 706",
  "capital-603": "Capital Bay Tower B, Unit 603",
};

export const BOOKING_CURRENCIES = ["aed", "usd"] as const;
export type BookingCurrency = (typeof BOOKING_CURRENCIES)[number];

/** An amount in fils or cents, as shown in emails and the panel: "AED 322.00", "USD 87.68". */
export const money = (minor: number, currency: BookingCurrency) =>
  `${currency.toUpperCase()} ${(minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const aed = (fils: number) => money(fils, "aed");

export const MAX_NIGHTS = 30;
/** The last night that can be booked is this many days from today. */
export const BOOKING_WINDOW_DAYS = 365;
/** A cancellation asked for at least this many days before check-in is refunded in full. */
export const FREE_CANCEL_DAYS = 7;
/** Unpaid payment pages one account can keep dates with at the same time. */
export const MAX_OPEN_HOLDS = 2;

export interface Room {
  id: RoomId;
  /** The yearly figure the nightly price comes from; null until the team has set one. */
  annualRent: number | null;
  /** In hundredths: 245 is 2.45 times. */
  multiplier: number;
  /** False: no new bookings. */
  open: boolean;
}

/** The usual price of a night, in whole dirhams: yearly figure / 365 x multiplier. */
export const nightlyPrice = (room: Pick<Room, "annualRent" | "multiplier">): number | null =>
  room.annualRent ? Math.round((room.annualRent * room.multiplier) / 100 / 365 / 100) * 100 : null;

/** What differs from the usual on one night. */
export interface RoomDate {
  night: string;
  /** Replaces the room's price; null leaves it. */
  price: number | null;
  blocked: boolean;
}

export interface NightPrice {
  night: string;
  price: number;
}

export interface Booking {
  id: string;
  roomId: RoomId;
  userId: string;
  checkIn: string;
  /** The day of departure, which is not a night of the stay. */
  checkOut: string;
  /** The price of every night as it was when the guest went to pay. */
  nightly: NightPrice[];
  /** What the guest pays, in fils or cents of `currency`; `refunded` is in the same. */
  amount: number;
  currency: BookingCurrency;
  locale: SupportedLocale;
  note: string;
  /** When the guest agreed to the terms and went to pay. */
  createdAt: string;
  /** An unpaid booking keeps its dates until then. */
  holdUntil: string;
  checkoutId?: string;
  checkoutUrl?: string;
  paymentIntentId?: string;
  paidAt?: string;
  cancelledAt?: string;
  /** Paid after the dates had gone to someone else: the team has to refund it. */
  conflictAt?: string;
  disputedAt?: string;
  refunded: number;
}

export interface GuestBooking extends Booking {
  guest: { name: string; email: string };
}

export type BookingState = "unpaid" | "confirmed" | "cancelled" | "conflict";

export function bookingState(booking: Booking): BookingState {
  if (!booking.paidAt) return "unpaid";
  if (booking.cancelledAt) return "cancelled";
  return booking.conflictAt ? "conflict" : "confirmed";
}

/** Whether its dates are taken: paid for, or on a payment page that can still be paid. */
export const occupies = (booking: Booking, now: Date) =>
  !booking.cancelledAt &&
  !booking.conflictAt &&
  (Boolean(booking.paidAt) || booking.holdUntil > now.toISOString());

/** The nights from check-in up to, not including, check-out. At most `limit`. */
export function nightsBetween(checkIn: string, checkOut: string, limit = 400): string[] {
  const nights: string[] = [];
  for (let night = checkIn; night < checkOut && nights.length < limit; night = addDays(night, 1))
    nights.push(night);
  return nights;
}

/** The price of each night that can be booked; null for one that cannot. */
export function priceCalendar(
  room: Room,
  nights: readonly string[],
  dates: readonly RoomDate[],
  taken: ReadonlySet<string>,
): Record<string, number | null> {
  const special = new Map(dates.map((date) => [date.night, date]));
  return Object.fromEntries(
    nights.map((night) => {
      const date = special.get(night);
      const free = room.open && !date?.blocked && !taken.has(night);
      return [night, free ? (date?.price ?? nightlyPrice(room)) : null];
    }),
  );
}

const day = z.iso.date();
const roomId = z.enum(ROOM_IDS);

export const bookingRequestSchema = z.object({
  roomId,
  checkIn: day,
  checkOut: day,
  /** The total in fils the guest saw: another one means a price changed. */
  amount: z.number().int().min(1),
  /** What to pay in. */
  currency: z.enum(BOOKING_CURRENCIES).default("aed"),
  agreed: z.literal(true),
  locale: z.enum(SUPPORTED_LOCALES),
  note: z.string().trim().max(500).default(""),
});
export type BookingRequest = z.infer<typeof bookingRequestSchema>;

/** Typed in dirhams in the panel; empty means none. */
const optionalPrice = z.union([z.literal("").transform(() => null), moneySchema]);

export const roomSchema = z.object({
  id: roomId,
  annualRent: optionalPrice,
  /** Typed as a number of times (2.45), kept in hundredths. */
  multiplier: z.coerce
    .number()
    .min(1)
    .max(10)
    .transform((times) => Math.round(times * 100)),
  open: z.boolean(),
});

/**
 * A change to a range of nights, both ends included: "price" sets a special price, "block" closes
 * them, and each keeps the other; "open" removes both.
 */
export const roomDatesSchema = z
  .object({
    roomId,
    from: day,
    to: day,
    action: z.enum(["price", "block", "open"]),
    price: optionalPrice.default(null),
  })
  .refine((input) => input.from <= input.to, { path: ["to"] })
  .refine((input) => input.to <= addDays(input.from, BOOKING_WINDOW_DAYS), { path: ["to"] })
  .refine((input) => input.action !== "price" || input.price !== null, { path: ["price"] });
export type RoomDatesInput = z.infer<typeof roomDatesSchema>;
