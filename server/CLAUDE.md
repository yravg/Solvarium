# server/ — optional API (area rules)

Purpose: accounts, organisations, records, plans, audit trail, report PDF, AI proxy, backup, usage, tenants. The app is local-first; this server backs the signed-in mode. Overview: docs/architecture/architecture.md (server and DB bullet); deploy: docs/ops/DEPLOY.md.

Invariants
- Rust-first (owner, 2026-11-28): new server and data logic goes in Rust under `engine-rs/`. The Node modules here are the reference backend: a route moves to Rust only with a parity gate that proves the same responses, and a fix to a route not yet ported lands here.
- Decision D1 (docs/decisions/0001-postgres-or-sqlite.md): PostgreSQL when `DATABASE_URL` is `postgres://` (VPS), else SQLite (`node:sqlite`; local, single-file build, CI). One async layer `db/index.mjs` (`openDb`, `all / get / run / exec / tx`, `?` placeholders); every module uses it.
- Inside `db.tx`, call `t.lockAccount(id)` first for a read-check-write (`BEGIN IMMEDIATE` on SQLite, `SELECT ... FOR UPDATE` on PostgreSQL).
- Migrations: one list `db/migrations/NNN-name.sql`, plus a `NNN-name.pg.sql` twin only where PostgreSQL SQL differs; quote `"user"`.
- `audit.mjs` is append-only. `pdf.mjs` renders in headless Chromium (501 when none).
- `pg` lives in `app/package.json` and never enters the browser bundle.
- Keys and hashes never in tracked files; deploy env files stay untracked.

Tests to run (from app/): `test:server`, `test:server-db`, `test:server-auth`, `-ai`, `-tenants`, `-backup`, `-account`, `-usage`, `-audit`, `test:roles`, `test:plan-api`, `test:remote-store`; on PostgreSQL `DATABASE_URL=postgres://... npm run test:server-pg` (exits 0 without it).

Demo logins (tests only)
- `demo1@solvarium.test`, `demo2@solvarium.test`: one owned organisation each, password `SOLV_DEMO_PASSWORD` (default `solvarium-demo-ok`).
- `SOLV_DEMO_USERS=1 npm run api` seeds them at boot (`demoUsers.mjs`, idempotent). Refused with `NODE_ENV=production`, PostgreSQL, or a non-local `APP_URL`.
- Tests sign in through `app/scripts/lib/demo-login.mjs`: `demoCredentials`, `demoLogin`, `signInContexts` (Playwright: one fresh account per context, so use a throwaway database with open sign-up). Guard: `test:demo-logins`.
- `test-analysis-ui` is a local-mode suite: it reads localStorage, so run it with the API off. `test-projects-ui` skips those sections with the API on.

Named accounts
- `node server/createAccounts.mjs <accounts.json> [db file]`: creates each `{ email, password, name, orgName }`, or sets the password of an existing account. Works on an invite-only server, including production. The JSON stays out of the repo; `DATABASE_URL` picks PostgreSQL as usual.

Gotchas
- `server/index.mjs` ROUTES is edited by several sessions; claim it with tools/coord.mjs.
- Docker-dependent gates (`test:deploy`, `test:security-ops`) fail or SKIP without a Docker daemon.
- Restore procedure: docs/ops/restore.md.
