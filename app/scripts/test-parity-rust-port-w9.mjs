// Parity Swarm #33 — Rust Engine Port Wave 9 parity & speed gate.
// Verifies 100% exact parity AND measured Rust/WASM >= 1.0x speed vs JS across all 5 Wave 9 engines:
//   1. ALICE Resource Cost & Utilization Report (`analysis/alice/costReport.ts` -> `costReport`)
//   2. XLG PLV S-Curve & Vessel Time (`analysis/xlg/plvDash.ts` -> `sCurve`, `vesselTimePlv`)
//   3. XLG Vessel Utilisation & HLV Time Breakdown (`analysis/xlg/vesselUse.ts` -> `vesselUtilisation`, `analysis/xlg/hlvDash.ts` -> `vesselTime`)
//   4. XLG WGS84 UTM-to-LatLon & NMI Distance Matrix (`analysis/xlg/tracks.ts` -> `utmToLatLonBatch`, `distanceTable`)
//   5. SchedGen Calendar Holiday & Weather Scanner (`schedgen/generate/calendar.ts` -> `buildCalendar`)
//
// Run directly: node app/scripts/test-parity-rust-port-w9.mjs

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
const { costReport } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/alice/costReport.ts')).href);
const { sCurve, vesselTimePlv } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/xlg/plvDash.ts')).href);
const { vesselUtilisation } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/xlg/vesselUse.ts')).href);
const { vesselTime, TIME_CLASSES } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/xlg/hlvDash.ts')).href);
const { utmToLatLonBatch, distanceTable } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/xlg/tracks.ts')).href);
const { buildCalendar } = await import(pathToFileURL(path.join(ROOT, 'src/schedgen/generate/calendar.ts')).href);
const { rngOf } = await import(pathToFileURL(path.join(ROOT, 'src/schedgen/rng.ts')).href);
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
// 1. ALICE Resource Cost & Utilization Report
// ---------------------------------------------------------------------------
{
  const rng = makeRng(901);
  const R = 80;
  const span = 2000;
  const cal = makeCalendar('SG1', '5d', [1, 1, 1, 1, 1, 0, 0], 0, span);
  const kinds = ['crew', 'equipment', 'crane', 'material'];
  const resources = Array.from({ length: R }, (_, i) => ({
    id: `R${i}`,
    name: `Resource ${i}`,
    kind: kinds[i % 4],
    rate: 200 + (i % 9) * 75,
    cap: 4 + (i % 6),
  }));
  const usage = {};
  for (let r = 0; r < R; r++) {
    const u = new Array(span + 1).fill(0);
    const lo = 25 + (r % 12) * 10;
    const hi = span - 25 - (r % 8) * 10;
    for (let t = lo; t <= hi; t++) {
      u[t] = cal.isWork[t] ? Math.floor(rng() * (resources[r].cap + 1)) : 0;
    }
    usage[resources[r].id] = u;
  }
  const proj = { defaultCal: 'SG1', calendars: { SG1: cal }, resources };
  const sched = { makespan: span, usage };

  const b = bench(
    '1. ALICE Cost & Utilization (80 res × 2k d)',
    () => costReport(proj, sched),
    () => runWithJs(() => costReport(proj, sched)),
  );
  assert.deepEqual(b.wRes.byKind, b.jRes.byKind, 'ALICE byKind must match');
  assert.deepEqual(b.wRes.total, b.jRes.total, 'ALICE total must match');
  assert.equal(b.wRes.resources.length, b.jRes.resources.length);
  for (let i = 0; i < b.wRes.resources.length; i++) {
    assert.equal(b.wRes.resources[i].busyUnitDays, b.jRes.resources[i].busyUnitDays);
    assert.equal(b.wRes.resources[i].direct, b.jRes.resources[i].direct);
    assert.equal(b.wRes.resources[i].idle, b.jRes.resources[i].idle);
    assert.ok(Math.abs(b.wRes.resources[i].utilization - b.jRes.resources[i].utilization) <= 1e-12);
  }
  assert.ok(b.speedup >= 1.0, `${b.name} expected Rust/WASM >= 1.0x, got ${b.speedup.toFixed(2)}x`);
  passed++;
  results.push(b);
}

// ---------------------------------------------------------------------------
// 2. XLG PLV S-Curve & Vessel Time
// ---------------------------------------------------------------------------
{
  const lines = Array.from({ length: 24 }, (_, i) => ({
    line: `PL${i + 1}`,
    kpFrom: i * 4,
    kpTo: i * 4 + 3.2 + (i % 4) * 0.7,
    joints: 250 + (i % 5) * 50,
  }));
  const baseline = [];
  const actual = [];
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    const t0 = i * 1440 * 5;
    baseline.push(
      { line: L.line, kind: 'startup', at: t0 },
      { line: L.line, kind: 'lay', t0: t0 + 720, t1: t0 + 1440 * 4, joints: L.joints },
      { line: L.line, kind: 'crossing', at: t0 + 1440 * 2 },
      { line: L.line, kind: 'crossing', at: t0 + 1440 * 3 },
      { line: L.line, kind: 'laydown', at: t0 + 1440 * 4 + 360 },
      { line: L.line, kind: 'survey', at: t0 + 1440 * 5 },
    );
    actual.push(
      { line: L.line, kind: 'startup', at: t0 + 180 },
      { line: L.line, kind: 'lay', t0: t0 + 900, t1: t0 + 1440 * 4 + 360, joints: Math.round(L.joints * 0.94) },
      { line: L.line, kind: 'crossing', at: t0 + 1440 * 2 + 120 },
      { line: L.line, kind: 'laydown', at: t0 + 1440 * 4 + 540 },
      { line: L.line, kind: 'survey', at: t0 + 1440 * 5 + 120 },
    );
  }
  const points = Array.from({ length: 150 }, (_, i) => i * 1440);
  const codes = ['O>PL>PL', 'O>ST>SU', 'MOB', 'DEMOB', 'S>WX>WV'];
  const log = Array.from({ length: 2000 }, (_, i) => ({
    code: codes[i % 5],
    h: 1.2 + (i % 7) * 0.6,
    cause: i % 5 === 4 ? 'Wave' : undefined,
    party: i % 5 === 4 ? 'Neutral' : undefined,
  }));

  const b = bench(
    '2. XLG PLV S-Curve & Vessel Time (24 lines × 150 pts)',
    () => ({ sc: sCurve({ lines, actual, baseline, points }), vt: vesselTimePlv(log) }),
    () => runWithJs(() => ({ sc: sCurve({ lines, actual, baseline, points }), vt: vesselTimePlv(log) })),
  );
  assert.deepEqual(b.wRes.sc, b.jRes.sc, 'PLV S-curve must match 100%');
  assert.deepEqual(b.wRes.vt, b.jRes.vt, 'PLV vesselTimePlv must match 100%');
  assert.ok(b.speedup >= 1.0, `${b.name} expected Rust/WASM >= 1.0x, got ${b.speedup.toFixed(2)}x`);
  passed++;
  results.push(b);
}

// ---------------------------------------------------------------------------
// 3. XLG Vessel Utilisation & HLV Time Breakdown
// ---------------------------------------------------------------------------
{
  const rng = makeRng(903);
  const states = ['work', 'transit', 'standby', 'idle'];
  const vessels = Array.from({ length: 30 }, (_, v) => ({
    id: `V${v + 1}`,
    days: Array.from({ length: 500 }, (_, d) => ({
      day: 100 + d,
      state: d < 15 || d > 480 ? 'idle' : states[Math.floor(rng() * 4)],
    })),
  }));
  const rates = Object.fromEntries(vessels.map((v, i) => [v.id, 40000 + i * 2000]));
  const hlvRows = Array.from({ length: 3000 }, (_, i) => ({
    cls: TIME_CLASSES[i % TIME_CLASSES.length],
    start: i * 150,
    end: i * 150 + 140,
  }));
  const cutoff = 2500 * 150;

  const b = bench(
    '3. XLG Vessel Utilisation & HLV Time (30v × 500d + 3k rows)',
    () => ({ vu: vesselUtilisation({ tracks: { vessels }, period: 7, rates }), hlv: vesselTime({ rows: hlvRows, cutoff }) }),
    () => runWithJs(() => ({ vu: vesselUtilisation({ tracks: { vessels }, period: 7, rates }), hlv: vesselTime({ rows: hlvRows, cutoff }) })),
  );
  assert.deepEqual(b.wRes.vu, b.jRes.vu, 'vesselUtilisation must match 100%');
  assert.deepEqual(b.wRes.hlv, b.jRes.hlv, 'hlvDash vesselTime must match 100%');
  assert.ok(b.speedup >= 1.0, `${b.name} expected Rust/WASM >= 1.0x, got ${b.speedup.toFixed(2)}x`);
  passed++;
  results.push(b);
}

// ---------------------------------------------------------------------------
// 4. XLG WGS84 UTM-to-LatLon & NMI Distance Matrix
// ---------------------------------------------------------------------------
{
  const rng = makeRng(904);
  const N = 120;
  const pts = Array.from({ length: N }, (_, i) => ({
    e: 560000 + (i % 12) * 7500 + rng() * 500,
    n: 1020000 + Math.floor(i / 12) * 9500 + rng() * 500,
    zone: 47,
    south: false,
  }));
  const platforms = utmToLatLonBatch(pts);

  const b = bench(
    '4. XLG Geodesy UTM Batch & Distance Matrix (120×120)',
    () => ({ ll: utmToLatLonBatch(pts), mat: distanceTable(platforms) }),
    () => runWithJs(() => ({ ll: utmToLatLonBatch(pts), mat: distanceTable(platforms) })),
  );
  assert.equal(b.wRes.ll.length, b.jRes.ll.length);
  for (let i = 0; i < N; i++) {
    assert.ok(Math.abs(b.wRes.ll[i].lat - b.jRes.ll[i].lat) <= 1e-9, `lat mismatch at ${i}`);
    assert.ok(Math.abs(b.wRes.ll[i].lon - b.jRes.ll[i].lon) <= 1e-9, `lon mismatch at ${i}`);
  }
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      assert.ok(Math.abs(b.wRes.mat[i][j] - b.jRes.mat[i][j]) <= 1e-6, `dist mismatch at (${i},${j})`);
    }
  }
  assert.ok(b.speedup >= 1.0, `${b.name} expected Rust/WASM >= 1.0x, got ${b.speedup.toFixed(2)}x`);
  passed++;
  results.push(b);
}

// ---------------------------------------------------------------------------
// 5. SchedGen Calendar Holiday & Weather Scanner
// ---------------------------------------------------------------------------
{
  const horizon = 4000;
  const b = bench(
    '5. SchedGen Calendar Builder (4k days, UK + weather)',
    () => buildCalendar({ start: '2025-01-01', hours: 8, region: 'uk', weather: 0.14, horizon, rng: rngOf(42) }),
    () => runWithJs(() => buildCalendar({ start: '2025-01-01', hours: 8, region: 'uk', weather: 0.14, horizon, rng: rngOf(42) })),
  );
  assert.equal(b.wRes.holidays, b.jRes.holidays, 'holidays count must match');
  assert.equal(b.wRes.weatherDays, b.jRes.weatherDays, 'weatherDays count must match');
  assert.equal(b.wRes.name, b.jRes.name, 'calendar name must match');
  assert.deepEqual(Array.from(b.wRes.isWork), Array.from(b.jRes.isWork), 'isWork bitmap must match');
  assert.deepEqual(b.wRes.exceptions, b.jRes.exceptions, 'exceptions list must match');
  assert.ok(b.speedup >= 1.0, `${b.name} expected Rust/WASM >= 1.0x, got ${b.speedup.toFixed(2)}x`);
  passed++;
  results.push(b);
}

// ---------------------------------------------------------------------------
// 6. F212 `analysis-w9` suite verification
// ---------------------------------------------------------------------------
{
  const suiteRows = await runSlvSuite('analysis-w9', { warmup: 1, runs: 3 });
  assert.equal(suiteRows.length, 5, 'analysis-w9 must expose 5 benchmark cases');
  for (const r of suiteRows) {
    assert.equal(r.parityOk, true, `F212 analysis-w9 case ${r.id} parity failed (${r.parityLabel})`);
    const sp = Number(r.digest?.speedup ?? 0);
    assert.ok(sp >= 1.0, `F212 analysis-w9 case ${r.id} speedup ${sp}x < 1.0x`);
  }
  passed++;
  console.log('\nF212 `analysis-w9` suite:');
  for (const r of suiteRows) {
    console.log(`  PASS  ${r.id.padEnd(22)} ${r.parityLabel.padEnd(18)} wasm=${r.digest.wasmMs}ms  js=${r.digest.jsMs}ms`);
  }
}

console.log('\nWave 9 Parity & Speed Summary:');
for (const r of results) {
  console.log(
    `  PASS  ${r.name.padEnd(56)} wasm=${r.wMs.toFixed(3).padStart(7)}ms  js=${r.jMs.toFixed(3).padStart(7)}ms  speedup=${r.speedup.toFixed(2)}x`,
  );
}
console.log(`\nPASS  test-parity-rust-port-w9 (${passed}/6 checks passed, 100% exact parity, all >= 1.0x Rust/WASM speedup)`);
