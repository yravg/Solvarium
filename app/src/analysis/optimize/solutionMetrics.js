import { airl, makeOrder, solveCPM } from '../../engine/engine.js';
import { findSolutions, solutionProject } from '../../agent/workflow/explore.js';
import { LAB } from '../../agent/workflow/exploreDeep.js';
import { costReport } from '../alice/costReport.js';
import { solutionType } from './solutionSet.js';
import { accelEdits } from '../timecost/accel.js';
import { evaluateValueDistribution, computeActivityValueImpact } from '../value/valueFunction.js';

const DAY = 86400000;
const utcDay = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);
const baseRefCache = new WeakMap();

export function metricsOf(project, res, cpm) {
  const rows = costReport(project, res).resources.filter(r => r.id !== LAB);
  let busy = 0, held = 0, direct = 0, idle = 0;
  for (const r of rows) { direct += r.direct; idle += r.idle; if (r.utilization > 0) { busy += r.busyUnitDays; held += r.busyUnitDays / r.utilization; } }
  const acts = project.activities, S = {}, ms = {};
  for (const a of acts) { S[a.id] = res.S[a.id]; ms[a.id] = res.F[a.id]; }
  return { direct, idle, utilization: held ? busy / held : 0, critical: acts.length && cpm && cpm.ok ? cpm.critical.size / acts.length : 0, ms, S };
}

function baseValueRef(project) {
  let ref = baseRefCache.get(project);
  if (ref) return ref;
  const cpm = solveCPM(project);
  const f222 = (project && project.ext && project.ext.F222) || {};
  let baseFinish = (cpm && (cpm.makespanWd ?? cpm.makespan)) || 1;
  let baseCost = 0;
  if (cpm && cpm.ok) {
    const ord = makeOrder(project, 'LST', 1, cpm);
    const lst = airl(project, ord);
    if (lst && lst.ok !== false) {
      baseFinish = lst.makespanWd ?? lst.makespan ?? baseFinish;
      const bm = metricsOf(project, lst, cpm);
      baseCost = bm.direct + bm.idle;
    }
  }
  const basePlan = { ...(cpm || {}), ok: true, makespan: baseFinish, makespanWd: baseFinish };
  const dist = evaluateValueDistribution(project, basePlan, f222, { iterations: 80 });
  ref = { baselineWd: dist.baselineWd, targetWd: dist.targetWd, baseCost };
  baseRefCache.set(project, ref);
  return ref;
}

export function scoreSolution(project, levers, sol, meta) {
  const sp = solutionProject(project, levers, sol), res = airl(sp, sol.order), cpm = solveCPM(sp), m = metricsOf(sp, res, cpm);
  const endDay = utcDay(meta.startDate) + sol.calendarDays - 1;
  const refProj = meta.refProject || project;
  const ref = baseValueRef(refProj);
  const f222 = (sp && sp.ext && sp.ext.F222) || (refProj && refProj.ext && refProj.ext.F222) || {};
  const totalCost = (Number(sol.cost) || 0) + (Number(meta.addedCost) || 0);
  const extraDirectCost = Math.max(0, totalCost - ref.baseCost);
  const valSpec = { ...f222, baselineFinishWd: ref.baselineWd, targetFinishWd: ref.targetWd, extraDirectCost };
  const planForVal = { ...res, ok: true, makespan: sol.finish, makespanWd: sol.finish, TF: (cpm && cpm.ok && cpm.TF) || {} };
  const dist = evaluateValueDistribution(sp, planForVal, valSpec, { iterations: 80 });
  const imp = computeActivityValueImpact(sp, planForVal, valSpec);
  return {
    key: `${meta.planId}|${meta.scenarioId}|${meta.n}`,
    n: meta.n,
    planId: meta.planId,
    planLabel: meta.planLabel,
    scenarioId: meta.scenarioId,
    scenarioName: meta.scenarioName,
    type: solutionType(sol),
    calendarDays: sol.calendarDays,
    finish: sol.finish,
    endDay,
    endDate: new Date(endDay * DAY).toISOString().slice(0, 10),
    cost: sol.cost,
    expectedValue: dist.expectedV,
    sdpmSuccessProb: dist.pTarget,
    totalPDrag: imp.totalPDragWd,
    ...m,
    sol,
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
  const r = scoreSolution(cut, {}, sol, {
    ...meta,
    refProject: project,
    addedCost: addedCost || 0,
    scenarioId: 'targeted',
    scenarioName: meta.scenarioName ?? 'Targeted Optimization',
  });
  return { ...r, type: 'targeted', cost: r.cost + (addedCost || 0) };
}
