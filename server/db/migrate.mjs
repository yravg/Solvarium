// Database open + migrations runner. node:sqlite (built into Node 24), no dependency.
// Usage: node server/db/migrate.mjs <file.db>   (a fresh database migrates with this one command)
// ponytail: SQLite serialises writers with BEGIN IMMEDIATE; the Postgres port (D1) takes SELECT ... FOR UPDATE on the account row instead.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';

const DIR = fileURLToPath(new URL('./migrations/', import.meta.url));

export function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, at TEXT NOT NULL)');
  const done = new Set(db.prepare('SELECT name FROM schema_migrations').all().map(r => r.name));
  const applied = [];
  for (const f of readdirSync(DIR).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    tx(db, () => {
      db.exec(readFileSync(DIR + f, 'utf8'));
      db.prepare('INSERT INTO schema_migrations (name, at) VALUES (?, ?)').run(f, new Date().toISOString());
    });
    applied.push(f);
  }
  return applied;
}

export function openDb(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
  migrate(db);
  return db;
}

// One write transaction: the write lock is taken at BEGIN, so a read-check-write inside fn cannot race.
export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const out = fn(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const db = new DatabaseSync(process.argv[2] || 'schedmate.db');
  console.log('applied:', migrate(db).join(', ') || 'nothing (up to date)');
  db.close();
}
