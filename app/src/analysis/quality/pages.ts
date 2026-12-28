// Settings › Quality pages (chat shell CH22 Accuracy benchmark, CH23 Solvers, CH24 Readiness; rows CHS-400..452). Pure logic: every number
// comes from data passed in (ratchet.json, autoresearch/results.tsv, bench/engines-summary.json, bench/spider-parity.json, a benchmark or
// solver run made in this browser, the model setup state). Nothing here invents a result. Owner 2026-11-09: the Solvers page lists only
// solvers and algorithms that exist in code; dropped research engines are never named.
import { tierOf } from '../../agent/tiers.js';

export interface EvalSetDef {
  key: string;
  id: string;
  on: string;
}

export interface RatchetBucket {
  pass: number;
  total: number;
  pending?: number;
}

export type RatchetData = Record<string, RatchetBucket | undefined>;

export interface EvalSetRow {
  id: string;
  key: string;
  on: string;
  pass: number;
  total: number;
  pending: number;
  pct: number;
}

export interface RulesKpis {
  pass: number;
  scored: number;
  gaps: number;
  broadGaps: number;
  realGaps: number;
  builder: { pass: number; total: number } | null;
}

export interface AutoresearchRow {
  at: string;
  mode: string;
  score: number;
  rules: string;
  broad: string;
  model: string | null;
  status: string;
  desc: string;
}

export interface TrendPoint {
  x: number;
  y: number;
  kind: 'kept' | 'discarded' | 'model';
  at: string;
  desc: string;
}

export interface FamilyRow {
  family: string;
  pass: number;
  total: number;
  pending: number;
  pct: number | null;
}

export interface BenchMissRow {
  pass?: boolean;
  family?: string;
  pending?: boolean;
  [key: string]: unknown;
}

export interface BenchCountSummary {
  pass: number;
  total: number;
  pending?: number;
  pendingCount?: number;
}

export interface BenchRunRecord {
  id: string;
  at: number;
  model: string;
  modelName: string;
  sets: string[];
  core: BenchCountSummary | null;
  alone: BenchCountSummary | null;
  pipeline: BenchCountSummary | null;
  broad: BenchCountSummary | null;
  realworld: BenchCountSummary | null;
  ms: number;
  cases: number;
  credits: number | null;
}

export interface ModelSummaryRow {
  model: string;
  name: string;
  alone: BenchCountSummary | null;
  pipeline: BenchCountSummary | null;
  runs: number;
  trend: number[];
  sPerCase: number | null;
  credits: number | null;
  at: number;
}

export interface SolverDef {
  id: string;
  status: string;
  repeat: string;
  tools: string[];
  code: string;
}

export interface SolverCheckResult {
  id: string;
  ok: boolean;
  a?: number;
  b?: number;
}

export interface RunSolversResult {
  ok: boolean;
  error?: string;
  n?: number;
  cpm?: number;
  level?: number;
  opt?: number;
  replay?: number;
  order?: string[];
  seed?: number;
  iters?: number;
  timings: Array<{ id: string; ms: number }>;
  checks?: SolverCheckResult[];
}

export type ReadinessStatus = 'ok' | 'warn' | 'fail' | 'na' | 'pending';

export interface ReadinessCheck {
  id: string;
  status: ReadinessStatus;
  optional: boolean;
  vals: Record<string, unknown>;
}

export interface ReadinessInput {
  modelMode?: string;
  aiUsage?: { used: number; limit: number; resetsAt?: string | number | null } | null;
  providers?: Array<{
    id: string;
    name: string;
    kind: string;
    ready?: boolean;
    model?: string;
    needsKey?: boolean;
    keySet?: boolean;
    keyHint?: string;
    test?: { ok?: boolean; detail?: string } | null;
  }>;
  chatOn?: boolean;
  activeId?: string | null;
  skills?: { ok: number; total: number } | null;
  solvers?: { j30: number; replay: number } | null;
  integrations?: Array<{ id: string; ok: boolean }> | null;
}

export const EVAL_SETS: EvalSetDef[] = [
  { key: 'EVAL_CASES', id: 'core', on: 'rules_model' }, { key: 'BROAD_CASES', id: 'broad', on: 'rules' }, { key: 'REALWORLD_CASES', id: 'realworld', on: 'rules' },
  { key: 'DASH_CASES', id: 'dash', on: 'rules' }, { key: 'BUILDER', id: 'builder', on: 'builder' },
];
export const evalSetRows = (ratchet: RatchetData | null | undefined): EvalSetRow[] =>
  EVAL_SETS.filter((s) => ratchet && ratchet[s.key]).map((s) => {
    const r = ratchet![s.key]!;
    return { id: s.id, key: s.key, on: s.on, pass: r.pass, total: r.total, pending: r.pending || 0, pct: r.total ? Math.round(100 * r.pass / r.total) : 0 };
  });
export function rulesKpis(ratchet: RatchetData): RulesKpis {
  const rules = ['EVAL_CASES', 'BROAD_CASES', 'REALWORLD_CASES', 'DASH_CASES'].map((k) => ratchet[k]).filter((v): v is RatchetBucket => Boolean(v));
  const pass = rules.reduce((s, r) => s + r.pass, 0), scored = rules.reduce((s, r) => s + r.total - (r.pending || 0), 0);
  return {
    pass, scored, gaps: rules.reduce((s, r) => s + (r.pending || 0), 0), broadGaps: (ratchet.BROAD_CASES || {}).pending || 0,
    realGaps: (ratchet.REALWORLD_CASES || {}).pending || 0, builder: ratchet.BUILDER ? { pass: ratchet.BUILDER.pass, total: ratchet.BUILDER.total } : null,
  };
}

export function parseAutoresearch(tsv: string | null | undefined): AutoresearchRow[] {
  const lines = String(tsv || '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const head = lines[0].split('\t'), col = (n: string): number => head.indexOf(n);
  return lines.slice(1).map((l) => l.split('\t')).filter((c) => c.length >= head.length - 1).map((c) => ({
    at: c[col('timestamp')], mode: c[col('mode')], score: Number(c[col('score')]), rules: c[col('rules')], broad: c[col('broad')],
    model: c[col('model')] === '-' ? null : c[col('model')], status: c[col('status')], desc: c[col('description')] || '',
  })).filter((r) => Number.isFinite(r.score));
}
export const trendPoints = (runs: AutoresearchRow[]): TrendPoint[] =>
  runs.map((r, i) => ({ x: i + 1, y: r.score, kind: r.mode === 'model' ? 'model' : r.status === 'keep' ? 'kept' : 'discarded', at: r.at, desc: r.desc }));

export const familyRows = (broad: { families?: Record<string, { pass: number; total: number; pending: number }> } | null | undefined): FamilyRow[] =>
  Object.entries((broad && broad.families) || {}).map(([family, f]) => ({
    family, pass: f.pass, total: f.total, pending: f.pending, pct: f.total ? Math.round(100 * f.pass / f.total) : null,
  }));

export const missRows = <T extends BenchMissRow>(rows: T[] | null | undefined, { family = 'all', pending = 'all' }: { family?: string; pending?: string } = {}): T[] =>
  (rows || []).filter((r) => !r.pass)
    .filter((r) => family === 'all' || r.family === family)
    .filter((r) => pending === 'all' || (pending === 'pending' ? r.pending : !r.pending));

export function editLines(x: { kind?: unknown; ids?: string[]; value?: unknown; intent?: Record<string, unknown> } | null | undefined): string | null {
  if (!x) return null;
  const out = [String(x.kind)];
  if (x.ids && x.ids.length) out.push('ids: ' + [...x.ids].sort().join(', '));
  if (x.value != null) out.push('value: ' + x.value);
  if (x.intent) for (const [k, v] of Object.entries(x.intent)) out.push(k + ': ' + (Array.isArray(v) ? v.join(', ') : v));
  return out.join('\n');
}

export function estimateRun({ sets = ['core'], sizes = {}, model = null, mode = 'byok', cost = null }: {
  sets?: string[];
  sizes?: Record<string, number>;
  model?: string | null;
  mode?: string;
  cost?: number | null;
}): { cases: number; calls: number; credits: number | null; billing: 'free' | 'credits' | 'own-key' } {
  const ids = sets.includes('all') ? ['core', 'broad', 'realworld'] : sets;
  const cases = ids.reduce((s, id) => s + (sizes[id] || 0), 0);
  if (!model) return { cases, calls: 0, credits: 0, billing: 'free' };
  return { cases, calls: cases, credits: mode === 'credits' ? (Number.isFinite(cost) ? cases * (cost as number) : null) : 0, billing: mode === 'credits' ? 'credits' : 'own-key' };
}

export const BENCH_RUNS_KEY = 'airl.quality.benchruns.v1';
const MAX_BENCH_RUNS = 60;
export function benchRunRecord({ at, model = null, modelName = '', sets = ['core'], core = null, alone = null, pipeline = null, broad = null, realworld = null, ms = 0, credits = 0 }: {
  at: number;
  model?: string | null;
  modelName?: string;
  sets?: string[];
  core?: BenchCountSummary | null;
  alone?: BenchCountSummary | null;
  pipeline?: BenchCountSummary | null;
  broad?: BenchCountSummary | null;
  realworld?: BenchCountSummary | null;
  ms?: number;
  credits?: number | null;
}): BenchRunRecord {
  const n = (r: BenchCountSummary | null | undefined): BenchCountSummary | null =>
    (r ? { pass: r.pass, total: r.total, ...(r.pendingCount != null ? { pending: r.pendingCount } : {}) } : null);
  const cases = (core ? core.total : 0) + (broad ? broad.total + (broad.pendingCount || 0) : 0) + (realworld ? realworld.total : 0);
  return { id: 'b' + at.toString(36), at, model: model || 'rules', modelName, sets, core: n(core), alone: n(alone), pipeline: n(pipeline), broad: n(broad), realworld: n(realworld), ms: Math.round(ms), cases, credits };
}
export const appendRun = <T extends { id: string; at: number }>(list: T[] | null | undefined, rec: T, cap = MAX_BENCH_RUNS): T[] =>
  [...(list || []).filter((r) => r.id !== rec.id), rec].sort((a, b) => a.at - b.at).slice(-cap);
const pctOf = (r: BenchCountSummary | null | undefined): number | null => (r && r.total ? Math.round(100 * r.pass / r.total) : null);
export function modelRows(runs: BenchRunRecord[] | null | undefined): ModelSummaryRow[] {
  const by = new Map<string, BenchRunRecord[]>();
  for (const r of [...(runs || [])].sort((a, b) => a.at - b.at)) { if (!by.has(r.model)) by.set(r.model, []); by.get(r.model)!.push(r); }
  return [...by.entries()].map(([model, list]) => {
    const last = list[list.length - 1];
    return {
      model, name: last.modelName || model, alone: last.alone, pipeline: last.model === 'rules' ? last.core : last.pipeline, runs: list.length,
      trend: list.slice(-8).map((r) => pctOf(r.model === 'rules' ? r.core : r.pipeline)).filter((x): x is number => x != null),
      sPerCase: last.cases ? last.ms / 1000 / last.cases : null, credits: last.credits, at: last.at,
    };
  }).sort((a, b) => (a.model === 'rules' ? -1 : b.model === 'rules' ? 1 : b.at - a.at));
}
export function readRuns<T = BenchRunRecord>(storage: Pick<Storage, 'getItem'> | null | undefined, key = BENCH_RUNS_KEY): T[] {
  try { const v = JSON.parse((storage && storage.getItem(key)) || '[]'); return Array.isArray(v) ? (v as T[]) : []; } catch { return []; }
}
export function writeRuns(storage: Pick<Storage, 'setItem'>, list: unknown, key = BENCH_RUNS_KEY): boolean {
  try { storage.setItem(key, JSON.stringify(list)); return true; } catch { return false; }
}

export const SOLVERS: SolverDef[] = [
  { id: 'cpm', status: 'built', repeat: 'none', tools: ['cpm', 'q:crash_advice'], code: 'engine.js solveCPM' },
  { id: 'level', status: 'built', repeat: 'order', tools: ['q:level'], code: 'engine.js airl' },
  { id: 'opt', status: 'partial', repeat: 'seed', tools: ['q:optimize', 'q:optimize_n'], code: 'engine.js createOptimizer' },
  { id: 'spider', status: 'built', repeat: 'det', tools: [], code: 'analysis/parity, timeCpm.js' },
  { id: 'gen', status: 'partial', repeat: 'keys', tools: ['scenarios'], code: 'agent/scheduleBuilder.js, builderScore.ts' },
];
export const solverTools = (id: string): Array<{ id: string; tier: unknown }> =>
  (SOLVERS.find((s) => s.id === id) || { tools: [] }).tools.map((t) => ({ id: t, tier: tierOf(t) }));
export const OPT_SETTINGS: Array<{ id: string; def: string }> = [
  { id: 'rule', def: 'LST' }, { id: 'objective', def: 'time' }, { id: 'effort', def: 'standard' }, { id: 'iters', def: 'auto' }, { id: 'samples', def: 'auto' }, { id: 'seed', def: '12' },
];
export const EFFORT_MULT: Record<string, number> = { quick: 0.25, standard: 1, deep: 4 };
export const ITERS_MIN = 50, ITERS_MAX = 200000, DEFAULT_SEED = 12;
export const autoIters = (nActs: number, effort = 'standard'): number =>
  Math.max(ITERS_MIN, Math.min(ITERS_MAX, Math.round((nActs > 60 ? 88000 : 20000) * (EFFORT_MULT[effort] ?? 1))));
export const ALGORITHMS: Array<{ id: string; code: string }> = [{ id: 'sa', code: 'createLegacyOptimizer' }, { id: 'gadj', code: 'createFastOptimizer' }];

export function solverBenchRows(
  engines: { seed?: number; iters?: number; sets?: Record<string, { instances: number; airl_dev_bk_mean_pct: number; airl_at_best_known: number; best_known_kind: string }> } | null | undefined,
  parity: {
    cpm?: { checks: number; failed: number; exports: number; maxDevH: number; date: string };
    rsc?: Array<{ starts: number; finishes: number; n: number }>;
    optimiser?: Array<{ reached: boolean }>;
  } | null | undefined,
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  for (const k of ['j30', 'j60', 'j120']) {
    const s = engines && engines.sets && engines.sets[k];
    if (s) out.push({ id: k, instances: s.instances, devPct: s.airl_dev_bk_mean_pct, atBest: s.airl_at_best_known, optimal: s.best_known_kind === 'optimal', seed: engines!.seed, iters: engines!.iters });
  }
  if (parity && parity.cpm) out.push({ id: 'spider_cpm', checks: parity.cpm.checks, failed: parity.cpm.failed, exports: parity.cpm.exports, maxDevH: parity.cpm.maxDevH, date: parity.cpm.date });
  if (parity && Array.isArray(parity.rsc)) out.push({ id: 'spider_rsc', exports: parity.rsc.length, matched: parity.rsc.filter((r) => r.starts === r.n && r.finishes === r.n).length });
  if (parity && Array.isArray(parity.optimiser)) out.push({ id: 'spider_opt', runs: parity.optimiser.length, reached: parity.optimiser.filter((r) => r.reached).length });
  return out;
}

export function runSolvers(
  E: {
    solveCPM: (p: unknown) => { ok?: boolean; error?: string; makespan: number };
    airl: (p: unknown, order: string[]) => { makespan: number };
    makeOrder: (p: unknown, rule: string) => string[];
    createOptimizer: (p: unknown, opts: { objective: string; seed: number; iters: number }) => { iter: number; total: number; step: () => void; best: { order: string[]; res: { makespan: number } } };
  },
  project: { activities: unknown[] },
  { seed = DEFAULT_SEED, iters = 1500, clock = () => Date.now(), twice = true }: { seed?: number; iters?: number; clock?: () => number; twice?: boolean } = {},
): RunSolversResult {
  const timings: Array<{ id: string; ms: number }> = [];
  const t = <R,>(id: string, fn: () => R): R => { const a = clock(); const r = fn(); timings.push({ id, ms: Math.max(0, clock() - a) }); return r; };
  try {
    const cpm = t('cpm', () => E.solveCPM(project));
    if (cpm.ok === false) return { ok: false, error: cpm.error || 'cpm', timings };
    const level = t('level', () => E.airl(project, E.makeOrder(project, 'LST')));
    const search = (): { order: string[]; res: { makespan: number } } => {
      const o = E.createOptimizer(project, { objective: 'time', seed, iters });
      while (o.iter < o.total) o.step();
      return o.best;
    };
    const best = t('opt', search);
    const replay = t('replay', () => E.airl(project, best.order));
    const checks: SolverCheckResult[] = [
      { id: 'replay', ok: replay.makespan === best.res.makespan, a: replay.makespan, b: best.res.makespan },
      { id: 'lower', ok: best.res.makespan >= cpm.makespan, a: best.res.makespan, b: cpm.makespan },
    ];
    if (twice) { const again = search(); checks.push({ id: 'same', ok: again.res.makespan === best.res.makespan && again.order.join() === best.order.join() }); }
    return { ok: true, n: project.activities.length, cpm: cpm.makespan, level: level.makespan, opt: best.res.makespan, replay: replay.makespan, order: best.order.slice(), seed, iters, timings, checks };
  } catch (e) { return { ok: false, error: String(e && (e as Error).message), timings }; }
}
export const SOLVER_RUNS_KEY = 'airl.quality.solverruns.v1';

export const CHECK_GROUPS: Array<[string, string[]]> = [['chat', ['rule', 'keys', 'usage', 'models', 'default']], ['more', ['compare', 'skills', 'solvers']], ['optional', ['jev', 'integrations']]];
const OPTIONAL = new Set(['jev', 'integrations']);
export function buildChecks(input: ReadinessInput): ReadinessCheck[] {
  const chat = (input.providers || []).filter((p) => p.kind !== 'systemone'), ready = chat.filter((p) => p.ready);
  const act = chat.find((p) => p.id === input.activeId), u = input.aiUsage;
  const c = (id: string, status: ReadinessStatus, vals: Record<string, unknown> = {}): ReadinessCheck => ({ id, status, optional: OPTIONAL.has(id), vals });
  const jev = (input.providers || []).filter((p) => p.kind === 'systemone' && p.ready);
  const integ = input.integrations || [];
  return [
    c('rule', 'ok'),
    c('keys', 'ok', { mode: input.modelMode === 'hosted' || input.modelMode === 'server' ? input.modelMode : 'browser' }),
    u ? c('usage', u.used < u.limit ? 'ok' : 'fail', { used: u.used, limit: u.limit, resetsAt: u.resetsAt }) : c('usage', 'na'),
    c('models', ready.length ? 'ok' : 'warn', { names: ready.map((p) => p.name).join(', '), n: ready.length }),
    c('default', !input.chatOn ? 'ok' : act && act.ready ? 'ok' : 'warn', { rules: !input.chatOn, name: act ? act.name : '', model: act ? act.model || '' : '' }),
    c('compare', ready.length >= 2 ? 'ok' : 'warn', { n: ready.length }),
    !input.skills ? c('skills', 'pending') : c('skills', input.skills.ok === input.skills.total ? 'ok' : 'fail', input.skills),
    !input.solvers ? c('solvers', 'pending') : c('solvers', input.solvers.j30 === 43 && input.solvers.replay === 227 ? 'ok' : 'fail', input.solvers),
    jev.length ? c('jev', 'ok', { name: jev[0].name }) : c('jev', 'na'),
    !integ.length ? c('integrations', 'na') : c('integrations', integ.every((x) => x.ok) ? 'ok' : 'fail', { n: integ.length, bad: integ.filter((x) => !x.ok).length }),
  ];
}
export function readyScore(checks: ReadinessCheck[]): { pass: number; applicable: number; pct: number; pending: number } {
  const app = checks.filter((k) => k.status !== 'na' && k.status !== 'pending');
  const pass = app.filter((k) => k.status === 'ok').length;
  return { pass, applicable: app.length, pct: app.length ? Math.round(100 * pass / app.length) : 0, pending: checks.filter((k) => k.status === 'pending').length };
}
export function featureTiles(checks: ReadinessCheck[]): Array<{ id: string; state: string; vals: Record<string, unknown> }> {
  const s = Object.fromEntries(checks.map((k) => [k.id, k])) as Record<string, ReadinessCheck>;
  const tile = (id: string, state: string, vals: Record<string, unknown> = {}): { id: string; state: string; vals: Record<string, unknown> } => ({ id, state, vals });
  const st = (k: ReadinessCheck): string => (k.status === 'ok' ? 'ready' : k.status === 'pending' ? 'checking' : 'failed');
  return [
    tile('chat', s.usage.status === 'fail' || s.models.status !== 'ok' ? 'rules-only' : 'ready', { names: s.models.vals.names }),
    tile('compare', s.compare.status === 'ok' ? 'ready' : 'needs-model', { n: s.compare.vals.n }),
    tile('skills', st(s.skills), s.skills.vals), tile('solvers', st(s.solvers)),
    tile('integrations', s.integrations.status === 'na' ? 'not-set-up' : st(s.integrations)),
  ];
}
export const firstFailing = (checks: ReadinessCheck[]): ReadinessCheck | null =>
  (checks.find((k) => k.status === 'fail') || checks.find((k) => k.status === 'warn') || null);
export const providerRows = (providers: ReadinessInput['providers']): Array<{
  id: string;
  name: string;
  kind: string;
  model: string;
  key: 'none-needed' | 'set' | 'missing';
  hint: string;
  test: { ok: boolean; detail: string } | null;
  status: 'ready' | 'failed' | 'not-tested' | 'not-set-up';
}> => (providers || []).map((p) => ({
  id: p.id, name: p.name, kind: p.kind, model: p.model || '', key: !p.needsKey ? 'none-needed' : p.keySet ? 'set' : 'missing', hint: p.keySet ? p.keyHint || '' : '',
  test: p.test ? { ok: !!p.test.ok, detail: p.test.detail || '' } : null, status: p.ready ? 'ready' : p.keySet || !p.needsKey ? (p.test && p.test.ok === false ? 'failed' : 'not-tested') : 'not-set-up',
}));
export const READY_KEY = 'airl.quality.readiness.v1';
export const stampChecks = (prev: Record<string, number> | null | undefined, checks: ReadinessCheck[], ids: string[], at: number): Record<string, number> =>
  ({ ...(prev || {}), ...Object.fromEntries(checks.filter((k) => ids.includes(k.id) && k.status !== 'pending').map((k) => [k.id, at])) });
