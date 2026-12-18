// One-shot layout so an existing browser opens the four-panel frame (labelled ribbon, navigator, activity details, properties + agent).
// A later close or ribbon choice sticks, because the flag is written once.
import { normalizeRibbon } from './ribbonPref.js';
import { readSolvKey } from '../../util/storageMigrate.js';
const FRAME = 'airl.ws.frame';
const RIBBON = 'solv.ribbon';
const OLD_RIBBON = 'schedmate.ribbon';
const PANELS = 'airl.ws.panels.v1:local';

function read(storage, key) {
  try {
    const v = JSON.parse(storage.getItem(key) || 'null');
    return v && typeof v === 'object' ? v : {};
  } catch (e) { return {}; }
}

export function migrateV3Frame(storage) {
  if (!storage || storage.getItem(FRAME) === '5') return false;
  const ribbon = (() => { try { const v = JSON.parse(readSolvKey(RIBBON, OLD_RIBBON, storage) || 'null'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } })();
  storage.setItem(RIBBON, JSON.stringify(normalizeRibbon({ ...ribbon, icons: false, collapsed: false })));
  const cur = read(storage, PANELS);
  const nav = cur.nav && typeof cur.nav === 'object' ? cur.nav : {};
  const insp = cur.insp && typeof cur.insp === 'object' ? cur.insp : {};
  const panes = Array.isArray(insp.panes) ? insp.panes.filter(x => typeof x === 'string') : [];
  const bottom = cur.bottom && typeof cur.bottom === 'object' ? cur.bottom : {};
  storage.setItem(PANELS, JSON.stringify({
    ...cur,
    nav: { ...nav, open: !!nav.open, folded: false, pinned: !!nav.pinned },
    insp: { ...insp, open: !!insp.open, folded: false, pinned: !!insp.pinned, fold: [], panes: panes.includes('agent') ? (panes.length ? panes : ['props', 'agent']) : [...(panes.length ? panes : ['props']), 'agent'] },
    bottom: { ...bottom, open: true, ...(bottom.tab ? {} : { tab: 'pred', panel: 'p6' }) },
  }));
  storage.setItem(FRAME, '5');
  return true;
}
