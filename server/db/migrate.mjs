// Migrations runner, one list for both databases. The list is the NNN-name.sql files in migrations/ (SQLite
// dialect, and the ids stored in schema_migrations). Where PostgreSQL needs different SQL (identity columns,
// trigger functions, ALTER CONSTRAINT, the reserved word "user") the file has a twin NNN-name.pg.sql, which
// PostgreSQL runs instead; every other file runs as is on both. Add a migration = add the .sql (and a .pg.sql only
// if the dialects differ). The driver layer is db/index.mjs; openDb is re-exported here for the old import path.
// Usage: node server/db/migrate.mjs [file.db]      or      DATABASE_URL=postgres://... node server/db/migrate.mjs
import { readdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';

const DIR = fileURLToPath(new URL('./migrations/', import.meta.url));

export const migrationIds = () => readdirSync(DIR).filter(f => /^\d+-.+\.sql$/.test(f) && !f.endsWith('.pg.sql')).sort();

/** Apply every migration the database has not seen, in one transaction (PostgreSQL: under an advisory lock so two
 *  starting processes cannot both run them). Returns the ids applied. */
export async function migrate(db) {
  return db.tx(async (t) => {
    if (t.dialect === 'postgres') await t.get("SELECT pg_advisory_xact_lock(hashtext(current_schema() || ':schedmate-migrate'))");
    await t.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, at TEXT NOT NULL)');
    const done = new Set((await t.all('SELECT name FROM schema_migrations')).map(r => r.name));
    const applied = [];
    for (const f of migrationIds()) {
      if (done.has(f)) continue;
      const pg = f.replace(/\.sql$/, '.pg.sql');
      const sql = t.dialect === 'postgres' && readdirSync(DIR).includes(pg) ? readFileSync(DIR + pg, 'utf8') : readFileSync(DIR + f, 'utf8');
      await t.exec(sql);
      await t.run('INSERT INTO schema_migrations (name, at) VALUES (?, ?)', f, new Date().toISOString());
      applied.push(f);
    }
    return applied;
  });
}

// index.mjs imports migrate() from here and this file imports index.mjs back: a cycle, safe because each only uses
// the other's functions after both modules have loaded (a static import here, never a top-level await on it).
import { openDb, databaseTarget } from './index.mjs';
export { openDb, databaseTarget };

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const db = await openDb(databaseTarget(process.argv[2]), { migrate: false });
  console.log('applied:', (await migrate(db)).join(', ') || 'nothing (up to date)');
  await db.close();
}
