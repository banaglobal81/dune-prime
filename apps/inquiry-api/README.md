# Dune Prime — Inquiry API

Receives inquiries from the website form and runs the Phase 1 pipeline from the
Developer Handoff v4.4 (pages 5–6):

1. Validate the data again on the server, check Cloudflare Turnstile, rate-limit per IP
2. Store the inquiry in PostgreSQL (status `New`, owner by type)
3. Send the visitor an auto-reply in their language (EN/KO/TH/ZH/JA)
4. Alert the owner and the team by email and WhatsApp
5. Hourly job: re-alert inquiries still `New` after 24 hours (once per inquiry)

The inquiry is stored before any email is sent, so a failed email never loses an inquiry.
The database is required in production; start-up fails without it. Every other integration is
optional: until its variables are set, the API logs instead of sending, and `/health` shows
which integrations are live.

## Endpoints

| Method | Path         | Response                                                                                |
| ------ | ------------ | --------------------------------------------------------------------------------------- |
| GET    | `/health`    | `200 { ok, integrations: { storage, email, whatsapp, spam } }`                          |
| POST   | `/inquiries` | `201 { ok, id }`                                                                        |
|        |              | `400 { ok:false, error:"invalid", fields:["email", …] }`                                |
|        |              | `403` spam · `413` too large · `415` not JSON · `429` rate limited · `503` storage down |

Request body: see `src/domain/inquiry.ts` (matches `InquiryPayload` in the website).

Sign-in and admin routes (`/auth/*`, `/admin/*`) are listed in `src/http/admin.ts` and used by
[`apps/admin`](../admin/README.md). The email address is the login id; passwords are hashed with
scrypt, sessions last 12 hours and only a hash of each token is stored. Sign-in is limited in 15 minutes to 10
attempts for one account from one address, 30 per address and 100 per account. The panel reports
its visitor's address with `PANEL_SECRET`.

## Commands

```bash
# in apps/inquiry-api (run `npm install` once at the repository root)
npm run dev        # http://localhost:4000, reloads on change
npm test           # unit + HTTP tests; database tests need TEST_DATABASE_URL (a disposable one)
npm run typecheck
npm run build      # compile to dist/
npm start          # run dist/server.js
npm run remind     # run the 24-hour reminder once
```

## Code map

| Folder             | Contents                                                                      |
| ------------------ | ----------------------------------------------------------------------------- |
| `src/domain/`      | Inquiry schema and types, email texts                                         |
| `src/services/`    | `InquiryService` (pipeline), `TeamNotifier`, `ReminderService`                |
| `src/adapters/`    | PostgreSQL, Resend/SMTP, WhatsApp Cloud, Turnstile, plus logging fallbacks    |
| `src/ports.ts`     | Interfaces the services depend on (swap an adapter without touching services) |
| `src/http/`        | Hono app: CORS, body limit, security headers, rate limit, routes              |
| `src/container.ts` | Picks adapters from configuration                                             |
| `src/config.ts`    | Environment variables, validated at start-up                                  |
| `src/jobs/`        | Scheduled reminder job                                                        |

## Database

PostgreSQL, table `inquiries`. The service creates and updates the tables when it starts
(`src/adapters/schema.ts`; add a new entry for every change, never edit a released one).

The team moves **status** along `New → Contacted → Meeting → NDA → Materials → Agreement` and
sets **owner** in the admin panel. With SQL:

```sql
SELECT received_at, name, email, type, status, owner, id FROM inquiries ORDER BY received_at DESC;
UPDATE inquiries SET status = 'Contacted' WHERE id = '…';
```

An inquiry left at `New` is reminded once after 24 hours. The privacy policy promises deletion
24 months after the last contact; nothing does this automatically yet.

## Deploy on Railway

Add a PostgreSQL database to the Railway project, then set
`DATABASE_URL=${{Postgres.DATABASE_URL}}` on both `api` and `reminder` (`Postgres` is the database
service's name). Do this before deploying.

The `api` and `reminder` services build from the repository root with `-w apps/inquiry-api`; the reminder
runs hourly and exits. Their settings are listed in the root
[README](../../README.md#deployment-railway) and managed in the Railway dashboard, as is the
website's `NEXT_PUBLIC_FORM_ENDPOINT`.

Set the integration secrets from `.env.example` on the **api** service (dashboard → api →
Variables). The reminder service references the api's values (`${{api.NAME}}`), so set them once.
Both services also set `NODE_ENV=production` and `MAIL_FROM`, and the api sets `ALLOWED_ORIGINS`.

## Notes

- The rate limiter is in memory: correct for one API instance. Use a shared store if you scale out.
- Auto-replies go to the address the visitor typed. Turnstile + rate limiting stop this being
  abused to send mail to strangers; keep Turnstile on in production.
- WhatsApp business-initiated messages require an approved template (see `.env.example`).
