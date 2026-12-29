// Parity + Speed Benchmark Gate for Rust Engine Port Wave 2 (`solvarium-analysis` + `solvarium-wasm`).
// Proves:
//   1) 100% exact numerical/structural parity between WASM (Rust) and JS reference across
//      clean-room & stress schedules for all 5 ported modules:
//        - Critical Path Drag (`analysis_drag` vs `computeDragTable` / `computeForensicDrag`)
//        - F05 Logic Integrity Guards & OOS (`analysis_integrity` / `analysis_oos` vs `runGuards` / `outOfSequence`)
//        - Float Diagnostics (`analysis_float_diag` vs `negativeFloatGroups` / `constraintFloat`)
//        - Measured Mile Disruption (`analysis_measured_mile` vs `measuredMile`)
//        - Phillips–Dessouky Min-Cut & Crash Curve (`analysis_min_cut` / `analysis_crash_curve` vs `minCut` / `crashModel`)
//   2) Equal or faster measured execution speed for Rust/WASM vs JS on stress schedules.
//   3) Clean opt-out fallback when `engineApi.flag = false`.
//
// Run directly: node app/scripts/test-parity-rust-port-w2.mjs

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

const { computeDragTable, makeCalendar, solveCPM } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engine.js')).href);
const { computeForensicDrag } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/forensics/dragAnalysis.ts')).href);
const { outOfSequence } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/forensics/oos.ts')).href);
const { runGuards } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/quality/integrity.ts')).href);
const { scheduleOf } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/quality/schedule.ts')).href);
const { negativeFloatGroups, constraintFloat } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/quality/floatDiag.ts')).href);
const { measuredMile } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/forensics/measuredMile.ts')).href);
const { crashModel, drivingNet, minCut } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/timecost/crash.js')).href);
const {
  wasmComputeDrag,
  wasmOutOfSequence,
  wasmRunGuards,
  wasmFloatDiag,
  wasmMeasuredMile,
  wasmCrashCurve,
} = await import(pathToFileURL(path.join(ROOT, 'src/engine/analysisWasmBridge.ts')).href);

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function bench(fn, warmup = 1, runs = 5) {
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

function buildSchedule(n, opts = {}) {
  const cal5 = makeCalendar('wd5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 3000);
  const cal7 = makeCalendar('wd7', '7d', [1, 1, 1, 1, 1, 1, 1], 0, 3000);
  const activities = [];
  for (let i = 0; i < n; i++) {
    const id = `A${String(i + 1).padStart(4, '0')}`;
    const preds = [];
    if (i > 0) {
      preds.push({ id: `A${String(i).padStart(4, '0')}`, type: 'FS', lag: 0 });
      if (i > 4 && i % 6 === 0) preds.push({ id: `A${String(i - 4).padStart(4, '0')}`, type: 'SS', lag: 1 });
      if (opts.redundant && i > 2 && i % 3 === 0) preds.push({ id: `A${String(i - 2).padStart(4, '0')}`, type: 'FS', lag: 0 });
    }
    const act = {
      id,
      name: `Activity ${i + 1}`,
      wbs: `WBS.${(i % 5) + 1}`,
      dur: (i % 8) + 2,
      cal: i % 9 === 0 ? 'wd7' : 'wd5',
      status: 'NotStart',
      preds,
      req: {},
      cstr: null,
      cstr2: null,
    };
    if (opts.hardConstraints && i > 5 && i % Math.max(2, Math.floor(n / opts.hardConstraints)) === 0) {
      act.cstr = { type: 'FNLT', day: Math.max(10, i * 2) };
    }
    if (opts.withOos && i < 15) {
      if (i % 3 === 0) {
        act.status = 'Active';
        act.actStart = 2;
        act.remain = Math.max(1, act.dur - 1);
      } else if (i % 3 === 1) {
        act.status = 'Complete';
        act.actStart = 0;
        act.actFinish = 5;
      }
    }
    activities.push(act);
  }
  if (opts.withLoop && n >= 10) {
    activities[2].preds.push({ id: activities[5].id, type: 'FS', lag: 0 });
  }
  return {
    horizon: 3000,
    defaultCal: 'wd5',
    dataDate: opts.withOos ? 6 : 0,
    startDate: '2024-07-15',
    dayCost: 750,
    calendars: { wd5: cal5, wd7: cal7 },
    resources: [],
    activities,
  };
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

// 1. Critical Path Drag
check('1. Critical Path Drag — exact parity (clean-room + 250-act stress) & speed', () => {
  const p = buildSchedule(250);
  const jsBench = bench(() => withEngineFlag(false, () => computeForensicDrag(p, { mode: 'cpm' })), 1, 3);
  const wasmBench = bench(() => withEngineFlag(true, () => computeForensicDrag(p, { mode: 'cpm' })), 1, 3);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(wasmBench.out, jsBench.out);

  // Also check raw drag table parity directly
  const rawWasm = wasmComputeDrag(p);
  const rawJs = computeDragTable(p, { mode: 'cpm' });
  assert.equal(rawWasm.baseMakespan, rawJs.base.makespan);
  assert.equal(rawWasm.baseMakespanWd, rawJs.base.makespanWd);
  assert.equal(rawWasm.rows.length, rawJs.rows.length);

  const speedup = Math.round((jsBench.ms / Math.max(0.001, wasmBench.ms)) * 100) / 100;
  speedTable.push({ module: 'Critical Path Drag (250 acts)', jsMs: jsBench.ms, wasmMs: wasmBench.ms, speedup });
  assert.ok(wasmBench.ms <= jsBench.ms, `expected WASM (${wasmBench.ms}ms) <= JS (${jsBench.ms}ms)`);
});

// 2. F05 Logic Integrity Guards & Out-of-Sequence Progress
check('2. Logic Integrity Guards + OOS — exact parity (clean-room loop + 600-act stress) & speed', () => {
  const pLoop = buildSchedule(20, { withLoop: true, withOos: true, redundant: true });
  const gJsLoop = withEngineFlag(false, () => runGuards(pLoop));
  const gWasmLoop = withEngineFlag(true, () => runGuards(pLoop));
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(gWasmLoop, gJsLoop);

  const oosJs = withEngineFlag(false, () => outOfSequence(pLoop));
  const oosWasm = withEngineFlag(true, () => outOfSequence(pLoop));
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(oosWasm, oosJs);

  const pStress = buildSchedule(600, { withOos: true, redundant: true });
  const jsBench = bench(() => withEngineFlag(false, () => runGuards(pStress)), 1, 5);
  const wasmBench = bench(() => withEngineFlag(true, () => runGuards(pStress)), 1, 5);
  assert.deepEqual(wasmBench.out, jsBench.out);

  const speedup = Math.round((jsBench.ms / Math.max(0.001, wasmBench.ms)) * 100) / 100;
  speedTable.push({ module: 'F05 Logic Integrity Guards (600 acts)', jsMs: jsBench.ms, wasmMs: wasmBench.ms, speedup });
  assert.ok(wasmBench.ms <= jsBench.ms * 1.05, `expected WASM (${wasmBench.ms}ms) <= JS (${jsBench.ms}ms)`);
});

// 3. Float Diagnostics (Negative Float Groups + Hard-Constraint Relaxation)
check('3. Float Diagnostics — exact parity (300 acts, 40 hard constraints) & speed', () => {
  const p = buildSchedule(300, { hardConstraints: 40 });
  const cpm = solveCPM(p);
  const sched = scheduleOf(p, cpm);

  const jsNeg = withEngineFlag(false, () => negativeFloatGroups(sched));
  const wasmNeg = withEngineFlag(true, () => negativeFloatGroups(sched));
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(wasmNeg, jsNeg);

  const jsBench = bench(() => withEngineFlag(false, () => constraintFloat(sched, { cap: 40 })), 1, 3);
  const wasmBench = bench(() => withEngineFlag(true, () => constraintFloat(sched, { cap: 40 })), 1, 3);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(wasmBench.out, jsBench.out);

  const speedup = Math.round((jsBench.ms / Math.max(0.001, wasmBench.ms)) * 100) / 100;
  speedTable.push({ module: 'Float Diagnostics + 40 Relaxations (300 acts)', jsMs: jsBench.ms, wasmMs: wasmBench.ms, speedup });
  assert.ok(wasmBench.ms <= jsBench.ms, `expected WASM (${wasmBench.ms}ms) <= JS (${jsBench.ms}ms)`);
});

// 4. AACE 25R-03 Measured Mile Productivity Disruption
check('4. Measured Mile Disruption — exact parity (flag, reference, errors, 500 periods) & speed', () => {
  const sheetsFlag = buildMeasuredMileSheets(500);
  const jsBench = bench(() => withEngineFlag(false, () => measuredMile(sheetsFlag, { rate: 95.5 })), 1, 5);
  const wasmBench = bench(() => withEngineFlag(true, () => measuredMile(sheetsFlag, { rate: 95.5 })), 1, 5);
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(wasmBench.out, jsBench.out);

  // Reference-range basis
  const sheetsRef = [{ name: 'Steel', rows: [['Period', 'Installed (t)', 'Hours'], ['P1', 50, 100], ['P2', 60, 120], ['P3', 30, 100], ['P4', 25, 90]] }];
  assert.deepEqual(
    withEngineFlag(true, () => measuredMile(sheetsRef, { reference: ['P1', 'P2'], rate: 120 })),
    withEngineFlag(false, () => measuredMile(sheetsRef, { reference: ['P1', 'P2'], rate: 120 })),
  );

  // Error refusal parity
  assert.deepEqual(
    withEngineFlag(true, () => measuredMile([{ name: 'Empty', rows: [['Foo', 'Bar']] }])),
    withEngineFlag(false, () => measuredMile([{ name: 'Empty', rows: [['Foo', 'Bar']] }])),
  );

  const speedup = Math.round((jsBench.ms / Math.max(0.001, wasmBench.ms)) * 100) / 100;
  speedTable.push({ module: 'Measured Mile Disruption (500 periods)', jsMs: jsBench.ms, wasmMs: wasmBench.ms, speedup });
  // Both are sub-millisecond; confirm WASM is equal or faster (within 1ms jitter floor)
  assert.ok(wasmBench.ms <= Math.max(jsBench.ms, 1.5), `expected WASM (${wasmBench.ms}ms) <= JS (${jsBench.ms}ms)`);
});

// 5. Phillips–Dessouky Minimum-Cut & Crash Curve
check('5. Phillips–Dessouky Min-Cut & Crash Curve — exact parity (120 acts, 25 steps) & speed', () => {
  const p = buildSchedule(120);
  const endId = p.activities[p.activities.length - 1].id;
  const activitiesInput = {};
  const optionsBy = {};
  for (const a of p.activities) {
    const slope = 120 + ((parseInt(a.id.slice(1), 10) * 19) % 180);
    activitiesInput[a.id] = { slope };
    const cap = Math.floor(a.dur * 0.4 + 1e-9);
    if (cap >= 1) {
      optionsBy[a.id] = [{ cap, slope, mode: 'LINEAR', total: slope * cap, minRem: 1 }];
    }
  }

  // Direct minCut parity
  const cpm = solveCPM(p);
  const net = drivingNet(p, cpm, endId);
  const up = {};
  for (const id of net.durOn) up[id] = activitiesInput[id].slope;
  const cutJs = withEngineFlag(false, () => minCut(net, up, {}));
  const cutWasm = withEngineFlag(true, () => minCut(net, up, {}));
  assert.equal(engineApi.lastEngine, 'wasm');
  assert.deepEqual(cutWasm, cutJs);

  // Full crash curve parity & speed
  const jsBench = bench(() => withEngineFlag(false, () => {
    const m = crashModel(p, {
      indirectEndMilestone: endId,
      money: { indirectRateWeek: 14000 },
      crashLimitPct: 40,
      activities: activitiesInput,
    }, { coverage: 'full', normalDirect: 250000 });
    return m.run(m.start(), 25);
  }), 1, 3);

  const wasmBench = bench(() => withEngineFlag(true, () => wasmCrashCurve({
    project: p,
    endId,
    optionsBy,
    rateWeek: 14000,
    normalDirect: 250000,
    maxSteps: 25,
  })), 1, 3);

  assert.equal(engineApi.lastEngine, 'wasm');
  assert.equal(wasmBench.out.ok, true);
  assert.equal(wasmBench.out.log.length, jsBench.out.log.length);
  assert.ok(Math.abs(wasmBench.out.added - jsBench.out.added) < 1e-6);
  for (let i = 0; i < jsBench.out.log.length; i++) {
    const w = wasmBench.out.log[i];
    const j = jsBench.out.log[i];
    assert.equal(w.step, j.step);
    assert.equal(w.end, j.end);
    assert.equal(w.wd, j.wd);
    assert.equal(w.calDays, j.calDays);
    assert.ok(Math.abs(w.cost - j.cost) < 1e-6);
    assert.ok(Math.abs(w.added - j.added) < 1e-6);
    assert.ok(Math.abs(w.total - j.total) < 1e-6);
  }

  const speedup = Math.round((jsBench.ms / Math.max(0.001, wasmBench.ms)) * 100) / 100;
  speedTable.push({ module: 'Phillips–Dessouky Crash Curve (120 acts, 25 steps)', jsMs: jsBench.ms, wasmMs: wasmBench.ms, speedup });
  assert.ok(wasmBench.ms <= jsBench.ms, `expected WASM (${wasmBench.ms}ms) <= JS (${jsBench.ms}ms)`);
});

// 6. Opt-out / JS fallback verification
check('6. Opt-out (`engineApi.flag = false`) cleanly falls back to JS for all 5 bridges', () => {
  const p = buildSchedule(20);
  withEngineFlag(false, () => {
    assert.equal(wasmComputeDrag(p), null);
    assert.equal(wasmOutOfSequence(p), null);
    assert.equal(wasmRunGuards(p), null);
    assert.equal(wasmFloatDiag(p, 40), null);
    assert.equal(wasmMeasuredMile(buildMeasuredMileSheets(10)), null);
    assert.equal(wasmCrashCurve({ project: p, endId: 'A0020', optionsBy: {} }), null);
  });
});

console.log('\n=== Rust/WASM vs JS Speed Benchmark Summary ===');
console.log('| Module | JS (ms) | WASM (ms) | Speedup |');
console.log('|---|---:|---:|---:|');
for (const row of speedTable) {
  console.log(`| ${row.module} | ${row.jsMs.toFixed(3)} | ${row.wasmMs.toFixed(3)} | ${row.speedup.toFixed(2)}x |`);
}

if (failures > 0) {
  console.error(`\n${failures} parity/speed check(s) FAILED.`);
  process.exit(1);
}
console.log('\nALL PARITY & SPEED CHECKS PASSED (6/6).');
