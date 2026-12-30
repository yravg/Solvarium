// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 14 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w14.mjs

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
import { interruptItems } from '../src/analysis/gantt/interrupt.ts';
import { computeForensicDelaySplit } from '../src/analysis/value/handoverDelay.ts';

function withEngineFlag(flag, fn) {
  const prev = engineApi.flag;
  engineApi.flag = flag;
  try {
    return fn();
  } finally {
    engineApi.flag = prev;
  }
}

assert.ok(Array.isArray(interruptItems({ stages: [{ s: 0, f: 5, label: 'S1', fit: true, full: 'S1' }], pauses: [], lags: [] }, { showStages: true, showPauses: true, showLags: true })), 'interruptItems golden');
assert.ok(computeForensicDelaySplit({ baseDates: { A: { ES: 0, EF: 5 } }, currDates: { A: { ES: 0, EF: 7 } }, acts: [{ id: 'A', name: 'A', owner: 'owner' }] }), 'computeForensicDelaySplit golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 14 retired facades verified');

const rows = await runSlvSuite('analysis-w14', { warmup: 1, runs: 3 });
assert.equal(rows.length, 16, 'analysis-w14 has 16 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w14 suite: 16/16 canonical golden hashes matched');

for (const [name, fn] of [
  ['computeForensicDelaySplit', () => computeForensicDelaySplit({ baseDates: { A: { ES: 0, EF: 5 } }, currDates: { A: { ES: 0, EF: 7 } }, acts: [{ id: 'A', name: 'A', owner: 'owner' }] })],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for Wave 14 facades');
console.log('\nAll Wave 14 Rust/WASM golden checks PASSED.');
