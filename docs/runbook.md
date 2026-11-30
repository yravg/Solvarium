# Runbook (plain steps for someone with no context)

Written 2026-11-30 for pre-mortem B4 (bus factor 1). Every step below was read in the repo on that date. A step marked
UNVERIFIED was not run or could not be checked from the repo. Nothing here contains a secret: keys are named, never shown.
Deeper detail: `docs/ops/DEPLOY.md` (VPS), `docs/ops/restore.md` (database), `CLAUDE.md` (rules), `docs/00-START.md` (map).

## 1. Get the code and run it

1. Install Node.js 24 (the CI workflows use 24) and git. Ask the owner for access to the private repo `yravg/yravgSolvarium`.
2. `git clone https://github.com/yravg/yravgSolvarium.git`, then `cd` into it.
3. Once per clone: `bash tools/install-hooks.sh`. It installs the commit-msg hook that refuses client names and codes. Never use `--no-verify`.
4. `cd app` and `npm ci`. On this owner's Windows machine the `npm` shim is broken: run the script with node instead
   (`node scripts/<file>.mjs`, the command is in `app/package.json`).
5. Dev server: `npm run dev`, then open http://localhost:33033 (the port is pinned in `app/vite.config.*`; Windows shortcut: `start.bat` at the repo root, `stop.bat` frees the port).
6. Optional accounts API behind the dev server: copy `app/api.local.env.example` to `app/api.local.env` (gitignored), then `npm run api`.
   No `DATABASE_URL` means a SQLite file `app/api.local.db`. The dev server proxies `/api` to http://127.0.0.1:33034.

## 2. Check before you push

- Fast gate (must stay green): `cd app && npm test` (runs the `FAST` list in `scripts/ci-suites.mjs`, no browser).
  Same suites in parallel: `npm run test:fast`. Dead-code check: `npm run test:dead`.
- Known red on 2026-11-30 (pre-existing, not yours): `test:run-tests` reports `test:ui-props` is not a runner suite; `acumen-risk-golden` (8 open cells, STATE.md). UNVERIFIED that nothing else is red on current `main`.
- Rule: commit directly to `main` and push (CLAUDE.md "Learned rules"); another session may hold uncommitted files, run `node tools/coord.mjs status` first.
- Build: `cd app && npm run build` writes `app/dist/`. There is also a single-file build with a size budget (`npm run test:singlefile-size`).

## 3. Deploy

Production is one VPS running Docker (Caddy + the app + PostgreSQL 16). All VPS paths are under `/opt/schedmate/<instance>/`; instances are `main` (production) and `preview`.

- Normal path: do nothing. A systemd timer on the VPS (`deploy/schedmate-autodeploy.timer`, every 5 minutes) runs `deploy/autodeploy.sh`: it takes newest `origin/main`, runs the fast gate in its own clone, and only a green commit is deployed with `deploy.sh` (which health-checks and rolls back on its own). A red commit is written to `/opt/schedmate/main/autodeploy.red` and skipped until `main` moves.
- Hold auto-deploy: `touch /opt/schedmate/main/hold-autodeploy` on the VPS (remove the file to resume). Log: `/opt/schedmate/main/autodeploy.log`, or `journalctl -u schedmate-autodeploy`.
- By hand on the VPS, as the deploy user (never root): `/opt/schedmate/deploy.sh main <branch-or-commit>`; `--status`, `--logs`, and `--rollback` (the last 3 releases are kept) are the other modes.
- First setup of a new VPS: `docs/ops/DEPLOY.md` sections 1 to 3 (`deploy/bootstrap.sh`, `set-auth.sh`, then the first `deploy.sh`).
- GitHub Actions are manual only since 2026-11-20 (minutes ran out): `deploy.yml` (preview or any ref over SSH, needs repo secrets `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`, optional `VPS_PORT`, `VPS_KNOWN_HOSTS`), `image.yml` (builds the Docker image and checks it, `npm run test:deploy`), `desktop.yml` (Windows/macOS/Linux installers; signing only when its secrets exist, see section 6). `test.yml` is the CI suite list; run any job locally with `node tools/gate-local.mjs`.
- Public domain: the DNS record for `solvarium.yraveragehub.io` was not created as of the last note in `deploy.yml`. UNVERIFIED whether it exists now.
- Desktop app and release feed: `docs/RELEASE.md` and `engine-rs/README.md` ("Desktop app"). UNVERIFIED, not read for this runbook.

## 4. Database: where it lives, backup, restore

Decision D1 (`docs/decisions/0001-postgres-or-sqlite.md`): PostgreSQL when `DATABASE_URL` starts with `postgres://` (the VPS), otherwise a SQLite file (laptop: `app/api.local.db`; tests; single-file build). Migrations are `server/db/migrations/NNN-name.sql` and run on API start (or alone: `server/db/migrate.mjs`). Projects, versions, scenarios, sessions and accounts all live in this database (the `records` and `accounts` tables).

- Production PostgreSQL: container `postgres`, Docker volume `schedmate-<instance>_pgdata`, settings in `/opt/schedmate/<instance>/.env` (mode 600).
- The model-key volume (`schedmate-main_data`) is separate and is backed up with the `docker run ... tar` command in `docs/ops/DEPLOY.md` section 7.
- Back up (any machine with Node 24 and the repo; PostgreSQL also needs the `pg_dump` 16 tools or `PG_BIN_DIR`):
  - SQLite: `node tools/backup-db.mjs <backup-dir> app/api.local.db [--keep 30]`
  - PostgreSQL: `DATABASE_URL=<url> node tools/backup-db.mjs <backup-dir> [--keep 30]`
  - It writes `schedmate-YYYY-MM-DD.db` or `.dump` (one per UTC day; `.enc` when `SCHEDMATE_BACKUP_KEY` is set). It refuses a folder inside the repo. It is a thin layer over `server/backup.mjs`.
  - The off-box copy (second machine, bucket) is the owner's decision and is not automated here. A backup on the same box as the database is not a backup.
- Restore test (run right after a backup): `node tools/restore-test.mjs <backup-dir> [<db file>]`. It restores the newest backup into a scratch copy, checks integrity and schema, and (SQLite) compares row counts per table with the live file; exit code 1 on any problem. Self-test on a throwaway database: `cd app && node scripts/test-ops-backup.mjs` (CI step `test:ops-backup`).
- Real restore of the VPS database: follow `docs/ops/restore.md` section 4 (stop the API, test the backup in an empty folder first, rename the broken database, `pg_restore`, migrate, start, check `/health`).
- Existing schedule on the VPS: daily `server/backup.mjs backup` at 02:00 UTC and a weekly restore test, from the crontab of the API user (`docs/ops/restore.md`). UNVERIFIED that the crontab is installed on the live VPS; check with `crontab -l` and `node server/backup.mjs status <dir>` (needs `restoreTestCurrent: true`). The only recorded drill (2026-10-03) was on a throwaway cluster, not production.
- Laptop and VPS record sync: `python tools/sync-records.py status` first (writes nothing, shows what would change), then `pull --yes`, `push --yes` or `both --yes`. Newest `updated_at` wins per record; replaced rows are saved first in `.sync-backup/` next to the database. Stop the laptop API before writing.

## 5. Rotate keys (names only)

Values live only in untracked places: `/opt/schedmate/<instance>/.env` on the VPS, GitHub repository secrets and variables, and `app/api.local.env` on a laptop. Never paste a value into a commit, issue or chat.

| Key | Where it lives | How to rotate |
|---|---|---|
| `BASIC_AUTH_HASH` (preview gate) | VPS `.env` | `/opt/schedmate/set-auth.sh <instance>`, then `/opt/schedmate/deploy.sh <instance> <ref>` (DEPLOY.md section 7) |
| `POSTGRES_PASSWORD`, `DATABASE_URL` | VPS `.env` | UNVERIFIED. Change the role password in the container, then `.env`, then redeploy. Take a backup first |
| `PADDLE_API_KEY`, `PADDLE_WEBHOOK_SECRET`, `XENDIT_SECRET_KEY`, `XENDIT_WEBHOOK_TOKEN`, `MAIL_API_KEY`, `GOOGLE_CLIENT_SECRET` | VPS `.env` | Issue a new key at the provider, edit `.env`, redeploy (UNVERIFIED that a redeploy is enough) |
| `VPS_SSH_KEY`, `VPS_HOST`, `VPS_USER` | GitHub secrets | New SSH key pair, add the public half to the deploy user, replace the secret |
| `SCHEDMATE_BACKUP_KEY` | VPS backup env | Do not just replace it: old `.enc` backups need the old key. Keep both until the old backups age out |
| `SOLVARIUM_RELEASE_KEY` + variable `SOLVARIUM_UPDATE_PUBKEY` | GitHub secret / variable | `node engine-rs/crates/solvarium-desktop/sidecar/release-sign.mjs keygen <file outside the repo>`; the public key is baked into installers, so a rotation needs a new installer release (UNVERIFIED) |
| `WINDOWS_CERTIFICATE`, `APPLE_*` | GitHub secrets | Owner-only items, not set up yet (see `docs/handoff/owner-queue.md`) |

After any rotation: redeploy, then `curl -s https://<host>/health` should answer `"ok": true`.

## 6. Where client data lives (never in git)

- Client schedules stay in their own folders on the owner's machine, listed in the gitignored `app/library.local.json`; fixture file names are in the gitignored `app/scripts/fixtures.local.json`. Real P6 / Spider exports are read through `AIRL_P6_DIR` and `AIRL_SPIDER_DIR`; the gates that use them skip in CI (ADR 0008).
- Real P6 files on the VPS sit outside the repo under the main clone's `client-data/` folder (STATE.md, 2026-11-09). They may be copied to the VPS, never into git.
- Client codes, IDs, project and file names never go in a tracked file, a commit message or a screenshot in `app/shots/`. The commit-msg hook and `node scripts/test-no-client-codes.mjs --history` (from `app/`, owner machine) check this.
- 30 old commit messages still carry client data; fixing them is a history rewrite that needs the owner's force push (`docs/handoff/owner-queue.md`). Until then, do not share the repo outside the team.
