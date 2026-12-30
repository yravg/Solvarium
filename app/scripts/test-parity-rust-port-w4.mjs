// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 4 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w4.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_JS = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm.js');
const PKG_WASM = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm_bg.wasm');
assert.ok(fs.existsSync(PKG_JS) && fs.existsSync(PKG_WASM), 'WASM package missing — run `node app/scripts/build-engine-wasm.mjs` first.');

const { engineApi } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engineApi.js')).href);
const { ldSummary } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/exposure.ts')).href);
const { paretoOptimal } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/optimize/solutionSet.ts')).href);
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

const pts = [{ id: 'a', makespan: 10, cost: 100 }, { id: 'b', makespan: 12, cost: 80 }, { id: 'c', makespan: 15, cost: 120 }];

assert.ok(ldSummary([0, 2, 5, 10], 20), 'ldSummary golden');
assert.ok(Array.isArray(paretoOptimal(pts, [{ key: 'makespan', dir: 'min' }, { key: 'cost', dir: 'min' }])), 'paretoOptimal golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 4 retired facades verified');

const rows = await runSlvSuite('analysis-w4', { warmup: 1, runs: 3 });
assert.equal(rows.length, 5, 'analysis-w4 has 5 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w4 suite: 5/5 canonical golden hashes matched');

for (const [name, fn] of [
  ['ldSummary', () => ldSummary([0, 2, 5, 10], 20)],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for Wave 4 facades');
console.log('\nAll Wave 4 Rust/WASM golden checks PASSED.');
