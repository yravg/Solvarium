// What is in the hotkey registry besides the commands (commands.js): the keys the shell, the panels, the Gantt and the undo history already handle themselves
// (listed so the sheet and the conflict check see them; the kit does not run them), the F50 language keys, and the `hotkey` of every feature descriptor
// (pressed, it opens the window). `action` is the name matchShellKey / matchPanelKey return, so a test can prove the list and the real handlers agree.
//
//   BUILTIN                              [{ id, label, group, scope, owner, keys, action?, pattern?, remappable?, note? }]
//   defineBuiltinKeys(hotkeys)           register BUILTIN
//   defineFeatureKeys(hotkeys, features) one def per descriptor hotkey; shadowed (a hint, not run) when another owner already has the combo
//   defineLanguageKeys(hotkeys, read?)   the F50 language keys the user assigned (airl.ws.F50.hotkeys), as fixed defs of owner F50
//   defineAllKeys(hotkeys, features)     everything above + defineCommandKeys
import { defineCommandKeys } from './commands.js';
import { normCombo } from './hotkeys.js';

const D = (id, label, keys, o = {}) => ({ id, label: 'ws.hk.' + label, keys, group: 'shell', scope: 'global', owner: 'shell', ...o });
export const BUILTIN = [
  // the shell and window host (WindowHost.jsx matchShellKey)
  D('shell.project-window', 'k_project_window', ['F2', 'Ctrl+Shift+P'], { action: 'project-window' }),
  D('shell.next-view', 'k_next_view', 'F6', { action: 'next-view' }),
  D('shell.prev-view', 'k_prev_view', 'Shift+F6', { action: 'prev-view' }),
  D('shell.maximise', 'k_maximise', 'Alt+Shift+Enter', { action: 'max' }),
  D('shell.snap', 'k_snap', ['Alt+Left', 'Alt+Right', 'Alt+Up', 'Alt+Down'], { action: 'snap', pattern: true, scope: 'frame', note: 'ws.hk.n_frame' }),
  D('shell.focus', 'k_focus', 'Ctrl+Alt+1..9', { action: 'focus', pattern: true }),
  D('shell.esc', 'k_esc', 'Esc', { action: 'esc', pattern: true, remappable: false }),
  // the panels (shell/keys.js matchPanelKey)
  D('panels.rail', 'k_rail', 'Alt+1..9', { action: 'rail', owner: 'panels', pattern: true }),
  D('panels.inspector', 'k_inspector', 'Alt+I', { action: 'inspector', owner: 'panels' }),
  D('panels.bottom', 'k_bottom', 'Ctrl+J', { action: 'bottom', owner: 'panels' }),
  D('panels.bottom-tabs', 'k_bottom_tabs', ['Alt+Shift+R', 'Alt+Shift+P', 'Alt+Shift+L', 'Alt+Shift+S', 'Alt+Shift+E', 'Alt+Shift+C', 'Alt+Shift+N'], { action: 'bottom-tab', owner: 'panels', pattern: true }),
  // the Gantt (GanttTab.jsx, motion.js keyCommand, GanttInteract.jsx)
  D('gantt.collapse', 'k_collapse', ['Ctrl+=', 'Ctrl++', 'Ctrl+-'], { owner: 'gantt', scope: 'gantt', group: 'gantt', pattern: true }),
  D('gantt.expand-next', 'k_expand_next', 'Ctrl+Shift++', { owner: 'gantt', scope: 'gantt', group: 'gantt', pattern: true }),
  D('gantt.invert', 'k_invert', 'Ctrl+*', { owner: 'gantt', scope: 'gantt', group: 'gantt', pattern: true }),
  D('gantt.level', 'k_level', 'Alt+1..9', { owner: 'gantt', scope: 'gantt', group: 'gantt', pattern: true, note: 'ws.hk.n_alt_digit' }),
  D('gantt.level-sel', 'k_level_sel', 'Alt+Shift+1..9', { owner: 'gantt', scope: 'gantt', group: 'gantt', pattern: true }),
  D('gantt.materials', 'k_materials', 'Ctrl+M', { owner: 'gantt', scope: 'gantt', group: 'gantt' }),
  D('gantt.edit-bar', 'k_edit_bar', ['Enter', 'F2'], { owner: 'gantt', scope: 'gantt', group: 'gantt', pattern: true, note: 'ws.hk.n_bar_focus' }),
  // the undo history (state/history.js)
  D('history.undo', 'k_undo', ['Ctrl+Z', 'Alt+BkSp'], { owner: 'history', group: 'edit', pattern: true, scope: 'main' }),
  D('history.redo', 'k_redo', ['Ctrl+Y', 'Ctrl+Shift+Z'], { owner: 'history', group: 'edit', pattern: true, scope: 'main' }),
  // Shift+F10 / the menu key: the context menu of the focused row or control (KitHost)
  { id: 'kit.context-key', label: 'ws.hk.k_context', keys: ['Shift+F10'], group: 'view', scope: 'global', owner: 'hk', typing: false, run: (ctx) => ctx.openContextAtFocus && ctx.openContextAtFocus() },
];

export function defineBuiltinKeys(hk) { const offs = BUILTIN.map(d => hk.define(d)); return () => offs.forEach(f => f()); }

export const featureKeyId = (id) => 'feature:' + id;
/** One def per descriptor hotkey. When another owner (a command, the shell, the panels) already has the combo the descriptor def is only a hint (`shadowedBy`),
 *  so the sheet still shows the key the descriptor declares and why it does not open the window (it opens it again if the owner is remapped away). */
export function defineFeatureKeys(hk, features) {
  const taken = new Map();
  for (const d of hk.list()) if (d.owner !== 'feature' && !d.shadowedBy) for (const k of d.keys) if (!taken.has(k)) taken.set(k, d.id);
  const offs = [];
  for (const f of features || []) {
    const combo = normCombo(f.hotkey);
    if (!combo) continue;
    const own = taken.get(combo);
    offs.push(hk.define({
      id: featureKeyId(f.id), label: f.name, group: 'window', scope: 'global', owner: 'feature', keys: combo, plainLabel: true, featureId: f.id,
      run: (ctx) => ctx.api.open(f.id, f.id === 'F01' && ctx.api.selection()[0] ? { id: ctx.api.selection()[0] } : undefined),
      ...(own ? { shadowedBy: own } : null),
    }));
  }
  return () => offs.forEach(f => f());
}

const F50_KEY = 'airl.ws.F50.hotkeys';
const readF50 = () => { try { return JSON.parse(localStorage.getItem(F50_KEY) || 'null') || {}; } catch { return {}; } };
/** The language keys the user assigned in F50 (a language switches on its key): fixed here, changed in F50. */
export function defineLanguageKeys(hk, read = readF50) {
  const offs = [];
  for (const [code, raw] of Object.entries(read() || {})) {
    const combo = normCombo(raw);
    if (combo) offs.push(hk.define({ id: 'lang.' + code, label: 'ws.hk.k_language', labelVals: { code }, keys: combo, group: 'language', scope: 'global', owner: 'F50', remappable: false }));
  }
  return () => offs.forEach(f => f());
}

/** Everything, in the order that makes the shadowing right (own handlers and commands first, descriptors last). Returns an undo function. */
export function defineAllKeys(hk, features) {
  const offs = [defineBuiltinKeys(hk), defineCommandKeys(hk)];
  offs.push(defineLanguageKeys(hk));
  offs.push(defineFeatureKeys(hk, features));
  return () => offs.forEach(f => f());
}
