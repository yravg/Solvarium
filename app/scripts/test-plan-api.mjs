// T-14-12: the Projects store signed in to an organisation asks the plan API (server/plans.mjs planRoutes) for
// every import, archive and un-archive, over real HTTP on a throwaway in-memory database. The slot counter,
// refusals, weekly archive allowance, read-only state and audit log come from the server. The server is closed
// before exit. Usage: npm run test:plan-api
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { setPlan, auditLog, canPlanPreview, applyPlanPreview, PLAN_PREVIEW_MODES, OWNER_PLAN_PREVIEW_SHA256 } from '../../server/plans.mjs';
import { trialState } from '../src/workspace/logic/trial.js';
import { openRemoteStorage } from '../src/projects/remoteStorage.js';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { openPlanApi } from '../src/projects/planApi.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

const mailer = memoryMailer();
const db = await openTestDb();
await db.run("UPDATE plans SET active_limit = 2 WHERE tier = 'free'"); // a small free cap keeps the slot / pending / read-only cases short (the seeded 20 is asserted in test-server)
const srv = createServer(createApp({ db, mailer, admins: ['admin@example.com'] }));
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
  await setPlan(db, { accountId: Number(org), user: 'ops', tier: 'pro' });
  await planApi.refresh();
  const extra = await imp(store, 'CCC');
  await setPlan(db, { accountId: Number(org), user: 'ops', tier: 'free' });
  await planApi.refresh();
  s = store.planStatus();
  ok(s.readOnlyIds.includes(extra.id) && s.used === 3 && s.limit === 2, 'back on free, the project beyond the limit is read-only in the store (' + s.readOnlyIds.join(',') + ')');
  const eRo = await refusal(store.createProject({ project: E.buildConstruction(), name: 'CCC', identity: { short: 'CCC', db: 'p6prod' } }));
  ok(eRo && eRo.planRefused && /read-only/.test(eRo.message), 'a revision of the read-only project is refused');

  console.log('the server refuses with HTTP 402 and an entitlement code (US-EN01)');
  const cy = await signIn('cy@example.com');
  const orgC = (await call('POST', '/api/orgs', { name: 'Org C' }, cy)).body.id;
  const plan = (action, body) => call('POST', `/api/orgs/${orgC}/plan/${action}`, body, cy);
  const a1 = await plan('import', { identity: { short: 'AAA', db: 'p6' }, name: 'AAA' }), a2 = await plan('import', { identity: { short: 'BBB', db: 'p6' }, name: 'BBB' });
  ok(a1.status === 200 && a1.body.allow && a2.status === 200, 'two imports are allowed (200)');
  const a3 = await plan('import', { identity: { short: 'CCC', db: 'p6' }, name: 'CCC' });
  ok(a3.status === 402 && a3.body.allow === false && a3.body.code === 'entitlement_limit' && /2 active projects/.test(a3.body.message) && a3.body.error === a3.body.message, 'the third import answers 402 with code entitlement_limit and the message: ' + a3.status + ' ' + a3.body.code);
  ok((await plan('archive', { projectId: 999 })).status === 404 && (await plan('unarchive', { projectId: a1.body.projectId })).status === 409, 'an unknown project is 404, an archive state already as asked is 409');
  ok(planApi.act && (await (await openPlanApi({ org: orgC, fetchImpl: fetchAs(cy) })).act('import', { identity: { short: 'CCC', db: 'p6' }, name: 'CCC' })).allow === false, 'the client planApi turns the 402 into { allow: false, message, code }, not an exception');

  console.log('a client that skips /plan/import (records gate)');
  const idxUrl = `/api/orgs/${orgC}/records/project/index`;
  const row = (id, extra = {}) => ({ id, code: 'P' + id, name: 'P' + id, kind: 'my', cutoffs: [{ id: id * 10, ver: 1, cutoff_date: '2025-01-01', label: 'Update 1' }], updated_at: 't', archived_at: null, ...extra });
  const putIndex = (projects) => call('PUT', idxUrl, { data: JSON.stringify({ seq: 100, projects, audit: [] }) }, cy);
  const sid = (r) => r.body.projectId;
  let r = await putIndex([row(1)]);
  ok(r.status === 402 && r.body.code === 'entitlement_required' && r.body.allow === false && /plan\/import/.test(r.body.message), 'a new project with no plan entry is refused (402 entitlement_required)');
  r = await putIndex([row(1, { plan_id: 999 })]);
  ok(r.status === 402, 'a plan entry that does not exist is refused');
  r = await putIndex([row(1, { plan_id: riv.plan_id })]);
  ok(r.status === 402 && riv.plan_id != null, 'a plan entry of another organisation (Org A\'s RIV) is not accepted');
  r = await putIndex([row(1, { plan_id: sid(a1) })]);
  ok(r.status === 200, 'with the plan entry the plan route returned, the same write goes through');
  r = await putIndex([row(1, { plan_id: sid(a1) }), row(2, { plan_id: sid(a1) })]);
  ok(r.status === 402 && /own/.test(r.body.message), 'a second project cannot borrow the first one\'s plan entry (slot)');
  r = await putIndex([row(1, { plan_id: sid(a1) }), row(2, { plan_id: sid(a2) }), row(3, { plan_id: 555 })]);
  ok(r.status === 402 && JSON.parse((await call('GET', idxUrl, null, cy)).body.data).projects.length === 1, 'a refused write changes nothing: the stored index still holds one project');
  r = await putIndex([row(1, { plan_id: sid(a1) }), row(2, { plan_id: sid(a2) })]);
  ok(r.status === 200, 'two projects with their own plan entries are accepted');
  ok((await call('PUT', `/api/orgs/${orgC}/records/version/20`, { data: '{}' }, cy)).status === 200 && (await call('PUT', `/api/orgs/${orgC}/records/version/77`, { data: '{}' }, cy)).status === 200, 'a version payload of an active project, and one not in the index yet (written before its index entry), are accepted');
  ok((await call('PUT', `/api/orgs/${orgC}/records/session/all`, { data: '[]' }, cy)).status === 200 && (await call('PUT', `/api/orgs/${orgC}/records/project/session`, { data: '{}' }, cy)).status === 200, 'chat sessions and the last-open pointer are not gated');

  console.log('archived and read-only projects take no writes (server side)');
  ok((await plan('archive', { projectId: sid(a1) })).status === 200, 'project 1 is archived through the plan route');
  r = await call('PUT', `/api/orgs/${orgC}/records/version/10`, { data: '{"changed":1}' }, cy);
  ok(r.status === 402 && r.body.code === 'entitlement_project_archived', 'writing a version of an archived project is refused: ' + r.status + ' ' + r.body.code);
  r = await putIndex([row(1, { plan_id: sid(a1), archived_at: 'now', updated_at: 'u' }), row(2, { plan_id: sid(a2) })]);
  ok(r.status === 200, 'the archive flag itself still syncs (only archived_at / updated_at moved)');
  r = await putIndex([row(1, { plan_id: sid(a1), archived_at: 'now', name: 'renamed' }), row(2, { plan_id: sid(a2) })]);
  ok(r.status === 402 && r.body.code === 'entitlement_project_archived', 'changing an archived project in the index is refused');
  await plan('unarchive', { projectId: sid(a1) });
  await setPlan(db, { accountId: Number(orgC), user: 'ops', tier: 'pro' });
  const a3b = await plan('import', { identity: { short: 'CCC', db: 'p6' }, name: 'CCC' });
  ok(a3b.status === 200, 'on Pro a third project imports');
  r = await putIndex([row(1, { plan_id: sid(a1) }), row(2, { plan_id: sid(a2) }), row(3, { plan_id: sid(a3b) })]);
  ok(r.status === 200, 'and is written');
  await setPlan(db, { accountId: Number(orgC), user: 'ops', tier: 'free' });
  r = await call('PUT', `/api/orgs/${orgC}/records/version/30`, { data: '{"edit":1}' }, cy);
  ok(r.status === 402 && r.body.code === 'entitlement_project_read_only', 'after the downgrade a write to the read-only project is refused: ' + r.body.code);
  r = await call('PUT', `/api/orgs/${orgC}/records/scenario/30`, { data: '{}' }, cy);
  ok(r.status === 402, 'so is a record kept on its version');
  r = await putIndex([row(1, { plan_id: sid(a1) }), row(2, { plan_id: sid(a2) }), row(3, { plan_id: sid(a3b), name: 'edited' })]);
  ok(r.status === 402 && r.body.code === 'entitlement_project_read_only', 'and a change to its index entry');
  r = await call('PUT', `/api/orgs/${orgC}/records/version/10`, { data: '{"edit":1}' }, cy);
  ok(r.status === 200, 'the projects inside the limit stay writable');
  const refusals = (await auditLog(db, Number(orgC))).filter(a => a.action === 'write');
  ok(refusals.length >= 6 && refusals.every(a => a.result === 'refuse' && a.planTier && a.code && a.user === 'cy@example.com'), 'every refused write is in the plan audit: who, project, refused, plan tier, code (' + refusals.length + ' rows)');

  console.log('the Projects store with and without the plan service');
  const rs = await openRemoteStorage({ org: orgC, fetchImpl: fetchAs(cy) });
  const skipping = createStore({ E, storage: rs, fetchText: async () => '', user: 'cy' }); // signed in, but never asked /plan/import
  const nBefore = (await skipping.projects()).length;
  const eSkip = await refusal(skipping.createProject({ project: E.buildConstruction(), name: 'Sneaky', code: 'SNK' }));
  ok(eSkip && eSkip.planRefused && /plan entry|plan\/import/.test(eSkip.message) && eSkip.code === 'entitlement_required', 'createProject without the plan service throws a plan refusal from the server\'s 402: ' + (eSkip && eSkip.message));
  ok((await skipping.projects()).length === nBefore, 'and the storage rolled the project back');
  const pa = await openPlanApi({ org: orgC, fetchImpl: fetchAs(cy) });
  const asked = createStore({ E, storage: await openRemoteStorage({ org: orgC, fetchImpl: fetchAs(cy) }), fetchText: async () => '', planApi: pa, user: 'cy' });
  ok(pa.snapshot.readOnlyIds.length === 1, 'the plan snapshot lists the read-only project');
  const mine = await asked.createProject({ project: E.buildConstruction(), name: 'Mine', code: 'MINE' }).catch(e => e);
  ok(mine instanceof Error && mine.planRefused && /2 active projects/.test(mine.message), 'with the plan service the refusal is the plan refusal (a third project on free): ' + mine.message);

  console.log('read-only projects take no change in the store either (downgrade)');
  {
    const eSave = await refusal(store.saveVersion(extra.cutoffs[0].id, {}));
    ok(eSave && /read-only/.test(eSave.message) && /beyond the plan limit/.test(eSave.message), 'saveVersion on a project beyond the limit is refused: ' + (eSave && eSave.message));
    ok((await refusal(store.patchProject(extra.id, { notes: 'x' })) || {}).message?.includes('read-only') && (await refusal(store.patchCutoff(extra.cutoffs[0].id, { notes: 'x' })) || {}).message?.includes('read-only'), 'so are patchProject and patchCutoff');
    let eRec = null; try { store.saveRecord(extra.cutoffs[0].id, 'k', { a: 1 }); } catch (e) { eRec = e; }
    ok(eRec && /read-only/.test(eRec.message), 'and saveRecord');
    const inLimit = (await store.projects()).find(p => !store.planStatus().readOnlyIds.includes(p.id) && !p.archived_at);
    ok(inLimit && (await store.saveVersion(inLimit.cutoffs[0].id, {})).ver >= 2, 'a project inside the limit still saves versions');
    // the same without a plan service: the local rules (free plan passed to createStore) after the plan changed under the same storage
    const shared = memory();
    const pro = createStore({ E, storage: shared, fetchText: async () => '', plan: { activeLimit: 5, archivesPerWeek: 2 } });
    for (const c of ['L1', 'L2', 'L3']) await imp(pro, c);
    const free = createStore({ E, storage: shared, fetchText: async () => '', plan: { activeLimit: 2, archivesPerWeek: 2 } }); // free pinned to 2 here: the downgrade needs a small cap
    const l3 = (await free.projects()).find(p => p.code === 'L3'), l1 = (await free.projects()).find(p => p.code === 'L1');
    const eL = await refusal(free.saveVersion(l3.cutoffs[0].id, {}));
    ok(eL && /read-only/.test(eL.message) && (await free.saveVersion(l1.cutoffs[0].id, {})).ver === 2, 'local plan rules: after a downgrade the newest project is read-only and the first still saves');
  }

  console.log('admin plan limits (SCHEDMATE_ADMIN_EMAILS, server/plans.mjs adminPlanRoutes) — instance-wide, never gated by org ROLES');
  ok((await call('GET', '/api/admin/plans')).status === 401, 'signed out: sign in first');
  ok((await call('GET', '/api/admin/plans', null, ana)).status === 404, 'a signed-in non-admin gets 404, same as the route not existing (fails closed)');
  ok((await call('PUT', '/api/admin/plans/free', { activeLimit: 1, archivesPerWeek: 1 }, ana)).status === 404, 'a non-admin cannot write it either, even as the owner of an organisation');
  const admin = await signIn('admin@example.com'); // ADMIN_APP's admins: ['admin@example.com'] below
  const list0 = await call('GET', '/api/admin/plans', null, admin);
  ok(list0.status === 200 && list0.body.plans.length === 4 && list0.body.plans.some(p => p.tier === 'plus' && p.activeLimit === 20 && p.archivesPerWeek === null) && list0.body.plans.find(p => p.tier === 'free').activeLimit === 2, 'an admin reads the tiers: free is at active_limit 2 (pinned by this suite; the migration seeds 20), plus is listed');
  const put1 = await call('PUT', '/api/admin/plans/free', { activeLimit: 3, archivesPerWeek: 4 }, admin);
  ok(put1.status === 200 && put1.body.activeLimit === 3 && put1.body.archivesPerWeek === 4, 'an admin raises the free tier to 3 active / 4 archives per week');
  ok((await call('GET', `/api/orgs/${org}/plan`, null, ana)).body.limit === 3, 'every account already on that tier reads the new limit immediately (Org A is still free)');
  const put2 = await call('PUT', '/api/admin/plans/pro', { activeLimit: '', archivesPerWeek: null }, admin);
  ok(put2.status === 200 && put2.body.activeLimit === null && put2.body.archivesPerWeek === null, 'blank (or null) round-trips as unlimited: the plans table\'s own NULL convention');
  ok((await call('PUT', '/api/admin/plans/free', { activeLimit: -1, archivesPerWeek: 2 }, admin)).status === 400, 'a negative limit is refused (400)');
  ok((await call('PUT', '/api/admin/plans/free', { activeLimit: 'x', archivesPerWeek: 2 }, admin)).status === 400, 'a non-numeric limit is refused (400)');
  ok((await call('PUT', '/api/admin/plans/bogus', { activeLimit: 1, archivesPerWeek: 1 }, admin)).status === 404, 'an unknown tier is refused (404)');
  await call('PUT', '/api/admin/plans/free', { activeLimit: 2, archivesPerWeek: 2 }, admin); // restore: the rest of this file assumes the seeded free plan

  console.log('plan preview (owner sha256 / SCHEDMATE_ADMIN_EMAILS)');
  ok(OWNER_PLAN_PREVIEW_SHA256.length === 1 && /^[0-9a-f]{64}$/.test(OWNER_PLAN_PREVIEW_SHA256[0]), 'owner plan preview uses SHA-256 digest without plaintext personal email');
  ok(canPlanPreview('preview-owner@example.com', [], ['preview-owner@example.com']) && canPlanPreview('Admin@Example.com', ['admin@example.com']) && !canPlanPreview('ana@example.com', ['admin@example.com']), 'owner digest, preview emails and listed admins may preview; others may not');
  ok((await call('POST', `/api/orgs/${org}/plan/preview`, { mode: 'expired' }, ana)).status === 404, 'a non-preview account gets 404 for plan preview');
  const adminMe0 = await call('GET', '/api/auth/me', null, admin);
  ok(adminMe0.status === 200 && adminMe0.body.planPreview === true, '/api/auth/me carries planPreview for an allowed email');
  let adminOrgId = (adminMe0.body.orgs.find(o => o.role === 'owner') || {}).id;
  if (!adminOrgId) adminOrgId = (await call('POST', '/api/orgs', { name: 'Admin Org' }, admin)).body.id;
  const expired = await call('POST', `/api/orgs/${adminOrgId}/plan/preview`, { mode: 'expired' }, admin);
  ok(expired.status === 200 && expired.body.plan === 'free' && expired.body.mode === 'expired', 'expired preview sets free + past trial end');
  const orgRow = (await call('GET', '/api/auth/me', null, admin)).body.orgs.find(o => String(o.id) === String(adminOrgId));
  ok(orgRow && trialState(orgRow).state === 'expired', 'after expired preview the org reads as trial expired');
  const live = await call('POST', `/api/orgs/${adminOrgId}/plan/preview`, { mode: 'trial' }, admin);
  ok(live.status === 200 && trialState({ plan: live.body.plan, trialEndsAt: live.body.trialEndsAt }).state === 'trial', 'trial preview restores an active free trial');
  const pro = await call('POST', `/api/orgs/${adminOrgId}/plan/preview`, { mode: 'pro' }, admin);
  ok(pro.status === 200 && pro.body.plan === 'pro' && pro.body.trialEndsAt == null, 'pro preview clears the trial end');
  ok((await call('POST', `/api/orgs/${adminOrgId}/plan/preview`, { mode: 'bogus' }, admin)).status === 400, 'an unknown preview mode is refused');
  ok((await call('POST', `/api/orgs/${org}/plan/preview`, { mode: 'pro' }, admin)).status === 404, 'preview on another organisation is not found');
  ok(PLAN_PREVIEW_MODES.join(',') === 'trial,expired,free,plus,pro,team', 'six preview modes');
  const applied = await applyPlanPreview(db, { accountId: Number(adminOrgId), user: 'admin@example.com', mode: 'plus', now: Date.parse('2026-10-05T09:00:00Z') });
  ok(applied.plan === 'plus' && applied.trialEndsAt == null, 'plus preview clears the trial end date');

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
  await db.close();
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
