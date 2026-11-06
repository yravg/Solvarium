// P6BP-081 column catalogue. A plain table per grid: P6 caption, group, editor, and whether Solvarium can fill it.
// A later P6 column file can append rows. fill:false columns stay in the table and are not offered in the chooser.

const col = (id, caption, group, type, fill = true) => ({ id, caption, group, type, fill });

const LINK_OPTIONAL = [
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
const LINK_GENERAL = [
  col('actId', 'Activity ID', 'General', 'text'),
  col('actName', 'Activity Name', 'General', 'text'),
  col('type', 'Relationship Type', 'General', 'combo'),
  col('status', 'Activity Status', 'General', 'text'),
  col('primaryRes', 'Primary Resource', 'General', 'text'),
  col('resName', 'Resource Name', 'General', 'text'),
  col('projId', 'Project ID', 'General', 'text'),
  col('wbs', 'WBS', 'General', 'text'),
];
const NOT_PRED = [
  col('cstrDate', 'Constraint Date', 'Dates', 'date', false),
  col('blLabor', 'Variance - BL Project Labor Units', 'Units', 'number', false),
];

export const GRIDS = {
  resources: {
    defaults: ['rsrcName', 'type', 'primary', 'units', 'lag', 'start', 'finish', 'budgeted', 'actual', 'remaining', 'role'],
    editColumn: false,
    columns: [
      col('rsrcName', 'Resource ID Name', 'General', 'text'),
      col('rsrcId', 'Resource ID', 'General', 'text'),
      col('type', 'Resource Type', 'General', 'text'),
      col('primary', 'Primary Resource', 'General', 'checkbox'),
      col('role', 'Role', 'General', 'combo'),
      col('units', 'Units / Time', 'Units', 'number'),
      col('budgeted', 'Budgeted Units', 'Units', 'number'),
      col('actual', 'Actual Regular Units', 'Units', 'number'),
      col('remaining', 'Remaining Early Units', 'Units', 'number'),
      col('lag', 'Original Lag', 'Dates', 'number'),
      col('start', 'Start', 'Dates', 'date'),
      col('finish', 'Finish', 'Dates', 'date'),
      col('price', 'Price / Unit', 'Units', 'number', false),
      col('curve', 'Curve', 'General', 'text', false),
      col('account', 'Cost Account', 'General', 'text', false),
    ],
  },
  predecessors: {
    defaults: ['actId', 'actName', 'type', 'lag', 'status', 'primaryRes'],
    editColumn: false,
    columns: [...LINK_GENERAL, ...LINK_OPTIONAL, ...NOT_PRED],
  },
  successors: {
    defaults: ['actId', 'actName', 'type', 'lag', 'status', 'resName'],
    editColumn: true,
    columns: [...LINK_GENERAL, ...LINK_OPTIONAL, col('bac', 'Budget at Completion', 'Units', 'number', false)],
  },
  relationships: {
    defaults: ['projId', 'wbs', 'actId', 'actName', 'type', 'lag', 'status', 'primaryRes'],
    editColumn: false,
    columns: [...LINK_GENERAL, ...LINK_OPTIONAL, ...NOT_PRED],
  },
};

export const GRID_IDS = Object.keys(GRIDS);
export function gridCatalogue(id) { return GRIDS[id] || null; }
export function offeredColumns(id) { return (GRIDS[id] ? GRIDS[id].columns : []).filter(c => c.fill); }
export function unavailableColumns(id) { return (GRIDS[id] ? GRIDS[id].columns : []).filter(c => !c.fill); }
export function columnById(gridId, colId) { return (GRIDS[gridId] ? GRIDS[gridId].columns : []).find(c => c.id === colId) || null; }

/** Saved ids, or the P6 default set. Unknown and unfilled columns are dropped. */
export function chosenColumns(saved, gridId) {
  const g = GRIDS[gridId];
  if (!g) return [];
  const ok = new Set(g.columns.filter(c => c.fill).map(c => c.id));
  const ids = Array.isArray(saved) && saved.length ? saved : g.defaults;
  const out = ids.filter(id => ok.has(id));
  return out.length ? out : g.defaults.slice();
}
export function loadGridColumns(prefs, gridId, prefKey) {
  return chosenColumns(prefs ? prefs.get(prefKey || gridId, null) : null, gridId);
}
export function saveGridColumns(prefs, gridId, ids, prefKey) {
  prefs.set(prefKey || gridId, chosenColumns(ids, gridId));
}
/** Groups in catalogue order, each with the columns Solvarium can fill. */
export function columnGroups(gridId) {
  const out = [], seen = new Map();
  for (const c of offeredColumns(gridId)) {
    if (!seen.has(c.group)) { const g = { group: c.group, columns: [] }; seen.set(c.group, g); out.push(g); }
    seen.get(c.group).columns.push(c);
  }
  return out;
}
