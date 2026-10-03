// Database backups (T-11-03): a daily snapshot with 30-day retention and a weekly restore test.
// Runbook and schedule: docs/ops/restore.md. Two databases, one tool:
//   SQLite      node:sqlite's VACUUM INTO writes a consistent copy while the API keeps serving (WAL mode); file schedmate-YYYY-MM-DD.db.
//   PostgreSQL  pg_dump (custom format, one consistent snapshot while the API keeps serving); file schedmate-YYYY-MM-DD.dump.
//               The restore test loads the newest dump into a throwaway database with pg_restore, checks every table is
//               readable and the schema is current, and drops it. Needs the postgresql-client tools (pg_dump, pg_restore) on
//               the host, and a role that may CREATE DATABASE for the restore test. The password never goes on a command
//               line: it is handed to pg_dump / pg_restore in PG* environment variables.
//   node server/backup.mjs backup [<db file>] <backup dir>    daily: snapshot, then prune past 30 days
//                                                             (no db file: the postgres DATABASE_URL in the environment)
//   node server/backup.mjs restore-test <backup dir>          weekly: restore the newest snapshot and check it
//   node server/backup.mjs status <backup dir>                backups and the last restore test, as JSON
// ponytail: snapshots stay on the same host; copy the backup dir off the box (D1 hosting) when it is chosen.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, rmSync, statSync, copyFileSync, appendFileSync, readFileSync, existsSync, renameSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { migrate, migrationIds } from './db/migrate.mjs';
import { isPgUrl } from './db/index.mjs';
import { openPostgres } from './db/postgres.mjs';
import { openSqlite } from './db/sqlite.mjs';

export const RETENTION_DAYS = 30;
const NAME = /^schedmate-(\d{4}-\d{2}-\d{2})\.(db|dump)$/;
const LOG = 'restore-tests.jsonl';
const DAY = 86400000;
const PG_TIMEOUT = 30 * 60000;

export function listBackups(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).map(f => NAME.exec(f)).filter(Boolean)
    .map(m => ({ file: join(dir, m[0]), day: m[1], kind: m[2] === 'dump' ? 'postgres' : 'sqlite', bytes: statSync(join(dir, m[0])).size }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

// ---- PostgreSQL helpers: connection settings from the URL into PG* variables (never on a command line)
export function pgEnv(url) {
  const u = new URL(url);
  const env = { ...process.env };
  delete env.DATABASE_URL;
  Object.assign(env, { PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGDATABASE: decodeURIComponent(u.pathname.slice(1)) });
  if (u.password) env.PGPASSWORD = decodeURIComponent(u.password);
  const ssl = u.searchParams.get('sslmode'); if (ssl) env.PGSSLMODE = ssl;
  return env;
}
const withDb = (url, name) => { const u = new URL(url); u.pathname = '/' + encodeURIComponent(name); return u.toString(); };
const tool = (name) => (process.env.PG_BIN_DIR ? join(process.env.PG_BIN_DIR, name) : name); // PG_BIN_DIR: e.g. /usr/lib/postgresql/16/bin
const run = (file, args, env) => new Promise((resolve, reject) => {
  execFile(tool(file), args, { env, timeout: PG_TIMEOUT, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (!err) return resolve(stdout);
    reject(new Error(err.code === 'ENOENT' ? `${file} not found: install the postgresql-client package (or set PG_BIN_DIR)` : `${file} failed: ${String(stderr || err.message).trim().split('\n').slice(-3).join(' | ')}`));
  });
});

/** One snapshot per UTC day (a second run that day replaces it), then drop snapshots older than the retention.
 *  target: a SQLite file, or a postgres:// URL (opts.schema limits the dump to one schema, for tests). */
export async function backup(target, dir, now = Date.now(), opts = {}) {
  mkdirSync(dir, { recursive: true });
  const day = new Date(now).toISOString().slice(0, 10);
  const pg = isPgUrl(target);
  const out = join(dir, `schedmate-${day}.${pg ? 'dump' : 'db'}`);
  rmSync(out, { force: true });
  if (pg) {
    const part = out + '.partial'; // a failed dump never looks like a backup
    rmSync(part, { force: true });
    try {
      await run('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', ...(opts.schema ? ['--schema', opts.schema] : []), '--file', part], pgEnv(target));
      renameSync(part, out);
    } finally { rmSync(part, { force: true }); }
  } else {
    const db = new DatabaseSync(target, { readOnly: true });
    try { db.prepare('VACUUM INTO ?').run(out); } finally { db.close(); }
  }
  const cutoff = new Date(now - RETENTION_DAYS * DAY).toISOString().slice(0, 10);
  const pruned = listBackups(dir).filter(b => b.day <= cutoff);
  for (const b of pruned) rmSync(b.file);
  return { file: out, day, kind: pg ? 'postgres' : 'sqlite', bytes: statSync(out).size, pruned: pruned.map(b => b.day) };
}

async function checkSqlite(file, result, now) {
  const scratch = join(tmpdir(), `schedmate-restore-${process.pid}-${now}.db`);
  try {
    copyFileSync(file, scratch);
    const h = openSqlite(scratch); // the same driver the API uses, on the scratch copy
    try {
      result.checks.integrity = h.raw.prepare('PRAGMA integrity_check').get().integrity_check;
      result.checks.pendingMigrations = (await migrate(h)).length; // a restore must already be at the current schema
      const tables = await h.tables();
      result.checks.rows = {};
      for (const t of tables) result.checks.rows[t] = (await h.get(`SELECT COUNT(*) AS n FROM "${t}"`)).n;
      result.pass = result.checks.integrity === 'ok' && tables.includes('accounts');
    } finally { await h.close(); }
  } finally { rmSync(scratch, { force: true }); rmSync(scratch + '-wal', { force: true }); rmSync(scratch + '-shm', { force: true }); }
}

async function checkPostgres(file, result, now, url) {
  if (!isPgUrl(url)) throw new Error('the newest backup is a PostgreSQL dump: set DATABASE_URL (a role that may create a database) for the restore test');
  const scratchName = `schedmate_restore_${process.pid}_${now}`;
  const admin = await openPostgres(url, { max: 1 });
  try {
    await admin.exec(`CREATE DATABASE ${scratchName}`);
    try {
      await run('pg_restore', ['--no-owner', '--no-privileges', '--exit-on-error', '--dbname', scratchName, file], { ...pgEnv(url), PGDATABASE: scratchName });
      const scratch = await openPostgres(withDb(url, scratchName), { max: 1 });
      try {
        const tables = await scratch.all("SELECT schemaname AS s, tablename AS t FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1, 2");
        const rows = {};
        for (const { s, t } of tables) rows[t] = (await scratch.get(`SELECT COUNT(*) AS n FROM "${s}"."${t}"`)).n; // every table readable
        result.checks.integrity = 'ok'; // pg_restore finished with --exit-on-error and every table answers a count
        const sm = tables.find(x => x.t === 'schema_migrations');
        const have = new Set(sm ? (await scratch.all(`SELECT name FROM "${sm.s}"."schema_migrations"`)).map(r => r.name) : []);
        result.checks.pendingMigrations = migrationIds().filter(id => !have.has(id)).length; // a restore must already be at the current schema
        result.checks.rows = rows;
        result.pass = 'accounts' in rows && !!sm;
      } finally { await scratch.close(); }
    } finally { await admin.exec(`DROP DATABASE IF EXISTS ${scratchName} WITH (FORCE)`).catch(() => {}); }
  } finally { await admin.close(); }
}

/** Restore the newest snapshot into a scratch copy, check it, and append the result to the log.
 *  opts.url: the PostgreSQL server for a .dump (default DATABASE_URL). */
export async function restoreTest(dir, now = Date.now(), opts = {}) {
  const newest = listBackups(dir).pop();
  const result = { at: new Date(now).toISOString(), backup: newest ? newest.day : null, kind: newest ? newest.kind : null, pass: false, checks: {} };
  if (newest) {
    try {
      if (newest.kind === 'postgres') await checkPostgres(newest.file, result, now, opts.url || process.env.DATABASE_URL);
      else await checkSqlite(newest.file, result, now);
    } catch (e) {
      result.error = e.message;
    }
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
  const usage = () => { console.error('usage: node server/backup.mjs backup [<db file>] <dir> | restore-test <dir> | status <dir>   (PostgreSQL: DATABASE_URL in the environment)'); process.exit(2); };
  let out;
  if (cmd === 'backup' && a) {
    const env = process.env.DATABASE_URL;
    if (!b && !isPgUrl(env)) usage();
    out = await backup(b ? a : env, b || a).catch((e) => { console.error(e.message); process.exit(1); });
  } else if (cmd === 'restore-test' && a) out = await restoreTest(a);
  else if (cmd === 'status' && a) out = backupStatus(a);
  else usage();
  console.log(JSON.stringify(out, null, 2));
  if (cmd === 'restore-test' && !out.pass) process.exit(1);
}
