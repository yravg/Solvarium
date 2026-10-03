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
import { planContext } from '../src/workspace/logic/plan.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';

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
