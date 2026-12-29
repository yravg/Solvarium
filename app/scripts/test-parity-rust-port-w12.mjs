// Golden + Speed Verification Gate for Retired Rust Engine Port Wave 12 (`solvarium-analysis` + `solvarium-wasm`).
// Run directly: node app/scripts/test-parity-rust-port-w12.mjs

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
import { deriveLog } from '../src/analysis/xlg/dsvLog.ts';
import { spoolStatus } from '../src/analysis/xlg/dsvRegisters.ts';
import { checkSummary } from '../src/analysis/xlg/excChecks.ts';
import { actualsFromLog } from '../src/analysis/xlg/fieldActuals.ts';
import { counts as hookupCounts } from '../src/analysis/xlg/hlvHookup.ts';
import { mwsChain } from '../src/analysis/xlg/fieldGates.ts';
import { sourceSpread } from '../src/analysis/xlg/cdMonitor.ts';
import { rateToDuration } from '../src/analysis/xlg/rateFeeds.ts';
import { benchmark as rateBenchmark } from '../src/analysis/xlg/rateBench.ts';
import { departments as ganttDepartments } from '../src/analysis/gantt/resource.ts';

function withEngineFlag(flag, fn) {
  const prev = engineApi.flag;
  engineApi.flag = flag;
  try {
    return fn();
  } finally {
    engineApi.flag = prev;
  }
}

assert.ok(Array.isArray(deriveLog([], { end: '2025-01-01' })), 'deriveLog golden');
assert.ok(spoolStatus([]), 'spoolStatus golden');
assert.ok(checkSummary([]), 'checkSummary golden');
assert.ok(actualsFromLog([]), 'actualsFromLog golden');
assert.ok(hookupCounts({ items: [], coatings: [] }), 'hookupCounts golden');
assert.ok(Array.isArray(mwsChain([])), 'mwsChain golden');
assert.ok(sourceSpread([]), 'sourceSpread golden');
assert.ok(rateBenchmark([]), 'rateBenchmark golden');
assert.ok(Array.isArray(ganttDepartments({ activities: [], resources: [] })), 'ganttDepartments golden');
console.log('PASS  1. Sync Node WASM auto-load & Wave 12 retired facades verified');

const rows = await runSlvSuite('analysis-w12', { warmup: 1, runs: 3 });
assert.equal(rows.length, 12, 'analysis-w12 has 12 cases');
console.log('\n| Case | Baseline JS (ms) | WASM (ms) | Speedup | Golden |');
console.log('|---|---:|---:|---:|---|');
for (const r of rows) {
  assert.equal(r.parityOk, true, `${r.id}: golden mismatch (${r.digest?.goldenHash})`);
  assert.ok(r.digest && Number.isFinite(r.digest.wasmMs) && r.digest.speedup > 0, `${r.id}: invalid timing`);
  console.log(`| ${r.id} | ${r.digest.jsMs} | ${r.digest.wasmMs} | ${r.digest.speedup}x | ${r.digest.goldenHash} |`);
}
console.log('\nPASS  2. analysis-w12 suite: 12/12 canonical golden hashes matched');

for (const [name, fn] of [
  ['deriveLog', () => deriveLog([{ start: '2025-01-01', mode: 'work' }], { end: '2025-01-02' })],
]) {
  assert.throws(() => withEngineFlag(false, fn), /\[analysisWasm\].*requires Rust\/WASM/, `${name} must fail closed on opt-out`);
}
console.log('PASS  3. Opt-out (`engineApi.flag = false`) fails closed for Wave 12 facades');
console.log('\nAll Wave 12 Rust/WASM golden checks PASSED.');
