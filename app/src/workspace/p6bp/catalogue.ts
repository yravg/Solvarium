// P6BP-081. Captions are the trimmed P6 strings from column-catalog.json (TASKRSRC, TASKPRED).
// Unfilled TASKRSRC (e.g. cost_per_qty) and TASKPRED (e.g. pred_proj_id) fields are unavailable.
export type GridColumnType = 'text' | 'number' | 'date' | 'combo' | 'checkbox';

export interface GridColumn {
  id: string;
  caption: string;
  group: string;
  type: GridColumnType;
  fill: boolean;
}

export interface GridCatalogueDef {
  defaults: string[];
  editColumn: boolean;
  columns: GridColumn[];
}

export interface GridPrefs {
  get: (key: string, fallback: unknown) => unknown;
  set: (key: string, value: unknown) => void;
}

export interface ChooserConfig {
  gridId: string;
  catalogue: Array<{ field: string; group: string; caption: string }>;
  selected: string[];
  defaults: string[];
}

export interface ColumnGroup {
  group: string;
  columns: GridColumn[];
}

const col = (id: string, caption: string, group: string, type: GridColumnType, fill = true): GridColumn => ({ id, caption, group, type, fill });

const LINK_OPTIONAL: GridColumn[] = [
  col('start', 'Start', 'Dates', 'date'),
  col('finish', 'Finish', 'Dates', 'date'),
  col('origDur', 'Original Duration', 'Durations', 'number'),
  col('remDur', 'Remaining Duration', 'Durations', 'number'),
  col('lag', 'Lag', 'Durations', 'number'),
  col('float', 'Total Float', 'Multiple Float Paths', 'number'),
  col('freeFloat', 'Relationship Free Float', 'Multiple Float Paths', 'number'),
  col('pct', 'Activity % Complete', 'Percent Completes', 'number'),
  col('driving', 'Driving', 'General', 'text'),
  col('critical', 'Critical', 'General', 'text'),
];
const LINK_GENERAL: GridColumn[] = [
  col('actId', 'Activity ID', 'General', 'text'),
  col('actName', 'Activity Name', 'General', 'text'),
  col('type', 'Relationship Type', 'General', 'combo'),
  col('status', 'Activity Status', 'General', 'text'),
  col('primaryRes', 'Primary Resource', 'General', 'text'),
  col('resName', 'Resource Name', 'General', 'text'),
  col('projId', 'Project ID', 'General', 'text'),
  col('wbs', 'WBS', 'General', 'text'),
];
export const GRIDS: Record<string, GridCatalogueDef> = {
  resources: {
    defaults: ['rsrcName', 'type', 'primary', 'units', 'lag', 'start', 'finish', 'budgeted', 'actual', 'remaining', 'role'],
    editColumn: false,
    columns: [
      col('rsrcName', 'Resource ID Name', 'General', 'text'),
      col('type', 'Resource Type', 'General', 'text'),
      col('primary', 'Primary Resource', 'General', 'checkbox'),
      col('role', 'Role', 'General', 'combo'),
      col('units', 'Budgeted Units / Time', 'General', 'number'),
      col('budgeted', 'Budgeted Units', 'Units', 'number'),
      col('actual', 'Actual Regular Units', 'Units', 'number'),
      col('remaining', 'Remaining Early Units', 'Units', 'number'),
      col('lag', 'Original Lag', 'Durations', 'number'),
      col('start', 'Start', 'Dates', 'date'),
      col('finish', 'Finish', 'Dates', 'date'),
    ],
  },
  predecessors: {
    defaults: ['actId', 'actName', 'type', 'lag', 'status', 'primaryRes'],
    editColumn: false,
    columns: [...LINK_GENERAL, ...LINK_OPTIONAL],
  },
  successors: {
    defaults: ['actId', 'actName', 'type', 'lag', 'status', 'resName'],
    editColumn: true,
    columns: [...LINK_GENERAL, ...LINK_OPTIONAL],
  },
  relationships: {
    defaults: ['projId', 'wbs', 'actId', 'actName', 'type', 'lag', 'status', 'primaryRes'],
    editColumn: false,
    columns: [...LINK_GENERAL, ...LINK_OPTIONAL],
  },
};

export const GRID_IDS: string[] = Object.keys(GRIDS);
export function gridCatalogue(id: string): GridCatalogueDef | null { return GRIDS[id] || null; }
export function offeredColumns(id: string): GridColumn[] { return (GRIDS[id] ? GRIDS[id].columns : []).filter(c => c.fill); }
export function unavailableColumns(id: string): GridColumn[] { return (GRIDS[id] ? GRIDS[id].columns : []).filter(c => !c.fill); }
export function columnById(gridId: string, colId: string): GridColumn | null { return (GRIDS[gridId] ? GRIDS[gridId].columns : []).find(c => c.id === colId) || null; }

export function chosenColumns(saved: unknown, gridId: string): string[] {
  const g = GRIDS[gridId];
  if (!g) return [];
  const ok = new Set(g.columns.filter(c => c.fill).map(c => c.id));
  const ids = Array.isArray(saved) && saved.length ? saved : g.defaults;
  const out = ids.filter((id: unknown): id is string => typeof id === 'string' && ok.has(id));
  return out.length ? out : g.defaults.slice();
}
export function loadGridColumns(prefs: GridPrefs | null | undefined, gridId: string, prefKey?: string): string[] {
  return chosenColumns(prefs ? prefs.get(prefKey || gridId, null) : null, gridId);
}
const DOCK_GRID: Record<string, string> = { preds: 'predecessors', succs: 'successors', resources: 'resources', pred: 'predecessors', succ: 'successors', assign: 'resources' };
export function chooserFor(dock: string, prefs: GridPrefs | null | undefined): ChooserConfig | null {
  const gridId = DOCK_GRID[dock];
  const g = gridCatalogue(gridId);
  if (!g) return null;
  return {
    gridId,
    catalogue: offeredColumns(gridId).map(c => ({ field: c.id, group: c.group, caption: c.caption })),
    selected: loadGridColumns(prefs, gridId),
    defaults: g.defaults.slice(),
  };
}
export function saveGridColumns(prefs: GridPrefs, gridId: string, ids: string[], prefKey?: string): void {
  prefs.set(prefKey || gridId, chosenColumns(ids, gridId));
}
export function columnGroups(gridId: string): ColumnGroup[] {
  const out: ColumnGroup[] = [], seen = new Map<string, ColumnGroup>();
  for (const c of offeredColumns(gridId)) {
    if (!seen.has(c.group)) { const g: ColumnGroup = { group: c.group, columns: [] }; seen.set(c.group, g); out.push(g); }
    seen.get(c.group)!.columns.push(c);
  }
  return out;
}
