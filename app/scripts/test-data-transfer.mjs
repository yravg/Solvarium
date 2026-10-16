// Data Transfer (Spider help "Data transfer", "Data transfer window", the six "Linking fields settings" topics) and the typed reference books that feed it.
// Pure logic of src/workspace/logic/dataTransfer.js + normBooks.js on the Riverside demo (E.buildConstruction), every expectation computed by hand.
// Riverside: resources LAB cap 8 / EXC 2 / PIL 1 / CRP 4 / STL 3 / MEP 3; calendars wd5, all7; A1..: A3 has req LAB 4, EXC 1. Run from app/: node scripts/test-data-transfer.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as DS from '../src/workspace/logic/docSheets.js';
import * as DT from '../src/workspace/logic/dataTransfer.js';
import * as NB from '../src/workspace/logic/normBooks.js';
import * as RM from '../src/workspace/logic/resModel.js';
import * as MT from '../src/workspace/logic/materials.js';
import * as CB from '../src/workspace/logic/calendarBook.js';
import * as LK from '../src/workspace/logic/links.js';
import * as UF from '../src/workspace/logic/userFields.js';

let n = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m + ` [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };
const section = (s) => console.log(s);
/** a document from [codes] and row arrays; every field TEXT unless the value is a number */
const doc = (codes, rows, key) => {
  let d = DS.newDoc('SRC');
  codes.forEach((c, i) => { d = DS.addField(d, c, c, rows.some(r => typeof r[i] === 'number') ? 'NUM' : 'TEXT'); });
  d = { ...d, rows: rows.map(r => Object.fromEntries(codes.map((c, i) => [c, r[i]]))) };
  return key ? DS.setKey(d, key) : d;
};
const P0 = E.buildConstruction(), snap = JSON.stringify(P0);
const T = { E };

section('tables: every transfer target is described');
{
  eq(Object.keys(DT.TABLES).sort(), ['activities', 'assignments', 'calendars', 'calexc', 'costcomps', 'crewassign', 'enums', 'links', 'matcenters', 'materials', 'matsets', 'rescenters', 'resources', 'weeks', 'costcenters',
    'resperiods', 'costperiods', 'matperiods', 'prodperiods', 'production', 'overtime', 'skillassign', 'teams', 'phases', 'structures', 'structnodes', 'perfarchive', 'matgroups', 'resgroups', 'linchars', 'matactuals', 'pbs'].sort(), 'fifteen target tables + seventeen of the E3 books');
  eq(DT.TABLES.assignments.key, ['ACT', 'RES'], 'an assignment is linked by activity and resource (Spider: Index + activity code + resource code)');
  eq(DT.TABLES.links.key, ['PRED', 'SUCC', 'TYPE'], 'a link is linked by predecessor, successor and type');
  eq(DT.TABLES.resources.read(P0).map(r => r.CODE), ['LAB', 'EXC', 'PIL', 'CRP', 'STL', 'MEP'], 'resources read');
  eq(DT.TABLES.resources.read(P0)[0].CAP, 8, 'LAB cap 8');
}

section('resources: complete / existing only / create new, with counts and a per-row result');
{
  const src = doc(['CODE', 'NAME', 'CAP'], [['LAB', 'Labourers', 10], ['CRP', 'Carpenters', 4], ['SVY', 'Surveyors', 2]], 'CODE');
  const r = DT.transfer(P0, src, { table: 'resources' });
  eq(r.counts, { updated: 1, added: 1, unchanged: 1, skipped: 0, errors: 0 }, 'LAB changes, CRP is the same, SVY is new');
  eq(r.rows.map(x => x.action), ['update', 'unchanged', 'add'], 'per-row result');
  eq(r.rows[0].changes, [{ field: 'NAME', before: 'Laborers', after: 'Labourers' }, { field: 'CAP', before: 8, after: 10 }], 'LAB: name and cap, before and after');
  eq(r.project.resources.length, 7, 'seven resources after');
  eq(r.project.resources.find(x => x.id === 'LAB').cap, 10, 'LAB cap 10');
  eq(r.project.resources.find(x => x.id === 'SVY').name, 'Surveyors', 'SVY added');
  eq(JSON.stringify(P0), snap, 'the input project is not touched');
  const ex = DT.transfer(P0, src, { table: 'resources', method: 'existing' });
  eq(ex.counts, { updated: 1, added: 0, unchanged: 1, skipped: 1, errors: 0 }, 'existing rows only: SVY skipped');
  eq(ex.rows[2].reason, 'not_found', 'reason not_found');
  eq(ex.project.resources.length, 6, 'no new row');
  const cr = DT.transfer(P0, src, { table: 'resources', method: 'create' });
  eq(cr.counts, { updated: 0, added: 1, unchanged: 0, skipped: 2, errors: 0 }, 'create new rows only: LAB and CRP skipped');
  eq(cr.rows[0].reason, 'exists', 'reason exists');
  eq(cr.project.resources.find(x => x.id === 'LAB').cap, 8, 'LAB untouched');
}

section('scope: whole, filtered, selected rows; skipped rows');
{
  const src = doc(['CODE', 'CAP'], [['LAB', 10], ['EXC', 5], ['PIL', 3]], 'CODE');
  eq(DT.transfer(P0, src, { table: 'resources', scope: 'selected', selected: new Set([1]) }).counts.updated, 1, 'only row 2 (EXC)');
  eq(DT.transfer(P0, src, { table: 'resources', scope: 'selected', selected: new Set([1]) }).project.resources.map(x => x.cap), [8, 5, 1, 4, 3, 3], 'EXC 5, others as before');
  const f = DS.applyFilter(src, 'CAP', '>', 4);
  eq(DT.transfer(P0, f, { table: 'resources', scope: 'filtered' }).counts.updated, 2, 'filtered: LAB 10 and EXC 5');
  eq(DT.transfer(P0, f, { table: 'resources', scope: 'whole' }).counts.updated, 3, 'whole document: three');
  const sk = DT.transfer(P0, src, { table: 'resources', skip: new Set([0]) });
  eq([sk.counts.updated, sk.counts.skipped, sk.rows[0].reason], [2, 1, 'declined'], 'a row the user declined is skipped');
}

section('linking fields: other code in the document, several fields, transfer fields chosen');
{
  const src = doc(['RESCODE', 'WHO', 'HEADCOUNT'], [['LAB', 'Gang', 12]], 'RESCODE');
  const r = DT.transfer(P0, src, { table: 'resources', link: [{ from: 'RESCODE', to: 'CODE' }], fields: [{ from: 'HEADCOUNT', to: 'CAP' }] });
  eq([r.counts.updated, r.project.resources[0].cap, r.project.resources[0].name], [1, 12, 'Laborers'], 'only the chosen transfer field moves');
  const bad = DT.transfer(P0, src, { table: 'resources', link: [{ from: 'NOPE', to: 'CODE' }] });
  eq(bad.problem, 'link_field', 'a linking field that is not in the document is refused');
  const none = DT.transfer(P0, src, { table: 'resources', link: [] });
  eq(none.problem, 'no_link', 'no linking field and no default: refused');
  const empty = DT.transfer(P0, doc(['CODE', 'CAP'], [['', 5]], 'CODE'), { table: 'resources' });
  eq([empty.counts.skipped, empty.rows[0].reason], [1, 'no_link'], 'a row with an empty linking value is skipped');
}

section('a row the model refuses is an error row, the rest still goes through');
{
  const src = doc(['CODE', 'CAP'], [['LAB', 2.5], ['EXC', 3]], 'CODE');
  const r = DT.transfer(P0, src, { table: 'resources' });
  eq([r.counts.errors, r.counts.updated, r.rows[0].reason], [1, 1, 'invalid:fraction'], 'a day-grid project holds whole units');
  eq(r.project.resources.map(x => x.cap), [8, 3, 1, 4, 3, 3], 'EXC changed, LAB did not');
}

section('materials, cost components, centres');
{
  let r = DT.transfer(P0, doc(['CODE', 'NAME', 'UNIT', 'PRICE'], [['CEM', 'Cement', 't', 120]], 'CODE'), { table: 'materials' });
  eq([r.counts.added, MT.normalizeMaterials(r.project.ext.F59).materials.map(m => [m.code, m.unit, m.price])], [1, [['CEM', 't', 120]]], 'material added');
  const p1 = r.project;
  r = DT.transfer(p1, doc(['CODE', 'PRICE'], [['CEM', 130]], 'CODE'), { table: 'materials' });
  eq([r.counts.updated, r.rows[0].changes], [1, [{ field: 'PRICE', before: 120, after: 130 }]], 'price updated, before and after');
  eq(MT.normalizeMaterials(r.project.ext.F59).materials[0].price, 130, 'saved');
  eq(JSON.stringify(p1).includes('"price":120'), true, 'the earlier project keeps 120');
  r = DT.transfer(p1, doc(['CODE', 'NAME', 'BASIS', 'UNITCOST'], [['EQ', 'Equipment', 'hour', 55]], 'CODE'), { table: 'costcomps' });
  eq(r.counts.added, 1, 'cost component added'); eq(r.project.ext.F32.components.find(c => c.code === 'EQ').unitCost, 55, 'unit cost 55');
  r = DT.transfer(p1, doc(['CODE', 'NAME', 'MEMBERS'], [['CC1', 'Concrete', 'CEM']], 'CODE'), { table: 'matcenters' });
  eq(r.counts.added, 1, 'material centre added'); eq(MT.normalizeMaterials(r.project.ext.F59).centres[0].members.length, 1, 'with the participant');
  r = DT.transfer(p1, doc(['CODE', 'NAME', 'MEMBERS'], [['KIT', 'Kit', 'CEM']], 'CODE'), { table: 'matsets' });
  eq(r.counts.added, 1, 'material set added');
  r = DT.transfer(P0, doc(['CODE', 'NAME', 'LIMIT', 'MEMBERS'], [['CREWS', 'All crews', 6, 'LAB, CRP, GHOST']], 'CODE'), { table: 'rescenters' });
  eq(r.counts.added, 1, 'resource centre added'); eq(r.project.ext.F17.centres[0].members, ['LAB', 'CRP'], 'unknown participant GHOST dropped, limit kept'); eq(r.project.ext.F17.centres[0].limit, 6, 'limit 6');
  r = DT.transfer(P0, doc(['CODE', 'NAME', 'MEMBERS'], [['CC', 'Direct', 'resource:LAB; component:FX']], 'CODE'), { table: 'costcenters' });
  eq(r.counts.added, 1, 'cost centre added'); eq(r.project.ext.F58.centres[0].members.map(m => m.type + ':' + m.id), ['resource:LAB', 'component:FX'], 'participants typed');
}

section('assignments, crew assignments, links');
{
  eq(RM.readAssignments(P0).rows.find(x => x.key === 'A3|r|LAB').number, 4, 'A3 has LAB 4');
  const src = doc(['ACT', 'RES', 'NUMBER'], [['A3', 'LAB', 6], ['A2', 'PIL', 1], ['ZZ', 'LAB', 1]]);
  const r = DT.transfer(P0, src, { table: 'assignments' }); // link defaults to the table key
  eq([r.counts.updated, r.counts.added, r.counts.errors], [1, 1, 1], 'update A3, add A2/PIL, ZZ is not an activity');
  eq(r.rows.map(x => x.action), ['update', 'add', 'error'], 'result per row');
  const rows = RM.readAssignments(r.project).rows;
  eq([rows.find(x => x.key === 'A3|r|LAB').number, rows.find(x => x.key === 'A2|r|PIL').number], [6, 1], 'saved in the model the Assignments window reads');
  const L = LK.linkList(P0).find(l => l.pred === 'A2' && l.succ === 'A3');
  ok(L, 'A2 -> A3 exists'); eq(L.type, 'FS', 'FS');
  const lr = DT.transfer(P0, doc(['PRED', 'SUCC', 'TYPE', 'LAG'], [['A2', 'A3', 'FS', 2], ['A1', 'A3', 'SS', 0], ['A3', 'A2', 'FS', 0]]), { table: 'links' });
  eq([lr.counts.updated, lr.counts.added, lr.counts.errors], [1, 1, 1], 'lag updated, SS link added, the reverse link is a cycle');
  eq(LK.linkList(lr.project).find(l => l.pred === 'A2' && l.succ === 'A3').lag, 2, 'lag 2');
  ok(/cycle|loop/i.test(lr.rows[2].error || ''), 'the cycle error says so: ' + lr.rows[2].error);
}

section('calendars, exceptions, weeks');
{
  const week = CB.readBook(P0).calendars[0].weekCode;
  let r = DT.transfer(P0, doc(['CODE', 'NAME', 'WEEK'], [['SIX', 'Six day', week]], 'CODE'), { table: 'calendars', E });
  eq(r.counts.added, 1, 'calendar added'); ok(r.project.calendars.SIX, 'in the day grid'); ok(CB.readBook(r.project).calendars.some(c => c.code === 'SIX'), 'in the book');
  const p1 = r.project;
  r = DT.transfer(p1, doc(['CAL', 'CODE', 'NAME', 'FROM', 'TO', 'WEEK'], [['SIX', 'EX1', 'Shutdown', '2024-08-05', '2024-08-09', '0']], 'CODE'), { table: 'calexc', E });
  eq(r.counts.added, 1, 'exception added'); eq(CB.readBook(r.project).calendars.find(c => c.code === 'SIX').exceptions.map(e => [e.code, e.from, e.to, e.weekCode]), [['EX1', '2024-08-05', '2024-08-09', '0']], 'dates kept');
  r = DT.transfer(P0, doc(['CODE', 'NAME', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'], [['WK6', 'Short Friday', '08:00-17:00', '08:00-17:00', '08:00-17:00', '08:00-17:00', '08:00-12:00', '', '']], 'CODE'), { table: 'weeks', E });
  eq(r.counts.added, 1, 'week added'); eq(CB.weekHours(CB.readBook(r.project).weeks.find(w => w.code === 'WK6')), [9, 9, 9, 9, 4, 0, 0], 'hours per weekday 9 9 9 9 4 0 0');
  const bad = DT.transfer(P0, doc(['CODE', 'NAME', 'MON'], [['WK7', 'Bad', '25:00-26:00']], 'CODE'), { table: 'weeks', E });
  eq(bad.counts.errors, 1, 'unreadable intervals are an error row');
}

section('enumerable fields: complete value synchronisation vs add new values');
{
  const mk = (v) => doc(['CODE', 'VALUES'], [['SHAPE', v]], 'CODE');
  let r = DT.transfer(P0, mk('A;B'), { table: 'enums' });
  eq(r.counts.added, 1, 'user field created'); eq(UF.extOf(r.project).fields.find(f => f.code === 'SHAPE').options.map(o => o.value), ['A', 'B'], 'values A B'); eq(UF.extOf(r.project).fields.find(f => f.code === 'SHAPE').type, 'enum', 'enumerable');
  const p1 = r.project;
  r = DT.transfer(p1, mk('B;C'), { table: 'enums', method: 'add' });
  eq(UF.extOf(r.project).fields.find(f => f.code === 'SHAPE').options.map(o => o.value), ['A', 'B', 'C'], 'add new values keeps A B and adds C');
  r = DT.transfer(p1, mk('X'), { table: 'enums', method: 'complete' });
  eq(UF.extOf(r.project).fields.find(f => f.code === 'SHAPE').options.map(o => o.value), ['X'], 'complete synchronisation replaces the list');
}

section('activities (the old applyPreview targets) through the same engine');
{
  const r = DT.transfer(P0, doc(['ID', 'NAME', 'DUR'], [['A2', 'Mobilise', 7]], 'ID'), { table: 'activities' });
  eq(r.rows[0].changes, [{ field: 'NAME', before: 'Mobilise & site setup', after: 'Mobilise' }, { field: 'DUR', before: 5, after: 7 }], 'activity name and duration');
  eq(r.project.activities.find(a => a.id === 'A2').dur, 7, 'dur 7');
  const a = DT.transfer(P0, doc(['ID', 'NAME', 'DUR', 'WBS'], [['N9', 'New work', 3, 'Set-up & enabling']], 'ID'), { table: 'activities' });
  eq([a.counts.added, a.project.activities.length, a.project.activities.at(-1).cal], [1, P0.activities.length + 1, 'wd5'], 'a new activity gets the default calendar');
}

section('typed reference books: kinds, columns, create from the project, validate, round trip');
{
  for (const k of ['resources', 'materials', 'costcenters', 'rescenters', 'matcenters', 'matsets', 'assignments', 'links', 'calendars', 'calexc', 'weeks', 'enums', 'costcomps'])
    ok(NB.KINDS.includes(k), 'kind ' + k);
  const b = NB.bookFromProject(P0, 'resources', { code: 'RES-1' });
  eq([b.kind, b.rows.length, b.rows[0].key, b.rows[0].cells.CAP], ['resources', 6, 'LAB', 8], 'a book from the project table');
  eq(NB.validateBook(b), [], 'passes the gate');
  eq(NB.bookColumns('resources').map(c => c.code), ['CODE', 'NAME', 'CAP', 'RATE', 'TYPE', 'CALENDAR'], 'columns of the kind');
  const dup = { ...b, rows: [...b.rows, { ...b.rows[0] }] };
  eq(NB.validateBook(dup).map(x => x.code), ['row_dup'], 'duplicate key refused');
  const back = NB.parseBooks(NB.booksToJson([b]));
  eq([back.problems, back.books[0].rows[2].cells], [[], b.rows[2].cells], 'JSON round trip keeps the cells');
  // add / edit / delete rows
  let e = NB.setCell(b, 'LAB', 'CAP', 12); eq(e.rows[0].cells.CAP, 12, 'edit a cell');
  e = NB.addRow(e, { CODE: 'SVY', NAME: 'Surveyors', CAP: 2 }); eq(e.rows.length, 7, 'add a row'); eq(e.rows[6].key, 'SVY', 'key from the key column');
  e = NB.removeRow(e, 'EXC'); eq(e.rows.length, 6, 'delete a row');
  // a book is a valid source for Data Transfer, link and fields are the defaults of the kind
  const r = DT.transfer(P0, NB.bookToDoc(e), { table: 'resources' });
  eq([r.counts.updated, r.counts.added, r.project.resources.find(x => x.id === 'LAB').cap], [1, 1, 12], 'book -> project: LAB 12, SVY new');
  eq(DT.transfer(P0, NB.bookToDoc(NB.bookFromProject(P0, 'resources')), { table: 'resources' }).counts, { updated: 0, added: 0, unchanged: 6, skipped: 0, errors: 0 }, 'a book made from the table changes nothing');
  eq(DT.defaultTable(e), 'resources', 'the target table of a typed book');
  // norm books reach documents too
  const nd = NB.bookToDoc(NB.standardBooks(P0).find(x => x.kind === 'productivity'));
  eq(nd.fields.map(f => f.code), ['KEY', 'VALUE', 'UNIT', 'NOTE'], 'a norm book is a KEY / VALUE / UNIT / NOTE document');
  for (const kind of ['materials', 'assignments', 'links', 'calendars', 'weeks', 'costcomps', 'rescenters'])
    ok(NB.bookFromProject(P0, kind).kind === kind, 'create from project: ' + kind);
  ok(NB.standardBooks(P0).some(x => x.kind === 'resources'), 'the standard set has a resources book');
}

section('script, filter and formula books are applied (REF-001 remainder)');
{
  const book = (kind, rows) => NB.newBook({ code: 'T-' + kind, kind, rows });
  let r = NB.applyTextBook(P0, book('script', [{ key: 'MONTHLY CLOSE', value: 'PROJCALC; PROJSAVE' }]));
  eq([r.rows[0].action, r.project.ext.F71.scripts.map(s => [s.name, s.text, s.scope])], ['add', [['MONTHLY CLOSE', 'PROJCALC; PROJSAVE', 'project']]], 'script lands in the project script library');
  r = NB.applyTextBook(r.project, book('script', [{ key: 'MONTHLY CLOSE', value: 'PROJCALC' }]));
  eq([r.rows[0].action, r.project.ext.F71.scripts.length, r.project.ext.F71.scripts[0].text], ['update', 1, 'PROJCALC'], 'same name: updated, not duplicated');
  r = NB.applyTextBook(P0, book('filter', [{ key: 'LONG', value: 'dur > 5 and name contains Mobil' }, { key: 'BAD', value: 'gibberish' }]));
  eq(r.rows.map(x => x.action), ['add', 'error'], 'a readable filter is saved, gibberish is reported');
  eq(r.project.ext.F24.saved[0].def.conds.map(c => [c.field, c.op, c.value, c.join || '']), [['dur', '>', '5', ''], ['name', 'contains', 'Mobil', 'AND']], 'conditions parsed');
  r = NB.applyTextBook(P0, book('formula', [{ key: 'COST PER DAY', value: 'Cost / Duration' }]));
  const f = UF.extOf(r.project).fields.find(x => x.name === 'COST PER DAY');
  eq([r.rows[0].action, f.byFormula, f.formula], ['add', true, 'Cost / Duration'], 'formula becomes a user field');
  eq(NB.applyTextBook(P0, NB.newBook({ code: 'X', kind: 'crew', rows: [] })).problems[0].code, 'not_applicable', 'other kinds are refused');
}

console.log('data-transfer: ' + n + ' checks passed');
