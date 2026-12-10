import { z } from "zod";

import {
  bookingRequestSchema,
  bookingState,
  ROOM_NAMES,
  type GuestBooking,
} from "@dune-prime/core/domain/booking";
import { bookingNoticeEmail, bookingPaidEmail } from "@dune-prime/core/domain/booking-emails";
import type { EmailMessage, Logger, Mailer } from "@dune-prime/core/ports";
import { RateLimiter } from "@dune-prime/core/security/rateLimit";
import type { AuthService } from "@dune-prime/core/services/AuthService";
import type { BookingService } from "@dune-prime/core/services/BookingService";

import type { BookingView, RoomList } from "../lib/bookings";
import { localizedPath } from "../lib/i18n/routes";
import { reply } from "./http";
import { memberRequests } from "./member-requests";

const confirmSchema = z.object({ bookingId: z.uuid() });

interface Deps {
  auth: AuthService;
  bookings: BookingService;
  mailer: Mailer;
  replyTo?: string;
  /** Where the team hears of a paid booking. */
  teamEmail: string;
  /** Public origin for payment returns and emails; never taken from the request. */
  siteUrl: string;
  logger: Logger;
  secureCookies: boolean;
}

const view = (booking: GuestBooking): BookingView => {
  const state = bookingState(booking);
  return {
    id: booking.id,
    roomId: booking.roomId,
    roomName: ROOM_NAMES[booking.roomId],
    checkIn: booking.checkIn,
    checkOut: booking.checkOut,
    nights: booking.nightly.length,
    amount: booking.amount,
    refunded: booking.refunded,
    currency: booking.currency,
    state: state === "unpaid" ? "confirmed" : state,
  };
};

/**
 * Room bookings under /api/bookings/: the public calendar, payment and a member's bookings.
 * Everything but the calendar needs a signed-in member. Stripe's messages arrive at the shared
 * webhook, which asks `receive` first.
 */
export function createBookingHandlers(deps: Deps) {
  const { bookings, mailer, replyTo, teamEmail, siteUrl, logger } = deps;
  const { guarded, member, post } = memberRequests(deps);
  const checkouts = new RateLimiter(10, 15 * 60_000);
  const confirms = new RateLimiter(20, 15 * 60_000);

  /** In the background: the booking exists whether or not an email gets through. */
  function send(bookingId: string, email: EmailMessage): void {
    mailer.send(email).catch((error: unknown) => {
      logger.error("Booking email failed", {
        bookingId,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  }

  function announce(booking: GuestBooking | null): void {
    if (!booking) return;
    const link = `${siteUrl}${localizedPath(booking.locale, "account")}`;
    send(booking.id, bookingPaidEmail(booking, link, replyTo));
    send(booking.id, bookingNoticeEmail(booking, teamEmail));
  }

  return {
    rooms: (request: Request) =>
      guarded("/api/bookings/rooms", async () => {
        const user = await member(request);
        const list: RoomList = {
          bookingOpen: bookings.selling,
          ...(await bookings.availability(user?.id)),
        };
        return reply(200, list);
      }),

    checkout: (request: Request) =>
      guarded("/api/bookings/checkout", async () => {
        const read = await post(request, bookingRequestSchema, checkouts);
        if (read instanceof Response) return read;
        const { locale } = read.data;
        const result = await bookings.checkout(read.user, read.data, (bookingId) => ({
          successUrl: `${siteUrl}${localizedPath(locale, "account")}?booking=${bookingId}`,
          cancelUrl: `${siteUrl}${localizedPath(locale, "stay")}`,
        }));
        if (result === "closed") return reply(503, { error: "unavailable" });
        if (result === "invalid") return reply(400, { error: "invalid" });
        if (typeof result === "string") return reply(409, { error: result });
        return reply(200, { url: result.url });
      }),

    confirm: (request: Request) =>
      guarded("/api/bookings/confirm", async () => {
        const read = await post(request, confirmSchema, confirms);
        if (read instanceof Response) return read;
        announce(await bookings.confirm(read.user.id, read.data.bookingId));
        return reply(200, {});
      }),

    mine: (request: Request) =>
      guarded("/api/bookings/mine", async () => {
        const user = await member(request);
        if (!user) return reply(401, { error: "signed_out" });
        return reply(200, { bookings: (await bookings.myBookings(user.id)).map(view) });
      }),

    /** True when the signed message was about a booking. Throws for a bad signature. */
    async receive(body: string, signature: string): Promise<boolean> {
      const { handled, paid } = await bookings.receive(body, signature);
      announce(paid);
      return handled;
    },
  };
}
