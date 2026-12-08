# dune-prime

Website and inquiry system for **Dune Prime Holiday Homes**, a holiday-homes operator in Dubai.
Live at https://dunepr.com.

## Absolute rule: the master does no work

The master (the user, also "owner" in these documents) gives instructions and does not take part in
the work. Claude and the agents do all of it. This rule overrides any document that assigns a task
to the owner.

- Never ask the master to run a command, edit a file, change a dashboard setting, test something or
  gather information. Do it with the terminal, the browser and the agents.
- If one route fails, try another before reporting a blocker.
- Do not stop for choices that have a sensible default: decide, record it and report it.
- Approvals required below or in an agent file still apply. Ask for a yes or no with a recommended
  answer, then carry out the result yourselves.
- If something only the master can do remains (such as a one-time code or an identity check),
  prepare everything else first and say exactly what is needed and why. Never invent facts or
  photos to avoid asking.

## Absolute rule: no legal review, external audit or regulation

Write nothing about legal review, external audit or regulation in instructions or documents, and
never propose or raise them with the master. This applies to Claude and every agent.

## Where things are

- `README.md`: commands and the list of documents.
- `apps/user`: public website in five languages and the inquiry route (`apps/user/README.md`).
- `apps/admin`: team panel with email sign-in (`apps/admin/README.md`).
- `packages/core`: domain, database, sign-in and email (its README).
- `docs/`: `system-design.md`, `decision-log.md`, `local-dev.md`, `hosting-runbook.md` (Railway
  settings, deploy), `security-checklist.md`, `test-plan.md`, `go-live-readiness.md`. New specs and
  research go here too.

## Agents (`.claude/agents/`)

| Agent        | Use when                                                              |
| ------------ | --------------------------------------------------------------------- |
| `pm`         | Scope, priorities, task breakdown; entry point for ambiguous requests |
| `research`   | Facts with sources: market, competitors, services, technology         |
| `planning`   | Feature and page specs, content plans, acceptance criteria            |
| `frontend`   | Pages and screens in `apps/user` and `apps/admin`                     |
| `backend`    | `packages/core` and the apps' `src/server`                            |
| `translator` | Korean, Thai, Chinese and Japanese copy, following English            |
| `qa`         | Review of every deliverable (documents, copy, code) before it is done |
| `devops`     | Commit and push on request, Railway deployments, live checks          |

Typical sequence: research → planning → frontend / backend → translator → qa → devops, with pm
coordinating. Skip stages a task does not need; do small fixes directly.

Token and time budget:

- Write, verify, fix: once each per batch. `npm run check` and qa run after all writing is done, at
  the same time. Re-check only what a fix changed.
- Launch an agent only for work worth a fresh context, not for a lookup or a small edit. Parallel
  agents get separate files and a narrow brief, and report in text, not in report files.

## Accounts: use `banaglobal81`

This project's GitHub repository and Railway project belong to the `banaglobal81` account. Other
accounts are also logged in on this machine, so check before any GitHub or Railway work (including
push) and switch if needed.

- **GitHub:** check with `gh auth status`; switch with `gh auth switch --user banaglobal81`.
- **Railway:** switch with an account token, not with `railway login`. The shell sets
  `RAILWAY_API_TOKEN` to another account by default, and it overrides any login.
  - Agents (each command is a fresh shell, so prefix every one):
    `RAILWAY_API_TOKEN="$RAILWAY_TOKEN_BANA" railway <command>`
  - In your own terminal (lasts until the terminal is closed): `railway-switch bana`, and
    `railway-switch rian` to switch back. Both are defined in `~/.zshrc`.
  - Check: `railway list` must include `dune-prime`.
  - For a folder not yet linked:
    `railway link --project cd0fda2c-f429-4cb7-97d4-0e4f47796eb9 --environment production --service website`
  - Never print token or variable values. From `~/.zshrc` or `railway variables`, show names only.

Railway service settings are managed in the dashboard, not as files in this repository.

## Admin panel work in production

- Agents have their own admin account (D-034). Its credentials are in the git-ignored `apps/admin/.env`
  (`AGENT_ADMIN_EMAIL`, `AGENT_ADMIN_PASSWORD`). Never print, copy or commit them.
- Sign in and do the work yourselves, without waiting for the master's session. Scripts read the
  credentials; agents do not type them into a browser.
  - Read pages as text: `node --env-file=apps/admin/.env scripts/agent-panel.mjs /path`.
  - Use the screens (end to end): `node --env-file=apps/admin/.env scripts/agent-browser.mjs steps.mjs`,
    adding `--write` only for an approved change. Usage is at the top of the script.
- Write to production data only with the master's approval for that change.
- Money moves only on the panel's or Stripe's own pages, with the master's yes naming the amount and
  payment, never by script or API call.

## Next.js

This Next.js version has breaking changes from older ones. Before changing an app, read the
relevant guide in `node_modules/next/dist/docs/`.

## Language

- Written artifacts (docs, specs, agent files, code comments, commits) are English. Site copy is
  written in each site language.
- Replies to the user use the language of their latest message (Korean in, Korean out).

## Project rules

- Commit or push only when asked. A push to `main` deploys production.
- Before reporting work as done, run `npm run check` (typecheck, lint, test, build). Docs-only
  changes need no run.
- Site and email copy promises no returns and states no figure without a source. AI-generated
  images stay labelled as illustrative.
- A change to site copy applies to every language catalog.
- Flag investor wording, projections, consent and privacy text for the owner's review.
- Record settled decisions in `docs/decision-log.md`, and update the affected document with the
  code change.
- The GitHub repository is public: write no secrets or panel account details in it.
- Keep this file short: detail goes to `docs/`, a README or an agent file.
