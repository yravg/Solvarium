// The Accuracy benchmark runs behind the CH22 page: the rule parser on the core, broad and real-world sets of the Riverside Depot demo
// (scored as scripts/lib-ska-sets.mjs scores them), and a connected model alone and through the chat pipeline (as state/agent.js agentBench:
// one call per case; alone = the model's tool args through normalizeArgs and resolveEditIntent with no wording; pipeline = with the wording,
// falling back to the rules when the model gives no tool call). Scoring only: nothing is applied.
import * as E from '../../engine/engine.js';
import * as Agent from '../../agent/agent.ts';
import { EVAL_CASES, rulesAnswer, runEval, scoreCase } from '../../agent/evalset.ts';
import { BROAD_CASES, runBroad, broadRulesAnswer, isGenerative } from '../../agent/evalset.broad.ts';
import { REALWORLD_CASES, caseQuestion } from '../../agent/evalset.realworld.ts';
import { buildGrounding, normalizeArgs, providerFor, readModelConfig } from '../../agent/models.js';
import type { LabApi, LabModelPreset } from '../skilllab/state.ts';

export type BenchmarkSizes = Record<'core' | 'broad' | 'realworld', number> & Record<string, number>;

export interface BenchmarkEditAnswer {
  kind: string;
  value: unknown;
  ids: string[];
}

export interface BenchmarkRow {
  q: string;
  family: string;
  kind?: string;
  pass: boolean;
  why?: string;
  got?: BenchmarkEditAnswer | null;
  pending?: boolean;
  set?: string;
  [k: string]: unknown;
}

export interface FamilyCounts {
  pass: number;
  total: number;
  pending: number;
}

export interface EvalSuiteResult {
  pass: number;
  total: number;
  pendingCount?: number;
  rows: BenchmarkRow[];
  families?: Record<string, FamilyCounts>;
}

export interface BenchmarkRunOutput {
  core?: EvalSuiteResult;
  broad?: EvalSuiteResult;
  realworld?: EvalSuiteResult;
  alone?: EvalSuiteResult;
  pipeline?: EvalSuiteResult;
  broadPipeline?: EvalSuiteResult;
  realPipeline?: EvalSuiteResult;
  rows: BenchmarkRow[];
  families: Record<string, FamilyCounts>;
  ms?: number;
}

export interface RunBenchmarkOptions {
  api?: LabApi | null;
  sets?: string[];
  model?: string | null;
  clock?: () => number;
}

export interface EvalCaseRecord {
  q?: string;
  family?: string;
  kind?: string;
  value?: number;
  ids?: string[];
  intent?: Record<string, unknown>;
  pending?: string | boolean;
  [k: string]: unknown;
}

export const SIZES: BenchmarkSizes = { core: EVAL_CASES.length, broad: BROAD_CASES.length, realworld: REALWORLD_CASES.length };
const setsOf = (sets: string[]): string[] => (sets.includes('all') ? ['core', 'broad', 'realworld'] : sets);
const edit = (r: { ok?: boolean; kind?: string; value?: unknown; proposal?: { edits: Array<{ activityId: string }> } | null } | null | undefined): BenchmarkEditAnswer | null =>
  (r && r.ok && r.proposal ? { kind: r.kind || '', value: r.value, ids: [...new Set(r.proposal.edits.map(e => e.activityId))] } : null);

/** Real-world set: { pass, total, pending, rows, families } with a pending case counted as pass once the rules answer it (ratchet rule). */
async function runReal(solve: (q: string) => Promise<BenchmarkEditAnswer | null> | BenchmarkEditAnswer | null): Promise<EvalSuiteResult> {
  const rows: BenchmarkRow[] = [], families: Record<string, FamilyCounts> = {};
  for (const c of REALWORLD_CASES as EvalCaseRecord[]) {
    const q = caseQuestion(c) as string;
    let got: BenchmarkEditAnswer | null = null, err = '';
    try { got = await solve(q); } catch (e) { err = e instanceof Error ? e.message : String(e); }
    const s = (err ? { pass: false, why: err } : scoreCase(c, got)) as { pass: boolean; why?: string };
    const promoted = !!(c.pending && got && got.ids && got.ids.length && s.pass);
    const famName = c.family || 'realworld';
    const row: BenchmarkRow = {
      q,
      family: famName,
      kind: c.kind,
      pass: c.pending ? promoted : s.pass,
      why: c.pending && !promoted ? String(c.pending) : s.why,
      got,
      pending: !!c.pending && !promoted,
    };
    rows.push(row);
    const f = families[famName] || (families[famName] = { pass: 0, total: 0, pending: 0 });
    if (row.pending) f.pending++; else { f.total++; if (row.pass) f.pass++; }
  }
  const pass = rows.filter(r => r.pass).length, pending = rows.filter(r => r.pending).length;
  return { pass, total: rows.length - pending, pendingCount: pending, rows, families };
}

/**
 * One benchmark run. model: null (rules only) or a provider id; api.app gives the model store. clock in ms.
 * → { core, broad?, realworld?, alone?, pipeline?, rows: [{ q, family, kind, pass, why, got, pending, set }], families, ms }
 */
export async function runBenchmark({ api, sets = ['core'], model = null, clock = () => Date.now() }: RunBenchmarkOptions): Promise<BenchmarkRunOutput> {
  const p = E.buildConstruction(), ids = setsOf(sets), t0 = clock();
  let ask: ((q: string) => Promise<{ toolArgs?: Record<string, unknown> | null }>) | null = null;
  if (model) {
    const app = api && api.app;
    if (!app || !app.modelStore) throw new Error('no-model-store');
    const store = app.modelStore;
    const cfg = (app.state && app.state.agent && app.state.agent.model) || readModelConfig({ getItem: () => null });
    const prov = providerFor(cfg, model) as LabModelPreset, cpm = E.solveCPM(p);
    const replies: Record<string, { toolArgs?: Record<string, unknown> | null }> = {};
    ask = async (q: string) => {
      if (!(q in replies)) {
        const g = buildGrounding({ project: p, message: q, projectCode: 'CONSTRUCTION', cpm });
        replies[q] = await store.chat(prov.id, prov.model, g.system, [{ role: 'user', content: q }]);
      }
      return replies[q];
    };
  }
  const pipe = async (q: string): Promise<BenchmarkEditAnswer | null> => {
    const out = await ask!(q);
    if (!out.toolArgs) return rulesAnswer(p, q) as BenchmarkEditAnswer | null;
    const n = normalizeArgs(p, out.toolArgs, q);
    return edit(Agent.resolveEditIntent(p, q, n.filter, n));
  };
  const out: BenchmarkRunOutput = { rows: [], families: {} };
  const tag = (set: string, rows: BenchmarkRow[]): BenchmarkRow[] => rows.map(r => ({ ...r, set, family: r.family || set }));
  out.core = await runEval((q: string) => rulesAnswer(p, q)) as unknown as EvalSuiteResult;
  out.rows.push(...tag('core', out.core.rows));
  if (model && ask) {
    const askFn = ask;
    out.alone = await runEval(async (q: string) => {
      const o = await askFn(q);
      if (!o.toolArgs) return null;
      const n = normalizeArgs(p, o.toolArgs, '');
      return edit(Agent.resolveEditIntent(p, '', n.filter, n));
    }) as unknown as EvalSuiteResult;
    out.pipeline = await runEval(pipe) as unknown as EvalSuiteResult;
  }
  if (ids.includes('broad')) {
    out.broad = await runBroad((c: EvalCaseRecord) => broadRulesAnswer(p, c)) as unknown as EvalSuiteResult;
    out.rows.push(...tag('broad', out.broad.rows));
    Object.assign(out.families, out.broad.families || {});
    if (model) out.broadPipeline = await runBroad(async (c: EvalCaseRecord) => (isGenerative(c) ? broadRulesAnswer(p, c) : pipe(c.q || ''))) as unknown as EvalSuiteResult; // the pipeline resolves edits; a what-if stays on the rules
  }
  if (ids.includes('realworld')) {
    out.realworld = await runReal((q: string) => rulesAnswer(p, q) as BenchmarkEditAnswer | null);
    out.rows.push(...tag('realworld', out.realworld.rows));
    for (const [k, v] of Object.entries(out.realworld.families || {})) out.families['rw:' + k] = v;
    if (model) out.realPipeline = await runReal(pipe);
  }
  out.ms = Math.max(0, clock() - t0);
  return out;
}

/** The eval-file case behind a row (CHS-412): its expected kind, value, ids or intent. */
export function caseOf(row: BenchmarkRow): EvalCaseRecord | null {
  const list = (row.set === 'core' ? EVAL_CASES : row.set === 'broad' ? BROAD_CASES : REALWORLD_CASES) as EvalCaseRecord[];
  return list.find(c => (c.q || caseQuestion(c)) === row.q) || null;
}
