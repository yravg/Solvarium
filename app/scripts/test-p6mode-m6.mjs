// P6 Mode wave M6: dialog parity (PM-030). Every P6 menu row that opens a P6 dialog (menu.js `dlg` = a P6 form) opens the Solvarium
// window or dialog that does that job, or stays grey with its reason; a menu row and the P6 toolbar button for the same command open the
// same window. Control-by-control parity needs menu-dialogs.md and the form outlines, which are not in the repo (see docs/handoff/p6-mode.md).
// Usage: node scripts/test-p6mode-m6.mjs
import assert from 'node:assert/strict';
import { MENUS, enabledIn } from '../src/workspace/p6mode/menu.js';
import { ACTIONS } from '../src/workspace/p6mode/actions.ts';
import { keyOf } from '../src/workspace/p6mode/mechanics.ts';
import { toContextMenuItems } from '../src/workspace/p6mode/menuItems.ts';
import { bindAsk } from '../src/workspace/p6mode/ask.ts';
import { P6_BARS } from '../src/workspace/logic/p6Toolbars.ts';
import { getPanels } from '../src/workspace/logic/panels.js';
import { bus } from '../src/workspace/logic/viewBus.js';
import { readFileSync } from 'node:fs';

let checks = 0;
const ok = (c, msg) => { assert.ok(c, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };

const rows = [];
const walk = (items, path) => items.forEach(n => (n.kids && n.kids.length ? walk(n.kids, [...path, n.cap]) : rows.push({ n, path })));
MENUS.forEach(m => walk(m.items, [m.name]));
const DIALOG = /^T(frm|dlg)\w+ · /;
const dialogs = rows.filter(r => DIALOG.test(r.n.dlg || ''));

// What a row does, recorded on a spy app: windows opened, dialog flags set, prompts, the calc path, the layout dialog button.
async function effect(r) {
  const out = [];
  const app = {
    project: { activities: [], ext: {} }, state: { tab: 'gantt', gantt: {} }, wsRole: () => 'planner', _gtKeys: ['Site', 'Site / Civil'],
    wsOpen: (id, p) => out.push('open:' + id + (p && p.tab ? ':' + p.tab : '')),
    setState: (s) => { const v = typeof s === 'function' ? s({ gantt: {}, sub: {} }) : s; for (const k of ['gtColsOpen', 'gtGroupDlg', 'menu']) if (v && v[k]) out.push('state:' + k + '=' + v[k]); if (v && v.tab) out.push('tab:' + v.tab); },
    projUiSet: (o) => out.push('new-project:' + !!(o && o.new)), gtOpenPanel: () => out.push('gantt-panel'), gtSetTab: (t) => out.push('gantt-panel:' + t), gtSet: (k) => out.push('gtSet:' + k), showInGantt: () => out.push('showInGantt'),
    wsApi: () => ({ prefs: () => ({ get: (k, d) => d, set() {} }) }),
  };
  bindAsk((a) => out.push('ask:' + a));
  (await import('../src/workspace/p6mode/collapseTo.ts')).bindAskLevel(() => out.push('ask:level'));
  const before = bus.get('p6bp.customize', null);
  const beforeEdit = bus.get('p6.editDialog', null);
  const beforeAcp = bus.get('p6.acp', null);
  globalThis.document = { querySelector: (sel) => ({ click: () => out.push('click:' + sel) }) };
  const res = ACTIONS[keyOf(r.n, r.path)](app);
  if (res && typeof res.then === 'function') out.push(await res.then(() => 'async', e => (/F10Window/.test(String(e && e.message)) ? 'calc' : 'async-error')));
  await new Promise(done => setTimeout(done, 5));
  if (bus.get('p6bp.customize', null) !== before) out.push('customize-activity-details');
  if (bus.get('p6.editDialog', null) !== beforeEdit) out.push('p6-edit-dialog');
  if (bus.get('p6.acp', null) !== beforeAcp) out.push('p6-acp');
  delete globalThis.document;
  bindAsk(null);
  return out;
}

console.log('--- Every dialog row opens a Solvarium window or dialog, or is grey with a reason ---');
let wired = 0;
for (const r of dialogs) {
  const name = [...r.path, r.n.cap].join(' > ');
  const key = keyOf(r.n, r.path);
  if (!ACTIONS[key]) {
    const L = [...'AWPRNX'].find(x => enabledIn(r.n, x)) || 'A';
    const [it] = toContextMenuItems([r.n], L, { state: {} }, () => {}, { path: r.path });
    ok(it.disabled && it.reason, `${name} (${r.n.dlg}) is grey with a reason`);
    continue;
  }
  wired++;
  const out = await effect(r);
  ok(out.length && !out.includes('async-error'), `${name} (${r.n.dlg}) opens something: ${out.join(', ')}`);
}
console.log(`P6 dialog rows: ${dialogs.length}, opening a Solvarium window or dialog: ${wired}, grey: ${dialogs.length - wired}`);
ok(dialogs.length >= 70, `the crawl lists the P6 dialogs (${dialogs.length})`);

console.log('--- Dialogs that match a Solvarium dialog one to one ---');
const at = (path) => rows.find(r => [...r.path, r.n.cap].join('>') === path);
eq(await effect(at('View>Bottom Layout Options')), ['customize-activity-details'], 'Bottom Layout Options (P6 "Activity Details") opens Customize Activity Details');
eq(getPanels().get('bottom').open, true, 'with the bottom dock open');
eq(getPanels().get('bottom').panel, 'p6', 'on the P6 Activity Details panel');
const bp = readFileSync(new URL('../src/workspace/shell/BottomPanel.jsx', import.meta.url), 'utf8');
ok(bp.includes("bus.get('p6bp.customize', null)") && bp.includes('setTabsDlg(true)'), 'BottomPanel opens its Customize dialog on that request (also one made before it mounted)');
eq(await effect(at('View>Group and Sort by')), ['state:gtGroupDlg=true', 'tab:gantt'], 'Group and Sort by opens the P6 Group and Sort dialog');
eq(await effect(at('View>Columns')), ['state:gtColsOpen=true', 'tab:gantt'], 'Columns opens the column chooser');
eq(await effect(at('View>Filter By')), ['open:F24'], 'Filter By opens the Filters dialog');
eq(await effect(at('View>Layout>Open...')), ['click:[data-testid="hdr-layout-open-dlg"]'], 'Layout > Open opens the P6BP-230 Open Layout dialog');
eq(await effect(at('View>Time Scale')), ['tab:gantt', 'gantt-panel', 'gantt-panel:time'], 'Time Scale opens the time scale settings');
eq(await effect(at('Tools>Schedule ...')), ['calc'], 'Schedule runs the calculation (F19 first when "show before" is set)');
eq(await effect(at('Admin>Financial Period Templates...')), ['open:F210:periods'], 'Financial Period Templates opens Financial Periods (F210)');

console.log('--- A menu row and the P6 toolbar button for the same command open the same window ---');
const byCap = new Map();
for (const [, , bar, list] of P6_BARS) for (const [label, , spec] of list) if (spec && spec.startsWith('f:')) byCap.set(label, [...(byCap.get(label) || []), spec.split(':')[1]]);
// Known and kept (owner review): the menu row opens another window than the toolbar for the same caption
const KEPT = {}; // none since the owner's alignment (2026-11-09): OBS and Resource Curves follow P6, see below
let same = 0;
for (const r of rows) {
  const want = byCap.get(r.n.cap), key = keyOf(r.n, r.path), name = [...r.path, r.n.cap].join('>');
  if (!want || !ACTIONS[key] || KEPT[name]) continue;
  const out = (await effect(r)).filter(x => x.startsWith('open:')).map(x => x.split(':')[1]);
  if (!out.length) continue; // a command row (print preview, help) runs the same command, not a window
  ok(out.some(id => want.includes(id)), `${name} opens ${out.join(',')} like the toolbar (${want.join(',')})`);
  same++;
}
console.log(`menu rows checked against the toolbar: ${same}`);
ok(same >= 25, 'at least 25 menu rows checked against the toolbar');
let thr = null;
ACTIONS.mnuProjectThresholds({ wsOpen: (id) => { thr = id; } });
eq(thr, 'F52', 'Project > Thresholds opens Signals & indicators (F52), as the toolbar');

console.log('--- Owner alignment 2026-11-09: menu and toolbar run the same command (P6 opens the same dialog from both) ---');
const { styleBars } = await import('../src/workspace/logic/styleBars.ts');
const { tr } = await import('../src/i18n/index.ts');
const { runAct } = await import('../src/workspace/shell/barActions.ts');
const { bindAskLevel, levelsOf } = await import('../src/workspace/p6mode/collapseTo.ts');
const feats = new Map(['F21', 'F74', 'F57', 'F17', 'F210'].map(id => [id, { id, name: id }]));
const tbItems = styleBars('plan', { t: tr, features: feats, nameOf: (id) => id, role: 'admin', tab: 'gantt', sub: {}, focusKey: 'x', fillCell: true }, {}, true).filter(b => b.style === 'p6').flatMap(b => b.c.items);
const tbOf = (label) => tbItems.find(i => i.label === tr('ws.p6.' + label));
const menuIt = (path) => { const r = at(path); return toContextMenuItems([r.n], 'A', { state: { tab: 'gantt', gantt: {} }, project: { activities: [] } }, () => {}, { path: r.path })[0]; };
// 1. OBS: both open the OBS tree (F21 Structures on its first OBS); F21 links to F74 for user access
const obsTb = tbItems.find(i => i.testid === 'rb-p6-project-obs');
eq(obsTb.act, { do: 'open', id: 'F21', props: { type: 'OBS' } }, 'toolbar OBS... opens F21 on the OBS');
eq(await effect(at('Enterprise>OBS...')), ['open:F21'], 'menu OBS... opens F21');
let obsProps = null;
ACTIONS.mnuProjectOBS({ wsOpen: (id, p) => { obsProps = p; } });
eq(obsProps, { type: 'OBS' }, 'menu OBS... passes the same props as the toolbar');
const f21 = readFileSync(new URL('../src/workspace/windows/F21Window.tsx', import.meta.url), 'utf8');
ok(f21.includes("open.type !== 'OBS'") && f21.includes("api.open('F74')") && f21.includes('f21-obs-access'), 'F21 opens on the first OBS and links its user access to F74');
// 2. Resource Curves: no curve dictionary in Solvarium; both grey with the same reason
const rcTb = tbItems.find(i => i.testid === 'rb-p6-dictionaries-resource-curves');
const rcMenu = menuIt('Enterprise>Resource Curves...');
ok(!rcTb.disabled && rcTb.act && rcTb.act.id === 'F210' && !rcMenu.disabled && !!rcMenu.run, 'Resource Curves: toolbar and menu both open F210');
// 4. Launch Private / Public Documents: grey with the same reason (a browser cannot open a local document path)
for (const [path, label] of [['View>Launch>Private Documents...', 'Private Documents...'], ['View>Launch>Public Documents...', 'Public Documents...']]) {
  const tb = tbItems.find(i => i.label === tr('ws.p6.' + (label.replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-|-$/g, '') + '-dlg').replace(/-/g, '_'))), m = menuIt(path);
  ok(tb && tb.disabled && !tb.act && m.disabled && !m.run, `${label}: toolbar and menu are both grey`);
  eq(m.reason, tb.reason, `${label}: the same reason`);
  eq(tb.reason, tr('ws.p6mode.r_launch'), `${label}: the reason is the browser limit`);
}
// 3. Collapse To...: menu and toolbar both ask the level, OK collapses to the chosen one, Cancel does nothing
const ctTb = tbItems.find(i => i.label === tr('ws.p6.collapse_to_dlg'));
eq(ctTb.act, { do: 'collapse-to' }, 'toolbar Collapse To... asks (barActions collapse-to)');
ok(readFileSync(new URL('../src/workspace/shell/barActions.ts', import.meta.url), 'utf8').includes("case 'collapse-to'"), 'barActions knows collapse-to');
const keys = ['Site', 'Site / Civil', 'Site / Civil / Piles', 'Plant', 'Plant / Pumps']; // group keys = WBS paths
const { levelOf } = await import('../src/analysis/gantt/filters.ts');
const depth = Math.max(...keys.map(levelOf));
const ctApp = (gantt) => { const log = []; return { log, project: { activities: [] }, _gtKeys: keys, state: { tab: 'gantt', gantt }, setState: (s) => log.push(typeof s === 'function' ? s({ gantt }) : s), wsRole: () => 'planner', wsToast() {} }; };
eq(levelsOf(ctApp({})).levels.length, depth, 'the levels are those of the open structure');
eq(levelsOf(ctApp({})).def, depth, 'default: the deepest level when everything shows');
eq(levelsOf(ctApp({ expandLevel: 2 })).def, 2, 'default: the level shown now');
let askedLv = null;
bindAskLevel((m, then) => { askedLv = { m, then }; });
for (const [how, run] of [['menu', (a) => ACTIONS.dxBarButtonCollapseTo(a)], ['toolbar', (a) => runAct(a, ctTb.act)]]) {
  askedLv = null;
  const a = ctApp({});
  await run(a);
  await new Promise(done => setTimeout(done, 5));
  ok(askedLv && askedLv.m.levels.length === depth, `${how}: Collapse To asks the level`);
  eq(a.log.filter(x => x.gantt && x.gantt.expandLevel != null).length, 0, `${how}: nothing collapses before OK`);
  askedLv.then(2);
  await new Promise(done => setTimeout(done, 20)); // the registry command loads lazily
  ok(a.log.some(x => x.gantt && x.gantt.expandLevel === 2), `${how}: OK collapses to the chosen level (2)`);
}
{ const a = ctApp({}); askedLv = null; ACTIONS.dxBarButtonCollapseTo(a); await new Promise(done => setTimeout(done, 5)); askedLv.then(99); await new Promise(done => setTimeout(done, 20)); eq(a.log.filter(x => x.gantt && x.gantt.expandLevel != null).length, 0, 'a level outside the structure is ignored'); }
bindAskLevel(null);
const ctx = readFileSync(new URL('../src/workspace/p6mode/CollapseToDialog.tsx', import.meta.url), 'utf8');
ok(ctx.includes('useDialog(') && ctx.includes('data-default="true"') && ctx.includes('role="dialog"') && ctx.includes('aria-modal="true"'), 'the dialog: P6 Confirm look, OK focused, Esc = Cancel, dialog role');

const sbCss = readFileSync(new URL('../src/workspace/shell/shell-bottom.css', import.meta.url), 'utf8');
const bandRule = (sel) => { const i = sbCss.indexOf(sel + ' {'); if (i < 0) return ''; const j = sbCss.indexOf('}', i); return j < 0 ? '' : sbCss.slice(i, j); };
const nmBand = bandRule('.ws-bp-sel .nm');
const kvBand = bandRule('.ws-bp-sel .kv');
ok(nmBand.includes('min-width: 0') && nmBand.includes('overflow: hidden') && nmBand.includes('text-overflow: ellipsis'), 'the selected activity name yields with an ellipsis when the band is tight');
ok(kvBand.includes('min-width: 0') && kvBand.includes('overflow: hidden') && kvBand.includes('text-overflow: ellipsis'), 'the selection metadata yields with an ellipsis instead of pushing the dock controls off-canvas');
ok(bandRule('.ws-bp-sel').includes('overflow: hidden') && bandRule('.ws-bp-sel .ibt').includes('width: 26px'), 'the band clips rather than scrolls and its icon buttons keep a fixed 26 px seat');

console.log(`\ntest-p6mode-m6: ${checks} checks passed`);
