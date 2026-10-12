// Risk completeness (PRD 14: RSK-002, RSK-005, RSK-007; gap W-46): F43 three-point values of cost components, cost centres, materials,
// material sets, material centres and numeric user fields per project / phase / activity; cost buffers and phase consumption of the fixed
// targets (F63); the success-probability trend pane of the Gantt. Hand-computed on one small network, no client data.
//
// Network (5-day week, 8 h day): A 4 wd (P1) -> B 6 wd (P1 / S1) and C 2 wd (P2). Opt A2 B4 C1, pess A6 B10 C3 plus D 2 wd (P2) after A that
// exists only in the pessimistic version. One resource at 100 per day on every activity: RES cost = 100 x duration.
//   ML finish 10 wd, opt 6, pess 16. Costs ML 1,200, opt 700, pess 2,100.
// Optional real-export gate: skipped (the Spider risk run is GUI-only, PRD G-06).
import * as E from '../src/engine/engine.js';
import { setDur, addActivity } from '../src/workspace/logic/riskScenarios.js';
import { parameterGroups, calcRows, cleanChosen, analysisReport } from '../src/workspace/logic/riskParams.js';
import { bufferTable, fixTargets, bufferState, recreateTrends, trendPoint } from '../src/workspace/logic/riskTargets.js';
import { scenarioTrendPanel, probTrendPanel } from '../src/workspace/logic/ganttPanes.js';
import { PANELS } from '../src/analysis/gantt/settings.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, m + (Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b} +/- ${tol}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

const H = 160, L = (id) => ({ id, type: 'FS', lag: 0 });
const act = (id, dur, wbs, preds, uf) => ({ id, name: 'Activity ' + id, dur, wbs, preds: preds.map(L), req: { EQ: 1 }, cal: 'wd5', ...(uf ? { uf } : {}) });
const HPD = 8;
const material = (id, name) => ({ id, code: id, name, unit: 't' });
function build() {
  let p = {
    key: 'rk', name: 'Risk net', unit: 'wd', horizon: H, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 3, H) },
    resources: [{ id: 'EQ', name: 'Team', cap: 10, rate: 100 }], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'R$',
    activities: [act('A', 4, 'P1', [], { kg: 5 }), act('B', 6, 'P1 / S1', ['A'], { kg: 3 }), act('C', 2, 'P2', ['A'])],
    ext: {
      F32: { v: 1, components: [
        { id: 'RES', code: 'RES', name: 'Rate card', basis: 'hour', unitCost: 0, system: 'res' },
        { id: 'C1', code: 'EXTRA', name: 'Extra per day', basis: 'wd', unitCost: 10, system: null }], entries: [{ id: 'E1', comp: 'C1', kind: 'activity', obj: 'B' }] },
      F58: { v: 1, centres: [
        { id: 'G1', code: 'LAB', name: 'Labour', members: [{ type: 'component', id: 'RES' }] },
        { id: 'G2', code: 'OTH', name: 'Other', members: [{ type: 'component', id: 'C1' }] },
        { id: 'G3', code: 'TOT', name: 'Total', derived: [{ centre: 'G1', sign: 1 }, { centre: 'G2', sign: 1 }] }] },
      F59: { v: 1, materials: [material('M1', 'Cement'), material('M2', 'Sand')], sets: [{ id: 'S1', code: 'S1', name: 'Kit', members: ['M1', 'M2'] }], centres: [{ id: 'G1', code: 'G1', name: 'Store', members: ['M1'] }],
        entries: [{ id: 'N1', kind: 'activity', obj: 'A', mat: 'M1', mode: 'fixed', qty: 10 }, { id: 'N2', kind: 'activity', obj: 'B', mat: 'M1', mode: 'hour', rate: 2 }, { id: 'N3', kind: 'activity', obj: 'C', mat: 'S1', mode: 'fixed', qty: 3 }] },
    },
  };
  for (const [w, d] of [['opt', { A: 2, B: 4, C: 1 }], ['pes', { A: 6, B: 10, C: 3 }]]) for (const [id, n] of Object.entries(d)) p = setDur(p, w, id, n);
  return addActivity(p, 'pes', act('D', 2, 'P2', ['A'], { kg: 7 }));
}
const P = build();
const tpOf = (rows, key, id) => rows.find(r => r.key === key).params[id].tp;
const at = (rows, id, keys) => keys.map(k => { const r = rows.find(x => x.key === k).params[id]; return r ? [r.tp.o, r.tp.ml, r.tp.p] : null; });

await t('F43: cost components, centres, materials, sets, material centres and user fields have O / ML / P per project, phase and activity', () => {
  const g = parameterGroups(P);
  eq(g.flatMap(x => x.items).map(i => i.id).filter(id => id !== 'cost' && !/^(dur_|start|finish)/.test(id)), ['comp:RES', 'comp:C1', 'centre:G1', 'centre:G2', 'centre:G3', 'mat:M1', 'mat:M2', 'matcentre:G1', 'matset:S1', 'uf:kg'], 'the picker lists the project data');
  ok(g.every(x => x.items.every(i => i.calc)), 'every listed parameter can be calculated');
  const ids = ['comp:RES', 'comp:C1', 'centre:G1', 'centre:G3', 'mat:M1', 'mat:M2', 'matset:S1', 'matcentre:G1', 'uf:kg'];
  const rows = calcRows(P, ids.map(id => ({ id, prob: 100 })), { model: 'tri' });
  // RES = 100 x duration: A 200/400/600, B 400/600/1000, C 100/200/300, D (pess only) 200
  eq(at(rows, 'comp:RES', ['act:A', 'act:B', 'act:C', 'act:D']), [[200, 400, 600], [400, 600, 1000], [100, 200, 300], null], 'RES per activity; D exists in one version only: no three-point value');
  eq(at(rows, 'comp:RES', ['wbs:P1', 'wbs:P1 / S1', 'wbs:P2', 'project']), [[600, 1000, 1600], [400, 600, 1000], [100, 200, 500], [700, 1200, 2100]], 'RES per phase (children roll up, D counts in the pessimistic P2) and project');
  eq(at(rows, 'comp:C1', ['act:B', 'wbs:P1', 'wbs:P2', 'project']), [[40, 60, 100], [40, 60, 100], [0, 0, 0], [40, 60, 100]], 'a per-day component: 10 x B duration; a phase without it is 0, not missing');
  eq(at(rows, 'centre:G1', ['act:B', 'project']), [[400, 600, 1000], [700, 1200, 2100]], 'centre Labour = the RES lines');
  eq(at(rows, 'centre:G3', ['act:B', 'wbs:P1', 'project']), [[440, 660, 1100], [640, 1060, 1700], [740, 1260, 2200]], 'derived centre Total = Labour + Other');
  // M1: A fixed 10; B 2 per hour x 8 h x duration (64/96/160); C 3 from the kit
  eq(at(rows, 'mat:M1', ['act:A', 'act:B', 'act:C', 'wbs:P1', 'project']), [[10, 10, 10], [64, 96, 160], [3, 3, 3], [74, 106, 170], [77, 109, 173]], 'material consumption (quantity), hour-driven ones follow the duration');
  eq(at(rows, 'mat:M2', ['act:C', 'project']), [[3, 3, 3], [3, 3, 3]], 'a kit entry feeds every member');
  eq(at(rows, 'matset:S1', ['project']), [[80, 112, 176]], 'material set = its members together');
  eq(at(rows, 'matcentre:G1', ['project']), [[77, 109, 173]], 'material centre = its members together');
  eq(at(rows, 'uf:kg', ['act:A', 'act:C', 'act:D', 'wbs:P2', 'project']), [[5, 5, 5], [0, 0, 0], null, [0, 0, 7], [8, 8, 15]], 'numeric user field summed; D carries 7 in the pessimistic version only');
  const m = rows.find(r => r.key === 'project').params['comp:RES'];
  eq([m.target, m.plan, m.buffer], [2100, 1200, 900], 'at 100 % the triangle target is the pessimistic value; buffer = target - plan');
  const r50 = calcRows(P, [{ id: 'mat:M1', prob: 0 }], { model: 'tri' }).find(r => r.key === 'project').params['mat:M1'];
  eq([r50.target, r50.plan], [77, 109], 'at 0 % the target is the optimistic value');
  const rep = analysisReport(P, ids.map(id => ({ id })), rows);
  eq([rep.calculated.length, rep.warnings.filter(w => w.code === 'not_calculated').length], [ids.length, 0], 'the report no longer warns "not calculated" for them');
  eq(cleanChosen(P, [{ id: 'uf:kg' }, { id: 'uf:nope' }]).map(c => c.id), ['uf:kg'], 'an unknown user field is still dropped');
});

await t('F43: a project without that data adds no rows and costs nothing', () => {
  const bare = { ...P, ext: {} };
  const rows = calcRows(bare, [{ id: 'finish', prob: 75 }, { id: 'cost', prob: 75 }], { model: 'tri' });
  eq(Object.keys(rows[0].params), ['finish', 'cost'], 'general parameters only');
  eq(parameterGroups(bare).slice(2).map(x => x.items.length), [0, 0, 0, 0, 1], 'centres and materials are empty; only the user field of the activities remains');
});

const slip = (p, id, dur) => ({ ...p, activities: p.activities.map(a => (a.id === id ? { ...a, dur } : a)) });
await t('F63 buffers: time and cost, per activity / phase / project (hand computed)', () => {
  const rows = bufferTable(P, { prob: 100, model: 'tri' }), by = Object.fromEntries(rows.map(r => [r.key, r]));
  eq([by.project.probable, by.project.target, by.project.reserve, by.project.bufferVsOpt], [10, 16, 6, 10], 'project time: probable 10, target 16, reserve 6, vs optimistic 10');
  eq([by.project.costProbable, by.project.costTarget, by.project.costReserve, by.project.costBufferVsOpt], [1200, 2100, 900, 1400], 'project cost: 1,200 / 2,100 / reserve 900 / vs optimistic 1,400');
  eq([by['wbs:P1'].costReserve, by['wbs:P1'].costBufferVsOpt, by['wbs:P2'].costReserve], [600, 1000, 300], 'cost buffers of the phases (children included)');
  eq([by['act:B'].reserve, by['act:B'].costReserve, by['act:B'].costBufferVsOpt], [6, 400, 600], 'cost buffer of an activity: pessimistic 1000 - 600; vs optimistic 1000 - 400');
});

await t('F63 buffer consumption of fixed targets: project and phases, time and cost (hand computed)', () => {
  const fixed = fixTargets(P, { prob: 100, model: 'tri' });
  eq([fixed.targets.project.finish, fixed.targets.project.cost, fixed.targets['wbs:P1'].cost, fixed.targets['wbs:P2'].finish], [16, 2100, 1600, 9], 'targets fixed at the baseline: project 16 wd / 2,100, P1 cost 1,600, P2 finish 9');
  const s0 = bufferState(fixed, P);
  eq([s0.finish.consumed, s0.finish.state, s0.cost.consumed, s0.cost.state], [0, 'ok', 0, 'ok'], 'nothing used at the baseline');
  const B9 = slip(P, 'B', 9); // ML finish 13 (+3 of the 6 wd buffer), cost 1,500 (+300 of 900)
  const s1 = bufferState(fixed, B9), sP1 = bufferState(fixed, B9, 'wbs:P1'), sP2 = bufferState(fixed, B9, 'wbs:P2');
  eq([s1.finish.consumed, s1.finish.state, s1.finish.remaining], [50, 'watch', 3], 'project time: 3 of 6 wd used = 50 % = watch (the limit is inclusive), 3 wd left');
  near(s1.cost.consumed, 100 / 3, 1e-9, 'project cost: 300 of 900 used = 33.3 %'); eq(s1.cost.state, 'ok', 'cost state ok below 50 %');
  eq([sP1.cost.consumed, sP1.cost.state, sP1.cost.remaining], [50, 'watch', 300], 'phase P1 cost: 300 of 600 used, 300 left');
  eq([sP2.finish.consumed, sP2.cost.consumed], [0, 0], 'phase P2 untouched: 0 %');
  const B14 = bufferState(fixed, slip(P, 'B', 14));
  eq([B14.finish.state, Math.round(B14.finish.consumed), B14.finish.remaining], ['over', 133, -2], 'ML finish 18 against the target 16: 133 %, over, 2 wd past the target');
  const rows = bufferTable(B9, { prob: 100, model: 'tri', fixed });
  eq([rows.find(r => r.key === 'project').consumed, rows.find(r => r.key === 'wbs:P1').costConsumed], [50, 50], 'the F63 buffer table carries the same consumption');
});

await t('Gantt lower pane: success-probability trend per version (RSK-007)', () => {
  ok(PANELS.includes('trendprob'), 'the pane is a choice of the lower panes');
  eq(probTrendPanel(P).note, 'no success probability', 'no stored trend: the pane says so');
  const fixed = fixTargets(P, { prob: 75 });
  const pts = recreateTrends([{ label: 'v1', project: P }, { label: 'v2', project: slip(P, 'B', 9) }, { label: 'v3', project: slip(P, 'B', 14) }], fixed);
  near(pts[0].finishProb, 75, 1e-6, 'a target fixed at 75 % scores 75 % at the baseline');
  ok(pts[1].finishProb < pts[0].finishProb && pts[2].finishProb < pts[1].finishProb, 'a later finish lowers the chance of meeting the target');
  const panel = probTrendPanel({ ...P, ext: { ...P.ext, F63: { fixed, trends: pts } } });
  eq(panel.series.map(s => s.name), ['Dates', 'Costs'], 'two series: dates and costs');
  eq(panel.series[0].pts.map(q => q.label), ['v1', 'v2', 'v3'], 'one point per version');
  eq(panel.series[0].pts.map(q => q.v), pts.map(q => q.finishProb), 'plotted as the probability in percent');
  eq(panel.series[1].pts.map(q => q.v), pts.map(q => q.costProb), 'costs likewise');
  eq([panel.max, panel.unit, panel.indexed], [100, '%', true], 'a fixed 0-100 axis');
  const one = probTrendPanel({ ...P, ext: { F63: { fixed, trends: [pts[0]] } } });
  ok(one.series.every(s => s.point), 'a single version is drawn as a point');
  ok(scenarioTrendPanel(P).series.length === 2, 'the duration / expenses pane is unchanged');
});

console.log(`\ntest-risk-parity: ${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
