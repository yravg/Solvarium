// P6 layout (.plf) → Solvarium layout (P6BP-302, 303). Pure: no DOM.
// Reads a parsePlf doc. Every pair this module does not use is listed in unmapped
// ({ path, key }) and stays on source, which is the same doc so a later export can
// change only the keys it understands.
import { getPair } from './plf.js';

// Activity-table fields the Gantt can fill. Anything else is an unknown column.
const FIELD = {
  task_code: 'id', task_name: 'name', start_date: 'sd', end_date: 'fd',
  target_drtn_hr_cnt: 'dur', remain_drtn_hr_cnt: 'remain', sched_complete_pct: 'schedPct',
  total_float_hr_cnt: 'tf', target_cost: 'budgCost', act_work_qty: 'actLabor',
  role_list: 'roles', resource_list: 'resources',
};
const SORT_KEY = {
  task_code: 'id', task_name: 'name', target_drtn_hr_cnt: 'dur',
  start_date: 'sd', end_date: 'fd', total_float_hr_cnt: 'tf',
};
// P6 Activity Details sheet name → tab id (p6-bottom-panel-static.md §2).
const TABS = {
  tbsGeneral: 'general', tbsTaskDate: 'status', tbsTaskActv: 'codes', tbsTaskRsrc: 'resources',
  tbsLeanTask: 'tasks', tbsProjCost: 'expenses', tbsTaskPred: 'preds', tbsTaskSucc: 'succs',
  tbsTaskMemo: 'notebook', tbsTaskDocs: 'wpdocs', tbsTaskProc: 'steps', tbsTaskNote: 'feedback',
  tbsDiscussion: 'discussion', tbsTaskSumm: 'summary', tbsTaskExpedition: 'cmdocs',
  tbsRelationships: 'relationships', tbsTaskRisks: 'risks', tbsUdf: 'udf',
};
const GRID = {
  TaskRsrcColumns: 'resources', TaskPredColumns: 'preds', TaskSuccColumns: 'succs',
  TaskProcColumns: 'steps', ProjCostColumns: 'expenses', TaskExpeditionColumns: 'cmdocs',
  TaskRelatPredColumns: 'relPred', TaskRelatSuccColumns: 'relSucc', TaskRiskColumns: 'risks',
};
const SHOW = { V: 'name', B: 'both', C: 'code' };
// Same colours as analysis/gantt/groupSort.js (P6 default and Classic WBS pastels).
const PASTEL = ['#D0FFD0', '#D0FFFF', '#D0D0FF', '#FFD0FF', '#FFFFD0'];
const P6BAND = ['#0000FF', '#80FF80', '#FFFF00', '#0000FF', '#FF0000', '#80FFFF', '#FF80FF', '#FFFF80', '#000000'];

const num = (v) => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function colorHex(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return '';
  const u = n >>> 0;
  const h = (x) => x.toString(16).padStart(2, '0');
  return ('#' + h(u & 255) + h((u >> 8) & 255) + h((u >> 16) & 255)).toUpperCase();
}

function paletteName(hex) {
  const prefix = (pal) => hex.length > 0 && hex.slice(0, Math.min(hex.length, pal.length)).every((c, i) => c === pal[i]);
  if (prefix(PASTEL)) return 'pastel';
  if (prefix(P6BAND)) return 'p6';
  return '';
}

function blank() {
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

/** A parsed .plf as a layout description. `source` is the doc. Unmapped pairs are { path, key }. */
export function layoutFromPlf(doc) {
  if (!doc || typeof doc !== 'object') return { error: 'expected a layout', offset: 0, source: null, unmapped: [] };
  if (doc.error) return { error: doc.error, offset: doc.offset || 0, source: doc, unmapped: [] };
  const out = blank();
  out.source = doc;
  if (doc.kind === 'xml' || !doc.root || !doc.root.pairs) return out;

  const mapped = new Set();
  const take = (node, path, key) => {
    if (!node) return undefined;
    const v = getPair(node, key);
    if (v !== undefined) mapped.add(path + '\0' + key);
    return v;
  };
  const found = {};
  const grids = [];
  const visit = (node, path) => {
    const label = node.label || '';
    if (path === 'TaskView/Columns' || path === 'Columns') found.columns = { node, path };
    else if (path === 'TaskView/GroupSortBy') found.group = { node, path };
    else if (path === 'TaskView/Filter') found.filter = { node, path };
    else if (path === 'TaskView/GanttSettings/GanttBars') found.bars = { node, path };
    else if (path === 'TaskView/GridSettings/DataStyle') found.font = { node, path };
    else if (path === 'Settings') found.settings = { node, path };
    else if (path === 'TaskTabs') found.tabs = { node, path };
    else if (path === 'DateRange') found.range = { node, path };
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
      const col = { field: c.label, key, width, title, unknown: !key };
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
    const items = (node, path) => {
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
      const mid = (bar.children || []).find(c => c.label === 'MidRect');
      const st = (bar.children || []).find(c => c.label === 'StartPoint');
      const en = (bar.children || []).find(c => c.label === 'EndPoint');
      out.bars.push({
        name: bar.label,
        shape: num(mid && take(mid, p + '/MidRect', 'shape')),
        pattern: num(mid && take(mid, p + '/MidRect', 'brush_style')),
        startShape: num(st && take(st, p + '/StartPoint', 'shape')),
        endShape: num(en && take(en, p + '/EndPoint', 'shape')),
        startField: take(bar, p, 'start_source_field') || '',
        endField: take(bar, p, 'end_source_field') || '',
        hide: take(bar, p, 'hide') === 'Y',
      });
    }
  }

  if (found.range) {
    const d = found.range.node, dp = found.range.path;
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
    const widths = {};
    if (widthsN) for (const [k, v] of widthsN.pairs || []) { widths[k] = v; mapped.add(p + '/COLUMNWIDTH\0' + k); }
    const columns = [];
    if (colsN) {
      for (const [k, v] of colsN.pairs || []) { columns.push({ title: k, field: v }); mapped.add(p + '/COLUMNS\0' + k); }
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
    const pairs = (node, path) => {
      const o = {};
      if (node) for (const [k, v] of node.pairs || []) { o[k] = v; mapped.add(path + '\0' + k); }
      return o;
    };
    det.summary = { cost: pairs(cost, p + '/CostColumnWidths'), dates: pairs(dates, p + '/DateColumnWidths') };
  }

  const unmapped = [];
  const rest = (node, path) => {
    for (const [k] of node.pairs || []) if (!mapped.has(path + '\0' + k)) unmapped.push({ path, key: k });
    for (const c of node.children || []) rest(c, path ? path + '/' + c.label : c.label);
  };
  rest(doc.root, '');
  out.unmapped = unmapped;
  return out;
}

/** The same patch shape p6LayoutPatch returns: columns, widths, grouping, bands, sort, Activity Details. */
export function layoutPatchFromPlf(layout) {
  if (!layout || layout.error) return null;
  const cols = (layout.columns || []).filter(c => c.key);
  const colW = {};
  for (const c of cols) if (c.width != null) colW[c.key] = c.width;
  const g = layout.group || {};
  const sort = (g.sort && g.sort[0]) || {};
  const d = layout.details || {};
  const ids = (d.tabs || []).map(t => t.id).filter(Boolean);
  const gantt = { layCols: cols.map(c => c.key), colW, view: 'act', layoutId: 'plf' };
  if (g.structure === 'wbs') { gantt.structure = 'wbs'; gantt.wbs = true; }
  if (sort.key) { gantt.sortKey = sort.key; gantt.sortDir = sort.dir || 'asc'; }
  if (g.totals != null) gantt.groupTotals = g.totals;
  if (g.show) gantt.groupShow = g.show;
  if (g.bandPalette) { gantt.bandColors = true; gantt.bandPalette = g.bandPalette; }
  else if (g.bandColors === false) gantt.bandColors = false;
  const bottom = d.showBottom
    ? { open: true, panel: 'p6', tab: d.active || ids[0] || 'general', max: false, ...(ids.length ? { display: ids } : {}) }
    : { open: false };
  return {
    id: 'plf', tab: 'gantt',
    ribbon: { collapsed: true },
    nav: { open: true, folded: false },
    bottom,
    insp: { open: true, folded: false, fold: [], panes: ['props'] },
    gantt,
  };
}
