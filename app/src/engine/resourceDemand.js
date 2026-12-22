// Contract: hasResourceDemand(project) -> boolean; shortCircuitZeroDemand(project, opts) -> Optimizer
// Units: integer day grid (working/calendar days) and resource demand units/day.
// Refuses: shortCircuitZeroDemand throws Error(res.error) when CPM/AIRL refuses the network; hasResourceDemand never throws.
import { makeOrder, airl, scoreOf } from './engine.js';

export function hasResourceDemand(project) {
  if (!project || !Array.isArray(project.resources) || !project.resources.length || !Array.isArray(project.activities)) return false;
  const rset = new Set(project.resources.map(r => r && r.id).filter(Boolean));
  if (!rset.size) return false;
  for (const a of project.activities) {
    if (!a || a.kind === 'LOE' || a.status === 'Complete') continue;
    const d = a.status === 'Active' ? Math.max(0, a.remain ?? a.dur) : (a.dur || 0);
    if (!(d > 0) || !a.req) continue;
    for (const [rid, u] of Object.entries(a.req)) if (rset.has(rid) && u > 0) return true;
  }
  return false;
}

export function shortCircuitZeroDemand(project, opts = {}) {
  const objective = opts.objective || 'time', cpmOpts = opts.cpm || {}, seed = opts.seed ?? 12;
  const ord = makeOrder(project, 'LST', seed), res = airl(project, ord, cpmOpts);
  if (!res.ok) throw new Error(res.error);
  const score = scoreOf(project, res, objective), entry = { rule: 'CPM', order: ord, res, score };
  const cur = { order: ord.slice(), res, score }, aid = ord[0] || (project.activities[0] && project.activities[0].id) || '';
  return {
    step: () => ({
      iter: 1, T: 0, moveType: 'cpm', a: aid, b: aid, i: 0, j: 0,
      makespan: res.makespan, makespanWd: res.makespanWd, score, accepted: true, isBest: false,
      curScore: score, bestScore: score, bestMakespan: res.makespan, bestMakespanWd: res.makespanWd,
      acceptRate: 1, curOrder: cur.order,
    }),
    fast: true, zeroDemand: true, total: 1, objective, seedEvals: [entry], phase: 'done', gen: 0,
    get best() { return entry; },
    get cur() { return cur; },
    get iter() { return 1; },
    get T() { return 0; },
  };
}
