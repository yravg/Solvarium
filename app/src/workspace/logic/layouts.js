// Window layouts per user and per project (U02 SP-UX-02-05): the last layout is auto-saved on every change, named layouts are
// saved on demand, Reset is always one click. Storage is injected (localStorage in the app, a memory map in node tests) and any
// storage failure degrades to "no saved layout", never to an exception.
import { emptyWs, ZONES, DOCK_DEFAULT, openWin } from './dock.js';
import { canOpen } from '../registry.js';

export const currentKey = (user, project) => 'airl.ws.layout.v1:' + user + '|' + project;
export const namedKey = (user, project) => 'airl.ws.layouts.v1:' + user + '|' + project;

const read = (store, k) => { try { const s = store && store.getItem(k); return s == null ? null : JSON.parse(s); } catch { return null; } };
const write = (store, k, v) => { try { store.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const jsonSafe = (v) => { try { return v == null ? null : JSON.parse(JSON.stringify(v)); } catch { return null; } };
const fin = (v, d) => (Number.isFinite(v) ? v : d);

// What is stored: the layout with JSON-safe props (functions and cycles drop out).
export function serialize(ws) {
  const wins = {};
  for (const [k, w] of Object.entries(ws.wins || {})) wins[k] = { key: k, id: w.id, props: jsonSafe(w.props) };
  return { v: 1, wins, groups: ws.groups, focus: ws.focus, z: ws.z, seq: ws.seq, dock: ws.dock, panels: ws.panels };
}

// Rebuild a valid layout from stored data: unknown features (known = list of ids, null = accept all), windows without a group,
// groups without windows and bad numbers are dropped or defaulted.
export function sanitize(raw, known = null) {
  const ws = emptyWs();
  if (!raw || typeof raw !== 'object' || typeof raw.wins !== 'object' || !Array.isArray(raw.groups)) return ws;
  const ok = known ? new Set(known) : null;
  const inGroup = new Set();
  let maxSeq = 0;
  for (const g of raw.groups) {
    if (!g || typeof g.gid !== 'string' || !Array.isArray(g.keys)) continue;
    const keys = g.keys.filter(k => typeof k === 'string' && raw.wins[k] && raw.wins[k].id && (!ok || ok.has(raw.wins[k].id)) && !inGroup.has(k));
    if (!keys.length) continue;
    const mode = g.mode === 'dock' && ZONES.includes(g.zone) ? 'dock' : 'float';
    if (mode === 'dock' && ws.groups.some(x => x.mode === 'dock' && x.zone === g.zone)) continue;
    keys.forEach(k => inGroup.add(k));
    maxSeq = Math.max(maxSeq, Number(String(g.gid).slice(1)) || 0);
    ws.groups.push({ gid: g.gid, mode, zone: mode === 'dock' ? g.zone : null, x: fin(g.x, 40), y: fin(g.y, 40), w: fin(g.w, 760), h: fin(g.h, 520),
      // a restored layout never comes back maximised: windows reopen as normal floats (old edge snaps saved max: true)
      z: fin(g.z, 1), keys, active: keys.includes(g.active) ? g.active : keys[0], max: false, min: !!g.min });
  }
  for (const k of inGroup) ws.wins[k] = { key: k, id: raw.wins[k].id, props: raw.wins[k].props == null ? null : raw.wins[k].props };
  ws.z = Math.max(fin(raw.z, 0), ...ws.groups.map(g => g.z), 0);
  ws.seq = Math.max(fin(raw.seq, 0), maxSeq);
  ws.focus = ws.wins[raw.focus] ? raw.focus : null;
  if (raw.dock && typeof raw.dock === 'object') for (const z of Object.keys(DOCK_DEFAULT)) ws.dock[z] = fin(raw.dock[z], DOCK_DEFAULT[z]);
  if (raw.panels && typeof raw.panels === 'object') for (const [k, v] of Object.entries(raw.panels)) ws.panels[k] = !!v;
  return ws;
}

export const saveCurrent = (store, user, project, ws) => write(store, currentKey(user, project), { ...serialize(ws), at: Date.now() });
export const loadCurrent = (store, user, project, known) => sanitize(read(store, currentKey(user, project)), known);

const namedMap = (store, user, project) => { const m = read(store, namedKey(user, project)); return m && typeof m === 'object' && !Array.isArray(m) ? m : {}; };
export function saveNamed(store, user, project, name, ws) {
  const n = String(name || '').trim();
  if (!n) return false;
  const m = namedMap(store, user, project);
  m[n] = { at: new Date().toISOString(), ws: serialize(ws) };
  return write(store, namedKey(user, project), m);
}
export const listNamed = (store, user, project) => Object.entries(namedMap(store, user, project)).map(([name, x]) => ({ name, at: (x && x.at) || '', count: x && x.ws ? Object.keys(x.ws.wins || {}).length : 0 }));
export function loadNamed(store, user, project, name, known) {
  const x = namedMap(store, user, project)[name];
  return x && x.ws ? sanitize(x.ws, known) : null;
}
export function deleteNamed(store, user, project, name) {
  const m = namedMap(store, user, project);
  delete m[name];
  return write(store, namedKey(user, project), m);
}

// ---------- current layout name, last auto-save, role presets (U02 SP-UX-02-05) ----------
const nameKey = (user, project) => 'airl.ws.layoutname.v1:' + user + '|' + project;
const prevKey = (user, project) => 'airl.ws.layout.prev.v1:' + user + '|' + project;
const count = (raw) => (raw && raw.wins && typeof raw.wins === 'object' ? Object.keys(raw.wins).length : 0);

/** The name shown on the header chip ("Layout: Planning"): the last named layout or preset applied; '' = the auto-saved one. */
export function currentName(store, user, project) { const v = read(store, nameKey(user, project)); return typeof v === 'string' ? v.slice(0, 60) : ''; }
export const setCurrentName = (store, user, project, name) => write(store, nameKey(user, project), String(name || '').slice(0, 60));

/** When and how many windows the auto-saved (current) layout has: { at, count } or null. */
export function currentInfo(store, user, project) {
  const raw = read(store, currentKey(user, project));
  return raw ? { at: Number.isFinite(raw.at) ? raw.at : 0, count: count(raw) } : null;
}

/** Keep the current layout as "the last auto-saved layout" before something replaces it (Reset, a preset, a named layout). One slot. */
export function keepPrevious(store, user, project) {
  const raw = read(store, currentKey(user, project));
  if (raw && count(raw)) write(store, prevKey(user, project), raw);
}
export function loadPrevious(store, user, project, known) {
  const raw = read(store, prevKey(user, project));
  return raw ? { at: Number.isFinite(raw.at) ? raw.at : 0, count: count(raw), ws: sanitize(raw, known) } : null;
}

// Role presets: the main view, the windows (docked where listed) and which shell panels are open. A window the build lacks, or the role may
// not open, is skipped; the preset still applies. Viewer is read-only (it only shows, no editing windows).
export const ROLE_PRESETS = [
  { id: 'planner', tab: 'gantt', windows: [], panels: { nav: { open: true }, insp: { open: true, tab: 'props' }, bottom: { open: true, tab: 'report' } } },
  { id: 'cost', tab: 'timecost', windows: [{ id: 'F32', zone: 'right' }, { id: 'F58', zone: null }], panels: { nav: { open: false }, insp: { open: true, tab: 'props' }, bottom: { open: true, tab: 'eva' } } },
  { id: 'risk', tab: 'risk', windows: [{ id: 'F66', zone: 'right' }], panels: { nav: { open: false }, insp: { open: false }, bottom: { open: true, tab: 'report' } } },
  { id: 'reviewer', tab: 'dash', windows: [{ id: 'F36', zone: 'right' }], panels: { nav: { open: false }, insp: { open: true, tab: 'notes' }, bottom: { open: true, tab: 'problems' } } },
  { id: 'viewer', tab: 'dash', readOnly: true, windows: [], panels: { nav: { open: true }, insp: { open: false }, bottom: { open: false } } },
];
export const presetForRole = (role) => (role === 'viewer' ? 'viewer' : 'planner');

/** -> { ws, tab, panels } for one preset, or null when the id is unknown. featureOf(id) -> descriptor | null. */
export function buildPreset(id, { featureOf, host, role = 'planner' }) {
  const pr = ROLE_PRESETS.find(x => x.id === id);
  if (!pr) return null;
  let ws = emptyWs();
  for (const w of pr.windows) {
    const f = featureOf(w.id);
    if (!f || !canOpen(f, role).ok) continue;
    ws = openWin(ws, w.zone ? { ...f, dock: w.zone } : f, null, host);
  }
  ws.focus = null;
  return { ws, tab: pr.tab, panels: pr.panels, readOnly: !!pr.readOnly };
}
