// Expandable Resource Gantt / Material Gantt (resource or material > the activities that use it): pure logic, no browser. Usage: node scripts/test-resmat-gantt.mjs
//   RX-1 bar split at the data date   RX-2 material rows: hand numbers, children add up to the parent   RX-3 resource rows: children add up to the parent
//   RX-4 settings (switch default on, fold map saved + clamped) and strings   RX-5 keyboard model
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { makeCtx } from '../src/workspace/logic/ctx.js';
import * as M from '../src/workspace/logic/materials.js';
import { splitAtDataDate, barSegments, materialGantt, assignmentNums, sumNums, treeAction } from '../src/analysis/gantt/expandRows.js';
import { materialGanttRows, matCols } from '../src/analysis/gantt/materialRows.js';
import { resourceGanttRows } from '../src/analysis/gantt/resourceRows.js';
import { normalizeSettings } from '../src/analysis/gantt/settings.js';
import { addStrings } from '../src/i18n/index.js';
import shell from '../src/i18n/ws/index.js';

addStrings(shell);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m) => { assert.ok(Math.abs(a - b) < 1e-6, m + ' expected ' + b + ' got ' + a); n++; };
const START = '2024-07-15';

console.log('RX-1 split at the data date');
{
  eq(splitAtDataDate(7, 15, 10), { actual: [7, 10], remaining: [10, 15] }, 'a span crossing the data date is grey then cyan');
  eq(splitAtDataDate(7, 9, 10), { actual: [7, 9], remaining: null }, 'before the data date: all actual');
  eq(splitAtDataDate(12, 15, 10), { actual: null, remaining: [12, 15] }, 'after the data date: all remaining');
  eq(splitAtDataDate(7, 15, 0), { actual: null, remaining: [7, 15] }, 'no data date: all remaining');
  eq(splitAtDataDate(5, 5, 10), { actual: null, remaining: [5, 5] }, 'a milestone keeps one (remaining) piece');
  const segs = barSegments(7, 15, 10, 2, 'child');
  eq(segs.map(s => [s.x, s.w]), [[14, 6], [20, 10]], 'px geometry at 2 px per day'); ok(segs[0].color !== segs[1].color, 'grey and cyan differ');
  eq(barSegments(null, 4, 0, 2, 'child'), [], 'no schedule, no bar');
}

console.log('RX-2 material rows');
const p = E.buildConstruction(), cpm = E.solveCPM(p);
p.dataDate = 10;   // set after solving: the bars and quantities split at day 10 on the plan solved without it
const ctx = makeCtx(p, cpm, START);
{
  let model = M.emptyMaterials(), r;
  r = M.addMaterial(model, { code: 'M1', name: 'Cement', unit: 't', price: 2 }); model = r.model; const id1 = r.id;
  r = M.addMaterial(model, { code: 'M2', name: 'Sand', unit: 't', price: 3 }); model = r.model; const id2 = r.id;
  const add = (e) => { r = M.addEntry(model, e); assert.ok(r.ok, r.error); model = r.model; };
  add({ mat: id1, kind: 'activity', obj: 'A3', mode: 'fixed', qty: 10, timing: 'start' });
  add({ mat: id1, kind: 'activity', obj: 'A4', mode: 'fixed', qty: 10, timing: 'start' });
  add({ mat: id2, kind: 'activity', obj: 'A4', mode: 'fixed', qty: 4, timing: 'start' });
  r = M.addDelivery(model, { mat: id1, date: '2024-08-30', qty: 5, ref: 'D1' }); assert.ok(r.ok, r.error); model = r.model;
  ok(cpm.S.A3 === 7 && cpm.S.A4 === 15, 'fixture: A3 starts on day 7, A4 on day 15 (data date 10)');
  p.ext = { ...(p.ext || {}), F59: model };
  const g = materialGantt(model, ctx), m1 = g.mats.find(x => x.row.code === 'M1'), m2 = g.mats.find(x => x.row.code === 'M2');
  eq(m1.kids.map(k => k.code), ['A3', 'A4', ''], 'children in project order, deliveries last');
  eq([m1.row.cons.a, m1.row.cons.r, m1.row.cost.r, m1.row.sup.r, m1.row.sup.a, m1.row.tot.r, m1.row.tot.a], [10, 10, 20, 5, 0, 5, 10], 'Cement parent by hand: actual 10 (A3 before day 10), remaining 10 (A4), cost 10 x 2, supply 5, total = use - supply');
  eq([m1.kids[0].cons.a, m1.kids[0].cons.r, m1.kids[1].cons.r, m1.kids[1].cost.r, m1.kids[2].sup.r], [10, 0, 10, 20, 5], 'child numbers by hand');
  near(m1.row.unitCost, 2, 'unit price on the parent');
  for (const m of g.mats) for (const k of ['cons', 'sup', 'cost', 'tot']) for (const s of ['r', 'a']) near(m.kids.reduce((t, x) => t + x[k][s], 0), m.row[k][s], m.row.code + ' children add up to the parent in ' + k + '.' + s);
  near(g.root.cost.r, g.mats.reduce((t, x) => t + x.row.cost.r, 0), 'the root cost is the sum of the materials'); near(g.root.cost.r, 20 + 12, 'root cost by hand: 20 + 4 x 3');
  eq([m2.row.S, m2.row.F], [cpm.S.A4, cpm.F.A4], 'parent span = the span of its activities'); eq([m1.row.S, m1.row.F], [7, cpm.F.A4], 'Cement spans A3 start to A4 finish');
  eq(g.nActs, 2, 'two activities use material');
  // same totals as the Gantt's existing per-material summary (F59 / F68)
  const sm = M.ganttMaterials(model, ctx).summary.find(x => x.code === 'M1');
  near(sm.consumption, m1.row.cons.a + m1.row.cons.r, 'cumulative consumption equals the F68 consumption'); near(sm.supply, m1.row.sup.r + m1.row.sup.a, 'cumulative supply equals the F68 supply');
  // view model: formatted cells, empty when zero, unit cost on the parent only, fold map, handlers
  const set = [];
  const app = { fmtDate: (t) => 'd' + t, gtSet: (k, v) => set.push([k, v]), setState: () => {}, gtRevealActivity: () => {} };
  const c0 = { p, gs: normalizeSettings({}), st: { selection: null }, ppd: 2, ctx };
  const r0 = materialGanttRows(app, c0), by = (k) => r0.rows.find(x => x.key === k);
  eq(r0.rows.map(x => x.kind), ['root', 'mat', 'act', 'act', 'deliv', 'mat', 'act'], 'All Materials > Cement > A3, A4, deliveries > Sand > A4');
  eq([by('mat_root').lvl, by('mat_root').name], ['1', 'All Materials'], 'Level 1 / All Materials root');
  const a3 = by('matk_' + id1 + '_A3'), a4 = by('matk_' + id1 + '_A4'), par = by('mat_' + id1);
  eq([a3.cells.consR, a3.cells.consA], ['', '10.00'], 'a zero cell is empty, not 0.00');
  ok(a4.cells.unitCost === '' && par.cells.unitCost === '2.00', 'unit cost on the parent only');
  ok(r0.rows.filter(x => x.kind === 'act').every(x => x.onSelect && x.onReveal && x.segs.length), 'every activity child selects, reveals and has a bar');
  ok(r0.rows.filter(x => x.kind === 'deliv').every(x => !x.onReveal && x.segs.length === 0), 'the deliveries row has no activity to reveal and no bar');
  ok(r0.rows.filter(x => x.kind === 'mat').every(x => x.segs.length >= 1), 'parents draw bars');
  eq(par.segs.map(s => s.color), [barSegments(7, 25, 10, 2, 'parent')[0].color, barSegments(7, 25, 10, 2, 'parent')[1].color], 'parent: grey actual + green remaining');
  eq(r0.nActs, 2, 'the pill count');
  par.onToggle(); eq(set.pop(), ['resFold', { ['m:' + id1]: true }], 'toggling a parent writes the fold map');
  eq(materialGanttRows(app, { ...c0, gs: normalizeSettings({ resFold: { ['m:' + id1]: true } }) }).rows.map(x => x.kind), ['root', 'mat', 'mat', 'act'], 'a folded material hides its children, the others stay open');
  eq(materialGanttRows(app, { ...c0, gs: normalizeSettings({ resFold: { 'm:*': true } }) }).rows.map(x => x.kind), ['root'], 'a folded root hides everything');
  eq(matCols().map(x => x.k), ['consR', 'unitCost', 'costR', 'consA', 'consC', 'supR', 'supA', 'supC', 'totR', 'totA', 'totC'], 'Spider column order');
  ok(/Consumption \[Remaining\]/.test(matCols()[0].label) && /Material cost \[Unit cost\]/.test(matCols()[1].label), 'column labels follow the Spider window');
}

console.log('RX-3 resource rows');
{
  const dd = { S: cpm.S, F: cpm.F, usage: {}, makespan: Math.max(...Object.values(cpm.F)) }, calG = p.calendars[p.defaultCal];
  const set = []; const app = { fmtDate: (t) => 'd' + t, gtSet: (k, v) => set.push([k, v]), setState: () => {}, gtRevealActivity: () => {} };
  const base = { p, dd, geom: { crit: new Set() }, st: { selection: null }, ppd: 3, win: 120, day0: Date.UTC(2024, 6, 15), isConG: false, calG };
  const rows = resourceGanttRows(app, { ...base, gs: normalizeSettings({}) });
  const parents = rows.filter(x => x.raw && !x.isChild && !x.isDept && x.key !== 'centre');
  ok(parents.length >= 5 && rows.some(x => x.isChild), 'resources present, children present by default');
  for (const par of parents) {
    const kids = rows.filter(x => x.isChild && x.parentKey === 'r:' + par.key);
    ok(par.expandable === (par.asg.length > 0) && kids.length === par.asg.length, par.key + ': one child row per assignment');
    for (const k of ['hours', 'dur', 'cost']) near(kids.reduce((t, x) => t + x.raw[k], 0), par.raw[k], par.key + ' children add up to the parent in ' + k);
  }
  const lab = parents.find(x => x.key === 'LAB'), a2 = rows.find(x => x.key === 'ra_LAB_A2');
  eq([a2.peak, a2.raw.hours, a2.raw.dur, a2.raw.cost], ['3', 3 * 5 * 8, 5, 3 * 5 * 220], 'LAB on A2: 3 units, 120 h, 5 d, cost by hand');
  eq([a2.cap, a2.over, a2.util], ['', '', ''], 'cells that are not derivable per activity stay empty'); ok(/^A2 · /.test(a2.name), 'child name starts with the activity id');
  eq(a2.segs.map(s => [s.x, s.w]), [[0, 15]], 'A2 runs day 0-5 before the data date 10: one grey bar'); ok(a2.onReveal && a2.onSelect, 'child handlers');
  lab.onToggle(); eq(set.pop(), ['resFold', { 'r:LAB': true }], 'toggle writes the fold map');
  const folded = resourceGanttRows(app, { ...base, gs: normalizeSettings({ resFold: { 'r:LAB': true } }) });
  ok(!folded.some(x => x.isChild && x.parentKey === 'r:LAB') && folded.some(x => x.isChild && x.parentKey === 'r:EXC'), 'a folded resource hides its children only');
  // switch off = today's rows: no children, no expander, same parent numbers
  const off = resourceGanttRows(app, { ...base, gs: normalizeSettings({ resActs: false }) });
  ok(!off.some(x => x.isChild) && !off.some(x => x.expandable), 'switch off: no children, no expander');
  eq(off.map(x => [x.key, x.qty, x.rdur, x.cost, x.h]), rows.filter(x => !x.isChild).map(x => [x.key, x.qty, x.rdur, x.cost, x.h]), 'switch off: the parent rows are unchanged');
  const tot = sumNums(p.activities.filter(a => a.req && a.req.LAB > 0 && a.dur > 0).map(a => assignmentNums(a, p.resources.find(x => x.id === 'LAB'))));
  near(tot.hours, lab.raw.hours, 'LAB hours = sum of its assignments');
}

console.log('RX-5 keyboard');
{
  const rows = [{ key: 'P', foldKey: 'r:P', level: 1, expandable: true, open: true }, { key: 'k1', level: 2, parentKey: 'r:P', onReveal() {}, onSelect() {} }, { key: 'Q', foldKey: 'r:Q', level: 1, expandable: true, open: false }, { key: 'free', level: 0 }];
  const k = (key, i) => treeAction(rows, i, { key });
  eq(k('ArrowDown', 0), { focus: 1 }, 'Down'); eq(k('ArrowUp', 0), { focus: 0 }, 'Up stops at the first row'); eq(k('End', 0), { focus: 3 }, 'End'); eq(k('Home', 3), { focus: 0 }, 'Home');
  eq(k('ArrowRight', 0), { focus: 1 }, 'Right on an open parent steps into its first child'); eq(k('ArrowRight', 2), { toggle: 2 }, 'Right opens a closed parent'); eq(k('+', 2), { toggle: 2 }, 'plus opens');
  eq(k('ArrowLeft', 0), { toggle: 0 }, 'Left closes an open parent'); eq(k('-', 0), { toggle: 0 }, 'minus closes'); eq(k('ArrowLeft', 1), { focus: 0 }, 'Left on a child goes to its parent');
  eq(k('+', 0), null, 'plus on an open parent does nothing'); eq(k('-', 2), null, 'minus on a closed parent does nothing');
  eq(k('Enter', 1), { open: 1 }, 'Enter on a child shows the activity'); eq(k('Enter', 0), { toggle: 0 }, 'Enter on a parent toggles it'); eq(k(' ', 1), { select: 1 }, 'Space selects');
  eq(treeAction(rows, 1, { key: 'ArrowDown', ctrlKey: true }), null, 'a modified key is left to the browser'); eq(treeAction([], 0, { key: 'ArrowDown' }), null, 'no rows');
}

console.log('RX-4 settings and strings');
{
  const d = normalizeSettings({});
  eq([d.resActs, d.resFold], [true, {}], 'default: the switch is on, every parent open');
  eq(normalizeSettings({ resActs: false }).resActs, false, 'the switch can be turned off'); eq(normalizeSettings({ resActs: undefined }).resActs, true, 'missing = on');
  eq(normalizeSettings({ resFold: { 'r:A': true, 'r:B': false, 'm:x': 1, 'r:Z': 0 } }).resFold, { 'r:A': true, 'm:x': true }, 'the fold map keeps true entries only');
  eq(normalizeSettings({ resFold: 'bogus' }).resFold, {}, 'a malformed fold map is dropped');
  for (const k of ['rx_switch', 'rx_expand_all', 'rx_collapse_all', 'rx_expand', 'rx_collapse', 'rx_tree_res', 'rx_tree_mat', 'rx_reveal', 'mc_cons', 'mc_cost', 'mc_sup', 'mc_tot', 'mc_all', 'mc_deliveries', 'mat_help_x'])
    ok(shell.en['ws.gt.' + k] && shell.id['ws.gt.' + k], 'ws.gt.' + k + ' has en + id');
}
console.log('resmat-gantt: ' + n + ' checks passed');
