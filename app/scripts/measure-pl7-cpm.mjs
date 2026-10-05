// IMP-007 measurement (node, no browser): synthetic chain-and-fan schedule, solveCPM time and heap at 100k / 300k / 1M activities.
// Usage: node --max-old-space-size=8192 scripts/measure-pl7-cpm.mjs [n ...]
import * as E from '../src/engine/engine.js';

function synth(n) {
  const acts = new Array(n);
  for (let i = 0; i < n; i++) {
    const preds = [];
    if (i > 0) preds.push({ id: 'A' + (i - 1), type: 'FS', lag: 0 });
    if (i > 10 && i % 3 === 0) preds.push({ id: 'A' + (i - 10), type: 'FS', lag: 0 });
    acts[i] = { id: 'A' + i, name: 'Act ' + i, dur: 1 + (i % 9), preds, req: {}, wbs: 'W' + (i % 500) };
  }
  const base = E.buildConstruction();
  return { ...base, name: 'synth' + n, activities: acts, resources: [], ext: undefined };
}
const mb = () => Math.round(process.memoryUsage().heapUsed / 1048576);
for (const n of (process.argv.slice(2).length ? process.argv.slice(2) : ['100000', '300000', '1000000']).map(Number)) {
  global.gc && global.gc();
  const t0 = performance.now(), proj = synth(n), tb = performance.now() - t0, h0 = mb();
  const t1 = performance.now(); const r = E.solveCPM(proj); const ts = performance.now() - t1;
  console.log(JSON.stringify({ n, ok: r.ok, build_ms: Math.round(tb), solve_ms: Math.round(ts), heap_before_mb: h0, heap_after_mb: mb(), makespan: r.makespan }));
}
