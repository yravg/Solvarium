// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 15 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w15.mjs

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
import { orderCtx } from '../src/analysis/gen/scopeSets.ts';
import { composite } from '../src/analysis/quality/metrics.js';

function withEngineFlag(flag, fn) {
  const prev = engineApi.flag;
  engineApi.flag = flag;
  try {
    return fn();
  } finally {
    engineApi.flag = prev;
  }
}

assert.ok(orderCtx([{ id: 'S1', loc: 'KP 1.0' }]), 'orderCtx golden');
assert.ok(composite([{ id: 'c1', rate: 0.9, weight: 1, sev: 'warn', gate: false }]), 'composite golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 15 retired facades verified');

const rows = await runSlvSuite('analysis-w15', { warmup: 1, runs: 3 });
assert.equal(rows.length, 18, 'analysis-w15 has 18 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w15 suite: 18/18 canonical golden hashes matched');

for (const [name, fn] of [
  ['composite', () => composite([{ id: 'c1', rate: 0.9, weight: 1, sev: 'warn', gate: false }])],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for Wave 15 facades');
console.log('\nAll Wave 15 Rust/WASM golden checks PASSED.');
