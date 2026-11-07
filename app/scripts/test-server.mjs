// Server modules (server/ at the repo root) against throwaway databases: node:sqlite files by default, a private
// schema of a real PostgreSQL when DATABASE_URL is a postgres:// URL (npm run test:server-pg). Same assertions on both.
//   schema: a fresh database migrates with one call, twice is a no-op, the plan audit is append-only
//   plan limit, archives, downgrade, webhooks, and the races (plan step 3.2): parallel imports never pass the limit
// Usage: npm run test:server
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { openDb, openTestDb, isPgUrl } from '../../server/db/index.mjs';
import { migrate } from '../../server/db/migrate.mjs';
import { importProject, archiveProject, unarchiveProject, planStatus, auditLog, setPlan, isReadOnly } from '../../server/plans.mjs';
import { Worker } from 'worker_threads';
import { sandboxProvider, handleWebhook, billingSummary } from '../../server/billing.mjs';

const PG = isPgUrl(process.env.DATABASE_URL);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const throws = async (fn, re) => { try { await fn(); return false; } catch (e) { return re.test(e.message); } };
const tmp = mkdtempSync(join(tmpdir(), 'schedmate-server-'));
const dbs = [];
// SQLite: a file (the race below opens it from two threads). PostgreSQL: a private schema, dropped on close.
// seeded = true keeps the migrated limits (20 on every plan); otherwise free is pinned to 2 so the archive / pending / downgrade cases stay small.
const fresh = async (name = 'a.db', opts = {}, seeded = false) => { const db = PG ? await openTestDb(opts) : await openDb(join(tmp, name)); dbs.push(db); if (!seeded) await db.run("UPDATE plans SET active_limit = 2 WHERE tier = 'free'"); return db; };
const count = async (db, sql, ...p) => (await db.get(sql, ...p)).n;
console.log(PG ? 'database: PostgreSQL (private schema per suite)' : 'database: SQLite');

console.log('schema (T-14-06)');
{
  const db = await fresh('a.db', {}, true);
  const tables = await db.tables();
  ok(['accounts', 'archive_events', 'plan_audit', 'plans', 'projects'].every(t => tables.includes(t)), 'plans, accounts, projects, archive_events and plan_audit exist');
  ok((await migrate(db)).length === 0, 'migrating again applies nothing');
  const plans = Object.fromEntries((await db.all('SELECT * FROM plans')).map(r => [r.tier, r]));
  ok(plans.free.active_limit === 20 && plans.free.archives_per_week === 2 && plans.pro.active_limit === 20 && plans.pro.archives_per_week === null && plans.plus.active_limit === 20 && plans.plus.archives_per_week === null && plans.team.active_limit === null, 'migration 038: free, plus and pro hold 20 active projects, free keeps 2 archives a week, plus and pro have no archive limit, team unchanged');
  const now = new Date().toISOString();
  const acc = (await db.get('INSERT INTO accounts (name, created_at) VALUES (?, ?) RETURNING id', 'Org', now)).id;
  const a0 = await db.get('SELECT plan_tier, time_zone FROM accounts WHERE id = ?', acc);
  ok(a0.plan_tier === 'free' && a0.time_zone === 'UTC', 'a new account starts on the free plan in UTC');
  const addP = (short, dbName, sid = null) => db.run('INSERT INTO projects (account_id, schedmate_id, short_name, source_db, name, created_at) VALUES (?, ?, ?, ?, ?, ?)', acc, sid, short, dbName, short, now);
  await addP('RIV', 'p6prod', 'SM-1');
  ok(await throws(() => addP('riv', 'P6PROD'), /UNIQUE|unique/), 'one row per identity: short name + source database, case-insensitive');
  ok(await throws(() => addP('OTHER', 'x', 'SM-1'), /UNIQUE|unique/), 'one row per SchedMate project ID');
  await db.run('INSERT INTO plan_audit (account_id, "user", action, result, at) VALUES (?, ?, ?, ?, ?)', acc, 'u', 'import', 'allow', now);
  ok(await throws(() => db.exec('UPDATE plan_audit SET result = \'refuse\''), /append-only/) && await throws(() => db.exec('DELETE FROM plan_audit'), /append-only/), 'the plan audit refuses update and delete');
}

const MON = Date.UTC(2026, 8, 28, 9); // Mon 28/09/2026 09:00
console.log('Plus tier and the 20-project cap online (migration 038)');
{
  const db = await fresh('plus.db', {}, true);
  for (const tier of ['free', 'plus', 'pro']) {
    const acc = Number((await db.get('INSERT INTO accounts (name, created_at) VALUES (?, ?) RETURNING id', 'Cap ' + tier, new Date(MON).toISOString())).id);
    if (tier !== 'free') await setPlan(db, { accountId: acc, user: 'ana', tier, now: MON });
    let allowed = 0;
    for (let i = 1; i <= 20; i++) if ((await importProject(db, { accountId: acc, user: 'ana', identity: { short: 'P' + i, db: 'x' }, name: 'P' + i, now: MON })).allow) allowed++;
    const over = await importProject(db, { accountId: acc, user: 'ana', identity: { short: 'P21', db: 'x' }, name: 'P21', now: MON });
    ok(allowed === 20 && !over.allow && over.code === 'limit' && /20 active projects/.test(over.message), tier + ': 20 imports allowed, the 21st refused (limit)');
  }
}

console.log('limit check at import and un-archive (T-14-07)');
const account = async (db, name = 'Org') => Number((await db.get('INSERT INTO accounts (name, created_at) VALUES (?, ?) RETURNING id', name, new Date(MON).toISOString())).id);
{
  const db = await fresh('b.db');
  const acc = await account(db);
  const imp = (short, o = {}) => importProject(db, { accountId: acc, user: 'ana', identity: { short, db: 'p6prod', ...o }, name: short, now: MON });
  ok((await imp('RIV')).allow && (await imp('DEPOT')).allow, 'two projects import on the free plan');
  const third = await imp('HARB');
  ok(!third.allow && /2 active projects/.test(third.message) && /2 archives left this week/.test(third.message) && /upgrade/.test(third.message), 'a third is refused: states the limit, archives left and upgrade');
  ok(await count(db, 'SELECT count(*) n FROM projects WHERE account_id = ?', acc) === 2, 'no third project row');
  const rev = await imp('riv');
  ok(rev.allow && rev.revisionOf === 1 && (await planStatus(db, acc, MON)).used === 2, 'a new revision of RIV imports on a full account; counter still 2 of 2');
  const renamed = await importProject(db, { accountId: acc, user: 'ana', identity: { short: 'RIV-OCT', db: 'p6prod' }, now: MON });
  ok(!renamed.allow, 'a monthly short-name change without the SchedMate ID is a new identity (refused when full)');
  await db.run("UPDATE projects SET schedmate_id = 'SM-RIV' WHERE id = 1");
  ok((await importProject(db, { accountId: acc, user: 'ana', identity: { short: 'RIV-OCT', db: 'p6prod', schedmateId: 'SM-RIV' }, now: MON })).revisionOf === 1, 'with the SchedMate project ID it stays a revision of RIV');
  ok((await archiveProject(db, { accountId: acc, user: 'ana', projectId: 2, now: MON })).allow && (await planStatus(db, acc, MON)).used === 1, 'archiving frees a slot: 1 of 2');
  ok((await imp('HARB')).allow, 'the next import goes through');
  ok((await archiveProject(db, { accountId: acc, user: 'ana', projectId: 1, now: MON + 3600e3 })).allow, 'second archive this week');
  const a3 = await archiveProject(db, { accountId: acc, user: 'ana', projectId: 3, now: MON + 7200e3 });
  ok(a3.allow && a3.pending && /held until Mon 05\/10\/2026 00:00/.test(a3.message), 'a third archive in the week is ALLOWED, but its slot is held until the Monday 00:00 reset: ' + a3.message);
  const held = await planStatus(db, acc, MON + 7200e3);
  ok(held.used === 0 && held.pending === 1 && held.pendingIds.join() === '3' && held.free === 1 && held.pendingUntil === Date.UTC(2026, 9, 5) && held.resetsAt === Date.UTC(2026, 9, 5) && held.archivesLeft === 0, 'planStatus shows the pending slot (HARB), 1 free of 2, and when the allowance resets (Mon 05/10/2026 00:00 UTC)');
  const un = await unarchiveProject(db, { accountId: acc, user: 'ana', projectId: 2, now: MON + 7200e3 });
  ok(un.allow && (await planStatus(db, acc, MON)).used === 1 && (await planStatus(db, acc, MON)).free === 0, 'un-archive takes the one free slot (the pending one stays held)');
  const noSlot = await unarchiveProject(db, { accountId: acc, user: 'ana', projectId: 1, now: MON + 7200e3 });
  ok(!noSlot.allow && noSlot.code === 'no_slot', 'un-archive with no free slot is refused');
  const newco = await imp('NEWCO');
  ok(!newco.allow && /1 archived project holds a slot until Mon 05\/10\/2026 00:00/.test(newco.message), 'while the slot is pending a new project is refused, and the message says who holds it: ' + newco.message.slice(-60));
  const afterReset = await planStatus(db, acc, Date.UTC(2026, 9, 5, 0, 0));
  ok(afterReset.pending === 0 && afterReset.free === 1 && afterReset.archivesLeft === 2, 'Monday 00:00 releases the slot and resets the allowance');
  const keep = await unarchiveProject(db, { accountId: acc, user: 'ana', projectId: 3, now: MON + 8000e3 });
  ok(keep.allow && /slot kept/.test(keep.message), 'un-archiving the pending project is allowed: it never gave its slot up');
  const log = await auditLog(db, acc);
  ok(log.length === 14 && log.every(r => r.user === 'ana' && r.at) && log.filter(r => r.result === 'refuse').length === 4 && log.filter(r => r.result === 'allow').length === 10, 'every decision is in the plan audit with user and time (10 allow, 4 refuse)');
  ok(log.every(r => r.planTier === 'free') && log.filter(r => r.result === 'refuse').every(r => r.code), 'every decision row carries the plan tier it was made under, and a refusal its code');
}
{
  // two imports at the same moment, with one free slot
  const db = await fresh('race.db');
  const acc = await account(db);
  await importProject(db, { accountId: acc, user: 'ana', identity: { short: 'RIV' }, now: MON });
  const gate = new Int32Array(new SharedArrayBuffer(4));
  // each worker opens its OWN connection to the same database (the SQLite file, or the same PostgreSQL schema)
  const src = `
    const { workerData, parentPort } = require('worker_threads');
    (async () => {
      const { openDb } = await import(workerData.dbIndex);
      const { importProject } = await import(workerData.plans);
      const db = await openDb(workerData.target, workerData.opts);
      Atomics.wait(workerData.gate, 0, 0);
      const r = await importProject(db, { accountId: workerData.acc, user: workerData.user, identity: { short: workerData.user }, now: ${MON} });
      await db.close();
      parentPort.postMessage(r.allow);
    })();`;
  const url = (p) => new URL(p, import.meta.url).href;
  const run = (user) => new Promise((res, rej) => {
    const target = PG ? process.env.DATABASE_URL : join(tmp, 'race.db'), opts = PG ? { schema: db.schema } : {};
    const w = new Worker(src, { eval: true, workerData: { target, opts, acc, user, gate, dbIndex: url('../../server/db/index.mjs'), plans: url('../../server/plans.mjs') } });
    w.on('message', res); w.on('error', rej);
  });
  const both = [run('BOB'), run('CAT')];
  await new Promise(r => setTimeout(r, 500));
  Atomics.store(gate, 0, 1); Atomics.notify(gate, 0);
  const res = await Promise.all(both);
  ok(res.filter(Boolean).length === 1, 'two parallel imports (two connections, two threads) for one slot: exactly one succeeds');
  ok(await count(db, 'SELECT count(*) n FROM projects') === 2, 'exactly one new project');
  const log = (await auditLog(db, acc)).slice(1);
  ok(log.length === 2 && log.filter(r => r.result === 'allow').length === 1 && log.filter(r => r.result === 'refuse').length === 1, 'the audit shows one allow and one refuse');
}
console.log('parallel imports never pass the free-plan limit (plan step 3.2' + (PG ? ', real PostgreSQL row locks' : ', SQLite write lock') + ')');
{
  const N = 24;
  const db = await fresh('race-n.db', { max: N });
  const acc = await account(db);
  const other = await account(db, 'Other org');
  const imp = (a, short, o = {}) => importProject(db, { accountId: a, user: 'u-' + short, identity: { short, db: 'p6prod', ...o }, name: short, now: MON });
  // N different projects at once on an empty free account (limit 2), and 4 for another account in the same burst
  const burst = await Promise.all([...Array.from({ length: N }, (_, i) => imp(acc, 'P' + i)), ...Array.from({ length: 4 }, (_, i) => imp(other, 'Q' + i))]);
  const mine = burst.slice(0, N), theirs = burst.slice(N);
  ok(mine.filter(r => r.allow).length === 2 && mine.filter(r => !r.allow).length === N - 2, `${N} parallel imports of different projects on one free account: exactly 2 allowed, ${N - 2} refused`);
  ok(await count(db, 'SELECT count(*) n FROM projects WHERE account_id = ?', acc) === 2, 'the account holds exactly 2 projects, never more than its limit');
  ok(theirs.filter(r => r.allow).length === 2 && await count(db, 'SELECT count(*) n FROM projects WHERE account_id = ?', other) === 2, "another account's imports in the same burst are limited on their own (2), not by the first account's");
  ok(await count(db, 'SELECT count(*) n FROM plan_audit WHERE account_id = ?', acc) === N && await count(db, "SELECT count(*) n FROM plan_audit WHERE account_id = ? AND result = 'allow'", acc) === 2, `every one of the ${N} decisions is audited (2 allow, ${N - 2} refuse)`);
  const st = await planStatus(db, acc, MON);
  ok(st.used === 2 && st.used <= st.limit, 'the slot counter reads 2 of 2');
  // the same project imported 12 times at once is one project with 12 revisions' worth of counts, never two rows
  const acc3 = await account(db, 'Revisions');
  const revs = await Promise.all(Array.from({ length: 12 }, () => importProject(db, { accountId: acc3, user: 'ana', identity: { short: 'SAME', db: 'p6prod' }, name: 'SAME', now: MON })));
  ok(revs.every(r => r.allow) && await count(db, 'SELECT count(*) n FROM projects WHERE account_id = ?', acc3) === 1, '12 parallel imports of one identity create ONE project row (the rest are revisions of it)');
  ok(await count(db, 'SELECT revisions n FROM projects WHERE account_id = ?', acc3) === 12, 'and none of the 12 revision counts is lost');
  // archive and import racing for one slot: a slot is never given to two projects
  const acc4 = await account(db, 'Archive race');
  for (const s of ['A', 'B']) await imp(acc4, s);
  const mix = await Promise.all([archiveProject(db, { accountId: acc4, user: 'ana', projectId: (await db.get('SELECT id FROM projects WHERE account_id = ? ORDER BY id', acc4)).id, now: MON }), imp(acc4, 'C'), imp(acc4, 'D')]);
  ok(mix.filter((r, i) => i > 0 && r.allow).length <= 1 && (await planStatus(db, acc4, MON)).used <= 2, 'an archive racing two imports frees at most one slot: active projects never exceed 2');
}

console.log('archive reset in the account time zone (US-EN01)');
{
  const db = await fresh('tz.db');
  const acc = await account(db);
  await db.run("UPDATE accounts SET time_zone = 'Pacific/Auckland' WHERE id = ?", acc);
  const SUN_UTC = Date.UTC(2026, 8, 27, 12); // Sun 27/09 12:00 UTC = Mon 28/09 01:00 in Auckland (NZDT, UTC+13)
  const s = await planStatus(db, acc, SUN_UTC);
  ok(s.timeZone === 'Pacific/Auckland' && s.weekOf === Date.UTC(2026, 8, 27, 11) && s.resetsAt === Date.UTC(2026, 9, 4, 11), 'the week starts Monday 00:00 Auckland time (Sun 11:00 UTC), not Monday 00:00 UTC');
  const before = await planStatus(db, acc, Date.UTC(2026, 8, 27, 10));
  ok(before.weekOf === Date.UTC(2026, 8, 20, 12), 'an hour earlier it is still Sunday night in Auckland: the previous week (starting before the daylight-saving change, so 12:00 UTC)');
  await db.run("UPDATE accounts SET time_zone = 'Mars/Base' WHERE id = ?", acc);
  ok((await planStatus(db, acc, SUN_UTC)).weekOf === Date.UTC(2026, 8, 21), 'an unknown zone falls back to UTC');
}

console.log('downgrade (T-14-09)');
{
  const db = await fresh('c.db');
  const acc = await account(db);
  const up = await setPlan(db, { accountId: acc, user: 'ana', tier: 'pro', now: MON });
  const imp = (short) => importProject(db, { accountId: acc, user: 'ana', identity: { short }, now: MON });
  const four = []; for (const s of ['A', 'B', 'C', 'D']) four.push((await imp(s)).allow);
  ok(up.readOnlyIds.length === 0 && four.every(Boolean), 'on Pro, four projects import');
  const down = await setPlan(db, { accountId: acc, user: 'ana', tier: 'free', now: MON });
  ok(down.readOnlyIds.join() === '3,4' && await isReadOnly(db, 3) && await isReadOnly(db, 4) && !(await isReadOnly(db, 1)), 'downgrade to free: the two newest are read-only, the first two stay writable');
  ok(await count(db, 'SELECT count(*) n FROM projects WHERE account_id = ?', acc) === 4, 'no project is deleted');
  const rev = await imp('C');
  ok(!rev.allow && /read-only/.test(rev.message), 'a new revision of a read-only project is refused');
  ok(!(await imp('E')).allow, 'a fifth project is refused (4 active on a 2 limit)');
  await archiveProject(db, { accountId: acc, user: 'ana', projectId: 1, now: MON });
  ok(await isReadOnly(db, 4) && !(await isReadOnly(db, 3)), 'archiving one frees one read-only project');
  ok((await auditLog(db, acc)).some(r => r.action === 'plan' && r.subject === 'free' && /2 project\(s\) read-only/.test(r.message)), 'the plan change is in the audit');
  ok((await setPlan(db, { accountId: acc, user: 'ana', tier: 'pro', now: MON })).readOnlyIds.length === 0 && !(await isReadOnly(db, 4)), 'upgrading again makes every active project writable');
  const tiers = await auditLog(db, acc);
  ok(tiers.filter(r => r.action === 'plan').map(r => r.planTier).join() === 'pro,free,pro' && tiers.filter(r => r.action === 'import' && r.result === 'allow').every(r => r.planTier === 'pro'), 'plan_tier: imports on Pro say pro; each plan change carries the tier it moved to');
}

console.log('subscription webhooks (T-13-03, sandbox provider)');
{
  const db = await fresh('d.db');
  const acc = await account(db);
  const prov = sandboxProvider('sandbox-test-secret');
  const ev = (id, type, at, data) => JSON.stringify({ event_id: id, event_type: type, occurred_at: at, data: { account_id: acc, ...data } });
  const sub = (status, o = {}) => ({ subscription: { id: 'sub_1', plan: 'pro', status, next_billed_at: '2026-10-28T09:00:00Z', ...o } });
  const send = (raw, sig = prov.sign(raw)) => handleWebhook(db, prov, raw, sig, { now: MON });
  for (const s of ['A', 'B', 'C']) await importProject(db, { accountId: acc, user: 'ana', identity: { short: s }, now: MON });
  ok((await send(ev('e0', 'subscription.activated', '2026-09-28T09:00:00Z', sub('active')))).result === 'applied', 'a signed activation event is applied');
  const sum = await billingSummary(db, acc);
  ok(sum.tier === 'pro' && sum.subscription.status === 'active' && sum.subscription.renews_at === '2026-10-28T09:00:00Z', 'activation: plan Pro, renews 28/10/2026');
  ok((await importProject(db, { accountId: acc, user: 'ana', identity: { short: 'C' }, now: MON })).allow && (await importProject(db, { accountId: acc, user: 'ana', identity: { short: 'D' }, now: MON })).allow, 'on Pro a third and fourth project import');
  const paid = ev('e1', 'invoice.paid', '2026-09-28T09:00:05Z', { invoice: { id: 'inv_1', amount_cents: 2900, currency: 'USD', status: 'paid', issued_at: '2026-09-28T09:00:00Z', pdf_url: 'https://sandbox.invalid/inv_1.pdf' } });
  ok((await send(paid)).result === 'applied' && (await send(paid)).result === 'duplicate', 'a repeated delivery of the same event is ignored');
  ok((await billingSummary(db, acc)).invoices.length === 1 && (await billingSummary(db, acc)).invoices[0].amount_cents === 2900, 'the invoice history lists one payment of 29.00 USD with its PDF link');
  ok((await send(paid, 'forged')).status === 401, 'a bad signature is refused (401)');
  ok((await send('{not json', prov.sign('{not json'))).status === 400, 'a malformed payload is refused (400)');
  await send(ev('e2', 'subscription.updated', '2026-10-01T09:00:00Z', sub('active', { cancel_at_period_end: true })));
  ok((await billingSummary(db, acc)).tier === 'pro' && (await billingSummary(db, acc)).subscription.cancel_at_period_end, 'cancel at period end: still Pro until the renewal date');
  await send(ev('e3', 'subscription.canceled', '2026-10-28T09:00:00Z', sub('canceled', { next_billed_at: null })));
  ok((await billingSummary(db, acc)).tier === 'free' && await isReadOnly(db, 3) && await isReadOnly(db, 4) && !(await isReadOnly(db, 1)), 'period end: back to free; projects beyond 2 become read-only');
  const late = await send(ev('e4', 'subscription.updated', '2026-10-15T09:00:00Z', sub('active')));
  ok(late.result === 'stale' && (await billingSummary(db, acc)).tier === 'free', 'an older event delivered late does not bring Pro back');
  ok((await send(ev('e5', 'invoice.refunded', '2026-10-02T09:00:00Z', { invoice: { id: 'inv_1', amount_cents: 2900, currency: 'USD', status: 'refunded', issued_at: '2026-09-28T09:00:00Z' } }))).result === 'applied'
    && (await billingSummary(db, acc)).invoices[0].status === 'refunded' && (await billingSummary(db, acc)).invoices[0].pdf_url, 'invoice updates apply in any order and keep the PDF link');
  ok((await auditLog(db, acc)).filter(r => r.action === 'plan').map(r => r.subject + '/' + r.user).join() === 'pro/billing:sandbox,free/billing:sandbox', 'plan changes from billing are in the plan audit');
  // the same event delivered 8 times at once is applied once
  const burst = ev('e6', 'invoice.paid', '2026-10-29T09:00:00Z', { invoice: { id: 'inv_2', amount_cents: 2900, currency: 'USD', status: 'paid', issued_at: '2026-10-29T09:00:00Z' } });
  const got = (await Promise.all(Array.from({ length: 8 }, () => send(burst)))).map(r => r.result);
  ok(got.filter(r => r === 'applied').length === 1 && got.filter(r => r === 'duplicate').length === 7, 'one event delivered 8 times at once: applied once, the other 7 are duplicates');
}

for (const d of dbs) await d.close();
rmSync(tmp, { recursive: true, force: true });
console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ server suite passed');
process.exit(fails ? 1 : 0);
