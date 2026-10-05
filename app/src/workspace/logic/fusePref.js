// The Acumen Fuse strip under the ribbon is opt-in (strict review UX-01 / UX-12: it cost the Gantt a row of height on every screen).
// One per-browser flag, switched from the header Layout menu; components re-render through the change event.
import { useEffect, useState } from 'react';

const KEY = 'schedmate.fuseStrip', EVT = 'schedmate:fusestrip';
const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

export const fuseOn = (st = store()) => { try { return !!st && st.getItem(KEY) === '1'; } catch { return false; } };
export function setFuse(on, st = store()) {
  try { if (st) st.setItem(KEY, on ? '1' : '0'); } catch { /* storage blocked: the default (off) stays */ }
  if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(EVT));
}
export function useFuse() {
  const [on, set] = useState(() => fuseOn());
  useEffect(() => { const f = () => set(fuseOn()); window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); }, []);
  return on;
}
