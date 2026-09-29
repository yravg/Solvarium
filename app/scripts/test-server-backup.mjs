// Database backups (T-11-03): daily snapshots with 30-day retention, the weekly restore test, and the status the
// operations page reads. Throwaway databases in a temp folder. Usage: npm run test:server-backup
import { mkdtempSync, rmSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { openDb } from '../../server/db/migrate.mjs';
import { backup, restoreTest, backupStatus, listBackups, RETENTION_DAYS } from '../../server/backup.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const tmp = mkdtempSync(join(tmpdir(), 'schedmate-backup-'));
const DAY = 86400000, T0 = Date.UTC(2026, 8, 1, 2, 0);

try {
  const dbFile = join(tmp, 'live.db'), dir = join(tmp, 'backups');
  const db = openDb(dbFile);
  db.prepare("INSERT INTO accounts (name, created_at) VALUES ('Org A', '2026-09-01')").run();

  console.log('daily backups with 30-day retention');
  const first = backup(dbFile, dir, T0);
  ok(existsSync(first.file) && first.day === '2026-09-01' && first.bytes > 0, 'a backup writes schedmate-2026-09-01.db while the database is open');
  backup(dbFile, dir, T0 + 3600e3);
  ok(listBackups(dir).length === 1, 'a second run on the same day replaces that day, never doubles it');
  for (let d = 1; d < 40; d++) backup(dbFile, dir, T0 + d * DAY);
  const days = listBackups(dir).map(b => b.day);
  ok(days.length === RETENTION_DAYS && days[0] === '2026-09-11' && days.at(-1) === '2026-10-10', `after 40 days, exactly the last ${RETENTION_DAYS} daily backups remain (11 Sep to 10 Oct)`);

  console.log('weekly restore test');
  db.prepare("INSERT INTO accounts (name, created_at) VALUES ('Org B', '2026-10-11')").run();
  backup(dbFile, dir, T0 + 40 * DAY);
  const r = restoreTest(dir, T0 + 40 * DAY + 3600e3);
  ok(r.pass && r.backup === '2026-10-11' && r.checks.integrity === 'ok' && r.checks.rows.accounts === 2, 'the newest backup restores, passes the integrity check and has both organisations');
  ok(r.checks.pendingMigrations === 0, 'the restored copy is already at the current schema');
  ok(readdirSync(tmpdir()).every(f => !f.startsWith(`schedmate-restore-${process.pid}-`)), 'the scratch restore is removed afterwards');

  console.log('status for the operations page');
  const st = backupStatus(dir, T0 + 40 * DAY + 7200e3);
  ok(st.backups.length === 7 && st.backups[6].day === '2026-10-11', 'status lists a backup for each of the last 7 days');
  ok(st.restoreTestCurrent && st.lastRestoreTest.pass, 'status shows a passed restore test within the last 7 days');
  ok(!backupStatus(dir, T0 + 49 * DAY).restoreTestCurrent, 'a restore test older than 7 days no longer counts as current');

  console.log('a broken backup fails the restore test');
  writeFileSync(join(dir, 'schedmate-2026-10-12.db'), 'not a database');
  const bad = restoreTest(dir, T0 + 41 * DAY);
  ok(!bad.pass && bad.backup === '2026-10-12' && !!bad.error, 'a corrupt newest backup is reported as failed');
  ok(!backupStatus(dir, T0 + 41 * DAY).restoreTestCurrent, 'the failed test clears the current flag');
  let code = 0;
  try { execFileSync(process.execPath, ['--no-warnings', new URL('../../server/backup.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), 'restore-test', dir], { stdio: 'pipe' }); } catch (e) { code = e.status; }
  ok(code === 1, 'the command line exits non-zero on a failed restore test, so the weekly job alerts');
  db.close();
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ backup suite passed');
process.exit(fails ? 1 : 0);
