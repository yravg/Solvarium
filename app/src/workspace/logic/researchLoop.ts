// Overnight optimisation research loop (AGT-020, AGT-021), the autoresearch pattern on a schedule: one fixed metric, a fixed budget per experiment, keep or
// discard, and a ledger. Each experiment changes ONE lever (a search setting of the skill config, or a project lever such as a crew cap), runs the engine,
// and scores the result with the SAME fixed scoring config, so the numbers compare. A candidate is kept only if it improves the metric AND passes the hard
// checks (no precedence loop, no new open end, no new constraint violation, DCMA fails not worse). The best experiment comes back as a PROPOSAL; nothing here
// touches the live schedule. Pure logic: the runner (engine call) is injected, the default runs the engine on the page; the window can pass the sandbox.
import * as E from '../../engine/engine.js';
import { ENGINES, priceSchedule } from './skillEngines.ts';
import { runHealth, dcmaSummary, openEndInfo } from '../../agent/dcma.js';

export interface HardCheckItem {
  id: string;
  ok: boolean;
  detail: string;
}

export interface HardChecksResult {
  ok: boolean;
  checks: HardCheckItem[];
}

export type ResearchLever =
  | { id: string; kind: 'config'; key: string; values: any[] }
  | { id: string; kind: 'project'; values: any[]; apply: (project: any, value: any) => any };

export interface ResearchLedgerEntry {
  n: number;
  lever: string;
  change: { from: any; to: any } | null;
  score: number | null;
  kept: boolean;
  reason: string;
  gate: HardChecksResult | null;
}

export interface ResearchOptions {
  project: any;
  engine?: string;
  config?: Record<string, any>;
  scoreConfig?: Record<string, any>;
  metric?: 'cost' | 'makespan' | string;
  totalMs?: number;
  experimentMs?: number;
  wallClock?: boolean;
  experimentEvals?: number;
  experiments?: number;
  seed?: number;
  levers?: ResearchLever[];
  runner?: (cfg: Record<string, any>, proj: any) => Promise<any> | any;
  now?: () => number;
}

export const planExperiments = (totalMs: number, experimentMs: number): number => (experimentMs > 0 ? Math.max(0, Math.floor(totalMs / experimentMs)) : 0);
export const RULES: readonly string[] = ['LST', 'LFT', 'SLK', 'ES', 'MTS', 'RND'];

/** Hard checks that gate "keep" (AGT-021). base and cand are projects; order is the candidate's priority order. */
export function hardChecks(base: any, cand: any, order: string[]): HardChecksResult {
  const checks: HardCheckItem[] = [];
  const add = (id: string, ok: boolean, detail: string) => checks.push({ id, ok, detail });
  add('no-loops', !!E.topoOrder(cand.activities), 'precedence graph is acyclic');
  const cb = E.solveCPM(base), cc = E.solveCPM(cand);
  if (!cc.ok) { add('cpm', false, cc.error || 'CPM failed'); return { ok: false, checks }; }
  const open = (p: any, c: any): number => { const o = openEndInfo(p, c); return o.openEnds.length + o.openStarts.length; };
  add('no-new-open-ends', open(cand, cc) <= open(base, cb), `open ends ${open(base, cb)} -> ${open(cand, cc)}`);
  const vb = ((E.airl(base, E.makeOrder(base, 'LST')) as any).violations || []).length, vc = (((E.airl(cand, order) as any).violations) || []).length;
  add('no-constraint-violations', vc <= vb, `violations ${vb} -> ${vc}`);
  const fb = dcmaSummary(runHealth(base, cb)).fail, fc = dcmaSummary(runHealth(cand, cc)).fail;
  add('dcma-not-worse', fc <= fb, `DCMA fails ${fb} -> ${fc}`);
  return { ok: checks.every(c => c.ok), checks };
}

const metricOf = (project: any, res: any, metric: string, scoreCfg: Record<string, any>): number => (metric === 'makespan' ? res.makespanWd : priceSchedule(project, res, scoreCfg).total);

/**
 * opts: { project, engine, config, scoreConfig (defaults to config), metric: 'cost'|'makespan', totalMs, experimentMs, wallClock, experimentEvals, seed,
 *         levers: [{ id, kind:'config', key, values } | { id, kind:'project', values, apply(project, value) -> project }], runner?, now? }
 */
export async function runResearch(o: ResearchOptions): Promise<any> {
  const engine = o.engine || 'sequence_annealer', eng = (ENGINES as Record<string, any>)[engine]; if (!eng) throw new Error('unknown engine ' + engine);
  const metric = o.metric || 'cost', scoreCfg = o.scoreConfig || o.config || {}, evals = o.experimentEvals || 60, n = o.experiments ?? planExperiments(o.totalMs || 0, o.experimentMs || 0);
  const rnd = E.mulberry32(o.seed ?? 1), levers: ResearchLever[] = o.levers && o.levers.length ? o.levers : [{ id: 'seed', kind: 'config', key: 'seed', values: [1, 2, 3, 5, 8, 13, 21, 34] }, { id: 'start rule', kind: 'config', key: 'startRule', values: [...RULES] }];
  const runner = o.runner || ((cfg: Record<string, any>, proj: any) => eng.run(proj, cfg, { deadline: o.wallClock ? Date.now() + (o.experimentMs || 0) : null }));
  const baseProject = o.project;
  const cfgOf = (cfg: Record<string, any>, proj: any): Record<string, any> => { const c: Record<string, any> = { ...cfg, maxEvals: evals }; if (c.startRule) c.startOrder = E.makeOrder(proj, c.startRule, c.seed ?? 12); delete c.startRule; return c; };
  const first = await runner(cfgOf(o.config || {}, baseProject), baseProject);
  const baselineScore = metricOf(baseProject, E.airl(baseProject, first.order), metric, scoreCfg);
  let best = { score: baselineScore, config: { ...(o.config || {}) }, project: baseProject, order: first.order as string[], result: first, edits: [] as Array<{ lever: string; value: any }> };
  const ledger: ResearchLedgerEntry[] = [{ n: 0, lever: 'baseline', change: null, score: baselineScore, kept: true, reason: 'baseline run', gate: null }];
  for (let i = 1; i <= n; i++) {
    const lv = levers[Math.floor(rnd() * levers.length)], value = lv.values[Math.floor(rnd() * lv.values.length)];
    let cfg: Record<string, any> = { ...best.config }, proj = best.project, from: any;
    if (lv.kind === 'config') { from = cfg[lv.key]; cfg[lv.key] = value; } else { from = lv.id; proj = lv.apply(best.project, value); }
    const entry: ResearchLedgerEntry = { n: i, lever: lv.id, change: { from: from ?? null, to: value }, score: null, kept: false, reason: '', gate: null };
    try {
      const r = await runner(cfgOf(cfg, proj), proj), res = E.airl(proj, r.order);
      entry.score = metricOf(proj, res, metric, scoreCfg);
      const gate = hardChecks(baseProject, proj, r.order); entry.gate = gate;
      if (!gate.ok) entry.reason = 'rejected by hard check: ' + gate.checks.filter(c => !c.ok).map(c => c.id + ' (' + c.detail + ')').join(', ');
      else if (entry.score < best.score - 1e-9) { entry.kept = true; entry.reason = `improved ${best.score} -> ${entry.score}`; best = { score: entry.score, config: cfg, project: proj, order: r.order, result: r, edits: lv.kind === 'project' ? [...best.edits, { lever: lv.id, value }] : best.edits }; }
      else entry.reason = 'not better than ' + best.score;
    } catch (e: unknown) { entry.reason = 'experiment failed: ' + String((e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message) || e); }
    ledger.push(entry);
  }
  const kept = ledger.filter(l => l.kept && l.n > 0), rejected = ledger.filter(l => l.gate && !l.gate.ok);
  const report = [
    `${n} experiments of ${o.experimentMs ? Math.round(o.experimentMs / 1000) + ' s' : evals + ' candidates'} each; metric ${metric}, baseline ${baselineScore}, best ${best.score} (${baselineScore ? Math.round(1000 * (baselineScore - best.score) / baselineScore) / 10 : 0} % better).`,
    kept.length ? 'What worked: ' + kept.map(k => `#${k.n} ${k.lever} ${k.change?.from} -> ${k.change?.to}`).join('; ') + '.' : 'Nothing beat the baseline; keep the current plan.',
    rejected.length ? `${rejected.length} candidate(s) were better or equal on the metric but failed a hard check and were discarded.` : 'No candidate failed a hard check.',
    'The best experiment is a proposal. Nothing was applied to the live schedule.',
  ];
  return { ledger, baselineScore, bestScore: best.score, planned: n, report, proposal: { status: 'pending', applied: false, label: 'Overnight research best (' + metric + ')', order: best.order.slice(), config: best.config, projectEdits: best.edits, changeSet: best.result.changeSet, breakdown: best.result.breakdown } };
}
