// PlanLab PRD wave 6 (pl6-scale): IMP-007, editing a schedule above the lazy threshold (analysis/gantt/rowWindow.js LAZY.rows).
//   - the CPM of such an edit leaves the page (state/workspace.js wsCommitBig -> workspace/logic/cpmBig.js); the answer equals the engine's;
//     an answer for a project that is no longer open is dropped; Undo back to a project whose answer was dropped calculates it; an edit that
//     cannot be solved is undone. Under the threshold wsCommit is the synchronous code it always was.
//   - per-render values are kept per project (memo / actMap), not rebuilt on a selection.
//   - engine topoOrder is linear (same order as before).
// The Web Worker is the worker_threads twin lib-cpmbig-worker.mjs, counted. Usage: npm run test:pl6-scale
import assert from 'node:assert/strict';
import { Worker as NodeWorker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { loadKit } from './agent-harness.mjs';
import { workspaceActions } from '../src/state/workspace.js';
import { LAZY } from '../src/analysis/gantt/rowWindow.js';
import { packCpm, unpackCpm, cpmBigAsync } from '../src/workspace/logic/cpmBig.js';
import { currentPhase } from '../src/workspace/logic/selectorBar.js';
import { runHealth } from '../src/agent/dcma.js';
import { DEFAULT_SCHEME } from '../src/analysis/quality/metrics.js';
import { problemsOf } from '../src/workspace/shell/problemsFeed.js';
import { buildProblems } from '../src/workspace/logic/problems.js';
import { historyActions } from '../src/state/history.js';
import { withDeadline } from './lib-deadline.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } };
let spawned = 0;
const NodeTwin = class {
  constructor() { spawned++; this.w = new NodeWorker(new URL('./lib-cpmbig-worker.mjs', import.meta.url)); this.w.on('message', (data) => this.onmessage({ data })); this.w.on('error', (e) => this.onerror(e)); }
  postMessage(m) { this.w.postMessage(m); }
  terminate() { this.w.terminate(); }
};
const spawn = () => new NodeTwin();

const kit = await loadKit(), E = kit.E;
const act = (id, dur, preds = [], more = {}) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: {}, ...more });
const HB = 4000, wk5 = [1, 1, 1, 1, 1, 0, 0];
const net = (N) => ({ key: 'custom', name: 'net', unit: 'wd', horizon: HB, defaultCal: 'wd5', dataDate: 6, calendars: { wd5: E.makeCalendar('wd5', '5-day', wk5, 0, HB) }, resources: [{ id: 'CREW', name: 'Crew', cap: 2 }],
  activities: Array.from({ length: N }, (_, i) => act('A' + i, 1 + (i % 4), i % 40 < 2 ? [] : ['A' + (i - 2)], {
    req: { CREW: 1 }, ...(i === 5 ? { kind: 'LOE', preds: [{ id: 'A3', type: 'SS', lag: 0 }] } : {}), ...(i === 0 ? { status: 'Active', actStart: 0, remain: 1 } : {}) })) });
const dur = (p, id, d) => ({ ...p, activities: p.activities.map(a => (a.id === id ? { ...a, dur: d } : a)) });

console.log('IMP-007 the CPM from the worker is the engine\'s');
{
  const p = net(500), cpm = E.solveCPM(p), order = E.makeOrder(p, 'LST');
  ok(cpm.ok && Object.keys(cpm.loeDur || {}).length >= 0, 'the sample solves');
  const back = await unpackCpm(p, packCpm(p, cpm, order));
  eq(back.cpm, cpm, 'packed into typed arrays and back: every field of solveCPM as it was (maps, the critical set, the order, the rest)');
  eq(back.order, order, 'and the LST order');
  const s0 = spawned, r = await cpmBigAsync(p, () => true, spawn);
  eq([spawned - s0, r.cpm, r.order], [1, cpm, order], 'cpmBigAsync: one worker, the same result and order as the page');
  eq(r.findings, JSON.parse(JSON.stringify(runHealth(p, cpm))), 'and the health checks of that result, run in the worker');
  const scheme = { ...DEFAULT_SCHEME, name: 'Mine' };
  eq((await cpmBigAsync(p, () => true, spawn, scheme)).findings, JSON.parse(JSON.stringify(runHealth(p, cpm, scheme))), 'with the scheme it is given');
  eq(await cpmBigAsync(p, () => false, spawn), null, 'a job whose project is no longer open returns nothing');
  const loop = dur(p, 'A0', 2); loop.activities[0] = { ...loop.activities[0], preds: [{ id: 'A2', type: 'FS', lag: 0 }] };
  const bad = await cpmBigAsync(loop, () => true, spawn);
  eq([bad.cpm.ok, bad.cpm.error, bad.order], [false, E.solveCPM(loop).error, null], 'a schedule that cannot be solved comes back with the engine\'s reason');
  eq(await cpmBigAsync(p, () => true, () => null), { cpm, order }, 'without a worker the solve runs on the page (and the page runs the checks, as before)');
}

// the app's own commit path on the headless stand-in, with a one-step undo that restores what state/history.js histRestore restores
const headless = (project) => {
  const app = kit.makeApp(project, { custom: true });
  for (const [k, f] of Object.entries(workspaceActions)) app[k] = f.bind(app);
  Object.assign(app, { conv: [], log: [], _steps: [],
    snapUndo(label) { this._undo = { label, before: this.span(this.curSchedule()), project: this.project, baseline: this.baseline, order: this.order }; this._steps.push(this._undo); },
    undo() { const u = this._steps.pop(); Object.assign(this, { project: u.project, baseline: u.baseline, order: u.order }); this.wsBigCatchUp(); } });
  app.page = 0;
  app.E = { ...E, solveCPM: (...a) => { app.page++; return E.solveCPM(...a); }, solveCPMFrom: (...a) => { app.page++; return E.solveCPMFrom(...a); } }; // SCH-014: a small edit solves incrementally from the schedule on screen
  return app;
};

console.log('IMP-007 under the threshold the commit is synchronous');
{
  globalThis.Worker = NodeTwin;
  const a = headless(net(300)), s0 = spawned, e = dur(a.project, 'A9', 9), r = a.wsCommit(e, 'Duration A9');
  eq([r.ok, r.pending, spawned - s0, a.page, a.baseline === r.cpm, r.cpm, a.order], [true, undefined, 0, 1, true, E.solveCPM(e), E.makeOrder(e, 'LST')], 'no worker, one solve on the page, the result is there when the call returns');
  const loop = dur(a.project, 'A0', 2); loop.activities[0] = { ...loop.activities[0], preds: [{ id: 'A2', type: 'FS', lag: 0 }] };
  eq([a.wsCommit(loop, 'Loop').ok, a.project === e], [false, true], 'an edit that cannot be solved changes nothing');
  ok(/if \(edited\.activities\.length > LAZY\.rows && edited\.activities\.length <= LAZY\.worker && typeof Worker !== 'undefined'\) return this\.wsCommitBig\(edited, label\);/.test(src('state/workspace.js')), 'the worker path is taken only above LAZY.rows');
}

console.log('IMP-007 above the threshold the CPM leaves the page');
{
  const rows = LAZY.rows; LAZY.rows = 200;
  try {
    const a = headless(net(300)), b0 = a.baseline, s0 = spawned;
    const e1 = dur(a.project, 'A9', 9), r = a.wsCommit(e1, 'Duration A9');
    eq([r.ok, a.project === e1, a.baseline === b0, a.page, a.state.editRev], [true, true, true, 0, 1], 'the edit is on screen at once with the previous dates; the page solved nothing');
    ok(/calculating 300 activities/.test(a.toasts[a.toasts.length - 1]), 'the toast says it is calculating');
    eq([await r.pending, a.baseline, a.order, spawned - s0, a.page], [E.solveCPM(e1), E.solveCPM(e1), E.makeOrder(e1, 'LST'), 1, 0], 'the answer of one worker is the engine\'s CPM and LST order; still nothing solved on the page');
    a.cpmForView = () => a.baseline; a.displayData = () => ({ kind: 'cpm', overloads: [] });
    eq([a._bigHealth.cpm === a.baseline, problemsOf(a), a.page], [true, buildProblems({ cpm: a.baseline, overloads: [], resources: a.project.resources, findings: JSON.parse(JSON.stringify(runHealth(a.project, a.baseline))) }), 0], 'the problems of the rail come from the checks the worker ran');
    ok(a.state.calcRev === 1 && / → \d+ wd$/.test(a.toasts[a.toasts.length - 1]) && a.updates.length === 1, 'the screen is told (calcRev), the toast states before → after, the updates feed has the edit');

    // two edits in a row: the first answer is for a project that is no longer open
    const e2 = dur(a.project, 'A11', 7), e3 = dur(e2, 'A13', 6);
    const rows0 = problemsOf(a), r2 = a.wsCommit(e2, 'Duration A11');
    ok(problemsOf(a) === rows0, 'while the CPM is in the worker the rail keeps its last count (no health run on the page)');
    const r3 = a.wsCommit(e3, 'Duration A13');
    eq([await r2.pending, await r3.pending, a.baseline], [null, E.solveCPM(e3), E.solveCPM(e3)], 'a stale answer is dropped; the dates on screen are those of the open project');
    a.undo(); // back to e2, whose answer was dropped
    ok(a.project === e2, 'Undo restores the earlier edit');
    const t0 = Date.now(); while (a.baseline.makespan !== E.solveCPM(e2).makespan || a._bigJob) { if (Date.now() - t0 > 30000) throw new Error('no catch-up'); await new Promise(r => setTimeout(r, 10)); }
    eq(a.baseline, E.solveCPM(e2), 'and its dates are calculated then (wsBigCatchUp)');
    ok(/if \(this\.wsBigCatchUp\) this\.wsBigCatchUp\(\)/.test(src('state/history.js')), 'the undo timeline asks for it on every restore');

    const loop = dur(a.project, 'A0', 2); loop.activities[0] = { ...loop.activities[0], preds: [{ id: 'A2', type: 'FS', lag: 0 }] };
    const s2 = spawned, rb = a.wsCommit(loop, 'Loop'); // D2: validateProject finds the cycle before the worker is asked
    eq([rb.ok, rb.pending, spawned - s2, a.project === e2, a.baseline], [false, undefined, 0, true, E.solveCPM(e2)], 'an edit that cannot be solved is refused and changes nothing');
    ok(/cycle|loop/i.test(rb.error), 'with the reason: ' + rb.error);
    ok(/if \(r\.ok && !r\.pending\) this\.calcToast/.test(src('state/ganttEdit.js')), 'the Gantt edit leaves the finish toast to the answer');

    // above LAZY.worker the worker's copy does not fit the tab next to the page (the tab died at 1,000,000): the commit is the synchronous one again
    const cap = LAZY.worker; LAZY.worker = 250;
    try {
      const s1 = spawned, e4 = dur(a.project, 'A21', 8), r4 = a.wsCommit(e4, 'Duration A21');
      eq([r4.ok, r4.pending, spawned - s1, a.page, a.baseline], [true, undefined, 0, 1, E.solveCPM(e4)], 'no worker, one solve on the page, the result is there when the call returns');
    } finally { LAZY.worker = cap; }
    ok(LAZY.worker === 300000, 'the cap is the size measured in the browser (300,000)');
  } finally { LAZY.rows = rows; }
}

console.log('IMP-007 values kept per project, not per render');
{
  const gvSrc = src('state/ganttViewHelpers.js'), cut = gvSrc.slice(gvSrc.indexOf('  memo(key, deps, fn) {'), gvSrc.indexOf('  /** The cost plan')); // the methods as written (the module itself imports JSX)
  const app = new Function('return {' + cut + '}')(); app.project = net(50);
  let built = 0; const f = () => ++built;
  eq([app.memo('k', [app.project, 1], f), app.memo('k', [app.project, 1], f), app.memo('k', [app.project, 2], f), built], [1, 1, 2, 2], 'memo: built once per set of identical inputs');
  const m = app.actMap(); ok(m === app.actMap() && m.get('A7') === app.project.activities[7], 'actMap: one id -> activity Map per project');
  app._bigJob = app.project; eq([app.memoCpm('k', [3], f), app.memo('k', [3], f)], [2, 3], 'memoCpm: a value read from the CPM keeps its last state while that CPM is in the worker');
  app.project = dur(app.project, 'A7', 9); ok(app.actMap() !== m && app.actMap().get('A7').dur === 9, 'a new one for an edited project');
  const p = net(50), cpm = E.solveCPM(p);
  eq(currentPhase(p, cpm, 'A7', new Map(p.activities.map(a => [a.id, a]))), currentPhase(p, cpm, 'A7'), 'selector bar: the phase of the selection through the Map equals the scan');
  const app_ = src('App.jsx'), chat = (src('state/agentChat.js') + src('state/agentChatTurns.js')), gv = src('state/ganttView.js');
  ok(/this\.actMap\(\)\.get\(st\.selection\)/.test(app_) && !/buildProjectSummary\(p\)\.text;\s*$/m.test(chat) && /out\.agSummary = \(\) => this\.memo\('agSum', \[p\]/.test(chat), 'the selection is one Map lookup; the agent project summary is built when the card is open, once per project');
  ok(/this\.memo\('gtRowList'/.test(gv) && /this\.memo\('gtBranch'/.test(gv), 'the lazy Gantt row list and the branch caption are kept per project');
}

console.log('IMP-007 topoOrder is linear and gives the order it always gave');
{
  const old = (acts) => { // the queue as it was (Array.shift)
    const ids = acts.map(a => a.id), indeg = new Map(ids.map(id => [id, 0])), succs = new Map(ids.map(id => [id, []]));
    for (const a of acts) for (const p of a.preds) { if (!succs.has(p.id)) continue; succs.get(p.id).push(a.id); indeg.set(a.id, indeg.get(a.id) + 1); }
    const q = ids.filter(id => indeg.get(id) === 0), out = [];
    while (q.length) { const id = q.shift(); out.push(id); for (const s of succs.get(id)) { indeg.set(s, indeg.get(s) - 1); if (indeg.get(s) === 0) q.push(s); } }
    return out.length === ids.length ? out : null;
  };
  const p = net(3000), loop = [act('X', 1, ['Y']), act('Y', 1, ['X'])];
  eq([E.topoOrder(p.activities), E.topoOrder(p.activities.slice(0, 77)), E.topoOrder(loop)], [old(p.activities), old(p.activities.slice(0, 77)), null], 'same order as the old queue; a loop is still null');
  const wide = Array.from({ length: 400000 }, (_, i) => act('W' + i, 1, i < 200000 ? [] : ['W' + (i - 200000)]));
  const t0 = performance.now(), o = E.topoOrder(wide), ms = performance.now() - t0;
  ok(o.length === wide.length && ms < 4000, '400,000 activities with 200,000 starts in ' + Math.round(ms) + ' ms (the old queue: quadratic, tens of seconds)');
}

console.log('IMP-007 the idle autosave does not serialise a schedule the browser cannot keep');
{
  // the autosave (every 30 s while there are unsaved edits) stringifies the whole project and writes it twice to localStorage (about 5 million characters, 203 per activity):
  // above LAZY.rows it can never be written, and at 300,000 it held the page 0.62 s and left 300 MB of garbage every 30 s
  let writes = 0;
  const app = { project: net(300), _histDirty: 1, _V: { autoSave: () => { writes++; return true; } }, _hist: null, state: {}, histAutoId: () => 'x', histPrefs: () => ({ autoSave: true }) }; // NFR-006: the Save preferences gate the tick
  const rows = LAZY.rows;
  try {
    ok(historyActions.histAutosave.call(app) === true && writes === 1, 'a schedule at the lazy threshold or below is saved as before');
    LAZY.rows = 200;
    ok(historyActions.histAutosave.call(app) === false && writes === 1, 'above LAZY.rows nothing is serialised');
  } finally { LAZY.rows = rows; }
  let late = false; const t0 = Date.now();
  await withDeadline(new Promise(() => {}), 50, 'never').catch(e => { late = /^timeout after 0 s: never$/.test(e.message) && Date.now() - t0 < 1000; });
  ok(late, 'withDeadline: a promise that never settles ends as a timeout (the measure script cannot hang on a blocked page)');
  ok(await withDeadline(Promise.resolve(7), 1000) === 7, 'and one that settles keeps its value');
}

console.log('pl6-scale: ' + n + ' checks passed');
process.exit(0);
