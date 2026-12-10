# System design

Status: describes the code as of 8 December 2026. Owner: backend.

## 1. What the system does

The public website of Dune Prime Holiday Homes (Dubai) in five languages, an inquiry form, visitor
accounts, prepaid stay cards ("vouchers" in code and routes), one-to-one inquiries from members, and a
team panel where inquiries and vouchers are handled.

## 2. Parts

```
visitor ──▶ Cloudflare ──▶ website (apps/user) ──┐
                                                  ├──▶ PostgreSQL
team ───────────────────▶ admin   (apps/admin) ──┘
                          both import packages/core
website ──▶ email provider (confirmation and account emails)
website ──▶ Cloudflare Turnstile (spam check)
website ◀─▶ Stripe (card payments for stay cards and room bookings)
admin ────▶ email provider (stay notices and messages from the team)
admin ────▶ Stripe (refunds)
```

| Part            | Technology                | Responsibility                                     |
| --------------- | ------------------------- | -------------------------------------------------- |
| `apps/user`     | Next.js 16, React 19      | Pre-rendered pages, inquiry and account routes     |
| `apps/admin`    | Next.js 16, server render | Sign-in, inquiries, vouchers, email, refunds       |
| `packages/core` | TypeScript source package | Domain, database, sign-in, email, abuse protection |
| PostgreSQL      | Railway database          | Inquiries, accounts, sessions                      |

There is no separate API service. `packages/core` knows nothing about Next.js; services depend on
the interfaces in `ports.ts`, and `container.ts` and `storage.ts` choose the adapters from the
environment. Without configuration, adapters log instead of sending, except that production
refuses to run without a database.

## 3. Public website

- English at `/`, then `/ko/`, `/th/`, `/zh/`, `/ja/`. Every public page is pre-rendered; none reads
  cookies, headers or the database at request time.
- Routes: `app/(en)/` and `app/[locale]/`. Copy: one catalog per language in `src/lib/i18n/`,
  typed against English.
- The language menu stores `duneprime_locale`; on English URLs only, a script sends a visitor to
  their language.
- `/login/`, `/signup/` and `/account/` are pre-rendered too, and not indexed. Their forms call
  `/api/auth/` (section 4a).
- Photos are converted to WebP before the build and loaded through a custom image loader.
- Details: [apps/user/README.md](../apps/user/README.md).

## 4. Inquiry flow

1. The browser validates the form and posts JSON to `/api/inquiries/`.
2. The server checks the rate limit (default 5 per 10 minutes per address), the content type, the
   size (32 KB) and every field.
3. Turnstile is verified, when configured.
4. The inquiry is stored with status `New` and an owner chosen by type (`INQUIRY_OWNERS`).
5. A confirmation email goes to the visitor in their language. If it fails, the inquiry is already
   stored.

The team is not notified. New inquiries are read in the admin panel (decision D-010), which does
not refresh by itself.

Inquirer types: `investor`, `owner`, `broker`, `financial_partner`, `other`.
Status pipeline: `New → Contacted → Meeting → NDA → Materials → Agreement`.

Inquiries are deleted 24 months after the last contact, except those at `Agreement` (D-035; rules in
`packages/core/README.md`).

## 4a. Visitor accounts

| Route                    | Does                                                              |
| ------------------------ | ----------------------------------------------------------------- |
| `POST /api/auth/signup/` | Creates an unconfirmed `member` account and emails a link         |
| `POST /api/auth/verify/` | Link plus password: confirms the address and signs in             |
| `POST /api/auth/login/`  | Signs in a confirmed `member`; an unconfirmed one gets a new link |
| `POST /api/auth/forgot/` | Emails a link to set a new password                               |
| `POST /api/auth/reset/`  | Sets the password, ends every session and signs in                |
| `POST /api/auth/logout/` | Ends the session                                                  |
| `GET /api/auth/session/` | Name and email of the signed-in visitor, otherwise 401            |

- Team accounts are refused by every one of these.
- Sign-up and forgot answer 202 whether or not the address has an account. An address that already
  has one gets a note by email.
- Links are single-use, only their hash is stored, and a newer one replaces the older: confirmation
  24 hours, reset 1 hour. The token follows `#`, so it is not sent to servers; the page removes it
  from the address bar. Links start with `NEXT_PUBLIC_SITE_URL`.
- Confirming needs the password too, so opening a link for an account somebody else created does not
  activate it. Signing up again before confirming replaces the name and password.
- An unconfirmed log-in answers like a wrong password. No email to a visitor repeats what
  was typed into a form. At most 3 an hour go to one address; beyond that, earlier links stay valid. Emails are sent after the answer; a failure is
  only logged, and the visitor can ask again.
- The session lasts 12 hours in an HTTP-only cookie. A second, readable cookie only switches the
  header link between "Log in" and "My account". Sign-up and forgot check Turnstile when configured.
- There is no self-service deletion, and the panel does not list members. A teammate cannot be added
  with an email that already has a visitor account.

### Google sign-in

OpenID Connect code flow with PKCE, following vel-seed. On when `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET` are set on `website`; the button appears after the next build.

| Route                             | Does                                                   |
| --------------------------------- | ------------------------------------------------------ |
| `GET /api/auth/google/start/`     | State, nonce and verifier into a signed cookie; Google |
| `GET /api/auth/google/callback/`  | Checks the answer, then signs in or asks for consent   |
| `GET /api/auth/google/pending/`   | The address waiting for consent                        |
| `POST /api/auth/google/complete/` | Creates the account (no password) and signs in         |

Only an address Google has verified is accepted. A confirmed account with the same address is linked
if Google runs the mailbox (Gmail or Workspace); an unconfirmed one never is; team accounts are refused. A Google account can add a password through
"forgot password".

## 4b. Stay cards

A stored balance, bought in advance. A product is a face value (any whole number of US dollars from
100 to 100,000; the price equals the value), a validity in months and its own texts and terms
(English required, other languages fall back to it). A paid order is the card. Code, tables and
routes call it a voucher. Money is kept in US cents.

Published products are on the website whether or not Stripe is set. Without Stripe the page offers
the inquiry form instead of payment, and checkout is refused. Deleting a product removes it; one
that any order refers to is only marked deleted (`deleted_at`), and its cards are unaffected.

| Route                                | Does                                                    |
| ------------------------------------ | ------------------------------------------------------- |
| `GET /api/vouchers/products/`        | Published products, and whether they can be bought      |
| `POST /api/vouchers/checkout/`       | Member agrees to the terms: order, then Stripe Checkout |
| `POST /api/vouchers/confirm/`        | On return from payment, asks Stripe about the order     |
| `GET /api/vouchers/mine/`            | The member's paid vouchers and date requests            |
| `POST /api/vouchers/stays/`          | Requests a check-in date and a number of nights         |
| `POST /api/vouchers/stays/withdraw/` | Withdraws a request not yet decided                     |
| `POST /api/stripe/webhook/`          | Signed events: payment, refund, dispute                 |

- A card is issued only on Stripe's word (webhook, or the confirm call that reads the checkout),
  once, and only if amount and currency match the order. It gets a random serial number
  (`DP-XXXX-XXXX-XXXX`, without 0, O, 1, I and L), and the buyer gets an email. The serial
  identifies a card; using it still needs the buyer's sign-in or the team.
- The order copies the product, so later edits change nothing already sold. A purchase of a product
  edited since the buyer saw it is refused.
- Validity runs from the payment date in Dubai: every night must start on or before the last day.
- A request (check-in date and nights) needs a balance above zero and costs nothing. The team types
  the amount to deduct when it confirms a request or records a stay. Cancelling a confirmed stay
  returns its amount.
- At most 2 cards per account per Dubai calendar day: checkout counts cards paid that day plus
  unpaid orders younger than 36 minutes, while the account's row is locked. A Stripe payment page
  expires after 31 minutes; the other 5 are for its message to arrive. Buying the same card again
  within 25 minutes shows the open page instead of a new one. An order whose page could not be
  opened is removed.
- Policy refund: the buyer asks, by a one-to-one inquiry (section 4c), by the end of the 14th Dubai
  day after the payment date. The team enters that day (from the payment date to today; stored as `policy_requested_on`). For a card with
  no confirmed deduction and nothing refunded, 95% goes back and the card is closed for good
  (`policy_refunded_at`): balance zero, shown as refunded, no exception refund, and later
  `charge.refunded` messages do not open it. One per account (a unique index). The shop tells a
  member who has had it.
- Balance = value − confirmed deductions − moved to partners − refunded (zero on a closed card), never below zero. Deductions and refund holds
  are checked and written while the order's row is locked.
- Every refund reduces the balance. A full refund or an open dispute blocks use. A refund made in
  Stripe's dashboard may exceed the unused balance; the balance then shows zero.
- Confirming, declining, cancelling or recording a stay emails the guest in the order's language,
  with an optional message from the team (a cancellation can be made without the email). The
  decision is saved first; if the email fails, the panel
  says so. The team is not emailed about requests (as D-010): the panel shows how many are waiting.
- Refunds are made in the panel (`STRIPE_REFUND_KEY` on `admin`) or in Stripe's dashboard. The
  panel's policy refund computes the amount itself, closes the card before asking Stripe and opens
  it again only if Stripe clearly refuses; after a lost answer it stays closed and the action can be
  repeated. If Stripe still shows no such refund an hour after the last try, the team can open the
  card again, which frees the account's one refund. A refund made in the dashboard is never a policy refund and does not close the card.
- The other panel refund, of a typed amount, is the exception for problems on our side. It
  first reads from Stripe what has already gone back; the amount must fit in the unused balance and
  the confirmation must have been made against that figure, with an idempotency key. Before asking
  Stripe, it holds the amount so that a stay confirmed meanwhile cannot spend it; the hold ends when the refund is recorded or Stripe clearly refuses it, or after 10 minutes when it is unknown whether money moved (lost answer, server error). A refund made elsewhere is recorded before the hold is taken. It then records the
  new total the same way the `charge.refunded` webhook does (the larger figure wins). Each loaded
  confirmation form has its own key: it refunds once, and a reloaded one can try again. When a
  refund fails after it was recorded, the refund page offers to set the record to Stripe's lower
  figure (no money moves; a card closed for a policy refund that failed opens again). Disputed
  payments cannot be refunded there.

### Partner redemption

A partner platform's server takes a card's whole remaining balance (D-036). The contract, with
bodies and errors, is [partner-api.md](partner-api.md).

| Route                                            | Does                                            |
| ------------------------------------------------ | ----------------------------------------------- |
| `POST /api/partner/v1/redemptions/`              | Finds the card by serial and emails the buyer   |
| `POST /api/partner/v1/redemptions/{id}/confirm/` | The buyer's code approves; the balance is moved |
| `GET /api/partner/v1/redemptions/{id}/`          | The redemption, for the partner who started it  |

- Partners are companies the team has vetted and registered in the panel (D-037): the panel issues
  a key, shown once and stored only as a SHA-256 hash. The key names the partner; each partner has
  60 requests a minute. Suspending a partner or replacing its key refuses the old key within 5
  seconds (the website caches a lookup that long); approved redemptions stay. Partners have no
  logins or data of their own.
- The 6-digit code goes to the buyer in the order's language, works for 10 minutes and 5 attempts,
  and replaces the card's earlier code. A card accepts 5 starts an hour and 10 a day, and none while a refund is in progress.
- Approval is automatic and is one step under the order's row lock: the balance at that moment is
  added to `external_amount`, and waiting date requests are cancelled. An amount held for a panel
  refund in progress is not part of the balance.
- From then on the card is never refunded: neither the policy refund nor a panel refund. A confirmed
  stay cancelled later returns its amount to the balance, which can be redeemed again.

## 4c. One-to-one inquiries

A signed-in member writes to the team in "My account", optionally naming one of their own paid
cards, and reads the answer there. It is how a refund is asked for. Nothing is emailed in either
direction, and it works whether or not Stripe is set. Separate from the public inquiry form
(section 4).

| Route                         | Does                                                       |
| ----------------------------- | ---------------------------------------------------------- |
| `GET /api/member-inquiries/`  | The member's latest 50 inquiries, and their cards          |
| `POST /api/member-inquiries/` | Stores a message (2,000 characters), 10 an hour per member |

- A card that is not the member's own is refused.
- The team answers in the panel (5,000 characters) and can correct an answer. A form loaded before
  another answer was saved is refused.
- The panel links to the card's refund page with the inquiry's Dubai date as the request date; the
  refund rules are checked there as for any date.

## 4d. Room bookings

The two homes at `/stay/` are booked by date and paid at once (D-038). Their ids are in
`domain/booking.ts`; texts and photos are on the website. Dates are Dubai calendar dates, prices are
AED in fils (stay cards are USD), and the check-out day is not a night. The guest pays in AED or USD
(D-039); a booking's `amount` and `refunded` are in its `currency`.

| Route                          | Does                                                         |
| ------------------------------ | ------------------------------------------------------------ |
| `GET /api/bookings/rooms/`     | Each free night's price, 365 days ahead                      |
| `POST /api/bookings/checkout/` | Member agrees to the terms: dates held, then Stripe Checkout |
| `POST /api/bookings/confirm/`  | On return from payment, asks Stripe about the booking        |
| `GET /api/bookings/mine/`      | The member's paid bookings                                   |

- A night's price is the special price for that date, otherwise the room's yearly figure / 365 x its
  multiplier, rounded to whole dirhams. The server refuses a total that differs from the one the
  guest saw.
- Checking and writing happen while the room's row is locked, so two guests cannot get one night.
  An unpaid booking keeps its dates for 36 minutes; the payment page expires after 31. Trying again
  closes the guest's earlier payment page and frees its dates.
- Stripe messages arrive at the same webhook as the cards'; a booking's carry `kind: booking`.
- A payment for dates since taken or blocked is stored as a conflict: it holds no dates and the team
  refunds it.
- The guest and the team are emailed about a payment.
- In the panel, `/rooms` sets prices, closes rooms and blocks dates; `/bookings` lists bookings,
  cancels them (frees the dates) and refunds them (a separate step). A refund that Stripe later
  reports as failed stays recorded; settle it in Stripe's dashboard.

## 5. Team panel

| Screen                  | Does                                                                       |
| ----------------------- | -------------------------------------------------------------------------- |
| `/login`                | Email and password sign-in                                                 |
| `/`                     | Inquiries, newest first, 50 per page, filter by status; edit; email sender |
| `/member-inquiries`     | Members' one-to-one inquiries; filter waiting ones, answer, open refund    |
| `/products`             | Create, edit and delete card products, show or hide them on the site       |
| `/vouchers`             | Sold cards, search by serial; decide requests, deduct, email the buyer     |
| `/vouchers/[id]/refund` | Policy refund, or an exception refund of any unused amount                 |
| `/rooms`                | Nightly prices, special prices, blocked dates, open or close a room        |
| `/bookings`             | Room bookings; cancel and refund                                           |
| `/users`                | Add teammates, reset their passwords, disable and enable them              |
| `/account`              | Change your own password                                                   |

Every operation goes through `apps/admin/src/server/panel.ts`, which checks the session and the
input itself. The panel's text is Korean.

The navigation shows how many inquiries are `New`, how many one-to-one inquiries are unanswered and
how many date requests are waiting; the
numbers update when a page is opened, not by themselves.

Emails written in the panel are plain text between a greeting and the company signature in the
recipient's language. The address comes from the stored inquiry or order, never from the browser.
Replies go to `MAIL_REPLY_TO`, otherwise hello@dunepr.com. Each email is listed next to its item with
sender, time and whether the provider accepted it.

Accounts have a role, `admin` or `member`. Only `admin` can use the panel; `member` is a visitor who
signed up on the website.

## 6. Data model

| Table                 | Columns                                                                                                                                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inquiries`           | `id`, `received_at`, `name`, `email`, `type`, `phone`, `message`, `locale`, `consent_at`, `page`, `referrer`, `utm`, `status`, `owner`, `last_contact_at`, `reminder_sent_at` (unused)                                             |
| `users`               | `id`, `email` (unique, lower case), `name`, `role`, `password_hash` (nullable), `disabled_at`, `email_verified_at`, `created_at`                                                                                                   |
| `sessions`            | `token_hash`, `user_id`, `expires_at`                                                                                                                                                                                              |
| `email_tokens`        | `token_hash`, `user_id`, `purpose`, `expires_at`                                                                                                                                                                                   |
| `google_identities`   | `subject`, `user_id`                                                                                                                                                                                                               |
| `voucher_products`    | `id`, `value` (US cents), `valid_months`, `texts`, `published`, `created_at`, `updated_at`, `deleted_at`                                                                                                                           |
| `voucher_orders`      | `id`, `user_id`, `product_id`, copy of the product, `locale`, `created_at`, Stripe ids, `paid_at`, `serial`, `valid_until`, `refunded`, `external_amount`, refund hold, `disputed_at`, `policy_refunded_at`, `policy_requested_on` |
| `voucher_stays`       | `id`, `order_id`, `check_in`, `nights`, `status`, `amount`, `note`, `created_at`, `decided_at`                                                                                                                                     |
| `voucher_redemptions` | `id`, `order_id`, `partner`, `code_hash`, `attempts`, `amount`, `created_at`, `expires_at`, `reference`, `approved_at`                                                                                                             |
| `rooms`               | `id`, `annual_rent` (fils), `multiplier` (hundredths), `open`                                                                                                                                                                      |
| `room_dates`          | `room_id`, `night`, `price`, `blocked`                                                                                                                                                                                             |
| `bookings`            | `id`, `room_id`, `user_id`, `check_in`, `check_out`, `nightly`, `amount`, `locale`, `note`, `created_at`, `hold_until`, Stripe ids, `paid_at`, `cancelled_at`, `conflict_at`, `disputed_at`, `refunded`                            |
| `partners`            | `id`, `name` (unique in any case, never changed), `contact_email`, `note`, `status` (`active`/`suspended`), `key_hash` (unique), `key_hint`, `created_at`, `key_issued_at`, `last_used_at`, `suspended_at`                         |
| `sent_emails`         | `id`, `inquiry_id` or `order_id`, `subject`, `message`, `sent_by`, `sent_at`, `failed` (deleted with its inquiry or order)                                                                                                         |
| `member_inquiries`    | `id`, `user_id` (deleted with the account), `order_id` (optional), `message`, `created_at`, `answer`, `answered_at`, `answered_by`                                                                                                 |
| `schema_migrations`   | `version`, `applied_at`                                                                                                                                                                                                            |

Both apps apply pending migrations on first use, under a database lock. Add a new entry in
`packages/core/src/adapters/schema.ts` for every change; never edit a released one. A migration
must keep the previous code working, because the two services do not switch at the same moment.

## 7. Constraints

- Rate limits are held in memory: one instance per service.
- The `users` table allows accounts without a password so that Google sign-in can be added.
