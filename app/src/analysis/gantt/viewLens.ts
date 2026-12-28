// The Gantt toolbar View lens (Spider's Level / Structure / Layout strip in one button): what the button reads and the popover lists.
import { STRUCTURES } from './settings.js';
import { levelOf } from './filters.js';

export interface LensLayoutOption {
  id: string;
  label: string;
  [key: string]: unknown;
}

export interface LensModelInput {
  keys?: string[];
  structure?: string;
  wbsOn?: boolean;
  avail?: Record<string, boolean>;
  expandLevel?: number | null;
  collapsed?: Record<string, boolean>;
  layouts?: LensLayoutOption[];
  layoutId?: string;
  query?: string;
}

export interface LensModelResult {
  depth: number;
  levels: number[];
  level: number | 'all' | null;
  structure: string;
  wbsOn: boolean;
  structures: string[];
  layouts: LensLayoutOption[];
  layout: LensLayoutOption | null;
}

/**
 * keys: every group key in table order; structure / wbsOn / expandLevel / collapsed: the Gantt settings; avail: structuresAvailable(project);
 * layouts: [{ id, label }]; layoutId: the applied layout; query: the layout search text.
 * -> { depth, levels, level (N | 'all' | null = as clicked), structures, layouts (filtered), layout (current or null) }
 */
export function lensModel({ keys = [], structure = 'wbs', wbsOn = true, avail = {}, expandLevel = null, collapsed = {}, layouts = [], layoutId = '', query = '' }: LensModelInput = {}): LensModelResult {
  const depth = keys.length ? Math.min(9, Math.max(...keys.map(levelOf))) : 0;
  const level: number | 'all' | null = expandLevel != null ? expandLevel : keys.some(k => collapsed[k]) ? null : 'all';
  const q = String(query).trim().toLowerCase();
  return {
    depth, levels: Array.from({ length: depth }, (_, i) => i + 1), level, structure, wbsOn,
    structures: (STRUCTURES as string[]).filter(s => avail[s]),
    layouts: q ? layouts.filter(l => (l.label + ' ' + l.id).toLowerCase().includes(q)) : layouts,
    layout: layouts.find(l => l.id === layoutId) || null,
  };
}
