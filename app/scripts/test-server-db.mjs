// The database layer (server/db): the same calls and the same behaviour on SQLite and on PostgreSQL.
// SQLite by default; a private schema of a real PostgreSQL when DATABASE_URL is a postgres:// URL (npm run test:server-pg).
//   transactions (commit, rollback, calls on the outer db join the transaction), the account row lock, migrations
//   (one list and the same ids on both, a concurrent start runs each once), "user" quoting, bad ids, target choice.
// Usage: npm run test:server-db
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { openDb, openTestDb, isPgUrl, databaseTarget } from '../../server/db/index.mjs';
import { openPostgres } from '../../server/db/postgres.mjs';
import { migrate, migrationIds } from '../../server/db/migrate.mjs';

const PG = isPgUrl(process.env.DATABASE_URL);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// A port the OS says is free right now. A fixed or pid-derived port collides with whatever else a busy runner holds.
const freePort = () => new Promise((resolve, reject) => {
  const s = createServer(); s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
});
const failsWith = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
const NOW = '2026-10-03T00:00:00.000Z';
console.log('database: ' + (PG ? 'PostgreSQL (private schema)' : 'SQLite'));

console.log('target choice');
{
  ok(databaseTarget('x.db', {}) === 'x.db' && databaseTarget(undefined, {}) === 'schedmate.db', 'no DATABASE_URL: the SQLite file given (default schedmate.db)');
  ok(databaseTarget('x.db', { DATABASE_URL: 'postgres://u:p@h/d' }) === 'postgres://u:p@h/d' && databaseTarget('x.db', { DATABASE_URL: 'postgresql://u@h/d' }) === 'postgresql://u@h/d', 'a postgres:// or postgresql:// DATABASE_URL wins');
  ok(databaseTarget('x.db', { DATABASE_URL: 'sqlite:whatever' }) === 'x.db' && !isPgUrl('') && !isPgUrl(':memory:'), 'anything else stays SQLite');
}

const db = await openTestDb({ max: 8 });
const acct = async (h, name) => (await h.get('INSERT INTO accounts (name, created_at) VALUES (?, ?) RETURNING id', name, NOW)).id;
const accounts = async (name) => (await db.get('SELECT COUNT(*) AS n FROM accounts' + (name ? ' WHERE name = ?' : ''), ...(name ? [name] : []))).n;

console.log('statements');
{
  ok(db.dialect === (PG ? 'postgres' : 'sqlite') && db.forUpdate === (PG ? ' FOR UPDATE' : ''), 'the handle says which dialect it is');
  const id = await acct(db, 'first');
  ok(Number.isInteger(id) && id >= 1, 'INSERT ... RETURNING id gives the new id as a number');
  ok((await db.run('UPDATE accounts SET name = ? WHERE id = ?', 'first!', id)).changes === 1 && (await db.run('UPDATE accounts SET name = ? WHERE id = ?', 'x', -1)).changes === 0, 'run() reports the rows changed');
  ok((await db.get('SELECT name FROM accounts WHERE id = ?', -1)) === undefined && (await db.all('SELECT name FROM accounts WHERE id = ?', -1)).length === 0, 'get() of nothing is undefined, all() is []');
  ok(typeof (await db.get('SELECT COUNT(*) AS n FROM accounts')).n === 'number' && typeof (await db.get('SELECT COALESCE(SUM(active_limit), 0) AS n FROM plans')).n === 'number', 'COUNT and SUM come back as numbers, not strings');
  const e = await failsWith(() => db.run('INSERT INTO plans (tier) VALUES (?)', 'free'));
  ok(!!e && db.isUnique(e), 'a duplicate key is recognised by isUnique()');
  ok(await db.get("SELECT 'a?b' AS q, ? AS p", 7).then(r => r.q === 'a?b' && Number(r.p) === 7), 'a ? inside a quoted string is not a placeholder');
  await db.run('INSERT INTO plan_audit (account_id, "user", action, result, at) VALUES (?, ?, ?, ?, ?)', id, 'ana@example.com', 'import', 'allow', NOW);
  ok((await db.get('SELECT "user" AS u FROM plan_audit WHERE account_id = ?', id)).u === 'ana@example.com', 'the reserved word "user" is quoted and reads back what was written (not the database role)');
  ok((await db.get('SELECT * FROM plan_audit WHERE account_id = ?', id)).user === 'ana@example.com', 'SELECT * names the column user');
  ok(await db.get('SELECT id FROM accounts WHERE id = ?', Number('abc')) === undefined && await db.get('SELECT id FROM accounts WHERE id = ?', 99999999999999) === undefined, 'a non-numeric or out-of-range id finds nothing (404), never a 500');
  const tables = await db.tables(), cols = await db.columns('audit_log');
  ok(tables.includes('audit_log') && !tables.includes('sqlite_sequence') && cols.includes('user') && cols[0] === 'id', 'tables() and columns() work the same on both');
}

console.log('transactions');
{
  const before = await accounts();
  const out = await db.tx(async (t) => { await acct(t, 'kept'); return 'value'; });
  ok(out === 'value' && await accounts() === before + 1, 'tx commits when the function returns and passes its result on');
  const e = await failsWith(() => db.tx(async (t) => { await acct(t, 'gone'); throw new Error('boom'); }));
  ok(e && e.message === 'boom' && await accounts('gone') === 0, 'tx rolls back when the function throws, and rethrows');
  const e2 = await failsWith(() => db.tx(async () => { await acct(db, 'gone2'); throw new Error('boom2'); })); // the OUTER db, inside the transaction
  ok(e2 && await accounts('gone2') === 0, 'a call on the outer db inside tx joins the transaction (rolls back with it)');
  const e3 = await failsWith(() => db.tx(async (t) => { await t.run('INSERT INTO plans (tier) VALUES (?)', 'free'); }));
  ok(e3 && db.isUnique(e3), 'a failed statement inside tx fails the transaction');
  ok(await db.tx(async (t) => t.tx(async (t2) => (await acct(t2, 'nested')) > 0)) && await accounts('nested') === 1, 'a nested tx call is one flat transaction');
  // another statement, started OUTSIDE the transaction, never sees what a rolled-back transaction wrote
  let release; const gate = new Promise(r => { release = r; });
  const outside = (async () => { await gate; return accounts('phantom'); })();
  await failsWith(() => db.tx(async (t) => { await acct(t, 'phantom'); release(); await sleep(60); throw new Error('rollback'); }));
  ok(await outside === 0 && await accounts('phantom') === 0, 'a statement running beside a transaction never sees its uncommitted rows');
}

console.log('the account row lock');
{
  const a = await acct(db, 'lock A'), b = await acct(db, 'lock B');
  const log = [];
  const holder = (name, id, ms) => db.tx(async (t) => { await t.lockAccount(id); log.push(name + ':in'); await sleep(ms); log.push(name + ':out'); });
  await Promise.all([holder('1', a, 150), sleep(30).then(() => holder('2', a, 10))]);
  ok(log.join() === '1:in,1:out,2:in,2:out', 'two transactions on one account run one after the other: ' + log.join(' '));
  if (PG) {
    log.length = 0;
    await Promise.all([holder('1', a, 200), sleep(30).then(() => holder('2', b, 10))]);
    ok(log.join() === '1:in,2:in,2:out,1:out', 'PostgreSQL: a different account is not blocked (row lock, not a table lock): ' + log.join(' '));
  }
  ok(await db.tx(async (t) => { await t.lockAccount(999999); await t.lockAccount(NaN); return 'ok'; }) === 'ok', 'locking an account that does not exist is harmless');
}

console.log('migrations');
{
  const ids = migrationIds();
  ok(ids.length >= 11 && ids[0] === '001-plans.sql' && ids.every((id, i) => i === 0 || ids[i - 1] < id), 'one ordered list, ids are the .sql file names: ' + ids.length + ' migrations');
  const done = (await db.all('SELECT name FROM schema_migrations ORDER BY name')).map(r => r.name);
  ok(done.join() === ids.join(), 'schema_migrations holds exactly those ids on this database');
  ok((await migrate(db)).length === 0, 'migrating again applies nothing');
  await db.run("INSERT INTO users (id, email, created_at) VALUES ('u1', 'a@b.c', ?)", NOW);
  const ac = await acct(db, 'rec');
  const rec = (kind) => db.run('INSERT INTO records (account_id, kind, id, data, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)', ac, kind, 'x', '{}', 'u1', NOW);
  const bad = await failsWith(() => rec('nonsense'));
  ok(!!bad && /check/i.test(bad.message), 'the records kind CHECK is in force: an unknown kind is refused');
  ok(await failsWith(() => rec('setting')) === null && await failsWith(() => rec('benchmark')) === null, "'setting' (009) and 'benchmark' (008) are accepted kinds");
  if (PG) {
    // two processes starting at once on a new schema: the advisory lock makes each migration run once, nobody fails
    const schema = 'smconc_' + Math.random().toString(36).slice(2, 10);
    const opens = await Promise.all([1, 2, 3, 4].map(() => openDb(process.env.DATABASE_URL, { schema })));
    const rows = await opens[0].all('SELECT name FROM schema_migrations ORDER BY name');
    ok(rows.length === ids.length && new Set(rows.map(r => r.name)).size === ids.length, '4 concurrent first starts on one new schema: every migration recorded once, no error');
    await opens[0].exec(`DROP SCHEMA ${schema} CASCADE`);
    for (const o of opens) await o.close();
  }
}

console.log('team chat schema (044)');
{
  const org = await acct(db, 'teamchat org');
  await db.run("INSERT INTO users (id, email, created_at) VALUES ('tc-u', 'tc@example.com', ?)", NOW);
  const team = await db.get("INSERT INTO tc_teams (id, org_id, app, scope_ref, name, created_at) VALUES ('tm1', ?, 'solvarium', 'project:p1', 'Project one', ?) RETURNING id", org, NOW);
  ok(team && team.id === 'tm1', 'tc_teams accepts one project team');
  const again = await failsWith(() => db.run("INSERT INTO tc_teams (id, org_id, app, scope_ref, name, created_at) VALUES ('tm2', ?, 'solvarium', 'project:p1', 'Project one again', ?)", org, NOW));
  ok(!!again && db.isUnique(again), 'one team per project: (org, app, scope_ref) is unique');
  await db.run("INSERT INTO tc_channels (id, team_id, kind, name, created_by, created_at) VALUES ('ch1', 'tm1', 'public', 'general', 'tc-u', ?)", NOW);
  await db.run("INSERT INTO tc_channel_members (channel_id, user_id, role) VALUES ('ch1', 'tc-u', 'admin')");
  await db.run("INSERT INTO tc_posts (id, channel_id, user_id, body, client_msg_id, created_at) VALUES ('post1', 'ch1', 'tc-u', 'hello', 'client-1', ?)", NOW);
  const dup = await failsWith(() => db.run("INSERT INTO tc_posts (id, channel_id, user_id, body, client_msg_id, created_at) VALUES ('post2', 'ch1', 'tc-u', 'again', 'client-1', ?)", NOW));
  ok(!!dup && db.isUnique(dup), 'client_msg_id is unique per channel and user');
  const replay = await db.get('SELECT id FROM tc_posts WHERE channel_id = ? AND user_id = ? AND client_msg_id = ?', 'ch1', 'tc-u', 'client-1');
  ok(replay && replay.id === 'post1', 'the first post is the one a replay finds');
  const blank = await db.run("INSERT INTO tc_posts (id, channel_id, user_id, body, created_at) VALUES ('post3', 'ch1', 'tc-u', 'no client id', ?)", NOW);
  ok(blank.changes === 1, 'a post with no client_msg_id is stored');
  const long = await failsWith(() => db.run("INSERT INTO tc_posts (id, channel_id, user_id, body, created_at) VALUES ('post4', 'ch1', 'tc-u', ?, ?)", 'x'.repeat(4001), NOW));
  ok(!!long && /check/i.test(long.message), 'a post body over 4,000 characters is refused');
  const badKind = await failsWith(() => db.run("INSERT INTO tc_channels (id, team_id, kind, created_at) VALUES ('ch-bad', 'tm1', 'room', ?)", NOW));
  ok(!!badKind && /check/i.test(badKind.message), 'a channel kind outside public, private, dm and gdm is refused');
  await db.run("INSERT INTO tc_guests (id, org_id, email, external_org, invited_by, expires_at, status, created_at) VALUES ('g1', ?, 'guest@example.com', 'Vendor: Example', 'tc-u', ?, 'invited', ?)", org, '2027-02-13T00:00:00.000Z', NOW);
  await db.run("INSERT INTO tc_push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at) VALUES ('ps1', 'tc-u', 'https://push.example/1', 'k', 'a', ?)", NOW);
  await db.run("INSERT INTO tc_hosting (org_id, mode, updated_at) VALUES (?, 'A', ?)", org, NOW);
  const badMode = await failsWith(() => db.run("UPDATE tc_hosting SET mode = 'D' WHERE org_id = ?", org));
  ok(!!badMode && /check/i.test(badMode.message), 'a hosting mode outside A, B and C is refused');
  await db.run("INSERT INTO tc_bridge_map (id, org_id, local_kind, local_id, direction) VALUES ('b1', ?, 'channel', 'ch1', 'notify')", org);
  const tables = await db.tables();
  ok(['tc_teams', 'tc_channels', 'tc_channel_members', 'tc_posts', 'tc_thread_follow', 'tc_reactions', 'tc_files', 'tc_pins', 'tc_saves', 'tc_guests', 'tc_push_subscriptions', 'tc_hosting', 'tc_bridge_map'].every(n => tables.includes(n)), 'every tc_ table from the migration is present');
}

console.log('append-only tables');
{
  const ac = await acct(db, 'audit');
  await db.run('INSERT INTO account_audit (account_id, actor, action, at) VALUES (?, ?, ?, ?)', ac, 'u', 'export', NOW);
  const a = await failsWith(() => db.run("UPDATE account_audit SET actor = 'x'")), d = await failsWith(() => db.run('DELETE FROM account_audit'));
  ok(a && /append-only/.test(a.message) && d && /append-only/.test(d.message), 'account_audit refuses UPDATE and DELETE (trigger) on both databases');
}

console.log('command line entry points');
{
  const root = fileURLToPath(new URL('../../server/', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'schedmate-cli-'));
  let target, cleanup = async () => {}, env = { ...process.env, DATABASE_URL: '' };
  if (PG) { // a whole throwaway database, as in production (the public schema)
    const name = 'schedmate_cli_' + process.pid, admin = await openPostgres(process.env.DATABASE_URL, { max: 1 });
    await admin.exec(`CREATE DATABASE ${name}`);
    const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + name;
    env = { ...process.env, DATABASE_URL: u.toString() }; target = [];
    cleanup = async () => { await admin.exec(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`).catch(() => {}); await admin.close(); };
  } else target = [join(dir, 'cli.db')];
  try {
    const first = execFileSync(process.execPath, ['--no-warnings', root + 'db/migrate.mjs', ...target], { env, encoding: 'utf8' });
    const second = execFileSync(process.execPath, ['--no-warnings', root + 'db/migrate.mjs', ...target], { env, encoding: 'utf8' });
    ok(first.startsWith('applied: 001-plans.sql') && first.includes('011-audit-log.sql') && /nothing \(up to date\)/.test(second), 'node server/db/migrate.mjs applies every migration once, then says it is up to date');
    // the API process itself: node server/index.mjs picks the database from DATABASE_URL, else the file argument
    const port = await freePort();
    const child = spawn(process.execPath, ['--no-warnings', root + 'index.mjs', ...target], { env: { ...env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
    let health = null;
    for (let i = 0; i < 50 && !health; i++) { await sleep(150); health = await fetch(`http://127.0.0.1:${port}/health`).then(r => r.json()).catch(() => null); }
    await new Promise(r => { child.once('exit', r); child.kill(); }); // Windows keeps the SQLite file locked until the child is gone
    ok(health && health.ok === true && out.includes(PG ? '(postgres)' : '(sqlite)'), 'node server/index.mjs starts on ' + (PG ? 'PostgreSQL (DATABASE_URL)' : 'the SQLite file') + ' and answers /health: ' + out.trim().split('\n')[0]);
  } finally { await cleanup(); rmSync(dir, { recursive: true, force: true }); }
}

const schema = db.schema;
await db.close();
if (PG) {
  const admin = await openDb(process.env.DATABASE_URL, { schema: 'public', migrate: false }).catch(() => null);
  if (admin) {
    const left = await admin.all('SELECT schema_name FROM information_schema.schemata WHERE schema_name = ?', schema);
    ok(left.length === 0, 'closing a scratch database drops its schema');
    await admin.close();
  }
}
console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ database layer suite passed');
process.exit(fails ? 1 : 0);
