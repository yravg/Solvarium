import { scheduleSkin } from '../printLab/skin.ts';
// SVG, table and note export of the Gantt (SPG-31/32/33 / F53). The SVG covers the whole project range with the table
// columns, scale, legend, data-date line, links, notes and the diagram strip. Text stays selectable (<text>, never outlines).
import { csvCell } from '../../util/csv.ts';

export interface GanttSvgCol {
  label: string;
  w: number;
  just?: string;
}

export interface GanttSvgRow {
  kind?: 'group' | 'act' | string;
  h: number;
  cells?: string[];
  rcells?: string[];
  cellColors?: Array<string | null | undefined>;
  bar?: { x: number; w: number; color: string; crit?: string | boolean } | null;
  ms?: { x: number; color?: string } | null;
  alap?: { x: number; w: number } | null;
  tail?: { x: number; w: number; neg?: boolean } | null;
  flex?: { x: number; w: number } | null;
  cmp?: { x: number; w: number } | null;
  pct?: number;
  label?: string;
  labelX?: number;
  labelY?: number | null;
  labelInside?: boolean;
  segs?: Array<{ x: number; w: number; color: string }>;
  marks?: Array<{ x: number; glyph: string }>;
  barTop?: number | null;
  barH?: number;
}

export interface GanttSvgPanel {
  title: string;
  h: number;
  scaleX?: number;
  band?: { d: string; color: string } | null;
  bars?: Array<{ x: number; y: number; w: number; h: number; color: string }>;
  paths?: Array<{ d: string; color: string; width?: number; dash?: string }>;
  note?: string;
}

export interface GanttSvgModel {
  title: string;
  theme?: string;
  skin?: string;
  cols: GanttSvgCol[];
  rightCols?: GanttSvgCol[];
  rows: GanttSvgRow[];
  top: Array<{ x: number; w: number; label: string }>;
  bottom: Array<{ x: number; w: number; label?: string; bg?: string }>;
  bands?: Array<{ x: number; w: number }>;
  vlines?: Array<{ x: number; color?: string }>;
  links?: Array<{ d: string; stroke: string; width?: number; dash?: boolean }>;
  dd?: { x: number; label: string } | null;
  deadline?: { x: number } | null;
  legend?: Array<{ label: string; color: string }>;
  annotations?: Array<{ x: number; y: number; text: string }>;
  chartW: number;
  headH?: number;
  panels?: GanttSvgPanel[];
}

export interface GanttSvgOptions {
  from?: number;
  to?: number | null;
  page?: string;
  right?: boolean;
}

export interface GanttAnnotation {
  id: string;
  text: string;
  date: string | null;
  row: string | null;
}

export interface PlacedAnnotation {
  id: string;
  x: number;
  y: number;
  text: string;
}

const esc = (s: unknown): string => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] || c));
export const PAGE_W: Record<string, number> = { A3: 1587, A1: 3178 }; // landscape width at 96 dpi: A3 420 mm, A1 841 mm

/**
 * model = { title, cols:[{label,w,just}], rows:[{kind:'group'|'act', h, cells:[text], bar:{x,w,color}|null, ms:{x,color}, alap, tail, flex, cmp,
 *   pct, label, labelX, labelY, labelInside, segs, marks, barTop, barH}], top, bottom, bands, vlines, links:[{d,stroke,width,dash}],
 *   dd:{x,label}, deadline:{x}, legend:[{label,color}], annotations:[{x,y,text}], chartW, headH, panels:[{title,h,paths:[{d,color}],note}] }
 * opts.from/to: chart x range to draw (a page); the table part repeats on every page.
 */
export function ganttSvg(m: GanttSvgModel, opts: GanttSvgOptions = {}): string {
  const skin = m.theme ? scheduleSkin(m.theme, m.skin) : null;
  const tableW = m.cols.reduce((a, c) => a + c.w, 0), headH = m.headH || 46;
  const legendH = m.legend && m.legend.length ? 22 : 0, titleH = 26;
  const rowsH = m.rows.reduce((a, r) => a + r.h, 0);
  const panelsH = (m.panels || []).reduce((a, p) => a + p.h, 0);
  const from = opts.from || 0, to = opts.to == null ? m.chartW : opts.to, cw = to - from;
  const rcols = opts.right && m.rightCols ? m.rightCols : [], rightW = rcols.reduce((a, c) => a + c.w, 0), rx0 = tableW + cw; // print: the right table part after the chart
  const W = tableW + cw + rightW, H = titleH + legendH + headH + rowsH + panelsH + 4;
  const ox = tableW - from, oy = titleH + legendH + headH, hy = titleH + legendH;
  const o: string[] = [];
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="IBM Plex Mono, monospace" font-size="10">`);
  o.push(`<defs><clipPath id="cc"><rect x="${tableW}" y="${hy}" width="${cw}" height="${H - hy}"/></clipPath><marker id="ar" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="${skin?.headInk || '#636363'}"/></marker><pattern id="ch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="${skin?.ink || '#171717'}" fill-opacity="0.6"/></pattern></defs>`);
  o.push(`<rect width="${W}" height="${H}" fill="${skin?.paper || '#FFFFFF'}"/>`);
  o.push(`<text x="10" y="17" font-size="13" font-weight="700" fill="${skin?.ink || '#171717'}">${esc(m.title)}${opts.page ? esc('  (page ' + opts.page + ')') : ''}</text>`);
  if (legendH && m.legend) { let lx = 10; for (const l of m.legend) { o.push(`<rect x="${lx}" y="${titleH + 5}" width="10" height="10" fill="${esc(l.color)}"/><text x="${lx + 14}" y="${titleH + 14}" fill="${skin?.ink || '#636363'}">${esc(l.label)}</text>`); lx += 24 + String(l.label).length * 6; } }
  o.push(`<rect x="0" y="${hy}" width="${W}" height="${headH}" fill="${skin?.header || '#F7F7F7'}" stroke="${skin?.edge || '#D4D4D4'}"/>`);
  let cx = 0;
  for (const c of m.cols) { const end = c.just === 'flex-end'; o.push(`<text x="${end ? cx + c.w - 6 : cx + 6}" y="${hy + headH / 2 + 3}" text-anchor="${end ? 'end' : 'start'}" fill="${skin?.headInk || '#6B6B6B'}" font-size="9">${esc(c.label)}</text>`); cx += c.w; o.push(`<line x1="${cx}" y1="${hy}" x2="${cx}" y2="${oy + rowsH}" stroke="${skin?.grid || '#EBEBEB'}"/>`); }
  { let rx = rx0; for (const c of rcols) { const end = c.just === 'flex-end'; o.push(`<text x="${end ? rx + c.w - 6 : rx + 6}" y="${hy + headH / 2 + 3}" text-anchor="${end ? 'end' : 'start'}" fill="${skin?.headInk || '#6B6B6B'}" font-size="9">${esc(c.label)}</text>`); rx += c.w; } }
  o.push('<g clip-path="url(#cc)">');
  for (const t of m.top) o.push(`<text x="${ox + t.x + 5}" y="${hy + 15}" fill="${skin?.headInk || '#636363'}" font-weight="600" font-size="9.5">${esc(t.label)}</text><line x1="${ox + t.x + t.w}" y1="${hy}" x2="${ox + t.x + t.w}" y2="${hy + 24}" stroke="${skin?.edge || '#D4D4D4'}"/>`);
  for (const t of m.bottom) { if (t.bg && t.bg !== 'transparent') o.push(`<rect x="${ox + t.x}" y="${hy + 24}" width="${t.w}" height="22" fill="${skin?.header || t.bg}"/>`); if (t.label) o.push(`<text x="${ox + t.x + t.w / 2}" y="${hy + 38}" text-anchor="middle" fill="${skin?.headInk || '#8F8F8F'}" font-size="8.5">${esc(t.label)}</text>`); }
  for (const b of m.bands || []) o.push(`<rect x="${ox + b.x}" y="${oy}" width="${b.w}" height="${rowsH}" fill="${skin?.minor || '#EDE3D0'}"/>`);
  for (const v of m.vlines || []) o.push(`<line x1="${ox + v.x}" y1="${oy}" x2="${ox + v.x}" y2="${oy + rowsH}" stroke="${skin?.grid || v.color || '#EBEBEB'}"/>`);
  let y = oy;
  for (const r of m.rows) {
    const by = y + (r.barTop != null ? r.barTop : r.h / 2 - 5), bh = r.barH || 10;
    if (r.cmp) o.push(`<rect x="${ox + r.cmp.x}" y="${y + r.h - 5}" width="${r.cmp.w}" height="3" fill="#C2B695"/>`);
    if (r.alap) o.push(`<rect x="${ox + r.alap.x}" y="${by - 1}" width="${r.alap.w}" height="${bh + 2}" fill="none" stroke="#6B6B6B" stroke-dasharray="3 2"/>`);
    if (r.tail) o.push(`<line x1="${ox + r.tail.x}" y1="${y + r.h / 2}" x2="${ox + r.tail.x + r.tail.w}" y2="${y + r.h / 2}" stroke="${r.tail.neg ? '#C2410C' : '#C9BCA2'}" stroke-width="2"/>`);
    if (r.flex) o.push(`<line x1="${ox + r.flex.x}" y1="${y + r.h / 2 + 5}" x2="${ox + r.flex.x + r.flex.w}" y2="${y + r.h / 2 + 5}" stroke="#7D5BA6"/>`);
    if (r.bar) { o.push(`<rect x="${ox + r.bar.x}" y="${by}" width="${r.bar.w}" height="${bh}" rx="${skin?.skin==='classic'?0:2}" fill="${r.bar.color}"/>`); if (r.bar.crit) o.push(r.bar.crit === 'hatched' ? `<rect x="${ox + r.bar.x}" y="${by}" width="${r.bar.w}" height="${bh}" rx="2" fill="url(#ch)"/>` : `<rect x="${ox + r.bar.x + 1.5}" y="${by + 1.5}" width="${Math.max(0, r.bar.w - 3)}" height="${Math.max(0, bh - 3)}" fill="none" stroke="#171717" stroke-width="3"/>`); if ((r.pct ?? 0) > 0) o.push(`<rect x="${ox + r.bar.x}" y="${by + bh / 2 - 1}" width="${(r.bar.w * r.pct! / 100).toFixed(1)}" height="3" fill="#fff" fill-opacity="0.85"/>`); }
    for (const s of r.segs || []) o.push(`<rect x="${ox + s.x}" y="${y + r.h / 2 - 3}" width="${s.w}" height="6" fill="${s.color}"/>`);
    if (r.ms) o.push(`<rect x="${ox + r.ms.x - 4.5}" y="${y + r.h / 2 - 4.5}" width="9" height="9" transform="rotate(45 ${ox + r.ms.x} ${y + r.h / 2})" fill="${r.ms.color || '#171717'}"/>`);
    for (const k of r.marks || []) o.push(`<text x="${ox + k.x}" y="${y + r.h - 3}" text-anchor="middle" font-size="9" fill="#C88A2D">${k.glyph}</text>`);
    if (r.label) o.push(`<text x="${ox + (r.labelX ?? 0)}" y="${y + (r.labelY != null ? r.labelY : r.h / 2 + 3)}" fill="${r.labelInside ? skin?.barInk || '#FFF' : skin?.ink || '#6B6B6B'}" font-size="9">${esc(r.label)}</text>`);
    y += r.h;
  }
  const shift = (d: string): string => d.replace(/([ML])([\d.-]+),([\d.-]+)/g, (_, c: string, a: string, b: string) => c + (+a + ox) + ',' + (+b + oy));
  for (const l of m.links || []) o.push(`<path d="${shift(l.d)}" fill="none" stroke="${l.stroke}" stroke-width="${l.width || 1.1}"${l.dash ? ' stroke-dasharray="3 3"' : ''} marker-end="url(#ar)"/>`);
  if (m.dd) o.push(`<line x1="${ox + m.dd.x}" y1="${hy}" x2="${ox + m.dd.x}" y2="${oy + rowsH}" stroke="#C2410C" stroke-width="1.5"/><text x="${ox + m.dd.x + 4}" y="${hy + 44}" fill="#C2410C" font-size="8.5">${esc(m.dd.label)}</text>`);
  if (m.deadline) o.push(`<line x1="${ox + m.deadline.x}" y1="${hy + 24}" x2="${ox + m.deadline.x}" y2="${oy + rowsH}" stroke="#B4451F" stroke-dasharray="4 3"/>`);
  for (const a of m.annotations || []) o.push(`<g><rect x="${ox + a.x}" y="${oy + a.y - 11}" width="${a.text.length * 6 + 8}" height="14" fill="#FBF1DF" stroke="#C88A2D"/><text x="${ox + a.x + 4}" y="${oy + a.y}" fill="#7A5314" font-size="9">${esc(a.text)}</text></g>`);
  let py = oy + rowsH;
  for (const p of m.panels || []) {
    o.push(`<rect x="${tableW}" y="${py}" width="${cw}" height="${p.h}" fill="${skin?.paper || '#FFFFFF'}" stroke="${skin?.edge || '#D4D4D4'}"/>`);
    const scaleX = p.scaleX ?? 1;
    const transform = `translate(${ox},${py}) scale(${scaleX},1)`;
    o.push(`<g data-print-diagram="${esc(p.title)}">`);
    if (p.band) o.push(`<path transform="${transform}" d="${esc(p.band.d)}" fill="${esc(p.band.color)}" fill-opacity="0.15" stroke="none"/>`);
    for (const b of p.bars || []) o.push(`<rect x="${ox + b.x * scaleX}" y="${py + b.y}" width="${b.w * scaleX}" height="${b.h}" fill="${esc(b.color)}"/>`);
    for (const q of p.paths || []) o.push(`<path transform="${transform}" d="${esc(q.d)}" fill="none" stroke="${esc(q.color)}" stroke-width="${q.width ?? 1.6}"${q.dash ? ` stroke-dasharray="${esc(q.dash)}"` : ''}/>`);
    o.push('</g>');
    py += p.h;
  }
  o.push('</g>');
  y = oy;
  for (const r of m.rows) {
    if (r.kind === 'group') o.push(`<rect x="0" y="${y}" width="${tableW}" height="${r.h}" fill="${skin?.band || '#F0F0F0'}"/>`);
    let tx = 0; (r.cells || []).forEach((t, i) => { const c = m.cols[i]; if (!c) return; const end = c.just === 'flex-end'; if (r.cellColors && r.cellColors[i]) o.push(`<rect x="${tx + 3}" y="${y + 2}" width="${Math.max(4, c.w - 6)}" height="${r.h - 4}" rx="3" fill="${esc(r.cellColors[i])}"/>`); o.push(`<text x="${end ? tx + c.w - 6 : tx + 6}" y="${y + r.h / 2 + 3}" text-anchor="${end ? 'end' : 'start'}" fill="${skin?.ink || (r.kind === 'group' ? '#171717' : '#404040')}"${r.kind === 'group' ? ' font-weight="700"' : ''}>${esc(t)}</text>`); tx += c.w; });
    if (rcols.length && r.rcells) { let rx = rx0; if (r.kind === 'group') o.push(`<rect x="${rx0}" y="${y}" width="${rightW}" height="${r.h}" fill="${skin?.band || '#F0F0F0'}"/>`); r.rcells.forEach((t, i) => { const c = rcols[i]; if (!c) return; const end = c.just === 'flex-end'; o.push(`<text x="${end ? rx + c.w - 6 : rx + 6}" y="${y + r.h / 2 + 3}" text-anchor="${end ? 'end' : 'start'}" fill="${skin?.ink || '#404040'}">${esc(t)}</text>`); rx += c.w; }); }
    o.push(`<line x1="0" y1="${y + r.h}" x2="${W}" y2="${y + r.h}" stroke="${skin?.grid || '#F0F0F0'}"/>`);
    y += r.h;
  }
  py = oy + rowsH;
  for (const p of m.panels || []) { o.push(`<rect x="0" y="${py}" width="${tableW}" height="${p.h}" fill="${skin?.minor || '#F7F7F7'}" stroke="${skin?.edge || '#D4D4D4'}"/><text x="8" y="${py + 14}" fill="${skin?.ink || '#6B6B6B'}" font-size="9">${esc(p.title)}</text>`); if (p.note) o.push(`<text x="8" y="${py + 30}" fill="${skin?.ink || '#6B6B6B'}">${esc(p.note)}</text>`); py += p.h; }
  o.push('</svg>');
  return o.join('\n');
}

/** Split the chart part into pages of the chosen paper width; the table repeats on each page. */
export function paginate(chartW: number, tableW: number, size: string | undefined): Array<{ from: number; to: number }> {
  const pw = size ? PAGE_W[size] : undefined; if (!pw) return [{ from: 0, to: chartW }];
  const room = Math.max(300, pw - tableW), pages: Array<{ from: number; to: number }> = [];
  for (let x = 0; x < chartW; x += room) pages.push({ from: x, to: Math.min(chartW, x + room) });
  return pages;
}
/** One SVG string per page (a single entry when no paper size is chosen). */
export function ganttSvgPages(m: GanttSvgModel, size?: string): string[] {
  const tableW = m.cols.reduce((a, c) => a + c.w, 0), pages = paginate(m.chartW, tableW, size);
  return pages.map((pg, i) => ganttSvg(m, { from: pg.from, to: pg.to, page: pages.length > 1 ? (i + 1) + '/' + pages.length : '' }));
}

// --- table export in the layout's columns ---
export const tableRows = (cols: GanttSvgCol[], rows: GanttSvgRow[]): string[][] => [cols.map(c => c.label), ...rows.filter(r => r.cells).map(r => r.cells!.slice(0, cols.length))];
export const toCsv = (cols: GanttSvgCol[], rows: GanttSvgRow[]): string => '\ufeff' + tableRows(cols, rows).map(r => r.map(csvCell).join(',')).join('\r\n');

/** The sheets behind "Export table (XLSX)" (SPG-32): the table with the colour of each coloured cell, then an Info sheet (title, calculation stamp). */
export const ganttXlsxSheets = (m: GanttSvgModel, stamp: string): Array<{ name: string; rows: string[][]; fills?: Record<string, string> }> => {
  const shown = m.rows.filter(r => r.cells);
  const fillEntries = shown.flatMap((r, ri) => (r.cellColors || []).map((c, ci) => (c ? ([(ri + 1) + ',' + ci, c] as const) : null)).filter((x): x is readonly [string, string] => x !== null));
  return [
    { name: 'Gantt', rows: tableRows(m.cols, m.rows), fills: Object.fromEntries(fillEntries) },
    { name: 'Info', rows: [[m.title], [stamp]] },
  ];
};

// --- notes: date-pinned text saved in the layout ---
export function addAnnotation(list: GanttAnnotation[], { text, date, row }: { text?: string; date?: string | null; row?: string | null }): GanttAnnotation[] {
  const t = String(text || '').trim(); if (!t) return list;
  return [...list, { id: 'N' + Date.now().toString(36) + list.length, text: t.slice(0, 200), date: date || null, row: row || null }];
}
export const removeAnnotation = (list: GanttAnnotation[], id: string): GanttAnnotation[] => list.filter(a => a.id !== id);
/** Place notes on the chart: x from the date (day index via dayOf), y from the row's top (rowTop: Map id → px). */
export function placeAnnotations(
  list: GanttAnnotation[],
  { dayOf, ppd, rowTop }: { dayOf: (iso: string) => number | null; ppd: number; rowTop: Map<string, number> },
): PlacedAnnotation[] {
  return list
    .map(a => { const d = a.date ? dayOf(a.date) : null; const y = a.row != null && rowTop.has(a.row) ? rowTop.get(a.row)! + 12 : 12; return d == null || isNaN(d) ? null : { id: a.id, x: +(d * ppd).toFixed(1), y, text: a.text }; })
    .filter((x): x is PlacedAnnotation => x !== null);
}
