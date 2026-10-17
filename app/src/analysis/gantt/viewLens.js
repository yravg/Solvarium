// The Gantt toolbar View lens (Spider's Level / Structure / Layout strip in one button): what the button reads and the popover lists.
import { STRUCTURES } from './settings.js';
import { levelOf } from './filters.js';

/**
 * keys: every group key in table order; structure / wbsOn / expandLevel / collapsed: the Gantt settings; avail: structuresAvailable(project);
 * layouts: [{ id, label }]; layoutId: the applied layout; query: the layout search text.
 * -> { depth, levels, level (N | 'all' | null = as clicked), structures, layouts (filtered), layout (current or null) }
 */
export function lensModel({ keys = [], structure = 'wbs', wbsOn = true, avail = {}, expandLevel = null, collapsed = {}, layouts = [], layoutId = '', query = '' } = {}) {
  const depth = keys.length ? Math.min(9, Math.max(...keys.map(levelOf))) : 0;
  const level = expandLevel != null ? expandLevel : keys.some(k => collapsed[k]) ? null : 'all';
  const q = String(query).trim().toLowerCase();
  return {
    depth, levels: Array.from({ length: depth }, (_, i) => i + 1), level, structure, wbsOn,
    structures: STRUCTURES.filter(s => avail[s]),
    layouts: q ? layouts.filter(l => (l.label + ' ' + l.id).toLowerCase().includes(q)) : layouts,
    layout: layouts.find(l => l.id === layoutId) || null,
  };
}
