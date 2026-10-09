// Header Quick strip logic (pure): which ribbon commands can be pinned, the defaults, the list edits.
// A pin is the `key` of a ribbon item (ribbonModel); the item itself is looked up in the catalog every time, so a command that no longer exists is skipped.
import { GROUPS, GO_KEYS } from './headerNav.js';
import { ribbonModel } from './ribbon.js';
import { MAX_PINS } from './ribbonPref.js';

// Shown until the user pins or unpins something. Keys that do not resolve (no such command in this build) are skipped when drawing.
export const DEFAULT_PINS = ['calc:level', 'calc:cpm', 'tab:gantt', 'f:F43', 'f:F47'];

// Submenus, Undo / Redo / Save / Dock and the sub-screens of the open screen (they exist only while it is open) cannot be pinned.
const pinnable = (it) => !!it && !it.special && !it.rows && !String(it.key).startsWith('sub:');

// Every pinnable command of every group, in ribbon order: Map key -> { item, gid }. The first group that has the command wins.
export function pinCatalog(ctx, tabs) {
  const out = new Map();
  for (const g of GROUPS) for (const c of ribbonModel(g.id, ctx, tabs)) if (c.id !== 'edit') for (const it of c.items) if (pinnable(it) && !out.has(it.key)) out.set(it.key, { item: it, gid: g.id });
  return out;
}

// The shortcut shown in the tooltip: the calculation key, the feature hotkey, or "G" + letter for a screen.
export function hotkeyOf(it, ctx) {
  if (it.hint) return it.hint;
  if (it.key.startsWith('f:')) { const f = ctx.features.get(it.key.slice(2)); return (f && f.hotkey) || ''; }
  if (it.key.startsWith('tab:') && GO_KEYS[it.key.slice(4)]) return 'G ' + GO_KEYS[it.key.slice(4)];
  return '';
}

export const togglePin = (pins, key) => (pins.includes(key) ? pins.filter(k => k !== key) : pins.length < MAX_PINS ? [...pins, key] : pins);

// Swap `key` with its neighbour in direction `d` (-1 / +1), stepping over pins that are not drawn (`show` false).
export function movePin(pins, key, d, show = () => true) {
  const i = pins.indexOf(key);
  let j = i + d;
  while (i >= 0 && j >= 0 && j < pins.length && !show(pins[j])) j += d;
  if (i < 0 || j < 0 || j >= pins.length) return pins;
  const out = pins.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
