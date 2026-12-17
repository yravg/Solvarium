// test:perf-subrows - F34 Performance Input for assignments, teams and materials, and the progress rules (W-37; PRD PRG-001, PRG-003, PRG-007).
// Expected values are hand-written. Real Spider exports are not needed: the rows come from the model, no export carries a performance-input record.
import '../src/i18n/ws/register.js';
import * as E from '../src/engine/engine.js';
import * as P from '../src/workspace/logic/perfInput.js';
import { addMaterial, addEntry, emptyMaterials } from '../src/workspace/logic/materials.js';
import { readFileSync } from 'node:fs';
import { ok, done } from './forensics-fixture.mjs';

const S = '2024-07-15', END = '2024-07-22'; // days 0 and 7
const wk7 = [1, 1, 1, 1, 1, 1, 1];
const eqv = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// A: 5 d x 8 h = 40 h, assigned R (rate 800/day = 100/h, 1 unit) and S (400/day = 50/h, 2 units); B productivity 4 d
const base = (extra = {}) => {
  const cal = E.makeCalendar('all7', '24/7', wk7, 0, 60);
  const mk = (id, dur, preds, more = {}) => ({ id, name: 'Act ' + id, dur, preds, req: {}, crash: null, cal: 'all7', ...more });
  return { key: 'custom', name: 't', unit: 'd', horizon: 60, defaultCal: 'all7', calendars: { all7: cal },
    resources: [{ id: 'R', name: 'Rigger', cap: 5, rate: 800 }, { id: 'S', name: 'Welder', cap: 5, rate: 400 }],
    activities: [mk('A', 5, [], { req: { R: 1, S: 2 } }), mk('B', 4, [])], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£', ...extra };
};
const rec = (plan, rows, mode = 'cum') => ({ plan, input: { ...P.emptyInput(END), volMode: mode, rows }, archive: [] });
const run = (project, r, ids) => P.applyInput(project, r, { startDate: S, startIso: S, endIso: END, ids });
const near = (a, b) => Math.abs(a - b) < 1e-6;

console.log('PRG-001 assignment rows');
const p0 = base();
{
  const s = P.subRowsOf(p0);
  ok(eqv(s.asg.get('A').map(r => [r.key, r.kind, r.hours]), [['A|r|R', 'res', 40], ['A|r|S', 'res', 80]]) && !s.asg.get('B').length, 'assignment rows of A: R 40 h, S 80 h; B has none');
  let r = run(p0, rec({ A: { vol: 400 } }, { A: { volDone: 200 }, 'A|r|R': { resHours: 10, workload: 2 }, 'A|r|S': { resHours: 20 } }), ['A']);
  const f = r.period.rows[0];
  ok(r.errors.length === 0 && f.resHours === 30, 'activity Res-hours Done = sum of its assignment rows: 10 + 20 = 30');
  ok(f.actualCost === 2000, 'actual cost = 10 h x 100 + 20 h x 50 = 2,000 (each assignment at its own rate)');
  ok(eqv(f.assign.map(x => [x.key, x.resHours, x.cost]), [['A|r|R', 10, 1000], ['A|r|S', 20, 1000]]), 'the archive keeps the hours and cost of each assignment');
  ok(f.workload === 2 && r.flags.some(x => x.field === 'workload'), 'Duration activity: assignment workload is ignored and flagged by name (AT-064)');
  ok(near(r.project.activities[0].p6.phys, 50) && r.project.activities[0].status === 'Active', 'progress still comes from volume: 200/400 = 50 %');
  const split = P.assignmentSplit(r.project, r.project.activities[0], f);
  ok(eqv(split.map(x => [x.resource, x.hours, x.cost]), [['R', 10, 1000], ['S', 20, 1000]]), 'drill-down shows the entered split, not the pro rata one');
  r = run(p0, rec({ A: { vol: 400 } }, { A: { volDone: 200, resHours: 99 }, 'A|r|R': { resHours: 10 } }), ['A']);
  ok(r.period.rows[0].resHours === 10 && r.flags.some(x => x.field === 'resHours' && /assignment and team rows/.test(x.text)), 'a typed activity total is ignored and flagged when assignment rows are entered');
  r = run(p0, rec({ A: { vol: 400 } }, { A: { volDone: 200, resHours: 40 } }), ['A']);
  ok(r.period.rows[0].actualCost === 2666.67 && !r.period.rows[0].assign, 'without assignment rows the activity-level input behaves as before (units-weighted average rate 66.67 per hour)');
  r = run(p0, rec({}, { 'A|r|R': { resHours: -5 } }), ['A']);
  ok(r.errors.length === 1 && /negative/i.test(r.errors[0].text) && r.project === p0, 'a negative assignment hour is refused and nothing changes');
  r = run(p0, rec({}, { 'A|r|R': { resHours: 'x' } }), ['A']);
  ok(r.errors.length === 1 && /number/i.test(r.errors[0].text), 'a non-number assignment hour is refused');
  r = run(p0, rec({}, { 'A|r|R': { resHours: 8 } }), ['A']);
  ok(r.results.length === 1 && !r.results[0].changed && r.period.rows[0].resHours === 8, 'hours alone are a fact: no progress change, the activity keeps its status');
  r = run(p0, rec({}, { 'A|r|R': { resHours: 8 } }), ['B']);
  ok(r.results.length === 0, 'a row of an activity that is not in the table is not applied');
}

console.log('PRG-001 team rows (crews of a Spider source)');
{
  const src = { activities: [{ Code: 'A', DurPlan: '40' }, { Code: 'B', DurPlan: '32' }], resources: [{ Code: 'R', Number: '5' }, { Code: 'S', Number: '5' }],
    assigns: [{ OperCode: 'A', ResCode: 'R', Number: '1', Load: '100' }], resourcesMults: [{ Code: 'T1', Name: 'Layout Crew', ContentCodes: '2 S R 100' }],
    assignsResourcesMults: [{ OperCode: 'A', Code: 'T1' }], resourcesSkills: [] };
  const sp = base({ spiderSource: src });
  const rows = P.subRowsOf(sp).asg.get('A');
  ok(eqv(rows.map(r => [r.key, r.kind, r.hours, r.rate]), [['A|r|R', 'res', 40, 100], ['A|c|T1', 'crew', 80, 50]]), 'a crew assignment is a team row: 2 x S for 40 h = 80 h at 50/h');
  const r = run(sp, rec({}, { 'A|c|T1': { resHours: 30 }, 'A|r|R': { resHours: 5 } }), ['A']);
  const f = r.period.rows[0];
  ok(f.resHours === 35 && f.actualCost === 5 * 100 + 30 * 50 && f.assign.find(x => x.key === 'A|c|T1').kind === 'crew', 'team hours are costed at the team rate (4000/80 = 50 per hour): 500 + 1,500 = 2,000');
}

console.log('PRG-001 material rows');
{
  let m = emptyMaterials(), id;
  ({ model: m, id } = addMaterial(m, { code: 'CEM', name: 'Cement', unit: 't', price: 100 })); const cem = id;
  ({ model: m, id } = addMaterial(m, { code: 'SND', name: 'Sand', unit: 't', price: 20 })); const snd = id;
  ({ model: m } = addEntry(m, { mat: cem, kind: 'activity', obj: 'A', mode: 'fixed', qty: 4 }));
  ({ model: m } = addEntry(m, { mat: snd, kind: 'assignment', obj: 'A|R', mode: 'fixed', qty: 2 }));
  const pm = base({ ext: { F59: m } });
  const s = P.subRowsOf(pm);
  ok(eqv(s.mat.get('A').map(x => [x.key, x.code]), [['A|m|' + cem, 'CEM'], ['A|m|' + snd, 'SND']]) && !s.mat.get('B'), 'material rows of A: the materials its activity and assignment entries use');
  const r = run(pm, rec({}, { ['A|m|' + cem]: { matConsumed: 300, matFixed: 50 }, ['A|m|' + snd]: { matConsumed: 40 }, 'A|r|R': { resHours: 10 } }), ['A']);
  const f = r.period.rows[0];
  ok(f.matCost === 390 && f.matFixed === 50, 'Mat. cost consumed 300 + 40, fixed 50: 390 in all');
  ok(eqv(f.mats.map(x => [x.code, x.consumed, x.fixed, x.cost]), [['CEM', 300, 50, 350], ['SND', 40, 0, 40]]), 'the archive keeps each material');
  ok(f.actualCost === 1000 + 390, 'actual cost = assignment hours 10 x 100 + material 390');
  const r2 = run(pm, rec({}, { A: { matConsumed: 999 }, ['A|m|' + cem]: { matConsumed: 300 } }), ['A']);
  ok(r2.period.rows[0].matCost === 300 && r2.flags.some(x => x.field === 'matConsumed'), 'a typed activity material cost is ignored and flagged when material rows are entered');
  ok(run(pm, rec({}, { ['A|m|' + cem]: { matConsumed: -1 } }), ['A']).errors.length === 1, 'a negative material cost is refused');
  ok(run(pm, rec({}, { 'A|m|ZZ': { matConsumed: 5 } }), ['A']).results.length === 0, 'a row for a material the activity does not use is dropped');
}

console.log('PRG-003 remaining duration from remaining volume');
{
  const pr = (r, ids = ['B']) => run(p0, rec({ B: { vol: 100, productivity: true } }, r), ids);
  let r = pr({ B: { volDone: 25 } });
  ok(r.project.activities[1].remain === 3, 'Productivity 25 of 100: remaining ceil(4 d x 75/100) = 3 d');
  r = pr({ B: { volRem: 50 } });
  ok(r.project.activities[1].remain === 2 && near(r.project.activities[1].p6.phys, 50), 'only Volume Remaining 50: done = 100 - 50, remaining 2 d');
  r = pr({ B: { volRem: 0 } });
  ok(r.project.activities[1].status === 'Complete' && r.project.activities[1].remain === 0, 'Volume Remaining 0 completes the activity');
  r = pr({ B: { volDone: 25, volRem: 125 } });
  ok(r.project.activities[1].remain === 5, 'a re-estimate (25 done, 125 left) keeps the planned rate of 25 per day: remaining 125 / 25 = 5 d');
  ok(near(r.project.activities[1].p6.phys, 16.67), 'its percent is 25 of the new total 150 = 16.67 %');
  r = pr({ B: { volDone: 25, volRem: 1 } });
  ok(r.project.activities[1].remain === 1, 'at least one day is left while volume remains');
  r = run(p0, rec({ A: { vol: 400 } }, { A: { volRem: 100 } }), ['A']);
  ok(r.project.activities[0].remain === 1 && near(r.project.activities[0].p6.phys, 75), 'Duration activity: Volume Remaining 100 of 400 = 75 %, remaining round(5 x 0.25) = 1 d');
}

console.log('PRG-007 Volume [Done from Start]');
{
  const a = P.applyInput(p0, rec({ B: { vol: 100 } }, { B: { volDone: 60 } }, 'cum'), { startDate: S, startIso: S, endIso: END, ids: ['B'] });
  ok(a.project.ext.F34.input.volMode === 'cum' && a.period.rows[0].volDone === 60, 'Done from Start: the typed 60 is the cumulative volume');
  const p1 = a.project, r1 = P.readRecord(p1);
  const nextCum = P.applyInput(p1, { ...r1, input: { ...P.emptyInput('2024-07-29'), volMode: 'cum', rows: { B: { volDone: 80 } } } }, { startDate: S, startIso: END, endIso: '2024-07-29', ids: ['B'] });
  const nextPer = P.applyInput(p1, { ...r1, input: { ...P.emptyInput('2024-07-29'), volMode: 'period', rows: { B: { volDone: 20 } } } }, { startDate: S, startIso: END, endIso: '2024-07-29', ids: ['B'] });
  ok(nextCum.period.rows[0].volDone === 80 && nextCum.period.rows[0].volPeriod === 20 && nextPer.period.rows[0].volDone === 80 && nextPer.period.rows[0].volPeriod === 20, 'second period: 80 from start equals 20 in the period on top of 60');
  const kept = P.applyInput(p0, rec({ B: { vol: 100 } }, { B: { volDone: 60 } }, 'period'), { startDate: S, startIso: S, endIso: END, ids: ['B'] });
  ok(kept.project.ext.F34.input.volMode === 'period', 'the chosen volume field survives Apply');
}

console.log('window and strings');
{
  const w = readFileSync(new URL('../src/workspace/windows/F34Window.jsx', import.meta.url), 'utf8');
  ok(/f34-show-sub/.test(w) && /f34-sub-/.test(w), 'F34 shows the assignment and material rows on request');
  const src = readFileSync(new URL('../src/i18n/ws/c08.json', import.meta.url), 'utf8');
  ok(['ws.perf.show_sub', 'ws.perf.k_res', 'ws.perf.k_team', 'ws.perf.k_mat'].every(k => src.includes('"' + k + '"')), 'strings exist in English and Indonesian');
}
done('test:perf-subrows');
