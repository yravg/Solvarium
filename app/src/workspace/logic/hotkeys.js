// The hotkey registry (F28, SP-17-01 / 02 / 03, SP-20-34): ONE list of every key the app answers to. The shell (F2, F6, Alt+Shift+Enter ...), the panels
// (Alt+1..9, Alt+I, Ctrl+J), the Gantt (collapse keys), the undo history, the F50 language keys, every feature descriptor's `hotkey` and the commands
// of the palette are defined here; the palette, the hotkey sheet, the tooltips and the context menus read it. Pure: no DOM, no React.
//
//   parseCombo(s) / normCombo(s) / expandKeys(spec) / eventCombo(e) / formatCombo(combo, platform)     combos ('Ctrl+Shift+P'; Cmd is Ctrl; ranges 'Alt+1..9')
//   createHotkeys(storage) -> registry                                                                 definitions + the user's remaps (pref airl.ws.F28.keys)
//     define(def) -> undefine()     def = { id, label, group, scope, owner, keys, run?, remappable?, pattern?, status?, reason? }
//     list() / get(id) / keyOf(id) / keysOf(id)    resolved: the effective keys (the remap, else the default), `changed`, `bound`
//     assign(id, combo, { replace }) -> { ok, error?, conflict?, reserved? }   refuses a bare letter, a browser-reserved key and (unless `replace`) a taken one
//     unbind(id) / reset(id) / resetAll()          unbound = a remap to nothing
//     conflicts() -> [{ combo, ids }]              two bound defs on one combo in overlapping scopes (global overlaps every scope; main overlaps gantt and data); a def with `shadowedBy` is a hint only
//     match(e, { scope }) -> def | null            the def with a `run` that the event means
//     exportJson() / importJson(text) -> { ok, applied, skipped }      one setup, shareable
//   getHotkeys() -> the app's registry (localStorage); `owner` says who handles the key: 'hk' (the kit's dispatcher runs `run`), 'shell', 'panels', 'gantt',
//   'history', 'F50', 'feature' (opens a window), 'window' (a key inside one window). Only 'hk' and 'feature' defs are dispatched by the kit.

const MOD_ORDER = ['Ctrl', 'Alt', 'Shift'];
const NAMED = {
  esc: 'Esc', escape: 'Esc', ' ': 'Space', space: 'Space', spacebar: 'Space', enter: 'Enter', return: 'Enter', tab: 'Tab',
  delete: 'Delete', del: 'Delete', backspace: 'BkSp', bksp: 'BkSp', insert: 'Insert', ins: 'Insert', home: 'Home', end: 'End',
  pageup: 'PgUp', pgup: 'PgUp', pagedown: 'PgDn', pgdn: 'PgDn', arrowleft: 'Left', left: 'Left', arrowright: 'Right', right: 'Right',
  arrowup: 'Up', up: 'Up', arrowdown: 'Down', down: 'Down', plus: '+', minus: '-', '+': '+', '-': '-', '*': '*', '/': '/', '.': '.', ',': ',', '[': '[', ']': ']', '=': '=',
};
const KEY_OK = /^([A-Z0-9]|F([1-9]|1[0-2])|Esc|Space|Enter|Tab|Delete|BkSp|Insert|Home|End|PgUp|PgDn|Left|Right|Up|Down|[+\-*/.,[\]=])$/;

function normKey(k) {
  const raw = String(k == null ? '' : k);
  const low = raw.toLowerCase();
  if (NAMED[low]) return NAMED[low];
  const up = raw.toUpperCase();
  return KEY_OK.test(up) ? up : null;
}

/** 'ctrl + shift + p' -> { ctrl, alt, shift, key } ; null when it is not a key */
export function parseCombo(s) {
  const text = String(s == null ? '' : s).trim();
  if (!text) return null;
  const m = /^((?:\s*(?:ctrl|control|alt|opt|option|shift|meta|cmd|command)\s*\+)*)\s*(.+?)\s*$/i.exec(text);
  if (!m) return null;
  const mods = m[1].toLowerCase();
  const key = normKey(m[2]);
  if (!key) return null;
  return { ctrl: /ctrl|control|meta|cmd|command/.test(mods), alt: /alt|opt/.test(mods), shift: /shift/.test(mods), key };
}
const join = (c) => [c.ctrl && 'Ctrl', c.alt && 'Alt', c.shift && 'Shift', c.key].filter(Boolean).join('+');
export function normCombo(s) { const c = parseCombo(s); return c ? join(c) : null; }

/** 'Alt+1..9' -> ['Alt+1', ... 'Alt+9']; any other spec -> [normalised combo] ; unusable -> [] */
export function expandKeys(spec) {
  const m = /^(.*\+)?([0-9])\.\.([0-9])$/.exec(String(spec || '').trim());
  if (!m) { const c = normCombo(spec); return c ? [c] : []; }
  const out = [];
  for (let d = +m[2]; d <= +m[3]; d++) { const c = normCombo((m[1] || '') + d); if (c) out.push(c); }
  return out;
}

/** The canonical combo of a keydown event (the physical key for letters and digits, so Alt does not change the letter); Meta counts as Ctrl; null for a bare modifier. */
export function eventCombo(e) {
  const c = e.code || '', k = e.key || '';
  let key = null;
  if (/^Key[A-Z]$/.test(c)) key = c.slice(3);
  else if (/^Digit[0-9]$/.test(c)) key = c.slice(5);
  else if (/^Numpad[0-9]$/.test(c)) key = c.slice(6);
  else if (/^F([1-9]|1[0-2])$/.test(c)) key = c;
  else if (c === 'Equal' && (e.ctrlKey || e.metaKey || e.altKey)) key = e.shiftKey ? '+' : '=';
  else if (c === 'NumpadAdd') key = '+';
  else if (c === 'Minus' || c === 'NumpadSubtract') key = '-';
  else if (c === 'NumpadMultiply') key = '*';
  else if (/^(Shift|Control|Alt|Meta|AltGraph|CapsLock)$/.test(k)) return null;
  else key = normKey(k);
  if (!key) return null;
  return join({ ctrl: !!(e.ctrlKey || e.metaKey), alt: !!e.altKey, shift: !!e.shiftKey, key });
}

// macOS maps Ctrl to Cmd only where Spider gives the key no other meaning (the editing keys); every other combo keeps Ctrl, and F-keys need Fn.
const MAC_CMD = new Set(['S', 'O', 'Z', 'Y', 'A', 'C', 'V', 'X', 'P', 'F', 'K', 'G', 'D']);
export function formatCombo(combo, platform = 'win') {
  const c = parseCombo(combo);
  if (!c) return '';
  if (platform !== 'mac') return join(c);
  const parts = [];
  const cmd = c.ctrl && !c.alt && MAC_CMD.has(c.key);
  if (c.ctrl) parts.push(cmd ? 'Cmd' : 'Ctrl');
  if (c.alt) parts.push('Opt');
  if (c.shift) parts.push('Shift');
  if (/^F\d/.test(c.key)) parts.push('Fn');
  parts.push(c.key);
  return parts.join('+');
}

/** Combos a page cannot reliably take from the browser (a remap to one of these is refused). */
export const BROWSER_RESERVED = Object.freeze(['Ctrl+W', 'Ctrl+N', 'Ctrl+T', 'Ctrl+Shift+N', 'Ctrl+Shift+T', 'Ctrl+Shift+W', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Alt+F4', 'F5', 'Ctrl+F5', 'Shift+F5', 'F11', 'Ctrl+L', 'Ctrl+Q']);

export const detectPlatform = () => { try { return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '') ? 'mac' : 'win'; } catch { return 'win'; } };

const asList = (k) => (Array.isArray(k) ? k : k == null || k === '' ? [] : [k]);
const expandAll = (k) => asList(k).flatMap(expandKeys);
const KEYS_PREF = 'airl.ws.F28.keys';

export function createHotkeys(storage) {
  const defs = new Map();
  let remap = {}, ver = 0;
  const subs = new Set();
  const load = () => { try { const v = JSON.parse(storage && storage.getItem(KEYS_PREF) || 'null'); remap = v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, c]) => c === '' || normCombo(c))) : {}; } catch { remap = {}; } };
  const save = () => { ver++; try { if (storage) storage.setItem(KEYS_PREF, JSON.stringify(remap)); } catch { /* storage blocked: the remap lives for this session */ } subs.forEach(f => f()); };
  load();

  const canRemap = (d) => d.remappable !== false && !d.pattern;
  const keysOf = (d) => {
    const has = Object.prototype.hasOwnProperty.call(remap, d.id) && canRemap(d);
    return { has, keys: has ? (remap[d.id] ? [normCombo(remap[d.id])] : []) : expandAll(d.keys) };
  };
  // a def with `shadowedBy` is a hint while the owner it names really holds one of its combos; when that owner is remapped away it becomes live
  const shadowOf = (d, keys) => {
    const s = d.shadowedBy && defs.get(d.shadowedBy);
    return s && keysOf(s).keys.some(k => keys.includes(k)) ? d.shadowedBy : null;
  };
  const resolve = (d) => {
    const defaults = expandAll(d.keys), { has, keys } = keysOf(d);
    return { scope: 'global', group: 'other', owner: 'hk', ...d, defaults, keys, changed: has, bound: keys.length > 0, remappable: canRemap(d), shadowedBy: shadowOf(d, keys) };
  };
  // scopes: 'global' (everywhere), 'main' (the main view, outside a window frame) with 'gantt' and 'data' inside it, 'frame' (inside a focused window)
const PARENT = { gantt: 'main', data: 'main' };
const overlap = (a, b) => a.scope === 'global' || b.scope === 'global' || a.scope === b.scope || PARENT[a.scope] === b.scope || PARENT[b.scope] === a.scope;

  const reg = {
    define(def) {
      if (!def || !def.id) throw new Error('hotkey def needs an id');
      defs.set(def.id, def); ver++; subs.forEach(f => f());
      return () => { if (defs.get(def.id) === def) { defs.delete(def.id); ver++; subs.forEach(f => f()); } };
    },
    list: () => [...defs.values()].map(resolve),
    get: (id) => (defs.has(id) ? resolve(defs.get(id)) : null),
    keysOf: (id) => (defs.has(id) ? resolve(defs.get(id)).keys : []),
    keyOf: (id) => reg.keysOf(id)[0] || '',
    conflicts() {
      const by = new Map();
      for (const d of reg.list()) { if (d.shadowedBy) continue; for (const k of d.keys) { if (!by.has(k)) by.set(k, []); by.get(k).push(d); } }
      const out = [];
      for (const [combo, ds] of by) {
        const hit = ds.filter((d, i) => ds.some((o, j) => j !== i && overlap(d, o)));
        if (hit.length > 1) out.push({ combo, ids: hit.map(d => d.id) });
      }
      return out.sort((a, b) => (a.combo < b.combo ? -1 : 1));
    },
    assign(id, combo, o = {}) {
      const d = defs.get(id);
      if (!d) return { ok: false, error: 'unknown' };
      if (!canRemap(d)) return { ok: false, error: 'fixed' };
      const c = normCombo(combo);
      if (!c) return { ok: false, error: 'bad' };
      const p = parseCombo(c);
      if (!p.ctrl && !p.alt && !/^F\d/.test(p.key) && !['Insert', 'Delete', 'Esc', 'Home', 'End', 'PgUp', 'PgDn'].includes(p.key)) return { ok: false, error: 'bare' };
      if (BROWSER_RESERVED.includes(c)) return { ok: false, error: 'reserved', reserved: true };
      const me = resolve(d);
      const clash = reg.list().find(x => x.id !== id && x.bound && !x.shadowedBy && x.keys.includes(c) && overlap(me, x));
      if (clash && !o.replace) return { ok: false, error: 'conflict', conflict: { id: clash.id, label: clash.label } };
      if (clash) { if (!clash.remappable) return { ok: false, error: 'fixed-conflict', conflict: { id: clash.id, label: clash.label } }; remap[clash.id] = ''; }
      remap[id] = c; save();
      return { ok: true, replaced: clash ? clash.id : null };
    },
    unbind(id) { const d = defs.get(id); if (!d || !canRemap(d)) return false; remap[id] = ''; save(); return true; },
    reset(id) { if (id in remap) { delete remap[id]; save(); } },
    resetAll() { if (Object.keys(remap).length) { remap = {}; save(); } },
    changedCount: () => reg.list().filter(d => d.changed).length,
    match(e, o = {}) {
      const c = eventCombo(e);
      if (!c) return null;
      for (const d of reg.list()) {
        if (typeof d.run !== 'function' || d.shadowedBy || !d.keys.includes(c)) continue;
        if (o.scope && d.scope !== 'global' && d.scope !== o.scope) continue;
        return d;
      }
      return null;
    },
    exportJson: () => JSON.stringify({ app: 'schedmate-keys', version: 1, keys: { ...remap } }, null, 2),
    importJson(text) {
      let j; try { j = JSON.parse(text); } catch { return { ok: false, error: 'json', applied: 0, skipped: [] }; }
      const keys = j && j.app === 'schedmate-keys' && j.keys && typeof j.keys === 'object' ? j.keys : null;
      if (!keys) return { ok: false, error: 'format', applied: 0, skipped: [] };
      const next = {}, skipped = [];
      for (const [id, c] of Object.entries(keys)) {
        const d = defs.get(id);
        if (!d) skipped.push({ id, reason: 'unknown' });
        else if (!canRemap(d)) skipped.push({ id, reason: 'fixed' });
        else if (c !== '' && !normCombo(c)) skipped.push({ id, reason: 'bad' });
        else next[id] = c === '' ? '' : normCombo(c);
      }
      remap = next; save();
      return { ok: true, applied: Object.keys(next).length, skipped };
    },
    version: () => ver,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    reload: load,
  };
  return reg;
}

let shared = null;
/** The app's registry (one per page, persisted in localStorage). */
export function getHotkeys() {
  if (!shared) shared = createHotkeys(typeof localStorage !== 'undefined' ? localStorage : null);
  return shared;
}
export const resetHotkeysForTest = (storage) => { shared = createHotkeys(storage || null); return shared; };
