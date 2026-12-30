// DFS-001..008: a tile's Format block (description.format), the shared contract of the Format pane (WidgetEditor) and every
// form renderer (Chart.tsx, forms/*). Pure. normalizeFormat is the trust boundary (agent, doors, templates, imports feed it):
// unknown keys dropped, enums checked, numbers clamped, strings capped, colours #rrggbb only. Absent = the style's default.
//
//   format: {
//     series: { [name]: { color?, type?: line|column|area, width?: 1-6, markers?, labels?, pos?: labelPos } },   DFS-002 (max 16)
//     labels: { show, position: inside|outside|end|above|below },                                DFS-002 (pos: this series' own position)
//     axes: { y: Axis, x: { grid, title, date: dd/mm|mmm (dd-Mmm)|week (Wk n)|mmm-yy }, y2: Axis & { series: [names] } }, DFS-003
//       Axis = { min?, max?, step?, grid, title, number: auto|k|m|pct }
//     legend: { position: top|bottom|right|hidden },                                             DFS-004
//     title: { subtitle, footnote, align: left|center|right },                                         DFS-004
//     rules: [{ when: above|below|between, at, to?, color }],  scale3: { low, mid, high, at? (the mid colour's value; else half way) },  DFS-005 (rules max 8)
//     sort: { by: value|name, dir: asc|desc },  top: { n: 1-50, from: top|bottom, other },       DFS-006
//     tile: { bg?, border?, borderWidth?: 0-2, shadow?: none|soft|offset, radius?: 0-24, density?: compact|normal|roomy },  DFS-007 (height stays options.height)
//     interact: { crossFilter },  filter: [{ field, op: eq|ne|gt|lt|in, value }]                   DFS-008 (filter max 8)
//   }

export interface AxisFormat {
  min?: number;
  max?: number;
  step?: number;
  grid?: boolean;
  title?: string;
  number?: 'auto' | 'k' | 'm' | 'pct';
}

export interface FormatRule {
  when: 'above' | 'below' | 'between';
  at: number;
  to?: number;
  color: string;
}

export interface TileFilterRule {
  field: string;
  op: 'eq' | 'ne' | 'gt' | 'lt' | 'in';
  value: string | number | string[];
}

export interface TileFormat {
  series?: Record<string, { color?: string; type?: string; width?: number; markers?: boolean; labels?: boolean; pos?: string }>;
  labels?: { show?: boolean; position?: string };
  axes?: { y?: AxisFormat; x?: { grid?: boolean; title?: string; date?: string }; y2?: AxisFormat & { series?: string[] } };
  legend?: { position?: string };
  title?: { subtitle?: string; footnote?: string; align?: string };
  rules?: FormatRule[];
  scale3?: { low: string; mid: string; high: string; at?: number };
  sort?: { by: 'value' | 'name'; dir: 'asc' | 'desc' };
  top?: { n: number; from: 'top' | 'bottom'; other: boolean };
  tile?: { bg?: string; border?: string; borderWidth?: number; shadow?: string; radius?: number; density?: string };
  interact?: { crossFilter?: boolean };
  filter?: TileFilterRule[];
}

export interface SeriesLookResult {
  color: string;
  type: string;
  width: number;
  markers: boolean;
  labels: boolean;
  labelPos: string;
  axis: 'y' | 'y2';
}

const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === 'object' && !Array.isArray(x);
const HEX = /^#[0-9a-fA-F]{6}$/;
const cap = (x: unknown, n: number): string => String(x).slice(0, n);
const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const clamp = (x: unknown, lo: number, hi: number): number | null => { const k = num(x); return k == null ? null : Math.min(hi, Math.max(lo, k)); };
const one = <T extends string>(x: unknown, list: readonly T[]): T | null => (list.includes(x as T) ? (x as T) : null);
const bool = (x: unknown): boolean | null => (typeof x === 'boolean' ? x : null);
const MAX = { series: 16, rules: 8, filter: 8, str: 64, text: 160 };
export const ENUMS = {
  type: ['line', 'column', 'area'], labelPos: ['inside', 'outside', 'end', 'above', 'below'], number: ['auto', 'k', 'm', 'pct'], date: ['dd/mm', 'mmm', 'week', 'mmm-yy'],
  legend: ['top', 'bottom', 'right', 'hidden'], align: ['left', 'center', 'right'], shadow: ['none', 'soft', 'offset'], when: ['above', 'below', 'between'], by: ['value', 'name'],
  dir: ['asc', 'desc'], from: ['top', 'bottom'], density: ['compact', 'normal', 'roomy'], op: ['eq', 'ne', 'gt', 'lt', 'in'],
} as const;

// drop null / undefined / empty objects so a stored format holds only what the user set
const prune = (o: Record<string, any>): Record<string, any> => { const out: Record<string, any> = {}; for (const [k, v] of Object.entries(o)) { if (v == null) continue; if (isObj(v) && !Object.keys(v).length) continue; if (Array.isArray(v) && !v.length) continue; out[k] = v; } return out; };
const axis = (a: unknown): Record<string, any> => (isObj(a) ? prune({ min: num(a.min), max: num(a.max), step: num(a.step) != null && (a.step as number) > 0 ? a.step : null, grid: bool(a.grid), title: a.title == null ? null : cap(a.title, MAX.str), number: one(a.number, ENUMS.number) }) : {});

/** untrusted -> a clean format object ({} when nothing valid) */
export function normalizeFormat(f: unknown): TileFormat {
  if (!isObj(f)) return {};
  const series = isObj(f.series) ? Object.fromEntries(Object.entries(f.series).slice(0, MAX.series).filter(([, s]) => isObj(s)).map(([k, s]: [string, any]) => [cap(k, MAX.str), prune({
    color: HEX.test(s.color) ? s.color : null, type: one(s.type, ENUMS.type), width: clamp(s.width, 1, 6), markers: bool(s.markers), labels: bool(s.labels), pos: one(s.pos, ENUMS.labelPos),
  })]).filter(([, s]) => Object.keys(s).length)) : {};
  const axes = isObj(f.axes) ? prune({
    y: axis(f.axes.y),
    x: isObj(f.axes.x) ? prune({ grid: bool(f.axes.x.grid), title: f.axes.x.title == null ? null : cap(f.axes.x.title, MAX.str), date: one(f.axes.x.date, ENUMS.date) }) : {},
    y2: isObj(f.axes.y2) ? prune({ ...axis(f.axes.y2), series: Array.isArray(f.axes.y2.series) ? f.axes.y2.series.slice(0, MAX.series).map((s: unknown) => cap(s, MAX.str)) : null }) : {},
  }) : {};
  const rules = Array.isArray(f.rules) ? f.rules.filter(isObj).filter(r => one(r.when, ENUMS.when) && num(r.at) != null && HEX.test(r.color) && (r.when !== 'between' || num(r.to) != null))
    .slice(0, MAX.rules).map(r => prune({ when: r.when, at: r.at, to: r.when === 'between' ? r.to : null, color: r.color })) : [];
  const s3 = isObj(f.scale3) && ['low', 'mid', 'high'].every(k => HEX.test(f.scale3[k])) ? { low: f.scale3.low, mid: f.scale3.mid, high: f.scale3.high, ...(num(f.scale3.at) != null ? { at: f.scale3.at } : {}) } : null;
  const filter = Array.isArray(f.filter) ? f.filter.filter(isObj).filter(r => typeof r.field === 'string' && r.field && one(r.op, ENUMS.op) && r.value != null)
    .slice(0, MAX.filter).map(r => ({ field: cap(r.field, MAX.str), op: r.op, value: Array.isArray(r.value) ? r.value.slice(0, 50).map((v: unknown) => cap(v, MAX.str)) : typeof r.value === 'number' ? r.value : cap(r.value, MAX.str) })) : [];
  const topN = isObj(f.top) ? clamp(f.top.n, 1, 50) : null;
  const bw = isObj(f.tile) && f.tile.borderWidth != null ? clamp(f.tile.borderWidth, 0, 2) : null;
  return prune({
    series,
    labels: isObj(f.labels) ? prune({ show: bool(f.labels.show), position: one(f.labels.position, ENUMS.labelPos) }) : null,
    axes,
    legend: isObj(f.legend) ? prune({ position: one(f.legend.position, ENUMS.legend) }) : null,
    title: isObj(f.title) ? prune({ subtitle: f.title.subtitle == null ? null : cap(f.title.subtitle, MAX.text), footnote: f.title.footnote == null ? null : cap(f.title.footnote, MAX.text), align: one(f.title.align, ENUMS.align) }) : null,
    rules, scale3: s3,
    sort: isObj(f.sort) && one(f.sort.by, ENUMS.by) ? { by: f.sort.by, dir: one(f.sort.dir, ENUMS.dir) || (f.sort.by === 'value' ? 'desc' : 'asc') } : null,
    top: isObj(f.top) && topN != null ? { n: Math.round(topN), from: one(f.top.from, ENUMS.from) || 'top', other: f.top.other !== false } : null,
    tile: isObj(f.tile) ? prune({ bg: HEX.test(f.tile.bg) ? f.tile.bg : null, border: HEX.test(f.tile.border) ? f.tile.border : null, borderWidth: bw == null ? null : Math.round(bw), shadow: f.tile.shadow === true ? 'soft' : f.tile.shadow === false ? 'none' : one(f.tile.shadow, ENUMS.shadow), radius: clamp(f.tile.radius, 0, 24), density: one(f.tile.density, ENUMS.density) }) : null,
    interact: isObj(f.interact) ? prune({ crossFilter: bool(f.interact.crossFilter) }) : null,
    filter,
  }) as TileFormat;
}

/** series i named `name` -> what to draw; colour falls back to the style palette var(--c1..c8) */
export function seriesLook(fmt: TileFormat | null | undefined, name: string, i = 0, fallbackType = 'line'): SeriesLookResult {
  const s = (fmt && fmt.series && fmt.series[name]) || {};
  const lab = fmt && fmt.labels;
  return { color: s.color || `var(--c${(i % 8) + 1})`, type: s.type || fallbackType, width: s.width || 2, markers: !!s.markers,
    labels: s.labels != null ? s.labels : !!(lab && lab.show), labelPos: s.pos || (lab && lab.position) || 'end', axis: fmt && fmt.axes && fmt.axes.y2 && (fmt.axes.y2.series || []).includes(name) ? 'y2' : 'y' };
}

/** rows [{ label, value, ... }] -> sorted, cut to top / bottom N with an "Other" row (sum of the rest) when asked. Pure. */
export function sortTop<T extends { label: any; value: number; other?: boolean }>(rows: T[], fmt: TileFormat | null | undefined, otherLabel = 'Other'): Array<T | { label: string; value: number; other: boolean }> {
  let r: Array<T | { label: string; value: number; other: boolean }> = rows.slice();
  const so = fmt && fmt.sort, tp = fmt && fmt.top;
  if (so) r.sort((a, b) => { const k = so.by === 'name' ? String(a.label).localeCompare(String(b.label)) : (a.value - b.value); return so.dir === 'desc' ? -k : k; });
  if (tp && r.length > tp.n) {
    const byV = r.slice().sort((a, b) => b.value - a.value);
    const keep = new Set(tp.from === 'bottom' ? byV.slice(-tp.n) : byV.slice(0, tp.n));
    const rest = r.filter(x => !keep.has(x));
    r = r.filter(x => keep.has(x));
    if (tp.other && rest.length) r.push({ label: otherLabel, value: rest.reduce((s, x) => s + (+x.value || 0), 0), other: true });
  }
  return r;
}

/** the first rule a value matches (null = none): the renderers name it next to the colour, so colour is never the only signal */
export function ruleHit(fmt: TileFormat | null | undefined, v: unknown): FormatRule | null {
  const n = num(v);
  if (!fmt || n == null) return null;
  return (fmt.rules || []).find(r => (r.when === 'above' ? n > r.at : r.when === 'below' ? n < r.at : n >= Math.min(r.at, r.to as number) && n <= Math.max(r.at, r.to as number))) || null;
}
/** a rule as words: "below 5", "between 5 and 10" */
export const ruleText = (r: FormatRule): string => (r.when === 'between' ? 'between ' + r.at + ' and ' + r.to : r.when + ' ' + r.at);

/** value -> colour from the rules (first match wins), then the 3-colour scale over [lo, hi]; null = the series colour */
export function ruleColor(fmt: TileFormat | null | undefined, v: unknown, lo?: number, hi?: number): string | null {
  const n = num(v);
  if (!fmt || n == null) return null;
  const r = ruleHit(fmt, n); if (r) return r.color;
  if (fmt.scale3 && num(lo) != null && num(hi) != null && (hi as number) > (lo as number)) {
    const loN = lo as number, hiN = hi as number;
    const mix = (a: string, b: string, k: number): string => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
    const at = num(fmt.scale3.at) != null && (fmt.scale3.at as number) > loN && (fmt.scale3.at as number) < hiN ? (fmt.scale3.at as number) : (loN + hiN) / 2; // F03: the mid colour's own value, else half way
    return n <= at ? mix(fmt.scale3.low, fmt.scale3.mid, Math.max(0, (n - loN) / (at - loN))) : mix(fmt.scale3.mid, fmt.scale3.high, Math.min(1, (n - at) / (hiN - at)));
  }
  return null;
}

/** a number as the axis says: auto (decimals), k, m, pct (value is a fraction 0-1 or already a percent when > 1.5) */
export function fmtNumber(v: unknown, number = 'auto', decimals = 0): string {
  const n = num(v);
  if (n == null) return '';
  const d = Math.max(0, Math.min(6, decimals | 0));
  if (number === 'k') return (n / 1e3).toFixed(d) + 'k';
  if (number === 'm') return (n / 1e6).toFixed(Math.max(d, 1)) + 'm';
  if (number === 'pct') return (Math.abs(n) <= 1.5 ? n * 100 : n).toFixed(d) + '%';
  return n.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** data min / max -> the drawn axis range, honouring a fixed min / max / step; nice rounding otherwise */
export function axisRange(lo: number, hi: number, a: AxisFormat = {}): { min: number; max: number; step: number } {
  let mn = num(a.min) != null ? (a.min as number) : Math.min(0, lo), mx = num(a.max) != null ? (a.max as number) : hi;
  if (!(mx > mn)) mx = mn + 1;
  const raw = (mx - mn) / 5, p = 10 ** Math.floor(Math.log10(raw)), step = num(a.step) || [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw) || raw;
  if (num(a.max) == null) mx = Math.ceil(mx / step) * step;
  if (num(a.min) == null) mn = Math.floor(mn / step) * step;
  return { min: mn, max: mx, step };
}

/** cross-filter / tile filter: does a row pass every filter? rows are plain objects keyed by field */
export function passes(row: Record<string, any>, filters: TileFilterRule[] = []): boolean {
  return filters.every(f => {
    const v = row[f.field];
    if (f.op === 'eq') return String(v) === String(f.value);
    if (f.op === 'ne') return String(v) !== String(f.value);
    if (f.op === 'gt') return +v > +f.value;
    if (f.op === 'lt') return +v < +f.value;
    return Array.isArray(f.value) && f.value.map(String).includes(String(v));
  });
}

/** base + patch (both untrusted) -> a clean format: objects merge key by key, an array replaces, null removes the key. The agent and the doors send patches. */
export function mergeFormat(base: unknown, patch: unknown): TileFormat {
  const deep = (a: any, b: any): any => { if (!isObj(b)) return b; const o = isObj(a) ? { ...a } : {}; for (const [k, v] of Object.entries(b)) { if (v === null) delete o[k]; else o[k] = deep(o[k], v); } return o; };
  return normalizeFormat(deep(normalizeFormat(base), patch));
}

// the keys a patch may remove with null (normalizeFormat's shape); '*' = any series name
const AX = ['min', 'max', 'step', 'grid', 'title', 'number'], SER = ['color', 'type', 'width', 'markers', 'labels', 'pos'];
const SHAPE: Record<string, any> = { series: { '*': SER }, labels: ['show', 'position'], axes: { y: AX, x: ['grid', 'title', 'date'], y2: [...AX, 'series'] }, legend: ['position'], title: ['subtitle', 'footnote', 'align'],
  rules: 1, scale3: ['at'], sort: 1, top: 1, tile: ['bg', 'border', 'borderWidth', 'shadow', 'radius', 'density'], interact: ['crossFilter'], filter: 1 };
/** the nulls of an untrusted patch at known paths only (one level of a key list, objects recurse) */
function nullsOf(p: Record<string, any>, shape: any): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(p).slice(0, 64)) {
    const sub = Array.isArray(shape) ? (shape.includes(k) ? 1 : undefined) : shape['*'] ? shape['*'] : shape[k];
    if (sub === undefined) continue;
    const key = shape['*'] ? cap(k, MAX.str) : k;
    if (v === null) out[key] = null;
    else if (isObj(v) && sub !== 1) { const n = nullsOf(v, sub); if (Object.keys(n).length) out[key] = n; }
  }
  return out;
}
/** an untrusted format PATCH (the agent, the doors) -> normalizeFormat's values plus a null for every known key the patch removes;
 *  mergeFormat then deletes those keys. Unknown keys and bad values drop, as in normalizeFormat. */
export function normalizeFormatPatch(p: unknown): Record<string, any> {
  if (!isObj(p)) return {};
  const deep = (a: Record<string, any>, b: Record<string, any>): Record<string, any> => { const o: Record<string, any> = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v === null ? null : deep(isObj(o[k]) ? o[k] : {}, v); return o; };
  return deep(normalizeFormat(p), nullsOf(p, SHAPE));
}

/** DFS-009: the part of a format the painter copies: everything but the tile filter (data, not look) */
export function paintable(fmt: unknown): TileFormat { const f = normalizeFormat(fmt); delete f.filter; return f; }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** DFS-003: day t on the day grid as the time axis says (day0 = day 0 in UTC ms): dd/mm, dd-Mmm, Wk n (ISO week), Mmm-yy */
export function dateLabel(t: number, kind: string | undefined, day0: number): string {
  const d = new Date(day0 + t * 86400000), dd = String(d.getUTCDate()).padStart(2, '0'), m = d.getUTCMonth();
  if (kind === 'mmm') return dd + '-' + MON[m];
  if (kind === 'mmm-yy') return MON[m] + '-' + String(d.getUTCFullYear()).slice(2);
  if (kind === 'week') { const th = Date.UTC(d.getUTCFullYear(), m, d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)), y = new Date(th).getUTCFullYear(); return 'Wk ' + (1 + Math.floor((th - Date.UTC(y, 0, 1)) / 604800000)); }
  return dd + '/' + String(m + 1).padStart(2, '0');
}

// canvas F04 density table: padding, header height, text (px)
const DEN: Record<string, [string, number, number]> = { compact: ['4px 6px', 24, 11], normal: ['8px 10px', 30, 12.5], roomy: ['14px 18px', 38, 13.5] };
const SHADOW: Record<string, string> = { none: 'none', soft: '0 10px 24px -14px rgba(0,0,0,.4)', offset: '4px 4px 0 var(--ink)' };
/** DFS-007: format.tile -> the style tokens the tile frame reads (board.css .dshb-tile: --surface, --bd, --sh, --r, --pad, --hd-h, --hd-fs, --fs); {} = the style's own */
export function tileVars(tile: unknown): Record<string, string> {
  const t = isObj(tile) ? tile : {}, v: Record<string, string> = {};
  if (t.bg) v['--surface'] = t.bg;
  if (t.border || t.borderWidth != null) { const w = t.borderWidth != null ? t.borderWidth : 1; v['--bd'] = w ? w + 'px solid ' + (t.border || 'var(--line-strong)') : 'none'; }
  if (t.shadow) v['--sh'] = SHADOW[t.shadow];
  if (t.radius != null) v['--r'] = t.radius + 'px';
  if (t.density && DEN[t.density]) { const [pad, hd, fs] = DEN[t.density]; Object.assign(v, { '--pad': pad, '--hd-h': hd + 'px', '--hd-fs': fs + 'px', '--fs': fs + 'px' }); }
  return v;
}

/** DFS-006 on a result: a labelled result (bars, slices) sorted and cut to top / bottom N, the rest as "Other (k)"; the other series follow the
 *  first one's labels. A time series (no labels) keeps time order. Points are re-indexed (t = rank), so every form draws the new order. */
export function shapeLabelled(res: any, fmt: TileFormat | null | undefined, otherLabel = 'Other'): any {
  const s0 = res && res.series && res.series[0];
  if (!fmt || (!fmt.sort && !fmt.top) || !s0 || !s0.pts.some((p: any) => p.label != null)) return res;
  const rows = sortTop(s0.pts.map((p: any) => ({ label: p.label, value: p.v })), fmt, otherLabel), kept = new Set(rows.filter(r => !r.other).map(r => r.label));
  const other = otherLabel + ' (' + (s0.pts.length - kept.size) + ')';
  const pick = (s: any) => { const by = new Map<any, any>(s.pts.map((p: any) => [p.label, p])); return rows.map((r, i) => (r.other ? { t: i, v: s.pts.filter((p: any) => !kept.has(p.label)).reduce((a: number, p: any) => a + (+p.v || 0), 0), label: other, other: true } : by.has(r.label) ? { ...by.get(r.label), t: i } : null)).filter(Boolean); };
  return { ...res, series: res.series.map((s: any) => ({ ...s, pts: pick(s) })) };
}
