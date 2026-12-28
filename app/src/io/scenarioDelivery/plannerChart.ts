import { design, templateFor } from '../../../public/assets/reviewThemes.js';

export interface ScheduleInterval {
  start: string;
  end: string;
}

export interface RawScheduleRow {
  id: string | number;
  name: string;
  start: string;
  end: string;
  old?: ScheduleInterval | null;
}

export interface NormalizedScheduleRow {
  id: string;
  name: string;
  start: string;
  end: string;
  old: ScheduleInterval | null;
  delta: number | null;
}

export interface ChartWindow {
  from: number;
  to: number;
}

export type SummaryMetric = [string, string | number, string?];

export interface PlannerChartInput {
  title: string;
  section: string;
  source: string;
  rows: RawScheduleRow[];
  template?: string;
  cover?: boolean;
  print?: boolean;
  number?: number;
  count?: number;
  window?: ChartWindow;
  summary?: SummaryMetric[];
}

export type PlannerChartItem =
  | { k: 'box'; x: number; y: number; w: number; h: number; col: string; role: string; layout?: string; coverPage?: boolean }
  | { k: 'text'; x: number; y: number; v: string | number; max: number; size: number; col: string; role: string; font: string };

export interface PlannerChartResult {
  items: PlannerChartItem[];
  title: string;
  section: string;
  template: string;
  night: boolean;
  caption: string;
  note: string;
  lines: string[];
}

const { slide, report, gantt: g } = design.component, { type, fonts } = design.primitive;
const serial = (s: string): number => Date.parse(s + 'T00:00:00Z') / 86400000;
const iso = (n: number): string => new Date(n * 86400000).toISOString().slice(0, 10);
const date = (s: string): string => s.slice(8) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(s.slice(5, 7)) - 1] + ' ' + s.slice(2, 4);
const shift = (n: number): string => (n > 0 ? '+' : '') + n + 'd';
const esc = (s: unknown): string => String(s).replace(/[&<>"']/g, k => `&#${k.charCodeAt(0)};`);
const valid = (s: string): boolean => /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(serial(s)) && iso(serial(s)) === s;

export function scheduleRows(rows: RawScheduleRow[]): NormalizedScheduleRow[] {
  if (!Array.isArray(rows) || !rows.length) throw Error('Expected schedule rows.');
  const ids = new Set<string>();
  return rows.map(({ id, name, start, end, old }) => {
    if (!String(id ?? '').trim() || ids.has(String(id)) || !String(name ?? '').trim()) throw Error('Missing or duplicate activity.');
    ids.add(String(id));
    for (const a of old == null ? [{ start, end }] : [{ start, end }, old]) if (!valid(a.start) || !valid(a.end) || a.end < a.start) throw Error('Invalid schedule interval: ' + id);
    return { id: String(id), name: String(name), start, end, old: old ? { start: old.start, end: old.end } : null, delta: old ? serial(end) - serial(old.end) : null };
  });
}

function scale(rows: NormalizedScheduleRow[]): ChartWindow {
  let from = Infinity, to = -Infinity;
  for (const r of rows) { from = Math.min(from, serial(r.start), serial(r.old?.start || r.start)); to = Math.max(to, serial(r.end), serial(r.old?.end || r.end)); }
  return { from, to };
}

export function chart({ title, section, source, rows, template = 'original', cover = false, print = false, number = 1, count = 1, window, summary }: PlannerChartInput): PlannerChartResult {
  const theme = templateFor(template) as { body: Record<string, string>; cover?: Record<string, string> } | null;
  if (!theme) throw Error('Unsupported presentation template.');
  const all = scheduleRows(rows), frame = print ? report : slide, { width: w, height: h, margin: m } = frame;
  const shown = all.slice(0, frame.rows), { from, to } = window || scale(shown), span = to - from + 1;
  const c = (cover && theme.cover) || theme.body;
  const items: PlannerChartItem[] = [];
  const x = g.columns as Record<string, number>, wide = w - 2 * m;
  const box = (a: number, b: number, width: number, height: number, role: string): number => items.push({ k: 'box', x: a, y: b, w: width, h: height, col: c[role], role });
  function text(a: number, b: number, value: string | number, max: number, size: number = type.cell, role = 'ink', font = 'normal'): void {
    const raw = String(value).replace(/\s+/g, ' ').trim(), chars = Array.from(raw);
    const measure = (k: string): number => k.charCodeAt(0) > 255 ? 1.04 : font === 'mono' ? 0.61 : /[ilI.,:; 1]/.test(k) ? 0.33 : /[MW@%]/.test(k) ? 0.94 : /[A-Z]/.test(k) ? 0.75 : 0.59;
    let v = '', len = 0;
    for (const k of chars) { len += measure(k) * size; if (len > max) { v = Array.from(v).slice(0, -2).join('') + '...'; break; } v += k; }
    items.push({ k: 'text', x: a, y: b, v, max, size, col: c[role], role, font });
  }
  const meta = (a: number, b: number, v: string | number, max: number, role = 'muted'): void => text(a, b, v, max, type.axis, role, 'mono');
  box(0, 0, w, h, 'paper');
  if (items[0].k === 'box') { items[0].layout = design.version; items[0].coverPage = cover; }
  box(0, 0, w, 6, 'accent');
  if (template === 'classic') { box(21, 19, w - 42, 2, 'accent'); box(21, h - 21, w - 42, 2, 'accent'); }
  if (template === 'modern') box(0, 6, 12, h - 6, 'accent');
  meta(m, 44, section, 1020); meta(w - 262, 44, print ? 'A3   /   WORKING COPY' : 'SCHEDULE   /   REVIEW', 220);
  text(m, 94, title, wide, type.heading, 'ink', template === 'classic' ? 'serif' : 'bold');
  const late = all.filter(r => (r.delta ?? 0) > 0).length, early = all.filter(r => (r.delta ?? 0) < 0).length, added = all.filter(r => !r.old).length;
  const metrics: SummaryMetric[] = summary || [['ACTIVITIES', all.length], ['EARLIER', early, 'gain'], ['LATER', late, 'loss'], ['NO SHIFT', all.length - late - early - added], ['NEW', added]];
  const pitch = wide / metrics.length;
  box(m, 111, wide, 79, 'soft');
  metrics.forEach(([key, val, role], j) => { const a = m + j * pitch; if (j) box(a, 123, 1, 55, 'rule'); meta(a + 16, 137, key, pitch - 28); text(a + 16, 173, val, pitch - 25, type.metric, role || 'ink', 'bold'); });
  const bottom = h - g.foot, rowH = Math.min(65, (bottom - g.body) / shown.length), last = g.body + rowH * shown.length;
  const pos = (n: number): number => x.plot + (n - from) * (x.right - x.plot) / span;
  for (const [k, label] of Object.entries({ id: 'ID', name: 'ACTIVITY', start: 'START', end: 'FINISH', shift: 'SHIFT' })) meta(x[k], g.header + 27, label, 120);
  box(m, g.body - 2, wide, 2, 'rule');
  shown.forEach((_, i) => { if (i % 2 === 1 && template !== 'minimal') box(m, g.body + i * rowH, wide, rowH, 'soft'); });
  let ticks = Math.min(g.maxTicks, span);
  const tick = (j: number): number => from + Math.round(j * (span - 1) / Math.max(1, ticks - 1));
  const anchor = (j: number): number => Math.max(x.plot, Math.min(x.right - 85, pos(tick(j) + 0.5) - 42));
  while (ticks > 2 && Array.from({ length: ticks - 1 }, (_, i) => anchor(i + 1) - anchor(i)).some(v => v < 98)) ticks--;
  for (let j = 0; j < ticks; j++) {
    const n = tick(j), a = pos(n + 0.5);
    meta(anchor(j), g.header + 27, date(iso(n)), 88);
    box(a, g.body, 1, last - g.body, 'rule');
  }
  shown.forEach((r, i) => {
    const y = g.body + (i + 0.5) * rowH, role = (r.delta ?? 0) > 0 ? 'loss' : (r.delta ?? 0) < 0 ? 'gain' : 'ink';
    meta(x.id, y + 5, r.id, x.name - x.id - 9); text(x.name, y + 6, r.name, x.start - x.name - 9);
    meta(x.start, y + 5, date(r.start), 103, 'ink'); meta(x.end, y + 5, date(r.end), 103, 'ink');
    text(x.shift, y + 6, r.old && r.delta != null ? shift(r.delta) : 'New', 72, type.cell, role, 'bold');
    const intervals: Array<[ScheduleInterval | null, boolean]> = [[r.old, true], [r, false]];
    for (const [a, ref] of intervals) if (a) {
      const left = pos(serial(a.start)), width = Math.max(g.minimum, pos(serial(a.end) + 1) - left);
      box(Math.min(left, x.right - width), y + (ref ? -8 : 0), width, ref ? g.reference : g.bar, ref ? 'ref' : role);
    }
    box(m, y + rowH / 2, wide, 1, 'rule');
  });
  const labels: Array<[string, string]> = [['ref', 'Reference (top)'], ['ink', 'Case / unchanged or new'], ['gain', 'Earlier'], ['loss', 'Later']];
  labels.forEach(([role, label], i) => { const a = [m, m + 202, m + 480, m + 608][i]; box(a, last + 20, 23, i ? 8 : 4, role); meta(a + 31, last + 29, label, 240); });
  meta(824, last + 29, print ? `${shown.length} rows on page   /   ${span} calendar days` : `Showing ${shown.length} of ${all.length}   /   ${span} calendar days`, 564);
  box(m, h - 49, wide, 1, 'rule'); meta(m, h - 24, source, 1160); meta(w - 155, h - 24, `${number} / ${count}`, 106);
  return { items, title, section, template, night: cover, caption: source, note: 'Upper bars show the reference. Shift compares inclusive finish dates in calendar days.', lines: shown.map(r => `${r.id}  ${r.name}  /  ${r.start} to ${r.end}  /  ${r.old && r.delta != null ? shift(r.delta) : 'New'}`) };
}

export function reportHtml(plans: Array<{ name: string; rows: RawScheduleRow[] }>, template: string, source: string): string {
  const { width, height, rows: limit, paper } = report;
  const parts: string[] = [];
  const fontMap = fonts as Record<string, string>;
  for (const { name, rows } of plans) {
    const data = scheduleRows(rows), window = scale(data), count = Math.ceil(data.length / limit);
    for (let i = 0; i < count; i++) {
      const slice = data.slice(i * limit, (i + 1) * limit);
      const p = chart({ title: name, section: `SOLVARIUM   /   ACTIVITY REGISTER     •     ${i * limit + 1}–${i * limit + slice.length} OF ${data.length}     /     PAGE TOTALS`, rows: slice, template, print: true, number: i + 1, count, window, source });
      parts.push(`<section><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(name)}">${p.items.map(t => t.k === 'box' ? `<rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" fill="${t.col}"/>` : `<text x="${t.x}" y="${t.y}" fill="${t.col}" font-family="${fontMap[t.font]}" font-weight="${['bold', 'serif'].includes(t.font) ? 700 : 400}" font-size="${t.size}">${esc(t.v)}</text>`).join('')}</svg><details><summary>Full activity names and dates</summary><table><thead><tr>${['ID', 'Activity', 'Reference start', 'Reference finish', 'Start', 'Finish', 'Shift'].map(v => `<th>${v}</th>`).join('')}</tr></thead><tbody>${slice.map(r => `<tr>${[r.id, r.name, r.old?.start || 'New', r.old?.end || 'New', r.start, r.end, r.old && r.delta != null ? shift(r.delta) : 'New'].map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></details></section>`);
    }
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(source)}</title><style>@page{size:${paper};margin:0}body{margin:0;background:#e7ebee;font:16px Arial}section{margin:16px auto;max-width:${width}px;background:white}svg{display:block;width:100%}details{padding:16px;overflow:auto}summary{cursor:pointer}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:8px;border-bottom:1px solid #ccc}@media print{details{display:none}section{margin:0;max-width:none;break-after:page}section:last-child{break-after:auto}svg{height:296mm}}</style>${parts.join('')}</html>`;
}
