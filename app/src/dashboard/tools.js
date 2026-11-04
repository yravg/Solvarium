// DSH-030..033: the dashboard tools, one plain function each, shared by the chat (agent/dashChat.js) and later the solv CLI, MCP and WebMCP
// doors (same input, same output: dashHash). Pure: nothing here writes; a tool returns the board it would make and the caller applies it on Accept.
//   runDashTool(tool, dash, args, env) -> { ok: true, proposal: { tool, title, label, page, diff: [line], before, after } }
//                                       | { ok: true, text, widget, page } (explain_widget) | { ok: false, error }
//   dash = project.ext.DASH (or null); before / after = the whole ext.DASH, so Accept is one api.setExt('DASH', after, label) = one named undo step.
//   env = { project, schedule, shown?, ctx? } as board.js evaluateWidget reads it. args have passed agent/dashChat.js normalizeDashArgs.
// Page ops, templates and suggestions come from board.js / templates.js / suggest.js; this file only finds the page and widget and words the diff.
import { DASH_TOOLS } from '../agent/intents.js';
import { boardsOf, newPage, addWidget, removeWidget, moveWidget, resizeWidget, setFilters, evaluateWidget, agentSlot, ragOf, worseRag, paintFormat } from './board.js';
import { normalizeDescription } from './describe.js';
import { mergeFormat, paintable } from './format.js';
import { STYLES, STYLE_IDS, normalizeStyle, styleLabel } from './styles.js';
import { CATALOGUE } from './catalogue.js';
import { TEMPLATES, applyTemplate } from './templates.js';
import { suggestTemplates } from './suggest.js';

const CAT = Object.fromEntries(CATALOGUE.map(c => [c.id, c]));
const MAX_PAGES = 20; // board.js boardsOf keeps 20
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const fail = (error) => ({ ok: false, error });
const clone = (x) => JSON.parse(JSON.stringify(x));
const q = (s) => '"' + s + '"';
const fmt = (v) => (v == null || !Number.isFinite(+v) ? '—' : String(Math.round(v * 100) / 100));

// ---------------------------------------------------------------- determinism: a stable hash of any tool result (key order ignored)
const stable = (x) => (Array.isArray(x) ? '[' + x.map(stable).join(',') + ']'
  : isObj(x) ? '{' + Object.keys(x).sort().filter(k => x[k] !== undefined).map(k => JSON.stringify(k) + ':' + stable(x[k])).join(',') + '}'
  : JSON.stringify(x === undefined ? null : x));
/** FNV-1a over the stable JSON: 8 hex digits */
export function dashHash(x) {
  const s = stable(x); let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------- finding a page and a widget by id or by words
const STOP = new Set(['the', 'a', 'an', 'my', 'this', 'that', 'tile', 'widget', 'chart', 'graph', 'card', 'pane', 'panel', 'page', 'board', 'dashboard']);
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9%&]+/).filter(w => w && !STOP.has(w));
const FORM_ALIAS = { pie: 'doughnut donut', histogram: 'bar bars column columns', stacked: 'bar bars column columns', kpi: 'kpi', scurve: 's-curve', ranked: 'bar bars' };
const hay = (w) => [w.id, w.title, w.form, FORM_ALIAS[w.form], w.catalogue && CAT[w.catalogue].title, w.query.source, w.query.measure].filter(Boolean).join(' ').toLowerCase();

/** ref = a page id or words of its title; null = the first page. -> the page or null */
export function findPage(dash, ref) {
  const pages = boardsOf(dash).pages;
  if (ref == null || ref === '') return pages[0] || null;
  const ws = words(ref);
  return pages.find(p => p.id === ref) || (ws.length ? pages.find(p => ws.every(w => p.title.toLowerCase().includes(w))) : null) || null;
}
/** ref = a widget id or words of its title, form or catalogue row; on pageRef's page, or on every page when none is named.
 *  -> { ok, page, widget } | { ok: false, error } (none, or several: the question names them) */
export function findWidget(dash, ref, pageRef) {
  const pages = boardsOf(dash).pages, scope = pageRef ? [findPage(dash, pageRef)].filter(Boolean) : pages;
  if (pageRef && !scope.length) return fail('No page ' + q(pageRef) + ' on the dashboard' + (pages.length ? ' (pages: ' + pages.map(p => q(p.title)).join(', ') + ')' : '') + '.');
  if (!scope.some(p => p.widgets.length)) return fail('The dashboard has no widgets yet.');
  const all = scope.flatMap(page => page.widgets.map(widget => ({ page, widget })));
  const byId = all.filter(x => x.widget.id === ref), ws = words(ref);
  const inTitle = ws.length ? all.filter(x => ws.every(w => (x.widget.title || '').toLowerCase().includes(w))) : [];
  const hits = byId.length ? byId : inTitle.length === 1 ? inTitle : ws.length ? all.filter(x => ws.every(w => hay(x.widget).includes(w))) : []; // the title first: "milestone tracker" is one tile, not every C38 tile
  if (hits.length === 1) return { ok: true, ...hits[0] };
  const where = (x) => q(x.widget.title || x.widget.id) + (pages.length > 1 ? ' on ' + q(x.page.title) : '');
  return fail(hits.length ? q(ref) + ' matches ' + hits.length + ' widgets: ' + hits.map(where).join(', ') + '. Which one?'
    : 'No widget matches ' + q(ref || '') + '. Widgets: ' + all.map(where).join(', ') + '.');
}

// ---------------------------------------------------------------- proposal parts
function propose(tool, dash, pages, meta) {
  return { ok: true, proposal: { tool, ...meta, before: dash == null ? null : dash, after: { ...(isObj(dash) ? dash : {}), boards: { pages } } } };
}
const swap = (pages, page) => pages.map(p => (p.id === page.id ? page : p));
const place = (L) => 'row ' + (L.y + 1) + ', column ' + (L.x + 1);
/** the widgets the layout rule moved down (board.js settle) */
const movedLines = (before, after, skip) => after.widgets.filter(w => w.id !== skip).flatMap(w => {
  const o = before.widgets.find(x => x.id === w.id);
  return o && (o.layout.x !== w.layout.x || o.layout.y !== w.layout.y) ? ['~ move ' + q(w.title || w.id) + ' to ' + place(w.layout)] : [];
});
const ownerText = (o) => (o ? (o.type === 'phase' ? 'phase' : o.type === 'wbs' ? 'WBS' : o.type) + ' = ' + (o.id || 'all') : 'none');
const noData = (w, page, env) => { const r = evaluateWidget(w, page.filters, env); return !r.series.length && r.text == null ? ['! no data yet: ' + (r.note || 'nothing to show')] : []; };

// ---------------------------------------------------------------- the tools
function create_from_template(dash, a, env) {
  const pages = boardsOf(dash).pages;
  if (pages.length >= MAX_PAGES) return fail('The dashboard has ' + MAX_PAGES + ' pages, the most it keeps. Remove one first.');
  const tpl = a.template ? TEMPLATES.find(t => t.id === a.template) : (suggestTemplates(env.project, env.schedule, env.ctx || {})[0] || {}).template;
  if (!tpl) return fail('No template ' + q(a.template) + '. Templates: ' + TEMPLATES.map(t => t.name).join(', ') + '.');
  const { page, missing } = applyTemplate(tpl, env.project, env.schedule, env.ctx || {});
  const id = newPage(pages, '').id, pg = { ...page, id, title: a.title || page.title }; // the id the Board's own template gallery gives
  const diff = ['+ page ' + q(pg.title) + ' from the template, ' + pg.widgets.length + ' widgets', ...pg.widgets.map(w => '+ ' + w.title + ' · ' + w.form),
    ...missing.map(m => '! no data yet: ' + m.title + ': ' + m.why + (m.where ? ' (' + m.where + ')' : ''))];
  return propose('create_from_template', dash, [...pages, pg], { title: 'Create page ' + q(pg.title) + ' from a template', label: 'Dashboard: create page ' + pg.title, page: id, diff });
}

function add_widget(dash, a, env) {
  let pages = boardsOf(dash).pages, page = findPage(dash, a.page);
  const diff = [];
  if (a.page && !page) return fail('No page ' + q(a.page) + ' on the dashboard.');
  if (!page) { page = newPage(pages, 'Dashboard'); pages = [...pages, page]; diff.push('+ page ' + q(page.title)); }
  let desc;
  if (a.description) {
    const r = normalizeDescription(a.description); if (!r.ok) return fail('The widget description is not valid: ' + r.error + '.');
    desc = r.value;
  } else {
    const c = CAT[a.catalogue]; if (!c) return fail('Name a catalogue chart (C01-C43) or give a widget description.');
    const d = clone(c.description), query = { ...d.query };
    if (a.period) query.period = a.period;
    if (a.cumulative != null) query.cumulative = a.cumulative;
    if (a.owner) query.owner = a.owner;
    desc = { ...d, form: a.form || d.form, query, title: a.title || (a.owner ? c.title.split(',')[0] + ' · ' + a.owner.id : c.title) };
  }
  const slot = agentSlot(page); // canvas D11: under the KPI strip; a description with its own layout keeps it
  if (a.w || a.h) desc = { ...desc, layout: { ...slot, w: a.w || 6, h: a.h || 4 } };
  const next = addWidget(page, desc, desc.layout ? undefined : slot);
  if (next === page) return fail('The page ' + q(page.title) + ' is full (40 widgets).');
  const w = next.widgets.find(x => !page.widgets.some(o => o.id === x.id));
  diff.push('+ widget ' + q(w.title), '+ form: ' + w.form + ' · source: ' + w.query.source);
  if (w.query.owner) diff.push('+ filter: ' + ownerText(w.query.owner));
  diff.push('+ period: ' + w.query.period + (w.query.cumulative ? ' · cumulative' : ''), '+ place: ' + place(w.layout) + ', ' + w.layout.w + ' columns', ...movedLines(page, next, w.id), ...noData(w, next, env));
  return propose('add_widget', dash, swap(pages, next), { title: 'Add a widget to page ' + q(page.title), label: 'Dashboard: add ' + w.title, page: page.id, widget: w.id, diff });
}

function remove_widget(dash, a) {
  const f = findWidget(dash, a.widget, a.page); if (!f.ok) return f;
  const { page, widget: w } = f, pages = boardsOf(dash).pages;
  return propose('remove_widget', dash, swap(pages, removeWidget(page, w.id)), { title: 'Remove a widget from page ' + q(page.title), label: 'Dashboard: remove ' + (w.title || w.id), page: page.id, widget: w.id,
    diff: ['- widget ' + q(w.title || w.id) + ' (' + w.form + ', ' + place(w.layout) + ')'] });
}

function layoutTool(tool, dash, a, op, verb) {
  const f = findWidget(dash, a.widget, a.page); if (!f.ok) return f;
  const { page, widget: w } = f, next = op(page, w), nw = next.widgets.find(x => x.id === w.id);
  if (nw.layout.x === w.layout.x && nw.layout.y === w.layout.y && nw.layout.w === w.layout.w && nw.layout.h === w.layout.h) return fail(q(w.title || w.id) + ' is already there at that size.');
  const size = (L) => L.w + ' x ' + L.h;
  const line = tool === 'move_widget' ? place(w.layout) + ' -> ' + place(nw.layout) : size(w.layout) + ' -> ' + size(nw.layout) + ' (columns x rows)';
  return propose(tool, dash, swap(boardsOf(dash).pages, next), { title: verb + ' a widget on page ' + q(page.title), label: 'Dashboard: ' + verb.toLowerCase() + ' ' + (w.title || w.id), page: page.id, widget: w.id,
    diff: ['~ ' + q(w.title || w.id) + ': ' + line, ...movedLines(page, next, w.id)] });
}
const move_widget = (dash, a) => layoutTool('move_widget', dash, a, (page, w) => moveWidget(page, w.id, a.x ?? w.layout.x, a.y ?? w.layout.y), 'Move');
const resize_widget = (dash, a) => layoutTool('resize_widget', dash, a, (page, w) => resizeWidget(page, w.id, a.w ?? w.layout.w + (a.dw || 0), a.h ?? w.layout.h + (a.dh || 0)), 'Resize');

const QUERY_KEYS = ['measure', 'period', 'cumulative', 'split'];
const shown = (v) => (v == null || v === '' ? 'none' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const keysOf = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])];
/** one '~ field: old -> new' line per changed field of a widget (form, title, query, options) */
const changeLines = (o, n) => [['form', o.form, n.form], ['title', o.title, n.title], ...keysOf(o.query, n.query).map(k => [k, o.query[k], n.query[k]]), ...keysOf(o.options, n.options).map(k => [k, o.options[k], n.options[k]])]
  .filter(([, x, y]) => shown(x) !== shown(y)).map(([k, x, y]) => '~ ' + k + ': ' + shown(x) + ' -> ' + shown(y));
/** a.description (the D04 editor on a proposed widget) replaces the whole widget, keeping its id and cell; else the named fields change */
function set_query(dash, a, env) {
  const f = findWidget(dash, a.widget, a.page); if (!f.ok) return f;
  const { page, widget: w } = f, query = { ...w.query }, diff = [];
  let nw;
  if (a.description) {
    const r = normalizeDescription({ ...a.description, id: w.id, layout: w.layout }); if (!r.ok) return fail('The widget description is not valid: ' + r.error + '.');
    nw = r.value; diff.push(...changeLines(w, nw));
  } else {
    const form = a.form || w.form;
    if (form !== w.form) diff.push('~ form: ' + w.form + ' -> ' + form);
    for (const k of QUERY_KEYS) if (a[k] !== undefined && a[k] !== query[k]) { diff.push('~ ' + k + ': ' + (query[k] ?? 'none') + ' -> ' + a[k]); query[k] = a[k]; }
    if (a.owner !== undefined && ownerText(a.owner) !== ownerText(query.owner)) { diff.push('~ filter: ' + ownerText(query.owner) + ' -> ' + ownerText(a.owner)); if (a.owner) query.owner = a.owner; else delete query.owner; }
    const r = normalizeDescription({ ...w, form, query }); if (!r.ok) return fail('That change is not valid: ' + r.error + '.');
    nw = r.value;
  }
  if (!diff.length) return fail(q(w.title || w.id) + ' already shows that.');
  const next = { ...page, widgets: page.widgets.map(x => (x.id === w.id ? nw : x)) };
  return propose('set_query', dash, swap(boardsOf(dash).pages, next), { title: 'Change a widget on page ' + q(page.title), label: 'Dashboard: change ' + (w.title || w.id), page: page.id, widget: w.id,
    diff: [...diff, ...noData(nw, next, env)] });
}

function set_filters(dash, a) {
  const page = findPage(dash, a.page); if (!page) return fail(a.page ? 'No page ' + q(a.page) + ' on the dashboard.' : 'The dashboard has no page yet.');
  const next = setFilters(page, { wbs: a.wbs, phase: a.phase, responsible: a.responsible, period: a.period });
  const diff = Object.keys(next.filters).filter(k => next.filters[k] !== page.filters[k]).map(k => '~ filter ' + k + ': ' + page.filters[k] + ' -> ' + next.filters[k]);
  if (!diff.length) return fail('The filters of ' + q(page.title) + ' are already set that way.');
  return propose('set_filters', dash, swap(boardsOf(dash).pages, next), { title: 'Filter page ' + q(page.title), label: 'Dashboard: filter ' + page.title, page: page.id, diff });
}

/** "why is SPI red": the tile's values from evaluateWidget, the measure asked for (SPI = EV / PV, CPI = EV / AC at the data date on an EVA tile), its thresholds */
function explain_widget(dash, a, env) {
  const f = findWidget(dash, a.widget, a.page); if (!f.ok) return f;
  const { page, widget: w } = f, res = evaluateWidget(w, page.filters, env), th = w.options.thresholds || [], name = w.title || w.id;
  const dd = env.project.dataDate | 0, lastPt = (s) => { const pts = dd ? s.pts.filter(p => p.t <= dd) : s.pts; return pts[pts.length - 1] || null; };
  const out = [], unit = res.unit ? ' ' + res.unit : '';
  let rag = null;
  const M = a.measure === 'spi' || a.measure === 'cpi' ? a.measure.toUpperCase() : null;
  if (M && w.query.source === 'eva') {
    const ser = (re) => res.series.find(s => re.test(s.name)), ev = ser(/^(EV|BCWP)\b/i), den = M === 'SPI' ? ser(/^(PV|BCWS)\b/i) : ser(/^(AC|ACWP)\b/i);
    const pe = ev && lastPt(ev), pd = den && lastPt(den);
    if (!pe || !pd || !pd.v) out.push(M + ' needs earned value (EV) and ' + (M === 'SPI' ? 'planned value (PV)' : 'actual cost (AC)') + '; this project records ' + (pe ? 'no ' + (M === 'SPI' ? 'PV' : 'AC') : 'no progress, so there is no EV') + ', and ' + M + ' cannot be coloured yet.');
    else { const v = pe.v / pd.v; rag = ragOf(v, th); out.push(M + ' is ' + fmt(v) + ' at day ' + pe.t + ': EV ' + fmt(pe.v) + ' against ' + den.name + ' ' + fmt(pd.v) + '.'); }
  } else {
    for (const s of res.series) { const p = lastPt(s); if (!p) continue; rag = worseRag(rag, ragOf(p.v, th)); }
  }
  const verdict = a.colour ? (rag === a.colour ? 'It is ' + rag + '.' : 'The tile is not ' + a.colour + (rag ? '; it is ' + rag : '') + '.') : rag ? 'It is ' + rag + '.' : '';
  const shown = res.series.map(s => { const p = lastPt(s); return p ? s.name + (p.label != null ? ' ' + p.label : '') + ' ' + fmt(p.v) : null; }).filter(Boolean);
  const text = [q(name) + ' on page ' + q(page.title) + (verdict ? ': ' + verdict : '.'), ...out,
    shown.length ? 'The tile shows ' + shown.slice(0, 8).join(', ') + unit + (dd ? ' (at the data date, day ' + dd + ')' : '') + '.' : 'The tile shows nothing yet' + (res.note ? ': ' + res.note : '') + '.',
    th.length ? 'Its thresholds: ' + th.map(r => (r.below != null ? r.below + ' below ' + r.at : r.above + ' above ' + r.at)).join(', ') + '.' : 'It has no thresholds, so it is never coloured.',
    'Source: ' + w.query.source + (w.query.measure ? ' · ' + w.query.measure : '') + ', ' + w.query.period + (w.query.cumulative ? ', cumulative' : '') + '; page filters ' + Object.entries(page.filters).map(([k, v]) => k + ' ' + v).join(', ') + '.'];
  return { ok: true, text: text.join('\n'), widget: w.id, page: page.id, colour: rag };
}

// ---------------------------------------------------------------- DFS-010: format through the same proposal card
/** a format as flat leaves: 'series "Late" color' -> '#DC2626' (arrays as one value) */
const leaves = (o, pre = '', out = {}) => { for (const [k, v] of Object.entries(o || {})) { const key = pre === 'series' ? pre + ' ' + q(k) : pre ? pre + ' ' + k : k; if (isObj(v)) leaves(v, key, out); else out[key] = v; } return out; };
/** one '~ format <path>: old -> new' line per changed leaf (style = the page style's own) */
export const formatLines = (o, n) => { const a = leaves(o), b = leaves(n); return keysOf(a, b).filter(k => shown(a[k]) !== shown(b[k])).map(k => '~ format ' + k + ': ' + (a[k] === undefined ? 'style' : shown(a[k])) + ' -> ' + (b[k] === undefined ? 'style' : shown(b[k]))); };
/** a.format = a patch (mergeFormat: objects merge, null removes); a.series = series words no series of the tile matched (the resolver turns a
 *  match into format.series, so a leftover is a miss: the answer names the series there are) */
function format_widget(dash, a, env) {
  if (!a.widget && a.choices) return fail(a.choices.length ? 'Which tile? ' + a.choices.map(q).join(', ') + '.' : 'The dashboard has no widgets yet.');
  const f = findWidget(dash, a.widget, a.page); if (!f.ok) return f;
  const { page, widget: w } = f, name = w.title || w.id;
  if (a.series) { const names = evaluateWidget(w, page.filters, env).series.map(s => q(s.name)); return fail('No series ' + q(a.series) + ' on ' + q(name) + (names.length ? ' (series: ' + names.join(', ') + ').' : '; it shows no values yet.')); }
  if (!isObj(a.format) || !Object.keys(a.format).length) return fail('Say what to change on ' + q(name) + ': a series colour, the legend, the axes, data labels, sort or top N.');
  const r = normalizeDescription({ ...w, format: mergeFormat(w.format, a.format) }); if (!r.ok) return fail('That format is not valid: ' + r.error + '.');
  const diff = formatLines(w.format, r.value.format);
  if (!diff.length) return fail(q(name) + ' already looks that way.');
  const next = { ...page, widgets: page.widgets.map(x => (x.id === w.id ? r.value : x)) };
  return propose('format_widget', dash, swap(boardsOf(dash).pages, next), { title: 'Format a widget on page ' + q(page.title), label: 'Dashboard: format ' + name, page: page.id, widget: w.id,
    diff: [...diff, '= data, filters and layout unchanged'] });
}

/** DFS-009: the format painter from the chat / doors. a.widget = the source tile (none: the answer asks which), a.to = the target page (none:
 *  the source's own page); every other tile there gets the source's look (board.js paintFormat: series colours by role, tile filters kept) */
function paint_format(dash, a, env) {
  const pages = boardsOf(dash).pages, all = pages.flatMap(p => p.widgets.map(w => q(w.title || w.id) + (pages.length > 1 ? ' on ' + q(p.title) : '')));
  if (!a.widget) return fail(all.length ? 'Which tile do I paint from? ' + all.join(', ') + '.' : 'The dashboard has no widgets yet.');
  const f = findWidget(dash, a.widget, a.page); if (!f.ok) return f;
  const src = f.widget, name = src.title || src.id, target = a.to ? findPage(dash, a.to) : f.page;
  if (!target) return fail('No page ' + q(a.to) + ' on the dashboard (pages: ' + pages.map(p => q(p.title)).join(', ') + ').');
  if (!Object.keys(paintable(src.format)).length) return fail(q(name) + ' has no format of its own to paint yet; format it first (series colours, legend, axes ...).');
  const here = target.id === f.page.id, tmp = here ? target : { ...target, widgets: [src, ...target.widgets] };
  const names = (w) => { try { return evaluateWidget(w, target.filters, env).series.map(s => s.name); } catch { return []; } };
  const painted = paintFormat(tmp, src.id, 'all', names), next = here ? painted : { ...painted, widgets: painted.widgets.filter(w => w.id !== src.id) };
  const diff = next.widgets.flatMap(w => { const o = target.widgets.find(x => x.id === w.id), d = o ? formatLines(o.format, w.format) : []; return d.length ? ['~ paint ' + q(w.title || w.id) + ': ' + d.length + ' format change' + (d.length > 1 ? 's' : ''), ...d.map(x => '  ' + x)] : []; });
  if (!diff.length) return fail('The tiles on page ' + q(target.title) + ' already look like ' + q(name) + '.');
  return propose('paint_format', dash, swap(pages, next), { title: 'Paint the look of ' + q(name) + ' onto page ' + q(target.title), label: 'Dashboard: paint ' + name + ' onto ' + target.title, page: target.id,
    diff: [...diff, '= data, filters and layout unchanged'] });
}
/** DFS-020: a page's style (a style id, or a name: Ledger is A2 or B2, the page's own family decides), skin and light / dark */
function set_page_style(dash, a) {
  const pages = boardsOf(dash).pages, page = findPage(dash, a.page);
  if (!page) return fail(a.page ? 'No page ' + q(a.page) + ' on the dashboard.' : 'The dashboard has no pages yet.');
  const st = isObj(a.style) ? a.style : {}, cur = normalizeStyle(page.style), fam = cur.name.startsWith('B') ? 'B' : 'A';
  const ids = st.name == null ? [] : STYLE_IDS.includes(st.name) ? [st.name] : STYLES.filter(x => x.name.toLowerCase() === String(st.name).toLowerCase()).map(x => x.id);
  if (st.name != null && !ids.length) return fail('No style ' + q(st.name) + '. Styles: ' + STYLES.map(x => styleLabel(x.id)).join(', ') + '.');
  const next = normalizeStyle({ ...cur, ...(ids.length ? { name: ids.find(id => id.startsWith(fam)) || ids[0] } : {}), ...(st.skin ? { skin: st.skin } : {}), ...(st.mode ? { mode: st.mode } : {}) });
  if (!st.name && !st.skin && !st.mode) return fail('Say which style, skin or light / dark for page ' + q(page.title) + '.');
  const show = (s) => styleLabel(s.name) + ' · ' + s.skin + ' · ' + s.mode;
  if (show(next) === show(cur)) return fail('Page ' + q(page.title) + ' already uses ' + show(cur) + '.');
  return propose('set_page_style', dash, swap(pages, { ...page, style: next }), { title: 'Style page ' + q(page.title) + ': ' + show(next), label: 'Dashboard: style ' + page.title, page: page.id,
    diff: ['~ style: ' + show(cur) + ' -> ' + show(next), '= tiles, data and layout unchanged'] });
}

const TOOLS = { create_from_template, add_widget, remove_widget, move_widget, resize_widget, set_query, set_filters, explain_widget, format_widget, paint_format, set_page_style };
/** the one entry for every door */
export function runDashTool(tool, dash, args, env) {
  if (!DASH_TOOLS.includes(tool)) return fail('Unknown dashboard tool ' + q(String(tool).slice(0, 40)) + '.');
  return TOOLS[tool](isObj(dash) ? dash : null, isObj(args) ? args : {}, env);
}
