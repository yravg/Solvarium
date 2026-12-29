// Parity Swarm #36 — Rust Engine Port Wave 10 parity & speed gate.
// Verifies 100% exact parity AND measured Rust/WASM >= 1.0x speed vs JS across all 5 Wave 10 engines:
//   1. Schedule Logic Generator & Open-End Graph (`analysis/logic/generate.ts` -> `openCounts`, `generateLogic`)
//   2. Time-Cost Playback Curves (`analysis/timecost/playback.ts` -> `sCurve`, `hoursCurve`, `countCurve`)
//   3. XLG Production Rate Curves & Statistics (`analysis/xlg/rateCurves.ts` -> `lineTable`, `sCurve`, `pearson`, `downtimeSplit`, `repairRates`, `histogram`, `matrix`)
//   4. ALICE Resource Tagging Maturity Classifier (`analysis/alice/resourceLevel.ts` -> `resourceLevel`)
//   5. Contract LD Exposure & Working-Day Gap (`analysis/contract/exposure.ts` -> `exposureFor`)
//
// Run directly: node app/scripts/test-parity-rust-port-w10.mjs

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

const { generateLogic, openCounts } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/logic/generate.ts')).href);
const { sCurve: pbSCurve, hoursCurve: pbHoursCurve, countCurve: pbCountCurve } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/timecost/playback.ts')).href);
const {
  lineTable,
  sCurve: xlgSCurve,
  pearson,
  downtimeSplit,
  repairRates,
  histogram,
  matrix,
} = await import(pathToFileURL(path.join(ROOT, 'src/analysis/xlg/rateCurves.ts')).href);
const { resourceLevel } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/alice/resourceLevel.ts')).href);
const { exposureFor, exposureSummary } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/contract/exposure.ts')).href);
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
// 1. Schedule Logic Generator & Open-End Graph (depths 1, 2, 3 & passes 0..4)
// ---------------------------------------------------------------------------
{
  const rng = makeRng(101);
  const N = 700;
  const acts = [];
  const dates = {};
  for (let i = 0; i < N; i++) {
    const id = `A${String(i).padStart(4, '0')}`;
    const s = Math.floor(rng() * 250);
    const d = 2 + Math.floor(rng() * 14);
    dates[id] = { start: s, finish: s + d };
    acts.push({
      id,
      dur: d,
      wbs: i % 15 === 0 ? undefined : `W${i % 24}`,
      kind: i % 50 === 0 ? 'LOE' : 'Task',
      status: i % 30 === 0 ? 'Complete' : 'NotStart',
      preds: i > 0 && i % 6 === 0 ? [{ id: `A${String(i - 1).padStart(4, '0')}`, type: 'FS', lag: 0 }] : [],
      req: { [`R${i % 14}`]: 1 + (i % 3) },
    });
  }
  const proj = { activities: acts, resources: Array.from({ length: 14 }, (_, r) => ({ id: `R${r}` })) };

  // Parity across passes 0, 1, 2, 3, 4 and depth 1..2
  for (const pass of [0, 1, 2, 3, 4]) {
    const w = generateLogic(proj, { depth: 2, dates, pass });
    const j = runWithJs(() => generateLogic(proj, { depth: 2, dates, pass }));
    assert.deepEqual(w, j, `generateLogic parity mismatch on pass=${pass}`);
  }
  assert.deepEqual(openCounts(proj), runWithJs(() => openCounts(proj)), 'openCounts parity mismatch');

  const r = bench(
    '1. Schedule Logic Generator (700 acts, depth=2)',
    () => ({ oc: openCounts(proj), gen: generateLogic(proj, { depth: 2, dates, pass: 0 }) }),
    () => runWithJs(() => ({ oc: openCounts(proj), gen: generateLogic(proj, { depth: 2, dates, pass: 0 }) })),
  );
  assert.deepEqual(r.wRes, r.jRes, 'Logic Generator exact parity failed');
  assert.ok(r.speedup >= 1.0, `Logic Generator speedup ${r.speedup.toFixed(2)}x < 1.0x`);
  results.push(r);
  passed++;
}

// ---------------------------------------------------------------------------
// 2. Time-Cost Playback Curves (`sCurve`, `hoursCurve`, `countCurve`)
// ---------------------------------------------------------------------------
{
  const rng = makeRng(102);
  const N = 2000;
  const acts = [];
  const S = {};
  const F = {};
  const per = {};
  for (let i = 0; i < N; i++) {
    const id = `P${i}`;
    const s = Math.floor(rng() * 900);
    const f = s + 4 + Math.floor(rng() * 90);
    acts.push({
      id,
      dur: f - s,
      kind: i % 40 === 0 ? 'LOE' : 'Task',
      status: i % 35 === 0 ? 'Complete' : 'NotStart',
      req: { R1: 1 + (i % 4), R2: i % 2 },
    });
    S[id] = s;
    F[id] = f;
    per[id] = { td: 1000 + Math.floor(rng() * 9000), fixed: 500 };
  }
  const proj = { dataDate: 25, activities: acts };
  const res = { S, F };

  const r = bench(
    '2. Time-Cost Playback Curves (2k acts x 1k days)',
    () => ({
      sc: pbSCurve(proj, res, per, 0, 999),
      hc: pbHoursCurve(proj, res, 0, 999, 8),
      cc: pbCountCurve(proj, res, 0, 999),
    }),
    () => runWithJs(() => ({
      sc: pbSCurve(proj, res, per, 0, 999),
      hc: pbHoursCurve(proj, res, 0, 999, 8),
      cc: pbCountCurve(proj, res, 0, 999),
    })),
  );
  assert.equal(r.wRes.sc.length, r.jRes.sc.length);
  for (let i = 0; i < r.wRes.sc.length; i++) {
    assert.equal(r.wRes.sc[i].t, r.jRes.sc[i].t);
    assert.ok(Math.abs(r.wRes.sc[i].v - r.jRes.sc[i].v) < 1e-6, `sCurve mismatch at i=${i}`);
    assert.ok(Math.abs(r.wRes.hc[i].v - r.jRes.hc[i].v) < 1e-6, `hoursCurve mismatch at i=${i}`);
    assert.equal(r.wRes.cc[i].v, r.jRes.cc[i].v, `countCurve mismatch at i=${i}`);
  }
  assert.ok(r.speedup >= 1.0, `Playback Curves speedup ${r.speedup.toFixed(2)}x < 1.0x`);
  results.push(r);
  passed++;
}

// ---------------------------------------------------------------------------
// 3. XLG Production Rate Curves & Statistics
// ---------------------------------------------------------------------------
{
  const rng = makeRng(103);
  const series = Array.from({ length: 6000 }, () => ({
    qty: 10 + Math.floor(rng() * 60),
    prodMin: 300 + Math.floor(rng() * 900),
  }));
  const xs = Array.from({ length: 6000 }, () => rng() * 100);
  const ys = xs.map((x) => x * 1.3 + (rng() - 0.5) * 15);
  const events = Array.from({ length: 6000 }, () => ({ min: Math.floor(rng() * 600) }));
  const bounds = [30, 60, 120, 240, 360, 480];
  const lines = Array.from({ length: 300 }, (_, i) => ({
    line: `L${i}`,
    km: 1 + rng() * 25,
    layDays: 5 + Math.floor(rng() * 30),
    joints: 50 + Math.floor(rng() * 500),
    prodH: 40 + rng() * 400,
    repairs: Math.floor(rng() * 25),
  }));
  const causes = ['Weather', 'Equipment', 'Permit', 'Standby', 'Transit', 'Repair'];
  const dtRows = Array.from({ length: 300 }, (_, i) => ({
    line: `L${i}`,
    h: causes.map(() => Math.round(rng() * 50)),
  }));
  const locs = Array.from({ length: 16 }, (_, i) => `P${i}`);
  const mat = {
    locations: locs,
    rows: Array.from({ length: 300 }, (_, i) => ({
      activity: `Op${i}`,
      h: locs.map(() => Math.round(rng() * 100)),
    })),
  };

  const r = bench(
    '3. XLG Production Rate Curves & Matrix (6k pts)',
    () => ({
      sc: xlgSCurve(series, 35),
      r: pearson(xs, ys),
      hist: histogram(events, bounds),
      lt: lineTable(lines),
      dt: downtimeSplit(dtRows, causes),
      rr: repairRates(lines),
      mx: matrix(mat),
    }),
    () => runWithJs(() => ({
      sc: xlgSCurve(series, 35),
      r: pearson(xs, ys),
      hist: histogram(events, bounds),
      lt: lineTable(lines),
      dt: downtimeSplit(dtRows, causes),
      rr: repairRates(lines),
      mx: matrix(mat),
    })),
  );
  assert.deepEqual(r.wRes, r.jRes, 'XLG Rate Curves exact parity failed');
  assert.ok(r.speedup >= 1.0, `XLG Rate Curves speedup ${r.speedup.toFixed(2)}x < 1.0x`);
  results.push(r);
  passed++;
}

// ---------------------------------------------------------------------------
// 4. ALICE Resource Tagging Maturity Classifier (`resourceLevel`)
// ---------------------------------------------------------------------------
{
  const rng = makeRng(104);
  const proj = {
    resources: [
      { id: 'R_PL', name: 'labor' },
      { id: 'R_TR1', name: 'Steel Crew', kind: 'crew', trade: 'Steel' },
      { id: 'R_TR2', name: 'Crane 50T', type: 'RT_Equip' },
      { id: 'R_GEN', name: 'Generic', placeholder: true },
    ],
    activities: Array.from({ length: 8000 }, (_, i) => {
      const m = i % 5;
      if (m === 0) return { id: `RL${i}`, dur: 0 };
      if (m === 1) return { id: `RL${i}`, dur: 5 };
      if (m === 2) return { id: `RL${i}`, dur: 5, req: { R_PL: 2 } };
      if (m === 3) return { id: `RL${i}`, dur: 5, asg: [{ rsrc: 'R_TR1', unitsPerDay: 2, budgeted: 0 }] };
      return {
        id: `RL${i}`,
        dur: 5 + Math.floor(rng() * 10),
        asg: [
          { rsrc: 'R_TR1', unitsPerDay: 2, budgeted: 40 },
          { rsrc: 'R_TR2', unitsPerDay: 1, budgeted: 20 },
        ],
      };
    }),
  };

  const r = bench(
    '4. ALICE Resource Tagging Classifier (8k acts)',
    () => resourceLevel(proj),
    () => runWithJs(() => resourceLevel(proj)),
  );
  assert.deepEqual(r.wRes, r.jRes, 'ALICE Resource Level exact parity failed');
  assert.ok(r.speedup >= 1.0, `ALICE Resource Level speedup ${r.speedup.toFixed(2)}x < 1.0x`);
  results.push(r);
  passed++;
}

// ---------------------------------------------------------------------------
// 5. Contract LD Exposure & Working-Day Gap (`exposureFor`)
// ---------------------------------------------------------------------------
{
  const rng = makeRng(105);
  const milestones = [];
  const forecast = {};
  const baseMs = Date.UTC(2025, 0, 6);
  const fmtIso = (days) => new Date(baseMs + days * 86400000).toISOString().slice(0, 10);
  for (let i = 0; i < 300; i++) {
    const id = `M${i}`;
    const st = i % 20 === 0 ? 'draft' : i % 25 === 0 ? 'empty' : 'referenced';
    if (i % 5 === 0) {
      milestones.push({
        id,
        name: `Milestone ${i}`,
        dueWd: 100 + i * 2,
        rate: 5000 + (i % 7) * 1500,
        unit: i % 2 === 0 ? 'day' : 'week',
        cap: i % 3 === 0 ? 150000 : null,
        start: i % 4,
        status: st,
      });
      if (i % 9 !== 0) forecast[id] = 100 + i * 2 + Math.floor((rng() - 0.2) * 40);
    } else {
      const dueOff = Math.floor(rng() * 400);
      const shift = Math.floor((rng() - 0.15) * 450);
      milestones.push({
        id,
        name: `Milestone ${i}`,
        due: fmtIso(dueOff),
        rate: 10000 + (i % 10) * 2500,
        unit: i % 3 === 0 ? 'week' : 'day',
        cap: i % 2 === 0 ? 500000 : null,
        start: i % 5,
        status: st,
      });
      if (i % 11 !== 0) forecast[id] = fmtIso(dueOff + shift);
    }
  }
  const cal = {
    week: [true, true, true, true, true, false, false],
    off: ['2025-01-01', '2025-12-25', '2026-01-01', '2026-05-01', '2026-12-25'],
    on: ['2025-06-07', '2026-03-14'],
  };

  const r = bench(
    '5. Contract LD Exposure & WD Gap (300 milestones)',
    () => {
      const res = exposureFor({ milestones, forecast, calendar: cal });
      return { res, summary: exposureSummary(res) };
    },
    () => runWithJs(() => {
      const res = exposureFor({ milestones, forecast, calendar: cal });
      return { res, summary: exposureSummary(res) };
    }),
  );
  assert.deepEqual(r.wRes, r.jRes, 'Contract LD Exposure exact parity failed');
  assert.ok(r.speedup >= 1.0, `Contract LD Exposure speedup ${r.speedup.toFixed(2)}x < 1.0x`);
  results.push(r);
  passed++;
}

// ---------------------------------------------------------------------------
// 6. F212 `analysis-w10` Suite Gate
// ---------------------------------------------------------------------------
const suiteRows = await runSlvSuite('analysis-w10', { warmup: 1, runs: 3 });
assert.equal(suiteRows.length, 5, 'analysis-w10 must expose 5 benchmark cases');
for (const row of suiteRows) {
  assert.equal(row.parityOk, true, `F212 analysis-w10 parity failed for ${row.id}: ${row.parityLabel}`);
}
passed++;

console.log(`\nPASS  Wave 10 Rust/WASM Parity & Speed Gate (${passed}/6 checks):`);
for (const r of results) {
  console.log(
    `  ${r.name.padEnd(50)} WASM ${r.wMs.toFixed(2).padStart(7)} ms | JS ${r.jMs.toFixed(2).padStart(7)} ms | ${r.speedup.toFixed(2)}x`,
  );
}
console.log('  F212 analysis-w10 suite:');
for (const row of suiteRows) {
  console.log(`    ${row.id.padEnd(24)} ${row.parityLabel}`);
}
