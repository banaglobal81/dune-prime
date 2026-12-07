# Dune Prime — Admin

Team panel for the inquiries: sign in with email and password, see inquiries, change status and
owner, manage teammates. Next.js server app; it holds no data and calls the inquiry API from the
server. The session token stays in an HTTP-only cookie and never reaches browser scripts.

```bash
# in apps/admin (run `npm install` once at the repository root)
npm run dev        # http://localhost:3001; start the API first (`npm run dev:api` at the root)
npm run build
npm start
```

| Variable       | Meaning                                                     |
| -------------- | ----------------------------------------------------------- |
| `API_URL`      | Address of the inquiry API (see `.env.example`)             |
| `PANEL_SECRET` | Random value of 32+ characters, the same on the API service |

Accounts: the first admin comes from `ADMIN_EMAIL` / `ADMIN_PASSWORD` on the **API** service;
further teammates are added in the panel. There is no self-service password reset: another admin
sets a new password.

Google sign-in is not built yet. Accounts are keyed by email and may have no password, so it can
be added in the API (`AuthService`) without changing existing accounts.
