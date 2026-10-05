# Database backups and restore

SchedMate's API keeps its data in one database. Production (decision D1, the Hostinger VPS) runs **PostgreSQL**; local use, the single-file build and CI run **SQLite** (`node:sqlite`). The database is chosen by `DATABASE_URL`: a `postgres://` URL means PostgreSQL, anything else (or nothing) means the SQLite file. The tool for both is `server/backup.mjs`. This runbook covers the daily backup, the weekly restore test, a real restore, and the restore drill.

Sections 1 to 5 are for PostgreSQL (production). Section 6 is the same job for SQLite, unchanged.

| Item | Path |
|---|---|
| Live database | the `postgres` container of the instance (volume `schedmate-main_pgdata`), `DATABASE_URL` in `/opt/schedmate/main/.env` |
| Backup folder | `/srv/schedmate/backups/` (files `schedmate-YYYY-MM-DD.dump`) |
| Restore-test log | `/srv/schedmate/backups/restore-tests.jsonl` |

What you need on the VPS (once): the PostgreSQL 16 client tools on the host (`apt-get install postgresql-client-16`; on Ubuntu 22.04 add the PGDG repository first: `/usr/share/postgresql-common/pgdg/apt.postgresql.org.sh`), Node 22 or newer, and the repository checked out at `/srv/schedmate/app` with `npm ci` run in `app/` (the tool uses the `pg` package). The tools must not be older than the server: `pg_dump --version` says 16.x. If the client tools live in another place, set `PG_BIN_DIR` (for example `/usr/lib/postgresql/16/bin`).

The database port is published on `127.0.0.1` only (`POSTGRES_PORT`, default 5432), so the host can reach it and the internet cannot.

## 1. Settings for the jobs

The jobs read the connection from the environment, never from the command line, so the password does not show in `ps`. Put it in a file only the job user can read:

```bash
install -m 600 /dev/null /srv/schedmate/backup.env
# one line, the same URL the instance uses (127.0.0.1 and the POSTGRES_PORT of the instance):
echo 'DATABASE_URL=postgres://schedmate:THE_POSTGRES_PASSWORD@127.0.0.1:5432/schedmate' >> /srv/schedmate/backup.env
```

The role must be allowed to create a database (the bundled `schedmate` user is: it owns the server). The weekly restore test creates a scratch database, loads the backup into it and drops it.

## 2. Schedule

Add both jobs to the crontab of the user that runs the API (`crontab -e`). Times are UTC.

```cron
# Daily backup at 02:00 UTC. Keeps the last 30 days and deletes older dumps.
0 2 * * * cd /srv/schedmate/app && set -a && . /srv/schedmate/backup.env && set +a && node --no-warnings server/backup.mjs backup /srv/schedmate/backups >> /srv/schedmate/logs/backup.log 2>&1
# Weekly restore test, Sunday 03:00 UTC. Exits non-zero when it fails; the monitoring alert watches this.
0 3 * * 0 cd /srv/schedmate/app && set -a && . /srv/schedmate/backup.env && set +a && node --no-warnings server/backup.mjs restore-test /srv/schedmate/backups >> /srv/schedmate/logs/backup.log 2>&1 || echo "restore test FAILED" >> /srv/schedmate/logs/alerts.log
```

- The backup is one `pg_dump` in custom format (`--no-owner --no-privileges`). It takes a consistent snapshot while the API keeps running, so there is no downtime. A dump that fails leaves no file behind and the command exits non-zero.
- A second backup on the same day replaces that day's file. The folder holds at most 30 files named `schedmate-YYYY-MM-DD.dump`.
- The restore test runs `pg_restore` of the newest dump into a scratch database (`schedmate_restore_<pid>_<time>`), reads every table, checks the migration list is complete, appends one JSON line to `restore-tests.jsonl` and drops the scratch database. It passes only when `pg_restore` finishes without an error, every table can be read and the `accounts` table exists.
- Copy the backup folder off the VPS as well (another server, or object storage). A backup on the same disk does not survive the loss of the VPS.

## 3. Check that backups run

```bash
cd /srv/schedmate/app && node --no-warnings server/backup.mjs status /srv/schedmate/backups
```

- [ ] `backups` lists one entry for each of the last 7 days.
- [ ] `lastRestoreTest.pass` is `true`.
- [ ] `restoreTestCurrent` is `true`, which means a restore test passed in the last 7 days.

The operations page reads the same status.

## 4. Restore after data loss

Do this only when the live database is lost or damaged. Use the instance name you run (`main` below).

1. Stop whatever uses the database: the API process, or the app container (`docker compose ... stop app`; the `postgres` container stays up).
2. Choose a backup. Normally this is the newest one: `ls /srv/schedmate/backups/`.
3. Test that backup before you use it. Put it alone in an empty folder, then run the restore test on that folder:

   ```bash
   mkdir -p /tmp/restore-check && cp /srv/schedmate/backups/schedmate-YYYY-MM-DD.dump /tmp/restore-check/
   cd /srv/schedmate/app && set -a && . /srv/schedmate/backup.env && set +a
   node --no-warnings server/backup.mjs restore-test /tmp/restore-check
   ```

   The output must show `"pass": true`. If it fails, repeat step 3 with the previous day's backup.
4. Keep the damaged database for later inspection by renaming it, then create an empty one (still as the `schedmate` role, from the host):

   ```bash
   export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=schedmate PGPASSWORD=THE_POSTGRES_PASSWORD
   psql -d postgres -c "ALTER DATABASE schedmate RENAME TO schedmate_broken_$(date -u +%Y%m%d)"   # fails while someone is connected: stop the API first
   psql -d postgres -c "CREATE DATABASE schedmate"
   ```

   If the whole `postgres` container or its volume is lost, bring the container up empty instead (`deploy.sh main main`, which starts it with a new empty database) and skip the rename.
5. Load the backup: `pg_restore --no-owner --no-privileges --exit-on-error --dbname schedmate /srv/schedmate/backups/schedmate-YYYY-MM-DD.dump`.
6. Apply any migrations that are newer than the backup: `cd /srv/schedmate/app && DATABASE_URL=postgres://schedmate:THE_POSTGRES_PASSWORD@127.0.0.1:5432/schedmate node --no-warnings server/db/migrate.mjs` (it prints what it applied; the API also does this when it starts).
7. Start the API / the app container again. Then check that `curl -s https://<host>/health` returns `"ok": true`.
8. Tell affected users which data is lost: everything saved after 02:00 UTC on the backup's date.
9. Record the restore in the drill log at the end of this file.

## 5. Test locally

`npm run test:server-backup`, run from `app/`, checks the whole cycle on throwaway databases (SQLite files unless `DATABASE_URL` is a `postgres://` URL, then PostgreSQL):

- 40 daily runs leave exactly 30 backups.
- The newest backup restores and passes the integrity check (PostgreSQL: `pg_restore` into a scratch database that is dropped afterwards).
- The status shows the last 7 days of backups and a current restore test.
- A corrupt backup fails the restore test, and the command exits non-zero.
- PostgreSQL only: the whole drill through the command line (`DATABASE_URL` in the environment, no password in any output or log).

`DATABASE_URL=postgres://... npm run test:server-pg` runs this and the other server suites on PostgreSQL. Without `DATABASE_URL` it prints a notice and exits 0.

## 6. SQLite (local use, single-file build)

Unchanged. The tool snapshots the file with `VACUUM INTO`, so the API keeps serving; files are named `schedmate-YYYY-MM-DD.db`.

```cron
0 2 * * * cd /srv/schedmate/app && node --no-warnings server/backup.mjs backup /srv/schedmate/data/schedmate.db /srv/schedmate/backups >> /srv/schedmate/logs/backup.log 2>&1
0 3 * * 0 cd /srv/schedmate/app && node --no-warnings server/backup.mjs restore-test /srv/schedmate/backups >> /srv/schedmate/logs/backup.log 2>&1 || echo "restore test FAILED" >> /srv/schedmate/logs/alerts.log
```

Restore: stop the API, move the damaged `schedmate.db` (and its `-wal` and `-shm` files) aside, test the chosen backup with `restore-test` on a folder that holds only that file, copy it to `/srv/schedmate/data/schedmate.db`, run `node --no-warnings server/db/migrate.mjs /srv/schedmate/data/schedmate.db`, start the API and check `/health`. The SQLite restore test copies the newest backup to a scratch file, runs `PRAGMA integrity_check`, applies any newer migrations, counts the rows of every table and deletes the scratch file.

## 7. Encrypted backups and point-in-time recovery (SEC-001, SEC-006)

**Encrypted dumps.** Set `SCHEDMATE_BACKUP_KEY` (a long random string; keep a copy in your password manager, a lost key means unreadable backups) in `/srv/schedmate/backup.env`. `backup` then writes `schedmate-YYYY-MM-DD.dump.enc` (AES-256-GCM, `server/backupCrypt.mjs`) and removes the plain file; the weekly `restore-test` decrypts to a scratch file, restores it and deletes the scratch file. To restore by hand: `node -e "import('./server/backupCrypt.mjs').then(m => m.decryptFile(process.argv[1], process.argv[2], process.env.SCHEDMATE_BACKUP_KEY))" file.dump.enc file.dump`, then section 4 with `file.dump`.

**Point-in-time recovery (PostgreSQL).**

1. Layer `deploy/docker-compose.pitr.yml` after `docker-compose.postgres.yml` (it turns on WAL archiving into the `walarchive` volume). The first start needs `docker compose exec -u root postgres chown postgres:postgres /wal-archive` once.
2. Weekly, with `DATABASE_URL` set: `node --no-warnings server/backup.mjs pitr-basebackup /srv/schedmate/pitr` (needs `pg_basebackup` from the PostgreSQL client tools, and the role needs REPLICATION). Copy `/srv/schedmate/pitr` and the WAL archive off the host.
3. `node --no-warnings server/backup.mjs pitr-status /srv/schedmate/pitr` prints the base backups, the WAL segments and the age of the newest one; `archiving` is false when no segment arrived in 24 hours (the alert to watch).
4. Recover to a moment: stop the API and PostgreSQL, empty the data directory, unpack `base.tar.gz` and `pg_wal.tar.gz` of the chosen base backup into it, create `recovery.signal`, set `restore_command = 'cp /wal-archive/%f %p'` and `recovery_target_time = '2026-10-05 09:30:00+00'` in `postgresql.auto.conf`, start PostgreSQL, wait for it to pause at the target, check the data, then `SELECT pg_wal_replay_resume();`. Start the API.
5. Rehearse it once on a copy and write the minutes in the drill log. A PITR setup that was never recovered from is not a backup.

What this repo cannot do: run the archive off the host, hold the key safely, or promise a recovery time. Multi-AZ is a hosting product (a managed PostgreSQL with a standby in a second zone); see `docs/references/security-ops-handoff.md`.

## Drill log

Run the drill once before go-live and then every quarter: restore the newest real backup on a spare machine or into a scratch database (section 4, steps 2, 3 and 5 against a database named `schedmate_drill`), start the API against it, sign in, open a project. Write down the minutes it took.

| Date (UTC) | Who | Backup restored | Result | Minutes to restore |
|---|---|---|---|---|
| 2026-10-03 | Claude (engineering sandbox, PostgreSQL 16.14) | Sections 3 and 4 by hand: `backup`, drop the database, create it empty, `pg_restore`, `migrate.mjs`; plus `npm run test:server-backup` (restore test into a scratch database) | pass: the organisation row came back, migrations up to date | under 1 (test data on a throwaway cluster, not a production drill) |
| | | | | |
