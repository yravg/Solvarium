// UI-003 split view: the right-pane views and the pane switches. Pure, no React.
// A view lists the window that shows it; id null = no such window in the app yet (it is listed, disabled, never faked).
export interface RightViewDef {
  key: string;
  id: string | null;
  props?: { view: string };
}

export interface RightViewRow extends RightViewDef {
  available: boolean;
}

export interface RightViewWindowLike {
  id?: string;
  props?: { view?: string; [key: string]: unknown };
  [key: string]: unknown;
}

export interface RightViewWorkspaceLike {
  wins?: Record<string, RightViewWindowLike>;
  focus?: string | null;
}

export interface RightPanesState {
  left: boolean;
}

export interface RightPanesStorageLike {
  getItem: (key: string) => string | null;
  setItem?: (key: string, value: string) => void;
}

export const RIGHT_VIEWS: RightViewDef[] = [
  { key: 'timeloc', id: 'F72' },   // time-location chart
  { key: 'combined', id: 'F72', props: { view: 'combined' } }, // chart over the Gantt table, one window (F72 `view`)
  { key: 'evaluation', id: 'F85' }, // health checks
  { key: 'summary', id: 'F10' },    // calculation report
  { key: 'progress', id: 'F34' },   // performance input
  { key: 'poap', id: null }, // no source says what POAP shows (PRD 3.1 only names it): listed disabled, never faked
  { key: 'map', id: 'F72', props: { view: 'map' } }, // the 2D plan of the zones (F72 tab 2D), the nearest thing this app has to a site map
];
const IDS: string[] = [...new Set(RIGHT_VIEWS.map(v => v.id).filter((id): id is string => Boolean(id)))];
/** which of the seven views a right-pane window shows */
export const viewOf = (win?: RightViewWindowLike | null): string | null => { if (!win) return null; const v = RIGHT_VIEWS.find(x => x.id === win.id && (x.props ? x.props.view === (win.props && win.props.view) : !(win.props && win.props.view))); return v ? v.key : null; };
export const rightRows = (has: (id: string) => unknown): RightViewRow[] => RIGHT_VIEWS.map(v => ({ ...v, available: !!v.id && !!has(v.id) }));
// FEAT-26 (strict review 2026-10-05): the chooser shows only views that open a real window; combined / POAP / map stay in RIGHT_VIEWS as the
// PRD list (UI-003) and come back on their own once a window id is set. Plan: docs/reviews/2026-10-05-ux-track-notes.md
export const shownRightRows = (has: (id: string) => unknown): RightViewRow[] => rightRows(has).filter(r => r.available);

// the right view in front (the focused one, else the newest open) and every window key that is a right view
export const frontRight = (ws?: unknown): string | null => {
  const w = ws as RightViewWorkspaceLike | null | undefined;
  const wins = (w && w.wins) || {}, f = w && w.focus ? wins[w.focus] : undefined;
  if (f && f.id && IDS.includes(f.id)) return f.id;
  const k = Object.keys(wins).filter(key => wins[key].id && IDS.includes(wins[key].id!)).pop();
  return k ? (wins[k].id || null) : null;
};
export const frontRightWin = (ws?: unknown): RightViewWindowLike | null => { const w = ws as RightViewWorkspaceLike | null | undefined; const wins = (w && w.wins) || {}, f = w && w.focus ? wins[w.focus] : undefined; if (f && f.id && IDS.includes(f.id)) return f; const k = Object.keys(wins).filter(key => wins[key].id && IDS.includes(wins[key].id!)).pop(); return k ? wins[k] : null; };
export const rightKeys = (ws?: unknown): string[] => { const w = ws as RightViewWorkspaceLike | null | undefined; return Object.keys((w && w.wins) || {}).filter(k => w!.wins![k].id && IDS.includes(w!.wins![k].id!)); };

const KEY = 'airl.ws.F88.panes', PANES = ['left'];
export const readPanes = (st: RightPanesStorageLike): RightPanesState => {
  let o: { left?: boolean } = {}; try { o = JSON.parse(st.getItem(KEY) || 'null') || {}; } catch { /* unreadable: all open */ }
  return { left: o.left !== false };
};
export const savePanes = (st: RightPanesStorageLike, p: RightPanesState): void => { try { st.setItem?.(KEY, JSON.stringify(p)); } catch { /* storage blocked: kept for this session */ } };
export const setPane = (p: RightPanesState, k: string, on: unknown): RightPanesState => (PANES.includes(k) ? { ...p, [k]: !!on } : p);
