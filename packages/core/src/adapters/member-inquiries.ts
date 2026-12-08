import type pg from "pg";

import type { MemberInquiry, MemberInquiryEntry } from "../domain/member-inquiry";
import type { User } from "../domain/user";
import type { MemberInquiryRepository } from "../ports";

/** How many of their own inquiries a member is shown. */
const OWN_LIMIT = 50;

interface Row {
  id: string;
  user_id: string;
  order_id: string | null;
  message: string;
  created_at: Date;
  answer: string | null;
  answered_at: Date | null;
  answered_by: string | null;
}

const toInquiry = (row: Row): MemberInquiry => ({
  id: row.id,
  userId: row.user_id,
  orderId: row.order_id ?? undefined,
  message: row.message,
  createdAt: row.created_at.toISOString(),
  answer: row.answer ?? undefined,
  answeredAt: row.answered_at?.toISOString(),
  answeredBy: row.answered_by ?? undefined,
});

/** One-to-one inquiries in PostgreSQL. */
export class PostgresMemberInquiryRepository implements MemberInquiryRepository {
  constructor(private readonly pool: pg.Pool) {}

  async add(i: MemberInquiry) {
    await this.pool.query(
      `INSERT INTO member_inquiries (id, user_id, order_id, message, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [i.id, i.userId, i.orderId ?? null, i.message, i.createdAt],
    );
  }

  async listByUser(userId: string) {
    const { rows } = await this.pool.query<Row>(
      `SELECT * FROM member_inquiries WHERE user_id = $1
       ORDER BY created_at DESC, id LIMIT $2`,
      [userId, OWN_LIMIT],
    );
    return rows.map(toInquiry);
  }

  async list({ waiting, limit, offset }: { waiting: boolean; limit: number; offset: number }) {
    const where = waiting ? "WHERE m.answered_at IS NULL" : "";
    const [page, count] = await Promise.all([
      this.pool.query<Row & { member_name: string; member_email: string }>(
        `SELECT m.*, u.name AS member_name, u.email AS member_email
         FROM member_inquiries m JOIN users u ON u.id = m.user_id ${where}
         ORDER BY m.created_at DESC, m.id LIMIT $1 OFFSET $2`,
        [limit, offset],
      ),
      this.pool.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM member_inquiries m ${where}`,
      ),
    ]);
    const inquiries: MemberInquiryEntry[] = page.rows.map((row) => ({
      ...toInquiry(row),
      member: { name: row.member_name, email: row.member_email },
    }));
    return { inquiries, total: count.rows[0]!.total };
  }

  async answer(
    id: string,
    reply: { answer: string; by: string; at: string },
    previous: string | null,
  ) {
    const { rowCount } = await this.pool.query(
      `UPDATE member_inquiries SET answer = $2, answered_by = $3, answered_at = $4
       WHERE id = $1 AND answered_at IS NOT DISTINCT FROM $5::timestamptz`,
      [id, reply.answer, reply.by, reply.at, previous],
    );
    return rowCount === 1;
  }
}

/** In memory, for tests and local work without a database. */
export class MemoryMemberInquiryRepository implements MemberInquiryRepository {
  private readonly rows: MemberInquiry[] = [];

  constructor(private readonly findUser: (id: string) => Promise<User | null>) {}

  async add(inquiry: MemberInquiry) {
    this.rows.push({ ...inquiry });
  }

  private newest() {
    return [...this.rows].reverse().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listByUser(userId: string) {
    return this.newest()
      .filter((i) => i.userId === userId)
      .slice(0, OWN_LIMIT)
      .map((i) => ({ ...i }));
  }

  async list({ waiting, limit, offset }: { waiting: boolean; limit: number; offset: number }) {
    const matching = this.newest().filter((i) => !waiting || !i.answeredAt);
    const inquiries = await Promise.all(
      matching.slice(offset, offset + limit).map(async (i) => {
        const user = await this.findUser(i.userId);
        return { ...i, member: { name: user?.name ?? "", email: user?.email ?? "" } };
      }),
    );
    return { inquiries, total: matching.length };
  }

  async answer(
    id: string,
    reply: { answer: string; by: string; at: string },
    previous: string | null,
  ) {
    const row = this.rows.find((i) => i.id === id);
    if (!row || (row.answeredAt ?? null) !== previous) return false;
    Object.assign(row, { answer: reply.answer, answeredBy: reply.by, answeredAt: reply.at });
    return true;
  }
}
