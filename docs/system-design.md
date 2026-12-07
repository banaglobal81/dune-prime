# System design

Status: describes the code as of 8 December 2026. Owner: backend.

## 1. What the system does

The public website of Dune Prime Holiday Homes (Dubai) in five languages, an inquiry form, visitor
accounts, and a team panel where inquiries are handled.

## 2. Parts

```
visitor ──▶ Cloudflare ──▶ website (apps/user) ──┐
                                                  ├──▶ PostgreSQL
team ───────────────────▶ admin   (apps/admin) ──┘
                          both import packages/core
website ──▶ email provider (confirmation and account emails)
website ──▶ Cloudflare Turnstile (spam check)
```

| Part            | Technology                | Responsibility                                     |
| --------------- | ------------------------- | -------------------------------------------------- |
| `apps/user`     | Next.js 16, React 19      | Pre-rendered pages, inquiry and account routes     |
| `apps/admin`    | Next.js 16, server render | Sign-in, inquiries, teammates                      |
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

## 5. Team panel

| Screen     | Does                                                                          |
| ---------- | ----------------------------------------------------------------------------- |
| `/login`   | Email and password sign-in                                                    |
| `/`        | Inquiries, newest first, 50 per page, filter by status; edit status and owner |
| `/users`   | Add teammates, reset their passwords, disable and enable them                 |
| `/account` | Change your own password                                                      |

Every operation goes through `apps/admin/src/server/panel.ts`, which checks the session and the
input itself. The panel's text is Korean.

Accounts have a role, `admin` or `member`. Only `admin` can use the panel; `member` is a visitor who
signed up on the website.

## 6. Data model

| Table               | Columns                                                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inquiries`         | `id`, `received_at`, `name`, `email`, `type`, `phone`, `message`, `locale`, `consent_at`, `page`, `referrer`, `utm`, `status`, `owner`, `reminder_sent_at` (unused) |
| `users`             | `id`, `email` (unique, lower case), `name`, `role`, `password_hash` (nullable), `disabled_at`, `email_verified_at`, `created_at`                                    |
| `sessions`          | `token_hash`, `user_id`, `expires_at`                                                                                                                               |
| `email_tokens`      | `token_hash`, `user_id`, `purpose`, `expires_at`                                                                                                                    |
| `google_identities` | `subject`, `user_id`                                                                                                                                                |
| `schema_migrations` | `version`, `applied_at`                                                                                                                                             |

Both apps apply pending migrations on first use, under a database lock. Add a new entry in
`packages/core/src/adapters/schema.ts` for every change; never edit a released one. A migration
must keep the previous code working, because the two services do not switch at the same moment.

## 7. Constraints

- Rate limits are held in memory: one instance per service.
- The `users` table allows accounts without a password so that Google sign-in can be added.
