import type pg from "pg";

import type { SupportedLocale } from "../domain/inquiry";
import {
  CHECKOUT_HOLD_MS,
  DAILY_CARD_LIMIT,
  dubaiDate,
  dubaiDayStart,
  policyRefundBlocks,
  REDEMPTION_CODE_ATTEMPTS,
  REDEMPTION_STARTS_PER_DAY,
  REDEMPTION_STARTS_PER_HOUR,
  REFUND_HOLD_MS,
  type Order,
  type Product,
  type Redemption,
  type Stay,
  type StayStatus,
  type Voucher,
  type VoucherTexts,
} from "../domain/voucher";
import type {
  ApprovalResult,
  NewRedemption,
  PartnerRedemptions,
  RedemptionRecord,
  VoucherQuery,
  VoucherRepository,
} from "../ports";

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
  checkout_url: string | null;
  payment_intent_id: string | null;
  paid_at: Date | null;
  valid_until: string | null;
  serial: string | null;
  refunded: number;
  external_amount: number;
  refund_hold: number;
  refund_hold_until: Date | null;
  disputed_at: Date | null;
  policy_refunded_at: Date | null;
  policy_requested_on: string | null;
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

interface RedemptionRow {
  id: string;
  order_id: string;
  partner: string;
  code_hash: string;
  attempts: number;
  amount: number;
  created_at: Date;
  expires_at: Date;
  reference: string | null;
  approved_at: Date | null;
}

interface LockedCard {
  value: number;
  refunded: number;
  external: number;
  validUntil: string | null;
  hold: number;
  holdUntil: Date | null;
  paidAt: Date | null;
  disputed: boolean;
  policyRefundedAt: Date | null;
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

const toRedemption = (row: RedemptionRow): Redemption => ({
  id: row.id,
  partner: row.partner,
  reference: row.reference!,
  amount: row.amount,
  approvedAt: row.approved_at!.toISOString(),
});

const toVoucher = (row: OrderRow, stays: Stay[], redemptions: Redemption[]): Voucher => ({
  id: row.id,
  userId: row.user_id,
  productId: row.product_id,
  texts: row.texts,
  value: row.value,
  validMonths: row.valid_months,
  locale: row.locale,
  createdAt: row.created_at.toISOString(),
  checkoutId: row.checkout_id ?? undefined,
  checkoutUrl: row.checkout_url ?? undefined,
  paymentIntentId: row.payment_intent_id ?? undefined,
  paidAt: row.paid_at?.toISOString(),
  validUntil: row.valid_until ?? undefined,
  serial: row.serial ?? undefined,
  refunded: row.refunded,
  externalAmount: row.external_amount,
  refundHold: row.refund_hold || undefined,
  refundHoldUntil: row.refund_hold_until?.toISOString(),
  disputedAt: row.disputed_at?.toISOString(),
  policyRefundedAt: row.policy_refunded_at?.toISOString(),
  policyRequestedOn: row.policy_requested_on ?? undefined,
  stays,
  redemptions,
  buyer: { name: row.buyer_name, email: row.buyer_email },
});

// Dates are read as text: node-postgres would turn them into local midnight.
const ORDERS = `SELECT o.*, o.valid_until::text AS valid_until,
    o.policy_requested_on::text AS policy_requested_on,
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
    const at = new Date(o.createdAt);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // One purchase of an account at a time. "NO KEY" leaves sign-in's inserts alone.
      await client.query("SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE", [o.userId]);
      const { rows } = await client.query<{ counted: number }>(
        `SELECT count(*)::int AS counted FROM voucher_orders
         WHERE user_id = $1 AND (paid_at >= $2 OR (paid_at IS NULL AND created_at > $3))`,
        [o.userId, dubaiDayStart(at), new Date(at.getTime() - CHECKOUT_HOLD_MS)],
      );
      const room = (rows[0]?.counted ?? 0) < DAILY_CARD_LIMIT;
      if (room) {
        await client.query(
          `INSERT INTO voucher_orders
             (id, user_id, product_id, texts, value, valid_months, locale, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [o.id, o.userId, o.productId, o.texts, o.value, o.validMonths, o.locale, o.createdAt],
        );
      }
      await client.query("COMMIT");
      return room;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async dropOrder(orderId: string) {
    await this.pool.query("DELETE FROM voucher_orders WHERE id = $1 AND paid_at IS NULL", [
      orderId,
    ]);
  }

  async setCheckout(orderId: string, checkoutId: string, url: string) {
    await this.pool.query(
      "UPDATE voucher_orders SET checkout_id = $2, checkout_url = $3 WHERE id = $1",
      [orderId, checkoutId, url],
    );
  }

  async findOpenCheckout(
    purchase: { userId: string; productId: string; locale: SupportedLocale },
    since: Date,
  ) {
    const { rows } = await this.pool.query<{ checkout_url: string }>(
      `SELECT checkout_url FROM voucher_orders
       WHERE user_id = $1 AND product_id = $2 AND locale = $3 AND created_at >= $4
         AND paid_at IS NULL AND checkout_url IS NOT NULL
       ORDER BY created_at DESC LIMIT 1`,
      [purchase.userId, purchase.productId, purchase.locale, since],
    );
    return rows[0]?.checkout_url ?? null;
  }

  async hasPolicyRefund(userId: string) {
    const result = await this.pool.query(
      "SELECT 1 FROM voucher_orders WHERE user_id = $1 AND policy_refunded_at IS NOT NULL LIMIT 1",
      [userId],
    );
    return Boolean(result.rowCount);
  }

  async claimPolicyRefund(orderId: string, at: Date, requestedOn: string) {
    try {
      return await this.locked(orderId, async (client, card) => {
        if (!card.paidAt || card.external > 0) return false;
        const close = async (date: string | null) => {
          await client.query(
            `UPDATE voucher_orders SET policy_refunded_at = $2,
               policy_requested_on = COALESCE(policy_requested_on, $3::date) WHERE id = $1`,
            [orderId, at, date],
          );
          return true;
        };
        if (card.policyRefundedAt) {
          return card.refunded === 0 && !card.disputed ? close(null) : false;
        }
        // Another card of the account is caught by the unique index, also when simultaneous.
        const blocks = policyRefundBlocks(
          {
            paidAt: card.paidAt.toISOString(),
            disputedAt: card.disputed ? "yes" : undefined,
            refunded: card.refunded,
            externalAmount: card.external,
            used: await this.used(client, orderId),
            held: card.holdUntil && card.holdUntil > at ? card.hold : 0,
            accountHadOne: false,
          },
          requestedOn,
          at,
        );
        return blocks.length ? false : close(requestedOn);
      });
    } catch (error) {
      if ((error as { constraint?: string }).constraint === "voucher_orders_policy_refund") {
        return false;
      }
      throw error;
    }
  }

  async releasePolicyRefund(orderId: string) {
    await this.pool.query(
      `UPDATE voucher_orders SET policy_refunded_at = NULL, policy_requested_on = NULL
       WHERE id = $1`,
      [orderId],
    );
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

  async correctRefund(orderId: string, from: number, to: number, reopen: boolean) {
    const result = await this.pool.query(
      `UPDATE voucher_orders SET refunded = $3,
         policy_refunded_at = CASE WHEN $4 THEN NULL ELSE policy_refunded_at END,
         policy_requested_on = CASE WHEN $4 THEN NULL ELSE policy_requested_on END
       WHERE id = $1 AND refunded = $2`,
      [orderId, from, to, reopen],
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
      if (!card.paidAt || card.disputed || card.policyRefundedAt || card.external > 0) {
        return false;
      }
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

  async findOrderBySerial(serial: string) {
    const { rows } = await this.pool.query<{ id: string }>(
      "SELECT id FROM voucher_orders WHERE serial = $1 AND paid_at IS NOT NULL",
      [serial],
    );
    return rows[0]?.id ?? null;
  }

  async startRedemption(r: NewRedemption) {
    const at = new Date(r.createdAt);
    return this.locked<{ amount: number } | "unavailable" | "too_many">(
      r.orderId,
      async (client, card) => {
        const amount = await this.redeemable(client, r.orderId, card, at);
        if (!amount) return "unavailable";
        const { rows } = await client.query<{ hour: number; day: number }>(
          `SELECT count(*) FILTER (WHERE created_at > $2)::int AS hour, count(*)::int AS day
           FROM voucher_redemptions WHERE order_id = $1 AND created_at > $3`,
          [
            r.orderId,
            new Date(at.getTime() - 60 * 60_000),
            new Date(at.getTime() - 24 * 60 * 60_000),
          ],
        );
        const { hour = 0, day = 0 } = rows[0] ?? {};
        if (hour >= REDEMPTION_STARTS_PER_HOUR || day >= REDEMPTION_STARTS_PER_DAY) {
          return "too_many";
        }
        await client.query(
          `UPDATE voucher_redemptions SET expires_at = $2
           WHERE order_id = $1 AND approved_at IS NULL AND expires_at > $2`,
          [r.orderId, at],
        );
        await client.query(
          `INSERT INTO voucher_redemptions
             (id, order_id, partner, code_hash, amount, created_at, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [r.id, r.orderId, r.partner, r.codeHash, amount, r.createdAt, r.expiresAt],
        );
        return { amount };
      },
      "unavailable",
    );
  }

  async expireRedemption(id: string, at: Date) {
    await this.pool.query(
      `UPDATE voucher_redemptions SET expires_at = $2
       WHERE id = $1 AND approved_at IS NULL AND expires_at > $2`,
      [id, at],
    );
  }

  async approveRedemption(
    attempt: { id: string; partner: string; codeHash: string; reference: string },
    at: Date,
  ) {
    const mine = "SELECT * FROM voucher_redemptions WHERE id = $1 AND partner = $2";
    const found = await this.pool.query<RedemptionRow>(mine, [attempt.id, attempt.partner]);
    const orderId = found.rows[0]?.order_id;
    if (!orderId) return "not_found";
    return this.locked<ApprovalResult>(
      orderId,
      async (client, card) => {
        // Read again now that the card is held: the code, its attempts and approval change only so.
        const { rows } = await client.query<RedemptionRow>(`${mine} FOR UPDATE`, [
          attempt.id,
          attempt.partner,
        ]);
        const row = rows[0];
        if (!row) return "not_found";
        const right = row.code_hash === attempt.codeHash;
        if (row.approved_at) return right ? "approved" : "wrong_code";
        if (row.expires_at <= at) return "expired";
        if (row.attempts >= REDEMPTION_CODE_ATTEMPTS) return "too_many";
        if (!right) {
          await client.query(
            "UPDATE voucher_redemptions SET attempts = attempts + 1 WHERE id = $1",
            [row.id],
          );
          return "wrong_code";
        }
        const amount = await this.redeemable(client, orderId, card, at);
        if (!amount) return "unavailable";
        await client.query(
          "UPDATE voucher_orders SET external_amount = external_amount + $2 WHERE id = $1",
          [orderId, amount],
        );
        await client.query(
          `UPDATE voucher_stays SET status = 'cancelled', decided_at = $2
           WHERE order_id = $1 AND status = 'requested'`,
          [orderId, at],
        );
        await client.query(
          `UPDATE voucher_redemptions SET amount = $2, reference = $3, approved_at = $4
           WHERE id = $1`,
          [row.id, amount, attempt.reference, at],
        );
        return "approved";
      },
      "not_found",
    );
  }

  async findRedemption(id: string, partner: string): Promise<RedemptionRecord | null> {
    const { rows } = await this.pool.query<RedemptionRow & { serial: string }>(
      `SELECT r.*, o.serial FROM voucher_redemptions r JOIN voucher_orders o ON o.id = r.order_id
       WHERE r.id = $1 AND r.partner = $2`,
      [id, partner],
    );
    const row = rows[0];
    return row
      ? {
          id: row.id,
          orderId: row.order_id,
          serial: row.serial,
          partner: row.partner,
          amount: row.amount,
          createdAt: row.created_at.toISOString(),
          expiresAt: row.expires_at.toISOString(),
          reference: row.reference ?? undefined,
          approvedAt: row.approved_at?.toISOString(),
        }
      : null;
  }

  async approvedRedemptionsOf(partner: string, limit: number): Promise<PartnerRedemptions> {
    const [list, totals] = await Promise.all([
      this.pool.query<RedemptionRow & { serial: string }>(
        `SELECT r.*, o.serial FROM voucher_redemptions r JOIN voucher_orders o ON o.id = r.order_id
         WHERE r.partner = $1 AND r.approved_at IS NOT NULL
         ORDER BY r.approved_at DESC, r.id LIMIT $2`,
        [partner, limit],
      ),
      this.pool.query<{ count: number; total: number }>(
        `SELECT count(*)::int AS count, COALESCE(sum(amount), 0)::int AS total
         FROM voucher_redemptions WHERE partner = $1 AND approved_at IS NOT NULL`,
        [partner],
      ),
    ]);
    return {
      redemptions: list.rows.map((row) => ({
        id: row.id,
        serial: row.serial,
        amount: row.amount,
        reference: row.reference!,
        approvedAt: row.approved_at!.toISOString(),
      })),
      count: totals.rows[0]!.count,
      total: totals.rows[0]!.total,
    };
  }

  /** What a partner could take at `at`: the balance of a usable card still valid. */
  private async redeemable(client: pg.PoolClient, orderId: string, card: LockedCard, at: Date) {
    if (!card.usable || !card.validUntil || dubaiDate(at) > card.validUntil) return 0;
    // A card is not both refunded and used outside: wait for a refund in progress.
    if (card.hold && card.holdUntil && card.holdUntil > at) return 0;
    return Math.max(0, await this.left(client, orderId, card, at));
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
    const used = await this.used(client, orderId);
    return card.value - used - card.external - card.refunded - held;
  }

  /** Runs `work` while holding the order's row, so changes to its balance happen in turn. */
  private async locked<T = boolean>(
    orderId: string,
    work: (client: pg.PoolClient, card: LockedCard) => Promise<T>,
    /** The answer when there is no such order. */
    missing = false as T,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<LockedCard>(
        `SELECT value, refunded, external_amount AS external,
           valid_until::text AS "validUntil", refund_hold AS hold, refund_hold_until AS "holdUntil",
           paid_at AS "paidAt", disputed_at IS NOT NULL AS disputed,
           policy_refunded_at AS "policyRefundedAt",
           (paid_at IS NOT NULL AND disputed_at IS NULL AND policy_refunded_at IS NULL
             AND refunded < value) AS usable
         FROM voucher_orders WHERE id = $1 FOR UPDATE`,
        [orderId],
      );
      const result = rows[0] ? await work(client, rows[0]) : missing;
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
    const redemptions = await this.pool.query<RedemptionRow>(
      `SELECT * FROM voucher_redemptions
       WHERE order_id = ANY($1) AND approved_at IS NOT NULL ORDER BY approved_at, id`,
      [rows.map((row) => row.id)],
    );
    return rows.map((row) =>
      toVoucher(
        row,
        stays.rows.filter((s) => s.order_id === row.id).map(toStay),
        redemptions.rows.filter((r) => r.order_id === row.id).map(toRedemption),
      ),
    );
  }
}
