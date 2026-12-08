import type pg from "pg";

import type { SupportedLocale } from "../domain/inquiry";
import type { Order, Product, Stay, StayStatus, Voucher, VoucherTexts } from "../domain/voucher";
import type { VoucherQuery, VoucherRepository } from "../ports";

interface ProductRow {
  id: string;
  nights: number;
  price: number;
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
  nights: number;
  price: number;
  valid_months: number;
  locale: SupportedLocale;
  created_at: Date;
  checkout_id: string | null;
  payment_intent_id: string | null;
  paid_at: Date | null;
  valid_until: string | null;
  refunded: number;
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
  note: string;
  created_at: Date;
  decided_at: Date | null;
}

const toProduct = (row: ProductRow): Product => ({
  id: row.id,
  nights: row.nights,
  price: row.price,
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
  note: row.note,
  createdAt: row.created_at.toISOString(),
  decidedAt: row.decided_at?.toISOString(),
});

const toVoucher = (row: OrderRow, stays: Stay[]): Voucher => ({
  id: row.id,
  userId: row.user_id,
  productId: row.product_id,
  texts: row.texts,
  nights: row.nights,
  price: row.price,
  validMonths: row.valid_months,
  locale: row.locale,
  createdAt: row.created_at.toISOString(),
  checkoutId: row.checkout_id ?? undefined,
  paymentIntentId: row.payment_intent_id ?? undefined,
  paidAt: row.paid_at?.toISOString(),
  validUntil: row.valid_until ?? undefined,
  refunded: row.refunded,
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

/** Vouchers in PostgreSQL. Shares the pool of the inquiry repository. */
export class PostgresVoucherRepository implements VoucherRepository {
  constructor(private readonly pool: pg.Pool) {}

  async listProducts() {
    const { rows } = await this.pool.query<ProductRow>(
      "SELECT * FROM voucher_products ORDER BY created_at, id",
    );
    return rows.map(toProduct);
  }

  async findProduct(id: string) {
    const { rows } = await this.pool.query<ProductRow>(
      "SELECT * FROM voucher_products WHERE id = $1",
      [id],
    );
    return rows[0] ? toProduct(rows[0]) : null;
  }

  async saveProduct(p: Product) {
    await this.pool.query(
      `INSERT INTO voucher_products
         (id, nights, price, valid_months, texts, published, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO UPDATE SET nights = $2, price = $3, valid_months = $4, texts = $5,
         published = $6, updated_at = $8`,
      [p.id, p.nights, p.price, p.validMonths, p.texts, p.published, p.createdAt, p.updatedAt],
    );
  }

  async createOrder(o: Order) {
    await this.pool.query(
      `INSERT INTO voucher_orders
         (id, user_id, product_id, texts, nights, price, valid_months, locale, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        o.id,
        o.userId,
        o.productId,
        o.texts,
        o.nights,
        o.price,
        o.validMonths,
        o.locale,
        o.createdAt,
      ],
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

  async markPaid(orderId: string, paymentIntentId: string, paidAt: Date, validUntil: string) {
    const result = await this.pool.query(
      `UPDATE voucher_orders SET payment_intent_id = $2, paid_at = $3, valid_until = $4
       WHERE id = $1 AND paid_at IS NULL`,
      [orderId, paymentIntentId, paidAt, validUntil],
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

  async listPaid({ openRequests, limit, offset }: VoucherQuery) {
    const where = `o.paid_at IS NOT NULL${openRequests ? ` AND ${OPEN_REQUEST}` : ""}`;
    const [vouchers, count] = await Promise.all([
      this.vouchers(`${ORDERS} WHERE ${where} ORDER BY o.paid_at DESC LIMIT $1 OFFSET $2`, [
        limit,
        offset,
      ]),
      this.pool.query<{ total: string }>(
        `SELECT count(*) AS total FROM voucher_orders o WHERE ${where}`,
      ),
    ]);
    return { vouchers, total: Number(count.rows[0]?.total ?? 0) };
  }

  async addStay(stay: Stay, counted: readonly StayStatus[]) {
    return this.locked(stay.orderId, async (client, order) => {
      if (!(await this.fits(client, order, stay, counted))) return false;
      await client.query(
        `INSERT INTO voucher_stays
           (id, order_id, check_in, nights, status, note, created_at, decided_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          stay.id,
          stay.orderId,
          stay.checkIn,
          stay.nights,
          stay.status,
          stay.note,
          stay.createdAt,
          stay.decidedAt ?? null,
        ],
      );
      return true;
    });
  }

  async changeStay(stayId: string, from: readonly StayStatus[], to: StayStatus, at: Date) {
    const found = await this.pool.query<{ order_id: string }>(
      "SELECT order_id FROM voucher_stays WHERE id = $1",
      [stayId],
    );
    const orderId = found.rows[0]?.order_id;
    if (!orderId) return false;
    return this.locked(orderId, async (client, order) => {
      const { rows } = await client.query<StayRow>(
        "SELECT *, check_in::text AS check_in FROM voucher_stays WHERE id = $1",
        [stayId],
      );
      const stay = rows[0] && toStay(rows[0]);
      if (!stay || !from.includes(stay.status)) return false;
      if (to === "confirmed" && !(await this.fits(client, order, stay, ["confirmed"]))) {
        return false;
      }
      await client.query("UPDATE voucher_stays SET status = $2, decided_at = $3 WHERE id = $1", [
        stayId,
        to,
        at,
      ]);
      return true;
    });
  }

  private async fits(
    client: pg.PoolClient,
    order: { nights: number; usable: boolean },
    stay: Stay,
    counted: readonly StayStatus[],
  ) {
    if (!order.usable) return false;
    const { rows } = await client.query<{ taken: string }>(
      `SELECT COALESCE(sum(nights), 0) AS taken FROM voucher_stays
       WHERE order_id = $1 AND id <> $2 AND status = ANY($3)`,
      [stay.orderId, stay.id, counted],
    );
    return Number(rows[0]?.taken ?? 0) + stay.nights <= order.nights;
  }

  /** Runs `work` while holding the order's row, so changes to its nights happen in turn. */
  private async locked(
    orderId: string,
    work: (client: pg.PoolClient, order: { nights: number; usable: boolean }) => Promise<boolean>,
  ) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<{ nights: number; usable: boolean }>(
        `SELECT nights,
           (paid_at IS NOT NULL AND disputed_at IS NULL AND refunded < price) AS usable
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
