// T-04-08 mc_what_if: "What if there is weather risk and can be down time around 10% for the overall schedule" is a RISK question: one stretched
// finish date (the deterministic weather_downtime what-if) hides the spread. This module turns the percentage into a duration uncertainty and runs the
// existing Monte Carlo (analysis/risk/mc.js, solver label SolvaRisk) on a COPY of the open project; it never edits the live schedule, so there is no
// proposal and no Accept. Pure (no React, no app): chatWire.chatMcWhatIf builds the reply, state/agentChat.js only wires the "Show criticality" chip.
//
//   mcInputs(project, intent)            { ok, inputs, ids, label } | { ok:false, why }   O / ML / P of every affected activity
//   mcWhatIf(project, intent, opts)      the run in this process (below BIG activities)    -> mcFacts shape | { ok:false, why }
//   mcWhatIfAsync(project, intent, opts) the same off the page (mcPool workers; from BIG activities, NFR-003) -> Promise of the same
//   mcFacts(res, startDate)              the numbers a reply prints: baseline, P50 / P80 / P90, deltas, chance of the baseline date
//
// Shape of the uncertainty, per affected duration D and pct p (a fraction): the extra time is triangular (default) with min 0, most likely p,
// max 2p, so O = D, ML = D x (1 + p), P = D x (1 + 2p) (the mean extra time is p). 'pert' keeps the three points, 'uni' is flat between O and P.
import { simulate } from '../../analysis/risk/mc.js';
import { startSimulation } from '../../analysis/risk/mcPool.ts';
import { mostLikely } from '../../analysis/risk/uncertainty.ts';
import { percentiles, wdAt, probBy } from '../../analysis/risk/sensitivity.ts';
import { resolveTargets } from '../../agent/agent.js';

export const MC_SEED = 42, MC_ITERATIONS = 2000, MC_ITERATIONS_BIG = 500;

export interface McActivity {
  id: string;
  status?: string;
  kind?: string;
  dur?: number;
  preds?: Array<Record<string, unknown>>;
  req?: Record<string, number>;
  [key: string]: unknown;
}

export interface McProject {
  name?: string;
  activities: McActivity[];
  resources?: Array<{ id: string; name?: string; [key: string]: unknown }>;
  calendars?: unknown;
  defaultCal?: unknown;
  horizon?: unknown;
  dataDate?: unknown;
  dayCost?: unknown;
  [key: string]: unknown;
}

export interface McIntent {
  pct?: number | string;
  shape?: string;
  scope?: string;
}

export interface McDurationInput {
  o: number;
  ml: number;
  p: number;
  dist: string;
  basis: 'mc_what_if';
}

export type McInputsResult =
  | { ok: true; inputs: Record<string, McDurationInput>; ids: string[]; label: string; live: number }
  | { ok: false; why: 'empty' | 'pct' | 'scope'; label?: string };

export interface McFactPoint {
  t: number;
  date: string;
  dDays: number;
  dWd: number;
}

export interface McFactsResult {
  baseline: McFactPoint;
  p50: McFactPoint;
  p80: McFactPoint;
  p90: McFactPoint;
  pBaseline: number | null;
  iterations: number;
  seed: number;
  tracked: string;
  trackedId: string;
  engine: string;
  fingerprint: unknown;
}

export interface McWhatIfOptions {
  iterations?: number;
  seed?: number;
  startDate?: string;
  simulate?: typeof simulate;
  spawn?: unknown;
  workers?: number;
}

const live = (a: McActivity): boolean => a.status !== 'Complete' && a.kind !== 'LOE' && mostLikely(a as never) > 0;
const r1 = (x: number): number => Math.round(x * 10) / 10;

/** the activities the intent's scope names: 'overall' = every live activity, 'res:<id>' = those that demand the resource, else a WBS / activity label of the schedule */
export function scopeOf(project: McProject, scope?: string): { ids: string[]; label: string } {
  const all = project.activities.filter(live);
  if (!scope || scope === 'overall') return { ids: all.map(a => a.id), label: 'overall' };
  if (String(scope).startsWith('res:')) {
    const id = scope.slice(4), r = (project.resources || []).find(x => x.id === id);
    return { ids: all.filter(a => (a.req || {})[id] > 0).map(a => a.id), label: r ? r.name + ' (' + r.id + ')' : id };
  }
  const t = resolveTargets(project, scope) as { ids: string[]; label: string } | null;
  const set = new Set(t ? t.ids : []);
  return { ids: all.filter(a => set.has(a.id)).map(a => a.id), label: t ? t.label : scope };
}

export function mcInputs(project: McProject | null | undefined, intent: McIntent): McInputsResult {
  const f = (+(intent.pct ?? 0) || 0) / 100, shape = intent.shape || 'tri';
  if (!project || !project.activities || !project.activities.length) return { ok: false, why: 'empty' };
  if (!(f > 0)) return { ok: false, why: 'pct' };
  const sc = scopeOf(project, intent.scope), inputs: Record<string, McDurationInput> = {};
  for (const a of project.activities) {
    if (!sc.ids.includes(a.id)) continue;
    const ml = mostLikely(a as never);
    inputs[a.id] = { o: ml, ml: r1(ml * (1 + f)), p: r1(ml * (1 + 2 * f)), dist: shape === 'uni' ? 'uni' : shape, basis: 'mc_what_if' };
  }
  if (!sc.ids.length) return { ok: false, why: 'scope', label: sc.label };
  return { ok: true, inputs, ids: sc.ids, label: sc.label, live: project.activities.filter(live).length };
}

const copyOf = (p: McProject): McProject => ({ ...p, activities: p.activities.map(a => ({ ...a, preds: (a.preds || []).map(l => ({ ...l })), req: { ...(a.req || {}) } })), resources: (p.resources || []).map(r => ({ ...r })) });
const cfgOf = (inputs: Record<string, McDurationInput>) => ({ inputs, events: [], groups: [], branches: [], weather: null, cost: null, mode: 'pre' });
const optsOf = (n: number, o: McWhatIfOptions) => ({ iterations: o.iterations || (n >= 2000 ? MC_ITERATIONS_BIG : MC_ITERATIONS), seed: o.seed ?? MC_SEED, hours: false, rc: false, startDate: o.startDate });
const dayIso = (startDate: string | undefined, t: number): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDate || '2024-07-15')!;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + Math.max(0, t)));
  return d.toISOString().slice(0, 10);
};
const dmy = (iso: string): string => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);

/** the numbers of a finished run: baseline = the deterministic finish of the tracked (terminal) activity, P50 / P80 / P90 on the same activity */
export function mcFacts(res: Record<string, unknown>, startDate?: string): McFactsResult {
  const r = res as { det: { EF: Record<string, number> }; tracked: string[]; iterations: number; seed: number; names?: Record<string, string>; engine: string; fingerprint?: unknown };
  const k = 0, P = percentiles(res as never, k), det = r.det.EF[r.tracked[k]];
  const row = (t: number): McFactPoint => ({ t, date: dmy(dayIso(startDate, t - 1)), dDays: t - det, dWd: wdAt(res as never, t) - wdAt(res as never, det) });
  return {
    baseline: row(det), p50: row(P[50]), p80: row(P[80]), p90: row(P[90]), pBaseline: probBy(res as never, k, det - 1), iterations: r.iterations, seed: r.seed,
    tracked: r.names ? (r.names[r.tracked[k]] || r.tracked[k]) : r.tracked[k], trackedId: r.tracked[k], engine: r.engine, fingerprint: r.fingerprint || null,
  };
}

const fail = (res: { error?: string } | null | undefined): { ok: false; why: 'run'; error: string } => ({ ok: false, why: 'run', error: (res && res.error) || 'no result' });
const wrap = (res: Record<string, unknown> | null | undefined, inp: Extract<McInputsResult, { ok: true }>, startDate: string, o: Record<string, unknown>) =>
  (res && res.ok ? { ok: true as const, res, facts: mcFacts(res, startDate), ...o, affected: inp.ids.length, of: inp.live, label: inp.label } : fail(res as { error?: string } | null | undefined));

export function mcWhatIf(project: McProject, intent: McIntent, opts: McWhatIfOptions = {}): Record<string, unknown> {
  const inp = mcInputs(project, intent); if (!inp.ok) return inp;
  const run = opts.simulate || simulate, startDate = opts.startDate || '2024-07-15';
  const res = run(copyOf(project), cfgOf(inp.inputs), optsOf(project.activities.length, { ...opts, startDate })) as Record<string, unknown>;
  return wrap(res, inp, startDate, {});
}
/** NFR-003: from BIG activities the run goes to the pool of Web Workers (page stays free); opts.spawn / opts.workers are the pool's test hooks */
export function mcWhatIfAsync(project: McProject, intent: McIntent, opts: McWhatIfOptions = {}): Promise<Record<string, unknown>> {
  const inp = mcInputs(project, intent); if (!inp.ok) return Promise.resolve(inp);
  const startDate = opts.startDate || '2024-07-15', p = copyOf(project);
  const payload = { project: { name: p.name, activities: p.activities, calendars: p.calendars, defaultCal: p.defaultCal, horizon: p.horizon, dataDate: p.dataDate, resources: p.resources || [], dayCost: p.dayCost }, cfg: cfgOf(inp.inputs), opts: optsOf(p.activities.length, { ...opts, startDate }) };
  return new Promise((resolve) => startSimulation(payload as never, { onDone: (res: unknown) => resolve(wrap(res as Record<string, unknown>, inp, startDate, {})), onError: (e: unknown) => resolve({ ok: false, why: 'run', error: String(e) }) }, { spawn: opts.spawn as never, workers: opts.workers }));
}
