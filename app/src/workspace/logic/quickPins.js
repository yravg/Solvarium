// Header Quick strip logic (pure): which ribbon commands can be pinned, the defaults, the list edits.
// A pin is the `key` of a ribbon item (ribbonModel); the item itself is looked up in the catalog every time, so a command that no longer exists is skipped.
import { GROUPS, BAR_GROUPS, GO_KEYS } from './headerNav.js';
import { ribbonModel } from './ribbon.js';
import { MAX_PINS } from './ribbonPref.js';

// Shown until the user pins or unpins something. Keys that do not resolve (no such command in this build) are skipped when drawing.
// The mock's six: Add activity, Link selected, Critical path only, Go to data date, Run Monte Carlo (Risk analysis), Export report (SolvaReport).
export const DEFAULT_PINS = ['cmd:insert-row', 'cmd:link-selected', 'cmd:critical-path', 'cmd:data-date', 'f:F66', 'f:F47'];

// Mock glyph, tooltip (i18n key) and shortcut of those six; any other pin keeps its ribbon icon and label.
// The shortcut on a pin runs the pin (QuickPins.jsx); Alt+C and Alt+T are the mock's, so they win over the Clear-filters and Table keys.
export const PIN_LOOK = { 'cmd:insert-row': ['plus', 'pin_add'], 'cmd:link-selected': ['link', 'pin_link'], 'cmd:critical-path': ['flag', 'pin_crit', 'Alt+C'], 'cmd:data-date': ['cal', 'pin_dd', 'Alt+T'], 'f:F66': ['trend', 'pin_mc', 'Alt+M'], 'f:F47': ['doc', 'pin_exp', 'Ctrl+E'] };
export const PIN_COMBOS = Object.values(PIN_LOOK).map(l => l[2]).filter(Boolean);

// Submenus, Undo / Redo / Save / Dock and the sub-screens of the open screen (they exist only while it is open) cannot be pinned.
const pinnable = (it) => !!it && !it.special && !it.rows && !String(it.key).startsWith('sub:');

// Every pinnable command of every group, in ribbon order: Map key -> { item, gid }. The first group that has the command wins.
export function pinCatalog(ctx, tabs) {
  const out = new Map();
  for (const g of [...GROUPS, ...BAR_GROUPS.filter(b => !GROUPS.includes(b))]) for (const c of ribbonModel(g.id, ctx, tabs)) for (const it of c.items) if (pinnable(it) && !out.has(it.key)) out.set(it.key, { item: it, gid: g.id }); // + the Model command set (model:* pins)
  // Two commands the ribbon has no button for: the built-in Critical path layout and the Gantt's "from data date" view.
  const extra = (key, name, icon, act) => out.set(key, { gid: 'schedule', item: { key, label: ctx.t('ws.v3q.' + name), icon, tip: ctx.t('ws.v3q.' + name), act, testid: 'pin-' + name } });
  extra('cmd:critical-path', 'pin_crit', 'flag', { do: 'cmd', id: 'critical-path' });
  extra('cmd:data-date', 'pin_dd', 'cal', { do: 'gantt-dd' });
  // The Spider toolbar's commands the ribbon has no pinnable button for: the same registry commands as their keys.
  for (const [id, name, icon] of [['undo', 'pin_undo', 'undo'], ['save-version', 'pin_save', 'save'], ['copy', 'pin_copy', 'copy'], ['cut', 'pin_cut', 'cut'], ['paste', 'pin_paste', 'paste'], ['filter-clear', 'pin_clearf', 'clearf']]) extra('cmd:' + id, name, icon, { do: 'cmd', id });
  return out;
}

// The shortcut shown in the tooltip: the calculation key, the feature hotkey, or "G" + letter for a screen.
export function hotkeyOf(it, ctx) {
  if (it.hint) return it.hint;
  if (it.key.startsWith('f:')) { const f = ctx.features.get(it.key.slice(2)); return (f && f.hotkey) || ''; }
  if (it.key.startsWith('tab:') && GO_KEYS[it.key.slice(4)]) return 'G ' + GO_KEYS[it.key.slice(4)];
  return '';
}

export const togglePin = (pins, key, max = MAX_PINS) => (pins.includes(key) ? pins.filter(k => k !== key) : pins.length < max ? [...pins, key] : pins);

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
