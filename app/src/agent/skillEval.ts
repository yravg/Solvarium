// Skill Lab evals (CH16, CHS-313..319, 332, 333): fill a skill version's placeholders for one golden case, run it through the agent's
// rule path on the demo project (the same order the chat and test:agent-sessions use: matchQuery, resolveEditIntent, parseStructural,
// the Monte Carlo what-if), score it with named checks, and compare two runs. Nothing here edits a schedule: an edit comes back as the
// proposal resolveEditIntent builds, and it would still wait for Accept. A model column plugs in through runSkillEval's `answer`.
import * as Agent from './agent.js';
import { fillPreset } from './presets.ts';
import { WANTS_MC_WHATIF } from '../workspace/logic/generativeGate.ts';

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

const hash = (s: string) => (/\s/.test(s) ? '#"' + s + '"' : '#' + s);
const nowMs = () => (globalThis.performance ? globalThis.performance.now() : Date.now());

/** The text a case sends: its own full text (a case sent from the Accuracy benchmark) or the version's prompt filled for it. */
export const caseText = (v: { prompt?: string } | null | undefined, project: any, c: { text?: string; vars?: Record<string, string>; ask?: string }): string =>
  c.text || fillSkill((v && v.prompt) || '', project, c.vars, c.ask);

/** Fill {wbs} {act} {actName} {pct}: a case's own values win, else the preset defaults on this project (presets.fillPreset). */
export function fillSkill(prompt: string, project: any, vars: Record<string, string> = {}, ask = ''): string {
  const def = fillPreset({ text: '{wbs}\u0001{act}\u0001{actName}' }, project).text.split('\u0001');
  const text = String(prompt || '')
    .replace(/\{wbs\}/g, () => (vars.wbs ? hash(vars.wbs) : def[0]))
    .replace(/\{act\}/g, () => (vars.act ? hash(vars.act) : def[1]))
    .replace(/\{actName\}/g, () => vars.actName || def[2])
    .replace(/\{pct\}/g, () => vars.pct || '10');
  return (text + (ask ? ' ' + ask : '')).trim();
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

const near = (a: unknown, b: unknown) => Math.abs(Number(a) - Number(b)) < 1e-6;
/**
 * Named checks of one case (CHS-319). Each { id, pass, why: { key, vals }, ev: [string] }; a check the case does not ask for is left out.
 * 'proposal' always holds on this path: an edit is a proposal that waits for Accept (agent/CLAUDE.md); it is listed so the rule is visible.
 */
export function checkCase(c: { expect: { route: string; kind?: string; value?: number; ids?: string[] } }, got: SkillRouteResult): SkillCheckResult[] {
  const e = c.expect, out: SkillCheckResult[] = [];
  const add = (id: string, pass: boolean, key: string, vals: Record<string, any>, ev: string[]) => out.push({ id, pass, why: { key, vals }, ev });
  add('route', got.route === e.route, got.route === e.route ? 'route_ok' : 'route_bad', { got: got.route, want: e.route }, [got.summary || got.route || 'none']);
  if (e.kind) add('kind', got.kind === e.kind, got.kind === e.kind ? 'kind_ok' : 'kind_bad', { got: got.kind || '-', want: e.kind }, [got.kind || '-']);
  if (e.value != null) add('value', got.value != null && near(got.value, e.value), got.value != null && near(got.value, e.value) ? 'value_ok' : 'value_bad', { got: got.value == null ? '-' : got.value, want: e.value }, [String(got.value)]);
  if (e.ids) {
    const a = [...new Set(got.ids || [])].sort().join(','), b = [...new Set(e.ids)].sort().join(',');
    add('scope', a === b, a === b ? 'scope_ok' : 'scope_bad', { got: a || '-', want: b || '-' }, [(got.ids || []).length + ' / ' + e.ids.length]);
  }
  add('proposal', true, got.route === 'edit' || got.route === 'struct' ? 'proposal_ok' : 'proposal_none', {}, []);
  return out;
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

/**
 * Score change between two runs on the same cases (CHS-332). Cell codes for the strip of `b`: 'p' pass, 'f' miss, 'x' fixed (miss in a,
 * pass in b), 'n' new miss (pass in a, miss in b). perCheck: per check id, how many cases pass it in a and in b.
 */
export function compareRuns(a: SkillEvalRun | null | undefined, b: SkillEvalRun | null | undefined, cases: Array<{ id: string }>): SkillRunComparison {
  const ra = new Map(((a && a.results) || []).map((r) => [r.caseId, r])), rb = new Map(((b && b.results) || []).map((r) => [r.caseId, r]));
  const ids = cases.map((c) => c.id).filter((id) => ra.has(id) && rb.has(id));
  const stripA: Array<'p' | 'f'> = ids.map((id) => (ra.get(id)!.pass ? 'p' : 'f'));
  const stripB: Array<'p' | 'f' | 'x' | 'n'> = ids.map((id) => { const x = ra.get(id)!.pass, y = rb.get(id)!.pass; return y ? (x ? 'p' : 'x') : (x ? 'n' : 'f'); });
  const pa = ids.filter((id) => ra.get(id)!.pass).length, pb = ids.filter((id) => rb.get(id)!.pass).length, N = ids.length;
  const pct = (p: number) => (N ? Math.round(100 * p / N) : 0);
  const checkIds = [...new Set(ids.flatMap((id) => (rb.get(id)!.checks || []).map((k) => k.id)))];
  const perCheck = checkIds.map((cid) => {
    const n = (m: Map<string, SkillEvalCaseResult>) => ids.filter((id) => ((m.get(id)!.checks || []).find((k) => k.id === cid) || { pass: false }).pass).length;
    return { id: cid, a: n(ra), b: n(rb), total: ids.filter((id) => (rb.get(id)!.checks || []).some((k) => k.id === cid)).length };
  });
  return {
    before: { pass: pa, total: N, pct: pct(pa) }, after: { pass: pb, total: N, pct: pct(pb) }, delta: pct(pb) - pct(pa),
    fixed: ids.filter((_, i) => stripB[i] === 'x'), newMiss: ids.filter((_, i) => stripB[i] === 'n'), stripA, stripB, perCheck,
    msA: a && a.total ? (a.ms || 0) / a.total : 0, msB: b && b.total ? (b.ms || 0) / b.total : 0,
  };
}

/**
 * A suggested change for a failed case (CHS-319), from the first failed check: { key, vals } for the UI string; null when the case passed.
 * Rules only: no model writes it. The person applies it to the draft by hand.
 */
export function suggestEdit(result: SkillEvalCaseResult | null | undefined): { key: string; vals: Record<string, any> } | null {
  const f = result && (result.checks || []).find((k) => !k.pass);
  if (!f || !result.got) return null;
  const g = result.got, v = (f.why && f.why.vals) || {};
  if (f.id === 'route' && g.route === 'none') return { key: 'sug_none', vals: {} };
  if (f.id === 'route') return { key: 'sug_route', vals: { got: g.route, want: v.want } };
  if (f.id === 'kind') return { key: 'sug_kind', vals: { got: v.got, want: v.want } };
  if (f.id === 'value') return { key: 'sug_value', vals: { got: v.got, want: v.want } };
  return { key: 'sug_scope', vals: { got: v.got, want: v.want } };
}

/** Which golden cases each change of a version touched, from two runs (CHS-333): the cases that moved, fixed or new misses. */
export const movedCases = (cmp: SkillRunComparison, cases: Array<{ id: string; name?: string }>) => {
  const fixed = cmp.fixed || [], newMiss = cmp.newMiss || [];
  return cases.filter((c) => fixed.includes(c.id) || newMiss.includes(c.id))
    .map((c) => ({ id: c.id, name: c.name || '', fixed: fixed.includes(c.id) }));
};

/** Does the filled text of a version parse on the rule path (the Skills readiness check, test:agent-sessions' rule)? */
export const parses = (project: any, text: string): boolean => rulesRoute(project, text).route !== 'none';
