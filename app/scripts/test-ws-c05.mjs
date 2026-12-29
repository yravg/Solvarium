// Workspace cluster c05 (Resources): F11 assignments, F14 resource loading, F17 resource master, F51 crews / skills / teams, F57 periods.
// Pure logic of src/workspace/logic/* on synthetic projects (the Riverside demo and Spider-shaped JSON built here), every expectation computed by hand.
// The windows are covered by scripts/test-ws-c05-ui.mjs. No client data.
//
// Usage: npm run test:ws-c05
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import c05 from '../src/i18n/ws/c05.json' with { type: 'json' };
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import { BASE, act, link, build, sd, iso } from './spider-synth.mjs';
import * as CALC from '../src/workspace/logic/assignCalc.ts';
import * as RM from '../src/workspace/logic/resModel.js';
import { syncSpiderSource } from '../src/io/spiderEdit.ts';
import { spiderAnalysis } from '../src/analysis/parity/api.ts';
import { readSpiderResourceModel } from '../src/analysis/parity/spiderRsc.ts';
import { resizePreview, variableRows } from '../src/workspace/logic/resize.ts';
import { planContext, bookingsOf, usageOf } from '../src/workspace/logic/plan.js';
import * as LD from '../src/workspace/logic/loading.ts';
import * as MST from '../src/workspace/logic/resMaster.ts';
import * as CR from '../src/workspace/logic/crews.js';
import * as PR from '../src/workspace/logic/periods.ts';
import * as OT from '../src/workspace/logic/overtime.ts';
// the demand the Spider levelling reads for one activity: { resource: units } (crew members expanded)
const RSCmodel = (p, actCode) => Object.fromEntries(readSpiderResourceModel(p.spiderSource).demands.get(actCode).fixed.map(d => [d.res, d.units]));
import { runSpiderLevel, levelledForApp } from '../src/analysis/parity/spiderLevel.js';

let passes = 0;
const ok = (c, m) => { assert.ok(c, m); passes++; };
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m + ` [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`); passes++; };
const near = (a, b, m, tol = 1e-6) => { assert.ok(Math.abs(a - b) <= tol, m + ` [got ${a}, want ${b}]`); passes++; };
const section = (name) => console.log(name);

// ================================================================= F11 the relation: volume = prod x number x load x hours
section('F11 table settings: which optional columns the assignments grid shows (SP-05-05)');
{
  eq(CALC.GRID_COLUMNS.map(c => c.key).join(), 'act,res,type,num,nummin,prod,load,ldmin,var,team,flag,start,finish,float,hours,cost,x', 'the grid has seventeen tracks in board order');
  eq(CALC.OPTIONAL_COLUMNS.join(), 'type,nummin,prod,load,ldmin,var,team,flag,start,finish,float', 'eleven columns can be hidden; activity, resource, Number, hours and cost cannot');
  eq(CALC.gridTemplate([]), '46px minmax(150px,1.4fr) 84px 62px 58px 62px 58px 58px 32px 56px 24px 56px 56px 50px 72px 82px 24px', 'no choice: the grid as before (Team 56 px holds a 48 px field)');
  eq(CALC.gridTemplate(['prod', 'team', 'act', 'nope']).split(' ').map((x, i) => (x === '0px' ? CALC.GRID_COLUMNS[i].key : null)).filter(Boolean).join(), 'prod,team', 'a hidden column has a 0 px track; the fixed columns and unknown keys are ignored');
  eq(CALC.DEFAULT_HIDDEN.join(), 'start,finish,float', 'the added Start / Finish / Float columns are off until chosen');
  eq(JSON.stringify(CALC.actTimes({ S: { A: 2 }, F: { A: 5 }, TF: { A: 3 } }, 'A')), '{"start":2,"finish":5,"float":3}', 'an activity gives its early start, early finish and total float');
  eq(CALC.actTimes({ S: {}, F: {} }, 'A'), null, 'no CPM row, no times');
  eq(CALC.cleanHidden(['team', 'act', 'x', 'team', 'prod']).join(), 'prod,team', 'the saved list is cut to optional keys, once each, in grid order');
}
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
  // package roll-up (House A AT-006)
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
section('F17 canvas alignment: pool filter and group, columns chooser, table export (SP-07-01)');
{
  let p = E.buildConstruction();
  const pools = { LAB: 'MO', CRP: 'MO', EXC: 'MAQ', PIL: 'MAQ', STL: 'EQP', MEP: 'SRV' };
  for (const [id, pool] of Object.entries(pools)) p = MST.setResource(p, id, { pool }).project;
  const lv = E.airl(p, E.makeOrder(p, 'LST')), plan = { usage: lv.usage, S: lv.S, F: lv.F, makespan: lv.makespan, day0: 0 };
  const tbl = MST.resourceTable(p, RM.readAssignments(p), plan);
  eq(MST.POOL_TYPES, ['MO', 'MAQ', 'EQP', 'SRV'], 'the four pool types of the board');
  eq(MST.poolsOf(tbl).map(x => [x.pool, x.n]), [['MO', 2], ['MAQ', 2], ['EQP', 1], ['SRV', 1]], 'pools counted, the standard ones first');
  eq(MST.poolsOf(tbl.map(r => (r.id === 'LAB' ? { ...r, pool: '' } : r))).find(x => x.pool === '').n, 1, 'resources with no pool are counted under the empty pool');
  eq(MST.filterResourceTable(tbl, { pool: 'MAQ' }).map(r => r.id), ['EXC', 'PIL'], 'filter by pool MAQ');
  eq(MST.filterResourceTable(tbl, { pool: 'MO', filter: 'labour' }).map(r => r.id).sort(), tbl.filter(r => r.pool === 'MO' && r.type === 'labour').map(r => r.id).sort(), 'pool combines with the type chips');
  eq(MST.filterResourceTable(tbl.map(r => (r.id === 'LAB' ? { ...r, pool: '' } : r)), { pool: MST.POOL_NONE }).map(r => r.id), ['LAB'], 'the (none) pool shows the resources without a pool');
  eq(MST.filterResourceTable(tbl, { q: 'eqp' }).map(r => r.id), ['STL'], 'the search also matches the pool');
  eq(MST.filterResourceTable(tbl, {}).length, 6, 'no filter keeps every row');
  const g = MST.groupByPool(tbl);
  eq(g.map(x => [x.pool, x.rows.map(r => r.id).join('+')]), [['MO', 'LAB+CRP'], ['MAQ', 'EXC+PIL'], ['EQP', 'STL'], ['SRV', 'MEP']], 'groups in pool order, rows keep their order');
  eq(g[0].cost, 92620 + 37960, 'group cost = sum of its rows'); eq(g.reduce((s, x) => s + x.cost, 0), 222870, 'group costs add up to the total');
  eq(MST.TABLE_COLUMNS.length, 12, 'twelve table columns'); eq(MST.visibleColumns(null), MST.TABLE_COLUMNS, 'no choice shows every column');
  eq(MST.visibleColumns(['cost', 'nope', 'code']), ['code', 'name', 'cost'], 'the chooser keeps table order and drops unknown keys');
  eq(MST.visibleColumns([]), ['code', 'name'], 'code and name can never be hidden');
  const ex = MST.tableForExport(MST.filterResourceTable(tbl, { pool: 'MO' }), ['code', 'pool', 'qty', 'cost'], (k) => 'L:' + k, (d) => 'D' + d);
  eq(ex.cols, ['L:code', 'L:pool', 'L:qty', 'L:cost'], 'export header uses the labels'); eq(ex.rows.map(r => [r[0], r[1], r[3]]), [['LAB', 'MO', 92620], ['CRP', 'MO', 37960]], 'export rows follow the filter, numbers stay numbers');
  eq(MST.tableForExport(tbl, ['start'], (k) => k, (d) => 'D' + d).rows[0][0], 'D0', 'dates go through the formatter');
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
  const pq = SP.spiderToProject(build({ acts: [act('P', 8), act('Q', 8)], over: { resources: [{ Code: 'R1', Name: 'Crew', Calen: 'CAL', Number: '1' }], resourcesCosts: [{ ResCode: 'R1', CostCode: 'x', Hour: '10' }], assigns: [{ OperCode: 'P', ResCode: 'R1', Number: '1', Load: '100' }, { OperCode: 'Q', ResCode: 'R1', Number: '1', Load: '100' }] } })).project;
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
  eq(MST.readCentres(q), [{ id: 'GWP', name: 'Groundworks plant', members: ['EXC', 'PIL'], limit: 3, mode: 'sum', simpleSum: false, source: null }], 'a centre keeps its members (unknown ones dropped) and its simple-sum limit');
  const ag = MST.flagPreview(q, 'EXC', 'aggregate', unlev); eq([ag.centres[0].name, ag.centres[0].before, ag.centres[0].after, ag.centres[0].limit], ['Groundworks plant', 5, 2, 3], 'Aggregate off for EXC: the centre peak 5 -> 2 (PIL only), limit 3');
  const m = (pl) => LD.loadingModel({ project: q, resources: RM.readResources(q), usage: pl.usage, S: pl.S, F: pl.F, makespan: pl.makespan });
  const cm = MST.centreModel(q, m(unlev))[0], cl = MST.centreModel(q, m(lev))[0];
  eq([cm.peak, cm.limit, cm.over, cl.over], [5, 3, 8, 0], 'centre histogram against its limit: peak 5 > 3 on 8 days; after levelling the sum stays within 3');
  const q2 = MST.setResource(q, 'EXC', { aggregate: false }).project; eq(MST.centreModel(q2, m(unlev))[0].peak, 2, 'a resource with Aggregate off leaves the centre sum');
  eq([MST.setCentre(p, { id: 'x y', name: 'n', members: [] }).error, MST.setCentre(p, { id: 'X', name: '', members: [] }).error, MST.setCentre(p, { id: 'X', name: 'n', members: [], limit: -1 }).error], ['code', 'name', 'limit'], 'centre input is checked');
  eq(MST.readCentres(MST.removeCentre(q, 'GWP').project), [], 'a centre is removed');
  eq(MST.readCentres(MST.removeResource(q, 'PIL', { withAssignments: true }).project)[0].members, ['EXC'], 'removing a resource takes it out of its centres');
  // use in scheduling: levelled finish before / after through a runLevel callback
  const pq = SP.spiderToProject(build({ acts: [act('P', 8), act('Q', 8)], over: { resources: [{ Code: 'R1', Name: 'Crew', Calen: 'CAL', Number: '1' }], assigns: [{ OperCode: 'P', ResCode: 'R1', Number: '1', Load: '100' }, { OperCode: 'Q', ResCode: 'R1', Number: '1', Load: '100' }] } })).project;
  const us = MST.flagPreview(pq, 'R1', 'use', unlev, { runLevel: (pr) => runSpiderLevel(pr, {}) }); eq(us.levelled, { before: 16, after: 8 }, 'Use in scheduling off: levelled 16 working hours -> 8 (as CPM)');
  eq(MST.flagPreview(p, 'EXC', 'use', unlev, { runLevel: () => null }).levelled, null, 'a day-grid project has no Spider levelling to preview');
  // P6 resource codes -> centres (the importer keeps resource.p6Id)
  const px = { ...p, resources: p.resources.map((r, i) => ({ ...r, p6Id: String(100 + i) })) };
  const tables = { RCATTYPE: { rows: [{ rsrc_catg_type_id: '1', rsrc_catg_type: 'Trade' }] }, RCATVAL: { rows: [{ rsrc_catg_id: '10', rsrc_catg_type_id: '1', rsrc_catg_short_name: 'CIV', rsrc_catg_name: 'Civil' }, { rsrc_catg_id: '11', rsrc_catg_type_id: '1', rsrc_catg_short_name: 'PLT', rsrc_catg_name: 'Plant' }] },
    RSRCRCAT: { rows: [{ rsrc_id: '100', rsrc_catg_type_id: '1', rsrc_catg_id: '10' }, { rsrc_id: '103', rsrc_catg_type_id: '1', rsrc_catg_id: '10' }, { rsrc_id: '101', rsrc_catg_type_id: '1', rsrc_catg_id: '11' }, { rsrc_id: '102', rsrc_catg_type_id: '1', rsrc_catg_id: '11' }, { rsrc_id: '999', rsrc_catg_type_id: '1', rsrc_catg_id: '11' }] } };
  eq(MST.centresFromXer(px, tables).map(g => [g.type, g.value, g.id, g.members]), [['Trade', 'Civil', 'CIV', ['LAB', 'CRP']], ['Trade', 'Plant', 'PLT', ['EXC', 'PIL']]], 'P6 resource codes become centres: Trade / Civil = LAB + CRP, Trade / Plant = EXC + PIL (unknown ids skipped)');
  eq(MST.centresFromXer(px, {}), [], 'a file without resource codes gives none');
}

// ================================================================= F51 crews, skill pools, teams
section('F51 crews: members x quantities, cost, change list, future-only updates (Spider source)');
// A9 56 h, A10 48 h, A12 48 h, A13 48 h all work with the Concrete crew CONC = CRP 2 + LAB 4; CRP 4 @ 32.5/h (260/d), LAB 8 @ 27.5/h (220/d)
const concFile = () => build({
  acts: [act('A9', 56, { Name: 'Pile caps A' }), act('A10', 48, { Name: 'Pile caps B' }), act('A12', 48, { Name: 'Ground slab A' }), act('A13', 48, { Name: 'Ground slab B' }), act('A16', 40, { Name: 'Roof structure' })],
  over: {
    resources: [{ Code: 'CRP', Name: 'Carpenters', Calen: 'CAL', Number: '4' }, { Code: 'LAB', Name: 'Laborers', Calen: 'CAL', Number: '8' }, { Code: 'PIL', Name: 'Piling rig', Calen: 'CAL', Number: '1' }],
    resourcesCosts: [{ ResCode: 'CRP', CostCode: 'x', Hour: '32.5' }, { ResCode: 'LAB', CostCode: 'x', Hour: '27.5' }, { ResCode: 'PIL', CostCode: 'x', Hour: '175' }],
    resourcesMults: [{ Code: 'CONC', Name: 'Concrete crew', ContentCodes: '2 CRP R 100 |4 LAB R 100' }, { Code: 'PILC', Name: 'Piling crew', ContentCodes: '1 PIL R 100 |2 LAB R 100' }],
    resourcesSkills: [{ Code: 'CARP', Name: 'Carpenter', ContentCodes: 'R CRP  100' }],
    assignsResourcesMults: ['A9', 'A10', 'A12', 'A13'].map(a => ({ OperCode: a, Code: 'CONC', Number: '1' })).concat([{ OperCode: 'A16', Code: 'PILC', Number: '1' }]),
  },
});
const conc = () => SP.spiderToProject(concFile()).project;
{
  const p = conc(), crews = CR.readCrews(p), c = (k) => crews.find(x => x.code === k);
  eq(crews.map(x => [x.code, x.name, x.costDay, x.usedBy]), [['CONC', 'Concrete crew', 1400, ['A9', 'A10', 'A12', 'A13']], ['PILC', 'Piling crew', 1840, ['A16']]], 'Piling crew PIL 1 + LAB 2 = 1,840 a day, Concrete crew CRP 2 + LAB 4 = 1,400 a day, with where they are used');
  eq(c('CONC').members.map(m => [m.kind, m.code, m.units, m.load]), [['R', 'CRP', 2, 100], ['R', 'LAB', 4, 100]], 'members x quantities x load');
  // changing LAB 4 -> 5: the change list names every activity and the cost
  const next = [{ code: 'CRP', units: 2 }, { code: 'LAB', units: 5 }];
  const cl = CR.crewChangeList(p, 'CONC', next);
  eq(cl.rows.map(r => [r.act, r.wd, r.before.LAB, r.after.LAB, Math.round(r.costAfter - r.costBefore)]), [['A9', 7, 4, 5, 1540], ['A10', 6, 4, 5, 1320], ['A12', 6, 4, 5, 1320], ['A13', 6, 4, 5, 1320]], 'LAB 4 -> 5: A9 +1,540, A10 / A12 / A13 +1,320 each');
  near(cl.total, 5500, 'crew change +5,500 over 4 activities');
  const r = CR.setCrew(p, 'CONC', { members: next }); ok(!r.error, 'the crew is updated');
  eq(r.project.spiderSource.resourcesMults[0].ContentCodes, '2 CRP R 100 |5 LAB R 100', 'ContentCodes written in the Spider format');
  eq(RSCmodel(r.project, 'A9'), { LAB: 5, CRP: 2 }, 'the levelling now books LAB 5 for A9 (it reads the crew rows)'); ok(!spiderAnalysis(r.project).stale, 'in step');
  eq(r.changed, ['A9', 'A10', 'A12', 'A13'], 'all four change in full when nothing has started');
  // update participants: future assignments only. A9 has started: it keeps the old crew (a frozen copy)
  const f = CR.setCrew(p, 'CONC', { members: next }, { futureOnly: true, started: new Set(['A9']) });
  eq([f.changed, f.frozen, f.copy], [['A10', 'A12', 'A13'], ['A9'], 'CONC~1'], 'A9 started: three activities change, A9 keeps the old members through the copy CONC~1');
  eq(RSCmodel(f.project, 'A9'), { CRP: 2, LAB: 4 }, 'A9 still books LAB 4'); eq(RSCmodel(f.project, 'A10'), { CRP: 2, LAB: 5 }, 'A10 books LAB 5');
  near(CR.crewChangeList(p, 'CONC', next, { only: new Set(['A10', 'A12', 'A13']) }).total, 3960, 'the change list of the future part: +3,960');
  eq(CR.readCrews(f.project).map(x => [x.code, x.usedBy.length]), [['CONC', 3], ['PILC', 1], ['CONC~1', 1]], 'the crew list shows the copy with its one activity');
  eq(CR.whereUsed(f.project, 'crew', 'CONC~1').map(x => x.act), ['A9'], 'where used: A9 via the frozen copy');
  // add, assign, unassign, remove
  const add = CR.addCrew(p, { code: 'LAYOUT', name: 'Layout crew', members: [{ code: 'CRP', units: 1 }, { code: 'LAB', units: 3, load: 50 }] }); ok(!add.error, 'a crew is added');
  eq(add.project.spiderSource.resourcesMults.at(-1).ContentCodes, '1 CRP R 100 |3 LAB R 50', 'with a member load of 50 %');
  eq([CR.readCrews(p).find(x => x.code === 'CONC').imported, CR.readCrews(add.project).find(x => x.code === 'LAYOUT').imported, CR.readCrews(add.project).find(x => x.code === 'CONC').imported], [true, false, true], 'crews read from the imported file carry the imported tag; a crew made here and the frozen copies do not');
  eq(CR.readCrews(f.project).find(x => x.code === 'CONC~1').imported, false, 'a frozen copy is not imported');
  eq([CR.addCrew(p, { code: 'CONC', name: 'x', members: [{ code: 'CRP', units: 1 }] }).error, CR.addCrew(p, { code: 'a b', name: 'x', members: [{ code: 'CRP', units: 1 }] }).error, CR.addCrew(p, { code: 'Z', name: 'x', members: [] }).error, CR.addCrew(p, { code: 'Z', name: 'x', members: [{ code: 'NOPE', units: 1 }] }).error, CR.addCrew(p, { code: 'Z', name: 'x', members: [{ code: 'CRP', units: 0 }] }).error, CR.addCrew(p, { code: 'Z', name: 'x', members: [{ code: 'CRP', units: 1, load: 150 }] }).error], ['exists', 'code', 'members', 'member', 'units', 'load'], 'input errors carry a reason');
  const as = CR.assignCrew(add.project, 'A16', 'LAYOUT'); eq(CR.readCrews(as.project).find(x => x.code === 'LAYOUT').usedBy, ['A16'], 'assigned to A16'); eq(CR.assignCrew(as.project, 'A16', 'LAYOUT').error, 'exists', 'twice is refused');
  eq(RM.readAssignments(as.project).rows.filter(x => x.act === 'A16').map(x => x.code), ['PILC', 'LAYOUT'], 'F11 lists the crew rows of the activity');
  ok(!spiderAnalysis(as.project).stale && syncSpiderSource(as.project).changed === false, 'in step, nothing for the sync to rewrite');
  eq(CR.unassignCrew(as.project, 'A16', 'LAYOUT').project.spiderSource.assignsResourcesMults.length, 5, 'unassigned');
  const rm = CR.removeCrew(p, 'CONC'); eq([rm.error, rm.n], ['in-use', 4], 'a used crew is not removed silently');
  const gone = CR.removeCrew(p, 'CONC', { withAssignments: true }).project; ok(!gone.spiderSource.resourcesMults.some(m => m.Code === 'CONC') && !gone.spiderSource.assignsResourcesMults.some(r => r.Code === 'CONC'), 'removed with its assignments');
  eq(CR.removeCrew(add.project, 'LAYOUT').project.spiderSource.resourcesMults.length, 2, 'an unused crew goes');
  // the assignment hierarchy of A16: team -> multi-resource -> resources
  const h = CR.hierarchy(p, 'A16'); eq(h.length, 1, 'one (unnamed) team'); eq([h[0].crews[0].code, h[0].crews[0].resources.map(x => [x.res, x.units, x.costDay])], ['PILC', [['PIL', 1, 1400], ['LAB', 2, 440]]], 'crew PILC: PIL x 1 at 1,400 a day, LAB x 2 at 440');
}
section('F51 crews on the day grid: members expand into the whole-unit demand');
{
  const p = E.buildConstruction(), A2 = (q) => q.activities.find(a => a.id === 'A2').req;
  const add = CR.addCrew(p, { code: 'PC', name: 'Piling crew', members: [{ code: 'PIL', units: 1 }, { code: 'LAB', units: 2 }] }); ok(!add.error, 'crew added to the ext store');
  eq(CR.readCrews(add.project)[0].store, 'ext', 'stored with the project');
  const as = CR.assignCrew(add.project, 'A2', 'PC'); eq(A2(as.project), { LAB: 5, PIL: 1 }, 'assigning adds PIL 1 + LAB 2 to A2 (LAB 3 + 2)');
  const up = CR.setCrew(as.project, 'PC', { members: [{ code: 'PIL', units: 1 }, { code: 'LAB', units: 3 }] }); eq([A2(up.project), up.changed], [{ LAB: 6, PIL: 1 }, ['A2']], 'the crew edit changes exactly the crew part: LAB 3 + 3');
  const fz = CR.setCrew(as.project, 'PC', { members: [{ code: 'PIL', units: 1 }, { code: 'LAB', units: 3 }] }, { futureOnly: true, started: new Set(['A2']) }); eq([A2(fz.project), fz.frozen], [{ LAB: 5, PIL: 1 }, ['A2']], 'a started activity keeps the old demand');
  eq(A2(CR.unassignCrew(up.project, 'A2', 'PC').project), { LAB: 3 }, 'unassigning takes the crew part away again, the direct demand stays');
  eq(CR.assignCrew(CR.addCrew(p, { code: 'H', name: 'Half', members: [{ code: 'LAB', units: 1.5 }] }).project, 'A2', 'H').error, 'fraction', 'a fractional crew demand needs the Spider calculation: refused on the day grid');
  eq(CR.setCrew(as.project, 'PC', { members: [{ code: 'PIL', units: 1 }, { code: 'LAB', units: 2.5 }] }).error, 'fraction', 'and so is an edit to a fraction');
  const del = CR.removeCrew(as.project, 'PC'); eq([del.error, del.n], ['in-use', 1], 'in use');
  eq(A2(CR.removeCrew(as.project, 'PC', { withAssignments: true }).project), { LAB: 3 }, 'removed with its demand'); ok(JSON.parse(JSON.stringify(as.project)).ext.F51.contrib.A2.PC.LAB === 2, 'what the crew added is remembered (plain JSON)');
}
section('F51 skill pools: priority, productivity, resolution order');
{
  const p = conc();
  const mk = (members, type = 'quantity') => CR.setSkill(p, { code: 'EXOP', name: 'Excavator operator', type, members });
  const r = mk([{ res: 'LAB', priority: 2, load: 100 }, { res: 'CRP', priority: 1, load: 100, prod: 32 }], 'productivity'); ok(!r.error, 'a skill is created');
  eq(r.project.spiderSource.resourcesSkills.find(s => s.Code === 'EXOP').ContentCodes, 'R CRP 100 |R LAB 100', 'ContentCodes in priority order (the levelling tries the first member first)');
  const sk = CR.readSkills(r.project).find(s => s.code === 'EXOP');
  eq([sk.type, sk.resolves, sk.members.map(m => [m.res, m.priority, m.prod])], ['productivity', ['CRP', 'LAB'], [['CRP', 1, 32], ['LAB', 2, null]]], 'type, resolution order and productivity per member read back');
  // equal priority: the cheaper member first (LAB 27.5 / h before CRP 32.5 / h)
  eq(CR.readSkills(mk([{ res: 'CRP', priority: 1 }, { res: 'LAB', priority: 1 }]).project).find(s => s.code === 'EXOP').resolves, ['LAB', 'CRP'], 'same priority: cost decides (LAB 27.5 before CRP 32.5)');
  eq([mk([]).error, mk([{ res: 'NOPE', priority: 1 }]).error, mk([{ res: 'CRP', priority: 0 }]).error, mk([{ res: 'CRP', priority: 1, load: 0 }]).error, mk([{ res: 'CRP', priority: 1, prod: -1 }]).error, mk([{ res: 'CRP', priority: 1 }, { res: 'CRP', priority: 2 }]).error], ['members', 'member', 'priority', 'load', 'prod', 'member'], 'skill input is checked');
  // the Spider levelling takes the first member that fits: with priority CRP first the skill resolves to CRP, flipped to LAB
  const build2 = (order) => { const q = CR.setSkill(p, { code: 'POOLX', name: 'Pool', type: 'quantity', members: order.map((id, i) => ({ res: id, priority: i + 1 })) }).project; let s2 = JSON.parse(JSON.stringify(q.spiderSource)); s2.resourcesMults.push({ Code: 'ONEPOOL', Name: 'One of pool', ContentCodes: '1 POOLX P 100' }); s2.assignsResourcesMults.push({ OperCode: 'A16', Code: 'ONEPOOL', Number: '1' }); return { ...q, spiderSource: s2 }; };
  const pick = (q) => { const run = runSpiderLevel(q, {}), i = run.net.tasks.findIndex(t => t.code === 'A16'); return run.res.assigned[i].filter(x => x.pool).map(x => x.res); };
  eq([pick(build2(['CRP', 'LAB'])), pick(build2(['LAB', 'CRP']))], [['CRP'], ['LAB']], 'the pool resolves to the highest-priority member that fits (CRP first, then LAB first)');
  // where used: skill CARP is not in any crew yet; add it to a crew
  const withP = CR.setCrew(p, 'PILC', { members: [{ code: 'PIL', units: 1 }, { kind: 'P', code: 'CARP', units: 1 }] });
  eq(CR.whereUsed(withP.project, 'skill', 'CARP').map(x => [x.act, x.via, x.crew]), [['A16', 'skill', 'PILC']], 'where used: skill Carpenter is drawn by A16 through the Piling crew');
  eq(CR.removeSkill(withP.project, 'CARP').error, 'in-use', 'a skill in a crew is not removed'); eq(CR.removeSkill(p, 'CARP').project.spiderSource.resourcesSkills.length, 0, 'an unused skill is removed');
  const hp = CR.hierarchy(withP.project, 'A16')[0].crews[0]; eq([hp.skills[0].code, hp.skills[0].member.res], ['CARP', 'CRP'], 'hierarchy: crew -> skill Carpenter -> resource CRP');
}
section('F51 teams: independent timing, start lag, share rule, priority, calendar check');
{
  let p = E.buildConstruction();
  const H = p.horizon, wdWE = E.makeCalendar('wdWE', 'Weekend', [0, 0, 0, 0, 0, 1, 1], 0, H);
  p = { ...p, calendars: { ...p.calendars, wdWE } };
  p = RM.setVolume(p, 'A4', 6400, 'm3').project;
  const asg = (q, key, patch) => RM.setAssignment(q, key, patch).project;
  p = asg(p, 'A4|r|EXC', { prod: 35, team: 'T1' }); p = asg(p, 'A4|r|LAB', { prod: 10, team: 'T2' });
  p = CR.setTeam(p, 'A4', 'T2', { lag: 8 }).project;
  const m = CR.teamModel(p, 'A4'); ok(m.ok, 'teams calculate');
  eq(m.teams.map(t => [t.id, t.rate, t.share, t.vol, t.hours, t.start, t.finish]), [['T1', 70, 70, 4480, 64, 0, 64], ['T2', 30, 30, 1920, 64, 8, 72]], 'T1 EXC 2 x 35 = 70 / h gets 4,480 m3 (70 %), T2 LAB 3 x 10 = 30 / h gets 1,920 m3 (30 %); T2 starts one working day later');
  eq([m.hours, m.cost], [72, 14880], 'the activity lasts 72 h (T2: 8 + 64); team costs roll up: 9,600 + 5,280 = 14,880');
  // priority decides when the number of teams is capped
  p = CR.setTeam(p, 'A4', 'T1', { prio: 2 }).project; p = CR.setTeam(p, 'A4', 'T2', { prio: 1 }).project;
  const cap = CR.teamModel(CR.setTeamRule(p, 'A4', { maxTeams: 1 }).project, 'A4');
  eq(cap.teams.map(t => [t.id, t.used, t.share]), [['T1', false, 0], ['T2', true, 100]], 'maxTeams 1: priority decides (T2 first), T1 is listed as not used');
  near(cap.hours, 6400 / 30, 'T2 alone: 6,400 / 30 = 213.33 h', 1e-4);
  // manual shares
  let pm = CR.setTeamRule(p, 'A4', { share: 'manual' }).project; pm = CR.setTeam(pm, 'A4', 'T1', { share: 80 }).project; pm = CR.setTeam(pm, 'A4', 'T2', { share: 20 }).project;
  const mm = CR.teamModel(pm, 'A4'); eq(mm.teams.map(t => [t.id, t.vol, t.hours]), [['T1', 5120, 73.142857], ['T2', 1280, 42.666667]], 'manual 80 / 20: 5,120 m3 in 73.14 h, 1,280 m3 in 42.67 h'); near(mm.hours, 73.142857, 'activity = max(0 + 73.14, 8 + 42.67)', 1e-6);
  eq(CR.teamModel(CR.setTeam(pm, 'A4', 'T2', { share: 30 }).project, 'A4').error, 'share-sum', 'manual shares must add up to 100');
  // calendar: a team on a weekend-only calendar never overlaps the activity's 5-day calendar: the calculation is aborted with the reason
  let pc = asg(p, 'A4|r|LAB', { team: 'T3' }); pc = CR.setTeam(pc, 'A4', 'T3', { calendar: 'wdWE' }).project;
  const ab = CR.teamModel(pc, 'A4'); eq([ab.ok, ab.error, ab.team, ab.calendar], [false, 'no-overlap', 'T3', 'wdWE'], 'team calendar wdWE has no overlap with the activity calendar wd5: aborted');
  eq(CR.calendarOverlap(p, 'wd5', 'wd5'), { days: CR.calendarOverlap(p, 'wd5', 'wd5').of, of: CR.calendarOverlap(p, 'wd5', 'wd5').of, pct: 100 }, 'wd5 with wd5: 100 %'); eq(CR.calendarOverlap(p, 'wd5', 'wdWE').pct, 0, 'wd5 with the weekend calendar: 0 %'); eq(CR.calendarOverlap(p, 'all7', 'wd5').pct, 100, 'a 5-day team inside a 24/7 activity overlaps 100 %'); const o75 = CR.calendarOverlap(p, 'wd5', 'all7').pct; ok(o75 > 70 && o75 < 72.5, 'a 24/7 team against a 5-day activity overlaps 5 / 7 = 71 %: ' + o75);
  eq(CR.teamModel(RM.setVolume(p, 'A4', null).project, 'A4').error, 'no-volume', 'no volume: nothing to share');
  eq(CR.teamModel(asg(p, 'A4|r|EXC', { prod: null }), 'A4').error, 'no-prod', 'a team without productivity cannot share by productivity');
  eq(CR.teamModel(E.buildConstruction(), 'A4').error, 'no-teams', 'no teams on the activity');
  eq([CR.setTeam(p, 'A4', 'T1', { lag: -1 }).error, CR.setTeam(p, 'A4', 'T1', { prio: 0 }).error, CR.setTeam(p, 'A4', 'T1', { share: 101 }).error, CR.setTeam(p, 'A4', 'T1', { calendar: 'nope' }).error], ['lag', 'prio', 'share', 'calendar'], 'team input is checked');
  eq(CR.readTeams(p, 'A4').map(t => [t.id, t.lag, t.prio]), [['T1', 0, 2], ['T2', 8, 1]], 'readTeams groups the F11 team labels with their parameters');
}

// ================================================================= F57 periods
section('F57 availability and cost periods: table, recurrence, derived percentages');
const CRP_PERIODS = [
  { start: '2024-07-15', finish: '2024-08-23', qty: 4, cost: 260 },
  { start: '2024-08-26', finish: '2024-08-30', qty: 3, cost: 260, repeat: 'yearly' },
  { start: '2024-09-02', finish: '2024-09-30', qty: 4, cost: 260 },
  { start: '2024-10-01', finish: '2024-10-31', qty: 5, cost: 273 },
  { start: '2024-11-01', finish: '2024-11-21', qty: 4, cost: 273 },
];
{
  const rows = PR.periodRows(4, 260, CRP_PERIODS);
  eq(rows.map(r => [r.qtyPct, r.costPct]), [[null, null], [-25, null], [33.3, null], [25, 5], [-20, null]], 'derived Qty % and Cost % against the previous period: -25 %, +33 %, +25 % / +5 %, -20 %');
  const av = (d) => PR.availableOn(4, CRP_PERIODS, PR.parseDay(d));
  eq([av('2024-07-20'), av('2024-08-27'), av('2024-09-10'), av('2024-10-15'), av('2024-11-05'), av('2024-12-01')], [4, 3, 4, 5, 4, 4], 'available on a day: the covering period, else the base quantity');
  eq([av('2025-08-27'), av('2025-08-25'), av('2026-08-28')], [3, 4, 3], 'the leave week repeats every year on the same dates (27-Aug-2025 is in it, 25-Aug is not, 28-Aug-2026 is)');
  eq(PR.availableOn(2, [{ start: '2024-01-01', finish: '2024-12-31', qty: 3 }, { start: '2024-06-03', finish: '2024-06-07', qty: 0 }], PR.parseDay('2024-06-05')), 0, 'a period inside a longer one wins (the latest start)');
  const wk = { start: '2024-01-01', finish: '2024-01-02', qty: 9, repeat: 'weekly' }; eq(['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-08', '2024-01-09', '2024-01-10'].map(d => PR.availableOn(1, [wk], PR.parseDay(d))), [9, 9, 1, 9, 9, 1], 'weekly repeat: Mon and Tue of every week');
  const mo = { start: '2024-01-30', finish: '2024-02-02', qty: 7, repeat: 'monthly' }; eq([PR.availableOn(1, [mo], PR.parseDay('2024-02-29')), PR.availableOn(1, [mo], PR.parseDay('2024-03-31')), PR.availableOn(1, [mo], PR.parseDay('2024-03-05'))], [7, 7, 1], 'monthly repeat from 30 Jan: 29 Feb (clipped month end) and 31 Mar are inside, 5 Mar is not');
  eq([PR.checkPeriod({ start: 'x', finish: '2024-01-01', qty: 1 }), PR.checkPeriod({ start: '2024-02-01', finish: '2024-01-01', qty: 1 }), PR.checkPeriod({ start: '2024-01-01', finish: '2024-01-02', qty: -1 }), PR.checkPeriod({ start: '2024-01-01', finish: '2024-01-02', qty: 1, cost: 'a' }), PR.checkPeriod({ start: '2024-01-01', finish: '2024-01-02', qty: 1, repeat: 'x' }), PR.checkPeriod(CRP_PERIODS[0])], ['dates', 'order', 'qty', 'cost', 'repeat', null], 'period input is checked');
  eq(PR.costOn(260, CRP_PERIODS, PR.parseDay('2024-10-10')), 273, 'cost per day follows the period');
  const p = E.buildConstruction(), r = PR.setPeriods(p, 'CRP', CRP_PERIODS); ok(!r.error, 'the periods are stored'); eq(JSON.parse(JSON.stringify(r.project)).ext.F57.avail.CRP.length, 5, 'plain JSON on the project');
  eq(PR.setPeriods(p, 'ZZ', []).error, 'unknown', 'unknown resource'); eq(PR.setPeriods(p, 'CRP', [{ start: 'q', finish: 'q', qty: 1 }]).error, 'dates', 'bad dates refused'); ok(!('F57' in (PR.setPeriods(r.project, 'CRP', []).project.ext || {})) || !PR.setPeriods(r.project, 'CRP', []).project.ext.F57.avail.CRP, 'an empty list removes them');
}
section('F57 the available line follows the periods: overload where demand exceeds THAT day\'s availability');
{
  const p0 = E.buildConstruction(), p = PR.setPeriods(p0, 'CRP', CRP_PERIODS).project, c = E.solveCPM(p), day0 = Date.UTC(2024, 6, 15);
  const R = RM.readResources(p), A = RM.readAssignments(p), bk = bookingsOf(A.rows);
  const av = PR.availabilityFn(p, day0); ok(typeof av === 'function', 'a project with periods has an availability function'); eq(PR.availabilityFn(p0, day0), undefined, 'a project without periods does not');
  const crp = R.find(x => x.id === 'CRP');
  eq([av(crp, 0), av(crp, 43), av(crp, 75), av(crp, 85), av(crp, 112), av(crp, 150)], [4, 3, 4, 5, 4, 4], 'day 0 (15-Jul) 4, day 43 (27-Aug, leave week) 3, day 75 (28-Sep) 4, day 85 (7-Oct) 5, day 112 (4-Nov) 4, day 150 back to the base 4');
  eq(av(R.find(x => x.id === 'LAB'), 43), 8, 'other resources keep their quantity');
  // independent count: demand above THAT day's availability, by date ranges written out by hand
  const hand = (t) => { const d = new Date(day0 + t * 86400000).toISOString().slice(0, 10); return d >= '2024-08-26' && d <= '2024-08-30' ? 3 : d >= '2024-10-01' && d <= '2024-10-31' ? 5 : 4; };
  let want = 0; for (let t = 0; t <= c.makespan + 1; t++) if ((c.usage.CRP[t] || 0) > hand(t)) want++;
  const m = LD.loadingModel({ project: p, resources: R, usage: c.usage, S: c.S, F: c.F, makespan: c.makespan, bookings: bk, avail: av });
  const mine = m.res.find(x => x.id === 'CRP');
  eq(mine.overDays, want, 'CRP overloaded days = the hand count against the stepped availability'); ok(want !== 5, 'which differs from the constant-capacity count (5): the leave week adds days, October (5 available) removes one');
  eq(m.totals.resDays, 29 - 5 + want, 'the project total changes by exactly that');
  eq(mine.windows.map(w => [w.from, w.to]).every(([a, b]) => b >= a), true, 'windows are intact');
  const steps = Math.min(...Array.from(mine.avail.slice(0, 130))); eq(steps, 3, 'the lowest availability on the line is the leave week (3)');
  // the histogram buckets use the lowest availability inside the bucket (units) and the sum (hours)
  const wb = LD.bucketSeries(mine.series, mine.avail, 'week', day0, 'units'); ok(wb.some(b => b.avail === 3) && wb.some(b => b.avail === 5), 'week buckets carry 3 (leave week) and 5 (October)');
}
section('F57 production events (date and anchored) and the consumption check');
{
  let p = E.buildConstruction();
  const day0 = Date.UTC(2009, 4, 1);
  const evs = [{ kind: 'date', date: '2009-06-01', delta: 2 }, { kind: 'date', date: '2009-07-02', delta: 3 }, { kind: 'date', date: '2009-08-01', delta: -1 }, { kind: 'finish', act: 'A12', delta: -2 }];
  p = PR.setEvents(p, 'CRP', evs, { zeroBase: true }).project;
  const plan = { S: { A12: 100 }, F: { A12: 120 } };
  const fn = PR.availabilityFn(p, day0, plan), crp = RM.readResources(p).find(x => x.id === 'CRP');
  eq([0, 30, 31, 61, 62, 91, 92, 119, 120, 200].map(t => fn(crp, t)), [0, 0, 2, 2, 5, 5, 4, 4, 2, 2], 'RH 011 style: +2 on 1 Jun (day 31), +3 on 2 Jul (day 62), -1 on 1 Aug (day 92), -2 at the end of Activity 12 (day 120)');
  const moved = PR.availabilityFn(p, day0, { S: { A12: 110 }, F: { A12: 135 } });
  eq([119, 120, 134, 135].map(t => moved(crp, t)), [4, 4, 4, 2], 'anchored: the -2 event moves with Activity 12 (now day 135)');
  eq(PR.eventSteps(p, 'CRP', plan, day0, 200), [{ d: 0, qty: 0 }, { d: 31, qty: 2 }, { d: 62, qty: 5 }, { d: 92, qty: 4 }, { d: 120, qty: 2 }], 'the stepped line: 0, 2, 5, 4, 2');
  eq(PR.eventDay({ kind: 'start', act: 'A12', offset: 3 }, plan, day0), 103, 'a start event with an offset of 3 days'); eq(PR.eventDay({ kind: 'finish', act: 'NOPE' }, plan, day0), null, 'an event of an unknown activity has no day');
  eq([PR.checkEvent({ kind: 'x' }), PR.checkEvent({ kind: 'date', date: 'q', delta: 1 }), PR.checkEvent({ kind: 'start', delta: 1 }), PR.checkEvent({ kind: 'date', date: '2009-01-01', delta: 0 }), PR.checkEvent(evs[0])], ['kind', 'date', 'act', 'delta', null], 'event input is checked');
  eq(PR.setEvents(p, 'ZZ', []).error, 'unknown', 'unknown resource');
  // consumption: Activity 12 uses RH 011 x 2 for 5 working days (80 resource-hours): 1 L and 0.2 pcs per resource-hour
  const q = RM.setAssignment(E.buildConstruction(), 'A12|r|CRP', { number: 2 }).project, withC = PR.setConsumables(q, 'CRP', [{ unit: 'L', perHour: 1 }, { unit: 'pcs', perHour: 0.2 }]).project;
  const cs = PR.consumption(withC, 'CRP').byAct.A12; eq([cs.hours, cs.units.L, Math.round(cs.units.pcs * 100) / 100], [96, 96, 19.2], 'A12 (6 wd x 8 h x 2 units = 96 h) draws 96 L and 19.2 pcs');
  const q5 = { ...withC, activities: withC.activities.map(a => (a.id === 'A12' ? { ...a, dur: 5 } : a)) }; const c5 = PR.consumption(q5, 'CRP').byAct.A12; eq([c5.hours, c5.units.L, Math.round(c5.units.pcs * 100) / 100], [80, 80, 16], 'with 5 working days: 80 L and 16 pcs (AT-051)');
  ok(PR.consumption(q5, 'CRP').total.L > 80, 'the total adds the other activities that use the resource'); eq(PR.setConsumables(q, 'CRP', [{ unit: '', perHour: 1 }]).error, 'consume', 'a consumable needs a unit and a rate');
}
section('F57 overtime pay tiers and the cost they put on assignments');
{
  const rule = PR.OT_PRESET, pay = (segs, r = 100, rl = rule) => OT.payBreakdown(segs, r, rl);
  const [c1, c2, c3] = PR.OT_CASES.map(c => pay(c.segments, c.rate));
  eq([c1.hours, c1.base, c1.surcharge, c1.total], [40, 4000, 1600, 5600], '40 h incl. weekend: base 4,000 + surcharge 1,600 = R$5,600.00 (16 weekend hours at +100 %)');
  eq([c2.hours, c2.base, c2.surcharge, c2.total], [40, 4000, 0, 4000], '40 h weekdays only: R$4,000.00');
  eq([c3.hours, c3.base, c3.surcharge, c3.total], [50, 5000, 1000, 6000], '50 h to 18:00 (40 weekday hours + Saturday 08:00-18:00): R$6,000.00');
  ok(PR.OT_CASES[2].computed && PR.OT_CASES.every(c => c.assumed), 'the third figure is marked computed, the hour breakdowns assumed');
  // tier edges split a segment: Mon 15:00-23:00 = 1 h normal, 6 h at +20 %, 1 h at +50 %
  const e = pay([{ day: 0, from: '15:00', to: '23:00' }]); eq([e.base, e.surcharge, e.total, e.lines.map(l => [l.from, l.to, l.pct])], [800, 170, 970, [['15:00', '16:00', 0], ['16:00', '22:00', 20], ['22:00', '23:00', 50]]], 'a segment is split at the tier edges: 800 + (6 x 20 + 1 x 50) = 970');
  // a weekly threshold: Mon-Fri 08-18 = 50 h, beyond 40 h pays +50 % at least (Friday); 16-18 pays +20 % on Mon-Thu
  const wk = { ...rule, tiers: rule.tiers, weekly: { regular: 40, pct: 50 } }; const w = pay([0, 1, 2, 3, 4].map(day => ({ day, from: '08:00', to: '18:00' })), 100, wk);
  eq([w.hours, w.base, w.surcharge], [50, 5000, 660], 'weekly overtime: Mon-Thu 4 x 2 h x 20 = 160, Friday all 10 h beyond 40 at +50 % = 500');
  eq(pay([{ day: 5, from: '10:00', to: '11:00' }, { day: 0, from: '23:00', to: '24:00' }], 100, { tiers: [{ comp: 'Fuel', from: '00:00', to: '24:00', days: [0, 1, 2, 3, 4, 5, 6], pct: 100 }], weekly: { regular: 40, pct: 0 } }).surcharge, 0, 'a tier of another cost component does not apply to the base cost');
  eq(OT.payBreakdown([{ day: 5, from: '10:00', to: '11:00' }], 100, { tiers: [{ comp: 'Fuel', from: '00:00', to: '24:00', days: [0, 1, 2, 3, 4, 5, 6], pct: 100 }] }, 'Fuel').surcharge, 100, 'but it applies to that component');
  eq([OT.checkTier({ from: '25:00', to: '26:00', days: [0], pct: 1 }), OT.checkTier({ from: '10:00', to: '09:00', days: [0], pct: 1 }), OT.checkTier({ from: '10:00', to: '12:00', days: [], pct: 1 }), OT.checkTier({ from: '10:00', to: '12:00', days: [0], pct: -1 }), OT.checkTier({ from: '10:00', to: '24:00', days: [0, 6], pct: 10 })], ['time', 'order', 'days', 'pct', null], 'tier input is checked');
  // factors on a calendar: 8-12 + 13-17 Mon-Fri with 16-22 +20 %: one hour in eight pays more: 1.025; 24/7 shifts 08-16 on the day grid with weekend +100 %: 72 / 56
  const cal = [0, 1, 2, 3, 4].map(() => [[480, 720], [780, 1020]]).concat([[], []]);
  near(OT.calendarFactor(rule, cal), 1.025, 'calendar 8-12 + 13-17: factor 1.025', 1e-12);
  near(OT.calendarFactor(rule, [1, 1, 1, 1, 1, 1, 1].map(() => [[480, 960]])), 72 / 56, '7 days of 08-16 with weekend +100 %: 72 / 56 = 1.2857', 1e-12);
  eq(OT.calendarFactor({ tiers: [], weekly: { regular: 40, pct: 0 } }, cal), 1, 'no rule, no factor');
  // the project: the road fixture (Spider calendar CAL) gets +2.5 % cost with the preset; without a rule nothing changes
  const p0 = road(), base = RM.readAssignments(p0).rows.find(x => x.key === 'drl|r|R1').cost;
  const pr = PR.setOvertime(p0, rule); ok(!pr.error, 'the rule is stored');
  near(RM.readAssignments(pr.project).rows.find(x => x.key === 'drl|r|R1').cost / base, 1.025, 'assignment cost scales by the calendar factor (CAL has one hour in eight after 16:00)', 1e-12);
  const ef = PR.overtimeEffect(pr.project); near(ef.delta / ef.base, 0.025, 'the effect on the project cost: +2.5 %', 1e-12); ok(ef.byRes.every(r => Math.abs(r.factor - 1.025) < 1e-12), 'every resource carries it');
  near(RM.rollup(pr.project, RM.readAssignments(pr.project).rows).cost / RM.rollup(p0, RM.readAssignments(p0).rows).cost, 1.025, 'the roll-up (F17 / F14 cost) follows');
  eq(PR.overtimeEffect(p0), { base: 0, withRule: 0, delta: 0, byRes: [] }, 'no rule: no effect'); eq(PR.setOvertime(pr.project, null).project.ext.F57.ot, undefined, 'a rule is removed');
  // the day grid: wd5 is 08-16 on weekdays: the preset does nothing there; the 24/7 calendar picks up the weekend
  const rv = E.buildConstruction(), rvOt = PR.setOvertime(rv, rule).project; eq(RM.readAssignments(rvOt).rows.find(x => x.key === 'A4|r|EXC').cost, 9600, 'Riverside on wd5 (08-16): no tier hour, cost unchanged');
  const j = E.buildJ30(), jOt = PR.setOvertime(j, rule).project; near(RM.readAssignments(jOt).rows[0].cost / RM.readAssignments(j).rows[0].cost, 72 / 56, 'a 24/7 day-grid project: x 72 / 56', 1e-12);
  eq([PR.setOvertime(p0, { tiers: [{ from: 'x', to: '10:00', days: [0], pct: 1 }], weekly: { regular: 40, pct: 0 } }).error, PR.setOvertime(p0, { tiers: [], weekly: { regular: 0, pct: 0 } }).error], ['time', 'weekly'], 'the rule is checked');
}
section('F57 seasonal productivity: durations stretch by the days the season costs');
{
  const hpd = 8, day0 = Date.UTC(2024, 9, 28); // Mon 28 Oct 2024
  const season = { months: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 90, 100], dated: [] };
  eq(PR.seasonalFactor(season, Date.UTC(2024, 10, 5)), 0.9, 'November: 90 %'); eq(PR.seasonalFactor(season, Date.UTC(2024, 9, 31)), 1, 'October 100 %');
  eq(PR.seasonalFactor({ ...season, dated: [{ start: '2024-11-04', finish: '2024-11-08', pct: 50 }] }, Date.UTC(2024, 10, 5)), 0.5, 'a dated period wins over the month');
  const wd = (t) => { const d = new Date(day0 + t * 86400000).getUTCDay(); return d >= 1 && d <= 5; };
  // 48 h starting Mon 4 Nov at 90 %: 7.2 productive hours a day: 48 / 7.2 = 6.667 days
  const sd1 = PR.seasonalDays({ hours: 48, hpd, start: 7, day0Ms: day0, isWork: wd, season }); near(sd1, 6.666667, 'Mon 4 Nov: 6.67 working days', 1e-6);
  eq(Math.ceil(sd1 - 1e-9), 7, '6 wd become 7 (the Spider example: A26 Floor finishes, 6 wd -> 7 wd)');
  // starting Wed 30 Oct: Wed + Thu in October (16 h), then 32 h at 7.2 = 4.444 days -> 6.444
  near(PR.seasonalDays({ hours: 48, hpd, start: 2, day0Ms: day0, isWork: wd, season }), 2 + 32 / 7.2, 'straddling the month: 2 + 4.44 = 6.44 days', 1e-9);
  near(PR.seasonalDays({ hours: 48, hpd, start: 0, day0Ms: day0, isWork: wd, season }), 4 + 2 + 1.6 / 7.2, 'starting Mon 28 Oct: Mon-Thu 32 h at 100 %, Fri 7.2 + Mon 7.2 at 90 %, 1.6 h on Tuesday: 6.22 days', 1e-9);
  // the day grid on the Riverside demo: A26 (6 wd from 4 Nov, TF 1) is the carpenters' driven activity
  let p = E.buildConstruction(); p = RM.setAssignment(p, 'A26|r|CRP', { prod: 5 }).project;
  eq(PR.drivenBy(p, 'CRP'), ['A26'], 'the activities a resource drives are the ones where its assignment has a productivity');
  p = PR.setSeason(p, 'CRP', { months: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 90, 85] }).project;
  const c = E.solveCPM(p), plan = { S: c.S }, d0 = Date.UTC(2024, 6, 15), eff = PR.seasonalEffect(p, 'CRP', plan, d0, E);
  eq(eff.rows.map(r => [r.act, r.base, r.dur, r.tfBefore, r.tfAfter]), [['A26', 6, 7, 1, 0]], 'A26: 6 wd -> 7 wd, its 1 wd of float is used up');
  eq([eff.finishBefore, eff.finishAfter], [93, 93], 'the project still finishes on day 93 wd');
  const ap = PR.applySeasonal(p, 'CRP', plan, d0, E); ok(!ap.error, 'applied'); eq(ap.project.activities.find(a => a.id === 'A26').dur, 7, 'the duration is written'); eq(ap.project.ext.F57.prodApplied.A26.baseDur, 6, 'the original duration is remembered');
  const ap2 = PR.applySeasonal(ap.project, 'CRP', plan, d0, E); eq(ap2.project.activities.find(a => a.id === 'A26').dur, 7, 'a second apply does not stretch twice (7, not 8)');
  const back = PR.applySeasonal(ap.project, 'CRP', plan, d0, E, { remove: true }).project; eq([back.activities.find(a => a.id === 'A26').dur, back.ext.F57.prodApplied.A26], [6, undefined], 'Remove restores 6 wd');
  const flat = PR.setSeason(p, 'CRP', { months: Array(12).fill(100) }).project; ok(!(flat.ext.F57 && flat.ext.F57.prod && flat.ext.F57.prod.CRP), 'a flat season is not stored');
  eq([PR.setSeason(p, 'CRP', { months: [100] }).error, PR.setSeason(p, 'CRP', { months: Array(12).fill(0) }).error, PR.setSeason(p, 'CRP', { months: Array(12).fill(100), dated: [{ start: 'x', finish: 'y', pct: 50 }] }).error], ['pct', 'pct', 'dates'], 'season input is checked');
}
section('F57 zero availability reaches the Spider calendars (the one thing the engine can use)');
{
  const f = build({ acts: [act('P', 24)], over: { resources: [{ Code: 'Q', Name: 'Crane', Calen: 'CAL', Number: '1' }], assigns: [{ OperCode: 'P', ResCode: 'Q', Number: '1', Load: '100' }] } });
  const p0 = SP.spiderToProject(f).project, fin = (q) => iso(spiderAnalysis(q).byCode.get('P').EF);
  eq(fin(p0), '2024-01-03 17:00', 'precondition: 24 h from Mon 1 Jan 08:00 end Wed 3 Jan 17:00');
  const withP = PR.setPeriods(p0, 'Q', [{ start: '2024-01-03', finish: '2024-01-03', qty: 0 }, { start: '2024-01-02', finish: '2024-01-02', qty: 2 }]).project;
  eq(PR.zeroPeriods(withP, 'Q').length, 1, 'only the quantity-0 period counts');
  const r = PR.applyUnavailability(withP, 'Q'); ok(!r.error, 'applied'); eq(r.calendar, 'CAL-Q~off', 'a calendar of its own');
  eq(fin(r.project), '2024-01-04 17:00', 'Wed 3 Jan is lost: the activity ends Thu 4 Jan 17:00 (CPM, effective calendar)');
  eq(r.project.spiderSource.resources[0].Calen, 'CAL-Q~off', 'the resource works on it'); ok(!spiderAnalysis(r.project).stale, 'in step');
  const r2 = PR.applyUnavailability(r.project, 'Q'); eq([r2.project.spiderSource.calendars.filter(c => c.Code === 'CAL-Q~off').length, r2.project.spiderSource.excepts.filter(e => e.Code.startsWith('Q~off')).length], [1, 1], 'idempotent: the copy is rebuilt, not duplicated');
  eq(PR.applyUnavailability(p0, 'Q').error, 'none', 'no zero period: nothing to apply'); eq(PR.applyUnavailability({ ...withP, spiderSource: null }, 'Q').error, 'no-source', 'the day grid has no resource calendars');
  const yearly = PR.setPeriods(p0, 'Q', [{ start: '2024-01-03', finish: '2024-01-03', qty: 0, repeat: 'yearly' }]).project, ry = PR.applyUnavailability(yearly, 'Q').project;
  eq(ry.spiderSource.excepts.find(e => e.Code === 'Q~off1').f_ExPeriodUnit, 'Year', 'a yearly period repeats yearly in the calendar exception'); eq(fin(ry), '2024-01-04 17:00', 'same dates');
}

section('F57 Save reaches the Spider levelling (savePeriods = setPeriods + applyAvailability)');
{
  const f = build({ acts: [act('A', 8)], over: { resources: [{ Code: 'Q', Name: 'Crane', Calen: 'CAL', Number: '2' }], assigns: [{ OperCode: 'A', ResCode: 'Q', Number: '1', Load: '100' }] } });
  const p0 = SP.spiderToProject(f).project, start = (q) => iso(runSpiderLevel(q, {}).rows.get('A').S);
  eq(start(p0), '2024-01-01 08:00', 'precondition: no periods, A starts Mon');
  const r = PR.savePeriods(p0, 'Q', [{ start: '2024-01-01', finish: '2024-01-02', qty: 0 }]); ok(!r.error, 'saved');
  eq(start(r.project), '2024-01-03 08:00', 'periods set: the levelling moves A to Wed');
  const back = PR.savePeriods(r.project, 'Q', []).project;
  eq([start(back), JSON.stringify(back.spiderSource) === JSON.stringify(p0.spiderSource)], ['2024-01-01 08:00', true], 'periods cleared: source byte-identical to the one without');
  const day = { resources: [{ id: 'Q' }], activities: [], ext: {} };
  ok(!PR.savePeriods(day, 'Q', [{ start: '2024-01-01', finish: '2024-01-02', qty: 0 }]).error, 'a day-grid project (no Spider source) still saves the periods');
  eq(PR.savePeriods(p0, 'Q', [{ start: 'x', finish: 'y', qty: 0 }]).error, 'dates', 'bad input is reported, the source is untouched');
}

// ================================================================= strings: every key a c05 window uses exists in English and Indonesian
section('i18n: every ws.f11 / f14 / f17 / f51 / f57 key used by the c05 windows exists in both languages');
{
  const dir = fileURLToPath(new URL('../src/workspace/windows/', import.meta.url));
  const files = readdirSync(dir).filter(f => /^F(11|14|17|51|57)Window\.(jsx|tsx)$|^c05.*\.(jsx|tsx)$/.test(f));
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
