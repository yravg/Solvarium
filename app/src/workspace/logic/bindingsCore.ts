// Script bindings, the light half (board S-03): the model, role rules, key combos, event matching and the dispatcher with its re-entrancy guard. No engine import, so the
// shell (menu bar, key handler, window open / close) can use it without loading the script engine. The checks and the proposal run are in scriptBindings.js.
import { ROLES } from '../registry.js';

export const TRIGGERS: string[] = ['calc_after', 'calc_before', 'baseline_before', 'baseline_after', 'win_open', 'win_close', 'menu', 'key'];
export type BindingTrigger = 'calc_after' | 'calc_before' | 'baseline_before' | 'baseline_after' | 'win_open' | 'win_close' | 'menu' | 'key';

export const MODES: string[] = ['proposal', 'ask', 'silent'];
export type BindingMode = 'proposal' | 'ask' | 'silent';

/** the menu groups a bound item can be added to (ids of menuBar.js) */
export const MENU_GROUPS: string[] = ['project', 'action', 'risk', 'reports', 'compare'];

export interface ScriptBinding {
  id: string;
  name?: string;
  trigger: BindingTrigger | string;
  where: string;
  arg: string;
  script: string;
  mode: BindingMode | string;
  enabled: boolean;
}

export interface BindingEvent {
  trigger: BindingTrigger | string;
  project?: string;
  window?: string;
  menu?: string;
  label?: string;
  key?: string;
}

export interface BindingGuard {
  busy: boolean;
}

export interface KeyEventLike {
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
  key: string;
}

const ADMIN_TRIGGERS: readonly string[] = ['menu', 'key'];
export const rank = (r: string): number => (ROLES as string[]).indexOf(r);
export const canEdit = (role: string): boolean => rank(role) >= rank('planner');
export const canBindTo = (trigger: string, role: string): boolean => (ADMIN_TRIGGERS.includes(trigger) ? rank(role) >= rank('admin') : canEdit(role));
/** triggers that name a window ('window:F37' in `where`) / a project ('project:<name>') / neither */
export const whereKind = (trigger: string): 'window' | 'menu' | 'project' =>
  (trigger === 'win_open' || trigger === 'win_close' ? 'window' : trigger === 'menu' ? 'menu' : trigger === 'key' ? 'window' : 'project');

let seq = 0;
export const newBinding = (patch: Partial<ScriptBinding> = {}): ScriptBinding => ({
  id: 'bnd-' + (Date.now().toString(36)) + (seq++).toString(36),
  name: '',
  trigger: 'calc_after',
  where: '',
  arg: '',
  script: '',
  mode: 'proposal',
  enabled: true,
  ...patch,
});

export const COMBO = /^(?:(?:Ctrl|Alt|Shift|Meta)\+)*(?:[A-Z0-9]|F\d{1,2})$/;
const ORDER = ['Ctrl', 'Alt', 'Shift', 'Meta'] as const;
/** 'ctrl + shift + r' -> 'Ctrl+Shift+R' (modifier order fixed) */
export function normCombo(s: unknown): string {
  const parts = String(s || '').split('+').map(x => x.trim()).filter(Boolean);
  const key = parts.filter(p => !ORDER.some(m => m.toLowerCase() === p.toLowerCase())).pop() || '';
  const mods = ORDER.filter(m => parts.some(p => p.toLowerCase() === m.toLowerCase()));
  return [...mods, key.length === 1 || /^f\d{1,2}$/i.test(key) ? key.toUpperCase() : key].join('+');
}
/** the combo of a keydown event, in the same form */
export const comboOf = (e: KeyEventLike): string => normCombo([e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta', e.key].filter(Boolean).join('+'));
// a key trigger needs Ctrl or Alt so that a bound key never steals typing
export const comboOk = (s: unknown): boolean => COMBO.test(normCombo(s)) && /^(?:.*\+)?(?:Ctrl|Alt)\+/.test(normCombo(s));

/** the state of a row in the list: 'on' | 'off' | 'missing' (the script is gone from the library) */
export const rowState = (b: ScriptBinding, scripts: Array<{ id: string }>): 'on' | 'off' | 'missing' =>
  (!scripts.some(s => s.id === b.script) ? 'missing' : b.enabled ? 'on' : 'off');

/** the enabled bindings an event fires, in list order. ev = { trigger, project?, window?, menu?, key? } */
export function matching(bindings: ScriptBinding[], ev: BindingEvent): ScriptBinding[] {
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
export const createGuard = (): BindingGuard => ({ busy: false });
/** fire one event: runs each matching binding through `run(binding)` (sync) while the guard is held; an event raised during a run is dropped */
export function fire(
  ev: BindingEvent,
  { bindings, guard, run }: { bindings: ScriptBinding[]; guard: BindingGuard; run: (b: ScriptBinding) => Record<string, unknown> | void },
): Array<Record<string, unknown>> {
  if (guard.busy) return [{ status: 'busy', trigger: ev.trigger }];
  const out: Array<Record<string, unknown>> = [];
  guard.busy = true;
  try {
    for (const b of matching(bindings, ev)) {
      try {
        out.push({ id: b.id, status: 'ran', ...(run(b) || {}) });
      } catch (e: unknown) {
        const msg = e && typeof e === 'object' && 'message' in e ? (e as { message?: unknown }).message : e;
        out.push({ id: b.id, status: 'error', message: String(msg || e) });
      }
    }
  } finally { guard.busy = false; }
  return out;
}


/** the bindings stored on a project */
export const bindingsOf = (project: unknown): ScriptBinding[] => {
  const p = project as { ext?: { F71?: { bindings?: ScriptBinding[] } } } | null | undefined;
  return (p && p.ext && p.ext.F71 && p.ext.F71.bindings) || [];
};
