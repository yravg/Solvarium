// T-14-12: the Projects store signed in to an organisation asks the plan API (server/plans.mjs planRoutes) for
// every import, archive and un-archive, over real HTTP on a throwaway in-memory database. The slot counter,
// refusals, weekly archive allowance, read-only state and audit log come from the server. The server is closed
// before exit. Usage: npm run test:plan-api
import { createServer } from 'node:http';
import { openDb } from '../../server/db/migrate.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { setPlan } from '../../server/plans.mjs';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { openPlanApi } from '../src/projects/planApi.js';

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
// A browser signed in as `session`: its fetch carries the session, like the cookie would.
const fetchAs = (session) => (url, init = {}) => fetch(base + url, { ...init, headers: { ...(init.headers || {}), authorization: 'Bearer ' + session } });
const browser = async (session, org, storage = memory()) => {
  const planApi = await openPlanApi({ org, fetchImpl: fetchAs(session) });
  return { planApi, store: createStore({ E, storage, fetchText: async () => '', planApi, user: 'ana' }) };
};
const imp = (store, short) => store.createProject({ project: E.buildConstruction(), name: short, code: short, identity: { short, db: 'p6prod' } });
const refusal = async (p) => { try { await p; return null; } catch (e) { return e; } };

try {
  const ana = await signIn('ana@example.com'), vi = await signIn('vi@example.com');
  const org = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  await call('POST', `/api/orgs/${org}/invites`, { email: 'vi@example.com', role: 'viewer' }, ana);
  const inv = [...mailer.outbox].reverse().find(x => x.to === 'vi@example.com');
  await call('POST', '/api/invites/accept', { token: /invite=([\w-]+)/.exec(inv.text)[1] }, vi);
  const { planApi, store } = await browser(ana, org);

  console.log('slot counter and refusal');
  ok(planApi.snapshot.used === 0 && planApi.snapshot.limit === 2, 'a new free organisation reads 0 of 2 from the API');
  const riv = await imp(store, 'RIV'); await imp(store, 'HBW');
  let s = store.planStatus();
  ok(s.enforced && s.used === 2 && s.limit === 2 && s.free === 0, 'after two imports the counter reads 2 of 2 (enforced)');
  const e3 = await refusal(imp(store, 'QWL'));
  ok(e3 && e3.planRefused && /2 active projects/.test(e3.message) && /2 archives left this week/.test(e3.message), 'a third project is refused with the limit and the archives left: ' + (e3 && e3.message));
  ok((await store.projects()).length === 2, 'no third project appears in the Projects list');
  const rev = await store.createProject({ project: E.buildConstruction(), name: 'RIV', identity: { short: 'RIV', db: 'p6prod' } });
  ok(rev.id === riv.id && rev.cutoffs.length === 2 && store.planStatus().used === 2, 'a new revision of RIV imports on a full account and the counter still reads 2 of 2');

  console.log('archive flow');
  await store.archiveProject(riv.id);
  ok(store.planStatus().used === 1 && store.planStatus().archivesUsed === 1, 'archiving changes the counter to 1 of 2');
  const qwl = await imp(store, 'QWL');
  ok(qwl && store.planStatus().used === 2, 'the next import goes through');
  await store.archiveProject(qwl.id);
  const hbw = (await store.projects()).find(p => p.code === 'HBW');
  const e4 = await refusal(store.archiveProject(hbw.id));
  ok(e4 === null && !!(await store.projects()).find(p => p.id === hbw.id).archived_at, 'a third archive in the same week is allowed (PRD US-EN01)');
  s = store.planStatus();
  ok(s.archivesLeft === 0 && s.pending === 1 && s.pendingIds.join() === String(hbw.id) && s.used === 0 && s.free === 1 && s.pendingUntil === s.resetsAt && s.tz === 'UTC', 'but it frees no slot: the store shows 1 pending slot, 1 of 2 free, and when it resets (Monday 00:00 UTC)');
  const e5 = await refusal(store.archiveProject(riv.id));
  ok(e5 && e5.planRefused && /already archived/.test(e5.message), 'archiving an archived project is refused');
  await store.unarchiveProject(hbw.id);
  ok(!(await store.projects()).find(p => p.id === hbw.id).archived_at && store.planStatus().used === 1, 'un-archiving the pending project works: it never gave its slot up');

  console.log('two browsers race for one free slot');
  const other = await browser(ana, org, (() => { const m = memory(); m.setItem('airl.projects.v1', JSON.stringify({ seq: 100, projects: [], audit: [] })); return m; })());
  const before = planApi.snapshot.audit.length;
  const race = await Promise.allSettled([imp(store, 'AAA'), imp(other.store, 'BBB')]);
  ok(race.filter(r => r.status === 'fulfilled').length === 1 && race.filter(r => r.status === 'rejected' && r.reason.planRefused).length === 1, 'exactly one of two simultaneous imports succeeds, the other is refused');
  const tail = (await planApi.refresh()).audit.slice(before).filter(a => a.action === 'import');
  ok(tail.length === 2 && tail.filter(a => a.result === 'allow').length === 1 && tail.filter(a => a.result === 'refuse').length === 1, 'the audit log shows one allow and one refuse entry');
  ok(store.audit().some(a => a.user === 'ana@example.com' && a.result === 'refuse'), 'the store reads the server audit log, with the user');

  console.log('read-only after a downgrade');
  setPlan(db, { accountId: Number(org), user: 'ops', tier: 'pro' });
  await planApi.refresh();
  const extra = await imp(store, 'CCC');
  setPlan(db, { accountId: Number(org), user: 'ops', tier: 'free' });
  await planApi.refresh();
  s = store.planStatus();
  ok(s.readOnlyIds.includes(extra.id) && s.used === 3 && s.limit === 2, 'back on free, the project beyond the limit is read-only in the store (' + s.readOnlyIds.join(',') + ')');
  const eRo = await refusal(store.createProject({ project: E.buildConstruction(), name: 'CCC', identity: { short: 'CCC', db: 'p6prod' } }));
  ok(eRo && eRo.planRefused && /read-only/.test(eRo.message), 'a revision of the read-only project is refused');

  console.log('who may act');
  const view = await browser(vi, org);
  const eV = await refusal(imp(view.store, 'VVV'));
  ok(eV && eV.status === 403, 'a viewer cannot import: ' + (eV && eV.message));
  ok((await call('GET', `/api/orgs/${org}/plan`)).status === 401, 'signed out: sign in first');
  const bo = await signIn('bo@example.com');
  ok((await call('GET', `/api/orgs/${org}/plan`, null, bo)).status === 404, 'another organisation gets 404');

  console.log('without the API');
  const local = createStore({ E, storage: memory(), fetchText: async () => '' });
  for (const c of ['L1', 'L2', 'L3', 'L4', 'L5']) await imp(local, c);
  ok((await local.projects()).length === 5 && !local.planStatus().enforced, 'a store with no plan service (local and single-file build) imports five projects with no refusal');
} finally {
  srv.close();
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
