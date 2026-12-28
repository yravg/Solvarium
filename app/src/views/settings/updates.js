// Update state shared by the update pop-up (UpdatePopup.jsx) and Settings › Updates & licences (CH14). Only sources the app already has:
//   desktop app (127.0.0.1): the sidecar updater GET /api/desktop/update, POST /api/desktop/update/{check,download,install} (RS-DESK.3)
//   web build: GET /health of the server ({ version, commit }); another commit than this page's build = a new version is deployed (D7)
// No feed is invented: nothing answers -> nothing shows. Later is remembered per version (desktop) or per build (web) in localStorage.
import { useSyncExternalStore } from 'react';
import { APP_VERSION, APP_COMMIT } from '../../version.js';
import { updateDecision, dismissKey } from './model.js';
import { bestEffort } from '../../util/safe.js';

const API = '/api/desktop/update', LATER = 'airl.update.later', WEB_EVERY = 30 * 60 * 1000;
const isDesktop = () => typeof location !== 'undefined' && (location.hostname === '127.0.0.1' || (typeof window !== 'undefined' && !!window.__TAURI__));
const json = (r) => (r.ok && /json/.test(r.headers.get('content-type') || '') ? r.json() : null);
const readLater = () => { try { return localStorage.getItem(LATER); } catch { return null; } };

let st = { desktop: null, health: null, checking: false, checkedAt: null, error: null, later: readLater() };
const subs = new Set();
const set = (patch) => { st = { ...st, ...patch }; subs.forEach(f => f()); };
let started = false, poll = 0;

/** Ask the sources once; user = the Check for updates button (the desktop sidecar checks its feed again). */
export function check({ user = false } = {}) {
  set({ checking: true, error: null });
  const desk = isDesktop()
    ? (user ? fetch(API + '/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }) : fetch(API))
      .then(json)
      .catch(() => (user ? { enabled: true, mode: 'manifest', canInstall: false, current: APP_VERSION, state: 'offline', latest: null, error: 'Offline' } : null))
    : Promise.resolve(null);
  const web = isDesktop() ? Promise.resolve(null) : fetch('/health', { cache: 'no-store' }).then(json).catch(() => null);
  return Promise.all([desk, web]).then(([desktop, health]) => {
    set({ desktop, health, checking: false, checkedAt: Date.now() });
    follow();
  });
}
function follow() { // a running download is polled until it settles
  clearTimeout(poll);
  if (st.desktop && st.desktop.state === 'downloading') poll = setTimeout(() => fetch(API).then(json).then(d => { if (d) set({ desktop: d }); follow(); }, () => follow()), 1500);
}
/** Desktop actions: download, install (Restart now), check (Try again). */
export function act(action) {
  return fetch(API + '/' + action, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then(json)
    .then(d => { if (d) set({ desktop: d }); follow(); }, e => set({ desktop: { ...(st.desktop || {}), state: 'error', error: e.message } }));
}
export function later(u) {
  const k = dismissKey(u);
  try { localStorage.setItem(LATER, k); } catch (e) { bestEffort('localStorage blocked: Later lasts for this page only')(e); }
  set({ later: k });
}
export function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  check();
  if (!isDesktop()) setInterval(() => check(), WEB_EVERY);
}

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
const snap = () => st;
export const current = { version: APP_VERSION, commit: APP_COMMIT };
/** { ...state, u: updateDecision } for React. */
export function useUpdates() {
  const s = useSyncExternalStore(subscribe, snap, snap);
  return { ...s, u: updateDecision({ current, desktop: s.desktop, health: s.health, dismissed: s.later }) };
}
