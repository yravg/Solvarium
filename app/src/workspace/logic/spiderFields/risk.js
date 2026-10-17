// RS-FLD.2 the Risk analysis fields of Spider's Select fields (help idh_taboper "Group of fields Risk analysis", idh_risksanal): [Target], [Probability
// 3 Scenarios], [Critical] and [Buffer] from the three versions (analysis/risk/threeScenarios.js, settings of the F43 window), [Probability Monte
// Carlo] from the run on screen (ctx.risk). Blank until there are scenarios / a run, as in Spider before the analysis.
//
// Monte Carlo: the probability is the share of iterations whose value is on or below the target (proven on the owner's export: the project rows
// of Spider's success-probability trend equal that share of its own 10,000 iterations on finish, duration, cost and cost centre, 4 of 4).
// ASSUMED: the run keeps per-iteration finishes of the tracked activities only, so duration, cost and resource-hours read the distribution the
// run draws the activity's duration from (mcSetup inputsOf; cost and resource-hours scale with the duration, risk events are not in it).
// NPV / IRR [Probability Monte Carlo]: the activity's own cash flow (financeCommands.analyseActivities, the maths of NPV / IRR [Target]) on the start / finish of
// every iteration (the run keeps them for the tracked activities, like Spider keeps the results of the activities selected for Monte Carlo); P = share >= [Target].
// ASSUMED: higher is better (as for [Probability 3 Scenarios]); an iteration without an IRR (no sign change) misses the target.
import { threeScenarios } from '../../../analysis/risk/threeScenarios.js';
import { probBy } from '../../../analysis/risk/sensitivity.js';
import { inverse } from '../../../analysis/risk/sample.js';
import { inputsOf } from '../mcSetup.js';
import { actCost } from '../riskScenarios.js';
import { analyseActivities } from '../financeCommands.js';
import { isoOfDay } from '../../../util/dates.js';

const cache = new WeakMap(), flows = new WeakMap();
const resultOf = (project, ctx) => {
  const x = (project.ext && project.ext.F43) || {}, key = JSON.stringify([x.prob, x.probs, x.model, ctx.day0]);
  const hit = cache.get(project); if (hit && hit.key === key) return hit.map;
  const targetFin = Object.fromEntries(project.activities.filter(a => a.targetFin != null).map(a => [a.id, a.targetFin]));
  let map = null;
  try { map = threeScenarios(project, { prob: x.prob == null ? undefined : x.prob, probs: x.probs || {}, model: x.model || 'spider', targetFin, startIso: isoOfDay(ctx.day0 || 0, 0) }); } catch { map = null; }
  cache.set(project, { key, map }); return map;
};
/** P(X <= x) of a Monte Carlo input { o, ml, p, dist }: the u at which sample.js inverse() reaches x (bisection, inverse is monotone in u). */
export function inputCdf(spec, x) {
  if (x < inverse(spec, 0)) return 0;
  if (x >= inverse(spec, 1)) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (inverse(spec, m) <= x) lo = m; else hi = m; }
  return lo;
}

export function fields(project, ctx, F) {
  const iso = (d) => (d == null ? '' : isoOfDay(ctx.day0 || 0, d));
  const row = (a) => { const m = resultOf(project, ctx); return m ? m.get(a.id) || null : null; };
  const last = (a, d) => (d == null ? null : a.dur > 0 ? d - 1 : d); // stored exclusive, shown as the last working day like Fin
  const fin = (v) => (v == null || !Number.isFinite(v) ? null : v);
  const hpd = (a) => ((project.calendars[a.cal || project.defaultCal] || {}).hoursPerDay) || 8;
  const n = (key, name, alt, type, pick) => F('risk.' + key, name, alt, 'risk', type, { w: 84, get: (a) => { const r = row(a); return r ? fin(pick(r, a)) : null; } });
  const d = (key, name, alt, pick, end) => F('risk.' + key, name, alt, 'risk', 'isodate', { w: 96, get: (a) => { const r = row(a), v = r ? pick(r) : null; return v == null ? '' : iso(end ? last(a, v) : v); } });
  // Monte Carlo: probability (percent) that the activity's sampled duration x `scale` stays on or below `target`
  const mcIn = () => { const r = ctx.risk; if (!r) return null; let m = cache.get(r); if (!m) cache.set(r, m = inputsOf(project).inputs); return m; };
  const mcDur = (a, target, scale) => { const ins = mcIn(); if (!ins || target == null) return null; const s = ins[a.id], k = scale(a);
    if (!(k > 0)) return target >= 0 ? 100 : 0;
    return 100 * (s ? inputCdf(s, target / k) : (a.dur || 0) <= target / k + 1e-9 ? 1 : 0); };
  const mc = (key, name, alt, pick) => F('risk.' + key, name, alt, 'risk', 'number', { w: 80, mc: true, get: (a) => { const r = row(a); return fin(pick(r, a)); } });
  const units = (a) => Object.values(a.req || {}).reduce((s, x) => s + (+x || 0), 0);
  const tracked = (a) => (ctx.risk && ctx.risk.tracked ? ctx.risk.tracked.indexOf(a.id) : -1);
  // per iteration { npv, irr } of a tracked activity, one analysis per distinct (start, finish) of the run
  const mcFlow = (a) => { const k = tracked(a), r = ctx.risk; if (k < 0 || !r.start) return null;
    let m = flows.get(r); if (!m || m.project !== project) flows.set(r, m = { project, by: new Map() }); if (m.by.has(a.id)) return m.by.get(a.id);
    const S = r.start[k], Fn = r.finish[k], by = new Map(), startIso = isoOfDay(ctx.day0 || 0, 0), at = (s, f) => { const key = s + ',' + f;
      if (!by.has(key)) { let v = null; try { v = analyseActivities(project, { S: { [a.id]: s }, F: { [a.id]: f } }, startIso).get(a.id) || null; } catch { v = null; } by.set(key, v); } return by.get(key); };
    const out = Array.from(S, (s, j) => at(s, Fn[j])); m.by.set(a.id, out); return out; };
  const mcHigh = (a, t, k) => { const xs = t == null ? null : mcFlow(a); if (!xs || !xs.length) return null;
    return 100 * xs.filter(v => v && v[k] != null && v[k] >= t - 1e-9).length / xs.length; };
  return [
    n('durContrD', 'Duration, Days [Target]', 'DurContrD', 'number', r => r.dur.target), n('durContr', 'Duration, Hours [Target]', 'DurContr', 'number', (r, a) => r.dur.target * hpd(a)),
    n('durProbD', 'Duration, Days [Probability 3 Scenarios]', 'DurProbD', 'number', r => r.dur.prob), n('durProb', 'Duration, Hours [Probability 3 Scenarios]', 'DurProb', 'number', r => r.dur.prob),
    n('durCritD', 'Duration, Days [Critical]', 'DurCritD', 'number', r => r.crit && r.crit.dur), n('durCrit', 'Duration, Hours [Critical]', 'DurCrit', 'number', (r, a) => r.crit && r.crit.dur * hpd(a)),
    d('critStart', 'Start [Critical]', 'f_CritStart3S', r => r.crit && r.crit.startDay), d('critFin', 'Finish [Critical]', 'f_CritFin3S', r => r.crit && r.crit.finishDay, true),
    n('rReserv', 'Start [Buffer]', 'rReserv', 'number', r => r.buffer && r.buffer.startH), n('rReservFin', 'Finish [Buffer]', 'rReservFin', 'number', r => r.buffer && r.buffer.finishH),
    F('risk.contFin', 'Finish [Target]', 'ContFin', 'risk', 'isodate', { w: 96, get: (a) => { const r = row(a), v = r ? r.finish.targetDay : a.targetFin; return v == null ? '' : iso(last(a, v)); } }), n('probTerm3', 'Finish [Probability 3 Scenarios]', 'f_ProbTerm3S', 'number', r => r.finish.prob),
    n('costContr', 'Total cost [Target]', 'CostContr', 'money', r => r.cost.target), n('costProb', 'Total cost [Probability 3 Scenarios]', 'CostProb', 'number', r => r.cost.prob),
    n('rCostPlan', 'Total cost [Critical]', 'rCostPlan', 'money', r => r.crit && r.crit.cost), n('rCostDiff', 'Total cost [Buffer]', 'rCostDiff', 'money', r => r.buffer && r.buffer.cost),
    n('wlContr', 'Resource-hours [Target]', 'WorkLoadContr', 'number', r => r.wh.target), n('wlProb', 'Resource-hours [Probability 3 Scenarios]', 'WorkLoadProb', 'number', r => r.wh.prob),
    n('wlCrit', 'Resource-hours [Critical]', 'WorkLoadCrit', 'number', r => r.crit && r.crit.wh),
    ...[['npv', 'NPV', 'NPV'], ['irr', 'IRR', 'IRR']].flatMap(([k, nm, c]) => [
      n(k + 'Contr', nm + ' [Target]', c + '_Contr', k === 'npv' ? 'money' : 'number', r => r[k] && r[k].target), n(k + 'Prob', nm + ' [Probability 3 Scenarios]', c + '_Prob', 'number', r => r[k] && r[k].prob),
      n(k + 'Crit', nm + ' [Critical]', c + '_Crit', k === 'npv' ? 'money' : 'number', r => r[k] && r[k].crit)]),
    // [Probability Monte Carlo]: the target is the [Target] value of the same row (the user's target finish, else the three-scenario target)
    mc('probTermMc', 'Finish [Probability Monte Carlo]', 'ProbTerm_MCPRB', (r, a) => { const k = tracked(a), t = r ? r.finish.targetDay : a.targetFin; if (k < 0 || t == null) return null; return 100 * probBy(ctx.risk, k, t - 1); }),
    mc('durProbDMc', 'Duration, Days [Probability Monte Carlo]', 'DurProbD_MCPRB', (r, a) => mcDur(a, r && r.dur.target, () => 1)),
    mc('durProbMc', 'Duration, Hours [Probability Monte Carlo]', 'DurProb_MCPRB', (r, a) => mcDur(a, r && r.dur.target * hpd(a), hpd)),
    mc('costProbMc', 'Total cost [Probability Monte Carlo]', 'CostProb_MCPRB', (r, a) => mcDur(a, r && r.cost.target, x => (x.dur > 0 ? actCost(project, x) / x.dur : 0))),
    mc('wlProbMc', 'Resource-hours [Probability Monte Carlo]', 'WorkLoadProb_MCPRB', (r, a) => mcDur(a, r && r.wh.target, x => units(x) * hpd(x))),
    mc('npvProbMc', 'NPV [Probability Monte Carlo]', 'NPV_Prob_MCPRB', (r, a) => mcHigh(a, r && r.npv && r.npv.target, 'npv')),
    mc('irrProbMc', 'IRR [Probability Monte Carlo]', 'IRR_Prob_MCPRB', (r, a) => mcHigh(a, r && r.irr && r.irr.target, 'irr')),
  ];
}
