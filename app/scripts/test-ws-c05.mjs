// Workspace cluster c05 (Resources): F11 assignments, F14 resource loading, F17 resource master, F51 crews / skills / teams, F57 periods.
// Pure logic of src/workspace/logic/* on synthetic projects (the Riverside demo and Spider-shaped JSON built here), every expectation computed by hand.
// The windows are covered by scripts/test-ws-c05-ui.mjs. No client data.
//
// Usage: npm run test:ws-c05
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import c05 from '../src/i18n/ws/c05.js';
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import { BASE, act, link, build, sd } from './spider-synth.mjs';
import * as CALC from '../src/workspace/logic/assignCalc.js';
import * as RM from '../src/workspace/logic/resModel.js';
import { syncSpiderSource } from '../src/io/spiderEdit.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { readSpiderResourceModel } from '../src/analysis/parity/spiderRsc.js';
import { resizePreview, variableRows } from '../src/workspace/logic/resize.js';
import { planContext, bookingsOf, usageOf } from '../src/workspace/logic/plan.js';
import * as LD from '../src/workspace/logic/loading.js';
import * as MST from '../src/workspace/logic/resMaster.js';
import { runSpiderLevel, levelledForApp } from '../src/analysis/parity/spiderLevel.js';

let passes = 0;
const ok = (c, m) => { assert.ok(c, m); passes++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m + ` [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`); passes++; };
const near = (a, b, m, tol = 1e-6) => { assert.ok(Math.abs(a - b) <= tol, m + ` [got ${a}, want ${b}]`); passes++; };
const section = (name) => console.log(name);

// ================================================================= F11 the relation: volume = prod x number x load x hours
section('F11 assignCalc: the productivity / workload relation');
{
  // 300 m2 in 5 d (40 h) with RH011 x 2 (AT-052): each unit 3.75 m2/h, the set 7.5 m2/h
  const a = CALC.allocation({ vol: 300, hours: 40, number: 2 }, 10);
  near(a.set, 7.5, 'set productivity 7.5 m2/h'); near(a.each, 3.75, 'each unit 3.75 m2/h');
  near(a.loadAt, 75, 'at 10 m2/h the workload is 75 %'); near(a.hoursAt, 30, 'at 10 m2/h the volume takes 30 working hours');
  const sp = CALC.splitVolume(300, [{ id: 'A', share: 3 }, { id: 'B', share: 2 }]);
  eq(sp.map(x => x.vol), [180, 120], 'split 300 m2 3 : 2 = 180 / 120'); near(sp[0].pct, 60, 'A 60 %');
  eq(CALC.splitVolume(100, [{ id: 'a', rate: 1 }, { id: 'b', rate: 1 }, { id: 'c', rate: 1 }]).reduce((s, x) => s + x.vol, 0), 100, 'a split always adds up to the volume');
  // F11 mock: A4 640 m3, 64 h, EXC x 2 at 5.0 m3/h, load 100 %; the historical productivity 8.0 -> load 62.5 %, 80 resource-hours, cost 9,600 -> 6,000 at 75 / h
  const q = { vol: 640, hours: 64, number: 2, load: 100, prod: 5 };
  near(CALC.solve(q, 'vol'), 640, 'the relation holds: 5 x 2 x 100 % x 64 = 640');
  const w = CALC.calculate(q, 'workload', { prodOverride: 8, rate: 75 });
  ok(w.ok && w.target === 'load', 'workload solves the load');
  near(w.after.load, 62.5, 'load 62.5 %'); near(w.after.prod, 8, 'prod each 8.0'); near(w.now.resHours, 128, 'resource-hours now 128'); near(w.after.resHours, 80, 'resource-hours after 80');
  near(w.now.cost, 9600, 'cost now 9,600'); near(w.after.cost, 6000, 'cost after 6,000'); near(w.after.hours, 64, 'the duration is unchanged');
  const p2 = CALC.calculate({ vol: 640, hours: 64, number: 2, load: 62.5, prod: 5 }, 'productivity', { rate: 75 });
  near(p2.value, 8, 'productivity solves prod: 640 / (2 x 62.5 % x 64) = 8'); near(p2.after.resHours, 80, 'resource-hours do not change when prod is solved');
  const d = CALC.calculate(q, 'duration'); near(d.value, 64, 'duration solves hours'); const n = CALC.calculate(q, 'units'); near(n.value, 2, 'units solves number');
  const over = CALC.calculate({ vol: 640, hours: 64, number: 1, load: 100, prod: 5 }, 'workload'); ok(over.ok && over.warnings.includes('over100'), 'a load above 100 % is flagged: 200 %');
  ok(!CALC.calculate({ vol: 0, hours: 64, number: 1, load: 100, prod: 5 }, 'workload').ok, 'no volume: nothing to solve');
  ok(!CALC.calculate({ vol: 10, hours: 0, number: 1, load: 100, prod: 5 }, 'workload').ok, 'no hours: nothing to solve');
  // every unknown solved from the others gives the relation back
  const full = { vol: 123.4, hours: 37.5, number: 2.5, load: 80, prod: 0.8222 };
  const vol = CALC.solve(full, 'vol'); for (const t of ['hours', 'number', 'load', 'prod']) near(CALC.solve({ ...full, vol, [t]: null }, t), full[t], 'round trip of ' + t, 1e-9);
}

// ================================================================= F11 the assignment model on a Spider project and on the day grid
section('F11 resModel: assignments, hours and cost scale with the workload, edits keep the Spider source live');
// the 1 km road demo shape: three activities, each with one resource at Number 11 / 21 / 14, Load 100 %, and the file's own WorkLoadPlan
const roadFile = () => build({
  acts: [act('drl', 47.619, { VolPlan: '300', Unit: 'm' }), act('snb', 32.7869), act('drc', 125), act('x', 8)],
  links: [link('drl', 'snb'), link('snb', 'drc')],
  over: {
    resources: [{ Code: 'R1', Name: 'Drill rig', Calen: 'CAL', Number: '11' }, { Code: 'R2', Name: 'Sandblast', Calen: 'CAL', Number: '21' }, { Code: 'R3', Name: 'Concrete gang', Calen: 'CAL', Number: '14' }],
    resourcesCosts: [{ ResCode: 'R1', CostCode: 'mcc', Hour: '10' }, { ResCode: 'R2', CostCode: 'mcc', Hour: '5' }, { ResCode: 'R3', CostCode: 'mcc', Hour: '2' }],
    assigns: [
      { OperCode: 'drl', ResCode: 'R1', Number: '11', Load: '100', WorkLoadPlan: '523.81' },
      { OperCode: 'snb', ResCode: 'R2', Number: '21', Load: '100', WorkLoadPlan: '688.52' },
      { OperCode: 'drc', ResCode: 'R3', Number: '14', Load: '100', WorkLoadPlan: '1750' },
    ],
  },
});
const road = () => SP.spiderToProject(roadFile()).project;
{
  const p = road(), A = RM.readAssignments(p), r = (k) => A.rows.find(x => x.key === k);
  eq(A.rows.length, 3, 'three assignments');
  near(r('drl|r|R1').hours, 47.619 * 11, 'drl: 47.619 h x 11 = 523.809 resource-hours', 1e-9);
  near(r('snb|r|R2').hours, 32.7869 * 21, 'snb: 32.7869 h x 21 = 688.52 resource-hours', 1e-9);
  near(r('drc|r|R3').hours, 1750, 'drc: 125 h x 14 = 1,750');
  near(r('drl|r|R1').cost, 523.809 * 10, 'cost = hours x cost per hour (10 / h): 5,238.09', 1e-9);
  const rt = RM.roundTrip(p, A);
  ok(rt.ok && rt.rows.length === 3 && rt.rows.every(x => Math.abs(x.delta) < 0.01), 'round trip: hours equal the file WorkLoadPlan to 0.01 h');
  const act = rt.acts.find(x => x.act === 'drl'); near(act.durH, 47.619, 'DurPlan 47.619 h kept, not rounded'); eq(act.durWd, 6, 'the day grid shows 6 wd'); ok(act.rounded && Math.abs(act.spiderWd - 5.952375) < 1e-6, 'Spider says 5.952 wd');
  eq(RM.volumeOf(p, 'drl'), { vol: 300, unit: 'm', imported: true }, 'the imported volume and unit are kept');
  ok(!spiderAnalysis(p).stale, 'a fresh import is in step with its source');
}
{
  // a fractional Number with a load below 100 %: the Spider levelling books Number x Load, the day grid mirrors the importer's whole number
  const p0 = road(), r = RM.setAssignment(p0, 'drl|r|R1', { number: 2.5 }); ok(!r.error, 'Number 2.5 accepted on a Spider project');
  const l = RM.setAssignment(r.project, 'drl|r|R1', { load: 75, loadMin: 50, variable: true, prod: 5, numberMin: 1.5, team: 'T1', typeKey: 'ZEM_EX' }); ok(!l.error, 'load / minimums / variable / prod / team / type key accepted');
  const p = l.project, row = RM.readAssignments(p).rows.find(x => x.key === 'drl|r|R1');
  eq([row.number, row.load, row.loadMin, row.variable, row.prod, row.numberMin, row.team, row.typeKey], [2.5, 75, 50, true, 5, 1.5, 'T1', 'ZEM_EX'], 'every attribute reads back');
  eq(row.overCap, false, '1.875 units fit a resource of 11'); eq(RM.readAssignments(RM.setAssignment(p0, 'drl|r|R1', { number: 12 }).project).rows[0].overCap, true, 'Number 12 on a resource of 11 can never be levelled: flagged');
  near(row.hours, 47.619 * 2.5 * 0.75, 'hours scale with the workload: 47.619 x 2.5 x 75 %', 1e-9);
  near(row.cost, 47.619 * 2.5 * 0.75 * 10, 'cost scales with the workload', 1e-9);
  eq(p.activities.find(a => a.id === 'drl').req, { R1: 3 }, 'the day grid mirrors the importer: round(2.5) = 3');
  const d = readSpiderResourceModel(p.spiderSource).demands.get('drl').fixed[0];
  near(d.units, 2.5 * 0.75, 'the Spider levelling books Number x Load / 100 = 1.875 units');
  ok(!spiderAnalysis(p).stale && p.spiderFp && p.spiderFpR, 'the Spider view stays in step (no stale notice)');
  eq(syncSpiderSource(p).changed, false, 'the commit path (syncSpiderSource) finds nothing to rewrite: the fraction survives');
  eq(p0.spiderSource.assigns[0].Number, '11', 'the input project is untouched');
  ok(RM.setAssignment(p, 'drl|r|R1', { load: 120 }).error === 'load' && RM.setAssignment(p, 'drl|r|R1', { number: -1 }).error === 'number' && RM.setAssignment(p, 'drl|r|R1', { prod: 0 }).error === 'prod', 'invalid load / number / prod are refused');
  ok(RM.setAssignment(p, 'drl|c|CRW', { number: 2 }).error === 'crew-number', 'a crew row takes no Number');
  const rm = RM.removeAssignment(p, 'drl|r|R1').project; eq(RM.readAssignments(rm).rows.length, 2, 'Number 0 removes the assignment'); eq(rm.activities.find(a => a.id === 'drl').req, {}, 'and its demand'); ok(!((RM.extOf(rm, 'F11') || {}).asg || {})['drl|r|R1'], 'and its attributes');
  const add = RM.addAssignment(rm, 'x', 'R2', 1.5); ok(!add.error && RM.readAssignments(add.project).rows.some(x => x.key === 'x|r|R2' && x.number === 1.5), 'an assignment is added with a fractional Number');
  eq(RM.addAssignment(p, 'drl', 'R1').error, 'exists', 'adding an existing pair is refused');
  // a project that was already stale stays stale
  const stale = { ...p0, activities: p0.activities.map(a => (a.id === 'snb' ? { ...a, dur: a.dur + 2 } : a)) };
  ok(spiderAnalysis(stale).stale, 'precondition: an edited project is stale');
  const s2 = RM.setAssignment(stale, 'drl|r|R1', { load: 80 }).project; ok(spiderAnalysis(s2).stale, 'a stale project stays stale after an assignment edit (nothing is hidden)');
}
{
  // calculate duration: the source keeps the exact hours, the day grid whole days
  const p = road(), r = RM.setActivityHours(p, 'drl', 50); ok(!r.error, 'duration written');
  const row = r.project.spiderSource.activities.find(a => a.Code === 'drl'); eq([row.DurPlan, row.DPH], ['50', 'Duration'], 'DurPlan holds the exact 50 h');
  eq(r.project.activities.find(a => a.id === 'drl').dur, 6, 'the day grid rounds 50 h / 8 = 6.25 to 6 wd'); eq(r.rounded, true, 'and says it rounded');
  ok(!spiderAnalysis(r.project).stale && syncSpiderSource(r.project).changed === false, 'in step, nothing to rewrite');
  const an = spiderAnalysis(r.project); near(an.net.tasks.find(t => t.code === 'drl').dur / (3600000 / an.unit), 50, 'the Spider CPM now runs 50 working hours (not the rounded 48)');
}
{
  // a day-grid project (the Riverside demo): whole units in req, everything else in ext.F11; hours and cost scale with the load
  const p = E.buildConstruction(), A = RM.readAssignments(p);
  eq(A.rows.length, 45, 'Riverside: 45 assignments'); eq(A.rows.filter(x => x.code === 'LAB').reduce((s, x) => s + x.hours, 0), 3368, 'LAB resource-hours 3,368 (421 unit-days x 8 h)');
  near(RM.rollup(p, A.rows).byRes.get('LAB').cost, 92620, 'LAB cost 92,620 = 3,368 h x 27.5');
  eq(RM.setAssignment(p, 'A4|r|LAB', { number: 2.5 }).error, 'fraction', 'the day grid holds whole units: 2.5 is refused with a reason');
  const r1 = RM.setAssignment(p, 'A4|r|LAB', { number: 5 }).project; eq(r1.activities.find(a => a.id === 'A4').req.LAB, 5, 'whole Number writes req');
  const r2 = RM.setAssignment(p, 'A4|r|EXC', { load: 62.5, prod: 8, typeKey: 'ZEM_EX', team: 'T1', numberMin: 1 }).project, row = RM.readAssignments(r2).rows.find(x => x.key === 'A4|r|EXC');
  eq(r2.activities.find(a => a.id === 'A4').req.EXC, 2, 'a load below 100 % does not change the whole-unit demand of the day grid');
  near(row.hours, 80, 'hours: 64 h x 2 x 62.5 % = 80', 1e-9); near(row.cost, 80 * 75, 'cost 80 h x 75 / h = 6,000');
  eq(JSON.parse(JSON.stringify(r2)).ext.F11.asg['A4|r|EXC'], { load: 62.5, prod: 8, typeKey: 'ZEM_EX', team: 'T1', numberMin: 1 }, 'ext.F11 is plain JSON (saved with the version)');
  ok(RM.setAssignment(p, 'A4|r|EXC', { number: 0 }).project.activities.find(a => a.id === 'A4').req.EXC === undefined, 'removing drops the demand');
  // norms and the type key
  const pn = RM.setNorms(r2, [{ key: 'zem_ex', prod: 5, unit: 'm3/h' }, { key: '', prod: 3 }]);
  eq(RM.norms(pn), [{ key: 'ZEM_EX', prod: 5, unit: 'm3/h' }], 'norms are upper-cased and blank keys dropped');
  const rep = RM.normReport(pn, RM.readAssignments(pn).rows), none = RM.setAssignment(pn, 'A9|r|LAB', { typeKey: 'CON_LB' }).project;
  eq(rep.matched.length, 1, 'ZEM_EX matches a norm'); eq(RM.normReport(none, RM.readAssignments(none).rows).missing.map(x => x.row.key), ['A9|r|LAB'], 'CON_LB has no matching norm: it is listed, not defaulted');
  const pa = { ...p, activities: p.activities.map(a => (a.id === 'A4' ? { ...a, atype: 'zem' } : a)) };
  eq(RM.suggestTypeKey(pa, 'A4', 'EXC'), '', 'no suggestion when the resource type is not set');
  eq(RM.suggestTypeKey(RM.withExt(pa, 'F17', { res: { EXC: { type: 'nonlabour' }, LAB: { pool: 'LB' } } }), 'A4', 'EXC'), 'ZEM_EQ', 'activity type + resource type: ZEM_EQ');
  eq(RM.suggestTypeKey(RM.withExt(pa, 'F17', { res: { LAB: { pool: 'lb' } } }), 'A4', 'LAB'), 'ZEM_lb'.toUpperCase(), 'a pool code wins as the resource type');
}

section('F11 the Load written reaches the Spider levelling (the engine reads Number x Load)');
{
  // P and Q both need 2 of R1 (capacity 2) on Monday: at 100 % the second waits for the first (generated resource dependency); at 50 % each books 1 unit and they run in parallel
  const f = build({ acts: [act('P', 8), act('Q', 8)], over: { resources: [{ Code: 'R1', Name: 'Crew', Calen: 'CAL', Number: '2' }], assigns: [{ OperCode: 'P', ResCode: 'R1', Number: '2', Load: '100' }, { OperCode: 'Q', ResCode: 'R1', Number: '2', Load: '100' }] } });
  const p0 = SP.spiderToProject(f).project, run0 = runSpiderLevel(p0, {});
  eq(run0.links.map(l => l.pred + '>' + l.succ), ['P>Q'], 'at 100 % Q waits for P (resource dependency P > Q)');
  let p1 = RM.setAssignment(p0, 'P|r|R1', { load: 50 }).project; p1 = RM.setAssignment(p1, 'Q|r|R1', { load: 50 }).project;
  const run1 = runSpiderLevel(p1, {});
  eq(run1.links.length, 0, 'at 50 % each books 1 unit: no generated dependency'); eq(run1.rows.get('Q').S, run1.rows.get('P').S, 'Q starts with P');
  ok(run1.finish < run0.finish, 'the levelled finish is earlier (Load changed the plan)');
  // a fractional Number: 2.5 units on a capacity-2 resource can never be booked at 100 %, at 75 % it is 1.875 and fits
  let p2 = RM.setAssignment(p0, 'P|r|R1', { number: 2.5, load: 75 }).project;
  eq(readSpiderResourceModel(p2.spiderSource).demands.get('P').fixed[0].units, 1.875, '2.5 x 75 % = 1.875 units');
}

section('F11 resize: variable assignments between NumberMin and Number (preview only)');
{
  // A14 takes STL 3 (minimum 2, variable), A15 takes STL 1 and waits for A14 on STL (capacity 3): at the minimum both run
  const rows = [
    { act: 'A14', code: 'STL', kind: 'res', key: 'A14|r|STL', number: 3, numberMin: 2, load: 100, variable: true },
    { act: 'A15', code: 'STL', kind: 'res', key: 'A15|r|STL', number: 1, numberMin: null, load: 100, variable: false },
  ];
  const r = resizePreview(rows, new Map([['A15', { resource: 'STL', blocker: 'A14' }]]), new Map([['STL', 3]]));
  eq(r.length, 1, 'one preview'); eq([r[0].fits, r[0].frees, r[0].blockerMin, r[0].demand], [true, 1, 2, 1], '2 + 1 <= 3: they fit, one unit is freed');
  eq(resizePreview(rows, new Map([['A15', { resource: 'STL', blocker: 'A14' }]]), new Map([['STL', 2]]))[0].fits, false, 'capacity 2: even at the minimum 2 + 1 > 2');
  eq(resizePreview(rows.map(x => ({ ...x, variable: false })), new Map([['A15', { resource: 'STL', blocker: 'A14' }]]), new Map([['STL', 3]])), [], 'a fixed assignment never shrinks');
  eq(variableRows(rows).map(x => [x.key, x.frees]), [['A14|r|STL', 1]], 'variableRows lists the room to shrink');
  // the plan context of a stub app: AIRL events flag delayed activities, no resource named
  const app = { leveled: { x: 1 }, levelEvents: [{ id: 'A15', delayed: 3 }, { id: 'A14', delayed: 0 }], spiderRunOf: () => null };
  const pc = planContext(app); eq([pc.kind, [...pc.delays.keys()], pc.delays.get('A15').days], ['airl', ['A15'], 3], 'AIRL: A15 is delayed by 3 days');
  eq(planContext({ leveled: null }).kind, 'cpm', 'no levelled plan: cpm');
}

// ================================================================= F14 loading: peaks, overload windows, histograms, roll-ups
section('F14 loading: peaks, overload windows and the report on the Riverside demo');
{
  const p = E.buildConstruction(), c = E.solveCPM(p), R = RM.readResources(p), A = RM.readAssignments(p), bk = bookingsOf(A.rows);
  const m = LD.loadingModel({ project: p, resources: R, usage: c.usage, S: c.S, F: c.F, makespan: c.makespan, bookings: bk });
  eq(m.totals, { resDays: 29, windows: 10, overloaded: 5, counted: 6, maxDeficit: 3 }, '29 overloaded res-days in 10 windows, 5 of 6 resources, largest deficit 3');
  eq(m.windows.map(w => [w.res, w.from, w.to + 1, w.peak]), c.overloads.map(o => [o.res, o.from, o.to, o.peak]), 'the windows are the engine\'s own overloads (from, to, peak)');
  eq(m.windows[0].acts, ['A4', 'A5', 'A6'], 'first Excavators window (30-Jul to 2-Aug, 4 wd): A4 A5 A6 (2 + 2 + 1 = 5 against 2)');
  eq([m.windows[0].wd, m.windows[0].peak, m.windows[0].cap, m.windows[0].deficit], [4, 5, 2, 3], 'Wd 4, peak 5, capacity 2, Quantity [Deficit] 3');
  const kpi = (() => { let n = 0; for (const r of p.resources) for (let t = 0; t <= c.makespan; t++) if (c.usage[r.id][t] > r.cap) n++; return n; })();
  eq(m.totals.resDays, kpi, 'the res-day count equals the KPI strip\'s overloadCount');
  const lv = E.airl(p, E.makeOrder(p, 'LST')), ml = LD.loadingModel({ project: p, resources: R, usage: lv.usage, S: lv.S, F: lv.F, makespan: lv.makespan, bookings: bk });
  eq(ml.totals.resDays, 0, 'after levelling: 29 -> 0 res-days, no windows');
  const pt = LD.peakTable(m, ml);
  eq(pt.map(r => [r.id, r.cap, r.peak, r.deficit, r.levPeak, r.levDeficit]), [['LAB', 8, 8, 0, 8, 0], ['EXC', 2, 5, 3, 2, 0], ['PIL', 1, 2, 1, 1, 0], ['CRP', 4, 5, 1, 4, 0], ['STL', 3, 4, 1, 2, 0], ['MEP', 3, 4, 1, 3, 0]], 'peak table: available, CPM peak, deficit, levelled peak, deficit 0 everywhere');
  // the peak flag: a resource that is not counted leaves the report
  const R2 = R.map(r => (r.id === 'EXC' ? { ...r, peak: false } : r)), m2 = LD.loadingModel({ project: p, resources: R2, usage: c.usage, S: c.S, F: c.F, makespan: c.makespan, bookings: bk });
  eq([m2.totals.resDays, m2.totals.windows, m2.totals.overloaded], [21, 8, 4], 'EXC peak flag off: 29 -> 21 res-days (its 8 leave the report), 8 windows');
  eq(m2.res.find(r => r.id === 'EXC').peak, 5, 'the resource itself is still measured');
  // availability that varies (F57): the requirement is judged against that day\'s availability
  const m3 = LD.loadingModel({ project: p, resources: R, usage: c.usage, S: c.S, F: c.F, makespan: c.makespan, bookings: bk, avail: (r, t) => (r.id === 'EXC' && t >= 15 && t <= 18 ? 5 : r.cap) });
  eq([m3.totals.resDays, m3.windows.filter(w => w.res === 'EXC').length], [25, 1], 'EXC available 5 on days 15-18: those 4 res-days disappear, one window left');
  // the Markdown report
  const md = LD.overloadReportMd(m, { project: 'Riverside Depot', view: 'unleveled', fmtDay: t => 'd' + t });
  ok(/^# Resource overloads/m.test(md) && /UNLEVELED - 29 res-days, 10 windows/.test(md) && /\| Excavators \(EXC\) \| d15 \| d18 \| 4 \| 5 \| 2 \| 3 \| A4 A5 A6 \|/.test(md) && /Total: 29 res-days/.test(md), 'Markdown report: title, label, a window row, total');
  ok(/No overloads/.test(LD.overloadReportMd(ml, { view: 'leveled' })) && /LEVELED - 0 res-days/.test(LD.overloadReportMd(ml, { view: 'leveled' })), 'the levelled report says so');
  // centre roll-up
  const g = LD.sumGroup(m.res.filter(r => r.id === 'EXC' || r.id === 'PIL'), 3);
  eq([g.peak, g.limit, g.overDays], [5, 3, 8], 'centre EXC + PIL against its simple-sum limit 3: peak 5, 8 res-days above');
  const gl = LD.sumGroup(ml.res.filter(r => r.id === 'EXC' || r.id === 'PIL'), 3); eq(gl.overDays, 0, 'after levelling the centre sum stays within the limit 3 here');
  eq(LD.departmentsOf(R).map(d => d.name), ['labour'], 'departments follow the resource type');
}
section('F14 loading: buckets, cost per period, package roll-up');
{
  // 14 days: 1 2 3 0 0 0 0 | 4 4 0 0 0 0 0 ; capacity 3
  const ser = Float32Array.from([1, 2, 3, 0, 0, 0, 0, 4, 4, 0, 0, 0, 0, 0]), av = new Float32Array(14).fill(3);
  const day0 = Date.UTC(2024, 0, 1); // a Monday
  const w = LD.bucketSeries(ser, av, 'week', day0, 'units');
  eq(w.map(b => [b.t0, b.t1, b.v, b.avail, b.over]), [[0, 7, 3, 3, false], [7, 14, 4, 3, true]], 'week buckets show the PEAK inside the week; the second is over');
  const h = LD.bucketSeries(ser, av, 'week', day0, 'hours', 8);
  eq(h.map(b => [b.v, b.avail]), [[48, 7 * 24], [64, 7 * 24]], 'hours: sum of units x 8 h, available hours = 3 units x 8 h x 7 days');
  const hw = LD.bucketSeries(ser, av, 'week', day0, 'hours', 8, t => t % 7 < 5);
  eq(hw.map(b => b.avail), [120, 120], 'available hours count working days only when told which days work');
  const mo = LD.bucketSeries(new Float32Array(40).fill(1), new Float32Array(40).fill(1), 'month', day0, 'units');
  eq(mo.map(b => [b.t0, b.t1]), [[0, 31], [31, 40]], 'month buckets follow the calendar (Jan = 31 days)');
  eq(LD.bucketSeries(ser, av, 'day', day0, 'units').length, 14, 'day buckets');
  // cost per day: an activity of 4 working days costing 800 spreads 200 a day over exactly those days
  const p = E.buildConstruction(), a = p.activities.find(x => x.id === 'A3'), S = { A3: 5 };
  const days = LD.occupiedDays(p, a, 5); eq(days.length, 6, 'A3 occupies 6 working days'); ok(days.every((d, i) => i === 0 || d > days[i - 1]) && days[0] >= 5, 'in order from day 5');
  const cs = LD.costSeries(p, [{ act: 'A3', code: 'LAB', cost: 1200 }, { act: 'A3', code: 'EXC', cost: 600, members: null }], S, 40);
  near(cs.reduce((x, y) => x + y, 0), 1800, 'the cost series adds up to the cost'); near(cs[days[0]], 300, '1,800 over 6 days = 300 a day');
  const csl = LD.costSeries(p, [{ act: 'A3', code: 'LAB', cost: 1200 }, { act: 'A3', code: 'EXC', cost: 600 }], S, 40, new Set(['EXC'])); near(csl[days[0]], 100, 'a resource filter keeps only EXC: 600 / 6');
  // user field histogram (a.uf = { key: number }): 600 spread over A3's 6 working days = 100 a day
  const pu = { ...p, activities: p.activities.map(x => (x.id === 'A3' ? { ...x, uf: { kg: 600, note: 'x' } } : x)) };
  eq(LD.userFieldKeys(pu), [{ key: 'kg', n: 1, total: 600 }], 'numeric user fields are found, text ones ignored'); eq(LD.userFieldKeys(p), [], 'none without user fields');
  const us = LD.userFieldSeries(pu, 'kg', S, 40); near(us.reduce((x, y) => x + y, 0), 600, 'the series adds up to the field total'); near(us[days[0]], 100, '600 over 6 days = 100 a day');
  // package roll-up (Casa Feliz AT-006)
  const acts = [['Gerenciamento', 166478.40], ['Casa / Ch\u00e3o', 78354], ['Casa / Parede', 104492], ['Casa / Telhado', 58954], ['Churrasqueira', 55462], ['Piscina', 38354]].map(([wbs, cost], i) => ({ a: { id: 'P' + i, wbs, dur: 5, req: {} }, cost }));
  const pk = LD.packageRollup({ activities: acts.map(x => x.a) }, new Map(acts.map(x => [x.a.id, { cost: x.cost }])));
  near(pk.total, 502094.40, 'package total R$502,094.40', 1e-6);
  eq(pk.rows.map(r => [r.name, Math.round(r.cost * 100) / 100]), [['Gerenciamento', 166478.40], ['Casa', 241800], ['Churrasqueira', 55462], ['Piscina', 38354]], 'packages: Gerenciamento 166,478.40, Casa 241,800, Churrasqueira 55,462, Piscina 38,354');
  eq(pk.rows.find(r => r.name === 'Casa').children.map(c => [c.name, c.cost]), [['Ch\u00e3o', 78354], ['Parede', 104492], ['Telhado', 58954]], 'Casa: Ch\u00e3o 78,354 / Parede 104,492 / Telhado 58,954');
  near(pk.mgmt.share * 100, 33.157, 'management share 33.16 %', 0.001); eq(pk.mgmt.name, 'Gerenciamento', 'the management package is found by name');
  eq(LD.packageRollup({ activities: acts.map(x => x.a) }, new Map(acts.map(x => [x.a.id, { cost: x.cost }])), { mgmt: 'Piscina' }).mgmt.name, 'Piscina', 'or chosen');
}
section('F14 loading: the Spider plans (unleveled minute CPM, RSC plan) report overloads and booked units');
{
  // two parallel activities each need 2 of R1 (capacity 2): unleveled peak 4 over 8 h on one day; the RSC plan books 2 on two different days
  const f = build({ acts: [act('P', 8), act('Q', 8)], over: { resources: [{ Code: 'R1', Name: 'Crew', Calen: 'CAL', Number: '2' }], assigns: [{ OperCode: 'P', ResCode: 'R1', Number: '2', Load: '100' }, { OperCode: 'Q', ResCode: 'R1', Number: '2', Load: '100' }] } });
  const p = SP.spiderToProject(f).project;
  const app = { project: p, baseline: E.solveCPM(p), leveled: null, startUTC: () => Date.UTC(2024, 0, 1), spiderOn: () => true, spiderRunOf: () => null };
  const u = usageOf(app, 'unleveled'); eq(u.engine, 'spider', 'the Spider profile drives the unlevelled usage');
  const R = RM.readResources(p), bk = bookingsOf(RM.readAssignments(p).rows);
  const m = LD.loadingModel({ project: p, resources: R, usage: u.usage, S: u.S, F: u.F, makespan: u.makespan, bookings: bk });
  eq([m.totals.resDays, m.windows[0].peak, m.windows[0].cap, m.windows[0].deficit, m.windows[0].acts], [1, 4, 2, 2, ['P', 'Q']], 'one overloaded day: peak 4 against 2, deficit 2, activities P and Q');
  const run = runSpiderLevel(p, {}); ok(!!run.ok, 'the levelling runs');
  const lvPlan = levelledForApp(p, run, { day0: Date.UTC(2024, 0, 1) }), appL = { ...app, leveled: lvPlan, spiderRunOf: (x) => (x === lvPlan ? run : null) };
  const ul = usageOf(appL, 'leveled'); eq(ul.engine, 'spider-rsc', 'the RSC plan is the levelled usage');
  const ml = LD.loadingModel({ project: p, resources: R, usage: ul.usage, S: ul.S, F: ul.F, makespan: ul.makespan, bookings: bk });
  eq([ml.totals.resDays, ml.res[0].peak], [0, 2], 'levelled by Spider RSC: P on Monday, Q on Tuesday, never more than 2 units: 1 res-day -> 0');
  eq(usageOf({ ...app, leveled: null }, 'leveled'), null, 'no levelled plan: null (the window offers Level now)');
  // a Load of 50 % each: peak 2 (1 + 1), no overload
  let p1 = RM.setAssignment(p, 'P|r|R1', { load: 50 }).project; p1 = RM.setAssignment(p1, 'Q|r|R1', { load: 50 }).project;
  const app1 = { ...app, project: p1 }, u1 = usageOf(app1, 'unleveled'), m1 = LD.loadingModel({ project: p1, resources: RM.readResources(p1), usage: u1.usage, S: u1.S, F: u1.F, makespan: u1.makespan });
  eq([m1.totals.resDays, m1.res[0].peak], [0, 2], 'at 50 % each the booked units are 1 + 1 = 2: no overload');
}

// ================================================================= F17 resource master
section('F17 resource table: Spider shot 38 on the levelled Riverside plan');
{
  const p = E.buildConstruction(), lv = E.airl(p, E.makeOrder(p, 'LST')), A = RM.readAssignments(p);
  const plan = { usage: lv.usage, S: lv.S, F: lv.F, makespan: lv.makespan, day0: 0 };
  const t = MST.resourceTable(p, A, plan);
  eq(t.map(r => [r.id, r.cost, r.durHours, r.workers, r.volRemaining, r.volActual, r.durDaysActual, r.start, r.finish]), [
    ['LAB', 92620, 744, 8, 3368, 0, 0, 0, 140], ['EXC', 30600, 288, 2, 408, 0, 0, 7, 121], ['PIL', 23800, 136, 1, 136, 0, 0, 25, 49],
    ['CRP', 37960, 448, 4, 1168, 0, 0, 38, 137], ['STL', 18360, 216, 2, 432, 0, 0, 64, 100], ['MEP', 19530, 224, 3, 504, 0, 0, 78, 148]], 'LAB 92,620 / 744 h / 8 workers / 3,368 h ... exactly the levelled plan of the Spider shot (cost, duration hours, workers, volume, start, finish day)');
  eq(t.reduce((s, r) => s + r.cost, 0), 222870, 'total cost 222,870'); eq(t.reduce((s, r) => s + r.volRemaining, 0), 6016, 'total volume 6,016 h');
  // progress moves volume from remaining to actual: A3 (LAB 4 x 6 d x 8 h = 192 h) completed
  const done = { ...p, dataDate: 20, activities: p.activities.map(a => (a.id === 'A3' ? { ...a, status: 'Complete', actStart: 7, actFinish: 15 } : a)) };
  const t2 = MST.resourceTable(done, RM.readAssignments(done), plan);
  eq([t2.find(r => r.id === 'LAB').volActual, t2.find(r => r.id === 'LAB').volRemaining], [192, 3176], 'A3 complete: 192 LAB hours are actual, 3,176 remain');
  const act = { ...p, activities: p.activities.map(a => (a.id === 'A4' ? { ...a, status: 'Active', remain: 2 } : a)) };
  near(MST.resourceTable(act, RM.readAssignments(act), plan).find(r => r.id === 'EXC').volActual, 0.75 * 2 * 64, 'A4 active with 2 of 8 days left: 75 % of its 128 EXC hours (96) are actual', 1e-9);
}
section('F17 properties: decimal quantity, calendar, cost components, flags, notify, add / remove');
{
  const p0 = road(), P = (patch, rid = 'R1', p = p0) => MST.setResource(p, rid, patch);
  const r = P({ name: 'Drill rigs', cap: 2.5 }); ok(!r.error, 'name and a decimal quantity accepted on a Spider project');
  const rr = RM.readResources(r.project).find(x => x.id === 'R1');
  eq([rr.name, rr.cap, rr.capDay], ['Drill rigs', 2.5, 3], 'quantity 2.5 in the source, the day grid mirrors round(2.5) = 3');
  eq(readSpiderResourceModel(r.project.spiderSource).resources.get('R1').capacity, 2.5, 'the Spider levelling reads capacity 2.5'); ok(!spiderAnalysis(r.project).stale, 'in step with its source');
  eq(MST.setResource(E.buildConstruction(), 'LAB', { cap: 2.5 }).error, 'fraction', 'the day grid holds whole units: 2.5 is refused'); eq(MST.setResource(E.buildConstruction(), 'LAB', { cap: 9 }).project.resources[0].cap, 9, 'whole quantity accepted');
  eq([P({ cap: 0 }).error, P({ name: ' ' }).error, P({ type: 'x' }).error, P({ email: 'nope' }).error, P({ costs: [{ comp: '', perHour: 1 }] }).error, P({ calendar: 'NOPE' }).error, MST.setResource(p0, 'ZZ', {}).error], ['cap', 'name', 'type', 'email', 'costs', 'calendar', 'unknown'], 'invalid input is refused with a reason');
  // cost components: Hire 75 + Fuel 5 per hour; the day grid mirrors rate per day = 80 x 8
  const c = P({ costs: [{ comp: 'Hire', perHour: 75 }, { comp: 'Fuel', perHour: 5 }] }).project, rc = RM.readResources(c).find(x => x.id === 'R1');
  eq([rc.perHour, rc.costs.length, c.resources.find(x => x.id === 'R1').rate], [80, 2, 640], 'cost per hour 80 (Hire 75 + Fuel 5); rate per day 640 on the day grid');
  near(RM.readAssignments(c).rows.find(x => x.key === 'drl|r|R1').cost, 47.619 * 11 * 80, 'assignment cost follows the components', 1e-6);
  // flags and notify
  let f = P({ peak: false, aggregate: false, notify: 'plant desk', email: 'plant.manager@example.com', type: 'nonlabour', pool: 'EQP' }).project;
  const rf = RM.readResources(f).find(x => x.id === 'R1');
  eq([rf.peak, rf.aggregate, rf.notify, rf.email, rf.type, rf.pool], [false, false, 'plant desk', 'plant.manager@example.com', 'nonlabour', 'EQP'], 'flags, notify, e-mail, type and pool read back');
  eq(JSON.parse(JSON.stringify(f)).ext.F17.res.R1.peak, false, 'only the "off" flags are stored'); f = MST.setResource(f, 'R1', { peak: true, aggregate: true }).project; ok(!('peak' in f.ext.F17.res.R1) && RM.readResources(f)[0].peak, 'switching back on removes the entry');
  // use in scheduling off: the Spider levelling leaves the resource unlimited (still priced)
  const pq = SP.spiderToProject(build({ acts: [act('P', 8), act('Q', 8)], over: { resources: [{ Code: 'R1', Name: 'Crew', Calen: 'CAL', Number: '1' }], resourcesCosts: [{ ResCode: 'R1', CostCode: 'x', Hour: '10' }], assigns: [{ OperCode: 'P', ResCode: 'R1', Number: '1' }, { OperCode: 'Q', ResCode: 'R1', Number: '1' }] } })).project;
  eq(runSpiderLevel(pq, {}).links.length, 1, 'precondition: capacity 1, P and Q are sequenced');
  const off = MST.setResource(pq, 'R1', { use: false }).project;
  eq(off.spiderSource.resources[0].f_UseInSched, 'No', 'use in scheduling off is written as f_UseInSched = No'); eq(runSpiderLevel(off, {}).links.length, 0, 'not levelled any more: P and Q run together');
  eq(RM.rollup(off, RM.readAssignments(off).rows).byRes.get('R1').cost, 160, 'but still priced: 16 h x 10');
  eq(RM.readResources(off)[0].use, false, 'and read back as off');
  // day grid: the flag is kept with the project (reports use it), no engine reads it
  eq(RM.readResources(MST.setResource(E.buildConstruction(), 'EXC', { use: false }).project).find(x => x.id === 'EXC').use, false, 'day grid: use = off kept in ext.F17');
  // calendar of a resource (Spider): writes Calen, the effective calendar follows
  const cal = MST.setResource(pq, 'R1', { calendar: 'RC' }).project; eq(cal.spiderSource.resources[0].Calen, 'RC', 'the resource calendar is written (a calendar of the file)');
  ok(spiderAnalysis(cal).ok, 'the Spider CPM solves with the resource calendar');
  // add and remove
  const add = MST.addResource(p0, { id: 'R9', name: 'Surveyor', cap: 1.5, perHour: 40 }); ok(!add.error, 'a resource is added');
  eq([RM.readResources(add.project).find(x => x.id === 'R9').cap, add.project.resources.find(x => x.id === 'R9').rate, add.project.spiderSource.resources.some(x => x.Code === 'R9')], [1.5, 320, true], 'quantity 1.5, rate 40 x 8 = 320 a day, a row in the source');
  ok(!spiderAnalysis(add.project).stale, 'in step'); eq(MST.addResource(p0, { id: 'R1', name: 'x' }).error, 'exists', 'a duplicate code is refused'); eq(MST.addResource(p0, { id: 'a b', name: 'x' }).error, 'code', 'a bad code is refused');
  const del = MST.removeResource(p0, 'R1'); eq([del.error, del.n], ['in-use', 1], 'a resource with assignments is not removed silently');
  const gone = MST.removeResource(p0, 'R1', { withAssignments: true }).project; ok(!gone.resources.some(x => x.id === 'R1') && !gone.spiderSource.assigns.some(x => x.ResCode === 'R1') && gone.activities.find(a => a.id === 'drl').req.R1 === undefined, 'removed with its assignments (day grid and source)');
  ok(!spiderAnalysis(gone).stale && MST.removeResource(add.project, 'R9').project.resources.length === 3, 'in step; an unused resource goes without a fuss');
}
section('F17 flag-effect previews and resource centres');
{
  const p = E.buildConstruction(), c = E.solveCPM(p), lv = E.airl(p, E.makeOrder(p, 'LST'));
  const unlev = { usage: c.usage, S: c.S, F: c.F, makespan: c.makespan, day0: 0 }, lev = { usage: lv.usage, S: lv.S, F: lv.F, makespan: lv.makespan, day0: 0 };
  const pk = MST.flagPreview(p, 'EXC', 'peak', unlev); eq([pk.before, pk.after, pk.left, pk.cost], [29, 21, 8, 30600], 'Peak off for EXC: overloaded res-days 29 -> 21, 8 leave the report, cost 30,600 unchanged');
  const q = MST.setCentre(p, { id: 'GWP', name: 'Groundworks plant', members: ['EXC', 'PIL', 'NOPE'], limit: 3 }).project;
  eq(MST.readCentres(q), [{ id: 'GWP', name: 'Groundworks plant', members: ['EXC', 'PIL'], limit: 3, mode: 'sum', source: null }], 'a centre keeps its members (unknown ones dropped) and its simple-sum limit');
  const ag = MST.flagPreview(q, 'EXC', 'aggregate', unlev); eq([ag.centres[0].name, ag.centres[0].before, ag.centres[0].after, ag.centres[0].limit], ['Groundworks plant', 5, 2, 3], 'Aggregate off for EXC: the centre peak 5 -> 2 (PIL only), limit 3');
  const m = (pl) => LD.loadingModel({ project: q, resources: RM.readResources(q), usage: pl.usage, S: pl.S, F: pl.F, makespan: pl.makespan });
  const cm = MST.centreModel(q, m(unlev))[0], cl = MST.centreModel(q, m(lev))[0];
  eq([cm.peak, cm.limit, cm.over, cl.over], [5, 3, 8, 0], 'centre histogram against its limit: peak 5 > 3 on 8 days; after levelling the sum stays within 3');
  const q2 = MST.setResource(q, 'EXC', { aggregate: false }).project; eq(MST.centreModel(q2, m(unlev))[0].peak, 2, 'a resource with Aggregate off leaves the centre sum');
  eq([MST.setCentre(p, { id: 'x y', name: 'n', members: [] }).error, MST.setCentre(p, { id: 'X', name: '', members: [] }).error, MST.setCentre(p, { id: 'X', name: 'n', members: [], limit: -1 }).error], ['code', 'name', 'limit'], 'centre input is checked');
  eq(MST.readCentres(MST.removeCentre(q, 'GWP').project), [], 'a centre is removed');
  eq(MST.readCentres(MST.removeResource(q, 'PIL', { withAssignments: true }).project)[0].members, ['EXC'], 'removing a resource takes it out of its centres');
  // use in scheduling: levelled finish before / after through a runLevel callback
  const pq = SP.spiderToProject(build({ acts: [act('P', 8), act('Q', 8)], over: { resources: [{ Code: 'R1', Name: 'Crew', Calen: 'CAL', Number: '1' }], assigns: [{ OperCode: 'P', ResCode: 'R1', Number: '1' }, { OperCode: 'Q', ResCode: 'R1', Number: '1' }] } })).project;
  const us = MST.flagPreview(pq, 'R1', 'use', unlev, { runLevel: (pr) => runSpiderLevel(pr, {}) }); eq(us.levelled, { before: 16, after: 8 }, 'Use in scheduling off: levelled 16 working hours -> 8 (as CPM)');
  eq(MST.flagPreview(p, 'EXC', 'use', unlev, { runLevel: () => null }).levelled, null, 'a day-grid project has no Spider levelling to preview');
  // P6 resource codes -> centres (the importer keeps resource.p6Id)
  const px = { ...p, resources: p.resources.map((r, i) => ({ ...r, p6Id: String(100 + i) })) };
  const tables = { RCATTYPE: { rows: [{ rsrc_catg_type_id: '1', rsrc_catg_type: 'Trade' }] }, RCATVAL: { rows: [{ rsrc_catg_id: '10', rsrc_catg_type_id: '1', rsrc_catg_short_name: 'CIV', rsrc_catg_name: 'Civil' }, { rsrc_catg_id: '11', rsrc_catg_type_id: '1', rsrc_catg_short_name: 'PLT', rsrc_catg_name: 'Plant' }] },
    RSRCRCAT: { rows: [{ rsrc_id: '100', rsrc_catg_type_id: '1', rsrc_catg_id: '10' }, { rsrc_id: '103', rsrc_catg_type_id: '1', rsrc_catg_id: '10' }, { rsrc_id: '101', rsrc_catg_type_id: '1', rsrc_catg_id: '11' }, { rsrc_id: '102', rsrc_catg_type_id: '1', rsrc_catg_id: '11' }, { rsrc_id: '999', rsrc_catg_type_id: '1', rsrc_catg_id: '11' }] } };
  eq(MST.centresFromXer(px, tables).map(g => [g.type, g.value, g.id, g.members]), [['Trade', 'Civil', 'CIV', ['LAB', 'CRP']], ['Trade', 'Plant', 'PLT', ['EXC', 'PIL']]], 'P6 resource codes become centres: Trade / Civil = LAB + CRP, Trade / Plant = EXC + PIL (unknown ids skipped)');
  eq(MST.centresFromXer(px, {}), [], 'a file without resource codes gives none');
}

// ================================================================= strings: every key a c05 window uses exists in English and Indonesian
section('i18n: every ws.f11 / f14 / f17 / f51 / f57 key used by the c05 windows exists in both languages');
{
  const dir = fileURLToPath(new URL('../src/workspace/windows/', import.meta.url));
  const files = readdirSync(dir).filter(f => /^F(11|14|17|51|57)Window\.jsx$|^c05.*\.jsx$/.test(f));
  ok(files.length >= 1, 'c05 windows found');
  const used = new Set(), dyn = new Set();
  for (const f of files) {
    const text = readFileSync(dir + f, 'utf8');
    for (const m of text.matchAll(/['"`](ws\.f(?:11|14|17|51|57)\.[a-z0-9_]+)['"`]/g)) if (!m[1].endsWith('_')) used.add(m[1]);
    for (const m of text.matchAll(/['"`](ws\.f(?:11|14|17|51|57)\.[a-z0-9_]+_)['"`]\s*\+/g)) dyn.add(m[1]);
  }
  const missing = [...used].filter(k => !(k in c05.en) || !(k in c05.id) || !c05.en[k] && !/col_flag$/.test(k));
  eq(missing, [], 'every literal key is defined (en + id)');
  for (const pre of dyn) ok(Object.keys(c05.en).some(k => k.startsWith(pre)), 'the dynamic key family ' + pre + '* has members');
  eq(Object.keys(c05.en).sort().join('|'), Object.keys(c05.id).sort().join('|'), 'en and id carry the same keys');
  for (const [k, v] of Object.entries(c05.en)) { const a = (v.match(/\{\w+\}/g) || []).sort().join(), b = (c05.id[k].match(/\{\w+\}/g) || []).sort().join(); if (a !== b) eq(b, a, 'placeholders of ' + k); }
  ok(!Object.values({ ...c05.en, ...c05.id }).some(v => /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(v)), 'no emoji in the strings');
}

console.log(`test-ws-c05: ${passes} checks passed`);
