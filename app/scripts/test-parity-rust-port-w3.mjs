// Parity + Speed Benchmark Gate for Rust Engine Port Wave 3 (`solvarium-analysis` + `solvarium-wasm`).
// Proves:
//   1) 100% exact numerical/structural parity between WASM (Rust) and JS reference across
//      all 5 newly ported engines + optimized Measured Mile:
//        - Measured Mile Disruption (`analysis_measured_mile_typed` vs `measuredMile`)
//        - Collapsed As-Built / But-For MIP 3.8 (`analysis_collapsed` vs `collapse`)
//        - Correlation Matrix PSD + Rebonato–Jäckel & Spearman (`analysis_correlate_check`, `analysis_spearman`)
//        - Offshore Weather Workability & Waiting Time (`analysis_weather_workability`, `analysis_weather_waiting`)
//        - QSRA Distribution Shape & Tail Risk Combinations (`analysis_qsra_shape`, `analysis_qsra_tail`)
//        - Monte Carlo Cost Tornado & Histogram (`analysis_cost_tornado_events`, `analysis_histogram`)
//   2) Rust/WASM >= JS speed (>= 1.0x) on every engine including Measured Mile.
//   3) Clean opt-out fallback when `engineApi.flag = false`.
//
// Run directly: node app/scripts/test-parity-rust-port-w3.mjs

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

const { makeCalendar } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engine.js')).href);
const { measuredMile } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/forensics/measuredMile.ts')).href);
const { collapse } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/forensics/collapsed.ts')).href);
const { checkMatrix, spearman } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/correlate.ts')).href);
const { monthlyWorkability, waitingTime } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/weather.ts')).href);
const { detectShape, tailAnalysis } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/qsra.ts')).href);
const { costTornado, histogram } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/sensitivity.ts')).href);
const {
  wasmMeasuredMile,
  wasmCollapse,
  wasmCheckMatrix,
  wasmSpearman,
  wasmMonthlyWorkability,
  wasmWaitingTime,
  wasmDetectShape,
  wasmTailAnalysis,
  wasmCostTornadoEvents,
  wasmHistogram,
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
  assert.deepEqual(a, b, `${loc}: mismatch`);
}

function buildMeasuredMileSheets(periods) {
  const rows = [['Week', 'Quantity (m3)', 'Man-hours', 'Impacted']];
  for (let i = 1; i <= periods; i++) {
    const impacted = i > Math.floor(periods / 3);
    const qty = 90 + (i % 20) * 5;
    const hours = impacted ? Math.round(qty * 0.78) : Math.round(qty * 0.48);
    rows.push([`W${i}`, qty, hours, impacted ? 'Yes' : 'No']);
  }
  return [{ name: 'Concrete', rows }];
}

function buildCollapsedRev(nBase, nEvents) {
  const cal = makeCalendar('wd5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 3000);
  const activities = [];
  const events = [];
  let prevId = null;
  for (let i = 0; i < nBase; i++) {
    const id = `A${String(i + 1).padStart(4, '0')}`;
    const preds = prevId ? [{ id: prevId, type: 'FS', lag: 0 }] : [];
    const complete = i < Math.floor(nBase * 0.6);
    const act = {
      id,
      name: `Work ${i + 1}`,
      wbs: `WBS.${(i % 4) + 1}`,
      dur: (i % 5) + 2,
      cal: 'wd5',
      status: complete ? 'Complete' : 'NotStart',
      actStart: complete ? i * 3 : null,
      actFinish: complete ? i * 3 + ((i % 5) + 2) : null,
      preds,
      req: {},
    };
    activities.push(act);
    prevId = id;

    if (events.length < nEvents && i > 0 && i % Math.max(2, Math.floor(nBase / (nEvents + 1))) === 0) {
      const evId = `E${events.length + 1}`;
      const dId = `D_${evId}`;
      events.push({ id: evId, title: `Delay Event ${events.length + 1}`, tag: events.length % 2 ? 'contractor' : 'employer' });
      activities.push({
        id: dId,
        name: `Fragnet ${evId}`,
        wbs: `TIA ${evId}`,
        tia: evId,
        dur: 3 + (events.length % 4),
        cal: 'wd5',
        status: complete ? 'Complete' : 'NotStart',
        actStart: complete ? i * 3 + 2 : null,
        actFinish: complete ? i * 3 + 6 : null,
        preds: [{ id, type: 'FS', lag: 0 }],
        req: {},
      });
      prevId = dId;
    }
  }
  events.push({ id: 'E_MISS', title: 'Absent Event', tag: 'neutral' });
  return {
    rev: {
      label: 'Update 12',
      startDate: '2024-07-15',
      project: {
        horizon: 3000,
        defaultCal: 'wd5',
        dataDate: Math.floor(nBase * 0.6) * 3,
        startDate: '2024-07-15',
        calendars: { wd5: cal },
        resources: [],
        activities,
      },
    },
    events,
  };
}

function buildCorrelationGroups(nVars) {
  const groups = [];
  for (let i = 0; i < nVars - 1; i++) {
    groups.push({ id: `G${i}`, acts: [`V${i}`, `V${i + 1}`], rho: 0.85 });
  }
  // Introduce a contradiction across the chain to force Rebonato-Jäckel PSD repair
  groups.push({ id: 'G_NEG', acts: ['V0', `V${nVars - 1}`], rho: -0.9 });
  return groups;
}

function buildHindcastSeries(hoursCount) {
  const baseMs = Date.UTC(2020, 0, 1, 0, 0, 0);
  const rows = new Array(hoursCount);
  for (let i = 0; i < hoursCount; i++) {
    const hs = 1.4 + 1.3 * Math.sin(i * 0.045) + 0.4 * Math.cos(i * 0.13);
    const tp = 6.5 + 2.5 * Math.sin(i * 0.03);
    rows[i] = { t: baseMs + i * 3 * 3600e3, hs: Math.max(0.2, hs), tp };
  }
  return rows;
}

function buildMcMockResult(iterations, nEvents) {
  const wdIdx = new Int32Array(500);
  for (let i = 0; i < 500; i++) wdIdx[i] = Math.floor((i * 5) / 7);
  const finish0 = new Float64Array(iterations);
  const cost = new Float64Array(iterations);
  const firedBits = new Uint8Array(iterations * nEvents);
  const events = Array.from({ length: nEvents }, (_, e) => ({ id: `R${e + 1}`, cruciality: 0.1 }));

  let s = 1234567;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < iterations; i++) {
    let f = 140 + Math.floor(next() * 25);
    let c = 100000 + next() * 15000;
    // Bimodal jump on event 0
    for (let e = 0; e < nEvents; e++) {
      const p = e === 0 ? 0.35 : 0.08 + (e % 5) * 0.03;
      if (next() < p) {
        firedBits[i * nEvents + e] = 1;
        f += e === 0 ? 45 : 3 + (e % 4);
        c += 12000 + e * 1500;
      }
    }
    finish0[i] = Math.min(499, f);
    cost[i] = c;
  }

  return {
    iterations,
    hasCost: true,
    cost,
    firedBits,
    events,
    durStats: [
      { id: 'A1', sd: 2.1, costCorr: 0.42 },
      { id: 'A2', sd: 1.5, costCorr: -0.18 },
    ],
    names: { A1: 'Act 1', A2: 'Act 2', END: 'Finish' },
    wdIdx,
    tracked: ['END'],
    det: { EF: { END: 155 } },
    finish: [finish0],
  };
}

let failures = 0;
const speedTable = [];

function check(label, fn) {
  try {
    fn();
    console.log(`PASS  ${label}`);
  } catch (err) {
    failures++;
    console.error(`FAIL  ${label}: ${err.message}`);
  }
}

// 1. Measured Mile Optimization (typed-array WASM binding)
check('1. Measured Mile Disruption (typed WASM) — exact parity (2000 periods) & >= 1.0x speed', () => {
  const sheets = buildMeasuredMileSheets(2000);
  const jsBench = bench(() => withEngineFlag(false, () => measuredMile(sheets, { rate: 95.5 })), 2, 7);
  const wasmBench = bench(() => withEngineFlag(true, () => measuredMile(sheets, { rate: 95.5 })), 2, 7);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(wasmBench.out, jsBench.out);

  // Reference-range & error-refusal parity
  const sheetsRef = [{ name: 'Steel', rows: [['Period', 'Installed (t)', 'Hours'], ['P1', '50', '100'], ['P2', '60', '120'], ['P3', '30', '100'], ['P4', '25', '90']] }];
  assert.deepEqual(
    withEngineFlag(true, () => measuredMile(sheetsRef, { reference: ['P1', 'P2'], rate: 120 })),
    withEngineFlag(false, () => measuredMile(sheetsRef, { reference: ['P1', 'P2'], rate: 120 })),
  );
  assert.deepEqual(
    withEngineFlag(true, () => measuredMile([{ name: 'Empty', rows: [['Foo', 'Bar']] }])),
    withEngineFlag(false, () => measuredMile([{ name: 'Empty', rows: [['Foo', 'Bar']] }])),
  );

  const speedup = Math.round((jsBench.ms / Math.max(0.001, wasmBench.ms)) * 100) / 100;
  speedTable.push({ module: 'Measured Mile Typed (2000 periods)', jsMs: jsBench.ms, wasmMs: wasmBench.ms, speedup });
  assert.ok(speedup >= 1.0, `expected Measured Mile speedup >= 1.0x, got ${speedup}x (JS ${jsBench.ms}ms, WASM ${wasmBench.ms}ms)`);
});

// 2. Collapsed As-Built / But-For (MIP 3.8)
check('2. Collapsed As-Built / But-For (MIP 3.8) — exact parity (200 acts, 12 events) & speed', () => {
  const { rev, events } = buildCollapsedRev(200, 12);
  const jsBench = bench(() => withEngineFlag(false, () => collapse(rev, events)), 1, 5);
  const wasmBench = bench(() => withEngineFlag(true, () => collapse(rev, events)), 1, 5);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(wasmBench.out, jsBench.out);

  // Error case: no matching events
  assert.deepEqual(
    withEngineFlag(true, () => collapse(rev, [{ id: 'NOPE', title: 'Missing' }])),
    withEngineFlag(false, () => collapse(rev, [{ id: 'NOPE', title: 'Missing' }])),
  );

  const speedup = Math.round((jsBench.ms / Math.max(0.001, wasmBench.ms)) * 100) / 100;
  speedTable.push({ module: 'Collapsed As-Built MIP 3.8 (200 acts, 12 events)', jsMs: jsBench.ms, wasmMs: wasmBench.ms, speedup });
  assert.ok(speedup >= 1.0, `expected Collapsed speedup >= 1.0x, got ${speedup}x (JS ${jsBench.ms}ms, WASM ${wasmBench.ms}ms)`);
});

// 3. Correlation Matrix PSD & Rebonato–Jäckel Repair + Spearman
check('3. Correlation Matrix PSD + Spearman — exact parity (24-var Jacobi + 20k Spearman) & speed', () => {
  const groups = buildCorrelationGroups(24);
  const jsMat = bench(() => withEngineFlag(false, () => checkMatrix(groups)), 1, 5);
  const wasmMat = bench(() => withEngineFlag(true, () => checkMatrix(groups)), 1, 5);
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmMat.out, jsMat.out, 1e-8, 'checkMatrix');

  const n = 20000;
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    a[i] = Math.sin(i * 0.17) + (i % 7) * 0.1;
    b[i] = Math.sin(i * 0.17 + 0.4) + (i % 5) * 0.15;
  }
  const jsSp = bench(() => withEngineFlag(false, () => spearman(a, b)), 1, 5);
  const wasmSp = bench(() => withEngineFlag(true, () => spearman(a, b)), 1, 5);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.ok(Math.abs(wasmSp.out - jsSp.out) < 1e-12);

  const spMat = Math.round((jsMat.ms / Math.max(0.001, wasmMat.ms)) * 100) / 100;
  const spRank = Math.round((jsSp.ms / Math.max(0.001, wasmSp.ms)) * 100) / 100;
  speedTable.push({ module: 'Correlation Matrix Jacobi PSD (24 vars)', jsMs: jsMat.ms, wasmMs: wasmMat.ms, speedup: spMat });
  speedTable.push({ module: 'Spearman Rank Correlation (20k samples)', jsMs: jsSp.ms, wasmMs: wasmSp.ms, speedup: spRank });
  assert.ok(spMat >= 1.0, `expected checkMatrix speedup >= 1.0x, got ${spMat}x`);
  assert.ok(spRank >= 1.0, `expected spearman speedup >= 1.0x, got ${spRank}x`);
});

// 4. Offshore Weather Workability & Waiting Time
check('4. Offshore Weather Workability & Waiting Time — exact parity (29k hindcast rows) & speed', () => {
  const rows = buildHindcastSeries(29200); // 10 years of 3-hourly hindcast
  const op = { hs: 2.0, alpha: 0.85, tpMin: 4.5, tpMax: 10.5, hours: 18 };

  const jsWork = bench(() => withEngineFlag(false, () => monthlyWorkability(rows, op)), 1, 5);
  const wasmWork = bench(() => withEngineFlag(true, () => monthlyWorkability(rows, op)), 1, 5);
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmWork.out, jsWork.out, 1e-12, 'monthlyWorkability');

  const jsWait = bench(() => withEngineFlag(false, () => waitingTime(rows, 3, op, 0, { samples: 2000, seed: 42 })), 1, 5);
  const wasmWait = bench(() => withEngineFlag(true, () => waitingTime(rows, 3, op, 0, { samples: 2000, seed: 42 })), 1, 5);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(wasmWait.out, jsWait.out);

  const spWork = Math.round((jsWork.ms / Math.max(0.001, wasmWork.ms)) * 100) / 100;
  const spWait = Math.round((jsWait.ms / Math.max(0.001, wasmWait.ms)) * 100) / 100;
  speedTable.push({ module: 'Weather Monthly Workability (29.2k rows)', jsMs: jsWork.ms, wasmMs: wasmWork.ms, speedup: spWork });
  speedTable.push({ module: 'Weather Waiting Time (29.2k rows, 2k samples)', jsMs: jsWait.ms, wasmMs: wasmWait.ms, speedup: spWait });
  assert.ok(spWork >= 1.0, `expected monthlyWorkability speedup >= 1.0x, got ${spWork}x`);
  assert.ok(spWait >= 1.0, `expected waitingTime speedup >= 1.0x, got ${spWait}x`);
});

// 5. QSRA Distribution Shape & Tail Risk Analysis
check('5. QSRA Shape Detection & Tail Analysis — exact parity (20k iterations, 16 events) & speed', () => {
  const mcRes = buildMcMockResult(20000, 16);

  const jsShape = bench(() => withEngineFlag(false, () => detectShape(mcRes, 0)), 1, 5);
  const wasmShape = bench(() => withEngineFlag(true, () => detectShape(mcRes, 0)), 1, 5);
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmShape.out, jsShape.out, 1e-10, 'detectShape');

  const jsTail = bench(() => withEngineFlag(false, () => tailAnalysis(mcRes, { percentile: 90, k: 0, top: 10 })), 1, 5);
  const wasmTail = bench(() => withEngineFlag(true, () => tailAnalysis(mcRes, { percentile: 90, k: 0, top: 10 })), 1, 5);
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmTail.out, jsTail.out, 1e-10, 'tailAnalysis');

  const spShape = Math.round((jsShape.ms / Math.max(0.001, wasmShape.ms)) * 100) / 100;
  const spTail = Math.round((jsTail.ms / Math.max(0.001, wasmTail.ms)) * 100) / 100;
  speedTable.push({ module: 'QSRA Distribution Shape (20k iters)', jsMs: jsShape.ms, wasmMs: wasmShape.ms, speedup: spShape });
  speedTable.push({ module: 'QSRA Tail Risk Combinations (20k iters, 16 events)', jsMs: jsTail.ms, wasmMs: wasmTail.ms, speedup: spTail });
  assert.ok(spShape >= 1.0, `expected detectShape speedup >= 1.0x, got ${spShape}x`);
  assert.ok(spTail >= 1.0, `expected tailAnalysis speedup >= 1.0x, got ${spTail}x`);
});

// 6. Monte Carlo Sensitivity: Cost Tornado & Histogram
check('6. MC Sensitivity Cost Tornado & Histogram — exact parity (20k iters, 20 events) & speed', () => {
  const mcRes = buildMcMockResult(20000, 20);

  const jsTorn = bench(() => withEngineFlag(false, () => costTornado(mcRes, 10)), 1, 5);
  const wasmTorn = bench(() => withEngineFlag(true, () => costTornado(mcRes, 10)), 1, 5);
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmTorn.out, jsTorn.out, 1e-10, 'costTornado');

  const jsHist = bench(() => withEngineFlag(false, () => histogram(mcRes, 0, 24)), 2, 7);
  const wasmHist = bench(() => withEngineFlag(true, () => histogram(mcRes, 0, 24)), 2, 7);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(wasmHist.out, jsHist.out);

  const spTorn = Math.round((jsTorn.ms / Math.max(0.001, wasmTorn.ms)) * 100) / 100;
  const spHist = Math.round((jsHist.ms / Math.max(0.001, wasmHist.ms)) * 100) / 100;
  speedTable.push({ module: 'MC Cost Tornado (20k iters, 20 events)', jsMs: jsTorn.ms, wasmMs: wasmTorn.ms, speedup: spTorn });
  speedTable.push({ module: 'MC Finish Histogram (20k iters, 24 bins)', jsMs: jsHist.ms, wasmMs: wasmHist.ms, speedup: spHist });
  assert.ok(spTorn >= 1.0, `expected costTornado speedup >= 1.0x, got ${spTorn}x`);
  assert.ok(spHist >= 1.0, `expected histogram speedup >= 1.0x, got ${spHist}x`);
});

// 7. Opt-out / JS fallback verification
check('7. Opt-out (`engineApi.flag = false`) cleanly falls back to JS for all Wave 3 bridges', () => {
  const { rev, events } = buildCollapsedRev(10, 2);
  const rows = buildHindcastSeries(48);
  const mcRes = buildMcMockResult(50, 2);
  withEngineFlag(false, () => {
    assert.equal(wasmMeasuredMile(buildMeasuredMileSheets(10)), null);
    assert.equal(wasmCollapse(rev, events), null);
    assert.equal(wasmCheckMatrix([{ id: 'G1', acts: ['A', 'B'], rho: 0.5 }]), null);
    assert.equal(wasmSpearman([1, 2, 3], [1, 2, 3]), null);
    assert.equal(wasmMonthlyWorkability(rows, { hs: 2.0 }), null);
    assert.equal(wasmWaitingTime(rows, 3, { hs: 2.0, hours: 6 }, 0), null);
    assert.equal(wasmDetectShape(mcRes.finish[0], mcRes.wdIdx), null);
    assert.equal(wasmTailAnalysis(mcRes.finish[0], mcRes.wdIdx, mcRes.firedBits, ['R1', 'R2'], 100, 90, 5), null);
    assert.equal(wasmCostTornadoEvents(mcRes.cost, mcRes.firedBits, 2), null);
    assert.equal(wasmHistogram(mcRes.finish[0], 10), null);
  });
});

console.log('\n=== Wave 3 Rust/WASM vs JS Speed Benchmark Summary ===');
console.log('| Module | JS (ms) | WASM (ms) | Speedup |');
console.log('|---|---:|---:|---:|');
for (const row of speedTable) {
  console.log(`| ${row.module} | ${row.jsMs.toFixed(3)} | ${row.wasmMs.toFixed(3)} | ${row.speedup.toFixed(2)}x |`);
}

if (failures > 0) {
  console.error(`\n${failures} parity/speed check(s) FAILED.`);
  process.exit(1);
}
console.log('\nALL WAVE 3 PARITY & SPEED CHECKS PASSED (7/7).');
