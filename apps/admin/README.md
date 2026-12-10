# Dune Prime — Admin

Team panel: sign in with email and password, see inquiries, change status and owner, create
stay-card products, confirm guests' date requests and deduct their cost, search cards by serial, email guests and inquiry senders, refund
vouchers, manage teammates. A Next.js server app that uses the database through
[`packages/core`](../../packages/core/README.md).

```bash
# at the repository root, after `npm install`
npm run dev:admin  # http://localhost:3001
```

Without `DATABASE_URL`, accounts are kept in memory and no inquiries are shown; set `ADMIN_EMAIL`
and `ADMIN_PASSWORD` in `.env.local` to sign in. To see inquiries sent from the local website,
give both apps the same `DATABASE_URL`.

## Rooms and bookings

- **Room prices** (`/rooms`): the yearly figure in AED and the multiplier that give the nightly price
  (empty figure: not bookable), an open/closed switch, and a month calendar to set special prices or block dates. Stays arranged by stay card or
  on other booking sites must be blocked here, or they can be booked twice.
- **Room bookings** (`/bookings`): coming and past or cancelled, with amounts in the currency the
  guest paid in (AED or USD). A booking paid after its dates were
  taken is marked for refund and counted in the navigation. On `/bookings/<id>` the team cancels
  (no money moves; optional email to the guest, not recorded in the sent-email history). Refunds are
  on `/bookings/<id>/refund` (`STRIPE_REFUND_KEY`, up to the amount not yet refunded; the
  cancellation policy is shown, not enforced).

## Email and refunds

Variables are listed in [`.env.example`](.env.example); both groups are optional.

- **Email** (`RESEND_API_KEY` or `SMTP_*`, `MAIL_FROM`, `MAIL_REPLY_TO`): confirming, declining,
  cancelling or recording a stay emails the guest in the order's language, and the team can write to
  an inquiry sender or a card buyer. Replies go to `MAIL_REPLY_TO`, otherwise hello@dunepr.com.
  Each attempt is recorded with sender and time. A failed email never undoes a decision.
- **Partners** (`/partners`, admin only): list, add a company, edit contact and note, replace its key, suspend or reactivate, and see its latest approved redemptions. A new key is shown once, in the form that made it (never in an address, a log or the list); replacing a key stops the old one within seconds. See D-037.
- **Refunds** (`STRIPE_REFUND_KEY`): full or partial, up to the unused balance, after a confirmation step. A card used on a partner
  platform gets no refund of any kind. Without the key the
  panel points to Stripe's dashboard.

## Accounts

- The email address is the login id. Passwords are hashed with scrypt; sessions last 12 hours,
  live in an HTTP-only cookie, and only a hash of each token is stored.
- Sign-in is limited in 15 minutes to 10 attempts for one account from one address, 30 per address
  and 100 per account.
- The first admin comes from `ADMIN_EMAIL` / `ADMIN_PASSWORD`; further teammates are added in the
  panel. There is no self-service password reset: another admin sets a new password.
- Google sign-in is not built yet. Accounts are keyed by email and may have no password, so it can
  be added in `AuthService` without changing existing accounts.

Every operation goes through `src/server/panel.ts`, which checks the session itself because server
actions are public endpoints.
