// G32 Optimize screen: score one solution (O-06) and run the same scenarios over several plans of one project (D-10). Pure, deterministic,
// no second solver: solutions come from agent/workflow/explore.js findSolutions and every one is replayed through plain airl(solutionProject, order).
//
//   metricsOf(project, res, cpm)                    -> { direct, idle, utilization, critical, ms, S }
//   scoreSolution(project, levers, sol, meta)       -> the record solutionSet.js works on (meta: n, planId, planLabel, scenarioId, scenarioName, startDate)
//   optimizeAcrossPlans(plans, scenarios, opts)     -> { records, errors }; plans [{ id, label, startDate, project }], scenarios [{ id, name, levers }]
//   scoreTargeted(project, targeted, meta)          -> a record for a Targeted Optimization result ({ cuts, addedCost } from timecost/accel.js), or null
//
// direct / idle / utilization come from analysis/alice/costReport.js on the replayed plan (the explorer's labour pool is not a resource of the
// project and is left out). Targeted record: the cuts are applied as duration edits (accel.js accelEdits), the cut plan is placed by the nominal solution of
// explore.js, and its cost is that solution's cost plus the result's crash cost (addedCost; none when the result had no cost data). ASSUMED: "critical" = the share of activities with no total float in the resource-free CPM of the solution's own durations.
import { airl, solveCPM } from '../../engine/engine.js';
import { findSolutions, solutionProject } from '../../agent/workflow/explore.js';
import { LAB } from '../../agent/workflow/exploreDeep.js';
import { costReport } from '../alice/costReport.js';
import { solutionType } from './solutionSet.js';
import { accelEdits } from '../timecost/accel.js';

const DAY = 86400000;
const utcDay = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);

export function metricsOf(project, res, cpm) {
  const rows = costReport(project, res).resources.filter(r => r.id !== LAB);
  let busy = 0, held = 0, direct = 0, idle = 0;
  for (const r of rows) { direct += r.direct; idle += r.idle; if (r.utilization > 0) { busy += r.busyUnitDays; held += r.busyUnitDays / r.utilization; } }
  const acts = project.activities, S = {}, ms = {};
  for (const a of acts) { S[a.id] = res.S[a.id]; ms[a.id] = res.F[a.id]; }
  return { direct, idle, utilization: held ? busy / held : 0, critical: acts.length && cpm && cpm.ok ? cpm.critical.size / acts.length : 0, ms, S };
}

export function scoreSolution(project, levers, sol, meta) {
  const sp = solutionProject(project, levers, sol), res = airl(sp, sol.order), m = metricsOf(sp, res, solveCPM(sp));
  const endDay = utcDay(meta.startDate) + sol.calendarDays - 1;
  return {
    key: `${meta.planId}|${meta.scenarioId}|${meta.n}`, n: meta.n, planId: meta.planId, planLabel: meta.planLabel, scenarioId: meta.scenarioId, scenarioName: meta.scenarioName,
    type: solutionType(sol), calendarDays: sol.calendarDays, finish: sol.finish, endDay, endDate: new Date(endDay * DAY).toISOString().slice(0, 10), cost: sol.cost, ...m, sol,
  };
}

export function optimizeAcrossPlans(plans, scenarios, { seed = 1, n = 24, budget = 150 } = {}) {
  const errors = [], groups = [];
  for (const plan of plans) {
    const cpm = solveCPM(plan.project);
    if (!cpm.ok) { errors.push({ planId: plan.id, error: cpm.error || 'CPM failed' }); continue; }
    for (const sc of scenarios) {
      let sols = [];
      try { sols = findSolutions(plan.project, sc.levers || {}, { seed, n, budget }); } catch (e) { errors.push({ planId: plan.id, scenarioId: sc.id, error: String(e && e.message || e) }); }
      groups.push({ planId: plan.id, scenarioId: sc.id, plan, sc, sols });
    }
  }
  const records = [];
  let k = 0;
  for (const g of groups) for (const sol of g.sols) {
    k++;
    records.push(scoreSolution(g.plan.project, g.sc.levers || {}, sol, { n: k, planId: g.plan.id, planLabel: g.plan.label, scenarioId: g.sc.id, scenarioName: g.sc.name, startDate: g.plan.startDate }));
  }
  return { records, errors };
}

export function scoreTargeted(project, { cuts, addedCost }, meta) {
  const edits = accelEdits(project, Object.entries(cuts || {}).map(([id, take]) => ({ id, take })));
  if (!edits.length) return null;
  const after = new Map(edits.map(e => [e.activityId, e.after]));
  const cut = { ...project, activities: project.activities.map(a => (after.has(a.id) ? { ...a, dur: after.get(a.id) } : a)) };
  const [sol] = findSolutions(cut, {}, { seed: 1, n: 1, budget: 60 });
  if (!sol) return null;
  const r = scoreSolution(cut, {}, sol, { ...meta, scenarioId: 'targeted', scenarioName: meta.scenarioName ?? 'Targeted Optimization' });
  return { ...r, type: 'targeted', cost: r.cost + (addedCost || 0) };
}
