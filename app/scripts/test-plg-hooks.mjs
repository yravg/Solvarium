// PLG-042: extension hooks and routines (plugins/hooks.js). A Spider-script or JS command placed on cpm.solved / project.saved runs once per event,
// never re-enters, stops at its tier (above T1 = a confirmation card, nothing runs), only warns when it fails, and runs as a proposal on a copy
// (the open project is untouched until Accept). routine.cadence commands run from the server's cadence trigger events when due.
// A JS command on a hook point runs in the PLG-021 worker bridge (worker_threads stand-in) under the same runner and tier rules.
// boot.js tracks the started records with hooks (app._xHooks); app.wsHook loads nothing without them.   node scripts/test-plg-hooks.mjs
import { hooksOf, hookTier, hookRoutine, createHookRunner, fireHooks, cadenceHooks, pendingHooks, dropHook, runHook, acceptHook } from '../src/plugins/hooks.js';
import { validateManifest } from '../src/plugins/manifest.js';
import { openRegistry, memoryBackend } from '../src/plugins/localRegistry.js';
import { bootExtensions } from '../src/plugins/boot.js';
import { wsWindowActions } from '../src/state/wsWindows.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; };
globalThis.localStorage = memStore();
const enc = (s) => new TextEncoder().encode(s);
const E = await import('../src/engine/engine.js');

const M = (o = {}) => ({ key: 'acme.checks', name: 'Acme checks', version: '1.0.0', apps: ['solvarium'], author: { name: 'Acme Planning' }, scopes: ['schedule:read', 'schedule:propose'],
  commands: [{ id: 'stretch', name: 'Stretch A', kind: 'spider-script', file: 'cmd/stretch.spd', placements: [{ at: 'cpm.solved' }, { at: 'project.saved' }] },
    { id: 'weekly', name: 'Weekly tidy', kind: 'spider-script', file: 'cmd/stretch.spd', placements: [{ at: 'routine.cadence', cadence: 'weekly' }] },
    { id: 'js', name: 'JS hook', kind: 'js', file: 'cmd/a.js', placements: [{ at: 'project.opened' }] }], ...o });
const FILES = { 'cmd/stretch.spd': enc('SM_SETDUR (A, 9);'), 'cmd/a.js': enc('export default () => 1;') };

// ---------- the model ----------
{
  ok(validateManifest(M(), { files: FILES }).ok, 'a manifest with hook and routine placements is valid');
  const noCad = M({ commands: [{ id: 'c', kind: 'spider-script', file: 'cmd/stretch.spd', placements: [{ at: 'routine.cadence' }] }] });
  ok(validateManifest(noCad, { files: FILES }).errors.some(e => /cadence must be one of hourly, daily, weekly, monthly/.test(e)), 'routine.cadence needs a cadence');
  const wrongCad = M({ commands: [{ id: 'c', kind: 'spider-script', file: 'cmd/stretch.spd', placements: [{ at: 'palette', cadence: 'daily' }] }] });
  ok(validateManifest(wrongCad, { files: FILES }).errors.some(e => /cadence belongs to routine.cadence only/.test(e)), 'a cadence on another placement is refused');
  const hs = hooksOf([{ manifest: M() }], 'cpm.solved');
  ok(hs.length === 1 && hs[0].id === 'acme.checks:stretch' && hs[0].tier === 'T1', 'hooksOf: the Spider-script command on that point');
  const js = hooksOf([{ manifest: M() }], 'project.opened');
  ok(js.length === 1 && js[0].kind === 'js' && js[0].cmd === 'js' && js[0].tier === 'T1', 'hooksOf: a JS command on a hook point is a hook too, kind js | ' + JSON.stringify(js));
  ok(hookTier({ scopes: ['schedule:read', 'ui:dialogs', 'calendars:write'] }, 'js') === 'T2' && hookTier({ scopes: ['schedule:read', 'calendars:write'] }) === 'T0', 'a JS hook reaches every scope it asks for, a Spider script only the script scopes');
  ok(hooksOf([{ manifest: M() }], 'routine.cadence')[0].cadence === 'weekly' && hooksOf([{ manifest: M() }], 'plan.levelled').length === 0, 'cadence hooks carry their cadence; no hook on an unused point');
  ok(hookTier({ scopes: ['schedule:read'] }) === 'T0' && hookTier({ scopes: ['schedule:write'] }) === 'T2' && hookTier({ scopes: ['files:export', 'ui:dialogs'] }) === 'T3', 'the tier is the highest scope a script can use');
  const r = hookRoutine(hs[0]);
  ok(r.maxTier === 'T1' && r.steps.length === 1 && r.steps[0].tool === 'propose', 'a hook runs as a routine with the approval tier T1');
}

// ---------- the runner: once, no re-entry, stops at its tier, only warns ----------
{
  const runs = [], warns = [];
  let inner = null;
  const runner = createHookRunner({ run: async (h) => { runs.push(h.id); if (h.id === 'a:loop') inner = await runner.fire('cpm.solved', [h], { event: {} }); if (h.id === 'a:boom') throw new Error('boom'); return { ok: 1 }; }, warn: (h, m) => warns.push(h.id + ' ' + m) });
  const h = (id, tier = 'T1') => ({ id, name: id, tier, point: 'cpm.solved' });
  const ev = {};
  const a = await runner.fire('cpm.solved', [h('a:one')], { event: ev });
  const b = await runner.fire('cpm.solved', [h('a:one')], { event: ev });
  ok(a[0].status === 'ran' && b[0].status === 'once' && runs.join() === 'a:one', 'a hook runs once per event');
  ok((await runner.fire('cpm.solved', [h('a:one')], { event: {} }))[0].status === 'ran', 'a new event runs it again');
  const loop = await runner.fire('cpm.solved', [h('a:loop')], { event: {} });
  ok(loop[0].status === 'ran' && inner[0].status === 'busy' && runner.busy() === false, 'an event raised while a hook runs is dropped (never re-enters), the guard is released');
  runs.length = 0;
  const tiers = await runner.fire('cpm.solved', [h('a:t2', 'T2'), h('a:t3', 'T3'), h('a:t0', 'T0')], { event: {} });
  ok(tiers[0].status === 'card' && tiers[1].status === 'card' && tiers[2].status === 'ran' && runs.join() === 'a:t0', 'T2 and T3 hooks do not run: each leaves a confirmation card; a T0 hook runs');
  ok(/Routines may only go up to T1/.test(tiers[0].card.question) && tiers[0].card.hook.id === 'a:t2', 'the card says why and names the hook');
  const f = await runner.fire('cpm.solved', [h('a:boom'), h('a:after')], { event: {} });
  ok(f[0].status === 'failed' && f[1].status === 'ran' && warns.join() === 'a:boom boom', 'a failing hook only warns; the next one still runs');
}

// ---------- the app side: a proposal on a copy ----------
const chain = () => {
  const H = 90, cal = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const mk = (id, dur, preds) => ({ id, name: 'Act ' + id, dur, preds, req: {}, crash: null, cal: 'all7', wbs: 'Ph1' });
  return { key: 'custom', name: '1km road #5', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: cal }, resources: [],
    activities: [mk('A', 5, []), mk('B', 4, [{ id: 'A', type: 'FS', lag: 0 }])], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'GBP' };
};
const stubApi = (rec, { role = 'planner' } = {}) => {
  const toasts = [], prefs = {}, P = chain();
  const api = {
    app: { state: { startDate: '2024-07-15' }, _xHooks: new Map(rec ? [[rec.key, rec]] : []) },
    project: () => P, engine: () => E, role: () => role, toast: (m) => toasts.push(m), t: (k, v) => k + (v ? ' ' + JSON.stringify(v) : ''),
    prefs: (id) => ({ get: (k, d) => (prefs[id + k] !== undefined ? prefs[id + k] : d), set: (k, v) => { prefs[id + k] = v; } }),
  };
  return { api, toasts, P };
};
{
  const rec = { key: 'acme.checks', version: '1.0.0', manifest: M(), files: FILES, enabled: true };
  const { api, toasts, P } = stubApi(rec);
  const out = await fireHooks(api, 'cpm.solved');
  const p = pendingHooks().find(x => x.id === 'acme.checks:stretch');
  ok(out[0].status === 'ran' && p && p.kind === 'proposal' && p.rows.length === 1 && p.rows[0].after === 9, 'cpm.solved runs the script as a proposal: one row, A to 9 days');
  ok(P.activities[0].dur === 5 && p.base === P, 'the open project is untouched until Accept');
  ok(toasts.some(x => /ws.plgpol.hook_waiting/.test(x)), 'a toast says where the proposal waits');
  ok((await fireHooks(api, 'cpm.solved'))[0].status === 'once', 'the same solved project does not run the hook twice');
  const s1 = await fireHooks(api, 'project.saved', { id: 'v7' }), s2 = await fireHooks(api, 'project.saved', { id: 'v7' }), s3 = await fireHooks(api, 'project.saved', { id: 'v8' });
  ok(s1[0].status === 'ran' && s2[0].status === 'once' && s3[0].status === 'ran', 'project.saved runs once per saved version');
  dropHook('acme.checks:stretch');
  ok(!pendingHooks().length, 'Dismiss drops the proposal');
  const v = stubApi(rec, { role: 'viewer' });
  ok((await fireHooks(v.api, 'cpm.solved')).length === 0, 'a viewer runs no hook');
  const broken = { ...rec, files: { ...FILES, 'cmd/stretch.spd': enc('SM_SETDUR (NOPE, 9);') } };
  const b = stubApi(broken);
  const bo = await fireHooks(b.api, 'cpm.solved');
  ok(bo[0].status === 'failed' && b.toasts.some(x => /ws.plgpol.hook_failed/.test(x) && /NOPE/.test(x)) && !pendingHooks().length, 'a failing script warns with the engine message and proposes nothing');
  const t3 = { ...rec, manifest: M({ scopes: ['schedule:read', 'files:export'] }) };
  const c = stubApi(t3);
  const co = await fireHooks(c.api, 'cpm.solved');
  const card = pendingHooks().find(x => x.kind === 'card');
  ok(co[0].status === 'card' && card && card.hook.tier === 'T3' && c.P.activities[0].dur === 5, 'a T3 hook leaves a card and does not run');
  dropHook(card.id); await runHook(c.api, card.hook);
  ok(pendingHooks().some(x => x.kind === 'proposal'), 'Confirm runs it once, still as a proposal');
  for (const x of pendingHooks()) dropHook(x.id);

  // Accept commits once; the cpm.solved of that commit runs no hook, so a hook that is not idempotent does not loop on every Accept
  {
    const a = stubApi(rec);
    let cur = a.P;
    a.api.project = () => cur;
    a.api.commit = (p) => { cur = p; return { ok: true }; };
    await fireHooks(a.api, 'cpm.solved');
    const prop = pendingHooks().find(x => x.kind === 'proposal');
    ok(prop && await acceptHook(a.api, prop) === true && cur !== a.P && cur.activities[0].dur === 9 && !pendingHooks().length, 'Accept commits the proposal and drops it');
    ok((await fireHooks(a.api, 'cpm.solved')).length === 0 && !pendingHooks().length, 'the cpm.solved of the accepted commit runs no hook (no accept loop)');
    cur = { ...cur, activities: cur.activities.map(x => ({ ...x })) };
    ok((await fireHooks(a.api, 'cpm.solved'))[0].status === 'ran', 'the next edit runs the hook again');
    for (const x of pendingHooks()) dropHook(x.id);
  }

  // routine.cadence from the server's trigger events
  const r = stubApi(rec), now = Date.UTC(2026, 9, 1);
  const c1 = await cadenceHooks(r.api, [{ id: 1, kind: 'cadence' }], now);
  const c2 = await cadenceHooks(r.api, [{ id: 2, kind: 'cadence' }], now + 3600e3);
  const c3 = await cadenceHooks(r.api, [{ id: 3, kind: 'cadence' }], now + 8 * 24 * 3600e3);
  ok(c1.length === 1 && c1[0].id === 'acme.checks:weekly' && c1[0].status === 'ran', 'a cadence event runs the weekly routine the first time');
  ok(c2.length === 0 && c3.length === 1, 'an hourly cadence event does not make a weekly routine run hourly; a week later it runs again');
  ok((await cadenceHooks(r.api, [{ id: 4, kind: 'email' }], now + 30 * 24 * 3600e3)).length === 0, 'another kind of event does not start a cadence routine');
  for (const x of pendingHooks()) dropHook(x.id);
}

// ---------- JS commands on hook points: the PLG-021 worker bridge, same once / no re-entry / tier rules, warn only ----------
{
  const { makeApi } = await import('../src/workspace/api.js');
  const { nodeSkillWorker } = await import('./lib-skill-worker.mjs');
  globalThis.Worker = function NodeWorker() { return nodeSkillWorker(); }; // skillSandbox's browser path, served by worker_threads
  const PROPOSE = `const a = await sol.activities.get('A'); const c = await sol.context();
await sol.changes.propose({ label: 'Stretch A', edits: [{ activityId: 'A', field: 'duration', after: a.dur + 1 }] }); return c.args.trigger;`;
  const jrec = (code = PROPOSE, scopes = ['schedule:read', 'schedule:propose']) => {
    const manifest = { key: 'acme.js', name: 'Acme JS', version: '1.0.0', apps: ['solvarium'], author: { name: 'Acme Planning' }, scopes,
      commands: [{ id: 'jsx', name: 'JS stretch', kind: 'js', file: 'cmd/j.js', placements: [{ at: 'cpm.solved' }] }] };
    return { key: manifest.key, version: manifest.version, enabled: true, manifest, files: { 'cmd/j.js': enc(code) } };
  };
  const appOf = (rec, role = 'planner') => ({ E, project: chain(), state: { startDate: '2024-07-15', tab: 'gantt', role }, setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); },
    toasts: [], toastUndo(t) { this.toasts.push(t); }, replies: [], agentReply(m) { this.replies.push(m); }, attachProposalImpact: (p) => p,
    commits: [], wsCommit(p, label) { this.project = p; this.commits.push(label); return { ok: true }; }, _xHooks: new Map([[rec.key, rec]]) });
  ok(validateManifest(jrec().manifest, { files: jrec().files }).ok, 'a JS command on cpm.solved is a valid manifest');
  const app = appOf(jrec()), api = makeApi(app), P0 = app.project;
  const out = await fireHooks(api, 'cpm.solved');
  ok(out.length === 1 && out[0].status === 'ran' && out[0].result.changed === true, 'cpm.solved runs the JS hook in the worker | ' + JSON.stringify(out));
  const pr = app.replies[0] && app.replies[0].proposal;
  ok(app.replies.length === 1 && pr && pr.edits[0].activityId === 'A' && pr.edits[0].after === 6, 'its changes.propose is one proposal card: A to 6 days');
  ok(app.commits.length === 0 && app.project === P0 && P0.activities[0].dur === 5, 'a JS hook writes nothing: the open project is untouched until Accept');
  ok(app.toasts.some(x => /agent panel/.test(x)), 'a toast says the proposal waits for Accept | ' + app.toasts.join(' / '));
  ok((await fireHooks(api, 'cpm.solved'))[0].status === 'once' && app.replies.length === 1, 'the same solved project does not run the JS hook twice');
  app.project = { ...P0, activities: P0.activities.map(a => ({ ...a })) };
  const first = fireHooks(api, 'cpm.solved');
  app.project = { ...P0, activities: P0.activities.map(a => ({ ...a })) };
  const during = await fireHooks(api, 'cpm.solved');
  ok(during.length === 1 && during[0].status === 'busy', 'an event raised while the JS hook runs is dropped (never re-enters)');
  ok((await first)[0].status === 'ran' && app.replies.length === 2, 'the running JS hook finishes and proposes once');

  // the tier: a JS hook that asks for schedule:write (T2) does not run unattended; it leaves a card, and even called directly it cannot commit
  const WRITE = `await sol.changes.transaction('Stretch', async (tx) => { tx.activities.update('A', { dur: 9 }); }); return 'wrote';`;
  const w = appOf(jrec(WRITE, ['schedule:read', 'schedule:write'])), wapi = makeApi(w);
  const wo = await fireHooks(wapi, 'cpm.solved');
  const card = pendingHooks().find(x => x.kind === 'card' && x.hook.kind === 'js');
  ok(wo[0].status === 'card' && card && card.hook.tier === 'T2' && w.commits.length === 0 && w.project.activities[0].dur === 5, 'a T2 JS hook leaves a confirmation card and does not run');
  let denied = '';
  try { await runHook(wapi, card.hook); } catch (e) { denied = e.message; }
  ok(/^SCOPE_DENIED/.test(denied) && /stops at T1/.test(denied) && w.commits.length === 0, 'run unattended anyway, the guard stops it at T1 | ' + denied);
  dropHook(card.id);
  await runHook(wapi, card.hook, {}, 'planner');
  ok(w.commits.length === 1 && w.project.activities[0].dur === 9, 'Confirm (the planner) runs it once: one commit, one undo step');

  // warn only: a JS hook that throws is a toast, the event goes on
  const b = appOf(jrec('throw new Error("boom from js");')), bapi = makeApi(b);
  let threw = false, bo = null;
  try { bo = await fireHooks(bapi, 'cpm.solved'); } catch { threw = true; }
  ok(!threw && bo[0].status === 'failed' && /boom from js/.test(bo[0].error) && b.toasts.some(x => /boom from js/.test(x)), 'a failing JS hook only warns | ' + JSON.stringify(bo));
  const v = appOf(jrec(), 'viewer');
  ok((await fireHooks(makeApi(v), 'cpm.solved')).length === 0 && v.replies.length === 0, 'a viewer runs no JS hook');
  for (const x of pendingHooks()) dropHook(x.id);
  delete globalThis.Worker;
}

// ---------- boot tracks the records with hooks; wsHook loads nothing without them ----------
{
  const app = { wsFeatures: () => [] };
  const reg = openRegistry({ backend: memoryBackend() });
  await reg.install({ manifest: M(), files: FILES });
  const b = await bootExtensions(app, { registry: reg, policy: {}, killList: [] });
  ok(app._xHooks && app._xHooks.has('acme.checks'), 'boot keeps the started records that have hooks');
  await reg.setEnabled('acme.checks', false); await new Promise(r => setTimeout(r, 5));
  ok(!app._xHooks.has('acme.checks'), 'a disabled extension has no hook');
  b.off();
  const app2 = { wsFeatures: () => [] }, reg2 = openRegistry({ backend: memoryBackend() });
  await reg2.install({ manifest: M(), files: FILES });
  const b2 = await bootExtensions(app2, { registry: reg2, policy: {}, killList: [{ key: 'acme.checks', version: '' }] });
  ok(!app2._xHooks || !app2._xHooks.size, 'a killed extension has no hook');
  b2.off();
  ok(wsWindowActions.wsHook.call({}, 'cpm.solved') === null && wsWindowActions.wsHook.call({ _xHooks: new Map() }, 'cpm.solved') === null, 'no extension with hooks: wsHook loads nothing');
}

console.log(fail ? `test:plg-hooks FAILED: ${fail} of ${pass + fail}` : `test:plg-hooks passed: ${pass} checks`);
process.exit(fail ? 1 : 0);
