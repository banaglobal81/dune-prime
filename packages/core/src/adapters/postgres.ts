import pg from "pg";

import { MIGRATIONS } from "./schema";
import type { InquiryRecord } from "../domain/inquiry";
import type { InquiryQuery, InquiryRepository, Logger } from "../ports";

/** Arbitrary key for the advisory lock that lets only one process migrate at a time. */
const MIGRATION_LOCK = 7_305_001;

interface InquiryRow {
  id: string;
  received_at: Date;
  name: string;
  email: string;
  type: InquiryRecord["type"];
  phone: string;
  message: string;
  locale: InquiryRecord["locale"];
  consent_at: Date;
  page: string;
  referrer: string;
  utm: InquiryRecord["source"]["utm"];
  status: InquiryRecord["status"];
  owner: string;
}

/** Stores inquiries in PostgreSQL. Every value is passed as a query parameter. */
export class PostgresInquiryRepository implements InquiryRepository {
  readonly name = "postgres";
  readonly pool: pg.Pool;

  constructor(
    connectionString: string,
    private readonly logger: Logger,
  ) {
    this.pool = new pg.Pool({
      connectionString,
      max: 5,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
    });
    // An idle connection dropped by the server must not crash the process.
    this.pool.on("error", (error) => {
      this.logger.warn("Idle database connection lost", { error: error.message });
    });
  }

  /** Brings the database up to date. Safe to call from several processes at once. */
  async init(): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
      await client.query(
        `CREATE TABLE IF NOT EXISTS schema_migrations (
           version    integer     PRIMARY KEY,
           applied_at timestamptz NOT NULL DEFAULT now()
         )`,
      );
      const { rows } = await client.query<{ version: number }>(
        "SELECT version FROM schema_migrations",
      );
      const applied = new Set(rows.map((row) => row.version));
      for (const [index, sql] of MIGRATIONS.entries()) {
        const version = index + 1;
        if (applied.has(version)) continue;
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [version]);
        this.logger.info("Applied database migration", { version });
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async save(record: InquiryRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO inquiries (id, received_at, name, email, type, phone, message, locale,
         consent_at, page, referrer, utm, status, owner)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        record.id,
        record.receivedAt,
        record.name,
        record.email,
        record.type,
        record.phone,
        record.message,
        record.locale,
        record.consentAt,
        record.source.page,
        record.source.referrer,
        record.source.utm,
        record.status,
        record.owner.name,
      ],
    );
  }

  async find(id: string) {
    const { rows } = await this.pool.query<InquiryRow>("SELECT * FROM inquiries WHERE id = $1", [
      id,
    ]);
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async list({ status, limit, offset }: InquiryQuery) {
    const filter = [status ?? null];
    const [page, count] = await Promise.all([
      this.pool.query<InquiryRow>(
        `SELECT * FROM inquiries WHERE $1::text IS NULL OR status = $1
         ORDER BY received_at DESC, id LIMIT $2 OFFSET $3`,
        [...filter, limit, offset],
      ),
      this.pool.query<{ total: number }>(
        "SELECT count(*)::int AS total FROM inquiries WHERE $1::text IS NULL OR status = $1",
        filter,
      ),
    ]);
    return { inquiries: page.rows.map(toRecord), total: count.rows[0]?.total ?? 0 };
  }

  async update(id: string, change: { status?: InquiryRecord["status"]; owner?: string }) {
    const result = await this.pool.query(
      `UPDATE inquiries SET status = COALESCE($2, status), owner = COALESCE($3, owner),
         last_contact_at = now()
       WHERE id = $1`,
      [id, change.status ?? null, change.owner ?? null],
    );
    return result.rowCount === 1;
  }

  async deleteExpired(now: Date) {
    // GREATEST skips a null last_contact_at. Sent emails go with their inquiry (cascade).
    const result = await this.pool.query(
      `DELETE FROM inquiries AS i
       WHERE i.status <> 'Agreement'
         AND GREATEST(i.received_at, i.last_contact_at) < $1::timestamptz - interval '24 months'
         AND NOT EXISTS (
           SELECT 1 FROM sent_emails AS e
           WHERE e.inquiry_id = i.id AND NOT e.failed
             AND e.sent_at >= $1::timestamptz - interval '24 months'
         )`,
      [now],
    );
    return result.rowCount ?? 0;
  }
}

function toRecord(row: InquiryRow): InquiryRecord {
  return {
    id: row.id,
    receivedAt: row.received_at.toISOString(),
    name: row.name,
    email: row.email,
    type: row.type,
    phone: row.phone,
    message: row.message,
    locale: row.locale,
    consentAt: row.consent_at.toISOString(),
    source: { page: row.page, referrer: row.referrer, utm: row.utm },
    status: row.status,
    owner: { name: row.owner },
  };
}
