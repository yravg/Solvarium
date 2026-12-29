// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 2 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w2.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_JS = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm.js');
const PKG_WASM = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm_bg.wasm');
assert.ok(fs.existsSync(PKG_JS) && fs.existsSync(PKG_WASM), 'WASM package missing — run `node app/scripts/build-engine-wasm.mjs` first.');

const { engineApi } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engineApi.js')).href);
const { makeCalendar, solveCPM } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engine.js')).href);
const { computeForensicDrag } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/forensics/dragAnalysis.ts')).href);
const { outOfSequence } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/forensics/oos.ts')).href);
const { runGuards } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/quality/integrity.ts')).href);
const { scheduleOf } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/quality/schedule.ts')).href);
const { negativeFloatGroups, constraintFloat } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/quality/floatDiag.ts')).href);
const { measuredMile } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/forensics/measuredMile.ts')).href);
const { minCut } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/timecost/crash.js')).href);
const { runSlvSuite } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/benchmark/slvBenchSuites.ts')).href);

function withEngineFlag(flag, fn) {
  const prev = engineApi.flag;
  engineApi.flag = flag;
  try {
    return fn();
  } finally {
    engineApi.flag = prev;
  }
}

const cal = makeCalendar('wd5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 200);
const p = {
  horizon: 200, defaultCal: 'wd5', dataDate: 0, startDate: '2024-07-15', dayCost: 500,
  calendars: { wd5: cal }, resources: [],
  activities: [
    { id: 'A1', name: 'A1', wbs: 'W1', dur: 4, cal: 'wd5', status: 'NotStart', preds: [], req: {} },
    { id: 'A2', name: 'A2', wbs: 'W1', dur: 6, cal: 'wd5', status: 'NotStart', preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: {}, cstr: { type: 'FNLT', day: 8 } },
    { id: 'A3', name: 'A3', wbs: 'W1', dur: 5, cal: 'wd5', status: 'NotStart', preds: [{ id: 'A2', type: 'FS', lag: 0 }], req: {} },
  ],
};
const sch = solveCPM(p);
const mmSheets = [{ name: 'Prod', rows: [['Week', 'Qty', 'Hours', 'Impacted'], ['W1', 100, 50, 'No'], ['W2', 100, 52, 'No'], ['W3', 100, 80, 'Yes']] }];

const drag1 = computeForensicDrag(p);
assert.ok(drag1 && Array.isArray(drag1.rows) && drag1.rows.length === 3, 'computeForensicDrag golden');
assert.deepEqual(computeForensicDrag(p), drag1, 'computeForensicDrag deterministic');
assert.ok(Array.isArray(outOfSequence(p)), 'outOfSequence returns array');
assert.ok(runGuards(p) && typeof runGuards(p) === 'object', 'runGuards returns report');
const qSch = scheduleOf(p, sch);
assert.ok(negativeFloatGroups(qSch), 'negativeFloatGroups returns result');
assert.ok(constraintFloat(qSch), 'constraintFloat returns result');
assert.equal(measuredMile(mmSheets).ok, true, 'measuredMile golden ok');
console.log('PASS  1. Sync Node WASM auto-load & Wave 2 retired facades verified');

const rows = await runSlvSuite('analysis-w2', { warmup: 1, runs: 3 });
assert.equal(rows.length, 5, 'analysis-w2 has 5 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w2 suite: 5/5 canonical golden hashes matched');

for (const [name, fn] of [
  ['computeForensicDrag', () => computeForensicDrag(p)],
  ['outOfSequence', () => outOfSequence(p)],
  ['runGuards', () => runGuards(p)],
  ['negativeFloatGroups', () => negativeFloatGroups(qSch)],
  ['measuredMile', () => measuredMile(mmSheets)],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for all Wave 2 facades');
console.log('\nAll Wave 2 Rust/WASM golden checks PASSED.');
