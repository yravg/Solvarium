// Help wave E3, reference books of periods, overtime, production, skills, structures and the performance archive through Data Transfer
// (Spider help 508-513, 542-546, 553, 567-568, 574, 256-259). Every expectation computed by hand from the help text on the Riverside demo
// (resources LAB 8 / EXC 2 / PIL 1 / CRP 4 / STL 3 / MEP 3, all type labour; calendars wd5, all7; WBS phases 1..6). Run from app/: node scripts/test-help-e3-books.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as DS from '../src/workspace/logic/docSheets.js';
import * as DT from '../src/workspace/logic/dataTransfer.js';
import * as NB from '../src/workspace/logic/normBooks.js';
import * as RM from '../src/workspace/logic/resModel.js';
import * as MT from '../src/workspace/logic/materials.js';
import * as PD from '../src/workspace/logic/periods.js';
import * as OT from '../src/workspace/logic/overtimeObjects.js';
import * as CR from '../src/workspace/logic/crews.js';
import * as ST from '../src/workspace/logic/structures.js';
import * as PI from '../src/workspace/logic/perfInput.js';
import * as LC from '../src/workspace/logic/linearChars.js';

let n = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m + ` [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };
const doc = (codes, rows, key) => {
  let d = DS.newDoc('SRC');
  codes.forEach((c, i) => { d = DS.addField(d, c, c, rows.some(r => typeof r[i] === 'number') ? 'NUM' : 'TEXT'); });
  d = { ...d, rows: rows.map(r => Object.fromEntries(codes.map((c, i) => [c, r[i]]))) };
  return key ? DS.setKey(d, key) : d;
};
const P0 = E.buildConstruction(), snap = JSON.stringify(P0), run = (p, d, o) => DT.transfer(p, d, { E, ...o });
const counts = (r) => [r.counts.updated, r.counts.added, r.counts.unchanged, r.counts.skipped, r.counts.errors];

console.log('resource periods book keyed by TYPE: added for every resource of the type, then updated, then unchanged');
{
  const book = (qty) => doc(['TYPE', 'START', 'FINISH', 'QTY'], [['labour', '2024-09-02', '2024-09-13', qty]]);
  let r = run(P0, book(5), { table: 'resperiods', link: [{ from: 'TYPE', to: 'TYPE' }, { from: 'START', to: 'START' }] });
  eq(counts(r), [0, 1, 0, 0, 0], 'one book row = one added row');
  eq(RM.readResources(r.project).map(x => ((r.project.ext.F57.avail || {})[x.id] || []).map(q => q.qty + '@' + q.start)), Array(6).fill(['5@2024-09-02']), 'all six labour resources got the period');
  const same = run(r.project, book(5), { table: 'resperiods', link: [{ from: 'TYPE', to: 'TYPE' }, { from: 'START', to: 'START' }] });
  eq(counts(same), [0, 0, 1, 0, 0], 'a second transfer changes nothing');
  r = run(r.project, book(6), { table: 'resperiods', link: [{ from: 'TYPE', to: 'TYPE' }, { from: 'START', to: 'START' }] });
  eq([counts(r), RM.readResources(r.project).every(x => r.project.ext.F57.avail[x.id][0].qty === 6)], [[1, 0, 0, 0, 0], true], 'one row updates all six periods');
  const none = run(P0, doc(['TYPE', 'START', 'QTY'], [['pump', '2024-09-02', 1]]), { table: 'resperiods', link: [{ from: 'TYPE', to: 'TYPE' }, { from: 'START', to: 'START' }] });
  eq([none.counts.errors, none.rows[0].reason], [1, 'invalid:no_object'], 'a type no resource has is reported');
  const byRes = run(P0, doc(['RES', 'START', 'FINISH', 'QTY', 'COST'], [['LAB', '2024-09-02', '2024-09-13', 5, 300]]), { table: 'resperiods' });
  eq([byRes.project.ext.F57.avail.LAB, byRes.project.ext.F57.avail.EXC], [[{ id: 'p1', start: '2024-09-02', finish: '2024-09-13', qty: 5, cost: 300, repeat: 'none' }], undefined], 'by resource code only that resource');
  eq(DT.TABLES.costperiods.read(byRes.project), [{ RES: 'LAB', TYPE: 'labour', START: '2024-09-02', FINISH: '2024-09-13', COST: 300, COSTPCT: 36.4, REPEAT: 'none', USE: 'yes', NOTE: '' }], 'the cost periods table shows the periods that carry a cost');
  const bad = run(P0, doc(['RES', 'START', 'FINISH', 'QTY'], [['LAB', '2024-09-13', '2024-09-02', 5]]), { table: 'resperiods' });
  eq([bad.counts.errors, bad.rows[0].error], [1, 'period order'], 'finish before start is refused');
  const cost = run(byRes.project, doc(['RES', 'START', 'COST'], [['LAB', '2024-09-02', 350]]), { table: 'costperiods' });
  eq([cost.counts.updated, cost.project.ext.F57.avail.LAB[0].cost, cost.project.ext.F57.avail.LAB[0].qty], [1, 350, 5], 'cost period changes the cost and leaves the quantity');
}

console.log('material periods book keyed by type; productivity periods; resource production');
{
  let m = MT.emptyMaterials();
  m = MT.addMaterial(m, { code: 'CEM', name: 'Cement', price: 100 }).model; m = MT.addMaterial(m, { code: 'REB', name: 'Rebar', price: 800 }).model;
  const P1 = RM.withExt(P0, 'F59', m);
  const r = run(P1, doc(['TYPE', 'START', 'PRICE'], [['consumable', '2024-10-01', 120]]), { table: 'matperiods', link: [{ from: 'TYPE', to: 'TYPE' }, { from: 'START', to: 'START' }] });
  eq([counts(r), Object.values(r.project.ext.F59.prices)], [[0, 1, 0, 0, 0], [[{ date: '2024-10-01', price: 120 }], [{ date: '2024-10-01', price: 120 }]]], 'both consumables get the new price from 1 Oct');
  const u = run(r.project, doc(['MAT', 'START', 'PRICE'], [['CEM', '2024-10-01', 130]]), { table: 'matperiods' });
  eq(DT.TABLES.matperiods.read(u.project).map(x => x.MAT + ':' + x.PRICE), ['CEM:130', 'REB:120'], 'by material code only CEM changes');
  const pp = run(P0, doc(['RES', 'START', 'FINISH', 'PCT'], [['LAB', '2024-12-01', '2024-12-31', 80]]), { table: 'prodperiods' });
  const season = PD.seasonOf(pp.project, 'LAB');
  eq([PD.seasonalFactor(season, Date.UTC(2024, 11, 15)), PD.seasonalFactor(season, Date.UTC(2024, 10, 15))], [0.8, 1], 'productivity 80 % in December, 100 % in November');
  const pb = run(P0, doc(['ACT', 'RES', 'MOMENT', 'QTY'], [['A3', 'LAB', 'finish', 2], ['A3', 'LAB', 'middle', 1]]), { table: 'production' });
  eq([counts(pb), pb.project.ext.F57.events.LAB.map(e => [e.kind, e.act, e.delta])], [[0, 1, 0, 0, 1], [['finish', 'A3', 2]]], 'production at the finish of A3; a bad moment is an error row');
  const pu = run(pb.project, doc(['ACT', 'RES', 'MOMENT', 'QTY'], [['A3', 'LAB', 'finish', 3]]), { table: 'production' });
  eq(pu.project.ext.F57.events.LAB[0].delta, 3, 'quantity updated');
}

console.log('periods books: Use in calculations, Notes, value change in percent');
{
  const lk = [{ from: 'RES', to: 'RES' }, { from: 'START', to: 'START' }];
  let r = run(P0, doc(['RES', 'START', 'FINISH', 'QTYPCT', 'COSTPCT', 'NOTE'], [['LAB', '2024-09-02', '2024-09-13', -25, 10, 'holiday crew']]), { table: 'resperiods', link: lk });
  const row = DT.TABLES.resperiods.read(r.project)[0];
  eq([row.QTY, row.QTYPCT, row.COST, row.COSTPCT, row.NOTE, row.USE], [6, -25, 242, 10, 'holiday crew', 'yes'], 'first period: -25 % of the base 8 = 6; +10 % of the base cost 220 = 242; the note is kept');
  r = run(r.project, doc(['RES', 'START', 'FINISH', 'QTYPCT'], [['LAB', '2024-10-01', '2024-10-11', 50]]), { table: 'resperiods', link: lk });
  eq(DT.TABLES.resperiods.read(r.project).map(x => x.QTY), [6, 9], 'second period +50 % of the previous period (6) = 9');
  eq(PD.availableOn(8, r.project.ext.F57.avail.LAB, Date.UTC(2024, 8, 5)), 6, 'inside the first period the quantity is 6');
  r = run(r.project, doc(['RES', 'START', 'USE'], [['LAB', '2024-09-02', 'no']]), { table: 'resperiods', link: lk });
  eq([PD.availableOn(8, r.project.ext.F57.avail.LAB, Date.UTC(2024, 8, 5)), DT.TABLES.resperiods.read(r.project)[0].USE, r.project.ext.F57.avail.LAB[0].note], [8, 'no', 'holiday crew'], 'Use = no: the period stays in the book but the calculation reads the base 8; the note stays');
  r = run(r.project, doc(['RES', 'START', 'USE'], [['LAB', '2024-09-02', 'yes']]), { table: 'resperiods', link: lk });
  eq([PD.availableOn(8, r.project.ext.F57.avail.LAB, Date.UTC(2024, 8, 5)), 'use' in r.project.ext.F57.avail.LAB[0]], [6, false], 'Use = yes again');
  let q = run(P0, doc(['RES', 'START', 'FINISH', 'PCT', 'USE'], [['LAB', '2024-12-01', '2024-12-31', 80, 'no']]), { table: 'prodperiods' });
  eq(PD.seasonalFactor(PD.seasonOf(q.project, 'LAB'), Date.UTC(2024, 11, 15)), 1, 'a productivity period that is not used leaves the factor at 1');
}

console.log('overtime objects: book, table, group, one object per resource');
{
  const d = doc(['CODE', 'NAME', 'CALENDAR', 'COMPS', 'RESOURCES'], [['WKND', 'Weekend', 'all7', 'RES=50', 'LAB, CRP'], ['NITE', 'Night', 'wd5', 'RES=30; FX=10', 'LAB']], 'CODE');
  const r = run(P0, d, { table: 'overtime' });
  eq([counts(r), OT.readOt(r.project).map(o => [o.code, o.comps, o.resources])], [[0, 2, 0, 0, 0], [['WKND', { RES: 50 }, ['CRP']], ['NITE', { RES: 30, FX: 10 }, ['LAB']]]], 'LAB moved to the later object, CRP stays on the first');
  const g = OT.setOtGroup(r.project, ['WKND', 'NITE'], { comps: { RES: 75 } });
  eq(OT.readOt(g.project).map(o => o.comps.RES), [75, 75], 'group of overtime properties: same percentage on both');
  for (const [row, why] of [[['X1', 'X', 'zz', 'RES=10', ''], 'overtime calendar'], [['X2', 'X', 'wd5', 'NOPE=10', ''], 'overtime comp'], [['X3', 'X', 'wd5', 'RES=-5', ''], 'overtime pct'], [['X4', 'X', 'wd5', 'RES', ''], 'comps are code=percent; code=percent'], [['X5', 'X', 'wd5', 'RES=5', 'GHOST'], 'overtime resource']])
    eq(run(P0, doc(['CODE', 'NAME', 'CALENDAR', 'COMPS', 'RESOURCES'], [row]), { table: 'overtime' }).rows[0].error, why, 'refused: ' + why);
  eq(OT.removeOt(r.project, 'NOPE'), { error: 'unknown' }, 'delete of a missing object is reported');
  eq(OT.readOt(OT.removeOt(r.project, 'WKND').project).map(o => o.code), ['NITE'], 'delete');
  ok(OT.readOt(P0).length === 0 && !('otObjects' in (P0.ext && P0.ext.F57 || {})), 'a project without objects is unchanged');
}

console.log('skill assignments: members of a skill pool');
{
  const sk = CR.setSkill(P0, { code: 'SK1', name: 'Skill 1', type: 'quantity', members: [{ res: 'LAB', priority: 1, load: 100 }, { res: 'CRP', priority: 2, load: 100 }] }).project;
  const r = run(sk, doc(['SKILL', 'RES', 'PRIORITY'], [['SK1', 'CRP', 1], ['SK1', 'STL', 3]]), { table: 'skillassign' });
  eq([counts(r), CR.readSkills(r.project)[0].resolves], [[1, 1, 0, 0, 0], ['LAB', 'CRP', 'STL']], 'CRP priority 1 ties LAB (cheaper first), STL last');
  eq(run(sk, doc(['SKILL', 'RES', 'PRIORITY'], [['NOPE', 'LAB', 1]]), { table: 'skillassign' }).rows[0].error, 'no skill NOPE', 'unknown skill');
  eq(NB.bookFromProject(sk, 'skillassign').rows.map(x => x.key), ['SK1|LAB', 'SK1|CRP'], 'book from the project');
}

console.log('teams book: parameters of the F11 team labels');
{
  const a = RM.readAssignments(P0).rows.filter(r => r.act === 'A3');
  let q = P0; for (const r of a) q = RM.setAssignment(q, r.key, { team: 'T1' }).project;
  eq(DT.TABLES.teams.read(q).map(x => x.ACT + ':' + x.TEAM + ':' + x.LAG + ':' + x.PRIO), ['A3:T1:0:1'], 'one team T1 on A3: lag 0, priority 1');
  const r = run(q, doc(['ACT', 'TEAM', 'LAG', 'PRIO', 'SHARE'], [['A3', 'T1', 8, 2, 60], ['A3', 'T9', 1, 1, 10]]), { table: 'teams', link: [{ from: 'ACT', to: 'ACT' }, { from: 'TEAM', to: 'TEAM' }] });
  eq([counts(r), DT.TABLES.teams.read(r.project)[0].LAG, DT.TABLES.teams.read(r.project)[0].SHARE], [[1, 0, 0, 0, 1], 8, 60], 'T1 updated, the team T9 that no assignment carries is an error row');
  eq(run(q, doc(['ACT', 'TEAM', 'SHARE'], [['A3', 'T1', 101]]), { table: 'teams', link: [{ from: 'ACT', to: 'ACT' }, { from: 'TEAM', to: 'TEAM' }] }).rows[0].error, 'team share', 'a share above 100 is refused');
}

console.log('structure books: phases, structures, nodes');
{
  let r = run(P0, doc(['CODE', 'NAME'], [['1', 'Set-up and enabling']]), { table: 'phases' });
  eq([counts(r), ST.mainTree(r.project).nodes[0].name, ST.mainTree(r.project).nodes[0].code, r.project.activities[0].wbs], [[1, 0, 0, 0, 0], 'Set-up and enabling', '1', 'Set-up and enabling'], 'rename keeps the code and moves the activities');
  r = run(r.project, doc(['CODE', 'NAME', 'PARENT'], [['4', 'Envelope', '3']]), { table: 'phases' });
  ok(ST.mainTree(r.project).nodes.some(x => x.path === 'Superstructure / Envelope'), 'Envelope moved under Superstructure');
  ok(r.project.activities.filter(a => (a.wbs || '').startsWith('Superstructure / Envelope')).length > 0, 'its activities followed');
  const add = run(P0, doc(['CODE', 'NAME', 'PARENT'], [['X', 'Commissioning', ''], ['Y', 'Level 5 slab', '3']]), { table: 'phases' });
  const paths = ST.mainTree(add.project).nodes.map(x => x.path);
  eq(counts(add), [0, 2, 0, 0, 0], 'two new phases');
  ok(paths.includes('Commissioning') && paths.includes('Superstructure / Level 5 slab'), 'new phases at top level and under Superstructure');
  eq(run(P0, doc(['CODE', 'NAME', 'PARENT'], [['Z', 'Lost', '99']]), { table: 'phases' }).rows[0].error, 'no parent phase 99', 'unknown parent');

  const s = run(P0, doc(['CODE', 'NAME', 'TYPE'], [['OBS_X', 'Departments', 'OBS'], ['BAD', 'Bad', 'XYZ']]), { table: 'structures' });
  eq([counts(s), ST.structureList(s.project).filter(x => x.code === 'OBS_X').map(x => [x.type, x.kind, x.name])], [[0, 1, 0, 0, 1], [['OBS', 'manual', 'Departments']]], 'a manual OBS with the book code; an unknown type is an error row');
  const nodes = run(s.project, doc(['STRUCT', 'CODE', 'NAME', 'PARENT'], [['OBS_X', 'D1', 'Civil', ''], ['OBS_X', 'D2', 'MEP', 'D1'], ['OBS_X', 'D3', 'Lost', 'ZZ']]), { table: 'structnodes' });
  eq([counts(nodes), ST.structureList(nodes.project).find(x => x.code === 'OBS_X').nodes.map(x => [x.code, x.parent])], [[0, 2, 0, 0, 1], [['D1', null], ['D2', 'D1']]], 'two nodes, the third has no parent');
  const cyc = run(nodes.project, doc(['STRUCT', 'CODE', 'PARENT'], [['OBS_X', 'D1', 'D2']]), { table: 'structnodes' });
  eq(cyc.rows[0].error, 'a node cannot sit under itself', 'no cycle');
  eq(DT.TABLES.structnodes.read(P0), [], 'the demo has no manual structure');
}

console.log('material and resource group trees as books');
{
  const mats = MT.addMaterial(MT.addMaterial(MT.emptyMaterials(), { code: 'CEM', name: 'Cement', unit: 't' }).model, { code: 'SND', name: 'Sand', unit: 't' }).model;
  const p0 = { ...P0, ext: { ...(P0.ext || {}), F59: mats } };
  const ids = MT.normalizeMaterials(p0.ext.F59).materials.map(m => m.id);
  const g = run(p0, doc(['CODE', 'NAME', 'SHORT', 'PARENT', 'MEMBERS'], [['x', 'Binders', 'BND', '', ids[0]], ['y', 'Fine', '', 'D1', ids[1]], ['z', 'Lost', '', 'D9', '']]), { table: 'matgroups' });
  eq(counts(g), [0, 2, 0, 0, 1], 'two groups added, the third has no parent');
  eq(DT.TABLES.matgroups.read(g.project).map(r => [r.CODE, r.NAME, r.SHORT, r.PARENT, r.MEMBERS]), [['D1', 'Binders', 'BND', '', ids[0]], ['D2', 'Fine', '', 'D1', ids[1]]], 'a new group is numbered by the project; the tree and the members are kept');
  const u = run(g.project, doc(['CODE', 'NAME', 'PARENT'], [['x', 'Aggregates', ''], ['D2', 'Fines', 'D3']]), { table: 'matgroups' });
  eq(DT.TABLES.matgroups.read(u.project).map(r => [r.CODE, r.NAME, r.PARENT]), [['D1', 'Binders', ''], ['D2', 'Fines', 'D3'], ['D3', 'Aggregates', '']], 'an existing group is renamed and moved under another');
  eq(run(g.project, doc(['CODE', 'PARENT'], [['D1', 'D2']]), { table: 'matgroups' }).rows[0].error, 'cycle', 'no cycle');
  eq(DT.TABLES.resgroups.read(g.project), [], 'the resource tree is separate from the material tree');
}

console.log('actual material costs book (579)');
{
  const mats = MT.addMaterial(MT.emptyMaterials(), { code: 'CEM', name: 'Cement', unit: 't', price: 80 }).model;
  const p0 = { ...P0, ext: { ...(P0.ext || {}), F59: mats } };
  const r = run(p0, doc(['MAT', 'PERIOD', 'QTY', 'UNITCOST', 'COST'], [['CEM', '2024-08', 10, '', ''], ['CEM', '2024-09', 5, 90, ''], ['XXX', '2024-08', 1, '', ''], ['CEM', '2024-1', 1, '', '']]), { table: 'matactuals' });
  eq(counts(r), [0, 2, 0, 0, 2], 'two actuals added; an unknown material and a bad month refused');
  eq(DT.TABLES.matactuals.read(r.project).map(x => [x.MAT, x.PERIOD, x.QTY, x.UNITCOST, x.COST]), [['CEM', '2024-08', 10, 80, 800], ['CEM', '2024-09', 5, 90, 450]], 'no unit cost = the material price (10 x 80 = 800); 5 x 90 = 450');
  const u = run(r.project, doc(['MAT', 'PERIOD', 'QTY'], [['CEM', '2024-08', 12]]), { table: 'matactuals' });
  eq(DT.TABLES.matactuals.read(u.project)[0].COST, 960, 'a new quantity re-prices the row: 12 x 80');
}

console.log('document Save as (499-501)');
{
  const d1 = DS.newDoc('ONE', '1', 'First'), d2 = DS.newDoc('TWO', '3');
  const r = DS.saveAs([d1, d2], d1, 'one copy!', '2');
  eq([r.docs.map(d => d.code + ':' + d.ver), r.doc.name], [['ONE:1', 'TWO:3', 'ONE_COPY_:2'], 'First'], 'a copy under a new code and version; the original is kept');
  eq(DS.saveAs([d1, d2], d1, 'two', '4').error, 'exists', 'an existing code is refused');
  eq(DS.saveAs([d1, d2], d1, 'TWO', '4', true).docs.map(d => d.code + ':' + d.ver), ['ONE:1', 'TWO:4'], 'Overwrite replaces it in place');
  eq(DS.saveAs([d1], d1, '  ', '1').error, 'code', 'an empty code is refused');
}

console.log('linear characteristics book: values shared out by Start / End Location (525)');
{
  const acts = ['A', 'B', 'C', 'D', 'E'].map(id => ({ id, name: id, dur: 2, preds: [] }));
  const xs = { A: 0, B: 4, C: 8, D: 10, E: 5 }, xf = { A: 4, B: 10, C: 12, D: 6, E: 5 }; // D runs against the axis (10 -> 6); E is a point
  const p = { ...P0, activities: acts, ext: { F72: { fields: { xs: { name: 'Start', values: xs }, xf: { name: 'End', values: xf } } } } };
  const r = run(p, doc(['CHAR', 'FROM', 'TO', 'VALUE'], [['EXC', 0, 10, 100], ['EXC', 10, 20, 50], ['EXC', 5, 5, 1], ['BAD', 0, 10, 'x']]), { table: 'linchars' });
  eq([counts(r), LC.readChars(r.project).length], [[0, 2, 0, 0, 2], 2], 'two stretches stored, a zero-length stretch and a text value refused');
  const d = LC.applyChars(r.project), v = d.project.ext.F72.fields.EXC.values;
  eq(v, { A: 40, B: 60, C: 30, D: 40 }, 'A 0-4 = 40, B 4-10 = 60, C 8-12 = 2/10 x 100 + 2/10 x 50 = 30, D 10-6 (reversed) = 40; the point activity E gets nothing');
  eq(d.skipped, ['E'], 'the point activity is listed');
  ok(Math.abs(v.A + v.B - 100) < 1e-9, 'A and B tile the stretch: the whole value 100 is shared out');
  const w = run(d.project, doc(['CHAR', 'FROM', 'TO', 'VALUE'], [['EXC', 10, 20, 100]]), { table: 'linchars' });
  eq([w.rows[0].action, LC.applyChars(w.project).project.ext.F72.fields.EXC.values.C], ['update', 40], 'a changed stretch is updated and C now gets 2/10 x 100 + 2/10 x 100 = 40');
}

console.log('performance archive book: actual data of a period, edited selectively');
{
  const fact = (id, o) => ({ id, name: id, kind: 'duration', volDone: 0, volPeriod: 0, pct: 50, status: 'Active', remainH: 0, spentH: 0, resHours: 10, workload: 0, qtyActual: 0, matCost: 0, matFixed: 0, actualCost: 1000, flags: [], ...o });
  const P1 = PI.withRecord(P0, { plan: {}, input: PI.emptyInput(''), archive: [{ id: 1, start: '2024-07-15', finish: '2024-07-31', fromVer: null, toVer: null, rows: [fact('A1')] }] });
  const d = doc(['ACT', 'START', 'FINISH', 'ACTUALCOST', 'PCT'], [['A1', '2024-07-15', '2024-07-31', 1200, 60], ['A2', '2024-07-15', '2024-07-31', 500, 30], ['A2', '2024-08-01', '2024-08-15', 200, 100], ['A3', '2024-08-15', '2024-08-01', 1, 1], ['A3', '2024-08-01', '2024-08-15', 1, 120]]);
  const r = run(P1, d, { table: 'perfarchive', link: [{ from: 'ACT', to: 'ACT' }, { from: 'START', to: 'START' }, { from: 'FINISH', to: 'FINISH' }] });
  eq(counts(r), [1, 2, 0, 0, 2], 'A1 updated, A2 added twice, two bad rows');
  const arch = PI.readRecord(r.project).archive;
  eq([arch.length, arch[0].rows.map(x => x.id + ':' + x.actualCost + ':' + x.pct), arch[1].id, arch[1].rows[0].status], [2, ['A1:1200:60', 'A2:500:30'], 2, 'Complete'], 'period 1 edited and extended, period 2 made');
  eq(PI.archiveTotals(arch).get('A1').actualCost, 1200, 'EVA actual cost reads the edited value');
  eq(r.rows.filter(x => x.action === 'error').map(x => x.error), ['the actual period needs a start and a finish date, in order', 'pct is 0..100'], 'refusals');
}

console.log('books of the new kinds: create from the project, columns, JSON and document round trip');
{
  const kinds = ['resperiods', 'costperiods', 'matperiods', 'prodperiods', 'production', 'overtime', 'skillassign', 'crewassign', 'teams', 'phases', 'structures', 'structnodes', 'perfarchive', 'matgroups', 'resgroups', 'linchars', 'matactuals'];
  for (const k of kinds) {
    ok(NB.TYPED_KINDS.includes(k) && NB.isTyped(k), k + ' is a typed kind');
    const b = NB.bookFromProject(P0, k), j = NB.parseBooks(NB.booksToJson([b]));
    eq([j.problems, j.books.length, NB.bookColumns(k).map(c => c.code)], [[], 1, DT.TABLES[k].fields.map(c => c.code)], k + ' book validates and survives JSON');
    eq(NB.bookToDoc(b).rows.length, b.rows.length, k + ' as a Data Transfer source');
  }
  eq(NB.bookFromProject(P0, 'phases').rows.map(x => x.key), ['1', '2', '3', '4', '5', '6'], 'phases book = the six phases of the demo');
  const pb = NB.bookFromProject(run(P0, doc(['RES', 'START', 'FINISH', 'QTY'], [['LAB', '2024-09-02', '2024-09-13', 5]]), { table: 'resperiods' }).project, 'resperiods');
  eq(DT.transfer(P0, NB.bookToDoc(pb), { table: 'resperiods', E }).project.ext.F57.avail.LAB.length, 1, 'a periods book made from a project transfers to another');
}
{ // 507: objects picked from a reference book go into the same-named columns of a document; a key already there is skipped
  const bk = NB.bookToDoc(NB.bookFromProject(P0, 'phases')), tgt = DS.setKey({ ...DS.newDoc('T'), fields: [{ code: 'CODE', name: 'CODE', type: 'TEXT' }, { code: 'X', name: 'X', type: 'TEXT' }], rows: [{ CODE: '2', X: 'a' }] }, 'CODE');
  const r = DS.addRowsFromBook(tgt, bk, [0, 1, 2]);
  eq([r.added, r.skipped, r.doc.rows.length], [2, 1, 3], 'phases 1 and 3 are added, 2 is already there');
  eq(r.doc.rows[1], { CODE: '1', X: '' }, 'a column the book does not have stays empty');
}
{ // 268: one resource on a group of activities in one step; an activity that has it is skipped
  const ids = P0.activities.filter(a => a.dur > 0).slice(0, 3).map(a => a.id), g = RM.addAssignmentToGroup(P0, ids, 'MEP', 2);
  eq([g.added, g.skipped], [3, 0], 'MEP goes on three activities');
  const rows = RM.readAssignments(g.project).rows.filter(r => r.code === 'MEP' && ids.includes(r.act));
  eq(rows.map(r => r.number), [2, 2, 2], 'with the number 2 on each');
  const again = RM.addAssignmentToGroup(g.project, ids, 'MEP', 2);
  eq(again.error, 'exists', 'a second run changes nothing');
}
eq(JSON.stringify(P0), snap, 'the demo project was not changed by any transfer');
{
  const arch = [{ id: 1, start: '2024-07-15', finish: '2024-07-28', rows: [{}] }, { id: 2, start: '2024-07-29', finish: '2024-08-11', rows: [] }];
  const r = PI.editPeriod(arch, 2, { finish: '2024-08-18' });
  eq([r.archive[1].start, r.archive[1].finish, r.archive[1].rows.length, r.archive[0].finish], ['2024-07-29', '2024-08-18', 0, '2024-07-28'], 'Actual period properties: finish changed, rows and the other period kept');
  eq(PI.editPeriod(arch, 2, { finish: '2024-07-01' }).error, 'order', 'finish before start refused');
  eq(PI.editPeriod(arch, 2, { start: '2024-02-30' }).error, 'dates', 'an impossible date refused');
  eq(PI.editPeriod(arch, 2, { start: '2024-13-45' }).error, 'dates', 'a month 13 refused without a crash');
  eq(PI.editPeriod(arch, 2, { start: '2024-07-15', finish: '2024-07-28' }).error, 'exists', 'a period equal to another refused');
  eq(PI.editPeriod(arch, 9, {}).error, 'unknown', 'unknown period refused');
}
{ // 510-513 Projects (PBS) book: the programme PBS through pbsEdit, member projects untouched
  const PF = await import('../src/workspace/logic/portfolio.js');
  const prog = { ...PF.newProgramme('Prog'), members: [{ id: 'm1', node: 'n1' }] };
  const noProg = run(P0, doc(['CODE', 'NAME'], [['A', 'Alpha']]), { table: 'pbs' });
  eq(noProg.rows[0].error != null, true, 'no programme: the row is refused with a reason');
  const P1 = { ...P0, ext: { ...(P0.ext || {}), F75: { prog: PF.addNode(prog, { id: 'n1', name: 'Hub' }).prog } } };
  const g = run(P1, doc(['CODE', 'NAME', 'PARENT', 'MANAGER', 'PRIORITY'], [['x', 'Roads', 'n1', 'Eva', '5'], ['n1', 'Hub A', '', '', '']]), { table: 'pbs' });
  const rows = DT.TABLES.pbs.read(g.project).map(r => [r.CODE, r.NAME, r.PARENT, r.MANAGER, r.PRIORITY]);
  eq(rows, [['n1', 'Hub A', '', '', ''], ['x', 'Roads', 'n1', 'Eva', 5]], 'a new node is coded by the programme, an existing one renamed, parent / manager / priority kept');
  eq(g.project.ext.F75.prog.members, [{ id: 'm1', node: 'n1' }], 'member projects are not touched');
  eq(run(g.project, doc(['CODE', 'PARENT'], [['n1', 'x']]), { table: 'pbs' }).rows[0].error != null, true, 'a cycle is refused');
  eq(run(g.project, doc(['CODE', 'PRIORITY'], [['n1', '1000']]), { table: 'pbs' }).rows[0].error != null, true, 'priority outside 1-999 refused');
}
{ // 497/498/502 Send by e-mail: a mailto link (subject, body); the file is attached by hand
  const d = DS.newDoc('Q&A 1'), m = DS.mailto(d, 'Please review', 'a@b.c');
  ok(m.startsWith('mailto:a%40b.c?subject=') || m.startsWith('mailto:a@b.c?subject='), 'recipient first: ' + m.slice(0, 30));
  const q = new URLSearchParams(m.slice(m.indexOf('?') + 1));
  eq(q.get('subject'), 'Document Q&A 1 v1', 'subject names the document and its version (ampersand encoded)');
  ok(/Please review/.test(q.get('body')) && /0 rows/.test(q.get('body')) && /attach/i.test(q.get('body')), 'body: the note, the row count, and that the file is attached by hand');
  ok(!/\s/.test(m), 'no raw space or line break in the link');
}
{ // 409-412 Actual period pages: Materials, Cost components, Material sets, Notes, References; group edit with Add new / Replace all
  const arch = [{ id: 1, start: '2024-07-15', finish: '2024-07-28', rows: [{ id: 'A' }], mats: [{ code: 'CEM', qty: 4, cost: 400 }] }, { id: 2, start: '2024-07-29', finish: '2024-08-11', rows: [] }];
  const one = PI.editPages(arch, [2], { mats: [{ code: 'CEM', qty: 2.5, cost: 250 }, { code: 'SND', qty: 1, cost: 30 }], notes: 'wet week', refs: [{ target: 'docs/p2.pdf', note: '' }] });
  eq([one.archive[1].mats.length, one.archive[1].notes, one.archive[1].refs.length, one.archive[1].rows.length, one.archive[0].mats.length], [2, 'wet week', 1, 0, 1], 'one period: the five pages are written, rows and the other period kept');
  const both = PI.editPages(arch, [1, 2], { mats: [{ code: 'CEM', qty: 9, cost: 900 }, { code: 'GRV', qty: 3, cost: 60 }] }, 'add');
  eq(both.archive.map(x => x.mats.map(m => m.code + ':' + m.qty)), [['CEM:4', 'GRV:3'], ['CEM:9', 'GRV:3']], 'Add new keeps a code a period already has (CEM:4), adds only the new code to every picked period');
  const rep = PI.editPages(both.archive, [1, 2], { mats: [{ code: 'SND', qty: 1, cost: 30 }] }, 'replace');
  eq(rep.archive.map(x => x.mats.length), [1, 1], 'Replace all swaps the whole list in every picked period');
  eq(PI.editPages(arch, [1, 2], { notes: 'late' }, 'add').archive.map(x => x.notes), ['late', 'late'], 'Add new on notes: the text is added');
  eq(PI.editPages(PI.editPages(arch, [1], { notes: 'late' }).archive, [1], { notes: 'late' }, 'add').archive[0].notes, 'late', 'the same note is not added twice');
  eq(PI.editPages(arch, [1], { costs: [{ code: 'C1', amount: -5 }] }).error, 'amount', 'a negative amount is refused');
  eq(PI.editPages(arch, [1], { sets: [{ code: ' ', qty: 1 }] }).error, 'code', 'a blank code is refused');
  eq(PI.editPages(arch, [1], { refs: [{ target: ' ', note: '' }] }).error, 'target', 'a reference needs a target');
  eq(PI.editPages(arch, [1, 9], { notes: 'x' }).error, 'unknown', 'an unknown period refuses the whole group');
  eq(JSON.stringify(arch).includes('wet'), false, 'the input archive is not changed');
}
console.log('help-e3-books: ' + n + ' checks passed');
