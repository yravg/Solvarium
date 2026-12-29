import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_JS = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm.js');
const PKG_WASM = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm_bg.wasm');

if (!fs.existsSync(PKG_JS) || !fs.existsSync(PKG_WASM)) {
  console.error('FAIL  WASM package missing — run `node app/scripts/build-engine-wasm.mjs` first.');
  process.exit(1);
}

const wasmMod = await import(pathToFileURL(PKG_JS).href);
wasmMod.initSync({ module: fs.readFileSync(PKG_WASM) });

const { engineApi } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engineApi.js')).href);
await engineApi.load(wasmMod);
assert.equal(engineApi.enabled(), true, 'Rust/WASM engine must be enabled');

import { runSlvSuite } from '../src/analysis/benchmark/slvBenchSuites.ts';
import { mobilisation, buildObjective } from '../src/analysis/optimize/objective.ts';
import { compositeOf, groupCards, maturity } from '../src/analysis/quality/scorecard.ts';
import { shiftHours, checkMain, vesselPool, fuelPlan } from '../src/analysis/xlg/hlvSimops.ts';
import { earnedVsPlanned, rateAlarm, weeklyReport } from '../src/analysis/xlg/rateForecast.ts';
import { liftRegister, liftKpis } from '../src/analysis/xlg/hlvLifts.ts';
import { layLog, closeOut, dayRate } from '../src/analysis/xlg/plvLayLog.ts';
import { downtimeSummary } from '../src/analysis/xlg/fieldDowntime.ts';
import { pobCapacity, pobForecast, certChecks } from '../src/analysis/xlg/fieldPob.ts';
import { pDates, ldExposure, eotTracker } from '../src/analysis/xlg/cdRisk.ts';
import { checkGroups, solveAdjacency } from '../src/analysis/alice/adjacency.ts';
import { makeCalendar } from '../src/engine/engine.js';
import {
  wasmObjectiveMobilisation,
  wasmScorecardGroupCards,
  wasmHlvVesselPool,
  wasmXlgEarnedVsPlanned,
  wasmHlvLiftRegister,
  wasmPlvCloseOut,
  wasmFieldDowntimeSummary,
  wasmFieldPobCapacity,
  wasmCdRiskPdates,
  wasmAliceSpanningForest,
} from '../src/engine/analysisWasmBridge.ts';

function withJs(fn) {
  const prev = engineApi.flag;
  engineApi.flag = false;
  try { return fn(); } finally { engineApi.flag = prev; }
}

function bench(fn, warmup = 3, runs = 7) {
  for (let i = 0; i < warmup; i++) fn();
  const times = [];
  let out;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    out = fn();
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  return { ms: times[Math.floor(times.length / 2)], out };
}

function makeLcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let passed = 0;
const summary = [];

function checkCase(name, wasmFn, jsFn, verifyFn) {
  const w = bench(wasmFn);
  const j = bench(jsFn);
  verifyFn(w.out, j.out);
  const speedup = j.ms / Math.max(w.ms, 0.0001);
  assert.ok(speedup >= 1.0, `${name}: expected Rust/WASM >= 1.0x vs JS, got ${speedup.toFixed(2)}x (WASM ${w.ms.toFixed(3)} ms vs JS ${j.ms.toFixed(3)} ms)`);
  console.log(`PASS  ${name.padEnd(44)} WASM=${w.ms.toFixed(3)}ms  JS=${j.ms.toFixed(3)}ms  speedup=${speedup.toFixed(2)}x`);
  summary.push({ name, wasmMs: +w.ms.toFixed(3), jsMs: +j.ms.toFixed(3), speedup: +speedup.toFixed(2) });
  passed++;
}

const rng = makeLcg(11001);
const baseDay = Date.UTC(2025, 0, 1);
const iso = (d) => new Date(baseDay + d * 86400000).toISOString().slice(0, 10);

// 1. Objective Mobilisation & Rank Metrics
{
  const stride = 2000;
  const nRes = 100;
  const flat = new Float64Array(nRes * stride);
  const usage = {};
  const resources = [];
  for (let r = 0; r < nRes; r++) {
    const id = `R${r}`;
    resources.push({ id, cap: 4, rate: 100 });
    const arr = new Array(stride);
    for (let t = 0; t < stride; t++) {
      const v = rng() > 0.35 ? 1 + (t % 3) : 0;
      arr[t] = v;
      flat[r * stride + t] = v;
    }
    usage[id] = arr;
  }
  const proj = { resources, activities: [{ id: 'A1', wbs: 'W1', dur: 10 }, { id: 'A2', wbs: 'W1', dur: 5 }] };
  const res = { ok: true, makespan: stride - 1, usage, S: { A1: 0, A2: 12 }, F: { A1: 10, A2: 20 } };
  const wMob = mobilisation(proj, res, 4);
  const jMob = withJs(() => mobilisation(proj, res, 4));
  assert.deepEqual(wMob, jMob, 'mobilisation exact parity');
  const obj = buildObjective({ mobil: 1, mobilGap: 4, milestones: [{ id: 'A2', target: 15, early: -1, late: 5 }] });
  assert.deepEqual(obj.terms(proj, res), withJs(() => obj.terms(proj, res)), 'buildObjective terms exact parity');
  checkCase(
    '1. Objective Mobilisation (100 res × 2k d)',
    () => wasmObjectiveMobilisation(flat, stride, nRes, 4),
    () => withJs(() => mobilisation(proj, res, 4)),
    (w, j) => assert.equal(w[0], j.events),
  );
}

// 2. Scorecard Composite & Category Grouping
{
  const cats = ['Logic', 'Resources & cost', 'Constraints', 'Float', 'Duration', 'Calendars', 'Critical path', 'Baseline', 'Progress'];
  const rMap = ['pass', 'warn', 'fail', 'n/c'];
  const n = 12000;
  const cards = [];
  const catIds = new Uint32Array(n);
  const results = new Uint8Array(n);
  const weights = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const ci = i % cats.length;
    const rc = Math.floor(rng() * 4);
    const wt = 1 + (i % 5);
    catIds[i] = ci; results[i] = rc; weights[i] = wt;
    cards.push({ cat: cats[ci], no: `M${i}`, lbl: `M${i}`, value: '90%', result: rMap[rc], sub: 'f', ids: [], weight: wt });
  }
  const dcmaRows = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 14].map((no, i) => ({ no, result: rMap[i % 3] }));
  assert.equal(compositeOf(dcmaRows, {}), withJs(() => compositeOf(dcmaRows, {})), 'compositeOf parity');
  assert.deepEqual(maturity(85), withJs(() => maturity(85)), 'maturity parity');
  assert.deepEqual(groupCards(cards.slice(0, 200)), withJs(() => groupCards(cards.slice(0, 200))), 'groupCards parity');
  checkCase(
    '2. Scorecard Group Cards (12k cards)',
    () => wasmScorecardGroupCards(catIds, results, weights, cats.length),
    () => withJs(() => groupCards(cards)),
    (w, j) => assert.equal(w[1], j[0].pass),
  );
}

// 3. HLV SIMOPS (Shift Hours, Check Main, Vessel Pool, Fuel Plan)
{
  const shifts = Array.from({ length: 20 }, (_, i) => ({ id: `S${i}`, start: i * 720, aH: 6, bH: 6, lars: 0.5, bottom: 2, recover: 0.5 }));
  const matrix = { depths: [10, 20], legs: Array.from({ length: 10 }, (_, i) => ({ leg: `L${i}`, cells: [`S${i}`, `S${i + 1}`] })) };
  const tasks = Array.from({ length: 50 }, (_, i) => ({ id: `T${i}`, cls: i % 2 === 0 ? 'Main' : 'Sub', start: i * 300, h: 2 }));
  const legs = Array.from({ length: 30 }, (_, i) => ({ mode: i % 2 === 0 ? 'transit' : 'dp', start: i * 720, hours: 12 }));
  assert.deepEqual(shiftHours({ matrix, shifts, cutsPerDive: 5 }), withJs(() => shiftHours({ matrix, shifts, cutsPerDive: 5 })), 'shiftHours parity');
  assert.deepEqual(checkMain({ tasks, shifts }), withJs(() => checkMain({ tasks, shifts })), 'checkMain parity');
  assert.deepEqual(fuelPlan({ capacity: 1000, rob: 350, rates: { transit: 24, dp: 18 }, legs }), withJs(() => fuelPlan({ capacity: 1000, rob: 350, rates: { transit: 24, dp: 18 }, legs })), 'fuelPlan parity');
  const nb = 2000;
  const bookings = [];
  const vIds = new Uint32Array(nb);
  const pIds = new Uint32Array(nb);
  const starts = new Float64Array(nb);
  const ends = new Float64Array(nb);
  for (let i = 0; i < nb; i++) {
    const v = i % 16;
    const p = i % 8;
    const s = Math.floor(rng() * 500);
    const e = s + 5 + Math.floor(rng() * 30);
    vIds[i] = v; pIds[i] = p; starts[i] = s; ends[i] = e;
    bookings.push({ vessel: `V${v}`, project: `P${p}`, start: s, end: e });
  }
  assert.deepEqual(vesselPool(bookings.slice(0, 120)), withJs(() => vesselPool(bookings.slice(0, 120))), 'vesselPool parity');
  checkCase(
    '3. HLV SIMOPS Vessel Pool (2k bookings)',
    () => wasmHlvVesselPool(vIds, pIds, starts, ends, 16),
    () => withJs(() => vesselPool(bookings)),
    (w, j) => assert.equal(w[0], j.clashes.length),
  );
}

// 4. XLG Rate Forecast, Alarm & Weekly Report
{
  const n = 4000;
  const days = [];
  const offsets = new Float64Array(n);
  const qtys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const q = 20 + Math.floor(rng() * 60);
    offsets[i] = i; qtys[i] = q;
    days.push({ date: iso(i), dpr: `D${i}`, qty: q, prodMin: 600 + (i % 300), flag: '' });
  }
  const epW = earnedVsPlanned(days.slice(0, 100), { planRate: 50, planStart: '2025-01-01', total: 5000 });
  const epJ = withJs(() => earnedVsPlanned(days.slice(0, 100), { planRate: 50, planStart: '2025-01-01', total: 5000 }));
  assert.deepEqual(epW, epJ, 'earnedVsPlanned parity');
  assert.deepEqual(rateAlarm(epW.rows, 42), withJs(() => rateAlarm(epW.rows, 42)), 'rateAlarm parity');
  assert.deepEqual(weeklyReport(days.slice(0, 100), { from: '2025-01-10', to: '2025-02-20' }), withJs(() => weeklyReport(days.slice(0, 100), { from: '2025-01-10', to: '2025-02-20' })), 'weeklyReport parity');
  checkCase(
    '4. XLG Rate Forecast (4k days)',
    () => wasmXlgEarnedVsPlanned(offsets, qtys, 50, 200000),
    () => withJs(() => earnedVsPlanned(days, { planRate: 50, planStart: '2025-01-01', total: 200000 })),
    (w, j) => assert.equal(w[0], j.earned),
  );
}

// 5. HLV Lift Register & DPR KPIs
{
  const n = 8000;
  const lifts = [];
  const bars = {};
  const dry = new Float64Array(n), rig = new Float64Array(n), daf = new Float64Array(n), cont = new Float64Array(n), cap = new Float64Array(n);
  const sign = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    dry[i] = 200 + (i % 350); rig[i] = 30; daf[i] = 1.1; cont[i] = 0.05; cap[i] = 600; sign[i] = i % 3 === 0 ? 1 : 0;
    bars[`B${i}`] = { actualFinish: i % 2 === 0 ? i * 5 : null };
    lifts.push({ id: `L${i}`, dry: dry[i], rig: rig[i], daf: daf[i], cont: cont[i], cap: cap[i], coa: i % 5 ? 'C1' : null, status: 'Ready', bar: `B${i}`, signOff: sign[i] ? 'OK' : null });
  }
  const piles = Array.from({ length: 100 }, (_, i) => ({ pile: `P${i}`, pen: i % 3 ? 25 : 0, hours: 10 }));
  assert.deepEqual(liftRegister({ lifts: lifts.slice(0, 100), bars }), withJs(() => liftRegister({ lifts: lifts.slice(0, 100), bars })), 'liftRegister parity');
  assert.deepEqual(liftKpis({ lifts: lifts.slice(0, 100), bars, piles, from: 0, to: 400 }), withJs(() => liftKpis({ lifts: lifts.slice(0, 100), bars, piles, from: 0, to: 400 })), 'liftKpis parity');
  checkCase(
    '5. HLV Lift Register (8k lifts)',
    () => wasmHlvLiftRegister(dry, rig, daf, cont, cap, sign),
    () => withJs(() => liftRegister({ lifts, bars })),
    (w, j) => assert.equal(w[0], j.rows[0].hook),
  );
}

// 6. PLV Lay Log, Close-Out & Day Rate
{
  const nl = 16;
  const lines = Array.from({ length: nl }, (_, i) => ({ line: `PL${i}`, joints: 1000, jointLen: 12.2 }));
  const layHours = Object.fromEntries(lines.map((l) => [l.line, 240]));
  const ns = 6000;
  const shifts = [];
  const sLine = new Uint32Array(ns), sDay = new Int32Array(ns), sReps = new Uint32Array(ns);
  const sJts = new Float64Array(ns), sAnc = new Float64Array(ns);
  for (let i = 0; i < ns; i++) {
    const lid = i % nl;
    const d = Math.floor(i / (nl * 2));
    const j = 25 + (i % 30);
    const rc = i % 7 === 0 ? 2 : 0;
    sLine[i] = lid; sDay[i] = d; sJts[i] = j; sReps[i] = rc; sAnc[i] = i % 3;
    shifts.push({ line: `PL${lid}`, day: d, shift: i % 2, joints: j, repairs: rc ? ['J1', 'J2'] : [], anchors: i % 3 });
  }
  assert.deepEqual(layLog({ shifts: shifts.slice(0, 200), line: 'PL0', jointLen: 12.2, from: 1, to: 10 }), withJs(() => layLog({ shifts: shifts.slice(0, 200), line: 'PL0', jointLen: 12.2, from: 1, to: 10 })), 'layLog parity');
  assert.deepEqual(closeOut({ lines, shifts: shifts.slice(0, 400), layHours }), withJs(() => closeOut({ lines, shifts: shifts.slice(0, 400), layHours })), 'closeOut parity');
  const logs = [{ day: 2, code: 'O>PL>PL', h: 12, line: 'PL0' }];
  const cycles = [{ day: 2, min: 14 }, { day: 2, min: 18 }, { day: 2, min: 16 }];
  assert.deepEqual(dayRate({ shifts: shifts.slice(0, 200), line: 'PL0', day: 2, timeLog: logs, cycles }), withJs(() => dayRate({ shifts: shifts.slice(0, 200), line: 'PL0', day: 2, timeLog: logs, cycles })), 'dayRate parity');
  const lJ = Float64Array.from(lines.map((l) => l.joints));
  const lLen = Float64Array.from(lines.map((l) => l.jointLen));
  const lH = Float64Array.from(lines.map((l) => layHours[l.line]));
  checkCase(
    '6. PLV Close-Out (16 lines × 6k shifts)',
    () => wasmPlvCloseOut(lJ, lLen, lH, sLine, sDay, sJts, sReps, sAnc, 2.5),
    () => withJs(() => closeOut({ lines, shifts, layHours })),
    (w, j) => assert.equal(w[nl * 13 + 2], j.total.laid),
  );
}

// 7. Field Downtime Summary
{
  const n = 6000;
  const groups = ['Weather', 'Operator', 'Contractor', 'Equipment'];
  const wxs = ['agreed', 'not agreed', 'open'];
  const events = [];
  const vIds = new Uint32Array(n), dIds = new Int32Array(n), gCodes = new Uint8Array(n), wCodes = new Uint8Array(n), cFlags = new Uint8Array(n);
  const mins = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const v = i % 10, d = i % 120, g = i % 4, w = g === 0 ? (i % 3) + 1 : 0, c = i % 3 === 0 ? 1 : 0, m = 30 + (i % 180);
    vIds[i] = v; dIds[i] = d; gCodes[i] = g; wCodes[i] = w; cFlags[i] = c; mins[i] = m;
    events.push({ vessel: `V${v}`, date: iso(d), from: '00:00', to: '01:00', min: m, hours: Math.round(m / 60 * 100) / 100, reported: 'R', cause: 'C', group: groups[g], account: g < 2 ? 'Operator' : 'Contractor', critical: !!c, weather: g === 0 ? wxs[w - 1] : null, platform: 'P1', source: 'S', response: '', unlisted: false });
  }
  const cal = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`V${i}`, 2880]));
  const rep = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`V${i}`, 500]));
  assert.deepEqual(downtimeSummary(events.slice(0, 200), { calendar: cal, reported: rep }), withJs(() => downtimeSummary(events.slice(0, 200), { calendar: cal, reported: rep })), 'downtimeSummary parity');
  const vCal = new Float64Array(10).fill(2880);
  const vRep = new Float64Array(10).fill(500);
  checkCase(
    '7. Field Downtime Summary (6k events)',
    () => wasmFieldDowntimeSummary(vIds, dIds, mins, gCodes, wCodes, cFlags, vCal, vRep, 10),
    () => withJs(() => downtimeSummary(events, { calendar: cal, reported: rep })),
    (w, j) => assert.equal(w[2], j.campaigns[0].downH),
  );
}

// 8. Field POB Capacity, Forecast & Cert Checks
{
  const n = 8000;
  const gNames = ['Marine', 'Construction', 'Operator B', 'Surveyor D', 'Subcontract'];
  const rows = [];
  const vIds = new Uint32Array(n), gIds = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const v = i % 16, g = i % 5;
    vIds[i] = v; gIds[i] = g;
    rows.push({ id: `P${i % 7000}`, vessel: `V${v}`, group: gNames[g], bosiet: iso(i % 300), medical: iso((i + 40) % 300) });
  }
  const beds = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`V${i}`, 550]));
  const bedArr = new Float64Array(16).fill(550);
  const start = { V0: 100, V1: 120 };
  const moves = [
    { vessel: 'V0', date: '2025-02-05', in: 20, out: 5, by: 'b' },
    { vessel: 'V0', date: '2025-02-01', in: 10, out: 2, by: 'b' },
    { vessel: 'V1', date: '2025-02-03', in: 15, out: 10, by: 'b' },
  ];
  assert.deepEqual(pobCapacity(rows.slice(0, 200), beds), withJs(() => pobCapacity(rows.slice(0, 200), beds)), 'pobCapacity parity');
  assert.deepEqual(pobForecast(start, moves, beds), withJs(() => pobForecast(start, moves, beds)), 'pobForecast parity');
  assert.deepEqual(certChecks(rows.slice(0, 200), '2025-05-01', 30), withJs(() => certChecks(rows.slice(0, 200), '2025-05-01', 30)), 'certChecks parity');
  checkCase(
    '8. Field POB Capacity (8k rows)',
    () => wasmFieldPobCapacity(vIds, gIds, bedArr, 16, 5),
    () => withJs(() => pobCapacity(rows, beds)),
    (w, j) => assert.equal(w[0], j.pob),
  );
}

// 9. CD Risk P-Dates, LD Exposure & EoT Tracker
{
  const n = 25000;
  const samples = Array.from({ length: n }, () => 20100 + Math.floor(rng() * 180));
  const samplesF64 = Float64Array.from(samples);
  const pVals = Float64Array.from([50, 80, 90]);
  const ldRows = [
    { key: 'N1/CD1', required: '2025-04-01', forecast: '2025-04-10', p80: '2025-04-20' },
    { key: 'N1/CD2', required: '2025-05-01', forecast: '2025-04-28', p80: '2025-05-05' },
  ];
  const eot = { notifyDays: 7, noticeDays: 28, events: [{ id: 'E1', first: '2025-01-01', label: 'A', notified: '2025-01-10', noticed: '2025-01-20' }, { id: 'E2', first: '2025-01-01', label: 'B' }] };
  assert.deepEqual(pDates(samples.slice(0, 500), '2025-04-15', [50, 80, 90]), withJs(() => pDates(samples.slice(0, 500), '2025-04-15', [50, 80, 90])), 'pDates parity');
  assert.deepEqual(ldExposure(ldRows, { rate: 10000, cap: { pct: 10, of: 5000000 } }), withJs(() => ldExposure(ldRows, { rate: 10000, cap: { pct: 10, of: 5000000 } })), 'ldExposure parity');
  assert.deepEqual(eotTracker(eot, '2025-02-15'), withJs(() => eotTracker(eot, '2025-02-15')), 'eotTracker parity');
  checkCase(
    '9. CD Risk P-Dates (25k MC samples)',
    () => wasmCdRiskPdates(samplesF64, 20193, pVals),
    () => withJs(() => pDates(samples, '2025-04-15', [50, 80, 90])),
    (w, j) => assert.equal(w[0], j.n),
  );
}

// 10. ALICE Spatial Adjacency Check & Spanning Forest
{
  const n = 500;
  const elems = Array.from({ length: n }, (_, i) => `E${i}`);
  const links = [];
  const eu = [], ev = [];
  for (let i = 0; i < n - 1; i++) {
    links.push([`E${i}`, `E${i + 1}`]); eu.push(i); ev.push(i + 1);
    if (i + 5 < n && i % 2 === 0) { links.push([`E${i}`, `E${i + 5}`]); eu.push(i); ev.push(i + 5); }
  }
  const groups = [{ name: 'G1', elements: elems, starts: ['E0', 'E250'], links }];
  assert.deepEqual(checkGroups(groups), withJs(() => checkGroups(groups)), 'checkGroups parity');
  const smallProj = {
    horizon: 100, defaultCal: 'c', calendars: { c: makeCalendar({ id: 'c', week: [1, 1, 1, 1, 1, 1, 1], day0: 0, horizon: 100 }) },
    resources: [{ id: 'R1', cap: 2, rate: 10 }],
    activities: [
      { id: 'A1', wbs: 'E0', dur: 3, preds: [], req: { R1: 1 } },
      { id: 'A2', wbs: 'E1', dur: 4, preds: [], req: { R1: 1 } },
      { id: 'A3', wbs: 'E2', dur: 2, preds: [], req: { R1: 1 } },
    ],
  };
  const smallGroups = [{ name: 'G', elements: ['E0', 'E1', 'E2'], starts: ['E0'], links: [['E0', 'E1'], ['E1', 'E2'], ['E0', 'E2']] }];
  const wAdj = solveAdjacency(smallProj, smallGroups, { seed: 7, tries: 10 });
  const jAdj = withJs(() => solveAdjacency(smallProj, smallGroups, { seed: 7, tries: 10 }));
  assert.deepEqual(wAdj.parents, jAdj.parents, 'solveAdjacency parents exact parity');
  assert.equal(wAdj.finish, jAdj.finish, 'solveAdjacency finish exact parity');
  const stU32 = Uint32Array.from([0, 250]);
  const euU32 = Uint32Array.from(eu);
  const evU32 = Uint32Array.from(ev);
  checkCase(
    '10. ALICE Adjacency Random Forest (500 nodes)',
    () => wasmAliceSpanningForest(n, stU32, euU32, evU32, true, 42),
    () => {
      const adj = new Map();
      for (let i = 0; i < n; i++) adj.set(i, []);
      for (let k = 0; k < eu.length; k++) { adj.get(eu[k]).push(ev[k]); adj.get(ev[k]).push(eu[k]); }
      const done = new Set([0, 250]);
      const parent = new Int32Array(n).fill(-1);
      let a = 42 >>> 0;
      const rnd = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      for (;;) {
        const es = [];
        for (const u of done) for (const v of adj.get(u)) if (!done.has(v)) es.push([u, v]);
        if (!es.length) break;
        const [u, v] = es[Math.floor(rnd() * es.length)];
        done.add(v); parent[v] = u;
      }
      return parent;
    },
    (w, j) => { for (let i = 0; i < n; i++) assert.equal(w[i], j[i]); },
  );
}

// 11. F212 analysis-w11 suite end-to-end
const suiteRows = await runSlvSuite('analysis-w11', { warmup: 1, runs: 3 });
assert.equal(suiteRows.length, 10, 'F212 analysis-w11 must have 10 cases');
for (const r of suiteRows) {
  assert.equal(r.parityOk, true, `F212 ${r.id} parity failed: ${r.parityLabel}`);
  console.log(`PASS  F212 ${r.id.padEnd(24)} ${r.parityLabel} (WASM=${r.digest.wasmMs}ms, JS=${r.digest.jsMs}ms)`);
}
passed++;

console.log(`\nALL ${passed}/11 WAVE 11 PARITY & SPEED GATES PASSED`);
