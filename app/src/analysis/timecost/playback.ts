// Time-lapse playback (F23): planned progress at a playback day and the cumulative planned cost S-curve.
// Day indices on the engine grid (exclusive finish). Completed work is 100% and costs nothing (never priced).
// TODO(US-ES01): the S-curve basis here (cost, labour-hours, activity count) must stay the same as the Trend S-curve's.
// forensics/trend.js cumulativePlan(src, 'count' | 'cost') is that single definition and is owned by the Trend work package;
// until it exports a per-day series on this day grid, countCurve below follows its count rule (cumulative activities
// finished, whole days, LOE excluded) and cost uses sCurve's even spread. Switch to cumulativePlan once it is available.

import { wasmPlaybackCountCurve, wasmPlaybackSCurve } from '../../engine/analysisWasmBridge.ts';

export const PERIOD = 7; // one tick = one week

export interface CurvePoint {
  t: number;
  v: number | null;
}

export interface ActivityCostPiece {
  td?: number;
  fixed?: number;
}

export interface BaselineRef {
  label: string;
  cid: string | number;
  project: any;
  startDate?: string;
}

export type PlaySpeed = 1 | 2 | 4;
export type SCurveBasis = 'cost' | 'hours' | 'count';

export interface PlaySourceResolved {
  key: string;
  label: string;
  project: any;
  res: any;
  scenario?: boolean;
}

/** Planned fraction complete of activity a at day t under schedule res. */
export function progressAt(a: any, res: any, t: number): number {
  if (a.status === 'Complete') return 1;
  const s = res.S[a.id], f = res.F[a.id];
  if (s == null || f == null) return 0; // not in this schedule (another source's activity list)
  if (t <= s) return 0;
  if (t >= f) return 1;
  return (t - s) / (f - s);
}

/**
 * Cumulative planned cost at each day t0..t1: every activity's cost (td + fixed) spread evenly over its
 * remaining span [max(S, dataDate), F). Returns [{t, v}]; v is null when nothing is priced.
 */
export function sCurve(project: any, res: any, per: Record<string, ActivityCostPiece> | null | undefined, t0: number, t1: number): CurvePoint[] {
  const DD = project.dataDate | 0;
  const acts = project.activities;
  const n = acts.length;
  if (n > 0 && t1 >= t0 && per) {
    const starts = new Float64Array(n);
    const finishes = new Float64Array(n);
    const costs = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = acts[i];
      const c = per[a.id];
      const cost = c ? (c.td || 0) + (c.fixed || 0) : 0;
      costs[i] = cost;
      if (cost) {
        starts[i] = res.S[a.id];
        finishes[i] = res.F[a.id];
      }
    }
    const w = wasmPlaybackSCurve(starts, finishes, costs, DD, t0, t1);
    if (w) {
      const any = w[0] > 0.5;
      const len = t1 - t0 + 1;
      const out: CurvePoint[] = new Array(len);
      for (let i = 0; i < len; i++) out[i] = { t: t0 + i, v: any ? w[1 + i] : null };
      return out;
    }
  }
  const daily = new Map<number, number>();
  let any = false;
  for (const a of acts) {
    const c = per && per[a.id]; if (!c) continue;
    const cost = (c.td || 0) + (c.fixed || 0); if (!cost) continue;
    any = true;
    const s = Math.max(DD, res.S[a.id]), f = Math.max(s + 1, res.F[a.id]);
    for (let t = s; t < f; t++) daily.set(t, (daily.get(t) || 0) + cost / (f - s));
  }
  const out: CurvePoint[] = [];
  let v = 0;
  for (let t = t0; t <= t1; t++) { v += daily.get(t - 1) || 0; out.push({ t, v: any ? v : null }); }
  return out;
}

/**
 * Cumulative planned labour-hours at each day t0..t1: every activity's resource units × hpd × remaining
 * duration, spread evenly over [max(S, dataDate), F). v is null when no activity has a resource demand.
 * ponytail: every resource in `req` counts as labour (plant included); filter by resource id if a split is asked for.
 */
export function hoursCurve(project: any, res: any, t0: number, t1: number, hpd = 8): CurvePoint[] {
  const per: Record<string, ActivityCostPiece> = {};
  for (const a of project.activities) {
    if (a.status === 'Complete') continue;
    const units = Object.values(a.req || {}).reduce((s: number, u: unknown) => s + (+(u as number) || 0), 0);
    const d = a.status === 'Active' ? (a.remain ?? a.dur) : a.dur;
    if (units > 0 && d > 0) per[a.id] = { td: units * hpd * d };
  }
  return sCurve(project, res, per, t0, t1);
}

/**
 * Baseline for the S-curve strip (T-44-08): the earliest saved Projects-store version that is not the open one.
 * revs: loadRevisions() output, oldest first ({ key, cid, label, project, startDate }); openCid: the open version.
 * → { label, cid, project, startDate } or null (no other saved version: the strip says so, it never invents one).
 */
export function pickBaseline(revs: any[] | null | undefined, openCid: string | number | null | undefined): BaselineRef | null {
  const r = (revs || []).find(x => x.cid && x.cid !== openCid && x.key !== 'open' && x.project && x.project.activities && x.project.activities.length);
  return r ? { label: r.label, cid: r.cid, project: r.project, startDate: r.startDate } : null;
}

/** A schedule result moved by `shift` days (baseline grid → current grid), for sCurve / hoursCurve. */
export const shiftRes = (res: any, shift: number): any => {
  if (!shift) return res;
  const mv = (m: Record<string, number>): Record<string, number> => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v + shift]));
  return { ...res, S: mv(res.S), F: mv(res.F) };
};

/** Baseline cost and labour-hours curves on the current grid; res = the baseline's own schedule (solveCPM). */
export function baselineCurves(project: any, res: any, per: Record<string, ActivityCostPiece> | null | undefined, shift: number, t0: number, t1: number): { cost: CurvePoint[]; hours: CurvePoint[] } {
  const p = { ...project, dataDate: (project.dataDate | 0) + shift }, r = shiftRes(res, shift);
  return { cost: sCurve(p, r, per, t0, t1), hours: hoursCurve(p, r, t0, t1) };
}

/** Next playback day: one period (or the Gantt bar's chosen step) on, clamped to the end. */
export const tick = (t: number, t1: number, step = PERIOD): number => Math.min(t1, t + step);

// Saved playback preferences (T-44-06): the chosen speed survives a reload. Per viewer, in localStorage;
// an unreadable or blocked store falls back to the defaults and a refused write changes nothing.
export const PLAY_PREFS_KEY = 'airl.playback.v1';
export const PLAY_SPEEDS: PlaySpeed[] = [1, 2, 4];
const ls = (): Storage | null => { try { return globalThis.localStorage || null; } catch { return null; } };
export function loadPlayPrefs(store: any = ls()): { speed: PlaySpeed } {
  try { const p = JSON.parse(store.getItem(PLAY_PREFS_KEY)) || {}; return { speed: PLAY_SPEEDS.includes(p.speed) ? p.speed : 1 }; } catch { return { speed: 1 }; }
}
export function savePlayPrefs(patch: Partial<{ speed: PlaySpeed }>, store: any = ls()): boolean {
  try { store.setItem(PLAY_PREFS_KEY, JSON.stringify({ ...loadPlayPrefs(store), ...patch })); return true; } catch { return false; }
}

/**
 * Cumulative number of activities finished at each day t0..t1 (the US-ES01 count basis: LOE excluded, an activity counts from the
 * day after its finish day). v is null when the project has no activities.
 */
export function countCurve(project: any, res: any, t0: number, t1: number): CurvePoint[] {
  const acts = project.activities;
  if (t1 >= t0) {
    const finBuf = new Float64Array(acts.length);
    let count = 0;
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      if (a.kind !== 'LOE' && res.F[a.id] != null) finBuf[count++] = res.F[a.id];
    }
    const w = wasmPlaybackCountCurve(finBuf.subarray(0, count), t0, t1);
    if (w) {
      const hasAny = w[0] > 0.5;
      const len = t1 - t0 + 1;
      const out: CurvePoint[] = new Array(len);
      for (let i = 0; i < len; i++) out[i] = { t: t0 + i, v: hasAny ? w[1 + i] : null };
      return out;
    }
  }
  const fin: number[] = acts.filter((a: any) => a.kind !== 'LOE' && res.F[a.id] != null).map((a: any) => res.F[a.id]);
  const out: CurvePoint[] = [];
  for (let t = t0; t <= t1; t++) out.push({ t, v: fin.length ? fin.filter(f => f <= t).length : null });
  return out;
}

// ---- S-curve basis (US-CC06): cumulative planned direct cost, else labour-hours, else activity count when nothing is costed.
export const BASES: SCurveBasis[] = ['cost', 'hours', 'count'];
const priced = (per: Record<string, ActivityCostPiece> | null | undefined): boolean => !!per && Object.values(per).some(c => c && ((c.td || 0) + (c.fixed || 0)) > 0);
export function defaultBasis(per: Record<string, ActivityCostPiece> | null | undefined, project: any): SCurveBasis {
  if (priced(per)) return 'cost';
  const demand = (project.activities || []).some((a: any) => a.status !== 'Complete' && Object.values(a.req || {}).some((u: unknown) => +(u as number) > 0));
  return demand ? 'hours' : 'count';
}
export function curveFor(basis: SCurveBasis, project: any, res: any, per: Record<string, ActivityCostPiece> | null | undefined, t0: number, t1: number): CurvePoint[] {
  return basis === 'hours' ? hoursCurve(project, res, t0, t1) : basis === 'count' ? countCurve(project, res, t0, t1) : sCurve(project, res, per, t0, t1);
}

// ---- playback / S-curve source (US-CC05 / US-CC06): the schedule the time-lapse and the strip play.
//   'crash'     the crash state on show (Time–Cost) / the active crash or opened scenario (Gantt)
//   'current'   the open schedule as loaded (no crash)
//   'baseline'  the earliest saved version (pickBaseline), moved onto this grid; the demo's is the normal-duration run
//   'sc:<id>'   a saved crash scenario, replayed on its own inputs
// env = { crash, current, baseline, scenarios } where each is { project, res, label } on this day grid (null = not available);
// scenarios = [{ id, name, project, res }]. An unknown or unavailable choice falls back to `fallback`.
export function resolvePlaySource(sel: string | null | undefined, env: Record<string, any>, fallback = 'crash'): PlaySourceResolved | null {
  const hit = (k: string | null | undefined): PlaySourceResolved | null => {
    if (k === 'crash' || k === 'current' || k === 'baseline') { const e = env[k]; return e && e.project && e.res ? { key: k, label: e.label || k, project: e.project, res: e.res } : null; }
    const m = /^sc:(.+)$/.exec(k || ''), sc = m && (env.scenarios || []).find((x: any) => String(x.id) === m[1]);
    return sc && sc.project && sc.res ? { key: k!, label: sc.name, project: sc.project, res: sc.res, scenario: true } : null;
  };
  return hit(sel) || hit(fallback) || hit('current');
}
/** The baseline / stored schedule as a source on this grid: its own CPM moved by the start-date difference. solve = solveCPM. */
export function gridSource(project: any, startDate: string | null | undefined, day0: string | null | undefined, solve: (p: any) => any, dayDiff: (a: string, b: string) => number, label?: string): { project: any; res: any; shift: number; label?: string } {
  const shift = startDate && day0 ? dayDiff(day0, startDate) : 0;
  return { project: { ...project, dataDate: (project.dataDate | 0) + shift }, res: shiftRes(solve(project), shift), shift, label };
}
