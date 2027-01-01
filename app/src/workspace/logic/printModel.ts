import { scheduleSkin } from '../../analysis/printLab/skin.ts';
// F47 print preview, the content: the day-grid CPM as the model analysis/gantt/svgExport.js draws (table columns, month and week scale, bars, milestones,
// legend), the page plan of printSetup.js, and one SVG per page. The SVG export is the renderer, so the preview geometry is the export geometry: the table
// repeats on every page, the chart is cut into columns, the legend sits on the last page.
//   ganttModel(project, cpm, { day0, title, ppd, extra, ids })  extra = more table columns, ids = the activities kept (printView.js); rows (a phase row per top WBS level, then its activities), cols, top / bottom scale, chartW, legend
//   plan(model, setup)                              printSetup.planPages over the model's measures
//   renderPage(model, plan, page)                   the SVG of one page; pageText(plan, n) = "n of N"
import { ganttSvg, type GanttSvgPanel } from '../../analysis/gantt/svgExport.ts';
import { planPages, normalizeSetup, printable, pageSizePx, expandTokens, moreOf, bandsMm, hfLines, titleLines, pageLabel, lineHas, legendFor, type PrintSetup, type PrintPagePlan, type PrintPage, type PrintHeaderLine, type PrintLegendEntry } from './printSetup.ts';
import { wbsLevel, isoOfDay } from './reportGrid.ts';
import { escapeHtml as esc } from '../../util/html.ts'; // QA-08: the shared escaper

export interface PrintModelColumn {
  label: string;
  w: number;
  just?: string;
}

export interface PrintExtraColumn extends PrintModelColumn {
  of: (act: PrintModelActivity) => string;
}

export interface PrintModelActivity {
  id: string;
  name?: string;
  dur: number;
  wbs?: string;
  [k: string]: unknown;
}

export interface PrintModelProject {
  activities: PrintModelActivity[];
  [k: string]: unknown;
}

export interface PrintModelCpm {
  makespan?: number;
  S?: Record<string, number>;
  F?: Record<string, number>;
  TF?: Record<string, number>;
}

type PrintModelPanel = GanttSvgPanel;

export interface PrintModelRow {
  kind: 'group' | 'act';
  h: number;
  cells: string[];
  rcells?: string[];
  bar?: { x: number; w: number; color: string } | null;
  ms?: { x: number; color: string };
}

export interface PrintGanttModel {
  theme?: string;
  skin?: string;
  title: string;
  cols: PrintModelColumn[];
  rows: PrintModelRow[];
  rightCols?: PrintModelColumn[];
  panels?: PrintModelPanel[];
  top: Array<{ label: string; x: number; w: number }>;
  bottom: Array<{ label: string; x: number; w: number; bg: string }>;
  chartW: number;
  headH: number;
  legend: PrintLegendEntry[];
}

export interface GanttModelOptions {
  theme?: string;
  skin?: string;
  day0?: number;
  title?: string;
  ppd?: number;
  extra?: PrintExtraColumn[];
  ids?: Set<string> | null;
  right?: PrintExtraColumn[];
  panels?: PrintModelPanel[];
}

const ROW_H = 20, HEAD_H = 46, LEGEND_H = 22;
const COLS: PrintModelColumn[] = [{ label: 'ID', w: 60 }, { label: 'Activity', w: 220 }, { label: 'Dur', w: 40, just: 'flex-end' }];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ganttModel(
  project: PrintModelProject,
  cpm: PrintModelCpm,
  { theme, skin, day0 = 0, title = '', ppd = 6, extra = [], ids = null, right = [], panels = [] }: GanttModelOptions = {},
): PrintGanttModel {
  const style = theme ? scheduleSkin(theme, skin) : null;
  const CRIT = style?.critical || '#C2410C', BAR = style?.normal || '#171717', MS = style?.milestone || '#171717';
  const cols: PrintModelColumn[] = extra.length ? [...COLS, ...extra] : COLS;
  const pad = extra.map(() => ''), rpad = right.map(() => '');
  const days = Math.max(1, Math.ceil(cpm.makespan || 0)), tf = (a: PrintModelActivity) => Math.round((cpm.TF && cpm.TF[a.id]) || 0);
  const groups: Array<{ name: string; acts: PrintModelActivity[] }> = [];
  for (const a of project.activities) {
    if (ids && !ids.has(a.id)) continue;
    const g = wbsLevel(a.wbs, 1); let x = groups.find(y => y.name === g);
    if (!x) groups.push(x = { name: g, acts: [] });
    x.acts.push(a);
  }
  const rows: PrintModelRow[] = [];
  for (const g of groups) {
    rows.push({ kind: 'group', h: ROW_H, cells: [g.name, '', '', ...pad], ...(right.length ? { rcells: rpad } : {}) });
    for (const a of g.acts) {
      const s = ((cpm.S && cpm.S[a.id]) || 0) * ppd, f = ((cpm.F && cpm.F[a.id]) || 0) * ppd;
      const base: PrintModelRow = { kind: 'act', h: ROW_H, cells: [a.id, a.name || '', String(a.dur), ...extra.map(e => e.of(a))], ...(right.length ? { rcells: right.map(e => e.of(a)) } : {}) };
      rows.push(a.dur > 0 ? { ...base, bar: { x: s, w: Math.max(2, f - s), color: tf(a) === 0 ? CRIT : BAR } } : { ...base, bar: null, ms: { x: s, color: MS } });
    }
  }
  const top: Array<{ key: string; label: string; x: number; w: number }> = [];
  const bottom: Array<{ label: string; x: number; w: number; bg: string }> = [];
  for (let d = 0, cur: { key: string; label: string; x: number; w: number } | null = null; d < days; d++) {
    const iso = isoOfDay(day0 + d), key = iso.slice(0, 7);
    if (cur && cur.key === key) cur.w += ppd; else { cur = { key, label: MON[+iso.slice(5, 7) - 1] + ' ' + iso.slice(2, 4), x: d * ppd, w: ppd }; top.push(cur); }
  }
  for (let d = 0; d < days; d += 7) bottom.push({ label: String(+isoOfDay(day0 + d).slice(8, 10)), x: d * ppd, w: Math.min(7, days - d) * ppd, bg: 'transparent' });
  return {
    ...(style ? { theme, skin } : {}), title, cols, rows, ...(right.length ? { rightCols: right.map(({ label, w, just }) => ({ label, w, just })) } : {}), ...(panels.length ? { panels } : {}), top: top.map(({ label, x, w }) => ({ label, x, w })), bottom, chartW: days * ppd, headH: HEAD_H,
    legend: [{ label: 'Critical', color: CRIT }, { label: 'Activity', color: BAR }, { label: 'Milestone', color: MS }],
  };
}

export const plan = (m: PrintGanttModel, setup?: Partial<PrintSetup> | null): PrintPagePlan =>
  planPages(setup, {
    tableW: m.cols.reduce((a, c) => a + c.w, 0),
    chartW: m.chartW,
    headH: m.headH,
    rows: m.rows.map(r => r.h),
    kinds: m.rows.map(r => r.kind),
    legendH: legendFor(normalizeSetup(setup), m.legend || []).length ? LEGEND_H : 0,
    rightW: (m.rightCols || []).reduce((a, c) => a + c.w, 0),
    panelsH: (m.panels || []).reduce((a, p) => a + p.h, 0),
  });

export const pageText = (pl: { count: number }, n: number): string => n + ' of ' + pl.count;

/** setup (optional): the manual legend of Print setup replaces the standard entries; a page without a table part (no left part, or later columns of "left part on the first column only") has no columns */
export function renderPage(m: PrintGanttModel, pl: { count: number; noLeft?: boolean }, pageArg: PrintPage | unknown, setup?: Partial<PrintSetup> | null): string {
  const page = pageArg as PrintPage;
  const legend = setup ? legendFor(normalizeSetup(setup), m.legend || []) : m.legend;
  return ganttSvg({ ...m, ...(pl.noLeft || page.noTable ? { cols: [] } : {}), rows: m.rows.slice(page.r0, page.r1), legend: page.legend ? legend : [], panels: page.panels ? (m.panels as Parameters<typeof ganttSvg>[0]['panels']) : [] }, { from: page.from, to: page.to, page: pl.count > 1 ? page.n + '/' + pl.count : '', right: !!(page.right && m.rightCols) });
}

// the page as HTML. The sheet inside the margins holds a header band, the chart (the SVG scaled by the plan) and a footer band; the preview draws the whole
// sheet (margins as padding), the print document leaves the margins to @page.
const fmt = (n: number): string => String(+n.toFixed(2));

/** the size of the first width / height pair of the SVG times scale; the viewBox and the content stay as they are */
export function scaleSvg(svg: string, scale: number): string {
  if (scale === 1) return svg;
  return svg.replace(/width="([\d.]+)" height="([\d.]+)"/, (_all, w, h) => 'width="' + fmt(Number(w) * scale) + '" height="' + fmt(Number(h) * scale) + '"');
}

export const pageCss = (setup?: Partial<PrintSetup> | null): string => {
  const s = normalizeSetup(setup), m = s.margins;
  return '@page{size:' + s.paper + ' ' + s.orientation + ';margin:' + m.top + 'mm ' + m.right + 'mm ' + m.bottom + 'mm ' + m.left + 'mm}';
};

const FONT = 'font:11px sans-serif;color:#333';
const img = (src: string, side: 'left' | 'right'): string => '<img class="logo" alt="" style="height:6mm;vertical-align:middle;margin-' + side + ':2mm" src="' + src + '">';
// one line of a header or footer; the logo sits in the left or right cell (side), `pn` is the page number text that closes the right cell
const band = (t: PrintHeaderLine, tok: Record<string, unknown>, logo = '', side: 'left' | 'right' = 'left', pn = ''): string => '<div class="bd" style="height:8mm;display:flex;justify-content:space-between;align-items:center;' + FONT + '"><span>'
  + (logo && side === 'left' ? img(logo, 'right') : '') + esc(expandTokens(t.left, tok)) + '</span><span>' + esc(expandTokens(t.center, tok)) + '</span><span>'
  + esc(expandTokens(t.right, tok)) + (pn ? (lineHas(t) ? ' ' : '') + '<span class="pn">' + esc(pn) + '</span>' : '') + (logo && side === 'right' ? img(logo, 'left') : '') + '</span></div>';
const gap = (mm: number): string => (mm ? '<div style="height:' + mm + 'mm"></div>' : '');
const textBand = (cls: string, text: string, bold: boolean): string => '<div class="' + cls + '" style="height:8mm;display:flex;align-items:center;justify-content:center;' + FONT + (bold ? ';font-weight:700' : '') + '">' + esc(text) + '</div>';

// the header / footer block of a page: the lines it shows (every line takes 8 mm on every page, so the chart does not move)
function hfBlock(s: PrintSetup, which: 'header' | 'footer', page: PrintPage, count: number, tok: Record<string, unknown>, logo: string, side: 'left' | 'right', pn: string): string {
  const tot = bandsMm(s)[which];
  if (!tot) return '';
  const lines = hfLines(s, which, page.n, count);
  if (!lines.length) return gap(tot);
  return lines.map((t, i) => band(t, tok, i === 0 ? logo : '', side, i === lines.length - 1 && which === 'footer' ? pn : '')).join('');
}

export function pageHtml(m: PrintGanttModel, pl: PrintPagePlan, page: PrintPage, setup?: Partial<PrintSetup> | null, ctx: Record<string, unknown> = {}, { preview = false }: { preview?: boolean } = {}): string {
  const s = normalizeSetup(setup), pr = printable(s), tok = { ...ctx, page: page.n, pages: pl.count }, mo = moreOf(s), bd = bandsMm(s);
  const inner = printable({ ...s, logo: '', header: { left: '', center: '', right: '' }, footer: { left: '', center: '', right: '' }, more: undefined });
  const sheet = pageSizePx(s.paper, s.orientation), mg = s.margins;
  const box = preview
    ? 'width:' + sheet.w + 'px;height:' + sheet.h + 'px;padding:' + mg.top + 'mm ' + mg.right + 'mm ' + mg.bottom + 'mm ' + mg.left + 'mm;box-sizing:border-box;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.25)'
    : 'width:' + inner.w + 'px;height:' + inner.h + 'px;overflow:hidden';
  const lp = mo.logoPages, logo = s.logo && (lp === 'all' || (lp === 'first' && page.n === 1) || (lp === 'last' && page.n === pl.count)) ? s.logo : '';
  const top = mo.logoCorner === 'tl' || mo.logoCorner === 'tr', side: 'left' | 'right' = mo.logoCorner === 'tr' || mo.logoCorner === 'br' ? 'right' : 'left';
  const ti = titleLines(s, page.n), tiBlock = bd.title ? (ti.length ? ti.map((x, i) => textBand('ti', x, i === 0)).join('') : gap(bd.title)) : '';
  return '<div class="pg" style="' + box + '">' + tiBlock + hfBlock(s, 'header', page, pl.count, tok, top ? logo : '', side, '')
    + '<div class="ct" style="width:' + pr.w + 'px;height:' + pr.h + 'px;overflow:hidden">' + scaleSvg(renderPage(m, pl, page, s), pl.scale) + '</div>'
    + hfBlock(s, 'footer', page, pl.count, tok, top ? '' : logo, side, pageLabel(s, page, pl.count)) + (bd.note ? textBand('nt', mo.note, false) : '') + '</div>';
}

export function printHtml(m: PrintGanttModel, pl: PrintPagePlan, setup?: Partial<PrintSetup> | null, ctx: Record<string, unknown> = {}): string {
  return '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(String(ctx.project || 'Print')) + '</title><style>' + pageCss(setup)
    + 'html,body{margin:0;padding:0;color:#172e32;print-color-adjust:exact;-webkit-print-color-adjust:exact}.pg{break-after:page;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}</style></head><body>'
    + pl.pages.map(p => pageHtml(m, pl, p, setup, ctx)).join('') + '</body></html>';
}
