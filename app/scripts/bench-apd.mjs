// Average percent deviation (APD) of the ordering search from the critical-path lower bound and from the PSPLIB best-known value,
// on a whole PSPLIB set at a chosen evaluation budget. The figure the RCPSP literature reports (APD over the CPM bound).
//   node scripts/bench-apd.mjs j60 50000          one JSON summary line, progress every 40 instances
//   node scripts/bench-apd.mjs j120 50000
// Writes nothing. Fixed seed 12, a fixed evaluation count (never wall-clock), every plan replay-checked through plain airl().
// Budget caveat: `iters` is the optimizer's step count; that one step equals one generated schedule is NOT verified (see docs/references/rcpsp-state-of-the-art.md).
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';

const UP = fileURLToPath(new URL('../public/uploads/', import.meta.url));
const BOUNDS = fileURLToPath(new URL('../../docs/references/psplib-bounds.json', import.meta.url));
const DIRS = { j30: ['j30.sm'], j60: ['j60.sm'], j120: ['j1201_j12050', 'j12051-j1260'] };

export function instanceFiles(set) {
  return (DIRS[set] || []).flatMap(d => (existsSync(UP + d) ? readdirSync(UP + d).map(f => [d, f]) : [])).filter(([, f]) => /^j\d+_\d+\.sm$/.test(f)); // plain names only: the j120 folders also hold hashed copies
}

export function runSet(set, iters, { seed = 12, onProgress } = {}) {
  const bounds = JSON.parse(readFileSync(BOUNDS, 'utf8')), files = instanceFiles(set);
  let n = 0, sApd = 0, sBk = 0, nBk = 0, bad = 0;
  for (const [d, f] of files) {
    const id = f.replace(/\.sm$/, ''), p = E.buildFromSMText(readFileSync(UP + d + '/' + f, 'utf8'), id), lb = E.solveCPM(p).makespan;
    const opt = E.createOptimizer(p, { objective: 'time', seed, iters }), total = opt.total ?? iters;
    while (opt.iter < total) opt.step();
    const r = opt.best.res;
    if (!(r.ok && !r.overloads.length && E.airl(p, opt.best.order).makespan === r.makespan)) bad++;
    n++; sApd += (r.makespan - lb) / lb * 100;
    const ub = bounds[id]?.ub; if (ub) { sBk += (r.makespan - ub) / ub * 100; nBk++; }
    if (onProgress && n % 40 === 0) onProgress(n, files.length, sApd / n);
  }
  return { set, iters, seed, n, apdCpmLbPct: n ? +(sApd / n).toFixed(2) : null, devBestKnownPct: nBk ? +(sBk / nBk).toFixed(2) : null, nBestKnown: nBk, replayFailures: bad };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const set = process.argv[2], iters = +process.argv[3];
  if (!DIRS[set] || !(iters > 0)) { console.log('usage: node scripts/bench-apd.mjs <j30|j60|j120> <iterations>'); process.exit(2); }
  const res = runSet(set, iters, { onProgress: (n, t, m) => console.log('progress', n, t, m.toFixed(2)) });
  console.log('SUMMARY', JSON.stringify(res));
  process.exit(res.n && !res.replayFailures ? 0 : 1);
}
