// RS-FLD.2 the Risk analysis fields of Spider's Select fields (help idh_taboper "Group of fields Risk analysis", idh_risksanal): [Target], [Probability
// 3 Scenarios], [Critical] and [Buffer] from the three versions (analysis/risk/threeScenarios.js, settings of the F43 window), [Probability Monte
// Carlo] from the run on screen (ctx.risk). Blank until there are scenarios / a run, as in Spider before the analysis.
//
// Monte Carlo: the probability is the share of iterations whose value is on or below the target (proven on the owner's export: the project rows
// of Spider's success-probability trend equal that share of its own 10,000 iterations on finish, duration, cost and cost centre, 4 of 4).
// ASSUMED: the run keeps per-iteration finishes of the tracked activities only, so duration, cost and resource-hours read the distribution the
// run draws the activity's duration from (mcSetup inputsOf; cost and resource-hours scale with the duration, risk events are not in it).
// NPV / IRR [Probability Monte Carlo]: the activity's own cash flow (financeCommands.activityFinance over activityCashFlows, the maths of NPV / IRR [Target]) on the start / finish of
// every iteration (the run keeps them for the tracked activities, like Spider keeps the results of the activities selected for Monte Carlo); P = share >= [Target].
// ASSUMED: higher is better (as for [Probability 3 Scenarios]); an iteration without an IRR (no sign change) misses the target.
// RS-FLD.10: riskInput gathers the JSON-only facts (threeScenarioFacts, the run's finishes of the tracked activity, the Monte Carlo input, the per-iteration
// NPV / IRR); riskRows holds the rules and is the reference: engine-rs solvarium-fields risk.rs is the same rules, engineApi.fieldsRisk runs one or the other
// over a block of activities, every cell reads that batch.
import { threeScenarioFacts, scenarioRow } from '../../../analysis/risk/threeScenarios.ts';
import { probBy } from '../../../analysis/risk/sensitivity.ts';
import { inverse } from '../../../analysis/risk/sample.ts';
import { MODELS } from '../riskCurves.ts';
import { inputsOf } from '../mcInputs.ts';
import { actCost } from '../riskScenarios.ts';
import { activityCashFlows, activityFinance } from '../financeCommands.ts';
import { isoOfDay } from '../../../util/dates.ts';
import { engineApi } from '../../../engine/engineApi.js';

export interface RiskMcInput {
  k: number;
  finish: number[] | null;
  spec: any;
  cost: number;
  req: number[];
}

export interface RiskActInput {
  id: string;
  dur: number;
  targetFin?: number | null;
  hpd: number;
  mc?: RiskMcInput;
  flows?: Array<{ npv: number | null; irr: number | null } | null>;
}

export interface RiskBatchInput {
  day0: number;
  scen: any;
  acts: RiskActInput[];
}

const cache = new WeakMap<object, any>(), flows = new WeakMap<object, { project: any; by: Map<string, any> }>();
const settingKey = (project: Record<string, any>, ctx: Record<string, any>): string => { const x = (project.ext && project.ext.F43) || {}; return JSON.stringify([x.prob, x.probs, x.model, ctx.day0]); };
const factsOf = (project: Record<string, any>, ctx: Record<string, any>) => {
  const x = (project.ext && project.ext.F43) || {}, key = settingKey(project, ctx);
  const hit = cache.get(project); if (hit && hit.key === key) return hit.facts;
  const targetFin = Object.fromEntries(project.activities.filter((a: any) => a.targetFin != null).map((a: any) => [a.id, a.targetFin]));
  let facts: any = null;
  try { facts = threeScenarioFacts(project as any, { prob: x.prob == null ? undefined : x.prob, probs: x.probs || {}, model: x.model || 'spider', targetFin, startIso: isoOfDay(ctx.day0 || 0, 0) }); } catch { facts = null; }
  cache.set(project, { key, facts }); return facts;
};
/** P(X <= x) of a Monte Carlo input { o, ml, p, dist }: the u at which sample.js inverse() reaches x (bisection, inverse is monotone in u). */
export function inputCdf(spec: any, x: number): number {
  if (x < inverse(spec, 0)) return 0;
  if (x >= inverse(spec, 1)) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (inverse(spec, m) <= x) lo = m; else hi = m; }
  return lo;
}

/** the field keys of a row, in order */
export const RISK_KEYS = ['durContrD', 'durContr', 'durProbD', 'durProb', 'durCritD', 'durCrit', 'critStart', 'critFin', 'rReserv', 'rReservFin', 'contFin', 'probTerm3', 'costContr', 'costProb',
  'rCostPlan', 'rCostDiff', 'wlContr', 'wlProb', 'wlCrit', 'npvContr', 'npvProb', 'npvCrit', 'irrContr', 'irrProb', 'irrCrit', 'probTermMc', 'durProbDMc', 'durProbMc', 'costProbMc', 'wlProbMc', 'npvProbMc', 'irrProbMc'] as const;

// per iteration { npv, irr } of tracked activity k, one analysis per distinct (start, finish) of the run: the cash flows in JS, the analysis Rust or JS (engineApi.fieldsFinance)
const finRows = (fin: any) => [...activityFinance(fin).values()];
function mcFlow(project: Record<string, any>, ctx: Record<string, any>, a: Record<string, any>, k: number) {
  const r = ctx.risk; if (k < 0 || !r.start) return null;
  let m = flows.get(r); if (!m || m.project !== project) flows.set(r, m = { project, by: new Map() }); if (m.by.has(a.id)) return m.by.get(a.id);
  const S = r.start[k], Fn = r.finish[k], by = new Map<string, any>(), startIso = isoOfDay(ctx.day0 || 0, 0), at = (s: number, f: number) => { const key = s + ',' + f;
    if (!by.has(key)) { let v: any = null; try { const fin = activityCashFlows(project, { S: { [a.id]: s }, F: { [a.id]: f } }, startIso), idx = fin.acts.findIndex(([id]: any) => id === a.id); if (idx >= 0) v = engineApi.fieldsFinance(fin, finRows)[idx]; } catch { v = null; } by.set(key, v); } return by.get(key); };
  const out = Array.from(S as ArrayLike<number>, (s, j) => at(s, Fn[j])); m.by.set(a.id, out); return out;
}

/** the facts of activities `acts`; withFlows adds the per-iteration NPV / IRR of the tracked ones (NPV / IRR [Probability Monte Carlo]) */
export function riskInput(project: Record<string, any>, ctx: Record<string, any>, acts: Record<string, any>[], withFlows = false): RiskBatchInput {
  const F = factsOf(project, ctx), r = ctx.risk;
  let ins: any = null; if (r) { ins = cache.get(r); if (!ins) cache.set(r, ins = inputsOf(project as any).inputs); }
  // an unknown curve model throws in riskCurves.js for the whole project (no rows at all): every activity's facts go along then
  const ids = new Set(acts.map(a => a.id)), scen = F && { ...F, acts: MODELS.includes(F.model) ? F.acts.filter((x: any) => ids.has(x.id)) : F.acts };
  return {
    day0: ctx.day0, scen,
    acts: acts.map(a => {
      const o: RiskActInput = { id: a.id, dur: a.dur, targetFin: a.targetFin, hpd: ((project.calendars[a.cal || project.defaultCal] || {}).hoursPerDay) || 8 };
      if (r) {
        const k: number = r.tracked ? r.tracked.indexOf(a.id) : -1;
        o.mc = { k, finish: k >= 0 ? Array.from(r.finish[k]) : null, spec: ins[a.id] || null, cost: actCost(project, a), req: Object.values(a.req || {}) as number[] };
        if (withFlows) o.flows = (mcFlow(project, ctx, a, k) || []).map((v: any) => (v ? { npv: v.npv, irr: v.irr } : null));
      }
      return o;
    }),
  };
}

/** one row of RISK_KEYS values per activity of the input (npvProbMc / irrProbMc need the flows) */
export function riskRows(inp: RiskBatchInput): Array<Array<string | number | null>> {
  let map: Map<string, any> | null = null;
  if (inp.scen) {
    try { map = new Map(inp.scen.acts.map((x: any) => [x.id, scenarioRow(inp.scen, x)])); } catch { map = null; }
  }
  const iso = (d: number | null | undefined): string => (d == null ? '' : isoOfDay(inp.day0 || 0, d));
  const fin = (v: number | null | undefined): number | null => (v == null || !Number.isFinite(v) ? null : v);
  const units = (req: number[]): number => req.reduce((s, x) => s + (+x || 0), 0);
  return inp.acts.map(x => {
    const r = map ? map.get(x.id) || null : null, hpd = x.hpd, mc = x.mc || null;
    const last = (d: number | null | undefined): number | null => (d == null ? null : x.dur > 0 ? d - 1 : d); // stored exclusive, shown as the last working day like Fin
    const n = (pick: (row: any) => any): number | null => (r ? fin(pick(r)) : null), d = (pick: (row: any) => any, end?: boolean): string => { const v = r ? pick(r) : null; return v == null ? '' : iso(end ? last(v) : v); };
    // Monte Carlo: probability (percent) that the activity's sampled duration x `scale` stays on or below `target`
    const mcDur = (target: number | null | undefined, scale: () => number): number | null => { if (!mc || target == null) return null; const s = mc.spec, k = scale();
      if (!(k > 0)) return target >= 0 ? 100 : 0;
      return 100 * (s ? inputCdf(s, target / k) : (x.dur || 0) <= target / k + 1e-9 ? 1 : 0); };
    const mcHigh = (t: number | null | undefined, k: 'npv' | 'irr'): number | null => { const xs = t == null ? null : x.flows; if (!xs || !xs.length || t == null) return null;
      return 100 * xs.filter(v => v && v[k] != null && v[k]! >= t - 1e-9).length / xs.length; };
    const target = r ? r.finish.targetDay : x.targetFin;
    return [
      n(row => row.dur.target), n(row => row.dur.target * hpd), n(row => row.dur.prob), n(row => row.dur.prob), n(row => row.crit && row.crit.dur), n(row => row.crit && row.crit.dur * hpd),
      d(row => row.crit && row.crit.startDay), d(row => row.crit && row.crit.finishDay, true), n(row => row.buffer && row.buffer.startH), n(row => row.buffer && row.buffer.finishH),
      target == null ? '' : iso(last(target)), n(row => row.finish.prob), n(row => row.cost.target), n(row => row.cost.prob), n(row => row.crit && row.crit.cost), n(row => row.buffer && row.buffer.cost),
      n(row => row.wh.target), n(row => row.wh.prob), n(row => row.crit && row.crit.wh),
      ...['npv', 'irr'].flatMap(k => [n(row => row[k] && row[k].target), n(row => row[k] && row[k].prob), n(row => row[k] && row[k].crit)]),
      // [Probability Monte Carlo]: the target is the [Target] value of the same row (the user's target finish, else the three-scenario target)
      fin(mc && mc.k >= 0 && mc.finish && target != null ? 100 * (probBy({ finish: [mc.finish as any] } as any, 0, target - 1) as number) : null),
      fin(mcDur(r && r.dur.target, () => 1)), fin(mcDur(r && r.dur.target * hpd, () => hpd)),
      fin(mcDur(r && r.cost.target, () => (x.dur > 0 && mc ? mc.cost / x.dur : 0))), fin(mcDur(r && r.wh.target, () => (mc ? units(mc.req) * hpd : 0))),
      fin(mcHigh(r && r.npv && r.npv.target, 'npv')), fin(mcHigh(r && r.irr && r.irr.target, 'irr')),
    ];
  });
}

// rows in blocks of activities, each block one engineApi call (as attrs.js); NPV / IRR [Probability Monte Carlo] per activity with its flows, when first read
const BLOCK = 64, batch = new WeakMap<object, { key: string; risk: any; rows: WeakMap<object, any>; flows: WeakMap<object, any> }>(); // per project: activity -> its row for one F43 setting, day 0 and run
function slot(project: Record<string, any>, ctx: Record<string, any>) {
  const key = settingKey(project, ctx);
  let hit = batch.get(project);
  if (!hit || hit.key !== key || hit.risk !== ctx.risk) batch.set(project, hit = { key, risk: ctx.risk, rows: new WeakMap(), flows: new WeakMap() });
  return hit;
}
function rowOf(project: Record<string, any>, ctx: Record<string, any>, a: Record<string, any>) {
  const hit = slot(project, ctx); let r = hit.rows.get(a); if (r) return r;
  // nothing to analyse (no scenarios, no run: only Finish [Target] of the user's target): the activity on its own
  if (!ctx.risk && !factsOf(project, ctx)) { hit.rows.set(a, r = riskRows(riskInput(project, ctx, [a]))[0]); return r; }
  const acts = project.activities || [], i = acts.indexOf(a);
  if (i < 0) return riskRows(riskInput(project, ctx, [a]))[0]; // an activity outside the project: on its own
  const from = i - (i % BLOCK), block = acts.slice(from, from + BLOCK), rows = engineApi.fieldsRisk(riskInput(project, ctx, block), riskRows);
  block.forEach((y: any, k: number) => hit.rows.set(y, rows[k]));
  return rows[i - from];
}
function flowRowOf(project: Record<string, any>, ctx: Record<string, any>, a: Record<string, any>) {
  const hit = slot(project, ctx); let r = hit.flows.get(a);
  if (!r) hit.flows.set(a, r = engineApi.fieldsRisk(riskInput(project, ctx, [a], true), riskRows)[0]);
  return r;
}

export function fields(project: Record<string, any>, ctx: Record<string, any>, F: (...args: any[]) => any): any[] {
  const at = RISK_KEYS.reduce<Record<string, number>>((o, k, i) => ((o[k] = i), o), {});
  const val = (a: Record<string, any>, k: string) => (k === 'npvProbMc' || k === 'irrProbMc' ? flowRowOf : rowOf)(project, ctx, a)[at[k]];
  const n = (key: string, name: string, alt: string, type: string) => F('risk.' + key, name, alt, 'risk', type, { w: 84, get: (a: any) => val(a, key) });
  const d = (key: string, name: string, alt: string) => F('risk.' + key, name, alt, 'risk', 'isodate', { w: 96, get: (a: any) => val(a, key) });
  const mc = (key: string, name: string, alt: string) => F('risk.' + key, name, alt, 'risk', 'number', { w: 80, mc: true, get: (a: any) => val(a, key) });
  return [
    n('durContrD', 'Duration, Days [Target]', 'DurContrD', 'number'), n('durContr', 'Duration, Hours [Target]', 'DurContr', 'number'),
    n('durProbD', 'Duration, Days [Probability 3 Scenarios]', 'DurProbD', 'number'), n('durProb', 'Duration, Hours [Probability 3 Scenarios]', 'DurProb', 'number'),
    n('durCritD', 'Duration, Days [Critical]', 'DurCritD', 'number'), n('durCrit', 'Duration, Hours [Critical]', 'DurCrit', 'number'),
    d('critStart', 'Start [Critical]', 'f_CritStart3S'), d('critFin', 'Finish [Critical]', 'f_CritFin3S'),
    n('rReserv', 'Start [Buffer]', 'rReserv', 'number'), n('rReservFin', 'Finish [Buffer]', 'rReservFin', 'number'),
    d('contFin', 'Finish [Target]', 'ContFin'), n('probTerm3', 'Finish [Probability 3 Scenarios]', 'f_ProbTerm3S', 'number'),
    n('costContr', 'Total cost [Target]', 'CostContr', 'money'), n('costProb', 'Total cost [Probability 3 Scenarios]', 'CostProb', 'number'),
    n('rCostPlan', 'Total cost [Critical]', 'rCostPlan', 'money'), n('rCostDiff', 'Total cost [Buffer]', 'rCostDiff', 'money'),
    n('wlContr', 'Resource-hours [Target]', 'WorkLoadContr', 'number'), n('wlProb', 'Resource-hours [Probability 3 Scenarios]', 'WorkLoadProb', 'number'),
    n('wlCrit', 'Resource-hours [Critical]', 'WorkLoadCrit', 'number'),
    ...[['npv', 'NPV', 'NPV'], ['irr', 'IRR', 'IRR']].flatMap(([k, nm, c]) => [
      n(k + 'Contr', nm + ' [Target]', c + '_Contr', k === 'npv' ? 'money' : 'number'), n(k + 'Prob', nm + ' [Probability 3 Scenarios]', c + '_Prob', 'number'),
      n(k + 'Crit', nm + ' [Critical]', c + '_Crit', k === 'npv' ? 'money' : 'number')]),
    mc('probTermMc', 'Finish [Probability Monte Carlo]', 'ProbTerm_MCPRB'),
    mc('durProbDMc', 'Duration, Days [Probability Monte Carlo]', 'DurProbD_MCPRB'),
    mc('durProbMc', 'Duration, Hours [Probability Monte Carlo]', 'DurProb_MCPRB'),
    mc('costProbMc', 'Total cost [Probability Monte Carlo]', 'CostProb_MCPRB'),
    mc('wlProbMc', 'Resource-hours [Probability Monte Carlo]', 'WorkLoadProb_MCPRB'),
    mc('npvProbMc', 'NPV [Probability Monte Carlo]', 'NPV_Prob_MCPRB'),
    mc('irrProbMc', 'IRR [Probability Monte Carlo]', 'IRR_Prob_MCPRB'),
  ];
}
