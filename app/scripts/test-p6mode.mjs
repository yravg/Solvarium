// P6 Mode test suite (PM-001..004, PM-021, PM-024, PM-025, PM-026).
// Usage: node scripts/test-p6mode.mjs
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { MENUS, TOTALS, enabledIn } from '../src/workspace/p6mode/menu.js';
import { ACTIONS } from '../src/workspace/p6mode/actions.js';
import { P6_ICONS, NEW_P6_ICON_IDS } from '../src/workspace/logic/p6Icons.js';
import { MODES } from '../src/workspace/logic/modes.js';
import p6modeI18n from '../src/i18n/ws/p6mode.js';
import { toContextMenuItems, getSolvariumMenuItems } from '../src/workspace/p6mode/menuItems.js';

let checks = 0;
const ok = (c, msg) => { assert.ok(c, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };

console.log('--- Step 1: Menu data & live crawl parity ---');
eq(TOTALS.rows, 213, 'TOTALS reports 213 live rows');
const flat = [];
const walk = (items) => {
  for (const it of items) {
    flat.push(it);
    if (it.kids && it.kids.length) walk(it.kids);
  }
};
MENUS.forEach(m => walk(m.items));
const liveRows = flat.filter(x => !x.tree && !x.recent);
eq(liveRows.length, 213, 'MENUS contains exactly 213 live rows');

// Check evidence order and separators if evidence folder is available
const DIR = process.env.AIRL_P6MENU_DIR || 'G:\\My Drive\\(00) yravergework\\devSchedule\\PrimaveraP6\\docs\\p6-menubar';
if (existsSync(join(DIR, 'menu-live.json'))) {
  const live = JSON.parse(readFileSync(join(DIR, 'menu-live.json'), 'utf8'));
  eq(live.length, 213, 'menu-live.json has 213 rows');
  // verify top-level item names in order
  for (const m of MENUS) {
    const liveItems = live.filter(x => x.path.length === 2 && x.path[0] === m.name);
    eq(m.items.length, liveItems.length, `${m.name} items count matches menu-live.json (${m.items.length})`);
    for (let i = 0; i < m.items.length; i++) {
      eq(m.items[i].sep, liveItems[i].sep_before, `${m.name} > ${m.items[i].cap} separator matches live crawl`);
    }
  }
  console.log('Verified against live crawl menu-live.json');
} else {
  console.log('AIRL_P6MENU_DIR not present; verified committed menu.js data');
}

console.log('--- Step 2: Gap verdicts & greyed reasons ---');
for (const it of flat) {
  if (it.recent) continue;
  ok(it.gap && ['yes', 'partly', 'no'].includes(it.gap.s), `${it.cap} has valid gap verdict: ${it.gap ? it.gap.s : null}`);
}

console.log('--- Step 3: Live captions ---');
const helpMenu = MENUS.find(m => m.name === 'Help');
ok(helpMenu, 'Help menu exists');
ok(helpMenu.items.some(it => it.cap === 'About Primavera P6 Professional'), 'Help caption is "About Primavera P6 Professional"');
ok(!helpMenu.items.some(it => it.cap === 'About...'), 'Help does not contain static "About..."');

console.log('--- Step 4: Enable letters (M6 pure function) ---');
const sampleAWPR_X = { en: 'AWPR-X' };
eq(enabledIn(sampleAWPR_X, 'A'), true, 'AWPR-X enabled in A');
eq(enabledIn(sampleAWPR_X, 'W'), true, 'AWPR-X enabled in W');
eq(enabledIn(sampleAWPR_X, 'P'), true, 'AWPR-X enabled in P');
eq(enabledIn(sampleAWPR_X, 'R'), true, 'AWPR-X enabled in R');
eq(enabledIn(sampleAWPR_X, 'N'), false, 'AWPR-X disabled in N (-)');
eq(enabledIn(sampleAWPR_X, 'X'), true, 'AWPR-X enabled in X');

const sampleA_____ = { en: 'A-----' };
eq(enabledIn(sampleA_____, 'A'), true, 'A----- enabled in A');
eq(enabledIn(sampleA_____, 'W'), false, 'A----- disabled in W');
eq(enabledIn(sampleA_____, 'P'), false, 'A----- disabled in P');
eq(enabledIn(sampleA_____, 'R'), false, 'A----- disabled in R');
eq(enabledIn(sampleA_____, 'N'), false, 'A----- disabled in N');
eq(enabledIn(sampleA_____, 'X'), false, 'A----- disabled in X');

const sampleNone = { en: '------' };
for (const L of 'AWPRNX') {
  eq(enabledIn(sampleNone, L), false, `------ disabled in ${L}`);
}

console.log('--- Step 5: Menu icons (PM-025) ---');
ok(Array.isArray(NEW_P6_ICON_IDS) && NEW_P6_ICON_IDS.length >= 7, 'NEW_P6_ICON_IDS exported');
console.log('Newly drawn P6 icons in P6_ICONS:', NEW_P6_ICON_IDS.join(', '));
for (const id of NEW_P6_ICON_IDS) {
  ok(typeof P6_ICONS[id] === 'string' && P6_ICONS[id].length > 0, `P6_ICONS has new icon '${id}'`);
}

let iconRowCount = 0;
let nullRowCount = 0;
for (const it of flat) {
  if (it.icon != null) {
    iconRowCount++;
    ok(typeof P6_ICONS[it.icon] === 'string', `${it.cap} icon '${it.icon}' exists in P6_ICONS`);
  } else {
    nullRowCount++;
  }
}
ok(iconRowCount > 150, `Substantial icon coverage: ${iconRowCount} rows with icon`);
ok(nullRowCount > 30, `Rows without P6 icon have icon: null (${nullRowCount})`);

console.log('--- Step 6: Solvarium menu & keyboard shortcuts ---');
const solvItems = getSolvariumMenuItems({ setState: () => {} }, () => {});
eq(solvItems.length, 6, 'Solvarium menu has 6 items');
eq(solvItems[0].key, 'solv-mode', 'Mode… is first item in Solvarium menu');
ok(typeof solvItems[0].run === 'function', 'Mode… has click handler');
for (let i = 1; i < solvItems.length; i++) {
  eq(solvItems[i].disabled, true, `${solvItems[i].label} is disabled in M1`);
  ok(solvItems[i].reason, `${solvItems[i].label} has disabled reason`);
}

console.log('--- Step 7: Wired actions in M1 ---');
let ranLayout = false;
let openedF19 = false;
let openedHelp = false;
let openedNotes = false;

const dummyApp = {
  wsOpen: (id) => { if (id === 'F19') openedF19 = true; },
  state: { tab: 'gantt' },
  project: { activities: [] },
};

const viewItems = toContextMenuItems(MENUS.find(m => m.name === 'View').items, 'A', dummyApp, () => {});
const layoutSub = viewItems.find(it => it.label === 'Layout');
ok(layoutSub && layoutSub.sub, 'View > Layout has sub-items');
const openLayoutItem = layoutSub.sub.find(it => it.label === 'Open...');
ok(openLayoutItem, 'View > Layout > Open... found');
eq(openLayoutItem.disabled, false, 'View > Layout > Open... is enabled in Activities view');

const toolsItems = toContextMenuItems(MENUS.find(m => m.name === 'Tools').items, 'A', dummyApp, () => {});
const schedItem = toolsItems.find(it => it.label === 'Schedule ...');
ok(schedItem, 'Tools > Schedule ... found');
eq(schedItem.disabled, false, 'Tools > Schedule ... is enabled in Activities view');
schedItem.run();
ok(openedF19, 'Tools > Schedule ... calls F19');

const helpItems = toContextMenuItems(MENUS.find(m => m.name === 'Help').items, 'A', dummyApp, () => {});
const localHelp = helpItems.find(it => it.label === 'Local Help...');
ok(localHelp, 'Help > Local Help... found');
eq(localHelp.disabled, true, 'Help > Local Help... is disabled in A due to P6 en (-----?)');

const onlineHelp = helpItems.find(it => it.label === 'Online Help...');
ok(onlineHelp, 'Help > Online Help... found');
eq(onlineHelp.disabled, false, 'Help > Online Help... is enabled');

const whatsNew = helpItems.find(it => it.label === "What's New...");
ok(whatsNew, "Help > What's New... found");
eq(whatsNew.disabled, false, "Help > What's New... is enabled");

console.log('--- Step 8: Alt+key & P6 mode scoping in Bar.jsx ---');
const barSrc = readFileSync(new URL('../src/workspace/p6mode/Bar.jsx', import.meta.url), 'utf8');
ok(barSrc.includes("currentMode() !== 'p6'"), 'Bar.jsx scopes Alt+key to P6 mode only');
ok(barSrc.includes('role="menubar"'), 'Bar.jsx has role="menubar"');
ok(barSrc.includes('role="menuitem"'), 'Bar.jsx menu buttons have role="menuitem"');

console.log('--- Step 9: i18n keys complete in EN and ID ---');
const REQUIRED_KEYS = [
  'ws.p6mode.not_yet',
  'ws.p6mode.not_available',
  'ws.p6mode.aria_bar',
  'ws.p6mode.m_solvarium',
  'ws.p6mode.m_mode',
  'ws.p6mode.back_mode',
  'ws.p6mode.m_fill_down',
  'ws.p6mode.m_replace',
  'ws.p6mode.m_find',
  'ws.p6mode.m_local_help',
  'ws.p6mode.m_fav_script',
];
for (const k of REQUIRED_KEYS) {
  ok(typeof p6modeI18n.en[k] === 'string' && p6modeI18n.en[k].length > 0, `en has ${k}`);
  ok(typeof p6modeI18n.id[k] === 'string' && p6modeI18n.id[k].length > 0, `id has ${k}`);
}

console.log('--- Step 10: Mode integration ---');
const p6Entry = MODES.find(m => m.id === 'p6');
ok(p6Entry, 'MODES has p6');
ok(p6Entry.menuBar != null, 'MODES p6 entry has menuBar registered');

// --- M3 ---
console.log('\n--- M3: View menu ---');
const viewActions = (await import('../src/workspace/p6mode/actionsView.js')).default;
ok(typeof viewActions.dxBarButtonLayoutOpen === 'function', 'M3: Layout Open wired');
ok(typeof viewActions.mnuStatusBar === 'function', 'M3: Status Bar wired');
ok(typeof viewActions.dxBarButtonExpandAll === 'function', 'M3: Expand All wired');

// --- M4 ---
console.log('--- M4: Project and Enterprise menu actions ---');
const proj = (await import('../src/workspace/p6mode/actionsProject.js')).default;
const ent = (await import('../src/workspace/p6mode/actionsEnterprise.js')).default;
for (const id of Object.keys(proj)) ok(typeof proj[id] === 'function', `Project action ${id} is function`);
for (const id of Object.keys(ent)) ok(typeof ent[id] === 'function', `Enterprise action ${id} is function`);

const MENU_SRC = readFileSync(new URL('../src/workspace/p6mode/menu.js', import.meta.url), 'utf8');
for (const id of Object.keys(proj)) ok(MENU_SRC.includes(`"${id}"`) || MENU_SRC.includes(`'${id}'`) || MENU_SRC.includes(id), `Project id ${id} in menu.js`);
for (const id of Object.keys(ent)) ok(MENU_SRC.includes(id), `Enterprise id ${id} in menu.js`);

const stub = { wsOpen: (x) => { stub._opened = x; }, setState: (s) => { stub._state = s; } };
proj.mnuProjectActivities(stub); ok(stub._opened === 'F07', 'Activities -> F07');
proj.mnuProjectWBS(stub); ok(stub._opened === 'F21', 'WBS -> F21');
proj.mnuProjectExpenses(stub); ok(stub._opened === 'F78', 'Expenses -> F78');
ent.mnuConfigureCalendars(stub); ok(stub._opened === 'F03', 'Calendars -> F03');
ent.mnuFundingSources(stub); ok(stub._opened === 'F64', 'Funding -> F64');

// PM-021: a row greyed by its letter never runs its action (menuItems sets run=undefined when disabled)
{
  const { ACTIONS } = await import('../src/workspace/p6mode/actions.js');
  const flat = []; const walk = (xs) => xs.forEach(n => { flat.push(n); if (n.kids) walk(n.kids); });
  MENUS.forEach(m => walk(m.items));
  const greyed = flat.filter(n => ACTIONS[n.id] && n.en && !(n.kids && n.kids.length) && [...'AWPRNX'].some(L => !enabledIn(n, L)));
  ok(greyed.length > 0, `PM-021: ${greyed.length} wired rows are greyed in some view`);
  let ran = 0;
  const spy = { wsOpen: () => { ran++; }, setState: () => { ran++; } };
  for (const n of greyed) {
    const L = [...'AWPRNX'].find(x => !enabledIn(n, x));
    const [it] = toContextMenuItems([n], L, spy, () => {});
    ok(it.disabled === true && it.run === undefined, `PM-021: ${n.id} greyed in ${L} has no run`);
  }
  ok(ran === 0, 'PM-021: no greyed action ran');
}

console.log(`\ntest-p6mode: ${checks} checks passed`);

// --- M5 ---
console.log('--- M5: Tools & Admin actions ---');
const toolsMenu = MENUS.find(m => m.name === 'Tools');
const adminMenu = MENUS.find(m => m.name === 'Admin');
const toolsIds = [];
const walkIds = (items) => { for (const it of items) { if (it.id) toolsIds.push(it.id); if (it.kids) walkIds(it.kids); } };
const wiredTools = ['mnuToolsScheduling','mnuToolsResourceLeveling','mnuToolsApplyActuals','mnuToolsUpdateProgress','mnuGlobalChange','mnuToolsMonitorThresholds','mnuToolsIssueNavigator','mnuReportsReports','mnuReportsReportGroups','mnuReportsBatchReports','ReportWizard1','mnuProjectChecker','mnuReportsPublishWebSite','PublishActivityGrid1','PublishTrackingLayouts1'];
const wiredAdmin = ['mnuAdminPreferences','mnuAdminCategories','mnuAdminCurrencies'];
for (const id of [...wiredTools, ...wiredAdmin]) {
  const inTools = toolsMenu.items.some(x => x.id === id) || toolsMenu.items.some(x => x.kids && x.kids.some(k => k.id === id));
  const inAdmin = adminMenu.items.some(x => x.id === id);
  ok(inTools || inAdmin, `M5 wired id ${id} exists in Tools/Admin menu`);
  ok(typeof ACTIONS[id] === 'function', `M5 action ${id} is a function`);
}
const stubApp = { wsOpen: (id) => { stubApp._opened = id; }, setState: (s) => { stubApp._state = s; } };
for (const id of ['mnuToolsScheduling','mnuToolsResourceLeveling','mnuAdminCurrencies','mnuReportsPublishWebSite','mnuProjectChecker']) {
  stubApp._opened = null;
  ACTIONS[id](stubApp);
  ok(stubApp._opened !== null, `M5 ${id} calls wsOpen`);
}
// guard missing app
for (const id of ['mnuToolsScheduling','mnuAdminPreferences']) {
  let threw = false;
  try { ACTIONS[id](null); } catch (e) { threw = true; }
  ok(!threw, `M5 ${id} guards missing app`);
}
console.log('M5 block done');
