// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 16 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w16.mjs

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
import { hoursToDays } from '../src/analysis/alice/formula.ts';
import { ldTotal } from '../src/analysis/reports/ldShare.ts';
import { rollingRate } from '../src/analysis/xlg/plvKp.ts';

function withEngineFlag(flag, fn) {
  const prev = engineApi.flag;
  engineApi.flag = flag;
  try {
    return fn();
  } finally {
    engineApi.flag = prev;
  }
}

assert.equal(hoursToDays(16, 8), 2, 'hoursToDays golden');
assert.equal(ldTotal([100, 200], { cap: 250 }), 250, 'ldTotal golden');
assert.ok(rollingRate([{ date: 10, joints: 50 }], 10, 7), 'rollingRate golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 16 retired facades verified');

const rows = await runSlvSuite('analysis-w16', { warmup: 1, runs: 3 });
assert.equal(rows.length, 24, 'analysis-w16 has 24 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w16 suite: 24/24 canonical golden hashes matched');

for (const [name, fn] of [
  ['hoursToDays', () => hoursToDays(16, 8)],
  ['ldTotal', () => ldTotal([100, 200], { cap: 250 })],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for Wave 16 facades');
console.log('\nAll Wave 16 Rust/WASM golden checks PASSED.');
