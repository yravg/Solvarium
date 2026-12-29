// DSH step 2: the board pages of ext.DASH.boards (DSH-001..006, PRD 7.1). Pure: every op returns a new page; nothing here touches the DOM.
//   page = { id, title, filters: { wbs, phase, responsible, period }, style?: { name, skin, mode } (styles.js, DFS-020), widgets: [description with layout { x, y, w, h } on the 12-column grid] }
// Widgets pass normalizeDescription (describe.js) on the way in, so a board read from a project file, a personal copy, a template or the agent
// is validated once here. Layout rule: snap to whole cells, no overlap; the widget being placed keeps its cell and the ones it lands on move down.
import { normalizeDescription, GRID_COLS } from './describe.js';
import { boardDescriptions } from './convert.ts';
import { CATALOGUE } from './catalogue.ts';
import { occupiedDays } from '../workspace/logic/loading.js';
import { floatHistogram } from '../agent/dcma.js';
import { evaluateQuery } from './query.js';
import { normalizeStyle, unknownStyle } from './styles.ts';
import { passes, paintable } from './format.ts';
import type { TileFilterRule } from './format.ts';

export interface BoardFilters {
  wbs: string;
  phase: string;
  responsible: string;
  period: string;
  cross?: CrossFilter | null;
  ids?: string[] | null;
  tile?: TileFilterRule[] | null;
}

export interface CrossFilter {
  from: string;
  field?: string;
  value?: string;
  ids?: string[];
  label: string;
}

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BoardPage {
  id: string;
  title: string;
  filters: BoardFilters;
  widgets: any[];
  style?: any;
  styleWas?: string;
  gen?: Record<string, any>;
}

export const DEFAULT_FILTERS: Readonly<BoardFilters> = Object.freeze({ wbs: 'All', phase: 'All', responsible: 'All', period: 'week' });
export const FILTER_PERIODS: string[] = ['day', 'week', 'month'];
export const OVERVIEW_ID = 'overview';
export const PERSONAL_KEY = 'solvarium.dash.personal.v1';
const MAX_PAGES = 20, MAX_WIDGETS = 40, MAX_STR = 120;
// default size per form when a description has no layout (w columns, h rows of 60 px)
const SIZE: Record<string, [number, number]> = { kpi: [12, 2], stepper: [12, 3], table: [12, 4], chips: [6, 2], notes: [6, 3], pie: [4, 4], progress: [6, 4], ranked: [6, 4] };
const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === 'object' && !Array.isArray(x);

// ---------------------------------------------------------------- layout
const hit = (a: WidgetLayout, b: WidgetLayout): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** widgets with their layouts settled: `fixedId` keeps its cell, every other widget (top to bottom) moves down until it overlaps nothing placed */
function settle(widgets: any[], fixedId?: string): any[] {
  const placed: WidgetLayout[] = [], out = new Map<any, any>();
  const fixed = widgets.find(w => w.id === fixedId);
  if (fixed) { placed.push(fixed.layout); out.set(fixed, fixed); }
  for (const w of widgets.filter(x => x !== fixed).sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x)) {
    const L = { ...w.layout };
    for (let o = placed.find(p => hit(p, L)); o; o = placed.find(p => hit(p, L))) L.y = o.y + o.h;
    placed.push(L); out.set(w, L.y === w.layout.y ? w : { ...w, layout: L });
  }
  return widgets.map(w => out.get(w));
}
const cell = (L: Partial<WidgetLayout>): WidgetLayout => { const w = Math.min(GRID_COLS, Math.max(1, Math.round(+(L.w ?? 1)) || 1)), h = Math.min(48, Math.max(1, Math.round(+(L.h ?? 1)) || 1));
  return { x: Math.min(GRID_COLS - w, Math.max(0, Math.round(+(L.x ?? 0)) || 0)), y: Math.max(0, Math.round(+(L.y ?? 0)) || 0), w, h }; };
const withLayout = (page: BoardPage, id: string, f: (L: WidgetLayout) => Partial<WidgetLayout>): BoardPage => {
  const w = page.widgets.find(x => x.id === id); if (!w) return page;
  return { ...page, widgets: settle(page.widgets.map(x => (x === w ? { ...x, layout: cell(f(x.layout)) } : x)), id) };
};

/** the row under the lowest widget (where a new widget goes) */
export const firstFreeRow = (page: any): number => page.widgets.reduce((m: number, w: any) => Math.max(m, w.layout.y + w.layout.h), 0);
/** canvas D11: where the agent puts a new widget: full width under the top KPI strip, else the first free row (the at of addWidget) */
export function agentSlot(page: any): { x: number; y: number; w?: number } {
  const k = page.widgets.filter((w: any) => w.form === 'kpi'), top = Math.min(...k.map((w: any) => w.layout.y));
  return k.length ? { x: 0, y: Math.max(...k.filter((w: any) => w.layout.y === top).map((w: any) => w.layout.y + w.layout.h)), w: GRID_COLS } : { x: 0, y: firstFreeRow(page) };
}

// ---------------------------------------------------------------- page ops
export function newPage(pages: BoardPage[], title: string): BoardPage {
  let i = pages.length + 1; while (pages.some(p => p.id === 'B' + i)) i++;
  return { id: 'B' + i, title: String(title || '').slice(0, MAX_STR), filters: { ...DEFAULT_FILTERS }, widgets: [] };
}

/** desc (untrusted) placed at `at` { x, y } or, without it, at its own layout or the first free row; refused (same page back) when invalid or full */
export function addWidget(page: any, desc: any, at?: Partial<WidgetLayout>): BoardPage {
  const r: any = normalizeDescription(desc); if (!r.ok || page.widgets.length >= MAX_WIDGETS) return page;
  const d = r.value, [dw, dh] = SIZE[d.form] || [6, 4], base = d.layout || { x: 0, y: firstFreeRow(page), w: dw, h: dh };
  let id = d.id, k = 1; while (page.widgets.some((w: any) => w.id === id)) id = d.id + '-' + ++k;
  const w = { ...d, id, layout: cell(at ? { ...base, ...at } : base) };
  return { ...page, widgets: settle([...page.widgets, w], id) };
}
/** canvas D04: the widget editor's description (untrusted) replaces widget `id`, keeping its id and cell; refused (same page back) when invalid */
export function setWidget(page: any, id: string, desc: any): BoardPage {
  const w = page.widgets.find((x: any) => x.id === id), r: any = w && normalizeDescription({ ...desc, id, layout: w.layout });
  return r && r.ok ? { ...page, widgets: page.widgets.map((x: any) => (x === w ? r.value : x)) } : page;
}
export const removeWidget = (page: any, id: string): BoardPage => (page.widgets.some((w: any) => w.id === id) ? { ...page, widgets: page.widgets.filter((w: any) => w.id !== id) } : page);
export const moveWidget = (page: any, id: string, x: number, y: number): BoardPage => withLayout(page, id, (L) => ({ ...L, x, y }));
export const resizeWidget = (page: any, id: string, w: number, h: number): BoardPage => withLayout(page, id, (L) => ({ ...L, w, h, x: Math.min(L.x, GRID_COLS - Math.max(1, Math.round(+w) || 1)) }));

function normFilters(f: unknown): BoardFilters {
  const x = isObj(f) ? f : {}, out: BoardFilters = { ...DEFAULT_FILTERS };
  for (const k of ['wbs', 'phase', 'responsible'] as const) if (typeof x[k] === 'string' && x[k]) out[k] = x[k].slice(0, MAX_STR);
  if (FILTER_PERIODS.includes(x.period)) out.period = x.period;
  return out;
}
export const setFilters = (page: any, patch: unknown): BoardPage => ({ ...page, filters: normFilters({ ...page.filters, ...(isObj(patch) ? patch : {}) }) });

/** the page filters as the widget query sees them: the page period (a whole-project widget keeps 'project'). The activity filters
 *  (WBS, phase, responsible) are applied to the project by scopeFilters, so every source follows them, not only the owner-aware ones. */
export function applyFilters(query: any, filters?: BoardFilters | null): any {
  if (!filters || query.period === 'project') return query;
  return { ...query, period: filters.period };
}

// ---------------------------------------------------------------- activity filters
const phaseOf = (a: any): string => String(a.wbs || '').split(' / ')[0];
// shortcut: Responsible = the crews (resources) an activity books, or its `responsible` text when an import sets one; switch to an OBS owner when F55 lands on activities
const respOf = (a: any): string[] => (a.responsible ? [String(a.responsible)] : Object.keys(a.req || {}).filter(k => a.req[k] > 0));

/** the values the filter rail offers: WBS paths, top WBS levels (empty when they equal the WBS), responsible { value, label } */
export function filterOptions(project: any): { wbs: string[]; phase: string[]; responsible: Array<{ value: string; label: string }> } {
  const acts: any[] = project.activities || [], uniq = (xs: any[]): string[] => [...new Set(xs.filter(Boolean))];
  const wbs = uniq(acts.map(a => a.wbs)), phase = uniq(acts.map(phaseOf));
  const names = new Map<string, string>((project.resources || []).map((r: any) => [r.id, r.name || r.id]));
  return { wbs, phase: phase.length === wbs.length && phase.every(p => wbs.includes(p)) ? [] : phase,
    responsible: uniq(acts.flatMap(respOf)).map(v => ({ value: v, label: names.get(v) || v })) };
}

/** the project cut to the filtered activities and the resource usage of those activities on the shown schedule (null = no filter, use schedule.usage) */
export function scopeFilters(project: any, schedule: any, filters?: BoardFilters | null): { project: any; usage: Record<string, Int16Array> | null } {
  const f = filters || DEFAULT_FILTERS, ids = f.ids ? new Set(f.ids) : null, tile = f.tile && f.tile.length ? f.tile : null;
  if (f.wbs === 'All' && f.phase === 'All' && f.responsible === 'All' && !ids && !tile) return { project, usage: null };
  const keep = (a: any): boolean => (f.wbs === 'All' || a.wbs === f.wbs || String(a.wbs || '').startsWith(f.wbs + ' / ')) && (f.phase === 'All' || phaseOf(a) === f.phase)
    && (f.responsible === 'All' || respOf(a).includes(f.responsible)) && (!ids || ids.has(a.id)) && (!tile || tileKeep(a, tile));
  const acts = project.activities.filter(keep), len = (Math.max(project.horizon | 0, Math.ceil(schedule.makespan || 0)) + 2);
  const usage: Record<string, Int16Array> = Object.fromEntries((project.resources || []).map((r: any) => [r.id, new Int16Array(len)]));
  // the engine's booking rule (engine.js bookUsage) on the shown start dates. shortcut: in-progress activities book their whole duration, not the remaining window; read res.pieces when a split plan is shown
  for (const a of acts) {
    if (a.kind === 'LOE' || a.status === 'Complete' || schedule.S[a.id] === undefined) continue;
    const days = occupiedDays(project, a, schedule.S[a.id]);
    for (const [rid, u] of Object.entries(a.req || {}) as [string, number][]) if (u && usage[rid]) for (const t of days) if (t < len) usage[rid][t] += u;
  }
  return { project: { ...project, activities: acts }, usage };
}

/** one widget's values on the page: the filters cut the activities (and the usage of the shown plan), the page period drives the query;
 *  a widget with followFilters off sees the whole project. schedule = the CPM the panes read, shown = the plan on screen (its usage) */
export function evaluateWidget(desc: any, filters: BoardFilters | null | undefined, { project, schedule, shown = schedule, ctx = {} }: { project: any; schedule: any; shown?: any; ctx?: Record<string, any> }): any {
  const f = desc.options.followFilters ? filters : null, sc = scopeFilters(project, shown, effectiveFilters(desc, filters));
  return evaluateQuery(sc.project, schedule, applyFilters(desc.query, f), sc.usage ? { ...ctx, usage: sc.usage } : ctx);
}

// ---------------------------------------------------------------- DFS-008: tile filters and cross-filter
const STATUS = (a: any): string => (a.status === 'Complete' ? 'Complete' : a.status === 'Active' ? 'Active' : 'Not started');
/** an activity against a tile filter (format.filter): fields wbs, phase, status, id, name, or responsible (any crew it books) */
function tileKeep(a: any, flt: TileFilterRule[]): boolean {
  const row = { id: a.id, name: a.name, wbs: a.wbs, phase: phaseOf(a), status: STATUS(a) }, resp = respOf(a);
  const one = (v: string, r: TileFilterRule): boolean => passes({ responsible: v }, [r]);
  return flt.every(r => (r.field !== 'responsible' ? passes(row, [r]) : r.op === 'ne' ? resp.every(v => one(v, r)) : resp.some(v => one(v, r))));
}
/** the activity filters one widget sees: the page filters (when it follows them), then the cross-filter of another tile (unless its own
 *  format.interact.crossFilter is off), then its own tile filter. filters.cross = crossOf(...) of the clicked tile, on screen only. */
function effectiveFilters(desc: any, filters?: BoardFilters | null): BoardFilters | null | undefined {
  const fmt = desc.format || {}, cross = filters && filters.cross, useX = cross && cross.from !== desc.id && !(fmt.interact && fmt.interact.crossFilter === false);
  const base = desc.options.followFilters && filters ? filters : DEFAULT_FILTERS;
  if (!useX && !(fmt.filter && fmt.filter.length)) return desc.options.followFilters ? filters : null;
  return { ...base, ...(useX && cross.field ? { [cross.field]: cross.value } : {}), ids: useX && cross.ids ? cross.ids : null, tile: fmt.filter || null };
}
/** a clicked mark of `desc` -> the cross-filter of the other tiles: a WBS / phase / responsible value when the label is one (options =
 *  filterOptions), else the activities behind the mark (idsOf = drillIds on the shown plan); null = nothing to filter by (drill-down instead) */
export function crossOf(desc: any, mark: any, options: { wbs: string[]; phase: string[]; responsible: Array<{ value: string; label: string }> }, idsOf?: (desc: any, mark: any) => string[] | null): CrossFilter | null {
  if (!mark) return null;
  const l = mark.label, from = desc.id;
  if (l != null) {
    if (options.wbs.includes(l)) return { from, field: 'wbs', value: l, label: l };
    if (options.phase.includes(l)) return { from, field: 'phase', value: l, label: l };
    const r = options.responsible.find(x => x.value === l || x.label === l); if (r) return { from, field: 'responsible', value: r.value, label: r.label };
  }
  if (desc.query.source === 'milestones' || !idsOf) return null;
  const ids = idsOf(desc, mark);
  return ids && ids.length ? { from, ids, label: l != null ? String(l) : mark.text || '' } : null;
}
export const sameCross = (a: CrossFilter | null | undefined, b: CrossFilter | null | undefined): boolean => !!a && !!b && a.from === b.from && a.field === b.field && a.value === b.value && a.label === b.label;

/** Switch chart: the forms that can draw this result (labelled bars / slices, or a time series; banana needs two curves) */
export function switchForms(res: any): string[] {
  if (res.series.some((s: any) => s.pts.some((p: any) => p.label != null))) return ['ranked', 'pie', 'histogram', 'table'];
  return ['line', 'histogram', 'stacked', 'scurve', ...(res.series.length >= 2 ? ['banana'] : []), 'table', 'kpi'];
}
/** the widget drawn as `form`, query, format and cell kept (one undo step for the caller); refused (same page) for an unknown form */
export const setForm = (page: BoardPage, id: string, form: string): BoardPage => { const w = page.widgets.find(x => x.id === id); return w ? setWidget(page, id, { ...w, form }) : page; };

/** DFS-009: the source tile's look (format without its tile filter) onto `ids` (or 'all' = every other tile). Series colours go by role:
 *  the source's i-th series to the target's i-th (namesOf(widget) = its series names, from the evaluated tile); data never changes. */
export function paintFormat(page: BoardPage, srcId: string, ids: 'all' | string[], namesOf?: (w: any) => string[]): BoardPage {
  const src = page.widgets.find(w => w.id === srcId); if (!src) return page;
  const look = paintable(src.format), sNames = namesOf ? namesOf(src) : null;
  const targets = new Set(ids === 'all' ? page.widgets.filter(w => w.id !== srcId).map(w => w.id) : ids.filter(x => x !== srcId));
  const byRole = (w: any) => {
    if (!sNames || !namesOf) return look;
    const tNames = namesOf(w), map = (n: string) => tNames[sNames.indexOf(n)], out: any = { ...look };
    if (look.series) out.series = Object.fromEntries(Object.entries(look.series).map(([k, v]) => [map(k), v]).filter(([k]) => k));
    if (look.axes && look.axes.y2 && look.axes.y2.series) out.axes = { ...look.axes, y2: { ...look.axes.y2, series: look.axes.y2.series.map(map).filter(Boolean) } };
    return out;
  };
  return { ...page, widgets: page.widgets.map(w => {
    if (!targets.has(w.id)) return w;
    const own = w.format && w.format.filter, r: any = normalizeDescription({ ...w, format: { ...byRole(w), ...(own ? { filter: own } : {}) } });
    return r.ok ? r.value : w;
  }) };
}
/** DFS-007: options.height (px) -> grid rows of the page pitch { rowH, gap } (the tile snaps to whole rows) */
export const rowsFor = (px: number, pitch: { rowH: number; gap: number }): number => Math.max(1, Math.round((px + pitch.gap) / pitch.rowH));

/** canvas D11: `page` as an open agent proposal (`after` = its whole ext.DASH, `wid` = its widget) would leave it, for the ghost on the board:
 *  { page: the proposed widgets at their proposed cells + the removed ones in their old cells, marks: { id: 'add' | 'remove' | 'move' | 'change' } }.
 *  Only the proposal's own widget is marked as moved (not the tiles the layout rule pushes down). null = the proposal does not change this page. */
export function ghostOf(page: any, after: any, wid?: string): { page: BoardPage; marks: Record<string, string | null> } | null {
  const next = boardsOf(after).pages.find(p => p.id === page.id); if (!next) return null;
  const was = new Map<string, any>(page.widgets.map((w: any) => [w.id, w])), body = (w: any) => JSON.stringify({ ...w, layout: null }), marks: Record<string, string | null> = {};
  for (const w of next.widgets) { const o: any = was.get(w.id); marks[w.id] = !o ? 'add' : body(o) !== body(w) ? 'change' : w.id === wid && JSON.stringify(o.layout) !== JSON.stringify(w.layout) ? 'move' : null; }
  const gone = page.widgets.filter((w: any) => !next.widgets.some(x => x.id === w.id));
  for (const w of gone) marks[w.id] = 'remove';
  return Object.values(marks).some(Boolean) ? { page: { ...page, widgets: [...next.widgets, ...gone] }, marks } : null;
}

/** the page an open proposal makes (create_from_template, the first widget on an empty board): `pageId` of its ext.DASH (`after`) when
 *  `boards` has no such page yet, else null. The Board shows it as a "Proposed page · not applied" tab, its widgets as ghosts (ghostOf). */
export function proposedPage(boards: { pages: BoardPage[] }, after: any, pageId: string | null | undefined): BoardPage | null {
  return pageId == null || boards.pages.some(p => p.id === pageId) ? null : boardsOf(after).pages.find(p => p.id === pageId) || null;
}

const RANK: Record<string, number> = { green: 0, amber: 1, red: 2 };
/** DSH-012: the worst threshold a value crosses ('red' | 'amber' | 'green' | null); the tiles (Chart.tsx) and the agent (tools.js) share it */
export function ragOf(v: number, thresholds?: Array<{ below?: string; above?: string; at: number }> | null): string | null {
  let worst: string | null = null;
  for (const r of thresholds || []) { const k = r.below != null && v < r.at ? r.below : r.above != null && v > r.at ? r.above : null; if (k && (worst == null || RANK[k] > RANK[worst])) worst = k; }
  return worst;
}
export const worseRag = (a: string | null, b: string | null): string | null => (a == null || (b != null && RANK[b] > RANK[a]) ? b : a);

// ---------------------------------------------------------------- values table and drill-down
/** an evaluateQuery result as a table (the tile's text alternative, one XLSX sheet / CSV file): rows per period or label, a column per series */
export function tableOf(res: any, fmtT?: (t: number) => string): { head: string[]; rows: any[][]; marks: any[] } {
  if (res.text != null && !res.series.length) return { head: ['Text'], rows: [[res.text]], marks: [{}] };
  const unit = res.unit ? ' (' + res.unit + ')' : '', keys = new Map<string, { name: string; t: number }>();
  for (const s of res.series) for (const q of s.pts) { const k = q.label != null ? 'l:' + q.label : 't:' + q.t; if (!keys.has(k)) keys.set(k, { name: q.label != null ? q.label : (fmtT ? fmtT(q.t) : String(q.t)), t: q.t }); }
  const order = [...keys].sort((a, b) => a[1].t - b[1].t);
  const rows = order.map(([k, r]) => [r.name, ...res.series.map((s: any) => { const q = s.pts.find((p: any) => (p.label != null ? 'l:' + p.label : 't:' + p.t) === k); return q ? q.v : null; })]);
  // marks: the drill-down mark of each row ({ label } or the period { t0, t1 })
  const marks = order.map(([k, r], i) => (k.startsWith('l:') ? { label: r.name } : { t0: r.t, t1: order[i + 1] ? order[i + 1][1].t : r.t + (i ? r.t - order[i - 1][1].t : 1) }));
  return { head: ['Period', ...res.series.map((s: any) => s.name + unit)], rows, marks };
}

/** the activities behind one mark of a widget (DSH-005): mark = { label } of a labelled bar / slice, or { t0, t1 } of a period; null = no list */
export function drillIds(project: any, schedule: any, desc: any, mark: any): any {
  const q = desc.query, acts: any[] = project.activities;
  if (q.source === 'float') { const b = floatHistogram(project, schedule).find((x: any) => x.label === mark.label); return b ? b.ids : null; }
  if (q.source === 'activities' || q.source === 'milestones') {
    const m = q.measure || 'status', st = (a: any) => (a.status === 'Complete' ? 'Complete' : a.status === 'Active' ? 'Active' : 'Not started');
    const by = q.source === 'milestones' ? (a: any) => a.dur === 0 && a.name === mark.label : m === 'wbs' ? (a: any) => (String(a.wbs || '').split(' / ')[0] || '(no WBS)') === mark.label : m === 'status' ? (a: any) => st(a) === mark.label : null;
    return by ? acts.filter(by).map(a => a.id) : null;
  }
  if (mark.t0 == null || !['cost', 'resource', 'eva', 'userfield', 'cash', 'material'].includes(q.source)) return null;
  const ids: string[] = q.source === 'resource' ? q.ids || [] : [];
  return acts.filter(a => schedule.S[a.id] < mark.t1 && schedule.F[a.id] > mark.t0 && (q.source !== 'resource' || Object.keys(a.req || {}).some(k => a.req[k] > 0 && (!ids.length || ids.includes(k))))).map(a => a.id);
}

// ---------------------------------------------------------------- stored boards, legacy pages, the overview template
function normPage(p: unknown): BoardPage | null {
  if (!isObj(p) || p.id == null || String(p.id).trim() === '') return null;
  let page: BoardPage = { id: String(p.id).slice(0, 64), title: String(p.title || '').slice(0, MAX_STR), filters: normFilters(p.filters), widgets: [] };
  for (const w of Array.isArray(p.widgets) ? p.widgets : []) { const r: any = normalizeDescription(w); if (r.ok && r.value.layout && !page.widgets.some(x => x.id === r.value.id) && page.widgets.length < MAX_WIDGETS) page.widgets.push(r.value); }
  page = { ...page, widgets: settle(page.widgets) };
  if (p.style != null) page.style = normalizeStyle(p.style); // an unknown style name falls back to Classic
  const was = unknownStyle(p.style) || (page.style && page.style.name === 'classic' && typeof p.styleWas === 'string' ? unknownStyle({ name: p.styleWas }) : null);
  if (was) page.styleWas = was; // ... and the page keeps the name it asked for, so the board says so until a style is picked (DFS step 1 notice)
  return page;
}
/** ext.DASH -> { pages } (the board pages; ext.DASH.pages / layouts / zoom stay the custom pages of dashboardCompose.js) */
export function boardsOf(dash: unknown): { pages: BoardPage[] } {
  const raw = isObj(dash) && isObj(dash.boards) && Array.isArray(dash.boards.pages) ? dash.boards.pages : [];
  return { pages: raw.map(normPage).filter((p): p is BoardPage => p !== null).slice(0, MAX_PAGES) };
}
/** one custom page of ext.DASH ({ id, name, elements }) as a board page (DSH-013), through convert.ts */
export function pageFromLegacy(pg: any): BoardPage | null {
  const conv = boardDescriptions({ ext: { DASH: { pages: [pg] } } })[0];
  return normPage({ id: pg.id, title: pg.name, widgets: conv ? conv.widgets : [] });
}
/** DSH-001: the fixed overview as an editable page; Reset deletes it and the fixed overview shows again */
export function overviewPage(): BoardPage {
  const C = (row: string, id: string, title: string, layout: WidgetLayout) => ({ ...CATALOGUE.find(c => c.id === row)!.description, id, title, layout });
  return normPage({ id: OVERVIEW_ID, title: 'Project overview', widgets: [
    C('C36', 'ov-health', 'Health checks (DCMA)', { x: 0, y: 0, w: 12, h: 2 }),
    C('C38', 'ov-ms', 'Milestones', { x: 0, y: 2, w: 12, h: 3 }),
    C('C37', 'ov-float', 'Float distribution', { x: 0, y: 5, w: 4, h: 4 }),
    C('C25', 'ov-status', 'Activity status', { x: 4, y: 5, w: 4, h: 4 }),
    C('C05', 'ov-res', 'Resource allocation', { x: 8, y: 5, w: 4, h: 4 }),
  ] })!;
}

// ---------------------------------------------------------------- personal copies (DSH-006): one per user and project, in this browser
const readAll = (storage: Storage): Record<string, any> => { try { const j = JSON.parse(storage.getItem(PERSONAL_KEY) || '{}'); return isObj(j) ? j : {}; } catch { return {}; } };
// the local user keeps the bare project code, so the copies made before accounts still read; a signed-in user (state/ganttLayouts.js gtUser) gets their own
const slot = (code: string, user?: string): string => (user && user !== 'local' ? user + ' · ' + code : code);
export function readPersonal(storage: Storage, code: string, user?: string): { pages: BoardPage[] } | null { const x = readAll(storage)[slot(code, user)]; return isObj(x) ? boardsOf({ boards: x }) : null; }
/** boards = null deletes the copy; "Reset to shared" writes the shared boards over it */
export function writePersonal(storage: Storage, code: string, boards: { pages: BoardPage[] } | null, user?: string): boolean {
  const all = readAll(storage), k = slot(code, user); if (boards) all[k] = { pages: boards.pages }; else delete all[k];
  try { storage.setItem(PERSONAL_KEY, JSON.stringify(all)); return true; } catch { return false; } // storage full or blocked: the copy stays in memory only
}
