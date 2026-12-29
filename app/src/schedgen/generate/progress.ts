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
import { wasmSchedgenProgressSnapshots, wasmSchedgenThreePoint } from '../../engine/analysisWasmBridge.ts';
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

export function computeProgressSnapshots(
  dur: Int32Array,
  es: Int32Array,
  ef: Int32Array,
  cal: { idxBefore: ArrayLike<number>; isWork: ArrayLike<number | boolean>; horizon: number },
  span: number,
  count: number,
): Int32Array {
  const n = dur.length;
  const idxBefore = cal.idxBefore instanceof Int32Array ? cal.idxBefore : Int32Array.from(cal.idxBefore as ArrayLike<number>);
  const isWork = cal.isWork instanceof Uint8Array
    ? cal.isWork
    : Uint8Array.from({ length: cal.isWork.length }, (_, i) => (cal.isWork[i] ? 1 : 0));
  const raw = wasmSchedgenProgressSnapshots(dur, es, ef, idxBefore, isWork, cal.horizon, span, count);
  if (raw) return raw;
  const out = new Int32Array(count * 4 + count * n * 3);
  let last = 0;
  for (let k = 0; k < count; k++) {
    const frac = 0.12 + (count > 1 ? (0.68 * k) / (count - 1) : 0.4);
    const dd = Math.max(last + 1, nextWork(cal, Math.round(frac * span)));
    last = dd;
    let done = 0, active = 0;
    const baseOff = count * 4 + k * n * 3;
    for (let i = 0; i < n; i++) {
      const d = dur[i], s = es[i], f = ef[i], o = baseOff + i * 3;
      if (d === 0) {
        if (s < dd) { done++; out[o] = 2; out[o + 1] = 0; out[o + 2] = 100; }
        else { out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; }
      } else if (f <= dd) {
        done++; out[o] = 2; out[o + 1] = 0; out[o + 2] = 100;
      } else if (s < dd) {
        active++;
        out[o] = 1;
        out[o + 1] = Math.max(1, wd(cal, dd, f));
        out[o + 2] = Math.round((100 * wd(cal, s, dd)) / Math.max(1, wd(cal, s, f)));
      } else {
        out[o] = 0; out[o + 1] = d; out[o + 2] = 0;
      }
    }
    out[k * 4] = dd;
    out[k * 4 + 1] = done;
    out[k * 4 + 2] = active;
    out[k * 4 + 3] = Math.round((100 * dd) / span);
  }
  return out;
}

export function progressVersions(project: any, _meta: any, { count = 5, ratio = 1.08, sig = 0.18, rng }: { count?: number; ratio?: number; sig?: number; rng: Rng }): ProgressVersionEntry[] {
  const truth = { ...project, activities: project.activities.map((a: any) => ({ ...a, preds: a.preds.map((p: any) => ({ ...p })), dur: a.dur > 0 ? Math.max(1, Math.round(a.dur * ratio * Math.exp(sig * rng.normal()))) : 0 })) };
  const t: any = solveCPM(truth);
  if (!t || t.ok === false) return [];
  const cal = project.calendars[project.defaultCal], span = t.makespan, out: ProgressVersionEntry[] = [];
  const n = project.activities.length;
  const durArr = new Int32Array(n);
  const esArr = new Int32Array(n);
  const efArr = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const a = project.activities[i];
    const S = t.ES[a.id];
    const F = t.EF ? t.EF[a.id] : S + truth.activities[i].dur;
    durArr[i] = a.dur | 0;
    esArr[i] = S | 0;
    efArr[i] = F | 0;
  }
  const snap = computeProgressSnapshots(durArr, esArr, efArr, cal, span, count);
  for (let k = 0; k < count; k++) {
    const dd = snap[k * 4], done = snap[k * 4 + 1], active = snap[k * 4 + 2], pctTime = snap[k * 4 + 3];
    const baseOff = count * 4 + k * n * 3;
    const acts = project.activities.map((a: any, i: number) => {
      const b = { ...a, preds: a.preds.map((p: any) => ({ ...p })), req: { ...a.req } };
      const st = snap[baseOff + i * 3];
      if (st === 2) return { ...b, status: 'Complete', actStart: esArr[i], actFinish: durArr[i] === 0 ? esArr[i] : efArr[i] };
      if (st === 1) return { ...b, status: 'Active', actStart: esArr[i], remain: snap[baseOff + i * 3 + 1], pct: snap[baseOff + i * 3 + 2] };
      return b;
    });
    out.push({ no: k + 1, dataDate: dd, project: { ...project, activities: acts, dataDate: dd }, done, active, pctTime });
  }
  return out;
}

export function threePoint(project: any, meta: Record<string, any>, tpOf: (type: string | undefined) => [number, number]): Record<string, ThreePointEstimate> {
  const acts: any[] = project.activities;
  const n = acts.length;
  const durArr = new Int32Array(n);
  const roArr = new Float64Array(n);
  const rpArr = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = acts[i];
    durArr[i] = a.dur > 0 ? a.dur | 0 : 0;
    if (a.dur > 0) {
      const [ro, rp] = tpOf((meta[a.id] || {}).type);
      roArr[i] = ro;
      rpArr[i] = rp;
    }
  }
  const raw = wasmSchedgenThreePoint(durArr, roArr, rpArr);
  const out: Record<string, ThreePointEstimate> = {};
  if (raw) {
    for (let i = 0; i < n; i++) {
      const o = raw[i * 4];
      if (o < 0) continue;
      out[acts[i].id] = { o, ml: raw[i * 4 + 1], p: raw[i * 4 + 2], e: raw[i * 4 + 3] };
    }
    return out;
  }
  for (let i = 0; i < n; i++) {
    const d = durArr[i];
    if (!(d > 0)) continue;
    const o = Math.max(1, Math.min(d, Math.round(d * roArr[i]))), p = Math.max(d, Math.round(d * rpArr[i]));
    out[acts[i].id] = { o, ml: d, p, e: Math.round((o + 4 * d + p) / 6) };
  }
  return out;
}

export function scenarioProjects(project: any, tp: Record<string, ThreePointEstimate>): { opt: any; exp: any; pes: any } {
  const make = (k: 'o' | 'e' | 'p') => ({ ...project, activities: project.activities.map((a: any) => ({ ...a, preds: a.preds.map((p: any) => ({ ...p })), req: { ...a.req }, dur: tp[a.id] ? tp[a.id][k] : a.dur })) });
  return { opt: make('o'), exp: make('e'), pes: make('p') };
}
