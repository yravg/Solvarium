// Landing page demo (T-15-01): the Riverside Depot sample levelled live, AIRL against the CPM bound.
// Read-only: it builds its own copy of the sample and never touches a store, so no sign-in is needed.
// Pure (engine passed in), so node tests run exactly what the page runs.

// { cpm, first, best, iter, total, step(n) } in working days (makespanWd, as the KPI strip); step(n) runs n optimizer iterations.
export function createDemo(E, { seed = 7, iters = 1500 } = {}) {
  const p = E.buildConstruction();
  const cpm = E.solveCPM(p).makespanWd;                    // resource-free lower bound
  const first = E.airl(p, E.makeOrder(p, 'LST')).makespanWd; // plain serial levelling, one pass
  const opt = E.createOptimizer(p, { objective: 'time', seed, iters });
  const d = {
    name: p.name, unit: p.unit, activities: p.activities.length, resources: p.resources.length,
    cpm, first, best: first, iter: 0, total: iters, trace: [{ iter: 0, makespan: first }],
    done: false,
    step(n = 50) {
      for (let i = 0; i < n && opt.iter < iters; i++) opt.step();
      const mk = opt.best && opt.best.res ? Math.min(first, opt.best.res.makespanWd) : first;
      if (mk < d.best) d.trace.push({ iter: opt.iter, makespan: mk });
      d.best = mk; d.iter = opt.iter; d.done = opt.iter >= iters || mk === cpm;
      return d;
    },
  };
  return d;
}

// Gap to the CPM bound, in percent: 0 means the levelled finish equals the bound.
export const gapPct = (best, cpm) => (cpm ? Math.round(((best - cpm) / cpm) * 1000) / 10 : 0);
