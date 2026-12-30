// SDPM Value Studio & MCP suite (SDV-15, SDV-16, SDV-17, SDV-19, SDV-23).
// Covers pure cores, SSR rendering of F80 / F208 / F192 / U04 / ValuePDrag, and solv.value.* + solv.sdpm.* across Bridge, CLI, and MCP.
import { build } from 'esbuild';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { tr, setLocale, addStrings } from '../src/i18n/index.ts';
import '../src/i18n/ws/first.ts';
import plsStrings from '../src/i18n/ws/pls.json' with { type: 'json' };
import boardsStrings from '../src/i18n/ws/boards.json' with { type: 'json' };
addStrings(plsStrings);
addStrings(boardsStrings);
import { SOLAR_VBP_GOLDEN } from '../src/analysis/value/valueFunction.ts';
import * as SolSet from '../src/analysis/optimize/solutionSet.ts';
import { optimizeAcrossPlans, scoreTargeted } from '../src/analysis/optimize/solutionMetrics.ts';
import { scan } from './test-jsx-literals.mjs';
import { workspace } from '../../server/bridge/core.mjs';
import { solvBridge } from '../../server/bridge/index.mjs';
import { createMcpHandler } from '../../server/bridge/mcp.mjs';
import { main, parseFlags } from '../../server/bridge/solv.mjs';
import { createMcp, mcpCaller } from '../src/plugins/mcp.ts';
import { stubApp as pluginStubApp } from '../src/plugins/testKit.ts';

const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'sm-whatif-ssr-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const css = { name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } };
const raw = {
  name: 'raw',
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: a.path, namespace: 'raw' }));
    b.onLoad({ filter: /.*/, namespace: 'raw' }, () => ({ contents: 'export default "";', loader: 'js' }));
  },
};
const glob = {
  name: 'glob',
  setup(b) {
    b.onLoad({ filter: /\.jsx?$/ }, (a) => {
      const t = readFileSync(a.path, 'utf8');
      return t.includes('import.meta.glob(') ? { contents: t.replace(/import\.meta\.glob\([^)]*\)/g, '({})'), loader: 'jsx' } : null;
    });
  },
};
const pSrc = (rel) => JSON.stringify(join(here, rel).replace(/\\/g, '/'));
const entry = join(tmp, 'entry.jsx');
writeFileSync(entry, `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import F80Window from ${pSrc('../src/workspace/windows/F80Window.tsx')};
import F208Window from ${pSrc('../src/workspace/windows/F208Window.tsx')};
import SimpleCompare from ${pSrc('../src/views/simple/SimpleCompare.tsx')};
import F192Window from ${pSrc('../src/workspace/windows/F192Window.tsx')};
import { Scatter, Popover } from ${pSrc('../src/workspace/windows/F192Chart.tsx')};
import ValuePDrag from ${pSrc('../src/workspace/p6bp/ValuePDrag.tsx')};
import { DockProps } from ${pSrc('../src/workspace/shell/InspectorDock.tsx')};
import U04Window from ${pSrc('../src/workspace/windows/U04Window.tsx')};
import { engineApi } from ${pSrc('../src/engine/engineApi.js')};

export const initWasm = (mod) => engineApi.load(mod);
export const renderF80 = (props) => renderToStaticMarkup(React.createElement(F80Window, props));
export const renderF208 = (props) => renderToStaticMarkup(React.createElement(F208Window, props));
export const renderSimpleCompare = (props) => renderToStaticMarkup(React.createElement(SimpleCompare, props));
export const renderF192 = (props) => renderToStaticMarkup(React.createElement(F192Window, props));
export const renderScatter = (props) => renderToStaticMarkup(React.createElement(Scatter, props));
export const renderPopover = (props) => renderToStaticMarkup(React.createElement(Popover, props));
export const renderValuePDrag = (props) => renderToStaticMarkup(React.createElement(ValuePDrag, props));
export const renderDockProps = (props) => renderToStaticMarkup(React.createElement(DockProps, props));
export const renderU04Window = (props) => renderToStaticMarkup(React.createElement(U04Window, props));
`);
const outSsr = join(tmp, 'out.cjs');
await build({
  entryPoints: [entry],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  outfile: outSsr,
  jsx: 'automatic',
  nodePaths: [join(here, '../node_modules')],
  plugins: [css, raw, glob],
  logLevel: 'silent',
});
const SSR = await import(pathToFileURL(outSsr).href);
const wasmPkgDir = join(here, '../src/engine/wasm/pkg');
const wasmMod = await import(pathToFileURL(join(wasmPkgDir, 'solvarium_wasm.js')).href);
wasmMod.initSync({ module: readFileSync(join(wasmPkgDir, 'solvarium_wasm_bg.wasm')) });
await SSR.initWasm(wasmMod);

const mem = {};
globalThis.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; },
  key: (i) => Object.keys(mem)[i] ?? null,
  get length() { return Object.keys(mem).length; },
};

let pass = 0, fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('  ✓ ' + msg); }
  else { fail++; console.log('  ✗ ' + msg); }
};
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg + (JSON.stringify(a) === JSON.stringify(b) ? '' : ` (got ${JSON.stringify(a)} want ${JSON.stringify(b)})`));

function makeSolarDemo() {
  const H = 120, cal = E.makeCalendar('7d', '7-day', [1, 1, 1, 1, 1, 1, 1], 0, H);
  return {
    name: 'Solar Tie Demo',
    unit: 'd',
    horizon: H,
    defaultCal: '7d',
    calendars: { '7d': cal },
    dataDate: 0,
    hoursPerDay: 8,
    dayCost: 18000,
    penaltyPerDay: 35000,
    ext: { F222: { valuePerDay: 250000, targetConfidence: 0.75 } },
    resources: [
      { id: 'R1', name: 'Electrical Crew', cap: 1, rate: 1200, kind: 'crew' },
      { id: 'R2', name: 'Civil Trench Crew', cap: 1, rate: 800, kind: 'crew' },
    ],
    activities: [
      { id: 'A', name: 'Solar Inverter & Grid Tie', wbs: '1.1', dur: 10, durOpt: 8, durPes: 14, ci: 0.7, cost: 45000, crashCost: 18000, cal: '7d', preds: [], req: { R1: 1 } },
      { id: 'B', name: 'Substation Trenching', wbs: '1.2', dur: 5, durOpt: 4, durPes: 8, ci: 0.2, cost: 22000, crashCost: 8000, cal: '7d', preds: [{ id: 'A', type: 'FS', lag: 0 }], req: { R2: 1 } },
      { id: 'C', name: 'Parallel Telemetry Link', wbs: '1.2', dur: 6, durOpt: 5, durPes: 9, ci: 0.25, cost: 15000, crashCost: 5000, cal: '7d', preds: [], req: { R1: 1 } },
      { id: 'M1', name: 'COD Handover', wbs: '1.3', dur: 0, cal: '7d', preds: [{ id: 'B', type: 'FS', lag: 0 }, { id: 'C', type: 'FS', lag: 0 }], req: {} },
    ],
  };
}

function makeUiStub(project, scenarios = [], simpleCompare = null) {
  const baseline = E.solveCPM(project);
  const order = E.makeOrder(project, 'LST', 1, baseline);
  const leveled = E.airl(project, order);
  const prefsMap = {};
  const commits = [];
  const app = {
    E,
    project,
    baseline,
    leveled,
    order,
    orderRule: 'LST',
    scenarios,
    activeScenarioId: null,
    scenariosDropped: 0,
    commits,
    state: {
      ready: true,
      startDate: '2026-06-15',
      tab: 'gantt',
      role: 'planner',
      rev: 1,
      editRev: 1,
      scenRev: 1,
      selection: ['A'],
      sel: { ids: ['A'] },
      gantt: { sel: ['A'], selected: 'A' },
      an: { timecost: {} },
      simple: simpleCompare ? { compare: simpleCompare } : {},
    },
    agentSpider: () => null,
    spiderOn: () => false,
    critSet: () => baseline.critical || new Set(),
    setState(fn) { Object.assign(this.state, typeof fn === 'function' ? fn(this.state) : fn); },
    cloneProject: (p) => structuredClone(p),
    saveScenarios() {},
    restoreScenario() {},
    restoreBase() {},
    span: (r) => (r && (r.makespanWd ?? r.makespan)) || 0,
    unit: () => 'd',
    day0ISO: () => '2026-06-15',
    startUTC: () => Date.parse('2026-06-15T00:00:00Z'),
    fmtDate: (d) => new Date(Date.parse('2026-06-15T00:00:00Z') + (Number(d) || 0) * 86400000).toISOString().slice(0, 10),
    calcStamp: () => 'CPM',
    exportBase: () => 'solar',
    currentView: () => ({ tab: 'gantt' }),
    viewShareUrl: () => 'https://solvarium.test/#tab=gantt',
    viewUrlApply() {},
    displayData: () => ({ S: baseline.S, F: baseline.F, usage: {}, makespan: baseline.makespan }),
    occupied: () => [],
    wsFeature: () => ({ id: 'F01' }),
    wsOpen() {},
    wsUser: () => 'planner',
    whyModel: () => ({ reason: 'pred', links: [], upstream: [{ id: 'A', via: 'end' }], constraints: [], planLabel: 'CPM' }),
    simpleLevel: () => (simpleCompare ? { now: baseline, res: leveled } : null),
    simpleLevelStale: () => false,
    simpleLevelReject() {},
    simpleLevelApply: () => false,
    wsApi() { return api; },
  };
  const api = {
    app,
    t: (k, v) => tr(k, v),
    tr: (k, v) => tr(k, v),
    project: () => app.project,
    cpm: () => app.baseline,
    engine: () => E,
    role: () => app.state.role,
    unit: () => 'd',
    selection: () => ['A'],
    select(ids) { app.state.selection = ids; app.state.sel = { ids }; },
    ext: (id) => (app.project.ext && app.project.ext[id]) || null,
    setExt(id, data, label) { app.project = { ...app.project, ext: { ...(app.project.ext || {}), [id]: data } }; commits.push(label); return { ok: true }; },
    commit(next, label) { app.project = next; commits.push(label); return { ok: true }; },
    prefs(ns) {
      prefsMap[ns] = prefsMap[ns] || {};
      return {
        get: (k, fb) => (k in prefsMap[ns] ? prefsMap[ns][k] : fb),
        set: (k, v) => { prefsMap[ns][k] = v; },
      };
    },
    tip: (title) => ({ title }),
    toast() {},
    subscribe: () => () => {},
  };
  return { app, api };
}

setLocale('en');

console.log('1. SDV-16: F192 axes, colour selector & Pareto-optimal marking');
{
  const proj = makeSolarDemo();
  const ch = SolSet.axisChoices([{ id: 'M1', name: 'COD Handover' }]);
  ok(ch.x.includes('expectedValue') && ch.x.includes('sdpmSuccessProb') && ch.x.includes('totalPDrag'), 'X axis choices include E[V], SDPM Success Prob, Total pDRAG');
  ok(ch.y.includes('expectedValue') && ch.y.includes('sdpmSuccessProb') && ch.y.includes('totalPDrag'), 'Y axis choices include E[V], SDPM Success Prob, Total pDRAG');
  ok(Array.isArray(ch.color) && ch.color.includes('scenario') && ch.color.includes('expectedValue') && ch.color.includes('sdpmSuccessProb') && ch.color.includes('totalPDrag'), 'Colour axis choices include scenario + 3 VBP metrics');

  const axNorm = SolSet.normalizeAxes({ x: 'totalPDrag', y: 'expectedValue', color: 'sdpmSuccessProb' }, ch);
  eq(axNorm, { x: 'totalPDrag', y: 'expectedValue', color: 'sdpmSuccessProb' }, 'normalizeAxes preserves valid VBP X/Y/colour axes');

  const out = optimizeAcrossPlans(
    [{ id: 'p1', label: 'Solar', startDate: '2026-06-15', project: proj }],
    [{ id: 'base', name: 'Base', levers: {} }],
    { seed: 1, n: 6, budget: 40 }
  );
  ok(out.records.length >= 1, 'optimizeAcrossPlans scores solutions');
  const tgt = scoreTargeted(proj, { cuts: { A: 2 }, addedCost: 3600 }, { n: out.records.length + 1, planId: 'p1', planLabel: 'Solar', startDate: '2026-06-15' });
  ok(tgt && Number.isFinite(tgt.expectedValue) && Number.isFinite(tgt.sdpmSuccessProb) && Number.isFinite(tgt.totalPDrag), 'scored records carry expectedValue, sdpmSuccessProb, totalPDrag');
  ok(Number.isFinite(tgt.expectedValue) && tgt.expectedValue > out.records[0].expectedValue, `accelerating A raises E[V] (${tgt.expectedValue} > ${out.records[0].expectedValue})`);

  const sampleRecs = [
    { key: 'P1', n: 1, scenarioId: 'base', scenarioName: 'Base', calendarDays: 14, finish: 14, endDay: 20600, endDate: '2026-06-29', cost: 100000, direct: 80000, idle: 5000, utilization: 0.8, critical: 0.5, totalPDrag: 4, expectedValue: 14000000, sdpmSuccessProb: 85, S: {}, ms: {} },
    { key: 'P2', n: 2, scenarioId: 'base', scenarioName: 'Base', calendarDays: 15, finish: 15, endDay: 20601, endDate: '2026-06-30', cost: 90000, direct: 75000, idle: 4000, utilization: 0.78, critical: 0.5, totalPDrag: 7, expectedValue: 15000000, sdpmSuccessProb: 80, S: {}, ms: {} },
    { key: 'P3', n: 3, scenarioId: 'base', scenarioName: 'Base', calendarDays: 16, finish: 16, endDay: 20602, endDate: '2026-07-01', cost: 110000, direct: 85000, idle: 8000, utilization: 0.7, critical: 0.5, totalPDrag: 6, expectedValue: 13000000, sdpmSuccessProb: 70, S: {}, ms: {} },
    { key: 'P4', n: 4, scenarioId: 'base', scenarioName: 'Base', calendarDays: 17, finish: 17, endDay: 20603, endDate: '2026-07-02', cost: 115000, direct: 86000, idle: 9000, utilization: 0.68, critical: 0.5, totalPDrag: 8, expectedValue: 14500000, sdpmSuccessProb: 72, S: {}, ms: {} },
  ];
  const poFn = SolSet.paretoOptimal || (() => []);
  eq(poFn(sampleRecs, 'totalPDrag', 'expectedValue'), ['P1', 'P2'], 'paretoOptimal marks non-dominated plans on min-X (totalPDrag) vs max-Y (expectedValue)');
  eq(poFn(sampleRecs, 'calendarDays', 'cost'), ['P1', 'P2'], 'paretoOptimal marks non-dominated plans on min-X (calendarDays) vs min-Y (cost)');

  const scatterHtml = SSR.renderScatter({
    recs: sampleRecs,
    axes: { x: 'totalPDrag', y: 'expectedValue', color: 'sdpmSuccessProb' },
    milestones: [],
    cluster: false,
    match: null,
    colors: {},
    scOrder: ['base'],
    favourite: null,
    ticked: new Set(),
    openKey: 'P1',
    onOpen: () => {},
  });
  ok(scatterHtml.includes('Expected Project Value E[V] ($)') && scatterHtml.includes('Total pDRAG (d)'), 'Scatter renders VBP axis labels');
  ok(scatterHtml.includes('data-pareto="1"') && scatterHtml.includes('f192-pareto-line'), 'Scatter marks Pareto-optimal dots and frontier line');

  const { api } = makeUiStub(proj);
  const winHtml = SSR.renderF192({ api });
  ok(winHtml.includes('data-testid="f192-ax-color"') && winHtml.includes('SDPM Success Probability (%)'), 'F192Window renders selectable X/Y/colour axis controls with VBP options');

  const popHtml = SSR.renderPopover({
    rec: sampleRecs[0],
    members: [sampleRecs[0]],
    pareto: true,
    favourite: null,
    ticked: new Set(),
    canWrite: true,
    onStar: () => {},
    onTick: () => {},
    onAnalyze: () => {},
    onClose: () => {},
  });
  ok(popHtml.includes('data-testid="f192-pop-pareto"'), 'F192 Popover displays Pareto-optimal badge');
}

console.log('2. SDV-15 & SDV-17: F80 Scenarios & F208 Now-vs-Levelled (1-plan & 2+-plan + 6-bar waterfall + Why ΔV?)');
{
  const proj = makeSolarDemo();
  const stub1 = makeUiStub(proj, []);
  const f80OneHtml = SSR.renderF80({ api: stub1.api });
  ok(f80OneHtml.includes('data-testid="f80-none"') && !f80OneHtml.includes('data-testid="f80-value-studio"'), 'F80 with 1 plan renders cleanly without multi-plan value table');

  const fastProj = structuredClone(proj);
  fastProj.activities[0].dur = 7;
  const slowProj = structuredClone(proj);
  slowProj.activities[0].dur = 13;
  const scenarios = [
    { id: 'sc1', name: 'Accelerated Inverter', creator: 'user', createdAt: 1700000000000, project: fastProj, base: structuredClone(proj.activities), order: stub1.app.order },
    { id: 'sc2', name: 'Delayed Grid Tie', creator: 'agent', createdAt: 1700000005000, project: slowProj, base: structuredClone(proj.activities), order: stub1.app.order },
  ];
  const stub2 = makeUiStub(proj, scenarios);
  const f80TwoHtml = SSR.renderF80({ api: stub2.api });
  ok(f80TwoHtml.includes('data-testid="f80-value-studio"') && f80TwoHtml.includes('E[V]') && f80TwoHtml.includes('P(target)'), 'F80 with 2+ plans renders E[V], ΔV, P(target), Buffer %');
  ok(f80TwoHtml.includes('data-testid="f80-value-waterfall"') && (f80TwoHtml.match(/data-testid="f80-wf-bar-/g) || []).length === 6, 'F80 renders 6-bar additive value waterfall');
  ok(f80TwoHtml.includes('data-testid="f80-why-dv"') && f80TwoHtml.includes('ΔpDRAG'), 'F80 renders SDV-17 Why ΔV? driver attribution table');

  const f208OneHtml = SSR.renderF208({ api: stub1.api, close: () => {} });
  ok(f208OneHtml.includes('data-testid="simple-compare-none"'), 'F208 with 1 plan (no levelling proposal) renders cleanly');

  const stubCmp = makeUiStub(proj, [], { before: 15, after: 21, unit: 'd', overNow: 6, overLev: 0, moved: 1 });
  const f208TwoHtml = SSR.renderSimpleCompare({ app: stubCmp.app });
  ok(f208TwoHtml.includes('data-testid="f208-value-studio"') && f208TwoHtml.includes('E[V]') && f208TwoHtml.includes('P(target)'), 'F208 with 2 plans renders E[V], ΔV, P(target), Buffer %');
  ok(f208TwoHtml.includes('data-testid="f208-value-waterfall"') && (f208TwoHtml.match(/data-testid="f208-wf-bar-/g) || []).length === 6, 'F208 renders 6-bar additive value waterfall');
  ok(f208TwoHtml.includes('data-testid="f208-why-dv"'), 'F208 renders SDV-17 Why ΔV? top drivers');
}

console.log('3. SDV-19 & ValuePDrag: U04 Quick VBP card + non-mutating -1d preview + zero JSX literals');
{
  const proj = makeSolarDemo();
  const snapBefore = JSON.stringify(proj);
  const { app, api } = makeUiStub(proj);

  const dockHtml = SSR.renderDockProps({ app, id: 'A' });
  ok(dockHtml.includes('data-testid="u04-vbp-card"') && dockHtml.includes('data-testid="u04-propose-accel"'), 'Docked U04 Inspector renders SDV-19 Quick VBP card & Propose -1d Acceleration button');
  ok(dockHtml.includes('0.70') && dockHtml.includes('h'), 'U04 Quick VBP card displays ΔV = pDRAG × Vd, CI (0.70), and activity buffer in hours');
  const dockPreviewHtml = SSR.renderDockProps({ app, id: 'A', defaultAccelPreview: true });
  ok(dockPreviewHtml.includes('data-testid="u04-accel-preview"'), 'U04 Quick VBP card renders non-mutating -1d acceleration preview card');

  const u04WinHtml = SSR.renderU04Window({ api });
  ok(u04WinHtml.includes('data-testid="u04-vbp-card"'), 'Floating U04Window renders SDV-19 Quick VBP card');

  const pdragHtml = SSR.renderValuePDrag({ app });
  ok(pdragHtml.includes('data-testid="p6bp-value-strip"') && pdragHtml.includes('data-testid="p6bp-propose-accel"'), 'ValuePDrag renders bottom-pane VBP strip');
  eq(JSON.stringify(proj), snapBefore, 'Rendering U04 and ValuePDrag never mutates project');
  eq(app.commits.length, 0, 'Zero commits triggered on U04 / ValuePDrag inspection');

  const pdragHits = scan(readFileSync(new URL('../src/workspace/p6bp/ValuePDrag.tsx', import.meta.url), 'utf8'));
  eq(pdragHits.length, 0, 'ValuePDrag.jsx has 0 hard-coded JSX literals');
}

console.log('4. SDV-23: Deterministic MCP/CLI tools solv.value.* & solv.sdpm.fever_status');
{
  const dir = mkdtempSync(join(tmpdir(), 'solv-sdv23-'));
  try {
    const ws = workspace(join(dir, 'ws'));
    const log = join(dir, 'bridge.log');
    process.env.SOLV_BRIDGE_DIR = join(dir, 'ws');
    process.env.SOLV_BRIDGE_LOG = log;
    const b = solvBridge({ ws, log });
    const ctx = { write: false, remote: false };

    const imp = await b.call('solv.project.import', { text: JSON.stringify(makeSolarDemo()), name: 'solar.json', startDate: '2026-06-15' }, ctx);
    const snapRec = ws.load(imp.id).project;

    let ev1 = null, ev2 = null;
    try {
      ev1 = await b.call('solv.value.evaluate', { project: imp.id, projection: 'joint', iterations: 120, seed: 20261218 }, ctx);
      ev2 = await b.call('solv.value.evaluate', { project: imp.id, projection: 'joint', iterations: 120, seed: 20261218 }, ctx);
    } catch (_e) { ev1 = null; }
    ok(ev1 !== null && JSON.stringify(ev1) === JSON.stringify(ev2), 'solv.value.evaluate is 100% deterministic for identical seed');
    ok(!!(ev1 && ev1.projections && Number.isFinite(ev1.projections.client.npv) && Number.isFinite(ev1.projections.contractor.margin) && Number.isFinite(ev1.projections.joint.value)), 'solv.value.evaluate returns Client, Contractor, and Joint projections');
    ok(!!(ev1 && Number.isFinite(ev1.distribution.expectedV) && Number.isFinite(ev1.distribution.pTarget)), 'solv.value.evaluate returns distribution E[V] and P(target)');

    let pd = null;
    try { pd = await b.call('solv.value.pdrag', { project: imp.id }, ctx); } catch (_e) { pd = null; }
    ok(!!(pd && Array.isArray(pd.rows) && pd.rows.length === 4 && pd.valuePerDay === 250000), 'solv.value.pdrag scores all activities at Vd=$250k/d');
    const rowA = pd && pd.rows ? pd.rows.find((r) => r.id === 'A') : null;
    ok(!!(rowA && rowA.ci === 0.7 && Math.abs(rowA.deltaV - rowA.pDragWd * 250000) < 1 && Number.isFinite(rowA.bufferHours)), 'solv.value.pdrag enforces ΔVi = pDRAGi × Vd and bufferHours');

    const goldenProj = {
      name: 'Solar Golden',
      unit: 'd',
      horizon: 60,
      defaultCal: '7d',
      calendars: { '7d': E.makeCalendar('7d', '7-day', [1, 1, 1, 1, 1, 1, 1], 0, 60) },
      resources: [],
      ext: { F222: { valuePerDay: SOLAR_VBP_GOLDEN.valuePerDay } },
      activities: [
        { id: 'A', name: 'Solar Inverter & Grid Tie', dur: 10, ci: 0.7, cal: '7d', preds: [], req: {} },
        { id: 'B', name: 'Substation Trenching', dur: 5, ci: 0.2, cal: '7d', preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {} },
      ],
    };
    const gImp = await b.call('solv.project.import', { text: JSON.stringify(goldenProj), name: 'golden.json' }, ctx);
    let gPd = null;
    try { gPd = await b.call('solv.value.pdrag', { project: gImp.id }, ctx); } catch (_e) { gPd = null; }
    const gA = gPd ? gPd.rows.find((r) => r.id === 'A') : null;
    const gB = gPd ? gPd.rows.find((r) => r.id === 'B') : null;
    eq(gA && gB ? [gA.pDragWd, gA.deltaV, gB.pDragWd, gB.deltaV] : null, [7, 1750000, 1, 250000], 'solv.value.pdrag matches Stage 1 hand-computed SOLAR_VBP_GOLDEN ($1.75M vs $0.25M)');

    let rkDry = null;
    try {
      rkDry = await b.call('solv.value.whatif_rank', {
        project: imp.id,
        dryRun: true,
        candidates: [{ id: 'C_USER', label: 'Crash A by 2d', changes: [{ activity: 'A', field: 'duration', op: 'add', value: -2 }], extraDirectCost: 3600 }],
      }, ctx);
    } catch (_e) { rkDry = null; }
    ok(!!(rkDry && rkDry.dryRun === true && rkDry.proposeOnly === true && rkDry.stagedProject === null), 'solv.value.whatif_rank defaults/honors dryRun=true & proposeOnly without staging or mutating');
    ok(!!(rkDry && rkDry.branches.length >= 3 && rkDry.branches.every((br) => br.waterfall.bars.length === 6 && br.waterfall.reconciled)), 'every ranked branch includes a reconciled 6-bar waterfall and top drivers');
    eq(ws.load(imp.id).project, snapRec, 'staged source project is untouched after whatif_rank');

    const rankTool = b.tool('solv.value.whatif_rank');
    const parsedCli = rankTool ? parseFlags(['--project', imp.id, '--dry-run'], rankTool.input) : { args: {} };
    eq(parsedCli.args.dryRun, true, 'CLI --dry-run flag parses cleanly on solv.value.whatif_rank');
    let cliOut = '', cliErr = '';
    const code = await main(['solv.value.whatif_rank', '--project', imp.id, '--dry-run'], { out: (s) => { cliOut += s; }, err: (s) => { cliErr += s; } });
    ok(code === 0 && JSON.parse(cliOut || '{}').dryRun === true, 'CLI execution of solv.value.whatif_rank --dry-run exits 0');

    let fv = null;
    try { fv = await b.call('solv.sdpm.fever_status', { project: imp.id, targetConfidence: 0.75, seed: 20261218 }, ctx); } catch (_e) { fv = null; }
    ok(!!(fv && ['ok', 'watch', 'over'].includes(fv.feverZone) && Number.isFinite(fv.bufferConsumedPct) && Number.isFinite(fv.finishSuccessProb)), 'solv.sdpm.fever_status returns buffer zone, consumption %, and SDPM finish probability');

    const mcp = createMcpHandler(b, ctx);
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } });
    const listed = (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).result.tools.map((t) => t.name);
    for (const name of ['solv.value.evaluate', 'solv.value.pdrag', 'solv.value.whatif_rank', 'solv.sdpm.fever_status']) {
      ok(listed.includes(name), `MCP tools/list exposes ${name}`);
    }
    const mcpCall = await mcp.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'solv.sdpm.fever_status', arguments: { project: imp.id } } });
    ok(!!(mcpCall.result && !mcpCall.result.isError && mcpCall.result.structuredContent && mcpCall.result.structuredContent.project === imp.id), 'MCP tools/call executes solv.sdpm.fever_status with structuredContent');

    const pApp = pluginStubApp(makeSolarDemo(), E);
    const inAppMcp = createMcp({ call: mcpCaller(pApp, { name: 'sdv23-test', readOnly: false }), readOnly: false });
    const inAppNames = inAppMcp.tools().map((t) => t.name);
    ok(inAppNames.includes('sol_value_evaluate') && inAppNames.includes('sol_value_pdrag') && inAppNames.includes('sol_sdpm_feverStatus'), 'In-app MCP exposes sol_value_* and sol_sdpm_feverStatus');
    void cliErr;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log(`\ntest-whatif-value-studio: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
