// Navigator saved filters (v3). A SavedFilter is { id, name, set } where `set` uses openFilter, filterRes and invertFilter
// (analysis/gantt/settings.js, read by analysis/gantt/filters.ts filterActivities). Applying a chip merges `set` into st.gantt, clearing it
// drops those keys so the defaults return. Pure: no React, no storage; the Navigator reads and writes localStorage with parse / storageKey.
import { OPEN_FILTERS } from '../../analysis/gantt/settings.js';
import { overActs } from './navTree.ts';

export interface SavedNavFilter {
  id: string;
  name?: string;
  key?: string;
  set: { openFilter?: string; filterRes?: string; invertFilter?: boolean };
}

export type QuickFilterId = 'crit' | 'over' | 'soon' | 'mine';

const NEUTRAL: Record<string, any> = Object.freeze({ openFilter: 'none', filterRes: '', invertFilter: false });
export const MAX_SAVED = 12, MAX_NAME = 40;

// Only filters the Gantt really has: the open-end filters. (No Gantt setting exists for critical only, a float limit, over capacity,
// a start window or "my activities": those are the QUICK predicates below, applied through the Gantt focus.)
const chip = (id: string, key: string, set: SavedNavFilter['set']): Readonly<SavedNavFilter> => Object.freeze({ id, key, set: Object.freeze(set) });
export const BUILTIN: readonly Readonly<SavedNavFilter>[] = Object.freeze([
  chip('nopred', 'ws.v3nav.f_nopred', { openFilter: 'noPred' }),
  chip('nosucc', 'ws.v3nav.f_nosucc', { openFilter: 'noSucc' }),
]);

const val = (g: Record<string, any> | null | undefined, k: string): any => (g && g[k] !== undefined ? g[k] : NEUTRAL[k]);
const keysOf = (f: SavedNavFilter): string[] => Object.keys(f.set);

export const apply = (gantt: Record<string, any>, f: SavedNavFilter): Record<string, any> => ({ ...gantt, ...f.set });
export function clear(gantt: Record<string, any>, f: SavedNavFilter): Record<string, any> { const o = { ...gantt }; for (const k of keysOf(f)) delete o[k]; return o; }
export const isActive = (gantt: Record<string, any> | null | undefined, f: SavedNavFilter): boolean => { const ks = keysOf(f); return ks.length > 0 && ks.every(k => val(gantt, k) === (f.set as Record<string, any>)[k]); };

/** The filter settings that are on now (invert only counts together with another filter). */
export function capture(gantt: Record<string, any> | null | undefined): SavedNavFilter['set'] {
  const set: SavedNavFilter['set'] = {};
  if (val(gantt, 'openFilter') !== NEUTRAL.openFilter) set.openFilter = gantt!.openFilter;
  if (val(gantt, 'filterRes') !== NEUTRAL.filterRes) set.filterRes = gantt!.filterRes;
  if (set.openFilter !== undefined || set.filterRes !== undefined) if (gantt && gantt.invertFilter === true) set.invertFilter = true;
  return set;
}

/** The list with the active Gantt filter added under `name`; the same list when there is no name, nothing to save or the list is full. */
export function save(list: SavedNavFilter[], name: unknown, gantt: Record<string, any> | null | undefined): SavedNavFilter[] {
  const nm = String(name || '').trim().slice(0, MAX_NAME), set = capture(gantt);
  if (!nm || !Object.keys(set).length || list.length >= MAX_SAVED) return list;
  const n = list.reduce((m, f) => Math.max(m, +String(f.id).slice(1) || 0), 0) + 1;
  return [...list, { id: 'u' + n, name: nm, set }];
}
export const remove = (list: SavedNavFilter[], id: string): SavedNavFilter[] => (list.some(f => f.id === id) ? list.filter(f => f.id !== id) : list);

export const storageKey = (project: string): string => 'airl.navfilters.v1:' + project;

const cleanSet = (s: any): SavedNavFilter['set'] => {
  const o: SavedNavFilter['set'] = {};
  if (s && typeof s === 'object') {
    if ((OPEN_FILTERS as readonly string[]).includes(s.openFilter) && s.openFilter !== 'none') o.openFilter = s.openFilter;
    if (typeof s.filterRes === 'string' && s.filterRes) o.filterRes = s.filterRes;
    if (s.invertFilter === true && (o.openFilter || o.filterRes)) o.invertFilter = true;
  }
  return o;
};
/** Stored text to a clean list; anything malformed gives []. */
export function parse(raw: string): SavedNavFilter[] {
  let a: any; try { a = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(a)) return [];
  const seen = new Set<string>(), out: SavedNavFilter[] = [];
  for (const f of a) {
    if (!f || typeof f.id !== 'string' || !f.id || seen.has(f.id) || typeof f.name !== 'string' || !f.name.trim()) continue;
    const set = cleanSet(f.set);
    if (!Object.keys(set).length) continue;
    seen.add(f.id); out.push({ id: f.id, name: f.name.trim().slice(0, MAX_NAME), set });
    if (out.length >= MAX_SAVED) break;
  }
  return out;
}

/** Ids of every activity under a navTree group node (the group and all its descendants). */
export const groupIds = (node: { acts: string[]; kids: any[] } | null | undefined): string[] => (node ? [...node.acts, ...node.kids.flatMap(groupIds)] : []);

// Quick filters: activity predicates the Gantt has no setting for, so the Navigator applies them as the Gantt focus (an id list).
// critical: Set of ids, plan: displayData ({ S, F, usage, makespan }), user: the signed-in name (matched to the person of an OBS node, F55).
export const QUICK: readonly QuickFilterId[] = Object.freeze(['crit', 'over', 'soon', 'mine']);
export const SOON_DAYS = 14;
const obsNodes = (project: any): any[] => ((((project && project.ext) || {}).F55 || {}).obs || {}).nodes || [];
/** Why a quick filter matches nothing, as an i18n key: My activities says what is missing (a signed-in name, an OBS node with it). */
export function quickWhy(id: string, project: any, { user }: { user?: string } = {}): string {
  if (id !== 'mine') return 'ws.v3nav.q_none';
  const me = String(user || '').trim().toLowerCase();
  if (!me) return 'ws.v3nav.q_mine_user';
  return obsNodes(project).some(n => String(n.person || '').trim().toLowerCase() === me) ? 'ws.v3nav.q_mine_res' : 'ws.v3nav.q_mine_obs';
}
export function quickIds(id: string, project: any, { critical, plan, user }: { critical?: Set<string>; plan?: any; user?: string } = {}): string[] {
  const acts: any[] = (project && project.activities) || [], S: Record<string, number> = (plan && plan.S) || {};
  let keep: (a: any) => boolean = () => false;
  if (id === 'crit') keep = (a) => !!critical && critical.has(a.id);
  else if (id === 'over') { const o = new Set(overActs(project, plan)); keep = (a) => o.has(a); }
  else if (id === 'soon') { const d0 = project.dataDate | 0; keep = (a) => S[a.id] >= d0 && S[a.id] < d0 + SOON_DAYS; } // days of the grid, from the data date
  else if (id === 'mine') {
    const nodes = obsNodes(project), me = String(user || '').trim().toLowerCase();
    const mine = new Set(nodes.filter(n => me && String(n.person || '').trim().toLowerCase() === me).map(n => n.id));
    for (let grew = mine.size > 0; grew;) { grew = false; for (const n of nodes) if (mine.has(n.parent) && !mine.has(n.id)) { mine.add(n.id); grew = true; } }
    const res = new Set(nodes.filter(n => mine.has(n.id)).flatMap(n => n.resources || []));
    keep = (a) => Object.keys(a.req || {}).some(r => a.req[r] > 0 && res.has(r));
  }
  return acts.filter(keep).map(a => a.id);
}

/** The Gantt focus for a Navigator scope ({ key, label, ids } or null = whole project) narrowed by the quick filters that are on
 *  (quick: [[id, label]], idsOf(id) -> ids); null when neither is set. `nav` lets the Navigator read its own state back. */
export function navFocus(scope: { key?: string; label?: string; ids: string[] } | null | undefined, quick: Array<[string, string]>, idsOf: (id: string) => string[]): any {
  if (!scope && !quick.length) return null;
  let ids: string[] | null = scope ? scope.ids : null;
  for (const [q] of quick) { const s = new Set(idsOf(q)); ids = (ids || [...s]).filter(x => s.has(x)); }
  return { ids, label: [scope && scope.label, ...quick.map(q => q[1])].filter(Boolean).join(' · '), from: null, nav: { scope: scope || null, quick: quick.map(q => q[0]) } };
}
