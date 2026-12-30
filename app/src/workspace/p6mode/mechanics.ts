// P6 Mode menu mechanics (PM-023, M8): action keys, one-of groups, live checks, split items, recent list, short menus.
import { P6_BARS } from '../logic/p6Toolbars.ts';
import { readRibbon } from '../logic/ribbonPref.js';
import { bestEffort } from '../../util/safe.ts';

export interface P6PrefsStore {
  get: <T>(key: string, fallback: T) => T;
  set: (key: string, value: unknown) => void;
}

export interface P6MenuNodeLike {
  id?: string | null;
  cap?: string;
}

export interface RibbonPrefLike {
  hidden: string[];
  locked?: boolean;
}

export interface ShortMenuItemLike {
  useKey?: string | null;
  split?: boolean;
  sep?: boolean;
  sub?: ShortMenuItemLike[];
}

const TOOLBAR_CAP: Record<string, string> = { 'Check Schedule': 'Schedule Check' };
export const ALIAS: Record<string, string> = {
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
for (const [id, , cap] of P6_BARS as Array<[string, unknown, string]>) ALIAS['View>Toolbars>' + (TOOLBAR_CAP[cap] || cap)] = 'p6Toolbar:' + id;

export const keyOf = (n: P6MenuNodeLike | null | undefined, path: string[] = []): string | null =>
  (n && n.id) || ALIAS[[...path, n && n.cap].join('>')] || null;

export const toolbarOf = (key: string | null | undefined): string | null =>
  (typeof key === 'string' && key.startsWith('p6Toolbar:') ? key.slice(10) : null);

export const REASONS: Record<string, string> = {
  dxBarButtonHintHelp: 'ws.p6mode.r_hints',
  dxBarButtonLaunchPrivateDocs: 'ws.p6mode.r_launch',
  dxBarButtonLaunchPublicDocs: 'ws.p6mode.r_launch',
  p6Visualizer: 'ws.p6mode.r_visualizer',
};

export const ONE_OF: Record<string, readonly string[]> = {
  dxBarSubItemShowOnTop: ['dxBarButtonShowOnTopTable', 'dxBarButtonShowOnTopGanttChart', 'dxBarButtonShowOnTopChartView', 'dxBarButtonShowOnTopActivityUsgSprdSheet', 'dxBarButtonShowOnTopRsrcUsgSprdSheet', 'dxBarButtonShowOnTopActivityNetWork'],
  dxBarSubItemShowOnBottom: ['dxBarButtonShowOnBottomNoBottomLayout', 'dxBarButtonShowOnBottomDetails', 'dxBarButtonShowOnBottomActivityTable', 'dxBarButtonShowOnBottomGanttChart', 'dxBarButtonShowOnBottomActUsgSprdSheet', 'dxBarButtonShowOnBottomRsrcUsgSprdsheet', 'dxBarButtonShowOnBottomActUsgProf', 'dxBarButtonShowOnBottomRsrcUsgProf', 'dxBarButtonShowOnBottomTraceLogic'],
};
export const groupOf = (key: string | null | undefined): string | null =>
  (key ? Object.keys(ONE_OF).find((g) => ONE_OF[g].includes(key)) || null : null);

export function pickOf(
  group: string,
  app: { state?: { tab?: string; gantt?: { view?: string } } } | null | undefined,
  bottom: { open?: boolean; p6?: { mode?: string } } | null | undefined,
): string | null {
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

export function liveCheck(
  key: string,
  app: { state?: { ws?: { panels?: { status?: boolean } }; gantt?: { progressLine?: boolean } } } | null | undefined,
  rp: RibbonPrefLike = readRibbon(),
): boolean | undefined {
  const bar = toolbarOf(key);
  if (bar) return !rp.hidden.includes('p6.' + bar);
  if (key === 'mnuStatusBar') { const p = app && app.state && app.state.ws && app.state.ws.panels; return !(p && p.status === false); }
  if (key === 'dxBarButtonProgressLine') return !!(app && app.state && app.state.gantt && app.state.gantt.progressLine);
  if (key === 'p6LockToolbars') return !!(rp && rp.locked);
  return undefined;
}

export const SPLIT: readonly string[] = ['dxBarSubItemColumns', 'dxBarSubItemFilterBy', 'dxBarSubItemGroupSort'];
export const RECENT_MAX = 4;
export const USED_MAX = 30;

const mem = new Map<string, unknown>();
const memPrefs: P6PrefsStore = {
  get: <T>(k: string, d: T): T => (mem.has(k) ? (mem.get(k) as T) : d),
  set: (k: string, v: unknown): void => { mem.set(k, v); },
};

export function prefsOf(app: { wsApi?: () => { prefs?: (ns: string) => P6PrefsStore } | null } | null | undefined): P6PrefsStore {
  try {
    const api = app && app.wsApi && app.wsApi();
    if (api && typeof api.prefs === 'function') return api.prefs('P6M');
  } catch (e) { bestEffort('workspace prefs not ready: memory below')(e); }
  return memPrefs;
}

export const shortOn = (prefs: P6PrefsStore): boolean => prefs.get<boolean>('short', false) === true;
export const usedOf = (prefs: P6PrefsStore): string[] => {
  const v = prefs.get<unknown>('used', []);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length < 120).slice(0, USED_MAX) : [];
};
export const setShort = (prefs: P6PrefsStore, on: boolean): void => prefs.set('short', !!on);
export function noteUsed(prefs: P6PrefsStore, key: string | null | undefined): void {
  if (typeof key !== 'string' || !key) return;
  prefs.set('used', [key, ...usedOf(prefs).filter((k) => k !== key)].slice(0, USED_MAX));
}

export function shortForm<T extends ShortMenuItemLike>(items: T[], used: string[]): T[] | null {
  const set = new Set(used);
  const hit = (it: ShortMenuItemLike): boolean =>
    (typeof it.useKey === 'string' && set.has(it.useKey)) || (Array.isArray(it.sub) && !it.split && it.sub.some(hit));
  const rows = items.filter(hit);
  return rows.length ? rows.map((r) => ({ ...r, sep: false })) : null;
}
