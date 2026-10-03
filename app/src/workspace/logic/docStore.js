// The document tabs of U08 as a small per-user store (localStorage 'airl.ws.U08.tabs.v1:<user>'), read with useSyncExternalStore like the panels store.
// The model is docTabs.js; this only holds the current state, validates what it reads (storage is a trust boundary) and writes on every change.
import { emptyDocs, sanitizeDocs } from './docTabs.js';

export function createDocs(storage, user = 'local') {
  const key = 'airl.ws.U08.tabs.v1:' + user;
  let st;
  try { st = sanitizeDocs(JSON.parse(storage && storage.getItem(key))); } catch { st = emptyDocs(); }
  let ver = 0;
  const subs = new Set();
  const save = () => { try { storage && storage.setItem(key, JSON.stringify(st)); } catch { /* storage blocked: the tabs stay for this session */ } };
  return {
    all: () => st,
    // fn(state) -> next state; an unchanged state (same object, or equal JSON) writes and notifies nobody
    set(fn) {
      const next = fn(st);
      if (!next || next === st || JSON.stringify(next) === JSON.stringify(st)) return false;
      st = next; save(); ver++; subs.forEach(f => { try { f(); } catch { /* a bad listener never breaks the others */ } });
      return true;
    },
    reset() { st = emptyDocs(); save(); ver++; subs.forEach(f => f()); },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    version: () => ver,
  };
}

let shared = null;
export function getDocs() {
  if (!shared) shared = createDocs(typeof localStorage !== 'undefined' ? localStorage : null, 'local');
  return shared;
}
