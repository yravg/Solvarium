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
import { paneEdit, MAX_PANES } from '../src/analysis/gantt/diagrams.js';
import { costPanel, workloadPanel } from '../src/analysis/gantt/resource.js';
import { evaPane } from '../src/workspace/logic/ganttPanes.js';
import { normalizeDescription } from '../src/dashboard/describe.js';
import { paneKey, builtinDescription, descPaneResult, modesOf, modeSettings, placeInDashboard, placedWidgets } from '../src/dashboard/panes.js';
import { priceProject, emptyInputs } from '../src/analysis/timecost/costs.js';
import { workspaceActions } from '../src/state/workspace.js';
import { createSession, memFs } from '../src/workspace/logic/cmdSession.js';
import { entryOf } from '../src/workspace/logic/cmdRegistry.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m) => { assert.ok(Math.abs(a - b) < 1e-6, m + ' (' + a + ' vs ' + b + ')'); n++; };
const here = dirname(fileURLToPath(import.meta.url)), srcDir = (f) => join(here, '../src', f).replace(/\\/g, '/');
const START = '2024-07-15', DAY0 = Date.UTC(2024, 6, 15), DAY = 86400000;
const samePts = (a, b, m) => { eq(a.pts.length, b.pts.length, m + ': same number of points'); a.pts.forEach((q, i) => { eq(q.t, b.pts[i].t, m + ' t ' + i); near(q.v, b.pts[i].v, m + ' v ' + i); }); };

// ---------------------------------------------------------------- the construction demo with a real cost plan (as test-dashboard.mjs)
const P = { ...E.buildConstruction(), ext: {} };
const cpm = E.solveCPM(P);
const rate = Object.fromEntries(P.resources.map(r => [r.id, r.rate || 0]));
const lumpSums = P.activities.map(a => ({ act: a.id, amount: Object.entries(a.req || {}).reduce((s, [k, u]) => s + u * (rate[k] || 0) * a.dur, 0) / 1000 })).filter(l => l.amount > 0);
const priced = priceProject(P, cpm, { ...emptyInputs(), lumpSums }, null).per;
const win = Math.max(1, Math.ceil(cpm.makespan));
const ctx = { priced, startIso: START, day0: DAY0, usage: cpm.usage, win };
const gs0 = normalizeSettings({});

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
writeFileSync(entry, `export { ganttViewActions } from ${JSON.stringify(srcDir('state/ganttView.js'))};`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent',
  loader: { '.png': 'empty', '.svg': 'empty', '.woff2': 'empty' }, plugins: [{ name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } }] });
const { ganttViewActions } = await import(pathToFileURL(out).href);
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
  const { ganttLayoutActions } = await import('../src/state/ganttLayouts.js');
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
