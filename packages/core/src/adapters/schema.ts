import { INQUIRER_TYPES, INQUIRY_STATUSES, SUPPORTED_LOCALES } from "../domain/inquiry";
import { ROLES } from "../domain/user";

const quoted = (values: readonly string[]) => values.map((value) => `'${value}'`).join(", ");

/**
 * Database changes in the order they are applied. Each one runs once and is recorded in
 * `schema_migrations`. Never edit a released entry: add a new one.
 *
 * The CHECK lists are taken from the domain when the table is created. Adding a type,
 * status or language later needs a new migration that replaces the constraint.
 */
export const MIGRATIONS: readonly string[] = [
  `CREATE TABLE inquiries (
     id               uuid        PRIMARY KEY,
     received_at      timestamptz NOT NULL,
     name             text        NOT NULL,
     email            text        NOT NULL,
     type             text        NOT NULL CHECK (type IN (${quoted(INQUIRER_TYPES)})),
     phone            text        NOT NULL DEFAULT '',
     message          text        NOT NULL DEFAULT '',
     locale           text        NOT NULL CHECK (locale IN (${quoted(SUPPORTED_LOCALES)})),
     consent_at       timestamptz NOT NULL,
     page             text        NOT NULL DEFAULT '',
     referrer         text        NOT NULL DEFAULT '',
     utm              jsonb       NOT NULL DEFAULT '{}',
     status           text        NOT NULL DEFAULT 'New' CHECK (status IN (${quoted(INQUIRY_STATUSES)})),
     owner            text        NOT NULL,
     reminder_sent_at timestamptz
   );
   CREATE INDEX inquiries_received_at ON inquiries (received_at DESC);
   CREATE INDEX inquiries_awaiting_reminder ON inquiries (received_at)
     WHERE status = 'New' AND reminder_sent_at IS NULL;`,
  // password_hash is nullable for accounts that will sign in with Google.
  `CREATE TABLE users (
     id            uuid        PRIMARY KEY,
     email         text        NOT NULL UNIQUE CHECK (email = lower(email)),
     name          text        NOT NULL,
     role          text        NOT NULL CHECK (role IN (${quoted(ROLES)})),
     password_hash text,
     disabled_at   timestamptz,
     created_at    timestamptz NOT NULL DEFAULT now()
   );
   CREATE TABLE sessions (
     token_hash text        PRIMARY KEY,
     user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
     expires_at timestamptz NOT NULL
   );
   CREATE INDEX sessions_user_id ON sessions (user_id);`,
  // Email confirmation and password reset: one emailed link per account and purpose.
  `ALTER TABLE users ADD COLUMN email_verified_at timestamptz;
   CREATE TABLE email_tokens (
     token_hash text        PRIMARY KEY,
     user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
     purpose    text        NOT NULL CHECK (purpose IN ('verify', 'reset')),
     expires_at timestamptz NOT NULL,
     UNIQUE (user_id, purpose)
   );`,
  // Google sign-in: which Google account (`sub`) belongs to which account.
  `CREATE TABLE google_identities (
     subject text PRIMARY KEY,
     user_id uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE
   );`,
];
