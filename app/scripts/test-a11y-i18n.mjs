// T-17-14: Indonesian coverage and accessibility of the main screens (UX-14 UX-18 UX-19 UX-21 UX-24 QA-16 QA-17 QA-18 QA-19).
// Plain node: pure keyboard logic, the string tables, and source checks on the views that render them. The browser half is test-a11y-ui.mjs.
import { readFileSync, readdirSync } from 'fs';
import { gridAction, activeRowKey, parentRow } from '../src/workspace/logic/gridNav.js';
import { wrapIndex } from '../src/util/modalFocus.ts';
import { TABLES, loadTable } from '../src/i18n/index.ts';
await loadTable('id'); // the Indonesian table loads on demand (bundle plan step 2)
import a11y from '../src/i18n/ws/a11y.json' with { type: 'json' };
import c04 from '../src/i18n/ws/c04.json' with { type: 'json' };
import { CMD_LABELS } from '../src/workspace/logic/commandLabels.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');
const k = (key, o = {}) => ({ key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...o });

// ---- UX-14 / QA-17: treegrid keyboard model
const rows = [
  { key: 'g_A', isGroup: true, gOpen: true, lvl: 0 },
  { key: 'A1', aid: 'A1', lvl: 1 },
  { key: 'A1:r', aid: 'A1', isAsg: true, lvl: 2 },
  { key: 'A2', aid: 'A2', lvl: 1 },
  { key: 'g_B', isGroup: true, gOpen: false, lvl: 0 },
];
ok(gridAction(rows, 1, k('ArrowDown')).focus === 2, 'ArrowDown moves one row');
ok(gridAction(rows, 0, k('ArrowUp')).focus === 0, 'ArrowUp stops at the first row');
ok(gridAction(rows, 2, k('End')).focus === 4 && gridAction(rows, 3, k('Home')).focus === 0, 'Home / End');
ok(gridAction(rows, 0, k('PageDown')).focus === 4, 'PageDown clamps');
ok(gridAction(rows, 4, k('ArrowRight')).toggle === 4, 'ArrowRight opens a closed phase');
ok(gridAction(rows, 0, k('ArrowRight')).focus === 1, 'ArrowRight on an open phase steps into it');
ok(gridAction(rows, 0, k('ArrowLeft')).toggle === 0, 'ArrowLeft closes an open phase');
ok(gridAction(rows, 3, k('ArrowLeft')).focus === 0 && parentRow(rows, 3) === 0, 'ArrowLeft on an activity goes to its phase');
ok(gridAction(rows, 1, k('Enter')).open === 1 && gridAction(rows, 1, k('F2')).open === 1, 'Enter / F2 open the activity');
ok(gridAction(rows, 4, k('Enter')).toggle === 4, 'Enter on a phase folds it');
ok(gridAction(rows, 2, k('Enter')) === null, 'Enter on an assignment row does nothing');
ok(gridAction(rows, 3, k(' ')).select === 3, 'Space selects');
ok(gridAction(rows, 3, k('F10', { shiftKey: true })).menu === 3 && gridAction(rows, 3, k('ContextMenu')).menu === 3, 'Shift+F10 / menu key open the row menu');
ok(gridAction(rows, 1, k('ArrowDown', { ctrlKey: true })) === null, 'Ctrl+arrows are left to other handlers (F39 keys)');
ok(activeRowKey(rows, null, 'A2') === 'A2' && activeRowKey(rows, 'gone', null) === 'g_A' && activeRowKey(rows, 'A1', 'A2') === 'A1', 'roving tab stop: focused, else selected, else first');
const tab = src('views/GanttTab.jsx');
for (const s of ["role: 'treegrid'", "role: 'row'", "'aria-selected'", "'aria-expanded'", "'aria-level'", 'role="gridcell"', 'onKeyDown: gridKey', "tr('ws.gt.grid_label')"]) ok(tab.includes(s), 'GanttTab treegrid: ' + s);

// ---- UX-007: the grid is ONE roving tab stop; a mouse press seats the row's own keyboard focus and no inner layer steals a Tab
const barLines = tab.split('\n').filter(l => l.includes('className="gt-bar"'));
ok(barLines.length >= 2 && barLines.every(l => !/tabIndex/.test(l)), 'no .gt-bar layer carries a tabIndex of its own');
ok(!/tabIndex=\{it\.focus/.test(tab), 'interference layers never carry a tabIndex');
ok(/onMouseDown: \(e\) => \{ const t = e\.target; if \(!t \|\| !t\.closest/.test(tab), 'the row itself owns the mouse-seat handler');
ok(tab.includes("closest('button,a[href],input,select,textarea,[contenteditable=") && tab.includes('if (focusKey !== r.key) setFocusKey(r.key);'), 'widgets inside the row keep their own keys');
ok(/e\.currentTarget\.focus\(\{ preventScroll: true \}\)/.test(tab), 'a mouse press seats DOM focus on the pressed row itself');
const seatHits = (tab.match(/\.\.\.rowA11y\(r, k\)/g) || []).length;
ok(seatHits >= 3, 'every row kind spreads the shared row a11y props (' + seatHits + ' templates)');

// ---- QA-16: context menu from the keyboard
const gi = src('views/GanttInteract.jsx');
for (const s of ['role="menuitem" tabIndex={-1}', "case 'ArrowDown'", "case 'ArrowLeft'", "case 'Home'", 'onKeyDown={menuKey}', 'first.focus(', 'back.focus(', "aria-haspopup={it.sub"]) ok(gi.includes(s), 'Gantt menu keyboard: ' + s);

// ---- QA-18: focus trap and return
ok(wrapIndex(3, 2, false) === 0 && wrapIndex(3, 0, true) === 2, 'Tab wraps at both ends');
ok(wrapIndex(3, 1, false) === -1 && wrapIndex(3, -1, false) === 0 && wrapIndex(3, -1, true) === 2 && wrapIndex(0, 0, false) === -1, 'Tab inside the list is left to the browser; from outside it enters');
ok(src('main.tsx').includes('installModalFocus()'), 'main.jsx installs the dialog focus manager');

// ---- UX-18: Indonesian coverage of the strings the review saw in English
const en = TABLES.en, id = TABLES.id;
for (const key of Object.keys(a11y.en)) {
  ok(typeof id[key] === 'string' && id[key].length > 0, 'id has ' + key);
  ok(/^ws\.[a-z0-9_]+\.[a-zA-Z0-9_]+$/.test(key), 'ws key shape: ' + key);
}
const SAME_OK = new Set(['ws.tab.gantt', 'ws.tab.data', 'ws.gt.h_dur', 'ws.kpi.st_baseline', 'ws.lang.id_full',
  // Solvarium brand names are not translated (brand sheet)
  'ws.kpi.st_optimized', 'ws.kpi.st_leveled', 'ws.tab.risk', 'ws.tab.forensics', 'ws.tab.timecost', 'ws.tab.drag', 'ws.tab.assurance',
  // the same word in Indonesian
  'ws.gsf.r_target', 'ws.gsd.ok']);
for (const key of Object.keys(a11y.en)) if (!SAME_OK.has(key)) ok(a11y.en[key] !== a11y.id[key], 'translated, not copied: ' + key);
const DENY = ['Total cost', 'Optimize ▸', 'Ask agent to accelerate', 'Rules (built-in)', "'Activities'", "'Resources'", "'Timeline'", "'Materials'", "'ACTIVITY'", "'CHANGE'",
  "'⇄ links on'", "'▦ WBS on'", 'AIRL leveled — resource-feasible', "'Overloaded res-days'", "label: 'activity'", "label: 'critical'", "'How it works'", "'Drag Lab'"];
const viewSrc = src('App.tsx') + src('state/ganttView.js') + src('workspace/shell/HeaderNav.jsx') + (src('state/agentChat.ts') + src('state/agentChatTurns.ts'));
for (const w of DENY) ok(!viewSrc.includes(w), 'no hard-coded English left: ' + w);
ok(!src('views/AgentTab.tsx').includes('{greetingText()}'), 'agent greeting goes through tr()');
ok(id['ws.hdr.g_assist'] !== id['ws.rb.c_help'], 'Assist and Help have different Indonesian names (' + id['ws.hdr.g_assist'] + ')');
ok(en['ws.gt.g_activities'].includes('{n}') && id['ws.gt.g_activities'].includes('{n}'), 'slots kept in both languages');

// ---- UX-19: visible EN | ID toggle, palette command, bilingual search
ok(src('views/LangPick.tsx').includes('export function LangToggle'), 'LangToggle exists');
ok(!(src('views/Header.tsx').match(/<LangToggle /g) || []).length && /<LangSettings/.test(src('views/Header.tsx')), 'language lives in Settings, not the header row');
ok(CMD_LABELS['lang-id'] && /Indonesia/.test(CMD_LABELS['lang-id'][0]), 'palette has Interface language: Bahasa Indonesia');
const cmds = src('workspace/logic/commands.js');
ok(cmds.includes("id: 'lang-id'") && cmds.includes("'Alt+Shift+I'"), 'lang-id on Alt+Shift+I');
ok(cmds.includes('...(CMD_LABELS[c.id] || [])'), 'commands are searchable by both language labels');

// ---- UX-21: no CSS text under 9.5 px (the smallest size of the four-panel mock: ribbon captions) in the shared style sheets
const small = /(font-size:\s*|font:\s*(?:[a-z]+\s+)?(?:\d{3}\s+)?)((?:[5-8](?:\.\d+)?|9(?:\.[0-4]\d*)?))px/g;
for (const f of ['styles.css', 'workspace/ws.css', 'projects/projects.css']) { const m = src(f).match(small) || []; ok(m.length === 0, f + ': no font size under 9.5px (' + m.slice(0, 3).join(' | ') + ')'); }

// ---- UX-24: icon-only buttons carry an aria-label
const hdr = src('views/Header.tsx');
ok(!hdr.includes('aria-label="Export"') && !hdr.includes('aria-label="More actions"'), 'header icon labels go through tr()');
// the seat may announce the plain base word or compose the reviewed region qualifier (UX-012 pairs), but every
// declaration must derive from the locale-table key, never a hardcoded English word
ok((hdr.match(/data-testid="search-settings"/g) || []).length === (hdr.match(/aria-label=\{tr\('ws\.a11y\.search_settings'\)/g) || []).length, 'every search-settings caret has a label (plain or qualified via the locale table)');
// ---- UX-012: the flyout seats name themselves from the locale table, never a hardcoded English word
const ssStart = hdr.indexOf('function SearchSettings');
const ssBody = ssStart >= 0 ? hdr.slice(ssStart, hdr.indexOf('\n}', ssStart)) : '';
ok(ssBody.length > 200, 'search-settings flyout component found');
const lblTotal = (ssBody.match(/<span className="lbl">/g) || []).length;
const lblTr = (ssBody.match(/<span className="lbl">\{tr\('/g) || []).length;
ok(lblTotal >= 7 && lblTotal === lblTr, 'every objective/effort/rule/iters/samples/seed/links seat label comes from the locale table (' + lblTr + '/' + lblTotal + ')');
ok((ssBody.match(/placeholder=/g) || []).length === (ssBody.match(/placeholder=\{tr\('/g) || []).length, 'budget inputs take their auto placeholder from the locale table');
ok(!/\[\s*'(?:LST|LFT|SLK|ES|MTS)',\s*'/.test(ssBody) && !/—\s*(?:latest start|earliest start|min slack|most total successors)/.test(hdr), 'rule options render the locked SCHEDOPTIONS codes, never translated prose descriptions');
for (const key of ['o_time', 'o_cost', 'ef_quick', 'ef_standard', 'ef_deep']) {
  ok(typeof c04.en['ws.opts.' + key] === 'string' && !!c04.en['ws.opts.' + key] && typeof c04.id['ws.opts.' + key] === 'string' && !!c04.id['ws.opts.' + key], 'chip vocabulary ws.opts.' + key + ' exists in EN and ID');
}
// the flyout reads feature-window strings from the lazy chunk: both header forms must register it before
// any seat can announce a raw key (the same contract GanttTab/DashboardTab/DataTab honour)
ok((hdr.match(/useWsStrings\(\)/g) || []).length >= 2, 'every header form loads the feature-window string chunk before the flyout renders (' + (hdr.match(/useWsStrings\(\)/g) || []).length + ' registrations)');
const LOCALE_TABLE_KEYS = ['objective', 'effort', 'rule', 'iters', 'samples', 'seed', 'links', 'auto'];
for (const code of Object.keys(TABLES)) {
  const tb = TABLES[code];
  if (!tb) continue;
  const missing = LOCALE_TABLE_KEYS.filter(k => {
    const v = tb['ws.opts.' + k];
    return typeof v !== 'string' || !v.trim();
  });
  // T-17-05: a draft table may leave a key out (English shows), but then NO seat may hardcode the word instead
  ok(missing.length === LOCALE_TABLE_KEYS.length || missing.length === 0, code + ': ws.opts seat vocabulary is either fully translated or fully absent (' + missing.length + '/' + LOCALE_TABLE_KEYS.length + ')');
}
ok(src('views/Rail.tsx').includes("aria-label={tr('ws.a11y.collapse'"), 'rail toggles are labelled');
ok(src('onboarding/TourLaunch.jsx').includes("aria-label={tr('tour.take')}"), 'take a tour is labelled');
ok(/aria-label=\{[^}]*api\.t\('ws\.a11y\.layout_menu'\)/.test(src('workspace/components/SelectorBar.tsx')), 'layout ▾ is labelled');
// static sweep: a <button> whose only child is a glyph must have aria-label (the files this track touched)
const GLYPH = /<button\b((?:(?!>)[\s\S])*)>\s*(?:[▾▴▸◂‹›⤓⋯↑×✕?]|\{[^{}]*'[▾▴▸‹›]'[^{}]*\})\s*<\/button>/g;
for (const f of ['views/Header.tsx', 'views/Rail.tsx', 'workspace/components/SelectorBar.tsx', 'views/AgentTab.tsx']) {
  for (const m of src(f).matchAll(GLYPH)) ok(/aria-label=/.test(m[1]), f + ': icon-only button has aria-label: ' + m[0].slice(0, 90));
}

// ---- QA-19: status not by colour alone
ok(hdr.includes("tr(cur.ok ? 'ws.a11y.connected' : 'ws.a11y.not_connected')"), 'model readout says connected / not connected');
const msu = src('views/settings/aiPages.tsx');
ok(msu.includes("{r.ok ? '✓' : '!'}") && msu.includes("tr(r.ok ? 'ws.a11y.check_ok' : 'ws.a11y.check_bad')"), 'readiness has a glyph and hidden text');
const gv = src('state/ganttView.js');
ok(gv.includes("box-shadow:0 0 0 1.5px #FFFFFF, 0 0 0 3px #C2410C"), 'critical milestone has a ring, not only the red fill');
// the legend row must not grow: a wrap pushes the chart down and breaks pointer gestures (test-ws-c03-ui link drag)
ok(!gv.includes("key: 'msc'"), 'no extra legend chip that wraps the Gantt toolbar');

console.log(fail ? `test-a11y-i18n: ${fail} failed, ${pass} passed` : `test-a11y-i18n: ${pass} checks passed`);
process.exit(fail ? 1 : 0);
