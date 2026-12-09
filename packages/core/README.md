# @dune-prime/core

Server code shared by the apps. Nothing here is sent to the browser. It ships TypeScript source:
the Next.js apps compile it (`transpilePackages`).

| Path           | Contents                                                                      |
| -------------- | ----------------------------------------------------------------------------- |
| `domain/`      | Inquiry and account schemas and types, email texts                            |
| `services/`    | `InquiryService`, `AuthService`, `VoucherService`, `PartnerService`           |
| `adapters/`    | PostgreSQL, Resend/SMTP, Turnstile, plus logging fallbacks                    |
| `ports.ts`     | Interfaces the services depend on (swap an adapter without touching services) |
| `security/`    | Visitor address and rate limit                                                |
| `storage.ts`   | Database or in-memory storage and sign-in                                     |
| `container.ts` | Storage plus the inquiry integrations, picked from configuration              |
| `config.ts`    | Environment variables, validated at start-up                                  |

(Paths are under `src/`.) Database tests need `TEST_DATABASE_URL` (a disposable one).

## Inquiry pipeline

Based on the Developer Handoff v4.4 (pages 5–6):

1. Validate the data again on the server, check Cloudflare Turnstile, rate-limit per IP
2. Store the inquiry in PostgreSQL (status `New`, owner by type)
3. Send the visitor a confirmation email in their language (EN/KO/TH/ZH/JA)

The team is not alerted by email or WhatsApp and there is no follow-up reminder (owner's
decision, 7 December 2026, replacing the handoff): new inquiries are read in the admin panel.

The inquiry is stored before any email is sent, so a failed email never loses an inquiry.
The database is required in production. Every other integration is optional: until its variables
are set (see `apps/user/.env.example`), the server logs instead of sending.

## Database

PostgreSQL: `inquiries`, `users`, `sessions`, `email_tokens`, `google_identities`,
`voucher_products`, `voucher_orders`, `voucher_stays`, `voucher_redemptions`, `partners`, `sent_emails`, `member_inquiries`. The tables are created and updated on first use
(`src/adapters/schema.ts`; add a new entry for every change, never edit a released one).

The team moves **status** along `New → Contacted → Meeting → NDA → Materials → Agreement` and
sets **owner** in the admin panel. (The `reminder_sent_at` column is no longer used.)

The privacy policy promises deletion 24 months after the last contact. The website server does it
when it starts and then daily (D-035). Last contact is the latest of: receipt, a save of status or
owner in the panel, an email sent from the panel. Inquiries at `Agreement` are kept. Contact by
phone or from the mailbox is not seen: save the inquiry in the panel to record it.

## Partner redemptions

`VoucherService` moves a stay card's whole balance to a partner platform
(`docs/partner-api.md`): a start makes a 6-digit code, stored only as a hash, and the code approves
it. Approval, and the count of starts and attempts, happen while the order's row is locked. The
website emails the code and checks the partner's key with `PartnerService`, the registry of partner
companies (D-037): it makes keys, stores only their hash, suspends partners and lists what each
partner redeemed. The team manages it in the admin panel; no variable is involved.

## Notes

- Rate limits are kept in memory: correct for one instance. Use a shared store if you scale out.
- Auto-replies go to the address the visitor typed. Turnstile + rate limiting stop this being
  abused to send mail to strangers; keep Turnstile on in production.
