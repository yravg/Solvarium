import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  WS_DECK_STORAGE_KEY,
  WS_DECK_PARTS,
  readWsDeckCollapsed,
  writeWsDeckCollapsed,
  wsDeckToggleProps,
  deckApplies,
  modelChipNarrow,
} from '../src/workspace/logic/wsDeck.js';
import deck from '../src/i18n/ws/deck.json' with { type: 'json' };

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('ws-deck persistence reads default false and round-trips collapsed state', () => {
  const s = memStorage();
  assert.equal(readWsDeckCollapsed(s), false);
  writeWsDeckCollapsed(s, true);
  assert.equal(s.getItem(WS_DECK_STORAGE_KEY), '1');
  assert.equal(readWsDeckCollapsed(s), true);
  writeWsDeckCollapsed(s, false);
  assert.equal(s.getItem(WS_DECK_STORAGE_KEY), null);
  assert.equal(readWsDeckCollapsed(s), false);
});

test('ws-deck tolerates missing or throwing storage', () => {
  assert.equal(readWsDeckCollapsed(null), false);
  const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(readWsDeckCollapsed(bad), false);
  assert.doesNotThrow(() => writeWsDeckCollapsed(bad, true));
});

test('wsDeckToggleProps reflects expanded and collapsed state', () => {
  const exp = wsDeckToggleProps(false);
  assert.equal(exp.ariaExpanded, true);
  assert.match(deck.en[exp.labelKey], /Collapse/i);
  assert.equal(typeof deck.id[exp.labelKey], 'string');
  assert.notEqual(deck.en[exp.labelKey], deck.id[exp.labelKey]);

  const col = wsDeckToggleProps(true);
  assert.equal(col.ariaExpanded, false);
  assert.match(deck.en[col.labelKey], /Expand/i);
  assert.match(deck.en[col.titleKey], /layout/i);
  assert.equal(typeof deck.id[col.titleKey], 'string');
});

test('deck applies on desktop widths only and the model chip compacts when the header is narrow', () => {
  assert.equal(deckApplies(599), false);
  assert.equal(deckApplies(600), true);
  assert.equal(deckApplies(1440), true);
  assert.equal(modelChipNarrow(390), false);
  assert.equal(modelChipNarrow(599), false);
  assert.equal(modelChipNarrow(1024), true);
  assert.equal(modelChipNarrow(1280), true);
  assert.equal(modelChipNarrow(1359), true);
  assert.equal(modelChipNarrow(1360), false);
  assert.equal(modelChipNarrow(1440), false);
});

test('WS_DECK_PARTS names the group-row controls the collapse hides, not the groups or New', () => {
  assert.ok(WS_DECK_PARTS.includes('hdr-layouts'));
  assert.ok(WS_DECK_PARTS.includes('ws-fav-star-tab'));
  assert.ok(WS_DECK_PARTS.includes('rb-menus-btn'));
  assert.equal(WS_DECK_PARTS.includes('hdr-new'), false);
  assert.equal(WS_DECK_PARTS.includes('hdr-engine'), false);
  assert.equal(WS_DECK_PARTS.includes('hdr-group-home'), false);
  for (const k of Object.keys(deck.en)) assert.equal(typeof deck.id[k], 'string', k);
});
