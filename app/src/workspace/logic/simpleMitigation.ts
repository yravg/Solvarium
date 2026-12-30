// Pure calendar-week resource overload detection and crew mitigation comparison (SMW58..SMW60).
import { isoAddDays } from '../../util/dates.ts';
import { finishDayOf } from '../../util/finishDay.js';
import { cloneProject, solveSimpleCpm, fmtDayISO } from './simpleProgress.ts';

export interface SimpleMitigationResource {
  id: string;
  name?: string;
  cap?: number;
  limit?: number;
  rate?: number;
  costPerDay?: number;
  [k: string]: unknown;
}

export interface SimpleMitigationActivity {
  id: string;
  name?: string;
  req?: Record<string, number>;
  [k: string]: unknown;
}

export interface SimpleMitigationProject {
  resources?: SimpleMitigationResource[];
  activities?: SimpleMitigationActivity[];
  [k: string]: unknown;
}

export interface SimpleMitigationCpm {
  ok?: boolean;
  makespan?: number | null;
  S?: Record<string, number> | null;
  F?: Record<string, number> | null;
  overloads?: unknown[] | null;
}

export interface WeekDriver {
  id: string;
  name: string;
  units: number;
  startISO: string;
  finishISO: string;
}

export interface CalendarWeekBucket {
  idx: number;
  weekNo: number;
  label: string;
  shortLabel: string;
  shortDate: string;
  startISO: string;
  endISO: string;
  demand: number;
  cap: number;
  pct: number;
  over: boolean;
  drivers: WeekDriver[];
}

export interface ResourceWeekLoad extends SimpleMitigationResource {
  cap: number;
  rate: number;
  peak: number;
  peakPct: number;
  overWeeks: number;
  overBuckets: number;
  assignedCount: number;
  suggestedAdd: number;
  worstWeek: CalendarWeekBucket | null;
  weeks: CalendarWeekBucket[];
  buckets: CalendarWeekBucket[];
}

export interface CalendarWeekBottleneck {
  resId: string;
  resName: string;
  cap: number;
  peak: number;
  peakPct: number;
  weekNo: number;
  weekLabel: string;
  overWeeks: number;
  suggestedAdd: number;
  drivers: WeekDriver[];
  callout: string;
}

export interface CalendarWeekLoadResult {
  startISO: string;
  makespan: number;
  totalWeeks: number;
  weekStep: number;
  byResource: ResourceWeekLoad[];
  bottlenecks: CalendarWeekBottleneck[];
  topBottleneck: CalendarWeekBottleneck | null;
}

export interface SimpleScheduleRunner {
  levelAsync?: (order: unknown, project: SimpleMitigationProject) => Promise<SimpleMitigationCpm | null>;
  [k: string]: unknown;
}

export interface CompareMitigationsResult {
  resId: string;
  resName: string;
  addUnits: number;
  finishBeforeDay: number;
  finishBeforeISO: string;
  overloadsBefore: number;
  optionAddCrew: {
    label: string;
    nextCap: number;
    finishDay: number;
    finishISO: string;
    slipDays: number;
    overloadsAfter: number;
    resOverWeeksAfter: number;
    estCostDelta: number;
    nextProject: SimpleMitigationProject;
    nextCpm: SimpleMitigationCpm;
  };
  optionLevel: {
    label: string;
    finishDay: number;
    finishISO: string;
    slipDays: number;
    overloadsAfter: number;
    movedCount: number;
    movedIds: string[];
    estCostDelta: number;
    leveledCpm: SimpleMitigationCpm;
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function fmtShortDay(startISO: string, day: number): string {
  const iso = fmtDayISO(startISO, day);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const mon = MONTHS[Math.max(0, Math.min(11, Number(m[2]) - 1))] || m[2];
  return `${m[3]}-${mon}`;
}

export function buildCalendarWeekLoad(project: SimpleMitigationProject | null | undefined, cpm: SimpleMitigationCpm | null | undefined, startISO = '2026-06-15'): CalendarWeekLoadResult {
  const resources = (project && project.resources) || [];
  const acts = (project && project.activities) || [];
  const makespan = Math.max(14, Math.ceil((cpm && cpm.makespan) || 56));
  const totalWeeks = Math.max(4, Math.ceil(makespan / 7));
  const weekStep = totalWeeks > 16 ? Math.ceil(totalWeeks / 16) : 1;
  const bucketCount = Math.ceil(totalWeeks / weekStep);

  const byResource: ResourceWeekLoad[] = resources.map((r) => {
    const cap = Math.max(1, Number(r.cap ?? r.limit ?? 1));
    const rate = Number(r.rate || r.costPerDay || 450);
    const assigned = acts.filter((a) => Number((a.req || {})[r.id] || 0) > 0);
    const weeks: CalendarWeekBucket[] = [];
    let peak = 0;
    let overWeeks = 0;
    let worstWeek: CalendarWeekBucket | null = null;

    for (let b = 0; b < bucketCount; b++) {
      const weekNo = b * weekStep + 1;
      const d0 = b * weekStep * 7;
      const d1 = Math.min(makespan, (b + 1) * weekStep * 7 - 1);
      let maxDayDemand = 0;
      const driverMap = new Map<string, WeekDriver>();

      for (let d = d0; d <= d1; d++) {
        let sum = 0;
        const dayActs: Array<{ a: SimpleMitigationActivity; units: number; s: number; f: number }> = [];
        for (const a of assigned) {
          const s = cpm && cpm.S && a.id in cpm.S ? cpm.S[a.id] : 0;
          const f = cpm && cpm.F && a.id in cpm.F ? cpm.F[a.id] : 0;
          if (d >= s && d <= f) {
            const units = Number((a.req || {})[r.id] || 0);
            sum += units;
            dayActs.push({ a, units, s, f });
          }
        }
        if (sum > maxDayDemand) {
          maxDayDemand = sum;
          driverMap.clear();
          for (const item of dayActs) {
            driverMap.set(item.a.id, {
              id: item.a.id,
              name: item.a.name || item.a.id,
              units: item.units,
              startISO: fmtDayISO(startISO, item.s),
              finishISO: fmtDayISO(startISO, item.f),
            });
          }
        } else if (sum > 0 && driverMap.size === 0) {
          for (const item of dayActs) {
            driverMap.set(item.a.id, {
              id: item.a.id,
              name: item.a.name || item.a.id,
              units: item.units,
              startISO: fmtDayISO(startISO, item.s),
              finishISO: fmtDayISO(startISO, item.f),
            });
          }
        }
      }

      const shortDate = fmtShortDay(startISO, d0);
      const label = `Wk ${weekNo} (${shortDate})`;
      const shortLabel = `Wk ${weekNo}`;
      const pct = Math.round((maxDayDemand / cap) * 100);
      const over = maxDayDemand > cap;
      if (maxDayDemand > peak) peak = maxDayDemand;
      if (over) overWeeks++;
      const wk: CalendarWeekBucket = {
        idx: b,
        weekNo,
        label,
        shortLabel,
        shortDate,
        startISO: isoAddDays(startISO, d0),
        endISO: isoAddDays(startISO, Math.max(d0, d1)),
        demand: maxDayDemand,
        cap,
        pct,
        over,
        drivers: [...driverMap.values()],
      };
      weeks.push(wk);
      if (over && (!worstWeek || wk.demand > worstWeek.demand)) worstWeek = wk;
    }

    const peakPct = Math.round((peak / cap) * 100);
    const suggestedAdd = Math.max(0, peak - cap);
    return {
      ...r,
      cap,
      rate,
      peak,
      peakPct,
      overWeeks,
      overBuckets: overWeeks,
      assignedCount: assigned.length,
      suggestedAdd,
      worstWeek,
      weeks,
      buckets: weeks,
    };
  });

  const bottlenecks: CalendarWeekBottleneck[] = byResource
    .filter((r): r is ResourceWeekLoad & { worstWeek: CalendarWeekBucket } => r.overWeeks > 0 && r.worstWeek != null)
    .map((r) => {
      const w = r.worstWeek;
      const driverIds = w.drivers.slice(0, 4).map((d) => d.id).join(', ');
      const callout = `${r.name || r.id} overloaded ${w.pct}% (${w.demand}/${r.cap}) in ${w.label}${driverIds ? ` — driving ${driverIds}` : ''}`;
      return {
        resId: r.id,
        resName: r.name || r.id,
        cap: r.cap,
        peak: w.demand,
        peakPct: w.pct,
        weekNo: w.weekNo,
        weekLabel: w.label,
        overWeeks: r.overWeeks,
        suggestedAdd: Math.max(1, r.peak - r.cap),
        drivers: w.drivers,
        callout,
      };
    })
    .sort((a, b) => b.peakPct - a.peakPct || b.overWeeks - a.overWeeks);

  return {
    startISO,
    makespan,
    totalWeeks,
    weekStep,
    byResource,
    bottlenecks,
    topBottleneck: bottlenecks[0] || null,
  };
}

export async function compareMitigations(
  project: SimpleMitigationProject | null | undefined,
  baseCpm: SimpleMitigationCpm | null | undefined,
  schedule: SimpleScheduleRunner | null | undefined,
  resId?: string,
  addUnits?: number,
  startISO = '2026-06-15',
  order: unknown = null,
): Promise<CompareMitigationsResult | null> {
  if (!project) return null;
  const cpm0 = (baseCpm && baseCpm.ok ? baseCpm : solveSimpleCpm(project, schedule)) as SimpleMitigationCpm;
  const targetRes = (project.resources || []).find((r) => r.id === resId) || (project.resources || [])[0];
  if (!targetRes) return null;

  const baseLoad = buildCalendarWeekLoad(project, cpm0, startISO);
  const resStat = baseLoad.byResource.find((r) => r.id === targetRes.id);
  const deltaUnits = Math.max(1, Math.round(Number(addUnits || (resStat && resStat.suggestedAdd) || 2)));
  const finishBeforeDay = finishDayOf(cpm0.makespan || 0);
  const finishBeforeISO = fmtDayISO(startISO, finishBeforeDay);
  const overloadsBefore = (cpm0.overloads || []).length;

  // Option A: Add +N crew capacity
  const addProj = cloneProject(project) as SimpleMitigationProject;
  const addRes = (addProj.resources || []).find((r) => r.id === targetRes.id)!;
  const nextCap = Math.max(1, Number(addRes.cap ?? addRes.limit ?? 1)) + deltaUnits;
  addRes.cap = nextCap;
  if ('limit' in addRes) addRes.limit = nextCap;
  const addCpm = solveSimpleCpm(addProj, schedule) as SimpleMitigationCpm;
  const addFinishDay = finishDayOf(addCpm.makespan || cpm0.makespan || 0);
  const addOverWeeks = (buildCalendarWeekLoad(addProj, addCpm, startISO).byResource.find((r) => r.id === targetRes.id) || { overWeeks: 0 }).overWeeks || 0;
  const overDays = Math.max(5, (resStat ? resStat.overWeeks : 1) * 5);
  const rate = Number(targetRes.rate || targetRes.costPerDay || 450);
  const estCostDelta = Math.round(deltaUnits * rate * overDays);

  // Option B: Level via real Rust/WASM leveling engine
  const levProj = cloneProject(project) as SimpleMitigationProject;
  let levCpm: SimpleMitigationCpm | null = null;
  try {
    if (schedule && typeof schedule.levelAsync === 'function') {
      levCpm = await schedule.levelAsync(order, levProj);
    }
  } catch {
    levCpm = null;
  }
  if (!levCpm || !levCpm.ok) levCpm = solveSimpleCpm(levProj, schedule) as SimpleMitigationCpm;

  const levFinishDay = finishDayOf(levCpm.makespan || cpm0.makespan || 0);
  const levSlipDays = Math.round(levFinishDay - finishBeforeDay);
  const movedIds = (project.activities || [])
    .filter((a) => cpm0.S && levCpm!.S && a.id in cpm0.S && a.id in levCpm!.S && Math.round(levCpm!.S[a.id] - cpm0.S[a.id]) !== 0)
    .map((a) => a.id);

  return {
    resId: targetRes.id,
    resName: targetRes.name || targetRes.id,
    addUnits: deltaUnits,
    finishBeforeDay,
    finishBeforeISO,
    overloadsBefore,
    optionAddCrew: {
      label: `Add +${deltaUnits} ${targetRes.name || targetRes.id} (${targetRes.cap ?? targetRes.limit ?? 1} → ${nextCap}/d)`,
      nextCap,
      finishDay: addFinishDay,
      finishISO: fmtDayISO(startISO, addFinishDay),
      slipDays: Math.round(addFinishDay - finishBeforeDay),
      overloadsAfter: (addCpm.overloads || []).length,
      resOverWeeksAfter: addOverWeeks,
      estCostDelta,
      nextProject: addProj,
      nextCpm: addCpm,
    },
    optionLevel: {
      label: 'Level Schedule (Rust/WASM)',
      finishDay: levFinishDay,
      finishISO: fmtDayISO(startISO, levFinishDay),
      slipDays: levSlipDays,
      overloadsAfter: (levCpm.overloads || []).length,
      movedCount: movedIds.length,
      movedIds,
      estCostDelta: 0,
      leveledCpm: levCpm,
    },
  };
}
