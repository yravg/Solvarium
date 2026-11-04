// DFS-008 / DFS-009: tile filters, cross-filter, Switch chart and the format painter on the board (src/dashboard/board.js). Pure Node, no browser,
// construction demo only. Run: npm run test:dash-interact
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as B from '../src/dashboard/board.js';

let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; }; const ok = (c, m) => { assert.ok(c, m); n++; };
const P = E.buildConstruction(), cpm = E.solveCPM(P), env = { project: P, schedule: cpm, ctx: { startIso: '2024-07-15' } }, F = { ...B.DEFAULT_FILTERS };
const opts = B.filterOptions(P), WBS = opts.wbs[1];
const byWbs = { v: 1, id: 'wbs', title: 'Activities by WBS', form: 'ranked', query: { source: 'activities', measure: 'wbs', period: 'project' }, options: { followFilters: true } };
const status = { v: 1, id: 'st', title: 'Status', form: 'pie', query: { source: 'activities', measure: 'status', period: 'project' }, options: { followFilters: true } };
const total = (r) => r.series.reduce((a, s) => a + s.pts.reduce((x, p) => x + p.v, 0), 0);
const all = total(B.evaluateWidget(status, F, env));

console.log('tile filters (format.filter) on top of the page filters');
const inW = P.activities.filter(a => a.wbs === WBS).length;
eq(total(B.evaluateWidget({ ...status, format: { filter: [{ field: 'wbs', op: 'eq', value: WBS }] } }, F, env)), inW, 'a tile filter cuts the activities');
eq(total(B.evaluateWidget({ ...status, format: { filter: [{ field: 'wbs', op: 'ne', value: WBS }] } }, F, env)), all - inW, 'ne keeps the rest');
const crew = opts.responsible[0].value, withCrew = P.activities.filter(a => Object.keys(a.req || {}).some(k => a.req[k] > 0 && k === crew)).length;
eq(total(B.evaluateWidget({ ...status, format: { filter: [{ field: 'responsible', op: 'in', value: [crew] }] } }, F, env)), withCrew, 'responsible matches any crew an activity books');
eq(total(B.evaluateWidget({ ...status, format: { filter: [{ field: 'wbs', op: 'eq', value: WBS }] } }, { ...F, wbs: opts.wbs[2] }, env)), 0, 'page filter and tile filter both apply');
eq(total(B.evaluateWidget({ ...status, options: { followFilters: false }, format: { filter: [{ field: 'wbs', op: 'eq', value: WBS }] } }, { ...F, wbs: opts.wbs[2] }, env)), inW, 'follow filters off: only the tile filter');

console.log('cross-filter: a mark -> a filter of the other tiles');
const x = B.crossOf(byWbs, { label: WBS }, opts);
eq(x, { from: 'wbs', field: 'wbs', value: WBS, label: WBS }, 'a WBS bar filters by WBS');
eq(B.crossOf(byWbs, { label: opts.responsible[1].label }, opts), { from: 'wbs', field: 'responsible', value: opts.responsible[1].value, label: opts.responsible[1].label }, 'a crew label filters by responsible');
eq(B.crossOf(status, { label: 'Not started' }, opts, () => ['A1', 'A2']), { from: 'st', ids: ['A1', 'A2'], label: 'Not started' }, 'any other mark: the activities behind it');
eq(B.crossOf(status, { label: 'x' }, opts, () => []), null, 'no activities: no cross-filter (drill-down instead)');
eq(B.crossOf({ ...byWbs, query: { source: 'milestones', period: 'project' } }, { label: 'Handover' }, opts, () => ['A9']), null, 'a milestone mark drills down');
eq(total(B.evaluateWidget(status, { ...F, cross: x }, env)), inW, 'the other tiles follow the cross-filter');
eq(total(B.evaluateWidget({ ...status, id: 'wbs' }, { ...F, cross: x }, env)), all, 'the clicked tile stays whole');
eq(total(B.evaluateWidget({ ...status, format: { interact: { crossFilter: false } } }, { ...F, cross: x }, env)), all, 'cross-filter off for a tile');
eq(total(B.evaluateWidget(status, { ...F, cross: { from: 'z', ids: [P.activities[0].id], label: 'one' } }, env)), 1, 'an activity set cuts to those activities');
ok(B.sameCross(x, B.crossOf(byWbs, { label: WBS }, opts)) && !B.sameCross(x, null), 'a second click on the same mark is the same filter (it clears)');
eq(B.setFilters({ filters: F }, { cross: x }).filters, F, 'a cross-filter is never stored with the page');

console.log('Switch chart: forms that can draw the query, data kept');
const lab = B.evaluateWidget(byWbs, F, env), ts = { series: [{ name: 'a', pts: [{ t: 0, v: 1 }] }, { name: 'b', pts: [{ t: 0, v: 2 }] }] };
eq(B.switchForms(lab), ['ranked', 'pie', 'histogram', 'table'], 'labelled result');
eq(B.switchForms(ts), ['line', 'histogram', 'stacked', 'scurve', 'banana', 'table', 'kpi'], 'time series (banana needs two curves)');
eq(B.switchForms({ series: [ts.series[0]] }).includes('banana'), false, 'one curve: no banana');
const page = { id: 'p', title: 'P', filters: F, widgets: [{ ...byWbs, layout: { x: 0, y: 0, w: 6, h: 4 } }, { ...status, layout: { x: 6, y: 0, w: 6, h: 4 } }] };
const sw = B.setForm(page, 'wbs', 'pie').widgets[0];
eq([sw.form, sw.query, sw.layout], ['pie', { ...page.widgets[0].query, cumulative: false }, page.widgets[0].layout], 'setForm changes only the form');
ok(B.setForm(page, 'wbs', 'glow') === page, 'an unknown form is refused');

console.log('format painter (DFS-009)');
const src = { ...byWbs, id: 'src', format: { series: { wbs: { color: '#DC2626' } }, legend: { position: 'right' }, labels: { show: true }, tile: { density: 'roomy' }, filter: [{ field: 'wbs', op: 'eq', value: WBS }] }, layout: { x: 0, y: 4, w: 6, h: 4 } };
const pg2 = { ...page, widgets: [...page.widgets, src] };
const names = (w) => [w.id === 'src' ? 'wbs' : w.id === 'st' ? 'status' : 'wbs'];
const one = B.paintFormat(pg2, 'src', ['st'], names), st2 = one.widgets.find(w => w.id === 'st');
eq(st2.format, { series: { status: { color: '#DC2626' } }, labels: { show: true }, legend: { position: 'right' }, tile: { density: 'roomy' } }, 'painted: look copied, series by role (position), no tile filter');
eq([st2.query, st2.layout, st2.title], [{ ...status.query, cumulative: false }, page.widgets[1].layout, status.title], 'data, layout and title unchanged');
const allP = B.paintFormat(pg2, 'src', 'all', names);
ok(allP.widgets.filter(w => w.id !== 'src').every(w => w.format && w.format.legend.position === 'right'), 'paint the whole page');
eq(allP.widgets.find(w => w.id === 'src'), pg2.widgets[2], 'the source is unchanged');
const keepF = B.paintFormat({ ...pg2, widgets: pg2.widgets.map(w => (w.id === 'st' ? { ...w, format: { filter: [{ field: 'wbs', op: 'eq', value: 'X' }] } } : w)) }, 'src', ['st'], names);
eq(keepF.widgets.find(w => w.id === 'st').format.filter, [{ field: 'wbs', op: 'eq', value: 'X' }], 'a target keeps its own tile filter');
ok(B.paintFormat(pg2, 'nope', ['st']) === pg2, 'no source: same page');

console.log('height (options.height) snaps to grid rows');
eq([B.rowsFor(240, { rowH: 60, gap: 8 }), B.rowsFor(60, { rowH: 60, gap: 8 }), B.rowsFor(800, { rowH: 60, gap: 8 })], [4, 1, 13], 'px -> rows');

console.log(`test:dash-interact ${n} passed`);
