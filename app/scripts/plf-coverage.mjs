// P6BP-307. Classifies every plf-keys.csv row against layoutFromPlf.
// plfLayout.js is not edited (p6bp-w11 owns it): the FIELD / GRID names and the
// settings below are read from that file as text. A key is mapped only when
// layoutFromPlf stores it on a named layout field. Print setup, other P6 panes,
// other view roots, export templates, window geometry, tree expansion and the
// data-date line are not supported. Everything else round-trips verbatim (P6BP-301).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const REPO = join(here, '..', '..');
export const LAYOUT_SRC = join(REPO, 'app', 'src', 'io', 'plfLayout.ts');
const DEFAULT_PLF = 'G:\\My Drive\\(00) yravergework\\devSchedule\\PrimaveraP6\\docs\\p6-layout';

// Snippet must occur in plfLayout.js. The test refuses a mapped setting without one.
export const SETTING_SNIPPET = {
  'layout.name': 'out.name',
  'gantt.colW': 'colW',
  'column.title': 'column_title',
  'unknownColumns': 'unknownColumns',
  'gantt.groupTotals': 'groupTotals',
  'group.indent': '.indent',
  'gantt.structure': 'gantt.structure',
  'group.fields': 'maxLevel',
  'gantt.groupShow': 'groupShow',
  'gantt.sortKey': 'sortKey',
  'gantt.sortDir': 'sortDir',
  'gantt.bandColors': 'bandColors',
  'filter': 'out.filter',
  'bars.shape': 'shape:',
  'bars.pattern': 'pattern:',
  'bars.color': 'color:',
  'bars.row': 'row_position',
  'bars.summary': 'summary:',
  'bars.percentField': 'percentField',
  'bars.showCollapsed': 'showCollapsed',
  'bars.labels': 'labels:',
  'bars.filter': 'filters',
  'bars.startShape': 'startShape',
  'bars.endShape': 'endShape',
  'bars.startField': 'startField',
  'bars.endField': 'endField',
  'bars.hide': 'hide:',
  'timescale.lineCount': 'lineCount',
  'timescale.start': 'start:',
  'timescale.major': 'major:',
  'timescale.minor': 'minor:',
  'timescale.ordinal': 'ordinal:',
  'timescale.ordinalStart': 'ordinalStart',
  'timescale.dateScale': 'dateScale',
  'table.font': 'font:',
  'table.size': 'size:',
  'table.style': 'style:',
  'table.rowHeight': 'rowHeight',
  'showBottom': 'showBottom',
  'bottom.tab': 'det.active',
  'details.grids': 'det.grids',
  'details.udf': 'det.udf',
  'details.summary': 'det.summary',
};

const KEPT = 'round-trips verbatim';
const PANE = new Set(['HistogramSettings', 'PertSettings', 'TrackerSettings', 'PertGroupSortBy', 'DiagramTemplate', 'DiagramOptions', 'TaskRsrcSpreadSheet', 'TaskRsrcFilterView', 'SpreadsheetSettings']);
const EXPORT_ROOT = new Set(['SCHEDULE', 'SCHEDULEEU', 'SCHEDULERESOURCE', 'PROJECT', 'SUBJECTAREAS', 'EXPORTCONDITIONS', 'ACTIVITY', 'CUSTOM', 'GENERAL', 'NOTEBOOKS', 'RESOURCE', 'WBS']);
const OTHER_VIEW = new Set(['GanttSettings', 'Options', 'Tabs']);
const FILTER_KEYS = new Set(['table_name', 'source_field', 'filter_name', 'filter_id', 'op', 'arg1', 'arg2']);
const GROUP_FIELD_KEYS = new Set(['table_name', 'groupby_type', 'sort_type', 'max_level']);
const GEOM_KEYS = new Set(['position_x', 'position_y', 'option_bar_pos_x', 'last_bottom_height', 'last_upper_width', 'last_upper_layout']);
const BOX_KEYS = new Set(['left', 'top', 'width', 'height']);

export function specDir() {
  return process.env.AIRL_PLF_DIR || DEFAULT_PLF;
}

export function objectKeys(src, name) {
  const m = new RegExp('const ' + name + '(?:\\s*:[^=]+)?\\s*=\\s*\\{').exec(src);
  const start = m ? m.index : -1;
  if (start < 0) throw new Error('plfLayout.ts has no ' + name);
  let depth = 0;
  for (let j = src.indexOf('{', start); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') {
      depth--;
      if (depth === 0) {
        const keys = [];
        for (const m of src.slice(src.indexOf('{', start) + 1, j).matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*:/g)) keys.push(m[1]);
        return new Set(keys);
      }
    }
  }
  throw new Error('unclosed ' + name);
}

export function loadMaps(src) {
  return { fields: objectKeys(src, 'FIELD'), grids: objectKeys(src, 'GRID') };
}

function rootOf(path) {
  return path.split('/').filter(Boolean)[0] || '';
}

function mapped(detail) {
  if (!SETTING_SNIPPET[detail]) throw new Error('no snippet for ' + detail);
  return { class: 'mapped', detail };
}
function unsupported(detail) {
  return { class: 'not supported', detail };
}
function kept() {
  return { class: 'kept', detail: KEPT };
}

function columnField(path) {
  for (const prefix of ['/TaskView/Columns/', '/Columns/']) {
    if (!path.startsWith(prefix)) continue;
    const rest = path.slice(prefix.length);
    if (rest && !rest.includes('/')) return rest;
  }
  return '';
}

function gridField(path, grids) {
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 2 && grids.has(parts[0])) return parts[1];
  return '';
}

/** One csv row. `maps` comes from loadMaps(plfLayout source). */
export function classify(path, key, maps) {
  const root = rootOf(path);
  if (path.includes('/PageSetup') || root === 'PageSetup') return unsupported('print setup');
  if (root === 'Current View') return unsupported('P6 project, WBS or assignment view');
  if (PANE.has(root)) return unsupported('P6-only pane');
  if (EXPORT_ROOT.has(root)) return unsupported('P6 export or import template');
  if (OTHER_VIEW.has(root)) return unsupported('P6 project or WBS view');
  if (path.includes('CollapseDeltas') || path.includes('CollapseTo') || path.includes('RowHeights')) return unsupported('tree expansion state');
  if (key === 'DataDateColor' || key === 'DataDatePenStyle' || key === 'DataDateSize') return unsupported('data-date line');
  if (key === 'CPPTemplateName' || key === 'TEMPLATE_NAME' || key === 'TemplateVersion') return unsupported('P6 export or import template');
  if (key === 'top_window' || key === 'bottom_window') return unsupported('P6-only pane');
  if (GEOM_KEYS.has(key)) return unsupported('window geometry');
  if ((path === '/TaskTabs' || path.startsWith('/TaskTabs/')) && BOX_KEYS.has(key)) return unsupported('window geometry');
  if ((path === '/TaskView/Columns' || path === '/Columns') && BOX_KEYS.has(key)) return unsupported('window geometry');
  if (BOX_KEYS.has(key) && maps.grids.has(root) && path === '/' + root) return unsupported('window geometry');
  if (path === '/BottomView' || path === '/TopLeftView' || path === '/TopRightWidth') return unsupported('window geometry');

  if (path === '/' && key === 'view_name') return mapped('layout.name');

  const col = columnField(path);
  if (col && (key === 'width' || key === 'column_title')) {
    if (maps.fields.has(col) && key === 'width') return mapped('gantt.colW');
    if (maps.fields.has(col)) return mapped('column.title');
    return mapped('unknownColumns');
  }

  if (path === '/TaskView/GroupSortBy') {
    if (key === 'show_group_totals') return mapped('gantt.groupTotals');
    if (key === 'shrink_vertical_bands') return mapped('group.indent');
  }
  if (path === '/TaskView/GroupSortBy/GroupBys/<item>') {
    if (key === 'join_path') return mapped('gantt.structure');
    if (key === 'show_code_value') return mapped('gantt.groupShow');
    if (GROUP_FIELD_KEYS.has(key)) return mapped('group.fields');
  }
  if (path === '/TaskView/GroupSortBy/SortBys/<item>') {
    if (key === 'source_field') return mapped('gantt.sortKey');
    if (key === 'sort_type') return mapped('gantt.sortDir');
  }
  if (path === '/TaskView/GroupSortBy/Levels/<item>' && key === 'back_color') return mapped('gantt.bandColors');

  if ((path === '/TaskView/Filter' || path.startsWith('/TaskView/Filter/')) && FILTER_KEYS.has(key)) return mapped('filter');

  const bars = '/TaskView/GanttSettings/GanttBars/';
  if (path.startsWith(bars)) {
    const parts = path.slice(bars.length).split('/');
    if (parts.length === 1) {
      if (key === 'start_source_field') return mapped('bars.startField');
      if (key === 'end_source_field') return mapped('bars.endField');
      if (key === 'percent_source_field') return mapped('bars.percentField');
      if (key === 'summary') return mapped('bars.summary');
      if (key === 'hide') return mapped('bars.hide');
      if (key === 'show_collapsed') return mapped('bars.showCollapsed');
      if (key === 'row_position') return mapped('bars.row');
    } else if (parts.length === 2 && parts[1] === 'MidRect') {
      if (key === 'shape') return mapped('bars.shape');
      if (key === 'brush_style') return mapped('bars.pattern');
      if (key === 'color') return mapped('bars.color');
    } else if (parts.length === 2 && parts[1] === 'StartPoint' && key === 'shape') return mapped('bars.startShape');
    else if (parts.length === 2 && parts[1] === 'EndPoint' && key === 'shape') return mapped('bars.endShape');
    else if (parts.length === 2 && (parts[1] === 'StartPoint' || parts[1] === 'EndPoint') && key === 'color') return mapped('bars.color');
    else if (parts[1] === 'Labels') { if (key === 'position') return mapped('bars.labels'); return kept(); }
    else if (parts[1] === 'FilterList') { if (parts.length > 2 && ['filter_name', 'source_field', 'op', 'arg1'].includes(key)) return mapped('bars.filter'); return kept(); }
  }

  if (path === '/DateRange/timescale') {
    if (key === 'line_count') return mapped('timescale.lineCount');
    if (key === 'major_date_unit') return mapped('timescale.major');
    if (key === 'minor_date_unit') return mapped('timescale.minor');
  }
  if (path === '/DateRange') {
    if (key === 'start_date') return mapped('timescale.start');
    if (key === 'major_date_unit') return mapped('timescale.major');
    if (key === 'minor_date_unit') return mapped('timescale.minor');
    if (key === 'ordinal_unit') return mapped('timescale.ordinal');
    if (key === 'ordinal_start_date') return mapped('timescale.ordinalStart');
    if (key === 'date_scale') return mapped('timescale.dateScale');
  }

  if (path === '/TaskView/GridSettings/DataStyle') {
    if (key === 'font_name') return mapped('table.font');
    if (key === 'size') return mapped('table.size');
    if (key === 'style') return mapped('table.style');
    if (key === 'row_height') return mapped('table.rowHeight');
  }

  if (path === '/Settings') {
    if (key === 'active_tab') return mapped('bottom.tab');
    if (key === 'show_bottom') return mapped('showBottom');
  }

  if (gridField(path, maps.grids) && (key === 'width' || key === 'column_title')) return mapped('details.grids');

  if (path.split('/').includes('UDFTAB') && !path.includes('PageSetup')) {
    if (key === 'HIDEEMPTY' || path.includes('/COLUMNWIDTH') || path.includes('/COLUMNS')) return mapped('details.udf');
  }
  if ((path.startsWith('/SummaryTab/CostColumnWidths') || path.startsWith('/SummaryTab/DateColumnWidths'))) return mapped('details.summary');

  return kept();
}

export function readCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') q = false;
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { cells.push(cur); cur = ''; }
      else cur += c;
    }
    cells.push(cur);
    rows.push({ path: cells[0], key: cells[1] });
  }
  return rows;
}

function cell(s) {
  return String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function classifyAll(rows, maps) {
  const out = rows.map(r => ({ path: r.path, key: r.key, ...classify(r.path, r.key, maps) }));
  const counts = { mapped: 0, kept: 0, 'not supported': 0 };
  const byDetail = new Map();
  for (const r of out) {
    counts[r.class]++;
    if (r.class !== 'kept') byDetail.set(r.class + '\0' + r.detail, (byDetail.get(r.class + '\0' + r.detail) || 0) + 1);
  }
  return { rows: out, counts, byDetail };
}

export function render(result) {
  const { rows, counts, byDetail } = result;
  const total = rows.length;
  const lines = [
    '# .plf key coverage',
    '',
    'Generated by `app/scripts/plf-coverage.mjs` from `plf-keys.csv` (P6BP-307). Key names and paths only; no values from layout files.',
    '',
    '`layoutFromPlf` in `app/src/io/plfLayout.js` is the reader (that file is not modified here). **mapped** means the reader stores the key on the named Solvarium field. **kept** means there is no Solvarium field and the lossless writer round-trips the pair. **not supported** is out of scope for the activity layout.',
    '',
    'Activity Details tab identity is the `TaskTabs` child label (`tbsGeneral` and the rest), applied as `bottom.display`. The key on those nodes is `width`, which is window geometry.',
    '',
    `counts: mapped=${counts.mapped} kept=${counts.kept} not-supported=${counts['not supported']} total=${total}`,
    '',
    '| class | count |',
    '|---|---:|',
    `| mapped | ${counts.mapped} |`,
    `| kept | ${counts.kept} |`,
    `| not supported | ${counts['not supported']} |`,
    `| total | ${total} |`,
    '',
    '| class | setting or reason | count |',
    '|---|---|---:|',
  ];
  const details = [...byDetail.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  for (const [k, n] of details) {
    const [cls, detail] = k.split('\0');
    lines.push(`| ${cell(cls)} | ${cell(detail)} | ${n} |`);
  }
  lines.push('', '| path | key | class | setting or reason |', '|---|---|---|---|');
  for (const r of rows) lines.push(`| ${cell(r.path)} | ${cell(r.key)} | ${r.class} | ${cell(r.detail)} |`);
  lines.push('');
  return lines.join('\n');
}

function main() {
  const dir = specDir();
  const csv = join(dir, 'plf-keys.csv');
  if (!existsSync(csv)) {
    console.log('SKIP  plf-keys.csv missing (' + csv + '). Set AIRL_PLF_DIR to the p6-layout spec. CI skips this.');
    return;
  }
  const maps = loadMaps(readFileSync(LAYOUT_SRC, 'utf8'));
  const result = classifyAll(readCsv(readFileSync(csv, 'utf8')), maps);
  const out = join(REPO, 'docs', 'reference', 'plf-coverage.md');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, render(result));
  const c = result.counts;
  console.log('wrote ' + out);
  console.log('mapped ' + c.mapped + '  kept ' + c.kept + '  not supported ' + c['not supported'] + '  total ' + result.rows.length);
}

const invoked = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/plf-coverage.mjs');
if (invoked) main();
