// UI-002 URL view state and WS-009 bookmarks. The view (schedule, scenario, left / right view, sort, columns, thread, wiki page) is one small
// object; encodeView() puts it in the URL hash and decodeView() reads it back, dropping anything unknown or oversized, so a pasted link can
// only set these keys. Pure: the caller reads / writes location.hash. Bookmarks: a named view, kept in localStorage per browser and shared as a link.
//
//   encodeView(view) -> '#tab=gantt&sc=sc1&...'      decodeView(hash) -> view     sameView(a, b)
//   shareUrl(base, view)     the full link a colleague opens     urlStep(oldHash, newHash, o) -> { step: 'push' | 'replace', passAt }
//   addBookmark / removeBookmark / loadBookmarks / saveBookmarks
import { PASS_MS } from './history.js';
const NAV_PASS_MS = 1500; // QuickCore.jsx: a tab change this soon after a ribbon group click is the screen it passed through
export const VIEW_KEYS = ['project', 'version', 'scenario', 'tab', 'mode', 'left', 'right', 'sort', 'cols', 'thread', 'wiki', 'cm'];
const PARAM = { project: 'p', version: 'v', scenario: 'sc', tab: 'tab', mode: 'mode', left: 'l', right: 'r', sort: 'sort', cols: 'cols', thread: 'th', wiki: 'wiki', cm: 'cm' }; // cm: the Community page state (community/model.js encodeState)
const MAX = 200;
const clean = (v) => ((typeof v === 'string' || typeof v === 'number') && String(v).length && String(v).length <= MAX ? String(v) : null);

export function encodeView(view) {
  const q = new URLSearchParams();
  for (const k of VIEW_KEYS) {
    const raw = view ? view[k] : null;
    const v = Array.isArray(raw) ? raw.join(',').slice(0, MAX) : clean(raw);
    if (v) q.set(PARAM[k], v);
  }
  const s = q.toString();
  return s ? '#' + s : '';
}

const normRight = (v) => { const m = /^[fF]?(\d{1,3})$/.exec(v); if (!m) return v; const n = Number(m[1]); return n > 0 ? 'F' + (n < 10 ? '0' + n : String(n)) : v; };

export function decodeView(hash, search = '') {
  const qs = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  const q = new URLSearchParams(String(hash || '').replace(/^#/, '')), view = {};
  for (const k of VIEW_KEYS) {
    const v = clean(q.get(PARAM[k]) ?? qs.get(PARAM[k]));
    if (v) view[k] = k === 'cols' ? v.split(',').map(c => c.trim()).filter(Boolean).slice(0, 60) : k === 'right' ? normRight(v) : v;
  }
  return view;
}
export const sameView = (a, b) => encodeView(a) === encodeView(b);
export const shareUrl = (base, view) => String(base || '').split('#')[0] + encodeView(view);
// A new screen (tab) or another open project / version is one pushed entry, anything else replaces; a group click's landing screen (navPass) is a pass (history.js)
export function urlStep(oldHash, newHash, { passAt = 0, navPass = 0, now = Date.now() } = {}) {
  const a = decodeView(oldHash), b = decodeView(newHash), proj = !!a.project && !!b.project && (a.project !== b.project || a.version !== b.version);
  if (proj) return { step: 'push', passAt: 0, moved: true };
  if (!a.tab || !b.tab || a.tab === b.tab) return { step: 'replace', passAt, moved: false };
  return { step: passAt && now - passAt < PASS_MS ? 'replace' : 'push', passAt: navPass && now - navPass < NAV_PASS_MS ? now : 0, moved: true };
}

const KEY = 'airl.bookmarks.v1';
export function loadBookmarks(store = globalThis.localStorage) {
  try { const l = JSON.parse(store.getItem(KEY) || '[]'); return Array.isArray(l) ? l.filter(b => b && b.id && b.name && b.view) : []; } catch { return []; }
}
export function saveBookmarks(list, store = globalThis.localStorage) {
  try { store.setItem(KEY, JSON.stringify(list.slice(-200))); } catch { /* storage full or blocked: the list stays in memory */ }
}
export function addBookmark(list, name, view) {
  const nm = String(name || '').trim().slice(0, 80);
  if (!nm) return list;
  const v = decodeView(encodeView(view)); // only known, clean keys are stored
  return [...list.filter(b => b.name !== nm), { id: 'bm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: nm, view: v, createdAt: Date.now() }];
}
export const removeBookmark = (list, id) => list.filter(b => b.id !== id);
