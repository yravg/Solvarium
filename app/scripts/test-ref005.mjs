// REF-005 remainder: a book per scenario kept with the project (productivity + unit-cost book per row), and the linked Pes / Exp / Opt projects of the proj header
// resolved against the projects store. Hand-computed on the P2 sample of test-p2-scenarios (N1 1280 m3 at 40 m3/h with 2 EXC; ML 9 wd, 900). Run from app/: node scripts/test-ref005.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { variantProject, threeVersions, scenOf, setDur } from '../src/workspace/logic/riskScenarios.js';
import { generateFromBooks, booksOf, withBooks, resolveBooks, linkedScenarios, BOOK_DEFAULTS } from '../src/workspace/logic/riskVersions.js';
import * as NB from '../src/workspace/logic/normBooks.js';
import * as RM from '../src/workspace/logic/resModel.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
function base() {
  const E0 = E.buildConstruction(), act = (id, dur, preds, req) => ({ id, name: id, dur, preds, req, cal: 'wd5' });
  let p = { ...E0, name: 'P2 sample', resources: [{ id: 'EXC', name: 'Excavator', cap: 5, rate: 100 }, { id: 'LAB', name: 'Labour', cap: 5, rate: 50 }], dayCost: 0,
    activities: [act('N1', 2, [], { EXC: 2 }), act('N2', 4, [{ id: 'N1', type: 'FS', lag: 0 }], { LAB: 1 }), act('N3', 3, [{ id: 'N2', type: 'FS', lag: 0 }], { EXC: 1 })], ext: undefined };
  p = RM.setAssignment(p, 'N1|r|EXC', { typeKey: 'ZEM_EX', unit: 'm3', prod: 40 }).project;
  return RM.setVolume(p, 'N1', 1280, 'm3').project;
}
const prodBook = (code, v) => NB.newBook({ code, kind: 'productivity', rows: [{ key: 'ZEM_EX', value: v, unit: 'm3/h' }] });
const costBook = (code, rows) => NB.newBook({ code, kind: 'unitcost', rows: rows.map(([key, value]) => ({ key, value, unit: 'per day' })) });
const durs = (p) => p.activities.map(a => a.dur);

// a scenario row with two books: the productivity book (80 m3/h: 1280 / (80 x 2) = 8 h = 1 d) and the unit-cost book (EXC 80, LAB 40), in either order
// opt: N1 1 d, N2 4, N3 3 = 8 wd; cost N1 1 x (2 x 80) = 160, N2 4 x 40 = 160, N3 3 x 80 = 240 = 560
const p = base(), pb = prodBook('OPT-P', 80), cb = costBook('OPT-C', [['EXC', 80], ['LAB', 40]]);
for (const books of [[pb, cb], [cb, pb]]) {
  const g = generateFromBooks(p, { opt: { books } }), t3 = threeVersions(g.project);
  eq(g.problems, [], 'both books pass the gate');
  eq(durs(variantProject(g.project, 'opt')), [1, 4, 3], 'productivity book drives N1');
  eq([t3.opt.wd, t3.opt.cost, t3.exp.wd, t3.exp.cost], [8, 560, 9, 900], 'opt 8 wd 560; ML untouched');
  eq(g.rates.opt, ['EXC', 'LAB'], 'the cost book moved both rates');
}
// the single `book` key still works and equals a one-item list
eq(generateFromBooks(p, { opt: { book: pb } }).project, generateFromBooks(p, { opt: { books: [pb] } }).project, 'book == books: [book]');
// ML row with both: productivity book sets N1 to 1 d on the open version (mlChanged N1), cost book its rates
const ml = generateFromBooks(p, { exp: { books: [pb, cb] } });
eq([durs(ml.project), ml.mlChanged, ml.rates.exp], [[1, 4, 3], ['N1'], ['EXC', 'LAB']], 'two books on the most likely row');
// a bad book in the list: reported once, that scenario is not generated
const bad = generateFromBooks(p, { pes: { books: [pb, NB.newBook({ code: 'CAL', kind: 'calendar', rows: [{ key: 'wd5', value: 8, unit: 'h/day' }] })] } });
eq(bad.problems.map(x => [x.which, x.code]), [['pes', 'not_applicable']], 'second book refused');
eq(bad.changed.pes, [], 'nothing generated for pes');

// the rows are kept with the project (ext.F60.books) and survive later scenario edits
eq(booksOf(p), BOOK_DEFAULTS, 'defaults without saved rows');
const rows = { ...BOOK_DEFAULTS, opt: { ...BOOK_DEFAULTS.opt, book: pb.id, costBook: cb.id, mult: 0.5 } };
const kept = withBooks(p, rows);
eq(booksOf(kept).opt, rows.opt, 'saved row read back');
eq(booksOf(kept).exp, BOOK_DEFAULTS.exp, 'other rows keep their defaults');
eq(booksOf(setDur(kept, 'opt', 'N2', 1)).opt.costBook, cb.id, 'a later duration edit keeps the saved books (scenOf carries them)');
eq(p.ext.F60, undefined, 'the input project is not mutated');
// resolve ids against the F48 library; a deleted book is named, the scenario runs without it
const r1 = resolveBooks(rows, [pb, cb]);
eq([r1.rows.opt.books.map(b => b.code), r1.missing], [['OPT-P', 'OPT-C'], []], 'both found');
const r2 = resolveBooks(rows, [cb]);
eq([r2.rows.opt.books.map(b => b.code), r2.missing], [['OPT-C'], [{ which: 'opt', id: pb.id }]], 'a deleted book is reported');
eq(durs(variantProject(generateFromBooks(p, { opt: { ...r1.rows.opt, mult: 1 } }).project, 'opt')), [1, 4, 3], 'resolved rows feed the generator');

// linked scenario projects: Code = stored project code, Ver = cutoff.ver, blank Ver = latest data date (ASSUMED), Path ignored
const store = [
  { id: 1, code: 'RD_opt', cutoffs: [{ id: 10, ver: 1, cutoff_date: '2024-01-01', label: 'v1' }, { id: 11, ver: 2, cutoff_date: '2024-03-01', label: 'v2' }] },
  { id: 2, code: 'RD_exp', cutoffs: [{ id: 20, ver: 1, cutoff_date: '2024-01-01', label: 'v1' }] },
  { id: 3, code: 'RD_pes', archived_at: '2024-05-01', cutoffs: [{ id: 30, ver: 1, cutoff_date: '2024-01-01', label: 'v1' }] },
];
const refs = { OptCode: 'RD_opt', OptVer: '2', OptPath: 'C:\P', ExpCode: 'RD_exp', ExpVer: '', PesCode: 'RD_pes', PesVer: '1' };
const L = linkedScenarios({ spiderRefs: refs }, store);
eq(L.map(x => [x.which, x.status, x.cutoffId || null]), [['opt', 'found', 11], ['exp', 'found', 20], ['pes', 'missing', null]], 'opt v2, exp latest, pes archived = missing');
eq(L[0], { which: 'opt', code: 'RD_opt', ver: '2', path: 'C:\P', status: 'found', projectId: 1, cutoffId: 11, label: 'v2' }, 'a found link carries the ids to open it');
eq(linkedScenarios({ spiderRefs: { OptCode: 'RD_opt', OptVer: '9' } }, store)[0].status, 'missing_ver', 'unknown version number');
eq(linkedScenarios({ spiderRefs: { OptCode: 'RD_opt' } }, store)[0].cutoffId, 11, 'blank version = latest data date');
eq(linkedScenarios({}, store).map(x => x.status), ['none', 'none', 'none'], 'no references');
eq(linkedScenarios({ spiderRefs: refs }, null).map(x => x.status), ['missing', 'missing', 'missing'], 'empty store never throws');
// review fixes: a version that is not a number matches nothing (it used to fall back to the latest); a refused second book leaves the open version untouched
eq(linkedScenarios({ spiderRefs: { OptCode: 'RD_opt', OptVer: 'v2' } }, store)[0].status, 'missing_ver', 'a non-numeric version is not the latest');
const calBook = NB.newBook({ code: 'CAL', kind: 'calendar', rows: [{ key: 'wd5', value: 8, unit: 'h/day' }] }), mlBad = generateFromBooks(p, { exp: { books: [pb, calBook] } });
eq([mlBad.problems.map(x => x.which), durs(mlBad.project), mlBad.mlChanged], [['exp'], durs(p), []], 'ML row: book 2 refused, book 1 is not half applied');
console.log('test-ref005: ' + n + ' checks passed');
