import { airl, makeOrder, solveCPM } from '../../engine/engine.js';
import { findSolutions, solutionProject } from '../../agent/workflow/explore.js';
import { LAB } from '../../agent/workflow/exploreDeep.ts';
import { costReport } from '../alice/costReport.ts';
import type { CostReportProject, CostReportScheduleResult } from '../alice/costReport.ts';
import { solutionType } from './solutionSet.ts';
import { accelEdits } from '../timecost/accel.ts';
import { evaluateValueDistribution, computeActivityValueImpact } from '../value/valueFunction.js';
import { wasmSolutionMetricsBatch } from '../../engine/analysisWasmBridge.ts';

export interface SolutionCandidate {
  crews?: Record<string, unknown>;
  holds?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface SolutionRecord {
  key: string;
  n: number;
  planId?: string;
  scenarioId?: string;
  scenarioName?: string;
  type?: string;
  calendarDays: number;
  finish?: number;
  endDay?: number;
  cost: number;
  direct?: number;
  idle?: number;
  utilization?: number;
  critical?: number;
  expectedValue?: number;
  sdpmSuccessProb?: number;
  totalPDrag?: number;
  ms?: Record<string, number>;
  [k: string]: unknown;
}

export interface OptimizeProject extends CostReportProject {
  activities: Array<{ id: string; dur: number; [k: string]: unknown }>;
  ext?: { F222?: Record<string, unknown>; [k: string]: unknown };
  [k: string]: unknown;
}

export interface OptimizeScheduleRes extends CostReportScheduleResult {
  ok?: boolean;
  makespanWd?: number;
  S: Record<string, number>;
  F: Record<string, number>;
}

export interface OptimizeCpmRes {
  ok?: boolean;
  error?: string;
  makespan?: number;
  makespanWd?: number;
  critical: Set<string>;
  TF?: Record<string, number>;
}

export interface SolutionMetrics {
  direct: number;
  idle: number;
  utilization: number;
  critical: number;
  ms: Record<string, number>;
  S: Record<string, number>;
}

export interface ScoreSolutionMeta {
  n: number;
  planId: string;
  planLabel?: string;
  scenarioId: string;
  scenarioName?: string;
  startDate: string;
  refProject?: OptimizeProject;
  addedCost?: number;
}

export interface ScoredSolutionRecord extends SolutionRecord {
  planLabel?: string;
  scenarioName?: string;
  endDate: string;
  direct: number;
  idle: number;
  expectedValue: number;
  sdpmSuccessProb: number;
  totalPDrag: number;
  S: Record<string, number>;
  sol: SolutionCandidate;
}

export interface OptimizePlanInput {
  id: string;
  label?: string;
  project: OptimizeProject;
  startDate: string;
}

export interface OptimizeScenarioInput {
  id: string;
  name?: string;
  levers?: Record<string, unknown>;
}

export interface OptimizeAcrossError {
  planId: string;
  scenarioId?: string;
  error: string;
}

interface BaseValueRef {
  baselineWd: number;
  targetWd: number;
  baseCost: number;
}

const DAY = 86400000;
const utcDay = (iso: string): number => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);
const baseRefCache = new WeakMap<object, BaseValueRef>();

export function metricsOf(project: OptimizeProject, res: OptimizeScheduleRes, cpm: OptimizeCpmRes | null | undefined): SolutionMetrics {
  const allRows = costReport(project, res).resources;
  const acts = project.activities, S: Record<string, number> = {}, ms: Record<string, number> = {};
  for (const a of acts) { S[a.id] = res.S[a.id]; ms[a.id] = res.F[a.id]; }
  if (allRows.length > 0) {
    const n = allRows.length;
    const isLab = new Uint8Array(n), dir = new Float64Array(n), idleA = new Float64Array(n), util = new Float64Array(n), busy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const r = allRows[i];
      isLab[i] = r.id === LAB ? 1 : 0;
      dir[i] = r.direct; idleA[i] = r.idle; util[i] = r.utilization; busy[i] = r.busyUnitDays;
    }
    const raw = wasmSolutionMetricsBatch(
      Uint32Array.of(0, n), isLab, dir, idleA, util, busy,
      Uint32Array.of(acts.length), Uint32Array.of(cpm && cpm.ok ? cpm.critical.size : 0),
      Uint8Array.of(cpm && cpm.ok ? 1 : 0),
    );
    if (raw) return { direct: raw[0], idle: raw[1], utilization: raw[2], critical: raw[3], ms, S };
  }
  const rows = allRows.filter((r) => r.id !== LAB);
  let busy = 0, held = 0, direct = 0, idle = 0;
  for (const r of rows) { direct += r.direct; idle += r.idle; if (r.utilization > 0) { busy += r.busyUnitDays; held += r.busyUnitDays / r.utilization; } }
  return { direct, idle, utilization: held ? busy / held : 0, critical: acts.length && cpm && cpm.ok ? cpm.critical.size / acts.length : 0, ms, S };
}

function baseValueRef(project: OptimizeProject): BaseValueRef {
  let ref = baseRefCache.get(project);
  if (ref) return ref;
  const cpm = solveCPM(project) as unknown as OptimizeCpmRes;
  const f222 = (project && project.ext && project.ext.F222) || {};
  let baseFinish = (cpm && (cpm.makespanWd ?? cpm.makespan)) || 1;
  let baseCost = 0;
  if (cpm && cpm.ok) {
    const ord = (makeOrder as (p: unknown, rule: string, seed?: number, cpm?: unknown) => unknown)(project, 'LST', 1, cpm);
    const lst = airl(project, ord) as unknown as OptimizeScheduleRes;
    if (lst && lst.ok !== false) {
      baseFinish = lst.makespanWd ?? lst.makespan ?? baseFinish;
      const bm = metricsOf(project, lst, cpm);
      baseCost = bm.direct + bm.idle;
    }
  }
  const basePlan = { ...(cpm || {}), ok: true, makespan: baseFinish, makespanWd: baseFinish };
  const dist = evaluateValueDistribution(project, basePlan, f222, { iterations: 80 }) as { baselineWd: number; targetWd: number };
  ref = { baselineWd: dist.baselineWd, targetWd: dist.targetWd, baseCost };
  baseRefCache.set(project, ref);
  return ref;
}

export function scoreSolution(
  project: OptimizeProject,
  levers: Record<string, unknown>,
  sol: SolutionCandidate & { order: unknown; calendarDays: number; finish: number; cost: number },
  meta: ScoreSolutionMeta,
): ScoredSolutionRecord {
  const sp = solutionProject(project, levers, sol) as OptimizeProject;
  const res = airl(sp, sol.order) as unknown as OptimizeScheduleRes;
  const cpm = solveCPM(sp) as unknown as OptimizeCpmRes;
  const m = metricsOf(sp, res, cpm);
  const endDay = utcDay(meta.startDate) + sol.calendarDays - 1;
  const refProj = meta.refProject || project;
  const ref = baseValueRef(refProj);
  const f222 = (sp && sp.ext && sp.ext.F222) || (refProj && refProj.ext && refProj.ext.F222) || {};
  const totalCost = (Number(sol.cost) || 0) + (Number(meta.addedCost) || 0);
  const extraDirectCost = Math.max(0, totalCost - ref.baseCost);
  const valSpec = { ...f222, baselineFinishWd: ref.baselineWd, targetFinishWd: ref.targetWd, extraDirectCost };
  const planForVal = { ...res, ok: true, makespan: sol.finish, makespanWd: sol.finish, TF: (cpm && cpm.ok && cpm.TF) || {} };
  const dist = evaluateValueDistribution(sp, planForVal, valSpec, { iterations: 80 }) as { expectedV: number; pTarget: number };
  const imp = computeActivityValueImpact(sp, planForVal, valSpec) as { totalPDragWd: number };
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

export function optimizeAcrossPlans(
  plans: OptimizePlanInput[],
  scenarios: OptimizeScenarioInput[],
  { seed = 1, n = 24, budget = 150 }: { seed?: number; n?: number; budget?: number } = {},
): { records: ScoredSolutionRecord[]; errors: OptimizeAcrossError[] } {
  const errors: OptimizeAcrossError[] = [];
  const groups: Array<{ planId: string; scenarioId: string; plan: OptimizePlanInput; sc: OptimizeScenarioInput; sols: Array<SolutionCandidate & { order: unknown; calendarDays: number; finish: number; cost: number }> }> = [];
  for (const plan of plans) {
    const cpm = solveCPM(plan.project) as unknown as OptimizeCpmRes;
    if (!cpm.ok) { errors.push({ planId: plan.id, error: cpm.error || 'CPM failed' }); continue; }
    for (const sc of scenarios) {
      let sols: Array<SolutionCandidate & { order: unknown; calendarDays: number; finish: number; cost: number }> = [];
      try { sols = findSolutions(plan.project, sc.levers || {}, { seed, n, budget }) as unknown as typeof sols; } catch (e) { errors.push({ planId: plan.id, scenarioId: sc.id, error: String((e && (e as Error).message) || e) }); }
      groups.push({ planId: plan.id, scenarioId: sc.id, plan, sc, sols });
    }
  }
  const records: ScoredSolutionRecord[] = [];
  let k = 0;
  for (const g of groups) for (const sol of g.sols) {
    k++;
    records.push(scoreSolution(g.plan.project, g.sc.levers || {}, sol, { n: k, planId: g.plan.id, planLabel: g.plan.label, scenarioId: g.sc.id, scenarioName: g.sc.name, startDate: g.plan.startDate }));
  }
  return { records, errors };
}

export function scoreTargeted(
  project: OptimizeProject,
  { cuts, addedCost }: { cuts?: Record<string, number>; addedCost?: number },
  meta: Omit<ScoreSolutionMeta, 'scenarioId'> & { scenarioId?: string },
): ScoredSolutionRecord | null {
  const edits = accelEdits(project as Parameters<typeof accelEdits>[0], Object.entries(cuts || {}).map(([id, take]) => ({ id, take })) as unknown as Parameters<typeof accelEdits>[1]);
  if (!edits.length) return null;
  const after = new Map(edits.map((e) => [e.activityId, e.after]));
  const cut: OptimizeProject = { ...project, activities: project.activities.map((a) => (after.has(a.id) ? { ...a, dur: after.get(a.id)! } : a)) };
  const [sol] = findSolutions(cut, {}, { seed: 1, n: 1, budget: 60 }) as unknown as Array<SolutionCandidate & { order: unknown; calendarDays: number; finish: number; cost: number }>;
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
