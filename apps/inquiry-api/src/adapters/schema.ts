import { INQUIRER_TYPES, INQUIRY_STATUSES, SUPPORTED_LOCALES } from "../domain/inquiry.js";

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
];
