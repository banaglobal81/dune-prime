# Dune Prime Holiday Homes — website

Next.js app, deployed on Railway, rebuilt from the v4.4 design reference
(`20261116_Dune Prime 웹사이트_v4.4`) following the Developer Handoff v4.4.

- English at `/`, Korean at `/ko/`, Thai at `/th/`, Chinese at `/zh/`, Japanese at `/ja/` (linked with hreflang)
- Pages: Home, Story, Privacy, Portfolio (switched off), and Log in, Sign up, My account
- Every public page is pre-rendered to HTML at build time, so all copy is readable by search engines
- The same server receives the inquiry form; the team panel is [`apps/admin`](../admin/README.md)

## Commands (in `apps/user`)

```bash
npm run dev        # http://localhost:3000 (generates images first)
npm run build      # production build (generates images first)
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
| Photos (source files)                                        | `assets/photos/` + registry in `src/content/photos.ts`                                                     |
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

## Stay vouchers

`/vouchers/` lists the products made in the admin panel; "My account" holds a member's vouchers and
date requests. Payment is Stripe Checkout. The menu link appears when the build has
`STRIPE_SECRET_KEY`. Locally, use test keys and forward events with
`stripe listen --forward-to localhost:3000/api/stripe/webhook/`. Flow and rules:
[system design](../../docs/system-design.md), section 4b.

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

`npm run images` (runs automatically before dev/build) converts `assets/photos/*.jpg` into
responsive WebP files in `public/images/` and share images in `public/og/`. Both folders are
generated and not committed. To add a photo: put the JPG in `assets/photos/` and register it
in `src/content/photos.ts` with its pixel size.

With `NEXT_PUBLIC_CDN_URL` set at build time, images are loaded from that origin (an R2 bucket)
instead of the site. After adding or changing an image, run `npm run images:upload` before the
change is deployed; the `R2_*` values it needs are listed in `.env.example`. Files are cached for
30 days, so give a replaced photo a new name.
