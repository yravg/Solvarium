// F47 report designer, the numbers: a period grid (day / week / month / quarter / year / custom), a value spread over the working days it is placed
// on, a tabular report (rows grouped by the WBS, group totals, grand total, percent of the grand total, cumulative, a budget column) and a 2D pivot
// (field x period). Pure; no engine call. The cost and hours come from the same assignment rows F11 / F14 show (resModel.readAssignments), placed on
// the working days the plan gives each activity (loading.occupiedDays), spread evenly (loading.costSeries rule). What is not covered is said in the window:
// fixed activity costs are not in the assignment rows, a variable load is spread flat, and the plan is the day-grid CPM on screen.
import { readAssignments, readResources } from './resModel.js';
import { occupiedDays } from './loading.js';

const DAY = 86400000;
export const UNITS = ['day', 'week', 'month', 'quarter', 'year', 'custom'];
export const OBJECTS = ['activities', 'resources', 'costs'];
export const MEASURES = ['cost', 'hours'];
export const MAX_PERIODS = 400;
export const FIELDS = { activities: ['id', 'name', 'wbs', 'od', 'start', 'finish', 'res'], resources: ['id', 'name', 'activities'], costs: ['id', 'name', 'wbs', 'res', 'od'] };
export const DEFAULT_DEF = Object.freeze({
  object: 'activities', fields: ['id', 'name', 'wbs', 'od', 'start', 'finish'], groupBy: 'wbs', level: 0, groupTotals: true, grandTotal: true, pctGrand: false,
  measure: 'cost', cumulative: false, budget: false, unit: 'week', start: null, end: null, custom: [],
  deleteBlankRows: false, deleteBlankCols: false, showTotal: true, showIntermediate: true, totalOnly: false, resType: '', summarize: false, // help: Report Template properties (blank rows / columns, Total and Intermediate columns)
});
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const epochDay = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY) : NaN; };
export const isoOfDay = (d) => new Date(d * DAY).toISOString().slice(0, 10);
const parts = (d) => { const x = new Date(d * DAY); return { y: x.getUTCFullYear(), m: x.getUTCMonth(), day: x.getUTCDate() }; };
const dmy = (d) => { const p = parts(d); return String(p.day).padStart(2, '0') + '-' + MON[p.m] + '-' + String(p.y).slice(2); };
const monthEnd = (y, m) => Math.round(Date.UTC(y, m + 1, 0) / DAY);

/** { start, end } ISO days inclusive, unit, custom: [ISO boundaries], weekStart (0 Sunday .. 6, default 1 Monday)
 *  -> { ok, error: null | 'range' | 'unit' | 'too_many', periods: [{ i, d0, d1 (epoch days, inclusive), from, to (ISO), label }] }; the first and last period are clipped to the range */
export function periodGrid({ start, end, unit, custom = [], weekStart = 1 } = {}) {
  const a = epochDay(start), b = epochDay(end);
  if (!(a <= b)) return { ok: false, error: 'range', periods: [] };
  if (!UNITS.includes(unit)) return { ok: false, error: 'unit', periods: [] };
  const bounds = unit === 'custom' ? [...new Set((custom || []).map(epochDay).filter(x => Number.isFinite(x) && x > a && x <= b))].sort((x, y) => x - y) : [];
  const periods = [];
  for (let d = a; d <= b;) {
    const p = parts(d);
    let e;
    if (unit === 'day') e = d;
    else if (unit === 'week') e = d - (((d + 4) % 7) - weekStart + 7) % 7 + 6;
    else if (unit === 'month') e = monthEnd(p.y, p.m);
    else if (unit === 'quarter') e = monthEnd(p.y, Math.floor(p.m / 3) * 3 + 2);
    else if (unit === 'year') e = monthEnd(p.y, 11);
    else { const nx = bounds.find(x => x > d); e = nx != null ? nx - 1 : b; }
    // a week or a month started before the range: its first period begins at the range start (d), its end is the calendar end
    e = Math.min(e, b);
    const label = unit === 'month' ? MON[p.m] + ' ' + String(p.y).slice(2) : unit === 'quarter' ? 'Q' + (Math.floor(p.m / 3) + 1) + ' ' + p.y : unit === 'year' ? String(p.y) : dmy(d);
    periods.push({ i: periods.length, d0: d, d1: e, from: isoOfDay(d), to: isoOfDay(e), label });
    if (periods.length > MAX_PERIODS) return { ok: false, error: 'too_many', periods: [] };
    d = e + 1;
  }
  return { ok: true, error: null, periods };
}

// index of the period holding day d (binary search over contiguous periods), -1 outside the grid
function locate(periods, d) {
  let lo = 0, hi = periods.length - 1;
  while (lo <= hi) { const mid = (lo + hi) >> 1, p = periods[mid]; if (d < p.d0) hi = mid - 1; else if (d > p.d1) lo = mid + 1; else return mid; }
  return -1;
}

/** item { value, days: [epoch day], at } -> { series (value per period), outside (value on days beyond the grid), unplaced (a value with no day to sit on) }.
 *  An even share on each day; no days: the whole value on `at` (a milestone with a cost). Series + outside = value, always. */
export function spread(item, periods) {
  const series = periods.map(() => 0), v = Number(item.value) || 0, days = item.days || [];
  let outside = 0;
  if (!days.length) {
    if (item.at == null) return { series, outside: 0, unplaced: v !== 0 };
    const i = locate(periods, item.at);
    if (i < 0) outside = v; else series[i] = v;
    return { series, outside, unplaced: false };
  }
  const per = v / days.length;
  for (const d of days) { const i = locate(periods, d); if (i < 0) outside += per; else series[i] += per; }
  return { series, outside, unplaced: false };
}
export const place = (items, periods) => items.map(it => ({ ...it, ...spread(it, periods) }));

/** One item per assignment of the plan on screen: the cost (or the hours) of an assignment placed on the working days of its activity.
 *  cpm = the day-grid solve ({ S }), day0 = the epoch day of project day 0. -> [{ key, act, name, wbs, res, resName, ro, value, days, at, dur, s, f }] */
export function costItems(project, cpm, day0, { measure = 'cost' } = {}) {
  const byAct = new Map(project.activities.map(a => [a.id, a]));
  const resList = readResources(project), order = new Map(resList.map((r, i) => [r.id, i])), typeOf = new Map(resList.map(r => [r.id, r.type]));
  const out = [];
  for (const r of readAssignments(project).rows) {
    const a = byAct.get(r.act), S = cpm && cpm.S ? cpm.S[r.act] : undefined;
    const days = a && S !== undefined ? occupiedDays(project, a, S, a.dur, cpm.pieces).map(t => day0 + t) : [];
    const s = days.length ? days[0] : S !== undefined ? day0 + S : null, f = days.length ? days[days.length - 1] : s;
    out.push({ key: r.key, act: r.act, name: r.actName, wbs: (a && a.wbs) || '', res: r.code, resName: r.name, rtype: typeOf.get(r.code) || '', ro: order.has(r.code) ? order.get(r.code) : 1e6, value: measure === 'hours' ? r.hours : r.cost,
      days, at: S !== undefined ? day0 + S : null, dur: a ? a.dur : 0, s, f });
  }
  return out;
}

/** the first `level` parts of a WBS path (' / ' separated); level 0 = the whole path; no WBS = '(none)' */
export function wbsLevel(path, level) {
  const p = String(path || '').trim();
  if (!p) return '(none)';
  return level > 0 ? p.split(' / ').slice(0, level).join(' / ') : p;
}

const sumSeries = (a, b) => a.map((x, i) => x + b[i]);

/** placed items -> report rows [{ key, id, name, group, f (every field of the object), series, budget }]; budget = the value in full, whatever the range */
export function rowsOf(object, placed, { groupBy = 'none', level = 0 } = {}) {
  const grp = (it) => (groupBy === 'wbs' ? wbsLevel(it.wbs, level) : '');
  const iso = (d) => (d == null ? '' : isoOfDay(d));
  const map = new Map();
  for (const it of placed) {
    let key;
    if (object === 'costs') key = it.key; else if (object === 'resources') key = it.res + '\u0000' + grp(it); else key = it.act + '\u0000' + grp(it);
    let r = map.get(key);
    if (!r) {
      r = { key, group: grp(it), series: it.series.map(() => 0), budget: 0, ro: it.ro, acts: new Set(), res: [], s: null, f: null, _it: it };
      map.set(key, r);
    }
    r.series = sumSeries(r.series, it.series); r.budget += it.value; r.acts.add(it.act);
    if (!r.res.includes(it.res)) r.res.push(it.res);
    if (it.s != null && (r.s == null || it.s < r.s)) r.s = it.s;
    if (it.f != null && (r.f == null || it.f > r.f)) r.f = it.f;
  }
  let rows = [...map.values()].map(r => {
    const it = r._it;
    if (object === 'resources') return { key: it.res + (r.group ? '\u0000' + r.group : ''), id: it.res, name: it.resName, group: r.group, f: { id: it.res, name: it.resName, activities: r.acts.size }, series: r.series, budget: r.budget, ro: r.ro };
    if (object === 'costs') return { key: r.key, id: it.act + ' / ' + it.res, name: it.name + ' · ' + it.resName, group: r.group, f: { id: it.act, name: it.name, wbs: it.wbs, res: it.res, od: it.dur }, series: r.series, budget: r.budget, ro: r.ro };
    return { key: r.key, id: it.act, name: it.name, group: r.group, f: { id: it.act, name: it.name, wbs: it.wbs, od: it.dur, start: iso(r.s), finish: iso(r.f), res: r.res.join(', ') }, series: r.series, budget: r.budget, ro: r.ro };
  });
  if (object === 'resources') rows = rows.map((r, i) => ({ r, i })).sort((x, y) => (x.r.ro - y.r.ro) || (x.i - y.i)).map(x => x.r);
  return rows;
}

const cumul = (cells) => { let s = 0; return cells.map(c => (s += c)); };

/** rows + periods + def -> { labels, lines }. line = { kind: 'group' | 'row' | 'groupTotal' | 'grand', key, label, f?, cells, total, budget?, pct? }.
 *  cells are per period (running totals when def.cumulative); total is the sum inside the range; budget is the value in full (def.budget);
 *  pct is the share of the grand total (def.pctGrand). */
export function tabulate(rows, periods, def) {
  const D = { ...DEFAULT_DEF, ...def }, n = periods.length, zero = () => new Array(n).fill(0);
  const tot = (s) => s.reduce((a, b) => a + b, 0);
  const grandSeries = rows.reduce((a, r) => sumSeries(a, r.series), zero()), grandTotal = tot(grandSeries), grandBudget = rows.reduce((a, r) => a + r.budget, 0);
  const mk = (kind, key, label, series, budget, extra = {}) => ({ kind, key, label, ...extra, cells: D.cumulative ? cumul(series) : series, total: tot(series),
    ...(D.budget ? { budget } : {}), ...(D.pctGrand && grandTotal > 0 ? { pct: tot(series) / grandTotal * 100 } : {}) });
  const lines = [];
  const groups = [];
  if (D.groupBy === 'wbs') { for (const r of rows) { const g = r.group || '(none)'; let x = groups.find(y => y.name === g); if (!x) groups.push(x = { name: g, rows: [] }); x.rows.push(r); } } else groups.push({ name: null, rows });
  for (const g of groups) {
    if (g.name != null) lines.push({ kind: 'group', key: g.name, label: g.name, cells: null });
    for (const r of g.rows) lines.push(mk('row', r.key, r.name, r.series, r.budget, { f: r.f, id: r.id }));
    if (g.name != null && D.groupTotals) lines.push(mk('groupTotal', g.name, g.name, g.rows.reduce((a, r) => sumSeries(a, r.series), zero()), g.rows.reduce((a, r) => a + r.budget, 0)));
  }
  if (D.grandTotal || D.totalOnly) lines.push(mk('grand', 'grand', 'Grand total', grandSeries, grandBudget));
  return shape({ labels: periods.map(p => p.label), lines }, D);
}

// the Report Template switches that cut the table after it is built: Total only, Delete blank rows / columns, Intermediate values and Total columns
function shape(rep, D) {
  let { labels, lines } = rep;
  if (D.totalOnly) lines = lines.filter(l => l.kind === 'grand');
  if (D.deleteBlankRows) lines = lines.filter(l => l.kind !== 'row' || l.total !== 0 || (l.cells || []).some(c => c !== 0));
  if (D.deleteBlankCols || !D.showIntermediate) {
    const keep = labels.map((_, i) => D.showIntermediate && (!D.deleteBlankCols || lines.some(l => l.cells && l.cells[i] !== 0)));
    labels = labels.filter((_, i) => keep[i]);
    lines = lines.map(l => (l.cells ? { ...l, cells: l.cells.filter((_, i) => keep[i]) } : l));
  }
  if (!D.showTotal) lines = lines.map(l => { if (!l.cells) return l; const { total, ...rest } = l; return rest; });
  return { labels, lines };
}

/** def + placed items + periods -> the tabular report */
export const report = (def, placed, periods) => tabulate(rowsOf(def.object, def.resType ? placed.filter(it => it.rtype === def.resType) : placed, { groupBy: def.groupBy, level: def.level }), periods, def);

const cents = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : '');
/** the tabular report as sheet rows (XLSX / CSV): header = the chosen fields, one column per period, Total, then Budget and the percent when asked.
 *  L = { fields: { id: 'ID', ... }, total, grand, budget, pct, groupTotal: (name) => text } for the words; the first column of a group, total or grand line holds its label. */
export function tableRows(rep, def, L = {}) {
  const D = { ...DEFAULT_DEF, ...def }, fields = D.fields.length ? D.fields : FIELDS[D.object].slice(0, 1), fl = (k) => (L.fields && L.fields[k]) || k;
  const head = [...fields.map(fl), ...rep.labels, ...(D.showTotal ? [L.total || 'Total'] : []), ...(D.budget ? [L.budget || 'Budget'] : []), ...(D.pctGrand ? [L.pct || '% of grand total'] : [])];
  const pad = (n) => new Array(Math.max(0, n)).fill('');
  const rows = [head];
  for (const l of rep.lines) {
    if (l.kind === 'group') { rows.push([l.label, ...pad(head.length - 1)]); continue; }
    const lead = l.kind === 'row' ? fields.map(k => (l.f && l.f[k] != null ? l.f[k] : '')) : [l.kind === 'grand' ? (L.grand || 'Grand total') : (L.groupTotal ? L.groupTotal(l.label) : 'Total ' + l.label), ...pad(fields.length - 1)];
    rows.push([...lead, ...l.cells.map(cents), ...(D.showTotal ? [cents(l.total)] : []), ...(D.budget ? [cents(l.budget)] : []), ...(D.pctGrand ? [cents(l.pct)] : [])]);
  }
  return rows;
}
/** the 2D pivot as sheet rows: header (L.row, the periods, L.total), one row per line, a closing total row */
export function pivotRows(pv, L = {}) {
  return [[L.row || '', ...pv.labels, L.total || 'Total'], ...pv.rows.map(r => [r.label, ...r.cells.map(cents), cents(r.total)]), [L.total || 'Total', ...pv.colTotals.map(cents), cents(pv.grand)]];
}

/** 2D report: one row per resource / WBS level / activity, one column per period. -> { labels, rows: [{ key, label, cells, total }], colTotals, grand, outside } */
export function pivot2d(placed, periods, { rowBy = 'res', level = 0 } = {}) {
  const map = new Map();
  for (const it of placed) {
    const key = rowBy === 'res' ? it.res : rowBy === 'act' ? it.act : wbsLevel(it.wbs, level);
    const label = rowBy === 'res' ? it.resName : rowBy === 'act' ? it.name : key;
    let r = map.get(key);
    if (!r) map.set(key, r = { key, label, cells: periods.map(() => 0), ro: it.ro });
    r.cells = sumSeries(r.cells, it.series);
  }
  let rows = [...map.values()];
  if (rowBy === 'res') rows = rows.map((r, i) => ({ r, i })).sort((x, y) => (x.r.ro - y.r.ro) || (x.i - y.i)).map(x => x.r);
  rows = rows.map(r => ({ key: r.key, label: r.label, cells: r.cells, total: r.cells.reduce((a, b) => a + b, 0) }));
  const colTotals = periods.map((_, i) => rows.reduce((a, r) => a + r.cells[i], 0));
  return { labels: periods.map(p => p.label), rows, colTotals, grand: colTotals.reduce((a, b) => a + b, 0), outside: placed.reduce((a, it) => a + (it.outside || 0), 0) };
}
