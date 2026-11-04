// DSH step 2: the board page operations (src/dashboard/board.js). Node, no browser. Pure: every op returns a new page.
// Usage: node scripts/test-dashboard-board.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as B from '../src/dashboard/board.js';
import { CATALOGUE } from '../src/dashboard/catalogue.js';
import { evaluateQuery } from '../src/dashboard/query.js';
import { boardDescriptions } from '../src/dashboard/convert.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const desc = (id, form = 'histogram', layout) => ({ v: 1, id, title: id, form, query: { source: 'float', period: 'project' }, options: {}, ...(layout ? { layout } : {}) });
const L = (p) => p.widgets.map(w => [w.id, w.layout.x, w.layout.y, w.layout.w, w.layout.h]);
const overlaps = (p) => p.widgets.some((a, i) => p.widgets.some((b, j) => i < j && a.layout.x < b.layout.x + b.layout.w && b.layout.x < a.layout.x + a.layout.w && a.layout.y < b.layout.y + b.layout.h && b.layout.y < a.layout.y + a.layout.h));

console.log('pages');
{
  const p = B.newPage([], 'Cost');
  eq(p, { id: 'B1', title: 'Cost', filters: B.DEFAULT_FILTERS, widgets: [] }, 'a new page: id, title, default filters, no widgets');
  eq(B.DEFAULT_FILTERS, { wbs: 'All', phase: 'All', responsible: 'All', period: 'week' }, 'the default filters (fixed page shape)');
  eq(B.newPage([p], '').id, 'B2', 'the next id is free');
  eq(B.firstFreeRow(p), 0, 'an empty page: the first free row is 0');
}

console.log('addWidget');
{
  let p = B.newPage([], 'X');
  const a = B.addWidget(p, desc('a', 'histogram', { x: 0, y: 0, w: 6, h: 4 }));
  ok(a !== p && p.widgets.length === 0, 'returns a new page, the old one is untouched');
  eq(L(a), [['a', 0, 0, 6, 4]], 'the description layout is kept');
  const b = B.addWidget(a, desc('b', 'kpi'));
  eq(L(b)[1], ['b', 0, 4, 12, 2], 'no layout: the form default size, placed on the first free row');
  eq(B.firstFreeRow(b), 6, 'first free row = lowest bottom edge');
  const c = B.addWidget(b, desc('a'));
  eq(c.widgets.map(w => w.id), ['a', 'b', 'a-2'], 'a repeated id gets a free one');
  ok(B.addWidget(b, { id: 'x', form: 'nope', query: { source: 'cost' } }) === b, 'an invalid description is refused (normalizeDescription), the page is returned unchanged');
  ok(B.addWidget(b, null) === b, 'null is refused');
  const d = B.addWidget(b, desc('d', 'histogram', { x: 3, y: 2, w: 6, h: 4 }), { x: 2, y: 1 });
  ok(!overlaps(d), 'placing on top of others reflows them below: no overlap');
  eq(L(d).find(r => r[0] === 'd'), ['d', 2, 1, 6, 4], 'the placed widget stays where it was put');
  eq(B.addWidget(p, desc('w', 'line', { x: 0, y: 0, w: 40, h: 4 })).widgets[0].layout.w, 12, 'a width over 12 columns is clamped');
}

console.log('move / resize: snap, no overlap, reflow below');
{
  let p = B.newPage([], 'X');
  p = B.addWidget(p, desc('a', 'line', { x: 0, y: 0, w: 6, h: 4 }));
  p = B.addWidget(p, desc('b', 'line', { x: 6, y: 0, w: 6, h: 4 }));
  p = B.addWidget(p, desc('c', 'line', { x: 0, y: 4, w: 12, h: 3 }));
  const m = B.moveWidget(p, 'a', 6.4, 0.2);
  eq(L(m), [['a', 6, 0, 6, 4], ['b', 6, 4, 6, 4], ['c', 0, 8, 12, 3]], 'a snaps to column 6; b is pushed below it, c below b');
  ok(!overlaps(m), 'no overlap after a move');
  eq(B.moveWidget(p, 'a', 11, -3).widgets[0].layout, { x: 6, y: 0, w: 6, h: 4 }, 'a move off the grid is clamped inside the 12 columns and row 0');
  ok(B.moveWidget(p, 'zz', 1, 1) === p, 'an unknown id leaves the page as it is');
  const r = B.resizeWidget(p, 'a', 8, 5);
  eq(L(r), [['a', 0, 0, 8, 5], ['b', 6, 5, 6, 4], ['c', 0, 9, 12, 3]], 'a grows into b: b and c reflow below');
  ok(!overlaps(r), 'no overlap after a resize');
  eq(B.resizeWidget(p, 'b', 9, 0).widgets[1].layout, { x: 3, y: 0, w: 9, h: 1 }, 'resize keeps the tile inside the grid (x moves left), height at least 1');
  const rm = B.removeWidget(p, 'b');
  eq(rm.widgets.map(w => w.id), ['a', 'c'], 'remove');
  ok(B.removeWidget(p, 'zz') === p, 'remove an unknown id: unchanged');
}

console.log('filters');
{
  const p = B.newPage([], 'X');
  eq(B.setFilters(p, { wbs: 'Superstructure', period: 'month' }).filters, { wbs: 'Superstructure', phase: 'All', responsible: 'All', period: 'month' }, 'setFilters merges');
  eq(B.setFilters(p, { period: 'year', wbs: 7, evil: 1 }).filters, B.DEFAULT_FILTERS, 'an unknown period and a non-string value are refused, unknown keys dropped');
  eq(B.applyFilters({ source: 'cost', period: 'day', cumulative: false }, { ...B.DEFAULT_FILTERS, period: 'month' }).period, 'month', 'the page period drives the widget period');
  eq(B.applyFilters({ source: 'dcma', period: 'project' }, { ...B.DEFAULT_FILTERS, period: 'month' }).period, 'project', 'a whole-project widget keeps its period');
  const q = { source: 'cost', period: 'day' };
  ok(B.applyFilters(q, null) === q, 'no filters (widget opted out): the query as it is');
}

console.log('scopeFilters + evaluation: the WBS filter changes the values');
{
  const P = E.buildConstruction(), cpm = E.solveCPM(P);
  const opts = B.filterOptions(P);
  ok(opts.wbs.length === 6 && opts.wbs.includes('Superstructure'), 'WBS options are the WBS of the activities');
  eq(opts.phase, [], 'a one-level WBS has no separate phases');
  ok(opts.responsible.some(r => r.value === 'LAB' && r.label === 'Laborers'), 'responsible options: the crews booked');
  const all = B.scopeFilters(P, cpm, B.DEFAULT_FILTERS);
  ok(all.project === P && all.usage === null, 'no filter: the project and the schedule usage as they are');
  const f = { ...B.DEFAULT_FILTERS, wbs: 'Superstructure' }, sc = B.scopeFilters(P, cpm, f);
  ok(sc.project.activities.length > 0 && sc.project.activities.every(a => a.wbs === 'Superstructure'), 'WBS filter keeps that WBS only');
  const fl = (x) => evaluateQuery(x.project, cpm, { source: 'float', period: 'project' }, { usage: x.usage || undefined }).series[0].pts.reduce((s, q) => s + q.v, 0);
  eq(fl(all), P.activities.length, 'float histogram counts every activity');
  eq(fl(sc), sc.project.activities.length, 'filtered: it counts the WBS activities only');
  // usage of the filtered activities = the engine usage of the same activities (the others booked nothing)
  const only = { ...P, activities: P.activities.map(a => (a.wbs === 'Superstructure' ? a : { ...a, req: {} })) }, ref = E.solveCPM(only).usage;
  for (const r of P.resources) eq(Array.from(sc.usage[r.id]).slice(0, 120), Array.from(ref[r.id]).slice(0, 120), 'filtered usage of ' + r.id + ' = engine usage of those activities');
  const res = (f2, follow = true) => B.evaluateWidget({ query: { source: 'resource', measure: 'hours', period: 'day' }, options: { followFilters: follow } }, f2, { project: P, schedule: cpm });
  const tot = (r) => r.series.filter(s => s.name !== 'Capacity').reduce((a, s) => a + s.pts.reduce((x, q) => x + q.v, 0), 0);
  ok(tot(res(f)) < tot(res(B.DEFAULT_FILTERS)) && tot(res(f)) > 0, 'evaluateWidget: the WBS filter lowers the labour hours to that WBS');
  eq(tot(res(f, false)), tot(res(B.DEFAULT_FILTERS)), 'a widget that opts out keeps the whole project');
  const crew = B.scopeFilters(P, cpm, { ...B.DEFAULT_FILTERS, responsible: 'EXC' });
  ok(crew.project.activities.every(a => (a.req || {}).EXC > 0), 'responsible filter keeps the activities that book that crew');
}

console.log('legacy pages convert (DSH-013) and the overview template (DSH-001)');
{
  const legacy = { id: 'P1', name: 'Risks', elements: [{ id: 'E1', type: 'pie', w: 2 }, { id: 'E2', type: 'text', text: 'hi', w: 4 }] };
  const pg = B.pageFromLegacy(legacy);
  eq(pg.id, 'P1', 'keeps the id'); eq(pg.title, 'Risks', 'name -> title'); eq(pg.filters, B.DEFAULT_FILTERS, 'default filters');
  eq(pg.widgets, boardDescriptions({ ext: { DASH: { pages: [legacy] } } })[0].widgets.map(w => B.addWidget(B.newPage([], ''), w).widgets[0]), 'widgets = convert.js descriptions, normalized');
  const ov = B.overviewPage();
  eq([ov.id, ov.title], [B.OVERVIEW_ID, 'Project overview'], 'the overview template');
  ok(ov.widgets.length >= 5 && !overlaps(ov), 'the overview template has its widgets, none overlapping');
  ok(ov.widgets.every(w => CATALOGUE.some(c => c.id === w.catalogue) || w.form === 'kpi'), 'every overview widget is a catalogue row');
}

console.log('boards: the stored shape is a trust boundary; personal copies per project');
{
  const raw = { pages: [{ id: 'B1', title: 'T', filters: { period: 'month', wbs: 'X' }, widgets: [desc('a', 'line', { x: 0, y: 0, w: 6, h: 4 }), { id: 'bad' }, desc('b', 'line', { x: 2, y: 1, w: 6, h: 4 })] }, 'junk', { title: 'no id' }] };
  const bd = B.boardsOf({ pages: [], boards: raw });
  eq(bd.pages.length, 1, 'a page without an id or not an object is dropped');
  eq(bd.pages[0].widgets.map(w => w.id), ['a', 'b'], 'an invalid widget is dropped');
  ok(!overlaps(bd.pages[0]), 'stored overlaps are reflowed');
  eq(bd.pages[0].filters, { wbs: 'X', phase: 'All', responsible: 'All', period: 'month' }, 'filters normalized');
  eq(B.boardsOf(undefined), { pages: [] }, 'no ext.DASH: no pages');
  const mem = new Map(), storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
  eq(B.readPersonal(storage, 'DEMO-RIV'), null, 'no personal copy yet');
  B.writePersonal(storage, 'DEMO-RIV', bd);
  B.writePersonal(storage, 'OTHER', { pages: [] });
  eq(B.readPersonal(storage, 'DEMO-RIV'), bd, 'the personal copy reads back for its project');
  eq(B.readPersonal(storage, 'OTHER'), { pages: [] }, 'another project keeps its own');
  ok(mem.has(B.PERSONAL_KEY), 'stored under ' + B.PERSONAL_KEY);
  // per user too (DSH-006, D4): a signed-in user has their own copy; the local user reads the copies made before accounts
  eq(B.readPersonal(storage, 'DEMO-RIV', 'local'), bd, 'the local user reads the copy kept by project code');
  eq(B.readPersonal(storage, 'DEMO-RIV', 'u1'), null, 'another user has no copy of this project');
  B.writePersonal(storage, 'DEMO-RIV', { pages: [] }, 'u1');
  eq(B.readPersonal(storage, 'DEMO-RIV', 'u1'), { pages: [] }, 'the user reads their own copy back');
  eq(B.readPersonal(storage, 'DEMO-RIV'), bd, 'the local copy is untouched by another user');
  eq(B.readPersonal(storage, 'OTHER', 'u1'), null, 'per user and per project');
  B.writePersonal(storage, 'DEMO-RIV', null, 'u1');
  ok(B.readPersonal(storage, 'DEMO-RIV', 'u1') === null && B.readPersonal(storage, 'DEMO-RIV') !== null, 'deleting a user copy leaves the others');
  mem.set(B.PERSONAL_KEY, '{not json'); eq(B.readPersonal(storage, 'DEMO-RIV'), null, 'a broken store reads as no copy');
  eq(B.readPersonal({ getItem: () => { throw new Error('blocked'); } }, 'X'), null, 'a blocked storage reads as no copy');
}

console.log('values table (DSH-009, XLSX / CSV) and drill-down (DSH-005)');
{
  const res = { series: [{ name: 'Cost', pts: [{ t: 0, v: 1.5 }, { t: 7, v: 2 }] }, { name: 'Base', pts: [{ t: 7, v: 3 }] }], unit: 'k' };
  eq(B.tableOf(res, (t) => 'd' + t), { head: ['Period', 'Cost (k)', 'Base (k)'], rows: [['d0', 1.5, null], ['d7', 2, 3]], marks: [{ t0: 0, t1: 7 }, { t0: 7, t1: 14 }] }, 'time series: one row per period, one column per series, each row its period for drill-down');
  const lt = B.tableOf({ series: [{ name: 'n', pts: [{ t: 0, v: 4, label: 'Active' }] }], unit: '' }, String);
  eq([lt.rows, lt.marks], [[['Active', 4]], [{ label: 'Active' }]], 'labelled points: the label is the row name and its drill-down mark');
  eq(B.tableOf({ series: [], unit: '', text: 'hello' }, String), { head: ['Text'], rows: [['hello']], marks: [{}] }, 'a notes tile: its text');
  const P = E.buildConstruction(), cpm = E.solveCPM(P);
  const crit = P.activities.filter(a => cpm.TF[a.id] === 0).map(a => a.id).sort();
  eq(B.drillIds(P, cpm, { query: { source: 'float' } }, { label: '0d (critical)' }).sort(), crit, 'the critical float bar lists exactly the critical activities');
  eq(B.drillIds(P, cpm, { query: { source: 'activities', measure: 'wbs' } }, { label: 'Envelope' }).sort(), P.activities.filter(a => a.wbs === 'Envelope').map(a => a.id).sort(), 'a WBS bar lists that WBS');
  const t0 = 10, t1 = 17, wk = B.drillIds(P, cpm, { query: { source: 'resource', ids: ['EXC'] } }, { t0, t1 });
  eq(wk.sort(), P.activities.filter(a => (a.req || {}).EXC > 0 && cpm.S[a.id] < t1 && cpm.F[a.id] > t0).map(a => a.id).sort(), 'a resource column lists the activities booking it in that period');
  eq(B.drillIds(P, cpm, { query: { source: 'dcma' } }, { label: 'Pass' }), null, 'a source without activities behind a mark: no drill-down');
}

console.log('agentSlot (canvas D11: a new agent widget goes under the KPI strip)');
{
  let p = B.newPage([], 'X');
  eq(B.agentSlot(p), { x: 0, y: 0 }, 'an empty page: the first row');
  p = B.addWidget(p, desc('h', 'histogram', { x: 0, y: 0, w: 6, h: 4 }));
  eq(B.agentSlot(p), { x: 0, y: 4 }, 'no KPI strip: the first free row');
  p = B.addWidget(p, desc('k1', 'kpi', { x: 0, y: 0, w: 6, h: 2 })); p = B.addWidget(p, desc('k2', 'kpi', { x: 6, y: 0, w: 6, h: 2 }));
  eq(B.agentSlot(p), { x: 0, y: 2, w: 12 }, 'a KPI strip: the row under it, full width');
  const q = B.addWidget(p, desc('new', 'banana'), B.agentSlot(p));
  eq(L(q).find(r => r[0] === 'new'), ['new', 0, 2, 12, 4], 'addWidget puts it there');
  ok(L(q).find(r => r[0] === 'h')[2] === 6 && !overlaps(q), 'the tiles below move down, nothing overlaps');
}

console.log('ghostOf (canvas D11: an open agent proposal drawn on the board)');
{
  let p = B.newPage([], 'X');
  p = B.addWidget(p, desc('a', 'histogram', { x: 0, y: 0, w: 6, h: 4 })); p = B.addWidget(p, desc('b', 'pie', { x: 6, y: 0, w: 6, h: 4 }));
  const dashOf = (page) => ({ boards: { pages: [page] } }), kinds = (g) => Object.fromEntries(Object.entries(g.marks).filter(([, k]) => k));
  const add = B.addWidget(p, desc('n', 'banana'), { x: 0, y: 0, w: 12 }), g = B.ghostOf(p, dashOf(add), 'n');
  eq(kinds(g), { n: 'add' }, 'an add: the new widget is the ghost; the tiles it pushes down are not marked');
  eq(L(g.page), L(add), 'the page is drawn as the proposal leaves it');
  const rm = B.ghostOf(p, dashOf(B.removeWidget(p, 'b')), 'b');
  ok(kinds(rm).b === 'remove' && L(rm.page).some(r => r[0] === 'b' && r[1] === 6), 'a remove: the tile stays in its cell, marked');
  eq(kinds(B.ghostOf(p, dashOf(B.moveWidget(p, 'a', 0, 5)), 'a')), { a: 'move' }, 'a move: the moved tile is marked at its new cell');
  eq(kinds(B.ghostOf(p, dashOf({ ...p, widgets: p.widgets.map(w => (w.id === 'a' ? { ...w, form: 'line' } : w)) }), 'a')), { a: 'change' }, 'a changed widget');
  eq(B.ghostOf(p, dashOf(p), 'a'), null, 'nothing changes on this page: no ghost');
  eq(B.ghostOf(p, dashOf({ ...add, id: 'B9' }), 'n'), null, 'a proposal for another page: no ghost here');
  eq(B.ghostOf(p, dashOf(B.setFilters(add, { period: 'month' })), 'n').page.filters, p.filters, 'the page keeps the filters on screen');
  // a proposal that makes a new page (create_from_template, the first widget on an empty board): the "Proposed page" preview tab
  const np = { ...add, id: 'B9', title: 'Executive' }, prop = { boards: { pages: [p, np] } };
  eq(B.proposedPage({ pages: [p] }, prop, 'B9'), np, 'a page the board does not have yet is the proposed page');
  eq(B.proposedPage({ pages: [p] }, prop, 'B1'), null, 'a proposal on a page the board has: no preview page (the ghost tiles show it)');
  eq(B.proposedPage({ pages: [p] }, prop, undefined), null, 'no page named: none');
  const gp = B.ghostOf({ ...np, widgets: [] }, prop, null);
  ok(gp.page.widgets.length === np.widgets.length && Object.values(gp.marks).every(k => k === 'add'), 'its ghost: every proposed widget marked as an add');
}

console.log('setWidget (canvas D04: the widget editor from a tile)');
{
  let p = B.newPage([], 'X');
  p = B.addWidget(p, desc('a', 'histogram', { x: 0, y: 0, w: 6, h: 4 })); p = B.addWidget(p, desc('b', 'pie', { x: 6, y: 0, w: 6, h: 4 }));
  const n = B.setWidget(p, 'a', { ...desc('zz', 'line', { x: 3, y: 9, w: 2, h: 2 }), title: 'New title' });
  eq(n.widgets.map(w => [w.id, w.form, w.title]), [['a', 'line', 'New title'], ['b', 'pie', 'b']], 'the edited description replaces the widget, keeping its id');
  eq(L(n), L(p), 'and its cell: the editor never moves a tile');
  ok(B.setWidget(p, 'a', { id: 'a', form: 'nope', query: {} }) === p, 'an invalid description is refused, the page unchanged');
  ok(B.setWidget(p, 'missing', desc('missing')) === p, 'an unknown widget: the page unchanged');
}

console.log('ragOf (DSH-012, one rule for the tiles and the agent)');
{
  const th = [{ at: 0.9, below: 'red' }, { at: 0.95, below: 'amber' }, { at: 1.2, above: 'amber' }];
  eq([B.ragOf(0.85, th), B.ragOf(0.92, th), B.ragOf(1, th), B.ragOf(1.3, th), B.ragOf(1, undefined)], ['red', 'amber', null, 'amber', null], 'the worst threshold a value crosses');
}

console.log('\n' + n + ' passed');
