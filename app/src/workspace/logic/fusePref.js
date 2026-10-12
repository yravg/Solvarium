// The Acumen Fuse strip between the tab row and the ribbon is on by default (the 22 px row of the 'Top: rearranged' mock); off only when switched off.
// One per-browser flag, switched from the header Layout menu; components re-render through the change event.
import { useEffect, useState } from 'react';
import { bestEffort } from '../../util/safe.js';

const KEY = 'schedmate.fuseStrip', EVT = 'schedmate:fusestrip';
const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

export const fuseOn = (st = store()) => { try { return !st || st.getItem(KEY) !== '0'; } catch { return true; } };
export function setFuse(on, st = store()) {
  try { if (st) st.setItem(KEY, on ? '1' : '0'); } catch (e) { bestEffort('storage blocked: the default (on) stays')(e); }
  if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(EVT));
}
export function useFuse() {
  const [on, set] = useState(() => fuseOn());
  useEffect(() => { const f = () => set(fuseOn()); window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); }, []);
  return on;
}
