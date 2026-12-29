// Pure TypeScript parity helpers for Track 1: Resources, Calendars, Multi-Resource Assignments & Stacked Histogram.

export type ResKind = 'labour' | 'nonlabour' | 'material';
export type P6ResType = 'RT_Labor' | 'RT_Equip' | 'RT_Mat';

export interface ParityCalendar {
  id: string;
  name?: string;
  week?: boolean[];
  day0?: number;
  horizon?: number;
  hoursPerDay?: number;
  isWork?: Uint8Array | number[] | boolean[];
  workList?: number[];
  exceptions?: number[];
  workExceptions?: number[];
}

export interface ParityResource {
  id: string;
  name?: string;
  cap?: number;
  rate?: number;
  overtimeRate?: number;
  type?: string;
  role?: string;
  cal?: string;
  color?: string;
}

export interface ParityAsgRow {
  rsrc: string;
  role?: string;
  unitsPerDay: number;
  rate0?: number;
  lag?: number;
  start?: number | null;
  finish?: number | null;
  budgeted?: number | null;
  actual?: number;
  remaining?: number | null;
  rateSource?: string;
  overtimeFactor?: number;
  overrideRate?: number | null;
  curve?: string;
}

export interface ParityActivity {
  id: string;
  name?: string;
  dur?: number;
  cal?: string;
  req?: Record<string, number>;
  asg?: ParityAsgRow[];
  status?: string;
}

export interface ParityProject {
  activities?: ParityActivity[];
  resources?: ParityResource[];
  roles?: Array<{ id: string; code?: string; name?: string }>;
  calendars?: Record<string, ParityCalendar>;
  defaultCal?: string;
  ext?: Record<string, any>;
}

const EPS = 1e-9;
const DAY_MS = 86400000;

export function resourceTypeToP6(kind: string | undefined | null): P6ResType {
  if (kind === 'nonlabour' || kind === 'nonlabor' || kind === 'equipment' || kind === 'RT_Equip' || kind === 'RT_Nonlabor') return 'RT_Equip';
  if (kind === 'material' || kind === 'RT_Mat') return 'RT_Mat';
  return 'RT_Labor';
}

export function p6TypeToResource(type: string | undefined | null): ResKind {
  if (type === 'RT_Equip' || type === 'RT_Nonlabor' || type === 'nonlabour' || type === 'nonlabor' || type === 'equipment') return 'nonlabour';
  if (type === 'RT_Mat' || type === 'material') return 'material';
  return 'labour';
}

export function calendarHoursPerDay(project: ParityProject | null | undefined, calId?: string | null): number {
  const cals = project?.calendars;
  if (!cals) return 8;
  const key = calId || project?.defaultCal || '';
  const c = cals[key] || (project?.defaultCal ? cals[project.defaultCal] : undefined);
  const h = c && Number(c.hoursPerDay);
  return Number.isFinite(h) && h > 0 ? h : 8;
}

export function resourceCalendarOf(project: ParityProject | null | undefined, res: ParityResource | null | undefined): string {
  if (!res) return '';
  if (res.cal) return String(res.cal);
  const x17 = project?.ext?.F17?.res;
  const e = x17 && x17[res.id];
  return e && e.calendar ? String(e.calendar) : '';
}

export function resourceOvertimeRateOf(project: ParityProject | null | undefined, res: ParityResource | null | undefined): number {
  if (!res) return 0;
  if (res.overtimeRate != null && Number.isFinite(Number(res.overtimeRate))) return Number(res.overtimeRate);
  const x17 = project?.ext?.F17?.res;
  const e = x17 && x17[res.id];
  if (e && e.overtimeRate != null && Number.isFinite(Number(e.overtimeRate))) return Number(e.overtimeRate);
  return 0;
}

export function syncActivityAsgFromReq<T extends ParityActivity>(activity: T, rid: string, units: number): T {
  if (!Array.isArray(activity.asg)) return activity;
  const dur = Math.max(0, Number(activity.dur) || 0);
  const nextAsg = activity.asg.map((g) => ({ ...g }));
  const idx = nextAsg.findIndex((g) => g.rsrc === rid);
  if (units <= 0) {
    if (idx >= 0) nextAsg.splice(idx, 1);
  } else if (idx >= 0) {
    const row = nextAsg[idx];
    const budgeted = Math.round(units * dur * 100) / 100;
    const actual = Number(row.actual) || 0;
    nextAsg[idx] = {
      ...row,
      unitsPerDay: units,
      budgeted,
      remaining: activity.status === 'Complete' ? 0 : Math.max(0, Math.round((budgeted - actual) * 100) / 100),
    };
  } else {
    const budgeted = Math.round(units * dur * 100) / 100;
    nextAsg.push({
      rsrc: rid,
      role: '',
      unitsPerDay: units,
      rate0: units,
      lag: 0,
      start: null,
      finish: null,
      budgeted,
      actual: 0,
      remaining: activity.status === 'Complete' ? 0 : budgeted,
    });
  }
  return { ...activity, asg: nextAsg };
}

export interface ActivityAssignmentItem {
  rid: string;
  name: string;
  type: ResKind;
  units: number;
  cap: number;
  hours: number;
  perHour: number;
  overtimeRate: number;
  overtimeFactor: number;
  cost: number;
  overCap: boolean;
}

export interface ActivityAssignmentTotals {
  count: number;
  totalUnits: number;
  totalHours: number;
  totalCost: number;
  items: ActivityAssignmentItem[];
}

export function computeAssignmentTotals(
  project: ParityProject | null | undefined,
  activity: ParityActivity | null | undefined,
): ActivityAssignmentTotals {
  if (!project || !activity) return { count: 0, totalUnits: 0, totalHours: 0, totalCost: 0, items: [] };
  const dur = Math.max(0, Number(activity.dur) || 0);
  const hpd = calendarHoursPerDay(project, activity.cal || project.defaultCal);
  const resById = new Map<string, ParityResource>((project.resources || []).map((r) => [r.id, r]));
  const x11 = project.ext?.F11?.asg || {};
  const x17 = project.ext?.F17?.res || {};
  const asgByRes = new Map<string, ParityAsgRow>();
  if (Array.isArray(activity.asg)) {
    for (const g of activity.asg) if (g.rsrc) asgByRes.set(g.rsrc, g);
  }
  const items: ActivityAssignmentItem[] = [];
  let totalUnits = 0;
  let totalHours = 0;
  let totalCost = 0;

  for (const [rid, rawU] of Object.entries(activity.req || {})) {
    const units = Number(rawU) || 0;
    if (units <= 0) continue;
    const r = resById.get(rid);
    const e11 = x11[`${activity.id}|r|${rid}`] || {};
    const e17 = x17[rid] || {};
    const asg = asgByRes.get(rid);
    const load = e11.load != null && Number.isFinite(Number(e11.load)) ? Number(e11.load) : 100;
    const effUnits = units * (load / 100);
    const hours = Math.round(dur * hpd * effUnits * 100) / 100;
    const resHpd = calendarHoursPerDay(project, resourceCalendarOf(project, r) || project.defaultCal);
    const compSum = Array.isArray(e17.costs) && e17.costs.length
      ? e17.costs.reduce((s: number, c: { perHour?: number }) => s + (Number(c.perHour) || 0), 0)
      : null;
    const perHour = compSum != null ? compSum : ((Number(r?.rate) || 0) / (resHpd || 8));
    const overtimeRate = resourceOvertimeRateOf(project, r);
    const overtimeFactor = asg?.overtimeFactor != null && Number.isFinite(Number(asg.overtimeFactor)) ? Number(asg.overtimeFactor) : 1;
    const effRate = overtimeFactor > 1 && overtimeRate > 0
      ? (perHour + (overtimeFactor - 1) * overtimeRate) / overtimeFactor
      : perHour * overtimeFactor;
    const cost = Math.round(hours * effRate * 100) / 100;
    const cap = Number(r?.cap) || 0;
    const type = p6TypeToResource(e17.type || r?.type);
    items.push({
      rid,
      name: r?.name || rid,
      type,
      units: Math.round(effUnits * 100) / 100,
      cap,
      hours,
      perHour: Math.round(perHour * 100) / 100,
      overtimeRate,
      overtimeFactor,
      cost,
      overCap: cap > 0 && effUnits > cap + EPS,
    });
    totalUnits += effUnits;
    totalHours += hours;
    totalCost += cost;
  }

  return {
    count: items.length,
    totalUnits: Math.round(totalUnits * 100) / 100,
    totalHours: Math.round(totalHours * 100) / 100,
    totalCost: Math.round(totalCost * 100) / 100,
    items,
  };
}

export function computeWorkdayMask(
  project: ParityProject | null | undefined,
  calId?: string | null,
): (dayIdx: number) => boolean {
  const cals = project?.calendars;
  if (!cals) return () => true;
  const cal = (calId && cals[calId]) || (project?.defaultCal ? cals[project.defaultCal] : undefined);
  if (!cal) return () => true;
  return (dayIdx: number) => {
    if (cal.isWork && dayIdx >= 0 && dayIdx < cal.isWork.length) return Boolean(cal.isWork[dayIdx]);
    if (cal.week && cal.week.length === 7) {
      const wd = (((Number(cal.day0) || 0) + dayIdx) % 7 + 7) % 7;
      return Boolean(cal.week[wd]);
    }
    return true;
  };
}

export interface StackedSegment {
  key: string;
  label: string;
  color: string;
  value: number;
}

export interface HistogramDriver {
  actId: string;
  actName: string;
  resId: string;
  resName: string;
  units: number;
  hours: number;
  startDay: number;
  finishDay: number;
}

export interface StackedHistogramBucket {
  index: number;
  t0: number;
  t1: number;
  total: number;
  cap: number;
  over: boolean;
  overload: number;
  segments: StackedSegment[];
  drivers: HistogramDriver[];
}

export interface StackedHistogramModel {
  buckets: StackedHistogramBucket[];
  peak: number;
  capPeak: number;
  overCount: number;
  unitLabel: string;
}

export interface StackedHistogramInput {
  project: ParityProject;
  rows: Array<{
    id: string;
    name: string;
    color?: string;
    series: Float32Array | number[];
    avail: Float32Array | number[];
    cap?: number;
  }>;
  S: Record<string, number>;
  F: Record<string, number>;
  span: number;
  bucket: 'day' | 'week' | 'month';
  mode: 'units' | 'hours';
  day0: number;
  hpd: number;
  selectedResourceId?: string;
  roleFilter?: string;
}

const SEGMENT_PALETTE = [
  'var(--accent)',
  'var(--ok)',
  'var(--warn)',
  'var(--ink)',
  'var(--accent-ink)',
  'var(--ok-ink)',
];

export function filterResourcesByRole<T extends { id: string }>(
  project: ParityProject | null | undefined,
  rows: T[],
  roleFilter: string,
): T[] {
  if (!roleFilter || roleFilter === 'all') return rows;
  const resById = new Map((project?.resources || []).map((r) => [r.id, r]));
  const x17 = project?.ext?.F17?.res || {};
  return rows.filter((row) => {
    const r = resById.get(row.id);
    const e17 = x17[row.id] || {};
    if (roleFilter === 'type:labour' || roleFilter === 'type:nonlabour' || roleFilter === 'type:material') {
      return p6TypeToResource(e17.type || r?.type) === roleFilter.slice(5);
    }
    if (roleFilter.startsWith('role:')) {
      return String(r?.role || '') === roleFilter.slice(5);
    }
    if (roleFilter.startsWith('pool:')) {
      return String(e17.pool || '') === roleFilter.slice(5);
    }
    return true;
  });
}

export function buildStackedHistogram(input: StackedHistogramInput): StackedHistogramModel {
  const { project, rows, S, F, span, bucket, mode, day0, hpd, selectedResourceId = '', roleFilter = 'all' } = input;
  const filteredByRole = filterResourcesByRole(project, rows, roleFilter);
  const activeRows = selectedResourceId && selectedResourceId !== '__all__'
    ? filteredByRole.filter((r) => r.id === selectedResourceId)
    : filteredByRole;

  const n = Math.max(1, span + 1);
  const resById = new Map((project.resources || []).map((r) => [r.id, r]));
  const acts = project.activities || [];
  const defWorkday = computeWorkdayMask(project, project.defaultCal);
  const resWorkday = new Map<string, (d: number) => boolean>();
  for (const r of activeRows) {
    const calId = resourceCalendarOf(project, resById.get(r.id)) || project.defaultCal;
    resWorkday.set(r.id, computeWorkdayMask(project, calId));
  }

  const singleRes = activeRows.length === 1 ? activeRows[0] : null;
  const buckets: StackedHistogramBucket[] = [];
  let peak = 0;
  let capPeak = 0;
  let overCount = 0;

  let bIdx = 0;
  for (let t = 0; t < n;) {
    let t1: number;
    if (bucket === 'week') t1 = Math.min(n, t + 7);
    else if (bucket === 'month') {
      const d = new Date(day0 + t * DAY_MS);
      t1 = Math.min(n, Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - day0) / DAY_MS));
    } else t1 = Math.min(n, t + 1);
    if (t1 <= t) t1 = t + 1;

    let total = 0;
    let cap = mode === 'hours' ? 0 : 0;

    // Capacity across active resources in this bucket
    if (mode === 'hours') {
      for (const r of activeRows) {
        const rHpd = calendarHoursPerDay(project, resourceCalendarOf(project, resById.get(r.id)) || project.defaultCal);
        const wdFn = resWorkday.get(r.id) || defWorkday;
        for (let i = t; i < t1; i++) {
          if (wdFn(i)) cap += (r.avail[i] ?? r.cap ?? 0) * rHpd;
        }
      }
    } else {
      let minCap = Infinity;
      for (let i = t; i < t1; i++) {
        let dayCap = 0;
        for (const r of activeRows) dayCap += r.avail[i] ?? r.cap ?? 0;
        if (dayCap < minCap) minCap = dayCap;
      }
      cap = Number.isFinite(minCap) ? minCap : 0;
    }

    // Driving activities active in [t, t1) for any active resource
    const activeSet = new Set(activeRows.map((r) => r.id));
    const drivers: HistogramDriver[] = [];
    for (const a of acts) {
      const as = S[a.id];
      const af = F[a.id];
      if (as == null || af == null || af <= t || as >= t1) continue;
      const actWd = computeWorkdayMask(project, a.cal || project.defaultCal);
      const actHpd = calendarHoursPerDay(project, a.cal || project.defaultCal);
      let workDaysInBucket = 0;
      for (let d = Math.max(t, as); d < Math.min(t1, af); d++) {
        if (actWd(d)) workDaysInBucket++;
      }
      if (workDaysInBucket <= 0) continue;
      for (const [rid, rawU] of Object.entries(a.req || {})) {
        const u = Number(rawU) || 0;
        if (u <= 0 || !activeSet.has(rid)) continue;
        const rObj = resById.get(rid);
        drivers.push({
          actId: a.id,
          actName: a.name || a.id,
          resId: rid,
          resName: rObj?.name || rid,
          units: Math.round(u * 100) / 100,
          hours: Math.round(workDaysInBucket * u * actHpd * 100) / 100,
          startDay: as,
          finishDay: af,
        });
      }
    }

    // Demand & stacked segments
    const segments: StackedSegment[] = [];
    if (singleRes) {
      let peakDay = t;
      let peakVal = 0;
      if (mode === 'hours') {
        const rHpd = calendarHoursPerDay(project, resourceCalendarOf(project, resById.get(singleRes.id)) || project.defaultCal);
        for (let i = t; i < t1; i++) total += (singleRes.series[i] || 0) * rHpd;
        drivers.forEach((dr, idx) => {
          if (dr.hours > 0) {
            segments.push({
              key: dr.actId,
              label: `${dr.actId} ${dr.actName}`,
              color: SEGMENT_PALETTE[idx % SEGMENT_PALETTE.length],
              value: dr.hours,
            });
          }
        });
      } else {
        for (let i = t; i < t1; i++) {
          const v = singleRes.series[i] || 0;
          if (v > peakVal) { peakVal = v; peakDay = i; }
        }
        total = peakVal;
        const peakDrivers = drivers.filter((dr) => dr.startDay <= peakDay && dr.finishDay > peakDay);
        peakDrivers.forEach((dr, idx) => {
          segments.push({
            key: dr.actId,
            label: `${dr.actId} ${dr.actName}`,
            color: SEGMENT_PALETTE[idx % SEGMENT_PALETTE.length],
            value: dr.units,
          });
        });
      }
      const segSum = segments.reduce((s, x) => s + x.value, 0);
      if (total > 0 && segSum > 0 && Math.abs(segSum - total) > 1e-4) {
        const scale = total / segSum;
        for (const seg of segments) seg.value *= scale;
      } else if (total > 0 && segments.length === 0) {
        segments.push({ key: singleRes.id, label: singleRes.name, color: singleRes.color || 'var(--accent)', value: total });
      }
    } else {
      if (mode === 'hours') {
        for (const r of activeRows) {
          const rHpd = calendarHoursPerDay(project, resourceCalendarOf(project, resById.get(r.id)) || project.defaultCal);
          let rSum = 0;
          for (let i = t; i < t1; i++) rSum += (r.series[i] || 0) * rHpd;
          if (rSum > 0) {
            total += rSum;
            segments.push({ key: r.id, label: r.name, color: r.color || 'var(--accent)', value: rSum });
          }
        }
      } else {
        let peakDay = t;
        let peakVal = 0;
        for (let i = t; i < t1; i++) {
          let daySum = 0;
          for (const r of activeRows) daySum += r.series[i] || 0;
          if (daySum > peakVal) { peakVal = daySum; peakDay = i; }
        }
        total = peakVal;
        for (const r of activeRows) {
          const v = r.series[peakDay] || 0;
          if (v > 0) segments.push({ key: r.id, label: r.name, color: r.color || 'var(--accent)', value: v });
        }
      }
    }

    let over = total > cap + EPS;
    let overload = over ? Math.round((total - cap) * 100) / 100 : 0;
    if (!singleRes && !over) {
      let indOver = 0;
      for (const r of activeRows) {
        if (mode === 'hours') {
          const rHpd = calendarHoursPerDay(project, resourceCalendarOf(project, resById.get(r.id)) || project.defaultCal);
          const wdFn = resWorkday.get(r.id) || defWorkday;
          let rDem = 0, rCap = 0;
          for (let i = t; i < t1; i++) {
            rDem += (r.series[i] || 0) * rHpd;
            if (wdFn(i)) rCap += (r.avail[i] ?? r.cap ?? 0) * rHpd;
          }
          if (rDem > rCap + EPS) indOver += rDem - rCap;
        } else {
          let rMaxOver = 0;
          for (let i = t; i < t1; i++) {
            const diff = (r.series[i] || 0) - (r.avail[i] ?? r.cap ?? 0);
            if (diff > rMaxOver) rMaxOver = diff;
          }
          if (rMaxOver > EPS) indOver += rMaxOver;
        }
      }
      if (indOver > EPS) {
        over = true;
        overload = Math.round(indOver * 100) / 100;
      }
    }
    if (over) overCount++;
    if (total > peak) peak = total;
    if (cap > capPeak) capPeak = cap;

    buckets.push({
      index: bIdx++,
      t0: t,
      t1,
      total: Math.round(total * 100) / 100,
      cap: Math.round(cap * 100) / 100,
      over,
      overload,
      segments,
      drivers,
    });
    t = t1;
  }

  return {
    buckets,
    peak: Math.round(peak * 100) / 100,
    capPeak: Math.round(capPeak * 100) / 100,
    overCount,
    unitLabel: mode === 'hours' ? 'h' : 'u/d',
  };
}
