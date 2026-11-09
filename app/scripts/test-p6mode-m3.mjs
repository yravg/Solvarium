// P6 Mode wave M3: the View menu (PM-012) and the menu mechanics (PM-023: toggles, one-of groups, split items, numbered lists, short menus).
// Usage: node scripts/test-p6mode-m3.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MENUS, enabledIn } from '../src/workspace/p6mode/menu.js';
import { ACTIONS } from '../src/workspace/p6mode/actions.js';
import { toContextMenuItems, getSolvariumMenuItems } from '../src/workspace/p6mode/menuItems.js';
import { keyOf, ALIAS, ONE_OF, pickOf, shortForm, noteUsed, usedOf, shortOn, setShort, USED_MAX, RECENT_MAX } from '../src/workspace/p6mode/mechanics.js';
import { getPanels } from '../src/workspace/logic/panels.js';
import { readRibbon, setRibbon } from '../src/workspace/logic/ribbonPref.js';
import { P6_BARS } from '../src/workspace/logic/p6Toolbars.js';
import { bindAsk } from '../src/workspace/p6mode/ask.js';
import { promptOf, answer } from '../src/workspace/p6bp/prompts.js';
import { bus } from '../src/workspace/logic/viewBus.js';
import p6m from '../src/i18n/ws/p6mode.js';

// the ribbon prefs live in localStorage: a memory one for Node
const LS = new Map();
globalThis.localStorage = { getItem: (k) => (LS.has(k) ? LS.get(k) : null), setItem: (k, v) => LS.set(k, String(v)), removeItem: (k) => LS.delete(k) };

let checks = 0;
const ok = (c, msg) => { assert.ok(c, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const mem = () => { const m = new Map(); return { get: (k, d) => (m.has(k) ? m.get(k) : d), set: (k, v) => m.set(k, v) }; };

const VIEW = MENUS.find(m => m.name === 'View');
const rows = [];
const walk = (items, path) => items.forEach(n => { rows.push({ n, path }); if (n.kids && n.kids.length) walk(n.kids, [...path, n.cap]); });
walk(VIEW.items, ['View']);
const leaves = rows.filter(r => !(r.n.kids && r.n.kids.length));

console.log('--- View rows: wired, or grey with a reason (PM-012) ---');
const wired = leaves.filter(r => ACTIONS[keyOf(r.n, r.path)]);
const grey = leaves.filter(r => !ACTIONS[keyOf(r.n, r.path)]);
console.log(`View: ${rows.length} rows, ${leaves.length} leaves, ${wired.length} wired, ${grey.length} grey`);
ok(wired.length >= 79, `at least 79 View leaves wired (${wired.length}; Launch Private / Public grey since the 2026-11-09 alignment)`);
for (const r of grey) ok(r.n.gap && (r.n.gap.s === 'no' || r.n.gap.s === 'partly'), `${r.path.join('>')}>${r.n.cap} grey has a gap verdict`);
const greyIds = new Set(grey.map(r => keyOf(r.n, r.path) || r.n.cap));
for (const id of ['dxBarButtonProgressSpotLight', 'dxBarButtonProgressLine', 'dxBarButtonLineNumbers', 'dxBarButtonAddCurtain', 'dxBarButtonAttachementText', 'p6LockToolbars', 'dxBarButtonShowOnBottomActivityTable', 'dxBarButtonShowOnBottomGanttChart', 'dxBarButtonOpenNetworkPositions', 'dxBarButtonHintHelp', 'dxBarButtonLaunchPrivateDocs', 'dxBarButtonLaunchPublicDocs'])
  ok(greyIds.has(id), `${id} stays grey (no Solvarium equivalent)`);
// every wired key is a View row (no stray action)
const viewKeys = new Set(rows.map(r => keyOf(r.n, r.path)).filter(Boolean));
const viewActs = Object.keys((await import('../src/workspace/p6mode/actionsView.js')).default);
for (const k of viewActs) ok(viewKeys.has(k), `View action ${k} is a View row`);
// no-id rows reach an action through the caption path
for (const r of rows.filter(x => !x.n.id)) {
  const k = keyOf(r.n, r.path);
  if (k) ok(ALIAS[[...r.path, r.n.cap].join('>')] === k, `${r.n.cap} aliased`);
}

console.log('--- Greyed reasons ---');
const A = { state: { tab: 'gantt', gantt: {}, ws: { panels: {} } }, project: { activities: [] }, setState() {}, wsOpen() {} };
const items = toContextMenuItems(VIEW.items, 'A', A, () => {});
const find = (list, label) => list.find(it => it.label === label);
const hints = find(items, 'Enable Hints');
eq(hints.disabled, true, 'Enable Hints is grey (tips are always on)');
eq(hints.reason, p6m.en['ws.p6mode.r_hints'], 'Enable Hints says why');
const tools = toContextMenuItems(MENUS.find(m => m.name === 'Tools').items, 'A', A, () => {});
eq(find(tools, 'Visualizer').reason, p6m.en['ws.p6mode.r_visualizer'], 'Visualizer: separate P6 program (M10)');
eq(find(tools, 'Schedule Comparison').reason, p6m.en['ws.p6mode.r_visualizer'], 'Schedule Comparison: separate P6 program (M10)');

console.log('--- One-of groups (radios) ---');
const top = find(items, 'Show on Top'), bot = find(items, 'Show on Bottom');
ok(top.sub.every(it => it.role === 'menuitemradio'), 'Show on Top children are radios');
ok(bot.sub.every(it => it.role === 'menuitemradio'), 'Show on Bottom children are radios');
eq(top.sub.filter(it => it.on).map(it => it.label), ['Gantt Chart'], 'Gantt tab: Gantt Chart is the one picked');
const onTop = (st) => toContextMenuItems(VIEW.items, 'A', { ...A, state: { ...A.state, ...st } }, () => {}).find(it => it.label === 'Show on Top').sub.filter(it => it.on).map(it => it.label);
eq(onTop({ tab: 'data' }), ['Table'], 'Data tab: Table picked');
eq(onTop({ tab: 'gantt', gantt: { view: 'res' } }), ['Resource Usage Spreadsheet'], 'resource view: Resource Usage Spreadsheet picked');
eq(onTop({ tab: 'risk' }), [], 'another screen on top: none picked');
const P = getPanels();
P.patch('bottom', { open: false });
eq(pickOf('dxBarSubItemShowOnBottom', A, P.get('bottom')), 'dxBarButtonShowOnBottomNoBottomLayout', 'closed dock: No Bottom Layout picked');
const botNow = () => toContextMenuItems(VIEW.items, 'A', A, () => {}).find(it => it.label === 'Show on Bottom').sub;
botNow().find(it => it.label === 'Details').run();
eq(P.get('bottom').open, true, 'Details opens the bottom dock');
eq(P.get('bottom').panel, 'p6', 'Details shows the P6 Activity Details');
eq(botNow().filter(it => it.on).map(it => it.label), ['Details'], 'Details is now the one picked');
botNow().find(it => it.label === 'No Bottom Layout').run();
eq(P.get('bottom').open, false, 'No Bottom Layout closes the dock (not a toggle)');
botNow().find(it => it.label === 'No Bottom Layout').run();
eq(P.get('bottom').open, false, 'picking it again keeps it closed');
for (const [g, kids] of Object.entries(ONE_OF)) ok(rows.find(r => r.n.id === g).n.kids.map(k => k.id).join() === kids.join(), `${g} group lists every child in P6 order`);

console.log('--- Toggles: live checks ---');
setRibbon({ hidden: [] });
const tbar = () => toContextMenuItems(VIEW.items, 'A', A, () => {}).find(it => it.label === 'Toolbars');
eq(tbar().sub.filter(it => it.role === 'menuitemcheckbox').length, 20, 'Toolbars lists the 20 P6 toolbars as checks');
ok(tbar().sub.filter(it => it.role === 'menuitemcheckbox').every(it => it.on && !it.disabled), 'every toolbar shows (checked) by default');
tbar().sub.find(it => it.label === 'Assign').run();
ok(readRibbon().hidden.includes('p6.assign'), 'unchecking Assign hides the P6 Assign toolbar');
eq(tbar().sub.find(it => it.label === 'Assign').on, false, 'Assign shows unchecked');
tbar().sub.find(it => it.label === 'Schedule Check').run();
ok(readRibbon().hidden.includes('p6.check'), 'Schedule Check maps to the Check Schedule toolbar');
tbar().sub.find(it => it.label === 'Assign').run();
ok(!readRibbon().hidden.includes('p6.assign'), 'checking it again shows it');
eq(P6_BARS.length, 20, 'P6_BARS has the 20 toolbars');
const status = (on) => toContextMenuItems(VIEW.items, 'A', { ...A, state: { ...A.state, ws: { panels: { status: on } } } }, () => {}).find(it => it.label === 'Status Bar');
eq(status(true).on, true, 'Status Bar checked while the status bar shows');
eq(status(false).on, false, 'Status Bar unchecked while hidden');
eq(status(false).role, 'menuitemcheckbox', 'Status Bar is a checkbox row');

console.log('--- Prompts: Reset the Toolbars (PM-022) ---');
let asked = null;
bindAsk((action, then) => { asked = { action, then }; });
setRibbon({ hidden: ['p6.assign'], order: ['x'] });
toContextMenuItems(VIEW.items, 'A', A, () => {}).find(it => it.label === 'Reset the Toolbars').run();
eq(asked && asked.action, 'p6.resetToolbars', 'Reset the Toolbars asks first');
ok(readRibbon().hidden.includes('p6.assign'), 'nothing reset before the answer');
eq(promptOf('p6.resetToolbars').text, 'Are you sure you want to reset your layout?', 'P6 text');
eq(promptOf('p6.resetToolbars').def, 'no', 'P6 default: No');
eq(answer('p6.resetToolbars', 'Enter'), false, 'Enter answers No');
eq(answer('p6.resetToolbars', 'Escape'), false, 'Esc answers No');
asked.then();
eq(readRibbon().hidden, [], 'Yes resets every toolbar');
eq(readRibbon().order, [], 'Yes resets the toolbar order');
// File > Close All: P6 asks "close this project?" (default No); Yes closes the open project, as P6 closes its open projects
let closed = 0;
toContextMenuItems(MENUS.find(m => m.name === 'File').items, 'A', { ...A, wsCloseProject: () => { closed++; } }, () => {}).find(it => it.label === 'Close All').run();
eq(asked.action, 'p6.closeAll', 'Close All asks first');
eq(closed, 0, 'nothing closed before the answer');
eq(promptOf('p6.closeAll').text, 'Are you sure you want to close this project?', 'Close All: P6 text');
eq(promptOf('p6.closeAll').def, 'no', 'Close All: P6 default No');
asked.then();
eq(closed, 1, 'Yes closes the project');
bindAsk(null);
eq(ACTIONS.dxBarItemCloseAll({ wsCloseProject: () => { closed++; } }), false, 'with no bar to ask, Close All does nothing');
eq(closed, 1, 'nothing closed without the prompt');

console.log('--- Split items ---');
let calls = [];
const app = {
  ...A, project: { activities: [{ id: 'a1' }], ext: { F24: { saved: [{ name: 'Crit', def: { conds: [] } }] } } },
  setState: (s) => calls.push(['state', typeof s === 'function' ? s({ gantt: {} }) : s]),
  wsOpen: (id, props) => calls.push(['open', id, props]),
  wsApi: () => ({ engine: () => null, cpm: () => null, prefs: () => mem() }),
  gtSet: (k, v) => calls.push(['gt', k, v]),
};
const vi = toContextMenuItems(VIEW.items, 'A', app, () => {});
for (const label of ['Columns', 'Filter By', 'Group and Sort by']) {
  const it = find(vi, label);
  eq(it.split, true, `${label} is a split item`);
  ok(Array.isArray(it.sub) && it.sub.length >= 1, `${label} arrow has presets`);
  ok(typeof it.run === 'function', `${label} caption runs`);
  eq(it.sub[it.sub.length - 1].label, 'Customize...', `${label} presets end with Customize...`);
}
calls = [];
find(vi, 'Filter By').run();
ok(calls.some(c => c[0] === 'open' && c[1] === 'F24'), 'Filter By caption opens the filters dialog (F24)');
const fsub = find(vi, 'Filter By').sub;
eq(fsub.map(s => s.label), ['All Activities', 'Crit', 'Customize...'], 'Filter By presets: All Activities, the saved filters, Customize...');
bus.set('filter', null);
eq(fsub[0].on, true, 'no filter: All Activities is picked');
calls = [];
find(vi, 'Group and Sort by').run();
ok(calls.some(c => c[0] === 'state' && c[1].gtGroupDlg === true), 'Group and Sort by caption opens the Group and Sort dialog');
calls = [];
find(vi, 'Group and Sort by').sub.find(s => s.label === 'Default').run();
ok(calls.filter(c => c[0] === 'gt').length >= 10, 'Default preset writes the default group and sort keys');
calls = [];
find(vi, 'Columns').run();
ok(calls.some(c => c[0] === 'state' && c[1].gtColsOpen === true), 'Columns caption opens the column chooser');
const cm = readFileSync(new URL('../src/workspace/quick/ContextMenu.jsx', import.meta.url), 'utf8');
ok(/it\.split/.test(cm) && cm.includes("closest('.sub')"), 'ContextMenu: a split caption runs, its arrow opens the submenu');
ok(cm.includes('it.sub && !it.split'), 'ContextMenu: hovering a split caption does not open its presets');

console.log('--- Numbered list: Recent Projects ---');
const projRows = [1, 2, 3, 4, 5, 6].map(i => ({ id: 'p' + i, name: 'Plan ' + i, opened: i, activities: i }));
const fileIt = toContextMenuItems(MENUS.find(m => m.name === 'File').items, 'A', { ...A, state: { ...A.state, projRows } }, () => {});
const rec = fileIt.find(it => it.label.startsWith('Recent'));
eq(rec.sub.length, RECENT_MAX + 1, 'four numbered rows and More...');
eq(rec.sub.slice(0, 4).map(s => s.label), ['1 Plan 6', '2 Plan 5', '3 Plan 4', '4 Plan 3'], 'numbered 1-4, newest first');
eq(rec.sub.slice(0, 4).map(s => s.accel), ['1', '2', '3', '4'], 'the number key opens its row');
eq(rec.sub[4].label, 'More...', 'More... opens the whole list');
ok(cm.includes('x.accel'), 'ContextMenu runs an item by its accel key');

console.log('--- Short menus (M8) ---');
const pf = mem();
eq(shortOn(pf), false, 'short menus are off by default');
const solv = getSolvariumMenuItems({ ...A, wsApi: () => ({ prefs: () => pf }) }, () => {});
const opt = solv.find(it => it.key === 'solv-short');
eq(opt.role, 'menuitemcheckbox', 'the option is a check row on the Solvarium menu');
eq(opt.on, false, 'unchecked by default');
opt.run();
eq(shortOn(pf), true, 'checking it turns short menus on');
const T = toContextMenuItems(MENUS.find(m => m.name === 'Tools').items, 'A', { ...A, wsApi: () => ({ prefs: () => pf }) }, () => {});
eq(shortForm(T, usedOf(pf)), null, 'nothing used yet: the full menu shows');
noteUsed(pf, 'mnuGlobalChange'); noteUsed(pf, 'mnuReportsBatchReports'); noteUsed(pf, 'mnuGlobalChange');
eq(usedOf(pf), ['mnuGlobalChange', 'mnuReportsBatchReports'], 'used keys, newest first, no repeats');
eq(shortForm(T, usedOf(pf)).map(it => it.label), ['Global Change...', 'Reports'], 'short form: used rows (a parent stays for a used child), P6 order');
for (let i = 0; i < 40; i++) noteUsed(pf, 'k' + i);
eq(usedOf(pf).length, USED_MAX, 'the used list is capped');
pf.set('used', 'junk'); eq(usedOf(pf), [], 'a stored non-list reads as empty');
pf.set('short', 'yes'); eq(shortOn(pf), false, 'only a real true turns short menus on');
setShort(pf, false);
const menuSrc = readFileSync(new URL('../src/workspace/p6mode/Menu.jsx', import.meta.url), 'utf8');
ok(menuSrc.includes('keep: true') && menuSrc.includes('setFull(true)'), 'the » chevron unfolds the full menu in place');
ok(cm.includes('if (!it.keep) done()'), 'ContextMenu keeps the menu open for a keep item');
// a run is noted as used
const pf2 = mem();
let zoomed = null;
const Z = toContextMenuItems(VIEW.items, 'A', { ...A, gtSetZoom: (z) => { zoomed = z; }, wsApi: () => ({ prefs: () => pf2 }) }, () => {});
find(find(Z, 'Zoom').sub, 'Zoom In').run();
ok(zoomed, 'Zoom In zooms the Gantt');
eq(usedOf(pf2)[0], 'dxBarButton2', 'running a row notes it as used');

console.log('--- PM-021 still holds: grey by letter = no run ---');
for (const r of wired) {
  const L = [...'AWPRNX'].find(x => !enabledIn(r.n, x));
  if (!L) continue;
  const [it] = toContextMenuItems([r.n], L, A, () => {}, { path: r.path });
  ok(it.disabled === true && it.run === undefined, `${r.n.cap} grey in ${L} has no run`);
}

console.log(`\ntest-p6mode-m3: ${checks} checks passed`);
