// Window layouts per user and per project (U02 SP-UX-02-05): the last layout is auto-saved on every change, named layouts are
// saved on demand, Reset is always one click. Storage is injected (localStorage in the app, a memory map in node tests) and any
// storage failure degrades to "no saved layout", never to an exception.
import { emptyWs, ZONES, DOCK_DEFAULT } from './dock.js';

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
      z: fin(g.z, 1), keys, active: keys.includes(g.active) ? g.active : keys[0], max: !!g.max, min: !!g.min });
  }
  for (const k of inGroup) ws.wins[k] = { key: k, id: raw.wins[k].id, props: raw.wins[k].props == null ? null : raw.wins[k].props };
  ws.z = Math.max(fin(raw.z, 0), ...ws.groups.map(g => g.z), 0);
  ws.seq = Math.max(fin(raw.seq, 0), maxSeq);
  ws.focus = ws.wins[raw.focus] ? raw.focus : null;
  if (raw.dock && typeof raw.dock === 'object') for (const z of Object.keys(DOCK_DEFAULT)) ws.dock[z] = fin(raw.dock[z], DOCK_DEFAULT[z]);
  if (raw.panels && typeof raw.panels === 'object') for (const [k, v] of Object.entries(raw.panels)) ws.panels[k] = !!v;
  return ws;
}

export const saveCurrent = (store, user, project, ws) => write(store, currentKey(user, project), serialize(ws));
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
