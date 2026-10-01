// Report charts as inline SVG strings (US-MC02 / US-RP01 / Integration §4): vector, no CSS or script needed, so the
// same markup prints through the browser and renders through the server's headless Chromium with the vectors kept.
// Plain data in, string out. The geometry is the Risk · Results Distribution math (histogram bars, cumulative
// polyline, P markers) and the Risk tornado ranking (SSI for duration, |r| for cost), not a second calculation.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONT = "font-family=\"'IBM Plex Mono', ui-monospace, monospace\"";
const INK = '#14332C', MUTED = '#8A8264', GRID = '#EFE6D4', BAR = '#B7CFC0', LATE = '#EDB8A9', RED = '#D9482B';
const f1 = (n) => (+n).toFixed(1);
const svgOpen = (w, h, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(label)}" ${FONT} style="display:block;max-width:${w}px">`;

// Cumulative share per bin boundary, as the Distribution polyline: [[x, share 0–1]] from the histogram bins.
export function cumulativePoints(bins, iterations) {
  let cum = 0;
  return bins.map(b => { cum += b.n; return [b.to + 1, cum / iterations]; });
}

// Histogram + S-curve of one finish distribution.
// d = { bins: [{ from, to, n }] (engine days, exclusive finish), iterations, p: { 10, 50, 80, 90 } (engine day),
//       target?: { day, label } (contract or LD date), fmt(day) → label, title }
export function distributionSvg(d) {
  if (!d || !d.bins || !d.bins.length) return null;
  const W = 560, H = 214, x0 = 40, x1 = 546, base = 176, top = 24;
  const fmt = d.fmt || String, bins = d.bins, n = d.iterations || bins.reduce((s, b) => s + b.n, 0);
  const lo = bins[0].from, hi = bins[bins.length - 1].to + 1, span = Math.max(1, hi - lo);
  const X = (t) => x0 + ((Math.min(hi, Math.max(lo, t)) - lo) / span) * (x1 - x0);
  const maxN = Math.max(1, ...bins.map(b => b.n)), Y = (c) => base - (c / maxN) * (base - top);
  const bw = Math.max(1, (x1 - x0) / bins.length - 1.5);
  const late = d.target ? d.target.day + 1 : null;
  const pts = [`${x0},${base}`, ...cumulativePoints(bins, n).map(([t, s]) => `${f1(X(t))},${f1(base - s * (base - top))}`)].join(' ');
  const mark = (t, label, color, y, o = {}) => (t == null || t < lo || t > hi ? '' : `<g><line x1="${f1(X(t))}" y1="${y}" x2="${f1(X(t))}" y2="${base}" stroke="${color}" stroke-width="${o.w || 1}"${o.solid ? '' : ' stroke-dasharray="3 3"'}/><text x="${f1(X(t) + (o.left ? -3 : 3))}" y="${y + 6}" font-size="8.5" fill="${color}" text-anchor="${o.left ? 'end' : 'start'}"${o.bold ? ' font-weight="700"' : ''}>${esc(label)}</text></g>`);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(q => Math.round(lo + q * span));
  const p = d.p || {};
  return svgOpen(W, H, d.title || 'Finish distribution') + `<title>${esc(d.title || 'Finish distribution')}</title>`
    + `<line x1="${x0}" y1="${base}" x2="${x1}" y2="${base}" stroke="#C9BDA3"/><line x1="${x0}" y1="${(base + top) / 2}" x2="${x1}" y2="${(base + top) / 2}" stroke="${GRID}"/><line x1="${x0}" y1="${top}" x2="${x1}" y2="${top}" stroke="${GRID}"/>`
    + `<text x="${x0 - 4}" y="${base + 3}" font-size="8" fill="${MUTED}" text-anchor="end">0</text><text x="${x0 - 4}" y="${top + 3}" font-size="8" fill="${MUTED}" text-anchor="end">${maxN}</text>`
    + `<text x="${x1 + 4}" y="${base + 3}" font-size="8" fill="${MUTED}">0%</text><text x="${x1 + 4}" y="${top + 3}" font-size="8" fill="${MUTED}">100%</text>`
    + bins.map(b => `<rect x="${f1(X(b.from) + 0.75)}" y="${f1(Y(b.n))}" width="${f1(bw)}" height="${f1(base - Y(b.n))}" fill="${late != null && b.to + 1 > late ? LATE : BAR}"/>`).join('')
    + `<polyline points="${pts}" fill="none" stroke="${INK}" stroke-width="1.8" data-series="s-curve"/>`
    + (d.target ? mark(late, d.target.label, RED, 10, { left: true, solid: true, w: 1.6 }) : '')
    + mark(p[10], 'P10 ' + fmt(p[10]), MUTED, 22, { left: true })
    + mark(p[50], 'P50 ' + fmt(p[50]), INK, 34)
    + mark(p[80], 'P80 ' + fmt(p[80]), INK, 46, { bold: true })
    + mark(p[90], 'P90 ' + fmt(p[90]), INK, 58)
    + (p[80] != null ? `<circle cx="${f1(X(p[80]))}" cy="${f1(base - 0.8 * (base - top))}" r="3" fill="${RED}"/>` : '')
    + ticks.map(t => `<text x="${f1(X(t))}" y="${base + 14}" font-size="8" fill="${MUTED}" text-anchor="middle">${esc(fmt(t))}</text>`).join('')
    + `<text x="${x0}" y="${H - 6}" font-size="8" fill="${MUTED}">${n.toLocaleString('en-GB')} iterations · bars = iterations per bin, line = cumulative share</text>`
    + '</svg>';
}

// Cost histogram with its cumulative line. h = { lo, hi, w, counts } (jcl.costHistogram), marks: [{ v, label, color }].
export function costDistributionSvg(h, { p = {}, budget = null, title = 'Cost distribution', fmt = (v) => String(Math.round(v)) } = {}) {
  if (!h || !h.counts || !h.counts.length) return null;
  const W = 560, H = 170, x0 = 40, x1 = 546, base = 132, top = 18, total = h.counts.reduce((s, c) => s + c, 0) || 1;
  const span = h.hi - h.lo || 1, X = (c) => x0 + ((Math.min(h.hi, Math.max(h.lo, c)) - h.lo) / span) * (x1 - x0);
  const maxN = Math.max(1, ...h.counts), bw = Math.max(1, (x1 - x0) / h.counts.length - 1.5);
  let cum = 0;
  const pts = [`${x0},${base}`, ...h.counts.map((n, i) => { cum += n; return `${f1(X(h.lo + (i + 1) * h.w))},${f1(base - (cum / total) * (base - top))}`; })].join(' ');
  const mark = (v, label, color, y, left) => (v == null || v < h.lo || v > h.hi ? '' : `<g><line x1="${f1(X(v))}" y1="${y}" x2="${f1(X(v))}" y2="${base}" stroke="${color}" stroke-dasharray="3 3"/><text x="${f1(X(v) + (left ? -3 : 3))}" y="${y + 6}" font-size="8.5" fill="${color}" text-anchor="${left ? 'end' : 'start'}">${esc(label)}</text></g>`);
  return svgOpen(W, H, title) + `<title>${esc(title)}</title>`
    + `<line x1="${x0}" y1="${base}" x2="${x1}" y2="${base}" stroke="#C9BDA3"/>`
    + h.counts.map((n, i) => `<rect x="${f1(X(h.lo + i * h.w) + 0.75)}" y="${f1(base - (n / maxN) * (base - top))}" width="${f1(bw)}" height="${f1((n / maxN) * (base - top))}" fill="${p[80] != null && h.lo + (i + 0.5) * h.w > p[80] ? LATE : BAR}"/>`).join('')
    + `<polyline points="${pts}" fill="none" stroke="${INK}" stroke-width="1.6" data-series="cost-s-curve"/>`
    + mark(budget, 'budget ' + fmt(budget), INK, 8, true) + mark(p[50], 'P50 ' + fmt(p[50]), MUTED, 8) + mark(p[80], 'P80 ' + fmt(p[80]), RED, 20) + mark(p[90], 'P90 ' + fmt(p[90]), INK, 32)
    + `<text x="${x0}" y="${base + 14}" font-size="8" fill="${MUTED}">${esc(fmt(h.lo))}</text><text x="${x1}" y="${base + 14}" font-size="8" fill="${MUTED}" text-anchor="end">${esc(fmt(h.hi))}</text>`
    + `<text x="${x0}" y="${H - 6}" font-size="8" fill="${MUTED}">bars = iterations per cost bin, line = cumulative share</text>`
    + '</svg>';
}

// Tornado: horizontal bars, longest first. rows: [{ label, value, note? }]; unit text for the axis caption.
export function tornadoSvg(rows, { title = 'Tornado', unit = '', max = 8 } = {}) {
  const list = (rows || []).filter(r => r && isFinite(r.value)).slice(0, max);
  if (!list.length) return null;
  const W = 560, rowH = 20, H = 34 + list.length * rowH, lx = 190, x1 = 520, big = Math.max(1e-9, ...list.map(r => Math.abs(r.value)));
  return svgOpen(W, H, title) + `<title>${esc(title)}</title>`
    + `<text x="8" y="14" font-size="9" fill="${MUTED}">${esc(title)}${unit ? ' · ' + esc(unit) : ''}</text>`
    + list.map((r, i) => {
      const y = 26 + i * rowH, w = (Math.abs(r.value) / big) * (x1 - lx), neg = r.value < 0;
      return `<text x="${lx - 6}" y="${y + 11}" font-size="9" fill="${INK}" text-anchor="end">${esc(String(r.label).slice(0, 34))}</text>`
        + `<rect x="${lx}" y="${y}" width="${f1(Math.max(1, w))}" height="14" fill="${neg ? '#8FB3C9' : '#D9A38F'}" data-bar="${esc(r.label)}"/>`
        + `<text x="${f1(lx + Math.max(1, w) + 4)}" y="${y + 11}" font-size="8.5" fill="${MUTED}">${esc(r.note != null ? r.note : (+r.value).toFixed(2))}</text>`;
    }).join('')
    + `<line x1="${lx}" y1="22" x2="${lx}" y2="${H - 4}" stroke="#C9BDA3"/>`
    + '</svg>';
}
