// Scenario rank (PlanLab: "which scenario is best"): scenarios scored on finish and cost with weights, best first. Builds on scenarioOps.compareRows
// (finish, cost, and the deltas against the first entry). Each measure is min-max normalised over the list (0 best, 1 worst) and the score is the
// weighted sum, so a score is only meaningful inside one list. Lower is better; ties go to the earlier finish, then to the list order. Pure.
//
//   rankScenarios(list, solve, cost, { finish, cost }) -> [{ rank, name, finish, cost, delta, costDelta, score, best, base }]
//   list = [{ name, project }] with the schedule on screen first; solve(project) -> { makespan }; cost(project, res) -> number | null
import { compareRows } from './scenarioOps.js';

export interface ScenarioRankItem<P = unknown> {
  name: string;
  project: P;
}

export interface ScenarioRankWeights {
  finish?: number | string | null;
  cost?: number | string | null;
}

export interface RankedScenarioRow {
  rank: number;
  name: string;
  finish: number;
  cost: number | null;
  delta: number;
  costDelta: number | null;
  score: number;
  best: boolean;
  base: boolean;
}

const weight = (v: number | string | null | undefined, d: number): number => {
  const x = Number(v);
  return v === undefined || v === null ? d : Number.isFinite(x) ? Math.max(0, x) : d;
};
const unit = (x: number, lo: number, hi: number): number => (hi > lo ? (x - lo) / (hi - lo) : 0);

export function rankScenarios<P = unknown, R extends { makespan: number } = { makespan: number }>(
  list: ScenarioRankItem<P>[],
  solve: (project: P) => R,
  cost: ((project: P, res: R) => number | null) | null = null,
  weights: ScenarioRankWeights = {},
): RankedScenarioRow[] {
  const rows = (compareRows as (l: unknown, s: unknown, c?: unknown) => Array<{ name: string; finish: number; cost: number | null; delta: number; costDelta: number | null }>)(list, solve, cost);
  if (!rows.length) return [];
  const wf = weight(weights.finish, 1), wc = cost ? weight(weights.cost, 1) : 0;
  const fin = rows.map(r => r.finish), cst = rows.map(r => (r.cost == null ? 0 : r.cost));
  const [f0, f1, c0, c1] = [Math.min(...fin), Math.max(...fin), Math.min(...cst), Math.max(...cst)];
  return rows.map((r, i) => ({ ...r, i, base: i === 0, score: wf * unit(r.finish, f0, f1) + wc * unit(cst[i], c0, c1) }))
    .sort((a, b) => a.score - b.score || a.finish - b.finish || a.i - b.i)
    .map(({ i: _i, ...r }, k) => ({ ...r, rank: k + 1, best: k === 0 }));
}
