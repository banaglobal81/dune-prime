# Dune Prime Holiday Homes

Monorepo (npm workspaces): one lockfile, one `npm install` at the root.

| Folder                                           | Contents                             | Railway service   |
| ------------------------------------------------ | ------------------------------------ | ----------------- |
| [`apps/web`](apps/web/README.md)                 | Website (Next.js static export)      | `website`         |
| [`apps/inquiry-api`](apps/inquiry-api/README.md) | Inquiry API (Node, Hono, TypeScript) | `api`, `reminder` |
| [`apps/admin`](apps/admin/README.md)             | Team admin panel (Next.js server)    | `admin`           |

## Commands (run at the root)

```bash
npm install
npm run dev        # website, http://localhost:3000
npm run dev:api    # inquiry API, http://localhost:4000
npm run dev:admin  # admin panel, http://localhost:3001
npm run build      # build every app
npm test           # web and API tests
npm run typecheck
npm run lint
npm run format
```

## Deployment (Railway)

Railway project `dune-prime` has three services. They are configured in the Railway dashboard;
the table records the settings in use.

| Setting        | `website`                   | `api`                               | `reminder`                           |
| -------------- | --------------------------- | ----------------------------------- | ------------------------------------ |
| What           | Static site                 | Inquiry API                         | 24-hour follow-up job                |
| Root directory | repository root             | repository root                     | repository root                      |
| Build command  | `npm run build -w apps/web` | `npm run build -w apps/inquiry-api` | `npm run build -w apps/inquiry-api`  |
| Start command  | `npm start -w apps/web`     | `npm start -w apps/inquiry-api`     | `npm run remind -w apps/inquiry-api` |
| Health check   | `/`                         | `/health`                           | none                                 |
| Restart policy | on failure                  | on failure                          | never                                |
| Cron schedule  | none                        | none                                | `0 * * * *` (hourly)                 |
| Watch paths    | `/apps/web/**`              | `/apps/inquiry-api/**`              | `/apps/inquiry-api/**`               |

Every service also watches `/package.json` and `/package-lock.json`. The project also has a
`Postgres` database service.

The `admin` service: root directory is the repository root, build `npm run build -w apps/admin`,
start `npm start -w apps/admin`, health check `/login`, watch path `/apps/admin/**`, variable
`API_URL` = `https://${{api.RAILWAY_PUBLIC_DOMAIN}}`, and `PANEL_SECRET` (the same random value on
`admin` and `api`).

All three deploy from `main`; a push deploys the services whose watch paths changed.

`npm start` in `apps/web` serves the static `out/` folder with `serve`;
`apps/web/public/serve.json` configures trailing-slash URLs, the 404 page, caching and security
headers.

Website variables (baked into the HTML at build time, so redeploy after changing them):

- `NEXT_PUBLIC_SITE_URL` = `https://dunepr.com` (canonical URLs, sitemap, share images)
- `NEXT_PUBLIC_FORM_ENDPOINT` = `https://${{api.RAILWAY_PUBLIC_DOMAIN}}/inquiries` (empty = demo mode)
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = Cloudflare Turnstile site key (set in the dashboard; empty = no widget)

API secrets (database URL, email, team alerts, Turnstile secret) are set in the dashboard on the
`api` service; the `reminder` service references them. See `apps/inquiry-api/.env.example`.

Custom domain `dunepr.com` is attached to the `website` service. DNS is on Cloudflare (proxied);
Railway detects the proxy. `www.dunepr.com` should redirect to `dunepr.com` with a Cloudflare
Redirect Rule.

The site is plain static files, so it can also be hosted on Cloudflare Pages or any static host
(output directory `apps/web/out`) without code changes.
