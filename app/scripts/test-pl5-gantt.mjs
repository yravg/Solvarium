// PlanLab wave 5 (pl5-gantt): the main Gantt builds a full row only for the rows in view (GNT-017 / IMP-007 / NFR-001).
// Node, no browser, seconds: the real ganttVals (state/ganttView.js, bundled) on a stub app, eager against lazy on the construction demo.
// The big-memory browser proof is scripts/measure-pl4-gantt-mem.mjs (not run by this suite).
// Usage: node scripts/test-pl5-gantt.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { dragLabActions } from '../src/state/dragLab.js';
import { maxLevel } from '../src/workspace/logic/selectorBar.js';
import { LAZY as LZ } from '../src/analysis/gantt/rowWindow.js';
import { makeLayout, saveLayout, listLayouts } from '../src/analysis/gantt/layouts.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const here = dirname(fileURLToPath(import.meta.url)), src = (f) => join(here, '../src', f).replace(/\\/g, '/');
const tmp = mkdtempSync(join(here, '../node_modules/.sm-pl5g-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const entry = join(tmp, 'gv.js'), out = join(tmp, 'gv.mjs');
writeFileSync(entry, `export { ganttViewActions } from ${JSON.stringify(src('state/ganttView.js'))}; export * from ${JSON.stringify(src('analysis/gantt/rowWindow.js'))};`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent',
  loader: { '.png': 'empty', '.svg': 'empty', '.woff2': 'empty' }, plugins: [{ name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } }] });
const { ganttViewActions, LAZY, lastOnly, rowTops, rowWindowVar } = await import(pathToFileURL(out).href);

console.log('GNT-017 a Map that keeps one entry');
{
  const made = [], m = lastOnly((k) => { made.push(k); if (k !== 'gone') m.set(k, { k }); });
  m.set('A', 1);
  eq([m.get('A'), made.length], [1, 0], 'the entry just set is read without a rebuild');
  eq([m.get('B'), m.get('B'), made], [{ k: 'B' }, { k: 'B' }, ['B']], 'another key is rebuilt once, then held');
  eq([m.get('gone'), m.get('B'), made], [undefined, { k: 'B' }, ['B', 'gone']], 'a key that cannot be built reads undefined and keeps the entry it held');
}

console.log('GNT-017 lazy rows equal the eager rows');
{
  const DAY = 86400000, t0 = Date.UTC(2024, 6, 15), noop = () => {};
  const p = E.buildConstruction(), cpm = E.solveCPM(p), nAct = p.activities.length;
  const dd = { S: cpm.S, F: cpm.F, makespan: cpm.makespan, usage: cpm.usage, overloads: [], kind: 'cpm', partial: null, res: cpm };
  let dates = 0;
  const app = (gantt) => ({ ...ganttViewActions, E, project: p, baseline: cpm, leveled: null, changeBaseline: null, state: { tab: 'gantt', gantt, selection: null, startDate: '2024-07-15' },
    startUTC: () => t0, fmtDate: (d) => { dates++; return new Date(t0 + d * DAY).toISOString().slice(0, 10); }, calcStamp: () => 'stamp', minuteView: () => null, whyReasons: () => null,
    gtEditApi: ({ fvs }) => ({ fvs }), gtChangeTrack: () => null, gtReduced: () => false, ganttPanelVals: () => ({}), cpmForView: () => cpm, setState: noop, gtSet: noop, gtToggleIn: noop });
  const vals = (gantt, lazyAt) => { LAZY.rows = lazyAt; dates = 0; const a = app(gantt); const v = a.ganttVals({ crash: null, dd, geom: { crit: new Set(cpm.critical) }, overN: 0, p, playback: null, spanShown: cpm.makespan, st: a.state, unit: 'wd', sdv: null }).gtv; return { v, dates }; };
  const plain = (x) => JSON.parse(JSON.stringify(x)), big = LAZY.rows;
  ok(big >= 10000 && nAct < big, 'the demo (' + nAct + ' activities) is under the lazy threshold of ' + big + ' activities');
  const A = p.activities.find(a => Object.keys(a.req || {}).length > 0).id;
  const cases = { 'WBS groups': { links: false }, 'no groups': { links: false, wbs: false }, 'sorted by name, descending': { links: false, sortKey: 'name', sortDir: 'desc' }, 'one activity with its assignment rows open': { links: false, asgOpen: { [A]: true } },
    'assignment rows of every activity': { links: false, asgRows: true }, 'links and a note on a row': { links: true, annotations: [{ id: 1, date: '2024-08-01', row: A, text: 'n' }] }, 'a collapsed phase': { links: true, collapsed: { [p.activities[0].wbs]: true } } };
  for (const [name, gantt] of Object.entries(cases)) {
    const e = vals(gantt, big), l = vals(gantt, 5);
    ok(!e.v.gtRowOf && e.v.gtRows.every(r => !r.a), name + ': under the threshold every row is built at once, as before');
    const stubs = l.v.gtRows.filter(r => r.a);
    ok(l.v.gtRowOf && stubs.length === e.v.gtRows.filter(r => r.isAct && r.aid).length && stubs.every(r => r.barStyle === undefined), name + ': above it an activity row is a stub (' + stubs.length + ')');
    eq(plain(l.v.gtRows.map(l.v.gtRowOf)), plain(e.v.gtRows), name + ': every row built from its stub equals the eager row');
    eq(l.v.gtRows.map(r => [r.key, r.h]), e.v.gtRows.map(r => [r.key, r.h]), name + ': same keys and heights, so the same row window');
    eq(plain([l.v.gtBuildModel(), l.v.gtLinks, l.v.gtNotes, l.v.gtLinksH, l.v.gtLegend]), plain([e.v.gtBuildModel(), e.v.gtLinks, e.v.gtNotes, e.v.gtLinksH, e.v.gtLegend]), name + ': same export model, links, notes, height and legend');
    const seen = p.activities.filter(a => e.v.gtEdit.fvs.has(a.id)); // an activity inside a collapsed phase has no row, so no tooltip
    eq(seen.map(a => l.v.gtEdit.fvs.get(a.id)), seen.map(a => e.v.gtEdit.fvs.get(a.id)), name + ': same tooltip fields for the ' + seen.length + ' activities with a row');
  }
  const e = vals({ links: false }, big), l = vals({ links: false }, 5);
  ok(e.dates - l.dates >= 2 * nAct && l.dates < nAct,'opening formats ' + l.dates + ' dates instead of ' + e.dates + ': no activity row is built before it is drawn');
  const t = rowTops(l.v.gtRows), w = rowWindowVar(t, 0, 300);
  ok(w.to - w.from < l.v.gtRows.length && l.v.gtRows.slice(w.from, w.to).map(l.v.gtRowOf).every(r => !r.isAct || typeof r.barStyle === 'string'), 'the window of a 300 px viewport builds ' + (w.to - w.from) + ' of ' + l.v.gtRows.length + ' rows');
  const view = LAZY.view; LAZY.view = 5; const v = vals({ links: false }, big);
  ok(!!v.v.gtRowOf && v.v.gtRows.some(r => r.a) && v.v.gtRows.filter(r => r.a).every(r => r.barStyle === undefined), 'GNT-017: above LAZY.view the rows are stubs even under LAZY.rows (' + view + ' rows: a selection click must not rebuild every row)');
  LAZY.view = view;
  LAZY.rows = big;
}

console.log('GNT-017 the view draws through the row builder');
{
  const tab = readFileSync(join(here, '../src/views/GanttTab.jsx'), 'utf8');
  ok(/v\.gtRowOf/.test(tab) && !/v\.gtRows\.map\(r => \(r\.isAct \? \{ \.\.\.r, \.\.\.critBar/.test(tab.replace(/csrc && !lazy \? /, '')), 'GanttTab builds the rows of the window with v.gtRowOf and colours by criticality only those');
}

console.log('GNT-017 nothing else is built per activity on every render of a large schedule');
{
  const p = E.buildConstruction(), big = LZ.rows, on = (tab) => dragLabActions.simActs.call({ project: p, state: { tab } });
  eq([on('gantt'), on('sim')], [p.activities, p.activities], 'under the threshold the Simulate values are built on every tab, as before');
  LZ.rows = 5;
  eq([on('gantt'), on('sim')], [[], p.activities], 'above it the Simulate bars and priority list are built only on the Simulate tab');
  LZ.rows = big;
  ok(LZ.view > 400 && LZ.view < big, 'LAZY.view (' + LZ.view + ') sits above the 400-row DOM window and below LAZY.rows');
  const medium = { activities: new Array(LZ.view + 1).fill({ id: 'X' }) }, onM = (tab) => dragLabActions.simActs.call({ project: medium, state: { tab } });
  eq([onM('gantt'), onM('sim')], [[], medium.activities], 'above LAZY.view the Simulate geometry is built only on the Simulate tab, as for a large schedule');
  const read = (f) => readFileSync(join(here, '../src', f), 'utf8');
  ok(read('state/dragLab.js').includes('const rows = this.simActs()') && /const simA = this\.simActs\(\)[^\n]*\n\s*const delayedBy[\s\S]{0,400}const prioRows = simA\.map/.test(read('App.jsx')), 'ganttGeom and the priority list read simActs()');
  ok(read('views/SimulateTab.jsx').includes("title={crit ? tr('simulatetab.critical_driving')") && /\.sim-page \{[^}]*--sim-crit/.test(read('views/SimulateTab.css')), 'Simulate priority IDs share the critical key colour and a title');
  const chat = (read('state/agentChat.js') + read('state/agentChatTurns.js'));
  ok(chat.includes('get activity() { return p.activities.map') && !chat.includes('...p.activities.map'), 'the # picker builds its activity entries when it reads them, not on every render');
  let reads = 0;
  const q = { activities: [{ id: 'A', get wbs() { reads++; return 'One / Two / Three'; } }, { id: 'B' }] }, first = maxLevel(q), n1 = reads;
  eq([first, maxLevel(q), reads, maxLevel({ activities: [{ id: 'A', wbs: 'One' }] }), maxLevel({ activities: [] })], [3, 3, n1, 1, 1], 'the deepest WBS level is counted once per activities array (IMP-007: the selector bar renders on every scroll frame)');
}

console.log('SPG-07 / 15 / 19 / 30 the real ganttVals');
{
  const DAY = 86400000, t0 = Date.UTC(2024, 6, 15), noop = () => {};
  const p = E.buildConstruction(), cpm = E.solveCPM(p), big = LAZY.rows; LAZY.rows = big;
  const dd = { S: cpm.S, F: cpm.F, makespan: cpm.makespan, usage: cpm.usage, overloads: [], kind: 'cpm', partial: null, res: cpm };
  const run = (gantt) => { const a = { ...ganttViewActions, E, project: p, baseline: cpm, leveled: null, changeBaseline: null, state: { tab: 'gantt', gantt, selection: null, startDate: '2024-07-15' },
    startUTC: () => t0, fmtDate: (d) => new Date(t0 + d * DAY).toISOString().slice(0, 10), calcStamp: () => 'stamp', minuteView: () => null, whyReasons: () => null,
    gtEditApi: ({ fvs }) => ({ fvs }), gtChangeTrack: () => null, gtReduced: () => false, ganttPanelVals: () => ({}), cpmForView: () => cpm, setState: noop, gtSet: noop, gtToggleIn: noop };
    return a.ganttVals({ crash: null, dd, geom: { crit: new Set(cpm.critical) }, overN: 0, p, playback: null, spanShown: cpm.makespan, st: a.state, unit: 'wd', sdv: null }).gtv; };
  const v = run({ links: false, floatKind: 'tf' });
  const rows = v.gtRows.filter(r => r.isAct && r.aid);
  ok(rows.length === p.activities.length && rows.every(r => r.tf === cpm.TF[r.aid] + 'wd'), 'SPG-07: the TF cell of every Gantt row is the TF of the CPM the Validation tab scores (' + rows.length + ' rows)');
  const wbs = p.activities[0].wbs, hidden = new Set(p.activities.filter(a => a.wbs === wbs).map(a => a.id));
  const linksOf = (gantt) => run({ links: true, collapsed: { [wbs]: true }, ...gantt }).gtLinks;
  const on = linksOf({ linksCollapsed: true }), off = linksOf({ linksCollapsed: false });
  ok(on.some(l => l.key.endsWith(':g')) && !off.some(l => l.key.endsWith(':g')), 'SPG-15: with a phase collapsed its links attach to the group bar (switch on) and are dropped (switch off)');
  ok(on.every(l => { const [a, b] = l.key.replace(/:g$/, '').split(':')[0].split('>'); return !(hidden.has(a) && hidden.has(b)); }), 'SPG-15: links inside the collapsed group are not drawn');
  const tint = (gantt) => run({ links: false, ...gantt }).gtRows.filter(r => r.isGroup);
  ok(tint({ groupTint: true }).length > 0 && tint({ groupTint: true }).every(r => r.tint === true) && tint({ groupTint: false }).every(r => !r.tint), 'SPG-19: group rows carry the phase tint only when the option is on');
  // SPG-30: a saved layout, read back from storage, draws the same rows, links, legend and export model as the settings it was saved from
  const mem = new Map(), store = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  const mine = { links: true, collapsed: { [wbs]: true }, colW: { name: 260, tf: 70 }, tableW: 520, spiderCols: ['drag', 'ff'], colorPreset: 'criticality', labelFields: ['name', 'dur', 'tf'], rowsPerCell: 2, groupTint: true, floatKind: 'ff', zoom: 'week', sortKey: 'name', sortDir: 'desc' };
  const lay = saveLayout(store, makeLayout({ name: 'Mine', settings: mine, owner: 'u', project: 'P' })), back = listLayouts(store, { user: 'u', project: 'P' }).find(l => l.id === lay.id);
  const snap = (g) => { const x = run(g); return JSON.parse(JSON.stringify([x.gtRows, x.gtLinks, x.gtLegend, x.gtBuildModel()])); };
  ok(JSON.stringify(snap(mine)) !== JSON.stringify(snap({ links: false })), 'SPG-30: the saved settings change the view (the comparison below can fail)');
  eq(snap(back.settings), snap(mine), 'SPG-30: a layout read back from storage reproduces the view of the settings it was saved from');
}

console.log('pl5-gantt: ' + n + ' checks passed');
