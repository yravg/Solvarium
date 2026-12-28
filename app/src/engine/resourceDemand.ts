// Contract: hasResourceDemand(project) -> boolean; shortCircuitZeroDemand(project, opts) -> Optimizer
// Units: integer day grid (working/calendar days) and resource demand units/day.
// Refuses: shortCircuitZeroDemand throws Error(res.error) when CPM/AIRL refuses the network; hasResourceDemand never throws.
import { makeOrder, airl, scoreOf } from './engine.js';

export interface ResourceLike {
  id?: string | null;
}

export interface ActivityDemandLike {
  id?: string;
  kind?: string;
  status?: string;
  dur?: number;
  remain?: number;
  req?: Record<string, number> | null;
}

export interface DemandProjectLike {
  resources?: ReadonlyArray<ResourceLike | null | undefined>;
  activities?: ReadonlyArray<ActivityDemandLike | null | undefined>;
  [key: string]: unknown;
}

export interface ShortCircuitOptions {
  objective?: string;
  cpm?: Record<string, unknown>;
  seed?: number;
}

export interface ZeroDemandEvalEntry {
  rule: 'CPM';
  order: string[];
  res: Record<string, unknown> & { ok: true; makespan: number; makespanWd: number };
  score: number;
}

export interface ZeroDemandStepResult {
  iter: number;
  T: number;
  moveType: 'cpm';
  a: string;
  b: string;
  i: number;
  j: number;
  makespan: number;
  makespanWd: number;
  score: number;
  accepted: boolean;
  isBest: boolean;
  curScore: number;
  bestScore: number;
  bestMakespan: number;
  bestMakespanWd: number;
  acceptRate: number;
  curOrder: string[];
}

export interface ZeroDemandOptimizer {
  step: () => ZeroDemandStepResult;
  fast: true;
  zeroDemand: true;
  total: 1;
  objective: string;
  seedEvals: ZeroDemandEvalEntry[];
  phase: 'done';
  gen: 0;
  readonly best: ZeroDemandEvalEntry;
  readonly cur: { order: string[]; res: ZeroDemandEvalEntry['res']; score: number };
  readonly iter: number;
  readonly T: number;
}

export function hasResourceDemand(project: DemandProjectLike | null | undefined): boolean {
  if (!project || !Array.isArray(project.resources) || !project.resources.length || !Array.isArray(project.activities)) return false;
  const rset = new Set<string>(
    project.resources.map((r) => (r && r.id ? r.id : '')).filter((id): id is string => Boolean(id)),
  );
  if (!rset.size) return false;
  for (const a of project.activities) {
    if (!a || a.kind === 'LOE' || a.status === 'Complete') continue;
    const d = a.status === 'Active' ? Math.max(0, a.remain ?? a.dur ?? 0) : (a.dur || 0);
    if (!(d > 0) || !a.req) continue;
    for (const [rid, u] of Object.entries(a.req)) if (rset.has(rid) && typeof u === 'number' && u > 0) return true;
  }
  return false;
}

export function shortCircuitZeroDemand(project: DemandProjectLike, opts: ShortCircuitOptions = {}): ZeroDemandOptimizer {
  const objective = opts.objective || 'time', cpmOpts = opts.cpm || {}, seed = opts.seed ?? 12;
  const ord: string[] = makeOrder(project, 'LST', seed);
  const res = airl(project, ord, cpmOpts) as ({ ok: false; error?: string } | (Record<string, unknown> & { ok: true; makespan: number; makespanWd: number }));
  if (!res.ok) throw new Error(res.error);
  const score: number = scoreOf(project, res, objective);
  const entry: ZeroDemandEvalEntry = { rule: 'CPM', order: ord, res, score };
  const cur = { order: ord.slice(), res, score };
  const firstAct = Array.isArray(project.activities) ? project.activities[0] : undefined;
  const aid = ord[0] || (firstAct && firstAct.id) || '';
  return {
    step: () => ({
      iter: 1, T: 0, moveType: 'cpm', a: aid, b: aid, i: 0, j: 0,
      makespan: res.makespan, makespanWd: res.makespanWd, score, accepted: true, isBest: false,
      curScore: score, bestScore: score, bestMakespan: res.makespan, bestMakespanWd: res.makespanWd,
      acceptRate: 1, curOrder: cur.order,
    }),
    fast: true, zeroDemand: true, total: 1, objective, seedEvals: [entry], phase: 'done', gen: 0,
    get best() { return entry; },
    get cur() { return cur; },
    get iter() { return 1; },
    get T() { return 0; },
  };
}
