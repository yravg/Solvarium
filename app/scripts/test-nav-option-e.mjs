import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadFeatures } from './lib-workspace.mjs';
import {
  OPTION_E_MENUS,
  OPTION_E_TOOLBAR_GROUPS,
  buildOptionEMenuBar,
  buildOptionEMenuToolbar,
  buildOptionEToolbar,
  collectReachableFids,
  defaultOptionECustomPrefs,
  defaultToolbarButtons,
  menuShortcutButtons,
  menuShortcutFids,
  readOptionECustomPrefs,
  setMenuToolbarButtonVisible,
  toggleMenuShortcut,
  togglePinnedFeature,
  toggleToolbarButton,
  writeOptionECustomPrefs,
} from '../src/workspace/nav/optionEModel.ts';
import { getUiMode, setUiMode, UI_MODE_KEY } from '../src/workspace/logic/uiMode.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAV_DIR = path.join(ROOT, 'src', 'workspace', 'nav');

let passed = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  passed++;
};

const navFiles = fs.readdirSync(NAV_DIR);
const badJsFiles = navFiles.filter((f) => /\.(js|jsx)$/.test(f));
ok(badJsFiles.length === 0, `strict TS rule: zero .js/.jsx files in src/workspace/nav (found: ${badJsFiles.join(', ')})`);

const expectedMenus = [
  ['file', 'File'],
  ['edit', 'Edit'],
  ['view', 'View'],
  ['project', 'Project'],
  ['schedule', 'Schedule'],
  ['resources', 'Resources'],
  ['analysis', 'Analysis'],
  ['reports', 'Reports'],
  ['tools', 'Tools'],
  ['help', 'Help'],
];
assert.deepEqual(
  OPTION_E_MENUS.map((m) => [m.id, m.label]),
  expectedMenus,
  'exact 10 classic menus in MS Project-style order',
);
passed++;

const accels = OPTION_E_MENUS.map((m) => m.accel);
ok(new Set(accels).size === 10, 'all 10 Alt-key accelerators are unique');

const features = (await loadFeatures()).map((x) => x.d);
ok(features.length >= 200, `loaded all workspace features (${features.length})`);

const ctx = {
  features,
  role: 'admin',
  tab: 'gantt',
  noProject: false,
  canUndo: true,
  canRedo: false,
  criticalOn: false,
  recentExportsCount: 3,
  windows: [{ key: 'w1', id: 'F07', name: 'Gantt view', on: true }],
  panels: { nav: true, insp: true, bottom: false, status: true, max: false },
};

const menuBar = buildOptionEMenuBar(ctx);
assert.equal(menuBar.length, 10, 'menuBar contains exactly 10 top-level menus');
passed++;

const reachable = collectReachableFids(menuBar);
const missingFids = features.map((f) => f.id).filter((id) => !reachable.has(id));
assert.deepEqual(missingFids, [], `every registered F/U number is reachable in the 10 classic menus (missing: ${missingFids.join(', ')})`);
passed++;

const vagueMore = [];
const scanMore = (items, menuLabel) => {
  for (const it of items) {
    if (/^\s*more\b/i.test(it.label) || /\bmore\.\.\./i.test(it.label)) vagueMore.push(`${menuLabel}:${it.label}`);
    if (it.sub) scanMore(it.sub, menuLabel);
  }
};
for (const m of menuBar) scanMore(m.items, m.label);
assert.deepEqual(vagueMore, [], `zero vague "More" bucket in Option E menus (found: ${vagueMore.join(', ')})`);
passed++;

const tbGroups = buildOptionEToolbar(ctx);
assert.deepEqual(
  tbGroups.map((g) => g.id),
  OPTION_E_TOOLBAR_GROUPS.map((g) => g.id),
  'all 5 labelled toolbar groups rendered',
);
passed++;

const allTbBtns = tbGroups.flatMap((g) => g.buttons);
for (const label of ['Schedule (F9)', 'Level', 'Critical Path', 'Baseline', 'Update Progress', 'Look-Ahead', 'Add', 'Link', 'Resources', 'DCMA Check', 'Reports', 'Recent Exports', 'Customize...']) {
  ok(allTbBtns.some((b) => b.label === label), `labelled toolbar includes "${label}"`);
}
const recentBtn = allTbBtns.find((b) => b.id === 'tb:recent-exports');
assert.equal(recentBtn?.badgeCount, 3, 'Recent Exports toolbar button carries live export count');
passed++;

const reports = menuBar.find((menu) => menu.id === 'reports');
const file = menuBar.find((menu) => menu.id === 'file');
const idsFor = (menu, prefs) => buildOptionEMenuToolbar(ctx, menu, prefs).flatMap((group) => group.buttons.map((button) => button.id));
const migrated = { hiddenIds: ['tb:recent-exports'], pinnedFids: ['F66'] };
ok(!idsFor(file, migrated).includes('tb:recent-exports') && !idsFor(reports, migrated).includes('tb:recent-exports'),
  'legacy visibility follows the existing Recent Exports action into both toolbars');
const perMenu = setMenuToolbarButtonVisible(migrated, 'reports', 'tb:recent-exports', true);
ok(idsFor(reports, perMenu).includes('tb:recent-exports') && !idsFor(file, perMenu).includes('tb:recent-exports'),
  'per-menu visibility overrides the legacy setting only in that menu');
ok(idsFor(file, perMenu).includes('tb:pin:F66') && idsFor(reports, perMenu).includes('tb:pin:F66'),
  'shared pins appear on both toolbars');

const viewerBar = buildOptionEMenuBar({ ...ctx, role: 'viewer' });
const schedCpm = viewerBar.find((m) => m.id === 'schedule')?.items.find((i) => i.key === 'sched:cpm');
assert.equal(schedCpm?.disabled, true, 'viewer role disables Schedule (CPM)');
passed++;

const mem = new Map();
const fakeStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
};
let prefs = defaultOptionECustomPrefs();
prefs = toggleToolbarButton(prefs, 'tb:add');
prefs = togglePinnedFeature(prefs, 'F66');
writeOptionECustomPrefs(prefs, fakeStorage);
const reloaded = readOptionECustomPrefs(fakeStorage);
assert.deepEqual(reloaded, { hiddenIds: ['tb:add'], pinnedFids: ['F66'] }, 'toolbar customization persists cleanly');
passed++;

const customGroups = buildOptionEToolbar(ctx, reloaded);
const customBtns = customGroups.flatMap((g) => g.buttons);
ok(!customBtns.some((b) => b.id === 'tb:add'), 'hidden default button removed from toolbar');
ok(customBtns.some((b) => b.id === 'tb:pin:F66'), 'pinned F66 button added to Toolbar group');
ok(defaultToolbarButtons(ctx).length >= 12, 'defaultToolbarButtons exposes full list for Customize modal');

let scoped = toggleMenuShortcut(defaultOptionECustomPrefs(), 'project', 'F57');
scoped = toggleMenuShortcut(scoped, 'project', 'F40');
scoped = toggleMenuShortcut(scoped, 'schedule', 'F66');
assert.deepEqual(menuShortcutFids(scoped, 'project'), ['F57', 'F40'], 'menu shortcuts stay on their own menu');
assert.deepEqual(menuShortcutFids(scoped, 'schedule'), ['F66'], 'another menu keeps its own shortcut list');
assert.deepEqual(menuShortcutFids(scoped, 'file'), [], 'menus without shortcuts stay empty');
writeOptionECustomPrefs(scoped, fakeStorage);
const scopedReload = readOptionECustomPrefs(fakeStorage);
assert.deepEqual(scopedReload.menuShortcuts, { project: ['F57', 'F40'], schedule: ['F66'] }, 'menu shortcuts persist across reload');
const off = toggleMenuShortcut(scopedReload, 'project', 'F57');
assert.deepEqual(menuShortcutFids(off, 'project'), ['F40'], 'toggling removes a shortcut');
const emptied = toggleMenuShortcut(off, 'schedule', 'F66');
assert.equal(emptied.menuShortcuts.schedule, undefined, 'empty menu shortcut lists are dropped');
const scopedButtons = menuShortcutButtons(ctx, 'project', scopedReload);
assert.deepEqual(scopedButtons.map((b) => b.id), ['tb:pin:F57', 'tb:pin:F40'], 'menu shortcut buttons map to feature buttons');
assert.equal(scopedButtons[0].fid, 'F57', 'a shortcut button opens its feature screen');
passed += 2;

assert.equal(getUiMode(fakeStorage), 'old', 'uiMode defaults to old');
setUiMode('new', fakeStorage);
assert.equal(fakeStorage.getItem(UI_MODE_KEY), 'new', 'uiMode persists new');
assert.equal(getUiMode(fakeStorage), 'new', 'uiMode reads new');
setUiMode('old', fakeStorage);
assert.equal(getUiMode(fakeStorage), 'old', 'uiMode reverts cleanly to old');
passed += 4;

console.log(`PASS test-nav-option-e: ${passed} assertions passed (${features.length}/${features.length} F/U screens reachable)`);
