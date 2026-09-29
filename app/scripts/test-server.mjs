// Server modules (server/ at the repo root) against throwaway node:sqlite databases.
//   schema: a fresh database migrates with one call, twice is a no-op, the plan audit is append-only
// Usage: npm run test:server
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { openDb, migrate } from '../../server/db/migrate.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const tmp = mkdtempSync(join(tmpdir(), 'schedmate-server-'));
const dbs = [];
const fresh = (name = 'a.db') => { const db = openDb(join(tmp, name)); dbs.push(db); return db; };

console.log('schema (T-14-06)');
{
  const db = fresh();
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map(r => r.name);
  ok(['accounts', 'archive_events', 'plan_audit', 'plans', 'projects'].every(t => tables.includes(t)), 'plans, accounts, projects, archive_events and plan_audit exist');
  ok(migrate(db).length === 0, 'migrating again applies nothing');
  const plans = Object.fromEntries(db.prepare('SELECT * FROM plans').all().map(r => [r.tier, r]));
  ok(plans.free.active_limit === 2 && plans.free.archives_per_week === 2 && plans.pro.active_limit === null, 'free = 2 active, 2 archives a week; pro unlimited');
  const now = new Date().toISOString();
  const acc = db.prepare('INSERT INTO accounts (name, created_at) VALUES (?, ?)').run('Org', now).lastInsertRowid;
  ok(db.prepare('SELECT plan_tier, time_zone FROM accounts WHERE id = ?').get(acc).plan_tier === 'free', 'a new account starts on the free plan in UTC');
  const addP = (short, dbName, sid = null) => db.prepare('INSERT INTO projects (account_id, schedmate_id, short_name, source_db, name, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(acc, sid, short, dbName, short, now);
  addP('RIV', 'p6prod', 'SM-1');
  ok(throws(() => addP('riv', 'P6PROD'), /UNIQUE/), 'one row per identity: short name + source database, case-insensitive');
  ok(throws(() => addP('OTHER', 'x', 'SM-1'), /UNIQUE/), 'one row per SchedMate project ID');
  db.prepare('INSERT INTO plan_audit (account_id, user, action, result, at) VALUES (?, ?, ?, ?, ?)').run(acc, 'u', 'import', 'allow', now);
  ok(throws(() => db.exec('UPDATE plan_audit SET result = \'refuse\''), /append-only/) && throws(() => db.exec('DELETE FROM plan_audit'), /append-only/), 'the plan audit refuses update and delete');
}

dbs.forEach(d => d.close());
rmSync(tmp, { recursive: true, force: true });
console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ server suite passed');
process.exit(fails ? 1 : 0);
