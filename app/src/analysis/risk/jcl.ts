// Cost risk and joint confidence (F45). Cost comes from the same iterations as the finish dates,
// so every figure here carries that run's seed and iteration count. LD is never part of it.
import { requireAnalysisWasm, wasmCostSummary, wasmCostHistogram, wasmJcl, wasmLateBuckets } from '../../engine/analysisWasmBridge.ts';

export interface CostItemSpec {
  timeDep?: number | string;
  fixed?: number | string;
}

export interface CostModelInput {
  items?: Record<string, CostItemSpec>;
  indirect?: {
    ratePerWeek?: number | string;
    detWeeks?: number | string;
  };
}

export interface CostSummaryResult {
  budget: number | null | undefined;
  p50: number;
  p80: number;
  p90: number;
  contingency: number | null;
  pBudget: number | null;
}

export interface CostHistogramResult {
  lo: number;
  hi: number;
  w: number;
  counts: number[];
}

// Deterministic cost = every item at its base (time-dependent × 1, fixed × 1), no events fired.
export function detCost(cost: CostModelInput | null | undefined): number | null {
  if (!cost || !cost.items) return null;
  const ind = cost.indirect && +cost.indirect.ratePerWeek! > 0 ? +cost.indirect.ratePerWeek! * (+cost.indirect.detWeeks! || 0) : 0; // indirect rate x deterministic duration in weeks
  return Object.values(cost.items).reduce((s, c) => s + (+c.timeDep! || 0) + (+c.fixed! || 0), 0) + ind;
}

export function costSummary(res: any, budget?: number | null): CostSummaryResult | null {
  if (!res?.hasCost || !res.cost) return null;
  return requireAnalysisWasm('costSummary', wasmCostSummary(res.cost, budget), { budget, p50: 0, p80: 0, p90: 0, contingency: null, pBudget: null });
}

// Cost histogram: `bins` equal-width bins from the lowest to the highest iteration cost.
export function costHistogram(res: any, bins = 24): CostHistogramResult | null {
  if (!res?.hasCost || !res.cost) return null;
  return requireAnalysisWasm('costHistogram', wasmCostHistogram(res.cost, bins), { lo: 0, hi: 0, w: 1, counts: [] });
}

// Share of iterations finishing on or before `day` (engine day index) and within `budget`.
export function jcl(res: any, k: number, day: number | null | undefined, budget: number | null | undefined): number | null {
  if (!res?.hasCost || !res.cost || day == null || budget == null) return null;
  return requireAnalysisWasm('jcl', wasmJcl(res.finish[k], res.cost, day, budget), 0);
}

// Evenly spaced iterations for the scatter (deterministic: same run, same points).
export function scatterSample(res: any, k: number, n = 150): Array<[number, number]> {
  const N = res.iterations, step = Math.max(1, Math.floor(N / n)), out: Array<[number, number]> = [];
  for (let i = 0; i < N && out.length < n; i += step) out.push([res.finish[k][i], res.cost[i]]);
  return out;
}

// Working days past the LD date in the board's buckets: on time, 1–2, 3–5, 6–8, 9+.
export function lateBuckets(res: any, k: number, ldDay: number): number[] {
  return requireAnalysisWasm('lateBuckets', wasmLateBuckets(res.finish[k], res.wdIdx, ldDay), [0, 0, 0, 0, 0]);
}
