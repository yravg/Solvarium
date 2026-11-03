// DSH step 3 (DSH-010, DSH-014, DSH-M02): a Gantt pane is a built-in key (analysis/gantt/settings.js PANELS) or { desc: <widget description> }.
// A description pane is drawn from evaluateQuery on the Gantt timescale (t = project day); a built-in pane has an equal description, so
// "Place in dashboard" writes the same values as a board widget. Spider Modes (ext.SPMODES, io/spiderModes.js) load their panes here. Pure.
import { normalizeDescription, GRID_COLS } from './describe.js';
import { evaluateQuery } from './query.js';

export { paneKey } from '../analysis/gantt/diagrams.js';

// built-in key -> [form, title, query] (the query evaluates to the points the Gantt builder draws)
const FIXED = {
  cost: ['histogram', 'Cost per day', { source: 'cost' }], scurve: ['scurve', 'Cumulative cost', { source: 'cost', cumulative: true }],
  eva: ['line', 'Earned value (BCWS / BCWP / ACWP)', { source: 'eva', cumulative: true }], acwp: ['line', 'Actual cost (ACWP)', { source: 'eva', cumulative: true, withFact: true }],
  overload: ['histogram', 'Resource overloads', { source: 'resource', measure: 'over' }], trend: ['line', 'Finish trend', { source: 'trend', measure: 'finish' }],
  trendscen: ['probtrend', 'Success probability, three scenarios', { source: 'risk', measure: 'scenarios' }], trendprob: ['probtrend', 'Success probability trend', { source: 'risk', measure: 'prob' }],
  trendmc: ['probtrend', 'Success probability, Monte Carlo', { source: 'risk', measure: 'mc' }], cashflow: ['flow', 'Cash flow', { source: 'cash', cumulative: true }],
};

/** the description of a built-in pane as the Gantt draws it with these settings (gs: workload resource / mode / centre, material, user field) */
export function builtinDescription(key, gs = {}, project = {}, title) {
  const first = (project.resources || [])[0];
  const [form, name, query] = key === 'workload' ? ['histogram', 'Workload', { source: 'resource', measure: gs.histMode === 'hours' ? 'hours' : 'units', ids: gs.panelRes ? [gs.panelRes] : gs.histCentre || !first ? [] : [first.id] }]
    : key === 'material' ? ['line', 'Material balance', { source: 'material', measure: 'balance', ids: gs.panelMat ? [gs.panelMat] : [] }]
    : key === 'userfield' ? ['histogram', 'User field', { source: 'userfield', measure: gs.panelField || undefined }] : FIXED[key];
  return normalizeDescription({ v: 1, id: 'gantt-' + key, title: title || name, form, query: { period: 'day', cumulative: false, ...query }, options: { followFilters: true } }).value;
}
/** a pane entry as a description */
export const paneDescription = (e, gs, project, title) => (typeof e === 'string' ? builtinDescription(e, gs, project, title) : e.desc);

const PAL = ['#0F766E', '#7FB8B2', '#1E3A8A', '#B4793A', '#6D28D9', '#C2410C']; // a series with no colour of its own (a cost centre)
/** a description pane's values: evaluateQuery's series (t = project day, unless indexed), unit and note; options.colors by series name win */
export function descPaneResult(project, schedule, desc, ctx) {
  const r = evaluateQuery(project, schedule, desc.query, ctx), c = desc.options.colors || {};
  return { ...r, series: r.series.map((x, i) => ({ ...x, color: c[x.name] || x.color || PAL[i % PAL.length] })) };
}

/** the Spider Modes of the project (ext.SPMODES, untrusted import data): junk rows drop, every pane passes normalizeDescription */
export function modesOf(project) {
  const m = project && project.ext && project.ext.SPMODES, list = m && Array.isArray(m.modes) ? m.modes : [];
  return list.filter(x => x && typeof x === 'object' && typeof x.code === 'string' && x.code && x.gantt && typeof x.gantt === 'object').slice(0, 200)
    .map(x => ({ code: x.code.slice(0, 64), name: String(x.name ?? x.code).slice(0, 120), gantt: x.gantt,
      panes: (Array.isArray(x.panes) ? x.panes : []).map(normalizeDescription).filter(r => r.ok).map(r => r.value) }));
}
const FIXED_COLS = new Set(['Name', 'Code']); // the Gantt table always shows the name and code; a Mode listing them adds nothing
const isoOf = (sec) => (Number.isFinite(+sec) && +sec > 0 && +sec < 1e11 ? new Date(+sec * 1000).toISOString().slice(0, 10) : null); // < 1e11 s: a valid Date (an import may carry any number)
/** the st.gantt patch of a Mode: its panes, its columns (Spider field codes, logic/spiderFieldList.js) and its scale range.
 *  shortcut: ScaleUnit, the column widths, the filter and the sort are not mapped (no decoded meaning yet); map them once the importer decodes them */
export function modeSettings(mode) {
  const g = mode.gantt || {}, sc = g.scale || {};
  const fieldCols = [...new Set((Array.isArray(g.columns) ? g.columns : []).map(c => String((c && c.field) || '')).filter(f => /^\S{1,64}$/.test(f) && !FIXED_COLS.has(f)))];
  return { panels: mode.panes.map(desc => ({ desc })), diagrams: true, layoutId: 'm:' + mode.code, fieldCols, rangeFrom: isoOf(sc.begin), rangeTo: isoOf(sc.end) };
}

const W = 6, H = 4; // a placed pane: half the 12-column board, 4 rows
/** ext.DASH with the descriptions added as widgets of ext.DASH.boards.pages[0], side by side from the first free row; the custom pages stay.
 *  shortcut: a local helper; switch to board.addWidget (app/src/dashboard/board.js, DSH step 2) once it is on main */
export function placeInDashboard(dash, descs) {
  const d = dash && typeof dash === 'object' ? dash : {};
  const pages = d.boards && Array.isArray(d.boards.pages) && d.boards.pages.length ? d.boards.pages : [{ id: 'B1', title: 'Dashboard', filters: {}, widgets: [] }];
  const widgets = Array.isArray(pages[0].widgets) ? pages[0].widgets.slice() : [];
  let y = widgets.reduce((m, w) => Math.max(m, w && w.layout ? w.layout.y + w.layout.h : 0), 0), x = 0;
  for (const desc of descs) {
    const ids = new Set(widgets.map(w => w && w.id)); let id = desc.id;
    for (let k = 2; ids.has(id); k++) id = desc.id + '-' + k;
    if (x + W > GRID_COLS) { x = 0; y += H; }
    const r = normalizeDescription({ ...desc, id, layout: { x, y, w: W, h: H } });
    if (r.ok) { widgets.push(r.value); x += W; }
  }
  return { ...d, boards: { ...(d.boards || {}), pages: [{ ...pages[0], widgets }, ...pages.slice(1)] } };
}
/** the widgets of the first board page */
export function placedWidgets(project) {
  const b = project && project.ext && project.ext.DASH && project.ext.DASH.boards, pg = b && Array.isArray(b.pages) && b.pages[0];
  return (pg && Array.isArray(pg.widgets) && pg.widgets) || [];
}
