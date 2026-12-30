// Left rail model (U03): which slots the rail shows, in which order, with the Alt+n shortcut of each, and the badge counts.
// Slots: the Navigator (always first by default), one slot per registry category (opens a flyout of its screens), and the screens the
// user pinned (workspace/logic/pins.js, drag an entry from the Project Window). The user can reorder and hide the first two kinds
// (stored in panels.rail), reorder pins through the pin store. Pure: the component renders it, node tests check it.
import { CATEGORIES } from '../registry.js';

export interface RailBadge {
  n: number;
  tone: 'warn' | 'bad';
}

export interface RailItem {
  key: string;
  kind: 'nav' | 'cat' | 'pin';
  id: string;
  num: number;
  hotkey: string | null;
  badge: RailBadge | null;
}

export interface RailItemsInput {
  order?: string[];
  hidden?: string[];
  pins?: string[];
  badges?: Record<string, RailBadge>;
}

export interface RailBadgesInput {
  warnings?: number;
  errors?: number;
  overload?: number;
  unsaved?: number;
  alerts?: number;
}

export interface RailCustomiseRow {
  key: string;
  kind: 'nav' | 'cat' | 'pin';
  id: string;
  hidden: boolean;
}

export const NAV_KEY = 'nav';
export const catKey = (id: string): string => 'cat:' + id;
export const SYSTEM_KEYS: string[] = [NAV_KEY, ...CATEGORIES.map((c: any) => catKey(c.id))];
export const RAIL_MAX = 16;

// The stored order (may be stale or partial) turned into a full order of the system keys: known keys in stored order, the rest appended.
export function systemOrder(stored?: string[] | null): string[] {
  const seen = new Set<string>(), out: string[] = [];
  for (const k of stored || []) if (SYSTEM_KEYS.includes(k) && !seen.has(k)) { seen.add(k); out.push(k); }
  for (const k of SYSTEM_KEYS) if (!seen.has(k)) out.push(k);
  return out;
}

// items: [{ key, kind: 'nav' | 'cat' | 'pin', id, num, hotkey, badge }] in rail order, hidden system slots left out, at most RAIL_MAX.
// num / hotkey: position 1..9 gets 'Alt+n' (the shortcut follows the position, so reordering renumbers).
export function railItems({ order, hidden = [], pins = [], badges = {} }: RailItemsInput): RailItem[] {
  const hid = new Set(hidden);
  const items: Array<{ key: string; kind: 'nav' | 'cat' | 'pin'; id: string }> = [];
  for (const k of systemOrder(order)) {
    if (hid.has(k)) continue;
    items.push(k === NAV_KEY ? { key: k, kind: 'nav', id: NAV_KEY } : { key: k, kind: 'cat', id: k.slice(4) });
  }
  for (const id of pins) if (!items.some(i => i.key === 'pin:' + id)) items.push({ key: 'pin:' + id, kind: 'pin', id });
  return items.slice(0, RAIL_MAX).map((it, i) => ({ ...it, num: i + 1, hotkey: i < 9 ? 'Alt+' + (i + 1) : null, badge: badges[it.key] || null }));
}

// Move one key within a list (system order or pin list) to index `to`.
export function moveKey(list: string[], key: string, to: number): string[] {
  const from = list.indexOf(key);
  if (from < 0) return list;
  const next = list.filter(k => k !== key);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, key);
  return next;
}
export const stepKey = (list: string[], key: string, dir: number): string[] => { const i = list.indexOf(key); return i < 0 ? list : moveKey(list, key, i + dir); };

export const hideKey = (hidden: string[], key: string): string[] => (hidden.includes(key) ? hidden : [...hidden, key]);
export const showKey = (hidden: string[], key: string): string[] => hidden.filter(k => k !== key);

// Badge counts: warnings on Plan (the calculation / integrity findings), overload res-days on Resources, unsaved edits on Control.
// Open alerts (ALR-019) on Risk and on the Alerts slot when F76 is pinned. A badge with n = 0 is left out. tone: 'warn' | 'bad'.
export function railBadges({ warnings = 0, errors = 0, overload = 0, unsaved = 0, alerts = 0 }: RailBadgesInput): Record<string, RailBadge> {
  const b: Record<string, RailBadge> = {};
  if (warnings + errors > 0) b[catKey('plan')] = { n: warnings + errors, tone: errors > 0 ? 'bad' : 'warn' };
  if (overload > 0) b[catKey('resources')] = { n: overload, tone: 'warn' };
  if (unsaved > 0) b[catKey('control')] = { n: unsaved, tone: 'warn' };
  if (alerts > 0) b[catKey('risk')] = b['pin:F76'] = { n: alerts, tone: 'warn' };
  return b;
}

// The alerts of the project that are not resolved or dismissed (the number alerts/store.js openCount gives; test-alerts.mjs holds them equal).
export const openAlerts = (p: any): number => ((((p || {}).ext || {}).F76 || {}).alerts || []).filter((a: any) => !/resolved|dismissed/.test(a.status)).length;

// Which key an Alt+digit shortcut means (the number is 1-based), or null.
export const itemForDigit = (items: RailItem[], d: number): RailItem | null => items.find(i => i.num === d && i.hotkey) || null;

// The screens of one category for the hover flyout: every catalog entry (built or planned) with its state and shortcut.
export function flyoutEntries(entries: any[], catId: string): Array<{ id: string; name: string; long: string; hotkey: string; openable: boolean; state: string; reason: string }> {
  return entries.filter(e => e.category === catId).map(e => ({ id: e.id, name: e.name, long: e.long, hotkey: e.hotkey, openable: e.openable, state: e.state, reason: e.reason }));
}

// Customize rail: every slot in order (system slots in the stored order, hidden ones included, then the pins) with its hidden flag.
export function customiseRows({ order, hidden = [], pins = [] }: Pick<RailItemsInput, 'order' | 'hidden' | 'pins'>): { rows: RailCustomiseRow[]; used: number; max: number; hidden: number } {
  const hid = new Set(hidden);
  const rows: RailCustomiseRow[] = [...systemOrder(order).map(k => ({ key: k, kind: (k === NAV_KEY ? 'nav' : 'cat') as 'nav' | 'cat', id: k === NAV_KEY ? NAV_KEY : k.slice(4), hidden: hid.has(k) })), ...pins.map(id => ({ key: 'pin:' + id, kind: 'pin' as const, id, hidden: false }))];
  return { rows, used: rows.filter(r => !r.hidden).length, max: RAIL_MAX, hidden: rows.filter(r => r.hidden).length };
}
export const railFull = ({ used }: { used: number }): boolean => used >= RAIL_MAX;
