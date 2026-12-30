import { tr } from '../../i18n/index.ts';

export interface LevellingActivity {
  id: string;
  name?: string;
  dur?: number;
  req?: Record<string, number>;
  preds?: Array<{ id: string }>;
  [k: string]: unknown;
}

export interface LevellingResource {
  id: string;
  name?: string;
  cap?: number;
  [k: string]: unknown;
}

export interface LevellingProject {
  activities: LevellingActivity[];
  resources?: LevellingResource[];
  [k: string]: unknown;
}

export interface LevellingSchedule {
  S: Record<string, number>;
  F?: Record<string, number>;
  makespan?: number;
  makespanWd?: number;
  [k: string]: unknown;
}

export interface LevellingResourceLink {
  from: string;
  to: string;
  resource?: string;
  [k: string]: unknown;
}

export interface ExplainLevellingOptions {
  project?: LevellingProject | null;
  baseline?: LevellingSchedule | null;
  leveled?: LevellingSchedule | null;
  links?: LevellingResourceLink[] | null;
  fmtDate?: ((d: number) => string) | null;
  wdBetween?: ((s0: number, s1: number) => number) | null;
  topN?: number;
}

export interface MovedActivityExplanation {
  id: string;
  name: string;
  movedDays: number;
  baselineStart: string;
  leveledStart: string;
  resourceId: string | null;
  resourceName: string | null;
  limit: number | null;
  peakDemand: number | null;
  conflictDates: string;
  conflictDayStart: number | null;
  conflictDayEnd: number | null;
  reasonType: 'overallocated' | 'resource' | 'predecessor';
  summary: string;
}

export interface BottleneckResource {
  id: string;
  name: string;
  limit: number;
  peakDemand: number;
  delayedCount: number;
}

export interface LevellingExplanation {
  hasLevelling: boolean;
  movedCount: number;
  totalActivities: number;
  finishDelay: number;
  baselineFinish: string;
  leveledFinish: string;
  headline: string;
  topMoved: MovedActivityExplanation[];
  bottlenecks: BottleneckResource[];
  suggestedFix: string;
}

interface ResourceInfo {
  id: string;
  name: string;
  cap: number;
}

interface OverloadHit {
  resourceId: string;
  resourceName: string;
  limit: number;
  peakDemand: number;
  overload: number;
  conflictDays: number;
  conflictDayStart: number | null;
  conflictDayEnd: number | null;
}

function fmtNum(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const r = Math.round(v * 100) / 100;
  return String(r);
}

function dayWord(n: number): string {
  const r = Math.round(n * 10) / 10;
  return tr(r === 1 ? 'ws.ph.exp_day_one' : 'ws.ph.exp_day_many', { n: r }) as string;
}

function fmtDay(fmtDate: ((d: number) => string) | null | undefined, d: number | null | undefined): string {
  if (d == null) return '';
  if (typeof fmtDate === 'function') return String(fmtDate(d));
  return tr('ws.ph.exp_day_num', { d }) as string;
}

function fmtDateSpan(fmtDate: ((d: number) => string) | null | undefined, startDay: number | null | undefined, endDay: number | null | undefined): string {
  if (startDay == null) return '';
  if (endDay == null || endDay <= startDay) return fmtDay(fmtDate, startDay);
  return tr('ws.ph.exp_date_span', { start: fmtDay(fmtDate, startDay), end: fmtDay(fmtDate, endDay) }) as string;
}

function buildResourceMap(project: LevellingProject | null | undefined): Map<string, ResourceInfo> {
  const map = new Map<string, ResourceInfo>();
  for (const r of (project && project.resources) || []) {
    if (!r || !r.id) continue;
    map.set(r.id, {
      id: r.id,
      name: r.name || r.id,
      cap: typeof r.cap === 'number' && Number.isFinite(r.cap) ? r.cap : Infinity,
    });
  }
  return map;
}

function findOverallocatedResource(
  act: LevellingActivity,
  bS: number,
  bF: number | undefined,
  lS: number,
  activities: LevellingActivity[],
  baseline: LevellingSchedule,
  leveled: LevellingSchedule,
  resMap: Map<string, ResourceInfo>,
): OverloadHit | null {
  const req = act.req || {};
  const resIds = Object.keys(req).filter((k) => Number(req[k]) > 0);
  if (!resIds.length) return null;

  const spanEnd = Math.max(lS, bS + 1);
  let best: OverloadHit | null = null;

  for (const rId of resIds) {
    const info = resMap.get(rId);
    const limit = info ? info.cap : Infinity;
    if (!Number.isFinite(limit)) continue;
    const own = Number(req[rId]) || 0;

    let firstDay: number | null = null;
    let lastDay: number | null = null;
    let peakDemand = 0;
    let conflictDays = 0;

    for (let d = bS; d < spanEnd; d++) {
      let otherDemand = 0;
      for (const o of activities) {
        if (o.id === act.id) continue;
        const oReq = o.req && Number(o.req[rId]);
        if (!oReq) continue;
        const oS = leveled.S[o.id];
        const oF = leveled.F ? leveled.F[o.id] : undefined;
        if (oS != null && oF != null && oS <= d && d < oF) otherDemand += oReq;
      }
      const total = otherDemand + own;
      if (total > limit + 1e-9) {
        if (firstDay == null) firstDay = d;
        lastDay = d;
        conflictDays++;
        if (total > peakDemand) peakDemand = total;
      }
    }

    if (conflictDays === 0) {
      const baseEnd = Math.max(bF != null ? bF : bS + Math.max(1, act.dur || 1), spanEnd);
      for (let d = bS; d < baseEnd; d++) {
        let baseDemand = 0;
        for (const o of activities) {
          const oReq = o.req && Number(o.req[rId]);
          if (!oReq) continue;
          const oS = baseline.S[o.id];
          const oF = baseline.F ? baseline.F[o.id] : undefined;
          if (oS != null && oF != null && oS <= d && d < oF) baseDemand += oReq;
        }
        if (baseDemand > limit + 1e-9) {
          if (firstDay == null) firstDay = d;
          lastDay = d;
          conflictDays++;
          if (baseDemand > peakDemand) peakDemand = baseDemand;
        }
      }
    }

    if (conflictDays > 0) {
      const overload = peakDemand - limit;
      if (
        !best ||
        overload > best.overload + 1e-9 ||
        (Math.abs(overload - best.overload) <= 1e-9 && conflictDays > best.conflictDays) ||
        (Math.abs(overload - best.overload) <= 1e-9 && conflictDays === best.conflictDays && rId < best.resourceId)
      ) {
        best = {
          resourceId: rId,
          resourceName: info ? info.name : rId,
          limit,
          peakDemand,
          overload,
          conflictDays,
          conflictDayStart: firstDay,
          conflictDayEnd: lastDay,
        };
      }
    }
  }
  return best;
}

export function explainLevelling({ project, baseline, leveled, links, fmtDate, wdBetween, topN = 10 }: ExplainLevellingOptions = {}): LevellingExplanation {
  if (!project || !Array.isArray(project.activities) || !baseline || !baseline.S || !leveled || !leveled.S) {
    return {
      hasLevelling: false,
      movedCount: 0,
      totalActivities: project && Array.isArray(project.activities) ? project.activities.length : 0,
      finishDelay: 0,
      baselineFinish: '',
      leveledFinish: '',
      headline: tr('ws.ph.exp_lev_none_head') as string,
      topMoved: [],
      bottlenecks: [],
      suggestedFix: tr('ws.ph.exp_lev_none_fix') as string,
    };
  }

  const activities = project.activities;
  const byId = new Map(activities.map((a) => [a.id, a]));
  const resMap = buildResourceMap(project);
  const linkByTo = new Map<string, LevellingResourceLink>();
  for (const l of links || []) {
    if (l && l.to && !linkByTo.has(l.to)) linkByTo.set(l.to, l);
  }

  const dayDiff = (s0: number | undefined, s1: number | undefined): number => {
    if (s0 == null || s1 == null) return 0;
    if (typeof wdBetween === 'function') return Math.max(0, Math.round(wdBetween(s0, s1) * 10) / 10);
    return Math.max(0, Math.round((s1 - s0) * 10) / 10);
  };

  const movedById = new Map<string, number>();
  for (const a of activities) {
    const bS = baseline.S[a.id];
    const lS = leveled.S[a.id];
    if (bS != null && lS != null && lS > bS) {
      movedById.set(a.id, dayDiff(bS, lS));
    }
  }

  const bottleneckMap = new Map<string, BottleneckResource>();
  const movedItems: MovedActivityExplanation[] = [];

  for (const a of activities) {
    const movedDays = movedById.get(a.id) || 0;
    if (!(movedDays > 0)) continue;
    const bS = baseline.S[a.id];
    const bF = baseline.F ? baseline.F[a.id] : bS + (a.dur || 0);
    const lS = leveled.S[a.id];

    const over = findOverallocatedResource(a, bS, bF, lS, activities, baseline, leveled, resMap);
    if (over) {
      const dates = fmtDateSpan(fmtDate, over.conflictDayStart, over.conflictDayEnd);
      const summary = tr('ws.ph.exp_lev_reason_over', {
        days: dayWord(movedDays),
        res: over.resourceName,
        dates,
        limit: fmtNum(over.limit),
        demand: fmtNum(over.peakDemand),
      }) as string;
      movedItems.push({
        id: a.id,
        name: a.name || a.id,
        movedDays,
        baselineStart: fmtDay(fmtDate, bS),
        leveledStart: fmtDay(fmtDate, lS),
        resourceId: over.resourceId,
        resourceName: over.resourceName,
        limit: over.limit,
        peakDemand: over.peakDemand,
        conflictDates: dates,
        conflictDayStart: over.conflictDayStart,
        conflictDayEnd: over.conflictDayEnd,
        reasonType: 'overallocated',
        summary,
      });
      const prev = bottleneckMap.get(over.resourceId) || {
        id: over.resourceId,
        name: over.resourceName,
        limit: over.limit,
        peakDemand: over.peakDemand,
        delayedCount: 0,
      };
      prev.delayedCount++;
      if (over.peakDemand > prev.peakDemand) prev.peakDemand = over.peakDemand;
      bottleneckMap.set(over.resourceId, prev);
      continue;
    }

    const resLink = linkByTo.get(a.id);
    let drivingPred: { id: string; name: string; moved: number } | null = null;
    for (const p of a.preds || []) {
      const pMoved = movedById.get(p.id) || 0;
      if (pMoved > 0 && (!drivingPred || pMoved > drivingPred.moved)) {
        drivingPred = { id: p.id, name: (byId.get(p.id) || {}).name || p.id, moved: pMoved };
      }
    }

    if (resLink && resLink.resource) {
      const rInfo = resMap.get(resLink.resource);
      const rName = rInfo ? rInfo.name : resLink.resource;
      const dates = fmtDateSpan(fmtDate, bS, Math.max(bS, lS - 1));
      const summary = tr('ws.ph.exp_lev_reason_wait', {
        days: dayWord(movedDays),
        res: rName,
        dates,
        from: resLink.from,
      }) as string;
      movedItems.push({
        id: a.id,
        name: a.name || a.id,
        movedDays,
        baselineStart: fmtDay(fmtDate, bS),
        leveledStart: fmtDay(fmtDate, lS),
        resourceId: resLink.resource,
        resourceName: rName,
        limit: rInfo ? rInfo.cap : null,
        peakDemand: null,
        conflictDates: dates,
        conflictDayStart: bS,
        conflictDayEnd: Math.max(bS, lS - 1),
        reasonType: 'resource',
        summary,
      });
    } else if (drivingPred) {
      const summary = tr('ws.ph.exp_lev_reason_pred', {
        days: dayWord(movedDays),
        id: drivingPred.id,
        name: drivingPred.name,
        predDays: dayWord(drivingPred.moved),
      }) as string;
      movedItems.push({
        id: a.id,
        name: a.name || a.id,
        movedDays,
        baselineStart: fmtDay(fmtDate, bS),
        leveledStart: fmtDay(fmtDate, lS),
        resourceId: null,
        resourceName: null,
        limit: null,
        peakDemand: null,
        conflictDates: fmtDateSpan(fmtDate, bS, Math.max(bS, lS - 1)),
        conflictDayStart: bS,
        conflictDayEnd: Math.max(bS, lS - 1),
        reasonType: 'predecessor',
        summary,
      });
    } else {
      const dates = fmtDateSpan(fmtDate, bS, Math.max(bS, lS - 1));
      const summary = tr('ws.ph.exp_lev_reason_gen', { days: dayWord(movedDays), dates }) as string;
      movedItems.push({
        id: a.id,
        name: a.name || a.id,
        movedDays,
        baselineStart: fmtDay(fmtDate, bS),
        leveledStart: fmtDay(fmtDate, lS),
        resourceId: null,
        resourceName: null,
        limit: null,
        peakDemand: null,
        conflictDates: dates,
        conflictDayStart: bS,
        conflictDayEnd: Math.max(bS, lS - 1),
        reasonType: 'resource',
        summary,
      });
    }
  }

  movedItems.sort((a, b) =>
    b.movedDays - a.movedDays ||
    (b.reasonType === 'overallocated' ? 1 : 0) - (a.reasonType === 'overallocated' ? 1 : 0) ||
    a.id.localeCompare(b.id, undefined, { numeric: true }),
  );

  const bottlenecks = [...bottleneckMap.values()].sort(
    (a, b) => b.delayedCount - a.delayedCount || (b.peakDemand - b.limit) - (a.peakDemand - a.limit) || a.id.localeCompare(b.id),
  );

  const baseWd = baseline.makespanWd != null ? baseline.makespanWd : baseline.makespan;
  const levWd = leveled.makespanWd != null ? leveled.makespanWd : leveled.makespan;
  const finishDelay = baseWd != null && levWd != null ? Math.max(0, Math.round((levWd - baseWd) * 10) / 10) : 0;
  const baselineFinish = fmtDay(fmtDate, baseline.makespan);
  const leveledFinish = fmtDay(fmtDate, leveled.makespan);
  const movedCount = movedItems.length;

  let headline = '';
  if (movedCount === 0) {
    headline = tr('ws.ph.exp_lev_head_0', { finish: leveledFinish || baselineFinish }) as string;
  } else if (finishDelay === 0) {
    headline = tr(movedCount === 1 ? 'ws.ph.exp_lev_head_float_one' : 'ws.ph.exp_lev_head_float_many', { n: movedCount, finish: leveledFinish }) as string;
  } else {
    headline = tr(movedCount === 1 ? 'ws.ph.exp_lev_head_delay_one' : 'ws.ph.exp_lev_head_delay_many', { n: movedCount, delay: dayWord(finishDelay), from: baselineFinish, to: leveledFinish }) as string;
  }

  let suggestedFix = '';
  if (movedCount === 0) {
    suggestedFix = tr('ws.ph.exp_lev_fix_0') as string;
  } else if (finishDelay === 0) {
    suggestedFix = tr('ws.ph.exp_lev_fix_float') as string;
  } else if (bottlenecks.length > 0) {
    const top = bottlenecks[0];
    const extra = Math.max(1, Math.ceil(top.peakDemand - top.limit));
    suggestedFix = tr('ws.ph.exp_lev_fix_bottleneck', {
      name: top.name,
      extra,
      limit: fmtNum(top.limit),
      target: fmtNum(Math.ceil(top.peakDemand)),
      delay: dayWord(finishDelay),
    }) as string;
  } else {
    suggestedFix = tr('ws.ph.exp_lev_fix_gen', { delay: dayWord(finishDelay) }) as string;
  }

  return {
    hasLevelling: true,
    movedCount,
    totalActivities: activities.length,
    finishDelay,
    baselineFinish,
    leveledFinish,
    headline,
    topMoved: movedItems.slice(0, topN),
    bottlenecks,
    suggestedFix,
  };
}
