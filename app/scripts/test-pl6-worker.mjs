// PlanLab PRD wave 6 (pl6-worker): NFR-003, the levelling paths wave 5 left on the page. From 2,000 activities these leave it too: Spider RSC
// levelling (every caller of spiderLevelRun, the calculation command, the recorded Level run, an agent Accept). As in test-pl5-worker the app is
// the app's own state/*.js code on a headless stand-in and the Web Workers are worker_threads twins, counted; the page's own levellings are counted
// in the engines themselves (an esbuild plugin wraps solveSpiderRsc in the page bundle; the worker twins load the plain source), so "left the page"
// is a fact: one worker, zero levellings on the page. Usage: npm run test:pl6-worker
import assert from 'node:assert/strict';
import { Worker as NodeWorker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as PE from '../src/engine/engine.js'; // the plain engine (not counted): what the page would have given
import { airlChecks, spiderChecks } from '../src/workspace/logic/levelResults.ts';
import { overlaySchedule } from '../src/alerts/overlay.ts';
import { parseDisruption } from '../src/alerts/disruption.ts';
import { candidatePlan, contextOf, computeCandidate } from '../src/alerts/recommend.ts';
import { recoveryByOptimiser } from '../src/analysis/forensics/recovery.ts';
import { optimiseScenario } from '../src/workspace/logic/optRun.ts';
import { draftFragnet } from '../src/agent/analysisLive.ts';
import { spiderAnalysis } from '../src/analysis/parity/api.ts';
import { createSolver } from '../src/engine/arcl.ts';
import { LAZY } from '../src/analysis/gantt/rowWindow.ts';
import { loadKit } from './agent-harness.mjs';
import { workspaceActions } from '../src/state/workspace.ts';
import { makeApi } from '../src/workspace/api.js';
import { startLevel } from '../src/workspace/logic/levelRun.ts';
import { runCommand, runCommandAsync } from '../src/workspace/logic/calcCommands.ts';
import { projectToSpiderJSON, spiderToProject } from '../src/io/spider.js';
import { runSpiderLevel, levelledForApp } from '../src/analysis/parity/spiderLevel.ts';
import { levelAsync } from '../src/analysis/parity/spiderDragPool.ts';
import * as ST from '../src/alerts/store.ts';
import * as MST from '../src/workspace/logic/resMaster.ts';
import { determinism, runBench } from '../src/workspace/logic/perfMonitor.ts';
import { simulate } from '../src/analysis/risk/mc.js';
import { nodeWorkers, plainResult } from './mc-lib.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const until = async (f, ms = 60000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting'); await new Promise(r => setTimeout(r, 10)); } };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } };
// the Web Workers: worker_threads twins, counted by kind
const TWIN = { spider: './lib-spider-worker.mjs', engine: './lib-engine-worker.mjs', offpage: './lib-offpage-worker.mjs' };
const spawned = { spider: 0, engine: 0, offpage: 0 };
class CountedWorker {
  constructor(url) {
    const kind = /spiderDrag\.worker/.test(String(url)) ? 'spider' : /offPage\.worker/.test(String(url)) ? 'offpage' : 'engine';
    spawned[kind]++;
    this.w = new NodeWorker(new URL(TWIN[kind], import.meta.url)); this.w.on('message', (data) => this.onmessage({ data })); this.w.on('error', (e) => this.onerror(e));
  }
  postMessage(m) { this.w.postMessage(m); }
  terminate() { this.w.terminate(); }
}
globalThis.Worker = CountedWorker;

// the page's own levellings, counted inside the engine modules of the page bundle
const page = globalThis.__page = { rsc: 0, airl: 0, solver: 0, drag: 0 };
const COUNT = [[/analysis[\\/]parity[\\/]spiderRsc\.ts$/, 'solveSpiderRsc', 'rsc'], [/engine[\\/]engine\.js$/, 'airl', 'airl'], [/engine[\\/]arcl\.ts$/, 'createSolver', 'solver'], [/analysis[\\/]parity[\\/]spiderDrag\.ts$/, 'computeSpiderDrag', 'drag']];
const counting = { name: 'count-page-levellings', setup(b) {
  for (const [filter, fn, key] of COUNT) b.onLoad({ filter }, (a) => {
    const src = readFileSync(a.path, 'utf8'), head = 'export function ' + fn + '(';
    assert.ok(src.includes(head), fn + ' is still an exported function of ' + a.path);
    const isTs = a.path.endsWith('.ts');
    const wrapper = isTs
      ? `export function ${fn}(...a: any[]) { (globalThis as any).__page.${key}++; return ${fn}$0(...a); }\nfunction ${fn}$0(`
      : `export function ${fn}(...a) { globalThis.__page.${key}++; return ${fn}$0(...a); }\nfunction ${fn}$0(`;
    return { contents: src.replace(head, wrapper), loader: isTs ? 'ts' : 'js' };
  });
} };
// the analysis modules of the page come from the same counted bundle
const at = (p) => JSON.stringify(fileURLToPath(new URL('../src/' + p, import.meta.url)).replace(/\\/g, '/'));
const kit = await loadKit({ plugins: [counting], extra: `export { levelResults } from ${at('workspace/logic/levelResults.ts')};
export * as O from ${at('alerts/overlay.js')};
export * as R from ${at('alerts/recommend.js')};
export * as RV from ${at('analysis/forensics/recovery.ts')};
export * as OR from ${at('workspace/logic/optAsync.ts')};
export * as S from ${at('alerts/store.js')};
export { offPageThen, offPage } from ${at('workspace/logic/offPage.ts')};
export * as MST from ${at('workspace/logic/resMaster.js')};
export * as PM from ${at('workspace/logic/perfMonitor.js')};
export { reviewModel } from ${at('workspace/logic/floatReview.ts')};
export { levelAsync as spiderLevelAsync } from ${at('analysis/parity/spiderDragPool.ts')};
export { planFor, planForAsync } from ${at('workspace/logic/scenarioPlan.js')};
export * as MC from ${at('analysis/risk/mcPool.ts')};
export { fragnetAnswer } from ${at('agent/analysisLive.ts')};
` }), E = kit.E;

const act = (id, dur, preds = [], more = {}) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: {}, ...more });
const HB = 60000, wk5 = [1, 1, 1, 1, 1, 0, 0];
const chain = (N) => ({ key: 'custom', name: 'chain', unit: 'wd', horizon: HB, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', '5-day', wk5, 0, HB) }, resources: [{ id: 'CREW', name: 'Crew', cap: 2 }],
  activities: Array.from({ length: N }, (_, i) => act('A' + i, 1 + (i % 3), i < 2 ? [] : ['A' + (i - 2)], { req: { CREW: 1 + (i % 2) } })) });
// a Spider project the way the app opens one: the chain exported to Spider JSON and imported again (the Spider source rides on the project)
const spiderFile = (N) => projectToSpiderJSON(chain(N), null, { day0: '2024-01-01', hoursPerDay: 8 });
const FILE = { 2000: spiderFile(2000), 50: spiderFile(50) };
const spiderProject = (N) => spiderToProject(FILE[N]).project;
const headless = (project) => {
  const app = kit.makeApp(project, { custom: true });
  for (const [k, f] of Object.entries(workspaceActions)) app[k] = f.bind(app);
  Object.assign(app, { tw: () => ({}), snapUndo(label) { this._undo = { label, before: this.span(this.curSchedule()) }; } });
  return app;
};
const last = (app) => app.state.agent.msgs[app.state.agent.msgs.length - 1];
// the plan and the run the page itself gives (the plain source: not counted), to compare a worker's answer with
const onPage = (app, o = {}) => { const run = runSpiderLevel(app.project, { field: 'alapFinish', ...o }); return { run, plan: levelledForApp(app.project, run, { day0: app.startUTC() }) }; };
const flat = (run) => ({ rows: [...run.rows.values()], links: run.links, start: run.start, finish: run.finish, workingH: run.workingH, cpmWorkingH: run.cpmWorkingH, summary: run.summary, rc: run.resourceCritical, picked: run.picked, variants: run.variants, options: run.options, order: run.res.order, assigned: run.res.assigned });
const same = (app, o) => { const ref = onPage(app, o), run = app.spiderRunOf(app.leveled); assert.ok(run, 'a Spider RSC plan is on screen'); assert.deepEqual(flat(run), flat(ref.run)); assert.deepEqual(app.leveled, ref.plan); return true; };

console.log('NFR-003 Spider RSC levelling leaves the page');
{
  const c = headless(spiderProject(2000));
  eq([c.project.activities.length, !!c.project.spiderSource, c.calcProfile()], [2000, true, 'spider'], 'a Spider project of 2,000 activities keeps its source and opens on the Spider profile');
  page.rsc = 0; let s0 = spawned.spider;
  const pr = c.spiderLevelRun({});
  eq([typeof pr.then, c.leveled, c.toasts[c.toasts.length - 1]], ['function', null, 'Levelling 2000 activities…'], 'Level returns at once: nothing is levelled yet and the toast says it is on its way');
  await pr;
  eq([spawned.spider - s0, page.rsc, c.state.display], [1, 0, 'airl'], 'the run was made in one worker, the page levelled nothing, the plan is on screen');
  ok(same(c, {}), 'run and plan equal what the page itself makes: rows, links, floats, summary, usage, events');
  ok(c.updates.some(u => u.kind === 'level') && /window [\d.]+ h/.test(c.toasts[c.toasts.length - 1]) && c.calcState().level.on, 'the run is in the updates feed, the toast and the saved levelling choice');

  page.rsc = 0; s0 = spawned.spider;
  await c.spiderLevelRun({ variant: 'best' });
  eq([spawned.spider - s0, page.rsc, c.spiderRunOf(c.leveled).variants.length], [1, 0, 10], 'best of variants: ten levellings in one worker, none on the page');
  ok(same(c, { variant: 'best' }), 'the same pick and the same plan as on the page');

  // a schedule that changed meanwhile, and a newer request
  const g = headless(spiderProject(2000)), other = spiderProject(50);
  const gp = g.spiderLevelRun({}); g.project = other;
  await gp;
  eq([g.leveled, g.project === other], [null, true], 'a schedule that changed while the worker levelled: the answer is dropped');
  const two = headless(spiderProject(2000));
  const a1 = two.spiderLevelRun({ field: 'start' }), a2 = two.spiderLevelRun({ field: 'alapStart' });
  await Promise.all([a1, a2]);
  eq([two.spiderRunOf(two.leveled).options.field, two.updates.filter(u => u.kind === 'level').length], ['alapStart', 1], 'two requests: only the newer one is put on screen');

  // the saved "levelled" choice survives the wait (calcPersist while the worker levels must not save it as off)
  const k = headless(spiderProject(2000)), saved = [];
  k._custom.proj = { cutoffId: 'v1' }; k.projApi = { saveRecord: (cid, kind, rec) => { saved.push(rec.level.on); return rec; }, loadRecords: () => [] };
  k.calcState().level.on = true;
  const kp = k.spiderLevelRun({}, { silent: true });
  k.calcPersist();
  eq(saved, [true], 'a save while the worker levels keeps the levelling choice on');
  await kp;
  eq([saved[saved.length - 1], !!k.spiderRunOf(k.leveled)], [true, true], 'and it is on once the plan arrives');

  // under 2,000 activities: on the page, as before
  const s = headless(spiderProject(50));
  page.rsc = 0; s0 = spawned.spider;
  eq([s.spiderLevelRun({}), spawned.spider - s0, page.rsc, same(s, {})], [undefined, 0, 1, true], 'under 2,000 activities: levelled at once on the page, no worker, the same plan');

  // no worker can start (the single file on file://): the page levels, the same run
  const p = spiderProject(2000);
  page.rsc = 0;
  const loc = await levelAsync(p, {}, () => null), viaW = await levelAsync(p, { variant: 'best' });
  eq([flat(loc), flat(viaW)], [flat(runSpiderLevel(p, {})), flat(runSpiderLevel(p, { variant: 'best' }))], 'levelAsync gives the run of runSpiderLevel with and without a worker');
  const bad = await levelAsync({ ...p, spiderSource: 'not a Spider file' }, {});
  eq([bad.ok, typeof bad.error], [false, 'string'], 'a source that cannot be levelled: the error of the worker comes back as a failed run');
}

console.log('NFR-003 the calculation command, the recorded Level run and an agent Accept on a Spider plan');
{
  const a = headless(spiderProject(2000));
  page.rsc = 0; let s0 = spawned.spider;
  const run = await runCommandAsync(makeApi(a), 'level', { chainPeaks: false, chainCosts: false }).promise;
  eq([run.status, spawned.spider - s0, page.rsc, same(a, {})], ['ok', 1, 0, true], 'runCommandAsync("level") on a Spider project of 2,000 activities: levelled in one worker');
  const b = headless(spiderProject(2000)); s0 = spawned.spider;
  const sync = runCommand(makeApi(b), 'level', { chainPeaks: false, chainCosts: false });
  eq([sync.status, /off the page/.test(sync.error), b.leveled, page.rsc, spawned.spider - s0], ['aborted', true, null, 0, 0], 'runCommand("level") cannot wait: it levels nothing and says where to go');
  const d = headless(spiderProject(50));
  eq([runCommand(makeApi(d), 'level', { chainPeaks: false, chainCosts: false }).status, same(d, {})], ['ok', true], 'a small Spider project: levelled at once, as before');

  // F18 / F10 / F25 recorded runs (levelRun.js startLevel)
  for (const [method, variant] of [['standard', 'advance'], ['optimization', 'best']]) {
    const r = headless(spiderProject(2000)); let done = null;
    page.rsc = 0; s0 = spawned.spider;
    const h = startLevel(makeApi(r), { method, field: 'start', direction: 'asc' }, { onDone: (x) => { done = x; } });
    eq([h.mode, done, r.leveled], ['worker', null, null], method + ': the recorded run returns before the levelling');
    await until(() => done);
    eq([done.status, spawned.spider - s0, page.rsc, same(r, { field: 'start', variant, priorityModel: { effective: false } })], ['ok', 1, 0, true], method + ': recorded once the plan of the worker is on screen (' + (done.picked || 'advance') + ')');
  }
  const x = headless(spiderProject(2000)); let xd = null;
  const xh = startLevel(makeApi(x), { method: 'standard' }, { onDone: (v) => { xd = v; } });
  xh.cancel();
  await wait(400);
  eq([xd.status, xd.cancelled, x.leveled], ['aborted', true, null], 'Cancel drops the answer of the worker');
  const sm = headless(spiderProject(50)); let sd = null;
  eq([startLevel(makeApi(sm), { method: 'standard' }, { onDone: (v) => { sd = v; } }).mode, sd.status, same(sm, { priorityModel: { effective: false } })], ['instant', 'ok', true], 'under 2,000 activities the recorded run is instant, as before');

  // an agent Accept on a Spider RSC plan: the edited project is levelled in the worker first, then Accept runs with that run in hand
  const c = headless(spiderProject(2000));
  await c.spiderLevelRun({});
  const before = c.leveled;
  page.rsc = 0; const sp0 = spawned.spider;
  await c.agentSend('Add 1 day to #A5');
  const m = c.state.agent.msgs.find(v => v.proposal);
  ok(m && m.proposal.status === 'pending', 'an edit on the Spider plan is a proposal');
  // the before / after of the proposal: levelled in a spider worker, the line lands on the message when it arrives
  eq([page.rsc, spawned.spider - sp0], [0, 1], 'the impact of the proposal on 2,000 activities is levelled in one worker, not on the page (the card shows the line when it arrives)');
  await until(() => c.state.agent.msgs.find(v => v.proposal).proposal.impact);
  const imp = c.state.agent.msgs.find(v => v.proposal).proposal.impact;
  eq([imp.engine, imp.unit, imp.before, typeof imp.after, imp.after >= imp.before, page.rsc], ['spider', 'wd', Math.round(c.spiderRunOf(before).summary.durPlanD * 10) / 10, 'number', true, 0], 'the Spider impact line arrives on the pending proposal (before = the plan on screen), nothing levelled on the page');
  page.rsc = 0; s0 = spawned.spider; const p0 = c.project;
  c.agentDecide(m.t, true);
  c.agentDecide(m.t, true); // a second click while the worker levels
  eq([c.project === p0, c.leveled === before, c.state.agent.msgs.find(v => v.proposal).proposal.status], [true, true, 'pending'], 'Accept returns before the levelling: nothing is written yet');
  await until(() => c.state.agent.msgs.find(v => v.proposal).proposal.status === 'accepted');
  eq([spawned.spider - s0, page.rsc, c.project.activities[5].dur], [1, 0, 4], 'the edited project was levelled in one worker (a second click starts none), not on the page; A5 is 4 d');
  ok(same(c, {}) && c.leveled !== before, 'the plan on screen is the Spider RSC plan of the edited project');
  ok(/Spider RSC leveled schedule replanned\.\nTime impact: /.test(last(c).text), 'the reply states the levelled result: ' + last(c).text.replace(/\n/g, ' '));
}

console.log('NFR-003 the analysis windows that level a variant leave the page');
{
  const none = () => { page.airl = 0; page.rsc = 0; return spawned.offpage; };
  const used = (s0) => [spawned.offpage - s0, page.airl, page.rsc];
  // F44 levelling results: the unlimited-resources and determinism checks level the plan twice
  const lev = (N) => { const a = headless(chain(N)); a.leveled = PE.airl(a.project, a.order); a.baseline = PE.solveCPM(a.project); return a; };
  const refAirl = (a) => airlChecks(PE, a.project, a.order, { S: a.leveled.S, F: a.leveled.F }, [...a.baseline.critical].sort());
  const big = lev(2000); let s0 = none();
  const r = kit.levelResults(big);
  eq([r.unlimited, r.determinism, typeof r.checks, r.rows.length, ...used(s0)], [null, null, 'function', 2000, 0, 0, 0], 'F44 on 2,000 activities: the report is there at once, the two checks are not made on the page');
  const ck = await r.checks();
  eq([ck, ...used(s0)], [refAirl(big), 1, 0, 0], 'the checks come from one worker and equal the ones the page makes');
  const sm = lev(50); s0 = none();
  const rs = kit.levelResults(sm);
  eq([{ unlimited: rs.unlimited, determinism: rs.determinism }, rs.checks, spawned.offpage - s0, page.airl], [refAirl(sm), undefined, 0, 2], 'under 2,000 activities: both checks at once on the page, as before');

  const sp = headless(spiderProject(2000));
  await sp.spiderLevelRun({});
  const run = sp.spiderRunOf(sp.leveled), an = spiderAnalysis(sp.project); s0 = none();
  const rsp = kit.levelResults(sp);
  eq([rsp.unlimited, rsp.mode, ...used(s0)], [null, 'spider-rsc', 0, 0, 0], 'F44 on a Spider RSC plan of 2,000 activities: no levelling on the page');
  eq([await rsp.checks(), ...used(s0)], [spiderChecks(sp.project, run.options, run.picked, [...run.rows.values()].map(x => [x.code, x.S, x.F]), an.rows.filter(x => x.critical && !x.hammock).map(x => x.code).sort()), 1, 0, 0], 'its two checks come from one worker and equal the ones the page makes');

  // F76 alerts: the timeline overlays and the recommendation portfolio
  const live = chain(2000), spec = parseDisruption(live, 'Add 50% to the duration of #A5', {}).spec, alert = { id: 'a1', spec };
  ok(spec, 'the disruption is understood');
  s0 = none();
  const ov = await kit.O.overlayAsync(kit.E, live, alert, null, 'alert');
  eq([ov, ...used(s0)], [overlaySchedule(PE, live, alert, null, 'alert'), 1, 0, 0], 'the Alert overlay of the timeline: placed in one worker, the schedule the page places');
  const opts = { n: 2, iters: 3, budgetMs: 1e9 }; s0 = none();
  let ticks = 0; const recs = await kit.R.runRecommendations(kit.E, live, alert, { ...opts, onUpdate: () => { ticks++; } });
  const ctx = contextOf(PE, live, spec), plan = candidatePlan(2);
  eq([used(s0), ticks, recs.map(x => x.status)], [[plan.length, 0, 0], plan.length + 1, plan.map(() => 'ready')], 'recommendations: one worker per candidate, nothing levelled on the page, a card update after each');
  eq(recs.map(x => [x.candId, x.order, x.metrics, x.movesN]), plan.map(c => { const m = computeCandidate(ctx, c, opts); return [c.id, m.order, m.metrics, m.movesN]; }), 'every candidate equals the search the page runs');
  const tiny = chain(50), tspec = parseDisruption(tiny, 'Add 50% to the duration of #A5', {}).spec; s0 = none();
  const trecs = await kit.R.runRecommendations(kit.E, tiny, { id: 't', spec: tspec }, opts);
  ok(spawned.offpage === s0 && page.airl > 0 && trecs.every(x => x.status === 'ready'), 'under 2,000 activities the portfolio is searched on the page, as before');

  // TIA recovery by the optimiser
  const r0 = { label: 'rev 01', startDate: '2024-01-01', project: live }, ev = draftFragnet('fragnet: late steel delivery, 8 days before A100 on 14/08/2024', live, '2024-01-01').ev;
  ok(ev, 'the fragnet is drafted');
  s0 = none();
  const ro = await kit.RV.recoveryAsync(r0, [ev], { maxEvals: 20 });
  eq([ro, ...used(s0)], [recoveryByOptimiser(r0, [ev], { maxEvals: 20 }), 1, 0, 0], 'recovery on 2,000 activities: levelled and searched in one worker, the list the page gives');
  const t0 = { ...r0, project: tiny }, tev = draftFragnet('fragnet: late steel delivery, 8 days before A10 on 14/02/2024', tiny, '2024-01-01').ev; s0 = none();
  eq([await kit.RV.recoveryAsync(t0, [tev], { maxEvals: 20 }), spawned.offpage - s0, page.airl > 0], [recoveryByOptimiser(t0, [tev], { maxEvals: 20 }), 0, true], 'under 2,000 activities: on the page, as before');
  // the fragnet answer of the chat (analysisLive.js live()) hands its recovery search to the same worker; the text is the one the page writes
  const fq = 'fragnet: late steel delivery, 8 days before A100 on 14/08/2024', fenv = { project: live, meta: { rev: 'rev 01', startDate: '2024-01-01' } };
  const flatT = (a) => a.text.map(x => (typeof x === 'string' ? x : x.b)).join('');
  s0 = none();
  const fp = kit.fragnetAnswer(fq, fenv, { offPage: true });
  eq([typeof fp.then, ...used(s0)], ['function', 1, 0, 0], 'the chat fragnet answer on 2,000 activities is a promise: its recovery search runs in one worker, nothing levelled on the page');
  const fa = await fp, fsync = kit.fragnetAnswer(fq, fenv);
  ok(/\*\*Recovery by optimiser\*\*/.test(flatT(fa)) && /\*\*Entitlement\*\*/.test(flatT(fa)) && typeof fsync.then !== 'function', 'the answer carries the recovery line; without offPage the same call is synchronous, as before');
  s0 = none();
  const tfa = kit.fragnetAnswer('fragnet: late steel delivery, 8 days before A10 on 14/02/2024', { project: tiny, meta: { rev: 'rev 01', startDate: '2024-01-01' } }, { offPage: true });
  eq([typeof tfa.then, spawned.offpage - s0, page.airl > 0], ['undefined', 0, true], 'under 2,000 activities the chat answer is synchronous and searched on the page, as before');

  // F80 scenario optimiser (optRun.js): the search of the Optimise button
  const noStats = ({ stats, ...x }) => x, oo = { run: 'r1', maxEvals: 20, seed: 12 }; // stats carry the wall clock of the run
  s0 = none();
  const xo = await kit.OR.optimiseAsync(live, oo);
  eq([noStats(xo), ...used(s0)], [noStats(optimiseScenario(live, oo)), 1, 0, 0], 'F80 Optimise on 2,000 activities: searched and levelled in one worker, the scenario the page gives');
  s0 = none();
  eq([noStats(await kit.OR.optimiseAsync(tiny, oo)), spawned.offpage - s0, page.airl > 0], [noStats(optimiseScenario(tiny, oo)), 0, true], 'under 2,000 activities: on the page, as before');
}

console.log('NFR-003 the scoring of an alert leaves the page');
{
  const none = () => { page.airl = 0; page.rsc = 0; return spawned.offpage; };
  const used = (s0) => [spawned.offpage - s0, page.airl, page.rsc];
  const win = (f) => readFileSync(new URL('../src/workspace/windows/' + f, import.meta.url), 'utf8');
  const big = chain(2000), tiny = chain(50), mk = { id: 'a1', text: 'Add 50% to the duration of #A5', now: 1, by: 'ana' };
  // the call of F76Window: one store function by name, scored in the worker, handed to then() while the schedule is the same
  const score = (live, name, args, fresh, then, dropped) => kit.offPageThen(live.activities.length, 'alert', [name, live, ...args], () => kit.S[name](kit.E, live, ...args), fresh, then, dropped);
  let got = null, s0 = none();
  const pr = score(big, 'createAlert', [mk], () => true, (a) => { got = a; });
  eq([got, typeof pr.then], [null, 'function'], 'a new alert on 2,000 activities: the call returns before the scoring');
  await pr;
  const a1 = ST.createAlert(PE, big, mk), ask = ST.createAlert(PE, big, { id: 'n1', text: 'Add 30% to the duration', now: 1 });
  eq([got, ...used(s0)], [a1, 1, 0, 0], 'scored in one worker, nothing levelled on the page, the alert the page makes');
  eq([a1.status, typeof a1.doNothing.days, ask.status], ['open', 'number', 'needs_input'], 'it is a scored alert; a text without a target asks');
  for (const [name, args] of [['answerAlert', [ask, '#A5', { by: 'ana', now: 2 }]], ['changeSpec', [a1, { value: 80 }, { by: 'ana', now: 3 }]], ['scoreAlert', [{ ...a1, recs: [] }]]]) {
    let r = null; s0 = none();
    await score(big, name, args, () => true, (x) => { r = x; });
    const ref = ST[name](PE, big, ...args);
    eq([r, ...used(s0), !!(ref.alert || ref).doNothing], [ref, 1, 0, 0, true], name + ': the same, scored in one worker');
  }
  let late = 0, said = 0; s0 = none();
  await score(big, 'scoreAlert', [a1], () => false, () => { late++; }, () => { said++; });
  eq([late, said, spawned.offpage - s0], [0, 1, 1], 'a schedule that changed while the worker scored: the answer is dropped and dropped() is told once');
  said = 0; await score(big, 'scoreAlert', [a1], () => true, () => {}, () => { said++; });
  eq(said, 0, 'an answer that is used does not say dropped');
  let now = null; s0 = none();
  eq([score(tiny, 'createAlert', [mk], () => true, (a) => { now = a; }), now, spawned.offpage - s0, page.airl], [undefined, ST.createAlert(PE, tiny, mk), 0, 2], 'under 2,000 activities: scored at once on the page, as before');
  const f76 = win('F76Window.tsx');
  ok(!/S\.(scoreAlert|createAlert|answerAlert|changeSpec)\(/.test(f76) && /offPageThen\(project\.activities\.length, 'alert', \[name, project, \.\.\.args\]/.test(f76) && /M\.fingerprint\(app\.project\) === fp/.test(f76),
    'F76 scores every alert through that call (new, answered, edited, recomputed); the schedule is the same while its fingerprint is');
  ok(/\(\) => \{ dropped = true; \}\)/.test(f76) && /dropped \? t\('ws\.alr\.score_dropped'\)/.test(f76), 'F76: a dropped score is said in the note (ws.alr.score_dropped), not swallowed');
  const f80 = win('F80Window.tsx');
  ok(/live\.activities\.length >= BIG \? t\('ws\.pls\.opt_wait'/.test(f80) && /if \(app\.project !== live\) \{ setMsg\(t\('ws\.pls\.opt_dropped'\)\); return; \}/.test(f80),
    'F80: a worker run shows a wait note (ws.pls.opt_wait) and a dropped result is said (ws.pls.opt_dropped)');
  const { default: pls } = await import('../src/i18n/ws/pls.json', { with: { type: 'json' } }), { default: alr } = await import('../src/i18n/ws/alerts.json', { with: { type: 'json' } });
  ok(['ws.pls.opt_wait', 'ws.pls.opt_dropped'].every(k => pls.en[k] && pls.id[k]) && alr.en['ws.alr.score_dropped'] && alr.id['ws.alr.score_dropped'], 'the three notes exist in en and id');
}

console.log('NFR-003 Optimize of a domain dataset (ARCL) leaves the page');
{
  const domain = (N) => ({ ...chain(N), domain: { kind: 'manufacturing' } });
  const optApp = (project, tweaks) => {
    const a = headless(project);
    Object.assign(a, { runOptimize: kit.scheduleActions.runOptimize, startLoop() {}, conv: [], log: [], tw: () => tweaks });
    Object.assign(a.state, { objective: 'time', convRev: 0 });
    return a;
  };
  const refOf = (N, iters) => { const r = createSolver(domain(N), { objective: 'time', seed: 12, iters }); while (r.iter < r.total) r.step(); return r; };
  const o = optApp(domain(2000), { saIterations: 12 }), s0 = spawned.engine;
  page.solver = 0; page.airl = 0;
  o.runOptimize();
  eq([o._opt.remote, o.state.anim.phase, page.solver, o.leveled], [true, 'searching', 0, null], 'a domain dataset of 2,000 activities: Optimize returns at once, the page made no solver and no first plan');
  await until(() => o.state.anim.phase === 'done');
  const ref = refOf(2000, 12);
  eq([spawned.engine - s0, page.solver, page.airl, ref.kind], [1, 0, 0, 'general'], 'one worker ran the ARCL search (general path); the page placed nothing');
  eq([o.order, o.leveled.makespan, o.leveled.S, o._opt.iter], [ref.best.order, ref.best.res.makespan, ref.best.res.S, ref.iter], 'the best order and plan are those the same seeded ARCL search finds on the page');
  ok(o.bestKnown() == null && o.updates.some(u => u.kind === 'optimize'), 'as on the page, a domain result is not stored as a best-known order; the run is in the updates feed');
  const sm = optApp(domain(50), { saIterations: 12 }), s1 = spawned.engine;
  page.solver = 0;
  sm.runOptimize();
  eq([sm._opt.remote, page.solver, spawned.engine - s1], [undefined, 1, 0], 'under 2,000 activities: the ARCL search runs on the page as before, no worker');
}

console.log('NFR-003 the levellings of F17 and F25 outside the recorded Level run leave the page');
{
  const none = () => { page.airl = 0; page.rsc = 0; return { o: spawned.offpage, s: spawned.spider }; };
  const used = (s0) => [spawned.offpage - s0.o, spawned.spider - s0.s, page.airl, page.rsc];
  const win = (f) => readFileSync(new URL('../src/workspace/windows/' + f, import.meta.url), 'utf8');
  // F17 "Use in scheduling" preview: two Spider RSC runs (the project, then the project with the resource unlimited)
  const sp = spiderProject(2000);
  const R = (await import('../src/workspace/logic/resModel.js')).readResources(sp);
  ok(R.length > 0 && R[0].id === 'CREW', 'the Spider project of 2,000 activities carries its resource (' + R[0].id + ')');
  const ref = MST.flagPreview(sp, 'CREW', 'use', { usage: {} }, { runLevel: (pr) => runSpiderLevel(pr, {}) });
  ok(ref.levelled && ref.levelled.before > 0 && ref.levelled.after > 0 && ref.levelled.after <= ref.levelled.before, 'on the page the preview is two levelled durations in working hours (' + ref.levelled.before + ' -> ' + ref.levelled.after + ')');
  let s0 = none();
  const pv = kit.MST.flagPreview(sp, 'CREW', 'use', { usage: {} }, { runLevel: (pr) => kit.spiderLevelAsync(pr, {}) });
  eq([pv.flag, pv.cost, typeof pv.levelled.then, ...used(s0)], ['use', ref.cost, 'function', 0, 2, 0, 0], 'with levelAsync the preview returns at once: the levelled line is a promise, the two runs are in two Spider workers, nothing on the page');
  eq([await pv.levelled, ...used(s0)], [ref.levelled, 0, 2, 0, 0], 'the line that arrives is the one the page makes');
  const sm = spiderProject(50); s0 = none();
  const pvs = kit.MST.flagPreview(sm, 'CREW', 'use', { usage: {} }, { runLevel: (pr) => runSpiderLevel(pr, {}) });
  eq([pvs.levelled, ...used(s0)], [MST.flagPreview(sm, 'CREW', 'use', { usage: {} }, { runLevel: (pr) => runSpiderLevel(pr, {}) }).levelled, 0, 0, 0, 0], 'under 2,000 activities (runSpiderLevel) the line is there at once, as before');
  const f17 = win('F17Window.tsx');
  ok(/const big(?:\s*:\s*\w+)?\s*=\s*!!src && p\.activities\.length >= BIG/.test(f17) &&
    ['big ? levelAsync(pr, {}) : runSpiderLevel(pr, {})', "t('ws.f17.fx_use_wait'", 'if (live) setUseFx'].every(x => f17.includes(x)),
    'F17 hands the preview to levelAsync from BIG activities, shows a wait line (ws.f17.fx_use_wait) and drops an answer for a panel that moved on');

  // F25 benchmarks: a bench of BIG activities or more is timed in the offPage worker (three AIRL passes of 5,000 activities here)
  s0 = none();
  const bp = kit.offPage('bench', ['rcs5k6'], () => kit.PM.runBench(kit.E, 'rcs5k6'));
  eq([typeof bp.then, ...used(s0)], ['function', 1, 0, 0, 0], 'the AIRL 5,000 x 6 benchmark returns a promise: one worker, nothing levelled on the page');
  const br = await bp, bref = runBench(PE, 'rcs5k6');
  eq([br.id, br.n, br.links, br.resources, br.budgetMs, typeof br.ms.min, ['within', 'over'].includes(br.status), ...used(s0)], ['rcs5k6', bref.n, bref.links, bref.resources, 5000, 'number', true, 1, 0, 0, 0], 'its row is the row of the page (size, links, budget) with the clock of the worker');
  s0 = none();
  eq([kit.PM.runBench(kit.E, 'riverside').n, page.airl, spawned.offpage - s0.o], [30, 0, 0], 'the 30-activity bench runs on the page, as before (a CPM, no levelling)');
  // F25 determinism: the day-grid rows in the offPage worker, the Spider row by five runs in Spider workers
  const dp = chain(2000), o = { runs: 2, seed: 12, iters: 2 }; s0 = none(); // the F25 run is 5 x 300 iterations; two short runs show the same path
  const det = await kit.offPage('determinism', [dp, o], () => kit.PM.determinism(kit.E, dp, o));
  eq([det, ...used(s0)], [determinism(PE, dp, o), 1, 0, 0, 0], 'the CPM / AIRL / search rows of 2,000 activities come from one worker, equal to those of the page, nothing levelled on the page');
  s0 = none();
  const hs = []; for (let k = 0; k < o.runs; k++) hs.push(kit.PM.spiderHash(await kit.spiderLevelAsync(sp, {})));
  eq([kit.PM.detRow('spider', hs), ...used(s0)], [determinism(PE, sp, { ...o, spiderRun: () => runSpiderLevel(sp, {}) }).find(r => r.id === 'spider'), 0, 2, 0, 0], 'the Spider row of the runs in one Spider worker each equals the row the page makes');
  const dt = chain(50); s0 = none();
  eq([kit.PM.determinism(kit.E, dt, o), page.airl >= 2, spawned.offpage - s0.o], [determinism(PE, dt, o), true, 0], 'under 2,000 activities determinism runs on the page, as before (the AIRL runs and the search levellings)');
  const f25 = win('F25Window.tsx');
  ok(["b && b.n >= BIG ? offPage('bench', [id], here)", "big ? offPage('determinism', [p, o]", 'spiderHash(await levelAsync(p, run.options))', 'if (app.project !== p) { setDet({ dropped: true }); return; }'].every(x => f25.includes(x)),
    'F25 times a large benchmark and the determinism rows off the page, levels the Spider row in Spider workers and drops rows for a schedule that changed');
  ok(f25.includes("det.big ? t('ws.perf.det_wait'") && f25.includes("t('ws.perf.det_dropped')"), 'F25 says it is waiting (ws.perf.det_wait) and when rows were dropped (ws.perf.det_dropped)');
  const { default: c04 } = await import('../src/i18n/ws/c04.json', { with: { type: 'json' } }), { default: c05 } = await import('../src/i18n/ws/c05.json', { with: { type: 'json' } });
  ok(['ws.perf.det_wait', 'ws.perf.det_dropped'].every(k => c04.en[k] && c04.id[k]) && c05.en['ws.f17.fx_use_wait'] && c05.id['ws.f17.fx_use_wait'], 'the three notes exist in en and id');
}

console.log('NFR-003 the Drag Lab table leaves the page');
{
  const none = () => { page.airl = 0; return spawned.offpage; };
  // state/schedule.js dragTable: the removal-based table of the "Current dataset" sample (one CPM or AIRL pass per activity) and of the agent's drag answer
  const big = headless(chain(2000)); let s0 = none();
  let drawn = 0; big.forceUpdate = () => { drawn++; };
  const t1 = big.dragTable('cpm');
  eq([t1.pending, t1.rows, t1.mode, big.dragTable('cpm') === t1, page.airl], [true, [], 'cpm', true, 0], 'on 2,000 activities the first call returns a stand-in at once (the same one on the next call), nothing on the page');
  await until(() => spawned.offpage > s0, 2000);
  eq([spawned.offpage - s0, page.airl], [1, 0], 'one worker started (after the offPage module loaded), still nothing on the page');
  await until(() => !big.dragTable('cpm').pending);
  const ref = PE.computeDragTable(big.project, { mode: 'cpm', order: big.order });
  eq([big.dragTable('cpm').rows, drawn, spawned.offpage - s0, page.airl], [ref.rows, 1, 1, 0], 'the table that lands is the one the page makes; the screen was redrawn once; still one worker and nothing on the page');
  // a schedule that changed while the worker computed: the answer is dropped (the cache was replaced)
  const g = headless(chain(2000)); g.forceUpdate = () => { drawn++; }; drawn = 0;
  const pend = g.dragTable('cpm'); g._dragCache = {}; g.project = chain(50);
  await wait(1500);
  eq([pend.pending, Object.keys(g._dragCache), drawn], [true, [], 0], 'the stand-in of the old schedule is left as it is; nothing is written to the new cache and the screen is not redrawn');
  // the agent's drag answer says the table is on its way instead of blocking
  const a = headless(chain(2000)); s0 = none();
  await a.agentSend('which activities have the most drag?');
  ok(/being computed in the background/.test(last(a).text) && page.airl === 0, 'the drag question on 2,000 activities answers that the table is on its way; nothing levelled on the page: ' + last(a).text.slice(0, 70));
  // under 2,000 activities: at once on the page, as before
  const sm = headless(chain(50)); s0 = none();
  const ts = sm.dragTable('airl');
  eq([ts.pending, ts.rows, spawned.offpage - s0, page.airl > 0], [undefined, PE.computeDragTable(sm.project, { mode: 'airl', order: sm.order }).rows, 0, true], 'under 2,000 activities the table is made at once on the page');
  const appSrc = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  ok(appSrc.includes('dlTableSrc.pending ?') && appSrc.includes('rows in the background, the page stays free'), 'the Drag Lab caption says the rows are being computed in the background');
}

console.log('FEAT-27 the F06 float review drag leaves the page');
{
  // F06Window: the float table at once, then reviewModel with Spider drag (one CPM per activity) through offPageThen(job review)
  const run = (p) => new Promise((res) => { const r = kit.offPageThen(p.activities.length, 'review', [p, '2024-01-01', {}], () => kit.reviewModel(p, '2024-01-01', {}), () => true, res); });
  let s0 = spawned.offpage; page.drag = 0;
  const p = chain(2000), m = await run(p);
  eq([spawned.offpage - s0, page.drag, m.ok, m.rows.length, m.rows.every(r => r.dragH != null)], [1, 0, true, 2000, true], 'on 2,000 activities the drag review is made in one worker, the page computes no drag');
  s0 = spawned.offpage; page.drag = 0;
  const q = chain(50), mq = await run(q);
  eq([spawned.offpage - s0, page.drag, mq.rows.length], [0, 1, 50], 'under 2,000 activities it is made at once on the page, as before');
  const reviewWindow = readFileSync(new URL('../src/workspace/windows/F06Window.tsx', import.meta.url), 'utf8');
  ok(/offPageThen\((?:\(project as \w+\)|project)\.activities\.length, 'review'/.test(reviewWindow), 'F06Window asks for the drag through offPageThen (job review)');
}

console.log('NFR-003 session 5 Oct (security track): scenario plans of F80 and the levelled trial of the Spider parity card');
{
  const none = () => { page.airl = 0; page.rsc = 0; return spawned.offpage; }, used = (s0) => [spawned.offpage - s0, page.airl, page.rsc];
  const { levelAroundLOE } = await import('../src/workspace/logic/loeLoading.ts');
  const { spiderParityRsc } = await import('../src/analysis/parity/spiderParity.ts');
  // F80 planOf: the AIRL plan of a scenario of 2,000 activities (job levelPlan = levelAroundLOE, the call of app.levelPlan)
  const big = chain(2000), ord = PE.makeOrder(big, 'LST');
  let s0 = none();
  const lp = kit.offPage('levelPlan', [big, ord], () => levelAroundLOE(kit.E, big, ord));
  eq([typeof lp.then, ...used(s0)], ['function', 1, 0, 0], 'F80 AIRL plan of 2,000 activities: one offPage worker, nothing levelled on the page');
  const lres = await lp, lref = levelAroundLOE(PE, big, ord);
  eq([lres.ok, lres.makespan, lres.makespanWd, lres.S, lres.F], [lref.ok, lref.makespan, lref.makespanWd, lref.S, lref.F], 'the plan from the worker equals the page plan (makespan, starts, finishes)');
  // the parity card's levelled trial (up to twelve RSC runs)
  const sp = spiderProject(2000); s0 = none();
  const pp = kit.offPage('parityRsc', [sp, { tolH: 0.5 }], () => spiderParityRsc(sp, { tolH: 0.5 }));
  eq([typeof pp.then, ...used(s0)], ['function', 1, 0, 0], 'the parity card levelled trial of 2,000 activities: one offPage worker, no RSC run on the page');
  const pres = await pp, pref = spiderParityRsc(sp, { tolH: 0.5 });
  eq([pres && pres.state, pres && pres.pct, pres && pres.options], [pref && pref.state, pref && pref.pct, pref && pref.options], 'its verdict, score and options equal the page trial');
  const win = (f) => readFileSync(new URL('../src/workspace/windows/' + f, import.meta.url), 'utf8'), f80 = win('F80Window.tsx'), spj = readFileSync(new URL('../src/state/spider.ts', import.meta.url), 'utf8');
  const spl = readFileSync(new URL('../src/workspace/logic/scenarioPlan.ts', import.meta.url), 'utf8');
  ok(spl.includes("offPage('levelPlan', [p, o]") && spl.includes('spiderLevelAsync(sp, lo)') && spl.includes('p.activities.length >= BIG') && f80.includes('later: laterPlan') && /memo\.later/.test(f80) && /t\('ws\.pls\.plan_wait'/.test(f80), 'F80 planOf goes through scenarioPlan.planFor: from BIG activities the AIRL and Spider scenario plans come from workers, held in memo.later, with a wait note (ws.pls.plan_wait)');
  // the one plan function (F80 and the chat what-if table): planFor with a later() cache starts one worker and levels nothing on the page
  const fakeApp = { E: kit.E, project: big, leveled: null, levelPlan: (o, q) => levelAroundLOE(kit.E, q, o) };
  let started = null; s0 = none();
  const first = kit.planFor(fakeApp, big, { engine: 'airl', order: ord, later: (r, q, e, start) => { started = start(); return null; } });
  eq([first.used, typeof (started && started.then), ...used(s0)], ['cpm', 'function', 1, 0, 0], 'planFor on 2,000 activities: CPM dates at once, the AIRL plan in one offPage worker, nothing levelled on the page');
  const landed = await started;
  eq([landed.makespan, landed.S], [lref.makespan, lref.S], 'the plan planFor gets from the worker equals the page plan');
  s0 = none(); const aw = await kit.planForAsync(fakeApp, big, { engine: 'airl', order: ord });
  eq([aw.used, aw.res.makespan, ...used(s0)], ['airl', lref.makespan, 1, 0, 0], 'planForAsync (the chat table from BIG) awaits the same worker plan');
  s0 = none(); const sm = kit.planFor({ ...fakeApp, project: chain(50) }, chain(50), { engine: 'airl', later: () => { throw new Error('no worker under BIG'); } });
  eq([sm.used, spawned.offpage - s0, page.airl > 0], ['airl', 0, true], 'under 2,000 activities planFor levels at once on the page, as before');
  ok(/p\.activities\.length >= BIG/.test(spj) && /offPage\('parityRsc'/.test(spj) && /this\._spRsc === mine/.test(spj) && /rscPending/.test(spj), 'spiderParityVals: the levelled trial goes through offPage from BIG activities, an answer for a schedule that changed is dropped');
  const { default: pls2 } = await import('../src/i18n/ws/pls.json', { with: { type: 'json' } });
  const en = (await import('../src/i18n/en.ts')).default, idl = (await import('../src/i18n/id.ts')).default;
  ok(pls2.en['ws.pls.plan_wait'] && pls2.id['ws.pls.plan_wait'] && en['spider.parity_rsc_wait'] && idl['spider.parity_rsc_wait'], 'the two wait notes exist in en and id');
}

console.log('NFR-003 the resource-constrained Monte Carlo is already off the page');
{
  // mc.js engineSolver places every iteration with airl when opts.rc; it runs inside createRunner, in mc.worker.js (mcPool startSimulation). The page
  // only solves the deterministic CPM (prepare). Here: the pool on worker_threads twins of mc.worker.js (mc-lib nodeWorkers), the page bundle counted.
  const p = chain(2000), inputs = Object.fromEntries(p.activities.map(a => [a.id, { o: a.dur, ml: a.dur, p: a.dur + 2 }]));
  const payload = { project: p, cfg: { inputs }, opts: { iterations: 100, seed: 7, rc: true } };
  const nw = nodeWorkers(); let spawnedMc = 0; const spawn = () => { spawnedMc++; return nw.spawn(); };
  page.airl = 0;
  const res = await new Promise((resolve, reject) => kit.MC.startSimulation(payload, { onDone: resolve, onError: reject }, { spawn, workers: 2 }));
  eq([res.ok, res.rc, res.engine, res.iterations, spawnedMc, page.airl], [true, true, 'solveCPM', 100, 1, 0], 'an RC run of 2,000 activities: every iteration levelled in the pool (one block, one worker), nothing levelled on the page');
  nw.cleanup();
  eq(plainResult(res), plainResult(simulate(p, payload.cfg, payload.opts)), 'the pooled result equals the one-process simulate() with rc');
}

console.log('T-04-08 the Monte Carlo what-if of the chat agent (mc_what_if) runs in the worker pool, on a copy');
{
  // chatWire.chatMcWhatIf -> mcWhatIf.mcWhatIfAsync -> mcPool.startSimulation: one worker for the one block, the page levels and solves nothing, the live project is untouched
  const nw = nodeWorkers(); let spawnedWi = 0;
  const run = async (N) => {
    const app = headless(chain(N)); app._mcOpts = { spawn: () => { spawnedWi++; return nw.spawn(); }, workers: 2, iterations: 100 };
    const before = JSON.stringify(app.project.activities.map(a => [a.id, a.dur]));
    spawnedWi = 0; page.airl = 0;
    await app.agentSend('What if there is weather risk and can be down time around 10% for the overall schedule');
    return { app, m: last(app), same: JSON.stringify(app.project.activities.map(a => [a.id, a.dur])) === before };
  };
  const big = await run(2000);
  ok(big.m.mcWhatIf && /P80/.test(big.m.text) && /off the page/.test(big.m.text) && big.same, 'a schedule of 2,000 activities: P50 / P80 / P90 reply, live project unchanged');
  eq([spawnedWi, page.airl], [1, 0], 'at 2,000 activities the what-if ran in one worker, zero levellings on the page');
  const small = await run(50);
  ok(small.m.mcWhatIf && small.same, 'a schedule of 50 activities: same reply on the same path');
  nw.cleanup();
}

console.log('NFR-003 what stays on the page: the CPM of an edit, up to the lazy threshold');
{
  // state/workspace.js wsCommit solves on the page up to LAZY.rows activities; above it the solve leaves the page (IMP-007, test:pl6-scale)
  const p = chain(LAZY.rows);
  let best = Infinity;
  for (let i = 0; i < 3; i++) { const t0 = performance.now(); ok(PE.solveCPM(p).ok, 'CPM of ' + LAZY.rows + ' activities solves'); best = Math.min(best, performance.now() - t0); }
  ok(best < 1000, 'the largest CPM an edit solves on the page (' + LAZY.rows + ' activities) holds it for ' + Math.round(best) + ' ms (under 1 s)');
  console.log('  CPM of ' + LAZY.rows + ' activities on the page: ' + Math.round(best) + ' ms');
}

console.log(`\n${n} checks passed`);
