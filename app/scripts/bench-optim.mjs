// Optimiser benchmark harness (OPT-020) and regression gate (OPT-021).
// Runs the ordering search with a fixed seed and a fixed number of evaluations (never a time budget, so every machine gets the same
// makespan) on a spread of the PSPLIB j30 / j60 / j120 sets tracked in public/uploads, on j12051_2, and on up to three challenge XERs
// kept outside the repo (AIRL_P6_DIR + fixtures.local.json keys xer-challenge-a..c; missing = SKIP). Reports makespan vs the stored best.
//   node scripts/bench-optim.mjs            report
//   node scripts/bench-optim.mjs --gate     exit 1 when any benchmark is more than 1 % worse than its stored best
//   node scripts/bench-optim.mjs --update   write the results as the stored bests (only after a change that is meant to move them)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { xerToProject } from '../src/io/xer.js';
import { clientFixture } from './fixtures.mjs';

const UP = new URL('../public/uploads/', import.meta.url), BEST = new URL('./bench-optim.best.json', import.meta.url);
const GROUPS = [1, 5, 9, 13, 17, 21, 25, 29, 33, 37, 41, 45]; // every 4th parameter group, instance 1: the easy and the resource-tight ends of each set
export const SEED = 12, ITERS = 1500, TOL = 0.01;
export const INSTANCES = [
  ...GROUPS.map(g => ({ id: `j30${g}_1`, set: 'j30', file: new URL(`j30.sm/j30${g}_1.sm`, UP) })),
  ...GROUPS.map(g => ({ id: `j60${g}_1`, set: 'j60', file: new URL(`j60.sm/j60${g}_1.sm`, UP) })),
  ...GROUPS.map(g => ({ id: `j120${g}_1`, set: 'j120', file: new URL(`j1201_j12050/j120${g}_1.sm`, UP) })),
  { id: 'j12051_2', set: 'j120', file: new URL('j12051_2.sm', UP) },
  ...['a', 'b', 'c'].map(k => ({ id: 'xer-challenge-' + k, set: 'challenge', file: clientFixture('xer-challenge-' + k), xer: true })),
];

export function runOne(inst, { seed = SEED, iters = ITERS } = {}) {
  if (!existsSync(inst.file)) return { id: inst.id, set: inst.set, skip: true };
  const text = readFileSync(inst.file, 'utf8'), project = inst.xer ? xerToProject(text).project : E.buildFromSMText(text, inst.id);
  const opt = E.createOptimizer(project, { objective: 'time', seed, iters }), total = opt.total ?? iters;
  while (opt.iter < total) opt.step();
  const res = opt.best.res;
  // lb: the critical-path length, the lower bound PSPLIB results are reported against (no plan can be shorter)
  return { id: inst.id, set: inst.set, n: project.activities.length, makespan: res.makespan, lb: E.solveCPM(project).makespan, ok: res.ok && !res.overloads.length && E.airl(project, opt.best.order).makespan === res.makespan };
}

/** One row per result: stored best, change in %, and whether it passes (not more than tol worse; an infeasible plan never passes). */
export function gate(results, stored, tol = TOL) {
  const rows = results.filter(r => !r.skip).map(r => {
    const best = stored[r.id], pct = best ? (r.makespan - best) / best : 0;
    return { ...r, best: best ?? null, pct, pass: r.ok && pct <= tol + 1e-9 };
  });
  return { rows, skipped: results.filter(r => r.skip).map(r => r.id), failed: rows.filter(r => !r.pass).map(r => r.id), fresh: rows.filter(r => r.best == null).map(r => r.id) };
}

/** Average deviation from the critical-path lower bound, in %: the figure the PSPLIB literature reports per set (0 = every plan is proven optimal). */
export const deviation = (rows) => (rows.length ? rows.reduce((s, r) => s + (r.makespan - r.lb) / r.lb, 0) / rows.length * 100 : null);

export const storedBest =() => (existsSync(BEST) ? JSON.parse(readFileSync(BEST, 'utf8')) : {});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = INSTANCES.map(i => runOne(i)), g = gate(results, storedBest());
  console.log('benchmark        n   makespan  stored  change');
  for (const r of g.rows) console.log(`${r.id.padEnd(16)} ${String(r.n).padStart(3)} ${String(r.makespan).padStart(9)} ${String(r.best ?? 'new').padStart(7)}  ${(r.pct * 100).toFixed(2).padStart(6)} %${r.pass ? '' : '  FAIL'}`);
  for (const set of ['j30', 'j60', 'j120', 'challenge']) { const rs = g.rows.filter(r => r.set === set); if (rs.length) console.log(`${set}: ${rs.length} run, sum ${rs.reduce((s, r) => s + r.makespan, 0)} vs stored ${rs.reduce((s, r) => s + (r.best || r.makespan), 0)}, ${deviation(rs).toFixed(2)} % over the critical-path lower bound`); }
  if (g.skipped.length) console.log('SKIP (file not on this machine): ' + g.skipped.join(', '));
  if (process.argv.includes('--update')) {
    // client benchmarks stay out of the tracked file: their names are keys only, but their makespans are client data
    writeFileSync(BEST, JSON.stringify(Object.fromEntries(g.rows.filter(r => r.set !== 'challenge').map(r => [r.id, r.makespan])), null, 1) + '\n');
    console.log('stored bests written');
  } else if (process.argv.includes('--gate') && g.failed.length) { console.error(`\nFAILED: more than ${TOL * 100} % worse than the stored best (or infeasible): ${g.failed.join(', ')}`); process.exit(1); }
}
