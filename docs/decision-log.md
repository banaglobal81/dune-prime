# Decision log

Settled decisions only. Newest last. "Owner" means the project owner.

## D-001: Site domain (2026-11-16)

The site is `dunepr.com`, without `www`. Source: commit `aa3dd14`.

## D-002: Railway settings live in the dashboard (2026-12-07, owner)

No Railway configuration files in the repository. The settings in use are recorded in
[hosting-runbook.md](hosting-runbook.md).

## D-003: Accounts (2026-12-07, owner)

GitHub and Railway work uses the `banaglobal81` account.

## D-004: Languages (2026-12-07, owner)

Five languages (English, Korean, Thai, Chinese, Japanese), following the `bana-box` setup while
keeping one URL per language. Non-English pages share one `[locale]` route.

## D-005: PostgreSQL stores inquiries (2026-12-07, owner)

Google Sheets is no longer used.

## D-006: Sign-in (2026-12-07, owner)

The login id is the email address. Both the team and site visitors will sign in: the team panel
first, visitor accounts later. Google sign-in is to be added later.

## D-007: No separate API service (2026-12-07, owner)

The Next.js apps receive inquiries and use the database directly.

## D-008: Monorepo layout (2026-12-07, owner)

Two apps, `apps/user` and `apps/admin`, and shared code in `packages/`.

## D-009: Production services (2026-12-07, owner)

Railway keeps two app services and the database: `website`, `admin`, `Postgres`.

## D-010: No team notifications (2026-12-07, owner)

New inquiries only need to appear in the admin panel; nothing is emailed to the team. This removes
the team alert, the WhatsApp alert and the 24-hour reminder of the Developer Handoff v4.4. The
confirmation email to the visitor remains.

## D-011: Visitor accounts (2026-12-08, owner)

The website has sign-up and log-in with email and password, linked from the header. This starts the
visitor accounts of D-006. Google sign-in is still to come.

## D-012: One check command, one verification pass (2026-12-08, owner)

To save tokens and time, following bana box: `npm run check` replaces the four separate commands,
and a batch is written, verified and fixed once each. Test sharding and changed-only test runs are
not adopted: the whole check takes seconds.

## D-012: Email provider (2026-12-08, owner)

Automatic emails are sent through Resend. The Hostinger mailbox still receives mail.

## D-013: Email confirmation and password reset (2026-12-08, owner)

Visitors confirm their email address before they can sign in, and can reset a forgotten password by
email.

## D-014: Google sign-in (2026-12-08, owner)

Built following vel-seed (its D-129).

## D-015: Images on a CDN (2026-12-08, owner)

Images are stored in the R2 bucket `dune-prime` and served from `cdn.dunepr.com`.
The photos were then removed from the repository: the bucket holds the originals.

## D-016: Stay vouchers (2026-12-08, owner)

The website sells prepaid nights, paid by card through Stripe. One use of a voucher is one night.
Guests request dates and the team confirms them in the panel; there is no booking calendar and no
sync with Airbnb or Trip.com. Prices are in AED. Validity and refund terms are entered per product.

## D-017: The owner does no work (2026-12-08, owner)

Claude and the agents carry out all work. The owner gives instructions and, where `CLAUDE.md` or an
agent file requires it, approvals. The rule is in `CLAUDE.md`.

## D-018: Document scope (2026-12-08, owner)

The second absolute rule in `CLAUDE.md` limits what documents and proposals cover.

## D-019: Restricted Stripe key (2026-12-08)

The live site uses a restricted key with Checkout Sessions: Write only, because the code only
creates and reads checkout sessions. A new Stripe call in the code needs its permission added.

## D-020: Terms of sale versions (2026-12-08)

Orders copy the product terms but not the `/terms/` page. The version in force at a purchase is
found from the order time and the repository history; keep the "Last updated" date current.

## D-021: Terms of sale approved (2026-12-08, owner)

The owner approved the voucher terms of sale at `/terms/`.

## D-022: No messaging apps; handle everything in the panel (2026-12-08, owner)

The site offers no social or messaging channel: visitors use the inquiry form or
`hello@dunepr.com`. The team handles inquiries, date requests, guest email and refunds in the admin
panel. Guests are now emailed about date decisions; the team is still not emailed (D-010).

## D-023: Stripe accepts prepaid stays (2026-12-08, owner)

The owner reports that Stripe answered that prepaid stay vouchers are supported.

## D-024: Panel check (2026-12-08)

Nobody is emailed about new requests (D-010), so the team opens the admin panel at least once a day.

## D-025: Vouchers are balance cards (2026-12-08, owner)

Vouchers are sold as online cards worth USD 500, 1,000, 5,000 or 10,000, each with a serial number.
The team deducts an amount for each confirmed stay and the card keeps the balance. This replaces the
nights and AED prices of D-016. Stripe acceptance (D-023) must be confirmed for stored-value cards
before selling.

## D-026: Stay card wording approved (2026-12-08, owner)

The owner approved the stay card terms of sale and privacy wording.

## D-027: Stay card conditions (2026-12-08, owner)

Cards are valid for 12 months from payment. Full refund within 14 days of purchase if nothing has
been deducted; otherwise no refund. The four cards are registered in the panel, not on sale.

## D-028: Product delete and visibility (2026-12-08, owner)

The panel registers and deletes card products, and the site shows every published product, also while
online purchase is closed. Any whole-dollar value from USD 100 to 100,000 may be registered, which
replaces the fixed values of D-025. Once Stripe is set, every published product can be bought.

## D-029: No top-ups (2026-12-08, owner)

Stay cards are never recharged. Each purchase issues a new card with its own unique serial number.
The owner reports that Stripe answered that selling stay vouchers is possible.

## D-030: Card sales open (2026-12-08, owner)

Stripe keys are set on Railway: the checkout key and signing secret on `website`, the refund key on
`admin`. Every card shown on the site can be bought. To close sales, remove the two `website`
variables and redeploy (removing them alone does not redeploy).

## D-031: Refund fee and purchase limits (2026-12-08, owner)

Within 14 days, an unused card is refunded less a 5% fee and cancelled, once per account. An account
buys at most two cards a day. This replaces the full refund of D-027. Sales are closed until these are
live.
The 14 days count to the day the buyer asks, by email, not the day the team refunds.

## D-032: Sales reopened (2026-12-08, owner)

The D-031 rules are live, the four cards carry the new terms, and sales are open again.

## D-033: One-to-one inquiries (2026-12-08, owner)

Members ask for refunds, and anything else, through a one-to-one inquiry in My account. The team reads
and answers it in the panel; no email is sent for it. This replaces asking by email in D-031.

## D-034: Agent admin account (2026-12-08, owner)

Agents have their own admin account in the team panel, with its credentials in the git-ignored
`apps/admin/.env`, and use it from now on. Approval rules for production writes and money are unchanged.
They sign in by script, for reading and for screen work (`scripts/agent-browser.mjs`, read-only
unless `--write`, never sending from a refund page).

## D-035: Inquiry retention (2026-12-08, agents)

The website server deletes form inquiries, with the emails sent for them, 24 months after the last
contact: receipt, a save in the panel or an email from the panel. `Agreement` counts as the privacy
policy's partner exception. The period is counted for each inquiry, not for each person. One-to-one inquiries stay with their account.

## D-036: Stay cards on partner platforms (2026-12-08, owner)

A partner platform can use a stay card through the partner API (`partner-api.md`). It takes the whole
remaining balance, the buyer confirms with an emailed 6-digit code, the system approves
automatically, and a card used this way can never be refunded.

## D-037: Partner registry (2026-12-09, owner)

Partner platforms are companies the owner has vetted before a key is issued. The team keeps them in
a registry in the admin panel (table `partners`) instead of `PARTNER_API_KEYS`, which is removed.
Not multi-tenancy: partners have no logins or data of their own and only call the API.

- A partner has a name (letters, digits, spaces, dots, dashes; unique in any case; never changed,
  because redemptions store it), a contact email, an internal note, and a status `active` or `suspended`.
- The server makes the key (`dpk_` and 32 random bytes). It is shown once, when the partner is
  created or the key replaced, and only its SHA-256 hash and last 4 characters are stored. Replacing
  the key ends the old one.
- Suspending makes the partner API answer 401, also to a code already sent. Redemptions already
  approved stay. The website caches a key lookup for 5 seconds, so a change in the panel reaches it
  within that time.
- No partner was live, so no environment keys are migrated.

## D-038: Room bookings paid by card (2026-12-10, owner; details by default)

The owner asked for the two operated homes to be shown on the site and booked by picking dates in a
calendar and paying, with the nightly price set in the panel. The homes and photos are the two
listings on velseed.com: Elite Business Bay Residence 706 and Capital Bay Tower B 603. Plot, Makani
and DEWA numbers are not published here.

Defaults chosen, open to change:

- Signed-in members pay in full on Stripe Checkout, in UAE dirhams (owner, same day; the Stripe
  account is a UAE one with AED as its default currency). The booking page and the payment page also
  show the dollar figure at the fixed rate of 3.6725; Stripe's local currency choice is off for
  bookings. Stay cards stay in US dollars; their
  balance cannot pay a booking.
- Price per night (owner's rule): yearly figure / 365 x a multiplier of 2.3 to 2.6, rounded to whole
  dirhams. Both rooms start at AED 48,000 and 2.45 (the middle; AED 322 a night), changeable per room
  in the panel, as are special prices for chosen dates, closing a room and blocking dates.
- Check-in from tomorrow, up to 30 nights, within 365 days.
- A cancellation asked for at least 7 days before check-in is refunded in full, a later one not at
  all; our own cancellation is refunded in full. The team cancels and refunds in the panel. Terms
  wording is for the owner's review.
- Dates are held while the payment page is open (36 minutes). A payment that arrives after its dates
  went to someone else is marked for refund.
- The team is emailed about each paid booking (unlike inquiries, D-010), because a guest is coming.
- No calendar sync with other booking sites and no link to stay card date requests: the team blocks
  those dates by hand.

## D-039: Guests choose AED or USD for a room booking (2026-12-10, owner; details by default)

Replaces the payment currency of D-038. The booking page offers "Pay in AED" (preselected) or USD.

- Room prices, special prices and the panel calendar stay in dirhams. A dollar payment is the total
  in dirhams / 3.6725, rounded to the cent.
- The booking keeps its currency. The amount paid, refunds, emails, the member's list and the panel
  are in that currency, so a refund returns what was paid.
- Stripe's local currency choice stays off. A dollar payment settles into the dirham account with
  Stripe's conversion fee, as stay card sales already do.
- The changed booking terms are for the owner's review.
