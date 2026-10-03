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

// The critical activity ids of the plan on screen: the profile's own (Spider CPM, Spider RSC plan, day grid).
export function criticalIds(app) {
  try { const dd = app.displayData && app.displayData(); return dd ? app.critSet(dd) : new Set(); } catch { return new Set(); }
}

export const overloadDays = (app) => { try { const dd = app.displayData && app.displayData(); return dd ? app.overloadCount(dd) | 0 : 0; } catch { return 0; } };

// Unsaved edits of the open version: how many edits since it was opened or saved (the status bar's dirty flag counts the same rev).
export function unsavedEdits(app) {
  try {
    const c = app._wsClean, cur = app.state.editRev;
    return c && app.wsDirty() ? Math.max(1, cur - c.rev) : 0;
  } catch { return 0; }
}

// Per-project key for per-project preferences (recent items).
export const projectKey = (app) => { try { return app.wsProjectKey(); } catch { return 'p'; } };
