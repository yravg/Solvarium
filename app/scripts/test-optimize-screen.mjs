// G32 Optimize screen cores: axes (O-03), clustering (O-04), filter (O-09), favourite (O-07), metrics table + CSV (O-08),
// two-solution compare (O-08), solution metrics (O-06) and optimize across plans (D-10). Every expected figure is worked by hand in the comments.
import * as E from '../src/engine/engine.js';
import { findSolutions, solutionProject } from '../src/agent/workflow/explore.js';
import {
  DEFAULT_AXES, axisChoices, axisValue, normalizeAxes, solutionType, clusterNear, clusterLabel, filterSolutions, setFavourite,
  metricsTable, toCsv, compareTwo, movedActivities, rangeSummary,
} from '../src/analysis/optimize/solutionSet.js';
import { metricsOf, scoreSolution, optimizeAcrossPlans, scoreTargeted } from '../src/analysis/optimize/solutionMetrics.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  got ${JSON.stringify(a)} want ${JSON.stringify(b)}`));
const near = (a, b, m) => ok(Math.abs(a - b) < 1e-9, m + (Math.abs(a - b) < 1e-9 ? '' : `  got ${a} want ${b}`));

// ---- O-03 axes ----
console.log('axes');
eq(DEFAULT_AXES, { x: 'calendarDays', y: 'cost' }, 'default: calendar days across, total cost up');
const ch = axisChoices([{ id: 'M1', name: 'Handover' }]);
eq(ch.x, ['calendarDays', 'workingDays', 'endDate', 'expectedValue', 'sdpmSuccessProb', 'totalPDrag', 'ms:M1'], 'horizontal choices include VBP metrics and end with one per milestone');
eq(ch.y, ['cost', 'direct', 'idle', 'expectedValue', 'sdpmSuccessProb', 'totalPDrag'], 'vertical choices include cost parts and VBP metrics');
eq(ch.color, ['scenario', 'expectedValue', 'sdpmSuccessProb', 'totalPDrag'], 'colour choices include scenario and VBP metrics');
const rec = { calendarDays: 63, finish: 45, endDay: 20523, cost: 418000, direct: 380000, idle: 38000, expectedValue: 11800000, sdpmSuccessProb: 78, totalPDrag: 9.5, ms: { M1: 44 } };
eq(['calendarDays', 'workingDays', 'endDate', 'ms:M1', 'cost', 'direct', 'idle', 'expectedValue', 'sdpmSuccessProb', 'totalPDrag'].map(k => axisValue(rec, k)), [63, 45, 20523, 44, 418000, 380000, 38000, 11800000, 78, 9.5], 'axisValue reads each key');
eq(axisValue(rec, 'ms:NOPE'), null, 'unknown milestone has no value');
eq(normalizeAxes({ x: 'cost', y: 'cost' }, ch), DEFAULT_AXES, 'a cost on the horizontal axis is refused');
eq(normalizeAxes({ x: 'ms:M1', y: 'idle' }, ch), { x: 'ms:M1', y: 'idle' }, 'a valid pair is kept');
eq(normalizeAxes({ x: 'ms:GONE', y: 'direct' }, ch), { x: 'calendarDays', y: 'direct' }, 'a removed milestone falls back on that axis only');

// ---- O-04 clustering ----
console.log('clustering');
const R = (n, scenarioId, calendarDays, cost) => ({ n, key: 'p|' + scenarioId + '|' + n, scenarioId, calendarDays, cost });
const recs = [R(1, 'x', 60, 100000), R(2, 'x', 61, 100900), R(3, 'x', 62, 100000), R(4, 'x', 60, 101500), R(5, 'y', 60, 100000), R(6, 'x', 60, 101000)];
const cl = clusterNear(recs);
eq(cl.map(c => c.ns), [[1, 2, 6], [3], [4], [5]], 'within 1 day and 1% of the anchor (1: 61 d + 0.9%; 6: exactly 1%); 3 is 2 d, 4 is 1.5%, 5 is another scenario');
eq(clusterLabel(cl[0]), '1·2·6', 'label joins the numbers with a middle dot');
eq(clusterLabel(cl[1]), '3', 'a single solution keeps its number');
eq(cl[0].rep.n, 1, 'the anchor is the representative');
eq(clusterNear(recs, { off: true }).map(c => c.ns), [[1], [2], [3], [4], [5], [6]], 'toggle off: one dot each');
eq(clusterNear([]), [], 'nothing to group');

// ---- O-09 filter ----
console.log('filter');
const F = (n, calendarDays, cost, utilization, critical, type) => ({ n, key: 'k' + n, calendarDays, cost, utilization, critical, type });
const fr = [F(3, 63, 418000, 0.81, 0.24, 'crew'), F(4, 64, 401000, 0.76, 0.21, 'crew'), F(6, 60, 462000, 0.88, 0.31, 'crew'), F(5, 62, 410000, 0.8, 0.2, 'hold')];
const spec = { costMax: 420000, daysMax: 65, utilMin: 0.75, critMax: 0.25, types: ['crew'] };
const fl = filterSolutions(fr, spec);
eq(fl.match, ['k3', 'k4'], 'solutions 3 and 4 match; 6 fails cost and criticality, 5 fails the type');
eq(fl.dimmed, ['k6', 'k5'], 'the others are dimmed, never removed');
eq(filterSolutions(fr, {}).match, ['k3', 'k4', 'k6', 'k5'], 'no limit set: all match');
eq(filterSolutions(fr, { costMax: 418000 }).match, ['k3', 'k4', 'k5'], 'at most is inclusive (418,000 stays)');
eq(filterSolutions(fr, { utilMin: 0.81 }).match, ['k3', 'k6'], 'at least is inclusive (81% stays)');
eq(filterSolutions(fr, { types: [] }).match.length, 4, 'an empty type list means every type');
eq(filterSolutions(fr, { costMax: '' }).match.length, 4, 'a blank limit is no limit');

// ---- solution type ----
console.log('type');
eq(solutionType({ crews: { A: 2 }, holds: { B: 3 } }), 'crew', 'crew change wins');
eq(solutionType({ crews: {}, holds: { B: 3 } }), 'hold', 'held-back starts only');
eq(solutionType({ crews: {}, holds: {} }), 'order', 'a sequence only');

// ---- O-07 favourite ----
console.log('favourite');
eq(setFavourite({ favourite: null }, 'a'), { favourite: 'a' }, 'star a');
eq(setFavourite({ favourite: 'a' }, 'b'), { favourite: 'b' }, 'starring b clears a');
eq(setFavourite({ favourite: 'b' }, 'b'), { favourite: null }, 'starring the favourite again clears it');
eq(setFavourite(null, 'a'), { favourite: 'a' }, 'no stored state yet');

// ---- numbering and ranges ----
console.log('range');
const rs = rangeSummary([{ finish: 44, calendarDays: 62 }, { finish: 46, calendarDays: 64 }, { finish: 45, calendarDays: 63 }]);
eq(rs, { wd: [44, 46], calendar: [62, 64] }, 'range 44–46 wd, 62–64 calendar days');
eq(rangeSummary([]), null, 'no solutions, no range');

// ---- O-08 table + CSV ----
console.log('table + csv');
const T = [
  { n: 3, scenarioName: 'Extra paver', calendarDays: 63, cost: 418000, utilization: 0.81, critical: 0.24 },
  { n: 4, scenarioName: 'Extra "paver", fast', calendarDays: 64, cost: 401000, utilization: 0.76, critical: 0.21 },
];
const tb = metricsTable(T);
eq(tb.cols, ['n', 'scenarioName', 'calendarDays', 'cost', 'utilization', 'critical'], 'default columns');
eq(tb.rows, [[3, 'Extra paver', 63, 418000, 0.81, 0.24], [4, 'Extra "paver", fast', 64, 401000, 0.76, 0.21]], 'one row per solution');
const csv = toCsv(tb, { n: '#', scenarioName: 'Scenario', calendarDays: 'Calendar days', cost: 'Cost', utilization: 'Utilization %', critical: 'Critical %' });
eq(csv.split('\n'), ['#,Scenario,Calendar days,Cost,Utilization %,Critical %', '3,Extra paver,63,418000,81,24', '4,"Extra ""paver"", fast",64,401000,76,21'], 'CSV: labels, percent as whole numbers, comma and quote escaped');

// ---- O-08 compare two ----
console.log('compare two');
const a = { calendarDays: 63, finish: 45, cost: 418000, utilization: 0.81, critical: 0.24, S: { A: 0, B: 4, C: 0 } };
const b = { calendarDays: 60, finish: 43, cost: 462000, utilization: 0.88, critical: 0.31, S: { A: 0, B: 7, C: 2 } };
const cm = compareTwo(a, b);
eq([cm.calendarDays, cm.finish, cm.cost], [-3, -2, 44000], 'b against a: 3 calendar days sooner, 2 wd sooner, 44,000 dearer');
near(cm.utilization, 0.07, 'utilization +7 points');
near(cm.critical, 0.07, 'critical +7 points');
eq(movedActivities(a.S, b.S, { A: 'Mobilise', B: 'Asphalt', C: 'Clear' }), [{ id: 'B', name: 'Asphalt', a: 4, b: 7, delta: 3 }, { id: 'C', name: 'Clear', a: 0, b: 2, delta: 2 }], 'moved activities, biggest shift first');

// ---- O-06 solution metrics on a hand-worked network ----
console.log('metrics');
// 7-day calendar, day 0 = start. A(4d, R1) -> B(6d, R1); C(3d, R2); B -> E(3d, R2). R1 rate 100, R2 rate 50, cap 1 each.
const H = 60, cal = E.makeCalendar('Cal', 'Cal', [1, 1, 1, 1, 1, 1, 1], 0, H);
const act = (id, dur, rid, preds = []) => ({ id, name: id, dur, cal: 'Cal', preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: { [rid]: 1 } });
const net = {
  name: 'Net', unit: 'd', horizon: H, defaultCal: 'Cal', calendars: { Cal: cal }, dataDate: 0,
  resources: [{ id: 'R1', name: 'Crew 1', cap: 1, rate: 100, kind: 'crew' }, { id: 'R2', name: 'Crew 2', cap: 1, rate: 50, kind: 'crew' }],
  activities: [act('A', 4, 'R1'), act('B', 6, 'R1', ['A']), act('C', 3, 'R2'), act('E', 3, 'R2', ['B'])],
};
const res = E.airl(net, E.makeOrder(net, 'LST', 1, E.solveCPM(net)));
const m = metricsOf(net, res, E.solveCPM(net));
// makespan 13 (A 0-4, B 4-10, E 10-13). direct = 10 R1 days x 100 + 6 R2 days x 50 = 1300.
// idle: R2 first used day 0, last 12, working days 13, used 6, idle 7 x 50 = 350; R1 none.
// utilization = busy 16 / (R1 10 + R2 13) = 16/23. critical = A, B, E of 4 activities = 0.75 (C has 10 days of float).
eq([res.makespan, m.direct, m.idle], [13, 1300, 350], 'makespan 13, direct 1300, idle 350');
near(m.utilization, 16 / 23, 'utilization 16/23');
near(m.critical, 0.75, 'critical share 3 of 4');
eq(m.ms, { A: 4, B: 10, C: 3, E: 13 }, 'finish day of every activity (milestone axis values)');
eq(m.S, { A: 0, B: 4, C: 0, E: 10 }, 'start day of every activity (Gantt overlay)');

// ---- every solution replays through plain airl ----
console.log('replay');
const sols = findSolutions(net, {}, { seed: 1, n: 6, budget: 40 });
ok(sols.length >= 2, `found ${sols.length} solutions`);
const meta = { planId: 'p1', planLabel: 'Plan', scenarioId: 'base', scenarioName: 'Current plan', startDate: '2024-07-15', n: 1 };
let replay = true;
for (const s of sols) { const r = scoreSolution(net, {}, s, meta); replay = replay && r.calendarDays === E.airl(solutionProject(net, {}, s), s.order).makespan && r.calendarDays === s.calendarDays && r.cost === s.cost; }
ok(replay, 'scored calendar days and cost equal the solution and the plain airl replay');
const r0 = scoreSolution(net, {}, sols[0], meta);
eq(r0.endDate, new Date(Date.UTC(2024, 6, 15) + (r0.calendarDays - 1) * 86400000).toISOString().slice(0, 10), 'end date is the last working day, start date + calendar days - 1');
ok(typeof r0.endDay === 'number' && r0.type && r0.sol === sols[0], 'record carries endDay, type and the solution');

// ---- D-10 several plans ----
console.log('several plans');
const slow = { ...net, activities: net.activities.map(x => (x.id === 'B' ? { ...x, dur: 9 } : x)) };
const cyc = { ...net, activities: net.activities.map(x => (x.id === 'A' ? { ...x, preds: [{ id: 'E', type: 'FS', lag: 0 }] } : x)) };
const plans = [{ id: 'v1', label: 'Version 1', startDate: '2024-07-15', project: slow }, { id: 'v2', label: 'Version 2', startDate: '2024-07-15', project: net }, { id: 'v3', label: 'Version 3', startDate: '2024-07-15', project: cyc }];
const out = optimizeAcrossPlans(plans, [{ id: 'base', name: 'Current plan', levers: {} }], { seed: 1, n: 4, budget: 40 });
eq(out.errors.map(e => e.planId), ['v3'], 'a plan with a cycle is reported, the others still run');
ok(out.records.length > 0 && out.records.every(r => r.planId === 'v1' || r.planId === 'v2'), 'records come from the plans that ran');
eq(out.records.map(r => r.n), out.records.map((_, i) => i + 1), 'solutions are numbered 1..N across plans');
const best = (id) => Math.min(...out.records.filter(r => r.planId === id).map(r => r.calendarDays));
ok(best('v1') > best('v2'), `the slower version stays slower (${best('v1')} > ${best('v2')} calendar days)`);
const again = optimizeAcrossPlans(plans, [{ id: 'base', name: 'Current plan', levers: {} }], { seed: 1, n: 4, budget: 40 });
eq(again.records.map(r => [r.key, r.calendarDays, r.cost]), out.records.map(r => [r.key, r.calendarDays, r.cost]), 'same plans, seed and budget give the same records');
let replay2 = true;
for (const r of out.records) { const p = plans.find(x => x.id === r.planId).project; replay2 = replay2 && E.airl(solutionProject(p, {}, r.sol), r.sol.order).makespan === r.calendarDays; }
ok(replay2, 'every record replays identically through plain airl');

// ---- G32 gap: a Targeted Optimization result is its own series on the scatter ----
console.log('targeted series');
// Cut B from 6 to 4 days (cuts { B: 2 }): A 0-4, B 4-8, E 8-11, C 0-3 -> makespan 11 on the 7-day calendar (2 sooner than the 13 above).
// direct = R1 (4 + 4) x 100 + R2 (3 + 3) x 50 = 1100. The crash premium of the result (250) is added to the plan's own cost.
const snapshot = JSON.stringify(net);
const tgt = scoreTargeted(net, { cuts: { B: 2 }, addedCost: 250 }, { n: 7, planId: 'p1', planLabel: 'Plan', startDate: '2024-07-15' });
const nominal = findSolutions({ ...net, activities: net.activities.map(x => (x.id === 'B' ? { ...x, dur: 4 } : x)) }, {}, { seed: 1, n: 1, budget: 60 })[0];
eq([tgt.scenarioId, tgt.type, tgt.n, tgt.key], ['targeted', 'targeted', 7, 'p1|targeted|7'], 'its own series: scenario targeted, type targeted, numbered after the others');
eq([tgt.calendarDays, tgt.finish, tgt.direct], [11, 11, 1100], 'makespan 11 (2 sooner than 13), direct cost 1100');
eq([tgt.S.B, tgt.ms.B, tgt.ms.E], [4, 8, 11], 'B now runs 4-8 and E ends on day 11');
near(tgt.cost, nominal.cost + 250, 'cost = the cut plan\'s own cost + the 250 crash premium');
eq(JSON.stringify(net), snapshot, 'the project is not changed');
near(scoreTargeted(net, { cuts: { B: 2 }, addedCost: null }, { n: 1, planId: 'p1', planLabel: 'Plan', startDate: '2024-07-15' }).cost, nominal.cost, 'no cost data (addedCost null): no premium added');
eq(scoreTargeted(net, { cuts: {}, addedCost: 0 }, { n: 1, planId: 'p1', planLabel: 'Plan', startDate: '2024-07-15' }), null, 'no cuts: nothing to plot');
eq(scoreTargeted(net, { cuts: { GONE: 3 }, addedCost: 0 }, { n: 1, planId: 'p1', planLabel: 'Plan', startDate: '2024-07-15' }), null, 'cuts of activities that are not in the plan: nothing to plot');
eq(scoreTargeted(net, { cuts: { B: 2 }, addedCost: 250 }, { n: 7, planId: 'p1', planLabel: 'Plan', startDate: '2024-07-15' }).cost, tgt.cost, 'same input, same record');

console.log(fails ? `\ntest:optimize-screen: ${fails} failed` : '\ntest:optimize-screen: all passed');
process.exit(fails ? 1 : 0);
