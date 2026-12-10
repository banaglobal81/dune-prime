import { INQUIRER_TYPES, INQUIRY_STATUSES, SUPPORTED_LOCALES } from "../domain/inquiry";
import { ROLES } from "../domain/user";
import { STAY_STATUSES } from "../domain/voucher";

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
  // Stay vouchers. Orders keep a copy of what was bought and outlive product edits; an account
  // with an order cannot be deleted by accident.
  `CREATE TABLE voucher_products (
     id           uuid        PRIMARY KEY,
     nights       integer     NOT NULL CHECK (nights > 0),
     price        integer     NOT NULL CHECK (price > 0),
     valid_months integer     NOT NULL CHECK (valid_months > 0),
     texts        jsonb       NOT NULL,
     published    boolean     NOT NULL,
     created_at   timestamptz NOT NULL,
     updated_at   timestamptz NOT NULL
   );
   CREATE TABLE voucher_orders (
     id                uuid        PRIMARY KEY,
     user_id           uuid        NOT NULL REFERENCES users (id),
     product_id        uuid        NOT NULL REFERENCES voucher_products (id),
     texts             jsonb       NOT NULL,
     nights            integer     NOT NULL CHECK (nights > 0),
     price             integer     NOT NULL CHECK (price > 0),
     valid_months      integer     NOT NULL,
     locale            text        NOT NULL CHECK (locale IN (${quoted(SUPPORTED_LOCALES)})),
     created_at        timestamptz NOT NULL,
     checkout_id       text,
     payment_intent_id text,
     paid_at           timestamptz,
     valid_until       date,
     refunded          integer     NOT NULL DEFAULT 0,
     disputed_at       timestamptz
   );
   CREATE INDEX voucher_orders_user_id ON voucher_orders (user_id);
   CREATE INDEX voucher_orders_paid_at ON voucher_orders (paid_at DESC) WHERE paid_at IS NOT NULL;
   CREATE INDEX voucher_orders_payment ON voucher_orders (payment_intent_id);
   CREATE TABLE voucher_stays (
     id         uuid        PRIMARY KEY,
     order_id   uuid        NOT NULL REFERENCES voucher_orders (id),
     check_in   date        NOT NULL,
     nights     integer     NOT NULL CHECK (nights > 0),
     status     text        NOT NULL CHECK (status IN (${quoted(STAY_STATUSES)})),
     note       text        NOT NULL DEFAULT '',
     created_at timestamptz NOT NULL,
     decided_at timestamptz
   );
   CREATE INDEX voucher_stays_order_id ON voucher_stays (order_id);`,
  // Emails sent from the panel. Each belongs to one inquiry or order and is deleted with it.
  `CREATE TABLE sent_emails (
     id         uuid        PRIMARY KEY,
     inquiry_id uuid        REFERENCES inquiries (id) ON DELETE CASCADE,
     order_id   uuid        REFERENCES voucher_orders (id) ON DELETE CASCADE,
     subject    text        NOT NULL,
     message    text        NOT NULL,
     sent_by    text        NOT NULL,
     sent_at    timestamptz NOT NULL,
     failed     boolean     NOT NULL,
     CHECK (num_nonnulls(inquiry_id, order_id) = 1)
   );
   CREATE INDEX sent_emails_inquiry_id ON sent_emails (inquiry_id);
   CREATE INDEX sent_emails_order_id ON sent_emails (order_id);`,
  // Stay cards: a stored USD balance replaces the number of nights. Amounts become US cents.
  // No card was sold before this; the guard makes sure an AED payment is never read as USD.
  // Earlier products are kept but taken off sale, their AED price replaced by one cent, which is
  // no card value: the team has to pick one.
  `DO $$ BEGIN
     IF EXISTS (SELECT 1 FROM voucher_orders WHERE paid_at IS NOT NULL) THEN
       RAISE EXCEPTION 'Paid night vouchers exist: they cannot be turned into USD cards';
     END IF;
   END $$;
   UPDATE voucher_products
     SET published = false, price = 1, updated_at = date_trunc('milliseconds', now());
   ALTER TABLE voucher_products DROP COLUMN nights;
   ALTER TABLE voucher_products RENAME COLUMN price TO value;
   ALTER TABLE voucher_orders DROP COLUMN nights;
   ALTER TABLE voucher_orders RENAME COLUMN price TO value;
   ALTER TABLE voucher_orders
     ADD COLUMN serial            text        UNIQUE,
     ADD COLUMN refund_hold       integer     NOT NULL DEFAULT 0 CHECK (refund_hold >= 0),
     ADD COLUMN refund_hold_until timestamptz,
     ADD CHECK (refunded >= 0),
     ADD CHECK (paid_at IS NULL OR serial IS NOT NULL);
   ALTER TABLE voucher_stays
     ADD COLUMN amount integer NOT NULL DEFAULT 0 CHECK (amount >= 0),
     ADD CHECK (status <> 'confirmed' OR amount > 0);`,
  // A deleted product that orders refer to stays in the table, out of every list.
  `ALTER TABLE voucher_products ADD COLUMN deleted_at timestamptz;`,
  // Anti-abuse rules: one policy refund per account (the index holds against simultaneous
  // requests), and the payment page's address, to show an open one again.
  `ALTER TABLE voucher_orders
     ADD COLUMN checkout_url        text,
     ADD COLUMN policy_refunded_at  timestamptz,
     ADD COLUMN policy_requested_on date;
   CREATE UNIQUE INDEX voucher_orders_policy_refund ON voucher_orders (user_id)
     WHERE policy_refunded_at IS NOT NULL;`,
  // One-to-one inquiries from "My account". They go with their account.
  `CREATE TABLE member_inquiries (
     id          uuid        PRIMARY KEY,
     user_id     uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
     order_id    uuid        REFERENCES voucher_orders (id) ON DELETE SET NULL,
     message     text        NOT NULL,
     created_at  timestamptz NOT NULL,
     answer      text,
     answered_at timestamptz,
     answered_by text,
     CHECK (num_nonnulls(answer, answered_at, answered_by) IN (0, 3))
   );
   CREATE INDEX member_inquiries_user_id ON member_inquiries (user_id, created_at DESC);
   CREATE INDEX member_inquiries_created_at ON member_inquiries (created_at DESC);
   CREATE INDEX member_inquiries_waiting ON member_inquiries (created_at DESC)
     WHERE answered_at IS NULL;`,
  // When the team last saved the inquiry in the panel, for the retention period.
  `ALTER TABLE inquiries ADD COLUMN last_contact_at timestamptz;`,
  // Stay card balances moved to partner platforms: what has left each card, and every code sent.
  `ALTER TABLE voucher_orders
     ADD COLUMN external_amount integer NOT NULL DEFAULT 0 CHECK (external_amount >= 0);
   CREATE TABLE voucher_redemptions (
     id          uuid        PRIMARY KEY,
     order_id    uuid        NOT NULL REFERENCES voucher_orders (id),
     partner     text        NOT NULL,
     code_hash   text        NOT NULL,
     attempts    integer     NOT NULL DEFAULT 0,
     amount      integer     NOT NULL CHECK (amount > 0),
     created_at  timestamptz NOT NULL,
     expires_at  timestamptz NOT NULL,
     reference   text,
     approved_at timestamptz,
     CHECK (num_nonnulls(reference, approved_at) IN (0, 2))
   );
   CREATE INDEX voucher_redemptions_order_id ON voucher_redemptions (order_id, created_at);`,
  // Partner companies allowed to call the partner API. Keys are kept only as SHA-256 hashes.
  `CREATE TABLE partners (
     id            uuid        PRIMARY KEY,
     name          text        NOT NULL,
     contact_email text        NOT NULL,
     note          text        NOT NULL DEFAULT '',
     status        text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
     key_hash      text        NOT NULL UNIQUE,
     key_hint      text        NOT NULL,
     created_at    timestamptz NOT NULL,
     key_issued_at timestamptz NOT NULL,
     last_used_at  timestamptz,
     suspended_at  timestamptz
   );
   CREATE UNIQUE INDEX partners_name_lower ON partners (lower(name));`,
  // Room bookings paid by card, in dirhams (money in fils). A night costs the yearly figure / 365
  // x the multiplier (in hundredths); both rooms start at the owner's AED 48,000.
  `CREATE TABLE rooms (
     id          text    PRIMARY KEY,
     annual_rent integer CHECK (annual_rent > 0),
     multiplier  integer NOT NULL DEFAULT 245 CHECK (multiplier BETWEEN 100 AND 1000),
     open        boolean NOT NULL DEFAULT true
   );
   INSERT INTO rooms (id, annual_rent) VALUES ('elite-706', 4800000), ('capital-603', 4800000);
   CREATE TABLE room_dates (
     room_id text    NOT NULL REFERENCES rooms (id),
     night   date    NOT NULL,
     price   integer CHECK (price > 0),
     blocked boolean NOT NULL DEFAULT false,
     PRIMARY KEY (room_id, night),
     CHECK (blocked OR price IS NOT NULL)
   );
   CREATE TABLE bookings (
     id                uuid        PRIMARY KEY,
     room_id           text        NOT NULL REFERENCES rooms (id),
     user_id           uuid        NOT NULL REFERENCES users (id),
     check_in          date        NOT NULL,
     check_out         date        NOT NULL,
     nightly           jsonb       NOT NULL,
     amount            integer     NOT NULL CHECK (amount > 0),
     locale            text        NOT NULL CHECK (locale IN (${quoted(SUPPORTED_LOCALES)})),
     note              text        NOT NULL DEFAULT '',
     created_at        timestamptz NOT NULL,
     hold_until        timestamptz NOT NULL,
     checkout_id       text,
     checkout_url      text,
     payment_intent_id text        UNIQUE,
     paid_at           timestamptz,
     cancelled_at      timestamptz,
     conflict_at       timestamptz,
     disputed_at       timestamptz,
     refunded          integer     NOT NULL DEFAULT 0 CHECK (refunded >= 0),
     CHECK (check_out > check_in)
   );
   CREATE INDEX bookings_room ON bookings (room_id, check_out);
   CREATE INDEX bookings_user ON bookings (user_id, created_at DESC);`,
  // The currency a booking is paid in: `amount` and `refunded` are in it, nightly prices stay AED.
  `ALTER TABLE bookings ADD COLUMN currency text NOT NULL DEFAULT 'aed'
     CHECK (currency IN ('aed', 'usd'));`,
];
