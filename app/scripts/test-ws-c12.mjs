// Cluster c12 (settings and appearance): the pure logic behind F40 (workplace settings and colours), F48 (fragnets, reference books, norm application),
// F50 (language, locale, date order) and F56 (themes, accessibility, contrast). Hand-computed expectations; schedule numbers are cross-checked against engine.js.
//
// Usage: npm run test:ws-c12
import * as E from '../src/engine/engine.js';
import '../src/i18n/ws/register.js';
import * as FG from '../src/workspace/logic/fragnets.js';
import * as NB from '../src/workspace/logic/normBooks.js';
import * as RM from '../src/workspace/logic/resModel.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, m + (Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b} +/- ${tol}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

const base = E.buildConstruction();
const mk = (activities, extra = {}) => ({ ...base, activities, ...extra });
const A = (id, dur, preds = [], more = {}) => ({ id, name: id + ' name', dur, preds: preds.map(p => (typeof p === 'string' ? { id: p, type: 'FS', lag: 0 } : p)), req: {}, cal: 'wd5', ...more });

// ---------------------------------------------------------------- F48 fragnets
// host H1(2) -> H2(3) -> H3(1); fragnet "Slab": F1(2, 100 m2, cost 1000) -> F2(4, 100 m2, FIXED), F1 -> F3(3, 100 m2), F2+F3 -> F4 milestone, F1 also had an outside link X9
const host = mk([A('H1', 2), A('H2', 3, ['H1']), A('H3', 1, ['H2'])]);
const slabSrc = mk([
  A('X9', 1, [], { wbs: 'Other' }),
  A('F1', 2, ['X9'], { wbs: 'Slab', vol: { plan: 100, done: 40, unit: 'm2' }, fixedCost: 1000, status: 'Active', actStart: 3 }),
  A('F2', 4, ['F1'], { wbs: 'Slab', vol: { plan: 100, done: 0, unit: 'm2' } }),
  A('F3', 3, ['F1'], { wbs: 'Slab', vol: { plan: 100, done: 0, unit: 'm2' } }),
  A('F4', 0, ['F2', 'F3'], { wbs: 'Slab' }),
]);

await t('F48 make a fragnet: phase -> library item, outside link dropped, progress stripped', () => {
  const r = FG.makeFragnet(slabSrc, 'Slab', { name: 'Slab C', at: '2024-07-15' });
  eq([r.fragnet.id, r.fragnet.version, r.fragnet.count, r.fragnet.dropped, r.dropped], ['slab-c', 1, 4, 1, [{ from: 'X9', to: 'F1' }]], 'id, version 1, 4 items, 1 external link dropped');
  const f1 = r.fragnet.items.find(a => a.id === 'F1');
  eq([f1.status, f1.actStart, f1.vol.done, f1.vol.plan, f1.preds], [undefined, undefined, 0, 100, []], 'progress stripped, planned volume kept, outside predecessor gone');
  ok(FG.makeFragnet(slabSrc, 'Nope').error && /no activity/.test(FG.makeFragnet(slabSrc, 'Nope').error), 'unknown phase is an error');
});

const FRAG = FG.makeFragnet(slabSrc, 'Slab', { name: 'Slab C' }).fragnet;
const FRAG2 = FG.setScale(FRAG, 'F2', false);

await t('F48 insert x3 (hand computed): scalable x3, fixed item stays, ties, ids, engine CPM', () => {
  const o = { mult: 3, prefix: 'C_', phase: 'Slab C', scale: { F2: false }, after: [{ id: 'H2', type: 'FS', lag: 1 }], before: [{ id: 'H3', type: 'FS', lag: 0 }] };
  const r = FG.planInsert(host, FRAG, o);
  eq(r.errors, [], 'no errors');
  const byId = new Map(r.project.activities.map(a => [a.id, a]));
  eq(['C_F1', 'C_F2', 'C_F3', 'C_F4'].map(i => byId.get(i).dur), [6, 4, 9, 0], 'durations 2x3=6, 4 fixed, 3x3=9, milestone 0');
  eq(['C_F1', 'C_F2', 'C_F3'].map(i => byId.get(i).vol.plan), [300, 100, 300], 'volumes 300 / 100 / 300 m2');
  eq(byId.get('C_F1').fixedCost, 3000, 'fixed cost 1000 x 3');
  eq(byId.get('C_F1').preds, [{ id: 'H2', type: 'FS', lag: 1 }], 'start item tied after H2 FS+1');
  eq(byId.get('C_F4').preds.map(p => p.id).sort(), ['C_F2', 'C_F3'], 'inner links remapped');
  ok(byId.get('H3').preds.some(p => p.id === 'C_F4' && p.type === 'FS'), 'H3 follows the end item C_F4');
  eq([byId.get('C_F1').wbs, byId.get('C_F3').wbs], ['Slab C', 'Slab C'], 'WBS = the phase name');
  // H1 0-2, H2 2-5, C_F1 starts 5+1=6 ends 12, C_F2 12-16, C_F3 12-21, C_F4 21, H3 21-22 -> 22 working days
  const c = E.solveCPM(r.project);
  eq([c.ok, c.makespanWd], [true, 22], 'engine CPM makespan 22 working days (hand computed)');
  eq(r.rows.map(x => [x.to, x.dur[0], x.dur[1]]), [['C_F1', 2, 6], ['C_F2', 4, 4], ['C_F3', 3, 9], ['C_F4', 0, 0]], 'preview rows = result');
  eq(host.activities.length, 3, 'the host is not mutated');
});

await t('F48 insert: half up rounding, multiplier 0.5, library flag, no multiplier = x1', () => {
  const f = { ...FRAG, items: FRAG.items.map(a => (a.id === 'F3' ? { ...a, dur: 5 } : a)) };
  const r = FG.planInsert(host, f, { mult: 0.5, prefix: 'h' });
  eq(r.project.activities.filter(a => a.id.startsWith('h')).map(a => a.dur), [1, 2, 3, 0], '2x0.5=1, 4x0.5=2, 5x0.5=2.5 -> 3 (half up), milestone 0');
  const keep = FG.planInsert(host, FRAG2, { prefix: 'k' });
  eq(keep.project.activities.filter(a => a.id.startsWith('k')).map(a => a.dur), [2, 4, 3, 0], 'blank multiplier = x1');
  const lib = FG.planInsert(host, FRAG2, { mult: 2, prefix: 'm' });
  eq(lib.project.activities.filter(a => a.id.startsWith('m')).map(a => a.dur), [4, 4, 6, 0], 'item flagged fixed in the library stays at 4 d');
});

await t('F48 code rules: prefix, suffix, from -> replace', () => {
  eq(FG.remapId('F1', { prefix: 'C_', suffix: '_x' }), 'C_F1_x', 'prefix + suffix');
  eq(FG.remapId('FRA-001', { from: 'FRA', repl: 'SLB' }), 'SLB-001', 'CFROM -> CREPL');
  eq(FG.remapId('F1', { from: 'F', repl: '', prefix: 'N' }), 'N1', 'replace with nothing');
  const r = FG.planInsert(host, FRAG, { prefix: 'C', from: 'F', repl: 'S' });
  eq(r.ids, ['CS1', 'CS2', 'CS3', 'CS4'], 'replace then prefix');
});

await t('F48 validation: multiplier, clashes, duplicate codes, tie-ins, cycle', () => {
  const code = (o, f = FRAG) => FG.planInsert(host, f, o).errors.map(e => e.code);
  eq(code({ mult: 0 }), ['mult'], 'multiplier 0 refused');
  eq(code({ mult: -2 }), ['mult'], 'negative multiplier refused');
  eq(code({ mult: 'abc' }), ['mult'], 'text multiplier refused');
  eq(code({ mult: FG.MAX_MULT + 1 }), ['mult'], 'multiplier above the limit refused');
  eq(code({ prefix: '' }, { ...FRAG, items: [A('H1', 1)] }), ['clash'], 'a code already in the host is refused');
  eq(code({ prefix: 'Q', from: 'x', repl: '' }, { ...FRAG, items: [A('F1', 1), A('F1x', 1)] }), ['dup_id'], 'two items mapping to one code are refused');
  eq(code({ prefix: 'C', after: [{ id: 'NOPE' }] }), ['tie_unknown'], 'tie to an unknown host activity refused');
  eq(code({ prefix: 'C', after: [{ id: 'H1', type: 'XX' }] }), ['tie_type'], 'unknown link type refused');
  eq(code({ prefix: 'C', after: [{ id: 'H1', lag: 1.5 }] }), ['tie_lag'], 'fractional lag refused');
  eq(code({ prefix: 'C', after: [{ id: 'H3' }], before: [{ id: 'H1' }] }), ['cycle'], 'host H3 -> fragnet -> host H1 closes a loop: refused');
  eq(code({ prefix: 'bad id' }), ['bad_id', 'bad_id', 'bad_id', 'bad_id'], 'codes with a space are refused');
  const res = FG.planInsert(host, FRAG, { prefix: 'C', after: [{ id: 'H1' }], before: [{ id: 'H3' }] });
  eq([res.errors.length, !!res.project], [0, true], 'a valid tie-in passes');
});

await t('F48 library: one entry per name, version bumps, remove', () => {
  let lib = FG.saveToLibrary([], FRAG);
  eq([lib.length, lib[0].version], [1, 1], 'first save = v1');
  lib = FG.saveToLibrary(lib, { ...FRAG, count: 9 });
  eq([lib.length, lib[0].version, lib[0].count], [1, 2, 9], 'same name replaces and bumps to v2');
  lib = FG.saveToLibrary(lib, { ...FRAG, id: 'other', name: 'Other' });
  eq(FG.removeFromLibrary(lib, 'slab-c').map(f => f.id), ['other'], 'remove by id');
});

await t('F48 library file: JSON round trip, refusals are reported not thrown', () => {
  const lib = FG.saveToLibrary([], FRAG), r = FG.parseLibrary(FG.libraryToJson(lib));
  eq([r.problems.length, r.fragnets.length, r.fragnets[0].id, r.fragnets[0].count, r.fragnets[0].items.length], [0, 1, FRAG.id, FRAG.count, FRAG.items.length], 'round trip keeps the fragnet');
  eq(FG.parseLibrary('{nope').problems[0].code, 'json', 'bad JSON');
  eq(FG.parseLibrary('{"a":1}').problems[0].code, 'not_library', 'not a library');
  eq(FG.parseLibrary({ fragnets: [{ name: 'X', items: [{ id: 'A', dur: -1, preds: [] }] }] }).problems[0].code, 'frag_items', 'negative duration refused');
  eq(FG.parseLibrary({ fragnets: [{ name: ' ', items: [] }] }).problems[0].code, 'frag_name', 'nameless fragnet refused');
});

await t('F48 Riverside: take the groundworks phase out and insert it x2 as slab C, CPM stays solvable', () => {
  const p = base, ph = 'Groundworks & foundations';
  const f = FG.makeFragnet(p, ph, { name: 'Ground slab' }).fragnet;
  const o = { mult: 2, prefix: 'C', phase: 'Slab C', after: [{ id: 'A7' }] };
  const r = FG.planInsert(p, f, o);
  eq(r.errors, [], 'no errors on the Riverside demo');
  eq(r.project.activities.length, p.activities.length + f.count, 'item count added');
  const a12 = f.items.find(a => a.id === 'A12'), c12 = r.project.activities.find(a => a.id === 'CA12');
  eq(c12.dur, a12.dur * 2, 'Ground slab A: 6 d -> 12 d');
  const c = E.solveCPM(r.project);
  ok(c.ok && c.makespanWd >= E.solveCPM(p).makespanWd, 'CPM solves and the project is not shorter');
});

// ---------------------------------------------------------------- F48 reference books and norms
await t('F48 books: gate, standard books, JSON and XLSX round trip', () => {
  const std = NB.standardBooks(base);
  eq(std.map(b => b.kind), NB.KINDS, 'one standard book per kind, in order');
  eq(std.every(b => NB.validateBook(b).length === 0), true, 'every standard book passes the gate');
  const bad = NB.newBook({ code: 'X', kind: 'productivity', rows: [{ key: 'ZEM_EX', value: 1 }, { key: 'zem_ex', value: 2 }, { key: 'BAD', value: 3 }, { key: 'AA_BB', value: -1 }] });
  eq(NB.validateBook(bad).map(p => p.code).sort(), ['row_dup', 'row_key_form', 'row_value'], 'duplicate key, bad key form, non-positive value');
  eq(NB.validateBook({ code: '', kind: 'x', rows: [] }).map(p => p.code), ['no_code', 'kind'], 'no code, unknown kind');
  const j = NB.parseBooks(NB.booksToJson(std));
  eq([j.problems.length, j.books.length, j.books[0].rows[0]], [0, 6, std[0].rows[0]], 'JSON round trip keeps every book');
  eq(NB.parseBooks('{nope').problems[0].code, 'json', 'bad JSON is reported, not thrown');
  const bytes = writeXlsx(NB.booksToSheets(std)), x = NB.readBooksXlsx(bytes);
  eq([x.problems.length, x.books.length, x.books[0].code, x.books[0].kind, x.books[0].rows], [0, 6, 'STD-PROD', 'productivity', std[0].rows], 'XLSX round trip keeps books, kinds and rows');
  eq(NB.readBooksXlsx(new Uint8Array([1, 2, 3])).problems[0].code, 'not_xlsx', 'a file that is not xlsx is reported');
});

await t('F48 norms: matching, unit check, duration recalculated, unmatched list (hand computed)', () => {
  const hpd = RM.hoursPerDay(base, 'wd5');
  eq(hpd, 8, 'calendar wd5 has 8 working hours a day');
  // N1: 960 m3, EXC x2, key ZEM_EX = 32 m3/h  -> rate 2 x 32 = 64 m3/h -> 15 h -> round(15/8 = 1.875) = 2 d
  // N2: 400 m3, LAB x4 key CON_LB 1.5 + CRP x2 with no key -> duration not recalculated (no_prod); N3: key ZZZ_XX no norm; N4: unit m2 vs norm m3/h
  let p = mk([A('N1', 5, [], { req: { EXC: 2 } }), A('N2', 5, [], { req: { LAB: 4, CRP: 2 } }), A('N3', 3, [], { req: { PIL: 1 } }), A('N4', 4, [], { req: { EXC: 1 } })]);
  const set = (key, patch) => { const r = RM.setAssignment(p, key, patch); if (r.error) throw new Error(key + ' ' + r.error); p = r.project; };
  set('N1|r|EXC', { typeKey: 'ZEM_EX', unit: 'm3' }); p = RM.setVolume(p, 'N1', 960, 'm3').project;
  set('N2|r|LAB', { typeKey: 'CON_LB', unit: 'm3' }); p = RM.setVolume(p, 'N2', 400, 'm3').project;
  set('N3|r|PIL', { typeKey: 'ZZZ_XX' });
  set('N4|r|EXC', { typeKey: 'ZEM_EX', unit: 'm2' });
  const book = NB.newBook({ code: 'STD-PROD', kind: 'productivity', rows: [{ key: 'ZEM_EX', value: 32, unit: 'm3/h' }, { key: 'CON_LB', value: 1.5, unit: 'm3/h' }] });
  const r = NB.applyNorms(p, book);
  eq(r.problems, [], 'book passes the gate');
  eq(r.rows.map(x => [x.act, x.res, x.before, x.after]), [['N1', 'EXC', null, 32], ['N2', 'LAB', null, 1.5]], 'two assignments get a productivity');
  eq(r.unmatched.map(u => u.act + ':' + u.res + ':' + u.reason).sort(), ['N2:CRP:no_key', 'N3:PIL:no_norm', 'N4:EXC:unit'], 'unmatched list with the reason');
  eq(r.durations.find(d => d.act === 'N1'), { act: 'N1', before: 5, after: 2, hours: 15 }, 'N1: 960 / (32 x 2) = 15 h = 2 d');
  eq(r.durations.find(d => d.act === 'N2').skipped, 'no_prod', 'N2 keeps its duration: the carpenters have no productivity');
  eq(r.project.activities.find(a => a.id === 'N1').dur, 2, 'project N1 = 2 d');
  eq(r.project.activities.find(a => a.id === 'N2').dur, 5, 'project N2 = 5 d');
  eq(RM.readAssignments(r.project).rows.find(x => x.key === 'N1|r|EXC').prod, 32, 'the productivity is stored on the assignment (F11)');
  eq(p.activities.find(a => a.id === 'N1').dur, 5, 'the input project is not mutated');
  const again = NB.applyNorms(r.project, book);
  eq(again.rows.every(x => !x.changed), true, 'applying twice changes nothing');
  eq(NB.applyNorms(p, { ...book, rows: [] }).rows.length, 0, 'a book without rows matches nothing');
  eq(NB.applyNorms(p, { ...book, kind: 'crew' }).problems[0].code, 'not_applicable', 'only productivity books apply');
  eq(NB.applyNorms(p, { ...book, code: '' }).problems.map(x => x.code), ['no_code'], 'a book failing the gate applies nothing');
  const cpm = E.solveCPM(r.project); ok(cpm.ok, 'engine solves the recalculated project');
  const nr = NB.applyNorms(p, book, { recalc: false });
  eq([nr.durations.length, nr.project.activities.find(a => a.id === 'N1').dur], [0, 5], 'recalc off: productivity set, duration kept');
});

// ---------------------------------------------------------------- strings: every literal key a c12 window uses, and every tip id, has en + id text
await t('c12 strings: every key used by a window and every tooltip id exists in en and id', async () => {
  const { TABLES } = await import('../src/i18n/index.js'), fs = await import('node:fs'), dir = new URL('../src/workspace/windows/', import.meta.url);
  const files = fs.readdirSync(dir).filter(f => /^F(40|48|50|56)Window\.jsx$/.test(f));
  ok(files.length >= 1, 'c12 windows found: ' + files.join(', '));
  const miss = [];
  for (const f of files) {
    const src = fs.readFileSync(new URL(f, dir), 'utf8');
    const keys = new Set([...src.matchAll(/'(ws\.c12\.[A-Za-z0-9_.]+)'/g)].map(m => m[1]).filter(k => !/[._]$/.test(k)));
    for (const m of src.matchAll(/tp\(api, '([A-Za-z0-9_.]+)'/g)) keys.add('ws.c12.tip_' + m[1].replace(/\./g, '_'));
    for (const k of keys) for (const l of ['en', 'id']) if (!TABLES[l][k]) miss.push(f + ' ' + l + ' ' + k);
  }
  for (const c of ['mult', 'empty', 'bad_id', 'dup_id', 'clash', 'tie_unknown', 'tie_type', 'tie_lag', 'cycle', 'frag_name', 'frag_items', 'json', 'not_library', 'not_book', 'no_code', 'kind', 'no_rows', 'row_key', 'row_key_form', 'row_dup', 'row_value', 'not_applicable', 'xlsx_header', 'not_xlsx']) for (const l of ['en', 'id']) if (!TABLES[l]['ws.c12.f48_e_' + c]) miss.push(l + ' e_' + c);
  for (const c of ['no_volume', 'no_prod']) if (!TABLES.en['ws.c12.f48_skip_' + c]) miss.push('skip_' + c);
  for (const c of ['crew', 'no_key', 'no_norm', 'unit', 'refused']) if (!TABLES.en['ws.c12.f48_r_' + c]) miss.push('r_' + c);
  eq(miss, [], 'no missing string');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
