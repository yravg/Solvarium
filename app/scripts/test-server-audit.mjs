// Audit trail (PRD "Audit Trail"): the append-only audit_log table, POST / GET /api/orgs/:org/audit, and the app-side
// logger (projects/auditLog.js): real signed-in user, local fallback, one row shape for local, store and server rows,
// local rows migrated up once. Over real HTTP on a throwaway in-memory database, closed before exit.
// Usage: node --no-warnings scripts/test-server-audit.mjs
import { createServer } from 'node:http';
import { openDb } from '../../server/db/migrate.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { createAuditLog, logAudit, normalizeRow, mergeAudit, setAuditContext, auditUser, auditFlush, fetchServerAudit, syncLocalAudit } from '../src/projects/auditLog.js';
import { chooseStorage } from '../src/projects/remoteStorage.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

const mailer = memoryMailer();
const db = openDb(':memory:');
const srv = createServer(createApp({ db, mailer }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email);
  const r = await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: email.split('@')[0] });
  return (/sm_session=([^;]+)/.exec(r.cookie) || [])[1];
};
const fetchAs = (session) => (url, init = {}) => fetch(base + url, { ...init, headers: { ...(init.headers || {}), authorization: 'Bearer ' + session } });

try {
  const ana = await signIn('ana@example.com'), vi = await signIn('vi@example.com'), bo = await signIn('bo@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const B = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  await call('POST', `/api/orgs/${A}/invites`, { email: 'vi@example.com', role: 'viewer' }, ana);
  const inv = [...mailer.outbox].reverse().find(x => x.to === 'vi@example.com');
  await call('POST', '/api/invites/accept', { token: /invite=([\w-]+)/.exec(inv.text)[1] }, vi);
  const url = `/api/orgs/${A}/audit`;

  console.log('the table is append-only');
  const cols = db.prepare("PRAGMA table_info(audit_log)").all().map(c => c.name);
  ok(['account_id', 'user', 'action', 'project', 'version', 'subject', 'result', 'message', 'detail', 'ref', 'at'].every(c => cols.includes(c)), 'audit_log has who, what, project, version, result, detail and time');
  const tier = db.prepare("PRAGMA table_info(plan_audit)").all().map(c => c.name);
  ok(tier.includes('plan_tier') && tier.includes('code'), 'plan_audit carries plan_tier (migration 010) and the refusal code');

  console.log('POST and GET');
  const r1 = await call('POST', url, { action: 'dcma', project: 'RIV', version: 'Update 2', subject: 'DCMA 14-point', result: 'ok', message: '12 of 14 pass', detail: { score: 86 }, user: 'someone else' }, ana);
  ok(r1.status === 200 && r1.body.added === 1 && r1.body.id > 0, 'a member appends one row');
  const r2 = await call('POST', url, { action: 'export', project: 'RIV', subject: 'Monthly report', message: 'pdf' }, vi);
  ok(r2.status === 200, 'a viewer can log what they did too');
  const list = (await call('GET', url, null, ana)).body;
  ok(list.total === 2 && list.rows.length === 2 && list.rows[0].action === 'dcma' && list.rows[1].action === 'export', 'GET lists the rows oldest first with a total');
  ok(list.rows[0].user === 'ana@example.com' && list.rows[1].user === 'vi@example.com', 'the user is the signed-in member from the session, never the body ("someone else" was ignored)');
  ok(list.rows[0].detail.score === 86 && list.rows[0].project === 'RIV' && list.rows[0].version === 'Update 2' && /^\d{4}-\d\d-\d\dT/.test(list.rows[0].at), 'project, version, detail and the server time are stored');
  ok((await call('GET', `${url}?action=export`, null, ana)).body.rows.length === 1 && (await call('GET', `${url}?project=RIV&limit=1`, null, ana)).body.rows[0].action === 'export', 'filters: action, project and limit (the newest N)');
  const since = list.rows[0].id;
  ok((await call('GET', `${url}?since=${since}`, null, ana)).body.rows.length === 1, 'since=<id> returns only newer rows');

  console.log('no way to change or delete a row');
  ok((await call('PUT', url, { action: 'x' }, ana)).status === 405 && (await call('DELETE', url, null, ana)).status === 405, 'the route has no PUT and no DELETE (405)');
  const trig = (sql) => { try { db.exec(sql); return null; } catch (e) { return e.message; } };
  ok(/append-only/.test(trig("UPDATE audit_log SET user = 'x'")) && /append-only/.test(trig('DELETE FROM audit_log')), 'the database refuses UPDATE and DELETE on audit_log, even from SQL');
  ok(db.prepare('SELECT count(*) n FROM audit_log').get().n === 2, 'both rows are still there');

  console.log('tenants and sign-in');
  ok((await call('GET', url)).status === 401 && (await call('POST', url, { action: 'x' })).status === 401, 'signed out: sign in first');
  ok((await call('GET', url, null, bo)).status === 404 && (await call('POST', url, { action: 'x' }, bo)).status === 404, "another organisation's member gets 404 on read and write");
  ok((await call('GET', `/api/orgs/${B}/audit`, null, bo)).body.total === 0, "Org B's trail holds none of Org A's rows");
  ok((await call('POST', url, {}, ana)).status === 400 && (await call('POST', url, { action: 'x', detail: { big: 'y'.repeat(20000) } }, ana)).status === 413, 'a row needs an action (400); a huge detail is refused (413)');

  console.log('batch with a client ref: a migrated local row is stored once');
  const b1 = await call('POST', url, { rows: [{ action: 'accept', subject: 'Crash Gate 3', ref: 'l:1:2026-09-01T00:00:00.000Z', clientAt: '2026-09-01T00:00:00.000Z' }, { action: 'accept', subject: 'Crash Gate 4', ref: 'l:2:2026-09-01T00:01:00.000Z' }] }, ana);
  const b2 = await call('POST', url, { rows: [{ action: 'accept', subject: 'Crash Gate 3', ref: 'l:1:2026-09-01T00:00:00.000Z' }] }, ana);
  ok(b1.body.added === 2 && b2.body.added === 0 && b2.body.skipped === 1, 'the same ref twice is one row');
  ok((await call('GET', `${url}?action=accept`, null, ana)).body.rows[0].detail.clientAt === '2026-09-01T00:00:00.000Z', 'the client time of a migrated row is kept in the detail; the stored time is the server\'s');

  console.log('one row shape');
  const localProposal = { seq: 4, at: Date.parse('2026-09-02T10:00:00Z'), user: 'local user', action: 'accept', project: 'RIV', version: 'Update 1', text: 'Crash gate 3 by 2 days', before: '120 d', after: '118 d', changes: [{ id: 'A1', field: 'duration', before: '5', after: '3' }] };
  const storeRow = { at: '2026-09-02T10:05:00.000Z', user: 'ana@example.com', action: 'import', subject: 'RIV', result: 'allow', message: 'slot 1 of 2' };
  const serverRow = list.rows[0];
  const keys = (r) => Object.keys(r).filter(k => k !== 'id').sort().join();
  const nl = normalizeRow(localProposal), ns = normalizeRow(storeRow), nv = normalizeRow(serverRow);
  ok(keys(nl) === keys(ns) && keys(ns) === keys(nv), 'local, store and server rows normalise to the same keys: ' + keys(nl));
  ok(nl.at === '2026-09-02T10:00:00.000Z' && nl.message === 'Crash gate 3 by 2 days' && nl.detail.before === '120 d' && nl.detail.changes.length === 1 && nl.ref === 'l:4:2026-09-02T10:00:00.000Z', 'a local proposal row: ISO time, its text as the message, before / after / changes in the detail, a stable ref');
  const merged = mergeAudit([localProposal], [storeRow], [{ ...nl, id: 77 }, serverRow]);
  ok(merged.length === 3 && merged[0].at <= merged[1].at && merged.find(r => r.ref === nl.ref).id === 77, 'merged oldest first; a local row that also reached the server is listed once, as the server copy');

  console.log('the app-side logger');
  setAuditContext({ user: null, org: null });
  const mem = memory(), log = createAuditLog({ storage: mem });
  const local = logAudit('dcma', { project: 'RIV', version: 'Update 1', subject: 'DCMA 14-point', result: 'ok', message: '12 of 14', score: 86 }, { log });
  ok(local && local.user === 'local user' && local.action === 'dcma' && local.detail.score === 86 && log.list().length === 1, 'signed out: the row is kept locally under "local user"');
  ok(auditUser() === 'local user' && logAudit('x', null, { log }).action === 'x' && logAudit('y', undefined, { log: { append() { throw new Error('quota'); } } }) === null, 'the local fallback never throws, even when the log cannot write');
  // an old proposal row, written before sign-in, as agentChat.js writes it
  log.append({ user: 'local user', project: 'RIV', version: 'Update 1', text: 'Delay B by 3 days', before: '110 d', after: '113 d', changes: [] });

  // sign in: chooseStorage names the user and the organisation; the local rows go up once
  const loc = Object.assign(memory(), {}); loc.setItem('airl.audit.v1', mem.getItem('airl.audit.v1'));
  const pickedLoc = { getItem: (k) => (k === 'airl.org.v1' ? String(A) : loc.getItem(k)), setItem: (k, v) => loc.setItem(k, v), removeItem: (k) => loc.removeItem(k) };
  const b = await chooseStorage({ local: pickedLoc, fetchImpl: fetchAs(ana) });
  ok(b.mode === 'remote' && auditUser() === 'ana@example.com', 'chooseStorage signed in: the audit trail now names ana@example.com, not "local user"');
  await auditFlush(); await new Promise(r => setTimeout(r, 200)); await auditFlush();
  const up = (await fetchServerAudit({ action: 'accept', limit: 100 })).rows;
  ok(up.some(r => /Delay B/.test(r.message || '') || /Delay B/.test(r.subject || '')) && up.filter(r => /Delay B/.test(r.message || '')).length === 1, 'the row written before sign-in was migrated up (once)');
  const dcmaUp = (await fetchServerAudit({ action: 'dcma' })).rows;
  ok(dcmaUp.filter(r => r.ref && r.ref.startsWith('l:1:')).length === 1 && dcmaUp.some(r => r.detail && r.detail.score === 86), 'the DCMA row from before sign-in is there too, with its detail');
  ok(await syncLocalAudit({ storage: pickedLoc }) === 0 && loc.getItem('airl.audit.v1.synced') === '3', 'the sync marker is at the last local row, so a second sync has nothing new to send');
  const before = (await fetchServerAudit()).total;
  await syncLocalAudit({ storage: { getItem: (k) => (k === 'airl.audit.v1.synced' ? '0' : mem.getItem(k)), setItem() {}, removeItem() {} } });
  ok((await fetchServerAudit()).total === before, 'offering the same local rows again stores nothing (the ref dedupes)');

  const live = createAuditLog({ storage: memory() });
  logAudit('parity', { project: 'RIV', version: 'Update 2', subject: 'Parity', result: 'passed', message: '0 mismatches' }, { log: live });
  logAudit('montecarlo', { project: 'RIV', subject: 'Monte Carlo', message: '1000 iterations · P80 14-Mar', iterations: 1000 }, { log: live });
  live.append({ user: 'local user', project: 'RIV', text: 'Accepted proposal', changes: [] }); // the literal is replaced too
  await auditFlush();
  const rows = (await fetchServerAudit({ limit: 50 })).rows;
  ok(['parity', 'montecarlo', 'accept'].every(a => rows.some(r => r.action === a && r.user === 'ana@example.com')), 'logged with a signed in user: parity, Monte Carlo and an accepted proposal reach the server under the real user');
  ok(live.list().every(r => r.user === 'ana@example.com'), 'and the local copy names the real user, not "local user"');
  ok(rows.find(r => r.action === 'montecarlo').detail.iterations === 1000, 'extra keys travel as detail');
  setAuditContext({ user: null, org: null });
} finally {
  srv.close();
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
