// P6 Mode menu mechanics (PM-023, M8): action keys for rows the crawl left without a P6 id, the one-of groups, live checks, split items,
// the numbered recent list and the optional short ("recently used") menus. Pure except for the per-user prefs reader.
import { P6_BARS } from '../logic/p6Toolbars.js';
import { readRibbon } from '../logic/ribbonPref.js';
import { bestEffort } from '../../util/safe.js';

// Rows with no P6 id get a stable action key from their caption path ('Menu>Parent>Caption').
const TOOLBAR_CAP = { 'Check Schedule': 'Schedule Check' }; // the bar is captioned differently in View > Toolbars
export const ALIAS = {
  'Help>About Classic Layout Professional': 'mnuHelpAbout',
  'View>Reset the Toolbars': 'p6ResetToolbars',
  'View>Lock the Toolbars': 'p6LockToolbars',
  'View>Toolbars>Customize...': 'p6ToolbarsCustomize',
  'View>Schedule Check': 'p6ScheduleCheck',
  'View>Schedule Check>Check Schedule Options...': 'p6CheckOptions',
  'View>Schedule Check>Relationship Type': 'p6CheckRelType',
  'View>Schedule Check>Logic': 'p6CheckLogic',
  'View>Schedule Check>Negative Lags': 'p6CheckNegLags',
  'View>Schedule Check>Positive Lags': 'p6CheckPosLags',
  'View>Schedule Check>Long Lags': 'p6CheckLongLags',
  'View>Schedule Check>Hard Constraints': 'p6CheckHard',
  'View>Schedule Check>Soft Constraints': 'p6CheckSoft',
  'View>Schedule Check>Large Float': 'p6CheckLargeFloat',
  'View>Schedule Check>Negative Float': 'p6CheckNegFloat',
  'View>Schedule Check>Large Durations': 'p6CheckLargeDur',
  'View>Schedule Check>Invalid Progress Date Before Data Date': 'p6CheckInvBefore',
  'View>Schedule Check>Invalid Progress Date After Data Date': 'p6CheckInvAfter',
  'View>Schedule Check>No Resources And No Cost': 'p6CheckResCost',
  'View>Schedule Check>Late Activities': 'p6CheckLate',
  'View>Schedule Check>Activities Missing in Assigned Baseline': 'p6CheckNoBaseline',
  'View>Schedule Check>Out of Sequence Activities': 'p6CheckOos',
  'Tools>Schedule Check...': 'p6ToolsScheduleCheck',
  'Tools>Recalculate Resource Costs...': 'p6RecalcCosts',
  'Tools>Summarize>Open Projects': 'p6SummarizeOpen',
  'Tools>Summarize>All Projects': 'p6SummarizeAll',
  'Tools>Job Services...': 'p6JobServices',
  'Tools>Visualizer': 'p6Visualizer',
  'Tools>Schedule Comparison': 'p6ScheduleComparison',
  'Admin>Financial Period Templates...': 'p6FinPeriods',
};
for (const [id, , cap] of P6_BARS) ALIAS['View>Toolbars>' + (TOOLBAR_CAP[cap] || cap)] = 'p6Toolbar:' + id;

/** The action key of a menu row: its P6 id, else the alias of its caption path, else null. */
export const keyOf = (n, path = []) => (n && n.id) || ALIAS[[...path, n && n.cap].join('>')] || null;

/** P6 bar id of a toolbar alias key ('p6Toolbar:project' -> 'project'), else null. */
export const toolbarOf = (key) => (typeof key === 'string' && key.startsWith('p6Toolbar:') ? key.slice(10) : null);

// Rows that stay grey with their own reason instead of "Not in Solvarium yet" (i18n key).
export const REASONS = {
  dxBarButtonHintHelp: 'ws.p6mode.r_hints',
  // the same reason as the P6 toolbar button of the same command (p6Toolbars.js spec 'na:<key>')
  dxBarButtonLaunchPrivateDocs: 'ws.p6mode.r_launch',
  dxBarButtonLaunchPublicDocs: 'ws.p6mode.r_launch',
  p6Visualizer: 'ws.p6mode.r_visualizer',
};

// One-of groups (P6 radios): the parent row and its children.
export const ONE_OF = {
  dxBarSubItemShowOnTop: ['dxBarButtonShowOnTopTable', 'dxBarButtonShowOnTopGanttChart', 'dxBarButtonShowOnTopChartView', 'dxBarButtonShowOnTopActivityUsgSprdSheet', 'dxBarButtonShowOnTopRsrcUsgSprdSheet', 'dxBarButtonShowOnTopActivityNetWork'],
  dxBarSubItemShowOnBottom: ['dxBarButtonShowOnBottomNoBottomLayout', 'dxBarButtonShowOnBottomDetails', 'dxBarButtonShowOnBottomActivityTable', 'dxBarButtonShowOnBottomGanttChart', 'dxBarButtonShowOnBottomActUsgSprdSheet', 'dxBarButtonShowOnBottomRsrcUsgSprdsheet', 'dxBarButtonShowOnBottomActUsgProf', 'dxBarButtonShowOnBottomRsrcUsgProf', 'dxBarButtonShowOnBottomTraceLogic'],
};
export const groupOf = (key) => Object.keys(ONE_OF).find(g => ONE_OF[g].includes(key)) || null;

/** The picked child of a one-of group from what the app shows; null when the app shows none of them (the pane is a window). */
export function pickOf(group, app, bottom) {
  const st = (app && app.state) || {};
  if (group === 'dxBarSubItemShowOnTop') {
    if (st.tab === 'data') return 'dxBarButtonShowOnTopTable';
    if (st.tab === 'gantt') return st.gantt && st.gantt.view === 'res' ? 'dxBarButtonShowOnTopRsrcUsgSprdSheet' : 'dxBarButtonShowOnTopGanttChart';
    return null;
  }
  if (group === 'dxBarSubItemShowOnBottom') {
    if (!bottom || !bottom.open) return 'dxBarButtonShowOnBottomNoBottomLayout';
    const mode = bottom.p6 && bottom.p6.mode;
    if (mode === 'table') return 'dxBarButtonShowOnBottomActivityTable';
    if (mode === 'gantt') return 'dxBarButtonShowOnBottomGanttChart';
    if (mode === 'trace') return 'dxBarButtonShowOnBottomTraceLogic';
    if (mode === 'profile') return 'dxBarButtonShowOnBottomRsrcUsgProf';
    if (mode === 'sheet') return 'dxBarButtonShowOnBottomActUsgSprdSheet';
    return 'dxBarButtonShowOnBottomDetails';
  }
  return null;
}

/** Live check of a toggle row Solvarium has state for; undefined = no Solvarium state (the crawl's check stays). */
export function liveCheck(key, app, rp = readRibbon()) {
  const bar = toolbarOf(key);
  if (bar) return !rp.hidden.includes('p6.' + bar);
  if (key === 'mnuStatusBar') { const p = app && app.state && app.state.ws && app.state.ws.panels; return !(p && p.status === false); }
  if (key === 'dxBarButtonProgressLine') return !!(app && app.state && app.state.gantt && app.state.gantt.progressLine);
  if (key === 'p6LockToolbars') return !!(rp && rp.locked);
  return undefined;
}

// Split items: the caption opens the dialog, the arrow opens the presets.
export const SPLIT = ['dxBarSubItemColumns', 'dxBarSubItemFilterBy', 'dxBarSubItemGroupSort'];

// Recent Projects: P6's numbered list keeps four entries, then More... opens the whole list.
export const RECENT_MAX = 4;

// Short menus (M8): off by default; the recently used keys, newest first, at most USED_MAX.
export const USED_MAX = 30;
const mem = new Map();
const memPrefs = { get: (k, d) => (mem.has(k) ? mem.get(k) : d), set: (k, v) => { mem.set(k, v); } };
export function prefsOf(app) {
  try {
    const api = app && app.wsApi && app.wsApi();
    if (api && typeof api.prefs === 'function') return api.prefs('P6M');
  } catch (e) { bestEffort('workspace prefs not ready: memory below')(e); }
  return memPrefs;
}
// Storage is a trust boundary: only a real boolean and a list of short strings survive.
export const shortOn = (prefs) => prefs.get('short', false) === true;
export const usedOf = (prefs) => { const v = prefs.get('used', []); return Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.length < 120).slice(0, USED_MAX) : []; };
export const setShort = (prefs, on) => prefs.set('short', !!on);
export function noteUsed(prefs, key) {
  if (typeof key !== 'string' || !key) return;
  prefs.set('used', [key, ...usedOf(prefs).filter(k => k !== key)].slice(0, USED_MAX));
}

/** The short form of a menu: the rows used recently, in P6 order (a parent stays when a child was used). Null when none was. */
export function shortForm(items, used) {
  const set = new Set(used);
  const hit = (it) => set.has(it.useKey) || (Array.isArray(it.sub) && !it.split && it.sub.some(hit));
  const rows = items.filter(hit);
  return rows.length ? rows.map(r => ({ ...r, sep: false })) : null;
}
