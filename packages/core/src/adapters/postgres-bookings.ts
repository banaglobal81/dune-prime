import type pg from "pg";

import {
  MAX_OPEN_HOLDS,
  type Booking,
  type GuestBooking,
  type Room,
  type RoomDate,
  type RoomId,
} from "../domain/booking";
import type { BookingQuery, BookingRepository } from "../ports";

interface Row {
  id: string;
  room_id: RoomId;
  user_id: string;
  check_in: string;
  check_out: string;
  nightly: Booking["nightly"];
  amount: number;
  currency: Booking["currency"];
  locale: Booking["locale"];
  note: string;
  created_at: Date;
  hold_until: Date;
  checkout_id: string | null;
  checkout_url: string | null;
  payment_intent_id: string | null;
  paid_at: Date | null;
  cancelled_at: Date | null;
  conflict_at: Date | null;
  disputed_at: Date | null;
  refunded: number;
  guest_name: string;
  guest_email: string;
}

const iso = (value: Date | null) => value?.toISOString();

const toBooking = (row: Row): GuestBooking => ({
  id: row.id,
  roomId: row.room_id,
  userId: row.user_id,
  checkIn: row.check_in,
  checkOut: row.check_out,
  nightly: row.nightly,
  amount: row.amount,
  currency: row.currency,
  locale: row.locale,
  note: row.note,
  createdAt: row.created_at.toISOString(),
  holdUntil: row.hold_until.toISOString(),
  checkoutId: row.checkout_id ?? undefined,
  checkoutUrl: row.checkout_url ?? undefined,
  paymentIntentId: row.payment_intent_id ?? undefined,
  paidAt: iso(row.paid_at),
  cancelledAt: iso(row.cancelled_at),
  conflictAt: iso(row.conflict_at),
  disputedAt: iso(row.disputed_at),
  refunded: row.refunded,
  guest: { name: row.guest_name, email: row.guest_email },
});

const SELECT = `SELECT b.*, b.check_in::text AS check_in, b.check_out::text AS check_out,
    u.name AS guest_name, u.email AS guest_email
  FROM bookings b JOIN users u ON u.id = b.user_id`;

/** `occupies` in SQL, with the moment as the given parameter. */
const occupying = (at: string) =>
  `cancelled_at IS NULL AND conflict_at IS NULL AND (paid_at IS NOT NULL OR hold_until > ${at})`;

export class PostgresBookingRepository implements BookingRepository {
  constructor(private readonly pool: pg.Pool) {}

  async listRooms(): Promise<Room[]> {
    const { rows } = await this.pool.query<Room>(
      'SELECT id, annual_rent AS "annualRent", multiplier, open FROM rooms ORDER BY id',
    );
    return rows;
  }

  async saveRoom(room: Room): Promise<void> {
    await this.pool.query(
      "UPDATE rooms SET annual_rent = $2, multiplier = $3, open = $4 WHERE id = $1",
      [room.id, room.annualRent, room.multiplier, room.open],
    );
  }

  async listDates(roomId: RoomId, from: string, to: string): Promise<RoomDate[]> {
    const { rows } = await this.pool.query<RoomDate>(
      `SELECT night::text AS night, price, blocked FROM room_dates
       WHERE room_id = $1 AND night BETWEEN $2 AND $3 ORDER BY night`,
      [roomId, from, to],
    );
    return rows;
  }

  async setDates(
    roomId: RoomId,
    nights: string[],
    value: { price: number | null; blocked: boolean } | null,
    at: Date,
  ): Promise<boolean> {
    return this.locked(roomId, async (client) => {
      if (value?.blocked && (await this.takenByBooking(client, roomId, nights, at))) return false;
      if (!value) {
        await client.query(
          "DELETE FROM room_dates WHERE room_id = $1 AND night = ANY($2::date[])",
          [roomId, nights],
        );
      } else {
        await client.query(
          `INSERT INTO room_dates (room_id, night, price, blocked)
           SELECT $1, night, $3::int, $4::boolean FROM unnest($2::date[]) AS night
           ON CONFLICT (room_id, night) DO UPDATE SET
             price = COALESCE(EXCLUDED.price, room_dates.price),
             blocked = room_dates.blocked OR EXCLUDED.blocked`,
          [roomId, nights, value.price, value.blocked],
        );
      }
      return true;
    });
  }

  async listOccupying(roomId: RoomId, from: string, to: string, at: Date) {
    return this.bookings(
      `${SELECT} WHERE b.room_id = $1 AND b.check_out > $2 AND b.check_in <= $3
         AND ${occupying("$4")} ORDER BY b.check_in`,
      [roomId, from, to, at],
    );
  }

  async createBooking(booking: Booking) {
    return this.locked(booking.roomId, async (client) => {
      const nights = booking.nightly.map((n) => n.night);
      const at = new Date(booking.createdAt);
      // The guest's own row, so that simultaneous requests for both rooms count each other.
      await client.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [booking.userId]);
      const holds = await client.query(
        `SELECT 1 FROM bookings WHERE user_id = $1 AND paid_at IS NULL AND hold_until > $2`,
        [booking.userId, at],
      );
      if (holds.rows.length >= MAX_OPEN_HOLDS) return "limit";
      if (await this.unavailable(client, booking.roomId, nights, at)) return "taken";
      await client.query(
        `INSERT INTO bookings (id, room_id, user_id, check_in, check_out, nightly, amount, locale,
           note, created_at, hold_until, currency)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          booking.id,
          booking.roomId,
          booking.userId,
          booking.checkIn,
          booking.checkOut,
          JSON.stringify(booking.nightly),
          booking.amount,
          booking.locale,
          booking.note,
          booking.createdAt,
          booking.holdUntil,
          booking.currency,
        ],
      );
      return "created";
    });
  }

  async listOpenHolds(userId: string, at: Date): Promise<GuestBooking[]> {
    return this.bookings(
      `${SELECT} WHERE b.user_id = $1 AND b.paid_at IS NULL AND b.hold_until > $2`,
      [userId, at],
    );
  }

  async setCheckout(id: string, checkoutId: string, url: string): Promise<void> {
    await this.pool.query("UPDATE bookings SET checkout_id = $2, checkout_url = $3 WHERE id = $1", [
      id,
      checkoutId,
      url,
    ]);
  }

  async dropBooking(id: string): Promise<void> {
    await this.pool.query("DELETE FROM bookings WHERE id = $1 AND paid_at IS NULL", [id]);
  }

  async find(id: string): Promise<GuestBooking | null> {
    return (await this.bookings(`${SELECT} WHERE b.id = $1`, [id]))[0] ?? null;
  }

  async listByUser(userId: string): Promise<GuestBooking[]> {
    return this.bookings(
      `${SELECT} WHERE b.user_id = $1 AND b.paid_at IS NOT NULL ORDER BY b.created_at DESC`,
      [userId],
    );
  }

  async listPaid({ past, today, page, pageSize }: BookingQuery) {
    const coming = "b.cancelled_at IS NULL AND b.check_out >= $1";
    const where = `b.paid_at IS NOT NULL AND ${past ? `NOT (${coming})` : coming}`;
    const count = await this.pool.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM bookings b WHERE ${where}`,
      [today],
    );
    const bookings = await this.bookings(
      `${SELECT} WHERE ${where} ORDER BY b.check_in ${past ? "DESC" : "ASC"}, b.id
       LIMIT $2 OFFSET $3`,
      [today, pageSize, (page - 1) * pageSize],
    );
    return { bookings, total: count.rows[0]!.total };
  }

  async countConflicts(): Promise<number> {
    const { rows } = await this.pool.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM bookings
       WHERE conflict_at IS NOT NULL AND cancelled_at IS NULL AND refunded < amount`,
    );
    return rows[0]!.total;
  }

  async markPaid(id: string, paymentIntentId: string, at: Date) {
    const booking = await this.find(id);
    if (!booking) return null;
    return this.locked(booking.roomId, async (client) => {
      const nights = booking.nightly.map((n) => n.night);
      const taken = await this.unavailable(client, booking.roomId, nights, at, id);
      const { rowCount } = await client.query(
        `UPDATE bookings SET paid_at = $2, payment_intent_id = $3, conflict_at = $4
         WHERE id = $1 AND paid_at IS NULL`,
        [id, at, paymentIntentId, taken ? at : null],
      );
      if (!rowCount) return null;
      return taken ? "conflict" : "confirmed";
    });
  }

  async cancel(id: string, at: Date): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `UPDATE bookings SET cancelled_at = $2
       WHERE id = $1 AND paid_at IS NOT NULL AND cancelled_at IS NULL`,
      [id, at],
    );
    return rowCount === 1;
  }

  async recordRefund(
    ref: { orderId?: string; paymentIntentId: string },
    total: number,
  ): Promise<boolean> {
    // The id is only a second way in, for a refund that arrives before the payment's message.
    const { rowCount } = await this.pool.query(
      `UPDATE bookings SET refunded = GREATEST(refunded, $3)
       WHERE payment_intent_id = $1 OR id::text = $2`,
      [ref.paymentIntentId, ref.orderId ?? "", total],
    );
    return Boolean(rowCount);
  }

  async setDispute(paymentIntentId: string, at: Date | null): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      "UPDATE bookings SET disputed_at = $2 WHERE payment_intent_id = $1",
      [paymentIntentId, at],
    );
    return Boolean(rowCount);
  }

  private async takenByBooking(
    client: pg.PoolClient,
    roomId: RoomId,
    nights: string[],
    at: Date,
    except?: string,
  ): Promise<boolean> {
    // For a payment (`except` is the paying booking) only other paid bookings count.
    const { rows } = await client.query(
      `SELECT 1 FROM bookings, unnest($2::date[]) AS night
       WHERE room_id = $1 AND night >= check_in AND night < check_out
         AND id IS DISTINCT FROM $4 AND ${occupying("$3")}
         AND ($4::uuid IS NULL OR paid_at IS NOT NULL) LIMIT 1`,
      [roomId, nights, at, except ?? null],
    );
    return rows.length > 0;
  }

  /** Blocked by the team, or taken by another booking. */
  private async unavailable(
    client: pg.PoolClient,
    roomId: RoomId,
    nights: string[],
    at: Date,
    except?: string,
  ): Promise<boolean> {
    const blocked = await client.query(
      `SELECT 1 FROM room_dates WHERE room_id = $1 AND blocked AND night = ANY($2::date[]) LIMIT 1`,
      [roomId, nights],
    );
    return blocked.rows.length > 0 || this.takenByBooking(client, roomId, nights, at, except);
  }

  /** Runs `work` while holding the room's row, so changes to its calendar happen in turn. */
  private async locked<T>(roomId: RoomId, work: (client: pg.PoolClient) => Promise<T>) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT 1 FROM rooms WHERE id = $1 FOR UPDATE", [roomId]);
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async bookings(sql: string, values: unknown[]): Promise<GuestBooking[]> {
    const { rows } = await this.pool.query<Row>(sql, values);
    return rows.map(toBooking);
  }
}
