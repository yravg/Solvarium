# Database backups and restore

SchedMate's API keeps its data in one SQLite database (`node:sqlite`, see `server/db/migrate.mjs`). This runbook covers the daily backup, the weekly restore test, and a real restore. The tool is `server/backup.mjs`. It has no dependencies.

Paths below assume the hosting default (decision D1: one VPS with Node). Adjust them if the host changes.

| Item | Path |
|---|---|
| Live database | `/srv/schedmate/data/schedmate.db` |
| Backup folder | `/srv/schedmate/backups/` |
| Restore-test log | `/srv/schedmate/backups/restore-tests.jsonl` |

## 1. Schedule

Add both jobs to the crontab of the user that runs the API (`crontab -e`). Times are UTC.

```cron
# Daily backup at 02:00 UTC. Keeps the last 30 days and deletes older snapshots.
0 2 * * * cd /srv/schedmate/app && node --no-warnings server/backup.mjs backup /srv/schedmate/data/schedmate.db /srv/schedmate/backups >> /srv/schedmate/logs/backup.log 2>&1
# Weekly restore test, Sunday 03:00 UTC. Exits non-zero when it fails; the monitoring alert watches this.
0 3 * * 0 cd /srv/schedmate/app && node --no-warnings server/backup.mjs restore-test /srv/schedmate/backups >> /srv/schedmate/logs/backup.log 2>&1 || echo "restore test FAILED" >> /srv/schedmate/logs/alerts.log
```

- The backup uses `VACUUM INTO`. It writes a consistent copy while the API keeps running, so there is no downtime.
- A second backup on the same day replaces that day's file. The folder holds at most 30 files named `schedmate-YYYY-MM-DD.db`.
- The restore test copies the newest backup to a scratch file, runs `PRAGMA integrity_check`, checks the schema is current, and counts the rows in every table. It appends one JSON line to `restore-tests.jsonl` and deletes the scratch file.

## 2. Check that backups run

```bash
node --no-warnings server/backup.mjs status /srv/schedmate/backups
```

- [ ] `backups` lists one entry for each of the last 7 days.
- [ ] `lastRestoreTest.pass` is `true`.
- [ ] `restoreTestCurrent` is `true`, which means a restore test passed in the last 7 days.

The operations page reads the same status.

## 3. Restore after data loss

Do this only when the live database is lost or damaged.

1. Stop the API: `systemctl stop schedmate-api`.
2. Keep the damaged file for later inspection: `mv /srv/schedmate/data/schedmate.db /srv/schedmate/data/schedmate.db.broken-$(date -u +%F)`. Also move any `schedmate.db-wal` and `schedmate.db-shm` files next to it.
3. Choose a backup. Normally this is the newest one: `ls /srv/schedmate/backups/`.
4. Test that backup before you use it. Put it alone in an empty folder, then run the restore test on that folder:

   ```bash
   mkdir -p /tmp/restore-check && cp /srv/schedmate/backups/schedmate-YYYY-MM-DD.db /tmp/restore-check/
   node --no-warnings server/backup.mjs restore-test /tmp/restore-check
   ```

   The output must show `"pass": true`. If it fails, repeat step 4 with the previous day's backup.
5. Copy the backup into place: `cp /srv/schedmate/backups/schedmate-YYYY-MM-DD.db /srv/schedmate/data/schedmate.db`.
6. Apply any migrations that are newer than the backup: `node --no-warnings server/db/migrate.mjs /srv/schedmate/data/schedmate.db`.
7. Start the API: `systemctl start schedmate-api`. Then check that `curl -s https://<host>/health` returns `"ok": true`.
8. Tell affected users which data is lost: everything saved after 02:00 UTC on the backup's date.
9. Record the restore in the drill log at the end of this file.

## 4. Test locally

`npm run test:server-backup`, run from `app/`, checks the whole cycle on throwaway databases:

- 40 daily runs leave exactly 30 backups.
- The newest backup restores and passes the integrity check.
- The status shows the last 7 days of backups and a current restore test.
- A corrupt backup fails the restore test, and the command exits non-zero.

## Drill log

| Date (UTC) | Who | Backup restored | Result | Minutes to restore |
|---|---|---|---|---|
| | | | | |
