// UI-003 split view: the right-pane views and the pane switches. Pure, no React.
// A view lists the window that shows it; id null = no such window in the app yet (it is listed, disabled, never faked).
export const RIGHT_VIEWS = [
  { key: 'timeloc', id: 'F72' },   // time-location chart
  { key: 'combined', id: null },
  { key: 'evaluation', id: 'F85' }, // health checks
  { key: 'summary', id: 'F10' },    // calculation report
  { key: 'progress', id: 'F34' },   // performance input
  { key: 'poap', id: null },
  { key: 'map', id: null },
];
const IDS = RIGHT_VIEWS.filter(v => v.id).map(v => v.id);
export const rightRows = (has) => RIGHT_VIEWS.map(v => ({ ...v, available: !!v.id && !!has(v.id) }));
// FEAT-26 (strict review 2026-10-05): the chooser shows only views that open a real window; combined / POAP / map stay in RIGHT_VIEWS as the
// PRD list (UI-003) and come back on their own once a window id is set. Plan: docs/reviews/2026-10-05-ux-track-notes.md
export const shownRightRows = (has) => rightRows(has).filter(r => r.available);

// the right view in front (the focused one, else the newest open) and every window key that is a right view
export const frontRight = (ws) => {
  const wins = (ws && ws.wins) || {}, f = ws && ws.focus && wins[ws.focus];
  if (f && IDS.includes(f.id)) return f.id;
  const k = Object.keys(wins).filter(k => IDS.includes(wins[k].id)).pop();
  return k ? wins[k].id : null;
};
export const rightKeys = (ws) => Object.keys((ws && ws.wins) || {}).filter(k => IDS.includes(ws.wins[k].id));

const KEY = 'airl.ws.F88.panes', PANES = ['left', 'agent'];
export const readPanes = (st) => {
  let o = {}; try { o = JSON.parse(st.getItem(KEY)) || {}; } catch { /* unreadable: all open */ }
  return { left: o.left !== false, agent: o.agent !== false };
};
export const savePanes = (st, p) => { try { st.setItem(KEY, JSON.stringify(p)); } catch { /* storage blocked: kept for this session */ } };
export const setPane = (p, k, on) => (PANES.includes(k) ? { ...p, [k]: !!on } : p);
