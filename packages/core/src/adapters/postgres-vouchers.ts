import type pg from "pg";

import type { SupportedLocale } from "../domain/inquiry";
import {
  REFUND_HOLD_MS,
  type Order,
  type Product,
  type Stay,
  type StayStatus,
  type Voucher,
  type VoucherTexts,
} from "../domain/voucher";
import type { VoucherQuery, VoucherRepository } from "../ports";

interface ProductRow {
  id: string;
  value: number;
  valid_months: number;
  texts: VoucherTexts;
  published: boolean;
  created_at: Date;
  updated_at: Date;
}

interface OrderRow {
  id: string;
  user_id: string;
  product_id: string;
  texts: VoucherTexts;
  value: number;
  valid_months: number;
  locale: SupportedLocale;
  created_at: Date;
  checkout_id: string | null;
  payment_intent_id: string | null;
  paid_at: Date | null;
  valid_until: string | null;
  serial: string | null;
  refunded: number;
  refund_hold: number;
  refund_hold_until: Date | null;
  disputed_at: Date | null;
  buyer_name: string;
  buyer_email: string;
}

interface StayRow {
  id: string;
  order_id: string;
  check_in: string;
  nights: number;
  status: StayStatus;
  amount: number;
  note: string;
  created_at: Date;
  decided_at: Date | null;
}

interface LockedCard {
  value: number;
  refunded: number;
  hold: number;
  holdUntil: Date | null;
  paid: boolean;
  disputed: boolean;
  usable: boolean;
}

const toProduct = (row: ProductRow): Product => ({
  id: row.id,
  value: row.value,
  validMonths: row.valid_months,
  texts: row.texts,
  published: row.published,
  createdAt: row.created_at.toISOString(),
  updatedAt: row.updated_at.toISOString(),
});

const toStay = (row: StayRow): Stay => ({
  id: row.id,
  orderId: row.order_id,
  checkIn: row.check_in,
  nights: row.nights,
  status: row.status,
  amount: row.amount,
  note: row.note,
  createdAt: row.created_at.toISOString(),
  decidedAt: row.decided_at?.toISOString(),
});

const toVoucher = (row: OrderRow, stays: Stay[]): Voucher => ({
  id: row.id,
  userId: row.user_id,
  productId: row.product_id,
  texts: row.texts,
  value: row.value,
  validMonths: row.valid_months,
  locale: row.locale,
  createdAt: row.created_at.toISOString(),
  checkoutId: row.checkout_id ?? undefined,
  paymentIntentId: row.payment_intent_id ?? undefined,
  paidAt: row.paid_at?.toISOString(),
  validUntil: row.valid_until ?? undefined,
  serial: row.serial ?? undefined,
  refunded: row.refunded,
  refundHold: row.refund_hold || undefined,
  refundHoldUntil: row.refund_hold_until?.toISOString(),
  disputedAt: row.disputed_at?.toISOString(),
  stays,
  buyer: { name: row.buyer_name, email: row.buyer_email },
});

// Dates are read as text: node-postgres would turn them into local midnight.
const ORDERS = `SELECT o.*, o.valid_until::text AS valid_until,
    u.name AS buyer_name, u.email AS buyer_email
  FROM voucher_orders o JOIN users u ON u.id = o.user_id`;

const OPEN_REQUEST = `EXISTS (SELECT 1 FROM voucher_stays s
  WHERE s.order_id = o.id AND s.status = 'requested')`;

/** Stay cards in PostgreSQL. Shares the pool of the inquiry repository. */
export class PostgresVoucherRepository implements VoucherRepository {
  constructor(private readonly pool: pg.Pool) {}

  async listProducts() {
    const { rows } = await this.pool.query<ProductRow>(
      "SELECT * FROM voucher_products WHERE deleted_at IS NULL ORDER BY created_at, id",
    );
    return rows.map(toProduct);
  }

  async findProduct(id: string) {
    const { rows } = await this.pool.query<ProductRow>(
      "SELECT * FROM voucher_products WHERE id = $1 AND deleted_at IS NULL",
      [id],
    );
    return rows[0] ? toProduct(rows[0]) : null;
  }

  async saveProduct(p: Product) {
    await this.pool.query(
      `INSERT INTO voucher_products
         (id, value, valid_months, texts, published, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET value = $2, valid_months = $3, texts = $4,
         published = $5, updated_at = $7`,
      [p.id, p.value, p.validMonths, p.texts, p.published, p.createdAt, p.updatedAt],
    );
  }

  async deleteProduct(id: string, at: Date) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // A new order locks the product it refers to, so none can appear between the check and
      // the delete.
      const found = await client.query(
        "SELECT 1 FROM voucher_products WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
        [id],
      );
      if (found.rowCount) {
        const ordered = await client.query(
          "SELECT 1 FROM voucher_orders WHERE product_id = $1 LIMIT 1",
          [id],
        );
        if (ordered.rowCount) {
          await client.query(
            "UPDATE voucher_products SET deleted_at = $2, published = false WHERE id = $1",
            [id, at],
          );
        } else {
          await client.query("DELETE FROM voucher_products WHERE id = $1", [id]);
        }
      }
      await client.query("COMMIT");
      return Boolean(found.rowCount);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async createOrder(o: Order) {
    await this.pool.query(
      `INSERT INTO voucher_orders
         (id, user_id, product_id, texts, value, valid_months, locale, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [o.id, o.userId, o.productId, o.texts, o.value, o.validMonths, o.locale, o.createdAt],
    );
  }

  async setCheckout(orderId: string, checkoutId: string) {
    await this.pool.query("UPDATE voucher_orders SET checkout_id = $2 WHERE id = $1", [
      orderId,
      checkoutId,
    ]);
  }

  async findVoucher(orderId: string) {
    const [voucher] = await this.vouchers(`${ORDERS} WHERE o.id = $1`, [orderId]);
    return voucher ?? null;
  }

  async findByStay(stayId: string) {
    const [voucher] = await this.vouchers(
      `${ORDERS} WHERE o.id = (SELECT order_id FROM voucher_stays WHERE id = $1)`,
      [stayId],
    );
    return voucher ?? null;
  }

  async countRequests() {
    const { rows } = await this.pool.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM voucher_stays s
       JOIN voucher_orders o ON o.id = s.order_id
       WHERE s.status = 'requested' AND o.paid_at IS NOT NULL`,
    );
    return rows[0]?.total ?? 0;
  }

  async markPaid(
    orderId: string,
    paymentIntentId: string,
    paidAt: Date,
    validUntil: string,
    serial: string,
  ) {
    const result = await this.pool.query(
      `UPDATE voucher_orders SET payment_intent_id = $2, paid_at = $3, valid_until = $4, serial = $5
       WHERE id = $1 AND paid_at IS NULL`,
      [orderId, paymentIntentId, paidAt, validUntil, serial],
    );
    return result.rowCount === 1;
  }

  async recordRefund(ref: { orderId?: string; paymentIntentId: string }, total: number) {
    const result = await this.pool.query(
      `UPDATE voucher_orders SET refunded = GREATEST(refunded, $3)
       WHERE id::text = $1 OR payment_intent_id = $2`,
      [ref.orderId ?? null, ref.paymentIntentId, total],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async correctRefund(orderId: string, from: number, to: number) {
    const result = await this.pool.query(
      "UPDATE voucher_orders SET refunded = $3 WHERE id = $1 AND refunded = $2",
      [orderId, from, to],
    );
    return result.rowCount === 1;
  }

  async setDispute(paymentIntentId: string, at: Date | null) {
    const result = await this.pool.query(
      "UPDATE voucher_orders SET disputed_at = $2 WHERE payment_intent_id = $1",
      [paymentIntentId, at],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async listByUser(userId: string) {
    return this.vouchers(
      `${ORDERS} WHERE o.user_id = $1 AND o.paid_at IS NOT NULL ORDER BY o.paid_at DESC`,
      [userId],
    );
  }

  async listPaid({ openRequests, serial, limit, offset }: VoucherQuery) {
    const values: unknown[] = [];
    let where = `o.paid_at IS NOT NULL${openRequests ? ` AND ${OPEN_REQUEST}` : ""}`;
    if (serial) {
      values.push(serial);
      where += ` AND strpos(replace(o.serial, '-', ''), $1) > 0`;
    }
    const next = values.length;
    const [vouchers, count] = await Promise.all([
      this.vouchers(
        `${ORDERS} WHERE ${where} ORDER BY o.paid_at DESC LIMIT $${next + 1} OFFSET $${next + 2}`,
        [...values, limit, offset],
      ),
      this.pool.query<{ total: string }>(
        `SELECT count(*) AS total FROM voucher_orders o WHERE ${where}`,
        values,
      ),
    ]);
    return { vouchers, total: Number(count.rows[0]?.total ?? 0) };
  }

  async addStay(stay: Stay) {
    return this.locked(stay.orderId, async (client, card) => {
      const left = await this.left(client, stay.orderId, card, new Date(stay.createdAt));
      const enough =
        stay.status === "confirmed" ? stay.amount > 0 && stay.amount <= left : left > 0;
      if (!card.usable || !enough) return false;
      await client.query(
        `INSERT INTO voucher_stays
           (id, order_id, check_in, nights, status, amount, note, created_at, decided_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          stay.id,
          stay.orderId,
          stay.checkIn,
          stay.nights,
          stay.status,
          stay.amount,
          stay.note,
          stay.createdAt,
          stay.decidedAt ?? null,
        ],
      );
      return true;
    });
  }

  async changeStay(
    stayId: string,
    from: readonly StayStatus[],
    to: StayStatus,
    at: Date,
    amount = 0,
  ) {
    const found = await this.pool.query<{ order_id: string }>(
      "SELECT order_id FROM voucher_stays WHERE id = $1",
      [stayId],
    );
    const orderId = found.rows[0]?.order_id;
    if (!orderId) return false;
    return this.locked(orderId, async (client, card) => {
      const { rows } = await client.query<{ status: StayStatus }>(
        "SELECT status FROM voucher_stays WHERE id = $1",
        [stayId],
      );
      const status = rows[0]?.status;
      if (!status || !from.includes(status)) return false;
      if (to === "confirmed") {
        const left = await this.left(client, orderId, card, at);
        if (!card.usable || amount <= 0 || amount > left) return false;
      }
      // A cancelled stay keeps its amount as a record; only confirmed ones are counted.
      await client.query(
        `UPDATE voucher_stays SET status = $2, decided_at = $3,
           amount = CASE WHEN $2 = 'confirmed' THEN $4::integer ELSE amount END
         WHERE id = $1`,
        [stayId, to, at, amount],
      );
      return true;
    });
  }

  async holdRefund(orderId: string, refunded: number, amount: number, at: Date) {
    return this.locked(orderId, async (client, card) => {
      // A fully refunded record may be stale (a refund that failed), so it does not block.
      if (!card.paid || card.disputed) return false;
      if ((await this.used(client, orderId)) + refunded + amount > card.value) return false;
      await client.query(
        "UPDATE voucher_orders SET refund_hold = $2, refund_hold_until = $3 WHERE id = $1",
        [orderId, amount, new Date(at.getTime() + REFUND_HOLD_MS)],
      );
      return true;
    });
  }

  async releaseRefundHold(orderId: string) {
    await this.pool.query(
      "UPDATE voucher_orders SET refund_hold = 0, refund_hold_until = NULL WHERE id = $1",
      [orderId],
    );
  }

  private async used(client: pg.PoolClient, orderId: string) {
    const { rows } = await client.query<{ used: string }>(
      `SELECT COALESCE(sum(amount), 0) AS used FROM voucher_stays
       WHERE order_id = $1 AND status = 'confirmed'`,
      [orderId],
    );
    return Number(rows[0]?.used ?? 0);
  }

  /** The balance at `at`, read while the card's row is held. */
  private async left(client: pg.PoolClient, orderId: string, card: LockedCard, at: Date) {
    const held = card.holdUntil && card.holdUntil > at ? card.hold : 0;
    return card.value - (await this.used(client, orderId)) - card.refunded - held;
  }

  /** Runs `work` while holding the order's row, so changes to its balance happen in turn. */
  private async locked(
    orderId: string,
    work: (client: pg.PoolClient, card: LockedCard) => Promise<boolean>,
  ) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<LockedCard>(
        `SELECT value, refunded, refund_hold AS hold, refund_hold_until AS "holdUntil",
           paid_at IS NOT NULL AS paid, disputed_at IS NOT NULL AS disputed,
           (paid_at IS NOT NULL AND disputed_at IS NULL AND refunded < value) AS usable
         FROM voucher_orders WHERE id = $1 FOR UPDATE`,
        [orderId],
      );
      const result = rows[0] ? await work(client, rows[0]) : false;
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async vouchers(sql: string, values: unknown[]): Promise<Voucher[]> {
    const { rows } = await this.pool.query<OrderRow>(sql, values);
    if (!rows.length) return [];
    const stays = await this.pool.query<StayRow>(
      `SELECT *, check_in::text AS check_in FROM voucher_stays
       WHERE order_id = ANY($1) ORDER BY created_at, id`,
      [rows.map((row) => row.id)],
    );
    return rows.map((row) =>
      toVoucher(row, stays.rows.filter((s) => s.order_id === row.id).map(toStay)),
    );
  }
}
