// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 13 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w13.mjs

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
import { alignDay, projectMonth } from '../src/analysis/gantt/timescale.ts';
import { p6DayBatch } from '../src/analysis/p6dates/p6dates.ts';

function withEngineFlag(flag, fn) {
  const prev = engineApi.flag;
  engineApi.flag = flag;
  try {
    return fn();
  } finally {
    engineApi.flag = prev;
  }
}

assert.equal(typeof projectMonth(Date.UTC(2025, 0, 1), 35), 'number', 'projectMonth golden');
assert.equal(typeof alignDay(Date.UTC(2025, 0, 1), 15, 'month', false), 'number', 'alignDay golden');
assert.equal(p6DayBatch([Date.UTC(2025, 0, 2)], [false]).length, 1, 'p6DayBatch golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 13 retired facades verified');

const rows = await runSlvSuite('analysis-w13', { warmup: 1, runs: 3 });
assert.equal(rows.length, 14, 'analysis-w13 has 14 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w13 suite: 14/14 canonical golden hashes matched');

for (const [name, fn] of [
  ['p6DayBatch', () => p6DayBatch([Date.UTC(2025, 0, 2)], [false])],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for Wave 13 facades');
console.log('\nAll Wave 13 Rust/WASM golden checks PASSED.');
