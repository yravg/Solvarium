#!/usr/bin/env node
// Restore the newest backup into a scratch database and check it (server/backup.mjs restoreTest: integrity, schema current,
// every table readable, scratch deleted), then compare row counts per table with the live database.
//   node tools/restore-test.mjs <backup-dir> [<db file>]      (no db file: only the restore checks; PostgreSQL uses DATABASE_URL)
// Run it right after tools/backup-db.mjs: rows written to the live database since the backup show up as a mismatch.
// shortcut: the live-count comparison is SQLite only (read-only handle); PostgreSQL gets the restore checks and the counts in the output, upgrade when D1 hosting is final.
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { restoreTest } from '../server/backup.mjs';

export function liveCounts(file) {
  const c = new DatabaseSync(resolve(file), { readOnly: true });
  try {
    const out = {};
    for (const { name } of c.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()) out[name] = Number(c.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n);
    return out;
  } finally { c.close(); }
}

export async function restoreCheck(dir, file) {
  const r = await restoreTest(resolve(dir));
  const mismatch = [];
  if (file && r.checks.rows) {
    const live = liveCounts(file);
    for (const [t, n] of Object.entries(live)) if (r.checks.rows[t] !== n) mismatch.push({ table: t, live: n, restored: r.checks.rows[t] ?? null });
  }
  return { ...r, mismatch, pass: r.pass && mismatch.length === 0 };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [dir, file] = process.argv.slice(2);
  if (!dir) { console.error('usage: node tools/restore-test.mjs <backup-dir> [<db file>]'); process.exit(2); }
  const out = await restoreCheck(dir, file);
  console.log(JSON.stringify(out, null, 2));
  process.exit(out.pass ? 0 : 1);
}
