// The four working layouts from the mock's control bar (Today, Planner, Reviewer, Presenting) and the user's own templates
// (what is open now, saved under a name). A layout only patches the shell panels, the ribbon and the screen. It does not touch the schedule.
// Pure: no React; the storage is passed in. Custom templates live per browser in localStorage 'airl.ws.layouts.v1'.
import { sanitize } from './panels.js';
import { bestEffort } from '../../util/safe.ts';
import { p6Shell, p6LayoutPatch } from '../p6bp/layouts.js';

export interface BuiltinLayoutPreset {
  id: string;
  collapsed: boolean;
  nav: boolean;
  bottom: boolean;
  panes: string[];
  tab: string;
  [k: string]: any;
}

export interface CustomLayoutSnapshot {
  tab: string;
  ribbon: { collapsed: boolean; icons: boolean };
  nav: { open: boolean; folded: boolean; tab: string; w: number };
  bottom: { open: boolean; tab: string; h: number; max: boolean };
  insp: { open: boolean; folded: boolean; tab: string; panes: string[]; fold: string[]; pw: number };
}

export interface CustomLayoutTemplate extends CustomLayoutSnapshot {
  id: string;
  name: string;
}

export const KEY = 'airl.ws.layouts.v1', MAX_CUSTOM = 12, MAX_NAME = 40;

// Same as the mock's PRESETS: Today shows the labelled ribbon open; the others fold it and leave the toolbar style as it is.
export const LAYOUTS: BuiltinLayoutPreset[] = [
  { id: 'today', collapsed: false, nav: true, bottom: true, panes: ['props', 'agent'], tab: 'gantt' },
  { id: 'planner', collapsed: true, nav: true, bottom: true, panes: ['props', 'agent'], tab: 'gantt' },
  { id: 'reviewer', collapsed: true, nav: false, bottom: false, panes: ['props', 'why', 'notes'], tab: 'gantt' },
  { id: 'presenting', collapsed: true, nav: false, bottom: false, panes: [], tab: 'gantt' },
  ...p6Shell(),
];

/** The patch for a built-in id, or for a custom template id found in `custom`; null when unknown. */
export function layoutPatch(id: string, custom: CustomLayoutTemplate[] = []): Record<string, any> | null {
  const c = custom.find(x => x.id === id);
  if (c) return { id: c.id, tab: c.tab, ribbon: { ...c.ribbon }, nav: { ...c.nav }, bottom: { ...c.bottom }, insp: { open: c.insp.open, folded: c.insp.folded, panes: c.insp.panes, fold: c.insp.fold, pw: c.insp.pw, tab: c.insp.tab } };
  const p6 = p6LayoutPatch(id);
  if (p6) return p6;
  const p = LAYOUTS.find(x => x.id === id);
  if (!p) return null;
  return {
    id: p.id,
    tab: p.tab,
    ribbon: p.collapsed ? { collapsed: true } : { collapsed: false, icons: false },
    nav: { open: p.nav, folded: false },
    bottom: p.bottom ? { open: true, tab: 'pred', max: false } : { open: false },
    insp: p.panes.length ? { open: true, folded: false, fold: [], panes: p.panes } : { open: false },
    parts: { nav: p.nav, bottom: p.bottom, ribbon: !p.collapsed, panes: p.panes },
  };
}

// ---------- custom templates ----------
// One template = { id, name, tab, ribbon, nav, bottom, insp }; every field is validated like the panel store (storage is a trust boundary).
function clean(t: any): CustomLayoutSnapshot {
  const s: any = sanitize({ nav: t.nav, insp: t.insp, bottom: t.bottom }), r = t.ribbon && typeof t.ribbon === 'object' ? t.ribbon : {};
  const { open, folded, tab, panes, fold, pw } = s.insp;
  return {
    tab: typeof t.tab === 'string' && t.tab ? t.tab.slice(0, 32) : 'gantt',
    ribbon: { collapsed: !!r.collapsed, icons: !!r.icons },
    nav: { open: s.nav.open, folded: s.nav.folded, tab: s.nav.tab, w: s.nav.w },
    bottom: { open: s.bottom.open, tab: s.bottom.tab, h: s.bottom.h, max: s.bottom.max },
    insp: { open, folded, tab, panes, fold, pw },
  };
}
/** What is open now: `panels` = getPanels().all(), `ribbon` = readRibbon(), `tab` = the screen. */
export const snapshot = ({ panels, ribbon, tab }: { panels: any; ribbon: any; tab: string }): CustomLayoutSnapshot => clean({ tab, ribbon, nav: panels.nav, bottom: panels.bottom, insp: panels.insp });

/** '' when `name` is usable, else 'empty' | 'long' | 'dup'. `taken` = the names it must not equal (built-ins and other templates), any case. */
export function nameError(name: unknown, taken: string[]): '' | 'empty' | 'long' | 'dup' {
  const n = String(name || '').trim();
  if (!n) return 'empty';
  if (n.length > MAX_NAME) return 'long';
  return taken.some(x => String(x).trim().toLowerCase() === n.toLowerCase()) ? 'dup' : '';
}

/** { list, id, error }: the list with `snap` added under `name`; the same list and an error code when refused. */
export function saveCustom(list: CustomLayoutTemplate[], name: unknown, snap: any, builtinNames: string[] = []): { list: CustomLayoutTemplate[]; id: string; error: string } {
  const error = nameError(name, [...builtinNames, ...list.map(t => t.name)]) || (list.length >= MAX_CUSTOM ? 'full' : '');
  if (error) return { list, id: '', error };
  const id = 'c' + (list.reduce((m, t) => Math.max(m, +String(t.id).slice(1) || 0), 0) + 1);
  return { list: [...list, { id, name: String(name).trim(), ...clean(snap) }], id, error: '' };
}
/** { list, error }: one template renamed (its id stays); its own name in another case is not a duplicate. */
export function renameCustom(list: CustomLayoutTemplate[], id: string, name: unknown, builtinNames: string[] = []): { list: CustomLayoutTemplate[]; error: string } {
  const error = nameError(name, [...builtinNames, ...list.filter(t => t.id !== id).map(t => t.name)]);
  return error ? { list, error } : { list: list.map(t => (t.id === id ? { ...t, name: String(name).trim() } : t)), error: '' };
}
export const deleteCustom = (list: CustomLayoutTemplate[], id: string): CustomLayoutTemplate[] => (list.some(t => t.id === id) ? list.filter(t => t.id !== id) : list);

/** Stored text to a clean list; anything malformed gives []. */
export function parseCustom(raw: string | null): CustomLayoutTemplate[] {
  let a: unknown; try { a = JSON.parse(raw || ''); } catch { return []; }
  if (!Array.isArray(a)) return [];
  const seen = new Set<string>(), out: CustomLayoutTemplate[] = [];
  for (const t of a) {
    if (!t || typeof t !== 'object' || typeof t.id !== 'string' || !t.id || seen.has(t.id) || typeof t.name !== 'string' || !t.name.trim()) continue;
    seen.add(t.id); out.push({ id: t.id, name: t.name.trim().slice(0, MAX_NAME), ...clean(t) });
    if (out.length >= MAX_CUSTOM) break;
  }
  return out;
}
export function readCustom(st?: Pick<Storage, 'getItem'> | null): CustomLayoutTemplate[] { try { return st ? parseCustom(st.getItem(KEY)) : []; } catch { return []; } }
export function writeCustom(st: Pick<Storage, 'setItem'> | null | undefined, list: CustomLayoutTemplate[]): void { try { if (st) st.setItem(KEY, JSON.stringify(list)); } catch (e) { bestEffort('layout templates: storage blocked, kept for this session')(e); } }

/** Opening another layout. No answer yet while dirty → 'prompt'. Cancel → 'keep'. No → 'discard'. Yes → 'save'. A clean layout → 'open'. */
export function layoutOpenDecision(dirty: boolean, answer?: string): 'open' | 'keep' | 'discard' | 'save' | 'prompt' {
  if (!dirty) return 'open';
  if (answer === 'cancel') return 'keep';
  if (answer === 'no') return 'discard';
  if (answer === 'yes') return 'save';
  return 'prompt';
}
