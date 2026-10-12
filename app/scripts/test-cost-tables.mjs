// Parity chain "structs" task 4 (CST-007, CST-004; W-13, W-14): Save without costs for real, and the cost components, cost centres and materials as
// table views of F09 with the "unit cost applied / ignored" mark on each column.
// Spider statements this suite follows (PRD Spider Project, APP-009 / CST-004 / CST-007, PROJSAVEWITHOUTCOSTS in the command list):
//   * "Save without costs as (strips all cost data, for sharing with contractors)"; PROJSAVEWITHOUTCOSTS (code, ver, storage): "save project without costs"
//   * "Cost centres (groups of components) that respect unit costs ... The UI shows 'unit cost applied / ignored' per column"
//   * the tables of cost components, cost centres and materials are Spider tables like the activity table (F09 is the table-first window)
// ASSUMED (the docs do not say; marked "ASSUMED:" in the code): the script command refuses to overwrite the open version's file (the file it was opened from or
// last saved to; the same code and version in another storage is a different file) because the copy has no costs; the cost data of a day-grid project is what versions.js costFields lists (rates, day cost, penalty, activity cost, fixed cost, crash costs,
// F32 / F58 / F64 / F73 records, F17 resource cost per hour, F59 prices, archive actuals); the column title of a centre in the activity table is "CentCost:<code>".
// Every number is hand-computed from the House A estimate of costModel.houseAModel (C1 40,100; C2 3,500; C3 2,880; C4 1,200; C5 = 10 % of C1; C6 = -55,000
// at unit cost -3.234). No real Spider export holds these tables on this machine, so no real-export gate runs (it would SKIP).
// Usage: node scripts/test-cost-tables.mjs
import * as E from '../src/engine/engine.js';
import * as V from '../src/workspace/logic/versions.js';
import * as TE from '../src/workspace/logic/tableEngine.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as G from '../src/workspace/logic/costCentres.js';
import * as M from '../src/workspace/logic/materials.js';
import * as SPI from '../src/io/spider.js';
import { build, act, link } from './spider-synth.mjs';
import { createSession, memFs } from '../src/workspace/logic/cmdSession.js';
import { entryOf } from '../src/workspace/logic/cmdRegistry.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, `${m}${x === y ? '' : `  [got ${x}, want ${y}]`}`); };
const near = (a, b, m, tol = 0.005) => ok(typeof a === 'number' && Math.abs(a - b) <= tol, `${m}${typeof a === 'number' && Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 5).join(' | ')); } };

const DAY0 = Date.UTC(2024, 6, 15);
// a day-grid project carrying the House A cost model, its centres and one material
function costed() {
  const p0 = E.buildConstruction(), cm = C.houseAModel();
  let mats = M.emptyMaterials(); const r = M.addMaterial(mats, { code: 'CEM', name: 'Cement', unit: 't', price: 90 }); mats = r.model;
  mats = M.addEntry(mats, { mat: r.id, kind: 'activity', obj: 'A4', mode: 'fixed', qty: 3, timing: 'even' }).model;
  return { p: { ...p0, ext: { F32: cm, F58: G.houseACentres(cm), F59: mats } }, matId: r.id };
}
const tctx = (p) => ({ E, cpm: E.solveCPM(p), day0: DAY0, unit: 'wd' });
const rowsOf = (view, p) => TE.rowsOf(view, p, tctx(p));
const fieldOf = (view, p, key) => TE.catalog(view, p, tctx(p)).find(f => f.key === key);
const cell = (view, p, rowId, key) => { const c = tctx(p), f = TE.catalog(view, p, c).find(x => x.key === key), r = TE.rowsOf(view, p, c).find(x => x.id === rowId); return f && r ? TE.valueOf(f, r, {}) : undefined; };
const edit = (view, p, rowId, key, text) => TE.editCell(view, p, rowId, key, text, tctx(p));

// ================================================================= W-13 Save without costs
t('W-13 costFields lists and stripCosts removes every cost the project holds', () => {
  const { p } = costed();
  const rid = p.resources[0].id;
  const full = { ...p, activities: p.activities.map((a, i) => (i === 1 ? { ...a, fixedCost: 750 } : a)),
    ext: { ...p.ext, F17: { v: 1, res: { [rid]: { costs: [{ comp: 'Hire', perHour: 12 }], pool: 'Crew' } } },
      F59: { ...p.ext.F59, prices: { M1: [{ date: '2024-08-01', price: 95 }] }, actuals: [{ id: 'X1', mat: 'M1', qty: 1, cost: 50 }], budgets: { M1: 500 } } } };
  const ids = V.costFields(full).map(f => f.id);
  ok(['resCost', 'matPrice', 'fixedCost', 'ext'].every(i => ids.includes(i)), 'the preview lists resource cost per hour, material prices, fixed costs and the cost records: ' + ids.join());
  const s = V.stripCosts(full);
  eq(s.ext.F17.res[rid], { pool: 'Crew' }, 'resource cost per hour removed, the resource pool kept');
  const m = s.ext.F59;
  eq([m.materials.map(x => x.price), m.prices, m.budgets, m.actuals.map(a => a.cost)], [[0], {}, {}, [undefined]], 'material prices, dated prices, budgets and actual costs removed');
  eq([m.materials.length, m.entries.length, m.actuals.length], [1, 1, 1], 'the materials, their consumption and the delivery record are kept (quantities are not costs)');
  eq([s.ext.F32, s.ext.F58], [undefined, undefined], 'F32 and F58 records removed');
  ok(s.activities.every(a => a.fixedCost === undefined), 'the fixed cost of an activity removed');
  eq(V.costFields(s), [], 'nothing left to list');
  ok(full.ext.F17.res[rid].costs.length === 1 && full.ext.F59.materials[0].price === 90 && full.ext.F32 != null && full.activities[1].fixedCost === 750, 'the source project is not mutated');
  eq(V.stripCosts(E.buildConstruction()).ext, undefined, 'a project with no ext gets none');
});

t('W-13 phase costs and materials, availability costs and cost user fields are stripped too', () => {
  const { p } = costed(), rid = p.resources[0].id;
  const full = { ...p, ext: { ...p.ext,
    F21: { attrs: { struct_main: { P1: { priority: 3, manager: 'M', costs: [{ name: 'Design fee', plan: 5000, fact: 100 }], mats: [{ name: 'Steel', plan: 800 }] }, P2: { manager: 'N' } } } },
    F57: { v: 1, avail: { [rid]: [{ id: 'a', start: '2024-08-01', finish: '2024-08-10', qty: 2, cost: 40, repeat: 'none' }] } },
    F49: { fields: [{ code: 'Fee', name: 'Fee', type: 'number', role: 'cost' }, { code: 'Zone', name: 'Zone', type: 'text' }], values: { A1: { Fee: 900, Zone: 'N' } }, renames: {} } } };
  const ids = V.costFields(full).map(f => f.id);
  ok(['phaseCost', 'availCost', 'userCost'].every(i => ids.includes(i)), 'all three are listed: ' + ids.join());
  const s = V.stripCosts(full);
  eq(s.ext.F21.attrs.struct_main, { P1: { priority: 3, manager: 'M' }, P2: { manager: 'N' } }, 'phase costs and materials gone, priority and manager kept');
  eq(s.ext.F57.avail[rid], [{ id: 'a', start: '2024-08-01', finish: '2024-08-10', qty: 2, repeat: 'none' }], 'availability cost gone, quantity and dates kept');
  eq(s.ext.F49.values.A1, { Zone: 'N' }, 'the cost user field value gone, the other field kept');
  eq(V.costFields(s).filter(f => ['phaseCost', 'availCost', 'userCost'].includes(f.id)), [], 'nothing of it left to list');
  ok(full.ext.F21.attrs.struct_main.P1.costs.length === 1 && full.ext.F57.avail[rid][0].cost === 40 && full.ext.F49.values.A1.Fee === 900, 'the source project is not mutated');
});

t('W-13 a Spider-sourced project keeps its Spider schedule without the costs', () => {
  const sp0 = SPI.spiderToProject(build({ acts: [act('A', 8), act('B', 16)], links: [link('A', 'B')] })).project;
  const sp = { ...sp0, dayCost: 100, ext: { F32: C.houseAModel() } };
  ok(V.costFields(sp).length >= 2, 'the project holds cost data to strip: ' + V.costFields(sp).map(f => f.id).join());
  const s = V.stripCosts(sp);
  eq(V.costFields(s), [], 'stripped');
  const a = spiderAnalysis(sp), b = spiderAnalysis(s);
  ok(!a.stale && !b.stale && a.ok && b.ok && b.project.durPlanD === a.project.durPlanD, 'the Spider analysis is not stale after the strip and gives the same duration (' + (b.project && b.project.durPlanD) + ' d)');
});

t('W-13 PROJSAVEWITHOUTCOSTS writes a copy without costs and the open project keeps them', () => {
  eq(entryOf('PROJSAVEWITHOUTCOSTS').status, 'implemented', 'the registry no longer calls it a stub');
  const { p } = costed(), fs = memFs(), env = { E, fs, project: p, code: 'CF', ver: '001', startDate: '2024-07-15' };
  const ses = createSession(env);
  const r = ses.run('PROJSAVE ();\nPROJSAVEWITHOUTCOSTS (CF, 002, storage);');
  eq([r.exit, r.stats.warnings], [0, 0], 'runs clean: exit 0, no "shortened" warning [' + r.log.map(e => e.message).join(' / ') + ']');
  const full = JSON.parse(fs.text('storage/CF.001.sprj.json')), bare = JSON.parse(fs.text('storage/CF.002.sprj.json'));
  ok(full.project.ext && full.project.ext.F32 && full.project.ext.F58, 'the saved version CF.001 keeps its cost records');
  eq([bare.project.ext && bare.project.ext.F32, bare.project.ext && bare.project.ext.F58, bare.project.dayCost], [undefined, undefined, 0], 'CF.002 has no cost records and no day cost');
  eq(bare.project.activities.map(a => a.id), p.activities.map(a => a.id), 'the schedule is the same');
  eq(bare.project.resources.map(x => x.rate), p.resources.map(() => 0), 'resource rates are zero in the copy');
  ok(ses.project().ext.F32 != null && ses.project().resources.some(x => x.rate > 0), 'the open project still has its costs');
  eq([ses.state.code, ses.state.ver], ['CF', '001'], 'the session stays on the open version');
  const again = createSession(env).run('PROJSAVEWITHOUTCOSTS (CF, 001, storage);');
  ok(again.exit === 2 && /overwrite the open version/.test(again.log[0].message), 'the open version is not overwritten: ' + again.log[0].message);
  // the same code and version in ANOTHER storage is a different file: the documented use of the storage parameter
  const other = createSession(env), o1 = other.run('PROJSAVEAS (CF, 001, st1/);\nPROJSAVEWITHOUTCOSTS (CF, 001, st2/);');
  eq(o1.exit, 0, 'PROJSAVEAS to st1/, then the cost-free copy of the same code and version to st2/ is allowed [' + o1.log.map(e => e.message).join(' / ') + ']');
  ok(!JSON.parse(fs.text('st2/CF.001.sprj.json')).project.ext.F32 && JSON.parse(fs.text('st1/CF.001.sprj.json')).project.ext.F32, 'st2 has no costs, st1 keeps them');
  const same = other.run('PROJSAVEWITHOUTCOSTS (CF, 001, st1/);');
  ok(same.exit === 2 && /overwrite the open version/.test(same.log[same.log.length - 1].message), 'the file the open version was saved to is still protected: ' + same.log[same.log.length - 1].message);
  const bare2 = createSession(env).run('PROJSAVEWITHOUTCOSTS ();');
  ok(bare2.exit === 2, 'no code or version given means the open version: refused, never a silent overwrite');
  const none = createSession({ E, fs: memFs() }).run('PROJSAVEWITHOUTCOSTS (CF, 002, storage);');
  ok(none.exit === 2 && /no open project/.test(none.log[0].message), 'no open project is a visible error');
  const reopen = createSession({ E, fs }); reopen.run('OPENFILE (storage/CF.002.sprj.json);');
  ok(reopen.project() && V.costFields(reopen.project()).length === 0, 'the copy reopens with OPENFILE and holds no costs');
});

// ================================================================= W-14 / CST-004 the cost tables in F09
t('W-14 the views exist with default columns', () => {
  eq(['costComponents', 'costCentres', 'materials'].every(v => TE.VIEWS.includes(v) && (TE.DEFAULT_COLS[v] || []).length > 3), true, 'three new views with default columns');
  const { p } = costed();
  for (const v of ['costComponents', 'costCentres', 'materials']) {
    const keys = new Set(TE.catalog(v, p, tctx(p)).map(f => f.key));
    ok((TE.DEFAULT_COLS[v] || []).every(k => keys.has(k)), v + ': every default column is in the catalogue');
  }
});

t('W-14 cost components table: figures of the House A estimate', () => {
  const { p } = costed();
  eq(rowsOf('costComponents', p).map(r => r.id), ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'], 'one row per component, in model order');
  eq(['C1', 'C2', 'C3', 'C4', 'C5', 'C6'].map(id => Math.round(cell('costComponents', p, id, 'total') * 100) / 100), [40100, 3500, 2880, 1200, 4010, -55000], 'total cost of each component');
  near(cell('costComponents', p, 'C6', 'qty'), 55000 / 3.234, 'income: the quantity before the unit cost (55,000 / 3.234)');
  eq(cell('costComponents', p, 'C6', 'unitCost'), -3.234, 'unit cost -3.234');
  near(cell('costComponents', p, 'C5', 'formulaTotal'), 4010, 'the formula result 4,010 (10 % of C1)');
  eq([cell('costComponents', p, 'C1', 'basis'), cell('costComponents', p, 'C1', 'sched'), cell('costComponents', p, 'C1', 'calcOvertime')], ['amount', 'Yes', 'Yes'], 'basis and the Yes / No switches');
  eq(['total', 'planned', 'actual'].map(k => fieldOf('costComponents', p, k).unitCost), ['applied', 'applied', 'applied'], 'money columns apply the unit cost');
  eq(['qty', 'formulaTotal'].map(k => fieldOf('costComponents', p, k).unitCost), ['ignored', 'ignored'], 'quantity and formula columns ignore it');
  eq(fieldOf('costComponents', p, 'name').unitCost, undefined, 'a text column carries no mark');
});

t('W-14 cost components edits go through the cost model rules', () => {
  const { p } = costed();
  let r = edit('costComponents', p, 'C5', 'unitCost', '2');
  ok(!r.error, 'unit cost edited'); near(cell('costComponents', r.project, 'C5', 'total'), 8020, 'C5 at unit cost 2: 4,010 x 2 = 8,020');
  ok(p.ext.F32.components.find(c => c.id === 'C5').unitCost === 1, 'the input project is not mutated');
  eq(edit('costComponents', p, 'C1', 'discount', '120').error, 'discount is a percentage from 0 to 100', 'discount over 100 refused with the model message');
  ok(/number/i.test(edit('costComponents', p, 'C1', 'unitCost', 'abc').error), 'a non-number unit cost is refused');
  r = edit('costComponents', p, 'C2', 'sched', 'No'); ok(!r.error && cell('costComponents', r.project, 'C2', 'sched') === 'No', 'a Yes / No switch edited');
  ok(/Yes or No/.test(edit('costComponents', p, 'C2', 'sched', 'maybe').error), 'a bad switch value is refused');
  r = edit('costComponents', p, 'C3', 'name', 'Operation'); eq(cell('costComponents', r.project, 'C3', 'name'), 'Operation', 'name edited');
  ok(/already used/.test(edit('costComponents', p, 'C3', 'code', 'C1').error), 'a duplicate code is refused');
  ok(/computed/.test(edit('costComponents', p, 'C3', 'total', '1').error), 'a calculated column is read only');
  const bare = E.buildConstruction(), r2 = edit('costComponents', bare, 'FX', 'name', 'Fixed');
  ok(!r2.error && r2.project.ext.F32.components.some(c => c.id === 'FX' && c.name === 'Fixed') && r2.project.ext.F32.components.some(c => c.id === 'TD'), 'a project with no cost model edits the seeded one (TD, FX, RES), as F32 does');
});

t('W-14 cost centres table with the unit cost applied / ignored mark (CST-004)', () => {
  const { p } = costed();
  eq(rowsOf('costCentres', p).map(r => r.code), ['INV', 'OPE', 'DES', 'RES', 'FIN', 'CT', 'FC'], 'five base centres and two derived ones');
  const val = (id) => Math.round(cell('costCentres', p, id, 'value') * 100) / 100;
  eq(['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7'].map(val), [43600, 2880, 1200, 4010, -55000, 51690, -3310], 'value with the unit cost applied; Custo Total 51,690; Fluxo de Caixa -3,310');
  eq(['value', 'qty', 'formulaTotal', 'shown'].map(k => fieldOf('costCentres', p, k).unitCost), ['applied', 'ignored', 'ignored', undefined], 'the mark is on the column: value applied, quantity and formula total ignored');
  eq(cell('costCentres', p, 'G5', 'mode'), 'Applied', 'the centre column says Applied');
  eq(cell('costCentres', p, 'G6', 'derived'), 'INV + OPE + DES + RES', 'a derived centre shows its formula');
  eq(cell('costCentres', p, 'G1', 'members'), 'C1, C2', 'members by code');
  const r = edit('costCentres', p, 'G5', 'mode', 'Ignored');
  ok(!r.error, 'unit cost mode edited');
  eq(cell('costCentres', r.project, 'G5', 'mode'), 'Ignored', 'now Ignored');
  near(cell('costCentres', r.project, 'G5', 'shown'), 55000 / 3.234, 'shown is the quantity, 17,006.80, when the unit cost is ignored');
  near(cell('costCentres', r.project, 'G5', 'value'), -55000, 'the applied value stays beside it');
  ok(/Applied or Ignored/.test(edit('costCentres', p, 'G5', 'mode', 'x').error), 'a bad mode is refused');
  eq(edit('costCentres', p, 'G2', 'code', 'INV').error, 'centre code INV is already used', 'a duplicate centre code is refused with the model message');
  const r2 = edit('costCentres', p, 'G1', 'incSpend', 'No'); eq(cell('costCentres', r2.project, 'G1', 'incSpend'), 'No', 'IncSpend switch edited');
});

t('CST-004 centre columns in the activity table', () => {
  let m = C.emptyModel(); const r = C.addComponent(m, { code: 'LAB', name: 'Labour', basis: 'fixed', unitCost: 2 }); m = r.model;
  m = C.addEntry(m, { comp: r.id, kind: 'activity', obj: 'A4', fix: 100 }).model;
  let cm = G.emptyCentres(); const x = G.addCentre(cm, { code: 'E', name: 'Expenses' }); cm = G.setMember(x.model, x.id, 'component', r.id, true);
  const p = { ...E.buildConstruction(), ext: { F32: m, F58: cm } };
  const f = fieldOf('activities', p, 'cent.' + x.id);
  ok(f && f.type === 'money' && f.unitCost === 'applied' && f.alt === 'CentCost:E', 'a column per cost centre: money, mark applied, Spider-style name');
  near(cell('activities', p, 'A4', 'cent.' + x.id), 200, 'A4: 100 x unit cost 2 = 200 with the unit cost applied');
  eq(cell('activities', p, 'A5', 'cent.' + x.id), null, 'an activity with nothing in the centre is blank');
  const q = { ...p, ext: { ...p.ext, F58: { ...cm, centres: cm.centres.map(c => ({ ...c, ignoreUnitCost: true })) } } };
  near(cell('activities', q, 'A4', 'cent.' + x.id), 100, 'ignored: the quantity 100');
  eq(fieldOf('activities', q, 'cent.' + x.id).unitCost, 'ignored', 'the column mark follows the centre');
  eq(TE.catalog('activities', E.buildConstruction(), tctx(E.buildConstruction())).filter(f => f.key.startsWith('cent.')).length, 0, 'no centres, no columns');
});

t('W-14 materials table', () => {
  const { p, matId } = costed();
  eq(rowsOf('materials', p).map(r => r.id), [matId], 'one row per material');
  eq(['code', 'unit', 'type', 'opening', 'price'].map(k => cell('materials', p, matId, k)), ['CEM', 't', 'consumable', 0, 90], 'master data');
  eq(['consumption', 'supply', 'cost', 'deficit'].map(k => cell('materials', p, matId, k)), [3, 0, 270, 3], 'plan figures: consumption 3 t, cost 3 x 90 = 270, deficit 3 (nothing in stock)');
  const r = edit('materials', p, matId, 'price', '95'); ok(!r.error, 'price edited'); eq(cell('materials', r.project, matId, 'cost'), 285, 'cost follows the price: 3 x 95');
  eq(edit('materials', p, matId, 'type', 'gas').error, 'type must be one of consumable, reusable, supply', 'bad type refused with the model message');
  ok(/0 or more/.test(edit('materials', p, matId, 'price', '-1').error), 'a negative price is refused');
  ok(/0 or more/.test(edit('materials', p, matId, 'opening', '-4').error), 'a negative opening stock is refused');
  const r3 = edit('materials', p, matId, 'name', 'Portland cement'); eq(cell('materials', r3.project, matId, 'name'), 'Portland cement', 'name edited');
  ok(/computed/.test(edit('materials', p, matId, 'consumption', '9').error), 'a calculated column is read only');
  eq(rowsOf('materials', E.buildConstruction()), [], 'a project with no materials has an empty table');
});

t('W-14 the new views work with the table machinery', () => {
  const { p } = costed(), c = tctx(p);
  const rows = TE.buildRows('costCentres', p, { sort: { key: 'value', dir: 'desc' } }, c).filter(x => x.kind === 'row').map(x => x.row.code);
  eq(rows.slice(0, 2), ['CT', 'INV'], 'sorted by value, descending');
  const f = TE.catalog('costCentres', p, c).find(x => x.key === 'value');
  eq(TE.formatValue(f, 43600, { currency: '£' }), '£43,600', 'money formatting');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
