// Excel-style ribbon display: collapsed (tabs + menus only) and the Menus block hidden to the right. Per-browser, persisted; `peek` = temporary open while collapsed.
import { useEffect, useState } from 'react';

const KEY = 'schedmate.ribbon', EVT = 'schedmate:ribbon';
const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
let peek = false;

export function readRibbon(st = store()) {
  let o = {};
  try { o = st ? JSON.parse(st.getItem(KEY) || '{}') || {} : {}; } catch { o = {}; }
  return { collapsed: !!o.collapsed, menusHidden: !!o.menusHidden, peek };
}
const emit = () => { if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(EVT)); };
export function setRibbon(patch, st = store()) {
  const cur = readRibbon(st), next = { collapsed: cur.collapsed, menusHidden: cur.menusHidden, ...patch };
  try { if (st) st.setItem(KEY, JSON.stringify({ collapsed: next.collapsed, menusHidden: next.menusHidden })); } catch { /* storage blocked: stays in memory only */ }
  peek = false; emit();
}
export function setPeek(on) { if (peek !== on) { peek = on; emit(); } }
export function useRibbonPref() {
  const [s, set] = useState(() => readRibbon());
  useEffect(() => { const f = () => set(readRibbon()); window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); }, []);
  return s;
}
