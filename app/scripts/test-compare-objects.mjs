// test:compare-objects — F36 comparison across resource periods, overtime, cost components / periods / centres / assignments and
// materials / sets / centres / price periods / assignments (W-42, PRD CMP-003 / Spider "Comparison setup" pages). Expected rows are hand-written.
import { ok, done, riverside, rev, edit } from './forensics-fixture.mjs';
import { diffRevisions, CATS, CAT_LABEL, FIELDS, defaultFieldSettings, changeListMd, registerRows } from '../src/analysis/forensics/diff.js';
import { runCompare, sideOf, catRail, setCat, pickCompared } from '../src/workspace/logic/compare.js';
import { seedModel } from '../src/workspace/logic/costModel.js';
import { readFileSync } from 'node:fs';

const base = riverside(), actName = base.activities.find(a => a.id === 'A1200').name;
const all7 = [0, 1, 2, 3, 4, 5, 6];
const A = edit(base, (q) => {
  q.ext = {
    F57: { avail: { CREW: [{ id: 'p1', start: '2024-08-01', finish: '2024-08-10', qty: 2, cost: 100, repeat: 'none' }] },
      ot: { tiers: [{ comp: '*', from: '16:00', to: '22:00', days: all7, pct: 20 }], weekly: { regular: 40, pct: 0 } } },
    F32: { components: [{ id: 'C1', code: 'C1', name: 'Cable', basis: 'hour', unitCost: 10 }, { id: 'C3', code: 'C3', name: 'Old', basis: 'fixed', unitCost: 1 }],
      entries: [{ id: 'E1', comp: 'C1', kind: 'activity', obj: 'A1200', fix: 0, hour: 5 }], periods: { C1: [{ date: '2024-09-01', rate: 15 }] } },
    F58: { centres: [{ id: 'G1', code: 'OPEX', name: 'Opex', members: [{ type: 'component', id: 'C1' }] }] },
    F59: { materials: [{ id: 'M1', code: 'CEM', name: 'Cement', unit: 't', price: 100 }], sets: [{ id: 'S1', code: 'KIT', name: 'Kit', members: ['M1'] }], centres: [],
      prices: { M1: [{ date: '2024-09-01', price: 105 }] }, entries: [{ id: 'N1', mat: 'M1', kind: 'activity', obj: 'A1200', mode: 'fixed', qty: 4 }] },
  };
});
const B = edit(base, (q) => {
  q.ext = {
    F57: { avail: { CREW: [{ id: 'p1', start: '2024-08-01', finish: '2024-08-10', qty: 3, cost: 120, repeat: 'none' }, { id: 'p2', start: '2024-09-01', finish: '2024-09-05', qty: 1, repeat: 'weekly' }] },
      ot: { tiers: [{ comp: '*', from: '16:00', to: '22:00', days: all7, pct: 25 }], weekly: { regular: 38, pct: 0 } } },
    F32: { components: [{ id: 'C1', code: 'C1', name: 'Cable', basis: 'hour', unitCost: 12 }, { id: 'C2', code: 'C2', name: 'Pipe', basis: 'fixed', unitCost: 3 }],
      entries: [{ id: 'E1', comp: 'C1', kind: 'activity', obj: 'A1200', fix: 0, hour: 6 }], periods: { C1: [{ date: '2024-09-01', rate: 18 }] } },
    F58: { centres: [{ id: 'G1', code: 'OPEX', name: 'Operating', members: [{ type: 'component', id: 'C1' }, { type: 'resource', id: 'R1' }] }] },
    F59: { materials: [{ id: 'M1', code: 'CEM', name: 'Cement', unit: 't', price: 110 }, { id: 'M2', code: 'SND', name: 'Sand', unit: 't', price: 20 }], sets: [{ id: 'S1', code: 'KIT', name: 'Kit', members: ['M1', 'M2'] }], centres: [],
      prices: { M1: [{ date: '2024-09-01', price: 108 }] }, entries: [{ id: 'N1', mat: 'M1', kind: 'activity', obj: 'A1200', mode: 'fixed', qty: 5 }] },
  };
});
const rA = rev('Update 1', A), rB = rev('Update 2', B);
const d = diffRevisions(rA, rB);
const row = (key, id, field) => d.changes.find(c => c.fkey === key && c.id === id && c.field === field);
const is = (r, a, b) => !!r && r.a === a && r.b === b;

console.log('resource periods');
ok(is(row('resperiods', 'CREW', 'Quantity'), '2', '3') && row('resperiods', 'CREW', 'Quantity').item === 'CREW · 2024-08-01', 'period p1 quantity 2 -> 3, the row names the resource and the period start');
ok(is(row('resperiods', 'CREW', 'Cost per day'), '100', '120'), 'period p1 cost per day 100 -> 120');
const add = row('resperiods', 'CREW', 'Added');
ok(add && add.a === '—' && add.b.includes('2024-09-05') && add.b.includes('weekly'), 'period p2 is Added, its summary names the finish and the repeat');
ok(d.changes.filter(c => c.fkey === 'resperiods').length === 3 && d.changes.filter(c => c.fkey === 'resperiods').every(c => c.cat === 'resperiods' && c.chip === 'resource'), 'exactly three resource-period rows, all in the group and under the Resource chip');

console.log('overtime');
ok(is(row('overtime', '*|16:00|22:00|0123456', 'Surcharge %'), '20', '25'), 'tier 16:00-22:00 surcharge 20 -> 25');
ok(is(row('overtime', 'rule', 'Regular hours per week'), '40', '38'), 'weekly regular hours 40 -> 38');
ok(d.changes.filter(c => c.cat === 'overtime').length === 2, 'unchanged weekly surcharge and applies-to produce no rows');

console.log('cost components, periods, assignments, centres');
ok(is(row('costcomp', 'C1', 'Unit cost'), '10', '12'), 'C1 unit cost 10 -> 12');
ok(row('costcomp', 'C2', 'Added') && row('costcomp', 'C3', 'Deleted') && row('costcomp', 'C3', 'Deleted').b === '—', 'C2 Added, C3 Deleted');
ok(is(row('costper', 'C1', 'Rate'), '15', '18') && row('costper', 'C1', 'Rate').item === 'Cable · 2024-09-01', 'C1 rate in force from 2024-09-01: 15 -> 18');
ok(is(row('costassign', 'C1', 'Per hour'), '5', '6') && row('costassign', 'C1', 'Per hour').item === actName, 'cost entry on A1200: per hour 5 -> 6, the row names the activity');
ok(is(row('costcent', 'OPEX', 'Name'), 'Opex', 'Operating') && is(row('costcent', 'OPEX', 'Members'), 'component C1', 'component C1, resource R1'), 'centre OPEX renamed, members list grows');
ok(d.changes.filter(c => c.cat === 'costs').length === 3 + 1 + 1 + 2, 'cost group holds 7 rows (3 + 1 + 1 + 2)');

console.log('materials');
ok(is(row('mat', 'CEM', 'Price'), '100', '110') && row('mat', 'SND', 'Added'), 'material price 100 -> 110, SND Added');
ok(is(row('matset', 'KIT', 'Members'), 'CEM', 'CEM, SND'), 'set KIT gains M2');
ok(is(row('matprice', 'CEM', 'Price'), '105', '108'), 'price period from 2024-09-01: 105 -> 108');
ok(is(row('matassign', 'CEM', 'Quantity'), '4', '5') && row('matassign', 'CEM', 'Quantity').item === actName, 'material assignment quantity 4 -> 5');
ok(d.counts.resperiods === 3 && d.counts.overtime === 2 && d.counts.costs === 7 && d.counts.materials === 5, 'counts per group: 3, 2, 7, 5');
ok(d.total === Object.values(d.counts).reduce((a, b) => a + b, 0), 'summary total = sum of group counts');

console.log('neutral where there is nothing to compare');
ok(diffRevisions(rA, rev('Same', A)).total === 0, 'identical object tables: no change');
ok(diffRevisions(rev('a', base), rev('b', base)).total === 0, 'no ext on either side: no change (the seeded cost components are not compared)');
{
  const seeded = edit(base, (q) => { const m = seedModel(q); m.components = m.components.map(c => (c.id === 'FX' ? { ...c, unitCost: 2 } : c)); q.ext = { F32: m }; });
  const x = diffRevisions(rev('a', base), rev('b', seeded));
  ok(x.total === 1 && is(x.changes[0], '1', '2') && x.changes[0].id === 'FX', 'a project that never saved F32 reads as the seeded defaults: only the real change shows');
}

console.log('setup, status, exports');
const off = defaultFieldSettings(); off.costcomp.compared = false; off.mat.shown = false;
const y = diffRevisions(rA, rB, off);
ok(!y.changes.some(c => c.fkey === 'costcomp' || c.fkey === 'mat') && y.changes.some(c => c.fkey === 'matset'), 'a table switched off is not compared / not shown, the others stay');
ok(diffRevisions(rA, rB, { dur: { shown: true, compared: true } }).total === d.total, 'settings saved before these tables existed compare everything');
ok(CATS.map(c => c[0]).join() === 'rollup,activities,resources,relationships,calendars,lags,general,inputs,outputs,resperiods,overtime,costs,materials' && CAT_LABEL.overtime === 'Overtime'
  && ['resperiods', 'overtime', 'costcomp', 'costper', 'costassign', 'costcent', 'mat', 'matset', 'matcent', 'matprice', 'matassign'].every(k => FIELDS.some(f => f.key === k)), 'CATS and FIELDS list the new groups and one switch per table');
{
  const r = runCompare(sideOf('Update 1', A, '2024-07-15'), sideOf('Update 2', B, '2024-07-15'));
  const c2 = r.changes.find(c => c.fkey === 'costcomp' && c.field === 'Added'), c3 = r.changes.find(c => c.fkey === 'costcomp' && c.field === 'Deleted');
  ok(c2.status === 'added' && c3.status === 'deleted' && r.changes.find(c => c.fkey === 'mat' && c.field === 'Price').status === 'changed', 'F36 status per row: Added / Deleted / Changed');
  const sw = runCompare(sideOf('Update 1', A, '2024-07-15'), sideOf('Update 2', B, '2024-07-15'), { swap: true });
  ok(is(sw.changes.find(c => c.fkey === 'mat' && c.field === 'Price'), '110', '100'), 'swap reverses the direction for object tables too');
}
ok(changeListMd(d).includes('## Overtime (2)') && changeListMd(d).includes('## Materials (5)') && registerRows(d).some(r => r[2] === 'Overtime' && r[5] === 'Surcharge %'), 'change list and register export carry the groups');
{
  const src = readFileSync(new URL('../src/workspace/windows/F36Window.jsx', import.meta.url), 'utf8');
  ok(/\.\.\.C\.defaultFieldSettings\(\), \.\.\.rec\.fields/.test(src), 'F36 window fills settings saved earlier with the new switches');
}

console.log('I-08 the calendars category is switchable');
{
  const calB = edit(base, (q) => { const k = Object.keys(q.calendars)[0]; q.calendars = { ...q.calendars, [k]: { ...q.calendars[k], week: [true, true, true, true, true, true, true] } }; });
  const on = runCompare(sideOf('Update 1', base, '2024-07-15'), sideOf('Update 2', calB, '2024-07-15'));
  ok(on.changes.some(c => c.cat === 'calendars'), 'a changed work week shows under Calendars');
  const st = setCat(defaultFieldSettings(), 'calendars', false);
  const offR = runCompare(sideOf('Update 1', base, '2024-07-15'), sideOf('Update 2', calB, '2024-07-15'), { settings: st });
  ok(!offR.changes.some(c => c.cat === 'calendars') && offR.total < on.total, 'Calendars cleared: not compared at all');
  const cal = catRail(on.changes, defaultFieldSettings()).find(c => c.k === 'calendars'), calOff = catRail(offR.changes, st).find(c => c.k === 'calendars');
  ok(cal.switchable && cal.on && cal.n > 0 && !calOff.on && calOff.n === null, 'the rail row has a working box: count when on, none when off');
}
console.log('I-08 a missing baseline version is named');
{
  const rows = [{ id: 1, code: 'RIV', cutoffs: [{ id: 11, ver: 1, label: 'Update 1' }] }], active = { project: rows[0], cutoff: rows[0].cutoffs[0] };
  const m = pickCompared('baseline', { rows, active, baseline: { code: 'RIV', version: '9' } });
  ok(m.reason === 'baseline-missing' && m.label === 'RIV v9', 'the error can name the version that is gone: ' + m.label);
  ok(pickCompared('baseline', { rows, active, baseline: { code: 'RIV', version: '9', tag: 4, tagName: 'T4' } }).label === 'RIV v9 · T4', 'and the tag');
}
done('test:compare-objects');
