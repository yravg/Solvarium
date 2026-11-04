// DFS-001..008: a tile's Format block (description.format), the shared contract of the Format pane (WidgetEditor) and every
// form renderer (Chart.jsx, forms/*). Pure. normalizeFormat is the trust boundary (agent, doors, templates, imports feed it):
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
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const HEX = /^#[0-9a-fA-F]{6}$/;
const cap = (x, n) => String(x).slice(0, n);
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const clamp = (x, lo, hi) => { const k = num(x); return k == null ? null : Math.min(hi, Math.max(lo, k)); };
const one = (x, list) => (list.includes(x) ? x : null);
const bool = (x) => (typeof x === 'boolean' ? x : null);
const MAX = { series: 16, rules: 8, filter: 8, str: 64, text: 160 };
export const ENUMS = {
  type: ['line', 'column', 'area'], labelPos: ['inside', 'outside', 'end', 'above', 'below'], number: ['auto', 'k', 'm', 'pct'], date: ['dd/mm', 'mmm', 'week', 'mmm-yy'],
  legend: ['top', 'bottom', 'right', 'hidden'], align: ['left', 'center', 'right'], shadow: ['none', 'soft', 'offset'], when: ['above', 'below', 'between'], by: ['value', 'name'],
  dir: ['asc', 'desc'], from: ['top', 'bottom'], density: ['compact', 'normal', 'roomy'], op: ['eq', 'ne', 'gt', 'lt', 'in'],
};

// drop null / undefined / empty objects so a stored format holds only what the user set
const prune = (o) => { const out = {}; for (const [k, v] of Object.entries(o)) { if (v == null) continue; if (isObj(v) && !Object.keys(v).length) continue; if (Array.isArray(v) && !v.length) continue; out[k] = v; } return out; };
const axis = (a) => (isObj(a) ? prune({ min: num(a.min), max: num(a.max), step: num(a.step) != null && a.step > 0 ? a.step : null, grid: bool(a.grid), title: a.title == null ? null : cap(a.title, MAX.str), number: one(a.number, ENUMS.number) }) : {});

/** untrusted -> a clean format object ({} when nothing valid) */
export function normalizeFormat(f) {
  if (!isObj(f)) return {};
  const series = isObj(f.series) ? Object.fromEntries(Object.entries(f.series).slice(0, MAX.series).filter(([, s]) => isObj(s)).map(([k, s]) => [cap(k, MAX.str), prune({
    color: HEX.test(s.color) ? s.color : null, type: one(s.type, ENUMS.type), width: clamp(s.width, 1, 6), markers: bool(s.markers), labels: bool(s.labels), pos: one(s.pos, ENUMS.labelPos),
  })]).filter(([, s]) => Object.keys(s).length)) : {};
  const axes = isObj(f.axes) ? prune({
    y: axis(f.axes.y),
    x: isObj(f.axes.x) ? prune({ grid: bool(f.axes.x.grid), title: f.axes.x.title == null ? null : cap(f.axes.x.title, MAX.str), date: one(f.axes.x.date, ENUMS.date) }) : {},
    y2: isObj(f.axes.y2) ? prune({ ...axis(f.axes.y2), series: Array.isArray(f.axes.y2.series) ? f.axes.y2.series.slice(0, MAX.series).map(s => cap(s, MAX.str)) : null }) : {},
  }) : {};
  const rules = Array.isArray(f.rules) ? f.rules.filter(isObj).filter(r => one(r.when, ENUMS.when) && num(r.at) != null && HEX.test(r.color) && (r.when !== 'between' || num(r.to) != null))
    .slice(0, MAX.rules).map(r => prune({ when: r.when, at: r.at, to: r.when === 'between' ? r.to : null, color: r.color })) : [];
  const s3 = isObj(f.scale3) && ['low', 'mid', 'high'].every(k => HEX.test(f.scale3[k])) ? { low: f.scale3.low, mid: f.scale3.mid, high: f.scale3.high, ...(num(f.scale3.at) != null ? { at: f.scale3.at } : {}) } : null;
  const filter = Array.isArray(f.filter) ? f.filter.filter(isObj).filter(r => typeof r.field === 'string' && r.field && one(r.op, ENUMS.op) && r.value != null)
    .slice(0, MAX.filter).map(r => ({ field: cap(r.field, MAX.str), op: r.op, value: Array.isArray(r.value) ? r.value.slice(0, 50).map(v => cap(v, MAX.str)) : typeof r.value === 'number' ? r.value : cap(r.value, MAX.str) })) : [];
  return prune({
    series,
    labels: isObj(f.labels) ? prune({ show: bool(f.labels.show), position: one(f.labels.position, ENUMS.labelPos) }) : null,
    axes,
    legend: isObj(f.legend) ? prune({ position: one(f.legend.position, ENUMS.legend) }) : null,
    title: isObj(f.title) ? prune({ subtitle: f.title.subtitle == null ? null : cap(f.title.subtitle, MAX.text), footnote: f.title.footnote == null ? null : cap(f.title.footnote, MAX.text), align: one(f.title.align, ENUMS.align) }) : null,
    rules, scale3: s3,
    sort: isObj(f.sort) && one(f.sort.by, ENUMS.by) ? { by: f.sort.by, dir: one(f.sort.dir, ENUMS.dir) || (f.sort.by === 'value' ? 'desc' : 'asc') } : null,
    top: isObj(f.top) && clamp(f.top.n, 1, 50) != null ? { n: Math.round(clamp(f.top.n, 1, 50)), from: one(f.top.from, ENUMS.from) || 'top', other: f.top.other !== false } : null,
    tile: isObj(f.tile) ? prune({ bg: HEX.test(f.tile.bg) ? f.tile.bg : null, border: HEX.test(f.tile.border) ? f.tile.border : null, borderWidth: f.tile.borderWidth == null ? null : Math.round(clamp(f.tile.borderWidth, 0, 2)), shadow: f.tile.shadow === true ? 'soft' : f.tile.shadow === false ? 'none' : one(f.tile.shadow, ENUMS.shadow), radius: clamp(f.tile.radius, 0, 24), density: one(f.tile.density, ENUMS.density) }) : null,
    interact: isObj(f.interact) ? prune({ crossFilter: bool(f.interact.crossFilter) }) : null,
    filter,
  });
}

/** series i named `name` -> what to draw; colour falls back to the style palette var(--c1..c8) */
export function seriesLook(fmt, name, i = 0, fallbackType = 'line') {
  const s = (fmt && fmt.series && fmt.series[name]) || {};
  const lab = fmt && fmt.labels;
  return { color: s.color || `var(--c${(i % 8) + 1})`, type: s.type || fallbackType, width: s.width || 2, markers: !!s.markers,
    labels: s.labels != null ? s.labels : !!(lab && lab.show), labelPos: s.pos || (lab && lab.position) || 'end', axis: fmt && fmt.axes && fmt.axes.y2 && (fmt.axes.y2.series || []).includes(name) ? 'y2' : 'y' };
}

/** rows [{ label, value, ... }] -> sorted, cut to top / bottom N with an "Other" row (sum of the rest) when asked. Pure. */
export function sortTop(rows, fmt, otherLabel = 'Other') {
  let r = rows.slice();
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
export function ruleHit(fmt, v) {
  if (!fmt || num(v) == null) return null;
  return (fmt.rules || []).find(r => (r.when === 'above' ? v > r.at : r.when === 'below' ? v < r.at : v >= Math.min(r.at, r.to) && v <= Math.max(r.at, r.to))) || null;
}
/** a rule as words: "below 5", "between 5 and 10" */
export const ruleText = (r) => (r.when === 'between' ? 'between ' + r.at + ' and ' + r.to : r.when + ' ' + r.at);

/** value -> colour from the rules (first match wins), then the 3-colour scale over [lo, hi]; null = the series colour */
export function ruleColor(fmt, v, lo, hi) {
  if (!fmt || num(v) == null) return null;
  const r = ruleHit(fmt, v); if (r) return r.color;
  if (fmt.scale3 && num(lo) != null && num(hi) != null && hi > lo) {
    const mix = (a, b, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
    const at = num(fmt.scale3.at) != null && fmt.scale3.at > lo && fmt.scale3.at < hi ? fmt.scale3.at : (lo + hi) / 2; // F03: the mid colour's own value, else half way
    return v <= at ? mix(fmt.scale3.low, fmt.scale3.mid, Math.max(0, (v - lo) / (at - lo))) : mix(fmt.scale3.mid, fmt.scale3.high, Math.min(1, (v - at) / (hi - at)));
  }
  return null;
}

/** a number as the axis says: auto (decimals), k, m, pct (value is a fraction 0-1 or already a percent when > 1.5) */
export function fmtNumber(v, number = 'auto', decimals = 0) {
  if (num(v) == null) return '';
  const d = Math.max(0, Math.min(6, decimals | 0));
  if (number === 'k') return (v / 1e3).toFixed(d) + 'k';
  if (number === 'm') return (v / 1e6).toFixed(Math.max(d, 1)) + 'm';
  if (number === 'pct') return (Math.abs(v) <= 1.5 ? v * 100 : v).toFixed(d) + '%';
  return v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** data min / max -> the drawn axis range, honouring a fixed min / max / step; nice rounding otherwise */
export function axisRange(lo, hi, a = {}) {
  let mn = num(a.min) != null ? a.min : Math.min(0, lo), mx = num(a.max) != null ? a.max : hi;
  if (!(mx > mn)) mx = mn + 1;
  const raw = (mx - mn) / 5, p = 10 ** Math.floor(Math.log10(raw)), step = num(a.step) || [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw);
  if (num(a.max) == null) mx = Math.ceil(mx / step) * step;
  if (num(a.min) == null) mn = Math.floor(mn / step) * step;
  return { min: mn, max: mx, step };
}

/** cross-filter / tile filter: does a row pass every filter? rows are plain objects keyed by field */
export function passes(row, filters = []) {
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
export function mergeFormat(base, patch) {
  const deep = (a, b) => { if (!isObj(b)) return b; const o = isObj(a) ? { ...a } : {}; for (const [k, v] of Object.entries(b)) { if (v === null) delete o[k]; else o[k] = deep(o[k], v); } return o; };
  return normalizeFormat(deep(normalizeFormat(base), patch));
}

// the keys a patch may remove with null (normalizeFormat's shape); '*' = any series name
const AX = ['min', 'max', 'step', 'grid', 'title', 'number'], SER = ['color', 'type', 'width', 'markers', 'labels', 'pos'];
const SHAPE = { series: { '*': SER }, labels: ['show', 'position'], axes: { y: AX, x: ['grid', 'title', 'date'], y2: [...AX, 'series'] }, legend: ['position'], title: ['subtitle', 'footnote', 'align'],
  rules: 1, scale3: ['at'], sort: 1, top: 1, tile: ['bg', 'border', 'borderWidth', 'shadow', 'radius', 'density'], interact: ['crossFilter'], filter: 1 };
/** the nulls of an untrusted patch at known paths only (one level of a key list, objects recurse) */
function nullsOf(p, shape) {
  const out = {};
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
export function normalizeFormatPatch(p) {
  if (!isObj(p)) return {};
  const deep = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v === null ? null : deep(isObj(o[k]) ? o[k] : {}, v); return o; };
  return deep(normalizeFormat(p), nullsOf(p, SHAPE));
}

/** DFS-009: the part of a format the painter copies: everything but the tile filter (data, not look) */
export function paintable(fmt) { const f = normalizeFormat(fmt); delete f.filter; return f; }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** DFS-003: day t on the day grid as the time axis says (day0 = day 0 in UTC ms): dd/mm, dd-Mmm, Wk n (ISO week), Mmm-yy */
export function dateLabel(t, kind, day0) {
  const d = new Date(day0 + t * 86400000), dd = String(d.getUTCDate()).padStart(2, '0'), m = d.getUTCMonth();
  if (kind === 'mmm') return dd + '-' + MON[m];
  if (kind === 'mmm-yy') return MON[m] + '-' + String(d.getUTCFullYear()).slice(2);
  if (kind === 'week') { const th = Date.UTC(d.getUTCFullYear(), m, d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)), y = new Date(th).getUTCFullYear(); return 'Wk ' + (1 + Math.floor((th - Date.UTC(y, 0, 1)) / 604800000)); }
  return dd + '/' + String(m + 1).padStart(2, '0');
}

// canvas F04 density table: padding, header height, text (px)
const DEN = { compact: ['4px 6px', 24, 11], normal: ['8px 10px', 30, 12.5], roomy: ['14px 18px', 38, 13.5] };
const SHADOW = { none: 'none', soft: '0 10px 24px -14px rgba(0,0,0,.4)', offset: '4px 4px 0 var(--ink)' };
/** DFS-007: format.tile -> the style tokens the tile frame reads (board.css .dshb-tile: --surface, --bd, --sh, --r, --pad, --hd-h, --hd-fs, --fs); {} = the style's own */
export function tileVars(tile) {
  const t = isObj(tile) ? tile : {}, v = {};
  if (t.bg) v['--surface'] = t.bg;
  if (t.border || t.borderWidth != null) { const w = t.borderWidth != null ? t.borderWidth : 1; v['--bd'] = w ? w + 'px solid ' + (t.border || 'var(--line-strong)') : 'none'; }
  if (t.shadow) v['--sh'] = SHADOW[t.shadow];
  if (t.radius != null) v['--r'] = t.radius + 'px';
  if (DEN[t.density]) { const [pad, hd, fs] = DEN[t.density]; Object.assign(v, { '--pad': pad, '--hd-h': hd + 'px', '--hd-fs': fs + 'px', '--fs': fs + 'px' }); }
  return v;
}

/** DFS-006 on a result: a labelled result (bars, slices) sorted and cut to top / bottom N, the rest as "Other (k)"; the other series follow the
 *  first one's labels. A time series (no labels) keeps time order. Points are re-indexed (t = rank), so every form draws the new order. */
export function shapeLabelled(res, fmt, otherLabel = 'Other') {
  const s0 = res && res.series && res.series[0];
  if (!fmt || (!fmt.sort && !fmt.top) || !s0 || !s0.pts.some(p => p.label != null)) return res;
  const rows = sortTop(s0.pts.map(p => ({ label: p.label, value: p.v })), fmt, otherLabel), kept = new Set(rows.filter(r => !r.other).map(r => r.label));
  const other = otherLabel + ' (' + (s0.pts.length - kept.size) + ')';
  const pick = (s) => { const by = new Map(s.pts.map(p => [p.label, p])); return rows.map((r, i) => (r.other ? { t: i, v: s.pts.filter(p => !kept.has(p.label)).reduce((a, p) => a + (+p.v || 0), 0), label: other, other: true } : by.has(r.label) ? { ...by.get(r.label), t: i } : null)).filter(Boolean); };
  return { ...res, series: res.series.map(s => ({ ...s, pts: pick(s) })) };
}
