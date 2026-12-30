// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 5 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w5.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_JS = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm.js');
const PKG_WASM = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm_bg.wasm');
assert.ok(fs.existsSync(PKG_JS) && fs.existsSync(PKG_WASM), 'WASM package missing — run `node app/scripts/build-engine-wasm.mjs` first.');

const { engineApi } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engineApi.js')).href);
const { stockCheck } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/alice/materials.ts')).href);
const { manpowerPeak } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/reports/controlKpis.ts')).href);
const { computeWbsTreeRollups } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/wbs/wbsRollups.ts')).href);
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

const matProj = { activities: [{ id: 'A1', dur: 5, materials: { steel: 10 } }], materials: [{ id: 'steel', initial: 5, deliveries: [{ day: 2, qty: 10 }] }] };
const matSch = { makespan: 10, es: { A1: 0 }, ef: { A1: 5 } };
const wbsProj = { activities: [{ id: 'A1', wbs: 'W1', dur: 5, cost: 100 }], wbs: [{ id: 'W1', name: 'W1', parent: null }] };
const mpInput = { resources: [{ id: 'R1', name: 'Crew', cap: 10 }], usage: { R1: [4, 6, 8, 5, 2] }, startIso: '2024-07-15', fromDay: 0, days: 5 };

assert.ok(stockCheck(matProj, matSch), 'stockCheck golden');
assert.ok(manpowerPeak(mpInput), 'manpowerPeak golden');
assert.ok(computeWbsTreeRollups(wbsProj, matSch), 'computeWbsTreeRollups golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 5 retired facades verified');

const rows = await runSlvSuite('analysis-w5', { warmup: 1, runs: 3 });
assert.equal(rows.length, 5, 'analysis-w5 has 5 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w5 suite: 5/5 canonical golden hashes matched');

for (const [name, fn] of [
  ['manpowerPeak', () => manpowerPeak(mpInput)],
  ['computeWbsTreeRollups', () => computeWbsTreeRollups(wbsProj, matSch)],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for Wave 5 facades');
console.log('\nAll Wave 5 Rust/WASM golden checks PASSED.');
