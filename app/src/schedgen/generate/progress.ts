// SchedGen progress history and risk scenarios. A hidden "as-built" run (every duration times a learned actual / planned ratio) is revealed at
// increasing data dates: what finished before a data date is Complete with its actual dates, what straddles it is Active with the remaining
// working days, the rest has not started. Scenarios: optimistic / expected / pessimistic siblings from three-point ratios per work type.
// Pure; deterministic by the RNG passed in.
//
// Contract
//   progressVersions(project, meta, { count = 5, ratio, sig, rng }) -> [{ no, dataDate, project, done, active, pctTime }]  dataDate strictly increasing
//     every actual start is before its data date and every actual finish is at or before it
//   threePoint(project, meta, tpOf)    -> { id: { o, ml, p, e } } working days; tpOf(type) -> [o ratio, p ratio]
//   scenarioProjects(project, tp)      -> { opt, exp, pes } copies with those durations (plan only, no progress)
import { solveCPM } from '../../engine/engine.js';
import type { Rng } from '../rng.ts';

export interface ProgressVersionEntry {
  no: number;
  dataDate: number;
  project: any;
  done: number;
  active: number;
  pctTime: number;
}

export interface ThreePointEstimate {
  o: number;
  ml: number;
  p: number;
  e: number;
}

const wd = (cal: any, s: number, f: number): number => cal.idxBefore[Math.max(0, Math.min(f, cal.horizon + 1))] - cal.idxBefore[Math.max(0, Math.min(s, cal.horizon + 1))];
const nextWork = (cal: any, t: number): number => { while (t < cal.horizon && !cal.isWork[t]) t++; return t; };

export function progressVersions(project: any, _meta: any, { count = 5, ratio = 1.08, sig = 0.18, rng }: { count?: number; ratio?: number; sig?: number; rng: Rng }): ProgressVersionEntry[] {
  const truth = { ...project, activities: project.activities.map((a: any) => ({ ...a, preds: a.preds.map((p: any) => ({ ...p })), dur: a.dur > 0 ? Math.max(1, Math.round(a.dur * ratio * Math.exp(sig * rng.normal()))) : 0 })) };
  const t: any = solveCPM(truth);
  if (!t || t.ok === false) return [];
  const cal = project.calendars[project.defaultCal], span = t.makespan, out: ProgressVersionEntry[] = [];
  let last = 0;
  for (let k = 0; k < count; k++) {
    const frac = 0.12 + (count > 1 ? (0.68 * k) / (count - 1) : 0.4);
    const dd = Math.max(last + 1, nextWork(cal, Math.round(frac * span)));
    last = dd;
    let done = 0, active = 0;
    const acts = project.activities.map((a: any) => {
      const S = t.ES[a.id], F = t.EF ? t.EF[a.id] : S + (truth.activities.find((x: any) => x.id === a.id) || a).dur, b = { ...a, preds: a.preds.map((p: any) => ({ ...p })), req: { ...a.req } };
      if (a.dur === 0) { if (S < dd) { done++; return { ...b, status: 'Complete', actStart: S, actFinish: S }; } return b; }
      if (F <= dd) { done++; return { ...b, status: 'Complete', actStart: S, actFinish: F }; }
      if (S < dd) { active++; return { ...b, status: 'Active', actStart: S, remain: Math.max(1, wd(cal, dd, F)), pct: Math.round((100 * wd(cal, S, dd)) / Math.max(1, wd(cal, S, F))) }; }
      return b;
    });
    out.push({ no: k + 1, dataDate: dd, project: { ...project, activities: acts, dataDate: dd }, done, active, pctTime: Math.round((100 * dd) / span) });
  }
  return out;
}

export function threePoint(project: any, meta: Record<string, any>, tpOf: (type: string | undefined) => [number, number]): Record<string, ThreePointEstimate> {
  const out: Record<string, ThreePointEstimate> = {};
  for (const a of project.activities) {
    if (!(a.dur > 0)) continue;
    const [ro, rp] = tpOf((meta[a.id] || {}).type);
    const o = Math.max(1, Math.min(a.dur, Math.round(a.dur * ro))), p = Math.max(a.dur, Math.round(a.dur * rp));
    out[a.id] = { o, ml: a.dur, p, e: Math.round((o + 4 * a.dur + p) / 6) };
  }
  return out;
}

export function scenarioProjects(project: any, tp: Record<string, ThreePointEstimate>): { opt: any; exp: any; pes: any } {
  const make = (k: 'o' | 'e' | 'p') => ({ ...project, activities: project.activities.map((a: any) => ({ ...a, preds: a.preds.map((p: any) => ({ ...p })), req: { ...a.req }, dur: tp[a.id] ? tp[a.id][k] : a.dur })) });
  return { opt: make('o'), exp: make('e'), pes: make('p') };
}
