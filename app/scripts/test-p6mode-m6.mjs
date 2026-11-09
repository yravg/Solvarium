// P6 Mode wave M6: dialog parity (PM-030). Every P6 menu row that opens a P6 dialog (menu.js `dlg` = a P6 form) opens the Solvarium
// window or dialog that does that job, or stays grey with its reason; a menu row and the P6 toolbar button for the same command open the
// same window. Control-by-control parity needs menu-dialogs.md and the form outlines, which are not in the repo (see docs/handoff/p6-mode.md).
// Usage: node scripts/test-p6mode-m6.mjs
import assert from 'node:assert/strict';
import { MENUS, enabledIn } from '../src/workspace/p6mode/menu.js';
import { ACTIONS } from '../src/workspace/p6mode/actions.js';
import { keyOf } from '../src/workspace/p6mode/mechanics.js';
import { toContextMenuItems } from '../src/workspace/p6mode/menuItems.js';
import { bindAsk } from '../src/workspace/p6mode/ask.js';
import { P6_BARS } from '../src/workspace/logic/p6Toolbars.js';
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
    project: { activities: [], ext: {} }, state: { tab: 'gantt', gantt: {} }, wsRole: () => 'planner',
    wsOpen: (id, p) => out.push('open:' + id + (p && p.tab ? ':' + p.tab : '')),
    setState: (s) => { const v = typeof s === 'function' ? s({ gantt: {}, sub: {} }) : s; for (const k of ['gtColsOpen', 'gtGroupDlg', 'menu']) if (v && v[k]) out.push('state:' + k + '=' + v[k]); if (v && v.tab) out.push('tab:' + v.tab); },
    projUiSet: (o) => out.push('new-project:' + !!(o && o.new)), gtOpenPanel: () => out.push('gantt-panel'), gtSetTab: (t) => out.push('gantt-panel:' + t),
    wsApi: () => ({ prefs: () => ({ get: (k, d) => d, set() {} }) }),
  };
  bindAsk((a) => out.push('ask:' + a));
  const before = bus.get('p6bp.customize', null);
  globalThis.document = { querySelector: (sel) => ({ click: () => out.push('click:' + sel) }) };
  const res = ACTIONS[keyOf(r.n, r.path)](app);
  if (res && typeof res.then === 'function') out.push(await res.then(() => 'async', e => (/F10Window/.test(String(e && e.message)) ? 'calc' : 'async-error')));
  await new Promise(done => setTimeout(done, 5)); // the Gantt settings panel opens on the next tick
  if (bus.get('p6bp.customize', null) !== before) out.push('customize-activity-details');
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
eq(await effect(at('Admin>Financial Period Templates...')), ['open:F77'], 'Financial Period Templates opens the cost and material periods (F77)');

console.log('--- A menu row and the P6 toolbar button for the same command open the same window ---');
const byCap = new Map();
for (const [, , bar, list] of P6_BARS) for (const [label, , spec] of list) if (spec && spec.startsWith('f:')) byCap.set(label, [...(byCap.get(label) || []), spec.split(':')[1]]);
// Known and kept (owner review): the menu row opens another window than the toolbar for the same caption
const KEPT = {
  'Enterprise>OBS...': 'F21 Structures holds the OBS; the toolbar opens F74 access rights',
  'Enterprise>Resource Curves...': 'F17 resource master; the toolbar opens F57 resource periods',
};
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

console.log(`\ntest-p6mode-m6: ${checks} checks passed`);
