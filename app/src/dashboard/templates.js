// DSH-020..022: the built-in template set (canvas D02, in its order), applying a template to a project, Spider Mode templates and template files.
// Pure. A template = { id, name, purpose, source, description, widgets: [description with layout], filters?, style? (DFS-024) }; a page = { id, title, filters, widgets }.
// Widgets are catalogue default descriptions (catalogue.js) laid out on the study grid: KPI strip on top, 2-3 chart rows, detail table last.
// Template files are a trust boundary (other workspaces, add-ins): importTemplateFile runs every widget through normalizeDescription.
import { CATALOGUE } from './catalogue.js';
import { normalizeDescription, PERIODS, GRID_COLS, ADDIN } from './describe.js';
import { evaluateQuery } from './query.js';
import { normalizeStyle, unknownStyle } from './styles.js';

const CAT = Object.fromEntries(CATALOGUE.map(c => [c.id, c]));
const FILTERS = { wbs: 'All', phase: 'All', responsible: 'All', period: 'week' };
const KIND = 'solvarium.dashboard-template', MAX_BYTES = 256 * 1024, MAX_WIDGETS = 60, FILE_SOURCES = ['By your company', 'By Community'];
const clone = (x) => JSON.parse(JSON.stringify(x));
const valid = (d) => { const r = normalizeDescription(d); if (!r.ok) throw new Error('template widget ' + d.id + ': ' + r.error); return r.value; };

/** a widget from a catalogue row ('notes' = a notes box with live tokens), with optional overrides { form, title, query, options } */
function widget(id, cat, layout, o = {}) {
  if (cat === 'notes') return valid({ v: 1, id, title: o.title || 'Notes', form: 'notes', query: { source: 'activities', measure: 'text', period: 'project', raw: { dash: { type: 'text', text: o.text || '' } } }, options: { followFilters: true }, layout });
  const d = CAT[cat].description;
  return valid({ ...d, id, title: o.title || d.title, form: o.form || d.form, query: { ...d.query, ...(o.query || {}) }, options: { ...d.options, ...(o.options || {}) }, layout });
}
/** rows of [catalogue, w, h, overrides?] -> widgets placed left to right, each row below the tallest tile of the row before */
function grid(rows) {
  let y = 0, i = 0; const out = [];
  for (const row of rows) {
    let x = 0, h = 0;
    for (const [cat, w, hh, o] of row) { out.push(widget('w' + ++i, cat, { x, y, w, h: hh }, o)); x += w; h = Math.max(h, hh); }
    if (x > GRID_COLS) throw new Error('template row wider than the grid');
    y += h;
  }
  return out;
}
// a KPI strip: kpi tiles sharing the full width, 2 rows high
const strip = (...tiles) => tiles.map(t => { const [cat, title, o] = Array.isArray(t) ? t : [t]; return [cat, GRID_COLS / tiles.length, 2, { form: 'kpi', ...(title ? { title } : {}), ...(o || {}) }]; });
const SPI_RAG = { thresholds: [{ at: 0.95, below: 'amber' }, { at: 0.9, below: 'red' }] };
const BY_WBS = { form: 'ranked', title: 'Activities by WBS', query: { measure: 'wbs' } };

// name, purpose, source, D02 card description, rows. Purposes follow the D02 filter; shortcut: D02 draws counts only, so the purpose of each card is inferred.
const BUILT_IN = [
  ['exec', 'Executive project summary', 'Executive', 'By Solvarium', 'KPI strip, banana, % gauge, milestones, DCMA, notes', [
    strip(['C38', 'Finish (forecast)'], ['C37', 'Critical'], ['C20', 'SPI / CPI', { options: SPI_RAG }], ['C36', 'DCMA 14']),
    [['C08', 8, 4], ['C25', 4, 4, { title: '% complete' }]],
    [['C36', 6, 4, { form: 'ranked', title: 'DCMA 14 check bar' }], ['notes', 6, 4, { title: 'Notes', text: '{{activities}} activities, {{complete}} complete' }]],
    [['C38', 12, 3]]]],
  ['pmo', 'Portfolio / PMO status', 'Executive', 'By Solvarium', 'status gauge, priority chips, projects by type, project card', [
    [['C25', 4, 4, { title: 'Status' }], ['C25', 8, 4, BY_WBS]],
    [['C43', 8, 3, { title: 'Priority chips' }], ['notes', 4, 3, { title: 'Project card', text: '{{name}}: {{activities}} activities, {{resources}} resources, {{complete}} complete' }]]]],
  ['milestones', 'Milestone tracker', 'Planner', 'By Solvarium', 'stepper BL vs forecast, slip days, late list', [
    strip(['C38', 'Finish (forecast)'], ['C37', 'Critical']),
    [['C38', 12, 3, { title: 'Baseline vs forecast' }]],
    [['C38', 12, 4, { form: 'table', title: 'Late milestones' }]]]],
  ['delay', 'Delay / constraint analysis', 'Planner', 'By Solvarium', 'delayed vs on-time by owner, delay buckets', [
    strip(['C43', 'Delayed'], ['C38', 'Finish (forecast)']),
    [['C37', 6, 4, { title: 'Delay buckets (float)' }], ['C43', 6, 4, { title: 'Delayed vs on time' }]],
    [['C22', 12, 4]]]],
  ['cost', 'Cost: budget vs actual', 'Cost and cash', 'By Solvarium', '035 histogram, banana 059, variance table', [
    strip(['C01', 'Cost to date'], ['C20', 'CPI', { options: SPI_RAG }]),
    [['C01', 6, 4], ['C08', 6, 4]],
    [['C26', 12, 4, { form: 'table', title: 'Variance table' }]]]],
  ['cash', 'Cash flow and funding', 'Cost and cash', 'By Solvarium', '570 cash flow, 560 financing, waterfall', [
    strip(['C01', 'Cost to date'], ['C08', 'Cumulative spend']),
    [['C17', 8, 4], ['C16', 4, 4]],
    [['C01', 12, 4, { form: 'waterfall', title: 'Cost waterfall' }]]]],
  ['site', 'Daily / weekly site board', 'Site', 'By Solvarium', 'last-week counters, planned vs actual, log', [
    strip(['C25', 'Activities by status'], ['C37', 'Critical'], ['C23', 'Overloads']),
    [['C20', 6, 4, { title: 'Planned vs actual' }], ['C40', 6, 4, { title: 'Log' }]]]],
  ['progress', 'Progress grid by WBS', 'Planner', 'By Solvarium', 'planned vs actual % per WBS', [
    [['C41', 12, 4]],
    [['C25', 12, 4, BY_WBS]]]],
  ['lookahead', 'Look-ahead and actions', 'Site', 'By Solvarium', '3-week look-ahead, action table', [
    strip(['C37', 'Critical'], ['C38', 'Finish (forecast)'], ['C25', 'Activities by status']),
    [['C40', 12, 5, { title: '3-week look-ahead' }]]]],
  ['resource-risk', 'Resource and risk performance', 'Risk', 'By Solvarium', 'labour 055, overload bar, risk counts', [
    [['C06', 6, 4], ['C23', 6, 4]],
    [['C32', 12, 4, { form: 'table', title: 'Risk counts' }]]]],
  ['kpi', 'KPI scorecard', 'Planner', 'By Solvarium', 'SPI / CPI / BEI cards, target vs actual', [
    [['C39', 4, 3, { form: 'kpi', title: 'SPI / CPI', options: SPI_RAG }], ['C20', 4, 3, { form: 'kpi', title: 'EVA' }], ['C36', 4, 3, { form: 'kpi', title: 'BEI and DCMA 14' }]],
    [['C38', 12, 4, { form: 'table', title: 'Target vs actual' }]]]],
  ['dcma', 'DCMA health', 'Planner', 'By Solvarium', '14 checks, trend over updates, failing list', [
    strip(['C36', 'DCMA 14']),
    [['C36', 6, 4, { form: 'histogram', title: '14 checks' }], ['C36', 6, 4, { form: 'pie', title: 'Pass / fail' }]],
    [['C36', 12, 4, { form: 'table', title: 'Failing checks' }]]]],
  ['eva', 'EVA pack', 'Cost and cash', 'By Solvarium', 'BCWS / BCWP / ACWP, PFactor forecast, CV / SV', [
    [['C20', 12, 4]],
    [['C28', 6, 4], ['C20', 6, 4, { form: 'kpi', title: 'CV / SV' }]]]],
  ['monte-carlo', 'Monte Carlo risk', 'Risk', 'By Solvarium', 'distribution, tornado, probability trend', [
    [['C29', 6, 4], ['C32', 6, 4]],
    [['C21', 12, 4]]]],
  ['modes-cost', 'Cost Modes 035 · 037 · 550-570', 'Spider Modes', 'By Spider Mode', 'stacked cost panes, components, flows',
    ['C01', 'C02', 'C15', 'C16', 'C17'].map(c => [[c, 12, 4]])],
  ['modes-resources', 'Resources Modes 050-060', 'Spider Modes', 'By Spider Mode', 'centre loads, hours and quantity',
    ['C05', 'C06', 'C07', 'C09'].map(c => [[c, 12, 4]])],
  ['modes-materials', 'Materials Modes 045-110', 'Spider Modes', 'By Spider Mode', 'consumption, IN x OUT balance', [
    [['C03', 6, 4], ['C13', 6, 4]],
    [['C04', 12, 4]]]],
];

export const TEMPLATES = BUILT_IN.map(([id, name, purpose, source, description, rows]) => ({ id: 'tpl-' + id, name, purpose, source, description, widgets: grid(rows) }));

// where the data behind a note is entered (D02 "Needs data": "Open Finance (F64)")
const WHERE = { F42: 'Costs (F42)', F49: 'User fields (F49)', F59: 'Materials (F59)', F60: 'Scenarios (F60)', F63: 'Success probability (F63)', F64: 'Resources · Finance (F64)' };
function whereOf(note) {
  const f = /\((F\d+)\)/.exec(note); if (f && WHERE[f[1]]) return WHERE[f[1]];
  if (/Monte Carlo/.test(note)) return 'Risk · Monte Carlo';
  if (/revisions/.test(note)) return 'Project · Revisions';
  if (/resources/i.test(note)) return 'Resources';
  return null; // not data the user can enter: the widget's builder comes in a later DSH step (the note says which)
}

/** template -> { page, missing: [{ widget, title, why, where }] }. A widget whose query gives no series and no text is listed with the evaluator's note. */
export function applyTemplate(template, project, schedule, ctx = {}) {
  const widgets = clone(template.widgets), missing = [];
  for (const w of widgets.filter(x => x.form !== ADDIN)) { // a code tile draws in its frame, nothing to evaluate
    const r = evaluateQuery(project, schedule, w.query, ctx);
    if (!r.series.length && r.text == null) { const why = r.note || 'Nothing to show'; missing.push({ widget: w.id, title: w.title, why, where: whereOf(why) }); }
  }
  const was = unknownStyle(template.style) || (typeof template.styleWas === 'string' ? template.styleWas : null);
  const style = template.style ? { style: normalizeStyle(template.style), ...(was ? { styleWas: was } : {}) } : {}; // DFS-024: the template keeps its style (an unknown one: Classic, named)
  return { page: { id: 'page-' + template.id, title: template.name, filters: { ...FILTERS, ...clone(template.filters || {}) }, widgets, ...style }, missing };
}

/** ext.SPMODES (io/spiderModes.js importModes: { modes: [{ code, name, panes: [description] }] }) -> a By Spider Mode template per Mode with panes */
export function templatesFromModes(spm) {
  const modes = spm && Array.isArray(spm.modes) ? spm.modes : [], seen = new Set();
  return modes.flatMap(m => {
    if (!m || typeof m !== 'object' || !Array.isArray(m.panes) || !['string', 'number'].includes(typeof m.code) || m.code === '' || seen.has(String(m.code))) return [];
    seen.add(String(m.code)); // one template per Mode code: the id is built from it
    const widgets = m.panes.slice(0, MAX_WIDGETS).map(p => normalizeDescription(p)).filter(r => r.ok)
      .map((r, i) => ({ ...r.value, layout: { x: 0, y: i * 4, w: GRID_COLS, h: 4 } })); // panes stack full width, as on the Gantt
    if (!widgets.length) return [];
    const code = String(m.code).slice(0, 16), name = String(m.name || '').slice(0, 80);
    return [{ id: 'mode-' + code, name: ('Mode ' + code + ' ' + name).trim(), purpose: 'Spider Modes', source: 'By Spider Mode', description: widgets.length + ' pane' + (widgets.length === 1 ? '' : 's') + ' from the imported Mode', widgets }];
  });
}

// ---------------------------------------------------------------- template files (DSH-022)
const text =(x, cap) => (x == null ? '' : String(x).slice(0, cap));
const tagsOf = (t) => (Array.isArray(t) ? t.filter(x => typeof x === 'string' && x.trim()).slice(0, 12).map(x => x.trim().slice(0, 40)) : []);
const filtersOf = (f) => ({ ...FILTERS, period: f && PERIODS.includes(f.period) ? f.period : FILTERS.period });

/** one widget with everything that names a project item removed: its id, free title, owner id, item ids, baseline label, raw import data, notes text
 *  (live tokens kept), pictures, series colours (keyed by series names). What stays: catalogue row, form, query structure, options, thresholds, layout,
 *  and a custom-page element's type (convert.js fromDescription reads it). shortcut: query.measure is kept, so a user-field key stays; strip it if
 *  user-field keys start carrying client words. */
function stripWidget(w, i) {
  const q = { ...w.query }, o = { ...w.options };
  delete q.ids; delete q.raw;
  if (q.owner) q.owner = { type: q.owner.type };
  if (q.baseline != null) q.baseline = 'baseline';
  const dash = w.query.raw && w.query.raw.dash;
  if (dash && typeof dash.type === 'string') q.raw = { dash: dash.type === 'text' ? { type: 'text', text: (String(dash.text || '').match(/\{\{\w+\}\}/g) || []).join(' ') } : { type: dash.type } };
  if (w.form === ADDIN) q.raw = w.query.raw; // the add-in key and window: a public package name, never the tile's code or data
  if (o.colors) { if (o.colors.main) o.colors = { main: o.colors.main }; else delete o.colors; }
  const title = w.catalogue && CAT[w.catalogue] ? CAT[w.catalogue].title : w.form === 'notes' ? 'Notes' : w.form === ADDIN ? w.title : ''; // a code tile's title is its add-in window's name
  return { ...w, id: 'w' + (i + 1), title, query: q, options: o };
}

/** a page -> a By your company template. meta: { name, description?, tags?, purpose? } (typed by the user, kept as typed). */
export function saveAsTemplate(page, meta = {}) {
  const widgets = (page.widgets || []).slice(0, MAX_WIDGETS).map(w => normalizeDescription(w)).filter(r => r.ok).map((r, i) => normalizeDescription(stripWidget(r.value, i)).value);
  const name = text(meta.name, 80) || 'My template';
  return { id: 'my-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), name, purpose: text(meta.purpose, 40) || 'My templates', source: 'By your company',
    description: text(meta.description, 200), tags: tagsOf(meta.tags), filters: filtersOf(page.filters), widgets, ...(page.style ? { style: normalizeStyle(page.style) } : {}) };
}

export function exportTemplateFile(t) {
  return JSON.stringify({ kind: KIND, v: 1, id: t.id, name: t.name, purpose: t.purpose, source: t.source, description: t.description, tags: t.tags || [], filters: t.filters || { ...FILTERS }, widgets: t.widgets, ...(t.style ? { style: t.style } : {}) }, null, 1);
}

/** file text (untrusted) -> { ok: true, value: template } | { ok: false, error } */
export function importTemplateFile(src) {
  const fail = (error) => ({ ok: false, error });
  if (typeof src !== 'string') return fail('a template file must be text');
  if (new TextEncoder().encode(src).length > MAX_BYTES) return fail('the file is larger than 256 KB');
  let f; try { f = JSON.parse(src); } catch { return fail('the file is not JSON'); }
  if (!f || typeof f !== 'object' || f.kind !== KIND) return fail("not a dashboard template (kind must be '" + KIND + "')");
  if (f.v !== 1) return fail('unsupported template version ' + text(f.v, 16));
  if (typeof f.name !== 'string' || !f.name.trim()) return fail('the template has no name');
  if (!Array.isArray(f.widgets)) return fail('widgets must be a list');
  if (f.widgets.length > MAX_WIDGETS) return fail('more than 60 widgets');
  const widgets = [];
  for (let i = 0; i < f.widgets.length; i++) {
    const r = normalizeDescription(f.widgets[i]); if (!r.ok) return fail('widget ' + (i + 1) + ': ' + r.error);
    if (widgets.some(w => w.id === r.value.id)) return fail('widget ' + (i + 1) + ": duplicate id '" + r.value.id + "'"); // the board keys tiles by id
    widgets.push(r.value);
  }
  return { ok: true, value: { id: text(f.id, 64) || 'file-template', name: f.name.trim().slice(0, 80), purpose: text(f.purpose, 40) || 'My templates', source: FILE_SOURCES.includes(f.source) ? f.source : FILE_SOURCES[0],
    description: text(f.description, 200), tags: tagsOf(f.tags), filters: filtersOf(f.filters), widgets, ...(f.style != null ? { style: normalizeStyle(f.style), ...(unknownStyle(f.style) ? { styleWas: unknownStyle(f.style) } : {}) } : {}) } };
}
