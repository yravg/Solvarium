// W-52 / W-14 / TBL-001 / UI-001: the generic F09 table. Multi-column sort, fill / propagate / series on every object view, change values and
// search / replace in a column (whole-cell = change values), object tables for materials, cost components and cost centres (rows read from
// project.ext, edits through the models' own update functions), and the row window that virtualises every view. Pure logic on the Riverside demo;
// hand-computed expectations. Usage: node scripts/test-table-generic.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as TE from '../src/workspace/logic/tableEngine.js';
import * as B from '../src/workspace/logic/bulkEdit.js';
import * as RS from '../src/workspace/logic/rowSort.js';
import * as M from '../src/workspace/logic/materials.js';
import * as G from '../src/workspace/logic/costCentres.js';
import { withExt } from '../src/workspace/logic/resModel.js';
import { rowWindow } from '../src/workspace/logic/scheduleView.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; if (process.env.VERBOSE) console.log('    ' + m); };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const section = (s) => console.log('  ' + s);
const P0 = E.buildConstruction();
const ctx = { E, day0: Date.UTC(2024, 6, 15), unit: 'wd' };
const ids = (rows) => rows.filter(r => r.kind === 'row').map(r => r.row.id);
const act = (p, id) => p.activities.find(a => a.id === id);
const res = (p, id) => p.resources.find(r => r.id === id);

section('multi-column sort');
{
  const dd = (extra) => ids(TE.buildRows('activities', P0, { sort: [{ key: 'dur', dir: 'desc' }, ...extra] }, ctx));
  eq(ids(TE.buildRows('activities', P0, { sort: { key: 'dur', dir: 'desc' } }, ctx)).slice(0, 5), ['A14', 'A7', 'A15', 'A18', 'A28'], 'one sort object still works: ties keep the initial order');
  eq(dd([{ key: 'id', dir: 'desc' }]).slice(0, 11), ['A14', 'A28', 'A18', 'A15', 'A7', 'A23', 'A21', 'A19', 'A16', 'A8', 'A4'], 'duration desc, then ID desc (natural order): ties of 9 and 8 days split by the second key');
  eq(dd([{ key: 'id', dir: 'asc' }]).slice(0, 6), ['A14', 'A7', 'A15', 'A18', 'A28', 'A4'], 'duration desc, then ID asc');
  eq(ids(TE.buildRows('activities', P0, { sort: [] }, ctx)).slice(0, 3), ['A1', 'A2', 'A3'], 'an empty sort list = initial order');
  eq(ids(TE.buildRows('activities', P0, { structure: 'wbs', sort: [{ key: 'dur', dir: 'asc' }, { key: 'id', dir: 'desc' }] }, ctx)).slice(0, 3), ['A1', 'A2', 'A3'], 'inside a WBS phase the keys sort the rows, the phase keeps its place');
}

section('fill, propagate and series on every object view');
{
  const p = B.propagateDown('resources', P0, ['LAB', 'EXC', 'PIL'], 'rate', ctx);
  ok(p.errors.length === 0 && p.changed === 2 && ['LAB', 'EXC', 'PIL'].every(r => res(p.project, r).rate === 220) && res(p.project, 'CRP').rate === 260, 'resources: the first rate (220) goes down to EXC and PIL; CRP untouched');
  const lk = TE.rowsOf('links', P0, ctx).slice(0, 3).map(r => r.id);
  const l1 = TE.editCell('links', P0, lk[0], 'lag', '3', ctx).project;
  const l2 = B.propagateDown('links', l1, lk, 'lag', ctx);
  ok(l2.errors.length === 0 && TE.rowsOf('links', l2.project, ctx).slice(0, 3).every(r => r.lag === 3), 'links: lag 3 of the first row goes down to the next two');
  const rep = B.dragFill('resources', P0, ['LAB', 'EXC', 'PIL', 'CRP'], 'cap', 2, 'repeat', ctx);
  ok(res(rep.project, 'PIL').cap === 8 && res(rep.project, 'CRP').cap === 2, 'resources: drag-fill repeat of the two seeds (8, 2) gives 8, 2');
  const ser = B.dragFill('resources', P0, ['LAB', 'EXC', 'PIL', 'CRP'], 'rate', 2, 'increment', ctx);
  ok(res(ser.project, 'PIL').rate === 980 && res(ser.project, 'CRP').rate === 1360, 'resources: series 220, 600 continues 980, 1360');
  const as = B.fill('assignments', P0, ['A2|LAB', 'A3|LAB'], 'units', '5', ctx);
  ok(as.errors.length === 0 && act(as.project, 'A2').req.LAB === 5 && act(as.project, 'A3').req.LAB === 5, 'assignments: fill units');
}

section('change values and search / replace in a column');
{
  const all = ids(TE.buildRows('activities', P0, {}, ctx));
  const m = B.columnMatches('activities', P0, 'dur', all, { find: '6', whole: 'cell' }, ctx);
  eq(m.map(c => c.id), ['A3', 'A6', 'A10', 'A12', 'A13', 'A17', 'A20', 'A26', 'A29'], 'change values: the 9 activities of 6 days');
  const r = B.replaceColumn('activities', P0, 'dur', all, { find: '6', replace: '7', whole: 'cell' }, ctx);
  ok(r.errors.length === 0 && r.changed === 9 && r.project.activities.filter(a => a.dur === 7).length === 14 && r.project.activities.every(a => a.dur !== 6) && E.solveCPM(r.project).ok, 'change 6 to 7: 9 changed, 5 + 9 = 14 activities of 7 days, the project still solves');
  eq(B.columnMatches('activities', P0, 'dur', all, { find: '1', whole: 'cell' }, ctx).length, 0, 'whole cell: 1 does not match 10');
  eq(B.columnMatches('activities', P0, 'dur', ['A3', 'A4'], { find: '6', whole: 'cell' }, ctx).map(c => c.id), ['A3'], 'only the rows given (the filtered table) are searched');
  const t = B.replaceColumn('resources', P0, 'name', null, { find: 'crew', replace: 'team' }, ctx);
  ok(t.changed === 2 && res(t.project, 'STL').name === 'Steel team' && res(t.project, 'MEP').name === 'MEP team' && res(t.project, 'LAB').name === 'Laborers', 'search / replace in the resource name column (case-insensitive, part of a cell)');
  eq(B.columnMatches('resources', P0, 'name', null, { find: 'CREW', matchCase: true }, ctx).length, 0, 'match case');
  const ro = B.replaceColumn('resources', P0, 'acts', null, { find: '1', replace: '2', whole: 'cell' }, ctx);
  ok(ro.changed === 0 && ro.errors.length === 1 && ro.project === P0, 'a computed column is refused with a reason, nothing changes');
  const bad = B.replaceColumn('resources', P0, 'cap', null, { find: '8', replace: '0', whole: 'cell' }, ctx);
  ok(bad.changed === 0 && bad.errors.length === 1 && res(bad.project, 'LAB').cap === 8, 'a value the cell editor refuses is reported, the cell keeps its value');
}

section('change values on an enum user field, multi-sort readers');
{
  const F49 = { fields: [{ code: 'PH', name: 'Phase', type: 'enum', options: [{ value: 'A', label: 'A' }, { value: 'B', label: 'B' }], byFormula: false, changeInTables: true }, { code: 'LK', name: 'Locked', type: 'text', options: [], byFormula: false, changeInTables: false }], values: { A1: { PH: 'A', LK: 'x' }, A2: { PH: 'A' }, A3: { PH: 'B' } }, renames: {} };
  const pe = { ...P0, ext: { ...(P0.ext || {}), F49 } }, all = ids(TE.buildRows('activities', pe, {}, ctx)), vals = (p, c) => ['A1', 'A2', 'A3'].map(i => (p.ext.F49.values[i] || {})[c]);
  const r = B.replaceColumn('activities', pe, 'uf.PH', all, { find: 'A', replace: 'C', matchCase: true, whole: 'cell' }, ctx);
  ok(r.errors.length === 0 && r.changed === 2 && vals(r.project, 'PH').join() === 'C,C,B', 'change A to a NEW enum value: both cells change (as F49 changeApply), no refusal');
  eq(r.project.ext.F49.fields[0].options.map(o => o.value), ['B', 'C'], 'the old option A is retired and C is added');
  const lk = B.replaceColumn('activities', pe, 'uf.LK', all, { find: 'x', replace: 'y', matchCase: true, whole: 'cell' }, ctx);
  ok(lk.changed === 0 && lk.errors.length === 1 && vals(lk.project, 'LK')[0] === 'x', 'a field not open to Change values in tables is refused with a reason');
  const rows = [{ id: 'A', dur: 2 }, { id: 'B', dur: 1 }, { id: 'C', dur: 1 }];
  eq(RS.sortRows(rows, { key: 'dur', dir: 'asc' }).map(r => r.id), ['B', 'C', 'A'], 'Data tab: one sort key');
  eq(RS.sortRows(rows, [{ key: 'dur', dir: 'asc' }, { key: 'id', dir: 'desc' }]).map(r => r.id), ['C', 'B', 'A'], 'Data tab: a Then by list sorts by dur, then id descending');
  eq(RS.sortRows(rows, [{ key: 'tf', dir: 'asc' }]).map(r => r.id), ['A', 'B', 'C'], 'a list of keys the Data tab cannot sort keeps the initial order');
}

section('object tables: materials, cost components, cost centres');
{
  let mm = M.emptyMaterials();
  for (const x of [{ code: 'CEM', name: 'Cement', unit: 'bag', price: 5 }, { code: 'SND', name: 'Sand', unit: 'm3', price: 12 }, { code: 'RBR', name: 'Rebar', unit: 'bag', price: 40 }]) mm = M.addMaterial(mm, x).model;
  const PM = withExt(P0, 'F59', mm), mats = (p) => M.normalizeMaterials(p.ext.F59).materials;
  ok(TE.VIEWS.includes('materials') && TE.VIEWS.includes('costComponents') && TE.VIEWS.includes('costCentres'), 'three more views');
  ok(Object.keys(TE.DEFAULT_COLS).every(v => TE.VIEWS.includes(v)) && TE.VIEWS.every(v => TE.DEFAULT_COLS[v] && TE.catalog(v, PM, ctx).length), 'every view has a field catalogue and default columns');
  eq(TE.rowsOf('materials', PM, ctx).map(r => r.id), ['M1', 'M2', 'M3'], 'materials rows');
  eq(TE.catalog('materials', PM, ctx).map(f => f.key), ['code', 'name', 'unit', 'type', 'opening', 'price', 'consumption', 'supply', 'cost', 'deficit', 'flag'], 'materials fields');
  const e1 = TE.editCell('materials', PM, 'M2', 'price', '12.5', ctx);
  ok(!e1.error && mats(e1.project)[1].price === 12.5 && mats(PM)[1].price === 12, 'edit a price: the model gets 12.5, the input project is untouched');
  ok(/number/i.test(TE.editCell('materials', PM, 'M2', 'price', 'abc', ctx).error), 'a price must be a number');
  ok(/type must be one of/.test(TE.editCell('materials', PM, 'M2', 'type', 'bogus', ctx).error), 'the type is checked by the material model');
  ok(/already used/.test(TE.editCell('materials', PM, 'M2', 'code', 'cem', ctx).error), 'a duplicate code is refused by the material model');
  ok(/required/i.test(TE.editCell('materials', PM, 'M2', 'name', ' ', ctx).error), 'a name is required');
  const pd = B.propagateDown('materials', PM, ['M1', 'M2', 'M3'], 'price', ctx);
  eq(mats(pd.project).map(m => m.price), [5, 5, 5], 'propagate the first price down the materials');
  eq(ids(TE.buildRows('materials', PM, { sort: [{ key: 'unit', dir: 'asc' }, { key: 'price', dir: 'desc' }] }, ctx)), ['M3', 'M1', 'M2'], 'sort materials by unit, then price desc');
  const rr = B.replaceColumn('materials', PM, 'name', null, { find: 'Cement', replace: 'Binder', whole: 'cell' }, ctx);
  ok(rr.changed === 1 && mats(rr.project)[0].name === 'Binder', 'change values in a material column');

  const cids = TE.rowsOf('costComponents', P0, ctx).map(r => r.id);
  ok(cids.slice(0, 3).join() === 'TD,FX,RES', 'cost components: the seeded default components when F32 was never opened');
  const c1 = TE.editCell('costComponents', P0, 'FX', 'name', 'Lump sums', ctx);
  ok(!c1.error && c1.project.ext.F32.components.find(c => c.id === 'FX').name === 'Lump sums', 'edit a component name: the cost model is stored on the project');
  ok(/percentage/.test(TE.editCell('costComponents', P0, 'FX', 'discount', '120', ctx).error), 'discount 120 is refused by the cost model');
  ok(/basis must be one of/.test(TE.editCell('costComponents', P0, 'FX', 'basis', 'weekly', ctx).error), 'basis is checked by the cost model');

  let cm = G.emptyCentres();
  for (const x of [{ code: 'SITE', name: 'Site' }, { code: 'HO', name: 'Head office' }]) cm = G.addCentre(cm, x).model;
  const PC = withExt(P0, 'F58', cm);
  eq(TE.rowsOf('costCentres', PC, ctx).map(r => r.id), ['G1', 'G2'], 'cost centre rows');
  const g1 = TE.editCell('costCentres', PC, 'G2', 'name', 'Home office', ctx);
  ok(!g1.error && G.normalizeCentres(g1.project.ext.F58).centres[1].name === 'Home office', 'edit a centre name');
  ok(/already used/.test(TE.editCell('costCentres', PC, 'G2', 'code', 'site', ctx).error), 'a duplicate centre code is refused');
  eq(TE.rowsOf('materials', P0, ctx), [], 'a project without materials: an empty table, no crash');
}

section('virtualised rows for every object');
{
  const w = rowWindow(100000, 26, 26000, 400, 8);
  ok(w.from === 992 && w.to === 1024 && w.padTop === 992 * 26 && w.padBottom === (100000 - 1024) * 26, 'a 100,000-row table draws rows 992..1024 and keeps the scroll height with two spacers');
  const big = withExt(P0, 'F59', { ...M.emptyMaterials(), materials: Array.from({ length: 50000 }, (_, i) => ({ id: 'M' + i, code: 'C' + i, name: 'Mat ' + (i % 7), unit: 'pcs', type: 'consumable', price: i % 13, opening: 0, flag: '' })) });
  const rows = TE.buildRows('materials', big, { sort: [{ key: 'name', dir: 'asc' }, { key: 'price', dir: 'desc' }] }, ctx);
  const win = rowWindow(rows.length, 26, 0, 600, 8);
  ok(rows.length === 50000 && win.to - win.from <= 40 && rows[0].row.name === 'Mat 0' && rows[0].row.price === 12, '50,000 materials sorted by two keys; the window holds at most 40 rows');
}

section('T-04 colour and link cells');
{
  const UF = await import('../src/workspace/logic/userFields.js');
  eq(['#1e88e5', '1E88E5', '#abc', 'abc', ' #ABCDEF '].map(UF.normColor), ['#1E88E5', '#1E88E5', '#AABBCC', '#AABBCC', '#ABCDEF'], 'a colour is 3 or 6 hex digits, # optional, shown as #RRGGBB upper case');
  eq(['#GG12', '#12345', 'red', '', null].map(UF.normColor), [null, null, null, null, null], 'a bad colour is refused');
  eq(['https://a.org/x', 'docs.example.org/x.pdf', 'mailto:a@b.org', 'javascript:alert(1)', 'data:text/html,x', 'ftp://h/f', ''].map(x => UF.linkOf(x).kind), ['link', 'link', 'link', 'unsafe', 'unsafe', 'unsafe', 'none'], 'http, https, mailto and a bare address are links, other schemes stay text');
  eq([UF.linkOf('docs.example.org/x.pdf').href, UF.linkOf('mailto:a@b.org').href], ['https://docs.example.org/x.pdf', 'mailto:a@b.org'], 'a bare address gets https:// (ASSUMED)');
  const cat = TE.catalog('activities', P0, ctx), tc = cat.find(f => f.key === 'typeColor'), co = cat.find(f => f.key === 'color');
  ok(tc && !tc.editable && tc.type === 'color' && tc.why === 'type_colour_ro' && co.editable && co.type === 'color', 'Type colour is read-only with its reason, Colour is editable');
  const A = P0.activities.find(a => a.dur > 0), M = P0.activities.find(a => a.dur === 0);
  const val = (p, a, f) => f.get(a, { exp: 'plan', cmp: 'current' });
  ok(/^#[0-9A-F]{6}$/.test(val(P0, A, tc)) && /^#[0-9A-F]{6}$/.test(val(P0, M, tc)) && val(P0, A, tc) !== val(P0, M, tc), 'every activity has a type colour; a milestone differs from a duration activity');
  const typed = withExt(P0, 'F52', { types: { Duration: { color: '#112233' } } });
  eq(TE.catalog('activities', typed, ctx).find(f => f.key === 'typeColor').get(A, {}), '#112233', 'the F52 type table wins over the palette');
  let r = TE.editCell('activities', P0, A.id, 'color', '1e88e5', ctx);
  eq([r.error, r.project.activities.find(a => a.id === A.id).color], ['', '#1E88E5'], 'Colour edit: normalised and stored on the activity');
  r = TE.editCell('activities', P0, A.id, 'color', '#GG12', ctx);
  eq(r.error, 'Use 3 or 6 hex digits, for example #1E88E5.', 'a bad colour is refused with the mock wording');
  r = TE.editCell('activities', TE.editCell('activities', P0, A.id, 'color', '#abc', ctx).project, A.id, 'color', '', ctx);
  ok(r.error === '' && r.project.activities.find(a => a.id === A.id).color === undefined, 'Use type colour (empty) removes the override');
  eq(TE.editCell('activities', P0, A.id, 'typeColor', '#FFF', ctx).error, 'Type colour is computed: it cannot be edited here', 'Type colour cannot be written');
  const uf = UF.saveField(UF.saveField(P0, { code: 'Shade', name: 'Shade', type: 'color', sumToPhase: 'sum' }), { code: 'Spec', name: 'Spec link', type: 'link', sumToPhase: 'sum' });
  const cu = TE.catalog('activities', uf, ctx);
  eq([cu.find(f => f.key === 'uf.Shade').type, cu.find(f => f.key === 'uf.Spec').type], ['color', 'link'], 'colour and link user fields get the swatch and link cell kinds');
  r = TE.editCell('activities', uf, A.id, 'uf.Shade', '#abc', ctx);
  eq(UF.extOf(r.project).values[A.id].Shade, '#AABBCC', 'a 3-digit colour in a colour user field is stored as 6 digits');
  ok(TE.editCell('activities', uf, A.id, 'uf.Shade', 'red', ctx).error !== '', 'a colour name is refused');
  ok(TE.editCell('activities', uf, A.id, 'uf.Spec', 'javascript:alert(1)', ctx).error !== '' && TE.editCell('activities', uf, A.id, 'uf.Spec', 'docs.example.org/a', ctx).error === '', 'a script link is refused, an address is kept');
}

console.log('test-table-generic: ' + n + ' checks passed');
