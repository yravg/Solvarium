// test:risk-fields — RS-FLD.2 the Risk analysis fields of Select fields (spiderFields/risk.js, analysis/risk/threeScenarios.js), hand-computed on the
// A20 SDPM example (riskScenarios.a20Project: A1 -> A3 -> {A2, A4} -> A5 from Thu 2009-07-16, 8 h days, R$400 per activity-day, triangle curve,
// 70 %), and the Monte Carlo rule against the owner's Spider export (AIRL_SPIDER_DIR, key spider-client-a; SKIP without it).
import { existsSync, readFileSync } from 'node:fs';
import { catalog } from '../src/workspace/logic/tableEngine.js';
import { selectFieldRows } from '../src/workspace/logic/spiderFieldList.js';
import { a20Project } from '../src/workspace/logic/riskScenarios.js';
import { threeScenarios, hasScenarios } from '../src/analysis/risk/threeScenarios.js';
import { inputCdf } from '../src/workspace/logic/spiderFields/risk.js';
import { spiderFixture } from './fixtures.mjs';
import { simulate } from '../src/analysis/risk/mc.js';
import * as E from '../src/engine/engine.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const near = (a, b, t = 1e-6) => a != null && Math.abs(a - b) <= t;

// --- the three scenarios, by hand. Triangle P70 of (o, ml, p): fm = (ml - o) / (p - o) < 0.7, so x = p - sqrt(0.3 (p - o)(p - ml)).
const p0 = a20Project();
const p = { ...p0, ext: { ...p0.ext, F43: { prob: 70, model: 'tri' } } };
ok(!hasScenarios({ ...p0, ext: {} }) && hasScenarios(p), 'no scenarios -> no risk analysis; the A20 example has them');
const m = threeScenarios(p, { prob: 70, model: 'tri', startIso: '2009-07-16' });
const A1 = m.get('A1'), A4 = m.get('A4'), A5 = m.get('A5');
ok(near(A1.dur.target, 7 - Math.sqrt(0.3 * 4 * 3)) && near(A1.dur.prob, 70), 'A1 duration target = 7 - sqrt(3.6) = 5.1026 d at 70 %');
ok(near(A1.cost.target, 400 * (7 - Math.sqrt(3.6))) && near(A1.wh.target, 8 * (7 - Math.sqrt(3.6))), 'A1 cost / resource-hours targets = 400 / 8 x the duration target');
ok(near(A5.finish.target, 35 - Math.sqrt(0.3 * 23 * 16)) && A5.finish.targetDay === 35, 'A5 (project end) finish target = 35 - sqrt(110.4) = 24.49 wd -> end of the 25th working day (exclusive day 35 of the A20 grid)');
ok(A5.crit.startDay === 33 && A5.crit.finishDay === 35 && A5.crit.dur === 2, 'critical schedule backward from 25 wd on the most likely durations: A5 runs on days 33-34');
ok(A5.buffer.finishH === 6 * 8 && A4.buffer.finishH === 9 * 8 && A4.buffer.startH === 9 * 8, 'finish buffer = critical - planned: A5 6 wd = 48 h, A4 (3 wd float) 9 wd = 72 h');
ok(A1.crit.cost === 1600 && A1.buffer.cost === 0, 'Total cost [Critical] = cost on the most likely durations (4 d x 400), buffer 0');
ok(near(A1.npv.target, -400 * (7 - Math.sqrt(3.6))) && near(A1.npv.prob, 70) && A1.npv.crit === -1600, 'NPV without discount = -cost: target met or beaten with 70 % = -2041.05, critical -1600');
// a target finish entered by the user wins: 23 wd = exclusive day 33 (Mon 2009-08-17 + 1); P = 1 - (35 - 23)^2 / (23 x 16) = 60.87 %
const pu = { ...p, activities: p.activities.map(a => (a.id === 'A5' ? { ...a, targetFin: 33 } : a)) };
const mu = threeScenarios(pu, { prob: 70, model: 'tri', targetFin: { A5: 33 } });
ok(near(mu.get('A5').finish.prob, 100 * (1 - 144 / 368)) && mu.get('A5').finish.targetDay === 33, 'user target finish 23 wd: Finish [Probability 3 Scenarios] = 60.87 %');

// --- through the catalog and Select fields
const cpm = E.solveCPM(pu), cx = { cpm: { S: cpm.ES, F: cpm.EF }, day0: Date.UTC(2009, 6, 16) }, cat = catalog('activities', pu, cx), by = new Map(cat.map(f => [f.key, f]));
const a5 = pu.activities.find(a => a.id === 'A5'), get = (k, a = a5) => by.get(k).get(a, {}, a);
ok(get('risk.critFin') === '2009-08-19' && get('risk.critStart') === '2009-08-18', 'Finish / Start [Critical] = the critical schedule: A5 on Tue 18 - Wed 19 Aug 2009 (the 24th and 25th working day)');
ok(get('risk.contFin') === '2009-08-17' && near(get('risk.probTerm3'), 60.8695652, 1e-4), 'Finish [Target] = the user target (Mon 17 Aug, 23 wd), Finish [Probability 3 Scenarios] its probability');
ok(get('risk.probTermMc') == null && get('risk.durProbDMc') == null, 'no Monte Carlo run: the [Probability Monte Carlo] fields are blank');
const rows = new Map(selectFieldRows(cat).map(r => [r.code, r]));
const wired = ['DurProbD_MCPRB', 'DurProbD', 'DurContrD', 'DurCritD', 'DurProb_MCPRB', 'DurProb', 'DurContr', 'DurCrit', 'rReserv', 'TargetStart', 'rReservFin', 'TargetFin', 'ProbTerm_MCPRB',
  'ProbTerm', 'ContFin', 'rCostDiff', 'CostProb_MCPRB', 'CostProb', 'CostContr', 'rCostPlan', 'WorkLoadProb_MCPRB', 'WorkLoadProb', 'WorkLoadContr', 'WorkLoadCrit', 'NPV_Prob', 'NPV_Contr', 'NPV_Crit', 'IRR_Prob', 'IRR_Contr', 'IRR_Crit', 'NPV_Prob_MCPRB', 'IRR_Prob_MCPRB'];
ok(wired.every(c => rows.get(c) && rows.get(c).field && rows.get(c).field.key.startsWith('risk.')), wired.length + ' Risk analysis codes bind to the risk fields (TargetStart / TargetFin / ProbTerm by BIND)');

// --- Monte Carlo: share of iterations on or below the target
const tri = { o: 3, ml: 4, p: 7, dist: 'tri' };
ok(near(inputCdf(tri, 5), 1 - 4 / 12, 1e-9) && inputCdf(tri, 2) === 0 && inputCdf(tri, 8) === 1, 'input CDF inverts sample.js: triangle 3/4/7 at 5 = 1 - 2^2/12');
const risk = { tracked: ['A5'], finish: [[30, 33, 34, 36]], crit: {} };
const byR = new Map(catalog('activities', pu, { ...cx, risk }).map(f => [f.key, f])), getR = (k, a = a5) => byR.get(k).get(a, {}, a);
ok(getR('risk.probTermMc') === 50, 'Finish [Probability Monte Carlo]: 2 of 4 iterations finish by the target (exclusive day 33)');
const a1 = pu.activities.find(a => a.id === 'A1');
ok(near(getR('risk.durProbDMc', a1), 70, 1e-6) && near(getR('risk.costProbMc', a1), 70, 1e-6) && near(getR('risk.wlProbMc', a1), 70, 1e-6), 'duration / cost / resource-hours [Probability Monte Carlo] of A1 at its 70 % target = 70 % (same triangle the run draws)');

// NPV / IRR [Probability Monte Carlo]: the activity's cash flow on each iteration's start / finish. A1 (400 per working day, no discount): runs of 4, 5, 6, 7 wd
// from day 0 -> NPV -1600, -2000, -2400, -2800; the target -2041.05 is met or beaten by 2 of 4 = 50 %. The run keeps no start: blank.
{ const cal = pu.calendars[pu.defaultCal], endOf = (wd) => { let t = 0, c = 0; while (c < wd) if (cal.isWork[t++]) c++; return t; };
  const r4 = { tracked: ['A1'], start: [[0, 0, 0, 0]], finish: [[4, 5, 6, 7].map(endOf)], crit: {} };
  const byN = new Map(catalog('activities', pu, { ...cx, risk: r4 }).map(f => [f.key, f])), g = (k) => byN.get(k).get(a1, {}, a1);
  ok(near(g('risk.npvContr'), -400 * (7 - Math.sqrt(3.6))) && g('risk.npvProbMc') === 50, 'NPV [Probability Monte Carlo] of A1: 2 of 4 iterations (-1600, -2000) reach the target -2041.05 = 50 %');
  ok(g('risk.irrProbMc') == null, 'IRR [Probability Monte Carlo]: blank without an IRR target (costs only, no sign change)');
  ok(byR.get('risk.npvProbMc').get(a5, {}, a5) == null && getR('risk.npvProbMc', a1) == null, 'blank for an untracked activity and for a run that keeps no starts');
  // IRR: a receipt of 3000 on A1 a month after it, monthly periods. Flows -C (Jul 2009), +3000 (Aug) -> IRR = 3000 / C - 1 per month:
  // 4 wd 87.5 %, 5 wd 50 %, 6 wd 25 %, 7 wd 7.14 %; the [Target] of the three versions (65.8 %) is met by 1 of 4 = 25 %
  const pi = { ...pu, ext: { ...pu.ext, F73: { src: 'project', settings: { period: 'month', useDiscount: false }, generated: [{ id: 'A1', due: '2009-08-20', amount: 3000 }] } } };
  const byI = new Map(catalog('activities', pi, { ...cx, risk: r4 }).map(f => [f.key, f])), gi = (k) => byI.get(k).get(a1, {}, a1), t = gi('risk.irrContr');
  const irrs = [4, 5, 6, 7].map(d => 100 * (3000 / (400 * d) - 1)), hand = 100 * irrs.filter(x => x >= t - 1e-9).length / 4;
  console.log('    IRR [Target] of A1 = ' + t + ', per-iteration IRR ' + irrs.map(x => x.toFixed(2)).join(' / ') + ' %');
  ok(t != null && hand === 25 && gi('risk.irrProbMc') === hand, 'IRR [Probability Monte Carlo] of A1 = share of the hand IRRs on or above the target = ' + hand + ' %'); }
// a real run keeps the start of every tracked activity per iteration: A1 (first, triangle 3 / 4 / 7) always starts on day 0, the field = the share of its
// sampled runs costing at most the target (400 x 5.1026 wd -> runs of 3, 4 or 5 wd)
{ const run = simulate(pu, { inputs: { A1: { o: 3, ml: 4, p: 7, dist: 'tri' } }, tracked: ['A1'] }, { iterations: 300, seed: 5 });
  const cal = pu.calendars[pu.defaultCal], wd = (f) => { let c = 0; for (let t = 0; t < f; t++) if (cal.isWork[t]) c++; return c; };
  const share = 100 * run.finish[0].filter(f => -400 * wd(f) >= -400 * (7 - Math.sqrt(3.6)) - 1e-9).length / run.iterations;
  const v = new Map(catalog('activities', pu, { ...cx, risk: run }).map(f => [f.key, f])).get('risk.npvProbMc').get(a1, {}, a1);
  ok(run.ok && run.start[0].length === 300 && run.start[0].every(x => x === 0) && share > 0 && share < 100 && near(v, share, 1e-9), 'simulate() keeps the starts; NPV [Probability Monte Carlo] of A1 over 300 iterations = ' + (v == null ? v : v.toFixed(2)) + ' % (hand ' + share.toFixed(2) + ' %)'); }
// --- golden: the rule on Spider's own Monte Carlo iterations (the project rows of the success-probability trend)
const f = spiderFixture('spider-client-a');
if (!existsSync(f)) console.log('  SKIP Spider export (AIRL_SPIDER_DIR / spider-client-a not set)');
else {
  const j = JSON.parse(readFileSync(f, 'utf8')), mc = j.monteCarlo || [], tp = (j.trendsProbability || []).filter(r => r.f_Method === 'Monte Carlo');
  const ms = (s) => { const x = String(s).match(/(\d+)\/(\d+)\/(\d+)\s+(\d+):(\d+)(?::(\d+))?/); return x ? Date.UTC(2000 + +x[3], x[1] - 1, +x[2], +x[4], +x[5], +(x[6] || 0)) : NaN; };
  const share = (xs, t) => 100 * xs.filter(v => v <= t + 1e-9).length / xs.length;
  const of = { Fin: (r) => share(mc.map(x => ms(x.Fin)), +r.Directive * 1000), DurSumD: (r) => share(mc.map(x => +x.DurSumD), +r.Directive) };
  const series = (t, code) => (t === 'C' ? (j.monteCarloCosts || []).filter(x => x.CostCode === code) : (j.monteCarloCenters || []).filter(x => x.CentCode === code)).map(x => +x.Total);
  const got = tp.filter(r => r.SpentObjType !== 'AE').map(r => ({ r, v: of[r.SpentObjCode] && r.SpentObjType === 'UF' ? of[r.SpentObjCode](r) : share(series(r.SpentObjType, r.SpentObjCode), +r.Directive) }));
  const hit = got.filter(g => Math.abs(g.v - +g.r.ProbTerm) < 0.005).length;
  console.log('  golden Monte Carlo probability (share <= target) vs Spider trend: ' + hit + ' / ' + got.length + ' (' + got.map(g => g.r.SpentObjCode + ' ' + g.v.toFixed(2) + ' vs ' + g.r.ProbTerm).join(', ') + ')');
  ok(got.length > 0 && hit === got.length, 'Spider\'s Monte Carlo probability = the share of its iterations on or below the target, every trend row');
  const ts = (j.trendsProbability || []).filter(r => r.f_Method === '3 Scenarios').length;
  console.log('  note: ' + ts + ' three-scenario trend rows carry no versions to score (the optimistic / pessimistic versions are not in the export)');
  // f_CritIndex (help idh_dlgsetmoncaranalysis: iterations where the activity was critical / all iterations) is computed by the run (mc.js critCount) and blank
  // without one. Spider's values cannot be rebuilt from the export: its Monte Carlo tables hold project-level rows only and no activity carries its Opt- / Pess- ranges.
  const objs = [...new Set(mc.map(x => x.ObjCode))], ranged = (j.activities || []).filter(a => Object.keys(a).some(k => /^(Opt|Pess|ML)[-_]/.test(k))).length;
  console.log('  note: f_CritIndex not reproducible from the export: Monte Carlo rows of ' + objs.join(', ') + ' only, ' + ranged + ' activities with Opt- / Pess- ranges');
}
console.log(fails ? `\n${fails} FAILED` : '\nrisk fields: all checks passed');
process.exit(fails ? 1 : 0);
