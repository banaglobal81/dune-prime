import type pg from "pg";

import type { Partner, PartnerStatus } from "../domain/partner";
import type { PartnerRepository, StoredPartner } from "../ports";

interface PartnerRow {
  id: string;
  name: string;
  contact_email: string;
  note: string;
  status: PartnerStatus;
  key_hint: string;
  created_at: Date;
  key_issued_at: Date;
  last_used_at: Date | null;
  suspended_at: Date | null;
}

/** Never selects key_hash: it is only ever compared in SQL. */
const COLUMNS =
  "id, name, contact_email, note, status, key_hint, created_at, key_issued_at, last_used_at, suspended_at";

const toPartner = (row: PartnerRow): Partner => ({
  id: row.id,
  name: row.name,
  contactEmail: row.contact_email,
  note: row.note,
  status: row.status,
  keyHint: row.key_hint,
  createdAt: row.created_at.toISOString(),
  keyIssuedAt: row.key_issued_at.toISOString(),
  ...(row.last_used_at && { lastUsedAt: row.last_used_at.toISOString() }),
  ...(row.suspended_at && { suspendedAt: row.suspended_at.toISOString() }),
});

/** Partner companies in PostgreSQL. */
export class PostgresPartnerRepository implements PartnerRepository {
  constructor(private readonly pool: pg.Pool) {}

  async create(p: StoredPartner) {
    const { rowCount } = await this.pool.query(
      `INSERT INTO partners
         (id, name, contact_email, note, status, key_hash, key_hint, created_at, key_issued_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT DO NOTHING`,
      [
        p.id,
        p.name,
        p.contactEmail,
        p.note,
        p.status,
        p.keyHash,
        p.keyHint,
        p.createdAt,
        p.keyIssuedAt,
      ],
    );
    return rowCount === 1;
  }

  async list() {
    const { rows } = await this.pool.query<PartnerRow>(
      `SELECT ${COLUMNS} FROM partners ORDER BY lower(name), id`,
    );
    return rows.map(toPartner);
  }

  async find(id: string) {
    const { rows } = await this.pool.query<PartnerRow>(
      `SELECT ${COLUMNS} FROM partners WHERE id = $1`,
      [id],
    );
    return rows[0] ? toPartner(rows[0]) : null;
  }

  async findByKeyHash(keyHash: string) {
    const { rows } = await this.pool.query<PartnerRow>(
      `SELECT ${COLUMNS} FROM partners WHERE key_hash = $1`,
      [keyHash],
    );
    return rows[0] ? toPartner(rows[0]) : null;
  }

  async setKey(id: string, keyHash: string, keyHint: string, at: Date) {
    const { rowCount } = await this.pool.query(
      "UPDATE partners SET key_hash = $2, key_hint = $3, key_issued_at = $4 WHERE id = $1",
      [id, keyHash, keyHint, at],
    );
    return rowCount === 1;
  }

  async setStatus(id: string, status: PartnerStatus, at: Date) {
    const { rowCount } = await this.pool.query(
      `UPDATE partners SET
         suspended_at = CASE WHEN $2 = 'suspended' THEN COALESCE(suspended_at, $3::timestamptz) END,
         status = $2
       WHERE id = $1`,
      [id, status, at],
    );
    return rowCount === 1;
  }

  async updateDetails(id: string, details: { contactEmail: string; note: string }) {
    const { rowCount } = await this.pool.query(
      "UPDATE partners SET contact_email = $2, note = $3 WHERE id = $1",
      [id, details.contactEmail, details.note],
    );
    return rowCount === 1;
  }

  async touch(id: string, at: Date, minGapMs: number) {
    await this.pool.query(
      `UPDATE partners SET last_used_at = $2
       WHERE id = $1 AND (last_used_at IS NULL OR last_used_at <= $2::timestamptz - $3 * interval '1 millisecond')`,
      [id, at, minGapMs],
    );
  }
}
