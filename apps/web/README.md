# Dune Prime Holiday Homes — website

Static Next.js site, deployed on Railway, rebuilt from the v4.4 design reference
(`20261116_Dune Prime 웹사이트_v4.4`) following the Developer Handoff v4.4.

- English at `/`, Korean at `/ko/`, Thai at `/th/`, Chinese at `/zh/`, Japanese at `/ja/` (linked with hreflang)
- Pages: Home, Story, Portfolio (switched off)
- Every page is pre-rendered to HTML at build time, so all copy is readable by search engines

## Commands (in `apps/web`)

```bash
npm run dev        # http://localhost:3000 (generates images first)
npm run build      # static export into out/ (generates images first)
npm start          # serves out/ on $PORT (default 3000), as in production
npm run lint
npm run typecheck
npm test
```

Install dependencies at the repository root. Deployment settings are in the
[root README](../../README.md#deployment-railway). Paths below are relative to `apps/web`.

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

## Back end: inquiry API (`apps/inquiry-api`)

The back end lives in [`apps/inquiry-api`](../inquiry-api/README.md): a small Node service (Hono + TypeScript) that
validates each inquiry, stores it in PostgreSQL, sends the visitor an auto-reply, alerts
the team by email and WhatsApp, and re-alerts after 24 hours. It deploys as its own Railway
service. See `apps/inquiry-api/README.md` and `apps/inquiry-api/.env.example`.

The form POSTs JSON to `NEXT_PUBLIC_FORM_ENDPOINT`. While it is empty the site runs in
**demo mode**: nothing is sent and the payload is logged to the browser console.

Contract: `src/services/inquiry/types.ts` (`InquiryPayload`). The API stores these fields
(see its README):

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

## Switches and placeholders

Section switches in `src/config/site.ts` → `features`:

| Switch      | Shows                                      | Now                                                      |
| ----------- | ------------------------------------------ | -------------------------------------------------------- |
| `team`      | Team photo + intro on Story                | on (AI photo, labelled)                                  |
| `reviews`   | Guest reviews on Story                     | off (sample text only)                                   |
| `portfolio` | `/portfolio/` page + "View all homes" link | off                                                      |
| `banner`    | Notice bar above the header                | off                                                      |
| `chat`      | "Chat with us" tab in the inquiry section  | off (mount point: `src/components/inquiry/ChatSlot.tsx`) |

Before launch:

- [ ] Real email and WhatsApp in `siteConfig.contact`, then `isDemo: false` (demo values are shown but not linked)
- [ ] Inquiry API deployed with the database and email configured (`apps/inquiry-api/README.md`)
- [ ] `NEXT_PUBLIC_FORM_ENDPOINT` set to the API, and Turnstile keys set on both sides
- [ ] Real photos for Unit 603, the villa and the team (AI images are labelled "Illustrative image")
- [ ] Legal review of investor wording, projections and consent text
- [ ] GA4 + cookie consent (`src/services/analytics.ts` is ready; events: `generate_lead`, `whatsapp_click`)
- [ ] Privacy policy and terms pages

## Languages

The setup follows the one in `bana-box`: a language list (`src/lib/languages.ts`), one catalog per
language typed against English (`src/lib/i18n/`), and a language menu that remembers the choice in
the `duneprime_locale` cookie. Unlike `bana-box`, this site is static, so each language has its own
URL, and the cookie and browser language are read in the browser: on the English URLs only, a
visitor is sent to their language (cookie, then browser preference, then English).

The pages in `src/app/[locale]/` are built once for each language in the list, so no new route
folder is needed. To add a language:

1. Add it to `LanguageCode` and `LANGUAGES` in `src/lib/languages.ts`.
2. Add `src/lib/i18n/<code>.ts` typed as `Catalog` and register it in `catalogs.ts`.
3. Add its flag in `src/components/layout/Flag.tsx`.
4. Add the code and the auto-reply text in `apps/inquiry-api` (`src/domain/inquiry.ts`, `emails.ts`).

## Images

`npm run images` (runs automatically before dev/build) converts `assets/photos/*.jpg` into
responsive WebP files in `public/images/` and share images in `public/og/`. Both folders are
generated and not committed. To add a photo: put the JPG in `assets/photos/` and register it
in `src/content/photos.ts` with its pixel size.
