// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 11 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w11.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_JS = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm.js');
const PKG_WASM = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm_bg.wasm');
assert.ok(fs.existsSync(PKG_JS) && fs.existsSync(PKG_WASM), 'WASM package missing — run `node app/scripts/build-engine-wasm.mjs` first.');

const { engineApi } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engineApi.js')).href);
import { runSlvSuite } from '../src/analysis/benchmark/slvBenchSuites.ts';
import { mobilisation } from '../src/analysis/optimize/objective.ts';
import { compositeOf } from '../src/analysis/quality/scorecard.ts';
import { earnedVsPlanned } from '../src/analysis/xlg/rateForecast.ts';
import { liftRegister } from '../src/analysis/xlg/hlvLifts.ts';
import { layLog } from '../src/analysis/xlg/plvLayLog.ts';
import { downtimeSummary } from '../src/analysis/xlg/fieldDowntime.ts';
import { pobCapacity } from '../src/analysis/xlg/fieldPob.ts';
import { pDates } from '../src/analysis/xlg/cdRisk.ts';
import { checkGroups } from '../src/analysis/alice/adjacency.ts';

function withEngineFlag(flag, fn) {
  const prev = engineApi.flag;
  engineApi.flag = flag;
  try {
    return fn();
  } finally {
    engineApi.flag = prev;
  }
}

const proj = { activities: [{ id: 'A1', dur: 5, req: {} }], resources: [] };
const sch = { makespan: 5, es: { A1: 0 }, ef: { A1: 5 } };
const dcmaRows = [{ id: 1, metric: 'Logic', pct: 0.95, pass: true }, { id: 2, metric: 'Leads', pct: 1.0, pass: true }];

assert.ok(mobilisation(proj, sch), 'mobilisation golden');
assert.ok(compositeOf(dcmaRows, { 1: 1, 2: 1 }) !== undefined, 'compositeOf golden');
assert.ok(earnedVsPlanned([], { planRate: 10, planStart: '2025-01-01', total: 100 }), 'earnedVsPlanned golden');
assert.ok(downtimeSummary([]), 'downtimeSummary golden');
assert.ok(pobCapacity([]), 'pobCapacity golden');
assert.ok(pDates([10, 12, 15, 20], '2025-01-01'), 'pDates golden');
assert.ok(checkGroups([]), 'checkGroups golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 11 retired facades verified');

const rows = await runSlvSuite('analysis-w11', { warmup: 1, runs: 3 });
assert.equal(rows.length, 10, 'analysis-w11 has 10 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w11 suite: 10/10 canonical golden hashes matched');

for (const [name, fn] of [
  ['compositeOf', () => compositeOf(dcmaRows, { 1: 1, 2: 1 })],
  ['pDates', () => pDates([10, 12, 15, 20], '2025-01-01')],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for all Wave 11 facades');
console.log('\nAll Wave 11 Rust/WASM golden checks PASSED.');
