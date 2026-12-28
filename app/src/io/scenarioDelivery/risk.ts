import { startSimulation } from '../../analysis/risk/mcPool.js';
import { addDays } from '../xlsxGantt.js';
import { need } from './model.js';

export interface RiskSimulationOpts {
  startDate: string;
  iterations: number;
  seed: number;
  [key: string]: unknown;
}

export interface RiskSimulationCfg {
  mode?: string;
  [key: string]: unknown;
}

export interface RiskComparisonInput {
  cfg: RiskSimulationCfg;
  opts: RiskSimulationOpts;
  curve: number[];
  costCurve?: number[] | null;
  tracked: string;
}

export interface VerifiedRiskSummary {
  p10: string;
  p50: string;
  p80: string;
  p90: string;
  days: number[];
  iterations: number;
  seed: number;
  tracked: string;
  mode: string | undefined;
  cost: number[] | null | undefined;
}

interface McRunResult {
  ok: boolean;
  cancelled?: boolean;
  tracked: string[];
  iterations: number;
  hasCost?: boolean;
  finish: number[][];
  cost: number[];
}

export async function verifyRisk(
  project: { activities: unknown[]; [key: string]: unknown },
  risk: RiskComparisonInput,
  day0: string,
): Promise<VerifiedRiskSummary> {
  const { cfg, opts, curve, costCurve, tracked } = risk;
  need(opts.startDate === day0 && Number.isSafeInteger(opts.iterations) && opts.iterations > 0 && opts.iterations <= 100000 && opts.iterations * project.activities.length <= 100000000 && Number.isSafeInteger(opts.seed), 'The simulation exceeds the replay limits or is missing its seed.');
  need(Array.isArray(curve) && curve.length === 21 && (!costCurve || costCurve.length === 21), 'Missing risk comparison data.');
  const run = await new Promise<McRunResult>((resolve, reject) => startSimulation({ project, cfg, opts }, { onDone: resolve as (r: unknown) => void, onError: (e: unknown) => reject(new Error(String(e))) }));
  const fail = 'The simulated results differ from the saved run. Open its original project version and rerun it.';
  need(run.ok && !run.cancelled && run.tracked[0] === tracked && run.iterations === opts.iterations && !!run.hasCost === !!costCurve, fail);
  const dates = run.finish[0].slice().sort((a, b) => a - b);
  const cost = run.hasCost ? run.cost.slice().sort((a, b) => a - b) : null;
  const match = (a: number[], x: number[]): boolean => x.every((v, i) => v === a[Math.ceil(a.length * Math.max(0.001, i / 20)) - 1]);
  need(match(dates, curve) && (!cost || !costCurve || match(cost, costCurve)), fail);
  const point = (i: number): string => addDays(day0, Math.max(0, Math.floor(curve[i] - 1)));
  return { p10: point(2), p50: point(10), p80: point(16), p90: point(18), days: curve, iterations: opts.iterations, seed: opts.seed, tracked, mode: cfg.mode, cost: costCurve };
}
