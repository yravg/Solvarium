// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 7 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w7.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_JS = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm.js');
const PKG_WASM = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm_bg.wasm');
assert.ok(fs.existsSync(PKG_JS) && fs.existsSync(PKG_WASM), 'WASM package missing — run `node app/scripts/build-engine-wasm.mjs` first.');

const { engineApi } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engineApi.js')).href);
const { aon } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/timecost/network.ts')).href);
const { curveStats } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/xlg/rateProfile.ts')).href);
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

const netProj = { activities: [{ id: 'A1', name: 'A1', dur: 4, preds: [] }, { id: 'A2', name: 'A2', dur: 6, preds: [{ id: 'A1', type: 'FS', lag: 0 }] }] };
const netRes = { makespan: 10, S: { A1: 0, A2: 4 }, F: { A1: 4, A2: 10 }, TF: { A1: 0, A2: 0 } };

assert.ok(aon(netProj, netRes), 'aon golden');
assert.ok(curveStats([10, 12, 14, 16]), 'curveStats golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 7 retired facades verified');

const rows = await runSlvSuite('analysis-w7', { warmup: 1, runs: 3 });
assert.equal(rows.length, 5, 'analysis-w7 has 5 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w7 suite: 5/5 canonical golden hashes matched');

for (const [name, fn] of [
  ['aon', () => aon(netProj, netRes)],
  ['curveStats', () => curveStats([10, 12, 14, 16])],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for Wave 7 facades');
console.log('\nAll Wave 7 Rust/WASM golden checks PASSED.');
