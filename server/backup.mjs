// Database backups (T-11-03): a daily snapshot with 30-day retention and a weekly restore test.
// Runbook and schedule: docs/ops/restore.md. No dependency: node:sqlite's VACUUM INTO writes a consistent
// copy while the API keeps serving (WAL mode), and the restore test opens that copy on its own.
//   node server/backup.mjs backup <db file> <backup dir>      daily: snapshot, then prune past 30 days
//   node server/backup.mjs restore-test <backup dir>          weekly: restore the newest snapshot and check it
//   node server/backup.mjs status <backup dir>                backups and the last restore test, as JSON
// ponytail: snapshots stay on the same host; copy the backup dir off the box (D1 hosting) when it is chosen.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, rmSync, statSync, copyFileSync, appendFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { migrate } from './db/migrate.mjs';

export const RETENTION_DAYS = 30;
const NAME = /^schedmate-(\d{4}-\d{2}-\d{2})\.db$/;
const LOG = 'restore-tests.jsonl';
const DAY = 86400000;

export function listBackups(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).map(f => NAME.exec(f)).filter(Boolean)
    .map(m => ({ file: join(dir, m[0]), day: m[1], bytes: statSync(join(dir, m[0])).size }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** One snapshot per UTC day (a second run that day replaces it), then drop snapshots older than the retention. */
export function backup(dbFile, dir, now = Date.now()) {
  mkdirSync(dir, { recursive: true });
  const day = new Date(now).toISOString().slice(0, 10);
  const out = join(dir, `schedmate-${day}.db`);
  rmSync(out, { force: true });
  const db = new DatabaseSync(dbFile, { readOnly: true });
  try { db.prepare('VACUUM INTO ?').run(out); } finally { db.close(); }
  const cutoff = new Date(now - RETENTION_DAYS * DAY).toISOString().slice(0, 10);
  const pruned = listBackups(dir).filter(b => b.day <= cutoff);
  for (const b of pruned) rmSync(b.file);
  return { file: out, day, bytes: statSync(out).size, pruned: pruned.map(b => b.day) };
}

/** Restore the newest snapshot into a scratch copy, check it, and append the result to the log. */
export function restoreTest(dir, now = Date.now()) {
  const newest = listBackups(dir).pop();
  const result = { at: new Date(now).toISOString(), backup: newest ? newest.day : null, pass: false, checks: {} };
  if (newest) {
    const scratch = join(tmpdir(), `schedmate-restore-${process.pid}-${now}.db`);
    try {
      copyFileSync(newest.file, scratch);
      const db = new DatabaseSync(scratch);
      try {
        result.checks.integrity = db.prepare('PRAGMA integrity_check').get().integrity_check;
        result.checks.pendingMigrations = migrate(db).length; // a restore must already be at the current schema
        const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
        result.checks.rows = Object.fromEntries(tables.map(t => [t, db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get().n]));
        result.pass = result.checks.integrity === 'ok' && tables.includes('accounts');
      } finally { db.close(); }
    } catch (e) {
      result.error = e.message;
    } finally { rmSync(scratch, { force: true }); rmSync(scratch + '-wal', { force: true }); rmSync(scratch + '-shm', { force: true }); }
  } else result.error = 'no backup to restore';
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, LOG), JSON.stringify(result) + '\n');
  return result;
}

/** For the operations page: the backups of the last `days` days and the newest restore test. */
export function backupStatus(dir, now = Date.now(), days = 7) {
  const from = new Date(now - (days - 1) * DAY).toISOString().slice(0, 10);
  const log = existsSync(join(dir, LOG)) ? readFileSync(join(dir, LOG), 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  const last = log.pop() || null;
  return {
    backups: listBackups(dir).filter(b => b.day >= from).map(({ day, bytes }) => ({ day, bytes })),
    lastRestoreTest: last,
    restoreTestCurrent: !!(last && last.pass && now - Date.parse(last.at) <= 7 * DAY),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd, a, b] = process.argv.slice(2);
  let out;
  if (cmd === 'backup' && a && b) out = backup(a, b);
  else if (cmd === 'restore-test' && a) out = restoreTest(a);
  else if (cmd === 'status' && a) out = backupStatus(a);
  else { console.error('usage: node server/backup.mjs backup <db> <dir> | restore-test <dir> | status <dir>'); process.exit(2); }
  console.log(JSON.stringify(out, null, 2));
  if (cmd === 'restore-test' && !out.pass) process.exit(1);
}
