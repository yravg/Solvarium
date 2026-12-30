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
// RS-FLD.10: threeScenarioFacts gathers what the engines compute (the CPM of each version, the critical schedule, costs, NPV / IRR, calendar indices);
// scenarioRow holds the per-activity rules and is the reference: engine-rs solvarium-fields risk.rs is the same rules.
import * as E from '../../engine/engine.js';
import { cdf, quantile } from '../../workspace/logic/riskCurves.ts';
import { scenOf, variantProject, actCost, WHICH } from '../../workspace/logic/riskScenarios.ts';
import { criticalSchedule, clampProb, DEFAULT_PROB } from '../../workspace/logic/riskTargets.ts';
import { analyseActivities } from '../../workspace/logic/financeCommands.ts';
import { requireAnalysisWasm, wasmThreeScenariosBatch } from '../../engine/analysisWasmBridge.ts';

export interface ThreePointTriple {
  o: number;
  ml: number;
  p: number;
}

export interface ThreeScenarioActivityFact {
  id: string;
  q: number;
  hpd: number;
  dur: number[];
  fin: number[];
  given: number | null;
  targetDay: number | undefined;
  cost: number[];
  units: number[][];
  npv: Array<number | null>;
  irr: Array<number | null>;
  cnpv: number | null;
  cirr: number | null;
  crit: { ls: number; late: number; dur: number; wb: [number, number, number, number] } | null;
}

export interface ThreeScenarioFacts {
  model: string;
  cw: 0 | 1;
  mlIdx: number[];
  acts: ThreeScenarioActivityFact[];
}

export interface ThreeScenarioMetric {
  tp: ThreePointTriple;
  target: number;
  prob: number;
}

export interface ThreeScenarioRowResult {
  prob: number;
  dur: ThreeScenarioMetric;
  finish: ThreeScenarioMetric & { targetDay: number };
  cost: ThreeScenarioMetric;
  wh: ThreeScenarioMetric;
  npv: (ThreeScenarioMetric & { crit: number | null }) | null;
  irr: (ThreeScenarioMetric & { crit: number | null }) | null;
  crit: { startDay: number; finishDay: number; dur: number; cost: number; wh: number } | null;
  buffer: { startH: number; finishH: number; cost: number } | null;
}

export interface ThreeScenarioOptions {
  prob?: number;
  probs?: Record<string, number>;
  model?: string;
  durations?: 'exp' | 'opt';
  targetFin?: Record<string, number>;
  startIso?: string;
}

/** True when the optimistic or the pessimistic version differs from the plan (otherwise there is no risk analysis to show). */
export function hasScenarios(project: any): boolean {
  const s = scenOf(project);
  return (['opt', 'pes'] as const).some(w => { const v = s[w]; return Object.keys(v.durs).length || Object.keys(v.rates).length || Object.keys(v.vols).length || v.add.length || v.remove.length || v.dayCost != null; });
}
const hpdOf = (p: any, a: any): number => ((p.calendars[a.cal || p.defaultCal] || {}).hoursPerDay) || 8;
const units = (req: number[]): number => req.reduce((s, n) => s + (+n || 0), 0);
const npvOf = (p: any, S: any, F: any, startIso: string): Map<string, any> | null => { try { return analyseActivities(p, { S, F }, startIso); } catch { return null; } };
const fin = (x: unknown): number | null => (x == null || !Number.isFinite(x as number) ? null : (x as number));
// a three-point value whose versions need not be ordered (NPV, IRR): o / p = the lowest / highest, ml = the most likely clamped into them
const sorted = (t: ThreePointTriple): ThreePointTriple => { const lo = Math.min(t.o, t.p), hi = Math.max(t.o, t.p); return { o: lo, ml: Math.min(hi, Math.max(lo, t.ml)), p: hi }; };

/**
 * The facts of the three versions, or null without scenarios: { model, cw (0 opt / 1 ml: the critical schedule's version), mlIdx (idxBefore of the
 * most likely version's default calendar), acts: [{ id, q (the desired probability as set), hpd, dur / fin (idxBefore of EF) / cost / units (demand
 * values) / npv / irr: [opt, ml, pes], given (idxBefore of the user's target finish), targetDay (that finish), cnpv / cirr (on the critical schedule),
 * crit: { ls, late, dur, wb: wdBefore of [ls, ML ES, late, ML EF] on the activity's calendar } | null }] }.
 * opts: prob (percent, default 75), probs ({ 'act:<id>': percent }, F43), model, durations ('exp' | 'opt': the critical schedule's version),
 * targetFin ({ id: exclusive day } entered by the user, wins over the computed finish target), startIso (for NPV / IRR).
 */
export function threeScenarioFacts(project: any, { prob = DEFAULT_PROB, probs = {}, model = 'spider', durations = 'exp', targetFin = {}, startIso = '2024-07-15' }: ThreeScenarioOptions = {}): ThreeScenarioFacts | null {
  if (!hasScenarios(project)) return null;
  const per: Record<string, any> = {};
  for (const w of WHICH) {
    const v = variantProject(project, w), res = E.solveCPM(v);
    if (!res.ok) return null;
    per[w] = { v, res, by: new Map(v.activities.map((a: any) => [a.id, a])), npv: npvOf(v, res.ES, res.EF, startIso), cal: v.calendars[v.defaultCal] };
  }
  const cs = criticalSchedule(project, { prob, model, durations });
  const cw = durations === 'opt' ? 'opt' : 'exp', cv = per[cw], crow = cs.ok ? new Map<string, any>(cs.rows.map((r: any) => [r.id, r])) : new Map<string, any>();
  const cnpv = cs.ok ? npvOf(cv.v, Object.fromEntries(cs.rows.map((r: any) => [r.id, r.lsDay])), Object.fromEntries(cs.rows.map((r: any) => [r.id, r.lateDay])), startIso) : null;
  const acts: ThreeScenarioActivityFact[] = [], ml = per.exp;
  for (const a of project.activities) {
    if (!WHICH.every((w: string) => per[w].by.has(a.id))) continue;
    const at = (w: string): any => per[w].by.get(a.id), trip = <T>(f: (w: string) => T): T[] => (WHICH as string[]).map(f), r = crow.get(a.id);
    const acal = project.calendars[a.cal || project.defaultCal] || ml.cal, wb = (t: number): number => E.wdBefore(acal, t);
    const pick = (m: Map<string, any> | null, k: string): number | null => (m && m.get(a.id) ? m.get(a.id)[k] : null);
    acts.push({
      id: a.id, q: ('act:' + a.id) in probs ? probs['act:' + a.id] : prob, hpd: hpdOf(project, a),
      dur: trip(w => at(w).dur), fin: trip(w => per[w].cal.idxBefore[per[w].res.EF[a.id]]), given: targetFin[a.id] != null ? ml.cal.idxBefore[targetFin[a.id]] : null, targetDay: targetFin[a.id],
      cost: trip(w => actCost(per[w].v, at(w))), units: trip(w => Object.values(at(w).req || {}) as number[]), npv: trip(w => pick(per[w].npv, 'npv')), irr: trip(w => pick(per[w].npv, 'irr')),
      cnpv: pick(cnpv, 'npv'), cirr: pick(cnpv, 'irr'), crit: r ? { ls: r.lsDay, late: r.lateDay, dur: r.dur, wb: [wb(r.lsDay), wb(ml.res.ES[a.id]), wb(r.lateDay), wb(ml.res.EF[a.id])] } : null,
    });
  }
  return { model, cw: cw === 'opt' ? 0 : 1, mlIdx: Array.from(ml.cal.idxBefore), acts };
}

/**
 * One activity x of the facts F -> { prob, dur, finish, cost, wh, npv, irr, crit, buffer }. dur / cost / wh (resource-hours): { tp, target, prob };
 * finish: { tp (working days of the default calendar), target (wd), targetDay (exclusive day index), prob }; npv / irr: { tp, target, prob, crit };
 * crit: { startDay, finishDay (exclusive), dur, cost, wh }; buffer: { startH, finishH, cost }. Throws on an unknown curve model, as riskCurves.js.
 */
export function scenarioRow(F: ThreeScenarioFacts, x: ThreeScenarioActivityFact): ThreeScenarioRowResult {
  const model = F.model, q = clampProb(x.q), hpd = x.hpd, trip = (f: (i: number) => number): ThreePointTriple => ({ o: f(0), ml: f(1), p: f(2) });
  const low = (tp: ThreePointTriple, given?: number | null): ThreeScenarioMetric => { const target = given != null ? given : quantile(model, tp, q / 100); return { tp, target, prob: cdf(model, tp, target) * 100 }; };
  const high = (raw: { o: number | null; ml: number | null; p: number | null }, crit: number | null): (ThreeScenarioMetric & { crit: number | null }) | null => {
    if (Object.values(raw).some(v => fin(v) == null)) return null;
    const tp = sorted({ o: raw.o as number, ml: raw.ml as number, p: raw.p as number }), target = quantile(model, tp, 1 - q / 100);
    return { tp, target, prob: (1 - cdf(model, tp, target)) * 100, crit: fin(crit) };
  };
  const given = x.given != null ? x.given : null, f = low(trip(i => x.fin[i]), given);
  let day = 0; const need = Math.ceil(f.target - 1e-9);
  while (day < F.mlIdx.length - 1 && F.mlIdx[day] < need) day++;
  const cost = (i: number): number => x.cost[i], wh = (i: number): number => (x.dur[i] || 0) * units(x.units[i]) * hpd, c = x.crit;
  const crit = c ? { startDay: c.ls, finishDay: c.late, dur: c.dur, cost: cost(F.cw), wh: wh(F.cw) } : null;
  return {
    prob: q, dur: low(trip(i => x.dur[i] || 0)), finish: { ...f, targetDay: given != null ? (x.targetDay as number) : day }, cost: low(trip(cost)), wh: low(trip(wh)),
    npv: high({ o: x.npv[0], ml: x.npv[1], p: x.npv[2] }, x.cnpv), irr: high({ o: x.irr[0], ml: x.irr[1], p: x.irr[2] }, x.cirr),
    crit, buffer: crit && c ? { startH: (c.wb[0] - c.wb[1]) * hpd, finishH: (c.wb[2] - c.wb[3]) * hpd, cost: crit.cost - cost(1) } : null,
  };
}

/** Map activity id -> scenarioRow of the facts (null without facts). */
export const scenarioMap = (F: ThreeScenarioFacts | null): Map<string, ThreeScenarioRowResult> | null => {
  if (!F) return null;
  const n = F.acts.length;
  const mCode = F.model === 'spider' ? 0 : F.model === 'tri' ? 1 : F.model === 'pert' ? 2 : F.model === 'uniform' ? 3 : -1;
  if (n > 0 && mCode >= 0) {
    const qPct = new Float64Array(n), hpd = new Float64Array(n);
    const dur = new Float64Array(n * 3), finA = new Float64Array(n * 3), cost = new Float64Array(n * 3), uSum = new Float64Array(n * 3);
    const npv = new Float64Array(n * 3), irr = new Float64Array(n * 3);
    const given = new Float64Array(n), tDay = new Float64Array(n);
    const hasCrit = new Uint8Array(n), critWb = new Float64Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = F.acts[i], b3 = i * 3, b4 = i * 4;
      qPct[i] = x.q; hpd[i] = x.hpd;
      given[i] = x.given != null ? x.given : NaN;
      tDay[i] = x.targetDay != null ? x.targetDay : NaN;
      for (let k = 0; k < 3; k++) {
        dur[b3 + k] = x.dur[k] || 0;
        finA[b3 + k] = x.fin[k];
        cost[b3 + k] = x.cost[k];
        uSum[b3 + k] = units(x.units[k]);
        npv[b3 + k] = fin(x.npv[k]) ?? NaN;
        irr[b3 + k] = fin(x.irr[k]) ?? NaN;
      }
      if (x.crit) {
        hasCrit[i] = 1;
        critWb[b4] = x.crit.wb[0]; critWb[b4 + 1] = x.crit.wb[1];
        critWb[b4 + 2] = x.crit.wb[2]; critWb[b4 + 3] = x.crit.wb[3];
      }
    }
    const raw = requireAnalysisWasm(
      'scenarioMap',
      wasmThreeScenariosBatch(
        mCode, F.cw, qPct, hpd, dur, finA, given, tDay, cost, uSum, npv, irr,
        hasCrit, critWb, Float64Array.from(F.mlIdx),
      ),
      new Float64Array(n * 21),
    );
    const out = new Map<string, ThreeScenarioRowResult>();
    for (let i = 0; i < n; i++) {
      const x = F.acts[i], b = i * 21, b3 = i * 3, c = x.crit;
      const durTp = { o: dur[b3], ml: dur[b3 + 1], p: dur[b3 + 2] };
      const finTp = { o: finA[b3], ml: finA[b3 + 1], p: finA[b3 + 2] };
      const costTp = { o: cost[b3], ml: cost[b3 + 1], p: cost[b3 + 2] };
      const whTp = { o: raw[b + 20], ml: raw[b + 19], p: dur[b3 + 2] * uSum[b3 + 2] * x.hpd };
      const npvObj = !Number.isNaN(raw[b + 10]) ? {
        tp: sorted({ o: x.npv[0] as number, ml: x.npv[1] as number, p: x.npv[2] as number }),
        target: raw[b + 10], prob: raw[b + 11], crit: fin(x.cnpv),
      } : null;
      const irrObj = !Number.isNaN(raw[b + 12]) ? {
        tp: sorted({ o: x.irr[0] as number, ml: x.irr[1] as number, p: x.irr[2] as number }),
        target: raw[b + 12], prob: raw[b + 13], crit: fin(x.cirr),
      } : null;
      const critObj = c ? { startDay: c.ls, finishDay: c.late, dur: c.dur, cost: raw[b + 14], wh: raw[b + 15] } : null;
      const bufObj = c ? { startH: raw[b + 16], finishH: raw[b + 17], cost: raw[b + 18] } : null;
      out.set(x.id, {
        prob: raw[b],
        dur: { tp: durTp, target: raw[b + 1], prob: raw[b + 2] },
        finish: { tp: finTp, target: raw[b + 3], prob: raw[b + 4], targetDay: raw[b + 5] },
        cost: { tp: costTp, target: raw[b + 6], prob: raw[b + 7] },
        wh: { tp: whTp, target: raw[b + 8], prob: raw[b + 9] },
        npv: npvObj, irr: irrObj, crit: critObj, buffer: bufObj,
      });
    }
    return out;
  }
  return new Map(F.acts.map(x => [x.id, scenarioRow(F, x)]));
};

/** Map activity id -> { prob, dur, finish, cost, wh, npv, irr, crit, buffer } for the activities of the open plan (scenarioRow), or null without scenarios. */
export function threeScenarios(project: any, opts?: ThreeScenarioOptions): Map<string, ThreeScenarioRowResult> | null {
  return scenarioMap(threeScenarioFacts(project, opts));
}
