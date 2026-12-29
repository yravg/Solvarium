// Whether Analyse > Guided review (rb-guided, the old Fuse group tab) shows on the ribbon (on by default; off only when switched off). The stepper itself shows only while guided is on (app.state.fuseMode, ribbon.js guidedActive).
// One per-browser flag, switched from the header Layout menu; components re-render through the change event.
import { useEffect, useState } from 'react';
import { bestEffort } from '../../util/safe.ts';
import { readSolvKey } from '../../util/storageMigrate.ts';

export interface FuseStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

const KEY = 'solv.fuseStrip', OLD_KEY = 'schedmate.fuseStrip', EVT = 'schedmate:fusestrip';
const store = (): Storage | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };

export const fuseOn = (st: FuseStorageLike | null = store()): boolean => { try { return !st || readSolvKey(KEY, OLD_KEY, st as Storage) !== '0'; } catch { return true; } };
export function setFuse(on: unknown, st: FuseStorageLike | null = store()): void {
  try { if (st) st.setItem(KEY, on ? '1' : '0'); } catch (e) { bestEffort('storage blocked: the default (on) stays')(e); }
  if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(EVT));
}
export function useFuse(): boolean {
  const [on, set] = useState<boolean>(() => fuseOn());
  useEffect(() => { const f = () => set(fuseOn()); window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); }, []);
  return on;
}
