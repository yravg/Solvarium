// PlanLab PRD wave 4, engine cluster (pl4-engine): ENG-017 (every Level, Optimize and re-level of the app leaves room for resource-loaded
// level-of-effort demand) and NFR-003 (a Level started from any screen leaves the page from 2,000 activities). The app here is the app's own
// state/*.js code on a headless stand-in (scripts/agent-harness.mjs); the Web Worker is the worker_threads twin lib-engine-worker.mjs.
// Dates are hand-computed in the comments. Usage: npm run test:pl4-engine
import assert from 'node:assert/strict';
import { Worker as NodeWorker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { loadKit } from './agent-harness.mjs';
import { scheduleActions } from '../src/state/schedule.js';
import { workspaceActions } from '../src/state/workspace.js';
import { makeApi } from '../src/workspace/api.js';
import { levelAroundLOE } from '../src/workspace/logic/loeLoading.js';
import { runEngineJob, engineAsync } from '../src/workspace/logic/engineJob.js';
import { startLevel } from '../src/workspace/logic/levelRun.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// what the page has and node has not: a store for the best-known order, and a Web Worker (counted, so "left the page" is a fact)
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } };
let spawned = 0;
globalThis.Worker = class {
  constructor() { spawned++; this.w = new NodeWorker(new URL('./lib-engine-worker.mjs', import.meta.url)); this.w.on('message', (data) => this.onmessage({ data })); this.w.on('error', (e) => this.onerror(e)); }
  postMessage(m) { this.w.postMessage(m); }
  terminate() { this.w.terminate(); }
};

const kit = await loadKit(), E = kit.E;
const headless = (project) => {
  const app = kit.makeApp(project, { custom: true });
  for (const [k, f] of Object.entries(workspaceActions)) app[k] = f.bind(app);
  Object.assign(app, { runOptimize: scheduleActions.runOptimize, startLoop() {}, conv: [], log: [], // the harness stubs Optimize; here it is the app's own
    snapUndo(label) { this._undo = { label, before: this.span(this.curSchedule()) }; } });
  Object.assign(app.state, { objective: 'time', convRev: 0 });
  return app;
};
const act = (id, dur, preds = [], more = {}) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: {}, ...more });
const link = (id, type) => ({ id, type, lag: 0 });

console.log('ENG-017 Level, Optimize and the re-level of the app leave room for loaded level of effort');
{
  // every day works. Excavate and Slab, 4 d each, one crew each, no link; the crew has 2. Supervision is a level of effort from the start of
  // Excavate to the finish of Slab and holds one crew. Side by side (days 0-3) the plan needs 3 of 2. With room for the level of effort one
  // crew is left: Excavate days 0-3, Slab days 4-7, Supervision days 0-7, never more than 2.
  const H = 60, cal7 = E.makeCalendar('wd5', '7-day', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const loaded = () => ({ key: 'custom', name: 'loe', unit: 'wd', horizon: H, defaultCal: 'wd5', calendars: { wd5: cal7 }, resources: [{ id: 'CREW', name: 'Crew', cap: 2 }],
    activities: [act('EX', 4, [], { name: 'Excavate', req: { CREW: 1 } }), act('SL', 4, [], { name: 'Slab', req: { CREW: 1 } }),
      { id: 'SUP', name: 'Supervision', dur: 0, kind: 'LOE', preds: [link('EX', 'SS'), link('SL', 'FF')], req: { CREW: 1 } }] });
  const plan = (r) => [r.S.EX, r.F.EX, r.S.SL, r.F.SL, r.S.SUP, r.F.SUP, r.makespan, r.overloads.length, Math.max(...r.usage.CREW)];
  const want = [0, 4, 4, 8, 0, 8, 8, 0, 2];

  const a = headless(loaded());
  eq(plan({ ...E.airl(a.project, a.order), usage: { CREW: [3] } }).slice(0, 7), [0, 4, 0, 4, 0, 4, 4], 'premise: plain airl runs both side by side in 4 days and books nothing for the level of effort');
  const cpm = a.displayData();
  eq([cpm.kind, cpm.overloads.map(v => [v.res, v.from, v.to, v.peak]), a.displayData().res === cpm.res], ['cpm', [['CREW', 0, 4, 3]], true], 'before Level the CPM view counts the level of effort: 3 crews of 2 on days 0-3 (one object per CPM result)');
  eq(a.runLevel(false), undefined, 'a small schedule is levelled at once');
  eq(plan(a.leveled), want, 'Level: Excavate days 0-3, Slab days 4-7, Supervision over both; 8 days, no overload, at most 2 crews with the level of effort counted');
  eq([a.leveled.loe.reserved, a.displayData().overloads.length, a.state.display], [{ CREW: 1 }, 0, 'airl'], 'the plan on screen says what it held back and shows no overload');

  const job = runEngineJob({ op: 'level', project: a.project, order: a.order });
  eq(job, levelAroundLOE(E, a.project, a.order), 'the engine job levels the same way');
  eq(await engineAsync({ op: 'level', project: a.project, order: a.order }), job, 'and so does the worker: a large loaded schedule gets the same plan off the page');

  const o = headless(loaded());
  o.runOptimize();
  eq(o.project.resources[0].cap, 2, 'Optimize: the open project keeps its real capacity');
  o.finishSearch();
  eq(plan(o.leveled), want, 'Optimize: the best plan leaves the same room (8 days, no overload with the level of effort counted)');
  eq(o.leveled.S, levelAroundLOE(E, o.project, o.order).S, 'the best order replays to that plan');
  eq(o.bestKnown().mk, 8, 'the stored best order is measured the same way (8 days, not the 4 of plain airl)');

  const free = { ...loaded(), activities: loaded().activities.slice(0, 2) }, f = headless(free);
  f.runLevel(false);
  eq(f.leveled, E.airl(free, f.order), 'no loaded level of effort: Level is plain airl, nothing added');

  const c = headless(loaded());
  await c.agentSend('Level resources');
  eq(plan(c.leveled), want, 'Level typed in the chat: the same plan');
  await c.agentSend('Add 1 day to #Excavate');
  const m = c.state.agent.msgs.find(x => x.proposal);
  ok(m && m.proposal.status === 'pending', 'an edit on the levelled plan is a proposal');
  c.agentDecide(m.t, true);
  // Excavate 5 d (days 0-4), Slab days 5-8, Supervision days 0-8
  eq([c.project.activities[0].dur, ...plan(c.leveled)], [5, 0, 5, 5, 9, 0, 9, 9, 0, 2], 'Accept levels the edited project again with the same room: 9 days, no overload');
}

console.log('NFR-003 Level from any screen leaves the page on a large schedule');
{
  const HB = 9000, wk5 = [1, 1, 1, 1, 1, 0, 0];
  const chain = (N) => ({ key: 'custom', name: 'chain', unit: 'wd', horizon: HB, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', '5-day', wk5, 0, HB) }, resources: [{ id: 'CREW', name: 'Crew', cap: 2 }],
    activities: Array.from({ length: N }, (_, i) => act('A' + i, 1 + (i % 3), i < 2 ? [] : ['A' + (i - 2)], { req: { CREW: 1 + (i % 2) } })) });

  // runLevel is what the KPI strip, the inspector, F14, F17, F34, F36, F86, the command palette and the footer call
  const big = headless(chain(2000)), before = spawned;
  const run = big.runLevel(false);
  ok(run && typeof run.then === 'function' && big.leveled === null, '2,000 activities: runLevel returns before the levelling');
  await run;
  eq([spawned - before, big.state.display], [1, 'airl'], 'the plan was made in one worker and is on screen');
  eq([big.leveled.S, big.leveled.makespan], [E.airl(big.project, big.order).S, E.airl(big.project, big.order).makespan], 'it is the plan airl gives on the page');

  const small = headless(chain(50)), s0 = spawned;
  eq([small.runLevel(false), !!small.leveled, spawned - s0], [undefined, true, 0], 'under 2,000 activities: at once on the page, no worker');

  const gone = headless(chain(2000)), wait = gone.runLevel(false);
  gone.project = chain(10);
  await wait;
  eq(gone.leveled, null, 'another schedule opened meanwhile: the answer is dropped');

  const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  for (const f of ['App.jsx', 'state/dataTab.js', 'workspace/shell/InspectorBody.jsx', 'workspace/windows/F14Window.jsx', 'workspace/windows/F17Window.jsx', 'workspace/windows/F34Window.jsx',
    'workspace/windows/F36Window.jsx', 'workspace/windows/F86Window.jsx', 'workspace/logic/commands.js'])
    ok(/\brunLevel\((true|false|st\.tab === 'sim')\)/.test(src(f)) && !/E\.airl\((app|this)\.project, (app|this)\.order\)/.test(src(f)), f + ': its Level goes through runLevel');

  // F10 / F18 / F25 Level (levelRun.js): a recorded run. The plan comes from the worker, the record when it is on screen
  const rec = headless(chain(2000)), api = makeApi(rec), r0 = spawned;
  let done = null;
  const h = startLevel(api, { method: 'standard' }, { onDone: (r) => { done = r; } });
  eq([h.mode, done, rec.leveled], ['worker', null, null], 'a recorded Level run on 2,000 activities returns before the levelling');
  while (!done) await new Promise(r => setTimeout(r, 10));
  eq([done.status, done.cmd, spawned - r0, rec.leveled.makespan], ['ok', 'level', 1, E.airl(rec.project, rec.order).makespan], 'the run is recorded once the plan of the worker is on screen');
  ok(done.ms > 0, 'with the time the levelling took: ' + done.ms + ' ms');

  const stop = headless(chain(2000));
  let ended = null;
  startLevel(makeApi(stop), { method: 'standard' }, { onDone: (r) => { ended = r; } }).cancel();
  while (!ended) await new Promise(r => setTimeout(r, 10));
  eq([ended.status, ended.cancelled, stop.leveled], ['aborted', true, null], 'Cancel: the plan of the worker is not applied');

  const inst = headless(chain(50));
  let now = null;
  eq([startLevel(makeApi(inst), { method: 'standard' }, { onDone: (r) => { now = r; } }).mode, now && now.status], ['instant', 'ok'], 'a small schedule: recorded at once, as before');
}

console.log(`\n${n} checks passed`);
