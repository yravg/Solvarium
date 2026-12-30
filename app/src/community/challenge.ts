// COM-010 Solver challenge (F178): a standing board where priority.rule extensions run on PSPLIB j30/j120 & construction demo.
import * as E from '../engine/engine.js';
import { runRule, textHash, ruleRef } from '../plugins/engineHost.ts';
import { scheduleInput, orderOf } from '../plugins/rulePoints.ts';

export const SEED = 1;
export const BUDGET_MS = 5000;

export interface ChallengeSpec {
  id: string;
  label: string;
  build: () => any;
}

export interface ChallengeReplayResult {
  ok: boolean;
  makespan: number | null;
  error: string;
}

export interface ChallengeInfo {
  id: string;
  label: string;
  activities: number;
  refOptimal: number | null;
  refCPM: number | null;
  baseline: { LST: number | null; MTS: number | null };
}

export interface BoardEntryInput {
  id: string | number;
  label?: string;
  ruleRef?: string;
  order: string[];
  at?: string;
  author?: string;
}

export interface RankedBoardRow {
  rank: number;
  id: string;
  label: string;
  ruleRef: string;
  makespan: number;
  at: string;
  author: string;
}

export interface RankedBoardResult {
  rows: RankedBoardRow[];
  refused: Array<{ id: string; error: string }>;
  hash: string;
}

export interface ChallengeRuleSpec {
  code?: string;
  wasm?: Uint8Array;
  key?: string;
  [k: string]: unknown;
}

export interface RunChallengeRuleResult {
  ok: boolean;
  order?: string[];
  makespan?: number;
  error?: string;
  ruleRef?: string;
  ms?: number;
}

export const CHALLENGES: readonly ChallengeSpec[] = [
  { id: 'j30', label: 'PSPLIB j30 (j301_1)', build: E.buildJ30 },
  { id: 'j120', label: 'PSPLIB j120 (j1201_1)', build: E.buildJ120 },
  { id: 'construction', label: 'Construction demo', build: E.buildConstruction },
];

const BY = new Map(CHALLENGES.map((c) => [c.id, c]));
const built = new Map<string, any>();
const projectOf = (id: string): any => {
  if (!built.has(id)) built.set(id, BY.get(id)!.build());
  return built.get(id);
};

export function replay(id: string, order: unknown): ChallengeReplayResult {
  if (!BY.has(id)) return { ok: false, makespan: null, error: 'unknown challenge ' + id };
  const p = projectOf(id), ids = new Set<string>(p.activities.map((a: { id: string }) => a.id));
  if (!Array.isArray(order) || order.length !== ids.size) return { ok: false, makespan: null, error: 'the order must list every activity once (' + ids.size + ')' };
  const seen = new Set<string>();
  for (const x of order) {
    if (typeof x !== 'string' || !ids.has(x) || seen.has(x)) return { ok: false, makespan: null, error: 'the order names "' + String(x).slice(0, 40) + '" twice or it is no activity' };
    seen.add(x);
  }
  const r = E.airl(p, order) as any;
  return r.ok ? { ok: true, makespan: r.makespanWd ?? r.makespan, error: '' } : { ok: false, makespan: null, error: r.error || 'the order does not schedule' };
}

export function challengeInfo(id: string): ChallengeInfo | null {
  if (!BY.has(id)) return null;
  const p = projectOf(id), base = (rule: string): number | null => replay(id, E.makeOrder(p, rule)).makespan;
  return { id, label: BY.get(id)!.label, activities: p.activities.length, refOptimal: p.refOptimal ?? null, refCPM: p.refCPM ?? null, baseline: { LST: base('LST'), MTS: base('MTS') } };
}

export const orderHash = (order: string[]): string => textHash(order.join('\n'));

export function rankBoard(id: string, entries: BoardEntryInput[] | null | undefined, rep: (id: string, order: unknown) => ChallengeReplayResult = replay): RankedBoardResult {
  const rows: RankedBoardRow[] = [], refused: Array<{ id: string; error: string }> = [];
  for (const e of entries || []) {
    const r = rep(id, e.order);
    if (r.ok && r.makespan != null) rows.push({ rank: 0, id: String(e.id), label: e.label || '', ruleRef: e.ruleRef || '', makespan: r.makespan, at: e.at || '', author: e.author || '' });
    else refused.push({ id: String(e.id), error: r.error });
  }
  rows.sort((a, b) => a.makespan - b.makespan || (a.at < b.at ? -1 : a.at > b.at ? 1 : 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  rows.forEach((r, i) => { r.rank = i && rows[i - 1].makespan === r.makespan ? rows[i - 1].rank : i + 1; });
  return { rows, refused, hash: textHash(JSON.stringify(rows.map((r) => [r.id, r.makespan]))) };
}

export async function runChallengeRule(id: string, rule: any, o: Record<string, any> = {}): Promise<RunChallengeRuleResult> {
  if (!BY.has(id)) return { ok: false, error: 'unknown challenge ' + id };
  const p = projectOf(id), input = scheduleInput(p, E.solveCPM(p));
  const r = await runRule({ code: rule.code, wasm: rule.wasm, fuel: o.fuel, point: 'priority.rule', input, seed: SEED, budgetMs: o.budgetMs ?? BUDGET_MS }, o);
  if (!r.ok) return { ok: false, error: r.error, ms: r.ms };
  const order = orderOf(input, r.output), rep = replay(id, order);
  return { ok: rep.ok, order, makespan: rep.makespan ?? undefined, error: rep.error, ruleRef: rule.key ? ruleRef(rule as any) : '', ms: r.ms };
}
