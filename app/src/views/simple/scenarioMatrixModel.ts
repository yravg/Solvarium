import { changeSet } from '../../workspace/logic/scenarioOps.ts';
import { fmtDayISO, solveSimpleCpm } from '../../workspace/logic/simpleProgress.ts';
import { finishDayOf, actFinishDay } from '../../util/finishDay.js';
import { evaluateProjectValue, evaluateValueDistribution, resolvePlan } from '../../analysis/value/valueFunction.ts';
import { bestEffort } from '../../util/safe.js';
import type {
  CpmResult,
  MilestoneComparisonRow,
  MultiScenarioMatrixModel,
  OverlaidGanttBar,
  OverlaidGanttRow,
  ScenarioEntry,
  ScenarioKpiColumn,
  ScheduleActivity,
  ScheduleProject,
  SensitivityDriver,
} from './scenarioTypes.ts';

function criticalSetOf(plan: CpmResult | null | undefined, activities: ScheduleActivity[]): Set<string> {
  if (!plan) return new Set();
  if (plan.critical instanceof Set) return plan.critical;
  if (Array.isArray(plan.critical)) return new Set(plan.critical);
  const out = new Set<string>();
  const tf = plan.TF || {};
  for (const a of activities) {
    if (Number(tf[a.id] ?? 1) <= 0) out.add(a.id);
  }
  return out;
}

function computeResourceStats(project: ScheduleProject, plan: CpmResult): { peak: number; overloadDays: number } {
  const resources = project.resources || [];
  if (!resources.length) return { peak: 0, overloadDays: 0 };
  let peak = 0;
  let overloadDays = 0;
  const makespan = Math.max(0, Math.ceil(Number(plan.makespan || 0)));
  if (plan.usage && typeof plan.usage === 'object') {
    for (const r of resources) {
      const series = plan.usage[r.id];
      if (!series) continue;
      const cap = Number(r.cap || 0);
      for (let d = 0; d <= makespan && d < series.length; d++) {
        const val = Number(series[d] || 0);
        if (val > peak) peak = val;
        if (cap > 0 && val > cap) overloadDays++;
      }
    }
    return { peak: Math.round(peak * 10) / 10, overloadDays };
  }
  for (const r of resources) {
    const cap = Number(r.cap || 0);
    const daily = new Array<number>(makespan + 2).fill(0);
    for (const a of project.activities || []) {
      const units = Number((a.req && a.req[r.id]) || 0);
      if (units <= 0) continue;
      const s = Math.max(0, Math.floor(Number((plan.S && plan.S[a.id]) || 0)));
      const f = Math.min(makespan + 1, Math.ceil(Number((plan.F && plan.F[a.id]) || s)));
      for (let d = s; d < f; d++) {
        daily[d] += units;
      }
    }
    for (let d = 0; d <= makespan; d++) {
      if (daily[d] > peak) peak = daily[d];
      if (cap > 0 && daily[d] > cap) overloadDays++;
    }
  }
  return { peak: Math.round(peak * 10) / 10, overloadDays };
}

function estimateCost(
  project: ScheduleProject,
  plan: CpmResult,
  costFn?: ((p: ScheduleProject, r: CpmResult) => number | null) | null,
): number | null {
  if (typeof costFn === 'function') {
    try {
      const v = costFn(project, plan);
      if (v != null && Number.isFinite(v)) return Math.round(v);
    } catch (e) {
      bestEffort('compute scenario cost via costFn')(e);
    }
  }
  const rates = new Map((project.resources || []).map((r) => [r.id, Number(r.rate || 0)]));
  let total = 0;
  let hasAny = false;
  for (const a of project.activities || []) {
    const direct = Number(a.cost || a.fixedCost || a.budgetCost || 0);
    if (direct > 0) {
      total += direct;
      hasAny = true;
    }
    const dur = Math.max(0, Number(a.dur || 0));
    for (const [rid, qty] of Object.entries(a.req || {})) {
      const rate = rates.get(rid) || 0;
      if (rate > 0 && Number(qty) > 0 && dur > 0) {
        total += dur * Number(qty) * rate;
        hasAny = true;
      }
    }
  }
  return hasAny ? Math.round(total) : null;
}

function estimateExpectedValue(
  project: ScheduleProject,
  plan: CpmResult,
  cached?: ScenarioEntry['valueEval'] | null,
): { expectedV: number | null; pTarget: number | null } {
  if (cached && Number.isFinite(cached.expectedV)) {
    return {
      expectedV: Math.round(Number(cached.expectedV)),
      pTarget: Number.isFinite(cached.pTarget) ? Math.round(Number(cached.pTarget)) : null,
    };
  }
  if ((project.activities || []).length > 400) {
    return { expectedV: null, pTarget: null };
  }
  try {
    const resolved = resolvePlan(project, plan);
    const ev = evaluateProjectValue(project, resolved);
    const dist = evaluateValueDistribution(project, resolved, {}, { iterations: 60 });
    return {
      expectedV: Math.round(Number(dist ? dist.expectedV : ev.projections.joint.value)),
      pTarget: dist && Number.isFinite(dist.pTarget) ? Math.round(dist.pTarget) : 100,
    };
  } catch (e) {
    bestEffort('compute scenario expectedV')(e);
    return { expectedV: null, pTarget: null };
  }
}

function isMilestoneActivity(a: ScheduleActivity): boolean {
  return Boolean(a.milestone) || Number(a.dur || 0) === 0;
}

interface SolvedCandidate {
  id: string;
  name: string;
  source: string;
  isReference: boolean;
  colorIndex: number;
  project: ScheduleProject;
  plan: CpmResult;
  critical: Set<string>;
  cost: number | null;
  expectedV: number | null;
  pTarget: number | null;
  resourcePeak: number;
  overloadDays: number;
  minFloat: number;
  avgFloat: number;
  editCount: number;
}

export function buildMultiScenarioMatrix(
  selectedScenarios: ScenarioEntry[],
  liveProject: ScheduleProject,
  startISO: string,
  opts: {
    includeLiveReference?: boolean;
    liveLabel?: string;
    solveFn?: (p: ScheduleProject) => CpmResult;
    costFn?: ((p: ScheduleProject, r: CpmResult) => number | null) | null;
    maxGanttRows?: number;
    maxDrivers?: number;
  } = {},
): MultiScenarioMatrixModel {
  const solve = opts.solveFn || ((p: ScheduleProject) => solveSimpleCpm(p, null) as CpmResult);
  const capped = selectedScenarios.slice(0, 4);
  const includeLive = opts.includeLiveReference !== false;

  const rawEntries: Array<{
    id: string;
    name: string;
    source: string;
    isReference: boolean;
    project: ScheduleProject;
    valueEval?: ScenarioEntry['valueEval'] | null;
  }> = [];

  if (includeLive) {
    rawEntries.push({
      id: '__live__',
      name: opts.liveLabel || 'Live Schedule',
      source: 'live',
      isReference: true,
      project: liveProject,
    });
  }

  for (const sc of capped) {
    const p: ScheduleProject = sc.project.calendars || !liveProject.calendars
      ? sc.project
      : { ...sc.project, calendars: liveProject.calendars };
    rawEntries.push({
      id: sc.id,
      name: sc.name,
      source: sc.source || sc.creator || 'user',
      isReference: !includeLive && rawEntries.length === 0,
      project: p,
      valueEval: sc.valueEval,
    });
  }

  const solved: SolvedCandidate[] = rawEntries.map((item, idx) => {
    const plan = solve(item.project);
    const acts = item.project.activities || [];
    const critical = criticalSetOf(plan, acts);
    const floats = acts
      .map((a) => Number((plan.TF && plan.TF[a.id]) ?? 0))
      .filter((v) => Number.isFinite(v));
    const minFloat = floats.length ? Math.round(Math.min(...floats) * 10) / 10 : 0;
    const avgFloat = floats.length
      ? Math.round((floats.reduce((acc, v) => acc + v, 0) / floats.length) * 10) / 10
      : 0;
    const { peak, overloadDays } = computeResourceStats(item.project, plan);
    const cost = estimateCost(item.project, plan, opts.costFn);
    const { expectedV, pTarget } = estimateExpectedValue(item.project, plan, item.valueEval);
    const editCount = item.isReference ? 0 : changeSet(liveProject, item.project).length;
    return {
      id: item.id,
      name: item.name,
      source: item.source,
      isReference: item.isReference,
      colorIndex: idx % 4,
      project: item.project,
      plan,
      critical,
      cost,
      expectedV,
      pTarget,
      resourcePeak: peak,
      overloadDays,
      minFloat,
      avgFloat,
      editCount,
    };
  });

  const ref = solved[0];
  const refFinish = ref ? Number(ref.plan.makespan || 0) : 0;
  const refCrit = ref ? ref.critical : new Set<string>();
  const refCost = ref ? ref.cost : null;
  const refEV = ref ? ref.expectedV : null;

  const columns: ScenarioKpiColumn[] = solved.map((c) => {
    const fin = Number(c.plan.makespan || 0);
    const added = c.isReference ? 0 : [...c.critical].filter((id) => !refCrit.has(id)).length;
    const removed = c.isReference ? 0 : [...refCrit].filter((id) => !c.critical.has(id)).length;
    return {
      id: c.id,
      name: c.name,
      isReference: c.isReference,
      colorIndex: c.colorIndex,
      source: c.source,
      finishDay: fin,
      finishISO: fmtDayISO(startISO, finishDayOf(fin)),
      makespan: Math.round(fin),
      finishDelta: c.isReference ? 0 : Math.round(fin - refFinish),
      criticalCount: c.critical.size,
      cpAddedCount: added,
      cpRemovedCount: removed,
      cpFlipCount: added + removed,
      minFloat: c.minFloat,
      avgFloat: c.avgFloat,
      resourcePeak: c.resourcePeak,
      overloadDays: c.overloadDays,
      cost: c.cost,
      costDelta: c.isReference || c.cost == null || refCost == null ? null : Math.round(c.cost - refCost),
      expectedV: c.expectedV,
      deltaEV: c.isReference || c.expectedV == null || refEV == null ? null : Math.round(c.expectedV - refEV),
      pTarget: c.pTarget,
      editCount: c.editCount,
    };
  });

  const activityOrder: ScheduleActivity[] = [];
  const seenAct = new Set<string>();
  for (const c of solved) {
    for (const a of c.project.activities || []) {
      if (!seenAct.has(a.id)) {
        seenAct.add(a.id);
        activityOrder.push(a);
      }
    }
  }

  const milestones: MilestoneComparisonRow[] = activityOrder
    .filter((a) => isMilestoneActivity(a))
    .map((m) => {
      const refF = ref && ref.plan.F && m.id in ref.plan.F ? Number(ref.plan.F[m.id]) : null;
      return {
        id: m.id,
        name: m.name || m.id,
        wbs: m.wbs || '',
        values: solved.map((c) => {
          const f = c.plan.F && m.id in c.plan.F ? Number(c.plan.F[m.id]) : null;
          return {
            scenarioId: c.id,
            finishDay: f,
            finishISO: f != null ? fmtDayISO(startISO, actFinishDay(m, f)) : '—',
            deltaDays: f != null && refF != null ? Math.round(f - refF) : null,
          };
        }),
      };
    });

  let minDay = Number.POSITIVE_INFINITY;
  let maxDay = 1;
  const allGanttRows: OverlaidGanttRow[] = [];
  const driverCandidates: Omit<SensitivityDriver, 'barPct'>[] = [];

  for (const act of activityOrder) {
    const refS = ref && ref.plan.S && act.id in ref.plan.S ? Number(ref.plan.S[act.id]) : 0;
    const refF = ref && ref.plan.F && act.id in ref.plan.F ? Number(ref.plan.F[act.id]) : refS;
    const bars: OverlaidGanttBar[] = [];
    const finishes: number[] = [];
    const durs: number[] = [];
    let criticalAcross = 0;
    let drivingScenarioName = ref ? ref.name : '';
    let maxAbsDelta = 0;

    for (const c of solved) {
      const found = (c.project.activities || []).find((x) => x.id === act.id);
      if (!found) continue;
      const s = c.plan.S && act.id in c.plan.S ? Number(c.plan.S[act.id]) : 0;
      const f = c.plan.F && act.id in c.plan.F ? Number(c.plan.F[act.id]) : s + Number(found.dur || 0);
      if (s < minDay) minDay = s;
      if (f > maxDay) maxDay = f;
      const isCrit = c.critical.has(act.id);
      if (isCrit) criticalAcross++;
      const sDelta = Math.round(s - refS);
      const fDelta = Math.round(f - refF);
      if (Math.abs(fDelta) >= maxAbsDelta && !c.isReference) {
        maxAbsDelta = Math.abs(fDelta);
        drivingScenarioName = c.name;
      }
      finishes.push(f);
      durs.push(Number(found.dur || 0));
      bars.push({
        scenarioId: c.id,
        scenarioName: c.name,
        colorIndex: c.colorIndex,
        start: s,
        finish: f,
        dur: Number(found.dur || 0),
        startISO: fmtDayISO(startISO, s),
        finishISO: fmtDayISO(startISO, actFinishDay(found, f)),
        isCritical: isCrit,
        startDelta: sDelta,
        finishDelta: fDelta,
      });
    }

    if (!bars.length) continue;
    const minFin = Math.min(...finishes);
    const maxFin = Math.max(...finishes);
    const spreadDays = Math.round((maxFin - minFin) * 10) / 10;
    const durSpreadDays = Math.round((Math.max(...durs) - Math.min(...durs)) * 10) / 10;
    const changed = bars.some((b) => b.startDelta !== 0 || b.finishDelta !== 0) || durSpreadDays > 0;
    const criticalFlip = criticalAcross > 0 && criticalAcross < bars.length;

    allGanttRows.push({
      id: act.id,
      name: act.name || act.id,
      wbs: act.wbs || '',
      isMilestone: isMilestoneActivity(act),
      changed,
      maxFinishSpread: spreadDays,
      bars,
    });

    const critWeight = criticalAcross > 0 ? 1 + (criticalAcross / Math.max(1, bars.length)) * 0.5 : 0.65;
    const durBonus = durSpreadDays * 0.75;
    const flipBonus = criticalFlip ? 2 : 0;
    const sensitivityScore = Math.round((spreadDays * critWeight + durBonus + flipBonus) * 10) / 10;
    if (sensitivityScore > 0 || criticalAcross > 0) {
      driverCandidates.push({
        id: act.id,
        name: act.name || act.id,
        wbs: act.wbs || '',
        minFinish: Math.round(minFin),
        maxFinish: Math.round(maxFin),
        spreadDays,
        durSpreadDays,
        refFinish: Math.round(refF),
        criticalAcross,
        totalScenarios: bars.length,
        criticalFlip,
        sensitivityScore,
        drivingScenarioName,
      });
    }
  }

  if (!Number.isFinite(minDay)) minDay = 0;
  if (maxDay <= minDay) maxDay = minDay + 10;

  allGanttRows.sort((a, b) => {
    if (a.changed !== b.changed) return a.changed ? -1 : 1;
    if (b.maxFinishSpread !== a.maxFinishSpread) return b.maxFinishSpread - a.maxFinishSpread;
    const aStart = a.bars[0] ? a.bars[0].start : 0;
    const bStart = b.bars[0] ? b.bars[0].start : 0;
    return aStart - bStart;
  });

  const maxGantt = opts.maxGanttRows || 36;
  const ganttRows = allGanttRows.slice(0, maxGantt);

  driverCandidates.sort(
    (a, b) =>
      b.sensitivityScore - a.sensitivityScore ||
      b.spreadDays - a.spreadDays ||
      b.durSpreadDays - a.durSpreadDays ||
      a.id.localeCompare(b.id),
  );
  const topDrivers = driverCandidates.slice(0, opts.maxDrivers || 10);
  const maxScore = Math.max(1, ...topDrivers.map((d) => d.sensitivityScore));
  const tornadoDrivers: SensitivityDriver[] = topDrivers.map((d) => ({
    ...d,
    barPct: Math.max(6, Math.round((d.sensitivityScore / maxScore) * 100)),
  }));

  const span = Math.max(1, maxDay - minDay);
  const tickCount = 5;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => {
    const day = Math.round(minDay + (span * i) / tickCount);
    return { day, iso: fmtDayISO(startISO, day), pct: (i / tickCount) * 100 };
  });

  return {
    columns,
    milestones,
    ganttRows,
    tornadoDrivers,
    minDay,
    maxDay,
    ticks,
    startISO,
  };
}
