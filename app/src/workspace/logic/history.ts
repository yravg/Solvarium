// Back / forward navigation history (U06 SP-UX-06-05): what the user looked at, newest last. An entry is a whole viewing condition (snap, see
// viewSnap.js: tab, version, selection, Gantt view, windows, scroll) plus the label of the step; an entry without a snap (older callers) is
// compared by kind / tab / id / ver as before.
//  - push() after a back() drops the forward entries like a browser.
//  - a small change of the view (kind 'view': a scroll, a zoom tick, an expand) within `gap` ms of the previous step folds into it, so one Back
//    undoes the gesture, not every pixel of it.
//  - an entry flagged `pass` (a tab the ribbon group click landed on, entry.pass) is replaced by the next tab step within PASS_MS: one Back skips it.
//  - back() / forward() / go() return the entry to restore and remember it as "expected"; for `settle` ms after a restore the watcher that sees the
//    view settle (scroll applied, Gantt mounted) is not recorded as a new step, unless the user has already moved somewhere else. hold() extends it.
// Pure; QuickCore feeds it from app.state and applies the entry (viewNav.js).
import { sameSnap } from './viewSnap.js';
import { bestEffort } from '../../util/safe.ts';

export type HistoryEntryKind = 'tab' | 'act' | 'ver' | 'view' | string;

export interface HistoryEntryInput {
  kind: HistoryEntryKind;
  tab?: string;
  id?: string;
  ver?: string;
  label?: string;
  snap?: any;
  pass?: boolean;
  [k: string]: any;
}

export interface HistoryEntry extends HistoryEntryInput {
  at: number;
  last: number;
}

export interface HistoryListItem extends HistoryEntry {
  i: number;
  now: boolean;
}

export interface HistoryController {
  push: (e: HistoryEntryInput | null | undefined, now?: number) => boolean;
  canBack: () => boolean;
  canForward: () => boolean;
  back: (now?: number) => HistoryEntry | null;
  forward: (now?: number) => HistoryEntry | null;
  go: (i: number, now?: number) => HistoryEntry | null;
  hold: (until: number, all?: boolean) => void;
  release: () => void;
  setMax: (n: number) => void;
  peek: (d: number) => HistoryEntry | null;
  list: () => HistoryListItem[];
  index: () => number;
  clear: () => void;
  subscribe: (f: () => void) => () => void;
  version: () => number;
}

export const GAP_MS = 600, SETTLE_MS = 900, PASS_MS = 8000;
const js = JSON.stringify;
// the place of an entry: with a snapshot its tab, selection and open version; without one its tab / id / ver
const sameKey = (a: HistoryEntryInput, b: HistoryEntryInput): boolean => (a.snap && b.snap ? a.snap.tab === b.snap.tab && js(a.snap.selection) === js(b.snap.selection) && js(a.snap.ver) === js(b.snap.ver)
  : a.tab === b.tab && (a.id || '') === (b.id || '') && (a.ver || '') === (b.ver || ''));
const same = (a: HistoryEntryInput | null | undefined, b: HistoryEntryInput | null | undefined): boolean => !!a && !!b && (a.snap && b.snap ? sameSnap(a.snap, b.snap) : a.kind === b.kind && sameKey(a, b));

export function createHistory(max = 40, { gap = GAP_MS, settle = SETTLE_MS }: { gap?: number; settle?: number } = {}): HistoryController {
  let list: HistoryEntry[] = [], at = -1, expected: HistoryEntry | null = null, quiet = 0, lock = 0, rev = 0, cap = Math.max(1, max | 0);
  const subs = new Set<() => void>();
  const bump = (): void => { rev++; subs.forEach(f => { try { f(); } catch (e) { bestEffort('view history: a bad listener never breaks the others')(e); } }); };
  const move = (i: number, now = Date.now()): HistoryEntry => { at = i; expected = list[at]; quiet = now + settle; bump(); return list[at]; };
  return {
    // entry: { kind: 'tab' | 'act' | 'ver' | 'view', tab, id?, ver?, label, snap? }
    push(e, now = Date.now()) {
      if (!e || !e.kind || lock > now) return false; // lock: a project is opening for a restore, nothing it passes through is a step
      const cur = list[at];
      if (cur && quiet > now && sameKey(cur, e)) return false; // the view settling after a restore
      if (expected) { const hit = same(expected, e); expected = null; if (hit) return false; }
      if (same(cur, e)) { if (e.label && e.label !== cur.label) { list[at] = { ...cur, label: e.label }; bump(); } return false; }
      if (cur && cur.pass && e.kind === 'tab' && now - cur.at < PASS_MS) { // the screen a ribbon group click passed through is no step: the view it led to replaces it
        const prev = list[at - 1];
        if (prev && same(prev, e)) list = list.slice(0, at); else list = [...list.slice(0, at), { at: now, last: now, ...e }];
        at = list.length - 1;
        bump();
        return true;
      }
      if (cur && cur.snap && e.snap && e.kind === 'view' && now - (cur.last || cur.at) < gap) { list[at] = { ...cur, snap: e.snap, last: now }; bump(); return false; } // one gesture, one step
      list = [...list.slice(0, at + 1), { at: now, last: now, ...e }].slice(-cap);
      at = list.length - 1;
      bump();
      return true;
    },
    canBack: () => at > 0,
    canForward: () => at >= 0 && at < list.length - 1,
    back(now) { return at <= 0 ? null : move(at - 1, now); },
    forward(now) { return at >= list.length - 1 ? null : move(at + 1, now); },
    go(i, now) { return i < 0 || i >= list.length ? null : move(i, now); },
    /** keep the restore window open until `until` (ms): the restore loop calls it while the Gantt mounts and scrolls */
    hold(until, all = false) { if (until > quiet) quiet = until; if (all && until > lock) lock = until; },
    /** the restore is done: record again (the settle window stays) */
    release() { lock = 0; },
    /** the ring size (Settings > Undo and saving > Back steps): the oldest steps go first */
    setMax(n) { cap = Math.max(1, n | 0); if (list.length > cap) { const drop = list.length - cap; list = list.slice(drop); at = Math.max(0, at - drop); expected = null; bump(); } },
    peek: (d) => list[at + d] || null,
    list: () => list.map((e, i) => ({ ...e, i, now: i === at })),
    index: () => at,
    clear() { list = []; at = -1; expected = null; quiet = 0; lock = 0; bump(); },
    subscribe(f) { subs.add(f); return () => { subs.delete(f); }; },
    version: () => rev,
  };
}
