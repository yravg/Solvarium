// What the shell panels read from the App instance, in one place (the panels never reach into App internals elsewhere).
// Every reader is defensive: the engine may still be loading, so a missing piece gives an empty value, never a throw.
import { useSyncExternalStore } from 'react';
import { getPanels } from '../logic/panels.js';

export function usePanels() {
  const p = getPanels();
  useSyncExternalStore(p.subscribe, p.version, p.version);
  return p;
}

export const selectedIds = (app) => {
  const s = app.state && app.state.selection;
  return s == null || s === '' ? [] : Array.isArray(s) ? s : [s];
};

// A WBS band is not an activity. The Gantt click keeps its gantt patch and clears selection,
// so Activity Details locks the same way as no selection (P6BP-008).
export function bandClickPatch(ganttPatch) {
  return { ...ganttPatch, selection: null };
}

// The critical activity ids of the plan on screen: the profile's own (Spider CPM, Spider RSC plan, day grid).
export function criticalIds(app) {
  try { const dd = app.displayData && app.displayData(); return dd ? app.critSet(dd) : new Set(); } catch { return new Set(); }
}

export const overloadDays = (app) => { try { const dd = app.displayData && app.displayData(); return dd ? app.overloadCount(dd) | 0 : 0; } catch { return 0; } };

// Unsaved edits of the open version: the undo history's own counter (state/history.js histInfo, reset by Save version), the status bar's dirty flag
// counted from the edit revision when that is not there.
export function unsavedEdits(app) {
  try {
    if (app.histInfo) return app.histInfo().unsaved | 0;
    const c = app._wsClean;
    return c && app.wsDirty() ? Math.max(1, app.state.editRev - c.rev) : 0;
  } catch { return 0; }
}

// Per-project key for per-project preferences (recent items).
export const projectKey = (app) => { try { return app.wsProjectKey(); } catch { return 'p'; } };
