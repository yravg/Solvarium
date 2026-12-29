// Parity + Speed Benchmark Gate for Rust Engine Port Wave 4 (`solvarium-analysis` + `solvarium-wasm`).
// Proves:
//   1) 100% exact numerical/structural parity between WASM (Rust) and JS reference across
//      all 5 newly ported Wave 4 engines:
//        - LD & Standby Exposure Analytics (`ldSummary`, `ldHistogram`, `ldMoneyHistogram`, `ldDelayCurve`, `ldTradeoff`)
//        - Joint Confidence Level & Cost Risk (`costSummary`, `costHistogram`, `jcl`, `lateBuckets`)
//        - Acumen Risk Statistical Summary & Histogram (`acumenSummary`, `acumenHistogram`)
//        - Schedule Contingency Pre/Post Mitigation (`scheduleContingency`)
//        - Multi-Objective 2D Pareto Frontier (`paretoOptimal` — O(N log N) skyline vs O(N^2))
//   2) Rust/WASM >= JS speed (>= 1.0x) on every engine.
//   3) Clean opt-out fallback when `engineApi.flag = false`.
//
// Run directly: node app/scripts/test-parity-rust-port-w4.mjs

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

const {
  ldSummary,
  ldHistogram,
  ldMoneyHistogram,
  ldDelayCurve,
  ldTradeoff,
} = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/exposure.ts')).href);
const {
  costSummary,
  costHistogram,
  jcl,
  lateBuckets,
} = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/jcl.ts')).href);
const {
  acumenSummary,
  acumenHistogram,
} = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/acumen.ts')).href);
const {
  scheduleContingency,
} = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/contingency.ts')).href);
const {
  paretoOptimal,
} = await import(pathToFileURL(path.join(ROOT, 'src/analysis/optimize/solutionSet.ts')).href);

const {
  wasmLdSummary,
  wasmLdHistogram,
  wasmLdMoneyHistogram,
  wasmLdDelayCurve,
  wasmLdTradeoff,
  wasmCostSummary,
  wasmCostHistogram,
  wasmJcl,
  wasmLateBuckets,
  wasmAcumenSummary,
  wasmAcumenHistogram,
  wasmScheduleContingency,
  wasmParetoOptimal,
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

function buildMcMock(iterations) {
  const wdIdx = new Int32Array(500);
  for (let i = 0; i < 500; i++) wdIdx[i] = Math.floor((i * 5) / 7);
  const finish0 = new Float64Array(iterations);
  const postFinish0 = new Float64Array(iterations);
  const cost = new Float64Array(iterations);

  let s = 20261229;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < iterations; i++) {
    const f = 140 + Math.floor(next() * 45) + (next() < 0.25 ? Math.floor(next() * 20) : 0);
    const c = 100000 + next() * 35000 + (f - 140) * 650;
    finish0[i] = Math.min(499, f);
    postFinish0[i] = Math.max(100, Math.min(499, f - 7));
    cost[i] = c;
  }
  return {
    pre: {
      iterations,
      hasCost: true,
      cost,
      wdIdx,
      tracked: ['END'],
      det: { EF: { END: 155 } },
      finish: [finish0],
    },
    post: {
      iterations,
      hasCost: true,
      cost,
      wdIdx,
      tracked: ['END'],
      det: { EF: { END: 155 } },
      finish: [postFinish0],
    },
  };
}

function buildParetoCandidates(n) {
  const recs = new Array(n);
  let s = 1357911;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < n; i++) {
    const d = 100 + Math.floor(next() * 140);
    const c = 90000 + Math.floor(next() * 110000) + Math.max(0, 190 - d) * 400;
    const ev = 500000 - c + (220 - d) * 900;
    recs[i] = {
      key: `SOL-${i + 1}`,
      n: i + 1,
      calendarDays: d,
      cost: c,
      expectedValue: ev,
      sdpmSuccessProb: Math.min(0.99, Math.max(0.1, 0.9 - (d - 100) * 0.004)),
    };
  }
  return recs;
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

const { pre: mcPre, post: mcPost } = buildMcMock(20000);

// 1. LD & Standby Exposure Analytics (`exposure.ts`)
check('1. LD & Standby Exposure Analytics — exact parity (20k iters, 12 crash steps) & >= 1.0x speed', () => {
  const ldDay = 152;
  const days = Array.from(mcPre.finish[0], (t) => Math.max(0, t - 1 - ldDay));
  const ldMoney = days.map((d) => Math.min(Math.min(d, 30) * 5000, 120000));
  const crashRows = Array.from({ length: 12 }, (_, step) => ({
    step,
    acts: step ? [`A${step}`] : [],
    end: 174 - step * 2,
    wd: 124 - step,
    direct: 50000 + step * 4500,
    indirect: 12000 - step * 600,
    total: 62000 + step * 3900,
  }));

  const jsSum = bench(() => withEngineFlag(false, () => ldSummary(days, 30)), 2, 7);
  const wasmSum = bench(() => withEngineFlag(true, () => ldSummary(days, 30)), 2, 7);
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmSum.out, jsSum.out, 1e-12, 'ldSummary');
  approxEqualDeep(
    withEngineFlag(true, () => ldSummary(days, null)),
    withEngineFlag(false, () => ldSummary(days, null)),
    1e-12,
    'ldSummary-nocap',
  );

  assert.deepEqual(
    withEngineFlag(true, () => ldHistogram(days)),
    withEngineFlag(false, () => ldHistogram(days)),
  );
  approxEqualDeep(
    withEngineFlag(true, () => ldMoneyHistogram(ldMoney, { cap: 120000, bins: 6 })),
    withEngineFlag(false, () => ldMoneyHistogram(ldMoney, { cap: 120000, bins: 6 })),
    1e-10,
    'ldMoneyHistogram',
  );
  approxEqualDeep(
    withEngineFlag(true, () => ldDelayCurve(days, { ldRate: 5000, capDays: 30, ldCap: 120000 })),
    withEngineFlag(false, () => ldDelayCurve(days, { ldRate: 5000, capDays: 30, ldCap: 120000 })),
    1e-10,
    'ldDelayCurve',
  );

  const jsTrade = bench(() => withEngineFlag(false, () => ldTradeoff(crashRows, mcPre, { k: 0, ldDay, ldRate: 5000, capDays: 30, ldCap: 120000 })), 1, 5);
  const wasmTrade = bench(() => withEngineFlag(true, () => ldTradeoff(crashRows, mcPre, { k: 0, ldDay, ldRate: 5000, capDays: 30, ldCap: 120000 })), 1, 5);
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmTrade.out, jsTrade.out, 1e-6, 'ldTradeoff');

  const spSum = Math.round((jsSum.ms / Math.max(0.001, wasmSum.ms)) * 100) / 100;
  const spTrade = Math.round((jsTrade.ms / Math.max(0.001, wasmTrade.ms)) * 100) / 100;
  speedTable.push({ module: 'LD Summary (20k iters)', jsMs: jsSum.ms, wasmMs: wasmSum.ms, speedup: spSum });
  speedTable.push({ module: 'LD Crash Tradeoff (20k iters × 12 steps)', jsMs: jsTrade.ms, wasmMs: wasmTrade.ms, speedup: spTrade });
  assert.ok(spSum >= 1.0, `expected ldSummary speedup >= 1.0x, got ${spSum}x`);
  assert.ok(spTrade >= 1.0, `expected ldTradeoff speedup >= 1.0x, got ${spTrade}x`);
});

// 2. Joint Confidence Level & Cost Risk (`jcl.ts`)
check('2. Joint Confidence Level & Cost Risk — exact parity (20k iters) & >= 1.0x speed', () => {
  const jsSum = bench(() => withEngineFlag(false, () => costSummary(mcPre, 130000)), 2, 7);
  const wasmSum = bench(() => withEngineFlag(true, () => costSummary(mcPre, 130000)), 2, 7);
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmSum.out, jsSum.out, 1e-10, 'costSummary');

  const jsHist = bench(() => withEngineFlag(false, () => costHistogram(mcPre, 24)), 2, 7);
  const wasmHist = bench(() => withEngineFlag(true, () => costHistogram(mcPre, 24)), 2, 7);
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmHist.out, jsHist.out, 1e-10, 'costHistogram');

  const jsJcl = withEngineFlag(false, () => jcl(mcPre, 0, 175, 130000));
  const wasmJclRes = withEngineFlag(true, () => jcl(mcPre, 0, 175, 130000));
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.ok(Math.abs(wasmJclRes - jsJcl) < 1e-12);

  const jsLate = withEngineFlag(false, () => lateBuckets(mcPre, 0, 152));
  const wasmLate = withEngineFlag(true, () => lateBuckets(mcPre, 0, 152));
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmLate, jsLate, 1e-12, 'lateBuckets');

  const spSum = Math.round((jsSum.ms / Math.max(0.001, wasmSum.ms)) * 100) / 100;
  const spHist = Math.round((jsHist.ms / Math.max(0.001, wasmHist.ms)) * 100) / 100;
  speedTable.push({ module: 'JCL Cost Summary (20k iters)', jsMs: jsSum.ms, wasmMs: wasmSum.ms, speedup: spSum });
  speedTable.push({ module: 'JCL Cost Histogram (20k iters, 24 bins)', jsMs: jsHist.ms, wasmMs: wasmHist.ms, speedup: spHist });
  assert.ok(spSum >= 1.0, `expected costSummary speedup >= 1.0x, got ${spSum}x`);
  assert.ok(spHist >= 1.0, `expected costHistogram speedup >= 1.0x, got ${spHist}x`);
});

// 3. Acumen Risk Summary & Exposure Histogram (`acumen.ts`)
check('3. Acumen Risk Summary & Exposure Histogram — exact parity (20k iters) & >= 1.0x speed', () => {
  const dayMs = 86_400_000;
  const baseMs = Date.UTC(2026, 0, 1);
  const samples = new Float64Array(mcPre.finish[0].length);
  for (let i = 0; i < samples.length; i++) samples[i] = baseMs + mcPre.finish[0][i] * dayMs;
  const det = baseMs + 155 * dayMs;
  const pLevels = [10, 25, 50, 75, 80, 90, 95];

  const jsSum = bench(() => withEngineFlag(false, () => acumenSummary(samples, det, pLevels, baseMs)), 2, 7);
  const wasmSum = bench(() => withEngineFlag(true, () => acumenSummary(samples, det, pLevels, baseMs)), 2, 7);
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmSum.out, jsSum.out, 1e-6, 'acumenSummary');

  const jsHist = bench(() => withEngineFlag(false, () => acumenHistogram(samples, dayMs)), 2, 7);
  const wasmHist = bench(() => withEngineFlag(true, () => acumenHistogram(samples, dayMs)), 2, 7);
  assert.equal(engineApi.lastEngine, 'wasm');
  approxEqualDeep(wasmHist.out, jsHist.out, 1e-12, 'acumenHistogram');

  const spSum = Math.round((jsSum.ms / Math.max(0.001, wasmSum.ms)) * 100) / 100;
  const spHist = Math.round((jsHist.ms / Math.max(0.001, wasmHist.ms)) * 100) / 100;
  speedTable.push({ module: 'Acumen Summary (20k iters, 7 P-levels)', jsMs: jsSum.ms, wasmMs: wasmSum.ms, speedup: spSum });
  speedTable.push({ module: 'Acumen Exposure Histogram (20k iters)', jsMs: jsHist.ms, wasmMs: wasmHist.ms, speedup: spHist });
  assert.ok(spSum >= 1.0, `expected acumenSummary speedup >= 1.0x, got ${spSum}x`);
  assert.ok(spHist >= 1.0, `expected acumenHistogram speedup >= 1.0x, got ${spHist}x`);
});

// 4. Schedule Contingency Pre/Post Mitigation (`contingency.ts`)
check('4. Schedule Contingency Pre/Post Mitigation — exact parity (20k iters) & >= 1.0x speed', () => {
  const jsBench = bench(() => withEngineFlag(false, () => scheduleContingency(mcPre, 80, mcPost)), 2, 7);
  const wasmBench = bench(() => withEngineFlag(true, () => scheduleContingency(mcPre, 80, mcPost)), 2, 7);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(wasmBench.out, jsBench.out);

  // Pre-only check
  assert.deepEqual(
    withEngineFlag(true, () => scheduleContingency(mcPre, 90, null)),
    withEngineFlag(false, () => scheduleContingency(mcPre, 90, null)),
  );

  const speedup = Math.round((jsBench.ms / Math.max(0.001, wasmBench.ms)) * 100) / 100;
  speedTable.push({ module: 'Schedule Contingency Pre/Post (20k iters)', jsMs: jsBench.ms, wasmMs: wasmBench.ms, speedup });
  assert.ok(speedup >= 1.0, `expected scheduleContingency speedup >= 1.0x, got ${speedup}x`);
});

// 5. Multi-Objective 2D Pareto Frontier (`solutionSet.ts`)
check('5. Multi-Objective 2D Pareto Frontier — exact parity (2000 candidates, min/min & max/min) & >= 1.0x speed', () => {
  const recs = buildParetoCandidates(2000);

  const jsMinMin = bench(() => withEngineFlag(false, () => paretoOptimal(recs, 'calendarDays', 'cost')), 1, 5);
  const wasmMinMin = bench(() => withEngineFlag(true, () => paretoOptimal(recs, 'calendarDays', 'cost')), 1, 5);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(wasmMinMin.out, jsMinMin.out);

  // Max-maximize & max-minimize axis combinations + ties
  assert.deepEqual(
    withEngineFlag(true, () => paretoOptimal(recs, 'expectedValue', 'cost')),
    withEngineFlag(false, () => paretoOptimal(recs, 'expectedValue', 'cost')),
  );
  assert.deepEqual(
    withEngineFlag(true, () => paretoOptimal(recs, 'expectedValue', 'sdpmSuccessProb')),
    withEngineFlag(false, () => paretoOptimal(recs, 'expectedValue', 'sdpmSuccessProb')),
  );

  const speedup = Math.round((jsMinMin.ms / Math.max(0.001, wasmMinMin.ms)) * 100) / 100;
  speedTable.push({ module: '2D Pareto Frontier (2000 candidates)', jsMs: jsMinMin.ms, wasmMs: wasmMinMin.ms, speedup });
  assert.ok(speedup >= 1.0, `expected paretoOptimal speedup >= 1.0x, got ${speedup}x`);
});

// 6. Opt-out / JS fallback verification
check('6. Opt-out (`engineApi.flag = false`) cleanly falls back to JS for all Wave 4 bridges', () => {
  const arr = new Float64Array([1, 2, 3, 4, 5]);
  const wd = new Int32Array([0, 1, 2, 3, 4, 5]);
  withEngineFlag(false, () => {
    assert.equal(wasmLdSummary(arr, 10), null);
    assert.equal(wasmLdHistogram(arr), null);
    assert.equal(wasmLdMoneyHistogram(arr, 10, 4), null);
    assert.equal(wasmLdDelayCurve(arr, 100, 10, 1000), null);
    assert.equal(wasmLdTradeoff(arr, new Float64Array([0, 1]), 1, 100, 10, 1000), null);
    assert.equal(wasmCostSummary(arr, 3), null);
    assert.equal(wasmCostHistogram(arr, 4), null);
    assert.equal(wasmJcl(arr, arr, 3, 3), null);
    assert.equal(wasmLateBuckets(arr, wd, 1), null);
    assert.equal(wasmAcumenSummary(arr, 3, [50, 80], 1), null);
    assert.equal(wasmAcumenHistogram(arr, 1), null);
    assert.equal(wasmScheduleContingency(arr, wd, 2, 80, arr, wd), null);
    assert.equal(wasmParetoOptimal(arr, arr, arr, -1, -1), null);
  });
});

console.log('\n=== Wave 4 Rust/WASM vs JS Speed Benchmark Summary ===');
console.log('| Module | JS (ms) | WASM (ms) | Speedup |');
console.log('|---|---:|---:|---:|');
for (const row of speedTable) {
  console.log(`| ${row.module} | ${row.jsMs.toFixed(3)} | ${row.wasmMs.toFixed(3)} | ${row.speedup.toFixed(2)}x |`);
}

if (failures > 0) {
  console.error(`\n${failures} parity/speed check(s) FAILED.`);
  process.exit(1);
}
console.log('\nALL WAVE 4 PARITY & SPEED CHECKS PASSED (6/6).');
