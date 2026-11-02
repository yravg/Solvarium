// Excel-style ribbon display: collapsed (tabs + menus only) and the Menus block hidden to the right. Per-browser, persisted; `peek` = temporary open while collapsed.
import { useEffect, useState } from 'react';
import { bestEffort } from '../../util/safe.js';

const KEY = 'schedmate.ribbon', EVT = 'schedmate:ribbon';
const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const list = (v) => (Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 300) : []); // 300: every toolbar and button of the ribbon can be listed
// Header Quick strip: ribbon item keys, at most 8, no duplicates; null = never pinned (the strip shows its defaults), [] = pinned nothing on purpose.
export const MAX_PINS = 8;
const pinList = (v) => (Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string'))].slice(0, MAX_PINS) : null);
const edgesOf = (v) => {
  const o = {};
  if (v && typeof v === 'object') for (const [k, e] of Object.entries(v)) if ((e === 'left' || e === 'right' || e === 'bottom') && typeof k === 'string') o[k] = e;
  return o;
};
// Maintain: one ribbon for every screen. true / false = the user's choice; null = the default (off, ribbon.js maintainOn).
const maintainOf = (v) => (v === true || v === false ? v : null);
let peek = false;

export function readRibbon(st = store()) {
  let o = {};
  try { o = st ? JSON.parse(st.getItem(KEY) || '{}') || {} : {}; } catch { o = {}; }
  return { collapsed: !!o.collapsed, menusHidden: !!o.menusHidden, icons: !!o.icons, order: list(o.order), hidden: list(o.hidden), off: list(o.off), pins: pinList(o.pins), edges: edgesOf(o.edges), maintain: maintainOf(o.maintain), peek };
}
const emit = () => { if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(EVT)); };
export function setRibbon(patch, st = store()) {
  const cur = readRibbon(st), next = { collapsed: cur.collapsed, menusHidden: cur.menusHidden, icons: cur.icons, order: cur.order, hidden: cur.hidden, off: cur.off, pins: cur.pins, edges: cur.edges, maintain: cur.maintain, ...patch };
  try { if (st) st.setItem(KEY, JSON.stringify({ collapsed: !!next.collapsed, menusHidden: !!next.menusHidden, icons: !!next.icons, order: next.order, hidden: next.hidden, off: next.off, pins: pinList(next.pins), edges: edgesOf(next.edges), maintain: maintainOf(next.maintain) })); } catch (e) { bestEffort('storage blocked: stays in memory only')(e); }
  peek = false; emit();
}
export function setPeek(on) { if (peek !== on) { peek = on; emit(); } }
export function useRibbonPref() {
  const [s, set] = useState(() => readRibbon());
  useEffect(() => { const f = () => set(readRibbon()); window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); }, []);
  return s;
}
