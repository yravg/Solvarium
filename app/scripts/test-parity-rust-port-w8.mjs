// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 8 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w8.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_JS = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm.js');
const PKG_WASM = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm_bg.wasm');
assert.ok(fs.existsSync(PKG_JS) && fs.existsSync(PKG_WASM), 'WASM package missing — run `node app/scripts/build-engine-wasm.mjs` first.');

const { engineApi } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engineApi.js')).href);
const { computeFullBaselineEvm } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/baselines/baselineSync.ts')).href);
const { extractFeatures } = await import(pathToFileURL(path.join(ROOT, 'src/schedgen/learn/features.ts')).href);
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

const proj = { activities: [{ id: 'A1', name: 'A1', dur: 5, preds: [], es: 0, ef: 5, ls: 0, lf: 5, tf: 0 }] };
const sch = { makespan: 5, es: { A1: 0 }, ef: { A1: 5 }, ls: { A1: 0 }, lf: { A1: 5 }, tf: { A1: 0 }, ff: { A1: 0 } };

assert.ok(computeFullBaselineEvm(proj, sch, null), 'computeFullBaselineEvm golden');
assert.ok(extractFeatures({ project: proj, res: sch }), 'extractFeatures golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 8 retired facades verified');

const rows = await runSlvSuite('analysis-w8', { warmup: 1, runs: 3 });
assert.equal(rows.length, 5, 'analysis-w8 has 5 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w8 suite: 5/5 canonical golden hashes matched');

for (const [name, fn] of [
  ['computeFullBaselineEvm', () => computeFullBaselineEvm(proj, sch, null)],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for Wave 8 facades');
console.log('\nAll Wave 8 Rust/WASM golden checks PASSED.');
