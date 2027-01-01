// PlanLab PRD wave 5 (pl5-worker): NFR-003 (every Level and Optimize of a schedule of 2,000 activities or more leaves the page: Level typed in
// the chat, the re-level of an agent Accept, the whole Optimize search, the calculation command) and AGT-001 (all agent code reaches the engine
// and the plan through the typed schedule API). The app is the app's own state/*.js code on a headless stand-in (scripts/agent-harness.mjs); the
// Web Worker is the worker_threads twin lib-engine-worker.mjs, counted, and the page's own engine calls are counted too, so "left the page" is a
// fact: one worker, zero engine calls on the page. Usage: npm run test:pl5-worker
import assert from 'node:assert/strict';
import { Worker as NodeWorker } from 'node:worker_threads';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { loadKit } from './agent-harness.mjs';
import { scheduleActions } from '../src/state/schedule.ts';
import { workspaceActions } from '../src/state/workspace.ts';
import { makeApi } from '../src/workspace/api.js';
import { runSearch, searchAsync } from '../src/workspace/logic/engineJob.ts';
import { startLevel } from '../src/workspace/logic/levelRun.ts';
import { runCommand, runCommandAsync } from '../src/workspace/logic/calcCommands.ts';
import { CHAT_SCHEDULE_API, scheduleApi } from '../src/agent/scheduleApi.ts';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const until = async (f, ms = 60000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting'); await new Promise(r => setTimeout(r, 10)); } };

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: (k) => { mem.delete(k); } };
let spawned = 0, ended = 0;
globalThis.Worker = class {
  constructor() { spawned++; this.w = new NodeWorker(new URL('./lib-engine-worker.mjs', import.meta.url)); this.w.on('message', (data) => this.onmessage({ data })); this.w.on('error', (e) => this.onerror(e)); }
  postMessage(m) { this.w.postMessage(m); }
  terminate() { ended++; this.w.terminate(); }
};

const kit = await loadKit(), E = kit.E;
// the page's engine, counted: every airl plan and every optimizer the page itself makes
const headless = (project, tweaks = {}) => {
  const app = kit.makeApp(project, { custom: true });
  for (const [k, f] of Object.entries(workspaceActions)) app[k] = f.bind(app);
  Object.assign(app, { runOptimize: scheduleActions.runOptimize, startLoop() {}, conv: [], log: [], tw: () => tweaks,
    snapUndo(label) { this._undo = { label, before: this.span(this.curSchedule()) }; } });
  Object.assign(app.state, { objective: 'time', convRev: 0 });
  app.page = { level: 0, optimizer: 0 };
  const levelPlan = app.levelPlan;
  app.levelPlan = function (...a) { app.page.level++; return levelPlan.apply(this, a); };
  app.E = { ...E, createOptimizer: (...a) => { app.page.optimizer++; return E.createOptimizer(...a); } };
  return app;
};
const act = (id, dur, preds = [], more = {}) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: {}, ...more });
const HB = 60000, wk5 = [1, 1, 1, 1, 1, 0, 0];
const chain = (N) => ({ key: 'custom', name: 'chain', unit: 'wd', horizon: HB, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', '5-day', wk5, 0, HB) }, resources: [{ id: 'CREW', name: 'Crew', cap: 2 }],
  activities: Array.from({ length: N }, (_, i) => act('A' + i, 1 + (i % 3), i < 2 ? [] : ['A' + (i - 2)], { req: { CREW: 1 + (i % 2) } })) });
const last = (app) => app.state.agent.msgs[app.state.agent.msgs.length - 1];
const same = (app) => { const r = E.airl(app.project, app.order); return [app.leveled.S, app.leveled.makespan].every((v, i) => { assert.deepEqual(v, [r.S, r.makespan][i]); return true; }); };

console.log('NFR-003 Level typed in the chat');
{
  const c = headless(chain(2000)), s0 = spawned;
  await c.agentSend('Level resources');
  eq([spawned - s0, c.page.level, c.state.display], [1, 0, 'airl'], '2,000 activities: the plan was made in one worker, the page levelled nothing, the plan is on screen');
  ok(same(c), 'it is the plan airl gives on the page');
  ok(/^Applied AIRL resource leveling\. Duration \d+wd → \d+wd; \d+ activities pushed/.test(last(c).text), 'the reply states the levelled duration: ' + last(c).text);

  const s = headless(chain(50)), s1 = spawned;
  await s.agentSend('Level resources');
  eq([spawned - s1, s.page.level, same(s)], [0, 1, true], 'under 2,000 activities: on the page, no worker, the same plan as before');
  ok(/^Applied AIRL resource leveling\./.test(last(s).text), 'and the same reply');

  const g = headless(chain(2000)), ask = g.levelPlanAsync;
  g.levelPlanAsync = function (...a) { const r = ask.apply(this, a); this.project = chain(10); return r; }; // another schedule opens while the worker levels
  await g.agentSend('Level resources');
  eq([g.leveled, last(g).text], [null, 'The schedule changed while it was being levelled. Nothing was applied.'], 'a schedule that changed meanwhile: the answer is dropped and the reply says so');
}

console.log('NFR-003 the re-level after an agent Accept');
{
  const c = headless(chain(2000));
  await c.runLevel(false);
  const before = c.leveled;
  await c.agentSend('Add 1 day to #A5');
  const m = c.state.agent.msgs.find(x => x.proposal);
  ok(m && m.proposal.status === 'pending', 'an edit on the levelled plan is a proposal');
  c.page.level = 0; const s0 = spawned, p0 = c.project;
  c.agentDecide(m.t, true);
  c.agentDecide(m.t, true); // a second click while the worker levels
  eq([c.project === p0, c.leveled === before, c.state.agent.msgs.find(x => x.proposal).proposal.status], [true, true, 'pending'], 'Accept returns before the levelling: nothing is written yet');
  await until(() => c.state.agent.msgs.find(x => x.proposal).proposal.status === 'accepted');
  eq([spawned - s0, c.page.level, c.project.activities[5].dur], [1, 0, 4], 'the edited project was levelled in one worker (a second click starts none), not on the page; A5 is 4 d');
  ok(same(c) && c.leveled !== before, 'the plan on screen is airl of the edited project on the same order');
  ok(/AIRL leveled schedule replanned\.\nTime impact: \d+wd → \d+wd/.test(last(c).text), 'the reply states the levelled finish: ' + last(c).text.replace(/\n/g, ' '));
  eq(c.state.agent.msgs.filter(x => /schedule replanned/.test(x.text || '')).length, 1, 'accepted once');

  const st = headless(chain(2001));
  await st.runLevel(false);
  await st.agentSend('Remove #A2000');
  const sm = st.state.agent.msgs.find(x => x.proposal);
  ok(sm && sm.proposal.structural, 'removing an activity is a structural proposal');
  st.page.level = 0; const s2 = spawned;
  st.agentDecide(sm.t, true);
  await until(() => st.state.agent.msgs.find(x => x.proposal).proposal.status === 'accepted');
  eq([spawned - s2, st.page.level, st.project.activities.length, st.order, same(st)], [1, 0, 2000, E.makeOrder(st.project, 'LST'), true], 'a structural Accept: the new LST order is levelled in the worker');

  const g = headless(chain(2000));
  await g.runLevel(false);
  await g.agentSend('Add 1 day to #A5');
  const gm = g.state.agent.msgs.find(x => x.proposal), ended0 = ended, gl = g.leveled;
  g.agentDecide(gm.t, true);
  const other = chain(10); g.project = other; // another schedule opens while the worker levels
  await until(() => ended > ended0);
  await new Promise(r => setTimeout(r, 50));
  eq([g.project === other, g.leveled === gl, g.state.agent.msgs.find(x => x.proposal).proposal.status], [true, true, 'pending'], 'a schedule that changed meanwhile: nothing is applied');

  const s = headless(chain(50));
  s.runLevel(false);
  await s.agentSend('Add 1 day to #A5');
  const m2 = s.state.agent.msgs.find(x => x.proposal), s1 = spawned;
  s.page.level = 0;
  s.agentDecide(m2.t, true);
  eq([s.state.agent.msgs.find(x => x.proposal).proposal.status, spawned - s1, s.page.level, same(s)], ['accepted', 0, 1, true], 'under 2,000 activities: accepted and levelled at once on the page, no worker');
}

console.log('NFR-003 Optimize: the whole search leaves the page');
{
  mem.clear();
  const o = headless(chain(2000), { saIterations: 30 }), s0 = spawned;
  o.runOptimize();
  eq([o._opt.remote, o.state.anim.phase, o.page, o.leveled, o.displayData().kind], [true, 'searching', { level: 0, optimizer: 0 }, null, 'search'],
    '2,000 activities: Optimize returns at once, the page made no first plan and no optimizer; the CPM stays on screen as the search view');
  await until(() => o.state.anim.phase === 'done');
  eq([spawned - s0, o.page, o._opt.iter, o.state.display], [1, { level: 0, optimizer: 0 }, 30, 'airl'], 'one worker ran the 30 candidates; the page still levelled nothing');
  const ref = E.createOptimizer(chain(2000), { objective: 'time', seed: 12, iters: 30 });
  for (let i = 0; i < 30; i++) ref.step();
  eq([o.order, o.leveled.makespan, o.leveled.S], [ref.best.order, ref.best.res.makespan, ref.best.res.S], 'the best order and plan are those the same seeded search finds on the page');
  ok(same(o), 'and the best order replays through plain airl to that plan');
  ok(o.conv.length > 0 && o.conv[o.conv.length - 1].b === o.leveled.makespanWd, 'the convergence chart was fed by the worker: best ' + o.conv[o.conv.length - 1].b + ' wd');
  ok(o.updates.some(u => u.kind === 'optimize') && o.toasts.some(t => /^SolvaOpt · AIRL day grid · /.test(t)), 'the run is in the updates feed and the Undo toast');

  // the stored best order warm-starts the next run without a replay on the page
  eq([o.bestKnown().mk, o.bestKnown().order, o.page.level], [o.leveled.makespan, o.order, 0], 'the stored best order of a large schedule is read without levelling it on the page');

  // Cancel (the overlay, a budget, Skip): the worker ends with its best so far
  const k = headless(chain(2000), { saIterations: 100000 });
  k.runOptimize();
  await until(() => k._opt.iter > 0);
  const t0 = Date.now();
  k.completeSearch();
  eq(k.state.anim.phase, 'searching', 'Cancel asks the worker; the page does not wait');
  await until(() => k.state.anim.phase === 'done');
  ok(Date.now() - t0 < 1000 && k._opt.iter < 100000 && same(k), 'the best so far is on screen in ' + (Date.now() - t0) + ' ms after ' + k._opt.iter + ' candidates (under 1 s)');
  eq(k.page, { level: 0, optimizer: 0 }, 'and the page made none of it');

  // Cancel before the optimizer stands: no best exists, the run is dropped and its worker ends
  const e = headless(chain(2000), { saIterations: 100000 }), e0 = ended, es = spawned;
  e.runOptimize();
  const eo = e._opt;
  await until(() => spawned > es); // the worker builds its optimizer
  e.completeSearch();
  eq([e._opt, e.state.anim.phase, e.leveled], [null, 'idle', null], 'Cancel before the first candidate: back to the plan before, at once');
  await until(() => ended > e0);
  await new Promise(r => setTimeout(r, 50));
  eq([e.leveled, e.order, eo.best], [null, E.makeOrder(e.project, 'LST'), undefined], 'the worker was ended and nothing arrived later');

  const q = headless(chain(2000), { saIterations: 100000 }), q0 = spawned;
  q.runOptimize();
  q.completeSearch();
  await new Promise(r => setTimeout(r, 100));
  eq([q._opt, q.state.anim.phase, spawned - q0], [null, 'idle', 0], 'Cancel in the same tick: no worker starts at all');

  // Undo or another schedule while the search runs (both clear _opt): the answer is dropped
  const u = headless(chain(2000), { saIterations: 100000 }), u0 = ended;
  u.runOptimize();
  await until(() => u._opt.iter > 0);
  u._opt = null;
  await until(() => ended > u0);
  eq([u.leveled, u.state.anim.phase], [null, 'searching'], 'a search the app no longer holds: its worker ends, nothing is applied');

  // pause from the header / F25 holds the worker
  const z = headless(chain(2000), { saIterations: 100000 });
  z.runOptimize();
  await until(() => z._opt.iter > 0);
  z.runOptimize(); // toggle
  await new Promise(r => setTimeout(r, 300));
  const held = z._opt.iter;
  await new Promise(r => setTimeout(r, 300));
  eq([z._opt.iter, z.state.anim.playing], [held, false], 'Pause: the worker holds at ' + held + ' candidates');
  z.runOptimize();
  await until(() => z._opt.iter > held);
  z.finishSearch();
  await until(() => z.state.anim.phase === 'done');
  ok(same(z), 'Resume, then Skip: the best so far is kept');

  // no worker can start: the same search in slices, the same answer
  const none = [], app = { _opt: null, project: chain(2000), state: { convRev: 0, anim: {} }, setState() {}, pushConv(ev) { none.push(ev.iter); }, pushLog() {}, completeSearch() { this.ended = true; } };
  app._opt = { remote: true, iter: 0 };
  searchAsync(app, app._opt, { objective: 'time', seed: 12, iters: 30 }, () => null);
  await until(() => app.ended);
  eq([app._opt.best.order, app._opt.iter], [ref.best.order, 30], 'without a worker the search runs in slices and finds the same best order');
  const posts = [];
  await runSearch({ project: chain(60), opts: { objective: 'time', seed: 12, iters: 40 } }, (m) => posts.push(Object.keys(m)[0]));
  eq([posts[0], posts[posts.length - 1], posts.includes('step')], ['total', 'done', true], 'the search posts total, steps, done');

  const small = headless(chain(50), { saIterations: 30 }), s1 = spawned;
  small.runOptimize();
  eq([small._opt.remote, small.page, spawned - s1, !!small.leveled], [undefined, { level: 1, optimizer: 1 }, 0, true], 'under 2,000 activities: the search runs on the page as before, no worker');
  small.finishSearch();
  eq([small.state.anim.phase, same(small)], ['done', true], 'and ends as before');
}

console.log('NFR-003 the recorded runs and the chat reach the same search');
{
  mem.clear();
  // F18 / F25 "optimization" (levelRun.js startLevel, mode search) with a budget: recorded when the worker's best plan is on screen
  const r = headless(chain(2000), { saIterations: 100000 }), s0 = spawned;
  let done = null;
  const h = startLevel(makeApi(r), { method: 'optimization', budgetMs: 1500 }, { onDone: (x) => { done = { run: x, plan: r.leveled }; } }, { interval: 20 });
  eq([h.mode, done], ['search', null], 'a recorded Optimize run on 2,000 activities returns before the search');
  await until(() => done);
  eq([done.run.status, done.run.timedOut, !!done.plan, spawned - s0, r.page], ['ok', true, true, 1, { level: 0, optimizer: 0 }], 'the budget ends it; the run is recorded once the best plan of the worker is on screen');
  ok(same(r), 'that plan replays');

  // Optimize typed in the chat
  mem.clear();
  const c = headless(chain(2000), { saIterations: 20 }), s1 = spawned;
  await c.agentSend('Optimize the schedule');
  const fin = () => c.state.agent.msgs.find(x => /^Optimisation finished: /.test(x.text || ''));
  await until(fin);
  eq([spawned - s1, c.page, same(c)], [1, { level: 0, optimizer: 0 }, true], 'Optimize from the chat: the search ran in one worker and the reply follows: ' + last(c).text.split('\n')[0]);

  // the calculation command (F10 / headless): the asynchronous run takes the plan from the worker, the synchronous one refuses a large schedule
  const a = headless(chain(2000)), s2 = spawned;
  const run = await runCommandAsync(makeApi(a), 'level', { chainPeaks: false, chainCosts: false }).promise;
  eq([run.status, spawned - s2, a.page.level, same(a)], ['ok', 1, 0, true], 'runCommandAsync("level") on 2,000 activities: levelled in one worker');
  const b = headless(chain(2000)), s3 = spawned;
  const sync = runCommand(makeApi(b), 'level', { chainPeaks: false, chainCosts: false });
  eq([sync.status, /off the page/.test(sync.error), b.leveled, b.page.level, spawned - s3], ['aborted', true, null, 0, 0], 'runCommand("level") cannot wait: on a large schedule it levels nothing and says where to go');
  const d = headless(chain(50));
  eq([runCommand(makeApi(d), 'level', { chainPeaks: false, chainCosts: false }).status, same(d)], ['ok', true], 'a small schedule: levelled at once, as before');
}

console.log('NFR-003 what stays on the page');
{
  const p = chain(10000);
  let best = Infinity;
  for (let i = 0; i < 3; i++) { const t0 = performance.now(); ok(E.solveCPM(p).ok, 'CPM of 10,000 activities solves'); best = Math.min(best, performance.now() - t0); }
  ok(best < 500, 'CPM of 10,000 activities holds the page for ' + Math.round(best) + ' ms (under 0.5 s; it is not moved)');
}

console.log('AGT-001 all agent code reaches the engine and the plan through the typed schedule API');
{
  // Parse JS and TypeScript so comments and display labels cannot masquerade as engine access.
  const dir = new URL('../src/', import.meta.url), text = (f) => readFileSync(new URL(f, dir), 'utf8');
  const files = [...readdirSync(new URL('agent/', dir), { recursive: true }).map(f => 'agent/' + String(f).replace(/\\/g, '/')).filter(f => /\.[cm]?[jt]sx?$/.test(f) && !f.endsWith('.d.ts') && f !== 'agent/scheduleApi.ts'), 'state/agent.ts', 'state/agentChat.ts'];
  const ENGINE = /(^|\/)engine\/|engineJob|loeLoading|optRun|levelRun|parity\/(spiderRsc|spiderLevel|timeCpm|rscDragCore)|\.worker/;
  const operations = new Set('solveCPM airl arclPlace makeOrder makeCalendar createOptimizer computeCosts computeDragTable crashWhatIf dragTable levelPlan levelPlanAsync levelAroundLOE levelAsync runLevel runOptimize spiderLevelRun runSpiderLevel solveSpiderRsc solveTimeCpm'.split(' '));
  const WRITE = /\b(this|app|host)\.(project|baseline|leveled|levelEvents|order|orderRule)\s*=(?!=)/;
  const writable = new Set(['project', 'baseline', 'leveled', 'levelEvents', 'order', 'orderRule']);
  const pureBridge = /(?:^|\/)engine\/agentWasmBridge\.ts$/;
  const member = (node) => !node ? undefined : ts.isPropertyAccessExpression(node) ? node.name.text
    : ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : undefined;
  const receiver = (node) => !node ? undefined : ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) ? node.expression : undefined;
  const packagePath = (node) => ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier
    : ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText() === 'require') ? node.arguments[0] : undefined;
  const scan = (file, source) => {
    const unit = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const bad = [];
    const visit = (node) => {
      const report = (reason) => bad.push(`${file}:${unit.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${reason}`);
      const path = packagePath(node);
      if (path && ts.isStringLiteralLike(path) && ENGINE.test(path.text)) {
        const names = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : undefined;
        const typedPureCalls = pureBridge.test(path.text) && names && ts.isNamedImports(names) && !node.importClause.name
          && names.elements.every((entry) => /^(?:requireAgentWasm(?:Nullable)?|wasm[A-Z]\w*)$/.test((entry.propertyName || entry.name).text));
        if (!typedPureCalls) report('imports ' + path.text);
      }
      const owner = receiver(node), ownerName = owner?.getText();
      if (owner && (ownerName === 'E' || member(owner) === 'E')) report('uses the engine object directly');
      if (ts.isCallExpression(node)) {
        const target = node.expression, receiverText = receiver(target)?.getText();
        const name = member(target) || (ts.isIdentifier(target) && target.text);
        const throughApi = /^(?:S|schedule|(?:app|this)\.schedule\(\))$/.test(receiverText || '') && Object.hasOwn(CHAT_SCHEDULE_API, name);
        if (operations.has(name) && !throughApi) report('calls ' + name);
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
        && writable.has(member(node.left)) && /^(?:app|host|this)$/.test(receiver(node.left)?.getText() || '')) report('writes the plan');
      ts.forEachChild(node, visit);
    };
    visit(unit);
    return bad;
  };
  ok(files.length >= 28, files.length + ' agent modules scanned (JS and TypeScript, excluding only the facade)');
  eq(files.flatMap((file) => scan(file, text(file))), [], 'no agent imports raw engines or jobs, accesses an engine method, calls an ungated solver or writes the plan outside the schedule API');
  eq(scan('negative.ts', "import * as E from '../engine/engine.js'; const run = app.E['airl']; solveCPM(p); app['levelEvents'] = []; S.cpm(p); const text = 'E';").length, 4, 'the scan catches raw imports, access, calls and writes without matching plan labels');

  // the object: frozen, exactly the documented members, every new member checks its arguments and gives what the engine gives
  const p = E.datasets.construction(), app = headless(p), S = app.schedule(), bare = scheduleApi({ E, project: p });
  const throws = (g) => { try { g(); return false; } catch (e) { return e instanceof TypeError; } };
  ok(Object.isFrozen(S) && JSON.stringify(Object.keys(S).sort()) === JSON.stringify(Object.keys(CHAT_SCHEDULE_API).sort()), 'the API object is frozen and has exactly the documented members');
  const r = S.read();
  ok(r !== p && r.activities !== p.activities && r.calendars === p.calendars && JSON.stringify(r.activities) === JSON.stringify(p.activities) && JSON.stringify(r.resources) === JSON.stringify(p.resources), 'read() is a copy of the open project (calendars shared)');
  ok(Object.isFrozen(r) && Object.isFrozen(r.activities) && r.activities.every(a => Object.isFrozen(a) && Object.isFrozen(a.preds) && Object.isFrozen(a.req)) && throws(() => { r.activities[0].dur = 99; }) && throws(() => { r.activities.push({}); }) && throws(() => { r.horizon = 1; })
    && !Object.isFrozen(p) && !Object.isFrozen(p.activities[0]), 'the copy is frozen all the way down: a write is a TypeError, the open project is not touched');
  eq(S.cpm(r).makespan, E.solveCPM(p).makespan, 'the engine solves the copy as it solves the project');
  const cal = p.calendars[p.defaultCal];
  eq(S.calendar('x', 'X', [1, 1, 1, 1, 1, 0, 0], cal.day0, 60), E.makeCalendar('x', 'X', [1, 1, 1, 1, 1, 0, 0], cal.day0, 60), 'calendar() is the engine calendar');
  eq([S.wdBetween(cal, 0, 30), S.constraintTypes(), JSON.stringify(S.demo())], [E.wdBetween(cal, 0, 30), E.CSTR_TYPES, JSON.stringify(E.buildConstruction())], 'wdBetween, constraintTypes and demo are the engine values');
  eq(S.drag('cpm').rows.map(x => [x.id, x.drag]), E.computeDragTable(p, { mode: 'cpm', order: app.order }).rows.map(x => [x.id, x.drag]), 'drag() is the drag table of the Drag Lab');
  const o = E.makeOrder(p, 'LST');
  eq(bare.level(o, p).S, E.airl(p, o).S, 'without an app (the schedule builder, the Reports screen) level is plain AIRL');
  ok(throws(() => S.calendar('x')) && throws(() => S.calendar(1, 'X', [1], 0, 9)) && throws(() => S.wdBetween(null, 0, 1)) && throws(() => S.wdBetween(cal, 'a', 1)) && throws(() => S.drag(1)) && throws(() => S.optimize('many'))
    && throws(() => S.relevelSpider({})) && throws(() => S.relevelSpider(null)), 'a wrong argument of a new member is a TypeError');

  // a Spider RSC re-level of an Accept writes its plan through commit (state/spider.js gets the write from the API)
  const plan = { ok: true, events: [1] }, seen = [];
  const host = { E, project: p, leveled: null, levelEvents: null, spiderLevelRun(opts, o2) { seen.push(o2.silent); o2.write({ leveled: plan, levelEvents: plan.events }); } };
  const H = scheduleApi(host);
  ok(throws(() => H.relevelSpider({ label: 'Accept', edits: [] }, 'model')) && host.leveled === null, 'a model can not re-level: commit refuses it and nothing is written');
  H.relevelSpider({ label: 'Accept', edits: [] });
  ok(host.leveled === plan && host.levelEvents === plan.events && seen.every(Boolean), 'the planner\'s Accept: the Spider plan is written by commit');
  const sp = text('state/spider.ts'), run = /\n  spiderLevelRun\([\s\S]*?\n  \},/.exec(sp)[0];
  ok(/write\(\{ leveled: plan, levelEvents: plan\.events \}\)/.test(run) && !WRITE.test(run), 'spiderLevelRun itself writes the plan only through the write it is given');
}

console.log(`\n${n} checks passed`);
