// Database backups (T-11-03): daily snapshots with 30-day retention, the weekly restore test, and the status the
// operations page reads. SQLite: throwaway database files in a temp folder. PostgreSQL (DATABASE_URL is a postgres://
// URL, npm run test:server-pg): pg_dump of a private schema, pg_restore into a throwaway database, and one drill of
// the production path (a whole database, the command line with DATABASE_URL in the environment).
// Usage: npm run test:server-backup
import { mkdtempSync, rmSync, writeFileSync, readdirSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { openDb, openTestDb, isPgUrl } from '../../server/db/index.mjs';
import { openPostgres } from '../../server/db/postgres.mjs';
import { backup, restoreTest, backupStatus, listBackups, pgEnv, RETENTION_DAYS } from '../../server/backup.mjs';

const PG = isPgUrl(process.env.DATABASE_URL);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const tmp = mkdtempSync(join(tmpdir(), 'schedmate-backup-'));
const DAY = 86400000, T0 = Date.UTC(2026, 8, 1, 2, 0);
const EXT = PG ? 'dump' : 'db';
const cli = (...args) => execFileSync(process.execPath, ['--no-warnings', new URL('../../server/backup.mjs', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), ...args], { stdio: 'pipe', env: process.env });
console.log(PG ? 'database: PostgreSQL (pg_dump / pg_restore)' : 'database: SQLite (VACUUM INTO)');

try {
  const dbFile = join(tmp, 'live.db'), dir = join(tmp, 'backups');
  const db = PG ? await openTestDb() : await openDb(dbFile);
  const target = PG ? process.env.DATABASE_URL : dbFile, opts = PG ? { schema: db.schema } : {};
  const snap = (now) => backup(target, dir, now, opts);
  await db.run("INSERT INTO accounts (name, created_at) VALUES ('Org A', '2026-09-01')");

  console.log('daily backups with 30-day retention');
  const first = await snap(T0);
  ok(existsSync(first.file) && first.file.endsWith(`schedmate-2026-09-01.${EXT}`) && first.day === '2026-09-01' && first.bytes > 0, `a backup writes schedmate-2026-09-01.${EXT} while the database is open`);
  await snap(T0 + 3600e3);
  ok(listBackups(dir).length === 1, 'a second run on the same day replaces that day, never doubles it');
  for (let d = 1; d < 40; d++) await snap(T0 + d * DAY);
  const days = listBackups(dir).map(b => b.day);
  ok(days.length === RETENTION_DAYS && days[0] === '2026-09-11' && days.at(-1) === '2026-10-10', `after 40 days, exactly the last ${RETENTION_DAYS} daily backups remain (11 Sep to 10 Oct)`);
  ok(readdirSync(dir).every(f => !f.endsWith('.partial')), 'no half-written file is left behind');

  console.log('weekly restore test');
  await db.run("INSERT INTO accounts (name, created_at) VALUES ('Org B', '2026-10-11')");
  await snap(T0 + 40 * DAY);
  const r = await restoreTest(dir, T0 + 40 * DAY + 3600e3);
  ok(r.pass && r.backup === '2026-10-11' && r.checks.integrity === 'ok' && r.checks.rows.accounts === 2, 'the newest backup restores, passes the integrity check and has both organisations');
  ok(r.checks.pendingMigrations === 0, 'the restored copy is already at the current schema');
  if (PG) {
    const admin = await openPostgres(process.env.DATABASE_URL, { max: 1 });
    const left = await admin.all("SELECT datname FROM pg_database WHERE datname LIKE ?", `schedmate_restore_${process.pid}_%`);
    await admin.close();
    ok(left.length === 0 && r.kind === 'postgres', 'the scratch database is dropped afterwards');
  } else ok(readdirSync(tmpdir()).every(f => !f.startsWith(`schedmate-restore-${process.pid}-`)), 'the scratch restore is removed afterwards');

  console.log('status for the operations page');
  const st = backupStatus(dir, T0 + 40 * DAY + 7200e3);
  ok(st.backups.length === 7 && st.backups[6].day === '2026-10-11', 'status lists a backup for each of the last 7 days');
  ok(st.restoreTestCurrent && st.lastRestoreTest.pass, 'status shows a passed restore test within the last 7 days');
  ok(!backupStatus(dir, T0 + 49 * DAY).restoreTestCurrent, 'a restore test older than 7 days no longer counts as current');

  console.log('a broken backup fails the restore test');
  writeFileSync(join(dir, `schedmate-2026-10-12.${EXT}`), 'not a database');
  const bad = await restoreTest(dir, T0 + 41 * DAY);
  ok(!bad.pass && bad.backup === '2026-10-12' && !!bad.error, 'a corrupt newest backup is reported as failed');
  ok(!backupStatus(dir, T0 + 41 * DAY).restoreTestCurrent, 'the failed test clears the current flag');
  let code = 0;
  try { cli('restore-test', dir); } catch (e) { code = e.status; }
  ok(code === 1, 'the command line exits non-zero on a failed restore test, so the weekly job alerts');
  await db.close();

  if (PG) {
    // The production path: one whole database, the command line, the password only in the environment.
    console.log('PostgreSQL drill: whole database, command line, DATABASE_URL in the environment');
    const name = `schedmate_drill_${process.pid}`;
    const admin = await openPostgres(process.env.DATABASE_URL, { max: 1 });
    try {
      await admin.exec(`CREATE DATABASE ${name}`);
      const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + name;
      const live = await openDb(u.toString());
      await live.run("INSERT INTO accounts (name, created_at) VALUES ('Drill org', '2026-10-03')");
      await live.run("INSERT INTO accounts (name, created_at) VALUES ('Drill org 2', '2026-10-03')");
      const dir2 = join(tmp, 'drill');
      const env = { ...process.env, DATABASE_URL: u.toString() };
      const run = (...a) => execFileSync(process.execPath, ['--no-warnings', new URL('../../server/backup.mjs', import.meta.url).pathname, ...a], { stdio: 'pipe', env });
      const out = JSON.parse(run('backup', dir2));
      ok(out.kind === 'postgres' && out.file.endsWith('.dump') && out.bytes > 0, 'node server/backup.mjs backup <dir> dumps the database named by DATABASE_URL');
      const rt = JSON.parse(run('restore-test', dir2));
      ok(rt.pass && rt.checks.rows.accounts === 2 && rt.checks.pendingMigrations === 0, 'restore-test loads the dump into a scratch database: 2 organisations, schema current');
      ok(!JSON.stringify(out).includes(u.password) && !readFileSync(join(dir2, 'restore-tests.jsonl'), 'utf8').includes(u.password), 'the password appears in no output and no log');
      const env2 = pgEnv(u.toString());
      ok(env2.PGPASSWORD === decodeURIComponent(u.password) && !('DATABASE_URL' in env2) && env2.PGDATABASE === name, 'pg_dump gets host, user, database and password as PG* variables, not on a command line');
      let usage = 0; try { execFileSync(process.execPath, ['--no-warnings', new URL('../../server/backup.mjs', import.meta.url).pathname, 'backup', dir2], { stdio: 'pipe', env: { ...process.env, DATABASE_URL: '' } }); } catch (e) { usage = e.status; }
      ok(usage === 2, 'without a SQLite file and without DATABASE_URL the command prints its usage and exits 2');
      await live.close();
    } finally { await admin.exec(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`).catch(() => {}); await admin.close(); }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ backup suite passed');
process.exit(fails ? 1 : 0);
