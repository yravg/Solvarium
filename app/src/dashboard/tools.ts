// DSH-030..033: the dashboard tools, one plain function each, shared by the chat and CLI/MCP/WebMCP doors.
import { DASH_TOOLS } from '../agent/intents.ts';
import { boardsOf, newPage, addWidget, removeWidget, moveWidget, resizeWidget, setFilters, evaluateWidget, agentSlot, ragOf, worseRag, paintFormat } from './board.ts';
import { normalizeDescription } from './describe.js';
import { mergeFormat, paintable } from './format.ts';
import { STYLES, STYLE_IDS, normalizeStyle, styleLabel } from './styles.ts';
import { CATALOGUE } from './catalogue.ts';
import { TEMPLATES, applyTemplate } from './templates.ts';
import { suggestTemplates } from './suggest.ts';

export interface DashToolFailure {
  ok: false;
  error: string;
}

export interface DashToolProposalResult {
  ok: true;
  proposal: {
    tool: string;
    title: string;
    label: string;
    page: string;
    widget?: string;
    diff: string[];
    before: any;
    after: any;
  };
}

export interface DashExplainResult {
  ok: true;
  text: string;
  widget: string;
  page: string;
  colour: string | null;
}

export interface DashToolResult {
  ok: boolean;
  error?: string;
  proposal?: {
    tool: string;
    title: string;
    label: string;
    page: string;
    widget?: string;
    diff: string[];
    before: any;
    after: any;
  };
  text?: string;
  widget?: string;
  page?: string;
  colour?: string | null;
}

const CAT: Record<string, any> = Object.fromEntries(CATALOGUE.map((c: any) => [c.id, c]));
const MAX_PAGES = 20;
const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === 'object' && !Array.isArray(x);
const fail = (error: string): DashToolFailure => ({ ok: false, error });
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const q = (s: unknown): string => '"' + s + '"';
const fmt = (v: unknown): string => (v == null || !Number.isFinite(Number(v)) ? '—' : String(Math.round(Number(v) * 100) / 100));

const stable = (x: unknown): string => (Array.isArray(x)
  ? '[' + x.map(stable).join(',') + ']'
  : isObj(x)
    ? '{' + Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => JSON.stringify(k) + ':' + stable(x[k])).join(',') + '}'
    : JSON.stringify(x === undefined ? null : x));

export function dashHash(x: unknown): string {
  const s = stable(x);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const STOP = new Set(['the', 'a', 'an', 'my', 'this', 'that', 'tile', 'widget', 'chart', 'graph', 'card', 'pane', 'panel', 'page', 'board', 'dashboard']);
const words = (s: unknown): string[] => String(s || '').toLowerCase().split(/[^a-z0-9%&]+/).filter((w) => w && !STOP.has(w));
const FORM_ALIAS: Record<string, string> = { pie: 'doughnut donut', histogram: 'bar bars column columns', stacked: 'bar bars column columns', kpi: 'kpi', scurve: 's-curve', ranked: 'bar bars' };
const hay = (w: any): string => [w.id, w.title, w.form, FORM_ALIAS[w.form], w.catalogue && CAT[w.catalogue].title, w.query.source, w.query.measure].filter(Boolean).join(' ').toLowerCase();

export function findPage(dash: any, ref?: string | null): any | null {
  const pages = boardsOf(dash).pages;
  if (ref == null || ref === '') return pages[0] || null;
  const ws = words(ref);
  return pages.find((p: any) => p.id === ref) || (ws.length ? pages.find((p: any) => ws.every((w) => p.title.toLowerCase().includes(w))) : null) || null;
}

export function findWidget(dash: any, ref?: string | null, pageRef?: string | null): { ok: true; page: any; widget: any } | DashToolFailure {
  const pages = boardsOf(dash).pages, scope = pageRef ? [findPage(dash, pageRef)].filter(Boolean) : pages;
  if (pageRef && !scope.length) return fail('No page ' + q(pageRef) + ' on the dashboard' + (pages.length ? ' (pages: ' + pages.map((p: any) => q(p.title)).join(', ') + ')' : '') + '.');
  if (!scope.some((p: any) => p.widgets.length)) return fail('The dashboard has no widgets yet.');
  const all = scope.flatMap((page: any) => page.widgets.map((widget: any) => ({ page, widget })));
  const byId = all.filter((x: any) => x.widget.id === ref), ws = words(ref);
  const inTitle = ws.length ? all.filter((x: any) => ws.every((w) => (x.widget.title || '').toLowerCase().includes(w))) : [];
  const hits = byId.length ? byId : inTitle.length === 1 ? inTitle : ws.length ? all.filter((x: any) => ws.every((w) => hay(x.widget).includes(w))) : [];
  if (hits.length === 1) return { ok: true, ...hits[0] };
  const where = (x: any): string => q(x.widget.title || x.widget.id) + (pages.length > 1 ? ' on ' + q(x.page.title) : '');
  return fail(hits.length ? q(ref) + ' matches ' + hits.length + ' widgets: ' + hits.map(where).join(', ') + '. Which one?'
    : 'No widget matches ' + q(ref || '') + '. Widgets: ' + all.map(where).join(', ') + '.');
}

function propose(tool: string, dash: any, pages: any[], meta: { title: string; label: string; page: string; widget?: string; diff: string[] }): DashToolProposalResult {
  return { ok: true, proposal: { tool, ...meta, before: dash == null ? null : dash, after: { ...(isObj(dash) ? dash : {}), boards: { pages } } } };
}
const swap = (pages: any[], page: any): any[] => pages.map((p) => (p.id === page.id ? page : p));
const place = (L: { x: number; y: number }): string => 'row ' + (L.y + 1) + ', column ' + (L.x + 1);
const movedLines = (before: any, after: any, skip: string): string[] => after.widgets.filter((w: any) => w.id !== skip).flatMap((w: any) => {
  const o = before.widgets.find((x: any) => x.id === w.id);
  return o && (o.layout.x !== w.layout.x || o.layout.y !== w.layout.y) ? ['~ move ' + q(w.title || w.id) + ' to ' + place(w.layout)] : [];
});
const ownerText = (o: any): string => (o ? (o.type === 'phase' ? 'phase' : o.type === 'wbs' ? 'WBS' : o.type) + ' = ' + (o.id || 'all') : 'none');
const noData = (w: any, page: any, env: any): string[] => { const r = evaluateWidget(w, page.filters, env); return !r.series.length && r.text == null ? ['! no data yet: ' + (r.note || 'nothing to show')] : []; };

function create_from_template(dash: any, a: any, env: any): DashToolResult {
  const pages = boardsOf(dash).pages;
  if (pages.length >= MAX_PAGES) return fail('The dashboard has ' + MAX_PAGES + ' pages, the most it keeps. Remove one first.');
  const tpl = a.template ? TEMPLATES.find((t: any) => t.id === a.template) : (suggestTemplates(env.project, env.schedule, env.ctx || {})[0] || {}).template;
  if (!tpl) return fail('No template ' + q(a.template) + '. Templates: ' + TEMPLATES.map((t: any) => t.name).join(', ') + '.');
  const { page, missing } = applyTemplate(tpl, env.project, env.schedule, env.ctx || {});
  const id = newPage(pages, '').id, pg = { ...page, id, title: a.title || page.title };
  const diff = ['+ page ' + q(pg.title) + ' from the template, ' + pg.widgets.length + ' widgets', ...pg.widgets.map((w: any) => '+ ' + w.title + ' · ' + w.form),
    ...missing.map((m: any) => '! no data yet: ' + m.title + ': ' + m.why + (m.where ? ' (' + m.where + ')' : ''))];
  return propose('create_from_template', dash, [...pages, pg], { title: 'Create page ' + q(pg.title) + ' from a template', label: 'Dashboard: create page ' + pg.title, page: id, diff });
}

function add_widget(dash: any, a: any, env: any): DashToolResult {
  let pages = boardsOf(dash).pages, page = findPage(dash, a.page);
  const diff: string[] = [];
  if (a.page && !page) return fail('No page ' + q(a.page) + ' on the dashboard.');
  if (!page) { page = newPage(pages, 'Dashboard'); pages = [...pages, page]; diff.push('+ page ' + q(page.title)); }
  let desc: any;
  if (a.description) {
    const r = normalizeDescription(a.description) as any;
    if (!r.ok) return fail('The widget description is not valid: ' + r.error + '.');
    desc = r.value;
  } else {
    const c = CAT[a.catalogue];
    if (!c) return fail('Name a catalogue chart (C01-C43) or give a widget description.');
    const d = clone(c.description), query = { ...d.query };
    if (a.period) query.period = a.period;
    if (a.cumulative != null) query.cumulative = a.cumulative;
    if (a.owner) query.owner = a.owner;
    desc = { ...d, form: a.form || d.form, query, title: a.title || (a.owner ? c.title.split(',')[0] + ' · ' + a.owner.id : c.title) };
  }
  const slot = agentSlot(page);
  if (a.w || a.h) desc = { ...desc, layout: { ...slot, w: a.w || 6, h: a.h || 4 } };
  const next = addWidget(page, desc, desc.layout ? undefined : slot);
  if (next === page) return fail('The page ' + q(page.title) + ' is full (40 widgets).');
  const w = next.widgets.find((x: any) => !page.widgets.some((o: any) => o.id === x.id));
  diff.push('+ widget ' + q(w.title), '+ form: ' + w.form + ' · source: ' + w.query.source);
  if (w.query.owner) diff.push('+ filter: ' + ownerText(w.query.owner));
  diff.push('+ period: ' + w.query.period + (w.query.cumulative ? ' · cumulative' : ''), '+ place: ' + place(w.layout) + ', ' + w.layout.w + ' columns', ...movedLines(page, next, w.id), ...noData(w, next, env));
  return propose('add_widget', dash, swap(pages, next), { title: 'Add a widget to page ' + q(page.title), label: 'Dashboard: add ' + w.title, page: page.id, widget: w.id, diff });
}

function remove_widget(dash: any, a: any): DashToolResult {
  const f = findWidget(dash, a.widget, a.page);
  if (!f.ok) return f;
  const { page, widget: w } = f, pages = boardsOf(dash).pages;
  return propose('remove_widget', dash, swap(pages, removeWidget(page, w.id)), {
    title: 'Remove a widget from page ' + q(page.title), label: 'Dashboard: remove ' + (w.title || w.id), page: page.id, widget: w.id,
    diff: ['- widget ' + q(w.title || w.id) + ' (' + w.form + ', ' + place(w.layout) + ')'],
  });
}

function layoutTool(tool: string, dash: any, a: any, op: (page: any, w: any) => any, verb: string): DashToolResult {
  const f = findWidget(dash, a.widget, a.page);
  if (!f.ok) return f;
  const { page, widget: w } = f, next = op(page, w), nw = next.widgets.find((x: any) => x.id === w.id);
  if (nw.layout.x === w.layout.x && nw.layout.y === w.layout.y && nw.layout.w === w.layout.w && nw.layout.h === w.layout.h) return fail(q(w.title || w.id) + ' is already there at that size.');
  const size = (L: { w: number; h: number }): string => L.w + ' x ' + L.h;
  const line = tool === 'move_widget' ? place(w.layout) + ' -> ' + place(nw.layout) : size(w.layout) + ' -> ' + size(nw.layout) + ' (columns x rows)';
  return propose(tool, dash, swap(boardsOf(dash).pages, next), {
    title: verb + ' a widget on page ' + q(page.title), label: 'Dashboard: ' + verb.toLowerCase() + ' ' + (w.title || w.id), page: page.id, widget: w.id,
    diff: ['~ ' + q(w.title || w.id) + ': ' + line, ...movedLines(page, next, w.id)],
  });
}
const move_widget = (dash: any, a: any): DashToolResult => layoutTool('move_widget', dash, a, (page, w) => moveWidget(page, w.id, a.x ?? w.layout.x, a.y ?? w.layout.y), 'Move');
const resize_widget = (dash: any, a: any): DashToolResult => layoutTool('resize_widget', dash, a, (page, w) => resizeWidget(page, w.id, a.w ?? w.layout.w + (a.dw || 0), a.h ?? w.layout.h + (a.dh || 0)), 'Resize');

const QUERY_KEYS = ['measure', 'period', 'cumulative', 'split'] as const;
const shown = (v: unknown): string => (v == null || v === '' ? 'none' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const keysOf = (a: any, b: any): string[] => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])];
const changeLines = (o: any, n: any): string[] => [
  ['form', o.form, n.form],
  ['title', o.title, n.title],
  ...keysOf(o.query, n.query).map((k) => [k, o.query[k], n.query[k]]),
  ...keysOf(o.options, n.options).map((k) => [k, o.options[k], n.options[k]]),
].filter(([, x, y]) => shown(x) !== shown(y)).map(([k, x, y]) => '~ ' + k + ': ' + shown(x) + ' -> ' + shown(y));

function set_query(dash: any, a: any, env: any): DashToolResult {
  const f = findWidget(dash, a.widget, a.page);
  if (!f.ok) return f;
  const { page, widget: w } = f, query = { ...w.query }, diff: string[] = [];
  let nw: any;
  if (a.description) {
    const r = normalizeDescription({ ...a.description, id: w.id, layout: w.layout }) as any;
    if (!r.ok) return fail('The widget description is not valid: ' + r.error + '.');
    nw = r.value; diff.push(...changeLines(w, nw));
  } else {
    const form = a.form || w.form;
    if (form !== w.form) diff.push('~ form: ' + w.form + ' -> ' + form);
    for (const k of QUERY_KEYS) if (a[k] !== undefined && a[k] !== query[k]) { diff.push('~ ' + k + ': ' + (query[k] ?? 'none') + ' -> ' + a[k]); query[k] = a[k]; }
    if (a.owner !== undefined && ownerText(a.owner) !== ownerText(query.owner)) { diff.push('~ filter: ' + ownerText(query.owner) + ' -> ' + ownerText(a.owner)); if (a.owner) query.owner = a.owner; else delete query.owner; }
    const r = normalizeDescription({ ...w, form, query }) as any;
    if (!r.ok) return fail('That change is not valid: ' + r.error + '.');
    nw = r.value;
  }
  if (!diff.length) return fail(q(w.title || w.id) + ' already shows that.');
  const next = { ...page, widgets: page.widgets.map((x: any) => (x.id === w.id ? nw : x)) };
  return propose('set_query', dash, swap(boardsOf(dash).pages, next), {
    title: 'Change a widget on page ' + q(page.title), label: 'Dashboard: change ' + (w.title || w.id), page: page.id, widget: w.id,
    diff: [...diff, ...noData(nw, next, env)],
  });
}

function set_filters(dash: any, a: any): DashToolResult {
  const page = findPage(dash, a.page);
  if (!page) return fail(a.page ? 'No page ' + q(a.page) + ' on the dashboard.' : 'The dashboard has no page yet.');
  const next = setFilters(page, { wbs: a.wbs, phase: a.phase, responsible: a.responsible, period: a.period });
  const nf = next.filters as unknown as Record<string, unknown>, pf = page.filters as unknown as Record<string, unknown>;
  const diff = Object.keys(nf).filter((k) => nf[k] !== pf[k]).map((k) => '~ filter ' + k + ': ' + pf[k] + ' -> ' + nf[k]);
  if (!diff.length) return fail('The filters of ' + q(page.title) + ' are already set that way.');
  return propose('set_filters', dash, swap(boardsOf(dash).pages, next), { title: 'Filter page ' + q(page.title), label: 'Dashboard: filter ' + page.title, page: page.id, diff });
}

function explain_widget(dash: any, a: any, env: any): DashToolResult {
  const f = findWidget(dash, a.widget, a.page);
  if (!f.ok) return f;
  const { page, widget: w } = f, res = evaluateWidget(w, page.filters, env), th = w.options.thresholds || [], name = w.title || w.id;
  const dd = env.project.dataDate | 0;
  const lastPt = (s: any) => { const pts = dd ? s.pts.filter((p: any) => p.t <= dd) : s.pts; return pts[pts.length - 1] || null; };
  const out: string[] = [], unit = res.unit ? ' ' + res.unit : '';
  let rag: string | null = null;
  const M = a.measure === 'spi' || a.measure === 'cpi' ? a.measure.toUpperCase() : null;
  if (M && w.query.source === 'eva') {
    const ser = (re: RegExp) => res.series.find((s: any) => re.test(s.name));
    const ev = ser(/^(EV|BCWP)\b/i), den = M === 'SPI' ? ser(/^(PV|BCWS)\b/i) : ser(/^(AC|ACWP)\b/i);
    const pe = ev && lastPt(ev), pd = den && lastPt(den);
    if (!pe || !pd || !pd.v) out.push(M + ' needs earned value (EV) and ' + (M === 'SPI' ? 'planned value (PV)' : 'actual cost (AC)') + '; this project records ' + (pe ? 'no ' + (M === 'SPI' ? 'PV' : 'AC') : 'no progress, so there is no EV') + ', and ' + M + ' cannot be coloured yet.');
    else { const v = pe.v / pd.v; rag = ragOf(v, th); out.push(M + ' is ' + fmt(v) + ' at day ' + pe.t + ': EV ' + fmt(pe.v) + ' against ' + den.name + ' ' + fmt(pd.v) + '.'); }
  } else {
    for (const s of res.series) { const p = lastPt(s); if (!p) continue; rag = worseRag(rag, ragOf(p.v, th)); }
  }
  const verdict = a.colour ? (rag === a.colour ? 'It is ' + rag + '.' : 'The tile is not ' + a.colour + (rag ? '; it is ' + rag : '') + '.') : rag ? 'It is ' + rag + '.' : '';
  const shownVals = res.series.map((s: any) => { const p = lastPt(s); return p ? s.name + (p.label != null ? ' ' + p.label : '') + ' ' + fmt(p.v) : null; }).filter(Boolean);
  const text = [
    q(name) + ' on page ' + q(page.title) + (verdict ? ': ' + verdict : '.'),
    ...out,
    shownVals.length ? 'The tile shows ' + shownVals.slice(0, 8).join(', ') + unit + (dd ? ' (at the data date, day ' + dd + ')' : '') + '.' : 'The tile shows nothing yet' + (res.note ? ': ' + res.note : '') + '.',
    th.length ? 'Its thresholds: ' + th.map((r: any) => (r.below != null ? r.below + ' below ' + r.at : r.above + ' above ' + r.at)).join(', ') + '.' : 'It has no thresholds, so it is never coloured.',
    'Source: ' + w.query.source + (w.query.measure ? ' · ' + w.query.measure : '') + ', ' + w.query.period + (w.query.cumulative ? ', cumulative' : '') + '; page filters ' + Object.entries(page.filters).map(([k, v]) => k + ' ' + v).join(', ') + '.',
  ];
  return { ok: true, text: text.join('\n'), widget: w.id, page: page.id, colour: rag };
}

const leaves = (o: any, pre = '', out: Record<string, unknown> = {}): Record<string, unknown> => {
  for (const [k, v] of Object.entries(o || {})) {
    const key = pre === 'series' ? pre + ' ' + q(k) : pre ? pre + ' ' + k : k;
    if (isObj(v)) leaves(v, key, out); else out[key] = v;
  }
  return out;
};

export const formatLines = (o: any, n: any): string[] => {
  const a = leaves(o), b = leaves(n);
  return keysOf(a, b).filter((k) => shown(a[k]) !== shown(b[k])).map((k) => '~ format ' + k + ': ' + (a[k] === undefined ? 'style' : shown(a[k])) + ' -> ' + (b[k] === undefined ? 'style' : shown(b[k])));
};

function format_widget(dash: any, a: any, env: any): DashToolResult {
  if (!a.widget && a.choices) return fail(a.choices.length ? 'Which tile? ' + a.choices.map(q).join(', ') + '.' : 'The dashboard has no widgets yet.');
  const f = findWidget(dash, a.widget, a.page);
  if (!f.ok) return f;
  const { page, widget: w } = f, name = w.title || w.id;
  if (a.series) { const names = evaluateWidget(w, page.filters, env).series.map((s: any) => q(s.name)); return fail('No series ' + q(a.series) + ' on ' + q(name) + (names.length ? ' (series: ' + names.join(', ') + ').' : '; it shows no values yet.')); }
  if (!isObj(a.format) || !Object.keys(a.format).length) return fail('Say what to change on ' + q(name) + ': a series colour, the legend, the axes, data labels, sort or top N.');
  const r = normalizeDescription({ ...w, format: mergeFormat(w.format, a.format) }) as any;
  if (!r.ok) return fail('That format is not valid: ' + r.error + '.');
  const diff = formatLines(w.format, r.value.format);
  if (!diff.length) return fail(q(name) + ' already looks that way.');
  const next = { ...page, widgets: page.widgets.map((x: any) => (x.id === w.id ? r.value : x)) };
  return propose('format_widget', dash, swap(boardsOf(dash).pages, next), {
    title: 'Format a widget on page ' + q(page.title), label: 'Dashboard: format ' + name, page: page.id, widget: w.id,
    diff: [...diff, '= data, filters and layout unchanged'],
  });
}

function paint_format(dash: any, a: any, env: any): DashToolResult {
  const pages = boardsOf(dash).pages, all = pages.flatMap((p: any) => p.widgets.map((w: any) => q(w.title || w.id) + (pages.length > 1 ? ' on ' + q(p.title) : '')));
  if (!a.widget) return fail(all.length ? 'Which tile do I paint from? ' + all.join(', ') + '.' : 'The dashboard has no widgets yet.');
  const f = findWidget(dash, a.widget, a.page);
  if (!f.ok) return f;
  const src = f.widget, name = src.title || src.id, target = a.to ? findPage(dash, a.to) : f.page;
  if (!target) return fail('No page ' + q(a.to) + ' on the dashboard (pages: ' + pages.map((p: any) => q(p.title)).join(', ') + ').');
  if (!Object.keys(paintable(src.format)).length) return fail(q(name) + ' has no format of its own to paint yet; format it first (series colours, legend, axes ...).');
  const here = target.id === f.page.id, tmp = here ? target : { ...target, widgets: [src, ...target.widgets] };
  const names = (w: any): string[] => { try { return evaluateWidget(w, target.filters, env).series.map((s: any) => s.name); } catch { return []; } };
  const painted = paintFormat(tmp, src.id, 'all', names), next = here ? painted : { ...painted, widgets: painted.widgets.filter((w: any) => w.id !== src.id) };
  const diff = next.widgets.flatMap((w: any) => { const o = target.widgets.find((x: any) => x.id === w.id), d = o ? formatLines(o.format, w.format) : []; return d.length ? ['~ paint ' + q(w.title || w.id) + ': ' + d.length + ' format change' + (d.length > 1 ? 's' : ''), ...d.map((x) => '  ' + x)] : []; });
  if (!diff.length) return fail('The tiles on page ' + q(target.title) + ' already look like ' + q(name) + '.');
  return propose('paint_format', dash, swap(pages, next), {
    title: 'Paint the look of ' + q(name) + ' onto page ' + q(target.title), label: 'Dashboard: paint ' + name + ' onto ' + target.title, page: target.id,
    diff: [...diff, '= data, filters and layout unchanged'],
  });
}

function set_page_style(dash: any, a: any): DashToolResult {
  const pages = boardsOf(dash).pages, page = findPage(dash, a.page);
  if (!page) return fail(a.page ? 'No page ' + q(a.page) + ' on the dashboard.' : 'The dashboard has no pages yet.');
  const st = isObj(a.style) ? a.style : {}, cur = normalizeStyle(page.style), fam = cur.name.startsWith('B') ? 'B' : 'A';
  const ids = st.name == null ? [] : STYLE_IDS.includes(st.name) ? [st.name] : STYLES.filter((x: any) => x.name.toLowerCase() === String(st.name).toLowerCase()).map((x: any) => x.id);
  if (st.name != null && !ids.length) return fail('No style ' + q(st.name) + '. Styles: ' + STYLES.map((x: any) => styleLabel(x.id)).join(', ') + '.');
  const next = normalizeStyle({ ...cur, ...(ids.length ? { name: ids.find((id: string) => id.startsWith(fam)) || ids[0] } : {}), ...(st.skin ? { skin: st.skin } : {}), ...(st.mode ? { mode: st.mode } : {}) });
  if (!st.name && !st.skin && !st.mode) return fail('Say which style, skin or light / dark for page ' + q(page.title) + '.');
  const show = (s: any): string => styleLabel(s.name) + ' · ' + s.skin + ' · ' + s.mode;
  if (show(next) === show(cur)) return fail('Page ' + q(page.title) + ' already uses ' + show(cur) + '.');
  return propose('set_page_style', dash, swap(pages, { ...page, style: next }), {
    title: 'Style page ' + q(page.title) + ': ' + show(next), label: 'Dashboard: style ' + page.title, page: page.id,
    diff: ['~ style: ' + show(cur) + ' -> ' + show(next), '= tiles, data and layout unchanged'],
  });
}

const TOOLS: Record<string, (dash: any, a: any, env: any) => DashToolResult> = {
  create_from_template, add_widget, remove_widget, move_widget, resize_widget, set_query, set_filters, explain_widget, format_widget, paint_format, set_page_style,
};

export function runDashTool(tool: string, dash: any, args: any, env: any): any {
  if (!(DASH_TOOLS as readonly string[]).includes(tool)) return fail('Unknown dashboard tool ' + q(String(tool).slice(0, 40)) + '.');
  return TOOLS[tool](isObj(dash) ? dash : null, isObj(args) ? args : {}, env);
}
