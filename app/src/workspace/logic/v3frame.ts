// One-shot layout so an existing browser opens the four-panel frame (labelled ribbon, navigator, activity details, properties + agent).
// A later close or ribbon choice sticks, because the flag is written once.
import { normalizeRibbon } from './ribbonPref.js';
import { readSolvKey } from '../../util/storageMigrate.ts';
const FRAME = 'airl.ws.frame';
const RIBBON = 'solv.ribbon';
const OLD_RIBBON = 'schedmate.ribbon';
const PANELS = 'airl.ws.panels.v1:local';

export interface V3FrameStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

function read(storage: V3FrameStorageLike, key: string): Record<string, unknown> {
  try {
    const v = JSON.parse(storage.getItem(key) || 'null');
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch { return {}; }
}

export function migrateV3Frame(storage?: V3FrameStorageLike | null): boolean {
  if (!storage || storage.getItem(FRAME) === '5') return false;
  const ribbon = ((): Record<string, unknown> => { try { const v = JSON.parse(readSolvKey(RIBBON, OLD_RIBBON, storage as Storage) || 'null'); return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}; } catch { return {}; } })();
  storage.setItem(RIBBON, JSON.stringify(normalizeRibbon({ ...ribbon, icons: false, collapsed: false })));
  const cur = read(storage, PANELS);
  const nav = (cur.nav && typeof cur.nav === 'object' ? cur.nav : {}) as Record<string, unknown>;
  const insp = (cur.insp && typeof cur.insp === 'object' ? cur.insp : {}) as Record<string, unknown>;
  const panes = Array.isArray(insp.panes) ? insp.panes.filter((x): x is string => typeof x === 'string') : [];
  const bottom = (cur.bottom && typeof cur.bottom === 'object' ? cur.bottom : {}) as Record<string, unknown>;
  storage.setItem(PANELS, JSON.stringify({
    ...cur,
    nav: { ...nav, open: !!nav.open, folded: false, pinned: !!nav.pinned },
    insp: { ...insp, open: !!insp.open, folded: false, pinned: !!insp.pinned, fold: [], panes: panes.includes('agent') ? (panes.length ? panes : ['props', 'agent']) : [...(panes.length ? panes : ['props']), 'agent'] },
    bottom: { ...bottom, open: true, ...(bottom.tab ? {} : { tab: 'pred', panel: 'p6' }) },
  }));
  storage.setItem(FRAME, '5');
  return true;
}
