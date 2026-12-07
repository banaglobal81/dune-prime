# Dune Prime — Admin

Team panel for the inquiries: sign in with email and password, see inquiries, change status and
owner, create stay-voucher products, confirm guests' date requests, manage teammates. A Next.js server app that uses the database through
[`packages/core`](../../packages/core/README.md).

```bash
# at the repository root, after `npm install`
npm run dev:admin  # http://localhost:3001
```

Without `DATABASE_URL`, accounts are kept in memory and no inquiries are shown; set `ADMIN_EMAIL`
and `ADMIN_PASSWORD` in `.env.local` to sign in. To see inquiries sent from the local website,
give both apps the same `DATABASE_URL`.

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
