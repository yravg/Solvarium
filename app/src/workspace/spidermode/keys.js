// Spider Mode keys (PRD SM-005, decision S6). Spider's keys live in Spider Mode only; Solvarium mode is unchanged.
//   - Most Spider keys are already Solvarium's (logic/commands.js SPIDER_ROWS, the Spider 17.6 sheet): nothing to do for them.
//   - Clashes: where Spider and Solvarium give a key to different commands, Spider wins in Spider Mode (SPIDER_KEYS) and the Solvarium
//     command keeps its key on the "Solvarium" menu (SHADOWED). Alt+X = Close project; Shift+Alt+1..9 = level N of the selected phase
//     (the keys the Spider hotkey scheme already adds, logic/keys.js SPIDER_SCHEME_KEYS).
//   - Browser-reserved Spider keys keep Solvarium's alternate (RESERVED, from SPIDER_ROWS `alt`); the menus show the alternate (altHint).
// The menu bar's one listener runs spiderKey; the Solvarium dispatcher (quick/QuickCore.jsx) asks spiderOwnsEvent so it does not run it too.
import { canon, fromEvent, isTypingTarget, SPIDER_SCHEME_KEYS } from '../logic/keys.js';
import { currentMode } from '../logic/modes.js';

export const SPIDER_KEYS = Object.freeze({
  'Alt+I': 'filter-invert', // Spider row 47 (Filter > Invert); Solvarium: Context inspector
  'F2': 'edit-cell', // row 51 (edit the cell); Solvarium: Project Window
  'Alt+R': 'formulas', // row 37 (Formulas); Solvarium: User fields and formulas (F49)
  'Ctrl+D': 'duplicate', // row 18 (Duplicate); Solvarium: Fill on a Gantt bar or cell
  'Alt+F': 'filter', // row 39: the same key in both modes; Spider Mode asks "Cancel previous filter?" first when a filter is in force (SM-007)
  ...Object.fromEntries(Object.entries(SPIDER_SCHEME_KEYS).flatMap(([cmd, keys]) => keys.map(k => [canon(k), cmd]))),
});

// Spider key -> the alternate Solvarium already gives its command (a page cannot take these keys). Ctrl+Shift+I (the browser's developer
// tools) has no Spider command on this machine's evidence: no alternate.
export const RESERVED = Object.freeze({ 'F5': 'Alt+Shift+Enter', 'Ctrl+W': 'Alt+W', 'Ctrl+Shift+W': 'Alt+Shift+W', 'Ctrl+N': 'Shift+F3', 'Ctrl+F5': 'Shift+F5', 'Ctrl+Shift+I': null });
export const altHint = (hint) => (hint && Object.prototype.hasOwnProperty.call(RESERVED, hint) ? RESERVED[hint] || '' : hint);

// The Solvarium commands a Spider key shadows, with the key they keep in Solvarium mode (shown on the "Solvarium" menu).
export const SHADOWED = [
  { key: 'sp-solv-insp', label: 'ws.spmode.m_insp', hint: 'Alt+I', act: { do: 'panel', sec: 'insp' } },
  { key: 'sp-solv-pw', label: 'ws.spmode.m_pw', hint: 'F2', act: { do: 'open', id: 'U01' } },
  { key: 'sp-solv-f49', label: 'ws.spmode.m_f49', hint: 'Alt+R', act: { do: 'open', id: 'F49' } },
  { key: 'sp-solv-fill', label: 'ws.spmode.m_fill', hint: 'Ctrl+D', act: { do: 'fill-down' } },
];

// The command a key runs in Spider Mode, or null. Never while a text field has the focus: these commands act on rows (F2 in a field stays the field's).
export function spiderKey(e) {
  if (!e || currentMode() !== 'spider' || isTypingTarget(e.target)) return null;
  const combo = canon(fromEvent(e));
  return (combo && SPIDER_KEYS[combo]) || null;
}
export const spiderOwnsEvent = (e) => !!spiderKey(e);

// A Gantt filter is in force (the focus filter { ids, label } of showInGantt, an open-activity filter or a resource filter), and the patch that cancels it.
const focusOn = (f) => !!f && typeof f === 'object' && Array.isArray(f.ids) && f.ids.length > 0;
export const filterOn = (g) => !!g && (focusOn(g.focus) || (!!g.openFilter && g.openFilter !== 'none') || !!g.filterRes);
export const NO_FILTER = Object.freeze({ focus: null, openFilter: 'none', filterRes: '', invertFilter: false });
// Spider's Yes / No prompts (SM-007): prompt id -> its text key. "Cancel previous filter?" is Spider's own text.
export const ASK = Object.freeze({ filter: 'ws.spmode.p_filter' });
