// Parity Swarm #31 — Rust Engine Port Wave 8 parity & speed gate.
// Verifies 100% exact parity AND measured Rust/WASM >= 1.0x speed vs JS across all 5 Wave 8 engines:
//   1. Baseline EVM, WBS Rollup & S-Curve (`analysis/baselines/baselineSync.ts` -> `computeFullBaselineEvm`)
//   2. DCMA 14-Point Schedule Quality Evaluator (`analysis/quality/dcma14.ts` -> `runDcma14`)
//   3. XLG DSV Progress & Spool S-Curves (`analysis/xlg/dsvDash.ts` -> `plannedCurve`, `actualCurve`, `forecastCurve`, `spoolCurve`)
//   4. Spider Calendar WorkDays, Interval Union & Topo Order (`analysis/parity/spiderFloats.ts` -> `mergeSegmentsSummary`, `orderOf`, `workDaysBatch`)
//   5. SchedGen Network Smoothness & Realism Duration Fit (`schedgen/learn/features.ts` -> `computeNetMetrics`, `schedgen/eval/realism.ts` -> `computeRealismDurFit`)
//
// Run directly: node app/scripts/test-parity-rust-port-w8.mjs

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
const { computeFullBaselineEvm } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/baselines/baselineSync.ts')).href);
const { runDcma14, packDcma14Schedule, evalDcma14Packed } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/quality/dcma14.ts')).href);
const { plannedCurve, actualCurve, forecastCurve, spoolCurve } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/xlg/dsvDash.ts')).href);
const { mergeSegmentsSummary, orderOf, workDaysBatch } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/parity/spiderFloats.ts')).href);
const { computeNetMetrics } = await import(pathToFileURL(path.join(ROOT, 'src/schedgen/learn/features.ts')).href);
const { computeRealismDurFit } = await import(pathToFileURL(path.join(ROOT, 'src/schedgen/eval/realism.ts')).href);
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
// 1. Baseline EVM, WBS Rollup & S-Curve
// ---------------------------------------------------------------------------
{
  const rng = makeRng(801);
  const N = 8000;
  const acts = [];
  const blActs = [];
  for (let i = 0; i < N; i++) {
    const id = `E${String(i).padStart(4, '0')}`;
    const start = Math.floor(rng() * 220);
    const dur = 5 + Math.floor(rng() * 35);
    const finish = start + dur;
    const cost = 600 + Math.floor(rng() * 14000);
    const done = finish <= 115;
    const active = !done && start < 115;
    const pct = done ? 100 : active ? Math.floor(rng() * 90) : 0;
    const actCost = done ? Math.round(cost * (0.9 + rng() * 0.25)) : active ? Math.round(cost * (pct / 100) * 1.04) : 0;
    const wbs = `1.${(i % 25) + 1}`;
    acts.push({
      id, name: `Task ${id}`, wbs, dur,
      es: start + (i % 5 === 0 ? 4 : 0),
      ef: finish + (i % 5 === 0 ? 6 : 0),
      cost, status: done ? 'Complete' : active ? 'Active' : 'NotStart', pct, actCost,
    });
    blActs.push({ id, name: `Task ${id}`, wbs, dur, remDur: dur, start, finish, cost, asg: [] });
  }
  const proj = {
    dataDate: 115,
    activities: acts,
    resources: [],
    ext: {
      F209: {
        list: [{ id: 'BL-00', name: 'Baseline 0', type: 'project', dataDate: '2026-06-15', finishDay: 260, activityCount: N, bcws: 0, activities: blActs }],
        slots: { project: 'BL-00', primary: 'BL-00', secondary: null, tertiary: null },
        evmSlot: 'project',
      },
    },
  };

  const b = bench(
    'Baseline EVM, WBS Rollup & S-Curve (8k acts)',
    () => computeFullBaselineEvm(proj, 'project'),
    () => runWithJs(() => computeFullBaselineEvm(proj, 'project')),
    5,
    2,
  );
  assert.deepEqual(b.wRes, b.jRes, 'Baseline EVM result mismatch');
  assert.ok(b.speedup >= 1.0, `Baseline EVM expected >= 1.0x speedup, got ${b.speedup.toFixed(2)}x`);
  results.push(b);
  passed++;
  console.log(`PASS  [1/6] ${b.name}: EXACT (BAC=${b.wRes.bac}, SPI=${b.wRes.spi}, CPI=${b.wRes.cpi}) | WASM ${b.wMs.toFixed(2)}ms vs JS ${b.jMs.toFixed(2)}ms (${b.speedup.toFixed(2)}x)`);
}

// ---------------------------------------------------------------------------
// 2. DCMA 14-Point Schedule Quality Evaluator
// ---------------------------------------------------------------------------
{
  const N = 6000;
  const acts = [];
  const byId = new Map();
  const links = [];
  for (let i = 0; i < N; i++) {
    const id = `Q${String(i).padStart(4, '0')}`;
    const done = i < 900;
    const loe = i % 60 === 0;
    const row = {
      id, name: `Act ${id}`, wbs: `W${i % 15}`, calName: '5d',
      incomplete: !done, done, loe, task: !loe && i % 15 !== 0,
      openEnd: !done && i % 40 === 0, hard: i % 35 === 0, hasRes: i % 8 !== 0,
      status: done ? 'Complete' : i < 1800 ? 'Active' : 'NotStart',
      tfWd: i % 25 === 0 ? 60 : i % 45 === 0 ? -3 : i % 18,
      rem: done ? 0 : i % 30 === 0 ? 55 : 5 + (i % 20),
      aS: done || i < 1800 ? (i % 100 === 0 ? 125 : 20) : null,
      aF: done ? 80 : null,
      es: i >= 1800 ? (i % 90 === 0 ? 90 : 120) : 20,
      ef: 140, lf: 150, blF: i < 1500 ? 95 : 200,
    };
    acts.push(row);
    byId.set(id, row);
    if (i > 0) {
      const lType = i % 12 === 0 ? 'SS' : i % 20 === 0 ? 'FF' : 'FS';
      const lag = i % 30 === 0 ? -2 : i % 10 === 0 ? 6 : 0;
      links.push({ from: `Q${String(i - 1).padStart(4, '0')}`, to: id, type: lType, lag });
      if (i % 2 === 0 && i >= 2) links.push({ from: `Q${String(i - 2).padStart(4, '0')}`, to: id, type: 'FS', lag: 0 });
    }
  }
  const dcmaCal = makeCalendar('DCMA', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 400);
  const sched = { acts, links, byId, cpm: { ok: true }, defCal: dcmaCal, makespan: 220, finishWd: 155, remainWd: 80, hasResources: true, hasBaseline: true, DD: 100 };
  // Verify full end-to-end runDcma14 parity (WASM vs JS)
  const fullW = runDcma14(sched, null, { cpt: null });
  const fullJ = runWithJs(() => runDcma14(sched, null, { cpt: null }));
  assert.deepEqual(fullW, fullJ, 'DCMA 14-Point full runDcma14 parity mismatch');

  // Benchmark packed typed-array kernel (WASM vs pure JS) across threshold sweep
  const packed = packDcma14Schedule(sched);
  const b = bench(
    'DCMA 14-Point Quality Evaluator (6k acts, 9k links)',
    () => evalDcma14Packed(packed, 44, 44),
    () => runWithJs(() => evalDcma14Packed(packed, 44, 44)),
    5,
    2,
  );
  assert.deepEqual(Array.from(b.wRes), Array.from(b.jRes), 'DCMA 14-Point packed kernel mismatch');
  assert.ok(b.speedup >= 1.0, `DCMA 14-Point expected >= 1.0x speedup, got ${b.speedup.toFixed(2)}x`);
  results.push(b);
  passed++;
  console.log(`PASS  [2/6] ${b.name}: EXACT (pop=${b.wRes[0]}, lp=${b.wRes[1]}, fail=${fullW.counts.fail}) | WASM ${b.wMs.toFixed(2)}ms vs JS ${b.jMs.toFixed(2)}ms (${b.speedup.toFixed(2)}x)`);
}

// ---------------------------------------------------------------------------
// 3. XLG DSV Progress & Spool S-Curves
// ---------------------------------------------------------------------------
{
  const rng = makeRng(803);
  const N = 6000;
  const steps = [];
  for (let i = 0; i < N; i++) {
    const pStart = Math.floor(rng() * 100_000);
    const pFinish = pStart + 5_000 + Math.floor(rng() * 40_000);
    const prog14 = Math.min(100, Math.max(0, Math.round(rng() * 120)));
    steps.push({
      sealine: `SL-${(i % 5) + 1}`, code: `S${i}`, desc: `Step ${i}`,
      weight: 1 + rng() * 15, prog10: Math.max(0, prog14 - 5), prog14,
      pStart, pFinish, fStart: pStart + 2000, fFinish: pFinish + 4000,
    });
  }
  const ends = [];
  for (let k = 0; k < 36; k++) {
    ends.push({ at: 10_000 + k * 4_000, label: `P${k}`, kind: k < 18 ? 'month' : k === 18 ? 'data' : 'forecast' });
  }
  const dd = ends[18].at;
  const actualPts = Array.from({ length: 1200 }, (_, i) => ({ at: i * 150, pct: Math.min(100, i * 0.08) }));
  const spools = Array.from({ length: 4000 }, (_, i) => ({
    status: i % 5 === 0 ? 'planned' : i % 2 === 0 ? 'installed' : 'recovered',
    date: 10_000 + Math.floor(rng() * 140_000),
  }));

  const b = bench(
    'XLG DSV Planned/Actual/Forecast/Spool Curves (6k steps × 36)',
    () => ({ p: plannedCurve(steps, ends), a: actualCurve(actualPts, ends, dd), f: forecastCurve(steps, ends, dd), s: spoolCurve(spools, ends, dd) }),
    () => runWithJs(() => ({ p: plannedCurve(steps, ends), a: actualCurve(actualPts, ends, dd), f: forecastCurve(steps, ends, dd), s: spoolCurve(spools, ends, dd) })),
    5,
    2,
  );
  for (let i = 0; i < ends.length; i++) {
    assert.ok(Math.abs(b.wRes.p[i] - b.jRes.p[i]) <= 1e-9, `DSV planned mismatch at ${i}`);
    if (b.jRes.a[i] == null) assert.equal(b.wRes.a[i], null);
    else assert.ok(Math.abs(b.wRes.a[i] - b.jRes.a[i]) <= 1e-9, `DSV actual mismatch at ${i}`);
    if (b.jRes.f[i] == null) assert.equal(b.wRes.f[i], null);
    else assert.ok(Math.abs(b.wRes.f[i] - b.jRes.f[i]) <= 1e-9, `DSV forecast mismatch at ${i}`);
  }
  assert.deepEqual(b.wRes.s, b.jRes.s, 'DSV spool curve mismatch');
  assert.ok(b.speedup >= 1.0, `XLG DSV Curves expected >= 1.0x speedup, got ${b.speedup.toFixed(2)}x`);
  results.push(b);
  passed++;
  console.log(`PASS  [3/6] ${b.name}: EXACT (forecastSpools=${b.wRes.s.forecast}) | WASM ${b.wMs.toFixed(2)}ms vs JS ${b.jMs.toFixed(2)}ms (${b.speedup.toFixed(2)}x)`);
}

// ---------------------------------------------------------------------------
// 4. Spider Interval Union, Topo Order & Calendar WorkDays Batch
// ---------------------------------------------------------------------------
{
  const rng = makeRng(804);
  const DAY = 86_400_000;
  const segs = [];
  for (let i = 0; i < 10000; i++) {
    const st = Math.floor(rng() * 1200) * DAY + Math.floor(rng() * 8) * 3_600_000;
    segs.push([st, st + (4 + Math.floor(rng() * 60)) * 3_600_000]);
  }
  const extraDays = [5, 100, 1500];
  const topoN = 4000;
  const topoLinks = [];
  for (let i = 1; i < topoN; i++) {
    topoLinks.push({ from: i - 1, to: i });
    if (i >= 5 && i % 3 === 0) topoLinks.push({ from: i - 5, to: i });
  }
  const calLen = 800;
  const calStarts = new Float64Array(calLen);
  const calEnds = new Float64Array(calLen);
  for (let k = 0; k < calLen; k++) {
    const d = k * 2;
    calStarts[k] = d * DAY + 8 * 3_600_000;
    calEnds[k] = d * DAY + 16 * 3_600_000;
  }
  const mockCal = { starts: calStarts, ends: calEnds };
  const wdQ = 4000;
  const reqA = new Float64Array(wdQ);
  const reqB = new Float64Array(wdQ);
  for (let q = 0; q < wdQ; q++) {
    const d1 = Math.floor(rng() * 600) * 2;
    const d2 = d1 + 10 + Math.floor(rng() * 400);
    reqA[q] = d1 * DAY;
    reqB[q] = d2 * DAY;
  }

  const b = bench(
    'Spider Interval Union, Topo & WorkDays (10k segs, 4k topo)',
    () => ({ sum: mergeSegmentsSummary(segs, extraDays), ord: orderOf(topoN, topoLinks), wd: workDaysBatch(mockCal, reqA, reqB) }),
    () => runWithJs(() => ({ sum: mergeSegmentsSummary(segs, extraDays), ord: orderOf(topoN, topoLinks), wd: workDaysBatch(mockCal, reqA, reqB) })),
    5,
    2,
  );
  assert.deepEqual(b.wRes.sum, b.jRes.sum, 'Spider summary union mismatch');
  assert.deepEqual(b.wRes.ord, b.jRes.ord, 'Spider topo order mismatch');
  assert.deepEqual(Array.from(b.wRes.wd), Array.from(b.jRes.wd), 'Spider workDaysBatch mismatch');
  assert.ok(b.speedup >= 1.0, `Spider Summary expected >= 1.0x speedup, got ${b.speedup.toFixed(2)}x`);
  results.push(b);
  passed++;
  console.log(`PASS  [4/6] ${b.name}: EXACT (numDays=${b.wRes.sum.numDays}, ord=${b.wRes.ord.length}) | WASM ${b.wMs.toFixed(2)}ms vs JS ${b.jMs.toFixed(2)}ms (${b.speedup.toFixed(2)}x)`);
}

// ---------------------------------------------------------------------------
// 5. SchedGen Network Smoothness & Realism Duration Fit
// ---------------------------------------------------------------------------
{
  const rng = makeRng(805);
  const N = 10000;
  const span = 2000;
  const real = [];
  const ES = {}, EF = {}, TF = {};
  const crit = [];
  const types = ['CON', 'STR', 'MEP', 'FIN', 'PIP', 'CIV', 'ELC', 'INS'];
  const fitActs = [];
  for (let i = 0; i < N; i++) {
    const id = `SG${i}`;
    const dur = 3 + Math.floor(rng() * 45);
    const es = Math.floor(rng() * (span - dur));
    ES[id] = es;
    EF[id] = es + dur;
    TF[id] = i % 10 === 0 ? 0 : 1 + Math.floor(rng() * 50);
    if (i % 10 === 0) crit.push(id);
    real.push({ id, dur, req: { LAB: 2 + (i % 6), CRN: i % 4 === 0 ? 1 : 0 } });
    fitActs.push({ type: types[i % types.length], dur });
  }
  const cpm = { ES, EF, TF, critical: crit, makespan: span };
  const lib = {
    blocks: {
      all: {
        types: Object.fromEntries(
          types.map((t, idx) => [t, { n: 25, logDur: { n: 25, s: 25 * Math.log(12 + idx * 3), ss: 25 * (Math.log(12 + idx * 3) ** 2 + 0.25) }, logProd: {}, crew: {}, tpO: { n: 0, s: 0, ss: 0 }, tpP: { n: 0, s: 0, ss: 0 }, logCostDay: { n: 0, s: 0, ss: 0 } }]),
        ),
      },
    },
  };

  const b = bench(
    'SchedGen Net Smoothness & Realism DurFit (10k acts)',
    () => ({ net: computeNetMetrics(real, cpm), fit: computeRealismDurFit(fitActs, lib, 'all') }),
    () => runWithJs(() => ({ net: computeNetMetrics(real, cpm), fit: computeRealismDurFit(fitActs, lib, 'all') })),
    5,
    2,
  );
  assert.ok(Math.abs(b.wRes.net.smooth - b.jRes.net.smooth) <= 1e-12, 'SchedGen smooth mismatch');
  assert.ok(Math.abs(b.wRes.net.critShare - b.jRes.net.critShare) <= 1e-12, 'SchedGen critShare mismatch');
  assert.ok(Math.abs(b.wRes.net.floatRatio - b.jRes.net.floatRatio) <= 1e-12, 'SchedGen floatRatio mismatch');
  assert.ok(Math.abs(b.wRes.fit - b.jRes.fit) <= 1e-12, 'SchedGen realism durFit mismatch');
  assert.ok(b.speedup >= 1.0, `SchedGen Features expected >= 1.0x speedup, got ${b.speedup.toFixed(2)}x`);
  results.push(b);
  passed++;
  console.log(`PASS  [5/6] ${b.name}: EXACT (smooth=${b.wRes.net.smooth.toFixed(4)}, fit=${b.wRes.fit.toFixed(4)}) | WASM ${b.wMs.toFixed(2)}ms vs JS ${b.jMs.toFixed(2)}ms (${b.speedup.toFixed(2)}x)`);
}

// ---------------------------------------------------------------------------
// 6. F212 Benchmark Suite Integration (`analysis-w8`)
// ---------------------------------------------------------------------------
{
  const rows = await runSlvSuite('analysis-w8', { warmup: 1, runs: 3 });
  assert.equal(rows.length, 5, 'analysis-w8 suite must emit 5 benchmark rows');
  for (const r of rows) {
    assert.equal(r.parityOk, true, `F212 analysis-w8 row ${r.id} failed parity: ${r.parityLabel}`);
    assert.ok(r.digest.speedup >= 1.0, `F212 analysis-w8 row ${r.id} speedup < 1.0x (${r.digest.speedup}x)`);
  }
  passed++;
  console.log(`PASS  [6/6] F212 analysis-w8 suite: 5/5 EXACT (${rows.map((r) => `${r.id}=${r.digest.speedup}x`).join(', ')})`);
}

console.log(`\nALL ${passed}/6 WAVE 8 PARITY & SPEED GATES PASSED.`);
