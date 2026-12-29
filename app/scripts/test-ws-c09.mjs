// Cluster c09 (risk): the pure logic behind F43 (analyze risks), F60 (risk scenarios), F63 (targets, buffers, trends), F66 (Monte Carlo).
// Hand-computed expectations on the A20 SDPM example (O/ML/P = 12/19/35 working days from 16/07/2009 08:00, Mon-Fri 08-12 / 13-17) and
// small synthetic networks; scheduling numbers are cross-checked against engine.js, Monte Carlo against analysis/risk/mc.js. No client data.
//
// Usage: npm run test:ws-c09
import * as E from '../src/engine/engine.js';
import { A20, a20Project, scenOf, variantProject, evaluate, threeVersions, setDur, addActivity, removeActivity, setCodes, onlyIn, orderIssues, finishTriples, syncActuals, SYNC_FIELDS } from '../src/workspace/logic/riskScenarios.js';
import { MODELS, SPIDER_K, cdf, quantile, targetAt, probAt, wdToMoment, momentText, compareModels, A20_REFERENCE } from '../src/workspace/logic/riskCurves.js';

import * as M from '../src/workspace/logic/mcSetup.js';
import { scenarioVersionPlan, bindVersion, generateFromFactors, generateFromBooks, bookPreview, syncVersionsPlan, syncVersions, goalSummary } from '../src/workspace/logic/riskVersions.js';
import * as NB from '../src/workspace/logic/normBooks.js';
import { parameterGroups, cleanChosen, addChosen, removeChosen, DEFAULT_CHOSEN, startTriples, calcRows, analysisReport, itemOf } from '../src/workspace/logic/riskParams.js';
import * as RM from '../src/workspace/logic/resModel.js';
import { nodeWorkers } from './mc-lib.mjs';
import { a20Fixture, bufferTable, targetRows, probOfValue, fixTargets, bufferState, trendPoint, recreateTrends, criticalSchedule, exportRows, toCsv, toMarkdown } from '../src/workspace/logic/riskTargets.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, m + (Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b} +/- ${tol}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

const TP = { o: 12, ml: 19, p: 35 };

await t('F43 curve models: O=12 ML=19 P=35 (hand computed)', () => {
  // plain triangle: F(ML) = (ML-O)/(P-O) = 7/23; P70 is on the upper branch: 1 - (P-x)^2/((P-O)(P-ML)) = 0.7 -> x = 35 - sqrt(0.3*23*16)
  near(quantile('tri', TP, 0.7), 35 - Math.sqrt(0.3 * 23 * 16), 1e-9, 'triangle P70 = 35 - sqrt(110.4) = 24.4929');
  near(cdf('tri', TP, 23), 1 - 144 / 368, 1e-9, 'triangle P(23) = 1 - 12^2/368 = 60.87 %');
  near(cdf('tri', TP, 25), 1 - 100 / 368, 1e-9, 'triangle P(25) = 1 - 10^2/368 = 72.83 %');
  near(cdf('tri', TP, 19), 7 / 23, 1e-12, 'triangle at the mode = (ML-O)/(P-O)');
  // uniform on [O, P]
  near(quantile('uniform', TP, 0.7), 12 + 0.7 * 23, 1e-9, 'uniform P70 = 28.1');
  near(cdf('uniform', TP, 23), 11 / 23, 1e-12, 'uniform P(23) = 11/23 = 47.83 %');
  near(cdf('uniform', TP, 25), 13 / 23, 1e-12, 'uniform P(25) = 13/23 = 56.52 %');
  // PERT-beta: alpha = 1 + 4*7/23, beta = 1 + 4*16/23 (checked against the mock: 22.68 d, 72.2 %, 84.1 %)
  near(quantile('pert', TP, 0.7), 22.68, 0.01, 'PERT P70 = 22.68');
  near(cdf('pert', TP, 23), 0.722, 0.0006, 'PERT P(23) = 72.2 %');
  near(cdf('pert', TP, 25), 0.841, 0.0006, 'PERT P(25) = 84.1 %');
  // Spider-calibrated: the triangle scaled about O so that P70 is Spider's 23.046 d (AT-082)
  near(SPIDER_K, 0.8841850768788966, 1e-12, 'K = (23.046 - 12) / (24.49286 - 12)');
  near(quantile('spider', TP, 0.7), 23.046, 1e-9, 'Spider-calibrated P70 = 23.046');
  near(cdf('spider', TP, 23.046), 0.7, 1e-9, 'cdf is the inverse of the quantile');
  near(cdf('spider', TP, 23), 0.697, 0.0006, 'Spider-calibrated P(23.0) = 69.7 %');
  near(cdf('spider', TP, 25), 0.813, 0.0006, 'Spider-calibrated P(25.0) = 81.3 %');
  for (const m of MODELS) {
    const q = [0.05, 0.25, 0.5, 0.75, 0.95].map(p => quantile(m, TP, p));
    ok(q.every((v, i) => i === 0 || v > q[i - 1]), m + ': quantile strictly increasing');
    near(cdf(m, TP, quantile(m, TP, 0.3)), 0.3, 1e-7, m + ': cdf(quantile(p)) = p');
    eq([cdf(m, TP, 5), cdf(m, TP, 99)], [0, 1], m + ': 0 below O, 1 above the top');
  }
  near(targetAt('tri', TP, 0.7), quantile('tri', TP, 0.7), 0, 'targetAt = quantile');
  near(probAt('tri', TP, 23), cdf('tri', TP, 23), 0, 'probAt = cdf');
  // degenerate three points
  eq(quantile('tri', { o: 5, ml: 5, p: 5 }, 0.7), 5, 'O = ML = P gives that value');
  eq(cdf('tri', { o: 5, ml: 5, p: 5 }, 5), 1, '... and probability 1 at it');
  near(quantile('tri', { o: 5, ml: 5, p: 9 }, 0.5), 9 - Math.sqrt(0.5 * 4 * 4), 1e-9, 'ML = O: a right triangle');
});

await t('F43 working-day to date: Mon-Fri 08-12 / 13-17, 8 h day', () => {
  const cal = { start: '2009-07-16', from: 8, segs: [[8, 12], [13, 17]] };
  eq(momentText(wdToMoment(cal, 23.046)), '2009-08-18 08:22', '23.046 wd from Thu 16/07/2009 08:00 = Tue 18/08/2009 08:22');
  eq(momentText(wdToMoment(cal, 23)), '2009-08-17 17:00', '23.0 wd = end of Mon 17/08/2009');
  eq(momentText(wdToMoment(cal, 25)), '2009-08-19 17:00', '25.0 wd = end of Wed 19/08/2009');
  eq(momentText(wdToMoment(cal, 19)), '2009-08-11 17:00', '19 wd (most likely) = end of 11/08/2009');
  eq(momentText(wdToMoment(cal, 12)), '2009-07-31 17:00', '12 wd (optimistic) = end of 31/07/2009');
  eq(momentText(wdToMoment(cal, 35)), '2009-09-02 17:00', '35 wd (pessimistic) = end of 02/09/2009');
  eq(momentText(wdToMoment(cal, 0.5)), '2009-07-16 12:00', 'half a day = 12:00 (lunch not counted)');
  eq(momentText(wdToMoment(cal, 0.625)), '2009-07-16 14:00', '5 h into the day = 14:00 (lunch skipped)');
  eq(momentText(wdToMoment(cal, 1)), '2009-07-16 17:00', 'one whole day ends the same day');
});

await t('F43 comparison table (the A20 curve model page)', () => {
  const rows = compareModels(TP, { prob: 0.7, values: [23, 25] });
  eq(rows.map(r => r.model), ['spider', 'tri', 'pert', 'uniform', 'lognormal'], 'Spider-calibrated, triangle, PERT, uniform, lognormal');
  const byM = Object.fromEntries(rows.map(r => [r.model, r]));
  near(byM.tri.target, 24.49, 0.005, 'triangle target 24.49 d');
  near(byM.tri.at[0], 0.609, 0.0005, 'triangle 60.9 %');
  near(byM.uniform.target, 28.1, 0.005, 'uniform target 28.10 d');
  eq(byM.lognormal.compared, false, 'lognormal is not compared (needs a fitted spread)');
  eq(A20_REFERENCE, { target: 23.046, at: { 23: 0.716, 25: 0.8 }, atPoints: 3 }, 'Spider reference as published (23.046 d at 70 %, 71.6 % at 23.0 d)');
  // the Spider points are mutually inconsistent: 70 % at 23.046 d but 71.6 % already at 23.0 d
  ok(A20_REFERENCE.at[23] > 0.7 && A20_REFERENCE.target > 23, 'no non-decreasing curve gives both published points');
});

const A20P = a20Project(E);

await t('F60 scenario versions on A20 (hand computed)', () => {
  const v = threeVersions(A20P);
  eq([v.opt.wd, v.exp.wd, v.pes.wd], [12, 19, 35], 'critical path: opt 3+4+4+1 = 12, ML 4+7+6+2 = 19, pess 7+13+11+4 = 35 wd');
  eq([v.opt.direct, v.exp.direct, v.pes.direct], [5200, 8800, 16000], 'cost = activity-days x R$400: 13, 22, 40 days');
  eq([v.opt.cost, v.exp.cost, v.pes.cost], [5200, 8800, 16000], 'no indirect (dayCost 0): total = direct');
  // the three versions are the SAME network: the stored variant evaluates like a hand-built project
  const hand = { ...A20P, ext: undefined, activities: A20P.activities.map(a => ({ ...a, dur: A20.pes[a.id] })) };
  eq(E.solveCPM(hand).makespanWd, 35, 'cross-check: engine solveCPM on the pessimistic durations gives 35');
  eq(variantProject(A20P, 'exp').activities.map(a => a.dur), [4, 6, 7, 3, 2], 'ML is the project itself');
  eq(variantProject(A20P, 'opt').activities.map(a => a.dur), [3, 4, 4, 1, 1], 'opt durations A1 3, A3 4, A2 4, A4 1, A5 1');
  ok(!(variantProject(A20P, 'pes').ext && variantProject(A20P, 'pes').ext.F60), 'a variant carries no scenario data of its own');
  ok(variantProject(A20P, 'pes').horizon >= 40 * 1.6, 'the day grid is grown for the longer plan');
  eq(A20P.activities.map(a => a.dur), [4, 6, 7, 3, 2], 'the open project is never mutated');
});

await t('F60 edits: one pure ext update per change', () => {
  let p = setDur(A20P, 'pes', 'A3', 20);
  eq(evaluate(variantProject(p, 'pes')).wd, 42, 'pess A3 13 -> 20: critical path 7+20+11+4 = 42');
  eq(scenOf(p).pes.durs.A3, 20, 'stored in ext.F60.pes.durs');
  eq(scenOf(setDur(p, 'pes', 'A3', null)).pes.durs.A3, undefined, 'null clears the override (back to the project value)');
  eq(evaluate(variantProject(setDur(p, 'pes', 'A3', null), 'pes')).wd, 29, 'cleared: A3 falls back to the ML 7: 7+7+11+4 = 29');
});
await t('F60 risk-response activities, removals, order check', () => {
  const resp = { id: 'A6', name: 'Rework', dur: 5, preds: [{ id: 'A5', type: 'FS', lag: 0 }], req: { EQ: 1 }, cal: 'wd5' };
  const p = addActivity(A20P, 'pes', resp);
  eq([threeVersions(p).opt.wd, threeVersions(p).exp.wd, threeVersions(p).pes.wd], [12, 19, 40], 'a rework after A5 only in the pessimistic plan: 35 + 5 = 40');
  eq(threeVersions(p).pes.direct, 18000, '45 activity-days x R$400');
  eq(onlyIn(p), [{ id: 'A6', name: 'Rework', in: ['pes'] }], 'flagged as existing only in the pessimistic version');
  const q = removeActivity(A20P, 'opt', 'A4');
  eq(variantProject(q, 'opt').activities.map(a => a.id), ['A1', 'A2', 'A3', 'A5'], 'A4 removed from the optimistic plan only');
  eq(variantProject(q, 'opt').activities.find(a => a.id === 'A5').preds.map(l => l.id).sort(), ['A2', 'A3'], 'its successor is bridged to its predecessor');
  eq(evaluate(variantProject(q, 'opt')).wd, 12, 'optimistic still 12 wd (A4 was off the critical path)');
  eq(onlyIn(q).map(r => [r.id, r.in]), [['A4', ['exp', 'pes']]], 'A4 exists in the ML and pessimistic plans');
  eq(orderIssues(A20P), [], 'A20: opt <= ML <= pess on every activity');
  eq(orderIssues(setDur(A20P, 'opt', 'A1', 5)), [{ id: 'A1', kind: 'optAboveMl', opt: 5, ml: 4 }], 'opt 5 above ML 4 is reported');
  eq(orderIssues(setDur(A20P, 'pes', 'A2', 3)), [{ id: 'A2', kind: 'pesBelowMl', pes: 3, ml: 6 }], 'pess 3 below ML 6 is reported');
  eq(scenOf(setCodes(A20P, { opt: 'RD_opt', exp: 'RD_exp', pes: 'RD_pes' })).codes, { opt: 'RD_opt', exp: 'RD_exp', pes: 'RD_pes' }, 'version codes are kept');
});

await t('F43 per-parameter three-point values (cumulative finish and cost)', () => {
  const tr = finishTriples(A20P);
  eq(tr.project, { finish: { o: 12, ml: 19, p: 35 }, cost: { o: 5200, ml: 8800, p: 16000 } }, 'project O/ML/P = 12/19/35 wd, R$5,200 / 8,800 / 16,000');
  eq(['A1', 'A2', 'A3', 'A4', 'A5'].map(id => [tr.acts[id].finish.o, tr.acts[id].finish.ml, tr.acts[id].finish.p]), [[3, 4, 7], [11, 17, 31], [7, 11, 20], [8, 14, 25], [12, 19, 35]], 'cumulative finish per activity in the three versions');
  eq(tr.acts.A1.cost, { o: 1200, ml: 1600, p: 2800 }, 'activity cost = own duration x R$400');
  eq(tr.acts.A2.dur, { o: 4, ml: 6, p: 11 }, 'durations');
  const w = { ...A20P, activities: A20P.activities.map(a => ({ ...a, wbs: a.id === 'A1' || a.id === 'A3' ? 'Design' : 'Build' })) };
  const ph = finishTriples(w).phases;
  eq(ph.Design, { finish: { o: 7, ml: 11, p: 20 }, cost: { o: 2800, ml: 4400, p: 8000 } }, 'phase = latest finish, summed cost (Design = A1 + A3)');
  eq(ph.Build.finish, { o: 12, ml: 19, p: 35 }, 'Build ends with the project');
});

await t('F60 synchronize actual data', () => {
  const src = { ...A20P, dataDate: 5, activities: A20P.activities.map(a => a.id === 'A1' ? { ...a, status: 'Complete', actStart: 0, actFinish: 4 } : a.id === 'A3' ? { ...a, status: 'Active', actStart: 4, remain: 3 } : a) };
  const opt = variantProject(setDur(A20P, 'opt', 'A1', 3), 'opt');
  const r = syncActuals(src, opt);
  eq(r.project.dataDate, 5, 'the data date is shared');
  eq(r.project.activities.find(a => a.id === 'A1'), { ...opt.activities.find(a => a.id === 'A1'), status: 'Complete', actStart: 0, actFinish: 4 }, 'actuals copied, the scenario duration (3) untouched');
  eq(r.project.activities.find(a => a.id === 'A3').remain, 3, 'remaining duration copied for an active activity');
  eq(r.project.activities.find(a => a.id === 'A2').dur, opt.activities.find(a => a.id === 'A2').dur, 'scenario durations untouched');
  eq(r.report.copied.map(c => [c.id, c.fields]), [['A1', ['status', 'actStart', 'actFinish']], ['A3', ['status', 'actStart', 'remain']]], 'report lists what was copied per activity');
  eq(r.report.dataDate, { from: 0, to: 5 }, 'report shows the data date change');
  eq(syncActuals(r.project, r.project).report.copied, [], 'idempotent: a second sync copies nothing');
  const gone = { ...src, activities: [...src.activities, { id: 'A9', name: 'x', dur: 1, preds: [], req: {}, status: 'Active', actStart: 1 }] };
  eq(syncActuals(gone, opt).report.missing, ['A9'], 'an activity only in the source is reported, not created');
  eq(SYNC_FIELDS, ['status', 'actStart', 'actFinish', 'remain'], 'the fields that count as actual data');
});

await t('F43 targets and buffers (A20, Spider-calibrated curve)', () => {
  const rows = targetRows(A20P, { prob: 70 }), by = Object.fromEntries(rows.map(r => [r.key, r]));
  near(by.project.finish.target, 23.046, 1e-9, 'project finish target at 70 % = 23.046 wd (the published Spider point)');
  near(by.project.finish.buffer, 4.046, 1e-9, 'time buffer = target - ML = 23.046 - 19 = 4.046 wd');
  near(by.project.cost.target, 10478.67, 0.5, 'cost target about R$10,478.67 (published 10,488.64, within R$10)');
  near(by.project.cost.buffer, 10478.67 - 8800, 0.5, 'cost buffer = target - R$8,800');
  near(by.project.finish.planProb, 100 * (1 - (15.08333 ** 2) / 368), 0.1, 'probability of the ML plan value 19 wd: 19 maps to 19.9167 on the triangle, 1 - 15.0833^2 / 368 = 38.18 %');
  eq(rows.map(r => r.key), ['project', 'act:A1', 'act:A2', 'act:A3', 'act:A4', 'act:A5'], 'project row first, then the activities in project order');
  near(targetRows(A20P)[0].finish.target, 23.8554, 0.002, 'the default required probability is 75 %');
  near(targetRows(A20P, { prob: 70, probs: { 'act:A5': 90 } }).find(r => r.key === 'act:A5').prob, 90, 1e-9, 'one parameter can carry its own probability');
  eq(targetRows(A20P, { prob: 70, probs: { project: 250 } })[0].prob, 100, 'a probability is clamped to 0..100');
  near(targetRows(A20P, { prob: 70, base: 'opt' })[0].finish.buffer, 23.046 - 12, 1e-9, 'buffer against the optimistic value when that base is chosen');
  near(probOfValue(by.project, 'finish', 25, 'tri'), 100 * (1 - 100 / 368), 1e-6, 'value to probability: triangle P(25) = 72.83 %');
  near(probOfValue(by.project, 'finish', 23.046), 70, 1e-6, 'value to probability: the target gives back its probability');
  const w = { ...A20P, activities: A20P.activities.map(a => ({ ...a, wbs: a.id === 'A1' || a.id === 'A3' ? 'Design' : 'Build' })) };
  eq(targetRows(w, { prob: 70 }).filter(r => r.kind === 'wbs').map(r => r.key), ['wbs:Build', 'wbs:Design'], 'WBS phases get their own rows');
  near(targetRows(w, { prob: 70 }).find(r => r.key === 'wbs:Build').finish.target, 23.046, 1e-9, 'a phase that ends with the project has the project target');
});

await t('F63 fixed targets, buffer consumption, trends', () => {
  const fixed = fixTargets(A20P, { prob: 70 });
  near(fixed.targets.project.finish, 23.046, 1e-9, 'fixed finish target 23.046');
  eq([fixed.targets.project.finishPlan, fixed.targets.project.costPlan], [19, 8800], 'the plan values at the baseline are kept');
  const slip = (d) => ({ ...A20P, activities: A20P.activities.map(a => a.id === 'A2' ? { ...a, dur: d } : a) });
  const b21 = bufferState(fixed, slip(8));
  near(b21.finish.buffer0, 4.046, 1e-9, 'baseline time buffer 4.046');
  near(b21.finish.remaining, 2.046, 1e-9, 'ML finish slipped to 21: remaining buffer 23.046 - 21 = 2.046');
  near(b21.finish.consumed, (2 / 4.046) * 100, 1e-6, 'consumed 2 / 4.046 = 49.4 %');
  eq(b21.finish.state, 'ok', 'below 50 % the indicator is ok');
  eq(bufferState(fixed, slip(9)).finish.state, 'watch', 'ML 22 consumes 74 %: watch');
  eq(bufferState(fixed, slip(12)).finish.state, 'over', 'ML 25 is beyond the target: over');
  eq(bufferState(fixed, A20P).finish.consumed, 0, 'an unchanged project consumes nothing');
  const prog = { ...A20P, dataDate: 15, activities: A20P.activities.map(a => a.id === 'A1' ? { ...a, status: 'Complete', actStart: 0, actFinish: 6 } : a.id === 'A3' ? { ...a, status: 'Complete', actStart: 6, actFinish: 15 } : a) };
  eq(finishTriples(prog).project.finish, { o: 16, ml: 19, p: 26 }, 'A1 and A3 done as planned: remaining triple 16 / 19 / 26');
  const pt0 = trendPoint(A20P, fixed), pt1 = trendPoint(prog, fixed);
  near(pt0.finishProb, 70, 1e-6, 'at the baseline the probability of the fixed target is the required 70 %');
  near(pt1.finishProb, 94.107, 0.01, 'after A1 and A3 finish as planned: 1 - (26 - 23.9689)^2 / 70 = 94.11 %');
  near(pt1.costProb, 89.72, 0.1, 'cost probability of the fixed R$10,478.67 target after the same progress = 89.7 %');
  eq([pt1.dataDate, pt1.model, typeof pt1.fingerprint, pt1.seed, pt1.iterations], [15, 'spider', 'string', null, null], 'a point carries data date, curve model, fingerprint (analytic: no seed)');
  ok(pt1.fingerprint !== pt0.fingerprint && trendPoint(prog, fixed).fingerprint === pt1.fingerprint, 'the fingerprint is stable and changes with the inputs');
  const tr = recreateTrends([{ label: 'Update 0', project: A20P }, { label: 'Update 1', project: prog }], fixed);
  eq(tr.map(p => p.label), ['Update 0', 'Update 1'], 'trends are re-created per version');
  ok(tr[1].finishProb > tr[0].finishProb, 'the trend rises when work finishes as planned');
});

await t('F63 critical schedule (end at the target, late finishes are target finishes)', () => {
  const c = criticalSchedule(A20P, { prob: 70, durations: 'exp' }), by = Object.fromEntries(c.rows.map(r => [r.id, r]));
  ok(c.ok, 'solves');
  near(c.target, 23.046, 1e-9, 'target 23.046 wd');
  eq(['A1', 'A2', 'A3', 'A4', 'A5'].map(id => by[id].targetFinish), [9, 22, 16, 22, 24], 'target finish (working days): A5 24, A3 24-2-6 = 16, A1 16-7 = 9, A4 22');
  eq(['A1', 'A2', 'A3', 'A4', 'A5'].map(id => by[id].tf), [5, 5, 5, 8, 5], 'total float = 24 - 19 = 5 wd on the critical path; A4 has 3 more');
  eq(['A1', 'A2', 'A3', 'A4', 'A5'].map(id => by[id].finish), [4, 17, 11, 14, 19], 'ML finish per activity');
  const o = criticalSchedule(A20P, { prob: 70, durations: 'opt' });
  eq(o.rows.map(r => r.tf), [12, 12, 12, 15, 12], 'optimistic durations: float 24 - 12 = 12 wd (A4 has 3 more)');
  eq(o.copy.activities.map(a => a.dur), [3, 4, 4, 1, 1], 'the copy carries the optimistic durations');
  ok(o.copy.name.endsWith('(critical schedule)') && !o.copy.activities.some(a => a.id === '__END__'), 'the copy is named and holds no helper activity');
  ok(o.copy.activities.every(a => a.cstr && a.cstr.type === 'FNLT'), 'every activity gets its target finish as an FNLT constraint');
  eq(c.applied.activities.map(a => a.dur), A20P.activities.map(a => a.dur), 'Apply keeps the project durations');
  eq(c.applied.activities.map(a => a.cstr.day), c.rows.map(r => r.lateDay), 'Apply sets each late finish day as the target finish');
  eq(E.solveCPM(c.applied).makespanWd, 19, 'the constrained project still schedules to 19 wd');
  eq(criticalSchedule(A20P, { target: 9999, durations: 'exp' }).ok, false, 'a target beyond the calendar horizon is refused');
});

await t('F43 / F63 export rows (seed, iterations, fingerprint, curve model per row)', () => {
  const ex = exportRows(targetRows(A20P, { prob: 70 }), { model: 'spider', seed: 42, iterations: 10000 });
  eq([ex.length, ex[0].model, ex[0].seed, ex[0].iterations], [6, 'spider', 42, 10000], 'one row per parameter, each with model / seed / iterations');
  ok(ex.every(r => /^[0-9a-f]{8}$/.test(r.fingerprint)) && new Set(ex.map(r => r.fingerprint)).size === ex.length, 'each row has its own 8-hex fingerprint');
  ok(exportRows(targetRows(A20P, { prob: 70 }), { model: 'tri' })[0].fingerprint !== ex[0].fingerprint, 'the fingerprint changes with the curve model');
  const csv = toCsv(ex).split('\n');
  eq([csv.length, csv[0]], [7, 'key,kind,name,prob,finishTarget,finishBuffer,costTarget,costBuffer,model,seed,iterations,fingerprint'], 'CSV: header + one line per row');
  ok(csv[1].startsWith('project,project,A20 SDPM example,70,23.05,4.05,10478.67,'), 'CSV values are rounded to 2 decimals: ' + csv[1].slice(0, 60));
  eq(toMarkdown(ex).split('\n').length, 8, 'Markdown: header, rule, six rows');
});

// ---------------------------------------------------------------- F66
const NW = nodeWorkers();
const chain14 = () => {
  const durs = [5, 4, 6, 7, 8, 6, 9, 8, 7, 6, 7, 8, 7, 10], H = 400;
  return { ...A20P, horizon: H, calendars: { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 3, H) }, ext: undefined,
    activities: durs.map((d, i) => ({ id: 'A' + (i + 1), name: 'Activity A' + (i + 1), dur: d, preds: i ? [{ id: 'A' + i, type: 'FS', lag: 0 }] : [], req: { EQ: 1 }, cal: 'wd5' })) };
};
const withSetup = (p, patch) => ({ ...p, ext: { ...(p.ext || {}), F66: { ...(p.ext && p.ext.F66), ...patch } } });
const run = (p, patch, workers = 1) => { const pl = M.payloadOf(withSetup(p, patch)); return M.runPayload(pl, { spawn: NW.spawn, workers }); };

await t('F66 setup, inputs and configuration', () => {
  const s = M.setupOf(A20P);
  eq([s.mode, s.base, s.iterations, s.seed, s.dist], ['sched', 'scenarios', 10000, 42, 'tri'], 'defaults: Scheduling, from the three scenarios, 10,000 iterations, seed 42, triangle');
  eq([M.setupOf(withSetup(A20P, { iterations: 50, mode: 'x', seed: 'abc' }))].map(x => [x.iterations, x.mode, x.seed]), [[100, 'sched', 42]], 'iterations clamp to 100.., an unknown mode falls back, a bad seed falls back');
  const { inputs } = M.inputsOf(A20P);
  eq(['A1', 'A2', 'A3', 'A4', 'A5'].map(id => [inputs[id].o, inputs[id].ml, inputs[id].p]), [[3, 4, 7], [4, 6, 11], [4, 7, 13], [1, 3, 5], [1, 2, 4]], 'inputs come from the Opt / ML / Pess versions of Risk scenarios');
  eq(Object.keys(M.inputsOf(withSetup(A20P, { select: ['A2'] })).inputs), ['A2'], 'the activity selection narrows the inputs');
  eq(M.inputsOf(setDur(A20P, 'opt', 'A1', 5)).skipped, [{ id: 'A1', reason: 'order' }], 'an activity whose opt exceeds its ML is skipped and reported');
  const tpl = M.inputsOf(withSetup(A20P, { base: 'template' })).inputs;
  eq([Object.keys(tpl).join(','), tpl.A4.o, tpl.A4.p], ['A1,A2,A3,A4', 2.7, 4.2], 'template 0.9 / 1.4 x ML, activities under 3 days left out');
  eq(M.inputsOf(withSetup(A20P, { base: 'manual', inputs: { A2: { o: 5, ml: 6, p: 9, dist: 'logn' } } })).inputs.A2.dist, 'logn', 'manual inputs keep their own distribution');
  const cfg = M.buildCfg(withSetup(A20P, { events: [{ id: 'E1', acts: ['A2', 'A4'], prob: 85, o: 1, ml: 2, p: 5, cost: 100 }], groups: [{ id: 'G1', acts: ['A2', 'A4'], rho: 0.6 }] }));
  eq([cfg.events[0].prob, cfg.groups.length, cfg.cost.items.A1.timeDep, cfg.cost.items.A2.timeDep], [0.85, 1, 1600, 2400], 'events percent -> fraction, groups kept, time-dependent cost = duration x R$400');
  eq(M.buildCfg(withSetup(A20P, { corr: { groups: false }, groups: [{ id: 'G1', acts: ['A2', 'A4'], rho: 0.6 }] })).groups, [], 'correlation groups unchecked: none passed');
  eq([M.FIELD_SUPPORT.volume, M.FIELD_SUPPORT.productivity, M.FIELD_SUPPORT.cost], ['none', 'none', 'derived'], 'volume and productivity are stated as not sampled');
});

await t('F66 results (A20, seeded, three modes)', async () => {
  const N = 4000, sched = await run(A20P, { iterations: N, seed: 7 }), none = await run(A20P, { iterations: N, seed: 7, mode: 'none' }), rcs = await run(A20P, { iterations: N, seed: 7, mode: 'rcs' });
  ok(sched.ok && none.ok && rcs.ok, 'all three modes run');
  const fs = M.finishWd(sched), fn = M.finishWd(none);
  ok(Math.min(...fs) >= 12 && Math.max(...fs) <= 35, 'every finish lies between the all-optimistic 12 wd and the all-pessimistic 35 wd');
  ok(fn.every((x, i) => x <= fs[i]), 'None (fixed critical path) never finishes later than Scheduling, iteration by iteration');
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  near(mean(fn), 22.0, 0.25, 'None mean = sum of the triangle means on A1-A3-A2-A5 = 14/3 + 8 + 7 + 7/3 = 22.0 wd');
  ok(mean(fs) >= mean(fn) && mean(fs) - mean(fn) < 0.3, 'Scheduling is never below None; the parallel branch A4 (1-5 d) rarely beats A2 (4-11 d), so the gap is small');
  eq(rcs.rc, true, 'RCS mode runs the resource-levelled iterations'); eq(sched.rc, false, 'Scheduling mode does not');
  eq([sched.crit.A1, sched.crit.A3, sched.crit.A5], [1, 1, 1], 'A1, A3, A5 are on every path: criticality 1');
  ok(sched.crit.A2 + sched.crit.A4 >= 1 && sched.crit.A2 > sched.crit.A4, 'A2 (6 d) is critical far more often than A4 (3 d)');
  eq(M.critText({ crit: { X: 0.212 }, iterations: 1000 }, 'X'), '212 of 1,000 = 0.212', 'criticality text as in the mock');
  eq(M.critText({ crit: { X: 0.5 }, iterations: 10000 }, 'X'), '5,000 of 10,000 = 0.500', 'thousands separators');
  const s = M.summary(sched);
  ok(s.p[10] <= s.p[50] && s.p[50] <= s.p[80] && s.p[80] <= s.p[90], 'P10 <= P50 <= P80 <= P90');
  eq(s.det, 19, 'the deterministic finish is 19 wd');
  const h = M.histogramWd(sched, 12);
  eq([h.reduce((a, b) => a + b.n, 0), h[h.length - 1].cum], [N, 1], 'histogram holds every iteration, cumulative ends at 1');
  const d = M.dataTable(sched);
  eq([d.length, d[0].slice(0, 3), M.dataFileName(sched)], [N + 1, ['iteration', 'finish_wd', 'cost'], 'mc-data-seed7-n4000.csv'], 'data table: header + one row per iteration; the file name carries the seed');
  eq(M.dataCsv(sched).split('\n').length, N + 1, 'CSV has the same rows');
  near(mean(Array.from(sched.cost)), 10000, 200, 'mean cost = R$400 x sum of the mean durations (4.67 + 6.33 + 8 + 3 + 2.33 = 25 d) = R$10,000');
  eq(M.tornado(sched, 'ssi')[0].id, 'A3', 'the SSI tornado ranks A3 (largest spread, always critical) first');
  eq(M.scatter(sched, 100).length, 100, 'scatter holds 100 points');
  const g = M.riskGantt(sched, A20P), a1 = g.find(r => r.id === 'A1'), a5 = g.find(r => r.id === 'A5');
  eq([a1.start, a1.finish, a1.crit, a5.finish], [0, 4, 1, 19], 'risk Gantt: deterministic bars in working days, criticality shading');
  ok(M.areas(sched, A20P)[0].n === 5, 'areas: one row per top-level phase');
  const again = await run(A20P, { iterations: N, seed: 7 }), other = await run(A20P, { iterations: N, seed: 8 });
  ok(again.fingerprint === sched.fingerprint && other.fingerprint !== sched.fingerprint, 'same seed -> same fingerprint, another seed -> another');
});

await t('F66 risk events: trigger chart, periods, common risks', async () => {
  const ev = { id: 'E1', acts: ['A2'], prob: 50, o: 1, ml: 2, p: 3, cost: 0 }, N = 2000;
  const r = await run(A20P, { iterations: N, seed: 3, events: [ev] });
  const tc = M.triggerChart(r)[0];
  near(tc.share, 0.5, 0.05, 'trigger chart: a 50 % event fires in about half the iterations');
  eq([tc.n, M.riskPeriods(r, A20P)[0].from, M.riskPeriods(r, A20P)[0].to], [N, 11, 17], 'risk period = the span of the linked activity (A2: 11 to 17 wd)');
  const s = withSetup(A20P, { events: [
    { id: 'E1', acts: ['A1', 'A2', 'A3'], prob: 85, o: 20, ml: 25, p: 30 }, { id: 'E2', acts: ['A4'], prob: 55, o: 2, ml: 3, p: 4 }, { id: 'E3', acts: ['A5'], prob: 65, o: 8, ml: 10, p: 12 }] });
  const c = M.commonRisks(M.setupOf(s));
  eq(c.map(x => [x.id, x.cls, x.impact, x.score, x.level, x.common]), [['E1', 'VH', 5, 20, 'upper', true], ['E3', 'H', 4, 12, 'average', false], ['E2', 'A', 2, 4, 'low', false]], 'class x impact: 85 % VH x 5 = 20 upper; 65 % H x 4 = 12 average; 55 % A x 2 = 4 low');
});

await t('F66 Risk menu: set project values, exchange with Three scenarios, delete', () => {
  const P = withSetup(chain14(), { base: 'template' }), r = M.setProjectValues(P, M.setupOf(P), 50);
  eq(r.changed.length, 12, 'P50 changes 12 durations (those with ML >= 6)');
  eq([r.changed.find(c => c.id === 'A7'), r.changed.find(c => c.id === 'A14')], [{ id: 'A7', from: 9, to: 10 }, { id: 'A14', from: 10, to: 11 }], 'A7 9 -> 10 and A14 10 -> 11 (triangle 0.9 / 1.4 x ML: P50 = 9.75 and 10.84)');
  eq(r.project.activities.find(a => a.id === 'A7').dur, 10, 'the project carries the new value');
  eq(P.activities.find(a => a.id === 'A7').dur, 9, 'the input project is untouched (pure)');
  eq(M.setProjectValues(P, M.setupOf(P), 50).changed.length, 12, 'repeatable');
  const ex = M.exportToScenarios(P, M.setupOf(P), { lo: 10, hi: 90 });
  eq([ex.project.ext.F60.opt.durs.A7, ex.project.ext.F60.pes.durs.A7], [9, 11], 'export to Three scenarios: A7 P10 = 8.74 -> 9, P90 = 11.33 -> 11');
  eq(M.inputsOf(ex.project, M.setupOf({ ...ex.project, ext: { F60: ex.project.ext.F60 } })).inputs.A7, { o: 9, ml: 9, p: 11, dist: 'tri', basis: 'scenarios' }, 'and importing them back gives the same three values');
  const del = M.deleteResults(M.setupOf(withSetup(A20P, { runs: [{}, {}, {}], trends: [{}, {}] })));
  eq([del.runs, del.trends, del.setup.runs, del.setup.trends], [3, 2, [], []], 'delete clears runs and trend points and reports the counts');
  eq(del.setup.events, [], 'inputs and events are kept');
  const v = M.viewStatus();
  eq([v.length, new Set(v.map(x => x.id)).size, v.filter(x => x.status === 'built').length, v.filter(x => x.status === 'partial').length, v.filter(x => x.status === 'missing').length], [11, 11, 7, 1, 3], 'View > Risk analysis: 11 entries, 7 built, 1 partial, 3 missing');
});

await t('F66 determinism: 1 = 4 = 8 workers', async () => {
  const pl = M.payloadOf(withSetup(A20P, { iterations: 1250, seed: 5, events: [{ id: 'E1', acts: ['A2'], prob: 40, o: 1, ml: 2, p: 4, cost: 0 }] }));
  const v = await M.verifyWorkers(pl, [1, 4, 8], { spawn: NW.spawn });
  ok(v.identical, 'the same P50 / P80 and result hash for 1, 4 and 8 workers');
  ok(/^seed 5 · 1,250 · blocks of 250 · 1 = 4 = 8 workers: identical P50\/P80, result hash [0-9a-f]{8}$/.test(M.determinismLine(v)), 'determinism line: ' + M.determinismLine(v));
  eq(M.payloadOf({ ...A20P, ext: { F66: { base: 'manual', inputs: {} } } }).error, 'noinputs', 'nothing to simulate is reported, not run');
});
NW.cleanup();

await t('F60 saved versions: CODE_opt / CODE_exp / CODE_pes, binding, factor generation', () => {
  const cuts = [{ id: 1, cutoff_date: '2009-07-16' }, { id: 2, cutoff_date: '2009-07-18' }];
  eq(scenarioVersionPlan(cuts, 'SDPM'), [{ which: 'opt', label: 'SDPM_opt', cutoff_date: '2009-07-19' }, { which: 'exp', label: 'SDPM_exp', cutoff_date: '2009-07-20' }, { which: 'pes', label: 'SDPM_pes', cutoff_date: '2009-07-21' }], 'three labels, the three days after the latest version');
  eq(scenarioVersionPlan([{ id: 1, cutoff_date: '2009-12-31' }], 'X').map(x => x.cutoff_date), ['2010-01-01', '2010-01-02', '2010-01-03'], 'dates roll over the year end');
  const rows = [{ id: 1, code: 'A', cutoffs: [{ id: 10 }] }, { id: 2, code: 'B', cutoffs: [{ id: 20 }] }];
  eq(bindVersion(rows, 1, 'opt', 10), { ok: true, versions: { opt: 10 } }, 'a version of the open project binds');
  eq(bindVersion(rows, 1, 'pes', 20), { ok: false, error: 'otherProject', project: 'B' }, 'a version of another project is refused (names it)');
  eq([bindVersion(rows, 1, 'pes', 99).error, bindVersion(rows, 1, 'zzz', 10).error], ['unknown', 'which'], 'unknown version / row refused');
  const plain = { ...A20P, ext: undefined }, g = generateFromFactors(plain, { lo: 0.5, hi: 2, minDur: 3 });
  eq([g.n, scenOf(g.project).opt.durs, scenOf(g.project).pes.durs], [4, { A1: 2, A2: 3, A3: 4, A4: 2 }, { A1: 8, A2: 12, A3: 14, A4: 6 }], 'factors 0.5 / 2 of ML 4 6 7 3 (A5 = 2 d is under the minimum and stays): opt 2 3 4 2, pes 8 12 14 6 (3.5 rounds to 4)');
});

await t('c09 strings: same keys in en and id, every key the windows use exists', async () => {
  await import('../src/i18n/ws/register.ts');
  const { default: S } = await import('../src/i18n/ws/c09.json', { with: { type: 'json' } });
  const fs = await import('node:fs');
  const ke = Object.keys(S.en).sort(), ki = Object.keys(S.id).sort();
  eq(ke, ki, 'en and id carry the same keys (' + ke.length + ')');
  ok(ke.every(k => /^ws\.(mc|scn|risk|tgt)\.[a-z0-9_A-Z]+$/.test(k)), 'keys are ws.<area>.<slug>');
  ok(ke.every(k => S.en[k] && S.id[k]), 'no empty string');
  const ph = (s) => (s.match(/\{[a-z]+\}/g) || []).sort().join();
  ok(ke.every(k => ph(S.en[k]) === ph(S.id[k])), 'same {placeholders} in both languages');
  const miss = new Set(), pre = new Set();
  for (const file of ['F66Window.tsx', 'F60Window.tsx', 'F43Window.tsx', 'F63Window.tsx']) {
    const src = fs.readFileSync(new URL('../src/workspace/windows/' + file, import.meta.url), 'utf8');
    for (const m of src.matchAll(/'(ws\.(?:mc|scn|risk|tgt)\.[A-Za-z0-9_]+)'( ?\+)?/g)) { if (m[2]) pre.add(m[1]); else if (!S.en[m[1]]) miss.add(m[1]); }
  }
  eq([...miss], [], 'every static key used by the windows is defined');
  ok([...pre].every(p => ke.some(k => k.startsWith(p))), 'every dynamic key prefix has entries: ' + [...pre].join(' '));
  for (const m of M.MODES) ok(S.en['ws.mc.mode_' + m] && S.en['ws.mc.mode_' + m + '_sub'], 'mode ' + m + ' has a label and a sub line');
  for (const v of M.viewStatus()) ok(S.en['ws.mc.view_' + v.id.replace(/[A-Z]/g, c => '_' + c.toLowerCase())], 'view entry ' + v.id + ' has a label');
});

// ============================================================================================================ F60 Risk menu (SP-09-06 / SP-09-10)
import { RISK_MENU, RISK_HOTKEYS, riskKeyAction, riskMenuEntry } from '../src/workspace/logic/riskMenu.js';
import { loadFeatures } from './lib-workspace.mjs';
await t('F60 Risk menu: six entries routed to the existing windows, two hotkeys', async () => {
  eq(RISK_MENU.map(m => m.id), ['settings', 'analyze', 'success', 'trends', 'sync', 'delete'], 'Settings, Analyze, Success probability, Re-create trends, Synchronize, Delete results');
  eq(RISK_HOTKEYS, ['Ctrl+,', 'Ctrl+R'], 'Ctrl+, and Ctrl+R');
  const feats = (await loadFeatures()).map(f => f.d), ids = new Set(feats.map(f => f.id));
  ok(RISK_MENU.every(m => m.target.local || ids.has(m.target.open)), 'every route lands on a registered feature');
  eq([riskMenuEntry('settings').target.open, riskMenuEntry('analyze').target.open, riskMenuEntry('success').target, riskMenuEntry('trends').target.open], ['F66', 'F43', { open: 'F43', props: { tab: 'value' } }, 'F63'], 'routes');
  eq(riskMenuEntry('delete').target.props.menu, 'delete', 'delete goes to the confirm step of F66, never deletes silently');
  const f60 = feats.find(f => f.id === 'F60');
  eq(f60.hotkeys, ['Ctrl+,', 'Ctrl+R'], 'F60 descriptor registers both hotkeys');
  eq([riskKeyAction({ ctrlKey: true, key: ',' }), riskKeyAction({ ctrlKey: true, key: 'r' }), riskKeyAction({ metaKey: true, key: 'R' }), riskKeyAction({ ctrlKey: true, code: 'Comma', key: ';' })], ['settings', 'analyze', 'analyze', 'settings'], 'key matching');
  eq([riskKeyAction({ key: 'r' }), riskKeyAction({ ctrlKey: true, altKey: true, key: 'r' }), riskKeyAction({ ctrlKey: true, shiftKey: true, key: 'r' }), riskKeyAction(null)], [null, null, null, null], 'no Ctrl, Alt or Shift variants do nothing');
});

// ============================================================================================================ F60 majors: books, synchronize to new versions, goal summary
await t('F60 generate from books: multiplier on the day grid (hand computed)', () => {
  const base = { ...A20P, ext: undefined };            // ML 4 6 7 3 2
  const r = generateFromBooks(base, { opt: { mult: 0.5 }, pes: { mult: 2 } });
  eq(variantProject(r.project, 'opt').activities.map(a => a.dur), [2, 3, 4, 2, 1], 'opt = round(ML x 0.5): 2, 3, 3.5 -> 4, 1.5 -> 2, 1 (never 0 for work)');
  eq(variantProject(r.project, 'pes').activities.map(a => a.dur), [8, 12, 14, 6, 4], 'pes = ML x 2');
  eq(r.project.activities.map(a => a.dur), [4, 6, 7, 3, 2], 'ML is untouched without an ML book');
  eq([r.changed.opt.length, r.changed.pes.length, r.problems], [5, 5, []], 'five activities change in each version');
  const same = generateFromBooks(base, { opt: { mult: 1 }, pes: { mult: 1 } });
  eq([same.changed.opt, same.changed.pes], [[], []], 'x 1.00 changes nothing');
  eq(generateFromBooks({ ...base, activities: base.activities.map(a => (a.id === 'A1' ? { ...a, status: 'Complete' } : a)) }, { opt: { mult: 0.5 }, pes: { mult: 2 } }).changed.opt.includes('A1'), false, 'a finished activity is history');
  // with norm books: N1 960 m3 by EXC x 2; the book sets the productivity, the duration follows, then the multiplier
  const E0 = E.buildConstruction();
  const act = (id, dur, req) => ({ id, name: id, dur, preds: [], req, cal: 'wd5' });
  let p = { ...E0, activities: [act('N1', 5, { EXC: 2 }), act('N2', 5, {})], ext: undefined };
  p = RM.setAssignment(p, 'N1|r|EXC', { typeKey: 'ZEM_EX', unit: 'm3' }).project; p = RM.setVolume(p, 'N1', 960, 'm3').project;
  const book = (code, v) => NB.newBook({ code, kind: 'productivity', rows: [{ key: 'ZEM_EX', value: v, unit: 'm3/h' }] });
  const g = generateFromBooks(p, { opt: { book: book('OPT', 40), mult: 0.5 }, pes: { book: book('PES', 16), mult: 1.5 } });
  eq(g.problems, [], 'books pass the gate');
  eq([variantProject(g.project, 'opt').activities.map(a => a.dur), variantProject(g.project, 'pes').activities.map(a => a.dur)], [[1, 5], [6, 5]], 'N1: 960/(40x2) = 12 h = 2 d x 0.5 = 1; 960/(16x2) = 30 h = 4 d x 1.5 = 6; N2 has no norm and stays 5');
  const pv = bookPreview(p, { opt: { book: book('OPT', 40), mult: 0.5 }, pes: { book: book('PES', 16), mult: 1.5 } }, 'N1');
  eq(pv.map(x => [x.which, x.before, x.after]), [['opt', 5, 1], ['exp', 5, 5], ['pes', 5, 6]], 'A7-style preview of one activity: before -> after');
  eq(generateFromBooks(p, { opt: { book: { ...book('X', 1), code: '' }, mult: 1 }, pes: {} }).problems.length > 0, true, 'a bad book is reported, nothing generated from it');
  const ml = generateFromBooks(p, { exp: { book: book('ML', 32) } });
  eq([ml.project.activities.find(a => a.id === 'N1').dur, ml.mlChanged], [2, ['N1']], 'an ML book is applied to the open version: 960/(32x2) = 15 h = 2 d');
});

await t('F60 synchronize writes new Opt / Pess versions, report and untouched scenario values', () => {
  const src = { ...A20P, ext: undefined, dataDate: 5, activities: A20P.activities.map(a => (a.id === 'A1' ? { ...a, status: 'Complete', actStart: 0, actFinish: 3, remain: 0 } : a)) };
  const plan = syncVersionsPlan([{ id: 1, label: 'TUT1_opt', cutoff_date: '2024-07-15' }, { id: 2, label: 'TUT1_pes', cutoff_date: '2024-07-15' }, { id: 3, label: 'Update 1', cutoff_date: '2024-07-15' }], 'TUT1');
  eq(plan.map(x => [x.which, x.label, x.cutoff_date]), [['opt', 'TUT1_opt Update 2', '2024-07-16'], ['pes', 'TUT1_pes Update 2', '2024-07-17']], 'labels count the existing versions; each scenario takes its own free data date');
  eq(syncVersionsPlan([], 'TUT1').map(x => x.label), ['TUT1_opt Update 1', 'TUT1_pes Update 1'], 'first time: Update 1');
  const r = syncVersions(src, A20P);
  eq(Object.keys(r.versions), ['opt', 'pes'], 'a new project per scenario');
  eq(r.versions.opt.project.activities.find(a => a.id === 'A1').status, 'Complete', 'actuals copied into the opt version');
  eq(r.versions.opt.project.activities.map(a => a.dur), [3, 4, 4, 1, 1], 'scenario durations kept in the opt version');
  eq(r.versions.pes.project.activities.map(a => a.dur), [7, 11, 13, 5, 4], 'scenario durations kept in the pes version');
  eq(r.versions.opt.project.dataDate, 5, 'the data date is copied');
  eq(r.rows[0], { item: 'dataDate', what: 'dataDate', value: '5', was: '0', versions: ['opt', 'pes'] }, 'first report row: data date, copied to both');
  ok(r.rows.some(x => x.item === 'A1' && x.versions.join() === 'opt,pes' && /status/.test(x.what)), 'A1 actuals copied to opt and pes');
  ok(r.untouched.some(x => /A2/.test(x)) && /opt/.test(r.untouched.join()), 'untouched scenario-specific durations are listed');
  ok(A20P.activities.every(a => a.status !== 'Complete'), 'the open project is not mutated');
});

await t('F60 goal summary: buffers between the plans (A20 hand computed)', () => {
  const three = threeVersions(A20P), g = goalSummary(three, 'A20');
  eq([g.optLabel, g.optWd, g.time.wd, g.range.wd, g.cost.amount, g.cost.ml, g.cost.opt], ['A20_opt', 12, 7, 16, 3600, 8800, 5200], 'works to opt 12 wd; ML-OPT 19-12 = 7 wd; PES-ML 35-19 = 16 wd; cost buffer 8800-5200');
  eq(goalSummary({ ...three, opt: { ok: false } }, 'A20'), null, 'no summary when a version cannot be evaluated');
});

// ============================================================================================================ F43 parameter picker (SP-09-02)
await t('F43 parameter picker: groups, chosen list at 75 %, calculation of the chosen parameters (A20 hand computed)', () => {
  const base = { ...A20P };
  const g = parameterGroups(base);
  eq(g.map(x => x.id), ['general', 'components', 'centres', 'materials', 'matcentres', 'matsets', 'userfields'], 'seven groups');
  eq([g[0].items.map(i => i.id), g[1].items[0].id], [['dur_remaining', 'dur_cum', 'start', 'finish'], 'cost'], 'General has the four duration / date parameters; Total Cost leads the cost group');
  ok(g[0].items.every(i => i.calc) && g[1].items[0].calc, 'they can be calculated');
  const rich = { ...base, activities: base.activities.map((a, i) => (i === 0 ? { ...a, uf: { kg: 5 } } : a)), ext: { ...base.ext, F59: { materials: [{ id: 'M1', name: 'Cement', unit: 't' }], sets: [{ id: 'S1', name: 'Kit' }], centres: [{ id: 'G1', name: 'Site store' }] } } };
  const gr = parameterGroups(rich);
  eq([gr[3].items.map(i => i.label), gr[4].items.map(i => i.label), gr[5].items.map(i => i.label), gr[6].items.map(i => i.label)], [['Cement'], ['Site store'], ['Kit'], ['kg']], 'materials, material centres, sets and user fields come from the project data');
  ok([...gr[3].items, ...gr[5].items, ...gr[6].items].every(i => i.calc === true), 'they are calculated per version (test:risk-parity has the numbers)');
  eq(DEFAULT_CHOSEN.map(c => [c.id, c.prob]), [['dur_cum', 75], ['finish', 75], ['cost', 75]], 'chosen by default: Duration [Cumulative], Finish, Total Cost at 75 %');
  eq(cleanChosen(base, [{ id: 'finish', prob: 150 }, { id: 'finish', prob: 10 }, { id: 'nope' }, { id: 'start' }]), [{ id: 'finish', prob: 100 }, { id: 'start', prob: 75 }], 'clamped to 0-100, a parameter once, unknown dropped, new at 75');
  eq(addChosen(base, [], 'mat:zz').length, 0, 'an unknown parameter is not added');
  eq(removeChosen([{ id: 'a' }, { id: 'b' }], 'a'), [{ id: 'b' }], 'remove');
  const st = startTriples(base);
  eq([st.acts.A1, st.acts.A3, st.acts.A2, st.acts.A5], [{ o: 0, ml: 0, p: 0 }, { o: 3, ml: 4, p: 7 }, { o: 7, ml: 11, p: 20 }, { o: 11, ml: 17, p: 31 }], 'start (cumulative wd) of A1, A3, A2, A5 in opt / ML / pess');
  const rows = calcRows(base, [{ id: 'start', prob: 100 }, { id: 'dur_remaining', prob: 0 }, { id: 'cost', prob: 100 }, { id: 'mat:M1', prob: 50 }], { model: 'tri' });
  const A3 = rows.find(r => r.key === 'act:A3'), P = rows[0];
  eq([A3.params.start.target, A3.params.start.plan, A3.params.start.buffer], [7, 4, 3], 'A3 start at 100 % on the triangle = pessimistic 7, plan 4, buffer 3');
  eq([A3.params.dur_remaining.target, A3.params.dur_remaining.plan], [4, 7], 'A3 duration at 0 % = optimistic 4, plan 7');
  eq([P.params.cost.target, P.params.cost.plan], [16000, 8800], 'project cost at 100 % = 16,000; plan 8,800');
  eq(Object.keys(P.params), ['start', 'dur_remaining', 'cost'], 'a parameter that cannot be calculated is not in the rows');
  eq([P.params.dur_remaining.tp], [{ o: 12, ml: 19, p: 35 }], 'project duration remaining = finish - start = 12 / 19 / 35');
  const rep = analysisReport(base, [{ id: 'finish', prob: 70 }, { id: 'mat:M1', prob: 75 }, { id: 'uf:kg' }], calcRows(base, [{ id: 'finish', prob: 70 }]));
  eq([rep.versions, rep.project, rep.phases, rep.activities, rep.calculated], [3, 1, 0, 5, ['finish']], 'report: 3 versions, project, phases, activities, what was calculated');
  const noMat = analysisReport(rich, [{ id: 'mat:M1', prob: 75 }], calcRows(rich, [{ id: 'finish', prob: 70 }]));
  eq([noMat.calculated, noMat.warnings.some(w => w.code === 'not_calculated')], [['mat:M1'], false], 'a material is calculated now: no "not calculated" warning (test:risk-parity)');
  const bad = analysisReport({ ...base, ext: { F60: { opt: { durs: { A1: 9 }, add: [], remove: [] } } } }, [], []);
  ok(bad.warnings.some(w => w.code === 'order' && w.ids.includes('A1')), 'optimistic above most likely is a warning');
  ok(itemOf(g, 'start').group === 'general', 'itemOf finds the group');
});

// ============================================================================================================ F63 buffer table (SP-09-05)
await t('F63 buffer table: reserve and buffer versus optimistic per activity, phase and project; critical share (A20 hand computed)', () => {
  const rows = bufferTable(A20P, { prob: 100, model: 'tri' }), by = Object.fromEntries(rows.map(r => [r.key, r]));
  eq(rows.length, 1 + 5, 'project and five activities (A20 has no phases)');
  const P = by.project;
  eq([P.probable, P.target, P.reserve, P.optimistic, P.bufferVsOpt], [19, 35, 16, 12, 23], 'project: probable 19, target 35 (100 % on the triangle), reserve 16, buffer vs optimistic 35 - 12 = 23');
  eq([P.costProbable, P.costTarget, P.costReserve, P.costBufferVsOpt], [8800, 16000, 7200, 10800], 'cost: 8,800 / 16,000 / 7,200 / 16,000 - 5,200');
  eq([by['act:A3'].probable, by['act:A3'].target, by['act:A3'].reserve, by['act:A3'].bufferVsOpt], [11, 20, 9, 13], 'A3 finishes at 11 (ML), 20 (pess), 7 (opt = 3 + 4): reserve 9, buffer vs optimistic 20 - 7 = 13');
  const crit = ['A1', 'A3', 'A2', 'A5'], dur = { A1: 4, A3: 7, A2: 6, A5: 2 };
  for (const id of crit) near(by['act:' + id].share, 16 * dur[id] / 19, 1e-9, id + ' takes ' + dur[id] + '/19 of the 16 wd reserve');
  eq(by['act:A4'].share, null, 'A4 has float: no share');
  near(crit.reduce((sum, id) => sum + by['act:' + id].share, 0), 16, 1e-9, 'the shares add up to the project reserve');
  eq(by.project.consumed, null, 'without fixed targets nothing is consumed');
  const fx = fixTargets(A20P, { prob: 70, model: 'tri' }), withFx = bufferTable(A20P, { prob: 70, model: 'tri', fixed: fx });
  eq([withFx[0].consumed], [0], 'at the baseline nothing is consumed: 0 %');
});

// ============================================================================================================ F66 UI parts that need no kernel change
import c09 from '../src/i18n/ws/c09.json' with { type: 'json' };
await t('F66 setup: Defaults patch, per-field distribution kept (not applied), RCS text matches the payload', () => {
  const x = M.setupOf({ ...A20P, ext: { F66: { fieldDist: { volume: 'logn', bogus: 'tri', productivity: 'zzz' }, dist: 'pert', iterations: 500, seed: 9, events: [{ id: 'R1', acts: ['A1'], prob: 30, o: 1, ml: 2, p: 3, cost: 0 }] } } });
  eq(x.fieldDist, { volume: 'logn' }, 'only a known field with a known distribution is kept');
  const d = { ...x, ...M.DEFAULTS_PATCH() };
  eq([d.dist, d.iterations, d.seed, d.mode, d.base, d.fieldDist, d.events.length], ['tri', 10000, 42, 'sched', 'scenarios', {}, 1], 'defaults reset the run settings and keep the events the user built');
  ok(!/not available/i.test(c09.en['ws.mc.mode_rcs_sub']) && !/belum tersedia/i.test(c09.id['ws.mc.mode_rcs_sub']), 'the RCS text no longer says it is not available');
  const pl = M.payloadOf(A20P, { ...M.setupOf(A20P), mode: 'rcs' });
  eq(pl.opts.rc, true, 'RCS mode passes rc to the simulator');
  ok(/not sampled by the simulator/.test(c09.en['ws.mc.f_note']) && /kernel/.test(c09.en['ws.mc.f_note']), 'the field note says why Volume and Productivity are not sampled');
});

// ============================================================================================================ F43 A20 regression fixture card (SP-09-14)
await t('F43 A20 fixture: six hard checks pass, differences from the book are tracked with both numbers', () => {
  const f = a20Fixture(E);
  eq([f.hard, f.passed], [6, 6], '6 of 6 hard checks pass: durations 4/6/7/3/2, finishes 12 / 19 / 35, 70 % target 23.046, reserve 4.05');
  eq(f.checks.map(c => c.id), ['durations', 'ml_finish', 'opt_finish', 'pes_finish', 'target70', 'time_reserve'], 'the checks');
  eq(f.tracked.map(x => x.id), ['p23', 'p25', 'cost_target'], 'tracked: P(23 d), P(25 d), cost target');
  near(f.tracked[0].here, 69.7, 0.05, 'P(23 d) here 69.7 %'); near(f.tracked[0].book, 71.6, 1e-9, 'book 71.6 %'); near(f.tracked[0].diff, -1.9, 0.06, 'difference -1.9 points (as the board)');
  near(f.tracked[1].here, 81.3, 0.05, 'P(25 d) here 81.3 %'); near(f.tracked[1].diff, 1.3, 0.06, 'difference +1.3 points');
  near(f.tracked[2].here, 10478.67, 0.01, 'cost target here 10,478.67 against the board 10,488.64: tracked, not hidden');
  near(f.costBuffer, 1678.67, 0.01, 'cost reserve');
});

console.log(`\ntest-ws-c09: ${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
