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
export const PAPERS = ['A4', 'A3', 'A1', 'Letter'];
const MM = { A4: [210, 297], A3: [297, 420], A1: [594, 841], Letter: [215.9, 279.4] }; // portrait: [width, height]
const BAND_MM = 8, PX = 96 / 25.4, EPS = 1e-6;
export const DEFAULT_SETUP = {
  paper: 'A3', orientation: 'landscape', margins: { top: 10, right: 10, bottom: 10, left: 10 }, fit: { mode: 'actual', n: 1 },
  header: { left: '{project}', center: '', right: '{date}' }, footer: { left: '', center: 'Page {page} of {pages}', right: '' }, legendLast: true, repeatHead: true,
};
export const LOGO_MAX = 150000;
// the header of the file must match its type (PNG, JPEG, GIF, or an SVG that starts with <svg or <?xml): a renamed text file is not a logo
const LOGO = /^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/|gif;base64,R0lGOD|svg\+xml;base64,(?:PHN2Zy|PD94bWw))[A-Za-z0-9+/=]*$/;
const px = (mm) => Math.floor(mm * PX + EPS);
const sheetMm = (paper, orientation) => { const [w, h] = MM[paper] || MM.A3; return orientation === 'landscape' ? [h, w] : [w, h]; };

export function pageSizePx(paper, orientation) { const [w, h] = sheetMm(paper, orientation); return { w: px(w), h: px(h) }; }

const clampMm = (v) => { const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN); return Number.isFinite(n) ? Math.round(Math.min(50, Math.max(0, n)) * 10) / 10 : 10; };
const ref = (v) => (typeof v === 'string' ? v.slice(0, 80) : ''); // a saved Gantt layout id / F24 filter name (printView.js)
const trio = (o) => ({ left: String((o && o.left) || ''), center: String((o && o.center) || ''), right: String((o && o.right) || '') });

export function normalizeSetup(s) {
  const x = s || {}, m = x.margins || {}, f = x.fit || {};
  return {
    paper: PAPERS.includes(x.paper) ? x.paper : 'A3', orientation: x.orientation === 'portrait' ? 'portrait' : 'landscape',
    margins: { top: clampMm(m.top), right: clampMm(m.right), bottom: clampMm(m.bottom), left: clampMm(m.left) },
    fit: { mode: f.mode === 'pages' ? 'pages' : 'actual', n: Math.max(1, Math.floor(Number(f.n)) || 1) },
    header: trio(x.header), footer: trio(x.footer), legendLast: x.legendLast !== false, repeatHead: x.repeatHead !== false,
    logo: typeof x.logo === 'string' && x.logo.length <= LOGO_MAX && LOGO.test(x.logo) ? x.logo : '',
    layout: ref(x.layout), filter: ref(x.filter),
  };
}

const hasText = (t) => !!(t.left.trim() || t.center.trim() || t.right.trim());

export function printable(setup) {
  const s = normalizeSetup(setup), [w, h] = sheetMm(s.paper, s.orientation);
  const bands = (hasText(s.header) || s.logo ? BAND_MM : 0) + (hasText(s.footer) ? BAND_MM : 0);
  return { w: px(w - s.margins.left - s.margins.right), h: px(h - s.margins.top - s.margins.bottom - bands) };
}

const TOKENS = ['project', 'page', 'pages', 'date', 'datadate'];
export const expandTokens = (str, ctx = {}) => String(str == null ? '' : str).replace(/\{(\w+)\}/g, (all, k) => (TOKENS.includes(k) && ctx[k] != null ? String(ctx[k]) : all));

/** content = { tableW, chartW, headH, rows: [height px], kinds: ['group'|'act'...], legendH } */
export function planPages(setup, content) {
  const s = normalizeSetup(setup), pr = printable(s);
  const { tableW = 0, chartW = 0, headH = 46, rows = [], kinds = [], legendH = 0 } = content;
  const scale = s.fit.mode === 'pages' ? Math.min(1, pr.w / (tableW + chartW / s.fit.n)) : 1;
  const room = Math.round((pr.w / scale - tableW) * 1e6) / 1e6, step = Math.max(300, room);
  const cols = Math.max(1, Math.ceil(chartW / step - 1e-9)), across = [];
  for (let i = 0; i < cols; i++) across.push({ from: i * step, to: Math.min(chartW, (i + 1) * step) });
  const cap = pr.h / scale - headH + EPS, wantLegend = s.legendLast && legendH > 0, down = [];
  let r = 0, used = 0;
  while (r < rows.length) {
    let r1 = r; used = 0;
    while (r1 < rows.length && (r1 === r || used + rows[r1] <= cap)) { used += rows[r1]; r1++; }
    if (r1 < rows.length && r1 - r > 1 && kinds[r1 - 1] === 'group') { r1--; used -= rows[r1]; }
    down.push({ r0: r, r1, legend: false }); r = r1;
  }
  if (!down.length) down.push({ r0: 0, r1: 0, legend: false });
  if (wantLegend) {
    const last = down[down.length - 1];
    if (!rows.length || used + legendH <= cap) last.legend = true; else down.push({ r0: rows.length, r1: rows.length, legend: true });
  }
  const pages = [];
  down.forEach((d, ri) => {
    const only = d.legend && d.r0 === d.r1 && rows.length > 0; // a page of its own for the legend: one page, not one per column
    across.forEach((a, ci) => { if (only && ci > 0) return; pages.push({ n: pages.length + 1, ri, ci, from: a.from, to: a.to, r0: d.r0, r1: d.r1, legend: d.legend && (only || ci === across.length - 1) }); });
  });
  return { scale, room, across, down, pages, count: pages.length };
}
