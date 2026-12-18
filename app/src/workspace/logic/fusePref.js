// Whether Analyse > Guided review (rb-guided, the old Fuse group tab) shows on the ribbon (on by default; off only when switched off). The stepper itself shows only while guided is on (app.state.fuseMode, ribbon.js guidedActive).
// One per-browser flag, switched from the header Layout menu; components re-render through the change event.
import { useEffect, useState } from 'react';
import { bestEffort } from '../../util/safe.js';
import { readSolvKey } from '../../util/storageMigrate.js';

const KEY = 'solv.fuseStrip', OLD_KEY = 'schedmate.fuseStrip', EVT = 'schedmate:fusestrip';
const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

export const fuseOn = (st = store()) => { try { return !st || readSolvKey(KEY, OLD_KEY, st) !== '0'; } catch { return true; } };
export function setFuse(on, st = store()) {
  try { if (st) st.setItem(KEY, on ? '1' : '0'); } catch (e) { bestEffort('storage blocked: the default (on) stays')(e); }
  if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(EVT));
}
export function useFuse() {
  const [on, set] = useState(() => fuseOn());
  useEffect(() => { const f = () => set(fuseOn()); window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); }, []);
  return on;
}
