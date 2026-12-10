import { randomUUID } from "node:crypto";

import { z } from "zod";

import {
  aed,
  BOOKING_WINDOW_DAYS,
  MAX_NIGHTS,
  nightlyPrice,
  nightsBetween,
  priceCalendar,
  ROOM_NAMES,
  type Booking,
  type BookingRequest,
  type GuestBooking,
  type Room,
  type RoomDatesInput,
  type RoomId,
} from "../domain/booking";
import { usdCentsOfFils } from "../domain/dirham";
import type { User } from "../domain/user";
import { addDays, CHECKOUT_HOLD_MS, CHECKOUT_MS, dubaiDate, usd } from "../domain/voucher";
import type {
  BookingQuery,
  BookingRepository,
  Logger,
  PaymentEvent,
  PaymentGateway,
} from "../ports";

type Paid = Extract<PaymentEvent, { type: "paid" }>;

/** One night in the panel's calendar. */
export interface AdminNight {
  night: string;
  /** What a guest would pay; null while the room has no price. */
  price: number | null;
  /** The price is special to this night. */
  special: boolean;
  blocked: boolean;
  /** The booking that takes it: paid, or still on the payment page. */
  booking?: GuestBooking;
}

/**
 * Room bookings. A booking is confirmed only when the payment provider says the money arrived;
 * until then its dates are kept for as long as the payment page can be paid.
 */
export class BookingService {
  constructor(
    private readonly repository: BookingRepository,
    private readonly logger: Logger,
    private readonly gateway?: PaymentGateway,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** False while no payment provider is configured. */
  get selling(): boolean {
    return Boolean(this.gateway);
  }

  /** Today in Dubai. */
  today(): string {
    return dubaiDate(this.now());
  }

  /** The nights that can be booked: from tomorrow to the end of the window. */
  private window(): { first: string; last: string } {
    const today = this.today();
    return { first: addDays(today, 1), last: addDays(today, BOOKING_WINDOW_DAYS) };
  }

  async rooms(): Promise<Room[]> {
    return this.repository.listRooms();
  }

  /**
   * Every room with the price of each bookable night; null for a night that is not free. A guest's
   * own unpaid dates count as free for them, because paying again releases them.
   */
  async availability(userId?: string) {
    const { first, last } = this.window();
    const rooms = await this.repository.listRooms();
    return {
      first,
      last,
      rooms: await Promise.all(
        rooms.map(async (room) => ({
          id: room.id,
          nights: await this.prices(room, nightsBetween(first, addDays(last, 1)), userId),
        })),
      ),
    };
  }

  private async prices(room: Room, nights: string[], userId?: string) {
    const [from, to] = [nights[0]!, nights.at(-1)!];
    const [dates, bookings] = await Promise.all([
      this.repository.listDates(room.id, from, to),
      this.repository.listOccupying(room.id, from, to, this.now()),
    ]);
    const taken = new Set(
      bookings
        .filter((b) => b.paidAt || b.userId !== userId)
        .flatMap((b) => b.nightly.map((n) => n.night)),
    );
    return priceCalendar(room, nights, dates, taken);
  }

  /**
   * Keeps the dates and opens the payment page. "invalid" for dates outside the window or too long,
   * "taken" when a night is not free, "changed" when the total is not what the guest saw, "limit"
   * with too many unpaid bookings open.
   */
  async checkout(
    guest: User,
    request: BookingRequest,
    urls: (bookingId: string) => { successUrl: string; cancelUrl: string },
  ): Promise<{ url: string } | "closed" | "invalid" | "taken" | "changed" | "limit"> {
    if (!this.gateway) return "closed";
    const { roomId, checkIn, checkOut, currency, locale, note } = request;
    const { first, last } = this.window();
    if (checkIn < first || checkIn >= checkOut || checkOut > addDays(last, 1)) return "invalid";
    const nights = nightsBetween(checkIn, checkOut, MAX_NIGHTS + 1);
    if (nights.length > MAX_NIGHTS) return "invalid";

    // Going back from the payment page and trying again must not find one's own dates taken.
    await this.release(guest.id);
    const now = this.now();
    const room = (await this.repository.listRooms()).find((r) => r.id === roomId);
    if (!room) return "invalid";
    const prices = await this.prices(room, nights);
    const nightly = nights.flatMap((night) => {
      const price = prices[night];
      return price ? [{ night, price }] : [];
    });
    if (nightly.length < nights.length) return "taken";
    const total = nightly.reduce((sum, n) => sum + n.price, 0);
    if (total !== request.amount) return "changed";
    const amount = currency === "usd" ? usdCentsOfFils(total) : total;
    // The payment page names the same price in the other currency.
    const other = currency === "usd" ? aed(total) : `≈ ${usd(usdCentsOfFils(total))}`;

    const booking: Booking = {
      id: randomUUID(),
      roomId,
      userId: guest.id,
      checkIn,
      checkOut,
      nightly,
      amount,
      currency,
      locale,
      note,
      createdAt: now.toISOString(),
      holdUntil: new Date(now.getTime() + CHECKOUT_HOLD_MS).toISOString(),
      refunded: 0,
    };
    const created = await this.repository.createBooking(booking);
    if (created !== "created") return created;
    try {
      const checkout = await this.gateway.createCheckout({
        kind: "booking",
        orderId: booking.id,
        name: `${ROOM_NAMES[roomId]} · ${checkIn} – ${checkOut} · ${other}`,
        amount,
        currency,
        email: guest.email,
        locale,
        expiresAt: new Date(now.getTime() + CHECKOUT_MS),
        ...urls(booking.id),
      });
      await this.repository.setCheckout(booking.id, checkout.id, checkout.url);
      return { url: checkout.url };
    } catch (error) {
      // Without its address nobody can pay this page, so it must not keep the dates.
      await this.repository.dropBooking(booking.id);
      throw error;
    }
  }

  /** Closes the guest's earlier payment pages and frees their dates. */
  private async release(userId: string): Promise<void> {
    for (const hold of await this.repository.listOpenHolds(userId, this.now())) {
      if (!hold.checkoutId) continue;
      try {
        await this.gateway!.expireCheckout(hold.checkoutId);
      } catch (error) {
        // Paid or already closed: the dates stay kept until the provider's message or the time.
        this.logger.warn("Payment page not closed", {
          bookingId: hold.id,
          error: error instanceof Error ? error.message : String(error),
        });
        continue;
      }
      await this.repository.dropBooking(hold.id);
    }
  }

  /**
   * A signed message from the payment provider. `handled` is false when it is not about a booking;
   * `paid` is the booking when this call is the one that recorded its payment. Throws for a bad
   * signature.
   */
  async receive(
    body: string,
    signature: string,
  ): Promise<{ handled: boolean; paid: GuestBooking | null }> {
    const event = this.gateway?.readEvent(body, signature);
    if (!event) return { handled: false, paid: null };
    if (event.type === "paid") {
      if (event.kind !== "booking") return { handled: false, paid: null };
      return { handled: true, paid: await this.record(event) };
    }
    const known =
      event.type === "refunded"
        ? await this.repository.recordRefund(event, event.total)
        : await this.repository.setDispute(event.paymentIntentId, event.open ? this.now() : null);
    return { handled: known, paid: null };
  }

  /**
   * Asks the provider about the guest's own booking, for when they are back before its message.
   * Returns the booking when this call recorded the payment.
   */
  async confirm(userId: string, bookingId: string): Promise<GuestBooking | null> {
    const booking = await this.repository.find(bookingId);
    if (!this.gateway || booking?.userId !== userId || booking.paidAt || !booking.checkoutId)
      return null;
    const payment = await this.gateway.findPayment(booking.checkoutId);
    return payment?.orderId === booking.id ? this.record(payment) : null;
  }

  private async record(payment: Paid): Promise<GuestBooking | null> {
    const booking = z.uuid().safeParse(payment.orderId).success
      ? await this.repository.find(payment.orderId)
      : null;
    if (!booking) {
      // An unpaid booking is only removed when its payment page could not be opened.
      this.logger.error("Payment for an unknown booking", { bookingId: payment.orderId });
      return null;
    }
    if (payment.amount !== booking.amount || payment.currency !== booking.currency) {
      this.logger.error("Payment does not match its booking; not confirmed", {
        bookingId: booking.id,
        paid: `${payment.amount} ${payment.currency}`,
      });
      return null;
    }
    const result = await this.repository.markPaid(booking.id, payment.paymentIntentId, this.now());
    if (!result) return null;
    if (result === "conflict")
      this.logger.error("Paid booking has no free dates: refund it", { bookingId: booking.id });
    return this.repository.find(booking.id);
  }

  async myBookings(userId: string): Promise<GuestBooking[]> {
    return this.repository.listByUser(userId);
  }

  /* The team. */

  async saveRoom(room: Room): Promise<void> {
    return this.repository.saveRoom(room);
  }

  /** `from` to `to`, both included. */
  async calendar(roomId: RoomId, from: string, to: string): Promise<AdminNight[]> {
    const room = (await this.repository.listRooms()).find((r) => r.id === roomId);
    if (!room) return [];
    const [dates, bookings] = await Promise.all([
      this.repository.listDates(roomId, from, to),
      this.repository.listOccupying(roomId, from, to, this.now()),
    ]);
    return nightsBetween(from, addDays(to, 1)).map((night) => {
      const date = dates.find((d) => d.night === night);
      return {
        night,
        price: date?.price ?? nightlyPrice(room),
        special: date?.price != null,
        blocked: date?.blocked ?? false,
        booking: bookings.find((b) => night >= b.checkIn && night < b.checkOut),
      };
    });
  }

  /** False when asked to block a night that a booking has. */
  async setDates({ roomId, from, to, action, price }: RoomDatesInput): Promise<boolean> {
    const value =
      action === "open"
        ? null
        : { price: action === "price" ? price : null, blocked: action === "block" };
    return this.repository.setDates(roomId, nightsBetween(from, addDays(to, 1)), value, this.now());
  }

  async list(query: Omit<BookingQuery, "today">) {
    return this.repository.listPaid({ ...query, today: this.today() });
  }

  async find(id: string): Promise<GuestBooking | null> {
    return this.repository.find(id);
  }

  async countConflicts(): Promise<number> {
    return this.repository.countConflicts();
  }

  /** Frees the dates. No money moves. */
  async cancel(id: string): Promise<boolean> {
    return this.repository.cancel(id, this.now());
  }

  /** The same record the provider's message makes: `total` is everything given back so far. */
  async recordRefund(booking: Booking, total: number): Promise<boolean> {
    const ref = { orderId: booking.id, paymentIntentId: booking.paymentIntentId! };
    return this.repository.recordRefund(ref, total);
  }
}
