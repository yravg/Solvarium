// Acumen Fuse metrics, Fuse's own definitions (Acumen 8.11 help + the metric library inside the owner's .afw workbooks, io/afw.js).
//   fuseRowsFromXer(xer, { baseline, projId }) -> { rows, project }   activity rows with Fuse field names (keys = fieldKey(name))
//   evalFormula(text, env)                                             Fuse's Excel-like formula language over a population
//   passes(row, filter, env)                                           a metric filter: include flags + field expressions
//   evalMetric(metric, rows, project, vars) -> { primary, secondary, value, band, ids }
//   FUSE_LIBRARY                                                       the built-in Schedule Quality (Fuse Schedule Index) and DCMA 14 Point groups
// A metric = { name, formula, percentFormula, highlightFormula, usePercentFormula, useHighlightFormula, weight, thresholds, filters }
// (the shape readAfwMetrics returns). Rules read from the evidence, checked by scripts/test-fuse-golden.mjs on the owner's exports:
//   primary   = Formula over the primary population when the metric uses it (AdvancedPrimaryFormula), else the population's count;
//   secondary = PercentFormula over the secondary population when used (AdvancedSecondaryFormula), else primary / count of the
//               secondary population; blank without UsePercentFormula (golden: a PercentFormula left in a metric that does not use it is ignored);
//   band      = the threshold with the largest MinValue <= the value (secondary with UsePercentFormula, else primary).
import { parseP6Date } from '../../io/xer.js';
import { parseShifts } from '../parity/network.js';
export { FUSE_LIBRARY } from './fuseLibrary.js';

export const fieldKey = (s) => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9_]/g, '');
const DAY = 86400000;
const dn = (v) => { const d = parseP6Date(v); return d ? d.getTime() / DAY : null; };
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
export const roundEven = (x) => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r; };

// ------------------------------------------------------------ rows from a P6 XER
const STATUS = { TK_Complete: 'Complete', TK_Active: 'In Progress', TK_NotStart: 'Planned' };
const TYPE_EX = { TT_Mile: 'Start Milestone', TT_FinMile: 'Finish Milestone', TT_Task: 'Task Dependent', TT_Rsrc: 'Resource Dependent', TT_LOE: 'Level of Effort', TT_WBS: 'WBS Summary' };
// ASSUMED: P6 constraint -> Fuse ActivityConstraint value; the names are the ones the built-in formulas test (MandatoryStart ... StartAndFinish).
const CSTR = { CS_MANDSTART: 'MandatoryStart', CS_MANDFIN: 'MandatoryFinish', CS_MSO: 'MustStartOn', CS_MEO: 'MustFinishOn', CS_MSOB: 'StartOnOrBefore', CS_MEOB: 'FinishOnOrBefore', CS_MSOA: 'StartOnOrAfter', CS_MEOA: 'FinishOnOrAfter', CS_ALAP: 'AsLateAsPossible' };
export const pickProj = (t, projId) => {
  const P = (t.PROJECT && t.PROJECT.rows) || [];
  if (projId != null) return P.find(p => p.proj_id === String(projId)) || null;
  const n = {}; for (const x of (t.TASK && t.TASK.rows) || []) n[x.proj_id] = (n[x.proj_id] || 0) + 1;
  return P.reduce((a, p) => ((n[p.proj_id] || 0) > (n[a && a.proj_id] || 0) ? p : a), P[0] || null);
};

function rawRows(xer, projId) {
  const t = xer.tables, p = pickProj(t, projId);
  if (!p) return { p: null, rows: [] };
  const rows = (k) => (t[k] && t[k].rows) || [];
  const hpd = {}, cals = {}; for (const c of rows('CALENDAR')) { hpd[c.clndr_id] = num(c.day_hr_cnt) || 8; cals[c.clndr_id] = c.clndr_data; }
  const ctype = {}; for (const a of rows('ACTVTYPE')) ctype[a.actv_code_type_id] = a.actv_code_type;
  const code = {}; for (const a of rows('ACTVCODE')) code[a.actv_code_id] = a;
  const codes = {};
  for (const r of rows('TASKACTV')) { const c = code[r.actv_code_id]; if (c && ctype[c.actv_code_type_id] != null) (codes[r.task_id] || (codes[r.task_id] = {}))[ctype[c.actv_code_type_id]] = c.short_name; }
  const cost = {}, work = {};
  for (const r of rows('TASKRSRC')) { cost[r.task_id] = (cost[r.task_id] || 0) + num(r.target_cost); work[r.task_id] = (work[r.task_id] || 0) + num(r.target_qty); }
  const tasks = rows('TASK').filter(x => x.proj_id === p.proj_id);
  // WBS = the P6 WBS code below the project node (short names joined by '.'); _wbs1 = the name of its top level (ribbon by WBS)
  const W = {}; for (const w of rows('PROJWBS')) W[w.wbs_id] = w;
  const wbs = {};
  const wbsOf = (id) => {
    if (id in wbs) return wbs[id];
    const w = W[id]; wbs[id] = null;
    if (!w || w.proj_node_flag === 'Y') return null;
    const up = wbsOf(w.parent_wbs_id);
    return (wbs[id] = { code: up ? up.code + '.' + w.wbs_short_name : w.wbs_short_name, top: up ? up.top : w.wbs_name || w.wbs_short_name });
  };
  return { p, tasks, hpd, cals, codes, cost, work, preds: rows('TASKPRED'), wbsOf };
}

/** Activity rows of the subject project with Fuse's field names; `baseline` = the parsed XER of the baseline (matched by Activity ID). */
export function fuseRowsFromXer(xer, { baseline = null, projId = null } = {}) {
  const R = rawRows(xer, projId);
  if (!R.p) return { rows: [], project: {} };
  const { p, tasks, hpd, codes } = R;
  R.shifts = {};
  const ids = new Set(tasks.map(x => x.task_id));
  const np = {}, ns = {}, nxp = {}, nxs = {}, lags = {}, leads = {}, minLag = {}, maxLag = {};
  const byType = () => ({ PR_FS: {}, PR_SF: {}, PR_SS: {}, PR_FF: {} });
  const incoming = byType(), outgoing = byType();
  const inc = (o, k) => { o[k] = (o[k] || 0) + 1; };
  for (const l of R.preds) {
    const a = l.pred_task_id, b = l.task_id, inA = ids.has(a), inB = ids.has(b);
    if (inB) {
      if (inA) inc(np, b); else inc(nxp, b);
      if (Object.hasOwn(incoming, l.pred_type)) inc(incoming[l.pred_type], b);
      const lag = num(l.lag_hr_cnt);
      minLag[b] = Math.min(minLag[b] ?? lag, lag);
      maxLag[b] = Math.max(maxLag[b] ?? lag, lag);
      if (lag > 0) inc(lags, b); else if (lag < 0) inc(leads, b); // ASSUMED: a link's lag / lead counts on its successor (Fuse "Number of Lags" per activity)
    }
    if (inA) {
      if (inB) inc(ns, a); else inc(nxs, a);
      if (Object.hasOwn(outgoing, l.pred_type)) inc(outgoing[l.pred_type], a);
    }
  }
  const tnow = dn(p.last_recalc_date);
  const critHrs = num(p.critical_drtn_hr_cnt), longest = p.critical_path_type === 'CT_DrivPath';
  const B = baseline ? baselineIndex(baseline) : null;
  const out = tasks.map(x => {
    const h = hpd[x.clndr_id] || 8;
    const status = STATUS[x.status_code] || 'Planned';
    const aS = dn(x.act_start_date), aF = dn(x.act_end_date);
    const start = aS ?? dn(x.restart_date) ?? dn(x.early_start_date), finish = aF ?? dn(x.reend_date) ?? dn(x.early_end_date);
    // a blank float (completed activities, some open ones) reads as 0 (golden: Critical Planned Finishes, % Near Critical Activities)
    const tfHr = num(x.total_float_hr_cnt);
    const od = num(x.target_drtn_hr_cnt) / h, rd = num(x.remain_drtn_hr_cnt) / h;
    const r = {
      id: x.task_code, activityid: x.task_code, activityname: x.task_name, _taskId: x.task_id,
      wbs: (R.wbsOf(x.wbs_id) || {}).code || null, _wbs1: (R.wbsOf(x.wbs_id) || {}).top || null,
      activitystatus: status, activitytypeex: TYPE_EX[x.task_type] || 'Task Dependent',
      start, finish, actualstart: aS, actualfinish: aF,
      earlystart: dn(x.early_start_date), earlyfinish: dn(x.early_end_date), latestart: dn(x.late_start_date), latefinish: dn(x.late_end_date),
      // Fuse keeps floats in whole days of the activity calendar, rounded half to even (.NET Math.Round; golden: 30.5 d counts as <= 30)
      totalfloat: roundEven(tfHr / h), freefloat: x.free_float_hr_cnt === '' ? null : roundEven(num(x.free_float_hr_cnt) / h),
      originalduration: od, remainingduration: rd,
      // Actual Duration = working time of the activity calendar from the actual start to the actual finish, or to the data date while
      // in progress (P6 does not write it to the XER; read from the Actual Duration Fuse keeps per activity in the .afw)
      actualduration: aS == null ? 0 : workDays(R, x.clndr_id, aS, aF ?? tnow) ,
      critical: status !== 'Complete' && (longest ? x.driving_path_flag === 'Y' : tfHr <= critHrs),
      numberofpredecessors: np[x.task_id] || 0, numberofsuccessors: ns[x.task_id] || 0,
      numberofexternalpredecessors: nxp[x.task_id] || 0, numberofexternalsuccessors: nxs[x.task_id] || 0,
      numberoffspredecessors: incoming.PR_FS[x.task_id] || 0, numberoffssuccessors: outgoing.PR_FS[x.task_id] || 0,
      numberofsfpredecessors: incoming.PR_SF[x.task_id] || 0, numberofsfsuccessors: outgoing.PR_SF[x.task_id] || 0,
      numberofsspredecessors: incoming.PR_SS[x.task_id] || 0, numberofsssuccessors: outgoing.PR_SS[x.task_id] || 0,
      numberofffpredecessors: incoming.PR_FF[x.task_id] || 0, numberofffsuccessors: outgoing.PR_FF[x.task_id] || 0,
      minimumlag: (minLag[x.task_id] ?? 0) / h, maximumlag: (maxLag[x.task_id] ?? 0) / h,
      numberoflags: lags[x.task_id] || 0, numberofleads: leads[x.task_id] || 0,
      activityconstraint: CSTR[x.cstr_type] || null,
      baselinestart: null, baselinefinish: null, baselineduration: null, baselinecost: null, baselinework: null,
    };
    const b = B && B.get(x.task_code);
    if (b) Object.assign(r, b);
    for (const [k, v] of Object.entries(codes[x.task_id] || {})) { const fk = fieldKey(k); if (!(fk in r)) r[fk] = v; }
    return r;
  });
  let s = Infinity, f = -Infinity;
  for (const r of out) { if (r.start != null && r.start < s) s = r.start; if (r.finish != null && r.finish > f) f = r.finish; }
  const project = {
    projectstart: Number.isFinite(s) ? s : null, projectfinish: Number.isFinite(f) ? f : null, projecttimenow: tnow,
    baselineprojecttimenow: B ? B.timeNow : null,
  };
  return { rows: out, project };
}

// working days between two day numbers on a P6 calendar (shifts per weekday, exceptions override the day)
function workDays(R, id, a, b) {
  if (a == null || b == null || b <= a) return 0;
  const cal = R.shifts[id] || (R.shifts[id] = parseShifts(R.cals[id]));
  let min = 0;
  for (let d = Math.floor(a); d < b; d++) {
    const ms = d * DAY, sh = cal.exc[ms] || cal.week[new Date(ms).getUTCDay() + 1] || [];
    for (const [s, e0] of sh) { const e = e0 <= s ? e0 + 1440 : e0 /* 00:00-00:00 = 24 h */, lo = Math.max(d + s / 1440, a), hi = Math.min(d + e / 1440, b); if (hi > lo) min += (hi - lo) * 1440; }
  }
  return min / 60 / (R.hpd[id] || 8);
}

function baselineIndex(xer) {
  const R = rawRows(xer, null);
  const m = new Map();
  for (const x of R.tasks || []) {
    const h = R.hpd[x.clndr_id] || 8;
    m.set(x.task_code, {
      baselinestart: dn(x.act_start_date) ?? dn(x.restart_date) ?? dn(x.early_start_date),
      baselinefinish: dn(x.act_end_date) ?? dn(x.reend_date) ?? dn(x.early_end_date),
      baselineduration: num(x.target_drtn_hr_cnt) / h, baselinecost: R.cost[x.task_id] || 0, baselinework: R.work[x.task_id] || 0,
    });
  }
  m.timeNow = R.p ? dn(R.p.last_recalc_date) : null;
  return m;
}

// ------------------------------------------------------------ filters
const KIND = (r) => { const t = r.activitytypeex || ''; return /Milestone/.test(t) ? 'milestone' : t === 'Level of Effort' ? 'hammock' : t === 'WBS Summary' ? 'summary' : 'normal'; };
const STAT = { Complete: 'complete', 'In Progress': 'inProgress', Planned: 'planned' };
const blank = (v) => v == null || v === '';

function operand(text, row, env) {
  const s = text == null ? '' : String(text).trim();
  if (s === '' || /^null$/i.test(s)) return { v: null };
  if (/^(true|false)$/i.test(s)) return { v: /^true$/i.test(s), bool: true };
  if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return { v: parseFloat(s) };
  const k = fieldKey(s);
  if (k in row) return { v: row[k] };
  if (env.project && k in env.project) return { v: env.project[k] };
  if (env.vars && k in env.vars) return { v: env.vars[k] };
  return { v: s };
}

function test(lv, op, r) {
  const rv = r.v;
  if (r.bool && typeof lv !== 'boolean') return true; // golden: "Actual Start <> False" on a date field filters nothing
  if (rv == null) return op === '=' ? blank(lv) : op === '<>' ? !blank(lv) : false;
  if (blank(lv)) return op === '<>';
  const a = typeof lv === 'string' && typeof rv === 'string' ? lv.toLowerCase() : lv, b = typeof lv === 'string' && typeof rv === 'string' ? rv.toLowerCase() : rv;
  switch (op) {
    case '=': return a === b; case '<>': return a !== b; case '>': return a > b; case '>=': return a >= b; case '<': return a < b; case '<=': return a <= b;
    default: return true;
  }
}

/** Does `row` pass a metric filter (include flags AND every field expression)? */
export function passes(row, filter, env = {}) {
  if (!filter) return true;
  const inc = filter.include || {};
  if (inc[STAT[row.activitystatus] || 'planned'] === false || inc[KIND(row)] === false) return false;
  for (const e of filter.expressions || []) {
    if (!e.left) continue;
    const lk = fieldKey(e.left);
    const lv = lk in row ? row[lk] : env.project && lk in env.project ? env.project[lk] : null;
    if (!test(lv, e.op, operand(e.right, row, env))) return false;
  }
  return true;
}

// ------------------------------------------------------------ formulas (Excel subset, arrays over the population)
function lex(src) {
  const out = []; let i = 0;
  const s = String(src);
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"') { let j = i + 1, t = ''; while (j < s.length) { if (s[j] === '"') { if (s[j + 1] === '"') { t += '"'; j += 2; continue; } break; } t += s[j++]; } out.push({ t: 'str', v: t }); i = j + 1; continue; }
    if (c === '[') { const j = s.indexOf(']', i); out.push({ t: 'id', v: s.slice(i + 1, j < 0 ? s.length : j) }); i = j < 0 ? s.length : j + 1; continue; }
    const m2 = s.slice(i, i + 2);
    if (m2 === '<=' || m2 === '>=' || m2 === '<>') { out.push({ t: 'op', v: m2 }); i += 2; continue; }
    if ('+-*/^&=<>(),'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    const n = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(s.slice(i));
    if (n) { out.push({ t: 'num', v: parseFloat(n[0]) }); i += n[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(s.slice(i));
    if (id) { out.push({ t: 'id', v: id[0] }); i += id[0].length; continue; }
    throw new Error('formula: unexpected ' + c);
  }
  return out;
}

function parse(src) {
  const T = lex(src); let p = 0;
  const peek = () => T[p], isOp = (v) => T[p] && T[p].t === 'op' && T[p].v === v;
  const expect = (v) => { if (!isOp(v)) throw new Error('formula: expected ' + v); p++; };
  const LEVELS = [['=', '<>', '<', '<=', '>', '>='], ['&'], ['+', '-'], ['*', '/'], ['^']];
  const bin = (lvl) => {
    if (lvl === LEVELS.length) return unary();
    let a = bin(lvl + 1);
    while (T[p] && T[p].t === 'op' && LEVELS[lvl].includes(T[p].v)) { const op = T[p++].v; a = { op, a, b: bin(lvl + 1) }; }
    return a;
  };
  const unary = () => { if (isOp('-')) { p++; return { op: 'neg', a: unary() }; } if (isOp('+')) { p++; return unary(); } return atom(); };
  const atom = () => {
    const t = peek();
    if (!t) throw new Error('formula: unexpected end');
    p++;
    if (t.t === 'num') return { k: t.v };
    if (t.t === 'str') return { k: t.v };
    if (t.t === 'op' && t.v === '(') { const e = bin(0); expect(')'); return e; }
    if (t.t === 'id') {
      if (isOp('(')) { p++; const args = []; if (!isOp(')')) { do { args.push(bin(0)); } while (isOp(',') && ++p); } expect(')'); return { fn: t.v.toUpperCase(), args }; }
      if (/^true$/i.test(t.v)) return { k: true };
      if (/^false$/i.test(t.v)) return { k: false };
      return { id: fieldKey(t.v) };
    }
    throw new Error('formula: unexpected ' + t.v);
  };
  const e = bin(0);
  if (p < T.length) throw new Error('formula: trailing ' + T[p].v);
  return e;
}

const isArr = Array.isArray;
const map2 = (a, b, f) => (isArr(a) || isArr(b) ? Array.from({ length: isArr(a) ? a.length : b.length }, (_, i) => f(isArr(a) ? a[i] : a, isArr(b) ? b[i] : b)) : f(a, b));
const map1 = (a, f) => (isArr(a) ? a.map(f) : f(a));
const toNum = (v) => (v == null || v === '' ? 0 : typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'number' ? v : NaN);
const RANK = (v) => (typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 0);
function cmp(op, x, y) {
  if (x == null) x = typeof y === 'string' ? '' : typeof y === 'boolean' ? false : 0;
  if (y == null) y = typeof x === 'string' ? '' : typeof x === 'boolean' ? false : 0;
  let c;
  if (RANK(x) !== RANK(y)) c = RANK(x) - RANK(y);
  else if (typeof x === 'string') { const a = x.toLowerCase(), b = y.toLowerCase(); c = a < b ? -1 : a > b ? 1 : 0; }
  else c = Number(x) - Number(y);
  switch (op) { case '=': return c === 0; case '<>': return c !== 0; case '<': return c < 0; case '<=': return c <= 0; case '>': return c > 0; default: return c >= 0; }
}
const flat = (vals) => vals.flatMap(v => (isArr(v) ? v : [v]));
const nums = (vals) => flat(vals).filter(v => typeof v === 'number' && Number.isFinite(v)); // SUM / AVERAGE / MIN / MAX skip booleans, text and blanks in a range

function ev(n, env) {
  if ('k' in n) return n.k;
  if (n.id) {
    if (env.row) { if (n.id in env.row) return env.row[n.id]; }
    else if (env.fields.has(n.id)) return env.rows.map(r => r[n.id]);
    if (n.id === '_periodstart') return env.periodStart;
    if (n.id === '_periodfinish') return env.periodFinish;
    if (env.project && n.id in env.project) return env.project[n.id];
    if (env.vars && n.id in env.vars) return env.vars[n.id];
    if (env.row) return null;
    throw new Error('formula: unknown field ' + n.id);
  }
  if (n.op) {
    if (n.op === 'neg') return map1(ev(n.a, env), v => -toNum(v));
    const a = ev(n.a, env), b = ev(n.b, env);
    switch (n.op) {
      case '+': return map2(a, b, (x, y) => toNum(x) + toNum(y));
      case '-': return map2(a, b, (x, y) => toNum(x) - toNum(y));
      case '*': return map2(a, b, (x, y) => toNum(x) * toNum(y));
      case '/': return map2(a, b, (x, y) => (toNum(y) === 0 ? NaN : toNum(x) / toNum(y)));
      case '^': return map2(a, b, (x, y) => toNum(x) ** toNum(y));
      case '&': return map2(a, b, (x, y) => String(x ?? '') + String(y ?? ''));
      default: return map2(a, b, (x, y) => cmp(n.op, x, y));
    }
  }
  const A = (i) => ev(n.args[i], env);
  switch (n.fn) {
    case 'SUM': return nums(n.args.map((_, i) => A(i))).reduce((s, v) => s + v, 0);
    case 'AVERAGE': { const v = nums(n.args.map((_, i) => A(i))); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN; }
    case 'MIN': { const v = nums(n.args.map((_, i) => A(i))); return v.length ? Math.min(...v) : 0; }
    case 'MAX': { const v = nums(n.args.map((_, i) => A(i))); return v.length ? Math.max(...v) : 0; }
    case 'COUNT': return nums(n.args.map((_, i) => A(i))).length;
    case 'COUNTA': return flat(n.args.map((_, i) => A(i))).filter(v => !blank(v)).length;
    case 'ABS': return map1(A(0), v => Math.abs(toNum(v)));
    case 'ROUND': { const d = toNum(A(1)); return map1(A(0), v => Math.round(toNum(v) * 10 ** d) / 10 ** d); }
    case 'ISNUMBER': return map1(A(0), v => typeof v === 'number' && Number.isFinite(v));
    case 'ISBLANK': return map1(A(0), blank);
    case 'NOT': return map1(A(0), v => !toNum(v));
    case 'AND': return flat(n.args.map((_, i) => A(i))).every(v => !!toNum(v));
    case 'OR': return flat(n.args.map((_, i) => A(i))).some(v => !!toNum(v));
    case 'IF': { const c = A(0), t = n.args.length > 1 ? A(1) : true, f = n.args.length > 2 ? A(2) : false;
      if (!isArr(c)) return toNum(c) ? t : f;
      return c.map((v, i) => (toNum(v) ? (isArr(t) ? t[i] : t) : (isArr(f) ? f[i] : f))); }
    default: throw new Error('formula: unknown function ' + n.fn);
  }
}

const CACHE = new Map();
const compiled = (src) => { let e = CACHE.get(src); if (!e) { e = parse(src); if (CACHE.size > 2000) CACHE.clear(); CACHE.set(src, e); } return e; };

/** Evaluates a Fuse formula. env = { rows, project, vars, periodStart, periodFinish } (population) or { row, ... } (one activity). */
export function evalFormula(src, env) {
  const fields = env.fields || new Set(env.rows && env.rows.length ? Object.keys(env.rows[0]) : []);
  const v = ev(compiled(src), { ...env, fields });
  return typeof v === 'number' && !Number.isFinite(v) ? null : v;
}

// ------------------------------------------------------------ one metric
const has = (s) => !!(s && String(s).trim());
/** The threshold band a value falls in: largest MinValue <= value (below every band: the lowest one; ASSUMED). */
export function bandOf(thresholds, value) {
  if (value == null || typeof value !== 'number' || !thresholds || !thresholds.length) return null;
  const t = [...thresholds].sort((a, b) => a.min - b.min);
  let pick = t[0];
  for (const x of t) if (x.min <= value + 1e-12) pick = x;
  return pick;
}

// Phase Analyzer (Acumen help, Metrics form inclusions): a filter's Time Phase puts an activity in every phase it spans (0 All), the one
// it starts in (1 Start) or the one it ends in (2 Finish), on its Date Basis: 0 Scheduled, 1 Late, 2 Baseline dates. A phase = { start,
// finish, last } in day numbers, half open except the last. ponytail: Prorating (durations / costs spread over the phases) is not modelled;
// the owner's metric groups test counts, links, constraints and dates only.
const BASIS = [['start', 'finish'], ['latestart', 'latefinish'], ['baselinestart', 'baselinefinish']];
const inPhase = (row, filter, ph) => {
  const [ks, kf] = BASIS[(filter && filter.basis) || 0] || BASIS[0], s = row[ks], f = row[kf];
  const at = (d) => d != null && d >= ph.start && (d < ph.finish || (ph.last && d <= ph.finish));
  const tp = (filter && filter.timePhase) || 0;
  return tp === 1 ? at(s) : tp === 2 ? at(f) : s != null && f != null && f >= ph.start && (s < ph.finish || (ph.last && s <= ph.finish));
};
/** The records a phase spans on their scheduled dates (the phase header's activities; ASSUMED: the records a phase score counts). */
export const phaseRows = (rows, ph) => rows.filter(r => inPhase(r, null, ph));
/** Year phases from the earliest start to the latest finish of the rows (Fuse's Years interval; first and last clipped). */
export function fusePhases(rows) {
  let s = Infinity, f = -Infinity;
  for (const r of rows) { if (r.start != null && r.start < s) s = r.start; if (r.finish != null && r.finish > f) f = r.finish; }
  if (!Number.isFinite(s) || !Number.isFinite(f)) return [];
  const y0 = new Date(s * DAY).getUTCFullYear(), y1 = new Date(f * DAY).getUTCFullYear(), out = [];
  for (let y = y0; y <= y1; y++) out.push({ label: String(y), start: Math.max(s, Date.UTC(y, 0, 1) / DAY), finish: Math.min(f, Date.UTC(y + 1, 0, 1) / DAY), last: y === y1 });
  return out;
}

/** Fuse result of one metric over the activity rows of one ribbon (the whole project, a WBS, a period ...), or of one phase of them. */
export function evalMetric(metric, rows, project = {}, vars = {}, phase = null) {
  let s = Infinity, f = -Infinity;
  if (phase) ({ start: s, finish: f } = phase);
  else for (const r of rows) { if (r.start != null && r.start < s) s = r.start; if (r.finish != null && r.finish > f) f = r.finish; }
  const base = { project, vars, periodStart: Number.isFinite(s) ? s : null, periodFinish: Number.isFinite(f) ? f : null };
  const fields = new Set(rows.length ? Object.keys(rows[0]) : []);
  const F = metric.filters || {};
  const pop = (flt) => rows.filter(r => passes(r, flt, base) && (!phase || inPhase(r, flt, phase)));
  const P = pop(F.primary), S = pop(F.secondary);
  let primary, secondary = null, error = null;
  try {
    // a formula over no records is N/A, a count 0 (Fuse's phase analyzer: "N/A" and "0 (N/A)" side by side over an empty phase)
    primary = metric.advancedPrimary !== false && has(metric.formula) ? (P.length ? evalFormula(metric.formula, { ...base, rows: P, fields }) : null) : P.length;
    if (metric.usePercentFormula) {
      if (metric.advancedSecondary !== false && has(metric.percentFormula)) secondary = evalFormula(metric.percentFormula, { ...base, rows: S, fields });
      else secondary = S.length && typeof primary === 'number' ? primary / S.length : null;
    }
  } catch (e) { primary = null; secondary = null; error = e.message; }
  const value = metric.usePercentFormula ? secondary : primary;
  // tripwire = the exceptions the Activity Browser lists and the score counts (Acumen help, Metrics form): tab off = none; Auto Calculated
  // by Primary Formula = the primary population; Advanced = the tripwire population where the tripwire formula (per activity) is true.
  // A built-in metric without the flag is Advanced when it has a tripwire formula.
  let ids = [];
  if (metric.useHighlightFormula) {
    if (metric.advancedTripwire ?? has(metric.highlightFormula)) {
      const T = F.tripwire ? pop(F.tripwire) : P;
      ids = T;
      if (has(metric.highlightFormula)) try { ids = T.filter(r => !!toNum(evalFormula(metric.highlightFormula, { ...base, row: r, fields }))); } catch { ids = T; }
    } else ids = P;
  }
  return { primary, secondary, value, band: bandOf(metric.thresholds, value), ids: ids.map(r => r.id), error };
}

/** Record-based score (Acumen help, Project Scoring, the default "Record Fails if 1 Metric Fails"): the share of `rows` that trip no
 *  Bad (negative weight) metric and every Good (positive weight) one; neutral metrics and metrics without a tripwire do not score.
 *  `results[i]` = evalMetric of `metrics[i]` over the same rows. null = N/A (no metric with a tripwire, or no records). Golden: the
 *  Score column of the owner's ribbon exports (a whole percent). */
export function fuseScore(metrics, results, rows) {
  if (!rows.length || !metrics.some(m => m.useHighlightFormula)) return null;
  const used = metrics.map((m, i) => [m.weight, new Set(results[i].ids)]).filter(([w], i) => w && metrics[i].useHighlightFormula);
  return rows.filter(r => used.every(([w, s]) => (w > 0) === s.has(r.id))).length / rows.length;
}

/** evalMetric of every metric over one ribbon, as engineApi.fuseMetrics({ metrics, rows, project, vars }) answers it (RS-FUSE.2). */
export const evalMetrics = ({ metrics, rows, project, vars }) => metrics.map(m => evalMetric(m, rows, project, vars));

/** Ribbons = the rows grouped by one field (Fuse field-based ribbons); field '' = one ribbon, the whole project. Blank values last. */
export function fuseRibbons(rows, field) {
  if (!field) return [{ key: '', label: '', rows }];
  const m = new Map();
  for (const r of rows) { const v = blank(r[field]) ? null : String(r[field]); (m.get(v) || m.set(v, []).get(v)).push(r); }
  return [...m].sort(([a], [b]) => (a == null) - (b == null) || String(a).localeCompare(String(b), undefined, { numeric: true }))
    .map(([k, rs]) => ({ key: k ?? '', label: k ?? '(blank)', rows: rs }));
}

/** A metric value in its .NET display format ('{0:N0}', '{0:F2}', '{0:0%}', '{0:G}', ''); blank / null = '' and text stays text. */
export function fuseFormat(fmt, v) {
  if (v == null || v === '') return '';
  if (typeof v !== 'number') return String(v);
  if (!Number.isFinite(v)) return '';
  const p = (/^\{0:([^}]*)\}$/.exec(String(fmt || '').trim()) || [])[1] || '';
  const away = (x, d) => { const f = 10 ** d; return Math.sign(x) * Math.round(Math.abs(x) * f) / f; }; // .NET formats round half away from zero
  let m;
  if ((m = /^0(?:\.(0+))?%$/.exec(p))) { const d = m[1] ? m[1].length : 0; return away(v * 100, d).toFixed(d) + '%'; }
  if ((m = /^[FN](\d*)$/i.exec(p))) { const d = m[1] === '' ? 2 : +m[1]; const t = away(v, d); return /^N/i.test(p) ? t.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : t.toFixed(d); }
  return String(+v.toPrecision(15)); // 'G' and no format: the shortest round-trip number
}
