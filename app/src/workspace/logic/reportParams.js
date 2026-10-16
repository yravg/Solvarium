// F47 report parameters (Spider help: Properties of Report parameters, Properties of Report formula parameter). A parameter is one line of a parameter report:
// the spend (cost or hours) of the plan, of the baseline version or of a compared version, per period, with its own name, type, cumulative, summarize and column width.
//   type            Total = running total; Consumption = what is spent in the period (this model has no income data, so the help's third type, Income, is not offered)
//   cumulative      Use template (the report's Cumulative), Yes, No
//   summarize       Use template, Yes, No: with a cumulative line, add what was spent before the first period to every cell
//   formula         a line computed from the lines above it by name (P1, P2 ...): + - * / and brackets; a division by zero gives 0; a bad formula shows its error and zeros
// ASSUMED (the help does not say): a formula reads only lines above it (no cycles); the formula is applied per period to the plain consumption, then its own cumulative applies;
// the per-parameter calendar, Include actual / plan, Overtime only, ALAP, Demand and Loan interest need data this model does not keep and are not offered; the period is the report's.
// Report parameters wizard (help: Report parameters wizard, Sorting report parameters): a parameter can be limited to chosen resources (materials are resources of type material here),
// `wizardParams` makes one parameter per object and measure, `sortParams` groups the parameters by a sequence of attributes. ASSUMED: cost components, centres, material sets and user fields
// are not offered in the wizard (the plan keeps no per-component rows); sorting leaves formula parameters alone and refuses when there is one (formulas read P1..Pn by position).
// Pure.
import { place } from './reportGrid.js';

export const TYPES = ['consumption', 'total'];
export const TRI = ['tpl', 'yes', 'no'];
export const VERSIONS = ['current', 'baseline', 'compared'];
export const MIN_WIDTH = 40, MAX_WIDTH = 400, DEFAULT_WIDTH = 90, MAX_PARAMS = 20, MAX_OBJECTS = 50;
export const SORT_BY = ['object', 'measure', 'version', 'type'];

const pick = (v, list, d) => (list.includes(v) ? v : d);

export function normalizeParam(p, i = 0) {
  const x = p && typeof p === 'object' ? p : {}, formula = x.kind === 'formula';
  const w = Math.round(Number(x.width));
  return {
    kind: formula ? 'formula' : 'measure', name: String(x.name || '').trim() || 'P' + (i + 1),
    ...(formula ? { formula: String(x.formula || '') } : { measure: x.measure === 'hours' ? 'hours' : 'cost', version: pick(x.version, VERSIONS, 'current'), res: Array.isArray(x.res) ? [...new Set(x.res.map(String))].slice(0, MAX_OBJECTS) : [] }),
    type: pick(x.type, TYPES, 'consumption'), cumulative: pick(x.cumulative, TRI, 'tpl'), summarize: pick(x.summarize, TRI, 'tpl'),
    width: Number.isFinite(w) && w > 0 ? Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, w)) : DEFAULT_WIDTH,
  };
}
export const normalizeParams = (list) => (Array.isArray(list) ? list.slice(0, MAX_PARAMS).map(normalizeParam) : []);

/** the cutoff of this project that is the designated baseline (ref.version = the cutoff's ver), else null */
export function baselineCid(cutoffs, ref) {
  const c = ref && ref.version ? (cutoffs || []).find(x => String(x.ver) === String(ref.version)) : null;
  return c ? c.id : null;
}

// ---- formula: recursive descent over numbers, P<n> and + - * / ( ); nothing else is read, nothing is evaluated as code
function parse(expr, n) {
  const src = String(expr || ''), toks = src.match(/\s*(\d+\.?\d*|\.\d+|P\d+|[-+*/()]|\S)/g);
  if (!src.trim()) return { error: 'empty' };
  let i = 0, err = null;
  const t = toks.map(s => s.trim());
  const peek = () => t[i];
  const prim = () => {
    const k = t[i++];
    if (k === undefined) { err = err || 'syntax'; return { n: 0 }; }
    if (k === '(') { const e = add(); if (t[i++] !== ')') err = err || 'syntax'; return e; }
    if (k === '-') { const e = prim(); return { neg: e }; }
    if (/^\d|^\./.test(k)) return { n: Number(k) };
    if (/^P\d+$/.test(k)) { const j = Number(k.slice(1)); if (j < 1 || j > n) err = err || 'unknown'; return { p: j - 1 }; }
    err = err || 'syntax'; return { n: 0 };
  };
  const mul = () => { let a = prim(); while (peek() === '*' || peek() === '/') { const op = t[i++]; a = { op, a, b: prim() }; } return a; };
  const add = () => { let a = mul(); while (peek() === '+' || peek() === '-') { const op = t[i++]; a = { op, a, b: mul() }; } return a; };
  const tree = add();
  if (i < t.length) err = err || 'syntax';
  return err ? { error: err } : { tree };
}
const calc = (e, vals) => {
  if (e.n !== undefined) return e.n;
  if (e.p !== undefined) return vals[e.p];
  if (e.neg) return -calc(e.neg, vals);
  const a = calc(e.a, vals), b = calc(e.b, vals);
  return e.op === '+' ? a + b : e.op === '-' ? a - b : e.op === '*' ? a * b : b === 0 ? 0 : a / b;
};

/** n = how many lines are above the formula (P1..Pn may be read) -> { ok: true } | { ok: false, error: 'empty' | 'syntax' | 'unknown' } */
export function checkFormula(expr, n) { const r = parse(expr, n); return r.error ? { ok: false, error: r.error } : { ok: true }; }

const valueBefore = (it, d0) => {
  const v = Number(it.value) || 0, days = it.days || [];
  if (!days.length) return it.at != null && it.at < d0 ? v : 0;
  return days.filter(d => d < d0).length * (v / days.length);
};
const sum = (a) => a.reduce((x, y) => x + y, 0);
const cumul = (cells, start) => { let s = start; return cells.map(c => (s += c)); };

/** def = the report definition (cumulative, summarize as the template defaults), params = the lines, itemsFor(version, measure) -> costItems rows, periods = periodGrid periods
 *  -> { labels, lines: [{ id: 'P1', name, kind, cells, total, width, error? }] } */
export function runParams(def, params, itemsFor, periods) {
  const list = normalizeParams(params), raw = [], before = [], lines = [];
  const lo = periods.length ? periods[0].d0 : 0, zero = () => periods.map(() => 0);
  list.forEach((p, i) => {
    let series = zero(), pre = 0, error = null;
    if (p.kind === 'formula') {
      const parsed = parse(p.formula, i);
      if (parsed.error) error = parsed.error;
      else {
        series = periods.map((_, k) => calc(parsed.tree, raw.map(r => r[k])));
        pre = calc(parsed.tree, before);
      }
    } else {
      const items = (itemsFor(p.version, p.measure) || []).filter(it => !p.res.length || p.res.includes(it.res));
      for (const pl of place(items, periods)) series = series.map((x, k) => x + pl.series[k]);
      pre = sum(items.map(it => valueBefore(it, lo)));
    }
    raw.push(series); before.push(pre);
    const tri = (v, d) => (v === 'tpl' ? !!d : v === 'yes');
    const cum = p.type === 'total' || tri(p.cumulative, def.cumulative), sumUp = tri(p.summarize, def.summarize);
    lines.push({ id: 'P' + (i + 1), name: p.name, kind: p.kind, cells: cum ? cumul(series, sumUp ? pre : 0) : series, total: sum(series), width: p.width, ...(error ? { error } : {}) });
  });
  return { labels: periods.map(p => p.label), lines };
}

/** objects = [{ id, name }], o = { measures: ['hours','cost'], type, version, labels: { hours, cost } } -> one parameter per object and measure, object by object */
export function wizardParams(objects, o) {
  const out = [];
  for (const ob of objects || []) for (const m of o.measures || []) out.push(normalizeParam({ name: ob.name + ' ' + ((o.labels || {})[m] || m), measure: m, version: o.version, type: o.type, res: [ob.id] }, out.length));
  return out;
}

/** order = attribute names (SORT_BY) in the order they group; desc reverses the alphabetical order inside each group -> { params } | { error: 'formula' } ; the first attribute is the outer group */
export function sortParams(params, order, desc) {
  const list = normalizeParams(params);
  if (list.some(p => p.kind === 'formula')) return { error: 'formula' };
  const key = (p, a) => (a === 'object' ? p.res.join(',') : String(p[a]));
  const seq = (order || []).filter(a => SORT_BY.includes(a));
  const sign = desc ? -1 : 1;
  return { params: list.map((p, i) => ({ p, i })).sort((x, y) => { for (const a of seq) { const c = key(x.p, a).localeCompare(key(y.p, a)); if (c) return c * sign; } return x.i - y.i; }).map(x => x.p) };
}
