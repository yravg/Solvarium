// DSH step 3 (DSH-010, DSH-014, DSH-C01): a Gantt pane can be a widget description. A description pane draws the same values as the built-in
// pane it describes, the 4-pane cap is gone for description panes, a Spider Mode (ext.SPMODES) loads its panes, and "Place in dashboard" writes
// the description as a board widget through the ext writer (one undo step). Node, no browser; the real ganttVals is bundled on a stub app.
// Usage: node scripts/test-dashboard-panes.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { normalizeSettings } from '../src/analysis/gantt/settings.js';
import { paneEdit, MAX_PANES, paneShapes } from '../src/analysis/gantt/diagrams.js';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { costPanel, workloadPanel } from '../src/analysis/gantt/resource.ts';
import { evaPane } from '../src/workspace/logic/ganttPanes.js';
import { normalizeDescription } from '../src/dashboard/describe.js';
import { CATALOGUE } from '../src/dashboard/catalogue.ts';
import { ganttSvg } from '../src/analysis/gantt/svgExport.ts';
import { paneKey, builtinDescription, descPaneResult, modesOf, modeSettings, placeInDashboard, placedWidgets, stackPanes } from '../src/dashboard/panes.js';
import { priceProject, emptyInputs } from '../src/analysis/timecost/costs.js';
import { ganttLayoutActions } from '../src/state/ganttLayouts.ts';
import { workspaceActions } from '../src/state/workspace.ts';
import { createSession, memFs } from '../src/workspace/logic/cmdSession.js';
import { entryOf } from '../src/workspace/logic/cmdRegistry.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m) => { assert.ok(Math.abs(a - b) < 1e-6, m + ' (' + a + ' vs ' + b + ')'); n++; };
const here = dirname(fileURLToPath(import.meta.url)), srcDir = (f) => join(here, '../src', f).replace(/\\/g, '/');
const START = '2024-07-15', DAY0 = Date.UTC(2024, 6, 15), DAY = 86400000;
const samePts = (a, b, m) => { eq(a.pts.length, b.pts.length, m + ': same number of points'); a.pts.forEach((q, i) => { eq(q.t, b.pts[i].t, m + ' t ' + i); near(q.v, b.pts[i].v, m + ' v ' + i); }); };

console.log('native Node import: Gantt layout actions use the current TypeScript modules');
{
  const app = { ...ganttLayoutActions, _gtUser: 'planner', project: { key: 'demo-project' }, _custom: { proj: { id: 'filed-project' } } };
  eq(app.gtScope(), { user: 'planner', project: 'filed-project' }, 'real Gantt layout actions retain the filed project scope');
}

// ---------------------------------------------------------------- the construction demo with a real cost plan (as test-dashboard.mjs)
const P = { ...E.buildConstruction(), ext: {} };
const cpm = E.solveCPM(P);
const rate = Object.fromEntries(P.resources.map(r => [r.id, r.rate || 0]));
const lumpSums = P.activities.map(a => ({ act: a.id, amount: Object.entries(a.req || {}).reduce((s, [k, u]) => s + u * (rate[k] || 0) * a.dur, 0) / 1000 })).filter(l => l.amount > 0);
const priced = priceProject(P, cpm, { ...emptyInputs(), lumpSums }, null).per;
const win = Math.max(1, Math.ceil(cpm.makespan));
const ctx = { priced, startIso: START, day0: DAY0, usage: cpm.usage, win };
const gs0 = normalizeSettings({});
let SPMODES035 = null; // the synthetic Mode 035 (set in the Mode block, placed in the Place block)

console.log('value equality: a description pane draws the built-in pane\'s points');
{
  const cost = builtinDescription('cost', gs0, P);
  ok(normalizeDescription(cost).ok, 'the cost pane as a description is valid');
  samePts(descPaneResult(P, cpm, cost, ctx).series[0], costPanel(P, cpm, priced, false).series[0], 'cost per day');
  samePts(descPaneResult(P, cpm, builtinDescription('scurve', gs0, P), ctx).series[0], costPanel(P, cpm, priced, true).series[0], 'cumulative cost');
  samePts(descPaneResult(P, cpm, builtinDescription('workload', gs0, P), ctx).series[0], workloadPanel(P, cpm.usage, win, '', 'units', false).series[0], 'workload (first resource, units)');
  const gsH = normalizeSettings({ histMode: 'hours', histCentre: true });
  samePts(descPaneResult(P, cpm, builtinDescription('workload', gsH, P), ctx).series[0], workloadPanel(P, cpm.usage, win, '', 'hours', true).series[0], 'workload (centre, hours)');
  const eva = descPaneResult(P, cpm, builtinDescription('eva', gs0, P), ctx), ref = evaPane(P, cpm, priced, { startIso: START, day0: DAY0 });
  eq(eva.series.map(s => s.name), ref.series.map(s => s.name), 'EVA: the same series as the Gantt EVA pane');
  samePts(eva.series[0], ref.series[0], 'EVA PV');
  for (const k of ['cost', 'scurve', 'eva', 'acwp', 'workload', 'overload', 'trend', 'trendscen', 'trendprob', 'trendmc', 'material', 'userfield', 'cashflow'])
    ok(normalizeDescription(builtinDescription(k, gs0, P)).ok, 'every built-in pane has a valid description: ' + k);
  eq(paneKey('cost'), 'cost', 'a built-in pane keeps its key');
  eq(paneKey({ desc: cost }), 'd:' + cost.id, 'a description pane is keyed by its id');
}

// ---------------------------------------------------------------- the real ganttVals (state/ganttView.js) on a stub app
const tmp = mkdtempSync(join(here, '../node_modules/.sm-dashpanes-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const entry = join(tmp, 'gv.js'), out = join(tmp, 'gv.mjs');
writeFileSync(entry, `export { ganttViewActions } from ${JSON.stringify(srcDir('state/ganttView.js'))}; export { PaneStrip } from ${JSON.stringify(srcDir('views/GanttDiagrams.jsx'))};`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent',
  loader: { '.png': 'empty', '.svg': 'empty', '.woff2': 'empty' }, plugins: [{ name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } }] });
const { ganttViewActions, PaneStrip } = await import(pathToFileURL(out).href);
const noop = () => {};
const gantt = (p, g) => {
  const c = E.solveCPM(p), dd = { S: c.S, F: c.F, makespan: c.makespan, usage: c.usage, overloads: [], kind: 'cpm', partial: null, res: c };
  const app = { ...ganttViewActions, E, project: p, baseline: c, leveled: null, changeBaseline: null, state: { tab: 'gantt', gantt: g, selection: null, startDate: START },
    startUTC: () => DAY0, fmtDate: (d) => new Date(DAY0 + d * DAY).toISOString().slice(0, 10), calcStamp: () => 'stamp', minuteView: () => null, whyReasons: () => null,
    gtEditApi: ({ fvs }) => ({ fvs }), gtChangeTrack: () => null, gtReduced: () => false, ganttPanelVals: () => ({}), cpmForView: () => c, setState: noop, gtSet: noop, gtToggleIn: noop, gtCostPlan: () => priced };
  return app.ganttVals({ crash: null, dd, geom: { crit: new Set(c.critical) }, overN: 0, p, playback: null, spanShown: c.makespan, st: app.state, unit: 'wd', sdv: null }).gtv;
};

console.log('ganttVals: a description pane on the Gantt timescale');
{
  const cost = builtinDescription('cost', gs0, P);
  const v = gantt(P, { panels: ['cost', { desc: cost }], links: false });
  eq(v.gtPanels.map(q => q.key), ['cost', 'd:' + cost.id], 'the built-in and the description pane are both drawn, in order');
  const [a, b] = v.gtPanels;
  eq(b.paths.map(q => q.d), a.paths.map(q => q.d), 'the same path on the same x scale (day x px per day)');
  eq(b.axis.map(t => t.y), a.axis.map(t => t.y), 'the same y axis');
  ok(b.title === cost.title && !b.note, 'the description pane shows its title and no note');
  ok(typeof b.onPlace === 'function' && typeof a.onPlace === 'function', 'every pane offers Place in dashboard');
  const eight = Array.from({ length: 8 }, (_, i) => ({ desc: { ...cost, id: 'p' + i, title: 'Pane ' + (i + 1) } }));
  const s8 = normalizeSettings({ panels: eight });
  eq(s8.panels.length, 8, 'normalizeSettings keeps 8 description panes (no cap, DSH-014)');
  eq(gantt(P, { panels: eight, links: false }).gtPanels.length, 8, 'ganttVals draws all 8');
  eq(normalizeSettings({ panels: ['cost', { desc: { id: 'x' } }, { desc: cost }, 'bogus'] }).panels.map(paneKey), ['cost', 'd:' + cost.id], 'an invalid description and an unknown key drop');
  const add = paneEdit(s8, false, 'add', { ...cost, id: 'p8' });
  eq(add.panels.length, 9, 'paneEdit add: a ninth description pane is accepted');
  const re = paneEdit(s8, false, 'add', { ...cost, id: 'p3', title: 'Edited' }); // D04 "Show on Gantt as a pane" after the widget editor changed it
  ok(re.panels.length === 8 && re.panels[3].desc.title === 'Edited', 'paneEdit add of a pane already shown: replaced in place, not added twice');
  eq(paneEdit(normalizeSettings({ panels: ['cost', 'scurve', 'eva', 'workload', ...eight] }), false, 'toggle', 'trend').panels.filter(x => typeof x === 'string').length, MAX_PANES, 'built-in panes keep their cap of ' + MAX_PANES);
  eq(paneEdit(s8, false, 'toggle', 'd:p3').panels.map(paneKey), eight.filter((_, i) => i !== 3).map(paneKey), 'closing a description pane removes it by key');
  eq(paneEdit(s8, false, 'move', { key: 'd:p0', d: 1 }).panels.slice(0, 2).map(paneKey), ['d:p1', 'd:p0'], 'moving a description pane');
}

// ---------------------------------------------------------------- Spider Modes (synthetic ext.SPMODES, no client data)
console.log('Mode pick: ext.SPMODES loads the Gantt layout bits and the panes');
{
  const pane = (id, title, centre) => ({ v: 1, id, title, form: 'histogram', query: { source: 'cost', split: 'costCentre', ids: [centre], owner: { type: 'project' }, period: 'week' }, options: { followFilters: true } });
  const SPMODES = { modes: [
    { code: '001', name: '001 EAP by work location', gantt: { columns: [{ field: 'Name', width: 168, flag: -1 }], filters: [], sort: null, scale: {} }, panes: [] },
    { code: '035', name: '035 Project cost histogram', gantt: { columns: [{ field: 'BSC', width: 49, flag: -1 }, { field: 'Name', width: 168, flag: -1 }, { field: 'DurSumD', width: 60, flag: -1 }], filters: [], sort: null, scale: { unit: 4688, begin: DAY0 / 1000, end: DAY0 / 1000 + 120 * 86400 } },
      panes: [pane('035-1', 'TOTAL', 'T'), pane('035-2', 'INDIRECT', 'I'), pane('035-3', 'DIRECT', 'D'), { id: 'junk', form: 'nope' }] },
    null, 'x', { code: '999' },
  ] };
  ok(modesOf(P).length === 0, 'no ext.SPMODES: no Modes');
  ok(modesOf({ ...P, ext: { SPMODES: 'broken' } }).length === 0, 'a broken ext.SPMODES: no Modes, no throw');
  const SP0 = { ...P, ext: { SPMODES } }, modes = modesOf(SP0);
  SPMODES035 = { modes: [SPMODES.modes[1]] };
  eq(modes.map(m => m.code), ['001', '035'], 'the Modes read defensively (junk rows drop)');
  eq(modes[1].panes.map(d => d.id), ['035-1', '035-2', '035-3'], 'an invalid pane description drops');
  const patch = modeSettings(modes[1]);
  eq(patch.panels.map(paneKey), ['d:035-1', 'd:035-2', 'd:035-3'], 'picking Mode 035 loads its 3 panes');
  eq([patch.diagrams, patch.layoutId, patch.fieldCols, patch.rangeFrom, patch.rangeTo], [true, 'm:035', ['BSC', 'DurSumD'], START, '2024-11-12'], 'and its Gantt bits: columns (the fixed Name dropped), the scale range');
  eq(normalizeSettings(patch).panels.length, 3, 'the panes survive normalizeSettings');
  eq(modeSettings(modes[0]).panels, [], 'a Gantt-only Mode loads no panes');
  eq([modeSettings({ ...modes[0], gantt: { columns: 'x', scale: { begin: 1e20, end: -5 } } }).rangeFrom, modeSettings({ ...modes[0], gantt: null }).fieldCols], [null, []], 'an out-of-range scale or a broken Gantt part maps to nothing, no throw');
  // with Spider cost centres: TOTAL / INDIRECT / DIRECT, TOTAL = INDIRECT + DIRECT at every week
  const acts = P.activities.filter(a => priced[a.id]);
  const fileRows = { costCenters: [{ Code: 'T', Name: 'TOTAL' }, { Code: 'I', Name: 'INDIRECT' }, { Code: 'D', Name: 'DIRECT' }],
    activitiesCenters: acts.flatMap((a, i) => { const tot = priced[a.id].td || 10, ind = i % 3 ? tot * 0.25 : 0; return [{ OperCode: a.id, CentCode: 'T', Total: String(tot) }, { OperCode: a.id, CentCode: 'I', Total: String(ind) }, { OperCode: a.id, CentCode: 'D', Total: String(tot - ind) }]; }) };
  const SP = { ...SP0, spiderSource: { fileRows } };
  const res = modes[1].panes.map(d => descPaneResult(SP, cpm, d, ctx));
  eq(res.map(r => r.series.map(s => s.name)), [['TOTAL'], ['INDIRECT'], ['DIRECT']], 'with cost centres: one centre per pane');
  res[0].series[0].pts.forEach((q, i) => near(q.v, res[1].series[0].pts[i].v + res[2].series[0].pts[i].v, 'week ' + i + ': TOTAL = INDIRECT + DIRECT'));
  const v = gantt(SP, { ...patch, links: false });
  eq(v.gtPanels.map(q => q.title), ['TOTAL', 'INDIRECT', 'DIRECT'], 'ganttVals draws the three Mode 035 panes');
  const bare = descPaneResult(SP0, cpm, modes[1].panes[0], ctx);
  ok(bare.series.length === 1 && /cost centres/.test(bare.note), 'without cost centres: the TOTAL pane and the note from evaluateQuery');

  // gap 1 (D05): a histogram pane draws bars per period on the Gantt x scale, at the heights of its points
  const ppd = v.gtPpd;
  v.gtPanels.forEach((pn, k) => {
    const pts = res[k].series[0].pts, bars = pn.bars || [];
    eq(bars.length, pts.length, pn.title + ': one bar per week');
    ok(pn.paths[0].bar === true, pn.title + ': the bar series draws no line');
    const ys = pn.paths[0].d.split(' ').map(s => +s.split(',')[1]);
    bars.forEach((b, i) => { ok(b.x >= pts[i].t * ppd && b.x + b.w <= (pts[i + 1] ? pts[i + 1].t : pts[i].t + 7) * ppd + 1e-9, pn.title + ' bar ' + i + ' inside its week'); near(b.y, Math.min(ys[i], pn.h - 6), pn.title + ' bar ' + i + ' top = the point'); });
  });
  // gap 2 (D05): the Mode's panes share source and period -> one stacked tile; TOTAL (= the sum of the others) is a dashed line, not a stack
  const [tile] = stackPanes(modes[1].panes, modes[1].name);
  ok(stackPanes(modes[1].panes).length === 1 && normalizeDescription(tile).ok, 'the three panes become one valid tile');
  eq([tile.form, tile.title, tile.query.source, tile.query.split, tile.query.period, tile.query.ids], ['stacked', '035 Project cost histogram', 'cost', 'costCentre', 'week', ['T', 'I', 'D']], 'stacked, named after the Mode, the centres of every pane');
  const tr3 = descPaneResult(SP, cpm, tile, ctx);
  eq(tr3.series.map(s => [s.name, !!s.dash]), [['TOTAL', true], ['INDIRECT', false], ['DIRECT', false]], 'the tile: TOTAL dashed (a line), INDIRECT and DIRECT stack');
  tr3.series.forEach((s, i) => samePts(s, res[i].series[0], 'the tile has the values of pane ' + (i + 1)));
  // the same tile as a Gantt pane: the stack top is the TOTAL line at every week
  const st = gantt(SP, { panels: [{ desc: tile }], links: false }).gtPanels[0];
  const totY = st.paths[0].d.split(' ').map(s => +s.split(',')[1]), tops = new Map();
  for (const b of st.bars) tops.set(b.t, Math.min(tops.get(b.t) ?? Infinity, b.y));
  eq([st.paths.map(q => !!q.bar), st.bars.length], [[false, true, true], 2 * tr3.series[1].pts.length], 'stacked pane: INDIRECT + DIRECT bars, TOTAL a line');
  tr3.series[0].pts.forEach((q, i) => near(tops.get(q.t), totY[i], 'week ' + i + ': stack top = TOTAL'));
  eq(stackPanes([modes[1].panes[0], { ...modes[1].panes[1], query: { ...modes[1].panes[1].query, period: 'day' } }]).length, 2, 'another period: one widget per pane');
  const owners = modes[1].panes.map((d, i) => ({ ...d, query: { ...d.query, ids: ['T'], owner: { type: 'phase', id: 'PH' + i } } }));
  eq(stackPanes(owners).length, 3, 'panes that differ by owner (one query cannot hold them): one widget per pane');
  eq(stackPanes([builtinDescription('cost', gs0, P), builtinDescription('scurve', gs0, P)]).length, 2, 'built-in panes are not stacked');
  eq(stackPanes([modes[1].panes[0]]).length, 1, 'one pane stays one widget');
  eq(stackPanes([modes[1].panes[0], { ...modes[1].panes[1], query: { split: 'costCentre', ...modes[1].panes[1].query } }]).length, 1, 'the same query with its keys in another order still stacks');
  const twin = { costCenters: [{ Code: 'X', Name: 'X' }, { Code: 'Y', Name: 'Y' }, { Code: 'Z', Name: 'Z' }], activitiesCenters: acts.flatMap(a => ['X', 'Y'].map(c => ({ OperCode: a.id, CentCode: c, Total: '5' }))) };
  ok(descPaneResult({ ...SP0, spiderSource: { fileRows: twin } }, cpm, { ...tile, query: { ...tile.query, ids: ['X', 'Y', 'Z'] } }, ctx).series.every(s => !s.dash), 'X = Y with Z empty: no centre is taken for a total');
  // gap 3: ScaleUnit is seconds per pixel (docs/plans/spider-gantt-parity.prd.md) -> the nearest of day / week / month
  eq([patch.zoom, patch.ppd], ['day', null], 'ScaleUnit 4688 s/px (18.4 px a day) -> the day zoom');
  eq([86400 / 7, 86400 / 2.8, 86400 / 0.4, 86400 / 60].map(unit => modeSettings({ ...modes[1], gantt: { scale: { unit } } }).zoom), ['week', 'month', 'month', 'day'], 'other scales: week, month, clamped to day / week / month');
  for (const unit of [null, 0, -5, 'x', Infinity]) ok(!('zoom' in modeSettings({ ...modes[1], gantt: { scale: { unit } } })), 'no zoom from ScaleUnit ' + unit);
  // gap 4 (D05): the pane strip above the Gantt: Mode picker, + Pane, "Panes N · no cap", Place in dashboard
  const appS = { project: SP, state: { gantt: { layoutId: 'm:035' } }, gtLayouts: () => [], gtPlacePanes: noop, gtApplyMode: noop, gtApplyLayout: noop };
  const html = renderToStaticMarkup(React.createElement(PaneStrip, { v: { ...v, gtDiagrams: { panes: patch.panels, on: true, spider: false, edit: noop } }, app: appS }));
  for (const id of ['gantt-pane-strip', 'gantt-pane-mode', 'gantt-pane-add', 'gantt-pane-count', 'gantt-place-dashboard']) ok(html.includes('data-testid="' + id + '"'), 'the strip has ' + id);
  ok(/Panes 3 · no cap/.test(html) && />\+ Pane</.test(html), 'the chip and + Pane read as D05');
  ok(html.indexOf('gantt-pane-mode') < html.indexOf('gantt-pane-add') && html.indexOf('gantt-pane-count') < html.indexOf('gantt-place-dashboard'), 'in D05 order');
  eq(renderToStaticMarkup(React.createElement(PaneStrip, { v: { ...v, gtDiagrams: { panes: [], on: true, spider: false, edit: noop } }, app: { ...appS, project: P } })), '', 'no pane and no Mode: no strip (the toolbar Diagrams menu adds the first pane)');
}

console.log('draw by form: paneShapes');
{
  const s = (name, vs, extra) => ({ name, color: '#000000', pts: vs.map((v, t) => ({ t: t * 7, v })), ...extra });
  const flow = paneShapes('flow', [s('Balance', [5, -5, 0])], 2, 100, [-5, 5]);
  eq([flow.bars.length, flow.bars[0].y + flow.bars[0].h, flow.bars[1].y], [3, 50, 50], 'flow: a positive bar ends on the zero line, a negative one starts there');
  ok(flow.bars[1].h > 0 && flow.bars[2].h <= 0.5, 'flow: below zero has height, zero is a hairline');
  const ban = paneShapes('banana', [s('Early', [0, 6, 10]), s('Late', [0, 2, 10])], 2, 100, [0, 10]);
  ok(!ban.bars.length && /^M.*Z$/.test(ban.band) && ban.band.split('L').length === 6, 'banana: lines and the band between its two curves');
  // the SVG export draws the same band as the screen (state/ganttView.js export model -> analysis/gantt/svgExport.js)
  const bdesc = CATALOGUE.find(r => r.id === 'C08').description, bv = gantt(P, { panels: [{ desc: { ...bdesc, id: 'ban' } }], links: false });
  const scr = bv.gtPanels[0].band, mdl = bv.gtBuildModel().panels[0], svg = ganttSvg(bv.gtBuildModel());
  ok(scr && /^M.*Z$/.test(scr.d), 'a banana pane draws its band on screen');
  eq(mdl.band, scr, 'the export model carries the same band');
  ok(svg.includes('d="' + scr.d + '" fill="' + scr.color + '" fill-opacity="0.15"'), 'the SVG export draws the band, the same path and colour at the screen opacity');
  eq(paneShapes('line', [s('A', [1, 2])], 2, 100, [0, 2]).bars, [], 'line: no bars');
  const hs = paneShapes('histogram', [s('Load', [1, 2]), s('Capacity', [3, 3], { dash: '4 3' })], 2, 100, [0, 3]);
  eq([hs.bars.length, [...hs.barred]], [2, [0]], 'histogram: the dashed capacity stays a line');
  const two = paneShapes('histogram', [s('A', [1, 1]), s('B', [1, 1])], 2, 100, [0, 1]);
  ok(two.bars[0].x + two.bars[0].w <= two.bars[2].x + 1e-9 && two.bars[2].t === 0, 'two bar series sit side by side in their period');
  const stk = paneShapes('stacked', [s('A', [4, 1]), s('B', [6, 1])], 2, 100, [0, 6]);
  eq(stk.range, [0, 10], 'stacked: the range reaches the top of the stack');
}

// ---------------------------------------------------------------- Place in dashboard
console.log('Place in dashboard: a valid widget through the ext writer, one undo step');
{
  const cost = builtinDescription('cost', gs0, P), cum = builtinDescription('scurve', gs0, P);
  const d1 = placeInDashboard(undefined, [cost]);
  const w = d1.boards.pages[0].widgets;
  ok(w.length === 1 && normalizeDescription(w[0]).ok, 'the widget is a valid description');
  eq(w[0].layout, { x: 0, y: 0, w: 6, h: 4 }, 'it gets a layout on the 12-column grid');
  eq(w[0].query, cost.query, 'the same query as the pane');
  const d2 = placeInDashboard({ pages: [{ id: 'P1', name: 'Old', elements: [] }], zoom: 1, boards: d1.boards }, [cost, cum]);
  eq(d2.boards.pages[0].widgets.map(x => [x.id, x.layout.x, x.layout.y]), [[cost.id, 0, 0], [cost.id + '-2', 0, 4], [cum.id, 6, 4]], 'later widgets go to the first free row; a repeated id gets a suffix');
  eq([d2.pages, d2.zoom], [[{ id: 'P1', name: 'Old', elements: [] }], 1], 'the custom pages of ext.DASH stay as they were');
  eq(placedWidgets({ ext: { DASH: d2 } }).length, 3, 'placedWidgets reads them back');
  // the app path: gtPlacePanes -> api.setExt('DASH') -> wsSetExt (undo snapshot)
  const app = { ...workspaceActions, project: P, state: { role: 'planner', gantt: { panels: ['cost'] }, editRev: 0 }, setState(f) { const o = typeof f === 'function' ? f(this.state) : f; this.state = { ...this.state, ...o }; },
    pushUpdate: noop, toastUndo: noop, snapUndo(label) { this._undo = { project: this.project, label }; }, undo() { this.project = this._undo.project; this._undo = null; } };
  Object.assign(app, ganttLayoutActions);
  const { makeApi } = await import('../src/workspace/api.js');
  app.wsApi = () => makeApi(app);
  const r = app.gtPlacePanes(['cost', { desc: cum }]);
  ok(r && r.ok, 'gtPlacePanes writes');
  eq(placedWidgets(app.project).map(x => x.query), [cost.query, cum.query], 'both panes are on the board');
  ok(app._undo && /dashboard/i.test(app._undo.label), 'one undo snapshot, labelled');
  app.undo();
  eq(placedWidgets(app.project), [], 'undo removes the placed widgets');
  // the script command now has a real effect: place every pane of the Gantt
  // gap 2: Place in dashboard of a Mode whose panes share source and period writes one stacked tile, full width (D05)
  app.project = { ...P, ext: { SPMODES: SPMODES035 } }; app.state.gantt = { layoutId: 'm:035' }; app.gtApplyMode('035');
  ok(app.gtPlacePanes().ok, 'Place in dashboard with Mode 035');
  eq(placedWidgets(app.project).map(x => [x.form, x.title, x.query.ids.join(), x.layout.w]), [['stacked', '035 Project cost histogram', 'T,I,D', 12]], 'one stacked tile named after the Mode, the whole row');
  app.undo();
  ok(app.gtPlacePanes([app.state.gantt.panels[1]], ['INDIRECT']).ok && placedWidgets(app.project).length === 1 && placedWidgets(app.project)[0].form === 'histogram', 'the pane button still places that one pane');
  const sm = createSession({ E, project: { ...P, ext: { SPMODES: SPMODES035 } }, startDate: START, fs: memFs(), user: 't', role: 'planner', gantt: app.state.gantt });
  eq(sm.run('PROJGANTTPLACEDIAGRAMSTODASHBOARD (Gantt);').exit, 0, 'the command places a Mode too');
  eq(placedWidgets(sm.project()).map(x => [x.form, x.title]), [['stacked', '035 Project cost histogram']], 'as the same stacked tile');
  ok(entryOf('PROJGANTTPLACEDIAGRAMSTODASHBOARD').status === 'implemented', 'PROJGANTTPLACEDIAGRAMSTODASHBOARD is bound');
  const s = createSession({ E, project: P, startDate: START, fs: memFs(), user: 't', role: 'planner', gantt: { panels: ['cost', { desc: cum }] } });
  const rr = s.run('PROJGANTTPLACEDIAGRAMSTODASHBOARD (Gantt);');
  eq(rr.exit, 0, 'the command runs: ' + JSON.stringify(rr.log.map(e => e.message)));
  eq(placedWidgets(s.project()).map(x => x.query), [cost.query, cum.query], 'it places every pane of the Gantt');
  const none = createSession({ E, project: P, startDate: START, fs: memFs(), user: 't', role: 'planner' }).run('PROJGANTTPLACEDIAGRAMSTODASHBOARD (Gantt);');
  ok(none.exit !== 0 && /no pane/i.test(none.log[0].message), 'no panes on the Gantt: the command says so');
  const spider = createSession({ E, project: { ...P, spiderSource: { fileRows: {} } }, startDate: START, fs: memFs(), user: 't', role: 'planner' });
  eq(spider.run('PROJGANTTPLACEDIAGRAMSTODASHBOARD (Gantt);').exit, 0, 'a Spider project with no stored panes places Spider\'s default three');
  eq(placedWidgets(spider.project()).map(x => x.query.source), ['eva', 'risk', 'risk'], 'EVA and the two trend panes');
}

console.log('determinism');
{
  const a = JSON.stringify(placeInDashboard(undefined, [builtinDescription('cost', gs0, P)])), b = JSON.stringify(placeInDashboard(undefined, [builtinDescription('cost', gs0, P)]));
  eq(a, b, 'the same panes place the same widgets');
  eq(JSON.stringify(descPaneResult(P, cpm, builtinDescription('eva', gs0, P), ctx)), JSON.stringify(descPaneResult(P, cpm, builtinDescription('eva', gs0, P), ctx)), 'the same pane evaluates the same');
}

console.log('test-dashboard-panes: ' + n + ' checks passed');
