// F47 print preview, the content: the day-grid CPM as the model analysis/gantt/svgExport.js draws (table columns, month and week scale, bars, milestones,
// legend), the page plan of printSetup.js, and one SVG per page. The SVG export is the renderer, so the preview geometry is the export geometry: the table
// repeats on every page, the chart is cut into columns, the legend sits on the last page.
//   ganttModel(project, cpm, { day0, title, ppd, extra, ids })  extra = more table columns, ids = the activities kept (printView.js); rows (a phase row per top WBS level, then its activities), cols, top / bottom scale, chartW, legend
//   plan(model, setup)                              printSetup.planPages over the model's measures
//   renderPage(model, plan, page)                   the SVG of one page; pageText(plan, n) = "n of N"
import { ganttSvg } from '../../analysis/gantt/svgExport.js';
import { planPages, normalizeSetup, printable, pageSizePx, expandTokens } from './printSetup.js';
import { wbsLevel, isoOfDay } from './reportGrid.js';

const ROW_H = 20, HEAD_H = 46, LEGEND_H = 22, COLS = [{ label: 'ID', w: 60 }, { label: 'Activity', w: 220 }, { label: 'Dur', w: 40, just: 'flex-end' }];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CRIT = '#D9482B', BAR = '#14332C', MS = '#16261F';

export function ganttModel(project, cpm, { day0, title = '', ppd = 6, extra = [], ids = null } = {}) {
  const cols = extra.length ? [...COLS, ...extra] : COLS, pad = extra.map(() => '');
  const days = Math.max(1, Math.ceil(cpm.makespan || 0)), tf = (a) => Math.round((cpm.TF && cpm.TF[a.id]) || 0);
  const groups = [];
  for (const a of project.activities) {
    if (ids && !ids.has(a.id)) continue;
    const g = wbsLevel(a.wbs, 1); let x = groups.find(y => y.name === g);
    if (!x) groups.push(x = { name: g, acts: [] });
    x.acts.push(a);
  }
  const rows = [];
  for (const g of groups) {
    rows.push({ kind: 'group', h: ROW_H, cells: [g.name, '', '', ...pad] });
    for (const a of g.acts) {
      const s = cpm.S[a.id] * ppd, f = cpm.F[a.id] * ppd, base = { kind: 'act', h: ROW_H, cells: [a.id, a.name, String(a.dur), ...extra.map(e => e.of(a))] };
      rows.push(a.dur > 0 ? { ...base, bar: { x: s, w: Math.max(2, f - s), color: tf(a) === 0 ? CRIT : BAR } } : { ...base, bar: null, ms: { x: s, color: MS } });
    }
  }
  const top = [], bottom = [];
  for (let d = 0, cur = null; d < days; d++) {
    const iso = isoOfDay(day0 + d), key = iso.slice(0, 7);
    if (cur && cur.key === key) cur.w += ppd; else { cur = { key, label: MON[+iso.slice(5, 7) - 1] + ' ' + iso.slice(2, 4), x: d * ppd, w: ppd }; top.push(cur); }
  }
  for (let d = 0; d < days; d += 7) bottom.push({ label: String(+isoOfDay(day0 + d).slice(8, 10)), x: d * ppd, w: Math.min(7, days - d) * ppd, bg: 'transparent' });
  return {
    title, cols, rows, top: top.map(({ label, x, w }) => ({ label, x, w })), bottom, chartW: days * ppd, headH: HEAD_H,
    legend: [{ label: 'Critical', color: CRIT }, { label: 'Activity', color: BAR }, { label: 'Milestone', color: MS }],
  };
}

export const plan = (m, setup) => planPages(setup, { tableW: m.cols.reduce((a, c) => a + c.w, 0), chartW: m.chartW, headH: m.headH, rows: m.rows.map(r => r.h), kinds: m.rows.map(r => r.kind), legendH: m.legend && m.legend.length ? LEGEND_H : 0 });

export const pageText = (pl, n) => n + ' of ' + pl.count;

export function renderPage(m, pl, page) {
  return ganttSvg({ ...m, rows: m.rows.slice(page.r0, page.r1), legend: page.legend ? m.legend : [] }, { from: page.from, to: page.to, page: pl.count > 1 ? page.n + '/' + pl.count : '' });
}

// the page as HTML. The sheet inside the margins holds a header band, the chart (the SVG scaled by the plan) and a footer band; the preview draws the whole
// sheet (margins as padding), the print document leaves the margins to @page.
import { escapeHtml as esc } from '../../util/html.js'; // QA-08: the shared escaper
const fmt = (n) => String(+n.toFixed(2));

/** the size of the first width / height pair of the SVG times scale; the viewBox and the content stay as they are */
export function scaleSvg(svg, scale) {
  if (scale === 1) return svg;
  return svg.replace(/width="([\d.]+)" height="([\d.]+)"/, (all, w, h) => 'width="' + fmt(w * scale) + '" height="' + fmt(h * scale) + '"');
}

export const pageCss = (setup) => {
  const s = normalizeSetup(setup), m = s.margins;
  return '@page{size:' + s.paper + ' ' + s.orientation + ';margin:' + m.top + 'mm ' + m.right + 'mm ' + m.bottom + 'mm ' + m.left + 'mm}';
};

const hasText = (t) => !!(t.left.trim() || t.center.trim() || t.right.trim());
const band = (t, tok, logo = '') => ((hasText(t) || logo) ? '<div class="bd" style="height:8mm;display:flex;justify-content:space-between;align-items:center;font:11px sans-serif;color:#333"><span>' + (logo ? '<img class="logo" alt="" style="height:6mm;vertical-align:middle;margin-right:2mm" src="' + logo + '">' : '') + esc(expandTokens(t.left, tok)) + '</span><span>' + esc(expandTokens(t.center, tok)) + '</span><span>' + esc(expandTokens(t.right, tok)) + '</span></div>' : '');

export function pageHtml(m, pl, page, setup, ctx = {}, { preview = false } = {}) {
  const s = normalizeSetup(setup), pr = printable(s), tok = { ...ctx, page: page.n, pages: pl.count };
  const inner = printable({ ...s, logo: '', header: { left: '', center: '', right: '' }, footer: { left: '', center: '', right: '' } });
  const sheet = pageSizePx(s.paper, s.orientation), mg = s.margins;
  const box = preview
    ? 'width:' + sheet.w + 'px;height:' + sheet.h + 'px;padding:' + mg.top + 'mm ' + mg.right + 'mm ' + mg.bottom + 'mm ' + mg.left + 'mm;box-sizing:border-box;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.25)'
    : 'width:' + inner.w + 'px;height:' + inner.h + 'px;overflow:hidden';
  return '<div class="pg" style="' + box + '">' + band(s.header, tok, s.logo)
    + '<div class="ct" style="width:' + pr.w + 'px;height:' + pr.h + 'px;overflow:hidden">' + scaleSvg(renderPage(m, pl, page), pl.scale) + '</div>' + band(s.footer, tok) + '</div>';
}

export function printHtml(m, pl, setup, ctx = {}) {
  return '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(ctx.project || 'Print') + '</title><style>' + pageCss(setup)
    + 'html,body{margin:0;padding:0}.pg{break-after:page;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}</style></head><body>'
    + pl.pages.map(p => pageHtml(m, pl, p, setup, ctx)).join('') + '</body></html>';
}
