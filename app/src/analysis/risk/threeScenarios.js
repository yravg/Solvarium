// Spider's Three Scenarios method per activity (help: Risk analysis, Risk analysis settings, Activity Gantt columns): the optimistic / most likely /
// pessimistic versions (F60, riskScenarios.js) -> for every activity the target at the desired probability, the probability of meeting the target,
// the critical schedule (backward from the project target, durations of the most likely or the optimistic version) and the buffers
// (critical minus planned ASAP). Pure: the same engine CPM, the same curve (riskCurves.js) and the same critical schedule (riskTargets.js) the
// F43 / F63 windows show.
//
// Settled by the help: target = the value met with the desired probability; [Probability] = the probability of meeting the [Target] value;
// [Critical] = the value in the critical schedule; [Buffer] = critical minus planned (ASAP).
// ASSUMED: the curve between the three points (riskCurves.js 'spider' model). No export carries the three versions: the one with risk results (1km road,
// project Finish [Target] 02/08/20 16:00 -> 62.708 %) lacks its optimistic / pessimistic versions. To settle it the owner exports the three saved versions
// (JSON) plus the most likely one after Risk analysis -> Three scenarios -> Success probability calculation with the Finish / Total cost [Target] columns filled.
// ASSUMED: NPV and IRR are better when higher: their target is the value reached or beaten with the desired probability, [Probability] = P(value >= target).
// ASSUMED: the start / finish buffers are in hours (working days of the activity's calendar x its hours per day), like Spider's Reserv.
import * as E from '../../engine/engine.js';
import { cdf, quantile } from '../../workspace/logic/riskCurves.js';
import { scenOf, variantProject, actCost, WHICH } from '../../workspace/logic/riskScenarios.js';
import { criticalSchedule, clampProb, DEFAULT_PROB } from '../../workspace/logic/riskTargets.js';
import { analyseActivities } from '../../workspace/logic/financeCommands.js';

/** True when the optimistic or the pessimistic version differs from the plan (otherwise there is no risk analysis to show). */
export function hasScenarios(project) {
  const s = scenOf(project);
  return ['opt', 'pes'].some(w => { const v = s[w]; return Object.keys(v.durs).length || Object.keys(v.rates).length || Object.keys(v.vols).length || v.add.length || v.remove.length || v.dayCost != null; });
}
const hpdOf = (p, a) => ((p.calendars[a.cal || p.defaultCal] || {}).hoursPerDay) || 8;
const units = (a) => Object.values(a.req || {}).reduce((s, n) => s + (+n || 0), 0);
const npvOf = (p, S, F, startIso) => { try { return analyseActivities(p, { S, F }, startIso); } catch { return null; } };
const fin = (x) => (x == null || !Number.isFinite(x) ? null : x);
// a three-point value whose versions need not be ordered (NPV, IRR): o / p = the lowest / highest, ml = the most likely clamped into them
const sorted = (t) => { const lo = Math.min(t.o, t.p), hi = Math.max(t.o, t.p); return { o: lo, ml: Math.min(hi, Math.max(lo, t.ml)), p: hi }; };

/**
 * Map activity id -> { prob, dur, finish, cost, wh, npv, irr, crit, buffer } for the activities of the open plan, or null without scenarios.
 * dur / cost / wh (resource-hours): { tp, target, prob }; finish: { tp (working days of the default calendar), target (wd), targetDay (exclusive day
 * index), prob }; npv / irr: { tp, target, prob, crit }; crit: { startDay, finishDay (exclusive), dur, cost, wh }; buffer: { startH, finishH, cost }.
 * opts: prob (percent, default 75), probs ({ 'act:<id>': percent }, F43), model, durations ('exp' | 'opt': the critical schedule's version),
 * targetFin ({ id: exclusive day } entered by the user, wins over the computed finish target), startIso (for NPV / IRR).
 */
export function threeScenarios(project, { prob = DEFAULT_PROB, probs = {}, model = 'spider', durations = 'exp', targetFin = {}, startIso = '2024-07-15' } = {}) {
  if (!hasScenarios(project)) return null;
  const per = {};
  for (const w of WHICH) {
    const v = variantProject(project, w), res = E.solveCPM(v);
    if (!res.ok) return null;
    per[w] = { v, res, by: new Map(v.activities.map(a => [a.id, a])), npv: npvOf(v, res.ES, res.EF, startIso), cal: v.calendars[v.defaultCal] };
  }
  const cs = criticalSchedule(project, { prob, model, durations });
  const cw = durations === 'opt' ? 'opt' : 'exp', cv = per[cw], crow = cs.ok ? new Map(cs.rows.map(r => [r.id, r])) : new Map();
  const cnpv = cs.ok ? npvOf(cv.v, Object.fromEntries(cs.rows.map(r => [r.id, r.lsDay])), Object.fromEntries(cs.rows.map(r => [r.id, r.lateDay])), startIso) : null;
  const out = new Map(), ml = per.exp;
  for (const a of project.activities) {
    if (!WHICH.every(w => per[w].by.has(a.id))) continue;
    const q = clampProb(('act:' + a.id) in probs ? probs['act:' + a.id] : prob), hpd = hpdOf(project, a);
    const trip = (f) => ({ o: f('opt'), ml: f('exp'), p: f('pes') }), at = (w) => per[w].by.get(a.id);
    const low = (tp, given) => { const target = given != null ? given : quantile(model, tp, q / 100); return { tp, target, prob: cdf(model, tp, target) * 100 }; };
    const high = (raw, crit) => { if (Object.values(raw).some(x => fin(x) == null)) return null; const tp = sorted(raw), target = quantile(model, tp, 1 - q / 100);
      return { tp, target, prob: (1 - cdf(model, tp, target)) * 100, crit: fin(crit) }; };
    const finish = trip(w => per[w].cal.idxBefore[per[w].res.EF[a.id]]), given = targetFin[a.id] != null ? ml.cal.idxBefore[targetFin[a.id]] : null;
    const f = low(finish, given);
    let day = 0; const need = Math.ceil(f.target - 1e-9);
    while (day < ml.cal.idxBefore.length - 1 && ml.cal.idxBefore[day] < need) day++;
    const cost = (w) => actCost(per[w].v, at(w)), wh = (w) => (at(w).dur || 0) * units(at(w)) * hpd, r = crow.get(a.id);
    const crit = r ? { startDay: r.lsDay, finishDay: r.lateDay, dur: r.dur, cost: cost(cw), wh: wh(cw) } : null;
    const acal = project.calendars[a.cal || project.defaultCal] || ml.cal, wdd = (x, y) => E.wdBefore(acal, x) - E.wdBefore(acal, y);
    const pick = (m, k) => (m && m.get(a.id) ? m.get(a.id)[k] : null);
    out.set(a.id, {
      prob: q, dur: low(trip(w => at(w).dur || 0)), finish: { ...f, targetDay: given != null ? targetFin[a.id] : day }, cost: low(trip(cost)), wh: low(trip(wh)),
      npv: high(trip(w => pick(per[w].npv, 'npv')), pick(cnpv, 'npv')), irr: high(trip(w => pick(per[w].npv, 'irr')), pick(cnpv, 'irr')),
      crit, buffer: crit ? { startH: wdd(crit.startDay, ml.res.ES[a.id]) * hpd, finishH: wdd(crit.finishDay, ml.res.EF[a.id]) * hpd, cost: crit.cost - cost('exp') } : null,
    });
  }
  return out;
}
