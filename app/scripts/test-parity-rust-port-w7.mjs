// Parity Swarm #29 — Rust Engine Port Wave 7 parity & speed gate.
// Verifies 100% exact parity AND measured Rust/WASM >= 1.0x speed vs JS across all 5 Wave 7 engines:
//   1. AON Network Lane Packing & Cycle Detection (`analysis/timecost/network.ts` -> `aon`, `findLoop`)
//   2. XLG Vessel Rate Curve Statistics & Learning Ramp (`analysis/xlg/rateProfile.ts` -> `curveStats`, `learning`)
//   3. Risk Benchmark S-Curve & Target-Date CDF (`analysis/risk/benchmark.ts` -> `compareCurve`, `compare`)
//   4. Value-Based Planning Distribution (`analysis/value/valueFunction.js` -> `evaluateValueDistributionSamples`)
//   5. SchedGen Multi-Snapshot Progress & PERT (`schedgen/generate/progress.ts` -> `computeProgressSnapshots`, `threePoint`)
//
// Run directly: node app/scripts/test-parity-rust-port-w7.mjs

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
engineApi.flag = true;
assert.equal(engineApi.enabled(), true, 'Rust/WASM engine must be built and enabled');

const { makeCalendar } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engine.js')).href);
const { aon, findLoop } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/timecost/network.ts')).href);
const { curveStats, learning } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/xlg/rateProfile.ts')).href);
const { compareCurve } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/benchmark.ts')).href);
const { evaluateValueDistributionSamples } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/value/valueFunction.js')).href);
const { computeProgressSnapshots, threePoint } = await import(pathToFileURL(path.join(ROOT, 'src/schedgen/generate/progress.ts')).href);
const { runSlvSuite } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/benchmark/slvBenchSuites.ts')).href);

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function runWithJs(fn) {
  engineApi.flag = false;
  try {
    return fn();
  } finally {
    engineApi.flag = true;
  }
}

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[s.length >> 1];
}

function bench(name, fnWasm, fnJs, iters = 5, warmup = 2) {
  for (let i = 0; i < warmup; i++) {
    fnWasm();
    fnJs();
  }
  const wTimes = [];
  const jTimes = [];
  let wRes, jRes;
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    wRes = fnWasm();
    wTimes.push(performance.now() - t0);
    const t1 = performance.now();
    jRes = fnJs();
    jTimes.push(performance.now() - t1);
  }
  const wMs = median(wTimes);
  const jMs = median(jTimes);
  const speedup = wMs > 0 ? jMs / wMs : 1;
  return { name, wRes, jRes, wMs, jMs, speedup };
}

let passed = 0;
const results = [];

// ---------------------------------------------------------------------------
// 1. AON Network Lane Packing & Cycle Detection
// ---------------------------------------------------------------------------
{
  const rng = makeRng(701);
  const N = 2500;
  const acts = [];
  const S = {}, F = {}, TF = {};
  for (let i = 0; i < N; i++) {
    const id = `A${String(i).padStart(4, '0')}`;
    const s = Math.floor(rng() * 140);
    const d = 4 + Math.floor(rng() * 28);
    S[id] = s;
    F[id] = s + d;
    TF[id] = i % 30 === 0 ? 0 : 1 + (i % 14);
    const preds = [];
    if (i > 0 && i % 6 !== 0) preds.push({ id: `A${String(i - 1).padStart(4, '0')}`, type: 'FS', lag: 0 });
    acts.push({ id, name: `Task ${id}`, dur: d, wbs: `W${i % 10}`, status: 'NotStart', preds });
  }
  const proj = { activities: acts };
  const res = { S, F, TF };
  const cyclicActs = acts.map((a) => ({ ...a, preds: [...a.preds] }));
  cyclicActs[103].preds.push({ id: 'A0107', type: 'FS', lag: 0 });
  const cyclicProj = { activities: cyclicActs };

  const b = bench(
    'AON Network Lane Packing & DFS Cycle (2.5k acts)',
    () => ({ flat: aon(proj, res, null, 4, false), wbs: aon(proj, res, null, 4, true), dag: findLoop(proj), cyc: findLoop(cyclicProj) }),
    () => runWithJs(() => ({ flat: aon(proj, res, null, 4, false), wbs: aon(proj, res, null, 4, true), dag: findLoop(proj), cyc: findLoop(cyclicProj) })),
    5,
    2,
  );
  assert.equal(b.wRes.flat.lanes, b.jRes.flat.lanes, 'AON flat lane count mismatch');
  assert.equal(b.wRes.wbs.lanes, b.jRes.wbs.lanes, 'AON WBS lane count mismatch');
  assert.deepEqual(b.wRes.wbs.bands, b.jRes.wbs.bands, 'AON WBS bands mismatch');
  assert.equal(b.wRes.dag, null, 'findLoop DAG should be null');
  assert.equal(b.wRes.dag, b.jRes.dag, 'findLoop DAG mismatch');
  assert.ok(Array.isArray(b.wRes.cyc) && b.wRes.cyc.length === 5, `findLoop cycle expected length 5, got ${b.wRes.cyc}`);
  assert.deepEqual(b.wRes.cyc, b.jRes.cyc, 'findLoop cycle mismatch');
  for (let i = 0; i < N; i++) {
    assert.equal(b.wRes.flat.nodes[i].lane, b.jRes.flat.nodes[i].lane, `AON flat lane mismatch at ${i}`);
    assert.equal(b.wRes.wbs.nodes[i].lane, b.jRes.wbs.nodes[i].lane, `AON WBS lane mismatch at ${i}`);
  }
  assert.ok(b.speedup >= 1.0, `AON Network expected >= 1.0x speedup, got ${b.speedup.toFixed(2)}x`);
  results.push(b);
  passed++;
  console.log(`PASS  [1/6] ${b.name}: EXACT (${b.wRes.flat.lanes} lanes, cycle=${b.wRes.cyc?.length ?? 0}) | WASM ${b.wMs.toFixed(2)}ms vs JS ${b.jMs.toFixed(2)}ms (${b.speedup.toFixed(2)}x)`);
}

// ---------------------------------------------------------------------------
// 2. XLG Vessel Rate Curve Statistics & Learning Ramp
// ---------------------------------------------------------------------------
{
  const rng = makeRng(702);
  const N = 40000;
  const vals = new Float64Array(N);
  for (let i = 0; i < N; i++) vals[i] = 12 + rng() * 95;
  const series = [];
  for (let l = 0; l < 80; l++) {
    for (let d = 0; d < 40; d++) {
      series.push({ qty: Math.round(10 + Math.min(d, 12) * 1.5 + rng() * 5), flag: 'full', line: `LINE-${l}` });
    }
  }
  const b = bench(
    'XLG Rate Curve Stats & Learning Ramp (40k pts)',
    () => ({ cs: curveStats(vals), lr: learning(series, { firstN: 4, steadyTo: 14 }) }),
    () => runWithJs(() => ({ cs: curveStats(vals), lr: learning(series, { firstN: 4, steadyTo: 14 }) })),
    5,
    2,
  );
  assert.deepEqual(b.wRes.cs, b.jRes.cs, 'XLG curveStats mismatch');
  assert.deepEqual(b.wRes.lr, b.jRes.lr, 'XLG learning mismatch');
  assert.ok(b.speedup >= 1.0, `XLG Rate Curve expected >= 1.0x speedup, got ${b.speedup.toFixed(2)}x`);
  results.push(b);
  passed++;
  console.log(`PASS  [2/6] ${b.name}: EXACT (p50=${b.wRes.cs.p50}, factor=${b.wRes.lr.factor}) | WASM ${b.wMs.toFixed(2)}ms vs JS ${b.jMs.toFixed(2)}ms (${b.speedup.toFixed(2)}x)`);
}

// ---------------------------------------------------------------------------
// 3. Risk Benchmark S-Curve & Target-Date CDF Comparator
// ---------------------------------------------------------------------------
{
  const rng = makeRng(703);
  const N = 30000;
  const fin = new Float64Array(N);
  for (let i = 0; i < N; i++) fin[i] = Math.round(140 + (rng() + rng() + rng() - 1.5) * 50);
  const refPts = [];
  for (let t = 70; t <= 250; t += 10) refPts.push({ t, p: Math.min(1, Math.max(0, (t - 70) / 180)) });
  const dateTs = [110, 130, 150, 170, 190, 210];

  const b = bench(
    'Risk Benchmark S-Curve & CDF (30k iters)',
    () => compareCurve(fin, refPts, dateTs),
    () => runWithJs(() => compareCurve(fin, refPts, dateTs)),
    5,
    2,
  );
  assert.ok(Math.abs(b.wRes.gap - b.jRes.gap) <= 1e-9, 'Benchmark gap mismatch');
  assert.equal(b.wRes.at, b.jRes.at, 'Benchmark gap day mismatch');
  assert.equal(b.wRes.points.length, b.jRes.points.length, 'Benchmark points length mismatch');
  for (let i = 0; i < b.wRes.points.length; i++) {
    assert.equal(b.wRes.points[i].t, b.jRes.points[i].t);
    assert.ok(Math.abs(b.wRes.points[i].ours - b.jRes.points[i].ours) <= 1e-12);
    assert.ok(Math.abs((b.wRes.points[i].ref ?? 0) - (b.jRes.points[i].ref ?? 0)) <= 1e-12);
  }
  for (let i = 0; i < dateTs.length; i++) {
    assert.ok(Math.abs(b.wRes.dateProbs[i].own - b.jRes.dateProbs[i].own) <= 1e-12);
    assert.ok(Math.abs(b.wRes.dateProbs[i].ref - b.jRes.dateProbs[i].ref) <= 1e-12);
  }
  assert.ok(b.speedup >= 1.0, `Risk Benchmark expected >= 1.0x speedup, got ${b.speedup.toFixed(2)}x`);
  results.push(b);
  passed++;
  console.log(`PASS  [3/6] ${b.name}: EXACT (gap=${b.wRes.gap.toFixed(2)}pts @ ${b.wRes.at}) | WASM ${b.wMs.toFixed(2)}ms vs JS ${b.jMs.toFixed(2)}ms (${b.speedup.toFixed(2)}x)`);
}

// ---------------------------------------------------------------------------
// 4. Value-Based Planning Distribution & Joint Value Aggregator
// ---------------------------------------------------------------------------
{
  const rng = makeRng(704);
  const N = 30000;
  const fin = new Float64Array(N);
  for (let i = 0; i < N; i++) fin[i] = Math.round((160 + (rng() + rng() - 1) * 40) * 100) / 100;
  const spec = {
    baseRevenueNpv: 65_000_000,
    dailyIndirectCost: 28_000,
    dailyIdleCost: 9_000,
    earlyBonusPerDay: 15_000,
    ldPerDay: 50_000,
    ldCap: 3_000_000,
    valuePerDay: 95_000,
    riskLambda: 1_800,
  };
  const opts = { extraDirectCost: 150_000, idleDays: 5, baselineWd: 160, targetWd: 168, binCount: 12 };

  const b = bench(
    'Value-Based Planning Distribution (30k samples)',
    () => evaluateValueDistributionSamples(fin, spec, opts),
    () => runWithJs(() => evaluateValueDistributionSamples(fin, spec, opts)),
    5,
    2,
  );
  assert.deepEqual(b.wRes, b.jRes, 'Value distribution mismatch');
  assert.ok(b.speedup >= 1.0, `Value Distribution expected >= 1.0x speedup, got ${b.speedup.toFixed(2)}x`);
  results.push(b);
  passed++;
  console.log(`PASS  [4/6] ${b.name}: EXACT (E[V]=${b.wRes.expectedV}, hits=${b.wRes.hitTarget}) | WASM ${b.wMs.toFixed(2)}ms vs JS ${b.jMs.toFixed(2)}ms (${b.speedup.toFixed(2)}x)`);
}

// ---------------------------------------------------------------------------
// 5. SchedGen Multi-Snapshot Progress History & PERT
// ---------------------------------------------------------------------------
{
  const N = 4000;
  const cal = makeCalendar('SG7', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 5000);
  const dur = new Int32Array(N);
  const es = new Int32Array(N);
  const ef = new Int32Array(N);
  const acts = [];
  const meta = {};
  for (let i = 0; i < N; i++) {
    const d = i % 25 === 0 ? 0 : 4 + (i % 20);
    const s = Math.floor((i / N) * 1400);
    dur[i] = d;
    es[i] = s;
    ef[i] = s + d;
    const id = `S${i}`;
    acts.push({ id, dur: d });
    meta[id] = { type: i % 3 === 0 ? 'CON' : 'STR' };
  }
  const proj = { activities: acts };
  const tpOf = (type) => (type === 'CON' ? [0.8, 1.35] : [0.85, 1.25]);

  const b = bench(
    'SchedGen Progress Snapshots & PERT (4k acts × 12)',
    () => ({ snap: computeProgressSnapshots(dur, es, ef, cal, 1450, 12), tp: threePoint(proj, meta, tpOf) }),
    () => runWithJs(() => ({ snap: computeProgressSnapshots(dur, es, ef, cal, 1450, 12), tp: threePoint(proj, meta, tpOf) })),
    5,
    2,
  );
  assert.deepEqual(Array.from(b.wRes.snap), Array.from(b.jRes.snap), 'SchedGen progress snapshots mismatch');
  assert.deepEqual(b.wRes.tp, b.jRes.tp, 'SchedGen threePoint PERT mismatch');
  assert.ok(b.speedup >= 1.0, `SchedGen Progress expected >= 1.0x speedup, got ${b.speedup.toFixed(2)}x`);
  results.push(b);
  passed++;
  console.log(`PASS  [5/6] ${b.name}: EXACT (${b.wRes.snap.length} ints) | WASM ${b.wMs.toFixed(2)}ms vs JS ${b.jMs.toFixed(2)}ms (${b.speedup.toFixed(2)}x)`);
}

// ---------------------------------------------------------------------------
// 6. F212 `analysis-w7` Suite Integration Check
// ---------------------------------------------------------------------------
{
  const rows = await runSlvSuite('analysis-w7', { runs: 2, warmup: 1, wasm: wasmMod });
  assert.equal(rows.length, 5, 'Expected 5 cases in analysis-w7 suite');
  for (const r of rows) {
    assert.equal(r.parityOk, true, `F212 analysis-w7 case ${r.id} parity failed`);
    assert.ok(r.digest && Number(r.digest.speedup) > 0, `F212 analysis-w7 case ${r.id} missing speedup`);
  }
  passed++;
  console.log(`PASS  [6/6] F212 analysis-w7 suite: ${rows.length}/5 EXACT (${rows.map((r) => `${r.id}=${r.digest.speedup}x`).join(', ')})`);
}

console.log(`\nWave 7 Parity & Speed Gate: ${passed}/6 PASS`);
