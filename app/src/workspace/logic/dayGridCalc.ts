// F19 direction / ASAP-ALAP on the day grid (SCH-002, opt-in): the engine's solveCPM(project, { direction, targetFinish, asap }) puts the schedule on screen in res.placed
// (engine.js header); this module turns the saved F19 record into those options and reads the placed dates for the Gantt table, the Why column and the F19 result table.
//
//   dayGridOpts(project, startISO)   -> { direction?, targetFinish?, asap? } | null   null = the record asks for nothing (forward, ASAP): the plain CPM stays the plan
//   dayGridPlan(project, startISO)   -> null | { opts, res, placed, plan (the placed dates as a plan object), delays: Map id -> calendar days, rows, fin }   cached per project object
//   alapText(days)                   -> 'ALAP; N days' (Spider probe CPM21_ALAP: N = calendar days from the ASAP start)
//
// Pure. ASSUMED (no probe or document states these for the day grid): the target finish is the END of the chosen day (target day = its index + 1); backward + ALAP = ALAP (engine);
// restoreBroken has no separate effect here (the day grid always runs retained logic, which is Spider's "in-progress" restore), so it is not read; the 00Fin row text is ours.
import * as E from '../../engine/engine.js';
import { utcOfIso } from '../../util/dates.ts';
import { dayAdjust, type DayAdjustResult } from './dayAdjust.ts';

export interface DayGridCalcOpts {
  asap?: 'alap';
  direction?: 'backward';
  targetFinish?: number;
  durOverride?: Record<string, number>;
}

export interface DayGridPlanRow {
  id: string;
  name: string;
  asapS: number;
  asapF: number;
  S: number;
  F: number;
  tf: number;
  text: string;
}

export interface DayGridPlanResult {
  opts: DayGridCalcOpts;
  adj: DayAdjustResult | null;
  res: any;
  placed: any;
  plan: { S: Record<string, number>; F: Record<string, number>; makespan: number; mode: 'cpm' };
  delays: Map<string, number>;
  rows: DayGridPlanRow[];
  fin: { code: string; asapS: number; S: number; target: number | null; text: string };
}

export type TargetCheckResult =
  | { state: 'empty' }
  | { state: 'invalid' }
  | { state: 'early'; late: number }
  | { state: 'ok'; margin: number };

export interface BackwardSummary {
  backward: boolean;
  alap: boolean;
  targetDay: number | null;
  calcFinish: number;
  margin: number | null;
  marginWd?: number | null;
}

const DAY = 86400000;
export const alapText = (days: number): string => 'ALAP; ' + days + ' days';

/** the day index (0 = project day 0) of the end of the chosen day, or null */
export function targetDay(startISO: string | null | undefined, targetFinish: string | null | undefined): number | null {
  const d0 = utcOfIso(startISO || ''), t = utcOfIso(targetFinish || '');
  return d0 == null || t == null ? null : Math.max(0, Math.round((t - d0) / DAY)) + 1;
}

export function dayGridOpts(project: any, startISO?: string): DayGridCalcOpts | null {
  const f = (project && project.ext && project.ext.F19) || {}, o: DayGridCalcOpts = {}; // the raw record: calcOptions.js (spider and P6 readers) stays out of the main bundle
  if (f.asap === 'alap') o.asap = 'alap';
  if (f.direction === 'backward') {
    o.direction = 'backward';
    const t = targetDay(startISO || project.startDate, f.targetFinish);
    if (t != null) o.targetFinish = t;
  }
  return o.asap || o.direction ? o : null;
}

const cache = new WeakMap<object, { sig: string; v: DayGridPlanResult | null }>();
export function dayGridPlan(project: any, startISO?: string): any {
  if (!project || !Array.isArray(project.activities)) return null;
  const adj = dayAdjust(project), o0 = dayGridOpts(project, startISO); // L-04: Adjust durations on the day grid re-solves with the adjusted durations (durOverride); the plan is then the CPM itself unless direction / ALAP also place it
  if (!o0 && !(adj && adj.rows.length)) return null;
  const opts: DayGridCalcOpts = adj && adj.rows.length ? { ...(o0 || {}), durOverride: adj.durOverride } : o0!;
  const sig = JSON.stringify(opts), hit = cache.get(project);
  if (hit && hit.sig === sig) return hit.v;
  let v: DayGridPlanResult | null = null;
  try {
    const res = E.solveCPM(project, opts);
    if (res.ok && (res.placed || opts.durOverride)) {
      const pl = res.placed || { S: res.S, F: res.F, makespan: res.makespan, usage: res.usage, overloads: res.overloads }, delays = new Map<string, number>(), rows: DayGridPlanRow[] = [];
      for (const a of project.activities) {
        if (pl.S[a.id] === undefined || res.S[a.id] === undefined) continue;
        const slid = pl.S[a.id] - res.S[a.id];
        if (opts.asap === 'alap' && slid > 0) delays.set(a.id, slid);
        rows.push({ id: a.id, name: a.name || a.id, asapS: res.S[a.id], asapF: res.F[a.id], S: pl.S[a.id], F: pl.F[a.id], tf: res.TF[a.id], text: delays.has(a.id) ? alapText(slid) : '' });
      }
      const late = opts.targetFinish != null ? pl.makespan - res.makespan : 0;
      // the virtual finish milestone (Spider 00Fin): held to the target finish when that is later than the forward finish. ASSUMED text; no export has a 00Fin row.
      const fin = { code: '00Fin', asapS: res.makespan, S: pl.makespan, target: opts.targetFinish == null ? null : opts.targetFinish, text: late > 0 ? 'Target finish; ' + late + ' days' : '' };
      v = { opts, adj, res, placed: pl, plan: { S: pl.S, F: pl.F, makespan: pl.makespan, mode: 'cpm' }, delays, rows, fin };
    }
  } catch { v = null; }
  cache.set(project, { sig, v });
  return v;
}

/** working days of the project's default calendar from grid day a to b (signed); the grid-day difference when the project has no calendar (L-01: the board writes wd) */
export function wdSpan(project: any, a: number, b: number): number {
  const c = project && project.calendars && project.calendars[project.defaultCal];
  return c ? E.wdBefore(c, b) - E.wdBefore(c, a) : b - a;
}

/** L-01 target field state on the day grid: empty (a hint) | invalid (not after the data date: blocks Apply) | early (before the forward finish: a warning) | ok (`margin`).
 *  ASSUMED: "after the data date" = a later calendar date than the data date. Without `project` the numbers are grid days (the engine's makespan unit); with it they are working days of the default calendar (the mock's wd). */
export function targetCheck(startISO: string, targetFinish: string | null | undefined, fwdMakespan: number, project?: any): TargetCheckResult {
  if (!targetFinish) return { state: 'empty' };
  const d0 = utcOfIso(startISO), t = utcOfIso(targetFinish);
  if (d0 == null || t == null || t <= d0) return { state: 'invalid' };
  const td = targetDay(startISO, targetFinish)!, late = project ? wdSpan(project, td, fwdMakespan) : fwdMakespan - td;
  return late > 0 ? { state: 'early', late } : { state: 'ok', margin: -late };
}

/** L-01 early-target warning numbers: how many not-complete activities get negative float when the backward pass starts from this target, and the worst one (working days, <= 0). The run itself is not blocked. */
export function negativeFloat(project: any, startISO: string, targetFinish: string | null | undefined): { n: number; worst: number } {
  const td = targetDay(startISO, targetFinish), none = { n: 0, worst: 0 };
  if (td == null || !project || !Array.isArray(project.activities)) return none;
  try {
    const adj = dayAdjust(project), res = E.solveCPM(project, { direction: 'backward', targetFinish: td, ...(adj && adj.rows.length ? { durOverride: adj.durOverride } : {}) });
    if (!res.ok) return none;
    let n = 0, worst = 0;
    for (const a of project.activities) { const f = res.TF[a.id]; if (f < 0) { n++; worst = Math.min(worst, f); } }
    return { n, worst };
  } catch { return none; }
}

/** L-01 "Last backward calculation" line, read from the placed plan of the saved record: null when the plan is absent. With `project` the margin is also given in working days (`marginWd`). */
export function backwardSummary(dg: DayGridPlanResult | null | undefined, project?: any): BackwardSummary | null {
  if (!dg) return null;
  const tgt = dg.opts.targetFinish == null ? null : dg.opts.targetFinish, calcFinish = dg.res.makespan;
  const s: BackwardSummary = { backward: dg.opts.direction === 'backward', alap: dg.opts.asap === 'alap', targetDay: tgt, calcFinish, margin: tgt == null ? null : tgt - calcFinish };
  if (project) s.marginWd = tgt == null ? null : wdSpan(project, calcFinish, tgt);
  return s;
}
