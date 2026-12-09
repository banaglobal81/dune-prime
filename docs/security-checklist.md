# Security checklist

Owner: backend, reviewed by qa. Check the relevant rows when a change touches them. This repository
is public: record no secrets, internal addresses, account names of the panel, or open security weaknesses.

## Secrets and data

- [ ] No `.env` files, keys, tokens or visitor data in commits or logs.
- [ ] Secrets exist only in Railway variables or local `.env.local`.
- [ ] Server code and secrets stay out of client bundles (`NEXT_PUBLIC_*` is public).

## Sign-in and panel

| Control                                                  | Where                                                               |
| -------------------------------------------------------- | ------------------------------------------------------------------- |
| Passwords hashed with scrypt; 10 characters minimum      | `services/password.ts`, `domain/user.ts`                            |
| Same answer for unknown email and wrong password         | `services/AuthService.ts`                                           |
| Only a hash of each session token stored; 12-hour expiry | `services/AuthService.ts`                                           |
| Cookie is HTTP-only, secure, same-site, host-only        | `apps/admin/src/app/actions.ts`, `apps/admin/src/server/session.ts` |
| Every panel operation checks the session and the input   | `apps/admin/src/server/panel.ts`                                    |
| Attempts limited per account, address and both           | `apps/admin/src/server/panel.ts`                                    |
| Password reset or disabling ends that user's sessions    | `services/AuthService.ts`                                           |
| Nobody can disable themselves                            | `apps/admin/src/server/panel.ts`                                    |
| No framing, no indexing, no referrer                     | `apps/admin/next.config.ts`                                         |

(Paths without an app prefix are under `packages/core/src/`.)

## Visitor accounts

| Control                                                                    | Where                          |
| -------------------------------------------------------------------------- | ------------------------------ |
| Only `member` accounts sign in; sign-up cannot set a role                  | `apps/user/src/server/auth.ts` |
| Sign-up, log-in and link attempts limited; Turnstile on sign-up and forgot | `apps/user/src/server/auth.ts` |
| Emailed links single-use, expiring, stored as hashes                       | `services/AuthService.ts`      |
| Link origin from configuration, 3 emails an hour per address               | `apps/user/src/server/auth.ts` |
| Sign-up and forgot do not reveal whether an account exists                 | `apps/user/src/server/auth.ts` |
| Exact JSON content type on every POST, 8 KB limit                          | `apps/user/src/server/auth.ts` |
| Session cookie is HTTP-only, secure, same-site, host-only                  | `apps/user/src/server/auth.ts` |

## Google sign-in

| Control                                                      | Where                            |
| ------------------------------------------------------------ | -------------------------------- |
| PKCE, state and nonce; id_token signature and claims checked | `adapters/google.ts`             |
| Signed, short-lived, HTTP-only cookies                       | `apps/user/src/server/google.ts` |
| Redirects built from the configured origin only              | `apps/user/src/server/google.ts` |
| No link to an unconfirmed or team account                    | `services/AuthService.ts`        |
| Link by address only for Gmail or Workspace mailboxes        | `services/AuthService.ts`        |

## Inquiry route

| Control                                                    | Where                               |
| ---------------------------------------------------------- | ----------------------------------- |
| Rate limit, exact JSON content type, 32 KB limit           | `apps/user/src/server/inquiries.ts` |
| Every field validated and length-capped                    | `domain/inquiry.ts`                 |
| Turnstile verified on the server; a failed check rejects   | `services/InquiryService.ts`        |
| Visitor address taken only from headers the proxy controls | `security/client-ip.ts`             |

## Database

- [ ] Every value is a query parameter.
- [ ] Schema changes are new migrations.

## Maintenance

- [ ] Run `npm audit` before a release and decide about each finding.
- [ ] Refresh the Cloudflare address list in `security/cloudflare.ts` from
      <https://www.cloudflare.com/ips/> from time to time.

## Stay vouchers and payments

| Control                                                          | Where                              |
| ---------------------------------------------------------------- | ---------------------------------- |
| Card details are typed only on Stripe's page                     | `adapters/stripe.ts`               |
| Webhook accepted only with a valid Stripe signature              | `adapters/stripe.ts`               |
| The card's value comes from the database, never from the browser | `services/VoucherService.ts`       |
| Issued once, only when amount and currency match                 | `services/VoucherService.ts`       |
| A member reaches only their own vouchers                         | `services/VoucherService.ts`       |
| A card cannot be overspent by simultaneous changes (row lock)    | `adapters/postgres-vouchers.ts`    |
| Signed-in member, exact JSON type, size and rate limits on POSTs | `apps/user/src/server/vouchers.ts` |
| One-to-one inquiries: the same checks, own cards only            | `server/member-inquiries.ts`       |

## Partner API (`/api/partner/v1/redemptions/`, `.../{id}/`, `.../{id}/confirm/`)

| Control                                                                                 | Where                             |
| --------------------------------------------------------------------------------------- | --------------------------------- |
| Bearer key made by the server (47 characters), only its SHA-256 hash stored, shown once | `services/PartnerService.ts`      |
| Unknown, suspended or replaced key: every route answers 401 (cache of 5 seconds)        | `services/PartnerService.ts`      |
| Partner changes need an admin session and a confirmation tick; keys never logged        | `apps/admin/src/server/panel.ts`  |
| Rate limit per partner, exact JSON type, 4 KB limit                                     | `apps/user/src/server/partner.ts` |
| A partner sees only its own redemptions                                                 | `adapters/postgres-vouchers.ts`   |
| Only the buyer's emailed code approves; stored as a hash                                | `services/VoucherService.ts`      |
| 5 tries a code; 5 starts a card an hour, 10 a day; row lock                             | `adapters/postgres-vouchers.ts`   |
| Balance moved once, under the lock stays and refunds use                                | `adapters/postgres-vouchers.ts`   |
| Code only in the email body; serial masked there                                        | `domain/emails.ts`                |
