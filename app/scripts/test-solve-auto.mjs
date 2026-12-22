import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { hasResourceDemand, shortCircuitZeroDemand } from '../src/engine/resourceDemand.js';
import { engineApi } from '../src/engine/engineApi.js';
import { runEngineJob, runSearch } from '../src/workspace/logic/engineJob.js';
import { airlOptimize, sequenceAnnealer } from '../src/workspace/logic/skillEngines.js';
import { optimiseScenario } from '../src/workspace/logic/optRun.js';
import { scheduleActions } from '../src/state/schedule.js';
import { createMcp, mcpCaller } from '../src/plugins/mcp.js';
import { stubApp } from '../src/plugins/testKit.js';
import { workspace } from '../../server/bridge/core.mjs';
import { solvBridge } from '../../server/bridge/index.mjs';
import { createMcpHandler } from '../../server/bridge/mcp.mjs';
import { main as solvCliMain } from '../../server/bridge/solv.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const wk7 = [1, 1, 1, 1, 1, 1, 1];

let passed = 0;
async function check(name, fn) {
  await fn();
  passed++;
  console.log(`  ok  ${name}`);
}

function makeDiamondZeroDemand() {
  const H = 40;
  return {
    key: 'zero-diamond',
    name: 'Zero-demand diamond with defined unused resources',
    unit: 'd',
    horizon: H,
    defaultCal: 'all7',
    calendars: { all7: E.makeCalendar('all7', 'Continuous', wk7, 0, H) },
    resources: [
      { id: 'R1', name: 'Crew 1', cap: 2, rate: 200 },
      { id: 'R2', name: 'Crew 2', cap: 1, rate: 350 },
    ],
    activities: [
      { id: 'S', name: 'Start', dur: 0, preds: [], req: { R1: 2 }, cal: 'all7' },
      { id: 'A', name: 'Branch A', dur: 4, preds: [{ id: 'S', type: 'FS', lag: 0 }], req: { R1: 0 }, cal: 'all7' },
      { id: 'B', name: 'Branch B', dur: 6, preds: [{ id: 'S', type: 'FS', lag: 0 }], req: {}, cal: 'all7' },
      { id: 'T', name: 'Tie-in', dur: 2, preds: [{ id: 'A', type: 'FS', lag: 0 }, { id: 'B', type: 'FS', lag: 0 }], req: { GHOST: 5 }, cal: 'all7' },
    ],
  };
}

function makeDisjunctive2x2() {
  // Hand-computed 2-job x 2-machine job-shop:
  // Job 1: J1A (3d on M1) -> J1B (2d on M2)  (CPM = 5d)
  // Job 2: J2A (2d on M2) -> J2B (3d on M1)  (CPM = 5d)
  // Total M1 work = 3 + 3 = 6d on cap 1 => proven optimal makespan = 6d:
  // J1A [0..3] on M1, J2A [0..2] on M2, J1B [3..5] on M2, J2B [3..6] on M1.
  const H = 30;
  return {
    key: 'jsp-2x2',
    name: '2x2 Disjunctive Machine Schedule',
    unit: 'd',
    horizon: H,
    defaultCal: 'all7',
    calendars: { all7: E.makeCalendar('all7', 'Continuous', wk7, 0, H) },
    resources: [
      { id: 'M1', name: 'Machine 1', cap: 1 },
      { id: 'M2', name: 'Machine 2', cap: 1 },
    ],
    activities: [
      { id: 'J1A', name: 'J1 Op 1', dur: 3, preds: [], req: { M1: 1 }, cal: 'all7' },
      { id: 'J1B', name: 'J1 Op 2', dur: 2, preds: [{ id: 'J1A', type: 'FS', lag: 0 }], req: { M2: 1 }, cal: 'all7' },
      { id: 'J2A', name: 'J2 Op 1', dur: 2, preds: [], req: { M2: 1 }, cal: 'all7' },
      { id: 'J2B', name: 'J2 Op 2', dur: 3, preds: [{ id: 'J2A', type: 'FS', lag: 0 }], req: { M1: 1 }, cal: 'all7' },
    ],
  };
}

console.log('test-solve-auto');

const pkgDir = path.join(__dirname, '..', 'src', 'engine', 'wasm', 'pkg');
if (!fs.existsSync(path.join(pkgDir, 'solvarium_wasm_bg.wasm'))) {
  spawnSync(process.execPath, [path.join(__dirname, 'build-engine-wasm.mjs')], { encoding: 'utf8' });
}
const hasWasm = fs.existsSync(path.join(pkgDir, 'solvarium_wasm_bg.wasm'));
let wasmMod = null;
if (hasWasm) {
  wasmMod = await import(pathToFileURL(path.join(pkgDir, 'solvarium_wasm.js')).href);
  wasmMod.initSync({ module: fs.readFileSync(path.join(pkgDir, 'solvarium_wasm_bg.wasm')) });
  await engineApi.load(wasmMod);
  engineApi.flag = true;
}

await check('hasResourceDemand & shortCircuitZeroDemand handle empty, unused, milestone, Complete, Active(remain=0), LOE, and cyclic schedules', () => {
  assert.equal(hasResourceDemand(E.buildDragFig1()), false);
  const z = makeDiamondZeroDemand();
  assert.equal(hasResourceDemand(z), false);

  const nonDriving = {
    ...z,
    activities: [
      ...z.activities,
      { id: 'DONE', name: 'Completed work', dur: 5, status: 'Complete', actStart: 0, actFinish: 5, preds: [], req: { R1: 2 }, cal: 'all7' },
      { id: 'ACT0', name: 'Active 0 remain', dur: 4, remain: 0, status: 'Active', actStart: 0, preds: [], req: { R1: 2 }, cal: 'all7' },
      { id: 'HAM', name: 'LOE span', dur: 4, kind: 'LOE', preds: [{ id: 'S', type: 'SS', lag: 0 }], req: { R1: 1 }, cal: 'all7' },
    ],
  };
  assert.equal(hasResourceDemand(nonDriving), false);

  const activeWork = {
    ...z,
    activities: [...z.activities, { id: 'ACT1', name: 'Active remaining', dur: 4, remain: 2, status: 'Active', actStart: 0, preds: [], req: { R1: 1 }, cal: 'all7' }],
  };
  assert.equal(hasResourceDemand(activeWork), true);
  assert.equal(hasResourceDemand(E.buildJ30()), true);

  const fig1 = E.buildDragFig1();
  const opt = shortCircuitZeroDemand(fig1, { objective: 'time', seed: 12 });
  assert.equal(opt.zeroDemand, true);
  assert.equal(opt.total, 1);
  assert.equal(opt.iter, 1);
  assert.equal(opt.phase, 'done');
  assert.equal(opt.best.res.makespan, 10);
  assert.deepEqual(opt.best.res.S, { A: 0, B: 3, C: 8, D: 3 });
  assert.deepEqual(opt.best.res.F, { A: 3, B: 8, C: 10, D: 7 });
  const step = opt.step();
  assert.equal(step.iter, 1);
  assert.equal(step.bestMakespan, 10);

  const cyc = {
    ...fig1,
    activities: [
      { id: 'A', name: 'A', dur: 2, preds: [{ id: 'B', type: 'FS', lag: 0 }], req: {} },
      { id: 'B', name: 'B', dur: 3, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {} },
    ],
  };
  assert.throws(() => shortCircuitZeroDemand(cyc), /cycle/i);
});

await check('JS fallback engineApi.solveAuto short-circuits zero-demand in 1 schedule and solves j30 via airl-opt and rcpsp-rl', () => {
  const prevFlag = engineApi.flag;
  try {
    engineApi.flag = false;
    const z = makeDiamondZeroDemand();
    const zOut = engineApi.solveAuto(z, { schedules: 5000, seed: 12 });
    assert.equal(zOut.ok, true);
    assert.equal(zOut.zeroDemand, true);
    assert.equal(zOut.verified, true);
    assert.equal(zOut.provenOptimal, true);
    assert.equal(zOut.schedules, 1);
    assert.equal(zOut.schedulesToBest, 1);
    assert.equal(zOut.makespan, 8);
    assert.deepEqual(zOut.start, { S: 0, A: 0, B: 0, T: 6 });
    assert.deepEqual(zOut.finish, { S: 0, A: 4, B: 6, T: 8 });

    const j30 = E.buildJ30();
    const lst = E.airl(j30, E.makeOrder(j30, 'LST'));
    const autoJs = engineApi.solveAuto(j30, { schedules: 400, seed: 12 });
    assert.equal(autoJs.ok, true);
    assert.equal(autoJs.engine, 'airl-opt');
    assert.equal(autoJs.zeroDemand, false);
    assert.ok(autoJs.makespan <= lst.makespan && autoJs.makespan >= 43);

    const rlJs = engineApi.solveAuto(j30, { engine: 'rcpsp-rl', schedules: 300, seed: 12 });
    assert.equal(rlJs.ok, true);
    assert.equal(rlJs.engine, 'rcpsp-rl');
    assert.equal(rlJs.makespan, 43);
  } finally {
    engineApi.flag = prevFlag;
  }
});

if (hasWasm) {
  await check('WASM mod.solve_auto & engineApi.solveAuto short-circuit zero-demand, dispatch jsp-tabu (6d) and rcpsp-dbga/rcpsp-rl (43d), and keep NotStart on WASM', () => {
    assert.equal(typeof wasmMod.solve_auto, 'function');
    assert.equal(typeof wasmMod.solve_rcpsp_auto, 'function');

    const z = makeDiamondZeroDemand();
    const zWasm = engineApi.solveAuto(z, { schedules: 10000, seed: 12 });
    assert.equal(engineApi.lastEngine, 'wasm');
    assert.equal(zWasm.ok, true);
    assert.equal(zWasm.zeroDemand, true);
    assert.equal(zWasm.verified, true);
    assert.equal(zWasm.provenOptimal, true);
    assert.equal(zWasm.schedules, 1);
    assert.equal(zWasm.schedulesToBest, 1);
    assert.equal(zWasm.makespan, 8);
    assert.deepEqual(zWasm.start, { S: 0, A: 0, B: 0, T: 6 });
    assert.deepEqual(zWasm.finish, { S: 0, A: 4, B: 6, T: 8 });
    assert.equal(E.airl(z, zWasm.order).makespan, 8);

    const jsp = makeDisjunctive2x2();
    const jspOut = engineApi.solveAuto(jsp, { schedules: 500, seed: 12 });
    assert.equal(engineApi.lastEngine, 'wasm');
    assert.equal(jspOut.ok, true);
    assert.equal(jspOut.engine, 'jsp-tabu');
    assert.equal(jspOut.verified, true);
    assert.equal(jspOut.zeroDemand, false);
    assert.equal(jspOut.features.disjunctive, true);
    assert.equal(jspOut.makespan, 6);
    assert.equal(jspOut.cpm, 5);
    assert.equal(E.auditSchedule(jsp, E.airl(jsp, jspOut.order)).ok, true);

    const j30 = E.buildJ30();
    j30.activities[0].status = 'NotStart';
    j30.activities[1].kind = 'task';
    const dbga = engineApi.solveAuto(j30, { schedules: 600, seed: 12 });
    assert.equal(engineApi.lastEngine, 'wasm');
    assert.equal(dbga.ok, true);
    assert.equal(dbga.engine, 'rcpsp-dbga');
    assert.equal(dbga.verified, true);
    assert.equal(dbga.zeroDemand, false);
    assert.equal(dbga.makespan, 43);
    assert.equal(E.auditSchedule(j30, E.airl(j30, dbga.order)).ok, true);

    const rl = engineApi.solveAuto(j30, { engine: 'rcpsp-rl', schedules: 400, seed: 12 });
    assert.equal(engineApi.lastEngine, 'wasm');
    assert.equal(rl.ok, true);
    assert.equal(rl.engine, 'rcpsp-rl');
    assert.equal(rl.verified, true);
    assert.equal(rl.makespan, 43);
    assert.equal(E.auditSchedule(j30, E.airl(j30, rl.order)).ok, true);

    const con = E.buildConstruction();
    const conOut = engineApi.solveAuto(con, { schedules: 250, seed: 12 });
    assert.equal(conOut.ok, true);
    assert.equal(conOut.engine, 'airl-opt');
    assert.equal(conOut.verified, true);
    assert.equal(E.auditSchedule(con, E.airl(con, conOut.order)).ok, true);
  });
} else {
  console.log('  skip  live WASM solve_auto checks (wasm pkg not built)');
}

await check('MCP / CLI bridge solv.schedule.solve_auto, solv.schedule.optimize zero-demand short-circuit, solv.plan.solve, and stdio parity', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'solv-auto-'));
  try {
    const wsDir = path.join(tmp, 'ws'), logFile = path.join(tmp, 'bridge.log');
    process.env.SOLV_BRIDGE_DIR = wsDir;
    process.env.SOLV_BRIDGE_LOG = logFile;
    const ws = workspace(wsDir);
    const b = solvBridge({ ws, log: logFile });
    const ctx = { write: false, remote: false };

    const committed = JSON.parse(fs.readFileSync(path.join(repoRoot, 'bridge.manifest.json'), 'utf8'));
    const liveManifest = b.manifest();
    assert.equal(liveManifest.bridgeVersion, '1.8.0');
    assert.equal(committed.bridgeVersion, liveManifest.bridgeVersion);
    assert.equal(committed.tools.length, liveManifest.tools.length);
    assert.ok(committed.tools.some((t) => t.name === 'solv.schedule.solve_auto' && t.since === '1.8.0'));

    const j = await b.call('solv.project.import', { dataset: 'j30' }, ctx);

    // Dry-run does not store order
    const dry = await b.call('solv.schedule.solve_auto', { project: j.id, schedules: 600, seed: 12, save: true, dryRun: true, limit: 5 }, ctx);
    assert.equal(dry.makespan, 43);
    assert.equal(dry.cpmMakespan, 38);
    assert.equal(dry.verified, true);
    assert.equal(dry.zeroDemand, false);
    assert.equal(dry.replayed, true);
    assert.equal(dry.saved, false);
    assert.equal(dry.activities.length, 5);
    assert.equal(dry.total, 32);
    if (hasWasm) {
      assert.equal(dry.engine, 'rcpsp-dbga');
      assert.equal(dry.backend, 'wasm');
    }

    // CLI invocation with save: true stores order so solv.schedule.level uses it
    let cliOut = '', cliErr = '';
    const code = await solvCliMain(
      ['schedule', 'solve_auto', '--project', j.id, '--engine', 'rcpsp-rl', '--schedules', '400', '--seed', '12', '--save', '--limit', '3'],
      { out: (s) => { cliOut += s; }, err: (s) => { cliErr += s; } },
    );
    assert.equal(code, 0, cliErr);
    const cliRes = JSON.parse(cliOut);
    assert.equal(cliRes.engine, 'rcpsp-rl');
    assert.equal(cliRes.makespan, 43);
    assert.equal(cliRes.saved, true);
    assert.equal(cliRes.replayed, true);

    const lvl = await b.call('solv.schedule.level', { project: j.id }, ctx);
    assert.equal(lvl.rule, 'stored order');
    assert.equal(lvl.levelled.makespan, 43);

    // MCP JSON-RPC tools/call + zero-demand staged project
    const mcp = createMcpHandler(b, ctx);
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } } });

    const stagedZero = await b.call('solv.plan.stage', {
      plan: {
        name: 'Zero Demand Portable',
        start: '2026-07-06',
        calendar: { workweek: [1, 1, 1, 1, 1, 1, 1] },
        resources: [{ id: 'CRANE', capacity: 1 }],
        tasks: [
          { id: 'T1', duration: 4 },
          { id: 'T2', duration: 6, depends: ['T1'] },
        ],
      },
    }, ctx);

    const mcpZero = await mcp.handle({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'solv.schedule.solve_auto', arguments: { project: stagedZero.id, schedules: 50000 } },
    });
    assert.ok(!mcpZero.result.isError);
    const zSc = mcpZero.result.structuredContent;
    assert.equal(zSc.zeroDemand, true);
    assert.equal(zSc.provenOptimal, true);
    assert.equal(zSc.schedules, 1);
    assert.equal(zSc.schedulesToBest, 1);
    assert.equal(zSc.makespan, 10);
    assert.equal(zSc.delayDays, 0);

    const progressSteps = [];
    const optZero = await b.call('solv.schedule.optimize', { project: stagedZero.id, iterations: 50000, seed: 7, save: true }, {
      ...ctx,
      onProgress: (done, total, msg) => progressSteps.push({ done, total, msg }),
    });
    assert.equal(optZero.makespan, 10);
    assert.equal(optZero.gainDays, 0);
    assert.equal(optZero.replayed, true);
    assert.equal(optZero.saved, true);
    assert.equal(progressSteps.length, 2);
    assert.match(progressSteps[1].msg, /zero resource demand/i);

    // Stateless solv.plan.solve: zero-demand skips levelling (levelled: null); contended plan honours options.engine
    const pZero = await b.call('solv.plan.solve', {
      plan: {
        name: 'Stateless Zero',
        start: '2026-07-06',
        calendar: { workweek: [1, 1, 1, 1, 1, 1, 1] },
        resources: [{ id: 'CRANE', capacity: 1 }],
        tasks: [
          { id: 'A', duration: 3, resources: { CRANE: 0 } },
          { id: 'B', duration: 4, depends: ['A'] },
        ],
      },
      options: { level: true, engine: 'auto' },
    }, ctx);
    assert.equal(pZero.cpm.makespan, 7);
    assert.equal(pZero.levelled, null);

    const pJsp = await b.call('solv.plan.solve', {
      plan: {
        name: 'Stateless 2x2 JSP',
        start: '2026-07-06',
        calendar: { workweek: [1, 1, 1, 1, 1, 1, 1] },
        resources: [{ id: 'M1', capacity: 1 }, { id: 'M2', capacity: 1 }],
        tasks: [
          { id: 'J1A', duration: 3, resources: { M1: 1 } },
          { id: 'J1B', duration: 2, depends: ['J1A'], resources: { M2: 1 } },
          { id: 'J2A', duration: 2, resources: { M2: 1 } },
          { id: 'J2B', duration: 3, depends: ['J2A'], resources: { M1: 1 } },
        ],
      },
      options: { engine: 'auto', schedules: 400, seed: 12 },
    }, ctx);
    assert.equal(pJsp.cpm.makespan, 5);
    assert.equal(pJsp.levelled.makespan, 6);
    if (hasWasm) assert.equal(pJsp.levelled.engine, 'jsp-tabu');

    // Stdio subprocess verification for solv.schedule.solve_auto
    const child = spawn(process.execPath, [path.join(repoRoot, 'server/bridge/stdio.mjs')], {
      env: { ...process.env, SOLV_BRIDGE_DIR: wsDir },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout.on('data', (d) => { stdout += d; });
    const reqs = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'stdio-test', version: '1' } } },
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'solv.schedule.solve_auto', arguments: { project: j.id, schedules: 400, seed: 12, limit: 2 } } },
    ];
    child.stdin.end(reqs.map((m) => JSON.stringify(m)).join('\n') + '\n');
    await new Promise((r) => child.on('close', r));
    const replies = stdout.trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(replies.length, 2);
    assert.equal(replies[1].result.structuredContent.makespan, 43);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

await check('in-app MCP (sol_engine_solveAuto & sol_engine_solve rcpsp-rl), engineJob solveAuto, and zero-demand Optimize short-circuits', async () => {
  const j30 = E.buildJ30();
  const app = stubApp(j30, E);
  const inAppMcp = createMcp({ call: mcpCaller(app, { name: 'test-mcp', readOnly: false }), readOnly: false, name: 'test-mcp' });
  const tools = inAppMcp.tools();
  assert.ok(tools.some((t) => t.name === 'sol_engine_solveAuto' && t.annotations.readOnlyHint === true));

  const rAuto = await inAppMcp.handle({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'sol_engine_solveAuto', arguments: { opts: { schedules: 500, seed: 12 } } },
  });
  assert.ok(!rAuto.result.isError, rAuto.result.content?.[0]?.text);
  assert.equal(rAuto.result.structuredContent.finish, 43);
  assert.equal(rAuto.result.structuredContent.verified, true);

  const rRl = await inAppMcp.handle({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'sol_engine_solve', arguments: { opts: { engine: 'rcpsp-rl', seed: 12 } } },
  });
  assert.ok(!rRl.result.isError, rRl.result.content?.[0]?.text);
  assert.equal(rRl.result.structuredContent.finish, 43);
  assert.equal(rRl.result.structuredContent.engine, 'rcpsp-rl');

  const jobOut = runEngineJob({ op: 'solveAuto', project: j30, opts: { schedules: 500, seed: 12 } });
  assert.equal(jobOut.ok, true);
  assert.equal(jobOut.makespan, 43);

  // Worker runSearch short-circuits zero-demand schedules in 1 evaluation
  const z = makeDiamondZeroDemand();
  const searchEvents = [];
  await runSearch({ project: z, opts: { objective: 'time', seed: 12, iters: 90000 } }, (ev) => searchEvents.push(ev));
  assert.equal(searchEvents.length, 2);
  assert.deepEqual(searchEvents[0], { total: 1 });
  assert.equal(searchEvents[1].done.iter, 1);
  assert.equal(searchEvents[1].done.zeroDemand, true);
  assert.equal(searchEvents[1].done.res.makespan, 8);

  // Skill engines & scenario optimizer short-circuit in 1 evaluation
  const ao = airlOptimize(z, { maxEvals: 50000, seed: 12 });
  assert.equal(ao.ok, true);
  assert.equal(ao.stats.evals, 1);
  assert.equal(ao.stats.zeroDemand, true);
  assert.match(ao.caveats[0], /Zero resource demand/i);

  const sa = sequenceAnnealer(z, { maxEvals: 50000, runningCostPerDay: 1000, seed: 12 });
  assert.equal(sa.ok, true);
  assert.equal(sa.stats.evals, 1);
  assert.equal(sa.stats.zeroDemand, true);

  const sc = optimiseScenario(z, { maxEvals: 50000, seed: 12, run: 'opt-zero' });
  assert.equal(sc.stats.evals, 1);
  assert.equal(sc.res.makespan, 8);

  // App state scheduleActions.runOptimize() short-circuits synchronously without starting an RAF loop and preserves Undo
  const uiApp = {
    ...scheduleActions,
    E,
    project: z,
    baseline: E.solveCPM(z),
    order: E.makeOrder(z, 'LST'),
    orderRule: 'LST',
    leveled: null,
    levelEvents: null,
    changeBaseline: null,
    conv: [],
    log: [],
    _opt: null,
    _raf: null,
    _undo: null,
    state: {
      ready: true,
      datasetKey: 'custom',
      display: 'cpm',
      objective: 'time',
      editRev: 0,
      convRev: 0,
      tour: -1,
      toast: null,
      anim: { phase: 'idle', playing: false, speed: 4, cursor: 0 },
    },
    setState(patch) {
      const next = typeof patch === 'function' ? patch(this.state) : patch;
      this.state = { ...this.state, ...next };
    },
    tw: () => ({}),
    bestKnown: () => null,
    persistBest() {},
    pushUpdate() {},
    curSchedule() { return this.leveled || this.baseline; },
    histSnap(label) { this.snapOnce(label); },
    histUndo() { this.undoOnce(); },
  };
  uiApp.runOptimize();
  clearTimeout(uiApp._toastT);
  assert.equal(uiApp.state.display, 'airl');
  assert.equal(uiApp.state.anim.phase, 'done');
  assert.equal(uiApp.state.anim.playing, false);
  assert.equal(uiApp._raf, null);
  assert.equal(uiApp._optTarget, 1);
  assert.equal(uiApp.conv.length, 1);
  assert.equal(uiApp.leveled.makespan, 8);
  assert.match(uiApp.log[0].txt, /zero resource demand/i);

  uiApp.undo();
  assert.equal(uiApp.state.display, 'cpm');
  assert.equal(uiApp.leveled, null);
});

console.log(`solve-auto passed (${passed}/${passed})`);
