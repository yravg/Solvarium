// Keyboard model of the workspace (F28 / U12): key combos as canonical strings ('Ctrl+Shift+P', 'F9', 'Alt+1'), reading a
// KeyboardEvent, the user's remapped keys per user (localStorage, exportable), the keys other layers own (the window host, the
// browser) and conflict detection. Pure JS: node tests drive it with plain objects and a memory storage.
import { bestEffort } from '../../util/safe.js';

const ORDER = ['Ctrl', 'Alt', 'Shift', 'Meta'];
const NAMED = { Escape: 'Esc', ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Delete: 'Del', Insert: 'Ins', Backspace: 'BkSp', '+': 'Plus', '-': 'Minus', '*': 'Star', Return: 'Enter' };
const ALIAS = { Bksp: 'BkSp', Control: 'Ctrl', Cmd: 'Ctrl', Command: 'Ctrl', Option: 'Alt', Opt: 'Alt', Delete: 'Del', Insert: 'Ins', Backspace: 'BkSp', Escape: 'Esc', Return: 'Enter', '+': 'Plus' };
const MOD_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead', 'Process', 'CapsLock', 'NumLock']);

// 'ctrl + shift + p' | 'Ctrl+Shift+P' | 'Shift+/' | 'Ctrl++'  ->  canonical, or '' for a combo that is not valid.
export function canon(combo) {
  let s = String(combo == null ? '' : combo).trim();
  if (!s) return '';
  s = s.replace(/\s*\+\s*/g, '+').replace(/\+\+$/, '+Plus');
  const toks = s.split('+').filter(t => t !== '');
  if (!toks.length) return '';
  const mods = new Set();
  let key = '';
  for (let i = 0; i < toks.length; i++) {
    const tc = toks[i][0].toUpperCase() + toks[i].slice(1).toLowerCase();
    const t = ALIAS[toks[i]] || ALIAS[tc] || tc;
    if (i < toks.length - 1) { if (!ORDER.includes(t)) return ''; mods.add(t); } else key = t;
  }
  if (!key || ORDER.includes(key)) return '';
  if (key.length === 1) key = /[a-z]/i.test(key) ? key.toUpperCase() : key;
  else if (/^f\d{1,2}$/i.test(key)) key = key.toUpperCase();
  else key = key[0].toUpperCase() + key.slice(1);
  // Shift+/ is the question mark on a US layout; a printable symbol already carries its shift
  if (mods.has('Shift') && key.length === 1 && !/[A-Z0-9]/.test(key)) { if (key === '/') { mods.delete('Shift'); key = '?'; } else mods.delete('Shift'); }
  return [...ORDER.filter(m => mods.has(m)), key].join('+');
}

export function fromEvent(e, platform = 'win') {
  let k = e && e.key;
  if (!k || MOD_KEYS.has(k)) return '';
  const mac = platform === 'mac';
  const ctrl = !!e.ctrlKey || (mac && !!e.metaKey), alt = !!e.altKey, meta = !mac && !!e.metaKey;
  let shift = !!e.shiftKey;
  const code = e.code || '';
  if (alt && /^Digit[0-9]$/.test(code)) k = code.slice(5); // Alt+digit types a symbol on some layouts
  else if (alt && /^Key[A-Z]$/.test(code)) k = code.slice(3);
  if (k.length === 1) { if (/[a-z]/i.test(k)) k = k.toUpperCase(); else if (!/[0-9]/.test(k)) shift = false; }
  k = NAMED[k] || k;
  return [ctrl && 'Ctrl', alt && 'Alt', shift && 'Shift', meta && 'Meta', k].filter(Boolean).join('+');
}

export const sameCombo = (a, b) => { const x = canon(a); return !!x && x === canon(b); };

// Display form per platform: macOS shows Cmd for Ctrl, Option for Alt.
export function formatCombo(combo, platform = 'win') {
  const c = canon(combo);
  if (!c) return '';
  const label = (t) => (t === 'Plus' ? '+' : t === 'Minus' ? '-' : t === 'Star' ? '*' : t);
  const toks = c.split('+');
  const key = label(toks[toks.length - 1]), mods = toks.slice(0, -1).sort((a, b) => (a === 'Alt') - (b === 'Alt')); // Spider writes Shift+Alt+1: alt last
  if (platform === 'mac') return mods.map(m => (m === 'Ctrl' ? 'Cmd' : m === 'Alt' ? 'Opt' : m)).concat(key).join('+');
  return mods.concat(key).join('+');
}

export function detectPlatform(nav) {
  const n = nav || (typeof navigator !== 'undefined' ? navigator : null);
  const s = n ? String(n.platform || n.userAgent || '') : '';
  return /mac|iphone|ipad/i.test(s) ? 'mac' : 'win';
}

// Text controls: the dispatcher leaves plain keys to them (typing), except Ctrl+Z / Ctrl+S / F-keys (SP-17-01).
export function isTypingTarget(el) {
  if (!el || !el.tagName) return false;
  const t = String(el.tagName).toUpperCase();
  if (t === 'TEXTAREA' || t === 'SELECT') return true;
  if (t === 'INPUT') return !['checkbox', 'radio', 'button', 'submit', 'range', 'color'].includes(String(el.type || '').toLowerCase());
  return !!el.isContentEditable;
}
// True when a combo still works while the user types in a field.
export const worksWhileTyping = (combo) => /^F\d{1,2}$/.test(combo.split('+').pop()) || combo === 'Ctrl+S' || combo === 'Ctrl+K' || combo === 'Ctrl+Shift+P' || combo === 'Esc';

// Keys the window host (workspace/WindowHost.jsx matchShellKey) owns: never rebound, never double-handled here.
export const SHELL_KEYS = [
  { combo: 'F2', label: 'Project Window' }, { combo: 'Ctrl+Alt+U', label: 'Project Window' }, { combo: 'F11', label: 'Main window' },
  { combo: 'F6', label: 'Next view' }, { combo: 'Shift+F6', label: 'Previous view' },
  { combo: 'Alt+Left', label: 'Snap window left' }, { combo: 'Alt+Right', label: 'Snap window right' }, { combo: 'Alt+Up', label: 'Snap window up' }, { combo: 'Alt+Down', label: 'Snap window down' },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => ({ combo: 'Ctrl+Alt+' + n, label: 'Focus window ' + n })),
  { combo: 'Alt+Shift+Enter', label: 'Maximise window' }, { combo: 'Esc', label: 'Close window / cancel' },
];
export const isShellKey = (combo) => SHELL_KEYS.some(k => sameCombo(k.combo, combo));

// Keys the browser keeps for itself (a page cannot take them): refused for a remap, shown in the platform table.
export const BROWSER_KEYS = ['Ctrl+W', 'Ctrl+Shift+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+Shift+N', 'Ctrl+Shift+T', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'F5', 'Ctrl+R', 'Ctrl+F5', 'F12', 'Alt+F4', 'Ctrl+L', 'Ctrl+Plus', 'Ctrl+Minus', 'Ctrl+0', 'Alt+Home'];
export const isBrowserKey = (combo) => BROWSER_KEYS.some(k => sameCombo(k, combo));

// ---------- user keymap: { commandId: ['Ctrl+Alt+P'] } per user ----------
export const keymapKey = (user) => 'airl.ws.keymap.v1:' + user;
export const schemeKey = (user) => 'airl.ws.keyscheme.v1:' + user;
// A-04: the hotkey scheme. 'solvarium' (default) = the keys the app has always had. 'spider' adds the keys below as DEFAULT keys of two commands the
// Spider sheet lists (rows 38 and 48), so they show in the Keyboard tab, can be remapped or cleared there, and take part in conflict detection.
// ASSUMED: Spider's Alt+X is Exit; a web app has no Exit, so the Spider scheme maps it to Close project (it asks to save first). Shift+Alt+N is Spider's own
// "level N for the selected phase only".
export const HOTKEY_SCHEMES = ['solvarium', 'spider'];
export const SPIDER_SCHEME_KEYS = Object.freeze({
  'close-project': ['Alt+X'],
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => ['wbs-level-sel-' + n, ['Shift+Alt+' + n]])),
});
export function createKeymap(storage, user = 'local') {
  let map = {}, scheme = 'solvarium';
  try {
    const sc = storage && storage.getItem(schemeKey(user)); if (HOTKEY_SCHEMES.includes(sc)) scheme = sc;
    const v = JSON.parse(storage && storage.getItem(keymapKey(user))); if (v && typeof v === 'object' && !Array.isArray(v)) map = clean(v);
  } catch { /* none saved */ }
  const saveScheme = () => { try { storage && storage.setItem(schemeKey(user), scheme); } catch (e) { bestEffort('hotkey scheme: storage blocked, kept for this session')(e); } };
  let ver = 0;
  const subs = new Set();
  const save = () => { try { storage && storage.setItem(keymapKey(user), JSON.stringify(map)); } catch { /* storage blocked: kept for this session */ } };
  const emit = () => { ver++; subs.forEach(f => { try { f(); } catch { /* a bad listener never breaks the others */ } }); };
  return {
    all: () => ({ ...map }),
    custom: (id) => (map[id] ? [...map[id]] : null),
    has: (id) => !!map[id],
    count: () => Object.keys(map).length,
    // keys: one combo or a list; '' / [] clears the binding (the command has no key)
    set(id, keys) {
      const list = (Array.isArray(keys) ? keys : [keys]).map(canon).filter(Boolean);
      map = { ...map, [id]: list }; save(); emit();
    },
    reset(id) { if (id == null) map = {}; else { map = { ...map }; delete map[id]; } save(); emit(); },
    scheme: () => scheme,
    setScheme(next) {
      if (!HOTKEY_SCHEMES.includes(next) || next === scheme) return;
      scheme = next; saveScheme(); emit();
    },
    exportJson: () => JSON.stringify({ v: 1, app: 'schedmate', keys: map, ...(scheme === 'solvarium' ? {} : { scheme }) }, null, 2),
    // returns { ok, count, error }
    importJson(text) {
      let d;
      try { d = JSON.parse(text); } catch { return { ok: false, count: 0, error: 'not JSON' }; }
      if (!d || typeof d !== 'object' || d.v !== 1 || !d.keys || typeof d.keys !== 'object') return { ok: false, count: 0, error: 'not a Solvarium keymap' };
      map = clean(d.keys); save();
      const sc = HOTKEY_SCHEMES.includes(d.scheme) ? d.scheme : 'solvarium'; // a file without a scheme is a Solvarium keymap: import replaces the scheme like it replaces the keys
      if (sc !== scheme) { scheme = sc; saveScheme(); }
      emit();
      return { ok: true, count: Object.keys(map).length, error: '' };
    },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    version: () => ver,
  };
}
function clean(raw) {
  const out = {};
  for (const [id, v] of Object.entries(raw)) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9:_.-]{1,60}$/.test(id) || !Array.isArray(v)) continue;
    out[id] = v.map(canon).filter(Boolean).slice(0, 4);
  }
  return out;
}

// The default keys of a command in the active scheme (the Spider scheme adds SPIDER_SCHEME_KEYS).
export const defaultKeys = (cmd, keymap) => (keymap && keymap.scheme && keymap.scheme() === 'spider' && SPIDER_SCHEME_KEYS[cmd.id]) || cmd.keys || [];
// The keys a command answers to now: the user's, else its defaults.
export const effectiveKeys = (cmd, keymap) => {
  const own = keymap && keymap.custom(cmd.id);
  return (own || defaultKeys(cmd, keymap)).map(canon).filter(Boolean);
};

// combo -> the commands bound to it (after the user's remaps). A command listed twice for the same combo counts once.
export function bindingIndex(commands, keymap) {
  const idx = new Map();
  for (const c of commands) for (const k of (c.status === 'na' && !c.run ? [] : effectiveKeys(c, keymap))) { // a not-available command holds no key: a user binding of its Spider key (Alt+X) is free
    const l = idx.get(k) || [];
    if (!l.includes(c)) l.push(c);
    idx.set(k, l);
  }
  return idx;
}

// What would binding `combo` to `cmdId` collide with? { shell, browser, commands: [cmd] }, empty when it is free.
export function conflictsFor(combo, cmdId, commands, keymap) {
  const c = canon(combo);
  if (!c) return { invalid: true, shell: null, browser: false, commands: [] };
  const hit = (bindingIndex(commands, keymap).get(c) || []).filter(x => x.id !== cmdId);
  const sh = SHELL_KEYS.find(k => sameCombo(k.combo, c)) || null;
  return { invalid: false, shell: sh, browser: isBrowserKey(c), commands: hit };
}

// All duplicate bindings in a command list: [{ combo, commands }]. The sheet shows the count; a test keeps the defaults at zero.
export function duplicateBindings(commands, keymap) {
  const out = [];
  for (const [combo, list] of bindingIndex(commands, keymap)) if (list.length > 1) out.push({ combo, commands: list });
  return out;
}

// The app's one keymap (signed-out / local user), shared by the dispatcher, the sheet and the Keyboard settings.
let shared = null;
export function getKeymap(user = 'local') {
  if (!shared) shared = createKeymap(typeof localStorage !== 'undefined' ? localStorage : null, user);
  return shared;
}
