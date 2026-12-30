// Skill Lab evals (CH16, CHS-313..319, 332, 333): fill a skill version's placeholders for one golden case, run it through the agent's
// rule path on the demo project (the same order the chat and test:agent-sessions use: matchQuery, resolveEditIntent, parseStructural,
// the Monte Carlo what-if), score it with named checks, and compare two runs. Nothing here edits a schedule: an edit comes back as the
// proposal resolveEditIntent builds, and it would still wait for Accept. A model column plugs in through runSkillEval's `answer`.
import * as Agent from './agent.ts';
import { fillPreset } from './presets.ts';
import { WANTS_MC_WHATIF } from '../workspace/logic/generativeGate.ts';
import { requireAgentWasm, requireAgentWasmNullable, wasmAgentSkillEval } from '../engine/agentWasmBridge.ts';

export interface SkillRouteStep {
  id: string;
  ms?: number;
  input?: string;
  output?: string;
  hit?: boolean;
}

export interface SkillRouteResult {
  route?: 'query' | 'edit' | 'struct' | 'whatif' | 'none' | string;
  kind?: string | null;
  value?: any;
  ids?: string[];
  summary?: string;
  steps?: SkillRouteStep[];
}

export interface SkillCheckResult {
  id: string;
  pass: boolean;
  why?: { key?: string; vals?: Record<string, any> };
  ev?: string[];
}

export interface SkillEvalCaseResult {
  caseId: string;
  pass: boolean;
  text?: string;
  got?: SkillRouteResult;
  checks?: SkillCheckResult[];
}

export interface SkillEvalRun {
  id?: string;
  at?: number;
  version?: number;
  model?: string;
  ms?: number;
  pass?: number;
  total?: number;
  results?: SkillEvalCaseResult[];
}

export interface SkillRunComparison {
  before: { pass: number; total: number; pct: number };
  after: { pass: number; total: number; pct: number };
  delta: number;
  fixed?: any[];
  newMiss?: any[];
  stripA?: Array<'p' | 'f' | string>;
  stripB?: Array<'p' | 'f' | 'x' | 'n' | string>;
  perCheck?: Array<{ id: string; a: number; b: number; total: number }>;
  msA?: number;
  msB?: number;
}

const nowMs = () => (globalThis.performance ? globalThis.performance.now() : Date.now());

export const caseText = (v: { prompt?: string } | null | undefined, project: any, c: { text?: string; vars?: Record<string, string>; ask?: string }): string =>
  c.text || fillSkill((v && v.prompt) || '', project, c.vars, c.ask);

export function fillSkill(prompt: string, project: any, vars: Record<string, string> = {}, ask = ''): string {
  const def = fillPreset({ text: '{wbs}\u0001{act}\u0001{actName}' }, project).text.split('\u0001');
  return requireAgentWasm(
    'fillSkill',
    wasmAgentSkillEval<string>({ fn: 'fill_skill', prompt: String(prompt || ''), defaults: def, vars: vars || {}, ask: ask || '' }),
  );
}

/**
 * The rule path for one text, with a step trace (CHS-318): [{ id, ms, input, output, hit }]. → { route, kind, value, ids, summary, steps }
 * route: 'query' (an answer, no edit) | 'edit' (a proposal for Accept) | 'struct' (an insert proposal) | 'whatif' (a Monte Carlo what-if) | 'none'
 */
export function rulesRoute(project: any, text: string, clock: () => number = nowMs): SkillRouteResult {
  const steps: SkillRouteStep[] = [];
  const step = <T>(id: string, input: string, fn: () => T, out: (r: T) => string): T => {
    const t0 = clock();
    const r = fn();
    steps.push({ id, ms: Math.max(0, clock() - t0), input, output: out(r), hit: !!r });
    return r;
  };
  const q: any = step('match_query', text, () => Agent.matchQuery(project, text, {}), (r) => (r ? 'query ' + r.type : 'no query'));
  if (q) return { route: 'query', kind: q.type, value: null, ids: [], summary: q.type, steps };
  const r: any = step('edit_intent', text, () => { const x: any = Agent.resolveEditIntent(project, text); return x && x.kind !== 'unknown' && x.ok ? x : null; },
    (x) => (x ? `${x.kind} ${x.value} on ${new Set(x.proposal.edits.map((e: any) => e.activityId)).size} activities` : 'no edit'));
  if (r) return { route: 'edit', kind: r.kind, value: r.value, ids: ([...new Set(r.proposal.edits.map((e: any) => e.activityId))] as string[]).sort(), summary: r.proposal.summary || r.kind, steps };
  const s: any = step('structural', text, () => { const x: any = Agent.parseStructural(project, text); return x && !x.error && x.type ? x : null; }, (x) => (x ? 'insert ' + x.type : 'no insert'));
  if (s) return { route: 'struct', kind: s.type, value: s.dur != null ? s.dur : null, ids: [], summary: [s.type, s.name, s.root].filter(Boolean).join(' '), steps };
  if (WANTS_MC_WHATIF.test(text)) {
    const g: any = step('whatif', text, () => { const x: any = Agent.resolveGenerativeIntent(project, text); return x && x.kind === 'mc_what_if' ? x : null; }, (x) => (x ? 'Monte Carlo what-if' : 'no what-if'));
    if (g) return { route: 'whatif', kind: g.kind, value: null, ids: [], summary: g.kind, steps };
  }
  return { route: 'none', kind: null, value: null, ids: [], summary: '', steps };
}

export function checkCase(c: { expect: { route: string; kind?: string; value?: number; ids?: string[] } }, got: SkillRouteResult): SkillCheckResult[] {
  return requireAgentWasm(
    'checkCase',
    wasmAgentSkillEval<SkillCheckResult[]>({ fn: 'check_case', expect: c.expect, got }),
  );
}

/**
 * Run one version on every golden case. answer(text, case) → rulesRoute shape (sync or async); default: the rule path on `project`.
 * → { id, at, version, model, ms, pass, total, results: [{ caseId, pass, text, got, checks }] }
 */
export async function runSkillEval(skill: any, n: number | null | undefined, project: any, { answer, model = 'rules', at = Date.now(), clock = nowMs }: { answer?: (text: string, c: any) => SkillRouteResult | Promise<SkillRouteResult>; model?: string; at?: number; clock?: () => number } = {}): Promise<SkillEvalRun> {
  const v = skill.versions.find((x: any) => x.n === n);
  if (!v) throw new Error('version');
  const solve = answer || ((text: string) => rulesRoute(project, text, clock));
  const t0 = clock(), results: SkillEvalCaseResult[] = [];
  for (const c of skill.cases) {
    const text = caseText(v, project, c);
    let got: SkillRouteResult;
    try { got = await solve(text, c); } catch (e: any) { got = { route: 'none', kind: null, value: null, ids: [], summary: String(e && e.message), steps: [] }; }
    const checks = checkCase(c, got);
    results.push({ caseId: c.id, pass: checks.every((k) => k.pass), text, got, checks });
  }
  const pass = results.filter((r) => r.pass).length;
  return { id: 'e' + at.toString(36) + n, at, version: n ?? 0, model, ms: Math.max(0, clock() - t0), pass, total: results.length, results };
}

export function compareRuns(a: SkillEvalRun | null | undefined, b: SkillEvalRun | null | undefined, cases: Array<{ id: string }>): SkillRunComparison {
  return requireAgentWasm(
    'compareRuns',
    wasmAgentSkillEval<SkillRunComparison>({ fn: 'compare_runs', a: a ?? null, b: b ?? null, caseIds: cases.map((c) => c.id) }),
  );
}

export function suggestEdit(result: SkillEvalCaseResult | null | undefined): { key: string; vals: Record<string, any> } | null {
  return requireAgentWasmNullable(
    'suggestEdit',
    wasmAgentSkillEval<{ key: string; vals: Record<string, any> } | null>({ fn: 'suggest_edit', result: result ?? null }),
    () => null,
  );
}

export const movedCases = (cmp: SkillRunComparison, cases: Array<{ id: string; name?: string }>) =>
  requireAgentWasm(
    'movedCases',
    wasmAgentSkillEval<Array<{ id: string; name: string; fixed: boolean }>>({ fn: 'moved_cases', cmp, cases }),
  );

/** Does the filled text of a version parse on the rule path (the Skills readiness check, test:agent-sessions' rule)? */
export const parses = (project: any, text: string): boolean => rulesRoute(project, text).route !== 'none';
