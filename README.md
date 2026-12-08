# Dune Prime Holiday Homes

Monorepo (npm workspaces): one lockfile, one `npm install` at the root.

| Folder                                     | Contents                                   | Railway service |
| ------------------------------------------ | ------------------------------------------ | --------------- |
| [`apps/user`](apps/user/README.md)         | Public website and inquiry route (Next.js) | `website`       |
| [`apps/admin`](apps/admin/README.md)       | Team admin panel (Next.js)                 | `admin`         |
| [`packages/core`](packages/core/README.md) | Domain, database, sign-in, email           | used by both    |

## Commands (run at the root)

```bash
npm install
npm run dev        # website, http://localhost:3000
npm run dev:admin  # admin panel, http://localhost:3001
npm run check      # typecheck, lint, test, build; prints failures only
npm run build
npm test
npm run typecheck
npm run lint
npm run format
```

## Documents

| Document                                         | About                                |
| ------------------------------------------------ | ------------------------------------ |
| [System design](docs/system-design.md)           | Parts, flows, data model             |
| [Decision log](docs/decision-log.md)             | Settled decisions                    |
| [Local development](docs/local-dev.md)           | Running and checking on your machine |
| [Hosting runbook](docs/hosting-runbook.md)       | Railway settings, deploy, recovery   |
| [Security checklist](docs/security-checklist.md) | Controls to keep                     |
| [Partner API](docs/partner-api.md)               | Stay card use on partner platforms   |
| [Test plan](docs/test-plan.md)                   | What is tested, and how              |
| [Go-live readiness](docs/go-live-readiness.md)   | What is still open                   |
