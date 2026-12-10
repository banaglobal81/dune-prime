import {
  MAX_OPEN_HOLDS,
  nightsBetween,
  occupies,
  ROOM_IDS,
  type Booking,
  type GuestBooking,
  type Room,
  type RoomDate,
  type RoomId,
} from "../domain/booking";
import { addDays } from "../domain/voucher";
import type { BookingQuery, BookingRepository } from "../ports";

/** For development and tests without a database. Same rules as the PostgreSQL one. */
export class MemoryBookingRepository implements BookingRepository {
  private readonly rooms = new Map<RoomId, Room>(
    ROOM_IDS.map((id) => [id, { id, annualRent: null, multiplier: 245, open: true }]),
  );
  private readonly dates = new Map<string, RoomDate>();
  private readonly bookings = new Map<string, Booking>();

  constructor(
    private readonly findUser: (id: string) => Promise<{ name: string; email: string } | null>,
  ) {}

  async listRooms() {
    return [...this.rooms.values()].sort((a, b) => a.id.localeCompare(b.id));
  }

  async saveRoom(room: Room) {
    this.rooms.set(room.id, { ...room });
  }

  async listDates(roomId: RoomId, from: string, to: string) {
    return nightsBetween(from, addDays(to, 1))
      .map((night) => this.dates.get(`${roomId} ${night}`))
      .filter((date): date is RoomDate => Boolean(date));
  }

  async setDates(
    roomId: RoomId,
    nights: string[],
    value: { price: number | null; blocked: boolean } | null,
    at: Date,
  ) {
    if (value?.blocked && this.takenByBooking(roomId, nights, at)) return false;
    for (const night of nights) {
      const key = `${roomId} ${night}`;
      const old = this.dates.get(key);
      if (!value) this.dates.delete(key);
      else
        this.dates.set(key, {
          night,
          price: value.price ?? old?.price ?? null,
          blocked: value.blocked || Boolean(old?.blocked),
        });
    }
    return true;
  }

  async listOccupying(roomId: RoomId, from: string, to: string, at: Date) {
    const found = [...this.bookings.values()].filter(
      (b) => b.roomId === roomId && b.checkOut > from && b.checkIn <= to && occupies(b, at),
    );
    return this.withGuests(found.sort((a, b) => a.checkIn.localeCompare(b.checkIn)));
  }

  async createBooking(booking: Booking) {
    const holds = [...this.bookings.values()].filter(
      (b) => b.userId === booking.userId && !b.paidAt && b.holdUntil > booking.createdAt,
    );
    if (holds.length >= MAX_OPEN_HOLDS) return "limit";
    const nights = booking.nightly.map((n) => n.night);
    if (this.unavailable(booking.roomId, nights, new Date(booking.createdAt))) return "taken";
    this.bookings.set(booking.id, { ...booking });
    return "created";
  }

  async listOpenHolds(userId: string, at: Date) {
    return this.withGuests(
      [...this.bookings.values()].filter(
        (b) => b.userId === userId && !b.paidAt && b.holdUntil > at.toISOString(),
      ),
    );
  }

  async setCheckout(id: string, checkoutId: string, url: string) {
    this.change(id, { checkoutId, checkoutUrl: url });
  }

  async dropBooking(id: string) {
    if (!this.bookings.get(id)?.paidAt) this.bookings.delete(id);
  }

  async find(id: string) {
    const booking = this.bookings.get(id);
    return booking ? (await this.withGuests([booking]))[0]! : null;
  }

  async listByUser(userId: string) {
    const found = [...this.bookings.values()].filter((b) => b.userId === userId && b.paidAt);
    return this.withGuests(found.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }

  async listPaid({ past, today, page, pageSize }: BookingQuery) {
    const found = [...this.bookings.values()]
      .filter((b) => b.paidAt && past !== (!b.cancelledAt && b.checkOut >= today))
      .sort((a, b) => a.checkIn.localeCompare(b.checkIn) * (past ? -1 : 1));
    const bookings = await this.withGuests(found.slice((page - 1) * pageSize, page * pageSize));
    return { bookings, total: found.length };
  }

  async countConflicts() {
    return [...this.bookings.values()].filter(
      (b) => b.conflictAt && !b.cancelledAt && b.refunded < b.amount,
    ).length;
  }

  async markPaid(id: string, paymentIntentId: string, at: Date) {
    const booking = this.bookings.get(id);
    if (!booking || booking.paidAt) return null;
    const nights = booking.nightly.map((n) => n.night);
    const taken = this.unavailable(booking.roomId, nights, at, id);
    this.change(id, {
      paidAt: at.toISOString(),
      paymentIntentId,
      conflictAt: taken ? at.toISOString() : undefined,
    });
    return taken ? "conflict" : "confirmed";
  }

  async cancel(id: string, at: Date) {
    const booking = this.bookings.get(id);
    if (!booking?.paidAt || booking.cancelledAt) return false;
    this.change(id, { cancelledAt: at.toISOString() });
    return true;
  }

  async recordRefund(ref: { orderId?: string; paymentIntentId: string }, total: number) {
    const booking = [...this.bookings.values()].find(
      (b) => b.paymentIntentId === ref.paymentIntentId || b.id === ref.orderId,
    );
    if (booking) this.change(booking.id, { refunded: Math.max(booking.refunded, total) });
    return Boolean(booking);
  }

  async setDispute(paymentIntentId: string, at: Date | null) {
    const booking = [...this.bookings.values()].find((b) => b.paymentIntentId === paymentIntentId);
    if (booking) this.change(booking.id, { disputedAt: at?.toISOString() });
    return Boolean(booking);
  }

  private change(id: string, changes: Partial<Booking>) {
    const booking = this.bookings.get(id);
    if (booking) this.bookings.set(id, { ...booking, ...changes });
  }

  private takenByBooking(roomId: RoomId, nights: string[], at: Date, except?: string) {
    return [...this.bookings.values()].some(
      (b) =>
        b.roomId === roomId &&
        b.id !== except &&
        occupies(b, at) &&
        // For a payment (`except` is the paying booking) only other paid bookings count.
        (!except || Boolean(b.paidAt)) &&
        nights.some((night) => night >= b.checkIn && night < b.checkOut),
    );
  }

  private unavailable(roomId: RoomId, nights: string[], at: Date, except?: string) {
    return (
      nights.some((night) => this.dates.get(`${roomId} ${night}`)?.blocked) ||
      this.takenByBooking(roomId, nights, at, except)
    );
  }

  private async withGuests(bookings: Booking[]): Promise<GuestBooking[]> {
    return Promise.all(
      bookings.map(async (booking) => {
        const user = await this.findUser(booking.userId);
        return { ...booking, guest: { name: user?.name ?? "", email: user?.email ?? "" } };
      }),
    );
  }
}
