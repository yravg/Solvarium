// PlanLab PRD wave 6 (pl6-worker): NFR-003, the levelling paths wave 5 left on the page. From 2,000 activities these leave it too: Spider RSC
// levelling (every caller of spiderLevelRun, the calculation command, the recorded Level run, an agent Accept). As in test-pl5-worker the app is
// the app's own state/*.js code on a headless stand-in and the Web Workers are worker_threads twins, counted; the page's own levellings are counted
// in the engines themselves (an esbuild plugin wraps solveSpiderRsc in the page bundle; the worker twins load the plain source), so "left the page"
// is a fact: one worker, zero levellings on the page. Usage: npm run test:pl6-worker
import assert from 'node:assert/strict';
import { Worker as NodeWorker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { loadKit } from './agent-harness.mjs';
import { workspaceActions } from '../src/state/workspace.js';
import { makeApi } from '../src/workspace/api.js';
import { startLevel } from '../src/workspace/logic/levelRun.js';
import { runCommand, runCommandAsync } from '../src/workspace/logic/calcCommands.js';
import { projectToSpiderJSON, spiderToProject } from '../src/io/spider.js';
import { runSpiderLevel, levelledForApp } from '../src/analysis/parity/spiderLevel.js';
import { levelAsync } from '../src/analysis/parity/spiderDragPool.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const until = async (f, ms = 60000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting'); await new Promise(r => setTimeout(r, 10)); } };
const wait = (ms) => new Promise(r => setTimeout(r, ms));

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } };
// the Web Workers: worker_threads twins, counted by kind
const TWIN = { spider: './lib-spider-worker.mjs', engine: './lib-engine-worker.mjs' };
const spawned = { spider: 0, engine: 0 };
class CountedWorker {
  constructor(url) {
    const kind = /spiderDrag\.worker/.test(String(url)) ? 'spider' : 'engine';
    spawned[kind]++;
    this.w = new NodeWorker(new URL(TWIN[kind], import.meta.url)); this.w.on('message', (data) => this.onmessage({ data })); this.w.on('error', (e) => this.onerror(e));
  }
  postMessage(m) { this.w.postMessage(m); }
  terminate() { this.w.terminate(); }
}
globalThis.Worker = CountedWorker;

// the page's own levellings, counted inside the engine modules of the page bundle
const page = globalThis.__page = { rsc: 0 };
const COUNT = [[/analysis[\\/]parity[\\/]spiderRsc\.js$/, 'solveSpiderRsc', 'rsc']];
const counting = { name: 'count-page-levellings', setup(b) {
  for (const [filter, fn, key] of COUNT) b.onLoad({ filter }, (a) => {
    const src = readFileSync(a.path, 'utf8'), head = 'export function ' + fn + '(';
    assert.ok(src.includes(head), fn + ' is still an exported function of ' + a.path);
    return { contents: src.replace(head, `export function ${fn}(...a) { globalThis.__page.${key}++; return ${fn}$0(...a); }\nfunction ${fn}$0(`), loader: 'js' };
  });
} };
const kit = await loadKit({ plugins: [counting] }), E = kit.E;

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
const onPage = (app, o = {}) => { const run = runSpiderLevel(app.project, o); return { run, plan: levelledForApp(app.project, run, { day0: app.startUTC() }) }; };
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
    eq([done.status, spawned.spider - s0, page.rsc, same(r, { variant })], ['ok', 1, 0, true], method + ': recorded once the plan of the worker is on screen (' + (done.picked || 'advance') + ')');
  }
  const x = headless(spiderProject(2000)); let xd = null;
  const xh = startLevel(makeApi(x), { method: 'standard' }, { onDone: (v) => { xd = v; } });
  xh.cancel();
  await wait(400);
  eq([xd.status, xd.cancelled, x.leveled], ['aborted', true, null], 'Cancel drops the answer of the worker');
  const sm = headless(spiderProject(50)); let sd = null;
  eq([startLevel(makeApi(sm), { method: 'standard' }, { onDone: (v) => { sd = v; } }).mode, sd.status, same(sm, {})], ['instant', 'ok', true], 'under 2,000 activities the recorded run is instant, as before');

  // an agent Accept on a Spider RSC plan: the edited project is levelled in the worker first, then Accept runs with that run in hand
  const c = headless(spiderProject(2000));
  await c.spiderLevelRun({});
  const before = c.leveled;
  await c.agentSend('Add 1 day to #A5');
  const m = c.state.agent.msgs.find(v => v.proposal);
  ok(m && m.proposal.status === 'pending', 'an edit on the Spider plan is a proposal');
  page.rsc = 0; s0 = spawned.spider; const p0 = c.project;
  c.agentDecide(m.t, true);
  c.agentDecide(m.t, true); // a second click while the worker levels
  eq([c.project === p0, c.leveled === before, c.state.agent.msgs.find(v => v.proposal).proposal.status], [true, true, 'pending'], 'Accept returns before the levelling: nothing is written yet');
  await until(() => c.state.agent.msgs.find(v => v.proposal).proposal.status === 'accepted');
  eq([spawned.spider - s0, page.rsc, c.project.activities[5].dur], [1, 0, 4], 'the edited project was levelled in one worker (a second click starts none), not on the page; A5 is 4 d');
  ok(same(c, {}) && c.leveled !== before, 'the plan on screen is the Spider RSC plan of the edited project');
  ok(/Spider RSC leveled schedule replanned\.\nTime impact: /.test(last(c).text), 'the reply states the levelled result: ' + last(c).text.replace(/\n/g, ' '));
}

console.log(`\n${n} checks passed`);
