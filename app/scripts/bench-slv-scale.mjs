import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runSlvScaleBench } from '../src/engine/slvBench.js';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, '..', 'src', 'engine', 'wasm', 'pkg');
if (!existsSync(join(pkg, 'solvarium_wasm_bg.wasm'))) {
  console.log('FAIL  WASM package not built; run node scripts/build-engine-wasm.mjs');
  process.exit(1);
}
const mod = await import(pathToFileURL(join(pkg, 'solvarium_wasm.js')).href);
mod.initSync({ module: readFileSync(join(pkg, 'solvarium_wasm_bg.wasm')) });

const report = await runSlvScaleBench({ sizes: [1000, 10000, 35000], seed: 42, wasm: mod });
console.log('SLV Scale Benchmark (Rust WASM ScaleArena vs JS Oracle):');
for (const r of report.rows) {
  console.log(
    `  ${String(r.activities).padStart(6)} acts | ${String(r.links).padStart(6)} links | ` +
    `WASM CPM ${String(r.wasmCpmMs).padStart(7)} ms | JS Oracle ${String(r.jsOracleMs).padStart(7)} ms | ` +
    `SLV1 RT ${String(r.slvRoundtripMs).padStart(7)} ms (${(r.slvBytesLen / 1024).toFixed(1)} KB) | ` +
    `match=${r.exactMatch} | checksum=${r.checksum}`
  );
}

const r10 = report.rows.find((r) => r.activities === 10000);
const r35 = report.rows.find((r) => r.activities === 35000);
let fails = 0;
if (!report.ok) { console.log('FAIL  checksum or SLV1 decode mismatch'); fails++; }
if (r10 && r10.wasmCpmMs > 150) { console.log(`FAIL  10k WASM CPM ${r10.wasmCpmMs}ms > 150ms budget`); fails++; }
if (r35 && r35.wasmCpmMs > 600) { console.log(`FAIL  35k WASM CPM ${r35.wasmCpmMs}ms > 600ms budget`); fails++; }
console.log(fails ? '✗ bench-slv-scale failed' : '✓ bench-slv-scale passed');
process.exit(fails ? 1 : 0);
