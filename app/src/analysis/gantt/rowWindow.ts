// GNT-017 row window of the main Gantt. Rows differ in height (phase, activity, assignment), so the window is found on the row tops.
// Pure. workspace/logic/scheduleView.js rowWindow is the equal-height twin used by the F84 grid.

import { wasmGanttRowTops } from '../../engine/analysisWasmBridge.ts';

export interface LazyThresholds {
  rows: number;
  worker: number;
  view: number;
}

export interface LastOnlyCache<K, V> {
  set: (i: K, x: V) => void;
  get: (i: K) => V | undefined;
}

export interface RowWindowSlice {
  from: number;
  to: number;
  padTop: number;
  padBottom: number;
}

/** Above `view` (the screen's rows) or `rows` activities the Gantt keeps one stub per activity and builds the full row only when it is drawn (`gtRowOf`), and the CPM of an edit is solved
 *  in a worker (state/workspace.js wsCommitBig) up to `worker` activities: the worker's copy shares the tab's 4 GB with the page, and at 1,000,000 the tab
 *  dies (IMP-007; 300,000 is measured). An object so a test can lower it. */
export const LAZY: LazyThresholds = { rows: 20000, worker: 300000, view: 800 };

/** A Map of one entry: `get` of any other key calls `make(key)`, which sets it. The tooltip and the export read the rows one at a time. */
export function lastOnly<K, V>(make: (key: K) => void): LastOnlyCache<K, V> {
  let k: K | undefined, v: V | undefined;
  return { set(i: K, x: V) { k = i; v = x; }, get(i: K) { if (k !== i) make(i); return k === i ? v : undefined; } };
}

/** tops[i] = top of row i (px from the first row), tops[n] = height of all rows. */
export function rowTops(rows: Array<{ h: number }>): Float64Array {
  if (rows.length >= 256) {
    const hs = new Float64Array(rows.length);
    for (let i = 0; i < rows.length; i++) hs[i] = rows[i].h;
    const w = wasmGanttRowTops(hs);
    if (w) return w;
  }
  const t = new Float64Array(rows.length + 1);
  for (let i = 0; i < rows.length; i++) t[i + 1] = t[i] + rows[i].h;
  return t;
}

/** The rows to draw for a viewport of `viewH` px at `scrollTop` (plus `over` rows each side) and the spacers that keep the scroll height. */
export function rowWindowVar(tops: ArrayLike<number>, scrollTop: number, viewH: number, over = 12): RowWindowSlice {
  const n = tops.length - 1;
  const at = (y: number): number => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (tops[m + 1] <= y) lo = m + 1; else hi = m; } return lo; }; // first row whose bottom is below y
  const from = Math.max(0, at(scrollTop) - over), to = Math.max(from, Math.min(n, at(scrollTop + viewH - 1) + 1 + over));
  return { from, to, padTop: tops[from], padBottom: tops[n] - tops[to] };
}
