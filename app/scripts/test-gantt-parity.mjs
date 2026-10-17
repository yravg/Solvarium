// test:gantt-parity — Spider Gantt parity settings: layouts (SPG-30), progress fill (SPG-10), link style (SPG-13).
import { makeLayout, saveLayout, listLayouts, exportLayout, importLayout, deleteLayout, unsupportedSettings, normalizeSettings, DEFAULT_SETTINGS } from '../src/analysis/gantt/layouts.js';
import { filterActivities } from '../src/analysis/gantt/filters.js';
import { ruleFor } from '../src/analysis/gantt/colors.js';
import { datasets, solveCPM } from '../src/engine/engine.js';
import { progressPct, pctTypeNote } from '../src/analysis/gantt/progress.js';
import { linkPath } from '../src/analysis/gantt/linkPath.js';
import { bandTree, bandLabel, bandColor, P6_BANDS } from '../src/analysis/gantt/groupSort.js';
import { lensModel } from '../src/analysis/gantt/viewLens.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

console.log('defaults');
ok(DEFAULT_SETTINGS.linkStyle === 'spider', 'new layout draws Spider-style links');
ok(DEFAULT_SETTINGS.progressField === 'phys', 'new layout fills by physical %');
ok(normalizeSettings({ linkStyle: 'zzz', progressField: 'q' }).linkStyle === 'spider', 'bad values fall back to defaults');

console.log('progress fill');
const act = { id: 'A', dur: 10, p6: { phys: 40, target: 100, remain: 30, pctType: 'CP_Drtn', status: 'TK_Active' } };
ok(progressPct(act) === 40, 'physical 40 / duration 70 fills to 40 by default');
ok(progressPct(act, 'dur') === 70, 'switching the field to duration fills to 70');
ok(progressPct(act, 'eva', { bac: 0 }) === null, 'EVA % unavailable with zero BAC');
ok(progressPct({ id: 'M', dur: 0, p6: { phys: 0, status: 'TK_Complete' } }) === 100, 'complete milestone shows 100');
ok(progressPct({ id: 'M', dur: 0, p6: { phys: 30 } }) === 0, 'open milestone shows 0');
ok(progressPct({ dur: 5, p6: { target: 50, remain: 80 } }, 'dur') === 0, 'duration % clamped at 0');
ok(/Duration/.test(pctTypeNote(act)) && pctTypeNote({ p6: { pctType: 'CP_Phys' } }) === '', 'tooltip badge only for non-physical P6 type');

console.log('links');
const pr = { S: 100, F: 160, y: 13 }, su = { S: 200, F: 260, y: 39 }, o = { rowH: 26, barH: 14 };
const sp = linkPath('spider', 'SS', pr, su, o), p6 = linkPath('p6', 'SS', pr, su, o);
ok(sp.startsWith('M100.0,20.0'), 'Spider SS leaves the predecessor lower-left');
ok(sp.endsWith('L200.0,32.0'), 'Spider link lands on the successor top edge');
ok(p6.startsWith('M100.0,13.0'), 'P6 SS leaves the predecessor start edge at mid-height');
ok(linkPath('p6', 'FF', pr, su, o).endsWith('L260.0,39.0'), 'P6 FF lands on the successor finish edge');
ok(linkPath('spider', 'FS', pr, su, o).startsWith('M160.0,13.0'), 'Spider FS leaves the right edge');
ok(linkPath('spider', 'FS', pr, su, { ...o, shift: 12 }).startsWith('M172.0,'), 'lag shift moves the arrow start');

console.log('layouts');
const store = mem(), A = 'userA', B = 'userB', proj = 'P1';
const la = saveLayout(store, makeLayout({ name: 'Mine', settings: { linkStyle: 'p6', progressField: 'dur' }, owner: A, project: proj }));
ok(la.owner === A && la.scope === 'user', 'saved layout records owner and scope');
const re = listLayouts(store, { user: A, project: proj }).find(l => l.id === la.id);
ok(re && re.settings.linkStyle === 'p6' && re.settings.progressField === 'dur', 'reloading keeps link style and progress field');
ok(!listLayouts(store, { user: B, project: proj }).some(l => l.id === la.id), 'user B does not see user A layout');
ok(!listLayouts(store, { user: A, project: 'P2' }).some(l => l.id === la.id), 'layouts are per project');
const imp = importLayout(store, exportLayout(la), { user: B, project: proj });
ok(imp.owner === B && imp.scope === 'user' && imp.id !== la.id && imp.settings.linkStyle === 'p6', 'B imports A file as their own copy');
ok(listLayouts(store, { user: B, project: proj }).some(l => l.id === imp.id), 'B sees it after import');
ok((() => { try { importLayout(store, '{"x":1}', { user: B, project: proj }); } catch { return true; } })(), 'a non-layout file is refused');
ok((() => { try { saveLayout(store, makeLayout({ name: 'S', owner: A, scope: 'project' })); } catch { return true; } })(), 'project scope is refused until the admin portal');
ok((() => { try { saveLayout(store, { ...la, owner: B }); } catch { return true; } })(), 'a user cannot overwrite another user layout');
const builtins = listLayouts(store, { user: A, project: proj }).filter(l => l.builtin);
ok(builtins.length === 10, 'ten built-in layouts');
ok(deleteLayout(store, la.id, A) && !deleteLayout(store, imp.id, A), 'only the owner deletes');

console.log('critical path templates');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const bi = id => builtins.find(l => l.id === id) || { settings: {} };
ok(same(bi('b:critical').settings, normalizeSettings({ colorPreset: 'criticality', drivingBold: true, longestPath: true, showAlap: true, labelFields: ['name', 'dur', 'tf'] })) && bi('b:critical').name === 'Critical path', 'the original Critical path template is unchanged');
// every value a template sets must survive the clamp as written (a typo would silently fall back to the default)
const WANT = {
  'b:critical-driving': { colorPreset: 'criticality', links: true, linkDrivingOnly: true, drivingBold: true, longestPath: true },
  'b:critical-float': { colorPreset: 'float', sortKey: 'tf', sortDir: 'asc', floatKind: 'tf', labelFields: ['name', 'tf', 'ff'] },
  'b:critical-wbs': { colorPreset: 'criticality', structure: 'wbs', wbs: true, expandLevel: 1, groupInsight: 'critical', groupTint: true, showGroupBars: true },
  'b:critical-resource': { colorPreset: 'criticality', longestPath: true, panels: ['workload'], histAvail: true, highlightOver: true, labelFields: ['name', 'res', 'tf'] },
  'b:critical-logic': { colorPreset: 'criticality', links: true, linkBeam: true, drivingBold: true, tipFields: ['id', 'name', 'es', 'ls', 'tf', 'ff', 'drv'] },
};
const demo = datasets.construction(), demoCpm = solveCPM(demo);
for (const [id, want] of Object.entries(WANT)) {
  const l = bi(id), s = l.settings;
  ok(!!l.name && Object.keys(want).every(k => same(s[k], want[k])), id + ' keeps every setting it names');
  ok(same(normalizeSettings(s), s), id + ' passes normalizeSettings unchanged');
  ok(unsupportedSettings(s, demo).length === 0 && filterActivities(demo, demoCpm, s).length === demo.activities.length && !!ruleFor(s), id + ' applies on the construction demo (nothing unsupported, no activity filtered out, a colour rule)');
}

console.log('group and sort (P6)');
{
  const gp = { wbsNames: { '1': 'Engineering', '1 / 2': 'IFR', '2': 'Alpha', '2 / 7': 'Empty' }, wbsOrder: ['1', '1 / 2', '2', '2 / 7'],
    activities: [{ id: 'C', wbs: '2', dur: 1 }, { id: 'B', wbs: '1 / 2', dur: 5 }, { id: 'A', wbs: '1 / 2', dur: 3 }, { id: 'D', wbs: '1', dur: 2 }] };
  const key = (a) => a.wbs;
  const gd = normalizeSettings({});
  ok(gd.groupShow === 'name' && gd.groupAlpha === false && gd.groupToLevel === null && gd.groupHideEmpty === true && gd.groupIndent === true && gd.groupTotals === true && gd.summariesOnly === false && gd.bandColors === false, 'Group and sort defaults: names, P6 tree order, all levels, empty bands hidden');
  ok(JSON.stringify(normalizeSettings({ groupNoIndent: [3, '2', 99, 'x', 2] }).groupNoIndent) === '[2,3]' && normalizeSettings({}).groupNoIndent.length === 0, 'per-level Indent off list is clamped and sorted');
  ok(normalizeSettings({ groupShow: 'x', groupToLevel: 99 }).groupShow === 'name' && normalizeSettings({ groupToLevel: 99 }).groupToLevel === 12, 'bad group values clamp');
  const t1 = bandTree(gp, gp.activities, gd, key);
  ok(t1.order.join() === '1,1 / 2,2', 'bands in the P6 tree order (wbsOrder), not the activity order: ' + t1.order.join());
  const t2 = bandTree(gp, gp.activities, normalizeSettings({ groupAlpha: true }), key);
  ok(t2.order.join() === '2,1,1 / 2', 'Sort bands alphabetically orders by the shown name (Alpha before Engineering): ' + t2.order.join());
  const t3 = bandTree(gp, gp.activities, normalizeSettings({ groupToLevel: 1 }), key);
  ok(t3.order.join() === '1,2' && t3.nodes.get('1').own.map(a => a.id).join() === 'B,A,D', 'To level 1 folds level-2 activities into their level-1 band');
  const t4 = bandTree(gp, gp.activities, normalizeSettings({ groupHideEmpty: false }), key);
  ok(t4.order.join() === '1,1 / 2,2,2 / 7' && t4.nodes.get('2 / 7').all.length === 0, 'Hide if empty off shows the WBS band without activities');
  const t5 = bandTree(gp, gp.activities, gd, key, (l) => l.slice().sort((x, y) => x.dur - y.dur));
  ok(t5.nodes.get('1 / 2').own.map(a => a.id).join() === 'A,B', 'Sort inside a band keeps the band');
  ok(bandLabel(gp, '1 / 2', gd) === 'IFR' && bandLabel(gp, '1 / 2', normalizeSettings({ groupShow: 'code' })) === '1.2' && bandLabel(gp, '1 / 2', normalizeSettings({ groupShow: 'both' })) === '1.2  IFR', 'band shows name, code or both');
  ok(bandColor(1, normalizeSettings({ bandColors: true })).bg === P6_BANDS[0][0] && bandColor(20, normalizeSettings({ bandColors: true })).bg === '#000000' && bandColor(1, gd) === null, 'P6 band colours per level, off by default');
}

console.log('view lens (Spider Level · Structure · Layout in one toolbar button)');
{
  const keys = ['A', 'A / 1', 'A / 1 / x', 'B'], lays = [{ id: 'b:planner', label: 'Planner (CPM)' }, { id: 'u:1', label: '035 Project Cost Histogram' }];
  const m = lensModel({ keys, structure: 'wbs', wbsOn: true, avail: { wbs: true, code: false, obs: true }, expandLevel: 2, layouts: lays, layoutId: 'u:1' });
  ok(m.depth === 3 && m.levels.join() === '1,2,3' && m.level === 2, 'levels 1..deepest group, current expand level');
  ok(m.structures.join() === 'wbs,obs', 'only the structures the data can drive');
  ok(m.layout.label === '035 Project Cost Histogram' && m.layouts.length === 2, 'current layout and the full list');
  ok(lensModel({ keys, layouts: lays, query: '035' }).layouts.map(l => l.id).join() === 'u:1' && lensModel({ keys, layouts: lays, query: 'PLAN' }).layouts.length === 1, 'search by code or name, any case');
  ok(lensModel({ keys, collapsed: {} }).level === 'all' && lensModel({ keys, collapsed: { A: true } }).level === null, 'nothing collapsed = All, a hand-collapsed row = no level');
  ok(lensModel({ keys: [], structure: 'obs' }).depth === 0 && lensModel({ keys: ['R1', 'R2'], structure: 'obs' }).depth === 1, 'no groups: no level buttons; flat structure: one level');
  ok(lensModel({ keys, layouts: lays, layoutId: 'gone' }).layout === null, 'a layout that no longer exists is not shown as current');
}

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
