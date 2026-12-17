// P6 keys (PM-020): File, Edit, Help, and (M5) View / Tools: F9 Schedule, Shift+F9 Level Resources, Alt+F1 Enable Hints, Shift+F12 Disable Auto-Reorganize. The menu bar's one listener calls runP6Key;
// the Solvarium dispatcher only asks p6OwnsEvent so it does not also run the key.
import { fromEvent, isTypingTarget, worksWhileTyping } from '../logic/keys.js';
import { currentMode } from '../logic/modes.js';
import { ACTIONS } from './actions.js';

const ACCEL = new Set(['F', 'E', 'V', 'P', 'N', 'T', 'I', 'A', 'H']);
// F5 (Refresh Data) is not here: the row has no Solvarium action and the browser keeps F5.
// F7 (Spell Check) is here with no action, so the key is swallowed and Find does not run.
const P6_KEYS = {
  'Ctrl+N': 'mnuFileNew',
  'Ctrl+O': 'mnuFileOpen',
  'Ctrl+W': 'dxBarItemCloseAll',
  'Ctrl+P': 'mnuFilePrint',
  'F10': 'mnuCommitChanges',
  'Ctrl+Z': 'dxBarButtonUndo',
  'Ctrl+E': 'dxBarButton3',
  'Ctrl+A': 'dxBarButtonSelectAll',
  'Ctrl+F': 'dxBarButtonFind',
  'F3': 'dxBarButtonFindNext',
  'Ctrl+R': 'dxBarButtonFindReplace',
  'F7': 'dxBarButtonSpellCheck',
  'F8': 'mnuAiChat',
  'Ctrl+F1': 'mnuHelpContents',
  'Ctrl+Alt+F1': 'mnuHelpContentsOnLine',
  'F9': 'mnuToolsScheduling',
  'Shift+F9': 'mnuToolsResourceLeveling',
  // Alt+F1 and Shift+F12 rows have no Solvarium action (grey): P6 owns the key in P6 Mode, as F7, so nothing else runs on it
  'Alt+F1': 'dxBarButtonHintHelp',
  'Shift+F12': 'mnuReorganizeNow',
};

function menuAccel(e) {
  return !!(e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && ACCEL.has(String(e.key || '').toUpperCase()));
}

function p6KeyTarget(e) {
  if (currentMode() !== 'p6' || !e) return null;
  const combo = fromEvent(e);
  const id = P6_KEYS[combo];
  if (!id) return null;
  if (isTypingTarget(e.target) && !worksWhileTyping(combo)) return null;
  return id;
}

export function p6OwnsEvent(e) {
  if (currentMode() !== 'p6' || !e) return false;
  return menuAccel(e) || !!p6KeyTarget(e);
}

// shortcut: crawl enable letters stay a snapshot, so a key runs even when the menu row is grey; upgrade when letters follow the live undo stack
export function runP6Key(e, app) {
  const id = p6KeyTarget(e);
  if (!id) return false;
  const act = ACTIONS[id];
  if (act) act(app);
  return true;
}
