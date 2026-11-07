// One-shot layout so an existing browser opens the four-panel frame (labelled ribbon, navigator, activity details, properties + agent).
// A later close or ribbon choice sticks, because the flag is written once.
const FRAME = 'airl.ws.frame';
const RIBBON = 'schedmate.ribbon';
const PANELS = 'airl.ws.panels.v1:local';

function read(storage, key) {
  try {
    const v = JSON.parse(storage.getItem(key) || 'null');
    return v && typeof v === 'object' ? v : {};
  } catch (e) { return {}; }
}

const SMALL_WINDOW = 1280; // below this a first run keeps the side panels closed, or a sub-screen is left about 445 px; a stored layout wins

export function migrateV3Frame(storage, width = Infinity) {
  if (!storage || storage.getItem(FRAME) === '5') return false;
  const side = width >= SMALL_WINDOW || !!storage.getItem(PANELS);
  const ribbon = read(storage, RIBBON);
  storage.setItem(RIBBON, JSON.stringify({ ...ribbon, icons: false, collapsed: false }));
  const cur = read(storage, PANELS);
  const insp = cur.insp && typeof cur.insp === 'object' ? cur.insp : {};
  const panes = Array.isArray(insp.panes) ? insp.panes.filter(x => typeof x === 'string') : [];
  const bottom = cur.bottom && typeof cur.bottom === 'object' ? cur.bottom : {};
  storage.setItem(PANELS, JSON.stringify({
    ...cur,
    nav: { ...(cur.nav && typeof cur.nav === 'object' ? cur.nav : {}), open: side, folded: false },
    insp: { ...insp, open: side, folded: false, fold: [], panes: panes.includes('agent') ? (panes.length ? panes : ['props', 'agent']) : [...(panes.length ? panes : ['props']), 'agent'] },
    bottom: { ...bottom, open: true, ...(bottom.tab ? {} : { tab: 'pred', panel: 'p6' }) },
  }));
  storage.setItem(FRAME, '5');
  return true;
}
