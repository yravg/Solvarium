// Cost risk and joint confidence (F45). Cost comes from the same iterations as the finish dates,
// so every figure here carries that run's seed and iteration count. LD is never part of it.
import { pct } from './sample.js';

// Deterministic cost = every item at its base (time-dependent × 1, fixed × 1), no events fired.
export function detCost(cost) {
  if (!cost || !cost.items) return null;
  const ind = cost.indirect && +cost.indirect.ratePerWeek > 0 ? cost.indirect.ratePerWeek * (+cost.indirect.detWeeks || 0) : 0; // indirect rate x deterministic duration in weeks
  return Object.values(cost.items).reduce((s, c) => s + (+c.timeDep || 0) + (+c.fixed || 0), 0) + ind;
}

export function costSummary(res, budget) {
  if (!res?.hasCost || !res.cost) return null;
  const s = res.cost.slice().sort((a, b) => a - b);
  const p50 = pct(s, 0.5), p80 = pct(s, 0.8), p90 = pct(s, 0.9);
  return { budget, p50, p80, p90, contingency: budget != null ? p80 - budget : null, pBudget: budget != null ? res.cost.filter(c => c <= budget + 1e-9).length / s.length : null };
}

// Cost histogram: `bins` equal-width bins from the lowest to the highest iteration cost.
export function costHistogram(res, bins = 24) {
  if (!res?.hasCost || !res.cost) return null;
  let lo = Infinity, hi = -Infinity;
  for (const c of res.cost) { if (c < lo) lo = c; if (c > hi) hi = c; }
  const w = (hi - lo) / bins || 1, counts = new Array(bins).fill(0);
  for (const c of res.cost) counts[Math.min(bins - 1, Math.floor((c - lo) / w))]++;
  return { lo, hi, w, counts };
}

// Share of iterations finishing on or before `day` (engine day index) and within `budget`.
export function jcl(res, k, day, budget) {
  if (!res?.hasCost || !res.cost || day == null || budget == null) return null;
  const f = res.finish[k];
  let c = 0;
  for (let i = 0; i < f.length; i++) if (f[i] <= day + 1 && res.cost[i] <= budget + 1e-9) c++;
  return c / f.length;
}

// Evenly spaced iterations for the scatter (deterministic: same run, same points).
export function scatterSample(res, k, n = 150) {
  const N = res.iterations, step = Math.max(1, Math.floor(N / n)), out = [];
  for (let i = 0; i < N && out.length < n; i += step) out.push([res.finish[k][i], res.cost[i]]);
  return out;
}

// Working days past the LD date in the board's buckets: on time, 1–2, 3–5, 6–8, 9+.
export function lateBuckets(res, k, ldDay) {
  const wd = t => res.wdIdx[Math.max(0, Math.min(t, res.wdIdx.length - 1))];
  const b = [0, 0, 0, 0, 0], ld = wd(ldDay + 1);
  for (const t of res.finish[k]) { const d = Math.max(0, wd(t) - ld); b[d === 0 ? 0 : d <= 2 ? 1 : d <= 5 ? 2 : d <= 8 ? 3 : 4]++; }
  return b.map(x => x / res.iterations);
}
