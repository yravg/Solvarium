// Home tab step 2 (docs/roadmap/home-tab.md; PRD HOM-001 to 009; canvas board HM15): the pure core workspace/logic/homeMenu.js,
// its strings in every language, and the wiring of the tab (first in the tab row, own page, no ribbon).
// Usage: node scripts/test-home-tab.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as H from '../src/workspace/logic/homeMenu.js';
import * as C from '../src/workspace/logic/commands.js';
import { MAIN_TABS, GROUPS } from '../src/workspace/logic/headerNav.js';
import { loadFeatures } from './lib-workspace.mjs';
import home from '../src/i18n/ws/home.json' with { type: 'json' };

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));
const src = (p) => readFileSync(fileURLToPath(new URL('../src/' + p, import.meta.url)), 'utf8');

// ---- menu: six tabs as on HM15, every item a real command (or the one menu bar action), no dead control (HOM-007)
eq(H.MENU.map(t => t.id), ['file', 'conn', 'skedy', 'view', 'help', 'quick'], 'six menu tabs in the HM15 order');
const features = (await loadFeatures()).map(x => x.d);
const views = MAIN_TABS.map(k => ({ key: k, label: k }));
const known = new Set(C.buildCommands({ app: {}, features, views, role: 'planner', projects: [] }).map(c => c.id));
const items = H.MENU.flatMap(t => t.groups.flatMap(g => g.items));
eq(items.filter(i => i.cmd && !known.has(i.cmd)).map(i => i.cmd), [], 'every menu item names a command commands.js builds');
eq(items.filter(i => !i.cmd).map(i => i.act && i.act.do), ['new-project'], 'the one item without a palette command is the menu bar action new-project');
ok(H.MENU.every(t => t.groups.every(g => g.items.length >= 1 && g.items.length <= 3)), 'each group holds one to three items (three rows of the menu bar)');

// ---- item state: a schedule item without a schedule is greyed with the reason (HOM-041); an unknown command is never live
const save = items.find(i => i.cmd === 'save-version');
eq(H.itemState(save, { hasProject: false, known }), { disabled: true, reason: 'ws.home.needs_schedule' }, 'Save version without a schedule: disabled, says why');
eq(H.itemState(save, { hasProject: true, known }), { disabled: false, reason: '' }, 'Save version with a schedule: live');
eq(H.itemState({ cmd: 'open:F999' }, { hasProject: true, known }), { disabled: true, reason: 'ws.home.not_available' }, 'a command the registry lacks is disabled, not dead');

// ---- width: below 1100 px Help and Quick access fold into More, File stays first (HOM-009)
eq(H.menuTabs(1528), { shown: ['file', 'conn', 'skedy', 'view', 'help', 'quick'], more: [] }, '1528 px: all six');
eq(H.menuTabs(1024), { shown: ['file', 'conn', 'skedy', 'view'], more: ['help', 'quick'] }, '1024 px: Help and Quick access in More');
eq([H.menuTabs(1099).more.length, H.menuTabs(1100).more.length], [2, 0], 'the fold point is 1100 px');

// ---- greeting (HOM-006): hand-picked hours
eq([0, 4, 5, 11, 12, 17, 18, 21, 22, 23].map(H.partOfDay), ['night', 'night', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night', 'night'], 'part of day at the edges');
eq(H.partOfDay('x'), 'afternoon', 'a bad hour falls back to afternoon');
eq(H.greeting({ hour: 14, name: 'Enrico', seed: 0 }), { key: 'ws.home.hi_afternoon_1', vals: { name: 'Enrico' } }, '14:00, seed 0: first afternoon line with the name');
eq(H.greeting({ hour: 1, name: 'Enrico', seed: 0.99 }), { key: 'ws.home.hi_night_3', vals: { name: 'Enrico' } }, '01:00, seed 0.99: third night line (3 lines, floor(0.99 x 3) = 2)');
eq(H.greeting({ hour: 9, name: '  ', seed: 0.5 }), { key: 'ws.home.hi_morning_2_anon', vals: {} }, 'no name: the anon line, so no stray comma (floor(0.5 x 2) = 1)');
eq(H.greeting({ hour: 9, name: 'A', seed: 7 }).key, 'ws.home.hi_morning_2', 'a seed past 1 clamps to the last line');

// ---- context line (HOM-005) and side menu schedules (HOM-008)
eq(H.contextLine({ name: 'Demo', activities: [{}, {}, {}] }, '15-Jul-24'), { name: 'Demo', activities: 3, dataDate: '15-Jul-24' }, 'context line: name, activity count, data date');
eq(H.contextLine(null), null, 'no project: no context line');
// WF-T07 / HOM-040: the schedule open on Home is a Projects version or any loaded schedule with activities (including the built-in start plan); data date is the file's day
const P3 = { name: 'Depot', activities: [{}, {}, {}] };
eq(H.openOf({ active: true, project: P3, dataDate: '2025-01-27' }), { name: 'Depot', activities: 3, dataDate: '2025-01-27' }, 'openOf: a Projects version, with the status bar data date');
eq(H.openOf({ custom: true, project: P3, fileDataDate: '2025-01-27T08:00', dataDate: '27-Jan-25' }), { name: 'Depot', activities: 3, dataDate: '2025-01-27' }, 'openOf: an import not filed yet (the parent prompt, or the store still saving) is open; its data date is the file\'s day, not the time');
eq(H.openOf({ custom: false, active: false, project: P3, dataDate: '15-Jul-24' }), { name: 'Depot', activities: 3, dataDate: '15-Jul-24' }, 'openOf: the built-in start plan with activities counts as an open schedule (HOM-040)');
eq(H.openOf({ custom: true, project: { name: 'Empty', activities: [] } }), null, 'openOf: an empty start plan is not an open schedule');
eq(H.openOf({ custom: false, active: false, project: { name: 'Empty', activities: [] }, dataDate: '15-Jul-24' }), null, 'openOf: an empty unsaved schedule is not open (HOM-040)');
const rows = [{ id: 'a', name: 'Bravo', activities: 30, opened: 10 }, { id: 'b', name: 'Alpha', activities: 17, opened: 10 }, { id: 'c', name: 'Old', activities: 120, opened: 1 },
  { id: 'd', name: 'New', activities: null, opened: 99 }, { id: 'e', name: 'x', opened: 2 }, { id: 'f', name: 'y', opened: 3 }];
eq(H.sideSchedules(rows).map(r => r.id), ['d', 'b', 'a', 'f', 'e'], 'side menu: five most recent, a tie sorts by name');
eq(H.sideSchedules(rows)[0].count, null, 'an unknown activity count stays null, not 0');
eq(H.sideSchedules('nope'), [], 'bad rows: empty list');

// ---- strings: every key the core names exists in English and Indonesian (HOM-009)
const keys = new Set([...H.MENU.flatMap(t => [t.label, t.about, ...t.groups.flatMap(g => [g.label, ...g.items.map(i => i.label)])]),
  ...Object.entries(H.LINES).flatMap(([p, n]) => Array.from({ length: n }, (_, i) => [`ws.home.hi_${p}_${i + 1}`, `ws.home.hi_${p}_${i + 1}_anon`]).flat()),
  'ws.home.needs_schedule', 'ws.home.not_available']);
eq([...keys].filter(k => !home.en[k]), [], 'every core key has English text');
eq([...keys].filter(k => !home.id[k]), [], 'every core key has Indonesian text');
eq(Object.keys(home.en).filter(k => !home.id[k]), [], 'Indonesian has every English key');
ok(Object.entries(home.en).filter(([k]) => /_anon$/.test(k)).every(([, v]) => !v.includes('{name}')), 'an anon line never names anyone');
ok(Object.entries(home.en).filter(([k]) => /^ws\.home\.hi_/.test(k) && !/_anon$/.test(k)).every(([, v]) => v.includes('{name}')), 'a named line uses the name');

// ---- wiring (HOM-001, HOM-002): Home is the first tab and the first group; its page has no ribbon
eq(MAIN_TABS[0], 'home', 'home is the first main tab');
eq(GROUPS[0], { id: 'home', tabs: ['home'] }, 'Home is the first group of the tab row');
ok(/tab === 'home'/.test(src('App.jsx')), 'App renders the Home page on #tab=home');
ok(/home-thr-split/.test(src('views/HomeTab.jsx')) && /<HomeHistoryPane/.test(src('views/HomeTab.jsx')), 'a Home thread uses the right-side History pane plus a full-width column');
ok(/< 1100/.test(src('workspace/logic/homeSide.js')) && /max-width: 719px/.test(src('views/home-page.css')), 'below 1100 px the History pane hides and the thread gets the page width');
ok(/thread = threadOn;/.test(src('views/HomeTab.jsx')) && /home-thread-empty/.test(src('views/HomeThread.jsx')), 'an empty open chat still shows the thread and an empty line');
ok(/\.home-thr-log \{[^}]*overflow-y: auto/.test(src('views/home-page.css')), 'the Home thread log scrolls itself, like Assist');
ok(/\.home-thr \.home-cmp-tx \{[^}]*height: 112px/.test(src('views/home-page.css')) && /\.home-thr \.home-cmp-tx \{[^}]*resize: vertical/.test(src('views/home-page.css')), 'the Home thread composer is taller and the user can grow it');
ok(/html\.ws-focus \.home-thr \.home-cmp-tx \{ height: 88px;/.test(src('views/home-page.css')), 'Focus starts the Home thread composer shorter so the log is taller');
ok(/html\.ws-focus \.home-body > \.home-side/.test(src('workspace/quick/quick.css')), 'Focus hides the Home hub side menu');
ok(/html\.ws-focus \.home-body > \.home-side/.test(src('workspace/quick/quick.css')), 'Focus hides the Home side menu; the History pane is a toggle');
ok(/html\.ws-focus \.home-thr-bar \{ padding: 8px 0 6px; \}/.test(src('views/home-page.css')) && /home-thread-assist/.test(src('views/home-page.css')), 'Focus shortens the Home thread bar and hides Open in Assist');
ok(/hdr-focus/.test(src('workspace/ShellChrome.jsx')) && /className=\{'btn icon' \+ \(focusMode/.test(src('workspace/ShellChrome.jsx')) && /ChromeToggles where="row"/.test(src('views/Header.jsx')) && /ChromeToggles where="tabs"/.test(src('views/Header.jsx')), 'Focus sits by the window controls as a compact icon button, and on the tab row when the title bar is hidden');
ok(/gt-barwrap/.test(src('views/Header.jsx')) && /BarComp[\s\S]*ChromeToggles where="tabs"/.test(src('views/Header.jsx')), 'P6 and Spider menu bars keep Focus when the title bar is hidden');
ok(/switcher-name/.test(src('views/Header.jsx') + src('views/ProjectSwitcher.jsx')), 'the project pill shows the open name');
ok(/pill.switcher .hdr-proj/.test(src('styles.css')), 'a long project name ellipsizes in the pill');

if (fails) { console.log(`\n${fails} check(s) FAILED`); process.exit(1); }
console.log('\ntest-home-tab: all checks passed');
