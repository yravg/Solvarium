// Excel-style ribbon display: collapsed (tabs + menus only) and the Menus block hidden to the right. Per-browser, persisted; `peek` = temporary open while collapsed.
import { useEffect, useState } from 'react';

const KEY = 'schedmate.ribbon', EVT = 'schedmate:ribbon';
const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const list = (v) => (Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 80) : []);
// Header Quick strip: ribbon item keys, at most 8, no duplicates; null = never pinned (the strip shows its defaults), [] = pinned nothing on purpose.
export const MAX_PINS = 8;
const pinList = (v) => (Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string'))].slice(0, MAX_PINS) : null);
let peek = false;

export function readRibbon(st = store()) {
  let o = {};
  try { o = st ? JSON.parse(st.getItem(KEY) || '{}') || {} : {}; } catch { o = {}; }
  return { collapsed: !!o.collapsed, menusHidden: !!o.menusHidden, icons: !!o.icons, order: list(o.order), hidden: list(o.hidden), off: list(o.off), pins: pinList(o.pins), peek };
}
const emit = () => { if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(EVT)); };
export function setRibbon(patch, st = store()) {
  const cur = readRibbon(st), next = { collapsed: cur.collapsed, menusHidden: cur.menusHidden, icons: cur.icons, order: cur.order, hidden: cur.hidden, off: cur.off, pins: cur.pins, ...patch };
  try { if (st) st.setItem(KEY, JSON.stringify({ collapsed: !!next.collapsed, menusHidden: !!next.menusHidden, icons: !!next.icons, order: next.order, hidden: next.hidden, off: next.off, pins: pinList(next.pins) })); } catch { /* storage blocked: stays in memory only */ }
  peek = false; emit();
}
export function setPeek(on) { if (peek !== on) { peek = on; emit(); } }
export function useRibbonPref() {
  const [s, set] = useState(() => readRibbon());
  useEffect(() => { const f = () => set(readRibbon()); window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); }, []);
  return s;
}
