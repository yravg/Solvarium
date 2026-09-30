// F11 ribbon analyzer: the project's metric scheme evaluated per column of one axis
// (WBS level 1, period, or revision). Same metrics, same bands, only the population is sliced.
import { wdBetween } from '../../engine/engine.js';
import { defOf, evaluate, bandOf } from './metrics.js';
import { dayFmt } from './schedule.js';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Calendar date of a schedule day (days counted from startDate). */
function dateOf(startDate, day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDate || '');
  if (!m || day == null) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + day));
}

/** A slice of the schedule: only `ids` activities, links into them. Project-wide facts stay. */
export function sliceOf(s, ids) {
  const keep = new Set(ids);
  return { ...s, acts: s.acts.filter(a => keep.has(a.id)), links: s.links.filter(l => keep.has(l.to)), _rows: null, slice: true };
}

/** Deepest WBS level in the schedule (WBS paths are 'L1 / L2 / …'). */
export const wbsDepth = (s) => Math.max(1, ...s.acts.map(a => (a.wbs ? String(a.wbs).split(' / ').length : 1)));
export const PERIODS = ['auto', 'month', 'quarter', 'half', 'year'];
const PERIOD_MONTHS = { month: 1, quarter: 3, half: 6, year: 12 };

/** Columns of one axis: [{ key, lbl, sub, ids }]. Period = month of finish by default (half-years past 8 months);
 * `period` fixes the size (month, quarter, half, year). `wbsLevel` groups the WBS axis at that depth (1 = top). */
export function columnsOf(s, axis, { startDate, rev, revs, wbsLevel = 1, period = 'auto' } = {}) {
  if (axis === 'period') {
    const fin = a => (a.aF != null ? a.aF : a.ef);
    const ds = s.acts.map(a => [a, dateOf(startDate, fin(a))]).filter(x => x[1]);
    const months = new Set(ds.map(([, d]) => d.getUTCFullYear() * 12 + d.getUTCMonth()));
    const m = PERIOD_MONTHS[period] || (months.size > 8 ? 6 : 1), per = 12 / m;
    const keyOf = d => d.getUTCFullYear() * per + Math.floor(d.getUTCMonth() / m);
    const lblOf = k => { const y = Math.floor(k / per), i = k % per; return m === 1 ? MON[i] + ' ' + y : m === 3 ? 'Q' + (i + 1) + ' ' + y : m === 6 ? 'H' + (i + 1) + ' ' + y : String(y); };
    const by = new Map();
    for (const [a, d] of ds) { const k = keyOf(d); if (!by.has(k)) by.set(k, []); by.get(k).push(a); }
    return [...by.keys()].sort((x, y) => x - y).map(k => colOf(k, lblOf(k), by.get(k), 'finishing'));
  }
  // Revision axis: one column per saved version of the project (each its own schedule), else this revision alone.
  if (axis === 'revision') return revs && revs.length ? revs.map(r => ({ ...colOf(r.key, r.lbl, r.s.acts, 'in the file'), s: r.s })) : [colOf('rev', rev || 'this revision', s.acts, 'in the file')];
  const lv = Math.max(1, Math.min(wbsLevel | 0 || 1, wbsDepth(s)));
  const nodeOf = a => (lv === 1 ? a.wbs1 : (a.wbs ? String(a.wbs).split(' / ').slice(0, lv).join(' / ') : a.wbs1));
  const nodes = [...new Set(s.acts.map(nodeOf))];
  return nodes.map((name, i) => colOf(name, (lv === 1 ? '1.' + (i + 1) + ' ' : '') + name, s.acts.filter(a => nodeOf(a) === name)));
}
function colOf(key, lbl, xs, what) {
  const open = xs.filter(a => a.incomplete).length;
  return { key, lbl, ids: xs.map(a => a.id), sub: xs.length + ' acts · ' + (what ? what + ' · ' : '') + (open ? open + ' open' : 'all done') };
}

// A column with nothing to scan shows "—": no denominator rows, or (count metrics) no rows in the base population.
const POP = 'incomplete AND normal';
function population(def) {
  if (def.denominator) return def.denominator;
  if (def.scope === 'links') return 'succ_incomplete';
  return def.filter && def.filter.startsWith(POP) ? POP : null;
}

/** Evaluate one metric on one slice. Returns { result pass|warn|fail|info|n/c|empty, text, num, den, ids, why }. */
export function cellOf(def, sl, full) {
  if (def.special) {
    if (!sl.slice) return evaluate(def, full);
    if (def.special !== 'finish_var') return { result: 'empty', text: '—', ids: [], why: 'project-level metric' };
    const whole = evaluate(def, full);
    if (whole.result === 'n/c') return whole;
    // Column finish variance: latest forecast finish vs latest baseline finish of the column.
    const xs = sl.acts.filter(a => a.blF != null && (a.aF != null || a.ef != null));
    if (!xs.length) return { result: 'empty', text: '—', ids: [], why: 'no baseline finish in the column' };
    const f = Math.max(...xs.map(a => (a.aF != null ? a.aF : a.ef))), b = Math.max(...xs.map(a => a.blF));
    const v = f >= b ? wdBetween(full.defCal, b, f) : -wdBetween(full.defCal, f, b);
    return { value: v, num: v, result: bandOf(def, v), text: (v > 0 ? '+' : '') + v, ids: v > 0 ? xs.filter(a => (a.aF != null ? a.aF : a.ef) > a.blF).map(a => a.id) : [] };
  }
  const ev = evaluate(def, sl);
  if (ev.result === 'n/c' && ev.den === 0) return { ...ev, result: 'empty' };
  const pop = population(def);
  if (sl.slice && pop && !def.denominator) {
    const probe = evaluate({ ...def, filter: pop, denominator: null, bands: null }, sl);
    if (!probe.num) return { ...ev, result: 'empty', text: '—' };
  }
  if (ev.result === 'n/c') return ev;
  let text = ev.value == null ? '—' : !def.denominator ? String(ev.value) : def.unit === 'ratio' ? ev.value.toFixed(2) : (100 * ev.value).toFixed(1).replace(/\.0$/, '') + '%';
  if (!sl.slice && def.denominator && def.unit !== 'ratio' && ev.value != null) text = (100 * ev.value).toFixed(1) + '%';
  return { ...ev, text };
}

const SCORED = new Set(['pass', 'warn', 'fail']);
/** Column score: pass share of scored cells ("pass · warn · fail · pass share"). */
export function scoreOf(cells) {
  const c = { pass: 0, warn: 0, fail: 0, nc: 0 };
  for (const x of cells) if (SCORED.has(x.result)) c[x.result]++; else if (x.result === 'n/c') c.nc++;
  const scored = c.pass + c.warn + c.fail;
  return { ...c, scored, score: scored ? Math.round((100 * c.pass) / scored) : null };
}

/** Why an axis cannot be drawn (Ribbon axes artboard): 'none' | 'wbs' | 'period' | 'revision' | null. `revs` = saved versions. */
export function axisBlock(s, axis, { startDate, revs } = {}) {
  if (!s.acts.length) return 'none';
  if (axis === 'wbs') return s.acts.some(a => a.wbs) ? null : 'wbs';
  if (axis === 'period') return columnsOf(s, 'period', { startDate }).length ? null : 'period';
  return revs && revs.length > 1 ? null : 'revision';
}

/** The ribbon: rows = scheme metrics that score (report-only left out), columns of the axis plus Project. */
export function buildRibbon(s, scheme, { axis = 'wbs', startDate, rev, revs, wbsLevel = 1, period = 'auto' } = {}) {
  const cols = columnsOf(s, axis, { startDate, rev, revs, wbsLevel, period });
  const slices = cols.map(c => c.s || sliceOf(s, c.ids));
  const defs = scheme.metrics.map(e => defOf(e, scheme.custom)).filter(d => d.code && !d.report && (d.bands || d.special));
  const rows = defs.map(def => {
    const safe = (sl) => { try { return cellOf(def, sl, sl.slice ? s : sl); } catch (err) { return { result: 'n/c', text: 'n/c', ids: [], why: err.message }; } };
    const cells = slices.map(safe);
    const total = safe(s);
    if (total.result === 'n/c') { total.text = 'n/c' + (total.why ? ' · ' + total.why.replace(/^no /, 'no ').replace(' loaded', '').replace(' dates', '') : ''); for (const c of cells) if (c.result === 'n/c' || c.result === 'empty') { c.result = 'n/c'; c.text = 'n/c'; } }
    return { def, cells, total };
  });
  const scores = cols.map((_, i) => scoreOf(rows.map(r => r.cells[i])));
  const total = scoreOf(rows.map(r => r.total));
  return { axis, cols, rows, scores, total, reading: reading(cols, rows, scores, axis) };
}

/** Display order of the metric rows (indices into rows): by = null keeps the scheme order, 'code' sorts by code,
 * 'total' or a column index puts the worst result there first (fail, warn, pass, then n/c), heaviest count first. */
const RANK = { fail: 0, warn: 1, pass: 2 };
export function ribbonOrder(rows, by) {
  const idx = rows.map((_, i) => i);
  if (by == null) return idx;
  if (by === 'code') return idx.sort((a, b) => String(rows[a].def.code).localeCompare(String(rows[b].def.code)));
  const cell = i => (by === 'total' ? rows[i].total : rows[i].cells[by]) || {};
  return idx.sort((a, b) => (RANK[cell(a).result] ?? 3) - (RANK[cell(b).result] ?? 3) || (cell(b).num ?? -1) - (cell(a).num ?? -1) || a - b);
}

/** CSV of the ribbon as shown: one row per metric, one column per axis node plus Project, then the scores. */
export function ribbonCsv(m, order = ribbonOrder(m.rows, null)) {
  const q = v => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const txt = c => (c ? (c.result && c.result !== 'empty' && c.text !== c.result ? c.result + ' ' : '') + (c.text ?? '') : '');
  return [['Metric', 'Name', ...m.cols.map(c => c.lbl), 'Project'], ...order.map(i => m.rows[i]).map(r => [r.def.code, r.def.name, ...r.cells.map(txt), txt(r.total)]),
    ['Score', 'pass share %', ...m.scores.map(x => x.score), m.total.score]].map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
}

/** Markdown of the ribbon: the table, then the two reading lines when present. */
export function ribbonMarkdown(m, { name = '', rev = '', axis = m.axis || 'wbs' } = {}, order = ribbonOrder(m.rows, null)) {
  const e = t => String(t == null ? '—' : t).replace(/\|/g, '\\|');
  const txt = c => (!c || c.result === 'empty' ? '—' : e((c.result && c.text !== c.result ? c.result + ' ' : '') + (c.text ?? '')));
  return [`# Ribbon · ${name}${rev ? ' ' + rev : ''}`, '', `Axis: ${axis}`, '',
    `| Metric | ${m.cols.map(c => e(c.lbl)).join(' | ')} | Project |`, `|---|${m.cols.map(() => '---').join('|')}|---|`,
    ...order.map(i => m.rows[i]).map(r => `| ${e(r.def.code)} ${e(r.def.name)} | ${r.cells.map(txt).join(' | ')} | ${txt(r.total)} |`),
    `| **Score** | ${m.scores.map(x => (x.score == null ? '—' : x.score)).join(' | ')} | ${m.total.score == null ? '—' : m.total.score} |`, '',
    ...(m.reading ? [m.reading.across, m.reading.down, ''] : [])].join('\n');
}

function reading(cols, rows, scores, axis) {
  const node = axis === 'wbs' ? 'WBS nodes' : axis === 'period' ? 'periods' : 'revisions';
  const worst = rows.map(r => ({ r, n: r.cells.filter(c => c.result === 'fail').length })).sort((a, b) => b.n - a.n)[0];
  let across = 'No metric fails in any column.';
  if (worst && worst.n) {
    const i = worst.r.cells.reduce((m, c, j, a) => ((c.num || 0) > (a[m].num || 0) && c.result === 'fail' ? j : m), worst.r.cells.findIndex(c => c.result === 'fail'));
    const c = worst.r.cells[i];
    across = `${worst.r.def.name} fail in ${worst.n} of ${cols.length} ${node}; the heaviest is ${cols[i].lbl}${c.den ? ` (${c.num} of ${c.den})` : ` (${c.text})`}.`;
  }
  const scored = scores.map((x, i) => ({ ...x, i })).filter(x => x.score != null);
  let down = 'No column has a scored metric.';
  if (scored.length) {
    const lo = Math.min(...scored.map(x => x.score));
    const low = scored.filter(x => x.score === lo).map(x => (axis === 'wbs' ? cols[x.i].lbl.split(' ')[0] : cols[x.i].lbl));
    down = `${low.join(' and ')} score${low.length === 1 ? 's' : ''} lowest (${lo}).`;
  }
  return { across, down };
}

/** Rows of a cell's activity list: id, name, WBS, failing value, start, finish, TF. */
/** CSV of a drill-down list (cellActs rows): ID, name, WBS, value, start, finish, TF. */
export function actsCsv(rows) {
  const q = v => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  return [['ID', 'Name', 'WBS', 'Value', 'Start', 'Finish', 'TF wd'], ...rows.map(a => [a.id, a.name, a.wbs, a.value, a.start, a.finish, a.tf])].map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
}

export function cellActs(s, def, ids, startDate) {
  const d = v => dayFmt(startDate, v);
  const val = a => {
    const code = def.code || '';
    if (def.cat === 'Constraints') return a.cstr.map(c => c.type + ' ' + dayFmt(startDate, c.day, true)).join(' · ') || '—';
    if (def.cat === 'Float') return 'TF ' + a.tfWd + ' wd';
    if (def.cat === 'Duration') return 'rem ' + a.rem + ' wd';
    if (def.scope === 'links') return s.links.filter(l => l.to === a.id).map(l => l.type + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '') + ' from ' + l.from).join(' · ');
    if (code === 'LG1') return !a.nPred ? 'no predecessor' : 'no successor';
    if (def.cat === 'Progress' || def.cat === 'Baseline') return 'BL finish ' + d(a.blF);
    return '—';
  };
  return [...new Set(ids)].map(id => s.byId.get(id)).filter(Boolean).map(a => ({
    id: a.id, name: a.name, wbs: a.wbs1, value: val(a), start: d(a.aS != null ? a.aS : a.es), finish: d(a.aF != null ? a.aF : a.ef), tf: a.tfWd,
  }));
}
