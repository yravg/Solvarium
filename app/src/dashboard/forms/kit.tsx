import React from 'react';
import { legendRows } from '@yravg/extensions/charts';
import { tr } from '../../i18n/index.ts';
import { seriesLook, fmtNumber, axisRange } from '../format.ts';

// DFS-030: the shared parts of the form drawings (forms/*.jsx). Same rules as Chart.jsx (DFS-021): no colour, text size, line width or radius
// literal; marks carry the .dshb-ch classes (board.css) and the forms.css classes, colours are var(--c1..c8) or style tokens, and every
// Format block option (format.js) is read here: series colour / type / width / markers / labels, axes, legend, sort / top N, rules.

export interface FormFontSizes {
  tick: number;
  tx: number;
  lg: number;
  bar: number;
}

export interface FormSize {
  w: number;
  h: number;
  fs?: Partial<FormFontSizes>;
}

export interface FormComponentProps {
  desc: Record<string, any>;
  res: Record<string, any>;
  size: FormSize;
  fmtT?: ((t: number) => string) | null;
  fmtD?: ((t: number) => string) | null;
  dataDay?: number | null;
  onMark: (hit: Record<string, any>, e?: any) => void;
  print?: boolean;
}

export interface YScaleResult {
  min: number;
  max: number;
  step: number;
  y: (v: number) => number;
  ticks: number[];
  grid: boolean;
  title?: string;
  number: string;
  dec: number;
}

export interface LegendItem {
  name: string;
  color: string;
  kind: 'line' | 'dash' | 'col' | 'dot' | 'band';
}

export interface LegendLayout {
  el: React.ReactNode;
  top: number;
  bottom: number;
  right: number;
}

export interface XBandsResult {
  ts: number[];
  n: number;
  pw: number;
  x: (t: number) => number;
  k: (t: number) => number | undefined;
  lab: Map<number, any>;
}

/** Match the 11 px floor even when the parent supplies a smaller box font. */
const FLOOR = 11;
export const fontsOf = (size?: FormSize | null): FormFontSizes => { const f: Partial<FormFontSizes> = (size && size.fs) || {}, m = (k: keyof FormFontSizes) => Math.max(FLOOR, f[k] || FLOOR); return { tick: m('tick'), tx: m('tx'), lg: m('lg'), bar: m('bar') }; };
export const textW = (s: unknown, fs: number): number => String(s).length * fs * 0.6;
const fmtOf = (desc: Record<string, any>): Record<string, any> => desc.format || {};
export const clip = (s: unknown, n: number): string => { const t = String(s ?? ''); return t.length > n ? t.slice(0, Math.max(1, n - 1)) + '…' : t; };

/** series i -> its look: Format series first, then options.colors (the custom page's main colour), then the style palette */
export function lookOf(desc: Record<string, any>, s: { name: string }, i: number, fallbackType = 'line'): ReturnType<typeof seriesLook> {
  const f = fmtOf(desc), l = seriesLook(f, s.name, i, fallbackType), own = f.series && f.series[s.name] && f.series[s.name].color, c = desc.options.colors || {};
  return { ...l, color: own || c[s.name] || (i === 0 && c.main) || l.color };
}
/** a value as the y axis says (number auto / k / m / pct), decimals from options or the size of the value */
export const valOf = (desc: Record<string, any>, v: any, axis = 'y'): string => {
  if (v == null || !Number.isFinite(+v)) return '—';
  const a = (fmtOf(desc).axes || {})[axis] || {}, d = desc.options.decimals != null ? desc.options.decimals : !(v % 1) ? 0 : Math.abs(v) < 10 ? 2 : Math.abs(v) < 100 ? 1 : 0; // Chart.jsx fmtV digits
  return !a.number || a.number === 'auto' ? (+v).toLocaleString('en-GB', { maximumFractionDigits: d }) : fmtNumber(+v, a.number, d); // auto: trailing zeros dropped, as Chart.jsx fmtV
};
const tickDec = (step: number): number => (step >= 1 || !step ? 0 : Math.min(4, Math.ceil(-Math.log10(step) - 1e-9)));

/** y scale over [lo, hi] (Format axes.y min / max / step honoured), into pixels [top, bottom] */
export function yScale(desc: Record<string, any>, lo: number, hi: number, top: number, bottom: number, axis = 'y', { zero = true }: { zero?: boolean } = {}): YScaleResult {
  const a = (fmtOf(desc).axes || {})[axis] || {};
  const st = !zero && a.min == null && lo > 0 ? axisRange(0, hi - lo || 1).step : 0; // a scale that need not start at zero (scatter, time-location)
  const r = axisRange(lo, hi, st ? { ...a, min: Math.floor(lo / st) * st } : a);
  const y = (v: number) => bottom - ((bottom - top) * (v - r.min)) / (r.max - r.min || 1);
  const ticks: number[] = []; for (let v = r.min, k = 0; v <= r.max + r.step * 1e-6 && k < 12; v += r.step, k++) ticks.push(+v.toFixed(10));
  return { ...r, y, ticks, grid: a.grid !== false, title: a.title, number: a.number || 'auto', dec: tickDec(r.step) };
}
/** grid lines and tick labels at the left (or right for y2) of the plot */
export function YAxis({ sc, L, R, w, fs, right = false, unit = '' }: { sc: YScaleResult; L: number; R: number; w: number; fs: FormFontSizes; right?: boolean; unit?: string }) {
  return <g>{sc.ticks.map(v => <g key={v}>
    {sc.grid && !right ? <line data-yc-grid="" className="g" x1={L} x2={w - R} y1={sc.y(v)} y2={sc.y(v)} /> : null}
    <text data-yc-axis="" className="tk" x={right ? w - R + 4 : L - 4} y={sc.y(v) + fs.tick * 0.35} textAnchor={right ? 'start' : 'end'}>{fmtNumber(v, sc.number, sc.dec)}{unit}</text></g>)}
    {sc.title ? <text className="tk" x={right ? w - 2 : 2} y={fs.tick} textAnchor={right ? 'end' : 'start'}>{clip(sc.title, 18)}</text> : null}</g>;
}
/** the left gutter that fits the longest tick label */
export const gutter = (sc: YScaleResult, fs: FormFontSizes, unit = ''): number => Math.ceil(Math.max(28, ...sc.ticks.map(v => textW(fmtNumber(v, sc.number, sc.dec) + unit, fs.tick))) + (unit ? 12 : 8));

/** legend items [{ name, color, kind: line | dash | col | dot | band }] laid out at top / bottom / right (Format legend; hidden = none).
 *  The swatch shape differs per kind, so a series is not told by colour alone. -> { el, top, bottom, right } (the space it takes) */
export function legend(desc: Record<string, any>, items: LegendItem[], w: number, h: number, fs: FormFontSizes): LegendLayout {
  const pos = ((fmtOf(desc).legend || {}).position) || 'top';
  if (pos === 'hidden' || !items.length) return { el: null, top: 0, bottom: 0, right: 0 };
  const sw = (it: LegendItem, x: number, y: number) => it.kind === 'col' || it.kind === 'band' ? <rect x={x} y={y - fs.lg * 0.7} width={fs.lg * 0.8} height={fs.lg * 0.8} style={{ fill: it.color }} className={it.kind === 'band' ? 'band' : undefined} />
    : it.kind === 'dot' ? <circle cx={x + fs.lg * 0.4} cy={y - fs.lg * 0.3} r={fs.lg * 0.32} style={{ fill: it.color }} />
    : <line className="ln" x1={x} x2={x + fs.lg} y1={y - fs.lg * 0.3} y2={y - fs.lg * 0.3} style={{ stroke: it.color }} strokeDasharray={it.kind === 'dash' ? '4 3' : undefined} />;
  const step = (it: LegendItem) => fs.lg * 1.6 + textW(clip(it.name, 24), fs.lg);
  if (pos === 'right') {
    const rw = Math.min(w * 0.38, Math.max(...items.map(step)) + 6), lh = fs.lg * 1.45;
    return { right: rw, top: 0, bottom: 0, el: <g>{items.slice(0, Math.max(1, Math.floor((h - 4) / lh))).map((it, i) => { const x = w - rw + 4, y = 4 + (i + 1) * lh - 3; return <g key={i}>{sw(it, x, y)}<text data-yc-legend="" className="lg" x={x + fs.lg * 1.25} y={y}>{clip(it.name, Math.floor((rw - fs.lg * 1.6) / (fs.lg * 0.6)))}</text></g>; })}</g> };
  }
  const lh = fs.lg * 1.5, rows = legendRows(items.map(it => it.name), w, fs.lg) as Array<{ row: number; index: number; x: number; text: string }>;
  const H = (Math.max(0, ...rows.map(r => r.row)) + 1) * lh + 2, y0 = pos === 'bottom' ? h - H : 0;
  return { top: pos === 'bottom' ? 0 : H, bottom: pos === 'bottom' ? H : 0, right: 0,
    el: <g>{rows.map((r, i) => { const y = y0 + (r.row + 1) * lh - 3; return <g key={i}>{sw(items[r.index], r.x, y)}<text className="lg" x={r.x + fs.lg * 1.25} y={y}>{r.text}</text></g>; })}</g> };
}

/** the root svg of a form: role img and the values summary as its accessible name; data-form marks an own drawing (not the generic fallback) */
export const Svg = ({ form, w, h, label, children, className = '' }: { form: string; w: number; h: number; label: string; children?: React.ReactNode; className?: string }) => (
  <svg className={'dshb-ch dfs ' + className} data-form={form} width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>{children}</svg>);
export const head = (desc: Record<string, any>): string => (desc.title ? desc.title + ': ' : '');
/** "Title: A 1, 2 … 9 (last 9); B …" — the summary of a few series for aria-label */
export const summary = (desc: Record<string, any>, series: Array<Record<string, any>>, f = (s: Record<string, any>) => { const v: number[] = s.pts.map((p: any) => p.v).filter((x: any) => x != null); return v.length ? tr('ws.wc.db_fa_series', { s: s.name, lo: valOf(desc, Math.min(...v)), hi: valOf(desc, Math.max(...v)), v: valOf(desc, v[v.length - 1]) }) : tr('ws.wc.db_fa_novalues', { s: s.name }); }): string =>
  head(desc) + series.map(f).join('; ');

/** x positions of the union of t over the series: [L, w-R] split in equal bands (one per t) */
export function xBands(series: Array<Record<string, any>>, L: number, right: number): XBandsResult {
  const ts: number[] = [...new Set(series.flatMap(s => s.pts.map((p: any) => p.t as number)))].sort((a, b) => a - b), n = Math.max(1, ts.length), pw = (right - L) / n;
  const at = new Map<number, number>(ts.map((t, k) => [t, k])), lab = new Map<number, any>(series.flatMap(s => s.pts.filter((p: any) => p.label != null).map((p: any) => [p.t as number, p.label] as [number, any])));
  return { ts, n, pw, x: (t: number) => L + (at.get(t) ?? 0) * pw + pw / 2, k: (t: number) => at.get(t), lab };
}
/** x tick labels, thinned so they never overlap */
export function XLabels({ xb, h, fs, fmtT, labelled }: { xb: XBandsResult; h: number; fs: FormFontSizes; fmtT?: ((t: number) => string) | null; labelled?: boolean }) {
  const every = Math.max(1, Math.ceil((xb.n * Math.max(fs.tx * 5.2, 40)) / Math.max(1, xb.pw * xb.n)));
  const right = xb.x(xb.ts[xb.n - 1]) + xb.pw / 2 + 6, left = xb.x(xb.ts[0]) - xb.pw / 2 - 6;
  return <g>{xb.ts.map((t, k) => { if (k % every) return null; const s = clip(labelled ? xb.lab.get(t) ?? t : fmtT ? fmtT(t) : t, Math.max(4, Math.floor((xb.pw * every) / (fs.tx * 0.6)))), half = textW(s, fs.tx) * 0.58; // bold styles run wider
    return <text key={t} className="tx" x={Math.max(left + half, Math.min(right - half, xb.x(t)))} y={h - 4} textAnchor="middle">{s}</text>; })}</g>;
}
/** data date line at a day position inside the bands (Chart.jsx Series rule) */
export const ddX = (xb: XBandsResult, dataDay?: number | null): number | null => {
  if (dataDay == null || !xb.n || dataDay <= xb.ts[0]) return null;
  const step = xb.n > 1 ? xb.ts[1] - xb.ts[0] : 1; if (dataDay > xb.ts[xb.n - 1] + step) return null;
  const before = xb.ts.filter(t => t <= dataDay), k = before.length - 1, frac = (dataDay - before[k]) / step;
  return xb.x(before[k]) + frac * xb.pw - xb.pw / 2;
};
export const pathOf = (pts: Array<[number, number]>): string => pts.map((p, k) => (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
export const stepPath = (pts: Array<[number, number]>, half: number): string => pts.map((p, k) => (k ? 'L' + (p[0] - half).toFixed(1) + ' ' + pts[k - 1][1].toFixed(1) + 'L' : 'M') + (p[0] - half).toFixed(1) + ' ' + p[1].toFixed(1) + 'L' + (p[0] + half).toFixed(1) + ' ' + p[1].toFixed(1)).join('');
/** a short sparkline (sparktable, KPI card, small multiples title) */
export function Spark({ pts, w, h, color, label, mark }: { pts: Array<{ v?: number | null }>; w: number; h: number; color: string; label: string; mark?: boolean }) {
  const v = pts.map(p => p.v).filter((x): x is number => x != null); if (!v.length) return <svg className="dshb-ch dfs spark" width={w} height={h} role="img" aria-label={label} />;
  const lo = Math.min(...v), hi = Math.max(...v), x = (i: number) => 1 + ((w - 2) * i) / Math.max(1, pts.length - 1), y = (q: number) => h - 2 - ((h - 4) * (q - lo)) / (hi - lo || 1);
  const P = pts.map((p, i): [number, number] | null => (p.v == null ? null : [x(i), y(p.v)])).filter((p): p is [number, number] => p != null), last = P[P.length - 1];
  return <svg className="dshb-ch dfs spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
    <path className="ln" d={pathOf(P)} style={{ stroke: color }} />{mark ? <circle className="mk" cx={last[0]} cy={last[1]} r={2.5} style={{ fill: color }} /> : null}</svg>;
}
