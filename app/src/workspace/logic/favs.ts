// Favourites (left panel) and Quick favourites (title row): the templates, the per-browser store and the edits. Pure except the store; Favs.jsx draws it.
// An item is 'tab:<screen>', 'lk:<launcher of the project tree>' or a feature id ('F66'). A template keeps the user's edits with it; Reset goes back to the original.
import { useSyncExternalStore } from 'react';
import { SPIDER_GROUPS, projectLaunchers } from './navMode.ts';
import { bestEffort } from '../../util/safe.ts';
import { readSolvKey } from '../../util/storageMigrate.ts';

export interface FavLauncher {
  type: 'tab' | 'win';
  key?: string;
  id?: string;
  props?: Record<string, unknown> | null;
  icon: string | null;
  lk?: string;
}

export interface FavTemplateEdit {
  name?: string;
  items?: string[];
}

export interface CustomFavTemplate {
  id: string;
  name: string;
  items: string[];
}

export interface FavsState {
  left: string;
  edits: Record<string, FavTemplateEdit>;
  mine: CustomFavTemplate[];
  quick: string | null;
  quickEdits: Record<string, string[]>;
  names: boolean;
  off: boolean;
}

const KEY = 'solv.favs', OLD_KEY = 'schedmate.favs';
const store = (): Storage | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const EXTRA: FavLauncher[] = [{ type: 'win', id: 'F75', lk: 'portfolio', icon: 'portfolio' }, { type: 'win', id: 'F78', lk: 'pexp', icon: 'pexp' }, { type: 'win', id: 'F36', lk: 'compare', icon: 'compare' }];
const LAUNCHERS: FavLauncher[] = [...SPIDER_GROUPS.flatMap(([, items]: [string, any[]]) => items), ...EXTRA];
export const itemKey = (l: { type: string; key?: string; lk?: string }): string => (l.type === 'tab' ? 'tab:' + l.key : 'lk:' + l.lk);
// Coloured treeIcons names for feature ids that are not Spider launchers (left favourites templates).
const FEATURE_TI: Record<string, string> = {
  F01: 'data', F02: 'struct', F04: 'formulas', F05: 'undo', F06: 'drag', F07: 'gantt', F12: 'document', F13: 'folder',
  F16: 'document', F18: 'rload', F30: 'scripts', F37: 'sliders', F40: 'lock', F44: 'res', F45: 'document', F53: 'forensics',
  F54: 'trend', F56: 'teams', F60: 'risk', F63: 'trend', F65: 'genrep', F67: 'pinput', F74: 'formulas', F76: 'succ',
  F80: 'mc', F84: 'compare', F85: 'valid', F112: 'forensics', F113: 'forensics', F114: 'table', F115: 'table',
  F116: 'reports', F117: 'map', F118: 'books', F119: 'books', F120: 'books', F121: 'books', F122: 'books', F123: 'books',
  F124: 'books', F125: 'books', F126: 'mat', F127: 'mat', F128: 'mat', F129: 'mat', F130: 'contract', F131: 'contract',
  F133: 'contract', F140: 'tl', F144: 'table', F145: 'table', F146: 'table', F147: 'table', F149: 'contract',
  F153: 'risk', F154: 'switch', F155: 'map', F156: 'map', F157: 'tl', F158: 'tl', F159: 'document', F173: 'scripts',
  U08: 'layouts',
};

// item -> { type: 'tab', key, icon } or { type: 'win', id, props, icon, lk }; a feature id takes the icon of its plain launcher when it has one,
// else any launcher of that id (icon only; props stay null so the full window opens), else FEATURE_TI.
export function resolveItem(k: string): FavLauncher | null {
  if (k.startsWith('tab:')) { const key = k.slice(4); return { type: 'tab', key, icon: key }; }
  if (k.startsWith('lk:')) return LAUNCHERS.find(l => l.lk === k.slice(3)) || null;
  const plain = LAUNCHERS.find(x => x.id === k && !x.props);
  if (plain) return { ...plain, lk: '' };
  const any = LAUNCHERS.find(x => x.id === k);
  if (any) return { type: 'win', id: k, props: null, icon: any.icon, lk: '' };
  return { type: 'win', id: k, props: null, icon: FEATURE_TI[k] || null, lk: '' };
}

// The launcher strip of the SDPM Layout main window, top to bottom. ASSUMED: order read from the owner's screenshot, names follow the project tree.
export const SPIDER_STRIP: string[] = ['tab:gantt', 'tab:data', 'lk:rgantt', 'lk:mgantt', 'lk:res', 'lk:crews', 'lk:mat', 'lk:ccomp', 'lk:cal', 'lk:rperiods', 'lk:wbs', 'lk:links', 'lk:assign', 'lk:pinput', 'lk:parch', 'tab:timecost', 'lk:ccent', 'lk:eva', 'lk:filters', 'lk:layouts'];
const T = (id: string, use: string, s: string) => ({ id, use, items: s.split(' ') });
export const LEFT_TEMPLATES = Object.freeze([
  { id: 'spider', use: 'plan', items: SPIDER_STRIP }, { id: 'all', use: 'plan', items: [] as string[] },
  T('daily', 'plan', 'F07 F01 F15 F24 F20 F31 F53'), T('build', 'plan', 'F02 F21 F03 F01 F04 F15 F17 F11'), T('logic', 'plan', 'F15 F55 F06 F53 F69'), T('linear', 'plan', 'F72 F21 F69 F55'),
  T('progress', 'control', 'F34 F67 F54 F31 F76'), T('versions', 'control', 'F05 U08 F36 F84'),
  T('level', 'resources', 'F17 F18 F44 F14 F57'), T('crews', 'resources', 'F11 F51 F57'),
  T('cost', 'cost', 'F32 F46 F58 F77 F64 F78'), T('mats', 'cost', 'F59 F68'),
  T('risk', 'risk', 'F43 F66 F98 F63 F76 F61'), T('scen', 'risk', 'F60 F80 F153 F154'),
  T('quality', 'analysis', 'F85 F06 F53 F52'), T('delay', 'analysis', 'F113 F112 F84'),
  T('reports', 'reporting', 'F116 F47 F99 F65'), T('portfolio', 'reporting', 'F75 F62'),
  T('p6', 'exchange', 'F16 F12 F45 F13 F159'), T('excel', 'exchange', 'F114 F115 F144 F145 F146 F147'),
  T('vessels', 'offshore', 'F117 F155 F156 F157 F158 F140'), T('books', 'offshore', 'F118 F119 F120 F121 F122 F123 F124 F125'), T('field', 'offshore', 'F126 F127 F128 F129'),
  T('contract', 'contract', 'F130 F131 F133 F149'), T('auto', 'admin', 'F173 F71 F100 F30 F49'), T('admin', 'admin', 'F74 F37 F40 F56'),
]);
const SIX = ['cmd:insert-row', 'cmd:link-selected', 'cmd:critical-path', 'cmd:data-date', 'f:F66', 'f:F47'];
export const QUICK_MAX = 24;
// The Spider toolbar first, then the six pins with their keys (Alt+C, Alt+T, Alt+M, Ctrl+E), so the keys keep working.
export const QUICK_TEMPLATES = Object.freeze([
  { id: 'spider', pins: ['cmd:open-storage', 'cmd:save-version', 'cmd:print-preview', 'cmd:undo', 'file:export', 'cmd:copy', 'cmd:cut', 'cmd:paste', 'cmd:filter', 'cmd:filter-clear', ...SIX] },
  { id: 'six', pins: SIX },
  { id: 'progress', pins: ['cmd:open-storage', 'cmd:save-version', 'cmd:data-date', 'cmd:critical-path', 'f:F47', 'cmd:print-preview'] },
  { id: 'risk', pins: ['f:F66', 'cmd:critical-path', 'f:F47'] },
  { id: 'reports', pins: ['f:F47', 'cmd:print-preview', 'file:export'] },
]);

const EMPTY: FavsState = Object.freeze({ left: 'spider', edits: {}, mine: [], quick: null, quickEdits: {}, names: false, off: false });
const strs = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))].slice(0, 200) : []);
const clean = (o: any): FavsState => {
  const edits: Record<string, FavTemplateEdit> = {}, quickEdits: Record<string, string[]> = {};
  for (const [k, v] of Object.entries((o && o.edits) || {}) as [string, any][]) if (v && typeof v === 'object') edits[k] = { name: typeof v.name === 'string' ? v.name.slice(0, 60) : undefined, items: Array.isArray(v.items) ? strs(v.items) : undefined };
  for (const [k, v] of Object.entries((o && o.quickEdits) || {})) if (Array.isArray(v)) quickEdits[k] = strs(v).slice(0, QUICK_MAX);
  const mine: CustomFavTemplate[] = Array.isArray(o && o.mine) ? o.mine.filter((t: any) => t && typeof t.id === 'string').map((t: any) => ({ id: t.id, name: String(t.name || '').slice(0, 60), items: strs(t.items) })).slice(0, 40) : [];
  return { left: typeof (o && o.left) === 'string' ? o.left : 'spider', edits, mine, quick: typeof (o && o.quick) === 'string' ? o.quick : null, quickEdits, names: !!(o && o.names), off: !!(o && o.off) };
};
export function readFavs(st: Storage | null = store()): FavsState { try { return clean(JSON.parse(readSolvKey(KEY, OLD_KEY, st) || 'null') || EMPTY); } catch { return clean(EMPTY); } }
let cur: FavsState | null = null;
const subs = new Set<() => void>();
const snap = (): FavsState => cur || (cur = readFavs());
export function patchFavs(p: Partial<FavsState> | ((s: FavsState) => Partial<FavsState>)): FavsState {
  const next = clean({ ...snap(), ...(typeof p === 'function' ? p(snap()) : p) });
  cur = next;
  try { const st = store(); if (st) st.setItem(KEY, JSON.stringify(next)); } catch (e) { bestEffort('storage blocked: favourites hold for this session only')(e); }
  subs.forEach(f => f());
  return next;
}
const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f); };
export const useFavs = (): FavsState => useSyncExternalStore(subscribe, snap, snap);

const tplOf = (s: FavsState, id: string) => LEFT_TEMPLATES.find(t => t.id === id) || s.mine.find(t => t.id === id) || null;
export const validLeft = (s: FavsState): string => (tplOf(s, s.left) ? s.left : 'spider');
// A template's items with the user's edits; 'all' lists every launcher of the project tree (tabKeys = the screens this build has).
export function itemsOf(s: FavsState, id: string, tabKeys: string[] = []): string[] {
  const e = s.edits[id];
  if (e && e.items) return e.items;
  if (id === 'all') return projectLaunchers(tabKeys).flatMap((g: any) => g.items.map(itemKey));
  const t = tplOf(s, id);
  return t ? t.items : [];
}
const withItems = (s: FavsState, id: string, items: string[]): Partial<FavsState> => (s.mine.some(t => t.id === id) ? { mine: s.mine.map(t => (t.id === id ? { ...t, items } : t)) } : { edits: { ...s.edits, [id]: { ...s.edits[id], items } } });
export const has = (s: FavsState, item: string, tabKeys?: string[]): boolean => itemsOf(s, validLeft(s), tabKeys).includes(item);
// The star: on or off in the template in use.
export function toggleItem(s: FavsState, item: string, tabKeys?: string[]): Partial<FavsState> {
  const id = validLeft(s), list = itemsOf(s, id, tabKeys);
  return withItems(s, id, list.includes(item) ? list.filter(k => k !== item) : [...list, item]);
}
export function moveItem(s: FavsState, item: string, d: number, tabKeys?: string[]): Partial<FavsState> {
  const id = validLeft(s), list = itemsOf(s, id, tabKeys).slice(), i = list.indexOf(item), j = i + d;
  if (i < 0 || j < 0 || j >= list.length) return {};
  [list[i], list[j]] = [list[j], list[i]];
  return withItems(s, id, list);
}
export function renameTpl(s: FavsState, name: string): Partial<FavsState> {
  const id = validLeft(s), n = String(name).slice(0, 60);
  return s.mine.some(t => t.id === id) ? { mine: s.mine.map(t => (t.id === id ? { ...t, name: n } : t)) } : { edits: { ...s.edits, [id]: { ...s.edits[id], name: n } } };
}
export function resetTpl(s: FavsState): Partial<FavsState> {
  const id = validLeft(s);
  if (s.mine.some(t => t.id === id)) return {}; // a template of the user has no original
  const edits = { ...s.edits };
  delete edits[id];
  return { edits };
}
// Save as new: a copy of the template in use, picked at once. name: the display name of the copy.
export function saveAsNew(s: FavsState, name: string, tabKeys?: string[]): Partial<FavsState> {
  let n = s.mine.length + 1;
  while (s.mine.some(t => t.id === 'my' + n)) n++;
  const id = 'my' + n;
  return { mine: [...s.mine, { id, name: String(name).slice(0, 60), items: itemsOf(s, validLeft(s), tabKeys).slice() }], left: id };
}
export const deleteMine = (s: FavsState, id: string): Partial<FavsState> => ({ mine: s.mine.filter(t => t.id !== id), left: s.left === id ? 'spider' : s.left });

// What a main screen suggests. The windows suggest the first use-case template that holds them.
export const TAB_TPL: Record<string, string> = { risk: 'risk', sim: 'risk', reports: 'reports', valid: 'quality', assurance: 'quality', drag: 'quality', forensics: 'delay', timecost: 'cost' };
export function suggestFor(s: FavsState, { tab, feature }: { tab?: string; feature?: string }, tabKeys?: string[]): string | null {
  const cur = validLeft(s);
  const id = tab ? TAB_TPL[tab] : (LEFT_TEMPLATES.find(t => !['spider', 'all'].includes(t.id) && feature != null && t.items.includes(feature)) || {}).id;
  if (!id || id === cur) return null;
  if (feature && itemsOf(s, cur, tabKeys).some(k => { const r = resolveItem(k); return !!(r && r.id === feature); })) return null;
  return id;
}

// Quick: null = the user's own pins of the ribbon preference (rp.pins); a user who never pinned starts on the Spider toolbar.
export const quickCur = (s: FavsState, rp: { pins?: string[] | null }): string | null => s.quick || (rp.pins ? null : 'spider');
export function quickPins(s: FavsState, rp: { pins?: string[] | null }): string[] {
  const c = quickCur(s, rp);
  if (!c) return rp.pins || [];
  return s.quickEdits[c] || (QUICK_TEMPLATES.find(t => t.id === c) || QUICK_TEMPLATES[0]).pins;
}
export const saveQuick = (s: FavsState, rp: { pins?: string[] | null }, pins: string[]): Partial<FavsState> | null => { const c = quickCur(s, rp); return c ? { quick: c, quickEdits: { ...s.quickEdits, [c]: pins.slice(0, QUICK_MAX) } } : null; };
