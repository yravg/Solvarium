// Put a history entry back on screen (Back / Forward / jump). The entry's snapshot (viewSnap.js) is applied as a view: tab, selection, the whole
// st.gantt view object, the open windows, then the Gantt scroll once the Gantt is mounted. A stored version that is no longer the open one is
// reopened first. No schedule data is touched and nothing here records a step: the history ignores the settling view (history.js hold / lock).
import { viewPatch, wsSig } from './viewSnap.js';
import * as D from './dock.js';
import { revealActivity } from './appOps.js';

const SC = '[data-testid="gantt-scroll"]';
const RETRY_FRAMES = 90; // ~1.5 s for the Gantt to mount and lay out

/** the scroll position of the Gantt now, or null when it is not on screen */
export function readScroll() {
  const el = typeof document !== 'undefined' ? document.querySelector(SC) : null;
  return el ? { x: el.scrollLeft, y: el.scrollTop } : null;
}
/** the stored version on screen: { id: project id, ver: cutoff id }, or null for a demo, a draft or no project */
export function openVer(app) {
  const c = app._custom && app._custom.proj && app.state.datasetKey === 'custom' ? app._custom.proj : null;
  return c && c.cutoffId != null ? { id: c.id, ver: c.cutoffId } : null;
}

// the Gantt mounts a moment after the tab switch and sets its own start position: keep putting the scroll back until it holds for a few frames
function applyScroll(history, want) {
  if (!want || typeof requestAnimationFrame === 'undefined') return;
  let n = 0, held = 0;
  const tick = () => {
    history.hold(Date.now() + 500);
    const el = document.querySelector(SC);
    if (el) {
      if (Math.abs(el.scrollLeft - want.x) > 1) el.scrollLeft = want.x;
      if (Math.abs(el.scrollTop - want.y) > 1) el.scrollTop = want.y;
      held = Math.abs(el.scrollLeft - want.x) <= 1 && Math.abs(el.scrollTop - want.y) <= 1 ? held + 1 : 0;
    }
    if (held < 6 && ++n < RETRY_FRAMES) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function showSnap(app, history, s) {
  app.setState(st => viewPatch(s, st.gantt));
  if (s.ws && app.wsSet && JSON.stringify(wsSig(s.ws)) !== JSON.stringify(wsSig(app.state.ws))) app.wsSet(() => (app.wsHostSize ? D.fitToHost(s.ws, app.wsHostSize()) : s.ws));
  history.hold(Date.now() + 900);
  applyScroll(history, s.tab === 'gantt' ? s.scroll : null);
}

/** apply one entry returned by history.back() / forward() / go() */
export function applyEntry(app, history, e) {
  if (!e) return;
  const s = e.snap;
  if (!s) { // an entry without a snapshot: tab, activity or version as before
    if (e.kind === 'ver') { const row = (app.state.projRows || []).find(r => r.id === e.id); if (row) app.projGo(row, e.ver); return; }
    app.setState({ tab: e.tab, selection: e.kind === 'act' ? e.id : null, menu: null });
    if (e.kind === 'act') revealActivity(app, e.id, { tab: e.tab });
    return;
  }
  const cur = openVer(app);
  if (s.ver && (!cur || cur.id !== s.ver.id || cur.ver !== s.ver.ver)) {
    const row = (app.state.projRows || []).find(r => r.id === s.ver.id);
    if (row) { // another version: open it, then the view (the project switch passes through states that are no steps)
      history.hold(Date.now() + 8000, true);
      Promise.resolve(app.projGo(row, s.ver.ver)).then(ok => { history.release(); if (ok !== false) showSnap(app, history, s); }, () => history.release());
      return;
    }
  }
  showSnap(app, history, s);
}

/** Back (dir -1) or Forward (+1); false when there is nowhere to go */
export function navStep(app, history, dir) {
  const e = dir < 0 ? history.back() : history.forward();
  applyEntry(app, history, e);
  return !!e;
}
/** jump to entry i of history.list() */
export function navGo(app, history, i) {
  const e = history.go(i);
  applyEntry(app, history, e);
  return !!e;
}
