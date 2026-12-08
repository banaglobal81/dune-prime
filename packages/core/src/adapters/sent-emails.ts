import type pg from "pg";

import type { EmailTarget, SentEmail } from "../domain/message";
import type { SentEmailRepository } from "../ports";

const COLUMN = { inquiry: "inquiry_id", order: "order_id" } as const;

interface SentEmailRow {
  id: string;
  target_id: string;
  subject: string;
  message: string;
  sent_by: string;
  sent_at: Date;
  failed: boolean;
}

/** The record of emails sent from the panel, in PostgreSQL. */
export class PostgresSentEmailRepository implements SentEmailRepository {
  constructor(private readonly pool: pg.Pool) {}

  async add(e: SentEmail) {
    await this.pool.query(
      `INSERT INTO sent_emails
         (id, ${COLUMN[e.target]}, subject, message, sent_by, sent_at, failed)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [e.id, e.targetId, e.subject, e.message, e.sentBy, e.sentAt, e.failed],
    );
  }

  async list(target: EmailTarget, targetIds: string[]) {
    if (!targetIds.length) return [];
    const column = COLUMN[target];
    const { rows } = await this.pool.query<SentEmailRow>(
      `SELECT *, ${column} AS target_id FROM sent_emails
       WHERE ${column} = ANY($1) ORDER BY sent_at, id`,
      [targetIds],
    );
    return rows.map((row) => ({
      id: row.id,
      target,
      targetId: row.target_id,
      subject: row.subject,
      message: row.message,
      sentBy: row.sent_by,
      sentAt: row.sent_at.toISOString(),
      failed: row.failed,
    }));
  }
}

/** In memory, for tests and local work without a database. */
export class MemorySentEmailRepository implements SentEmailRepository {
  private readonly rows: SentEmail[] = [];

  async add(email: SentEmail) {
    this.rows.push({ ...email });
  }

  async list(target: EmailTarget, targetIds: string[]) {
    return this.rows.filter((e) => e.target === target && targetIds.includes(e.targetId));
  }
}
