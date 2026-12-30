// Every Gantt display setting a layout saves (F47-F53). One table so a layout reproduces the view exactly.
// Defaults follow the owner decisions of 2026-09-30: Spider link arrows, physical % progress fill.
import { userDefaults } from '../../util/userPrefs.ts';
import { normalizeDescription } from '../../dashboard/describe.js';
export const LINK_STYLES = ['spider', 'p6'];
export const P6_SKINS = ['classic', 'modern'];
export const GANTT_THEMES = ['p6-default', 'print-hc', 'ocean', 'sand', 'dark-slate'];
export const PROGRESS_FIELDS = ['phys', 'dur', 'eva'];
export const ZOOMS = ['hour', 'day', 'week', 'month', 'quarter', 'year'];
export const ZOOM_PPD = { hour: 200, day: 20, week: 7, month: 2.8, quarter: 1.2, year: 0.4 };
export const PPD_MIN = 0.2, PPD_MAX = 200;
export const FLOATS = ['tf', 'ff', 'tff'];
export const ALIGN = ['none', 'day', 'week', 'month'];
export const LABEL_FIELDS = ['name', 'id', 'dur', 'tf', 'ff', 'sd', 'fd', 'pct', 'res', 'wbs', 'code'];
export const LABEL_POS = ['beside', 'above', 'inside'];
export const COLOR_FIELDS = ['none', 'tf', 'wbs', 'res', 'type', 'cal', 'pct'];
export const COLOR_PRESETS = ['criticality', 'float', 'wbs', 'resource', 'none'];
export const STRUCTURES = ['wbs', 'code', 'obs', 'block'];
export const OPEN_FILTERS = ['none', 'normal', 'noPred', 'noSucc', 'danglingStart', 'danglingFinish'];
// Activity-table columns a P6 layout may show (workspace/p6bp/layouts.js fills them). Empty = today's table.
export const LAY_COLS = ['id', 'name', 'sd', 'fd', 'dur', 'remain', 'schedPct', 'tf', 'budgCost', 'actLabor', 'roles', 'resources'];
// P6 bar kinds whose colour a layout can set (P6BP-235); the Gantt palette keeps the default look.
export const BAR_KINDS = ['normal', 'critical', 'actual', 'baseline', 'summary', 'milestone', 'float'];
// The two timescale rows a P6 layout names (major / minor date unit).
export const TS_UNITS = ['year', 'quarter', 'month', 'week', 'day'];
export const PANELS = ['cost', 'scurve', 'eva', 'acwp', 'workload', 'overload', 'trend', 'trendscen', 'trendprob', 'trendmc', 'material', 'userfield', 'cashflow'];
/** Panes that need more than the default pane height (the ACWP readout has three lines and a three-entry legend). */
export const PANE_H = Object.freeze({ acwp: 120, overload: 44 });
/** Interruptions control (G-02): one bar as today, + a line across every pause, + stage pieces, lag boxes and labels. */
export const INTERRUPT_MODES = ['bar', 'pieces', 'detailed'];
export const HIST_MODES = ['units', 'hours'];
export const HIST_BUCKETS = ['day', 'week', 'month'];
export const PAGE_SIZES = ['none', 'A3', 'A1'];
// the Spider float / drag / criticality columns of the activity table (analysis/gantt/spiderCols.js), hours or days, and the header-click sort
export const SPIDER_COLS_ALL = ['tff', 'ff', 'sup', 'fxs', 'fxf', 'neg', 'drag', 'acal', 'crit', 'ctype', 'rcf', 'dly', 'sig'];
export const FLOAT_UNITS = ['h', 'd'];
export const DRAG_CALS = ['activity', 'project', '24h']; // the calendar the drag is counted in: the activity's own, the project (Main) one, a 24 h day
// W7: the assignment rows under an activity (asgTree.js): the extra table columns that go with them (Volume [Remaining], Unit, Productivity, Expenses)
export const ASG_COLS = ['vol', 'unit', 'prod', 'exp'];
export const SORT_KEYS = ['id', 'name', 'dur', 'sd', 'fd', 'tf', 'tff', 'ff', 'sup', 'fxs', 'fxf', 'drag', 'acal', 'crit', 'ctype', 'rcf', 'dly'];

export const DEFAULT_SETTINGS = Object.freeze({
  // links (SPG-13/14/15/16)
  linkStyle: 'spider', links: null, shiftLags: false, drivingBold: false, longestPath: false, linksCollapsed: true, resDeps: false, rcpHighlight: true,
  // F07 link filters (the beam of the selected activity, driving links only), assignment rows under activities, the shared vertical cursor, material rows (Ctrl+M)
  colorSignal: '', signalMarkers: false, whyCol: false, msgCol: false, mgrCol: false, elmCol: false, whyClick: true, linkBeam: false, linkDrivingOnly: false, asgRows: false, asgOpen: {}, asgShow: true, asgShut: {}, asgCols: ['vol', 'unit', 'exp'], showCursor: true, showMaterials: false, chartEdit: true,
  // progress (SPG-10)
  progressField: 'phys', twoTone: false,
  // time scale (SPG-01..05)
  zoom: 'week', ppd: null, rangeFrom: null, rangeTo: null, autoFit: false, align: 'none',
  weekNumbering: 'date', monthNumbering: 'calendar', shadeNonWork: true, dataDateLine: true, showMarkers: true,
  // layers (SPG-06..12)
  showAlap: false, showFlex: false, floatKind: 'tf', showCompared: true, compareKey: 'baseline', showOnlyInCompared: false, progressSpotlight: false, progressLine: false,
  showMilestones: true, showConstraints: true, showGroupBars: true, minGap: 0, interruptions: 'bar',
  // colour (SPG-17..19)
  colorPreset: 'none', colorField: 'none', colorRules: null, groupInsight: 'critical', groupTint: false,
  // P6 layout bars and timescale (P6BP-235): per-kind bar colours (null = the project palette) and the two header rows (null = the zoom picks them)
  barColors: null, timescale: null,
  // labels (SPG-20/21)
  labelFields: ['name'], labelPos: 'beside', rowsPerCell: 1, tipFields: ['id', 'name', 'code', 'es', 'ls', 'tf', 'ff', 'drv', 'pct', 'res'],
  // hierarchy and filters (SPG-22..25)
  expandLevel: null, hideFrom: null, hideUpTo: null, phaseComments: false, structure: 'wbs',
  // Group and sort (P6): band text, to level, alphabetical bands, empty bands, indent, band totals, summaries only, P6 band colours, sort inside bands
  groupShow: 'name', groupToLevel: null, groupAlpha: false, groupHideEmpty: true, groupIndent: true, groupNoIndent: [], groupTotals: true, summariesOnly: false, bandColors: false, bandPalette: 'p6', p6Skin: 'classic', ganttTheme: 'p6-default', groupInterval: 'none', groupPageBreak: false,
  curtains: [], textAttachments: [], sightLines: false, lineNumbers: false, autoSchedule: true,
  openFilter: 'none', filterRes: '', invertFilter: false, selMode: 'all',
  // diagrams (SPG-27/28/29)
  panels: [], diagrams: null, highlightOver: true, panelH: 84, panelHs: {}, panelOpts: {}, panelColors: {}, histMode: 'units', histBucket: 'day', histAvail: true, histCentre: false, panelRes: '', panelMat: '', panelField: '',
  // output (SPG-31/33)
  pageSize: 'none', annotations: [],
  // table side: column widths, split position, collapsed nodes, which Gantt view (saved with the layout)
  colW: {}, tableW: null, collapsed: {}, view: 'act', wbs: null,
  // Spider columns (F06): which of them show, the unit of every float / drag cell, and the table sort (a header click)
  spiderCols: ['ff', 'drag', 'crit'], reserveCols: [], floatUnit: 'h', dragCal: 'activity', sortKey: null, sortDir: 'asc',
  layCols: [],
  // P6BP-162: the Remaining Labor Units date grid under the Gantt rows (the Classic Schedule preset turns it on)
  remainGrid: false,
  // the Select fields window (Columns...): Spider field codes shown after the fixed columns, in order (logic/spiderFieldList.js)
  fieldCols: [],
  // FEAT-04: the dates of the imported P6 file (null = the default: shown whenever the project carries them; false hides them)
  p6Dates: null,
  // Resource / Material Gantt: the activities under each resource / material (default on), and the folded parents (a map, empty = every parent open)
  resActs: true, resFold: {},
});

const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const num = (v, lo, hi, d) => { const n = +v; return Number.isFinite(n) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, n)) : d; };
const strList = (v, list, d, max) => { const a = (Array.isArray(v) ? v : d).filter(x => list.includes(x)); return (a.length ? a : d).slice(0, max || 99); };
const D = DEFAULT_SETTINGS;

/** Force every setting into its allowed range; unknown keys stay (a later version's layout still loads). */
export function normalizeSettings(s) {
  const o = { ...D, ...userDefaults(), ...(s && typeof s === 'object' ? s : {}) };
  o.linkStyle = oneOf(o.linkStyle, LINK_STYLES, D.linkStyle);
  o.progressField = oneOf(o.progressField, PROGRESS_FIELDS, D.progressField);
  o.zoom = oneOf(o.zoom, ZOOMS.concat(['whole', 'fromDD']), D.zoom);
  o.ppd = o.ppd == null || o.ppd === '' ? null : num(o.ppd, PPD_MIN, PPD_MAX, null);
  o.align = oneOf(o.align, ALIGN, D.align);
  o.weekNumbering = oneOf(o.weekNumbering, ['date', 'project'], D.weekNumbering);
  o.monthNumbering = oneOf(o.monthNumbering, ['calendar', 'project'], D.monthNumbering);
  o.floatKind = oneOf(o.floatKind, FLOATS, D.floatKind);
  o.labelFields = strList(o.labelFields, LABEL_FIELDS, D.labelFields, 3);
  o.tipFields = strList(o.tipFields, LABEL_FIELDS.concat(['es', 'ls', 'drv']), D.tipFields, 12);
  o.labelPos = oneOf(o.labelPos, LABEL_POS, D.labelPos);
  o.rowsPerCell = num(o.rowsPerCell, 1, 3, 1) | 0;
  o.colorPreset = oneOf(o.colorPreset, COLOR_PRESETS, D.colorPreset);
  o.colorField = oneOf(o.colorField, COLOR_FIELDS, D.colorField);
  o.groupInsight = oneOf(o.groupInsight, ['critical', 'children', 'off'], D.groupInsight);
  o.structure = oneOf(o.structure, STRUCTURES, D.structure);
  o.openFilter = oneOf(o.openFilter, OPEN_FILTERS, D.openFilter);
  o.selMode = oneOf(o.selMode, ['all', 'only', 'hide'], D.selMode);
  o.expandLevel = o.expandLevel == null || o.expandLevel === '' ? null : num(o.expandLevel, 0, 12, null);
  o.hideFrom = o.hideFrom == null || o.hideFrom === '' ? null : num(o.hideFrom, 1, 12, null);
  o.groupShow = oneOf(o.groupShow, ['name', 'code', 'both'], D.groupShow);
  o.groupInterval = oneOf(o.groupInterval, ['none', 'week', 'month'], D.groupInterval);
  o.groupPageBreak = !!o.groupPageBreak;
  o.curtains = Array.isArray(o.curtains) ? o.curtains.filter((c) => c && typeof c === 'object').slice(0, 24) : [];
  o.textAttachments = Array.isArray(o.textAttachments) ? o.textAttachments.filter((c) => c && typeof c === 'object').slice(0, 48) : [];
  o.sightLines = !!o.sightLines;
  o.lineNumbers = !!o.lineNumbers;
  o.autoSchedule = o.autoSchedule !== false;
  o.groupNoIndent = [...new Set((Array.isArray(o.groupNoIndent) ? o.groupNoIndent : []).map(Number).filter(n => n >= 1 && n <= 12))].sort((a, b) => a - b);
  o.groupToLevel = o.groupToLevel == null || o.groupToLevel === '' ? null : num(o.groupToLevel, 1, 12, null) | 0;
  o.hideUpTo = o.hideUpTo == null || o.hideUpTo === '' ? null : num(o.hideUpTo, 1, 12, null);
  o.diagrams = typeof o.diagrams === 'boolean' ? o.diagrams : null; // the switch "Show diagrams under the Gantt": null = by project (on for a Spider project), false = the old empty strip
  // a pane is a built-in key or { desc } (DSH step 3: a widget description, dashboard/describe.js); a bad description drops, a key shows once
  const seen = new Set();
  o.panels = (Array.isArray(o.panels) ? o.panels : []).map(x => (PANELS.includes(x) ? x : x && typeof x === 'object' ? ((r) => (r.ok ? { desc: r.value } : null))(normalizeDescription(x.desc)) : null))
    .filter(x => { const k = x && (typeof x === 'string' ? x : 'd:' + x.desc.id); return k && !seen.has(k) && seen.add(k); }).slice(0, 64);
  o.panelH = num(o.panelH, 20, 600, D.panelH);
  o.histMode = oneOf(o.histMode, HIST_MODES, D.histMode);
  o.histBucket = oneOf(o.histBucket, HIST_BUCKETS, D.histBucket);
  o.pageSize = oneOf(o.pageSize, PAGE_SIZES, D.pageSize);
  o.minGap = num(o.minGap, 0, 240, 0);
  o.interruptions = oneOf(o.interruptions, INTERRUPT_MODES, D.interruptions);
  const mapOf = (v, f) => { const r = {}; if (v && typeof v === 'object') for (const k of Object.keys(v).slice(0, 400)) { const x = f(v[k]); if (x !== undefined) r[k] = x; } return r; };
  o.panelHs = mapOf(o.panelHs, x => num(x, 20, 600, undefined));
  o.panelOpts = mapOf(o.panelOpts, x => {
    if (!x || typeof x !== 'object') return undefined;
    const opts = {};
    if (typeof x.title === 'string' && x.title.trim()) opts.title = x.title.trim().slice(0, 120);
    for (const k of ['showGraphs', 'showValues', 'showScale', 'showAvailability', 'showOverload', 'cumulative']) {
      if (typeof x[k] === 'boolean') opts[k] = x[k];
    }
    if (Number.isInteger(x.lineWidth) && x.lineWidth >= 3 && x.lineWidth <= 5) opts.lineWidth = x.lineWidth;
    if (Number.isInteger(x.decimals) && x.decimals >= 0 && x.decimals <= 6) opts.decimals = x.decimals;
    if (x.seriesColors) opts.seriesColors = mapOf(x.seriesColors, c => /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);
    for (const k of ['from', 'to']) if (typeof x[k] === 'string' && /^\d{4}-\d\d-\d\d$/.test(x[k]) && Number.isFinite(Date.parse(x[k]))) opts[k] = x[k];
    if (HIST_BUCKETS.concat('project').includes(x.period)) opts.period = x.period;
    if (HIST_MODES.includes(x.histMode)) opts.histMode = x.histMode;
    if (typeof x.resource === 'string') opts.resource = x.resource.slice(0,120);
    if (['layout','current','baseline','compared'].includes(x.version)) opts.version = x.version;
    return opts;
  });
  o.panelColors = mapOf(o.panelColors, x => (/^#[0-9a-f]{6}$/i.test(x) ? x : undefined));
  o.colW = mapOf(o.colW, x => num(x, 28, 700, undefined));
  o.collapsed = mapOf(o.collapsed, x => (typeof x === 'boolean' ? x : undefined));
  o.asgOpen = mapOf(o.asgOpen, x => (x ? true : undefined));
  o.asgShut = mapOf(o.asgShut, x => (x ? true : undefined)); // with asgRows (expand all): the activities the user folded again
  o.asgCols = (Array.isArray(o.asgCols) ? o.asgCols : D.asgCols).filter((x, i, a) => ASG_COLS.includes(x) && a.indexOf(x) === i);
  o.tableW = o.tableW == null || o.tableW === '' ? null : num(o.tableW, 380, 760, null);
  o.view = oneOf(o.view, ['act', 'res', 'tl', 'mat'], 'act');
  o.spiderCols = (Array.isArray(o.spiderCols) ? o.spiderCols : D.spiderCols).filter((x, i, a) => SPIDER_COLS_ALL.includes(x) && a.indexOf(x) === i);
  o.colorSignal = /^[A-Za-z][A-Za-z0-9_]{1,31}$/.test(o.colorSignal || '') ? o.colorSignal : ''; // F52: the signal that colours the bars
  o.reserveCols = (Array.isArray(o.reserveCols) ? o.reserveCols : D.reserveCols).filter((x, i, a) => SPIDER_COLS_ALL.includes(x) && a.indexOf(x) === i); // F06: the same columns on a project without a Spider source (default none)
  o.fieldCols = (Array.isArray(o.fieldCols) ? o.fieldCols : []).filter((x, i, a) => typeof x === 'string' && /^\S{1,64}$/.test(x) && a.indexOf(x) === i).slice(0, 200);
  o.floatUnit = oneOf(o.floatUnit, FLOAT_UNITS, D.floatUnit);
  o.dragCal = oneOf(o.dragCal, DRAG_CALS, D.dragCal);
  o.sortKey = SORT_KEYS.includes(o.sortKey) || (typeof o.sortKey === 'string' && o.sortKey.startsWith('f:') && o.fieldCols.includes(o.sortKey.slice(2))) ? o.sortKey : null; // f:<id> = a Select-fields column on screen
  o.layCols = [...new Set((Array.isArray(o.layCols) ? o.layCols : []).filter(k => LAY_COLS.includes(k)))].slice(0, 24);
  o.bandPalette = oneOf(o.bandPalette, ['classic', 'p6', 'pastel'], 'p6');
  o.p6Skin = oneOf(o.p6Skin, P6_SKINS, D.p6Skin);
  o.ganttTheme = oneOf(o.ganttTheme, GANTT_THEMES, D.ganttTheme);
  o.sortDir = oneOf(o.sortDir, ['asc', 'desc'], 'asc');
  o.barColors = (v => { if (!v || typeof v !== 'object') return null; const m = {}; for (const k of BAR_KINDS) if (typeof v[k] === 'string' && /^#[0-9a-f]{6}$/i.test(v[k])) m[k] = v[k].toUpperCase(); return Object.keys(m).length ? m : null; })(o.barColors);
  o.timescale = (v => { if (!v || typeof v !== 'object') return null; const m = {}; for (const k of ['major', 'minor']) if (TS_UNITS.includes(v[k])) m[k] = v[k]; return Object.keys(m).length ? m : null; })(o.timescale);
  o.resActs = o.resActs !== false;
  o.resFold = mapOf(o.resFold, x => (x ? true : undefined));
  o.wbs = o.wbs == null ? null : !!o.wbs;
  o.p6Dates = o.p6Dates == null ? null : !!o.p6Dates;
  o.annotations = (Array.isArray(o.annotations) ? o.annotations : []).filter(a => a && typeof a.text === 'string').slice(0, 200)
    .map(a => ({ id: String(a.id || ''), text: a.text.slice(0, 200), date: a.date == null ? null : String(a.date), row: a.row == null ? null : String(a.row) }));
  for (const k of ['links', 'shiftLags', 'drivingBold', 'longestPath', 'linksCollapsed', 'resDeps', 'rcpHighlight', 'twoTone', 'autoFit', 'shadeNonWork', 'dataDateLine', 'showMarkers', 'showAlap', 'showFlex', 'showCompared', 'progressSpotlight', 'progressLine',
    'signalMarkers', 'whyCol', 'msgCol', 'mgrCol', 'elmCol', 'whyClick', 'linkBeam', 'linkDrivingOnly', 'asgRows', 'asgShow', 'showCursor', 'showMaterials', 'chartEdit', 'showOnlyInCompared', 'showMilestones', 'showConstraints', 'showGroupBars', 'groupTint', 'invertFilter', 'groupAlpha', 'groupHideEmpty', 'groupIndent', 'groupTotals', 'summariesOnly', 'bandColors', 'histAvail', 'histCentre', 'highlightOver', 'phaseComments', 'remainGrid']) {
    if (k === 'links' && (o[k] == null)) continue;
    o[k] = !!o[k];
  }
  o.rangeFrom = o.rangeFrom ? String(o.rangeFrom).slice(0, 10) : null;
  o.rangeTo = o.rangeTo ? String(o.rangeTo).slice(0, 10) : null;
  o.compareKey = String(o.compareKey || 'baseline');
  o.filterRes = String(o.filterRes || '');
  o.panelRes = String(o.panelRes || '');
  o.panelMat = String(o.panelMat || ''); // material balance pane: '' = all materials together
  o.panelField = String(o.panelField || ''); // user-field pane: '' = the first numeric field
  return o;
}
