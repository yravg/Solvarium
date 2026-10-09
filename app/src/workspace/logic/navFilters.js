// Navigator saved filters (v3). A SavedFilter is { id, name, set } where `set` uses openFilter, filterRes and invertFilter
// (analysis/gantt/settings.js, read by analysis/gantt/filters.js filterActivities). Applying a chip merges `set` into st.gantt, clearing it
// drops those keys so the defaults return. Pure: no React, no storage; the Navigator reads and writes localStorage with parse / storageKey.
import { OPEN_FILTERS } from '../../analysis/gantt/settings.js';

const NEUTRAL = Object.freeze({ openFilter: 'none', filterRes: '', invertFilter: false });
export const MAX_SAVED = 12, MAX_NAME = 40;

// Only filters the Gantt really has: the open-end filters. (No Gantt setting exists for critical only, a float limit, over capacity,
// a start window or "my activities", so there is no chip for them.)
const chip = (id, key, set) => Object.freeze({ id, key, set: Object.freeze(set) });
export const BUILTIN = Object.freeze([
  chip('nopred', 'ws.v3nav.f_nopred', { openFilter: 'noPred' }),
  chip('nosucc', 'ws.v3nav.f_nosucc', { openFilter: 'noSucc' }),
]);

const val = (g, k) => (g && g[k] !== undefined ? g[k] : NEUTRAL[k]);
const keysOf = (f) => Object.keys(f.set);

export const apply = (gantt, f) => ({ ...gantt, ...f.set });
export function clear(gantt, f) { const o = { ...gantt }; for (const k of keysOf(f)) delete o[k]; return o; }
export const isActive = (gantt, f) => { const ks = keysOf(f); return ks.length > 0 && ks.every(k => val(gantt, k) === f.set[k]); };

/** The filter settings that are on now (invert only counts together with another filter). */
export function capture(gantt) {
  const set = {};
  if (val(gantt, 'openFilter') !== NEUTRAL.openFilter) set.openFilter = gantt.openFilter;
  if (val(gantt, 'filterRes') !== NEUTRAL.filterRes) set.filterRes = gantt.filterRes;
  if (set.openFilter !== undefined || set.filterRes !== undefined) if (gantt.invertFilter === true) set.invertFilter = true;
  return set;
}

/** The list with the active Gantt filter added under `name`; the same list when there is no name, nothing to save or the list is full. */
export function save(list, name, gantt) {
  const nm = String(name || '').trim().slice(0, MAX_NAME), set = capture(gantt);
  if (!nm || !Object.keys(set).length || list.length >= MAX_SAVED) return list;
  const n = list.reduce((m, f) => Math.max(m, +String(f.id).slice(1) || 0), 0) + 1;
  return [...list, { id: 'u' + n, name: nm, set }];
}
export const remove = (list, id) => (list.some(f => f.id === id) ? list.filter(f => f.id !== id) : list);

export const storageKey = (project) => 'airl.navfilters.v1:' + project;

const cleanSet = (s) => {
  const o = {};
  if (s && typeof s === 'object') {
    if (OPEN_FILTERS.includes(s.openFilter) && s.openFilter !== 'none') o.openFilter = s.openFilter;
    if (typeof s.filterRes === 'string' && s.filterRes) o.filterRes = s.filterRes;
    if (s.invertFilter === true && (o.openFilter || o.filterRes)) o.invertFilter = true;
  }
  return o;
};
/** Stored text to a clean list; anything malformed gives []. */
export function parse(raw) {
  let a; try { a = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(a)) return [];
  const seen = new Set(), out = [];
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
export const groupIds = (node) => (node ? [...node.acts, ...node.kids.flatMap(groupIds)] : []);
