// F52 Signals, markers and type styles: one definition serves table cells, Gantt bars, bands and the dashboard tiles. Pure data and functions.
//
//   signalFor(signal, value)         the interval a value falls in -> { i, code, color, icon, label } | null
//   markerOf(signal, value)          signalFor + the glyph to draw (a colour dot when the icon is not supported) -> { code, color, glyph, fallback }
//   signalFromRule(rule, o)          a Gantt colour rule (range bands) as a signal with the same colours for every value
//   describeSignal(signal)           the threshold text of the tooltip: "< 1 red · 1 to 5 amber · >= 5 green"
//   validateSignal(signal)           [] or what is wrong (code, order, overlap)
//   signalsOf(ext)                   the signals of a project: the defaults, overridden / extended by ext.F52.signals
//   typesOf(ext) / typeStyle / typeOf / lineCss   the type descriptions (colour, line form, 2D colours, show in 2D) of the six DPH types
//   VIEW_OTHER                       the entries of View > Other
//
// A signal: { code, name, field ('tf' | 'ff' | 'dur' | 'pct' | 'spi' | 'cpi' | ...), intervals: [{ from, to, code, color, icon, fromIncl, toIncl }] }
// Intervals are [from, to) unless fromIncl / toIncl say otherwise; from / to null = unbounded. Order matters: the first interval that holds wins.

export const ICONS = { streetlight: '●', dot: '●', triangle: '▲', triangleDown: '▼', diamond: '◆', square: '■', flag: '⚑', check: '✓', cross: '✗' };
export const ICON_NAMES = Object.keys(ICONS);
const HEX = /^#[0-9a-fA-F]{6}$/;

const above = (v, from, incl) => from == null || (incl === false ? v > from : v >= from);
const below = (v, to, incl) => to == null || (incl ? v <= to : v < to);

export function signalFor(signal, value) {
  if (!signal || value == null || value === '' || !Number.isFinite(+value)) return null;
  const v = +value, list = signal.intervals || [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (above(v, it.from, it.fromIncl) && below(v, it.to, it.toIncl)) return { i, code: it.code || '', color: it.color || '#6B6B6B', icon: it.icon || null, label: it.label || '' };
  }
  return null;
}

/** The glyph of an interval's icon; an icon the target cannot draw (null, unknown) falls back to a colour dot. */
export function markerOf(signal, value) {
  const hit = signalFor(signal, value);
  if (!hit) return null;
  const glyph = hit.icon && ICONS[hit.icon] ? ICONS[hit.icon] : null;
  return { code: hit.code, color: hit.color, glyph: glyph || ICONS.dot, fallback: !glyph, icon: hit.icon, i: hit.i };
}

const fmtNum = (n) => (Math.abs(n) >= 1000 ? String(Math.round(n)) : String(Math.round(n * 1000) / 1000));
/** "< 1 red · 1 to 5 amber · >= 5 green": the thresholds, for the tile tooltip and the editor. */
export function describeSignal(signal, colorName = (c) => c) {
  return (signal.intervals || []).map(it => {
    const lo = it.from == null, hi = it.to == null;
    const range = lo && hi ? 'any' : lo ? (it.toIncl ? '<= ' : '< ') + fmtNum(it.to) : hi ? (it.fromIncl === false ? '> ' : '>= ') + fmtNum(it.from) : fmtNum(it.from) + ' to ' + fmtNum(it.to);
    return range + ' ' + (it.code ? it.code + ' ' : '') + colorName(it.color);
  }).join(' · ');
}

/** What is wrong with a signal, in words ([] = fine): a code, at least one interval, valid colours, from < to, no value claimed twice. */
export function validateSignal(sig) {
  const e = [];
  if (!sig || !/^[A-Za-z][A-Za-z0-9_]{1,31}$/.test(sig.code || '')) e.push('code: 2 to 32 letters, digits or _, starting with a letter');
  const list = (sig && sig.intervals) || [];
  if (!list.length) e.push('at least one interval');
  list.forEach((it, i) => {
    if (it.color && !HEX.test(it.color)) e.push('interval ' + (i + 1) + ': colour must be #rrggbb');
    if (it.from != null && it.to != null && !(+it.from < +it.to || (+it.from === +it.to && it.fromIncl !== false && it.toIncl))) e.push('interval ' + (i + 1) + ': from must be below to');
  });
  // overlap: probe the middle of every pair and the boundary values; a value matched by two intervals is a conflict
  const pts = new Set();
  for (const it of list) for (const b of [it.from, it.to]) if (b != null) { pts.add(+b); pts.add(+b + 1e-6); pts.add(+b - 1e-6); }
  for (const p of pts) {
    const n = list.filter(it => above(p, it.from, it.fromIncl) && below(p, it.to, it.toIncl)).length;
    if (n > 1) { e.push('intervals overlap around ' + fmtNum(p)); break; }
  }
  return e;
}

/**
 * A Gantt colour rule (kind 'range', bands { max, color, label }, "value <= max") as a signal that gives every value the same colour:
 * band i holds (previous max, max]. field = the rule's field. o = { code, name }.
 */
export function signalFromRule(rule, o = {}) {
  if (!rule || rule.kind !== 'range') return null;
  const intervals = []; let prev = null;
  rule.bands.forEach((b, i) => {
    const max = b.max == null || b.max === Infinity ? null : b.max;
    intervals.push({ from: prev, to: max, fromIncl: false, toIncl: true, code: String.fromCharCode(65 + (i % 26)), color: b.color, icon: 'streetlight', label: b.label || '' });
    prev = max;
  });
  return { code: o.code || 'SIG_' + String(rule.field || 'rule').toUpperCase(), name: o.name || 'Gantt colour rule: ' + rule.field, field: rule.field, intervals };
}

export const DEFAULT_SIGNALS = [
  { code: 'SIG_TF', name: 'Total float', field: 'tf', unit: 'wd', intervals: [
    { from: null, to: 1, code: 'R', color: '#C2410C', icon: 'streetlight', label: 'critical' },
    { from: 1, to: 5, code: 'A', color: '#E0A02D', icon: 'streetlight', label: 'near critical' },
    { from: 5, to: null, code: 'G', color: '#2F6B4F', icon: 'streetlight', label: 'float' }] },
  { code: 'SIG_FIN', name: 'Finish margin to the deadline', field: 'margin', unit: 'wd', intervals: [
    { from: null, to: 0, code: 'R', color: '#C2410C', icon: 'streetlight', label: 'deadline missed' },
    { from: 0, to: 5, code: 'A', color: '#E0A02D', icon: 'streetlight', label: 'tight' },
    { from: 5, to: null, code: 'G', color: '#2F6B4F', icon: 'streetlight', label: 'margin' }] },
  { code: 'SIG_COST', name: 'Cost against budget', field: 'costRatio', intervals: [
    { from: null, to: 1, toIncl: true, code: 'G', color: '#2F6B4F', icon: 'streetlight', label: 'within budget' },
    { from: 1, fromIncl: false, to: 1.05, toIncl: true, code: 'A', color: '#E0A02D', icon: 'streetlight', label: 'over by up to 5 %' },
    { from: 1.05, fromIncl: false, to: null, code: 'R', color: '#C2410C', icon: 'streetlight', label: 'over by more than 5 %' }] },
  { code: 'SIG_SPI', name: 'Schedule performance index', field: 'spi', intervals: [
    { from: null, to: 0.9, code: 'R', color: '#C2410C', icon: 'streetlight', label: 'behind' },
    { from: 0.9, to: 1, code: 'A', color: '#E0A02D', icon: 'streetlight', label: 'slightly behind' },
    { from: 1, to: null, code: 'G', color: '#2F6B4F', icon: 'streetlight', label: 'on or ahead' }] },
  { code: 'SIG_CPI', name: 'Cost performance index', field: 'cpi', intervals: [
    { from: null, to: 0.9, code: 'R', color: '#C2410C', icon: 'streetlight', label: 'over cost' },
    { from: 0.9, to: 1, code: 'A', color: '#E0A02D', icon: 'streetlight', label: 'slightly over' },
    { from: 1, to: null, code: 'G', color: '#2F6B4F', icon: 'streetlight', label: 'on or under' }] },
  { code: 'SIG_SP', name: 'Success probability', field: 'sp', intervals: [
    { from: null, to: 0.7, code: 'R', color: '#C2410C', icon: 'streetlight', label: 'unlikely' },
    { from: 0.7, to: 0.85, code: 'A', color: '#E0A02D', icon: 'streetlight', label: 'uncertain' },
    { from: 0.85, to: null, code: 'G', color: '#2F6B4F', icon: 'streetlight', label: 'likely' }] },
  { code: 'SIG_BUF', name: 'Buffer consumption', field: 'buffer', intervals: [
    { from: null, to: 0.33, code: 'G', color: '#2F6B4F', icon: 'streetlight', label: 'plenty left' },
    { from: 0.33, to: 0.67, code: 'A', color: '#E0A02D', icon: 'streetlight', label: 'half used' },
    { from: 0.67, to: null, code: 'R', color: '#C2410C', icon: 'streetlight', label: 'nearly gone' }] },
  // the reference signal of the Spider workbook: 1 M yellow, 2 S green, 3 C red, 4 I blue (a coded user field takes the value 1..4)
  { code: 'COD_SIG01', name: 'Coded status (reference)', field: 'user', intervals: [
    { from: 1, to: 2, code: 'M', color: '#D9A400', icon: 'streetlight', label: 'M' },
    { from: 2, to: 3, code: 'S', color: '#2F6B4F', icon: 'streetlight', label: 'S' },
    { from: 3, to: 4, code: 'C', color: '#C2410C', icon: 'streetlight', label: 'C' },
    { from: 4, to: 5, code: 'I', color: '#3E7CB1', icon: 'streetlight', label: 'I' }] },
];

/** code -> signal: the defaults, then the project's own (ext.F52.signals) overriding by code or adding. */
export function signalsOf(ext) {
  const out = {};
  for (const s of DEFAULT_SIGNALS) out[s.code] = s;
  const mine = ext && ext.F52 && Array.isArray(ext.F52.signals) ? ext.F52.signals : [];
  for (const s of mine) if (s && s.code && validateSignal(s).length === 0) out[s.code] = s;
  return out;
}

// ------------------------------------------------------------------ types
export const DPH_TYPES = ['Duration', 'Productivity', 'Hammock', 'Milestone', 'Switch', 'Trigger'];
export const LINE_FORMS = ['solid', 'dashed', 'dotted', 'dashdot', 'bracket', 'diamond'];
export const DEFAULT_TYPES = {
  Duration: { name: 'Duration', desc: 'Fixed duration activity', color: '#3F76A6', line: 'solid', color2d1: '#E8E4DC', color2d2: '#F0F0F0', show2d: false },
  Productivity: { name: 'Productivity', desc: 'Duration from volume / productivity', color: '#3E7A4F', line: 'solid', color2d1: '#E8E4DC', color2d2: '#9DC3A5', show2d: true },
  Hammock: { name: 'Hammock', desc: 'Spans its neighbours', color: '#B08CD8', line: 'bracket', color2d1: '#E8E4DC', color2d2: '#F0F0F0', show2d: false },
  Milestone: { name: 'Milestone', desc: 'Zero duration', color: '#171717', line: 'diamond', color2d1: '#E8E4DC', color2d2: '#F0B8A8', show2d: true },
  Switch: { name: 'Switch', desc: 'On/off branch', color: '#C88A2D', line: 'dashdot', color2d1: '#E8E4DC', color2d2: '#E8D3A0', show2d: true },
  Trigger: { name: 'Trigger', desc: 'Starts another activity', color: '#B4451F', line: 'dotted', color2d1: '#E8E4DC', color2d2: '#F0B8A8', show2d: true },
};

/** The six DPH type descriptions with the project's edits (ext.F52.types[type] = a partial row) applied; bad values are ignored. */
export function typesOf(ext) {
  const mine = (ext && ext.F52 && ext.F52.types) || {}, out = {};
  for (const t of DPH_TYPES) {
    const d = DEFAULT_TYPES[t], m = mine[t] || {};
    out[t] = {
      ...d,
      desc: typeof m.desc === 'string' ? m.desc.slice(0, 120) : d.desc,
      color: HEX.test(m.color) ? m.color.toUpperCase() : d.color,
      line: LINE_FORMS.includes(m.line) ? m.line : d.line,
      color2d1: HEX.test(m.color2d1) ? m.color2d1.toUpperCase() : d.color2d1,
      color2d2: HEX.test(m.color2d2) ? m.color2d2.toUpperCase() : d.color2d2,
      show2d: typeof m.show2d === 'boolean' ? m.show2d : d.show2d,
    };
  }
  return out;
}
/** The DPH type of an activity: its own type when set (a.type, the activity-types screen), else Milestone for zero duration, Hammock for a LOE span, Duration. */
export function typeOf(a) {
  if (a && DPH_TYPES.includes(a.type)) return a.type;
  if (a && a.kind === 'LOE') return 'Hammock';
  if (a && a.dur === 0) return 'Milestone';
  return 'Duration';
}
export const typeStyle = (types, a) => types[typeOf(a)] || DEFAULT_TYPES.Duration;

/**
 * The colour a bar of this activity takes from its type. A colour the user set in the types table wins; otherwise Duration follows the
 * project's normal bar colour and Hammock its hammock colour (the F07 palette, so the Gantt looks as before), the other types their default.
 */
export function typeColor(ext, a, pal) {
  const t = typeOf(a), mine = ext && ext.F52 && ext.F52.types && ext.F52.types[t];
  if (mine && HEX.test(mine.color)) return mine.color.toUpperCase();
  if (t === 'Duration') return pal.normal;
  if (t === 'Hammock') return pal.hammock;
  return DEFAULT_TYPES[t].color;
}
/** The line form of the type on the Gantt: only a form the user chose (a bracket or a diamond needs the 2D / LOB view), solid otherwise. */
export function ganttLine(ext, a) {
  const t = typeOf(a), mine = ext && ext.F52 && ext.F52.types && ext.F52.types[t];
  return mine && LINE_FORMS.includes(mine.line) && mine.line !== 'diamond' ? mine.line : 'solid';
}

/** CSS for a bar drawn in a line form: solid fill, dashed / dotted / dash-dot as a pale fill with that outline, bracket as an open span. */
export function lineCss(line, color) {
  const pale = color + '33';
  switch (line) {
    case 'dashed': return 'background:' + pale + '; border:1.5px dashed ' + color + '; box-sizing:border-box;';
    case 'dotted': return 'background:' + pale + '; border:1.5px dotted ' + color + '; box-sizing:border-box;';
    case 'dashdot': return 'background:' + pale + '; border:1.5px dashed ' + color + '; border-style:dashed dotted; box-sizing:border-box;';
    case 'bracket': return 'background:transparent; border:2px solid ' + color + '; border-bottom:none; box-sizing:border-box;';
    default: return 'background:' + color + ';';
  }
}

/** View > Other: what each entry opens (built) or the story that will build it (open). */
export const VIEW_OTHER = [
  { id: 'layouts', built: true, opens: 'gantt-layouts', story: 'SP-AA-25' },
  { id: 'userfields', built: false, story: 'SP-12-02' },
  { id: 'markers', built: true, opens: 'F52:signals', story: 'SP-12-06' },
  { id: 'signals', built: true, opens: 'F52:signals', story: 'SP-05-27' },
  { id: 'books', built: false, story: 'SP-13-01' },
  { id: 'variance', built: true, opens: 'forensics', story: 'SP-AA-25' },
  { id: 'types', built: true, opens: 'F52:types', story: 'SP-13-03' },
  { id: 'logbook', built: true, opens: 'audit-log', story: 'SP-AA-25' },
  { id: 'undo', built: true, opens: 'undo', story: 'SP-AA-25' },
  { id: 'statistic', built: false, story: 'SP-AA-25' },
  { id: 'areas', built: false, story: 'SP-AA-25' },
];

// ---------------------------------------------------------------- marker export as SVG (shapes, so a viewer without the font still shows them)
const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The SVG shape of a marker icon centred at (cx, cy), size r; flag, check and cross are drawn as paths. */
function shape(icon, cx, cy, r, color) {
  const a = `data-marker="${esc(icon || 'dot')}" fill="${color}"`;
  switch (icon) {
    case 'triangle': return `<polygon ${a} points="${cx},${cy - r} ${cx + r},${cy + r} ${cx - r},${cy + r}"/>`;
    case 'triangleDown': return `<polygon ${a} points="${cx - r},${cy - r} ${cx + r},${cy - r} ${cx},${cy + r}"/>`;
    case 'diamond': return `<polygon ${a} points="${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}"/>`;
    case 'square': return `<rect ${a} x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}"/>`;
    case 'flag': return `<path ${a} d="M${cx - r},${cy - r} L${cx - r},${cy + r} M${cx - r},${cy - r} L${cx + r},${cy - r / 2} L${cx - r},${cy}" stroke="${color}" stroke-width="2"/>`;
    case 'check': return `<path ${a} d="M${cx - r},${cy} L${cx - r / 3},${cy + r} L${cx + r},${cy - r}" fill="none" stroke="${color}" stroke-width="2.4"/>`;
    case 'cross': return `<path ${a} d="M${cx - r},${cy - r} L${cx + r},${cy + r} M${cx + r},${cy - r} L${cx - r},${cy + r}" fill="none" stroke="${color}" stroke-width="2.4"/>`;
    default: return `<circle ${a} cx="${cx}" cy="${cy}" r="${r}"/>`; // dot, streetlight, an icon the file cannot draw: a colour dot
  }
}
/** rows: [{ id, name, tf, m }] with m = markerOf(...) or null -> the SVG text of the marker table (one line per activity) */
export function markersSvg(rows, { title = '' } = {}) {
  const lh = 24, top = title ? 40 : 14, W = 520, H = top + rows.length * lh + 10;
  const lines = rows.map((r, i) => {
    const y = top + i * lh;
    return `<text x="12" y="${y + 4}" font-family="monospace" font-size="12" font-weight="700" fill="#171717">${esc(r.id)}</text>`
      + `<text x="70" y="${y + 4}" font-family="sans-serif" font-size="12" fill="#404040">${esc(r.name)}</text>`
      + `<text x="${W - 120}" y="${y + 4}" font-family="monospace" font-size="12" text-anchor="end" fill="#636363">${r.tf == null ? '' : esc(r.tf)}</text>`
      + (r.m ? shape(r.m.icon, W - 90, y, 6, r.m.color) + `<text x="${W - 76}" y="${y + 4}" font-family="sans-serif" font-size="12" fill="${r.m.color}">${esc(r.m.code)}</text>` : '');
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#FFFFFF"/>`
    + (title ? `<text x="12" y="24" font-family="sans-serif" font-size="14" font-weight="700" fill="#171717">${esc(title)}</text>` : '') + lines + '</svg>';
}
