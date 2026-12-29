import { bestEffort } from '../../util/safe.ts';
export function initialSide(saved?: any, phone = false) { // Contract: docs/architecture/home-opendesign-cores.md#homesidejs
  if (phone && saved !== '1') return { hidden: true, auto: true, dismissed: false, phone: true }; // phone (< 600 px): an automatic hide, the saved desktop choice is kept
  return { hidden: saved === '1', auto: false, dismissed: false };
}

export function sideOnChat(state?: any, inUse?: any) {
  const st = state || initialSide();
  if (st.phone && st.hidden && st.auto) return st; // the phone hide is undone only by Show
  if (inUse) {
    if (st.hidden || st.dismissed) return st;
    return { hidden: true, auto: true, dismissed: false };
  }
  if (st.auto) return { hidden: false, auto: false, dismissed: false };
  if (st.dismissed) return { hidden: st.hidden, auto: st.auto, dismissed: false };
  return st;
}

export function sideOnHide() {
  return { hidden: true, auto: false, dismissed: false };
}

export function sideOnShow(state?: any, inUse?: any) {
  return { hidden: false, auto: false, dismissed: !!inUse };
}

export const HISTORY_DEFAULT_KEY = 'solvarium.home.history.default.v1:';

export function readHistoryDefault(storage?: any, user = 'local') {
  try {
    const v = storage && storage.getItem(HISTORY_DEFAULT_KEY + user);
    if (v === '0') return false;
    if (v === '1') return true;
  } catch (e: any) { bestEffort('history pane default: storage blocked')(e); }
  return true;
}

export function writeHistoryDefault(storage?: any, user = 'local', open = true) {
  const next = !!open;
  try { if (storage) storage.setItem(HISTORY_DEFAULT_KEY + user, next ? '1' : '0'); } catch (e: any) { bestEffort('history pane default: storage blocked')(e); }
  return next;
}

export function historyVisible({ open, width, paneOpen, simple }: any = {}) {
  if (simple) return false;
  if (!open) return false;
  if (Number(width) < 1100) return false;
  if (paneOpen && Number(width) < 1440) return false;
  return true;
}

export const DENSITY_KEY = 'solvarium.home.density.v1:';

export function readHomeDensity(storage?: any, user = 'local') {
  try {
    const v = storage && storage.getItem(DENSITY_KEY + user);
    if (v === 'desk') return 'desk';
  } catch (e: any) { bestEffort('home density: storage blocked')(e); }
  return 'simple';
}

export function writeHomeDensity(storage?: any, user = 'local', density?: any) {
  const next = density === 'desk' ? 'desk' : 'simple';
  try { if (storage) storage.setItem(DENSITY_KEY + user, next); } catch (e: any) { bestEffort('home density: storage blocked')(e); }
  return next;
}

export function panesForDensity(density?: any) {
  return density === 'desk'
    ? { side: true, history: true, autoWork: true }
    : { side: false, history: false, autoWork: false };
}
