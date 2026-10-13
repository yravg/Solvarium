// Script bindings, the light half (board S-03): the model, role rules, key combos, event matching and the dispatcher with its re-entrancy guard. No engine import, so the
// shell (menu bar, key handler, window open / close) can use it without loading the script engine. The checks and the proposal run are in scriptBindings.js.
import { ROLES } from '../registry.js';

export const TRIGGERS = ['calc_after', 'calc_before', 'baseline_before', 'baseline_after', 'win_open', 'win_close', 'menu', 'key'];
export const MODES = ['proposal', 'ask', 'silent'];
/** the menu groups a bound item can be added to (ids of menuBar.js) */
export const MENU_GROUPS = ['project', 'action', 'risk', 'reports', 'compare'];
const ADMIN_TRIGGERS = ['menu', 'key'];
export const rank = (r) => ROLES.indexOf(r);
export const canEdit = (role) => rank(role) >= rank('planner');
export const canBindTo = (trigger, role) => (ADMIN_TRIGGERS.includes(trigger) ? rank(role) >= rank('admin') : canEdit(role));
/** triggers that name a window ('window:F37' in `where`) / a project ('project:<name>') / neither */
export const whereKind = (trigger) => (trigger === 'win_open' || trigger === 'win_close' ? 'window' : trigger === 'menu' ? 'menu' : trigger === 'key' ? 'window' : 'project');

let seq = 0;
export const newBinding = (patch = {}) => ({ id: 'bnd-' + (Date.now().toString(36)) + (seq++).toString(36), name: '', trigger: 'calc_after', where: '', arg: '', script: '', mode: 'proposal', enabled: true, ...patch });

export const COMBO = /^(?:(?:Ctrl|Alt|Shift|Meta)\+)*(?:[A-Z0-9]|F\d{1,2})$/;
const ORDER = ['Ctrl', 'Alt', 'Shift', 'Meta'];
/** 'ctrl + shift + r' -> 'Ctrl+Shift+R' (modifier order fixed) */
export function normCombo(s) {
  const parts = String(s || '').split('+').map(x => x.trim()).filter(Boolean), key = parts.filter(p => !ORDER.some(m => m.toLowerCase() === p.toLowerCase())).pop() || '';
  const mods = ORDER.filter(m => parts.some(p => p.toLowerCase() === m.toLowerCase()));
  return [...mods, key.length === 1 || /^f\d{1,2}$/i.test(key) ? key.toUpperCase() : key].join('+');
}
/** the combo of a keydown event, in the same form */
export const comboOf = (e) => normCombo([e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta', e.key].filter(Boolean).join('+'));
// a key trigger needs Ctrl or Alt so that a bound key never steals typing
export const comboOk = (s) => COMBO.test(normCombo(s)) && /^(?:.*\+)?(?:Ctrl|Alt)\+/.test(normCombo(s));

/** the state of a row in the list: 'on' | 'off' | 'missing' (the script is gone from the library) */
export const rowState = (b, scripts) => (!scripts.some(s => s.id === b.script) ? 'missing' : b.enabled ? 'on' : 'off');

/** the enabled bindings an event fires, in list order. ev = { trigger, project?, window?, menu?, key? } */
export function matching(bindings, ev) {
  return bindings.filter(b => {
    if (!b.enabled || b.trigger !== ev.trigger) return false;
    if (b.trigger === 'menu') return b.where === ev.menu && String(b.arg).trim() === ev.label;
    if (b.trigger === 'key') return normCombo(b.arg) === normCombo(ev.key) && (!b.where || b.where === 'window:' + ev.window);
    const wk = whereKind(b.trigger);
    if (!b.where) return true;
    return wk === 'window' ? b.where === 'window:' + ev.window : b.where === 'project:' + ev.project;
  });
}

/** the re-entrancy guard: a binding cannot fire while a binding run is going on. Always on. */
export const createGuard = () => ({ busy: false });
/** fire one event: runs each matching binding through `run(binding)` (sync) while the guard is held; an event raised during a run is dropped */
export function fire(ev, { bindings, guard, run }) {
  if (guard.busy) return [{ status: 'busy', trigger: ev.trigger }];
  const out = [];
  guard.busy = true;
  try { for (const b of matching(bindings, ev)) { try { out.push({ id: b.id, status: 'ran', ...run(b) }); } catch (e) { out.push({ id: b.id, status: 'error', message: String((e && e.message) || e) }); } } } finally { guard.busy = false; }
  return out;
}


/** the bindings stored on a project */
export const bindingsOf = (project) => (project && project.ext && project.ext.F71 && project.ext.F71.bindings) || [];
