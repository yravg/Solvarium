export const WS_DECK_STORAGE_KEY = 'airl.wsDeckCollapsed';

export const WS_DECK_PARTS = [
  'ws-fav-star-tab',
  'rb-menus-btn',
  'rb-menus-hide',
  'rb-menus-show',
  'rb-collapse',
  'hdr-layouts',
  'nav-mode',
  'rb-style',
  'rb-controls',
  'ws-layout-chip',
  'hdr-layout',
];

export function readWsDeckCollapsed(storage) {
  if (!storage || typeof storage.getItem !== 'function') return false;
  try {
    return storage.getItem(WS_DECK_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeWsDeckCollapsed(storage, collapsed) {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    if (collapsed) storage.setItem(WS_DECK_STORAGE_KEY, '1');
    else if (typeof storage.removeItem === 'function') storage.removeItem(WS_DECK_STORAGE_KEY);
    else storage.setItem(WS_DECK_STORAGE_KEY, '0');
  } catch {
    return;
  }
}

export function wsDeckToggleProps(collapsed) {
  const isCol = !!collapsed;
  return {
    ariaExpanded: !isCol,
    labelKey: isCol ? 'ws.deck.expand' : 'ws.deck.collapse',
    titleKey: isCol ? 'ws.deck.expand_tip' : 'ws.deck.collapse_tip',
  };
}

export function deckApplies(width) {
  return Number(width) >= 600;
}

export function modelChipNarrow(width) {
  const w = Number(width);
  return w >= 600 && w < 1360;
}
