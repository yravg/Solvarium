export const WS_DECK_STORAGE_KEY = 'airl.wsDeckCollapsed';

export const WS_DECK_PARTS: readonly string[] = [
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

export interface DeckStorageLike {
  getItem?: (key: string) => string | null;
  setItem?: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

export interface ToggleA11yProps {
  ariaExpanded: boolean;
  labelKey: string;
  titleKey: string;
}

export function readWsDeckCollapsed(storage?: DeckStorageLike | null): boolean {
  if (!storage || typeof storage.getItem !== 'function') return false;
  try {
    return storage.getItem(WS_DECK_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeWsDeckCollapsed(storage: DeckStorageLike | null | undefined, collapsed: unknown): void {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    if (collapsed) storage.setItem(WS_DECK_STORAGE_KEY, '1');
    else if (typeof storage.removeItem === 'function') storage.removeItem(WS_DECK_STORAGE_KEY);
    else storage.setItem(WS_DECK_STORAGE_KEY, '0');
  } catch {
    return;
  }
}

export function wsDeckToggleProps(collapsed: unknown): ToggleA11yProps {
  const isCol = !!collapsed;
  return {
    ariaExpanded: !isCol,
    labelKey: isCol ? 'ws.deck.expand' : 'ws.deck.collapse',
    titleKey: isCol ? 'ws.deck.expand_tip' : 'ws.deck.collapse_tip',
  };
}

export function deckApplies(width: number | string): boolean {
  return Number(width) >= 600;
}

export function modelChipNarrow(width: number | string): boolean {
  const w = Number(width);
  return w >= 600 && w < 1360;
}

export const HDR_RIGHT_STORAGE_KEY = 'airl.hdrRightCollapsed';

export function readHdrRightCollapsed(storage?: DeckStorageLike | null): boolean {
  if (!storage || typeof storage.getItem !== 'function') return false;
  try {
    return storage.getItem(HDR_RIGHT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeHdrRightCollapsed(storage: DeckStorageLike | null | undefined, collapsed: unknown): void {
  if (!storage || typeof storage.setItem !== 'function') return;
  try {
    if (collapsed) storage.setItem(HDR_RIGHT_STORAGE_KEY, '1');
    else if (typeof storage.removeItem === 'function') storage.removeItem(HDR_RIGHT_STORAGE_KEY);
    else storage.setItem(HDR_RIGHT_STORAGE_KEY, '0');
  } catch {
    return;
  }
}

export function hdrRightToggleProps(collapsed: unknown): ToggleA11yProps {
  const isCol = !!collapsed;
  return {
    ariaExpanded: !isCol,
    labelKey: isCol ? 'ws.deck.hdr_expand' : 'ws.deck.hdr_collapse',
    titleKey: isCol ? 'ws.deck.hdr_expand_tip' : 'ws.deck.hdr_collapse_tip',
  };
}
