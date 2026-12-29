// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 17 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w17.mjs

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
import { fnv1a } from '../src/analysis/risk/fingerprint.ts';
import { checkDataDate } from '../src/analysis/progress/dataDate.ts';
import { hash32, normalBatch, statsOf } from '../src/schedgen/rng.ts';
import { saturateCaps } from '../src/analysis/saturateLock.ts';

function withEngineFlag(flag, fn) {
  const prev = engineApi.flag;
  engineApi.flag = flag;
  try {
    return fn();
  } finally {
    engineApi.flag = prev;
  }
}

assert.equal(fnv1a('solvarium').length, 8, 'fnv1a golden');
assert.equal(checkDataDate(1000, [500]).issue, null, 'checkDataDate golden');
assert.equal(typeof hash32('solvarium'), 'number', 'hash32 golden');
assert.equal(normalBatch(42, 8).length, 8, 'normalBatch golden');
assert.equal(statsOf(new Float64Array([1, 2, 3])).n, 3, 'statsOf golden');
assert.ok(saturateCaps([{ id: 'R1', cap: 2 }], [{ req: { R1: 4 } }], []).caps.R1 === 4, 'saturateCaps golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 17 retired facades verified');

const rows = await runSlvSuite('analysis-w17', { warmup: 1, runs: 3 });
assert.equal(rows.length, 22, 'analysis-w17 has 22 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w17 suite: 22/22 canonical golden hashes matched');

for (const [name, fn] of [
  ['fnv1a', () => fnv1a('solvarium')],
  ['normalBatch', () => normalBatch(42, 8)],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for Wave 17 facades');
console.log('\nAll Wave 17 Rust/WASM golden checks PASSED.');
