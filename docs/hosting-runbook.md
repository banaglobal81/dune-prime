# Hosting runbook

Owner: devops. Railway project `dune-prime`, environment `production` (the only one).
A push to `main` deploys production. Accounts and CLI use: [CLAUDE.md](../CLAUDE.md).

## 1. Services

| Setting        | `website`                    | `admin`                       |
| -------------- | ---------------------------- | ----------------------------- |
| Root directory | repository root              | repository root               |
| Build command  | `npm run build -w apps/user` | `npm run build -w apps/admin` |
| Start command  | `npm start -w apps/user`     | `npm start -w apps/admin`     |
| Health check   | `/health/`                   | `/health`                     |
| Watch paths    | `/apps/user/**`              | `/apps/admin/**`              |
| Region         | Singapore, one instance      | Singapore, one instance       |

Both also watch `/packages/**`, `/package.json` and `/package-lock.json`. The third service is the
`Postgres` database, reachable by the apps over the private network.

Domains: `dunepr.com` on `website`, `admin.dunepr.com` on `admin` (target port 8080). DNS is on
Cloudflare with SSL mode Full:

- Each of the two has a proxied `CNAME` and a `_railway-verify` `TXT` record, with the values
  Railway shows for that domain.
- `www` is a proxied `CNAME` to `dunepr.com`; a redirect rule sends it there with a 301.
- Mail is Hostinger email: two `MX`, SPF and DMARC `TXT` and three DKIM `CNAME` records (DNS only),
  with the values hPanel shows under the domain's email settings.

## 2. Variables

Names and meanings are in `apps/user/.env.example` and `apps/admin/.env.example`. Set in
production:

| Service   | Variables                                                                                                                                                                                                      |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `website` | `DATABASE_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `MAIL_FROM`, `MAIL_REPLY_TO`, `RESEND_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `INQUIRY_OWNERS` |
| `admin`   | `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`                                                                                                                                                                |

- Google OAuth client: type Web application, authorised redirect URI
  `https://dunepr.com/api/auth/google/callback/`. Consent screen: External, published, privacy link
  `https://dunepr.com/privacy/`.
- Account emails link to `NEXT_PUBLIC_SITE_URL`.
- Email is sent through Resend, with a sending-only key; the domain's Resend DNS records are on
  Cloudflare. `SMTP_*` values, if still set, are used only when `RESEND_API_KEY` is removed.
- Images: the R2 bucket `dune-prime` with the custom domain `cdn.dunepr.com`. The build needs no
  photos; `NEXT_PUBLIC_CDN_URL` is set on `website` and defaults to the same address.
- Partner API, on `website`: `PARTNER_API_KEYS` as `name:key` pairs separated by commas, keys of 32
  characters or more. The buyer and the panel see the name. Unset, every partner request is refused.
- Stripe, on `website`: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (section 2a).
- On `admin`, for email from the panel: `RESEND_API_KEY` and `MAIL_FROM`, as on `website`.
- On `admin`, for refunds from the panel: `STRIPE_REFUND_KEY`, a separate restricted key with
  Charges and Refunds: Write only. Without it, refunds are made in Stripe's dashboard.
- `DATABASE_URL` is the reference `${{Postgres.DATABASE_URL}}`.
- `NEXT_PUBLIC_*` are fixed at build time: redeploy after changing one.
- Do not set `NODE_ENV`: build tools would not be installed.
- Never print variable values; show names only.

## 2a. Stripe

1. In the Stripe dashboard add a webhook endpoint `https://dunepr.com/api/stripe/webhook/`. The
   trailing slash matters: without it the site answers 308 and Stripe counts a failure.
2. Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`.
3. Set the key and that endpoint's signing secret on `website` and redeploy. `/health/` then
   shows `payments: stripe`. Test and live mode have different keys, endpoints and secrets.
   `STRIPE_SECRET_KEY` takes a restricted live key with Checkout Sessions: Write only (D-019).
4. Check that Cloudflare does not challenge Stripe's requests (deliveries show 200 in Stripe).

- Make the 14-day policy refund in the panel only: one made in Stripe's dashboard does not close
  the card.
- A paid order with no voucher: resend the event from Stripe's endpoint page.
- A refund that Stripe later reports as failed stays recorded as refunded. In the panel, open the
  voucher's refund page and set the record to Stripe's figure (no money moves). This needs
  `STRIPE_REFUND_KEY` on `admin`.

## 3. Deploy

1. Run the checks in [local-dev.md](local-dev.md#4-checks).
2. Commit and push to `main` (only when the owner asks).
3. Wait until the affected services show `SUCCESS` for the pushed commit.
4. Verify:
   - `https://dunepr.com/` and `/ko/`, `/th/`, `/zh/`, `/ja/` return 200.
   - `https://dunepr.com/health/` shows `storage: postgres`, `email: resend`, `spam: turnstile`.
   - The admin `/health` shows `storage: postgres`, and sign-in works
     (`node --env-file=apps/admin/.env scripts/agent-panel.mjs /account` prints HTTP 200).

Do not submit test inquiries to production without telling the owner: they are stored and send a
confirmation email.

A failed deployment leaves the previous one running. The reason of a failed start is in the
service log (`Server start-up failed: …`).

## 3a. Daily check

Status: designed, not yet scheduled.

A cloud scheduled task, daily at 09:00 `Asia/Bangkok`, with no connectors and no secrets. It only
sends `GET` requests:

- `https://dunepr.com/`, `/ko/`, `/th/`, `/zh/`, `/ja/` return 200.
- `https://dunepr.com/health/` shows `storage: postgres`, `email: resend`, `spam: turnstile`,
  `payments: stripe` (expected while card sales are open).
- `https://admin.dunepr.com/health` shows `storage: postgres`.

It retries a failed request once, then reports `OK` or `FAIL` with the address and the answer. It
changes nothing. It sends no alert: devops reads the recent runs at the start of operations work and
reports failures. Inquiries are not covered: the cloud task gets no credentials. Agents read them from this computer
with `scripts/agent-panel.mjs`.

## 4. Changing settings

In the dashboard. From the CLI, pass a JSON patch keyed by service id:
`railway environment edit -m "message" --json < patch.json` (the `-s` flags do nothing in
non-interactive use). A settings change redeploys, so apply it together with the code that needs it.

## 5. Rollback

Redeploy an earlier deployment from the dashboard. Commits before `8694802` use another folder
layout and a separate API service, so they cannot be rolled back to without restoring both.
Migrations are not reversed.

## 6. Recovery

- **A teammate lost their password:** another admin sets a new one under "팀원".
- **The agent account cannot sign in** (D-034): another admin sets a new password under "팀원" and it
  replaces `AGENT_ADMIN_PASSWORD` in `apps/admin/.env`. If the account or the file is lost, create
  it again: generate a random password into that file without printing it, and store only its hash
  (`packages/core/src/services/password.ts`) in `users` with role `admin` (a production write,
  owner's approval).
- **No admin can sign in:** remove the admin rows from `users` (a production write, owner's
  approval), set `ADMIN_EMAIL` and `ADMIN_PASSWORD` on `admin`, and redeploy it. This also removes
  the agent account, so create it again.
- **Database restore:** use the backups of the `Postgres` service in the Railway dashboard
  (Backups tab). A restore replaces the live data, so it needs the owner's approval. Schedules, on
  since 2026-12-08: daily (kept 6 days), weekly (27 days), monthly (89 days).
- **Restore test:** run `pg_dump --no-owner --no-privileges` in the service over `railway ssh`, load
  it into a throwaway local database, compare the tables, then delete the dump (it holds personal
  data). Passed on 2026-12-08. Restoring a Railway backup itself has not been tried.

## 7. Deleting a visitor account

For a deletion request (privacy policy), confirm it comes from the account's own address, then run
in the `Postgres` service, with the address in lower case:

```sql
DELETE FROM users WHERE email = 'visitor@example.com' AND role = 'member';
```

Their sessions and one-to-one inquiries, with the answers, are deleted with it.

An account with a voucher order cannot be deleted this way. Unpaid orders (`paid_at IS NULL`) may be
removed first; paid ones are accounting records, so ask the owner. While such an account is kept,
delete its one-to-one inquiries:

```sql
DELETE FROM member_inquiries WHERE user_id =
  (SELECT id FROM users WHERE email = 'visitor@example.com' AND role = 'member');
```
