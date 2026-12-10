# Dune Prime Holiday Homes — website

Next.js app, deployed on Railway, rebuilt from the v4.4 design reference
(`20261116_Dune Prime 웹사이트_v4.4`) following the Developer Handoff v4.4.

- English at `/`, Korean at `/ko/`, Thai at `/th/`, Chinese at `/zh/`, Japanese at `/ja/` (linked with hreflang)
- Pages: Home, Book a stay, Story, Privacy, Terms of sale, Portfolio (switched off), and Log in, Sign up, My account
- Every public page is pre-rendered to HTML at build time, so all copy is readable by search engines
- The same server receives the inquiry form; the team panel is [`apps/admin`](../admin/README.md)

## Commands (in `apps/user`)

```bash
npm run dev        # http://localhost:3000
npm run build      # production build
npm start          # runs the build on $PORT (default 3000), as in production
npm run lint
npm run typecheck
npm test
```

Install dependencies at the repository root. Deployment settings are in the
[hosting runbook](../../docs/hosting-runbook.md). Paths below are relative to `apps/user`.

## Where things live

| What                                                         | Where                                                                                                      |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Launch settings: contact details, section switches, endpoint | `src/config/site.ts`                                                                                       |
| All copy, per language                                       | `src/lib/i18n/en.ts`, `ko.ts`, `th.ts`, `zh.ts`, `ja.ts`                                                   |
| Languages and URLs                                           | `src/lib/languages.ts`, `src/lib/i18n/routes.ts`                                                           |
| Photos                                                       | the CDN; registry in `src/content/photos.ts`                                                               |
| Homes in the carousel                                        | `src/content/homes.ts`                                                                                     |
| Inquiry pipeline (back-end boundary)                         | `src/services/inquiry/`                                                                                    |
| SEO: metadata, hreflang, JSON-LD                             | `src/lib/seo.ts`, `src/app/sitemap.ts`, `src/app/robots.ts`                                                |
| Colours, spacing, type                                       | `src/styles/globals.css` (`:root` tokens)                                                                  |
| Pages                                                        | `src/components/pages/`; routes in `src/app/(en)/` (English) and `src/app/[locale]/` (all other languages) |

## Inquiry form

The form POSTs JSON to `/api/inquiries/`, which validates it, stores it in PostgreSQL, sends the
visitor a confirmation email; the team reads inquiries in the admin panel. See [`packages/core`](../../packages/core/README.md).

Contract: `src/services/inquiry/types.ts` (`InquiryPayload`). The server stores these fields:

```json
{
  "name": "…",
  "email": "…",
  "type": "investor | owner | broker | financial_partner | other",
  "phone": "+971 501234567",
  "message": "…",
  "locale": "en",
  "consentAt": "2026-11-16T09:12:00.000Z",
  "submittedAt": "2026-11-16T09:12:30.000Z",
  "source": { "page": "/", "referrer": "…", "utm": { "source": "linkedin", "campaign": "launch" } }
}
```

With Turnstile on, the payload also carries `turnstileToken`. Any 2xx response counts as
success; anything else shows an error to the visitor. While Turnstile is off, a hidden
honeypot field drops simple bots before sending; with Turnstile on it is left out, because
browser autofill can fill a hidden field and the inquiry would be dropped unnoticed.

## Visitor accounts

Header link → `/signup/` and `/login/`, with email confirmation and password reset, handled by
`src/server/auth.ts`. To follow emailed links locally, set `NEXT_PUBLIC_SITE_URL=http://localhost:3000`
and an SMTP test server (without a mail provider, emails are only logged, without their text). See
[system design](../../docs/system-design.md), section 4a.

## Stay cards

`/vouchers/` lists the card products made in the admin panel; "My account" holds a member's cards
(serial, balance) and date requests. Payment is Stripe Checkout. Without Stripe the published cards
are still listed, with a link to the inquiry form instead of payment. Locally, use test keys and forward events with
`stripe listen --forward-to localhost:3000/api/stripe/webhook/`. Flow and rules:
[system design](../../docs/system-design.md), section 4b.

"My account" also has the one-to-one inquiry (`/api/member-inquiries/`), used to ask for a refund;
the team answers in the panel and nothing is emailed (system design, section 4c).

## Room bookings

`/stay/` shows the two homes with their photos (`stayPhotos` in `src/content/photos.ts`) and a
calendar of nightly prices from `/api/bookings/rooms/`; "My account" lists a member's bookings.
Contract: `src/lib/bookings.ts`. Without Stripe, or while a home has no free priced night, the page
links to the inquiry form instead.

## Switches and placeholders

Section switches in `src/config/site.ts` → `features`:

| Switch      | Shows                                      | Now                                                      |
| ----------- | ------------------------------------------ | -------------------------------------------------------- |
| `team`      | Team photo + intro on Story                | on (AI photo, labelled)                                  |
| `reviews`   | Guest reviews on Story                     | off (sample text only)                                   |
| `portfolio` | `/portfolio/` page + "View all homes" link | off                                                      |
| `banner`    | Notice bar above the header                | off                                                      |
| `chat`      | "Chat with us" tab in the inquiry section  | off (mount point: `src/components/inquiry/ChatSlot.tsx`) |

What is still open before launch: [go-live readiness](../../docs/go-live-readiness.md).

## Languages

The setup follows the one in `bana-box`: a language list (`src/lib/languages.ts`), one catalog per
language typed against English (`src/lib/i18n/`), and a language menu that remembers the choice in
the `duneprime_locale` cookie. Unlike `bana-box`, the public pages are pre-rendered, so each language has its own
URL, and the cookie and browser language are read in the browser: on the English URLs only, a
visitor is sent to their language (cookie, then browser preference, then English).

The pages in `src/app/[locale]/` are built once for each language in the list, so no new route
folder is needed. To add a language:

1. Add it to `LanguageCode` and `LANGUAGES` in `src/lib/languages.ts`.
2. Add `src/lib/i18n/<code>.ts` typed as `Catalog` and register it in `catalogs.ts`.
3. Add its flag in `src/components/layout/Flag.tsx`.
4. Add the code and the auto-reply text in `packages/core/src/domain/` (`inquiry.ts`, `emails.ts`).

## Images

Images are served from `cdn.dunepr.com`, an R2 bucket; the photos are not kept in the repository.
Originals are in the bucket under `originals/`. `NEXT_PUBLIC_CDN_URL` replaces the origin.

To add or replace a photo, before the change is deployed:

1. Put the JPG in `assets/photos/` (ignored by git). Files are cached for 30 days, so give a
   replaced photo a new name.
2. Run `npm run images:upload`: it makes the WebP sizes (and the share image for `hero` or `story`)
   and uploads them with the original. The `R2_*` values it needs are listed in `.env.example`.
3. Register it in `src/content/photos.ts` with its pixel size.

The logos are on the CDN too (`brand/`): put a changed one in `assets/brand/` and upload it the same
way. The browser tab icons stay in `src/app/`, where Next.js reads them.
