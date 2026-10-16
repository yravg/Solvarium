# 0001 PostgreSQL on the VPS, SQLite for local, test and single-file

- Status: accepted (owner decision D1, 2026-10-03)
- Source: docs/plans/decisions-2026-10-03.md "D1"; CLAUDE.md history (server/ bullet, now docs/architecture/architecture.md)

## Context
`server/` first ran on `node:sqlite`. Production is a Hostinger VPS (deploy kit in `deploy/`).

## Decision
PostgreSQL when `DATABASE_URL` is a `postgres://` URL, otherwise SQLite (local use, the single-file build, CI). One async layer `server/db/index.mjs` (`openDb`, `all / get / run / exec / tx`, `?` placeholders); drivers `sqlite.mjs` and `postgres.mjs`. Migrations `NNN-name.sql` with a `.pg.sql` twin only where the SQL differs.

## Consequences
Read-check-write code calls `t.lockAccount(id)` inside `db.tx`. `pg` stays out of the browser bundle. `npm run test:server-pg` exercises PostgreSQL and exits 0 without `DATABASE_URL`. Backups and restore: docs/ops/restore.md. How much of the PostgreSQL work list in the D1 section (pg_dump backup, race test) is finished: unknown from this record.
