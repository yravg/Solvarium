// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 3 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w3.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_JS = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm.js');
const PKG_WASM = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm_bg.wasm');
assert.ok(fs.existsSync(PKG_JS) && fs.existsSync(PKG_WASM), 'WASM package missing — run `node app/scripts/build-engine-wasm.mjs` first.');

const { engineApi } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engineApi.js')).href);
const { checkMatrix, spearman } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/correlate.ts')).href);
const { monthlyWorkability } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/weather.ts')).href);
const { histogram } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/risk/sensitivity.ts')).href);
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

const hindcast = Array.from({ length: 48 }, (_, i) => ({ year: 2023, month: 1, day: 1 + (i >> 3), hour: (i % 8) * 3, hs: 1.0 + (i % 3) * 0.4, wind: 8 }));
const samples = Float64Array.from({ length: 100 }, (_, i) => 100 + i);

assert.ok(checkMatrix([[1, 0.5], [0.5, 1]]), 'checkMatrix golden');
assert.ok(Math.abs(spearman([1, 2, 3, 4], [1, 2, 3, 4]) - 1) < 1e-9, 'spearman golden');
assert.equal(monthlyWorkability(hindcast, { hsMax: 2.0 }).length, 12, 'monthlyWorkability 12 months');
assert.ok(histogram({ finish: [samples] }, 0, 10), 'histogram golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 3 retired facades verified');

const rows = await runSlvSuite('analysis-w3', { warmup: 1, runs: 3 });
assert.equal(rows.length, 6, 'analysis-w3 has 6 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w3 suite: 6/6 canonical golden hashes matched');

for (const [name, fn] of [
  ['checkMatrix', () => checkMatrix([[1, 0.5], [0.5, 1]])],
  ['monthlyWorkability', () => monthlyWorkability(hindcast, { hsMax: 2.0 })],
  ['histogram', () => histogram({ finish: [samples] }, 0, 10)],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for all Wave 3 facades');
console.log('\nAll Wave 3 Rust/WASM golden checks PASSED.');
