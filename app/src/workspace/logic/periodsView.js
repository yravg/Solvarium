// F-02 (F77 "Cost and material periods"): the cost calculation and the material consumption pivoted by period. Pure; the window prints what this returns.
//   componentPeriods(calc, ctx, o)   cost per component per period (week | month | quarter | year), basis total | planned | actual, phase of each period
//   materialPeriods(model, ctx, o)   consumption per material per period, quantity and cost (quantity x price in force that day)
//   reconcileMaterials(calc, mats)   the cost row fed by materials against the sum of the material costs
//   chartSeries(view, keep)          the components a stacked chart draws (the largest, the rest as one group)
//   periodsCsv(view, o)              the same table as rows for csvOf (c06kit)
// The data date splits the money the way costModel does: before it is actual, from it is planned (costModel.calcModel, bucketSeries).
import { bucketOf, bucketLabel, num, r2 } from './ctx.js';
import { consumptionEvents, normalizeMaterials, priceAt } from './materials.js';

export const PERIODS = ['week', 'month', 'quarter', 'year'];
export const BASES = ['total', 'planned', 'actual'];
const KIND = { week: 'weekly', month: 'monthly', quarter: 'quarterly', year: 'yearly' };
/** ASSUMED: the Spider column limit of the periods report is not documented; more columns than this is refused and the user is asked for a wider period. */
export const MAX_COLS = 104;

/** The span of `days` as the refusal text names it: whole years from a year on, else months (at least 1). */
export const spanOf = (days) => (days >= 365 ? { unit: 'year', n: Math.round(days / 365.25) || 1 } : { unit: 'month', n: Math.max(1, Math.round(days / 30.4)) });

/** The columns of days t0..t1 in `period`: [{ key, label, from, phase: 'actual' | 'split' | 'planned' }], or { error: 'too_fine', n, max }. */
function columns(ctx, t0, t1, period, max) {
  const kind = KIND[period], map = new Map(), order = [];
  for (let t = t0; t <= t1; t++) {
    const b = bucketOf(ctx.startIso, t, kind);
    let c = map.get(b.key);
    if (!c) { c = { key: b.key, label: bucketLabel(b, kind), from: b.from, lo: t, hi: t }; map.set(b.key, c); order.push(c); }
    c.hi = t;
  }
  if (order.length > max) return { error: 'too_fine', n: order.length, max, days: t1 - t0 + 1 };
  const dd = ctx.dd;
  return { cols: order.map(c => ({ key: c.key, label: c.label, from: c.from, phase: c.hi < dd ? 'actual' : c.lo >= dd ? 'planned' : 'split' })), index: new Map(order.map((c, i) => [c.key, i])), kind };
}
const pick = (basis, a, p) => (basis === 'actual' ? a : basis === 'planned' ? p : a + p);
const sum = (a) => a.reduce((s, v) => s + v, 0);
const sumTo = (n, f) => { const out = new Array(n).fill(0); f((i, v) => { out[i] += v; }); return out; };
const cumOf = (arr) => { let s = 0; return arr.map(v => (s += v)); };

/**
 * Cost per component per period. calc = costModel.calcModel result; o = { period, basis, max }.
 * Returns { ok, empty, cols, rows: [{ id, code, name, cells, total }], totals, cum, grand, peak: { label, value } } or { ok: false, error, n, max }.
 */
export function componentPeriods(calc, ctx, o = {}) {
  const period = PERIODS.includes(o.period) ? o.period : 'month', basis = BASES.includes(o.basis) ? o.basis : 'total', max = o.max || MAX_COLS;
  const days = [...calc.daily.keys()];
  if (!days.length) return { ok: true, empty: true, period, basis, cols: [], rows: [], totals: [], cum: [], grand: 0, peak: null, dd: ctx.dd };
  const g = columns(ctx, Math.min(...days), Math.max(...days), period, max);
  if (g.error) return { ok: false, ...g, period, basis };
  const n = g.cols.length, rows = [];
  for (const c of calc.model.components) {
    const mine = calc.lines.filter(l => l.comp === c.id);
    if (!mine.length) continue;
    const cells = sumTo(n, add => { for (const l of mine) for (const [t, v] of l.daily) add(g.index.get(bucketOf(ctx.startIso, t, g.kind).key), pick(basis, t < ctx.dd ? v : 0, t < ctx.dd ? 0 : v)); });
    rows.push({ id: c.id, code: c.code, name: c.name, cells, total: sum(cells) });
  }
  const totals = g.cols.map((_, i) => sum(rows.map(r => r.cells[i]))), grand = sum(totals);
  let pk = 0; totals.forEach((v, i) => { if (v > totals[pk]) pk = i; });
  return { ok: true, empty: false, period, basis, cols: g.cols, rows, totals, cum: cumOf(totals), grand, peak: { label: g.cols[pk].label, value: totals[pk] }, dd: ctx.dd };
}

/**
 * Consumption per material per period (supply is not consumption, so deliveries never count). Basis uses the data date like the cost: before it actual, from it planned.
 * Returns { ok, empty, cols, rows: [{ id, code, name, unit, price, qty, cost, qtyTotal, costTotal }], costTotals, grand } or { ok: false, error, n, max }.
 */
export function materialPeriods(rawModel, ctx, o = {}) {
  const model = normalizeMaterials(rawModel), period = PERIODS.includes(o.period) ? o.period : 'month', basis = BASES.includes(o.basis) ? o.basis : 'total', max = o.max || MAX_COLS;
  const ev = consumptionEvents(model, ctx).filter(e => e.qty > 0 && (basis === 'total' || (basis === 'actual') === (e.t < ctx.dd)));
  if (!ev.length) return { ok: true, empty: true, period, basis, cols: [], rows: [], costTotals: [], grand: 0 };
  const g = columns(ctx, Math.min(...ev.map(e => e.t)), Math.max(...ev.map(e => e.t)), period, max);
  if (g.error) return { ok: false, ...g, period, basis };
  const n = g.cols.length, rows = [];
  for (const mat of model.materials) {
    const mine = ev.filter(e => e.mat === mat.id);
    if (!mine.length) continue;
    const at = (e) => g.index.get(bucketOf(ctx.startIso, e.t, g.kind).key);
    const qty = sumTo(n, add => { for (const e of mine) add(at(e), e.qty); }), cost = sumTo(n, add => { for (const e of mine) add(at(e), e.qty * priceAt(model, mat, e.t, ctx.startIso)); });
    rows.push({ id: mat.id, code: mat.code, name: mat.name, unit: mat.unit, price: num(mat.price), qty, cost, qtyTotal: sum(qty), costTotal: sum(cost) });
  }
  const costTotals = g.cols.map((_, i) => sum(rows.map(r => r.cost[i])));
  return { ok: true, empty: false, period, basis, cols: g.cols, rows, costTotals, grand: sum(costTotals) };
}

/**
 * The cost rows that price materials (entries of kind material) against the material costs. fed = some cost line prices a material.
 * costRow = what the cost model booked for them (rate x quantity), codes = those cost rows; materials = quantity x the price in force; match = within a cent.
 */
export function reconcileMaterials(calc, mats) {
  const fed = calc.lines.filter(l => l.mat), costRow = r2(fed.reduce((s, l) => s + l.total, 0)), materials = r2(mats.grand);
  const codes = [...new Set(fed.map(l => (calc.model.components.find(c => c.id === l.comp) || { code: l.comp }).code))];
  return { fed: fed.length > 0, codes, costRow, materials, diff: r2(costRow - materials), match: Math.abs(costRow - materials) < 0.005 };
}

/** The rows a chart draws: the `keep` largest components by absolute total, the rest summed as one `other` row (null when there is no rest). */
export function chartSeries(view, keep = 4) {
  const order = [...view.rows].sort((a, b) => Math.abs(b.total) - Math.abs(a.total)), top = new Set(order.slice(0, keep).map(r => r.id));
  const shown = view.rows.filter(r => top.has(r.id)), rest = view.rows.filter(r => !top.has(r.id));
  return { shown, other: rest.length ? { n: rest.length, cells: view.cols.map((_, i) => sum(rest.map(r => r.cells[i]))) } : null };
}

/** Rows (for csvOf) of a componentPeriods result (components, Total, Cumulative) or, with o.kind 'qty' | 'cost', of a materialPeriods result. */
export function periodsCsv(view, o = {}) {
  const labels = view.cols.map(c => c.label), R = (a) => a.map(r2);
  if (view.rows.length && view.rows[0].qty) {
    const key = o.kind === 'qty' ? 'qty' : 'cost', tot = o.kind === 'qty' ? 'qtyTotal' : 'costTotal';
    return [['Material', 'Name', 'Unit', 'Price', ...labels, 'Total'], ...view.rows.map(r => [r.code, r.name, r.unit, r.price, ...R(r[key]), r2(r[tot])]),
      ...(key === 'cost' ? [['Total', '', '', '', ...R(view.costTotals), r2(view.grand)]] : [])];
  }
  return [['Component', 'Name', ...labels, 'Total'], ...view.rows.map(r => [r.code, r.name, ...R(r.cells), r2(r.total)]), ['Total', '', ...R(view.totals), r2(view.grand)], ['Cumulative', '', ...R(view.cum), '']];
}
