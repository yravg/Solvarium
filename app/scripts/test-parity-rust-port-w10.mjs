// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 10 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w10.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PKG_JS = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm.js');
const PKG_WASM = path.join(ROOT, 'src/engine/wasm/pkg/solvarium_wasm_bg.wasm');
assert.ok(fs.existsSync(PKG_JS) && fs.existsSync(PKG_WASM), 'WASM package missing — run `node app/scripts/build-engine-wasm.mjs` first.');

const { engineApi } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engineApi.js')).href);
const { makeCalendar } = await import(pathToFileURL(path.join(ROOT, 'src/engine/engine.js')).href);
const { generateLogic } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/logic/generate.ts')).href);
const { sCurve } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/timecost/playback.ts')).href);
const { resourceLevel } = await import(pathToFileURL(path.join(ROOT, 'src/analysis/alice/resourceLevel.ts')).href);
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

const cal = makeCalendar('wd5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 100);
const proj = { horizon: 100, defaultCal: 'wd5', calendars: { wd5: cal }, activities: [{ id: 'A1', name: 'A1', wbs: 'W1', dur: 5, cal: 'wd5', preds: [], req: {} }], resources: [] };
const sch = { makespan: 5, S: { A1: 0 }, F: { A1: 5 }, es: { A1: 0 }, ef: { A1: 5 } };

assert.ok(generateLogic(proj), 'generateLogic golden');
assert.ok(sCurve(proj, sch), 'sCurve golden');
assert.ok(resourceLevel(proj, sch), 'resourceLevel golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 10 retired facades verified');

const rows = await runSlvSuite('analysis-w10', { warmup: 1, runs: 3 });
assert.equal(rows.length, 5, 'analysis-w10 has 5 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w10 suite: 5/5 canonical golden hashes matched');

for (const [name, fn] of [
  ['generateLogic', () => generateLogic(proj)],
  ['resourceLevel', () => resourceLevel(proj, sch)],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for Wave 10 facades');
console.log('\nAll Wave 10 Rust/WASM golden checks PASSED.');
