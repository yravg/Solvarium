// SchedGen random numbers and small statistics (docs/requirements/schedgen.prd.md). One seeded RNG per call, the engine's mulberry32: the same
// spec and seed give the same project, byte for byte. Pure, no DOM, no clock.
//
// Contract
//   rngOf(seed)                 -> { next() in [0,1), int(lo, hi) inclusive, normal(), logn(median, sigma), pick(list), weighted([[item, w]]), fork(tag) }
//   hash32(text)                -> FNV-1a 32-bit (stable ids, the holdout split, the determinism hash)
//   stat() / addStat(s, x)      -> sufficient statistics { n, s, ss, min, max } of x; meanOf / sdOf read them
//   mergeStat(a, b)             -> the statistics of both samples (a learned library adds projects one at a time)
import { mulberry32 } from '../engine/engine.js';
import {
  wasmSchedgenHash32Str,
  wasmSchedgenNormalBatch,
  wasmSchedgenStats,
} from '../engine/analysisWasmBridge.ts';

export interface Rng {
  next: () => number;
  int: (lo: number, hi: number) => number;
  normal: () => number;
  logn: (median: number, sigma: number) => number;
  pick: <T>(list: readonly T[]) => T;
  weighted: <T>(pairs: readonly [T, number][]) => T | null;
  fork: (tag: string | number) => Rng;
}

export interface RunningStat {
  n: number;
  s: number;
  ss: number;
  min: number | null;
  max: number | null;
}

export function hash32(text: unknown): number {
  const s = String(text);
  if (s.length >= 256) {
    const w = wasmSchedgenHash32Str(s);
    if (w != null) return w >>> 0;
  }
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export function rngOf(seed: number): Rng {
  const r = mulberry32((seed >>> 0) || 1);
  let spare: number | null = null;
  const api: Rng = {
    next: r,
    int: (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)),
    normal() {
      if (spare != null) { const v = spare; spare = null; return v; }
      let u = 0, v = 0; while (u <= 1e-12) u = r(); v = r();
      const m = Math.sqrt(-2 * Math.log(u)); spare = m * Math.sin(2 * Math.PI * v); return m * Math.cos(2 * Math.PI * v);
    },
    logn: (median, sigma) => median * Math.exp(sigma * api.normal()),
    pick: (list) => list[Math.floor(r() * list.length)],
    weighted(pairs) {
      const tot = pairs.reduce((s, p) => s + Math.max(0, p[1]), 0);
      if (!(tot > 0)) return pairs.length ? pairs[0][0] : null;
      let x = r() * tot;
      for (const [it, w] of pairs) { x -= Math.max(0, w); if (x < 0) return it; }
      return pairs[pairs.length - 1][0];
    },
    fork: (tag) => rngOf(hash32(String(seed) + ':' + tag)),
  };
  return api;
}

export const stat = (): RunningStat => ({ n: 0, s: 0, ss: 0, min: null, max: null });
export function addStat(st: RunningStat, x: number): RunningStat {
  if (!Number.isFinite(x)) return st;
  st.n++; st.s += x; st.ss += x * x;
  st.min = st.min == null ? x : Math.min(st.min, x); st.max = st.max == null ? x : Math.max(st.max, x);
  return st;
}
export function mergeStat(a: RunningStat | null | undefined, b: RunningStat | null | undefined): RunningStat {
  if (!a || !a.n) return b ? { ...b } : stat();
  if (!b || !b.n) return { ...a };
  return { n: a.n + b.n, s: a.s + b.s, ss: a.ss + b.ss, min: Math.min(a.min as number, b.min as number), max: Math.max(a.max as number, b.max as number) };
}
export const meanOf = (st: RunningStat | null | undefined): number | null => (st && st.n ? st.s / st.n : null);
export const sdOf = (st: RunningStat | null | undefined): number | null => (st && st.n > 1 ? Math.sqrt(Math.max(0, (st.ss - (st.s * st.s) / st.n) / (st.n - 1))) : null);
export const round = (x: number, d = 3): number => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : x);

export function normalBatch(seed: number, n: number): Float64Array {
  const w = wasmSchedgenNormalBatch(seed >>> 0, n >>> 0);
  if (w) return w;
  const r = rngOf(seed), out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = r.normal();
  return out;
}

export function statsOf(xs: Float64Array): RunningStat {
  const w = wasmSchedgenStats(xs);
  if (w) return { n: w[0], s: w[1], ss: w[2], min: Number.isNaN(w[3]) ? null : w[3], max: Number.isNaN(w[4]) ? null : w[4] };
  const st = stat();
  for (let i = 0; i < xs.length; i++) addStat(st, xs[i]);
  return st;
}
