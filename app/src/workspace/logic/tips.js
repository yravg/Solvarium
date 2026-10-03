// Tooltips with a "What is this?" hook (U06 / the owner's tooltip requirement). Any control carries its tip as attributes, so the global host
// (workspace/kit/KitHost.jsx) needs no registration per control and code that cannot spread props can register a tip for a scope instead.
//
//   tipAttrs(scope, text, hot?) -> { 'data-ctx', 'data-tip', 'data-tip-key', title }     spread onto an element (hot = a combo text or { hotkey: registry id })
//   registerTip(scope, { text, key?, hotkey? }) -> unregister      a tip for every element whose data-ctx is the scope
//   readTip(el, o?) -> { scope, text, key } | null                  what the host shows for an element (nearest data-tip, else a registered scope tip)
//   helpTarget(scope) -> Promise<{ kind, help? | open?, props? }>   where "What is this?" leads: helpFor(scope) of c10 (a guide or a window); loaded on demand
import { formatCombo } from './hotkeys.js';

const tips = new Map();
export function registerTip(scope, t) { tips.set(scope, t); return () => { if (tips.get(scope) === t) tips.delete(scope); }; }
export const registeredTips = () => [...tips].map(([scope, t]) => ({ scope, ...t }));

export function tipAttrs(scope, text, hot) {
  const a = {};
  if (scope) a['data-ctx'] = scope;
  if (text) { a['data-tip'] = text; a.title = text + (typeof hot === 'string' && hot ? ' (' + hot + ')' : ''); }
  if (hot && typeof hot === 'string') a['data-tip-key'] = hot;
  if (hot && typeof hot === 'object' && hot.hotkey) a['data-tip-hotkey'] = hot.hotkey;
  return a;
}

/** The tip of an element. `el` needs closest(sel) and getAttribute(name). o = { hotkeys, platform } resolves a hotkey id to its live key. */
export function readTip(el, o = {}) {
  if (!el || typeof el.closest !== 'function') return null;
  const own = el.closest('[data-tip]');
  const ctxEl = (own && own.closest ? own.closest('[data-ctx]') : null) || el.closest('[data-ctx]');
  const scope = (own && own.getAttribute('data-ctx')) || (ctxEl && ctxEl.getAttribute('data-ctx')) || '';
  let text = own ? own.getAttribute('data-tip') : '', key = own ? own.getAttribute('data-tip-key') : '', hid = own ? own.getAttribute('data-tip-hotkey') : '';
  if (!text && scope && tips.has(scope)) { const t = tips.get(scope); text = t.text; key = t.key || ''; hid = t.hotkey || ''; }
  if (!text) return null;
  if (hid && o.hotkeys) { const k = o.hotkeys.keyOf(hid); key = k ? formatCombo(k, o.platform || 'win') : ''; }
  return { scope, text, key: key || '' };
}
export const helpTarget = (scope) => import('./helpFor.js').then(m => m.helpFor(scope));

/** the scope of the nearest element with a data-ctx attribute ('' when none); the same reading as helpFor.js scopeOf, without loading the help tables */
export const scopeOf = (el) => { const n = el && el.closest ? el.closest('[data-ctx]') : null; return n ? n.getAttribute('data-ctx') || '' : ''; };
