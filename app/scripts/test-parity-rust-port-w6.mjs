// Parity Swarm #27 — Rust Engine Port Wave 6 parity & speed gate.
// Verifies 100% exact parity AND measured Rust/WASM >= 1.0x speed vs JS across all 5 Wave 6 engines:
//   1. SchedGen Float Tightening (`schedgen/generate/network.ts` -> `tightenFloat`)
//   2. SchedGen Naive Bayes Classifier (`schedgen/learn/classify.ts` -> `classifyBatch`)
//   3. Risk Inverse-CDF & Normal Samplers (`analysis/risk/sample.ts` -> `inverseBatch`, `normInvBatch`, `normCdfBatch`)
//   4. XLG Marine Weather Downtime (`analysis/xlg/weather.ts` -> `weatherDowntime`)
//   5. Monte Carlo Batch CPM Kernel (`analysis/risk/cpmKernel.ts` -> `solveBatch`)
//
// Run directly: node app/scripts/test-parity-rust-port-w6.mjs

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
const { tightenFloat } = await import(pathToFileURL(path.join(ROOT, 'src/schedgen/generate/network.ts')).href);
const { seedClassifier, classifyBatch } = await import(pathToFileURL(path.join(ROOT, 'src/schedgen/learn/classify.ts')).href);
const { inverseBatch, normInvBatch, normCdfBatch } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/sample.ts')).href);
const { weatherDowntime } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/xlg/weather.ts')).href);
const { buildKernel } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/cpmKernel.ts')).href);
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
  const ratio = jMs / Math.max(wMs, 1e-6);
  console.log(
    `BENCH  ${name.padEnd(42)} WASM=${wMs.toFixed(3)}ms  JS=${jMs.toFixed(3)}ms  speedup=${ratio.toFixed(2)}x`,
  );
  assert.ok(ratio >= 1.0, `${name}: expected WASM >= 1.0x vs JS, got ${ratio.toFixed(2)}x`);
  return { wRes, jRes, wMs, jMs, ratio };
}

let passed = 0;
const rng = makeRng(20261229);

// 1. SchedGen Float Tightening
{
  const cal5 = makeCalendar('SG1', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 3000);
  const acts = [{ id: 'M0010', name: 'Start', dur: 0, preds: [], req: {}, wbs: 'MS', cal: 'SG1' }];
  const meta = { M0010: { type: 'MS', item: null, zone: null, phase: 'MS' } };
  const zones = 8, stages = 14;
  for (let st = 0; st < stages; st++) {
    for (let z = 0; z < zones; z++) {
      const id = `A${1000 + (st * zones + z + 1) * 10}`;
      const dur = z === 0 ? 18 + (st % 5) * 4 : 3 + Math.floor(rng() * 6);
      const preds = [];
      if (st === 0) preds.push({ id: 'M0010', type: 'FS', lag: 0 });
      else if (z === 0) preds.push({ id: `A${1000 + ((st - 1) * zones + z + 1) * 10}`, type: 'FS', lag: 0 });
      else if (st % 3 === 0) preds.push({ id: 'M0010', type: 'FS', lag: 0 });
      else preds.push({ id: `A${1000 + ((st - 1) * zones + z + 1) * 10}`, type: 'FS', lag: 0 });
      acts.push({ id, name: `Work S${st} Z${z}`, dur, preds, req: {}, wbs: `P${st}`, cal: 'SG1' });
      meta[id] = { type: 'CON', item: st, zone: z, phase: 'STR' };
    }
  }
  const mfPreds = [];
  for (let z = 0; z < zones; z++) mfPreds.push({ id: `A${1000 + ((stages - 1) * zones + z + 1) * 10}`, type: 'FS', lag: 0 });
  acts.push({ id: 'M9990', name: 'Finish', dur: 0, preds: mfPreds, req: {}, wbs: 'MS', cal: 'SG1' });
  meta.M9990 = { type: 'MS', item: null, zone: null, phase: 'MS' };
  const cloneProj = () => ({
    horizon: 3000, defaultCal: 'SG1', dataDate: 0, calendars: { SG1: cal5 }, resources: [],
    activities: acts.map((a) => ({ ...a, preds: a.preds.map((p) => ({ ...p })) })),
  });

  const { wRes, jRes } = bench(
    '1. SchedGen Float Tightening (120 acts)',
    () => { const p = cloneProj(); const added = tightenFloat(p, meta, 20); return { added, preds: p.activities.map((a) => a.preds) }; },
    () => runWithJs(() => { const p = cloneProj(); const added = tightenFloat(p, meta, 20); return { added, preds: p.activities.map((a) => a.preds) }; }),
    5,
    1,
  );
  assert.ok(wRes.added > 20, `expected > 20 tightened links, got ${wRes.added}`);
  assert.deepEqual(wRes, jRes, 'tightenFloat WASM vs JS exact link-by-link parity');
  passed++;
}

// 2. SchedGen Naive Bayes Classifier
{
  const cls = seedClassifier();
  const names = [
    'Excavation and trenching section 1',
    'Concrete foundation pour zone 3',
    'Structural steel erection floor 4',
    'HVAC ductwork installation level 2',
    'Piping hydrostatic pressure test',
    'Offshore topsides heavy lift hookup',
    'Electrical switchgear commissioning',
    'Architectural facade curtain wall glazing',
    'Shop drawings approval package A',
    'Notice to proceed milestone',
    'Unknown xyzzy qwerty token',
  ];
  const items = [];
  for (let i = 0; i < 2000; i++) {
    items.push({ name: names[i % names.length] + ` #${i}`, dur: i % 17 === 0 ? 0 : 4 + (i % 25) });
  }

  const { wRes, jRes } = bench(
    '2. SchedGen Naive Bayes Batch (2k acts)',
    () => classifyBatch(cls, items),
    () => runWithJs(() => classifyBatch(cls, items)),
    7,
    2,
  );
  assert.deepEqual(wRes, jRes, 'classifyBatch WASM vs JS exact parity');
  passed++;
}

// 3. Monte Carlo Risk Inverse-CDF & Normal Samplers
{
  const N = 40000;
  const distCodes = new Uint8Array(N);
  const o = new Float64Array(N), ml = new Float64Array(N), p = new Float64Array(N), u = new Float64Array(N);
  const xs = new Float64Array(N), ps = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    distCodes[i] = i % 4;
    const oi = 5 + (i % 20);
    const mli = oi + 3 + (i % 12);
    const pi = mli + 5 + (i % 20);
    o[i] = oi; ml[i] = mli; p[i] = pi;
    const ui = 0.0005 + rng() * 0.999;
    u[i] = ui; ps[i] = ui; xs[i] = (ui - 0.5) * 8;
  }

  const { wRes, jRes } = bench(
    '3. Risk Inverse-CDF & Normal (40k draws)',
    () => ({ inv: inverseBatch(distCodes, o, ml, p, u), ni: normInvBatch(ps), nc: normCdfBatch(xs) }),
    () => runWithJs(() => ({ inv: inverseBatch(distCodes, o, ml, p, u), ni: normInvBatch(ps), nc: normCdfBatch(xs) })),
    7,
    2,
  );
  for (let i = 0; i < N; i++) {
    assert.ok(Math.abs(wRes.inv[i] - jRes.inv[i]) < 1e-9, `inv mismatch at ${i}: ${wRes.inv[i]} vs ${jRes.inv[i]}`);
    assert.ok(Math.abs(wRes.ni[i] - jRes.ni[i]) < 1e-9, `normInv mismatch at ${i}: ${wRes.ni[i]} vs ${jRes.ni[i]}`);
    assert.ok(Math.abs(wRes.nc[i] - jRes.nc[i]) < 1e-9, `normCdf mismatch at ${i}: ${wRes.nc[i]} vs ${jRes.nc[i]}`);
  }
  passed++;
}

// 4. XLG Marine Weather Downtime
{
  const vessels = ['HLV-1', 'HLV-2', 'PLV-1', 'DSV-1', 'AHT-1', 'AHT-2', 'BAR-1', 'BAR-2'];
  const ops = ['lift', 'lay', 'dive', 'transit'];
  const cursor = new Int32Array(vessels.length);
  const acts = [];
  for (let i = 0; i < 400; i++) {
    const vi = i % vessels.length;
    const dur = 4 + Math.floor(rng() * 14);
    const st = cursor[vi] + Math.floor(rng() * 3);
    cursor[vi] = st + dur;
    acts.push({ id: `W${i}`, vessel: i % 25 === 0 ? null : vessels[vi], op: ops[i % ops.length], start: st, end: st + dur });
  }
  const limits = [
    { op: 'lift', hs: 1.8, wind: 22 },
    { op: 'lay', hs: 2.5, wind: 28 },
    { op: 'dive', hs: 1.5, wind: 18 },
    { op: 'transit', hs: 3.5, wind: 35 },
  ];
  const series = [];
  for (let d = 0; d < 4000; d++) {
    const wave = 1.2 + 1.1 * Math.sin(d * 0.035) + rng() * 1.4;
    const wind = 12 + 10 * Math.cos(d * 0.025) + rng() * 14;
    series.push({ day: d, hs: Math.round(wave * 100) / 100, wind: Math.round(wind * 100) / 100 });
  }

  const { wRes, jRes } = bench(
    '4. XLG Weather Downtime (400 acts × 4k d)',
    () => weatherDowntime({ acts, limits, series }),
    () => runWithJs(() => weatherDowntime({ acts, limits, series })),
    7,
    2,
  );
  assert.deepEqual(wRes, jRes, 'weatherDowntime WASM vs JS exact parity');
  passed++;
}

// 5. Monte Carlo Batch CPM Kernel
{
  const cal5 = makeCalendar('SG1', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 3000);
  const n = 300, iters = 300;
  const acts = [];
  for (let i = 0; i < n; i++) {
    const preds = [];
    if (i > 0) preds.push({ id: `K${i - 1}`, type: i % 7 === 0 ? 'SS' : 'FS', lag: i % 11 === 0 ? 2 : 0 });
    if (i > 5 && i % 4 === 0) preds.push({ id: `K${i - 5}`, type: i % 8 === 0 ? 'FF' : 'FS', lag: 0 });
    const status = i < 15 ? 'Complete' : i < 25 ? 'Active' : 'NotStart';
    acts.push({
      id: `K${i}`, name: `Task ${i}`, dur: 3 + (i % 12), preds, cal: 'SG1', status,
      actStart: status !== 'NotStart' ? Math.max(0, i) : undefined,
      actFinish: status === 'Complete' ? i + 4 : undefined,
      remain: status === 'Active' ? 2 + (i % 5) : undefined,
      cstr: i === 60 ? { type: 'SNET', day: 80 } : i === 200 ? { type: 'FNLT', day: 1200 } : undefined,
    });
  }
  const proj = { horizon: 3000, defaultCal: 'SG1', dataDate: 20, calendars: { SG1: cal5 }, resources: [], activities: acts };
  const kernel = buildKernel(proj);
  assert.equal(kernel.ok, true, 'CPM kernel build must succeed');
  const dBatch = new Int32Array(iters * n);
  const remBatch = new Int32Array(iters * n);
  remBatch.fill(-1);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) {
      dBatch[it * n + i] = Math.max(1, Math.round(acts[i].dur * (0.75 + rng() * 0.6)));
      if (acts[i].status === 'Active') remBatch[it * n + i] = Math.max(1, Math.round((acts[i].remain || 2) * (0.8 + rng() * 0.5)));
    }
  }

  const { wRes, jRes } = bench(
    '5. CPM Kernel Batch (300 acts × 300 iters)',
    () => kernel.solveBatch(dBatch, remBatch, iters),
    () => runWithJs(() => kernel.solveBatch(dBatch, remBatch, iters)),
    7,
    2,
  );
  assert.deepEqual(Array.from(wRes.makespans), Array.from(jRes.makespans), 'cpmKernel makespans exact parity');
  assert.deepEqual(Array.from(wRes.critCounts), Array.from(jRes.critCounts), 'cpmKernel critCounts exact parity');
  passed++;
}

// 6. F212 `analysis-w6` benchmark suite check
{
  const rows = await runSlvSuite('analysis-w6', { wasm: wasmMod, warmup: 1, runs: 3 });
  assert.equal(rows.length, 5, 'analysis-w6 must return 5 benchmark rows');
  for (const r of rows) {
    assert.equal(r.parityOk, true, `F212 analysis-w6 case ${r.id} parity must be EXACT`);
    assert.ok(r.digest.speedup >= 1.0, `F212 analysis-w6 case ${r.id} speedup ${r.digest.speedup}x must be >= 1.0x`);
  }
  passed++;
}

console.log(`\nPASS  Wave 6 Rust Engine Port parity & speed gate: ${passed}/6 suites PASS`);
