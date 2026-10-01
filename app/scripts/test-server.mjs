// Server modules (server/ at the repo root) against throwaway node:sqlite databases.
//   schema: a fresh database migrates with one call, twice is a no-op, the plan audit is append-only
// Usage: npm run test:server
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { openDb, migrate } from '../../server/db/migrate.mjs';
import { importProject, archiveProject, unarchiveProject, planStatus, auditLog, setPlan, isReadOnly } from '../../server/plans.mjs';
import { Worker } from 'worker_threads';
import { sandboxProvider, handleWebhook, billingSummary } from '../../server/billing.mjs';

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

console.log('limit check at import and un-archive (T-14-07)');
const MON = Date.UTC(2026, 8, 28, 9); // Mon 28/09/2026 09:00
const account = (db, name = 'Org') => Number(db.prepare('INSERT INTO accounts (name, created_at) VALUES (?, ?)').run(name, new Date(MON).toISOString()).lastInsertRowid);
{
  const db = fresh('b.db');
  const acc = account(db);
  const imp = (short, o = {}) => importProject(db, { accountId: acc, user: 'ana', identity: { short, db: 'p6prod', ...o }, name: short, now: MON });
  ok(imp('RIV').allow && imp('DEPOT').allow, 'two projects import on the free plan');
  const third = imp('HARB');
  ok(!third.allow && /2 active projects/.test(third.message) && /2 archives left this week/.test(third.message) && /upgrade/.test(third.message), 'a third is refused: states the limit, archives left and upgrade');
  ok(db.prepare('SELECT count(*) n FROM projects WHERE account_id = ?').get(acc).n === 2, 'no third project row');
  const rev = imp('riv');
  ok(rev.allow && rev.revisionOf === 1 && planStatus(db, acc, MON).used === 2, 'a new revision of RIV imports on a full account; counter still 2 of 2');
  const renamed = importProject(db, { accountId: acc, user: 'ana', identity: { short: 'RIV-OCT', db: 'p6prod' }, now: MON });
  ok(!renamed.allow, 'a monthly short-name change without the SchedMate ID is a new identity (refused when full)');
  db.prepare("UPDATE projects SET schedmate_id = 'SM-RIV' WHERE id = 1").run();
  ok(importProject(db, { accountId: acc, user: 'ana', identity: { short: 'RIV-OCT', db: 'p6prod', schedmateId: 'SM-RIV' }, now: MON }).revisionOf === 1, 'with the SchedMate project ID it stays a revision of RIV');
  ok(archiveProject(db, { accountId: acc, user: 'ana', projectId: 2, now: MON }).allow && planStatus(db, acc, MON).used === 1, 'archiving frees a slot: 1 of 2');
  ok(imp('HARB').allow, 'the next import goes through');
  ok(archiveProject(db, { accountId: acc, user: 'ana', projectId: 1, now: MON + 3600e3 }).allow, 'second archive this week');
  const a3 = archiveProject(db, { accountId: acc, user: 'ana', projectId: 3, now: MON + 7200e3 });
  ok(a3.allow && a3.pending && /held until Mon 05\/10\/2026 00:00/.test(a3.message), 'a third archive in the week is ALLOWED, but its slot is held until the Monday 00:00 reset: ' + a3.message);
  const held = planStatus(db, acc, MON + 7200e3);
  ok(held.used === 0 && held.pending === 1 && held.pendingIds.join() === '3' && held.free === 1 && held.pendingUntil === Date.UTC(2026, 9, 5) && held.resetsAt === Date.UTC(2026, 9, 5) && held.archivesLeft === 0, 'planStatus shows the pending slot (HARB), 1 free of 2, and when the allowance resets (Mon 05/10/2026 00:00 UTC)');
  const un = unarchiveProject(db, { accountId: acc, user: 'ana', projectId: 2, now: MON + 7200e3 });
  ok(un.allow && planStatus(db, acc, MON).used === 1 && planStatus(db, acc, MON).free === 0, 'un-archive takes the one free slot (the pending one stays held)');
  const noSlot = unarchiveProject(db, { accountId: acc, user: 'ana', projectId: 1, now: MON + 7200e3 });
  ok(!noSlot.allow && noSlot.code === 'no_slot', 'un-archive with no free slot is refused');
  const newco = imp('NEWCO');
  ok(!newco.allow && /1 archived project holds a slot until Mon 05\/10\/2026 00:00/.test(newco.message), 'while the slot is pending a new project is refused, and the message says who holds it: ' + newco.message.slice(-60));
  const afterReset = planStatus(db, acc, Date.UTC(2026, 9, 5, 0, 0));
  ok(afterReset.pending === 0 && afterReset.free === 1 && afterReset.archivesLeft === 2, 'Monday 00:00 releases the slot and resets the allowance');
  const keep = unarchiveProject(db, { accountId: acc, user: 'ana', projectId: 3, now: MON + 8000e3 });
  ok(keep.allow && /slot kept/.test(keep.message), 'un-archiving the pending project is allowed: it never gave its slot up');
  const log = auditLog(db, acc);
  ok(log.length === 14 && log.every(r => r.user === 'ana' && r.at) && log.filter(r => r.result === 'refuse').length === 4 && log.filter(r => r.result === 'allow').length === 10, 'every decision is in the plan audit with user and time (10 allow, 4 refuse)');
  ok(log.every(r => r.planTier === 'free') && log.filter(r => r.result === 'refuse').every(r => r.code), 'every decision row carries the plan tier it was made under, and a refusal its code');
}
{
  // two imports at the same moment, from two connections in two threads, with one free slot
  const file = join(tmp, 'race.db');
  const db = fresh('race.db');
  const acc = account(db);
  importProject(db, { accountId: acc, user: 'ana', identity: { short: 'RIV' }, now: MON });
  const gate = new Int32Array(new SharedArrayBuffer(4));
  const src = `
    const { workerData, parentPort } = require('worker_threads');
    (async () => {
      const { openDb } = await import(workerData.migrate);
      const { importProject } = await import(workerData.plans);
      const db = openDb(workerData.file);
      Atomics.wait(workerData.gate, 0, 0);
      const r = importProject(db, { accountId: workerData.acc, user: workerData.user, identity: { short: workerData.user }, now: ${MON} });
      db.close();
      parentPort.postMessage(r.allow);
    })();`;
  const url = (p) => new URL(p, import.meta.url).href;
  const run = (user) => new Promise((res, rej) => {
    const w = new Worker(src, { eval: true, workerData: { file, acc, user, gate, migrate: url('../../server/db/migrate.mjs'), plans: url('../../server/plans.mjs') } });
    w.on('message', res); w.on('error', rej);
  });
  const both = [run('BOB'), run('CAT')];
  await new Promise(r => setTimeout(r, 400));
  Atomics.store(gate, 0, 1); Atomics.notify(gate, 0);
  const res = await Promise.all(both);
  ok(res.filter(Boolean).length === 1, 'two parallel imports for one slot: exactly one succeeds');
  ok(db.prepare('SELECT count(*) n FROM projects').get().n === 2, 'exactly one new project');
  const log = auditLog(db, acc).slice(1);
  ok(log.length === 2 && log.filter(r => r.result === 'allow').length === 1 && log.filter(r => r.result === 'refuse').length === 1, 'the audit shows one allow and one refuse');
}

console.log('archive reset in the account time zone (US-EN01)');
{
  const db = fresh('tz.db');
  const acc = account(db);
  db.prepare("UPDATE accounts SET time_zone = 'Pacific/Auckland' WHERE id = ?").run(acc);
  const SUN_UTC = Date.UTC(2026, 8, 27, 12); // Sun 27/09 12:00 UTC = Mon 28/09 01:00 in Auckland (NZDT, UTC+13)
  const s = planStatus(db, acc, SUN_UTC);
  ok(s.timeZone === 'Pacific/Auckland' && s.weekOf === Date.UTC(2026, 8, 27, 11) && s.resetsAt === Date.UTC(2026, 9, 4, 11), 'the week starts Monday 00:00 Auckland time (Sun 11:00 UTC), not Monday 00:00 UTC');
  const before = planStatus(db, acc, Date.UTC(2026, 8, 27, 10));
  ok(before.weekOf === Date.UTC(2026, 8, 20, 12), 'an hour earlier it is still Sunday night in Auckland: the previous week (starting before the daylight-saving change, so 12:00 UTC)');
  db.prepare("UPDATE accounts SET time_zone = 'Mars/Base' WHERE id = ?").run(acc);
  ok(planStatus(db, acc, SUN_UTC).weekOf === Date.UTC(2026, 8, 21), 'an unknown zone falls back to UTC');
}

console.log('downgrade (T-14-09)');
{
  const db = fresh('c.db');
  const acc = account(db);
  const up = setPlan(db, { accountId: acc, user: 'ana', tier: 'pro', now: MON });
  const imp = (short) => importProject(db, { accountId: acc, user: 'ana', identity: { short }, now: MON });
  ok(up.readOnlyIds.length === 0 && ['A', 'B', 'C', 'D'].every(s => imp(s).allow), 'on Pro, four projects import');
  const down = setPlan(db, { accountId: acc, user: 'ana', tier: 'free', now: MON });
  ok(down.readOnlyIds.join() === '3,4' && isReadOnly(db, 3) && isReadOnly(db, 4) && !isReadOnly(db, 1), 'downgrade to free: the two newest are read-only, the first two stay writable');
  ok(db.prepare('SELECT count(*) n FROM projects WHERE account_id = ?').get(acc).n === 4, 'no project is deleted');
  const rev = imp('C');
  ok(!rev.allow && /read-only/.test(rev.message), 'a new revision of a read-only project is refused');
  ok(!imp('E').allow, 'a fifth project is refused (4 active on a 2 limit)');
  archiveProject(db, { accountId: acc, user: 'ana', projectId: 1, now: MON });
  ok(isReadOnly(db, 4) && !isReadOnly(db, 3), 'archiving one frees one read-only project');
  ok(auditLog(db, acc).some(r => r.action === 'plan' && r.subject === 'free' && /2 project\(s\) read-only/.test(r.message)), 'the plan change is in the audit');
  ok(setPlan(db, { accountId: acc, user: 'ana', tier: 'pro', now: MON }).readOnlyIds.length === 0 && !isReadOnly(db, 4), 'upgrading again makes every active project writable');
  const tiers = auditLog(db, acc);
  ok(tiers.filter(r => r.action === 'plan').map(r => r.planTier).join() === 'pro,free,pro' && tiers.filter(r => r.action === 'import' && r.result === 'allow').every(r => r.planTier === 'pro'), 'plan_tier: imports on Pro say pro; each plan change carries the tier it moved to');
}

console.log('subscription webhooks (T-13-03, sandbox provider)');
{
  const db = fresh('d.db');
  const acc = account(db);
  const prov = sandboxProvider('sandbox-test-secret');
  const ev = (id, type, at, data) => JSON.stringify({ event_id: id, event_type: type, occurred_at: at, data: { account_id: acc, ...data } });
  const sub = (status, o = {}) => ({ subscription: { id: 'sub_1', plan: 'pro', status, next_billed_at: '2026-10-28T09:00:00Z', ...o } });
  const send = (raw, sig = prov.sign(raw)) => handleWebhook(db, prov, raw, sig, { now: MON });
  ['A', 'B', 'C'].forEach(s => importProject(db, { accountId: acc, user: 'ana', identity: { short: s }, now: MON }));
  ok(send(ev('e0', 'subscription.activated', '2026-09-28T09:00:00Z', sub('active'))).result === 'applied', 'a signed activation event is applied');
  const sum = billingSummary(db, acc);
  ok(sum.tier === 'pro' && sum.subscription.status === 'active' && sum.subscription.renews_at === '2026-10-28T09:00:00Z', 'activation: plan Pro, renews 28/10/2026');
  ok(importProject(db, { accountId: acc, user: 'ana', identity: { short: 'C' }, now: MON }).allow && importProject(db, { accountId: acc, user: 'ana', identity: { short: 'D' }, now: MON }).allow, 'on Pro a third and fourth project import');
  const paid = ev('e1', 'invoice.paid', '2026-09-28T09:00:05Z', { invoice: { id: 'inv_1', amount_cents: 2900, currency: 'USD', status: 'paid', issued_at: '2026-09-28T09:00:00Z', pdf_url: 'https://sandbox.invalid/inv_1.pdf' } });
  ok(send(paid).result === 'applied' && send(paid).result === 'duplicate', 'a repeated delivery of the same event is ignored');
  ok(billingSummary(db, acc).invoices.length === 1 && billingSummary(db, acc).invoices[0].amount_cents === 2900, 'the invoice history lists one payment of 29.00 USD with its PDF link');
  ok(send(paid, 'forged').status === 401, 'a bad signature is refused (401)');
  ok(send('{not json', prov.sign('{not json')).status === 400, 'a malformed payload is refused (400)');
  send(ev('e2', 'subscription.updated', '2026-10-01T09:00:00Z', sub('active', { cancel_at_period_end: true })));
  ok(billingSummary(db, acc).tier === 'pro' && billingSummary(db, acc).subscription.cancel_at_period_end, 'cancel at period end: still Pro until the renewal date');
  send(ev('e3', 'subscription.canceled', '2026-10-28T09:00:00Z', sub('canceled', { next_billed_at: null })));
  ok(billingSummary(db, acc).tier === 'free' && isReadOnly(db, 3) && isReadOnly(db, 4) && !isReadOnly(db, 1), 'period end: back to free; projects beyond 2 become read-only');
  const late = send(ev('e4', 'subscription.updated', '2026-10-15T09:00:00Z', sub('active')));
  ok(late.result === 'stale' && billingSummary(db, acc).tier === 'free', 'an older event delivered late does not bring Pro back');
  ok(send(ev('e5', 'invoice.refunded', '2026-10-02T09:00:00Z', { invoice: { id: 'inv_1', amount_cents: 2900, currency: 'USD', status: 'refunded', issued_at: '2026-09-28T09:00:00Z' } })).result === 'applied'
    && billingSummary(db, acc).invoices[0].status === 'refunded' && billingSummary(db, acc).invoices[0].pdf_url, 'invoice updates apply in any order and keep the PDF link');
  ok(auditLog(db, acc).filter(r => r.action === 'plan').map(r => r.subject + '/' + r.user).join() === 'pro/billing:sandbox,free/billing:sandbox', 'plan changes from billing are in the plan audit');
}

dbs.forEach(d => d.close());
rmSync(tmp, { recursive: true, force: true });
console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ server suite passed');
process.exit(fails ? 1 : 0);
