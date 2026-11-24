import { useState, useEffect } from 'react';
import { bus } from './viewBus.js';
import { bestEffort } from '../../util/safe.js';

let history = [];
let cursor = -1;
let applying = false;
let initialized = false;
let lastApp = null;
const listeners = new Set();

const notify = () => {
  for (const fn of listeners) {
    try { fn(); } catch (e) { bestEffort('filter history listener failed: the other listeners still run')(e); }
  }
};

const sameFilter = (a, b) => {
  if (a === b) return true;
  if (!a && !b) return true;
  if (!a || !b) return false;
  if (a.label !== b.label) return false;
  const aIds = a.ids || [], bIds = b.ids || [];
  if (aIds.length !== bIds.length) return false;
  for (let i = 0; i < aIds.length; i++) {
    if (aIds[i] !== bIds[i]) return false;
  }
  return true;
};

const sameJson = (a, b) => {
  if (a === b) return true;
  if (!a && !b) return true;
  if (!a || !b) return false;
  return JSON.stringify(a) === JSON.stringify(b);
};

const sameSnap = (a, b) => sameFilter(a.filter, b.filter) && sameJson(a.filterDef, b.filterDef) && sameJson(a.focus, b.focus);

const getSnap = (app) => ({
  filter: bus.get('filter', null),
  filterDef: bus.get('filterDef', null),
  focus: (app && app.state && app.state.gantt && app.state.gantt.focus) || null,
});

export function recordFilter(app) {
  if (applying) return;
  if (app) lastApp = app;
  const snap = getSnap(app || lastApp);
  if (!initialized) {
    initialized = true;
    history = [snap];
    cursor = 0;
    notify();
    return;
  }
  const cur = history[cursor];
  if (cur && sameSnap(cur, snap)) return;
  history = history.slice(0, cursor + 1);
  history.push(snap);
  if (history.length > 50) {
    history.shift();
  }
  cursor = history.length - 1;
  notify();
}

export function undoFilter(app) {
  if (app) lastApp = app;
  if (cursor <= 0) return;
  cursor--;
  applySnap(app || lastApp, history[cursor]);
}

export function redoFilter(app) {
  if (app) lastApp = app;
  if (cursor < 0 || cursor >= history.length - 1) return;
  cursor++;
  applySnap(app || lastApp, history[cursor]);
}

export function clearAllFilters(app) {
  if (applying) return;
  if (app) lastApp = app;
  const cur = getSnap(app || lastApp);
  const empty = { filter: null, filterDef: null, focus: null };
  if (sameSnap(cur, empty)) return;
  applySnap(app || lastApp, empty);
  history = history.slice(0, cursor + 1);
  history.push(empty);
  if (history.length > 50) {
    history.shift();
  }
  cursor = history.length - 1;
  notify();
}

function applySnap(app, snap) {
  applying = true;
  try {
    bus.set('filter', snap.filter || null);
    bus.set('filterDef', snap.filterDef || null);
    if (app && app.setState) {
      app.setState(s => ({
        gantt: {
          ...(s.gantt || {}),
          focus: snap.focus || null,
        }
      }));
    }
  } finally {
    applying = false;
  }
  notify();
}

export function getFilterHistoryStatus(app) {
  if (app) lastApp = app;
  if (!initialized) {
    recordFilter(app || lastApp);
  }
  const cur = getSnap(app || lastApp);
  const hasFilter = !!(cur.filter || cur.filterDef || cur.focus);
  return {
    canUndo: cursor > 0,
    canRedo: cursor >= 0 && cursor < history.length - 1,
    canClear: hasFilter,
  };
}

export function subscribeFilterHistory(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useFilterHistory(app) {
  const [, setTick] = useState(0);
  useEffect(() => subscribeFilterHistory(() => setTick(t => t + 1)), []);
  return getFilterHistoryStatus(app);
}

bus.sub((k) => {
  if ((k === 'filter' || k === 'filterDef') && !applying) recordFilter(lastApp);
});
