# Dune Prime Holiday Homes

Monorepo (npm workspaces): one lockfile, one `npm install` at the root.

| Folder                                     | Contents                                      | Railway service   |
| ------------------------------------------ | --------------------------------------------- | ----------------- |
| [`apps/user`](apps/user/README.md)         | Website, inquiry route, hourly reminders      | `website`         |
| [`apps/admin`](apps/admin/README.md)       | Team admin panel (Next.js)                    | `admin`           |
| [`packages/core`](packages/core/README.md) | Domain, database, sign-in, notifications, job | used by all three |

## Commands (run at the root)

```bash
npm install
npm run dev        # website, http://localhost:3000
npm run dev:admin  # admin panel, http://localhost:3001
npm run build
npm test
npm run typecheck
npm run lint
npm run format
```

## Deployment (Railway)

Railway project `dune-prime` has two app services, `website` and `admin`, and a `Postgres`
database. Services are configured in the Railway dashboard; the table records their settings.

| Setting        | `website`                    | `admin`                       |
| -------------- | ---------------------------- | ----------------------------- |
| Root directory | repository root              | repository root               |
| Build command  | `npm run build -w apps/user` | `npm run build -w apps/admin` |
| Start command  | `npm start -w apps/user`     | `npm start -w apps/admin`     |
| Health check   | `/health/`                   | `/health`                     |
| Watch paths    | `/apps/user/**`              | `/apps/admin/**`              |

Both also watch `/packages/**`, `/package.json` and `/package-lock.json`, and deploy from `main`.
Keep `website` at one instance: it runs the hourly follow-up reminders.

Variables are listed in `apps/user/.env.example` and `apps/admin/.env.example`.

- `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` on both.
- `website` also holds `NEXT_PUBLIC_*` (baked in at build time, so redeploy after changing them),
  email, team alerts and the Turnstile secret.
- Do not set `NODE_ENV`: it would leave build tools uninstalled.

Custom domain `dunepr.com` is attached to the `website` service. DNS is on Cloudflare (proxied);
Railway detects the proxy. `www.dunepr.com` should redirect to `dunepr.com` with a Cloudflare
Redirect Rule.
