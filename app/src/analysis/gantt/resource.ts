// Resource Gantt roll-up, histogram modes, and diagram-strip series (SPG-26..29 / F52). Pure.
import { evaColor } from '../../util/userPrefs.ts';
import { sCurve } from '../timecost/playback.ts';

export interface GanttResourceDef {
  id: string;
  name: string;
  type?: string;
  dept?: string;
  rate?: number;
  cap?: number;
  color?: string;
}

export interface GanttResourceActivity {
  id: string;
  dur: number;
  cal?: string;
  req?: Record<string, number>;
  [key: string]: unknown;
}

export interface GanttResourceProject {
  defaultCal: string;
  dataDate?: number;
  calendars: Record<string, { hoursPerDay?: number }>;
  resources: GanttResourceDef[];
  activities: GanttResourceActivity[];
}

export interface DepartmentRollup<R extends GanttResourceDef = GanttResourceDef> {
  name: string;
  resources: R[];
  qty: number;
  dur: number;
  cost: number;
  first: number | null;
  last: number | null;
}

export interface HistogramBucket {
  t0: number;
  t1: number;
  v: number;
  avail: number;
  over: boolean;
}

export interface PanelPoint {
  t: number;
  v: number;
  label?: string;
}

export interface PanelSeries {
  name: string;
  color: string;
  pts: PanelPoint[];
  point?: boolean;
}

export type DiagramPanelResult =
  | { note: string }
  | { series: PanelSeries[]; unit?: string; cap?: number; spi?: number | null; indexed?: boolean };

/** Department rows: resources grouped by type (P6 rsrc_type) with quantity, duration and cost roll-ups. */
export function departments<R extends GanttResourceDef>(
  project: Omit<GanttResourceProject, 'resources'> & { resources: R[] },
  S: Record<string, number>,
  F: Record<string, number>,
): Array<DepartmentRollup<R>> {
  const groups = new Map<string, { name: string; resources: R[]; qty: number; dur: number; cost: number; first: number; last: number }>();
  for (const r of project.resources) {
    const g = r.type || r.dept || 'Resources';
    if (!groups.has(g)) groups.set(g, { name: g, resources: [], qty: 0, dur: 0, cost: 0, first: Infinity, last: -Infinity });
    const d = groups.get(g)!; d.resources.push(r);
    for (const a of project.activities) {
      const u = (a.req || {})[r.id]; if (!(u > 0) || a.dur <= 0 || S[a.id] === undefined) continue;
      const cal = project.calendars[a.cal || project.defaultCal], hpd = (cal && cal.hoursPerDay) || 8;
      d.qty += u * a.dur * hpd; d.dur += a.dur; d.cost += u * a.dur * hpd * ((r.rate || 0) / hpd);
      d.first = Math.min(d.first, S[a.id]); d.last = Math.max(d.last, F[a.id]);
    }
  }
  return [...groups.values()].map(d => ({ ...d, first: isFinite(d.first) ? d.first : null, last: isFinite(d.last) ? d.last : null }));
}

/** Daily demand of one resource (units) or hours; usage = dd.usage[id] (units per day). */
export function dailySeries(
  _project: unknown,
  r: { id: string },
  usage: Record<string, number[]> | null | undefined,
  win: number,
  mode?: string,
): number[] {
  const u = (usage && usage[r.id]) || [];
  const hpd = 8;
  return Array.from({ length: win }, (_, t) => (u[t] || 0) * (mode === 'hours' ? hpd : 1));
}
/** Sum resource series of several resources (resource-centre option). */
export const sumSeries = (list: number[][]): number[] =>
  list.reduce<number[]>((acc, s) => { s.forEach((v, i) => { acc[i] = (acc[i] || 0) + v; }); return acc; }, []);
/** Buckets of `size` days (day 1, week 7, month ~30 by calendar): peak/sum per bucket → [{t0,t1,v,over}]. */
export function bucketize(series: number[], cap: number, bucket: string | undefined, day0: number, mode?: string): HistogramBucket[] {
  const out: HistogramBucket[] = []; const DAY = 86400000;
  const size = bucket === 'week' ? 7 : bucket === 'month' ? 0 : 1;
  for (let t = 0; t < series.length;) {
    let t1: number;
    if (size) t1 = Math.min(series.length, t + size);
    else { const d = new Date(day0 + t * DAY); t1 = Math.min(series.length, Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - day0) / DAY)); }
    if (t1 <= t) t1 = t + 1;
    let v = 0; for (let i = t; i < t1; i++) v = mode === 'hours' ? v + series[i] : Math.max(v, series[i]);
    const c = mode === 'hours' ? cap * (t1 - t) * 8 : cap;
    out.push({ t0: t, t1, v, avail: c, over: v > c });
    t = t1;
  }
  return out;
}
/** Total hours across the project of every assignment (used to check the histogram sums to the XER hours). */
export function totalAssignmentHours(project: GanttResourceProject, S: Record<string, number>): number {
  let h = 0;
  for (const a of project.activities) { if (a.dur <= 0 || S[a.id] === undefined) continue; const cal = project.calendars[a.cal || project.defaultCal], hpd = (cal && cal.hoursPerDay) || 8; for (const k of Object.keys(a.req || {})) h += (a.req![k]) * a.dur * hpd; }
  return h;
}

// --- diagram strip panels: each returns { note } when it cannot draw, or { series:[{name,color,pts:[{t,v}]}], unit } ---
const per = (project: unknown, cpm: { makespan: number; [key: string]: unknown }, priced: unknown) =>
  sCurve(project as Parameters<typeof sCurve>[0], cpm as Parameters<typeof sCurve>[1], priced as Parameters<typeof sCurve>[2], 0, Math.ceil(cpm.makespan));
/** Cost per period and cumulative S-curve. priced = priceProject(...).per or null. */
export function costPanel(project: unknown, cpm: { makespan: number; [key: string]: unknown }, priced: unknown, cumulative: boolean): DiagramPanelResult {
  if (!priced) return { note: 'cost not set up (F42)' };
  const cum = per(project, cpm, priced);
  if (!cum.length || cum[0].v == null) return { note: 'cost not set up (F42)' };
  const pts: PanelPoint[] = cumulative ? cum.map(p => ({ t: p.t, v: p.v! })) : cum.map((p, i) => ({ t: p.t, v: i ? p.v! - cum[i - 1].v! : 0 }));
  return { unit: '', series: [{ name: cumulative ? 'Cumulative cost' : 'Cost per day', color: '#171717', pts }] };
}
/**
 * EVA on the shared axis: PV = planned cost spread over each activity's baseline span, EV = BAC x physical % at the
 * data date (one point: the schedule carries no EV history). bacOf(a) and pctOf(a) come from the caller.
 * → { series:[PV curve, EV point], spi } or { note }
 */
export function evaPanel<A extends { id: string }>(
  project: { activities: A[]; dataDate?: number },
  cpm: { S: Record<string, number>; F: Record<string, number>; makespan: number },
  { bacOf, pctOf }: { bacOf: (a: A) => number; pctOf: (a: A) => number | null | undefined },
): DiagramPanelResult {
  const acts = project.activities.filter(a => cpm.S[a.id] !== undefined && bacOf(a) > 0);
  if (!acts.length) return { note: 'cost not set up (F42)' };
  const dd = (project.dataDate ?? 0) | 0, n = Math.ceil(cpm.makespan) + 1, pv: PanelPoint[] = [];
  for (let t = 0; t <= n; t++) { let v = 0; for (const a of acts) { const s = cpm.S[a.id], f = cpm.F[a.id]; v += bacOf(a) * (t <= s ? 0 : t >= f || f <= s ? 1 : (t - s) / (f - s)); } pv.push({ t, v }); }
  let ev = 0; for (const a of acts) ev += bacOf(a) * ((pctOf(a) || 0) / 100);
  const pvDd = (pv[Math.min(dd, n)] || { v: 0 }).v;
  const series: PanelSeries[] = [{ name: 'PV', color: evaColor('pv', '#A3A3A3'), pts: pv }];
  if (dd > 0) series.push({ name: 'EV', color: evaColor('ev', '#2F6B4F'), pts: [{ t: dd, v: ev }], point: true });
  return { series, spi: pvDd > 0 && dd > 0 ? +(ev / pvDd).toFixed(2) : null };
}
/** Workload of a chosen resource or group: daily units or hours over time. */
export function workloadPanel(
  project: { resources: GanttResourceDef[] },
  usage: Record<string, number[]> | null | undefined,
  win: number,
  resId: string | null | undefined,
  mode?: string,
  centre?: boolean,
): DiagramPanelResult {
  const rs = resId ? project.resources.filter(r => r.id === resId) : centre ? project.resources : project.resources.slice(0, 1);
  if (!rs.length) return { note: 'no resources' };
  const s = sumSeries(rs.map(r => dailySeries(project, r, usage, win, mode)));
  const cap = rs.reduce((a, r) => a + (r.cap || 0), 0) * (mode === 'hours' ? 8 : 1);
  return { unit: mode === 'hours' ? 'h' : '', cap, series: [{ name: rs.length > 1 ? 'Group workload' : rs[0].name, color: '#3E7CB1', pts: s.map((v, t) => ({ t, v })) }] };
}
/** Trend across revisions (F17): finish day of each stored revision, oldest first. revs: [{label, finishDay}] */
export function trendPanel(revs: Array<{ label: string; finishDay?: number | null }> | null | undefined): DiagramPanelResult {
  const pts: PanelPoint[] = (revs || []).filter((r): r is { label: string; finishDay: number } => r.finishDay != null).map((r, i) => ({ t: i, v: r.finishDay, label: r.label }));
  return pts.length > 1 ? { series: [{ name: 'Finish (project day)', color: evaColor('dur', '#B4451F'), pts }], unit: 'd', indexed: true } : { note: 'needs at least two stored revisions' };
}
/** Path for a series scaled into a panel of height h (top pad 6, bottom pad 6) and x = t*ppd. */
export function seriesPath(pts: Array<{ t: number; v: number }>, ppd: number, h: number, vmax: number, vmin = 0): string {
  const span = Math.max(1e-9, vmax - vmin);
  return pts.map((p, i) => (i ? 'L' : 'M') + (p.t * ppd).toFixed(1) + ',' + (h - 6 - ((p.v - vmin) / span) * (h - 12)).toFixed(1)).join(' ');
}
