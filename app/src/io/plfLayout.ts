// P6 layout (.plf) → Solvarium layout (P6BP-302, 303). Pure: no DOM.
// Reads a parsePlf doc. Every pair this module does not use is listed in unmapped
// ({ path, key }) and stays on source, which is the same doc so a later export can
// change only the keys it understands.
import { findNode, getPair, setPair, writePlfBytes } from './plf.ts';
import type { PlfDoc, PlfNode } from './plf.ts';

type PlfParenDoc = Extract<PlfDoc, { kind: 'paren' }>;

export interface PlfColumn {
  field: string;
  key: string | null;
  width: number | null;
  title: string;
  unknown: boolean;
}

export interface PlfGroupField {
  table: string;
  join: string;
  type: string;
  sort: string;
  show: string;
  maxLevel: number | null;
}

export interface PlfSortField {
  field: string;
  key: string | null;
  dir: 'asc' | 'desc';
}

export interface PlfBarFilter {
  filter: string;
  field: string;
  op: string;
  arg: string;
}

export interface PlfBar {
  name: string;
  path: string;
  startField: string;
  endField: string;
  percentField: string;
  summary: boolean;
  hide: boolean;
  showCollapsed: boolean;
  row: number | null;
  shape: number | null;
  pattern: number | null;
  color: string;
  startShape: number | null;
  endShape: number | null;
  startColor: string;
  endColor: string;
  labels: Array<{ field: string; position: string }>;
  filters: PlfBarFilter[];
  kind?: string;
}

export interface PlfGridColumn {
  field: string;
  width?: number | null;
  title: string;
}

export interface PlfUdfDetails {
  hideEmpty: boolean | null;
  columns: PlfGridColumn[];
  widths: Record<string, string | number>;
}

export interface PlfSummaryDetails {
  cost: Record<string, string | number>;
  dates: Record<string, string | number>;
}

export interface PlfDetails {
  tabs: Array<{ p6: string; id: string | null; width: string }>;
  unknownTabs: string[];
  active: string | null;
  activeP6: string;
  showBottom: boolean;
  position: { x: number | null; y: number | null };
  rect: Record<string, string>;
  bottomWindow: string;
  grids: Record<string, PlfGridColumn[]>;
  udf: PlfUdfDetails | null;
  summary: PlfSummaryDetails | null;
}

export interface PlfLayout {
  name: string;
  columns: PlfColumn[];
  unknownColumns: PlfColumn[];
  group: {
    fields: PlfGroupField[];
    totals: boolean | null;
    indent: boolean | null;
    show: string;
    sort: PlfSortField[];
    bands: string[];
    bandColors: boolean | null;
    bandPalette: string;
    structure: string;
  };
  filter: {
    table: string;
    combine: string;
    name: string;
    id: string;
    criteria: Array<{ table: string; field: string; op: string; arg1: string; arg2: string }>;
  };
  bars: PlfBar[];
  timescale: {
    lineCount: number | null;
    start: string;
    major: string;
    minor: string;
    ordinal: string;
    ordinalStart: string;
    dateScale: string;
  };
  table: { font: string; size: string; style: string; rowHeight: number | null };
  details: PlfDetails;
  unmapped: Array<{ path: string; key: string }>;
  source?: PlfDoc | null;
  error?: string;
  offset?: number;
}

export interface PlfLayoutError {
  error: string;
  offset: number;
  source: PlfDoc | null;
  unmapped: Array<{ path: string; key: string }>;
}

export interface PlfBarSettings {
  barColors: Record<string, string> | null;
  showCompared?: boolean;
  showMilestones?: boolean;
  showGroupBars?: boolean;
}

// Activity-table fields the Gantt can fill. Anything else is an unknown column.
const FIELD: Record<string, string> = {
  task_code: 'id', task_name: 'name', start_date: 'sd', end_date: 'fd',
  target_drtn_hr_cnt: 'dur', remain_drtn_hr_cnt: 'remain', sched_complete_pct: 'schedPct',
  total_float_hr_cnt: 'tf', target_cost: 'budgCost', act_work_qty: 'actLabor',
  role_list: 'roles', resource_list: 'resources',
};
const SORT_KEY: Record<string, string> = {
  task_code: 'id', task_name: 'name', target_drtn_hr_cnt: 'dur',
  start_date: 'sd', end_date: 'fd', total_float_hr_cnt: 'tf',
};
// P6 Activity Details sheet name → tab id (p6-bottom-panel-static.md §2).
const TABS: Record<string, string> = {
  tbsGeneral: 'general', tbsTaskDate: 'status', tbsTaskActv: 'codes', tbsTaskRsrc: 'resources',
  tbsLeanTask: 'tasks', tbsProjCost: 'expenses', tbsTaskPred: 'preds', tbsTaskSucc: 'succs',
  tbsTaskMemo: 'notebook', tbsTaskDocs: 'wpdocs', tbsTaskProc: 'steps', tbsTaskNote: 'feedback',
  tbsDiscussion: 'discussion', tbsTaskSumm: 'summary', tbsTaskExpedition: 'cmdocs',
  tbsRelationships: 'relationships', tbsTaskRisks: 'risks', tbsUdf: 'udf',
};
const GRID: Record<string, string> = {
  TaskRsrcColumns: 'resources', TaskPredColumns: 'preds', TaskSuccColumns: 'succs',
  TaskProcColumns: 'steps', ProjCostColumns: 'expenses', TaskExpeditionColumns: 'cmdocs',
  TaskRelatPredColumns: 'relPred', TaskRelatSuccColumns: 'relSucc', TaskRiskColumns: 'risks',
};
const SHOW: Record<string, string> = { V: 'name', B: 'both', C: 'code' };
// Same colours as analysis/gantt/groupSort.js (P6 default and Classic WBS pastels).
const PASTEL = ['#D0FFD0', '#D0FFFF', '#D0D0FF', '#FFD0FF', '#FFFFD0'];
const P6BAND = ['#0000FF', '#80FF80', '#FFFF00', '#0000FF', '#FF0000', '#80FFFF', '#FF80FF', '#FFFF80', '#000000'];
// P6 DateRange major / minor unit codes → the Gantt's two header rows (P6BP-235).
const TS_UNIT: Record<string, string> = { Y: 'year', Q: 'quarter', M: 'month', W: 'week', D: 'day' };
const TS_CODE: Record<string, string> = { year: 'Y', quarter: 'Q', month: 'M', week: 'W', day: 'D' };
// P6 bars whose colour the Gantt can draw per kind (P6BP-235).
const BAR_COLOR = new Set(['normal', 'critical', 'actual', 'baseline', 'summary', 'milestone', 'float']);

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function colorHex(v: unknown): string {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return '';
  const u = n >>> 0;
  const h = (x: number): string => x.toString(16).padStart(2, '0');
  return ('#' + h(u & 255) + h((u >> 8) & 255) + h((u >> 16) & 255)).toUpperCase();
}

function paletteName(hex: string[]): string {
  const prefix = (pal: string[]): boolean => hex.length > 0 && hex.slice(0, Math.min(hex.length, pal.length)).every((c, i) => c === pal[i]);
  if (prefix(PASTEL)) return 'pastel';
  if (prefix(P6BAND)) return 'p6';
  return '';
}

function blank(): PlfLayout {
  return {
    name: '', columns: [], unknownColumns: [],
    group: { fields: [], totals: null, indent: null, show: '', sort: [], bands: [], bandColors: null, bandPalette: '', structure: '' },
    filter: { table: '', combine: '', name: '', id: '', criteria: [] },
    bars: [],
    timescale: { lineCount: null, start: '', major: '', minor: '', ordinal: '', ordinalStart: '', dateScale: '' },
    table: { font: '', size: '', style: '', rowHeight: null },
    details: { tabs: [], unknownTabs: [], active: null, activeP6: '', showBottom: false, position: { x: null, y: null }, rect: {}, bottomWindow: '', grids: {}, udf: null, summary: null },
    unmapped: [],
  };
}

// The bar a P6 node draws: fields, not names (the names are free text; the corpus has "Float bar" and "Float Bar").
function barKind(b: PlfBar): string {
  const s = b.startField, e = b.endField;
  const has = (field: string, arg?: string, op?: string): boolean => (b.filters || []).some(f => f.field === field && (!arg || f.arg === arg) && (!op || f.op === op));
  if (b.summary) return 'summary';
  if (has('task_type', 'TT_LOE')) return 'loe';
  if (s === 'act_start_date') return 'actual';
  if (s === 'restart_date' || s === 'reend_date') return has('critical_flag', 'Y', '=') ? 'critical' : 'remaining';
  if (/^(target|base)_/.test(s) || /_base_start_date$/.test(s)) return 'baseline';
  if (s === 'late_end_date' || e === 'late_end_date') return 'float';
  if (b.shape == null && b.startShape === 4 && b.endShape === 4) return 'milestone';
  if (b.percentField) return 'percent';
  return '';
}

/** A parsed .plf as a layout description. `source` is the doc. Unmapped pairs are { path, key }. */
export function layoutFromPlf(doc: (PlfDoc & { error?: string; offset?: number }) | null | undefined): PlfLayout | PlfLayoutError {
  if (!doc || typeof doc !== 'object') return { error: 'expected a layout', offset: 0, source: null, unmapped: [] };
  if (doc.error) return { error: doc.error, offset: doc.offset || 0, source: doc, unmapped: [] };
  const out = blank();
  out.source = doc;
  if (doc.kind === 'xml' || !doc.root || !doc.root.pairs) return out;

  const mapped = new Set<string>();
  const take = (node: PlfNode | null | undefined, path: string, key: string): string | null | undefined => {
    if (!node) return undefined;
    const v = getPair(node, key);
    if (v !== undefined) mapped.add(path + '\0' + key);
    return v;
  };
  const found: Record<string, { node: PlfNode; path: string }> = {};
  const grids: Array<{ id: string; node: PlfNode; path: string }> = [];
  const visit = (node: PlfNode, path: string) => {
    const label = node.label || '';
    if (path === 'TaskView/Columns' || path === 'Columns') found.columns = { node, path };
    else if (path === 'TaskView/GroupSortBy') found.group = { node, path };
    else if (path === 'TaskView/Filter') found.filter = { node, path };
    else if (path === 'TaskView/GanttSettings/GanttBars') found.bars = { node, path };
    else if (path === 'TaskView/GridSettings/DataStyle') found.font = { node, path };
    else if (path === 'Settings') found.settings = { node, path };
    else if (path === 'TaskTabs') found.tabs = { node, path };
    else if (path === 'DateRange') found.range = { node, path };
    else if (path === 'DateSettings' && !found.dateSettings) found.dateSettings = { node, path };
    else if (label === 'UDFTAB' && !found.udf && !path.includes('PageSetup')) found.udf = { node, path };
    else if (label === 'SummaryTab' && !found.summary && !path.includes('PageSetup')) found.summary = { node, path };
    else if (GRID[label] && !path.includes('PageSetup') && !grids.some(g => g.id === GRID[label])) grids.push({ id: GRID[label], node, path });
    for (const c of node.children || []) visit(c, path ? path + '/' + c.label : c.label);
  };
  visit(doc.root, '');

  out.name = take(doc.root, '', 'view_name') || '';

  if (found.columns) {
    for (const c of found.columns.node.children || []) {
      const p = found.columns.path + '/' + c.label;
      const width = num(take(c, p, 'width'));
      const title = take(c, p, 'column_title') || '';
      const key = FIELD[c.label] || null;
      const col: PlfColumn = { field: c.label, key, width, title, unknown: !key };
      out.columns.push(col);
      if (!key) out.unknownColumns.push(col);
    }
  }

  if (found.group) {
    const g = found.group.node, gp = found.group.path;
    const tot = take(g, gp, 'show_group_totals');
    const shrink = take(g, gp, 'shrink_vertical_bands');
    out.group.totals = tot === undefined ? null : tot === 'Y';
    out.group.indent = shrink === undefined ? null : shrink !== 'Y';
    const gb = (g.children || []).find(c => c.label === 'GroupBys');
    if (gb) for (const item of gb.children || []) {
      const p = gp + '/GroupBys/' + item.label;
      const show = SHOW[take(item, p, 'show_code_value') || ''] || '';
      out.group.fields.push({
        table: take(item, p, 'table_name') || '',
        join: take(item, p, 'join_path') || '',
        type: take(item, p, 'groupby_type') || '',
        sort: (take(item, p, 'sort_type') || '').toLowerCase(),
        show, maxLevel: num(take(item, p, 'max_level')),
      });
    }
    const sb = (g.children || []).find(c => c.label === 'SortBys');
    if (sb) for (const item of sb.children || []) {
      const p = gp + '/SortBys/' + item.label;
      const field = take(item, p, 'source_field') || '';
      const dir = (take(item, p, 'sort_type') || 'ASC').toLowerCase();
      out.group.sort.push({ field, key: SORT_KEY[field] || null, dir: dir === 'desc' ? 'desc' : 'asc' });
    }
    const lv = (g.children || []).find(c => c.label === 'Levels');
    if (lv) for (const item of lv.children || []) {
      const p = gp + '/Levels/' + item.label;
      const hex = colorHex(take(item, p, 'back_color'));
      if (hex) out.group.bands.push(hex);
    }
    const first = out.group.fields[0];
    out.group.structure = first && first.join === 'PROJWBS' ? 'wbs' : '';
    out.group.show = (first && first.show) || '';
    out.group.bandPalette = paletteName(out.group.bands);
    out.group.bandColors = out.group.bandPalette ? true : (out.group.bands.length ? null : false);
  }

  if (found.filter) {
    const f = found.filter.node, fp = found.filter.path;
    out.filter.table = take(f, fp, 'table_name') || '';
    out.filter.combine = take(f, fp, 'source_field') || '';
    out.filter.name = take(f, fp, 'filter_name') || '';
    out.filter.id = take(f, fp, 'filter_id') || '';
    const items = (node: PlfNode, path: string) => {
      for (const c of node.children || []) {
        const p = path + '/' + c.label;
        if (c.label === 'Filter') { items(c, p); continue; }
        if (!/^Item\d+$/.test(c.label)) continue;
        out.filter.criteria.push({
          table: take(c, p, 'table_name') || '', field: take(c, p, 'source_field') || '',
          op: take(c, p, 'op') || '', arg1: take(c, p, 'arg1') || '', arg2: take(c, p, 'arg2') ?? '',
        });
      }
    };
    items(f, fp);
  }

  if (found.bars) {
    for (const bar of found.bars.node.children || []) {
      const p = found.bars.path + '/' + bar.label;
      const kid = (l: string): PlfNode | undefined => (bar.children || []).find(c => c.label === l);
      const mid = kid('MidRect'), st = kid('StartPoint'), en = kid('EndPoint'), labels = kid('Labels'), list = kid('FilterList');
      const filters: PlfBarFilter[] = [];
      const items = (node: PlfNode, path: string) => {
        for (const c of node.children || []) {
          const cp = path + '/' + c.label;
          const field = take(c, cp, 'source_field');
          if (field !== undefined && field !== 'bool_or' && field !== 'bool_and') filters.push({ filter: take(c, cp, 'filter_name') || '', field: field || '', op: take(c, cp, 'op') || '', arg: take(c, cp, 'arg1') || '' });
          items(c, cp);
        }
      };
      if (list) items(list, p + '/FilterList');
      const rec: PlfBar = {
        name: bar.label, path: p,
        startField: take(bar, p, 'start_source_field') || '',
        endField: take(bar, p, 'end_source_field') || '',
        percentField: take(bar, p, 'percent_source_field') || '',
        summary: take(bar, p, 'summary') === 'Y',
        hide: take(bar, p, 'hide') === 'Y',
        showCollapsed: take(bar, p, 'show_collapsed') === 'Y',
        row: num(take(bar, p, 'row_position')),
        shape: mid ? num(take(mid, p + '/MidRect', 'shape')) : null,
        pattern: mid ? num(take(mid, p + '/MidRect', 'brush_style')) : null,
        color: (mid && colorHex(take(mid, p + '/MidRect', 'color'))) || '',
        startShape: st ? num(take(st, p + '/StartPoint', 'shape')) : null,
        endShape: en ? num(take(en, p + '/EndPoint', 'shape')) : null,
        startColor: (st && colorHex(take(st, p + '/StartPoint', 'color'))) || '',
        endColor: (en && colorHex(take(en, p + '/EndPoint', 'color'))) || '',
        labels: (labels && labels.children || []).map(c => ({ field: c.label, position: take(c, p + '/Labels/' + c.label, 'position') || '' })),
        filters,
      };
      rec.kind = barKind(rec);
      out.bars.push(rec);
    }
  }

  const range = found.range || found.dateSettings;
  if (range) {
    const d = range.node, dp = range.path;
    const ts = (d.children || []).find(c => c.label === 'timescale');
    const tp = dp + '/timescale';
    out.timescale = {
      lineCount: num(ts && take(ts, tp, 'line_count')),
      start: take(d, dp, 'start_date') || '',
      major: (ts && take(ts, tp, 'major_date_unit')) || take(d, dp, 'major_date_unit') || '',
      minor: (ts && take(ts, tp, 'minor_date_unit')) || take(d, dp, 'minor_date_unit') || '',
      ordinal: take(d, dp, 'ordinal_unit') || '',
      ordinalStart: take(d, dp, 'ordinal_start_date') || '',
      dateScale: take(d, dp, 'date_scale') || '',
    };
  }

  if (found.font) {
    const n = found.font.node, p = found.font.path;
    out.table = {
      font: take(n, p, 'font_name') || '', size: take(n, p, 'size') || '',
      style: take(n, p, 'style') ?? '', rowHeight: num(take(n, p, 'row_height')),
    };
  }

  const det = out.details;
  if (found.settings) {
    const n = found.settings.node, p = found.settings.path;
    det.activeP6 = take(n, p, 'active_tab') || '';
    det.active = TABS[det.activeP6] || null;
    det.showBottom = take(n, p, 'show_bottom') === 'Y';
    det.position = { x: num(take(n, p, 'position_x')), y: num(take(n, p, 'position_y')) };
    det.bottomWindow = take(n, p, 'bottom_window') || '';
  }
  if (found.tabs) {
    const n = found.tabs.node, p = found.tabs.path;
    det.rect = {
      left: take(n, p, 'left') || '', top: take(n, p, 'top') || '',
      width: take(n, p, 'width') || '', height: take(n, p, 'height') || '',
    };
    for (const c of n.children || []) {
      const cp = p + '/' + c.label;
      const id = TABS[c.label] || null;
      const tab = { p6: c.label, id, width: take(c, cp, 'width') ?? '' };
      det.tabs.push(tab);
      if (!id) det.unknownTabs.push(c.label);
    }
  }
  for (const g of grids) {
    det.grids[g.id] = (g.node.children || []).filter(c => !GRID[c.label]).map(c => {
      const p = g.path + '/' + c.label;
      return { field: c.label, width: num(take(c, p, 'width')), title: take(c, p, 'column_title') || '' };
    });
  }
  if (found.udf) {
    const n = found.udf.node, p = found.udf.path;
    const widthsN = (n.children || []).find(c => c.label === 'COLUMNWIDTH');
    const colsN = (n.children || []).find(c => c.label === 'COLUMNS');
    const widths: Record<string, string> = {};
    if (widthsN) for (const [k, v] of widthsN.pairs || []) { widths[k] = v ?? ''; mapped.add(p + '/COLUMNWIDTH\0' + k); }
    const columns: PlfGridColumn[] = [];
    if (colsN) {
      for (const [k, v] of colsN.pairs || []) { columns.push({ title: k, field: v ?? '' }); mapped.add(p + '/COLUMNS\0' + k); }
      for (const c of colsN.children || []) {
        const cp = p + '/COLUMNS/' + c.label;
        columns.push({ field: c.label, width: num(take(c, cp, 'width')), title: take(c, cp, 'column_title') || '' });
      }
    }
    det.udf = { hideEmpty: take(n, p, 'HIDEEMPTY') === 'Y', columns, widths };
  }
  if (found.summary) {
    const n = found.summary.node, p = found.summary.path;
    const cost = (n.children || []).find(c => c.label === 'CostColumnWidths');
    const dates = (n.children || []).find(c => c.label === 'DateColumnWidths');
    const pairs = (node: PlfNode | undefined, path: string): Record<string, string> => {
      const o: Record<string, string> = {};
      if (node) for (const [k, v] of node.pairs || []) { o[k] = v ?? ''; mapped.add(path + '\0' + k); }
      return o;
    };
    det.summary = { cost: pairs(cost, p + '/CostColumnWidths'), dates: pairs(dates, p + '/DateColumnWidths') };
  }

  const unmapped: Array<{ path: string; key: string }> = [];
  const rest = (node: PlfNode, path: string) => {
    for (const [k] of node.pairs || []) if (!mapped.has(path + '\0' + k)) unmapped.push({ path, key: k });
    for (const c of node.children || []) rest(c, path ? path + '/' + c.label : c.label);
  };
  rest(doc.root, '');
  out.unmapped = unmapped;
  return out;
}

/** The Gantt bar settings a layout carries (P6BP-235): the per-kind colours of the shown bars and the bar layers they switch. */
export function barSettingsFromPlf(layout: Partial<PlfLayout> | null | undefined): PlfBarSettings {
  const bars = (layout && layout.bars) || [];
  const colors: Record<string, string> = {};
  for (const b of bars) {
    const kind = b.kind === 'remaining' ? 'normal' : b.kind;
    if (!kind || b.hide || !BAR_COLOR.has(kind) || colors[kind]) continue;
    const c = kind === 'milestone' ? (b.startColor || b.endColor) : b.color;
    if (c) colors[kind] = c;
  }
  const has = (k: string): boolean => bars.some(b => b.kind === k), shown = (k: string): boolean => bars.some(b => b.kind === k && !b.hide);
  const out: PlfBarSettings = { barColors: Object.keys(colors).length ? colors : null };
  if (has('baseline')) out.showCompared = shown('baseline');
  if (has('milestone')) out.showMilestones = shown('milestone');
  if (has('summary')) out.showGroupBars = shown('summary');
  return out;
}

/** The two timescale rows a layout names (P6BP-235); null when the file has none. */
export function timescaleSettingsFromPlf(layout: Partial<PlfLayout> | null | undefined): { major?: string; minor?: string } | null {
  const t = (layout && layout.timescale) || { major: '', minor: '' };
  const major = TS_UNIT[t.major], minor = TS_UNIT[t.minor];
  return major || minor ? { ...(major ? { major } : {}), ...(minor ? { minor } : {}) } : null;
}

/** The same patch shape p6LayoutPatch returns: columns, widths, grouping, bands, sort, Activity Details. */
export function layoutPatchFromPlf(layout: PlfLayout | PlfLayoutError | null | undefined): Record<string, any> | null {
  if (!layout || layout.error) return null;
  const lay = layout as PlfLayout;
  const cols = (lay.columns || []).filter((c): c is PlfColumn & { key: string } => !!c.key);
  const colW: Record<string, number> = {};
  for (const c of cols) if (c.width != null) colW[c.key] = c.width;
  const g = lay.group || ({} as PlfLayout['group']);
  const sort = (g.sort && g.sort[0]) || ({} as Partial<PlfSortField>);
  const d = lay.details || ({} as PlfDetails);
  const ids = (d.tabs || []).map(t => t.id).filter((id): id is string => !!id);
  const gantt: Record<string, any> = { layCols: cols.map(c => c.key), colW, view: 'act', layoutId: 'plf' };
  if (g.structure === 'wbs') { gantt.structure = 'wbs'; gantt.wbs = true; }
  if (sort.key) { gantt.sortKey = sort.key; gantt.sortDir = sort.dir || 'asc'; }
  if (g.totals != null) gantt.groupTotals = g.totals;
  if (g.show) gantt.groupShow = g.show;
  if (g.bandPalette) { gantt.bandColors = true; gantt.bandPalette = g.bandPalette; }
  else if (g.bandColors === false) gantt.bandColors = false;
  if (lay.table && lay.table.rowHeight && lay.table.rowHeight > 0) gantt.rowH = Math.round(lay.table.rowHeight);
  const bs = barSettingsFromPlf(lay);
  gantt.barColors = bs.barColors;
  if (bs.showCompared !== undefined) gantt.showCompared = bs.showCompared;
  if (bs.showMilestones !== undefined) gantt.showMilestones = bs.showMilestones;
  if (bs.showGroupBars !== undefined) gantt.showGroupBars = bs.showGroupBars;
  gantt.timescale = timescaleSettingsFromPlf(lay);
  const bottom = d.showBottom
    ? { open: true, panel: 'p6', tab: d.active || ids[0] || 'general', max: false, ...(ids.length ? { display: ids } : {}) }
    : { open: false };
  return {
    id: 'plf', tab: 'gantt',
    ribbon: { collapsed: true },
    bottom,
    gantt,
    details: { udf: d.udf || null, grids: d.grids || {}, summary: d.summary || null },
  };
}

const REV_FIELD: Record<string, string> = Object.fromEntries(Object.entries(FIELD).map(([k, v]) => [v, k]));
const REV_SORT: Record<string, string> = Object.fromEntries(Object.entries(SORT_KEY).map(([k, v]) => [v, k]));
const REV_TAB: Record<string, string> = Object.fromEntries(Object.entries(TABS).map(([k, v]) => [v, k]));
const GRID_LABEL: Record<string, string> = Object.fromEntries(Object.entries(GRID).map(([k, v]) => [v, k]));
const SHOW_REV: Record<string, string> = { name: 'V', both: 'B', code: 'C' };
const TITLES: Record<string, string> = {
  task_code: 'Activity ID', task_name: 'Activity Name', start_date: 'Start', end_date: 'Finish',
  target_drtn_hr_cnt: 'Planned Duration', remain_drtn_hr_cnt: 'Remaining Duration',
};
// Solvarium grid id for a P6 column field. Unmapped fields stay in the file and are not shown.
const GRID_APPLY: Record<string, { pref: string; catalogue: string }> = {
  resources: { pref: 'resources', catalogue: 'resources' },
  preds: { pref: 'predecessors', catalogue: 'predecessors' },
  succs: { pref: 'successors', catalogue: 'successors' },
  relPred: { pref: 'rel-pred', catalogue: 'relationships' },
  relSucc: { pref: 'rel-succ', catalogue: 'relationships' },
};
const GRID_FIELD: Record<string, Record<string, string>> = {
  resources: { rsrc_id: 'rsrcName', rsrc_name: 'rsrcName', role_id: 'role' },
  predecessors: { task_code: 'actId', task_name: 'actName', pred_type: 'type', lag_hr_cnt: 'lag' },
  successors: { task_code: 'actId', task_name: 'actName', pred_type: 'type', lag_hr_cnt: 'lag' },
  relationships: { task_code: 'actId', task_name: 'actName', pred_type: 'type', lag_hr_cnt: 'lag' },
};

function sameNum(a: unknown, b: unknown): boolean {
  const x = Number(a), y = Number(b);
  if (Number.isFinite(x) && Number.isFinite(y)) return x === y;
  return String(a ?? '') === String(b ?? '');
}

function node(label: string, pairs: Array<[string, unknown]>, children?: PlfNode[], num = '0'): PlfNode {
  return { num, label, pairs: (pairs || []).map(([k, v]) => [k, v == null ? '' : String(v)]), children: children || [] };
}

function cloneNode(n: PlfNode): PlfNode {
  return {
    num: n.num, label: n.label, labelRaw: n.labelRaw,
    pairs: (n.pairs || []).map(p => p.slice() as [string, string]),
    rawKeys: n.rawKeys && n.rawKeys.slice(),
    rawVals: n.rawVals && n.rawVals.slice(),
    children: (n.children || []).map(cloneNode),
  };
}

function cloneDoc(doc: PlfParenDoc): PlfParenDoc {
  return { kind: 'paren', nul: doc.nul, crlf: doc.crlf, encoding: doc.encoding, root: cloneNode(doc.root) };
}

function findLabel(root: PlfNode | null, label: string): PlfNode | null {
  let hit: PlfNode | null = null;
  const walk = (n: PlfNode | null, inPage: boolean) => {
    if (hit || !n) return;
    const page = inPage || n.label === 'PageSetup';
    if (!page && n !== root && n.label === label) { hit = n; return; }
    for (const c of n.children || []) walk(c, page);
  };
  walk(root, false);
  return hit;
}

function hexToP6(hex: unknown): string {
  const h = String(hex || '').replace('#', '');
  if (h.length < 6) return '';
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  if (![r, g, b].every(n => Number.isFinite(n))) return '';
  return String((r | (g << 8) | (b << 16)) >>> 0);
}

function put(n: PlfNode | null | undefined, key: string, value: unknown): void {
  if (!n) return;
  const next = value == null ? '' : String(value);
  if (getPair(n, key) === next) return;
  setPair(n, key, next);
}

function applyWidths(doc: PlfParenDoc, layout: Partial<PlfLayout>, colW: Record<string, unknown> | undefined): void {
  if (!colW) return;
  for (const [key, width] of Object.entries(colW)) {
    if (width == null || width === '') continue;
    const col = (layout.columns || []).find(c => c.key === key);
    const field = (col && col.field) || REV_FIELD[key];
    if (!field) continue;
    const child = findNode(doc.root, 'TaskView/Columns/' + field) || findNode(doc.root, 'Columns/' + field);
    if (!child || sameNum(getPair(child, 'width'), width)) continue;
    setPair(child, 'width', String(width));
  }
}

function applyColumnOrder(doc: PlfParenDoc, layout: Partial<PlfLayout>, layCols: string[] | undefined): void {
  if (!Array.isArray(layCols)) return;
  const known = (layout.columns || []).filter(c => c.key).map(c => c.key);
  if (known.length === layCols.length && known.every((k, i) => k === layCols[i])) return;
  const parent = findNode(doc.root, 'TaskView/Columns') || findLabel(doc.root, 'Columns');
  if (!parent) return;
  const want = new Set(layCols.map(k => REV_FIELD[k]).filter(Boolean));
  const by = new Map((parent.children || []).map(c => [c.label, c]));
  const ordered: PlfNode[] = [];
  for (const key of layCols) {
    const field = REV_FIELD[key];
    if (!field) continue;
    ordered.push(by.get(field) || node(field, [['width', ''], ['column_title', TITLES[field] || '']]));
  }
  for (const c of parent.children || []) if (!want.has(c.label)) ordered.push(c);
  parent.children = ordered;
}

function applyGroup(doc: PlfParenDoc, layout: Partial<PlfLayout>, gantt: Record<string, any> | undefined): void {
  if (!gantt) return;
  const g = layout.group || ({} as Partial<PlfLayout['group']>);
  const gs = findNode(doc.root, 'TaskView/GroupSortBy');
  if (gs && typeof gantt.groupTotals === 'boolean' && gantt.groupTotals !== g.totals) put(gs, 'show_group_totals', gantt.groupTotals ? 'Y' : 'N');
  if (gantt.groupShow && gantt.groupShow !== g.show) {
    const code = SHOW_REV[gantt.groupShow];
    if (code) put(findNode(doc.root, 'TaskView/GroupSortBy/GroupBys/Item1'), 'show_code_value', code);
  }
  if (gantt.structure === 'wbs' && g.structure !== 'wbs') put(findNode(doc.root, 'TaskView/GroupSortBy/GroupBys/Item1'), 'join_path', 'PROJWBS');
  if (gantt.sortKey && REV_SORT[gantt.sortKey]) {
    const cur = (g.sort && g.sort[0]) || ({} as Partial<PlfSortField>);
    const item = findNode(doc.root, 'TaskView/GroupSortBy/SortBys/Item1');
    if (item) {
      if (cur.key !== gantt.sortKey) put(item, 'source_field', REV_SORT[gantt.sortKey]);
      const dir = (gantt.sortDir || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
      if (String(getPair(item, 'sort_type') || 'ASC').toLowerCase() !== dir.toLowerCase()) put(item, 'sort_type', dir);
    }
  }
  if (gantt.bandPalette && gantt.bandPalette !== g.bandPalette) {
    const pal = gantt.bandPalette === 'pastel' ? PASTEL : gantt.bandPalette === 'p6' ? P6BAND : null;
    const levels = findNode(doc.root, 'TaskView/GroupSortBy/Levels');
    if (pal && levels) (levels.children || []).forEach((item, i) => put(item, 'back_color', hexToP6(pal[Math.min(i, pal.length - 1)])));
  }
}

function applyTabs(doc: PlfParenDoc, layout: Partial<PlfLayout>, bottom: Record<string, any> | undefined): void {
  if (!bottom) return;
  const d = layout.details || ({} as Partial<PlfDetails>);
  const settings = findLabel(doc.root, 'Settings');
  if (typeof bottom.open === 'boolean' && bottom.open !== !!d.showBottom) put(settings, 'show_bottom', bottom.open ? 'Y' : 'N');
  if (bottom.tab && REV_TAB[bottom.tab] && d.active !== bottom.tab) put(settings, 'active_tab', REV_TAB[bottom.tab]);
  if (!Array.isArray(bottom.display)) return;
  const curIds = (d.tabs || []).map(t => t.id).filter(Boolean);
  if (curIds.length === bottom.display.length && curIds.every((id, i) => id === bottom.display[i])) return;
  const tabs = findLabel(doc.root, 'TaskTabs');
  if (!tabs) return;
  const by = new Map((tabs.children || []).map(c => [c.label, c]));
  const next: PlfNode[] = [];
  const used = new Set<string>();
  for (const id of bottom.display) {
    const p6 = REV_TAB[id];
    if (!p6) continue;
    used.add(p6);
    next.push(by.get(p6) || node(p6, [['width', '']]));
  }
  for (const c of tabs.children || []) if (!used.has(c.label)) next.push(c);
  tabs.children = next;
}

function applyUdf(doc: PlfParenDoc, cur: PlfUdfDetails | null | undefined, next: PlfUdfDetails | null | undefined): void {
  if (!next) return;
  const n = findLabel(doc.root, 'UDFTAB');
  if (!n) return;
  const prev = cur || { hideEmpty: null, columns: [], widths: {} };
  if (typeof next.hideEmpty === 'boolean' && next.hideEmpty !== prev.hideEmpty) put(n, 'HIDEEMPTY', next.hideEmpty ? 'Y' : 'N');
  const widths = (n.children || []).find(c => c.label === 'COLUMNWIDTH');
  if (widths && next.widths) for (const [k, v] of Object.entries(next.widths)) {
    if (prev.widths && String(prev.widths[k]) === String(v)) continue;
    put(widths, k, v);
  }
  const cols = (n.children || []).find(c => c.label === 'COLUMNS');
  if (cols && Array.isArray(next.columns)) for (const c of next.columns) {
    if (!c.title) continue;
    const old = (prev.columns || []).find(x => x.title === c.title);
    if (old && old.field === c.field) continue;
    put(cols, c.title, c.field || '');
  }
}

function applyGrids(doc: PlfParenDoc, cur: Record<string, PlfGridColumn[]> | undefined, next: Record<string, PlfGridColumn[]> | undefined): void {
  if (!next) return;
  for (const [id, cols] of Object.entries(next)) {
    if (!Array.isArray(cols)) continue;
    const label = GRID_LABEL[id];
    const n = label && findLabel(doc.root, label);
    if (!n) continue;
    const prev = (cur && cur[id]) || [];
    for (const c of cols) {
      const old = prev.find(p => p.field === c.field);
      const child = (n.children || []).find(x => x.label === c.field);
      if (!child) continue;
      if (c.width != null && !(old && sameNum(old.width, c.width))) put(child, 'width', c.width);
      if (c.title && !(old && old.title === c.title)) put(child, 'column_title', c.title);
    }
  }
}

function applySummary(doc: PlfParenDoc, cur: PlfSummaryDetails | null | undefined, next: PlfSummaryDetails | null | undefined): void {
  if (!next) return;
  const n = findLabel(doc.root, 'SummaryTab');
  if (!n) return;
  const putBag = (label: string, bag: Record<string, string | number> | undefined, prev: Record<string, string | number> | undefined) => {
    const child = (n.children || []).find(c => c.label === label);
    if (!child || !bag) return;
    for (const [k, v] of Object.entries(bag)) {
      if (prev && String(prev[k]) === String(v)) continue;
      put(child, k, v);
    }
  };
  putBag('CostColumnWidths', next.cost, cur && cur.cost || undefined);
  putBag('DateColumnWidths', next.dates, cur && cur.dates || undefined);
}

function barNode(doc: PlfParenDoc, b: PlfBar): PlfNode | null {
  const segs = String(b.path || '').split('/');
  const parent = segs.length > 1 && findNode(doc.root, segs.slice(0, -1));
  return parent && (parent.children || []).find(c => c.label === b.name) || null;
}

// P6BP-235: write only the bar keys the Gantt changed (colour of a shown bar, the three bar layers it switches).
function applyBars(doc: PlfParenDoc, layout: Partial<PlfLayout>, gantt: Record<string, any> | undefined): void {
  if (!gantt) return;
  const bars = layout.bars || [], cur = barSettingsFromPlf(layout), next = gantt.barColors || null;
  for (const b of bars) {
    const kind = b.kind === 'remaining' ? 'normal' : b.kind;
    if (!kind || b.hide || !BAR_COLOR.has(kind)) continue;
    const had = cur.barColors && cur.barColors[kind], want = next && next[kind];
    if (!had || !want || want === had) continue;
    const n = barNode(doc, b), hex = hexToP6(want);
    if (!n || !hex) continue;
    const mid = (n.children || []).find(c => c.label === 'MidRect');
    if (mid) { put(mid, 'color', hex); continue; }
    for (const l of ['StartPoint', 'EndPoint']) { const p = (n.children || []).find(c => c.label === l); if (p) put(p, 'color', hex); }
  }
  const setHide = (kind: string, visible: boolean) => {
    const b = bars.find(x => x.kind === kind && (visible ? x.hide : !x.hide)) || bars.find(x => x.kind === kind);
    if (!b) return;
    const n = barNode(doc, b);
    if (n) put(n, 'hide', visible ? 'N' : 'Y');
  };
  if (typeof gantt.showCompared === 'boolean' && cur.showCompared !== undefined && gantt.showCompared !== cur.showCompared) setHide('baseline', gantt.showCompared);
  if (typeof gantt.showMilestones === 'boolean' && cur.showMilestones !== undefined && gantt.showMilestones !== cur.showMilestones) setHide('milestone', gantt.showMilestones);
  if (typeof gantt.showGroupBars === 'boolean' && cur.showGroupBars !== undefined && gantt.showGroupBars !== cur.showGroupBars) setHide('summary', gantt.showGroupBars);
}

// P6BP-235: write the two timescale rows into DateRange (the `timescale` child and the flat copy P6 keeps beside it).
function applyTimescale(doc: PlfParenDoc, layout: Partial<PlfLayout>, gantt: Record<string, any> | undefined): void {
  if (!gantt) return;
  const cur = timescaleSettingsFromPlf(layout), next = gantt.timescale && typeof gantt.timescale === 'object' ? gantt.timescale : null;
  if (!next) return;
  const range = findNode(doc.root, 'DateRange');
  if (!range) return;
  const ts = (range.children || []).find(c => c.label === 'timescale');
  for (const k of ['major', 'minor'] as const) {
    const code = TS_CODE[next[k]];
    if (!code || (cur && cur[k] === next[k])) continue;
    if (ts) put(ts, k + '_date_unit', code);
    put(range, k + '_date_unit', code);
  }
}

function applyState(doc: PlfParenDoc, layout: Partial<PlfLayout>, state: Record<string, any>): void {
  if (state.name != null && state.name !== (layout.name || '')) put(doc.root, 'view_name', state.name);
  const g = state.gantt || {};
  applyWidths(doc, layout, g.colW);
  applyColumnOrder(doc, layout, g.layCols);
  applyGroup(doc, layout, g);
  applyBars(doc, layout, g);
  applyTimescale(doc, layout, g);
  applyTabs(doc, layout, state.bottom);
  const det = layout.details || ({} as Partial<PlfDetails>);
  applyUdf(doc, det.udf, state.details && state.details.udf);
  applyGrids(doc, det.grids, state.details && state.details.grids);
  applySummary(doc, det.summary, state.details && state.details.summary);
}

function groupNode(gantt: Record<string, any> | undefined, layout: Partial<PlfLayout> | null | undefined): PlfNode | null {
  const g = (layout && layout.group) || ({} as Partial<PlfLayout['group']>);
  const gObj = gantt || {};
  const totals = typeof gObj.groupTotals === 'boolean' ? gObj.groupTotals : g.totals;
  const sortKey = gObj.sortKey || ((g.sort || [])[0] && g.sort![0].key) || '';
  const palette = gObj.bandPalette || g.bandPalette || '';
  if (totals == null && !sortKey && !palette && !gObj.groupShow) return null;
  const kids: PlfNode[] = [];
  if (gObj.groupShow) kids.push(node('GroupBys', [], [node('Item1', [['show_code_value', SHOW_REV[gObj.groupShow] || 'V']])]));
  if (sortKey && REV_SORT[sortKey]) {
    const dir = (gObj.sortDir || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
    kids.push(node('SortBys', [], [node('Item1', [['source_field', REV_SORT[sortKey]], ['sort_type', dir]])]));
  }
  if (palette === 'pastel' || palette === 'p6') {
    const pal = palette === 'pastel' ? PASTEL : P6BAND;
    kids.push(node('Levels', [], pal.slice(0, 3).map((hex, i) => node('Item' + (i + 1), [['back_color', hexToP6(hex)]]))));
  }
  return node('GroupSortBy', [['show_group_totals', totals ? 'Y' : 'N']], kids);
}

function minimalDoc(layout: Partial<PlfLayout> | null | undefined, state: Record<string, any> | undefined): PlfDoc {
  const g = (state && state.gantt) || {};
  const b = (state && state.bottom) || {};
  const det = (state && state.details) || (layout && layout.details) || {};
  const name = (state && state.name) || (layout && layout.name) || 'Layout';
  const layCols: string[] = g.layCols || ((layout && layout.columns) || []).filter(c => c.key).map(c => c.key!);
  const colW = g.colW || {};
  const cols = layCols.map(key => {
    const field = REV_FIELD[key];
    if (!field) return null;
    const from = ((layout && layout.columns) || []).find(c => c.key === key);
    const width = colW[key] != null ? colW[key] : (from && from.width);
    return node(field, [['width', width == null ? '' : String(width)], ['column_title', (from && from.title) || TITLES[field] || '']]);
  }).filter((x): x is PlfNode => x !== null);
  const taskKids: PlfNode[] = [node('Columns', [], cols)];
  const group = groupNode(g, layout);
  if (group) taskKids.push(group);
  const display: string[] = Array.isArray(b.display) ? b.display : (((layout && layout.details && layout.details.tabs) || []).map(t => t.id).filter((id): id is string => !!id));
  const tab = b.tab || (layout && layout.details && layout.details.active) || (display[0] || '');
  const open = typeof b.open === 'boolean' ? b.open : !!(layout && layout.details && layout.details.showBottom);
  const children: PlfNode[] = [
    node('TaskView', [], taskKids),
    node('Settings', [['active_tab', REV_TAB[tab] || ''], ['show_bottom', open ? 'Y' : 'N']]),
    node('TaskTabs', [], display.map(id => (REV_TAB[id] ? node(REV_TAB[id], [['width', '']]) : null)).filter((x): x is PlfNode => x !== null)),
  ];
  for (const [id, list] of Object.entries((det.grids || {}) as Record<string, PlfGridColumn[]>)) {
    const label = GRID_LABEL[id];
    if (!label || !Array.isArray(list)) continue;
    children.push(node(label, [], list.map(c => node(c.field || 'col', [['width', c.width == null ? '' : String(c.width)], ['column_title', c.title || '']]))));
  }
  if (det.udf) {
    children.push(node('UDFTAB', [['HIDEEMPTY', det.udf.hideEmpty ? 'Y' : 'N']], [
      node('COLUMNWIDTH', Object.entries(det.udf.widths || {})),
      node('COLUMNS', (det.udf.columns || []).filter((c: PlfGridColumn) => c.title).map((c: PlfGridColumn): [string, string] => [c.title, c.field || ''])),
    ]));
  }
  if (det.summary) {
    children.push(node('SummaryTab', [], [
      node('CostColumnWidths', Object.entries(det.summary.cost || {})),
      node('DateColumnWidths', Object.entries(det.summary.dates || {})),
    ]));
  }
  return {
    kind: 'paren', nul: false, crlf: true, encoding: 'cp1252',
    root: node('ViewSettings', [
      ['view_name', name], ['view_type', 'VP_ACT'], ['app_name', 'ORIONVDBENGINE'], ['product_id', 'orion'],
    ], children, '50000000'),
  };
}

/** Bytes of the layout. With a source, only keys Solvarium changed are written. Without one, a ViewSettings root P6 can read. */
export function plfFromLayout(layout: Partial<PlfLayout> | null | undefined, state?: Record<string, any>): Uint8Array {
  const src = layout && layout.source;
  if (src && !src.error && src.kind === 'xml') return writePlfBytes(src);
  if (!src || src.error || src.kind !== 'paren' || !src.root) return writePlfBytes(minimalDoc(layout, state));
  const doc = state ? cloneDoc(src) : src;
  if (state) applyState(doc, layout || {}, state);
  return writePlfBytes(doc);
}

/** Write UDF hide-empty, columns and widths, and each grid's columns and widths, into Activity Details prefs. */
export function applyActivityDetails(prefs: { set(key: string, val: unknown): void } | null | undefined, details: Partial<PlfDetails> | null | undefined): void {
  if (!prefs || !details) return;
  if (details.udf) {
    prefs.set('udfHideEmpty', !!details.udf.hideEmpty);
    prefs.set('udfColumns', details.udf.columns || []);
    prefs.set('udfWidths', details.udf.widths || {});
    const names = (details.udf.columns || []).map(c => c.title || c.field).filter(Boolean);
    if (names.length) prefs.set('udfSelected', names);
  }
  if (details.summary) prefs.set('plfSummary', details.summary);
  for (const [id, cols] of Object.entries(details.grids || {})) {
    if (!Array.isArray(cols)) continue;
    prefs.set('plfGrid:' + id, cols);
    const spec = GRID_APPLY[id];
    if (!spec) continue;
    const map = GRID_FIELD[spec.catalogue] || {};
    const ids: string[] = [], widths: Record<string, number> = {};
    for (const c of cols) {
      const sid = map[c.field];
      if (!sid || ids.includes(sid)) continue;
      ids.push(sid);
      if (c.width != null) widths[sid] = c.width;
    }
    if (ids.length) prefs.set(spec.pref, ids);
    if (Object.keys(widths).length) prefs.set(spec.pref + ':w', widths);
  }
}
