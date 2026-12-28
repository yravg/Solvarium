import { scheduleSkin } from './skin.ts';
import type { PrintColumnDef, PrintContext, PrintContextRow } from './context.ts';

export interface PlotOptions {
  width: number;
  height: number;
  font?: number;
  mode?: 'both' | 'table' | 'chart' | string;
  columns?: string[];
  widths?: Record<string, number>;
  group?: string;
  breakGroup?: boolean;
  baseline?: boolean;
  progress?: boolean;
  links?: boolean;
  critical?: boolean;
  labels?: boolean;
  dataLine?: boolean;
  grid?: boolean;
  scale?: string;
  from?: string;
  to?: string;
  wide?: number;
  theme?: string;
  skin?: string;
}

export interface PlotPageResult {
  label: string;
  band: number;
  html: string;
}

interface PlotColumn extends PrintColumnDef {
  x: number;
  w: number;
  heading?: string[];
}

interface PlotBatch {
  cols: PlotColumn[];
  tw: number;
  chart: boolean;
}

type PlotBodyItem =
  | { group: string; heading: string[]; y: number; h: number; row?: undefined; cells?: undefined }
  | { group?: undefined; heading?: undefined; row: PrintContextRow; y: number; h: number; cells: string[][] };

interface PlotPoint {
  row: PrintContextRow;
  x1: number;
  x2: number;
  y: number;
  top: number;
  bottom: number;
}

const navy = 'var(--ink)', teal = 'var(--normal)', red = 'var(--critical)', rule = 'var(--grid)', grey = 'var(--link)';
const dayMs = 86400000;
const day = (v: unknown): number => v ? Math.floor(Date.parse(String(v).slice(0, 10)) / dayMs) : NaN;
const iso = (d: number): string => new Date(d * dayMs).toISOString().slice(0, 10);
const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
const n = (v: number): number => Math.round(v * 1000) / 1000;
const rect = (x: number, y: number, w: number, h: number, color: string, kind = ''): string => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${color}"${kind === 'critical' || kind === 'activity' ? ' style="rx:var(--radius);ry:var(--radius)"' : ''}${kind ? ` data-kind="${kind}"` : ''}/>`;
const path = (d: string, color = rule, width = .18, extra = ''): string => `<path d="${d}" stroke="${color}" stroke-width="${width}" fill="none" ${extra}/>`;
const line = (x: number, y: number, x2: number, y2: number, color?: string, width?: number, extra?: string): string => path(`M${n(x)} ${n(y)}L${n(x2)} ${n(y2)}`, color, width, extra);
const diamond = (x: number, y: number, r: number, fill: string): string => `<polygon data-kind="milestone" points="${n(x - r)},${n(y)} ${n(x)},${n(y - r)} ${n(x + r)},${n(y)} ${n(x)},${n(y + r)}" fill="${fill}"/>`;
const advance = (ch: string): number => /[ .,:;!ilI'|]/.test(ch) ? .29 : /[MW@%mw]/.test(ch) ? .89 : /[A-Z]/.test(ch) ? .71 : /[^\x00-\xff]/.test(ch) ? 1 : .56;
const measure = (s: unknown, f: number): number => Array.from(String(s)).reduce((sum, ch) => sum + advance(ch), 0) * f;
function text(s: string, x: number, y: number, f: number, max: number, fill = navy, bold = false, anchor = 'start'): string {
  if (!s || max <= 0) return '';
  const w = Math.min(max, measure(s, f) * (bold ? 1.05 : 1));
  return `<text x="${n(x)}" y="${n(y + .34 * f)}" text-anchor="${anchor}" fill="${fill}" style="font:${bold ? 700 : 400} ${n(f)}px Arial,sans-serif;letter-spacing:normal" textLength="${n(w)}" lengthAdjust="spacingAndGlyphs">${esc(s)}</text>`;
}
function wrap(value: unknown, width: number, font: number): string[] {
  const lines: string[] = [];
  let current = '', size = 0;
  for (const word of String(value ?? '').trim().split(/\s+/)) {
    if (current && size + measure(' ' + word, font) > width) {
      lines.push(current); current = ''; size = 0;
    }
    for (const ch of (current ? ' ' : '') + word) {
      const delta = advance(ch) * font;
      if (current && size + delta > width) { lines.push(current); current = ''; size = 0; }
      current += ch; size += delta;
    }
  }
  return [...lines, current];
}
function tables(ctx: PrintContext, o: PlotOptions, f: number): PlotBatch[] {
  const width = o.width;
  if (o.mode === 'chart') {
    const tw = Math.min(width * .18, 7 * f);
    return [{ cols: [{ key: 'id', label: 'ID', width: tw, group: 'Activity', x: 0, w: tw }], tw, chart: true }];
  }
  const dict = new Map(ctx.columns.map(c => [c.key, c]));
  const selected = [...new Set(o.columns?.length ? o.columns : ['id', 'name'])];
  const cols: PrintColumnDef[] = selected.map(k => dict.get(k)).filter((c): c is PrintColumnDef => Boolean(c)).map(c => {
    if (o.widths?.[c.key]) return c;
    if (c.key === 'wbs' && o.group === 'wbs') return { ...c, width: 19 };
    return c;
  });
  if (!cols.length) cols.push(...ctx.columns.slice(0, 2));
  const batches: PlotBatch[] = [];
  let rest = cols;
  do {
    const chart = !batches.length && o.mode !== 'table';
    const limit = chart ? width * .62 : width;
    const id = cols.find(c => c.key === 'id');
    const part: PlotColumn[] = [];
    let tw = 0;
    if (batches.length && id && !rest.includes(id) && width > 45) {
      tw = Math.min(width * .24, Math.max(f * 5, id.width));
      part.push({ ...id, w: tw, x: 0 });
    }
    const repeated = part.length;
    while (rest.length) {
      const c = rest[0], w = Math.min(limit, Math.max(f * 4, c.width || 22));
      if (tw + w > limit && part.length > repeated) break;
      part.push({ ...c, x: tw, w: Math.min(w, limit - tw) });
      tw += part[part.length - 1].w;
      rest = rest.slice(1);
    }
    const name = part.find(c => c.key === 'name');
    if (chart && name && !o.widths?.name) {
      const extra = Math.min(limit - tw, Math.max(0, 105 - name.w));
      for (const c of part) if (c.x > name.x) c.x += extra;
      name.w += extra; tw += extra;
    }
    if (tw && !chart) {
      const ratio = width / tw;
      for (const c of part) { c.x *= ratio; c.w *= ratio; }
      if (!part.some(c => o.widths?.[c.key])) {
        const demand = part.map(c => {
          const lengths = ctx.rows.slice(0, 200).map(r => measure(r.values?.[c.key] ?? (r as unknown as Record<string, unknown>)[c.key] ?? '', f)).sort((a, b) => a - b);
          const typical = lengths[Math.floor(lengths.length * .85)] || 0;
          const heading = Math.max(...c.label.split(/\s+/).map(word => measure(word, f * 1.05))) + 2.2;
          return Math.max(c.w * .72, Math.min(c.w * 2, Math.max(heading, typical + 2.6)));
        });
        const spare = part.reduce((a, c, i) => a + Math.max(0, c.w - demand[i]), 0);
        const need = part.reduce((a, c, i) => a + Math.max(0, demand[i] - c.w), 0);
        let x = 0;
        part.forEach((c, i) => {
          const delta = demand[i] - c.w;
          c.w += delta * Math.min(spare, need) / ((delta > 0 ? need : spare) || 1);
          c.x = x; x += c.w;
        });
      }
      tw = width;
    }
    batches.push({ cols: part, tw, chart });
  } while (rest.length);
  return batches;
}
function groups(rows: PrintContextRow[], key: string | undefined): Array<[string, PrintContextRow[]]> {
  if (!key || key === 'none') return [['', rows]];
  const map = new Map<string, PrintContextRow[]>();
  for (const r of rows) {
    const title = String(r.values?.[key] || r.activity?.[key] || (key === 'calendar' && r.activity?.calendarId) || 'Unassigned');
    if (!map.has(title)) map.set(title, []);
    map.get(title)!.push(r);
  }
  return [...map];
}
function paginate(grouped: Array<[string, PrintContextRow[]]>, cols: PlotColumn[], o: PlotOptions, top: number, bottom: number, f: number): PlotBodyItem[][] {
  const pages: PlotBodyItem[][] = [], leading = f * 1.16, pad = 1.15, minH = Math.max(o.baseline ? 5.2 : 4.8, leading + pad);
  let body: PlotBodyItem[] = [], y = top;
  function flush(): void { if (body.length) pages.push(body); body = []; y = top; }
  for (const [index, [group, rows]] of grouped.entries()) {
    const ref = o.group === 'wbs' && group ? 'W' + String(index + 1).padStart(2, '0') : '';
    const heading = group ? wrap((ref ? ref + '  ·  ' : '') + group + ' (' + rows.length + ')', o.width - 5, f * 1.05) : [];
    const band = group ? Math.max(minH, heading.length * leading + pad) : 0;
    if (band + minH > bottom - top) throw Error('Group heading is too tall. Increase paper size or turn off grouping.');
    if (o.breakGroup && group) flush();
    let needBand = !!group;
    for (const row of rows) {
      const cells = cols.map(c => {
        const value = row.values?.[c.key] ?? (row as unknown as Record<string, unknown>)[c.key] ?? '';
        const redundant = ref && value === group && (c.key === 'wbs' || /\bwbs\b/i.test(c.label)) && measure(value, f) > c.w - 2.2;
        return wrap(redundant ? ref : value, c.w - 2.2, f);
      });
      const count = Math.max(1, ...cells.map(a => a.length));
      const capacity = Math.max(1, Math.floor((bottom - top - band - pad) / leading));
      for (let offset = 0; offset < count; offset += capacity) {
        const h = Math.max(minH, Math.min(capacity, count - offset) * leading + pad);
        if (y + h + (needBand ? band : 0) > bottom) { flush(); needBand = !!group; }
        if (needBand) {
          body.push({ group, heading, y, h: band }); y += band; needBand = false;
        }
        body.push({ row, y, h, cells: cells.map((a, i) => offset && cols[i].key === 'id' && a.length <= capacity ? a : a.slice(offset, offset + capacity)) });
        y += h;
      }
    }
  }
  flush();
  return pages.length ? pages : [[]];
}
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
function ranges(ctx: PrintContext, o: PlotOptions): Array<[number, number]> {
  let min = Infinity, max = -Infinity;
  for (const row of ctx.rows) {
    for (const date of [row.start, row.finish, ...(o.baseline ? [row.baseStart, row.baseFinish] : [])]) {
      const d = day(date);
      if (Number.isFinite(d)) { min = Math.min(d, min); max = Math.max(d, max); }
    }
  }
  const start = day(o.from), finish = day(o.to);
  const first = Number.isFinite(start) ? start : Number.isFinite(min) ? min : day(ctx.startISO) || 0;
  const last = Math.max(first, Number.isFinite(finish) ? finish : Number.isFinite(max) ? max : first + 29);
  const length = last + 1 - first, count = Math.min(length, 12, Math.max(1, Math.floor(o.wide || 1)));
  return Array.from({ length: count }, (_, i): [number, number] => [first + Math.floor(i * length / count), first + Math.floor((i + 1) * length / count)]);
}
function ticks(a: number, b: number, unit: string, stride: number): Array<{ left: number; right: number; label: string; year: number }> {
  const date = new Date(a * dayMs), month = date.getUTCMonth(), year = date.getUTCFullYear();
  const days = unit === 'day' ? 1 : unit === 'week' ? 7 : 0;
  const period = unit === 'year' ? 12 : unit === 'quarter' ? 3 : 1;
  let i = Math.floor(month / period) * period;
  let d = days ? a - (days === 7 ? (date.getUTCDay() + 6) % 7 : 0) : Date.UTC(year, i, 1) / dayMs;
  const cells: Array<{ left: number; right: number; label: string; year: number }> = [];
  while (d < b) {
    const t = new Date(Math.max(a, d) * dayMs), m = t.getUTCMonth(), y = t.getUTCFullYear();
    const label = unit === 'year' ? String(y) : unit === 'quarter' ? `Q${Math.floor(m / 3) + 1}` : unit === 'month' ? months[m] : `${t.getUTCDate()}${days === 7 ? ' ' + months[m] : ''}`;
    const next = days ? d + days * stride : Date.UTC(year, i += period * stride, 1) / dayMs;
    cells.push({ left: Math.max(a, d), right: Math.min(next, b), label, year: y });
    d = next;
  }
  return cells;
}
function axis(o: PlotOptions, a: number, b: number, x: (d: number) => number, left: number, top: number, bottom: number, f: number): string {
  const w = o.width - left, px = w / (b - a);
  const unit = o.scale && o.scale !== 'auto' ? o.scale : px >= 1.8 * f ? 'day' : px * 7 >= 3.7 * f ? 'week' : px * 30 >= 2.5 * f ? 'month' : 'quarter';
  const tiers = [['day', 'week'].includes(unit) ? 'month' : 'year', unit];
  const spans: Record<string, number> = { day: 1, week: 7, month: 30, quarter: 91, year: 365 };
  let out = rect(left, 0, w, top, 'var(--header)', 'axis-header') + rect(left, top / 2, w, top / 2, 'var(--minor)');
  tiers.forEach((kind, i) => {
    const span = spans[kind] || 30;
    const min = f * (kind === 'week' ? 3.7 : kind === 'day' ? 1.7 : i ? 2.5 : 5);
    const stride = Math.max(1, Math.ceil(min / (px * span)));
    const cells = ticks(a, b, kind, stride);
    for (const c of cells) {
      const l = x(c.left), r = x(c.right), cy = (i + .5) * top / 2;
      const label = !i && kind === 'month' ? `${c.label} ${c.year}` : c.label;
      if (r - l >= min * .62) out += text(label, (l + r) / 2, cy, f * .9, r - l - .6, i ? navy : 'var(--headInk)', true, 'middle');
      if (l > left) {
        out += line(l, i * top / 2, l, (i + 1) * top / 2, 'var(--edge)');
        if (i && o.grid) out += line(l, top, l, bottom, rule);
      }
    }
  });
  return out;
}
function legend(o: PlotOptions, f: number): { height: number; html: string } {
  const entries: Array<[string, string]> = [['Activity', teal], ...(o.critical ? [['Critical', red] as [string, string]] : []), ['Milestone', navy], ...(o.progress ? [['Progress', 'var(--actual)'] as [string, string]] : []), ...(o.baseline ? [['Baseline', 'var(--baseline)'] as [string, string]] : []), ...(o.links ? [['Logic', grey] as [string, string]] : []), ...(o.dataLine ? [['Data date', 'var(--accent)'] as [string, string]] : [])];
  let x = 1, y = 0, html = '';
  const h = f * 1.65;
  for (const [key, fill] of entries) {
    const w = measure(key, f) + 10;
    if (x > 1 && x + w > o.width) { x = 1; y += h; }
    const cy = y + h / 2;
    html += key === 'Milestone' ? diamond(x + 2.5, cy, 1.45, fill) : key === 'Data date' || key === 'Logic' ? line(x, cy, x + 5, cy, fill, .4, key === 'Data date' ? 'stroke-dasharray="1 .65"' : '') : rect(x, cy - (key === 'Activity' || key === 'Critical' ? 1 : .45), 5, key === 'Activity' || key === 'Critical' ? 2 : .9, fill);
    html += text(key, x + 6, cy, f, w - 9); x += w;
  }
  return { height: y + h, html: `<g transform="translate(0 ${n(o.height - y - h)})">${html}</g>` };
}
function logic(points: PlotPoint[], left: number, right: number): string {
  let out = '';
  const byId = new Map(points.map(p => [String(p.row.id), p]));
  const bound = (x: number): number => Math.min(right - .35, Math.max(left + .35, x));
  for (const p of points) {
    for (const pred of p.row.activity?.preds || []) {
      const q = byId.get(String(pred.id));
      if (!q || q === p) continue;
      const type = pred.type || 'FS', from = type[0] === 'S' ? -1 : 1, to = type[1] === 'F' ? 1 : -1;
      const sx = from < 0 ? q.x1 : q.x2, tx = to < 0 ? p.x1 : p.x2;
      const exit = bound(sx + from * 2), entry = bound(tx + to * 2), y = q.y < p.y ? p.top + .2 : p.bottom - .2;
      out += path(`M${n(sx)} ${n(q.y)}H${n(exit)}V${n(y)}H${n(entry)}V${n(p.y)}H${n(tx)}`, grey, .27, 'data-kind="link"');
      const base = bound(tx + to * 1.3);
      out += `<polygon fill="${grey}" points="${n(tx)},${n(p.y)} ${n(base)},${n(p.y - .7)} ${n(base)},${n(p.y + .7)}"/>`;
    }
  }
  return out;
}
function gantt(ctx: PrintContext, o: PlotOptions, body: PlotBodyItem[], left: number, top: number, bottom: number, [a, b]: [number, number], f: number): string {
  const right = o.width, x = (d: number): number => left + (d - a) * (right - left) / (b - a);
  const points: PlotPoint[] = [];
  let out = axis(o, a, b, x, left, top, bottom, f), bars = '';
  const clip = (d: number): number => x(Math.max(a, Math.min(b, d)));
  for (const item of body) {
    if (!item.row) continue;
    const { row, y, h } = item;
    const cy = y + h / 2 - (o.baseline ? .55 : 0);
    if (o.baseline) {
      const bs = day(row.baseStart), be = day(row.baseFinish) + 1;
      if (be > a && bs < b && be > bs) bars += rect(clip(bs), cy + 1.7, clip(be) - clip(bs), .7, 'var(--baseline)', 'baseline');
    }
    const s = day(row.start || row.finish), e = row.milestone ? s + 1 : day(row.finish || row.start) + 1;
    if (!(s < b && e > a && e > s)) continue;
    const fill = row.critical && o.critical ? red : teal;
    let x1 = clip(s), x2 = clip(e);
    if (row.milestone) {
      const mid = Math.max(left + 1.6, Math.min(right - 1.6, x(s + .5)));
      bars += diamond(mid, cy, 1.6, fill);
      x1 = mid - 1.6; x2 = mid + 1.6;
    } else {
      bars += rect(x1, cy - 1.18, x2 - x1, 2.36, fill, row.critical && o.critical ? 'critical' : 'activity');
      const pct = Math.max(0, Math.min(100, parseFloat(String(row.values?.pct ?? row.activity?.pct ?? '')) || 0));
      const done = clip(s + (e - s) * pct / 100);
      if (o.progress && done > x1) bars += rect(x1, cy - .5, done - x1, 1, 'var(--actual)', 'progress');
    }
    points.push({ row, x1, x2, y: cy, top: y, bottom: y + h });
    if (o.labels) {
      const label = o.mode === 'chart' ? row.name || String(row.id) : String(row.id);
      const gap = o.links ? 3 : 1;
      const after = right - x2 - gap - 1, before = x1 - left - gap - 1, space = Math.max(after, before);
      const size = f * .86;
      if (space > size * 2) {
        const lines = wrap(label, space, size), value = lines.length > 1 ? lines[0] + '…' : label;
        bars += text(value, after >= before ? x2 + gap : x1 - gap, cy, size, space, navy, false, after >= before ? 'start' : 'end');
      } else if (!row.milestone) {
        bars += text(String(row.id), (x1 + x2) / 2, cy, 1.95, x2 - x1 - 1, 'var(--barInk)', true, 'middle');
      }
    }
  }
  if (o.links) out += logic(points, left, right);
  const dd = day(ctx.dataDate);
  if (o.dataLine && dd >= a && dd < b) bars += line(x(dd), top, x(dd), bottom, 'var(--accent)', .48, 'data-kind="data-date" stroke-dasharray="1.5 .8"');
  return out + bars;
}
function sheet(ctx: PrintContext, o: PlotOptions, batch: PlotBatch, body: PlotBodyItem[], span: [number, number] | null, top: number, bottom: number, f: number, key: { height: number; html?: string }): string {
  const { cols, tw, chart } = batch, w = o.width, h = o.height;
  const style = scheduleSkin(o.theme, o.skin);
  const vars = Object.entries(style).filter(([k]) => k !== 'id' && k !== 'skin').map(([k, v]) => '--' + k + ':' + v + (k === 'radius' ? 'px' : '')).join(';');
  let html = rect(0, 0, w, h, 'var(--paper)', 'paper') + rect(0, 0, tw, top, 'var(--header)', 'table-header');
  if (style.skin === 'modern') body.forEach(({ row, y, h: rh }, i) => { if (row && i % 2) html += rect(0, y, w, rh, 'var(--stripe)', 'stripe'); });
  for (const c of cols) {
    const ch = c.heading || [];
    ch.forEach((s, i) => { html += text(s, c.x + 1, top / 2 + (i - (ch.length - 1) / 2) * f * 1.16, f, c.w - 2, 'var(--headInk)', true); });
    if (c.x) html += line(c.x, 0, c.x, top, 'var(--edge)');
  }
  if (chart && span) html += gantt(ctx, o, body, tw, top, bottom, span, f);
  if (!body.length) html += text('No activities', 2, top + 4, f, w - 4, grey);
  for (const item of body) {
    if (item.group !== undefined) {
      const { heading, y, h: rh } = item;
      html += rect(0, y, w, rh, 'var(--band)', 'group') + rect(0, y, 1, rh, teal);
      heading.forEach((s, j) => { html += text(s, 2, y + rh / 2 + (j - (heading.length - 1) / 2) * f * 1.16, f, w - 4, navy, true); });
      continue;
    }
    const { y, h: rh, row, cells } = item;
    html += `<g data-activity="${esc(row.id)}">`;
    cols.forEach((c, i) => {
      if (o.grid && c.x) html += line(c.x, y, c.x, y + rh);
      const align = /^(tf|ff|dur|pct|cost|remaining|float)$/i.test(c.key);
      const color = o.critical && row.critical && c.key === 'id' ? red : navy;
      cells[i].forEach((s, j) => { html += text(s, c.x + (align ? c.w - 1 : 1), y + rh / 2 + (j - (cells[i].length - 1) / 2) * f * 1.16, f, c.w - 2, color, c.key === 'id', align ? 'end' : 'start'); });
    });
    if (o.grid) html += line(0, y + rh, w, y + rh);
    html += '</g>';
  }
  if (chart && tw) html += line(tw, 0, tw, bottom, 'var(--edge)', .3);
  if (chart) html += line(0, bottom, w, bottom) + (key.html || '');
  html += path(`M.1 .1H${n(w - .1)}V${n(h - .1)}H.1Z`, 'var(--edge)', .2);
  return `<svg xmlns="http://www.w3.org/2000/svg" class="print-lab-plot" data-theme="${style.id}" data-skin="${style.skin}" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" style="${vars};display:block;box-sizing:border-box;width:${w}mm;height:${h}mm;overflow:hidden;font-family:Arial,sans-serif;print-color-adjust:exact">${html}</svg>`;
}
export function plotPages(ctx: PrintContext, o: PlotOptions): PlotPageResult[] {
  const f = Math.min(12, Math.max(7, o.font || 9)) * 25.4 / 72;
  const grouped = groups(ctx.rows, o.group), spans = ranges(ctx, o), pages: PlotPageResult[] = [];
  const batches = tables(ctx, o, f);
  batches.forEach((batch, k) => {
    const key = batch.chart ? legend(o, f * .85) : { height: 0 };
    const bottom = o.height - key.height;
    for (const c of batch.cols) {
      const limit = Math.max(2, Math.floor(bottom * .27 / (1.16 * f)));
      c.heading = wrap(c.label, c.w - 2, f * 1.05);
      if (c.heading.length > limit) c.heading.push(c.heading.splice(limit - 1).join(' '));
    }
    const top = Math.max(batch.chart ? 3.3 * f : 0, Math.max(1, ...batch.cols.map(c => (c.heading || []).length)) * f * 1.16 + 2);
    const bodies = paginate(grouped, batch.cols, o, top, bottom, f);
    const title = batch.chart ? o.mode === 'chart' ? 'Gantt' : 'Activities & Gantt' : 'Activity table';
    bodies.forEach((body, i) => {
      (batch.chart ? spans : [null]).forEach((span, j) => {
        const label = [title, batches.length > 1 && `Columns ${k + 1}/${batches.length}`, bodies.length > 1 && `Sheet ${i + 1}/${bodies.length}`, span && `${iso(span[0])} to ${iso(span[1] - 1)}`, span && spans.length > 1 && `Time ${j + 1}/${spans.length}`].filter(Boolean).join(' · ');
        pages.push({ label, band: i + 1, html: sheet(ctx, o, batch, body, span, top, bottom, f, key) });
      });
    });
  });
  return pages;
}
