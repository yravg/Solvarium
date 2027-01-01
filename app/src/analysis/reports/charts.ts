// Report charts as inline SVG strings (US-MC02 / US-RP01 / Integration §4): vector, no CSS or script needed, so the
// same markup prints through the browser and renders through the server's headless Chromium with the vectors kept.
// Plain data in, string out. The geometry is the Risk · Results Distribution math (histogram bars, cumulative
// polyline, P markers) and the Risk tornado ranking (SSI for duration, |r| for cost), not a second calculation.
import { escapeHtml as esc } from '../../util/html.ts';

export interface DistributionBin {
  from: number;
  to: number;
  n: number;
}

export interface DistributionPercentiles {
  10?: number | null;
  50?: number | null;
  80?: number | null;
  90?: number | null;
  [pct: number]: number | null | undefined;
}

export interface DistributionSvgInput {
  bins: DistributionBin[];
  iterations?: number;
  p?: DistributionPercentiles;
  target?: { day: number; label: string } | null;
  fmt?: (day: number) => string;
  title?: string;
}

export interface CostHistogramInput {
  lo: number;
  hi: number;
  w: number;
  counts: number[];
}

export interface CostDistributionSvgOptions {
  p?: DistributionPercentiles;
  budget?: number | null;
  title?: string;
  fmt?: (v: number) => string;
}

export interface TornadoRow {
  label: string;
  value: number;
  note?: string | number | null;
}

export interface TornadoSvgOptions {
  title?: string;
  unit?: string;
  max?: number;
}

const FONT = "font-family=\"'IBM Plex Mono', ui-monospace, monospace\"";
const INK = '#172e32', MUTED = '#4f6567', GRID = '#d9e6e1', BAR = '#70a99d', LATE = '#e7a48e', RED = '#a43c25';
const f1 = (n: number): string => (+n).toFixed(1);
const markerLabel = (x: number, w: number, label: string, left = false) => {
  const width = label.length * 5.25;
  const end = x + 5 + width > w || (left && x - 5 - width >= 0);
  return { x: f1(x + (end ? -4 : 4)), anchor: end ? 'end' : 'start' };
};
const svgOpen = (w: number, h: number, label: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(label)}" ${FONT} style="display:block;max-width:${w}px">`;

export function cumulativePoints(bins: DistributionBin[], iterations: number): Array<[number, number]> {
  let cum = 0;
  return bins.map((b) => { cum += b.n; return [b.to + 1, cum / iterations]; });
}

export function distributionSvg(d: DistributionSvgInput | null | undefined): string | null {
  if (!d || !d.bins || !d.bins.length) return null;
  const W = 560, H = 214, x0 = 40, x1 = 523, base = 176, top = 24;
  const fmt = d.fmt || String, bins = d.bins, n = d.iterations || bins.reduce((s, b) => s + b.n, 0);
  const lo = bins[0].from, hi = bins[bins.length - 1].to + 1, span = Math.max(1, hi - lo);
  const X = (t: number): number => x0 + ((Math.min(hi, Math.max(lo, t)) - lo) / span) * (x1 - x0);
  const maxN = Math.max(1, ...bins.map((b) => b.n)), Y = (c: number): number => base - (c / maxN) * (base - top);
  const bw = Math.max(1, (x1 - x0) / bins.length - 1.5);
  const late = d.target ? d.target.day + 1 : null;
  const pts = [`${x0},${base}`, ...cumulativePoints(bins, n).map(([t, s]) => `${f1(X(t))},${f1(base - s * (base - top))}`)].join(' ');
  const mark = (t: number | null | undefined, label: string, color: string, y: number, o: { w?: number; solid?: boolean; left?: boolean; bold?: boolean } = {}): string => {
    if (t == null || t < lo || t > hi) return '';
    const x = X(t), pos = markerLabel(x, W, label, o.left);
    return `<g><line x1="${f1(x)}" y1="${y}" x2="${f1(x)}" y2="${base}" stroke="${color}" stroke-width="${o.w || 1}"${o.solid ? '' : ' stroke-dasharray="3 3"'}/><text x="${pos.x}" y="${y + 6}" font-size="8.5" fill="${color}" text-anchor="${pos.anchor}"${o.bold ? ' font-weight="700"' : ''}>${esc(label)}</text></g>`;
  };
  const ticks = [...new Set([0, 0.25, 0.5, 0.75, 1].map(q => Math.round(lo + q * span)))];
  const p = d.p || {};
  return svgOpen(W, H, d.title || 'Finish distribution') + `<title>${esc(d.title || 'Finish distribution')}</title>`
    + `<line x1="${x0}" y1="${base}" x2="${x1}" y2="${base}" stroke="#C4C4C4"/><line x1="${x0}" y1="${(base + top) / 2}" x2="${x1}" y2="${(base + top) / 2}" stroke="${GRID}"/><line x1="${x0}" y1="${top}" x2="${x1}" y2="${top}" stroke="${GRID}"/>`
    + `<text x="${x0 - 4}" y="${base + 3}" font-size="8" fill="${MUTED}" text-anchor="end">0</text><text x="${x0 - 4}" y="${top + 3}" font-size="8" fill="${MUTED}" text-anchor="end">${maxN}</text>`
    + `<text x="${x1 + 4}" y="${base + 3}" font-size="8" fill="${MUTED}">0%</text><text x="${x1 + 4}" y="${top + 3}" font-size="8" fill="${MUTED}">100%</text>`
    + bins.map((b) => `<rect x="${f1(X(b.from) + 0.75)}" y="${f1(Y(b.n))}" width="${f1(bw)}" height="${f1(base - Y(b.n))}" fill="${late != null && b.to + 1 > late ? LATE : BAR}"/>`).join('')
    + `<polyline points="${pts}" fill="none" stroke="${INK}" stroke-width="1.8" data-series="s-curve"/>`
    + (d.target ? mark(late, d.target.label, RED, 10, { left: true, solid: true, w: 1.6 }) : '')
    + mark(p[10], 'P10 ' + (p[10] != null ? fmt(p[10]) : ''), MUTED, 22, { left: true })
    + mark(p[50], 'P50 ' + (p[50] != null ? fmt(p[50]) : ''), INK, 34)
    + mark(p[80], 'P80 ' + (p[80] != null ? fmt(p[80]) : ''), INK, 46, { bold: true })
    + mark(p[90], 'P90 ' + (p[90] != null ? fmt(p[90]) : ''), INK, 58)
    + (p[80] != null ? `<circle cx="${f1(X(p[80]))}" cy="${f1(base - 0.8 * (base - top))}" r="3" fill="${RED}"/>` : '')
    + ticks.map((t) => `<text x="${f1(X(t))}" y="${base + 14}" font-size="8" fill="${MUTED}" text-anchor="middle">${esc(fmt(t))}</text>`).join('')
    + `<text x="${x0}" y="${H - 6}" font-size="8" fill="${MUTED}">${n.toLocaleString('en-GB')} iterations · bars = iterations per bin, line = cumulative share</text>`
    + '</svg>';
}

export function costDistributionSvg(
  h: CostHistogramInput | null | undefined,
  { p = {}, budget = null, title = 'Cost distribution', fmt = (v: number) => String(Math.round(v)) }: CostDistributionSvgOptions = {},
): string | null {
  if (!h || !h.counts || !h.counts.length) return null;
  const W = 560, H = 170, x0 = 40, x1 = 523, base = 132, top = 18, total = h.counts.reduce((s, c) => s + c, 0) || 1;
  const span = h.hi - h.lo || 1, X = (c: number): number => x0 + ((Math.min(h.hi, Math.max(h.lo, c)) - h.lo) / span) * (x1 - x0);
  const maxN = Math.max(1, ...h.counts), bw = Math.max(1, (x1 - x0) / h.counts.length - 1.5);
  let cum = 0;
  const pts = [`${x0},${base}`, ...h.counts.map((n, i) => { cum += n; return `${f1(X(h.lo + (i + 1) * h.w))},${f1(base - (cum / total) * (base - top))}`; })].join(' ');
  const mark = (v: number | null | undefined, label: string, color: string, y: number, left?: boolean): string => {
    if (v == null || v < h.lo || v > h.hi) return '';
    const x = X(v), pos = markerLabel(x, W, label, left);
    return `<g><line x1="${f1(x)}" y1="${y}" x2="${f1(x)}" y2="${base}" stroke="${color}" stroke-dasharray="3 3"/><text x="${pos.x}" y="${y + 6}" font-size="8.5" fill="${color}" text-anchor="${pos.anchor}">${esc(label)}</text></g>`;
  };
  return svgOpen(W, H, title) + `<title>${esc(title)}</title>`
    + `<line x1="${x0}" y1="${base}" x2="${x1}" y2="${base}" stroke="#C4C4C4"/>`
    + h.counts.map((n, i) => `<rect x="${f1(X(h.lo + i * h.w) + 0.75)}" y="${f1(base - (n / maxN) * (base - top))}" width="${f1(bw)}" height="${f1((n / maxN) * (base - top))}" fill="${p[80] != null && h.lo + (i + 0.5) * h.w > p[80] ? LATE : BAR}"/>`).join('')
    + `<polyline points="${pts}" fill="none" stroke="${INK}" stroke-width="1.6" data-series="cost-s-curve"/>`
    + mark(budget, 'budget ' + (budget != null ? fmt(budget) : ''), INK, 8, true)
    + mark(p[50], 'P50 ' + (p[50] != null ? fmt(p[50]) : ''), MUTED, 20)
    + mark(p[80], 'P80 ' + (p[80] != null ? fmt(p[80]) : ''), RED, 32)
    + mark(p[90], 'P90 ' + (p[90] != null ? fmt(p[90]) : ''), INK, 44)
    + `<text x="${x0}" y="${base + 14}" font-size="8" fill="${MUTED}">${esc(fmt(h.lo))}</text><text x="${x1}" y="${base + 14}" font-size="8" fill="${MUTED}" text-anchor="end">${esc(fmt(h.hi))}</text>`
    + `<text x="${x0}" y="${H - 6}" font-size="8" fill="${MUTED}">bars = iterations per cost bin, line = cumulative share</text>`
    + '</svg>';
}

export function tornadoSvg(rows: Array<TornadoRow | null | undefined> | null | undefined, { title = 'Tornado', unit = '', max = 8 }: TornadoSvgOptions = {}): string | null {
  const list = (rows || []).filter((r): r is TornadoRow => Boolean(r && isFinite(r.value))).slice(0, max);
  if (!list.length) return null;
  const W = 560, rowH = 20, H = 34 + list.length * rowH, lx = 190, x1 = 421, big = Math.max(1e-9, ...list.map((r) => Math.abs(r.value)));
  return svgOpen(W, H, title) + `<title>${esc(title)}</title>`
    + `<text x="8" y="14" font-size="9" fill="${MUTED}">${esc(title)}${unit ? ' · ' + esc(unit) : ''}</text>`
    + list.map((r, i) => {
      const y = 26 + i * rowH, w = (Math.abs(r.value) / big) * (x1 - lx), neg = r.value < 0;
      return `<text x="${lx - 6}" y="${y + 11}" font-size="9" fill="${INK}" text-anchor="end">${esc(String(r.label).slice(0, 34))}</text>`
        + `<rect x="${lx}" y="${y}" width="${f1(Math.max(1, w))}" height="14" fill="${neg ? '#8FB3C9' : '#D9A38F'}" data-bar="${esc(r.label)}"/>`
        + `<text x="${x1 + 12}" y="${y + 11}" font-size="8.5" fill="${MUTED}">${esc(r.note != null ? String(r.note) : (+r.value).toFixed(2))}</text>`;
    }).join('')
    + `<line x1="${lx}" y1="22" x2="${lx}" y2="${H - 4}" stroke="#C4C4C4"/>`
    + '</svg>';
}
