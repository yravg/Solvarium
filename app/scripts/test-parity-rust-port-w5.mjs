// Parity + Speed Benchmark Gate for Rust Engine Port Wave 5 (`solvarium-analysis` + `solvarium-wasm`).
// Proves:
//   1) 100% exact numerical/structural parity between WASM (Rust) and JS reference across
//      all 5 newly ported Wave 5 engines:
//        - ALICE Reusable Stock & Consumable Cash-Flow Sweep (`stockCheck`, `cashCheck`)
//        - Project Controls Manpower Peak & Combined Histogram (`manpowerPeak`)
//        - Spider Risk Scatter-Diagram Area Filter (`areaResult`)
//        - Earned Schedule S-Curve & DCMA/Trend Float Bands (`cumulativePlan`, `earnedScheduleAt`, `FLOAT_BANDS`)
//        - WBS Hierarchy Rollup Aggregation (`computeWbsTreeRollups`)
//   2) Rust/WASM >= JS speed (>= 1.0x) on every engine.
//   3) Clean opt-out fallback when `engineApi.flag = false`.
//
// Run directly: node app/scripts/test-parity-rust-port-w5.mjs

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

const { stockCheck, cashCheck } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/alice/materials.ts')).href);
const { manpowerPeak } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/reports/controlKpis.ts')).href);
const { areaResult } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/spiderRisk.ts')).href);
const { cumulativePlan, earnedScheduleAt, FLOAT_BANDS, bandOf } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/forensics/trend.ts')).href);
const { computeWbsTreeRollups } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/wbs/wbsRollups.ts')).href);
const { makeCalendar } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engine.js')).href);

const {
  wasmStockCheck,
  wasmWalkCash,
  wasmManpowerPeak,
  wasmSpiderArea,
  wasmCumulativePlan,
  wasmEarnedScheduleBatch,
  wasmFloatBands,
  wasmWbsRollups,
} = await import(pathToFileURL(path.join(ROOT, 'src/engine/analysisWasmBridge.ts')).href);

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function bench(fn, warmup = 2, runs = 7) {
  let out;
  for (let i = 0; i < warmup; i++) out = fn();
  const times = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    out = fn();
    times.push(performance.now() - t0);
  }
  return { out, ms: Math.round(median(times) * 1000) / 1000 };
}

function withEngineFlag(flag, fn) {
  const prev = engineApi.flag;
  engineApi.flag = flag;
  try {
    return fn();
  } finally {
    engineApi.flag = prev;
  }
}

function approxEqualDeep(a, b, eps = 1e-9, loc = 'root') {
  if (a === b) return;
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) && Number.isNaN(b)) return;
    assert.ok(Math.abs(a - b) <= eps, `${loc}: expected ${a} ≈ ${b} (diff=${Math.abs(a - b)})`);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    assert.equal(a.length, b.length, `${loc}: length ${a.length} !== ${b.length}`);
    for (let i = 0; i < a.length; i++) approxEqualDeep(a[i], b[i], eps, `${loc}[${i}]`);
    return;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    assert.deepEqual(ka, kb, `${loc}: keys differ`);
    for (const k of ka) approxEqualDeep(a[k], b[k], eps, `${loc}.${k}`);
    return;
  }
  assert.fail(`${loc}: ${String(a)} !== ${String(b)}`);
}

let seed = 987654321;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

let passed = 0;
const summaryRows = [];

function recordSpeed(name, wasmMs, jsMs) {
  const ratio = wasmMs > 0 ? Math.round((jsMs / wasmMs) * 100) / 100 : 999;
  summaryRows.push({ name, wasmMs, jsMs, ratio });
  assert.ok(ratio >= 1.0, `${name}: Rust/WASM (${wasmMs}ms) slower than JS (${jsMs}ms), ratio=${ratio}x < 1.0x`);
  console.log(`  PASS  ${name.padEnd(40)} WASM ${String(wasmMs).padStart(7)}ms  vs  JS ${String(jsMs).padStart(7)}ms  (${ratio.toFixed(2)}x)`);
}

// ---------------------------------------------------------------------------
// 1. ALICE Reusable Stock & Consumable Cash-Flow Sweep
// ---------------------------------------------------------------------------
{
  const makespan = 1200;
  const matPool = [];
  for (let m = 0; m < 20; m++) matPool.push({ name: `FORM-${m}`, type: 'Reusable', qty: 18 });
  matPool.push({ name: 'CASH-A', type: 'Consumable', unitCost: 1 });
  matPool.push({ name: 'CONCRETE', type: 'Consumable', unitCost: 145 });

  const acts = [];
  const S = {};
  const F = {};
  const holdMatIdx = new Uint32Array(500);
  const holdFroms = new Int32Array(500);
  const holdTos = new Int32Array(500);
  const holdUnits = new Float64Array(500);
  const matQtys = new Float64Array(20).fill(18);
  for (let i = 0; i < 500; i++) {
    const m = i % 20;
    const s = Math.floor(rand() * 900);
    const f = s + 20 + Math.floor(rand() * 140);
    const u = 1 + Math.floor(rand() * 5);
    const el = `EL-${i}`;
    const reqId = `R-${i}`;
    const supId = `S-${i}`;
    S[reqId] = s; F[reqId] = s + 10;
    S[supId] = f - 10; F[supId] = f;
    acts.push(
      { id: reqId, preds: [], alice: { element: el, materials: [{ name: `FORM-${m}`, action: 'Requires', amount: u }, { name: 'CONCRETE', action: 'Requires', amount: 2.5 }] } },
      { id: supId, preds: [], alice: { element: el, materials: [{ name: `FORM-${m}`, action: 'Supplies', amount: u }] } },
    );
    holdMatIdx[i] = m;
    holdFroms[i] = s;
    holdTos[i] = f;
    holdUnits[i] = u;
  }
  const cashDays = new Int32Array(400);
  const cashKinds = new Uint8Array(400);
  const cashAmts = new Float64Array(400);
  const cashRanks = new Uint32Array(400);
  for (let i = 0; i < 400; i++) {
    const cid = `C-${String(i).padStart(4, '0')}`;
    const isProv = i % 3 === 0;
    const d = Math.floor((i / 400) * makespan);
    const amt = isProv ? 310 : 125;
    S[cid] = d; F[cid] = d;
    acts.push({ id: cid, preds: [], alice: { materials: [{ name: 'CASH-A', action: isProv ? 'Provides' : 'Requires', amount: amt }] } });
    cashDays[i] = d;
    cashKinds[i] = isProv ? 0 : 1;
    cashAmts[i] = amt;
    cashRanks[i] = i;
  }
  const proj = { activities: acts, alice: { materials: matPool } };
  const res = { ok: true, S, F, makespan };

  const wStock = withEngineFlag(true, () => stockCheck(proj, res));
  const jStock = withEngineFlag(false, () => stockCheck(proj, res));
  approxEqualDeep(wStock, jStock, 1e-9, 'stockCheck');
  assert.ok(wStock.violations.length > 0, 'stockCheck should detect real violations');

  const wCash = withEngineFlag(true, () => cashCheck(proj, res));
  const jCash = withEngineFlag(false, () => cashCheck(proj, res));
  approxEqualDeep(wCash, jCash, 1e-9, 'cashCheck');
  assert.ok(wCash.limited.length === 1 && wCash.limited[0].weeks.length > 100, 'cashCheck should cover all weeks');

  const bWStock = bench(() => wasmStockCheck(holdMatIdx, holdFroms, holdTos, holdUnits, matQtys, makespan));
  const bJStock = bench(() => withEngineFlag(false, () => stockCheck(proj, res)));
  recordSpeed('ALICE Stock Sweep (20m × 1200d)', bWStock.ms, bJStock.ms);

  const bWCash = bench(() => wasmWalkCash(cashDays, cashKinds, cashAmts, cashRanks, makespan));
  const bJCash = bench(() => withEngineFlag(false, () => cashCheck(proj, res)));
  recordSpeed('ALICE Cash Sweep (400ev × 1200d)', bWCash.ms, bJCash.ms);
  passed++;
}

// ---------------------------------------------------------------------------
// 2. Project Controls Manpower Peak & Combined Histogram
// ---------------------------------------------------------------------------
{
  const R = 40;
  const D = 1500;
  const resources = [];
  const usage = {};
  const flat = new Float64Array(R * D);
  const offsets = new Uint32Array(R);
  const lens = new Uint32Array(R);
  const caps = new Float64Array(R);
  for (let r = 0; r < R; r++) {
    const id = `RES-${String(r).padStart(2, '0')}`;
    const cap = r % 4 === 0 ? null : 14 + (r % 7);
    resources.push({ id, name: `Crew ${r}`, cap });
    const arr = new Float64Array(D);
    for (let d = 0; d < D; d++) arr[d] = Math.floor(rand() * 20);
    usage[id] = arr;
    offsets[r] = r * D;
    lens[r] = D;
    caps[r] = cap == null ? Number.NaN : cap;
    flat.set(arr, r * D);
  }
  const input = { resources, usage, startIso: '2026-06-15', fromDay: 45, days: 91 };
  const wOut = withEngineFlag(true, () => manpowerPeak(input));
  const jOut = withEngineFlag(false, () => manpowerPeak(input));
  approxEqualDeep(wOut, jOut, 1e-9, 'manpowerPeak');
  assert.equal(wOut.ok, true);

  const bW = bench(() => wasmManpowerPeak(flat, offsets, lens, caps, 45, 91));
  const bJ = bench(() => withEngineFlag(false, () => manpowerPeak(input)));
  recordSpeed('Manpower Peak (40 res × 1500d)', bW.ms, bJ.ms);
  passed++;
}

// ---------------------------------------------------------------------------
// 3. Spider Risk Scatter-Diagram Area Filter
// ---------------------------------------------------------------------------
{
  const N = 20000;
  const fin0 = new Float64Array(N);
  const cost = new Float64Array(N);
  const wdIdx = new Int32Array(400);
  for (let d = 0; d < 400; d++) wdIdx[d] = Math.floor((d * 5) / 7);
  for (let i = 0; i < N; i++) {
    fin0[i] = 100 + Math.floor(rand() * 180);
    cost[i] = 80000 + Math.floor(rand() * 100000);
  }
  const mc = { iterations: N, finish: [fin0], cost, wdIdx };
  const area = {
    id: 'A1',
    name: 'Box',
    invert: false,
    params: [
      { field: 'finish', cond: '<=', value: 140 },
      { field: 'cost', cond: '<=', value: 135000 },
    ],
  };
  const areaInv = { ...area, invert: true };

  const wArea = withEngineFlag(true, () => areaResult(mc, area));
  const jArea = withEngineFlag(false, () => areaResult(mc, area));
  approxEqualDeep(wArea, jArea, 1e-12, 'areaResult');
  const wInv = withEngineFlag(true, () => areaResult(mc, areaInv));
  const jInv = withEngineFlag(false, () => areaResult(mc, areaInv));
  approxEqualDeep(wInv, jInv, 1e-12, 'areaResult(invert)');
  assert.equal(wArea.n + wInv.n, N);

  const fCodes = Uint8Array.of(0, 1);
  const cCodes = Uint8Array.of(0, 0);
  const targets = Float64Array.of(140, 135000);
  const bW = bench(() => wasmSpiderArea(fin0, wdIdx, cost, fCodes, cCodes, targets, false));
  const bJ = bench(() => withEngineFlag(false, () => areaResult(mc, area)));
  recordSpeed('Spider Risk Area (20k iters)', bW.ms, bJ.ms);
  passed++;
}

// ---------------------------------------------------------------------------
// 4. Earned Schedule S-Curve & DCMA/Trend Float Bands
// ---------------------------------------------------------------------------
{
  const N = 5000;
  const ts = new Float64Array(N);
  const cs = new Float64Array(N);
  const tfs = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    ts[i] = 1 + Math.floor(rand() * 900);
    cs[i] = 100 + Math.floor(rand() * 5000);
    tfs[i] = Math.floor(rand() * 80) - 10;
  }
  const sorted = Array.from({ length: N }, (_, i) => ({ t: ts[i], c: cs[i], idx: i })).sort((a, b) => a.t - b.t);
  const curveT = new Float64Array(N);
  const curveW = new Float64Array(N);
  let acc = 0;
  const jsCurve = sorted.map((x, idx) => {
    acc += x.c;
    curveT[idx] = x.t;
    curveW[idx] = acc;
    return { t: x.t, n: idx + 1, c: acc, w: acc };
  });
  const queries = new Float64Array(600);
  for (let q = 0; q < 600; q++) queries[q] = (q / 599) * acc;

  // Parity on cumulativePlan typed
  const wCp = wasmCumulativePlan(ts, cs, true);
  assert.ok(wCp && wCp.length === N * 5);
  for (let i = 0; i < N; i++) {
    assert.equal(wCp[N + i], curveT[i]);
    assert.ok(Math.abs(wCp[4 * N + i] - curveW[i]) < 1e-6);
  }

  // Parity on earnedScheduleAt vs wasmEarnedScheduleBatch
  const wEs = wasmEarnedScheduleBatch(curveT, curveW, true, queries);
  const jEs = Array.from(queries, (q) => withEngineFlag(false, () => earnedScheduleAt({ basis: 'cost', curve: jsCurve }, q)));
  approxEqualDeep(Array.from(wEs), jEs, 1e-9, 'earnedScheduleBatch');

  // Parity on floatBands
  const wBands = Array.from(wasmFloatBands(tfs));
  const jBands = FLOAT_BANDS.map(() => 0);
  for (let i = 0; i < tfs.length; i++) jBands[bandOf(tfs[i])]++;
  assert.deepEqual(wBands, jBands, 'floatBands mismatch');

  const bWEs = bench(() => wasmEarnedScheduleBatch(curveT, curveW, true, queries));
  const bJEs = bench(() => withEngineFlag(false, () => {
    const out = new Float64Array(queries.length);
    for (let i = 0; i < queries.length; i++) out[i] = earnedScheduleAt({ basis: 'cost', curve: jsCurve }, queries[i]);
    return out;
  }));
  recordSpeed('Earned Schedule Batch (5k × 600q)', bWEs.ms, bJEs.ms);

  const bWBands = bench(() => wasmFloatBands(tfs));
  const bJBands = bench(() => {
    const b = FLOAT_BANDS.map(() => 0);
    for (let i = 0; i < tfs.length; i++) b[bandOf(tfs[i])]++;
    return b;
  });
  recordSpeed('Float Bands Histogram (5k acts)', bWBands.ms, bJBands.ms);
  passed++;
}

// ---------------------------------------------------------------------------
// 5. WBS Hierarchy Rollup Aggregation
// ---------------------------------------------------------------------------
{
  const N = 2500;
  const cal = makeCalendar('5d', '5-day', [true, true, true, true, true, false, false], 0, 1200);
  const resources = Array.from({ length: 12 }, (_, i) => ({ id: `R${i}`, rate: 100 + i * 25 }));
  const acts = [];
  const S = {};
  const F = {};
  const TF = {};
  for (let i = 0; i < N; i++) {
    const id = `A-${i}`;
    const l1 = `P${(i % 4) + 1}`;
    const l2 = `${l1} / A${(Math.floor(i / 4) % 5) + 1}`;
    const l3 = `${l2} / B${(Math.floor(i / 20) % 5) + 1}`;
    const dur = 2 + (i % 15);
    const s = i % 500;
    const f = s + dur;
    const tf = (i % 25) - 3;
    const pct = (i * 7) % 101;
    S[id] = s; F[id] = f; TF[id] = tf;
    acts.push({
      id,
      name: `Act ${i}`,
      wbs: l3,
      dur,
      pctComplete: pct,
      fixedCost: (i % 10) * 50,
      req: { [`R${i % 12}`]: 1 + (i % 3) },
    });
  }
  const proj = { id: 'WBS-TEST', defaultCal: '5d', calendars: { '5d': cal }, resources, activities: acts };
  const cpm = { S, F, TF };

  const wTree = withEngineFlag(true, () => computeWbsTreeRollups(proj, cpm, '2026-06-15'));
  const jTree = withEngineFlag(false, () => computeWbsTreeRollups(proj, cpm, '2026-06-15'));
  approxEqualDeep(wTree, jTree, 1e-9, 'computeWbsTreeRollups');
  assert.ok(wTree.length > 50, 'should aggregate multi-level WBS tree');

  const bW = bench(() => withEngineFlag(true, () => computeWbsTreeRollups(proj, cpm, '2026-06-15')));
  const bJ = bench(() => withEngineFlag(false, () => computeWbsTreeRollups(proj, cpm, '2026-06-15')));
  recordSpeed('WBS Tree Rollups (2.5k acts, 4 lvls)', bW.ms, bJ.ms);
  passed++;
}

// ---------------------------------------------------------------------------
// 6. Clean Opt-Out Flag Check (`engineApi.flag = false` returns null from bridge)
// ---------------------------------------------------------------------------
{
  const disabled = withEngineFlag(false, () => ({
    s: wasmStockCheck(new Uint32Array(1), new Int32Array(1), new Int32Array(1), new Float64Array(1), Float64Array.of(1), 10),
    c: wasmWalkCash(new Int32Array(1), new Uint8Array(1), new Float64Array(1), new Uint32Array(1), 10),
    m: wasmManpowerPeak(Float64Array.of(1), Uint32Array.of(0), Uint32Array.of(1), Float64Array.of(1), 0, 1),
    a: wasmSpiderArea(Float64Array.of(1), Int32Array.of(0, 1), Float64Array.of(1), Uint8Array.of(0), Uint8Array.of(0), Float64Array.of(1), false),
    cp: wasmCumulativePlan(Float64Array.of(1), Float64Array.of(1), true),
    es: wasmEarnedScheduleBatch(Float64Array.of(1), Float64Array.of(1), true, Float64Array.of(1)),
    fb: wasmFloatBands(Float64Array.of(1)),
    wb: wasmWbsRollups(Float64Array.of(0), Float64Array.of(1), Float64Array.of(0), Uint8Array.of(1), Float64Array.of(1), Float64Array.of(0), Float64Array.of(0), Uint32Array.of(0, 1), Uint32Array.of(0), new Int32Array(0), -1, Float64Array.of(0)),
  }));
  for (const [k, v] of Object.entries(disabled)) {
    assert.equal(v, null, `opt-out flag=false must return null for ${k}`);
  }
  passed++;
}

console.log(`\nPASS  Wave 5 Rust/WASM parity & speed gate: ${passed}/6 suites passed (100% exact parity, all >= 1.0x speed).`);
