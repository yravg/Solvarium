// Three-point probability curves for the SDPM (three versions) analysis: F43 / F60 / F63.
// A parameter (duration, finish, cost...) has an optimistic (o), most likely (ml) and pessimistic (p) value, one per version.
// The curve turns a required probability into a target value and a value into a probability.
//
// ASSUMED: Spider's own curve is not published (PRD G-05), no probe has the three versions' inputs to pin one. The default 'spider' model is a calibration, documented as such in the app:
// the triangle on [o, p] scaled about o by SPIDER_K, with K fitted to the one published point (AT-082: o = 12, ml = 19, p = 35 working
// days, 70 % target = 23.046 d). It then gives 69.7 % at 23.0 d and 81.3 % at 25.0 d against Spider's 71.6 % and 80 %. The published
// points are mutually inconsistent (70 % at 23.046 d but 71.6 % at 23.0 d), so no non-decreasing curve reproduces all three.
// Pure functions, no state, no randomness.
import { exp, log } from '../../util/fdlibm.ts';

export type RiskCurveModel = 'spider' | 'tri' | 'pert' | 'uniform';
export type RiskCurveModelAll = RiskCurveModel | 'lognormal';

export interface ThreePoint {
  o: number;
  ml: number;
  p: number;
}

export interface RiskCalendarSpec {
  start: string;
  segs?: Array<[number, number]>;
}

export interface RiskMoment {
  ms: number;
  hour: number;
}

export interface CompareModelRow {
  model: RiskCurveModelAll;
  compared: boolean;
  target: number | null;
  at: Array<number | null>;
}

export const MODELS: string[] = ['spider', 'tri', 'pert', 'uniform'];
export const MODEL_LABELS: Record<RiskCurveModelAll, string> = { spider: 'Spider-calibrated', tri: 'Triangle', pert: 'PERT-beta', uniform: 'Uniform', lognormal: 'Lognormal' };

// exact triangle P70 for the book example, the fitted point
const triQ = ({ o, ml, p }: ThreePoint, q: number): number => {
  const fm = (ml - o) / (p - o);
  return q <= fm ? o + Math.sqrt(q * (p - o) * (ml - o)) : p - Math.sqrt((1 - q) * (p - o) * (p - ml));
};
const triF = ({ o, ml, p }: ThreePoint, x: number): number => {
  if (x <= o) return 0;
  if (x >= p) return 1;
  return x <= ml ? ((x - o) * (x - o)) / ((p - o) * (ml - o)) : 1 - ((p - x) * (p - x)) / ((p - o) * (p - ml));
};
export const SPIDER_K = (23.046 - 12) / (triQ({ o: 12, ml: 19, p: 35 }, 0.7) - 12);
export const A20_REFERENCE = { target: 23.046, at: { 23: 0.716, 25: 0.8 }, atPoints: 3 } as const;

// regularised incomplete beta (Lentz continued fraction)
const lgamma = (z: number): number => {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = z, x = z, s = 1.000000000190015;
  const tmp = x + 5.5 - (x + 0.5) * log(x + 5.5);
  for (let j = 0; j < 6; j++) s += c[j] / ++y;
  return -tmp + log((2.5066282746310005 * s) / x);
};
const betacf = (a: number, b: number, x: number): number => {
  const TINY = 1e-300;
  let c = 1, d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c; h *= del;
    if (Math.abs(del - 1) < 3e-14) break;
  }
  return h;
};
const betaI = (a: number, b: number, x: number): number => {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * log(x) + b * log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
};
const pertAB = ({ o, ml, p }: ThreePoint): [number, number] => [1 + (4 * (ml - o)) / (p - o), 1 + (4 * (p - ml)) / (p - o)];

const flat = (tp: ThreePoint): boolean => !(tp.p > tp.o);

/** P(value <= x) under a model; tp = { o, ml, p }. */
export function cdf(model: string, tp: ThreePoint, x: number): number {
  if (flat(tp)) return x >= tp.o ? 1 : 0;
  if (model === 'tri') return triF(tp, x);
  if (model === 'uniform') return x <= tp.o ? 0 : x >= tp.p ? 1 : (x - tp.o) / (tp.p - tp.o);
  if (model === 'pert') { const [a, b] = pertAB(tp); return betaI(a, b, (x - tp.o) / (tp.p - tp.o)); }
  if (model === 'spider') return x <= tp.o ? 0 : triF(tp, tp.o + (x - tp.o) / SPIDER_K);
  throw new Error('riskCurves: unknown model ' + model);
}

/** The value reached with probability q (0..1). */
export function quantile(model: string, tp: ThreePoint, q: number): number {
  if (flat(tp)) return tp.o;
  if (model === 'tri') return triQ(tp, q);
  if (model === 'uniform') return tp.o + q * (tp.p - tp.o);
  if (model === 'spider') return tp.o + SPIDER_K * (triQ(tp, q) - tp.o);
  if (model === 'pert') {
    let lo = tp.o, hi = tp.p;
    for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (cdf('pert', tp, mid) < q) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  throw new Error('riskCurves: unknown model ' + model);
}
export const targetAt = quantile;
export const probAt = cdf;

/**
 * Working days -> a moment on a calendar of Mon-Fri days with hour segments.
 * cal = { start: 'YYYY-MM-DD' (the first working day), segs: [[8,12],[13,17]] }. A whole number of days ends at the close of that
 * day (23.0 wd from a Thursday start = close of the 23rd working day); a fraction is hours into the next day, lunch not counted.
 */
export function wdToMoment(cal: RiskCalendarSpec, wd: number): RiskMoment {
  const segs: Array<[number, number]> = cal.segs || [[8, 17]];
  const dayLen = segs.reduce((s, [a, b]) => s + (b - a), 0);
  const [y, m, d] = cal.start.split('-').map(Number);
  let ms = Date.UTC(y, m - 1, d);
  const working = (t: number): boolean => { const dow = new Date(t).getUTCDay(); return dow !== 0 && dow !== 6; };
  while (!working(ms)) ms += 864e5;
  const whole = Math.floor(wd + 1e-9), frac = wd - whole;
  const closes = frac < 1e-9 && whole > 0;
  let days = closes ? whole - 1 : whole; // working days to step after the start day
  const hours = closes ? dayLen : frac * dayLen;
  while (days > 0) { ms += 864e5; if (working(ms)) days--; }
  let left = Math.round(hours * 60) / 60, at = segs[segs.length - 1][1];
  for (const [a, b] of segs) { if (left <= b - a + 1e-9) { at = a + left; break; } left -= b - a; }
  return { ms, hour: at };
}
export function momentText(mo: RiskMoment): string {
  const d = new Date(mo.ms), p = (n: number) => String(n).padStart(2, '0');
  const mins = Math.round(mo.hour * 60);
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(Math.floor(mins / 60))}:${p(mins % 60)}`;
}

/** One row per model: the target at `prob` and the probability at each of `values`; lognormal is listed but not compared. */
export function compareModels(tp: ThreePoint, { prob = 0.7, values = [] }: { prob?: number; values?: number[] } = {}): CompareModelRow[] {
  return ([...MODELS, 'lognormal'] as RiskCurveModelAll[]).map((model) => model === 'lognormal'
    ? { model, compared: false, target: null, at: values.map(() => null) }
    : { model, compared: true, target: quantile(model, tp, prob), at: values.map((x) => cdf(model, tp, x)) });
}
