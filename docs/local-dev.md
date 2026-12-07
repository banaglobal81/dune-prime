# Local development

Owner: devops.

## 1. Prerequisites

- Node.js 20.9 or later, npm.
- PostgreSQL only if you need data to persist or want to run the database tests.

## 2. Run

```bash
npm install         # at the root, once
npm run dev         # website, http://localhost:3000
npm run dev:admin   # admin panel, http://localhost:3001
```

Nothing needs to be configured to start. Without `DATABASE_URL` inquiries are only logged and
accounts live in memory, and the two apps do not share data.

## 3. Environment

Copy `.env.example` to `.env.local` in the app folder (`apps/user` or `apps/admin`).

- To sign in to the panel, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (10 characters or more) in
  `apps/admin/.env.local`. The account is created while no admin exists.
- To see website inquiries in the panel, create a database and give both apps the same
  `DATABASE_URL`:

```bash
createdb dune_prime
# DATABASE_URL=postgres://localhost/dune_prime
```

Tables are created automatically.

## 4. Checks

```bash
npm run check          # typecheck, lint and test together, then build
npm run format:check
```

Database tests run only with `TEST_DATABASE_URL`. **They drop the tables**, so use a throwaway
database:

```bash
createdb dune_prime_test
TEST_DATABASE_URL=postgres://localhost/dune_prime_test npm test
```

`npm start` in an app runs the production build and requires `DATABASE_URL`.

## 5. Notes

- This Next.js version differs from older ones: read `node_modules/next/dist/docs/` first.
- Website URLs end with a slash; admin URLs do not.
- `apps/user/public/images/` and `public/og/` are generated (`npm run images -w apps/user`) and not committed.
- Stop a dev server by its port, not by process name, so other projects keep running:
  `lsof -ti tcp:3000 -sTCP:LISTEN | xargs kill`.
