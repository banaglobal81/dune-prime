# Test plan

Owner: qa.

## 1. Automated (`npm test`)

| File                                         | Covers                                                                |
| -------------------------------------------- | --------------------------------------------------------------------- |
| `packages/core/tests/InquiryService.test.ts` | Field rules, storing, owner, confirmation language, spam, failures    |
| `packages/core/tests/config.test.ts`         | Environment variables, production without a database                  |
| `packages/core/tests/security.test.ts`       | Visitor address from proxy headers                                    |
| `packages/core/tests/postgres.test.ts`       | Migrations, inquiries, accounts, sessions (needs `TEST_DATABASE_URL`) |
| `packages/core/tests/VoucherService.test.ts` | Purchase, webhook signature, balance, validity, refunds and disputes  |
| `apps/user/tests/inquiries.test.ts`          | Inquiry route responses and limits                                    |
| `apps/user/tests/auth.test.ts`               | Sign-up, email confirmation, password reset, sessions and limits      |
| `apps/user/tests/google.test.ts`             | Google sign-in routes and id_token checks                             |
| `apps/user/tests/i18n.test.ts`               | Language catalogs and automatic language choice                       |
| `apps/user/tests/vouchers.test.ts`           | Stay card list without Stripe, card finish by value                   |
| `apps/admin/tests/panel.test.ts`             | Sign-in, limits, sessions, permissions, inquiries, teammates          |

Tests use fakes: no real mail and no production database.

Before work is reported as done, `npm run check` runs the tests with typecheck, lint and build, once
per batch.

## 2. Manual, before releasing a change that touches them

| Area         | Check                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------ |
| Pages        | All five languages, a narrow screen, keyboard use                                          |
| Inquiry form | Send on a local production build with a database; it appears in the panel                  |
| Accounts     | Sign up, confirm by email, log out, reset the password, then Back                          |
| Panel        | Sign in, change status and owner, add and disable a teammate, change password, sign out    |
| Vouchers     | With Stripe test keys: buy with a test card, request dates, confirm with an amount, refund |
| Copy         | Same meaning in every language; no promised returns; no figure without a source            |

## 3. After a deployment

See [hosting-runbook.md](hosting-runbook.md#3-deploy).

## 4. Not automated

- There are no browser tests in the repository and no CI: the checks run on the developer's machine.
- Email delivery is not tested automatically.
