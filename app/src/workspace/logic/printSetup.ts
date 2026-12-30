// F47 page setup and pagination of the print preview. Pure. The geometry is the one of the SVG export (analysis/gantt/svgExport.js): a page is the paper at
// 96 dpi, the table part repeats on every page, the chart part is cut into columns of `room` px; this adds margins, a header and a footer band, fit to N pages
// wide, and rows that are never split across pages.
//   pageSizePx(paper, orientation)  the sheet in px: floor(mm x 96 / 25.4), A3 landscape 1587 x 1122 (= svgExport PAGE_W.A3)
//   normalizeSetup(s)               unknown paper -> A3, unknown orientation -> landscape, margins 0..50 mm (one decimal), fit N >= 1, header / footer {left, center, right}
//   printable(setup)                the room inside margins and bands (header and footer take 8 mm each when they hold any text)
//   layout / filter                 the id of a saved Gantt layout and the name of a saved F24 filter the print applies ('' = none; printView.js)
//   logo                            a small image (png / jpeg / gif / svg) as a data URL, shown at the left of the header band; anything else is dropped (LOGO_MAX chars)
//   expandTokens(str, ctx)          {project} {page} {pages} {date} {datadate}; an unknown token stays as written
//   planPages(setup, content)       scale, room, the columns (across), the bands of rows (down, with the legend flag) and the numbered pages
// E4 (Print setup, Spider help): rightCols (tf, sd, fd) print a right table part after the chart (page flag right; lastColumn = on the last page column only, a right-only page follows when it does not fit beside the chart, ASSUMED reading); diagrams.print adds a panels band under each page column.
// Wave D (Spider help: Print setup, Print Templates Table): `setup.more` holds the options a plain setup does not have and is absent while every one is at its default,
// so a plain setup normalises, plans and prints byte for byte as before. more = { scalePct 50-1000, fitV, title, subtitle, titleFirstOnly, headerMore / footerMore
// (lines 2-5), headerPages / footerPages, pagination {throughout, matrix, total}, print {left, right, graphic, leftFirstOnly, lastColumn}, diagrams {print, visibleOnly,
// pages}, logoCorner, logoPages, legendPages, legendMode, legendItems, legendPicture, note }. The preview and the print use all of them except print.right,
// print.lastColumn and diagrams (one table part, no diagram strip): those are stored in the template and labelled so in the window.
//   moreOf / hfCount / hfLines / showOn / titleLines / pageLabel / legendFor     what a page shows
//   TEMPLATE_COLUMNS / templateRow / applyTemplateRow                           the Print Templates Table row of a setup, and back
export type PrintPaper = 'A4' | 'A3' | 'A1' | 'Letter';
export type PrintOrientation = 'landscape' | 'portrait';
export type PrintHeaderPages = 'all' | 'first' | 'firstlast';
export type PrintLogoCorner = 'tl' | 'tr' | 'bl' | 'br';
export type PrintLogoPages = 'all' | 'first' | 'last';
export type PrintLegendPages = 'last' | 'first' | 'all';
export type PrintLegendMode = 'auto' | 'manual' | 'picture';
export type PrintDiagramPages = 'every' | 'first' | 'last' | 'new';

export interface PrintMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PrintFit {
  mode: 'actual' | 'pages';
  n: number;
}

export interface PrintHeaderLine {
  left: string;
  center: string;
  right: string;
  [k: string]: string;
}

export interface PrintLegendItem {
  text: string;
  color: string;
}

export interface PrintLegendEntry {
  label: string;
  color: string;
}

export interface PrintMoreOptions {
  scalePct: number;
  fitV: number;
  title: string;
  subtitle: string;
  titleFirstOnly: boolean;
  headerMore: PrintHeaderLine[];
  footerMore: PrintHeaderLine[];
  headerPages: PrintHeaderPages;
  footerPages: PrintHeaderPages;
  pagination: { throughout: boolean; matrix: boolean; total: boolean };
  print: { left: boolean; right: boolean; graphic: boolean; leftFirstOnly: boolean; lastColumn: boolean };
  diagrams: { print: boolean; visibleOnly: boolean; pages: PrintDiagramPages };
  rightCols: string[];
  logoCorner: PrintLogoCorner;
  logoPages: PrintLogoPages;
  legendPages: PrintLegendPages;
  legendMode: PrintLegendMode;
  legendItems: PrintLegendItem[];
  legendPicture: string;
  note: string;
  [k: string]: unknown;
}

export interface PrintSetup {
  paper: PrintPaper;
  orientation: PrintOrientation;
  margins: PrintMargins;
  fit: PrintFit;
  header: PrintHeaderLine;
  footer: PrintHeaderLine;
  legendLast: boolean;
  repeatHead: boolean;
  logo: string;
  layout: string;
  filter: string;
  more?: Partial<PrintMoreOptions>;
}

export interface PrintContentSpec {
  tableW?: number;
  chartW?: number;
  headH?: number;
  rows?: number[];
  kinds?: string[];
  legendH?: number;
  rightW?: number;
  panelsH?: number;
}

export interface PrintPage {
  n: number;
  ri: number;
  ci: number;
  from: number;
  to: number;
  r0: number;
  r1: number;
  legend: boolean;
  right?: boolean;
  panels?: boolean;
  noTable?: boolean;
}

export interface PrintPagePlan {
  scale: number;
  room: number;
  across: Array<{ from: number; to: number }>;
  down: Array<{ r0: number; r1: number; legend: boolean; panels?: boolean }>;
  pages: PrintPage[];
  count: number;
  noLeft?: boolean;
}

export const PAPERS: PrintPaper[] = ['A4', 'A3', 'A1', 'Letter'];
const MM: Record<PrintPaper, [number, number]> = { A4: [210, 297], A3: [297, 420], A1: [594, 841], Letter: [215.9, 279.4] }; // portrait: [width, height]
const BAND_MM = 8, PX = 96 / 25.4, EPS = 1e-6;
export const DEFAULT_SETUP: Omit<PrintSetup, 'logo' | 'layout' | 'filter'> = {
  paper: 'A3', orientation: 'landscape', margins: { top: 10, right: 10, bottom: 10, left: 10 }, fit: { mode: 'actual', n: 1 },
  header: { left: '{project}', center: '', right: '{date}' }, footer: { left: '', center: 'Page {page} of {pages}', right: '' }, legendLast: true, repeatHead: true,
};
export const LOGO_MAX = 150000;
// the header of the file must match its type (PNG, JPEG, GIF, or an SVG that starts with <svg or <?xml): a renamed text file is not a logo
const LOGO = /^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/|gif;base64,R0lGOD|svg\+xml;base64,(?:PHN2Zy|PD94bWw))[A-Za-z0-9+/=]*$/;
const px = (mm: number): number => Math.floor(mm * PX + EPS);
const sheetMm = (paper: PrintPaper | string, orientation: PrintOrientation | string): [number, number] => { const [w, h] = MM[paper as PrintPaper] || MM.A3; return orientation === 'landscape' ? [h, w] : [w, h]; };

export function pageSizePx(paper: PrintPaper | string, orientation: PrintOrientation | string): { w: number; h: number } { const [w, h] = sheetMm(paper, orientation); return { w: px(w), h: px(h) }; }

const clampMm = (v: unknown): number => { const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN); return Number.isFinite(n) ? Math.round(Math.min(50, Math.max(0, n)) * 10) / 10 : 10; };
const ref = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 80) : ''); // a saved Gantt layout id / F24 filter name (printView.js)
const trio = (o: unknown): PrintHeaderLine => { const r = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>; return { left: String(r.left || ''), center: String(r.center || ''), right: String(r.right || '') }; };

export function normalizeSetup(s?: unknown): PrintSetup {
  const x = (s || {}) as Record<string, unknown>, m = (x.margins || {}) as Record<string, unknown>, f = (x.fit || {}) as Record<string, unknown>;
  const more = normalizeMore(x.more);
  return {
    paper: PAPERS.includes(x.paper as PrintPaper) ? (x.paper as PrintPaper) : 'A3', orientation: x.orientation === 'portrait' ? 'portrait' : 'landscape',
    margins: { top: clampMm(m.top), right: clampMm(m.right), bottom: clampMm(m.bottom), left: clampMm(m.left) },
    fit: { mode: f.mode === 'pages' ? 'pages' : 'actual', n: Math.max(1, Math.floor(Number(f.n)) || 1) },
    header: trio(x.header), footer: trio(x.footer), legendLast: x.legendLast !== false, repeatHead: x.repeatHead !== false,
    logo: typeof x.logo === 'string' && x.logo.length <= LOGO_MAX && LOGO.test(x.logo) ? x.logo : '',
    layout: ref(x.layout), filter: ref(x.filter),
    ...(Object.keys(more).length ? { more } : {}),
  };
}

// ---------------------------------------------------------------- wave D: the options beyond the plain setup
export const MORE_DEFAULT: PrintMoreOptions = {
  scalePct: 100, fitV: 0, title: '', subtitle: '', titleFirstOnly: false, headerMore: [], footerMore: [], headerPages: 'all', footerPages: 'all',
  pagination: { throughout: false, matrix: false, total: false }, print: { left: true, right: true, graphic: true, leftFirstOnly: false, lastColumn: false },
  diagrams: { print: false, visibleOnly: true, pages: 'every' }, rightCols: [], logoCorner: 'tl', logoPages: 'all', legendPages: 'last', legendMode: 'auto', legendItems: [], legendPicture: '', note: '',
};
export const RIGHT_COLS: string[] = ['tf', 'sd', 'fd']; // the columns of the right table part (printView.js COLS)
const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const flags = <T extends Record<string, boolean>>(o: Record<string, unknown>, d: T): T =>
  Object.fromEntries(Object.keys(d).map(k => [k, typeof o[k] === 'boolean' ? o[k] : d[k]])) as T;
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const HEX = /^#[0-9a-fA-F]{6}$/;
const numOf = (v: unknown): number => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN);
function normalizeMore(m: unknown): Partial<PrintMoreOptions> {
  const o = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>, D = MORE_DEFAULT, out: Partial<PrintMoreOptions> = {};
  const sc = numOf(o.scalePct); if (Number.isFinite(sc)) { const c = Math.round(Math.min(1000, Math.max(50, sc))); if (c !== D.scalePct) out.scalePct = c; }
  const fv = numOf(o.fitV); if (Number.isFinite(fv) && Math.floor(fv) >= 1) out.fitV = Math.min(50, Math.floor(fv));
  for (const k of ['title', 'subtitle'] as const) if (typeof o[k] === 'string' && (o[k] as string).trim()) out[k] = (o[k] as string).slice(0, 200);
  if (o.titleFirstOnly === true) out.titleFirstOnly = true;
  for (const k of ['headerMore', 'footerMore'] as const) if (Array.isArray(o[k]) && (o[k] as unknown[]).length) out[k] = (o[k] as unknown[]).slice(0, 4).map(trio);
  for (const k of ['headerPages', 'footerPages'] as const) { const v = pick(o[k], ['all', 'first', 'firstlast'] as const, 'all'); if (v !== 'all') out[k] = v; }
  const pg = flags((o.pagination || {}) as Record<string, unknown>, D.pagination); if (!same(pg, D.pagination)) out.pagination = pg;
  const pr = flags((o.print || {}) as Record<string, unknown>, D.print); if (!same(pr, D.print)) out.print = pr;
  const dg = (o.diagrams || {}) as Record<string, unknown>, dd = { print: dg.print === true, visibleOnly: dg.visibleOnly !== false, pages: pick(dg.pages, ['every', 'first', 'last', 'new'] as const, 'every') }; if (!same(dd, D.diagrams)) out.diagrams = dd;
  const rc = [...new Set(Array.isArray(o.rightCols) ? o.rightCols : [])].filter((k): k is string => typeof k === 'string' && (RIGHT_COLS as readonly string[]).includes(k)); if (rc.length) out.rightCols = rc;
  const lc = pick(o.logoCorner, ['tl', 'tr', 'bl', 'br'] as const, 'tl'); if (lc !== 'tl') out.logoCorner = lc;
  const lp = pick(o.logoPages, ['all', 'first', 'last'] as const, 'all'); if (lp !== 'all') out.logoPages = lp;
  const gp = pick(o.legendPages, ['last', 'first', 'all'] as const, 'last'); if (gp !== 'last') out.legendPages = gp;
  const lm = pick(o.legendMode, ['auto', 'manual', 'picture'] as const, 'auto'); if (lm !== 'auto') out.legendMode = lm;
  const items: PrintLegendItem[] = (Array.isArray(o.legendItems) ? o.legendItems : [])
    .filter((i): i is { text: string; color: string } => !!i && typeof (i as Record<string, unknown>).text === 'string' && String((i as Record<string, unknown>).text).trim().length > 0 && HEX.test(String((i as Record<string, unknown>).color || '')))
    .slice(0, 20).map(i => ({ text: i.text.slice(0, 40), color: i.color }));
  if (items.length) out.legendItems = items;
  if (typeof o.legendPicture === 'string' && o.legendPicture.length <= LOGO_MAX && LOGO.test(o.legendPicture)) out.legendPicture = o.legendPicture;
  if (typeof o.note === 'string' && o.note.trim()) out.note = o.note.slice(0, 200);
  return out;
}
/** the options with their defaults filled in */
export const moreOf = (setup?: unknown): PrintMoreOptions => {
  const m = ((setup && (setup as Partial<PrintSetup>).more) || {}) as Partial<PrintMoreOptions>;
  return { ...MORE_DEFAULT, ...m, pagination: { ...MORE_DEFAULT.pagination, ...(m.pagination || {}) }, print: { ...MORE_DEFAULT.print, ...(m.print || {}) }, diagrams: { ...MORE_DEFAULT.diagrams, ...(m.diagrams || {}) } };
};
/** 1 to 5: the first line is setup.header / footer, the others are more.headerMore / footerMore */
export const hfCount = (s: unknown, which: string): number => 1 + (moreOf(s)[which === 'header' ? 'headerMore' : 'footerMore'] || []).length;
/** Show on pages: 'all' | 'first' | 'firstlast' for page n of count */
export const showOn = (pages: PrintHeaderPages | string, n: number, count: number): boolean => (pages === 'first' ? n === 1 : pages === 'firstlast' ? n === 1 || n === count : true);
/** the lines of the header or footer on page n ([] when the page is not one it shows on) */
export function hfLines(s: PrintSetup, which: 'header' | 'footer', n: number, count: number): PrintHeaderLine[] {
  const m = moreOf(s);
  const pages = which === 'header' ? m.headerPages : m.footerPages;
  const more = which === 'header' ? m.headerMore : m.footerMore;
  return showOn(pages, n, count) ? [s[which], ...more] : [];
}
export const lineHas = (t: PrintHeaderLine): boolean => !!(t.left.trim() || t.center.trim() || t.right.trim());
const hfHas = (s: PrintSetup, which: 'header' | 'footer'): boolean => [s[which], ...moreOf(s)[which === 'header' ? 'headerMore' : 'footerMore']].some(lineHas);
export function titleLines(s: PrintSetup, n: number): string[] { const m = moreOf(s); return (m.titleFirstOnly && n > 1) ? [] : [m.title, m.subtitle].filter(x => x.trim()); }
/** page number text: matrix "row - column", throughout "n" ("(n)" next to the matrix), total "of N"; '' when none is on */
export function pageLabel(s: PrintSetup, page: Pick<PrintPage, 'n' | 'ri' | 'ci'>, count: number): string {
  const g = moreOf(s).pagination, parts: string[] = [];
  if (g.matrix) parts.push((page.ri + 1) + ' - ' + (page.ci + 1));
  if (g.throughout) parts.push(g.matrix ? '(' + page.n + ')' : String(page.n));
  if (g.total) parts.push('of ' + count);
  return parts.join(' ');
}
/** the legend entries: the standard ones, or the manual list; in picture mode the page shows the picture instead */
export function legendFor(s: PrintSetup, standard: PrintLegendEntry[]): PrintLegendEntry[] {
  const m = moreOf(s);
  if (m.legendMode === 'manual') return m.legendItems.map(i => ({ label: i.text, color: i.color }));
  return m.legendMode === 'picture' && m.legendPicture ? [] : standard;
}

/** the bands of a page in mm: title, header, footer (8 mm a line), note. A plain setup: header 8 when it has text or a logo, footer 8 when it has text. */
export function bandsMm(s: PrintSetup): { title: number; header: number; footer: number; note: number } {
  const m = moreOf(s), topLogo = s.logo && (m.logoCorner === 'tl' || m.logoCorner === 'tr'), botLogo = s.logo && (m.logoCorner === 'bl' || m.logoCorner === 'br');
  const label = m.pagination.throughout || m.pagination.matrix || m.pagination.total;
  return {
    title: [m.title, m.subtitle].filter(x => x.trim()).length * BAND_MM,
    header: hfHas(s, 'header') || topLogo ? hfCount(s, 'header') * BAND_MM : 0,
    footer: hfHas(s, 'footer') || botLogo || label ? hfCount(s, 'footer') * BAND_MM : 0,
    note: m.note.trim() ? BAND_MM : 0,
  };
}
export function printable(setup?: unknown): { w: number; h: number } {
  const s = normalizeSetup(setup), [w, h] = sheetMm(s.paper, s.orientation), b = bandsMm(s);
  return { w: px(w - s.margins.left - s.margins.right), h: px(h - s.margins.top - s.margins.bottom - b.title - b.header - b.footer - b.note) };
}

// ---------------------------------------------------------------- the Print Templates Table row
/** one row of the help's Print Templates Table for a setup (without Code, Name, Notes, Identifier and user fields, which belong to the saved template) */
export function templateRow(setup?: unknown) {
  const s = normalizeSetup(setup), m = moreOf(s), mark = (v: string) => (v ? '(embedded)' : '');
  return {
    title: m.title, subtitle: m.subtitle, upperLeft: s.header.left, upperRight: s.header.right, lowerLeft: s.footer.left, lowerRight: s.footer.right, scale: m.scalePct,
    printDiagrams: m.diagrams.print, printLeft: m.print.left, printRight: m.print.right, printGraphic: m.print.graphic, leftFirstOnly: m.print.leftFirstOnly,
    fitPages: s.fit.mode === 'pages', matrixOff: !m.pagination.matrix, throughOff: !m.pagination.throughout, hfPages: m.headerPages, pagesH: s.fit.n, pagesV: m.fitV,
    titleFirstOnly: m.titleFirstOnly, logoCorner: m.logoCorner, logoPage: m.logoPages, legendPage: m.legendPages, logoFile: mark(s.logo), visibleDiagrams: m.diagrams.visibleOnly,
    legendType: m.legendMode, legendFile: mark(m.legendPicture), legend: m.legendItems.map(i => i.text + '=' + i.color).join(';'),
  };
}
export const TEMPLATE_COLUMNS = Object.keys(templateRow(DEFAULT_SETUP));
const legendParse = (t: unknown): PrintLegendItem[] => String(t).split(';').map(x => { const i = x.lastIndexOf('='); return i < 1 ? null : { text: x.slice(0, i).trim(), color: x.slice(i + 1).trim() }; }).filter((x): x is PrintLegendItem => x !== null);
/** the setup with the cells of `row` applied (only the keys the row has; the logo and legend picture files are not edited here); normalised */
export function applyTemplateRow(setup?: unknown, row?: Record<string, unknown> | null): PrintSetup {
  const s = normalizeSetup(setup), m = moreOf(s), r = row || {}, has = (k: string) => k in r;
  const mo = { ...m, pagination: { ...m.pagination }, print: { ...m.print }, diagrams: { ...m.diagrams } }, hd = { ...s.header }, ft = { ...s.footer }, fit = { ...s.fit };
  if (has('title')) mo.title = String(r.title);
  if (has('subtitle')) mo.subtitle = String(r.subtitle);
  if (has('upperLeft')) hd.left = String(r.upperLeft);
  if (has('upperRight')) hd.right = String(r.upperRight);
  if (has('lowerLeft')) ft.left = String(r.lowerLeft);
  if (has('lowerRight')) ft.right = String(r.lowerRight);
  if (has('scale')) mo.scalePct = r.scale as number;
  if (has('printDiagrams')) mo.diagrams.print = !!r.printDiagrams;
  if (has('visibleDiagrams')) mo.diagrams.visibleOnly = !!r.visibleDiagrams;
  if (has('printLeft')) mo.print.left = !!r.printLeft;
  if (has('printRight')) mo.print.right = !!r.printRight;
  if (has('printGraphic')) mo.print.graphic = !!r.printGraphic;
  if (has('leftFirstOnly')) mo.print.leftFirstOnly = !!r.leftFirstOnly;
  if (has('fitPages')) fit.mode = r.fitPages ? 'pages' : 'actual';
  if (has('pagesH')) fit.n = r.pagesH as number;
  if (has('pagesV')) mo.fitV = r.pagesV as number;
  if (has('matrixOff')) mo.pagination.matrix = !r.matrixOff;
  if (has('throughOff')) mo.pagination.throughout = !r.throughOff;
  if (has('hfPages')) { mo.headerPages = r.hfPages as PrintHeaderPages; mo.footerPages = r.hfPages as PrintHeaderPages; }
  if (has('titleFirstOnly')) mo.titleFirstOnly = !!r.titleFirstOnly;
  if (has('logoCorner')) mo.logoCorner = r.logoCorner as PrintLogoCorner;
  if (has('logoPage')) mo.logoPages = r.logoPage as PrintLogoPages;
  if (has('legendPage')) mo.legendPages = r.legendPage as PrintLegendPages;
  if (has('legendType')) mo.legendMode = r.legendType as PrintLegendMode;
  if (has('legend')) mo.legendItems = legendParse(r.legend);
  return normalizeSetup({ ...s, header: hd, footer: ft, fit, more: mo });
}

const TOKENS = ['project', 'page', 'pages', 'date', 'datadate'] as const;
export const expandTokens = (str: unknown, ctx: Record<string, unknown> = {}): string =>
  String(str == null ? '' : str).replace(/\{(\w+)\}/g, (all, k) => ((TOKENS as readonly string[]).includes(k) && ctx[k] != null ? String(ctx[k]) : all));

/** content = { tableW, chartW, headH, rows: [height px], kinds: ['group'|'act'...], legendH } */
export function planPages(setup: unknown, content: PrintContentSpec): PrintPagePlan {
  const s = normalizeSetup(setup), pr = printable(s), m = moreOf(s), pt = m.print;
  const { tableW: tw0 = 0, chartW: cw0 = 0, headH = 46, rows = [], kinds = [], legendH = 0, rightW: rw0 = 0, panelsH: ph0 = 0 } = content;
  const tableW = pt.left ? tw0 : 0, chartW = pt.graphic ? cw0 : 0;
  const rightW = pt.right && m.rightCols.length ? rw0 : 0, panelsH = m.diagrams.print ? ph0 : 0, dpg = m.diagrams.pages; // Right table part and Diagrams on pages
  let scale = m.scalePct / 100;
  if (s.fit.mode === 'pages') { // Fit to pages wins over the stored scale; pages high (fitV) shrinks further, a short sheet is never enlarged
    scale = Math.min(1, pr.w / (tableW + rightW + chartW / s.fit.n));
    if (m.fitV) scale = Math.min(scale, pr.h / (headH + rows.reduce((t, h) => t + h, 0) / m.fitV));
  }
  const full = pr.w / scale, lastOnly = rightW > 0 && pt.lastColumn, roomAll = Math.round((full - tableW) * 1e6) / 1e6;
  const room = lastOnly ? roomAll : Math.round((full - tableW - rightW) * 1e6) / 1e6, step = Math.max(300, room);
  const across: Array<{ from: number; to: number }> = [];
  if (pt.leftFirstOnly && tableW > 0) { // the table part on the first column only: later columns hold the whole width
    const step2 = Math.max(300, Math.round((full - rightW) * 1e6) / 1e6);
    let x = 0;
    do { const st = x === 0 ? step : step2; across.push({ from: x, to: Math.min(chartW, x + st) }); x += st; } while (x < chartW - 1e-9);
  } else if (lastOnly) { // the right part sits on the last page column only; if it does not fit beside what is left of the chart, a page of its own follows
    const stepAll = Math.max(300, roomAll), stepEnd = Math.max(300, roomAll - rightW);
    let x = 0;
    while (chartW - x > stepEnd + 1e-9) { across.push({ from: x, to: Math.min(chartW, x + stepAll) }); x += stepAll; }
    if (x < chartW - 1e-9 || !across.length) across.push({ from: x, to: chartW });
    if (across[across.length - 1].to - across[across.length - 1].from > stepEnd + 1e-9) across.push({ from: chartW, to: chartW });
  } else {
    const cols = Math.max(1, Math.ceil(chartW / step - 1e-9));
    for (let i = 0; i < cols; i++) across.push({ from: i * step, to: Math.min(chartW, (i + 1) * step) });
  }
  const wantLegend = s.legendLast && legendH > 0, everyLegend = wantLegend && m.legendPages !== 'last';
  const pEvery = panelsH > 0 && dpg === 'every', pFirst = panelsH > 0 && dpg === 'first';
  const cap0 = pr.h / scale - headH + EPS - (everyLegend ? legendH : 0);
  const down: Array<{ r0: number; r1: number; legend: boolean; panels?: boolean }> = [];
  let r = 0, used = 0;
  while (r < rows.length) {
    const cap = cap0 - (pEvery || (pFirst && !down.length) ? panelsH : 0); // diagrams on every page / the first page take their height off the band
    let r1 = r; used = 0;
    while (r1 < rows.length && (r1 === r || used + rows[r1] <= cap)) { used += rows[r1]; r1++; }
    if (r1 < rows.length && r1 - r > 1 && kinds[r1 - 1] === 'group') { r1--; used -= rows[r1]; }
    down.push({ r0: r, r1, legend: false, panels: pEvery || (pFirst && !down.length) }); r = r1;
  }
  if (!down.length) down.push({ r0: 0, r1: 0, legend: false, panels: pEvery || pFirst });
  const lastBand = () => down[down.length - 1];
  if (panelsH > 0 && (dpg === 'last' || dpg === 'new')) { // after the table: on the last page when it fits there ('last'), else on pages of their own
    if (dpg === 'last' && (!rows.length || used + panelsH <= cap0)) { lastBand().panels = true; used += panelsH; } else { down.push({ r0: rows.length, r1: rows.length, legend: false, panels: true }); used = panelsH; }
  }
  if (wantLegend && !everyLegend) {
    const last = lastBand();
    if (!rows.length || used + legendH <= cap0) last.legend = true; else down.push({ r0: rows.length, r1: rows.length, legend: true });
  }
  const pages: PrintPage[] = [];
  down.forEach((d, ri) => {
    const only = d.legend && !d.panels && d.r0 === d.r1 && rows.length > 0; // a page of its own for the legend: one page, not one per column
    across.forEach((a, ci) => {
      if (only && ci > 0) return;
      const legend = everyLegend ? (m.legendPages === 'all' || (ri === 0 && ci === 0)) : d.legend && (only || ci === across.length - 1);
      pages.push({ n: pages.length + 1, ri, ci, from: a.from, to: a.to, r0: d.r0, r1: d.r1, legend, ...(rightW > 0 && (!lastOnly || ci === across.length - 1) ? { right: true } : {}), ...(d.panels ? { panels: true } : {}), ...(pt.leftFirstOnly && tableW > 0 && ci > 0 ? { noTable: true } : {}) });
    });
  });
  return { scale, room, across, down, pages, count: pages.length, ...(pt.left ? {} : { noLeft: true }) };
}
