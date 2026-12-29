// Seeded samplers for schedule risk (F24). Every sampler maps a uniform u in (0,1) to a value
// through the inverse CDF, so correlation (correlate.js) can drive them with correlated uniforms.
import { mulberry32 } from '../../engine/engine.js';
import { exp, log } from '../../util/fdlibm.ts';
import { wasmRiskInverseBatch, wasmRiskNormCdfBatch, wasmRiskNormInvBatch } from '../../engine/analysisWasmBridge.ts';

// ASSUMED: Spider's curve shapes are unpublished (PRD G-05; probe pack: cpm_v2_check montecarlo.txt holds 10000 whole-project samples but no per-activity O / ML / P
// inputs, the linked _opt / _pes projects are not in the pack). These four models are this app's own selectable choices, none is claimed to be Spider's. W-45.
export const DISTS: Record<string, any> = { tri: 'Triangular', pert: 'PERT', uni: 'Uniform', logn: 'Lognormal' };

export function makeRng(seed: any = undefined): any { return mulberry32((seed | 0) || 1); }

// Block seeding (WP4): a run is cut into blocks of BLOCK iterations and block b has its own stream, so the
// draws of iteration i depend only on (seed, i) and never on how many workers ran. Block 0 keeps the plain
// seed, so a run of at most one block draws exactly what the single-stream sampler drew before.
export function blockSeed(seed: any = undefined, b: any = undefined): any {
  const s = (seed | 0) || 1;
  if (!b) return s;
  let h = Math.imul(s ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul((b + 0x7F4A7C15) | 0, 0xC2B2AE35);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return (h | 0) || 1;
}
export function blockRng(seed: any = undefined, b: any = undefined): any { return mulberry32(blockSeed(seed, b)); }

// Standard normal from two uniforms (Box–Muller).
export function normal(rng: any = undefined): any {
  const u = Math.max(rng(), 1e-12), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Φ(x): Abramowitz–Stegun 7.1.26 erf, |error| < 1.5e-7.
export function normCdf(x: any = undefined): any {
  const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

// Φ⁻¹(p): Acklam's rational approximation (relative error < 1.2e-9).
export function normInv(p: any = undefined): any {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  p = Math.min(1 - 1e-12, Math.max(1e-12, p));
  if (p < pl) { const q = Math.sqrt(-2 * log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { const q = Math.sqrt(-2 * log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

// PERT (beta, λ=4) inverse CDF through a 257-point table per shape.
// ponytail: tabulated inverse (±0.2% of the range); swap for an incomplete-beta solver if tails matter.
const pertTables = new Map();
function pertTable(al: any = undefined, be: any = undefined) {
  const key = al.toFixed(4) + ':' + be.toFixed(4);
  let t = pertTables.get(key);
  if (t) return t;
  const N = 256, cdf = new Float64Array(N + 1);
  const pdf = (x: any) => Math.pow(Math.max(x, 1e-9), al - 1) * Math.pow(Math.max(1 - x, 1e-9), be - 1);
  for (let i = 1; i <= N; i++) cdf[i] = cdf[i - 1] + (pdf((i - 1) / N) + pdf(i / N)) / 2;
  for (let i = 1; i <= N; i++) cdf[i] /= cdf[N];
  t = cdf; pertTables.set(key, t);
  return t;
}
function pertInv(u: any = undefined, o: any = undefined, ml: any = undefined, p: any = undefined) {
  const r = p - o;
  if (r <= 0) return ml;
  const al = 1 + 4 * (ml - o) / r, be = 1 + 4 * (p - ml) / r, cdf = pertTable(al, be), N = cdf.length - 1;
  let lo = 0, hi = N;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cdf[m] < u) lo = m; else hi = m; }
  const f = cdf[hi] > cdf[lo] ? (u - cdf[lo]) / (cdf[hi] - cdf[lo]) : 0;
  return o + r * (lo + f) / N;
}

// value for a uniform u: spec = { o, ml, p, dist }
export function inverse(spec: any = undefined, u: any = undefined): any {
  const { o, ml, p } = spec;
  switch (spec.dist || 'tri') {
    case 'uni': return o + (p - o) * u;
    case 'pert': return pertInv(u, o, ml, p);
    case 'logn': { // ASSUMED (own model): median = ML, P = 90th percentile, never below O
      if (ml <= 0 || p <= ml) return Math.max(o, ml);
      const s = log(p / ml) / 1.2815515655;
      return Math.max(o, ml * exp(s * normInv(u)));
    }
    default: { // triangular
      const r = p - o;
      if (r <= 0) return ml;
      const fc = (ml - o) / r;
      return u < fc ? o + Math.sqrt(u * r * (ml - o)) : p - Math.sqrt((1 - u) * r * (p - ml));
    }
  }
}

export function sample(spec: any = undefined, rng: any = undefined): any { return inverse(spec, rng()); }

// O ≤ ML ≤ P check (F25). Returns an error string naming the activity, or ''.
export function checkOmlp(id: any = undefined, s: any = undefined): any {
  if (!s) return '';
  const { o, ml, p } = s;
  if (![o, ml, p].every(Number.isFinite)) return `${id}: O, ML and P must be numbers`;
  if (o < 0) return `${id}: O is negative`;
  if (o > ml) return `${id}: O (${o}) is greater than ML (${ml})`;
  if (ml > p) return `${id}: ML (${ml}) is greater than P (${p})`;
  return '';
}

// Percentile of a sorted numeric array (nearest rank).
export function pct(sorted: any = undefined, q: any = undefined): any {
  if (!sorted.length) return NaN;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

const DIST_CODE: Record<string, number> = { tri: 0, uni: 1, pert: 2, logn: 3 };

export function normCdfBatch(xs: Float64Array): Float64Array {
  const raw = wasmRiskNormCdfBatch(xs);
  if (raw) return raw;
  const out = new Float64Array(xs.length);
  for (let i = 0; i < xs.length; i++) out[i] = normCdf(xs[i]);
  return out;
}

export function normInvBatch(ps: Float64Array): Float64Array {
  const raw = wasmRiskNormInvBatch(ps);
  if (raw) return raw;
  const out = new Float64Array(ps.length);
  for (let i = 0; i < ps.length; i++) out[i] = normInv(ps[i]);
  return out;
}

export function inverseBatch(
  distCodes: Uint8Array,
  o: Float64Array,
  ml: Float64Array,
  p: Float64Array,
  u: Float64Array,
): Float64Array {
  const raw = wasmRiskInverseBatch(distCodes, o, ml, p, u);
  if (raw) return raw;
  const n = u.length;
  const out = new Float64Array(n);
  const names = ['tri', 'uni', 'pert', 'logn'];
  for (let i = 0; i < n; i++) {
    out[i] = inverse({ dist: names[distCodes[i]] || 'tri', o: o[i], ml: ml[i], p: p[i] }, u[i]);
  }
  return out;
}

export function encodeDistCode(dist?: string | null): number {
  return dist && dist in DIST_CODE ? DIST_CODE[dist] : 0;
}
