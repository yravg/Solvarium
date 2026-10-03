// Workspace presets by role (U09): a preset is a saved arrangement of the workspace for a job - the rail items (pins), the docked
// windows, the default view - applied as ONE undoable step that never closes a window (a window the preset does not use is
// minimised to the tray, so work in it is not lost). Built-in presets reference screens by id; a screen that is not registered in
// this build (or not allowed for the role) is skipped and listed in the preview, so a preset lights up as screens land.
// User presets are snapshots of the current workspace (windows + layout via logic/layouts.js, pins, view), kept per user.
// Pure: node tests drive it with plain objects and a memory storage.
import * as D from './dock.js';
import * as L from './layouts.js';
import { canOpen } from '../registry.js';

export const ROLE_PRESET = { viewer: 'viewer', planner: 'planner', admin: 'planner' };
export const ROLE_OF_PRESET = { planner: ['planner'], scheduler: ['planner'], cost: ['planner', 'admin'], risk: ['planner'], manager: ['viewer', 'admin'], viewer: ['viewer'] };

// tab = the default main view; gantt.view = the Gantt mode ('act' | 'res'); windows: [{ id, zone }]; locked = the layout cannot be dragged
export const PRESETS = [
  { id: 'planner', tab: 'gantt', gantt: { view: 'act' }, pins: ['F01', 'F15', 'F03', 'F21', 'F36'], windows: [{ id: 'F01', zone: 'right' }, { id: 'F31', zone: 'bottom' }], status: true },
  { id: 'scheduler', tab: 'gantt', gantt: { view: 'res' }, pins: ['F17', 'F11', 'F14', 'F51', 'F44', 'F18'], windows: [{ id: 'F17', zone: 'left' }, { id: 'F14', zone: 'bottom' }], status: true },
  { id: 'cost', tab: 'timecost', pins: ['F32', 'F58', 'F46', 'F64', 'F73'], windows: [{ id: 'F32', zone: 'right' }, { id: 'F46', zone: 'bottom' }], status: true },
  { id: 'risk', tab: 'risk', pins: ['F43', 'F60', 'F66', 'F63'], windows: [{ id: 'F66', zone: 'right' }], status: true },
  { id: 'manager', tab: 'dash', pins: ['F36', 'F46', 'F62', 'F47'], windows: [], status: true },
  { id: 'viewer', tab: 'gantt', gantt: { view: 'act' }, pins: ['F36', 'F47', 'F55'], windows: [], status: true, locked: true },
];
export const presetById = (id) => PRESETS.find(p => p.id === id) || null;

// What a preset would do here: which of its screens exist and may be opened by the role, the zones, the view, the pins.
// features = descriptors; role = viewer | planner | admin. Pure description (the preview card and the tests read it).
export function describe(preset, features, role) {
  const by = new Map(features.map(f => [f.id, f]));
  const state = (id) => { const f = by.get(id); if (!f) return { ok: false, reason: 'missing' }; const g = canOpen(f, role); return g.ok ? { ok: true, reason: '' } : { ok: false, reason: 'role' }; };
  const rail = preset.pins.map(id => ({ id, name: (by.get(id) || {}).name || id, ...state(id) }));
  const windows = preset.windows.map(w => ({ ...w, name: (by.get(w.id) || {}).name || w.id, ...state(w.id) }));
  return { rail, windows, tab: preset.tab, view: preset.gantt ? preset.gantt.view : null, locked: !!preset.locked, status: preset.status !== false,
    skipped: [...rail, ...windows].filter(x => !x.ok).map(x => x.id).filter((x, i, a) => a.indexOf(x) === i) };
}

// Apply a built-in preset to a window state. Returns { ws, opened, docked, minimised, skipped, pins, tab, view }.
// Windows the preset lists open in their zone (an open one is moved there); every other floating window is minimised, never closed
// (ctx.keep = window keys that stay as they are: the window the user is working in).
export function planApply(ws0, preset, ctx) {
  const { features, role, host, keep: keepIds = [] } = ctx;
  const d = describe(preset, features, role), by = new Map(features.map(f => [f.id, f]));
  let ws = ws0;
  const opened = [], docked = [], keep = new Set(keepIds);
  for (const w of preset.windows) {
    const f = by.get(w.id);
    if (!f || !canOpen(f, role).ok) continue;
    const key = D.nextKey(ws, f);
    const had = !!ws.wins[key];
    ws = D.openWin(ws, { ...f, dock: w.zone }, null, host);
    if (had) { const g = D.groupOf(ws, key); if (g && !(g.mode === 'dock' && g.zone === w.zone)) { ws = D.dockGroup(ws, g.gid, w.zone); docked.push(w.id); } } else opened.push(w.id);
    keep.add(key);
  }
  const minimised = [];
  for (const g of ws.groups.slice()) {
    if (g.mode !== 'float' || g.min || g.keys.some(k => keep.has(k))) continue;
    ws = D.setMin(ws, g.gid, true);
    minimised.push(...g.keys.map(k => (ws.wins[k] || {}).id).filter(Boolean));
  }
  ws = D.setPanel(ws, 'status', d.status);
  return { ws, opened, docked, minimised, skipped: d.skipped, pins: d.rail.filter(r => r.ok).map(r => r.id), tab: preset.tab, view: d.view, locked: !!preset.locked };
}

// ---------- user presets: snapshots, per user ----------
export const mineKey = (user) => 'airl.ws.U09.mine.v1:' + user;
const read = (st, k) => { try { const v = JSON.parse(st && st.getItem(k)); return v && typeof v === 'object' ? v : null; } catch { return null; } };
export function createMine(storage, user = 'local') {
  const key = mineKey(user);
  const all = () => { const v = read(storage, key); return v && !Array.isArray(v) ? v : {}; };
  const save = (m) => { try { storage.setItem(key, JSON.stringify(m)); return true; } catch { return false; } };
  return {
    list: () => Object.entries(all()).map(([name, p]) => ({ name, at: p.at || '', pins: (p.pins || []).length, wins: Object.keys((p.ws && p.ws.wins) || {}).length, tab: p.tab, base: p.base || null })),
    // snapshot = { ws, pins, tab, view, locked, base }
    set(name, snap) {
      const n = String(name || '').trim().slice(0, 40);
      if (!n) return false;
      const m = all();
      m[n] = { at: new Date().toISOString(), ws: L.serialize(snap.ws), pins: snap.pins || [], tab: snap.tab || 'gantt', view: snap.view || null, locked: !!snap.locked, base: snap.base || null };
      return save(m);
    },
    get(name, known) { const p = all()[name]; return p ? { ws: L.sanitize(p.ws, known), pins: (p.pins || []).filter(id => !known || known.includes(id)), tab: p.tab, view: p.view, locked: !!p.locked, base: p.base || null } : null; },
    remove(name) { const m = all(); delete m[name]; return save(m); },
    has: (name) => !!all()[name],
  };
}

// The layout lock: a viewer never changes it; others follow their own choice.
export const lockedFor = (role, pref) => role === 'viewer' || !!pref;
