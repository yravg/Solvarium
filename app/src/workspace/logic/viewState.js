// UI-002 URL view state and WS-009 bookmarks. The view (schedule, scenario, left / right view, sort, columns, thread, wiki page) is one small
// object; encodeView() puts it in the URL hash and decodeView() reads it back, dropping anything unknown or oversized, so a pasted link can
// only set these keys. Pure: the caller reads / writes location.hash. Bookmarks: a named view, kept in localStorage per browser and shared as a link.
//
//   encodeView(view) -> '#tab=gantt&sc=sc1&...'      decodeView(hash) -> view     sameView(a, b)
//   shareUrl(base, view)     the full link a colleague opens
//   addBookmark / removeBookmark / loadBookmarks / saveBookmarks
export const VIEW_KEYS = ['project', 'version', 'scenario', 'tab', 'left', 'right', 'sort', 'cols', 'thread', 'wiki', 'cm'];
const PARAM = { project: 'p', version: 'v', scenario: 'sc', tab: 'tab', left: 'l', right: 'r', sort: 'sort', cols: 'cols', thread: 'th', wiki: 'wiki', cm: 'cm' }; // cm: the Community page state (community/model.js encodeState)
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

export function decodeView(hash) {
  const q = new URLSearchParams(String(hash || '').replace(/^#/, '')), view = {};
  for (const k of VIEW_KEYS) {
    const v = clean(q.get(PARAM[k]));
    if (v) view[k] = k === 'cols' ? v.split(',').map(c => c.trim()).filter(Boolean).slice(0, 60) : v;
  }
  return view;
}
export const sameView = (a, b) => encodeView(a) === encodeView(b);
export const shareUrl = (base, view) => String(base || '').split('#')[0] + encodeView(view);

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
