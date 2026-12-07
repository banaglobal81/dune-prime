import type pg from "pg";

import type { Role, TokenPurpose, User } from "../domain/user";
import type { UserChange, UserRepository } from "../ports";

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: Role;
  password_hash: string | null;
  disabled_at: Date | null;
  email_verified_at: Date | null;
  created_at: Date;
}

const toUser = (row: UserRow): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  passwordHash: row.password_hash ?? undefined,
  disabledAt: row.disabled_at?.toISOString(),
  emailVerifiedAt: row.email_verified_at?.toISOString(),
  createdAt: row.created_at.toISOString(),
});

const DISABLE_LOCK = 7_305_002;

/** Accounts and sessions in PostgreSQL. Shares the pool of the inquiry repository. */
export class PostgresUserRepository implements UserRepository {
  constructor(private readonly pool: pg.Pool) {}

  async findByEmail(email: string): Promise<User | null> {
    return this.one("SELECT * FROM users WHERE email = $1", [email]);
  }

  async findById(id: string): Promise<User | null> {
    return this.one("SELECT * FROM users WHERE id = $1", [id]);
  }

  async list(role: Role): Promise<User[]> {
    const { rows } = await this.pool.query<UserRow>(
      "SELECT * FROM users WHERE role = $1 ORDER BY created_at",
      [role],
    );
    return rows.map(toUser);
  }

  async create(user: User): Promise<boolean> {
    const result = await this.pool.query(
      `INSERT INTO users (id, email, name, role, password_hash, created_at, email_verified_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (email) DO NOTHING`,
      [
        user.id,
        user.email,
        user.name,
        user.role,
        user.passwordHash ?? null,
        user.createdAt,
        user.emailVerifiedAt ?? null,
      ],
    );
    return result.rowCount === 1;
  }

  async update(id: string, change: UserChange): Promise<void> {
    await this.pool.query(
      `UPDATE users SET
         password_hash = COALESCE($2, password_hash),
         disabled_at = CASE WHEN $3 THEN NULL ELSE disabled_at END,
         email_verified_at = COALESCE($4, email_verified_at)
       WHERE id = $1`,
      [id, change.passwordHash ?? null, change.disabledAt === null, change.emailVerifiedAt ?? null],
    );
  }

  async disable(id: string, actorId: string, at: Date): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // One at a time, so the second of two simultaneous requests sees the first's result.
      await client.query("SELECT pg_advisory_xact_lock($1)", [DISABLE_LOCK]);
      const result = await client.query(
        `UPDATE users SET disabled_at = $3 WHERE id = $1
           AND EXISTS (SELECT 1 FROM users WHERE id = $2 AND disabled_at IS NULL)`,
        [id, actorId, at],
      );
      await client.query("COMMIT");
      return result.rowCount === 1;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async createSession(
    tokenHash: string,
    userId: string,
    expiresAt: Date,
    passwordHash: string | undefined,
  ): Promise<boolean> {
    await this.pool.query("DELETE FROM sessions WHERE expires_at < now()");
    // FOR SHARE waits for a password reset or disable in progress and then re-checks the row.
    const result = await this.pool.query(
      `INSERT INTO sessions (token_hash, user_id, expires_at)
       SELECT $1, id, $3::timestamptz FROM users
       WHERE id = $2 AND disabled_at IS NULL AND password_hash IS NOT DISTINCT FROM $4
       FOR SHARE`,
      [tokenHash, userId, expiresAt, passwordHash ?? null],
    );
    return result.rowCount === 1;
  }

  async findBySession(tokenHash: string, now: Date): Promise<User | null> {
    return this.one(
      `SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = $1 AND sessions.expires_at > $2`,
      [tokenHash, now],
    );
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.pool.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
  }

  async deleteUserSessions(userId: string, exceptTokenHash?: string): Promise<void> {
    await this.pool.query(
      "DELETE FROM sessions WHERE user_id = $1 AND token_hash IS DISTINCT FROM $2",
      [userId, exceptTokenHash ?? null],
    );
  }

  async replaceUnconfirmed(id: string, name: string, passwordHash: string): Promise<boolean> {
    const result = await this.pool.query(
      "UPDATE users SET name = $2, password_hash = $3 WHERE id = $1 AND email_verified_at IS NULL",
      [id, name, passwordHash],
    );
    return result.rowCount === 1;
  }

  async confirmAddress(id: string, passwordHash: string, at: Date): Promise<boolean> {
    const result = await this.pool.query(
      "UPDATE users SET email_verified_at = $3 WHERE id = $1 AND password_hash = $2",
      [id, passwordHash, at],
    );
    return result.rowCount === 1;
  }

  async saveEmailToken(
    tokenHash: string,
    userId: string,
    purpose: TokenPurpose,
    expiresAt: Date,
  ): Promise<void> {
    await this.pool.query("DELETE FROM email_tokens WHERE expires_at < now()");
    await this.pool.query(
      `INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, purpose)
       DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at`,
      [tokenHash, userId, purpose, expiresAt],
    );
  }

  async findByEmailToken(
    tokenHash: string,
    purpose: TokenPurpose,
    now: Date,
  ): Promise<User | null> {
    return this.one(
      `SELECT users.* FROM email_tokens t JOIN users ON users.id = t.user_id
       WHERE t.token_hash = $1 AND t.purpose = $2 AND t.expires_at > $3`,
      [tokenHash, purpose, now],
    );
  }

  async takeEmailToken(tokenHash: string, purpose: TokenPurpose, now: Date): Promise<User | null> {
    return this.one(
      `WITH used AS (
         DELETE FROM email_tokens WHERE token_hash = $1 AND purpose = $2 AND expires_at > $3
         RETURNING user_id
       )
       SELECT users.* FROM used JOIN users ON users.id = used.user_id`,
      [tokenHash, purpose, now],
    );
  }

  async deleteEmailTokens(userId: string): Promise<void> {
    await this.pool.query("DELETE FROM email_tokens WHERE user_id = $1", [userId]);
  }

  async findByGoogle(subject: string): Promise<User | null> {
    return this.one(
      `SELECT users.* FROM google_identities g JOIN users ON users.id = g.user_id
       WHERE g.subject = $1`,
      [subject],
    );
  }

  async linkGoogle(userId: string, subject: string): Promise<boolean> {
    const result = await this.pool.query(
      "INSERT INTO google_identities (subject, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [subject, userId],
    );
    return result.rowCount === 1;
  }

  private async one(sql: string, values: unknown[]): Promise<User | null> {
    const { rows } = await this.pool.query<UserRow>(sql, values);
    return rows[0] ? toUser(rows[0]) : null;
  }
}
