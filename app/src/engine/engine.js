// ============================================================================
// AIRL Scheduling Engine
// Activity Iteration Resource Leveling — priority-order serial placement +
// search over orderings, with true CPM (FS/SS/FF/SF + lags + calendars) and
// removal-based critical-path drag (set duration to 0, re-solve, diff).
//
// Time model: integer day grid, day 0 = project start. An activity with
// duration d (working days of its calendar) starting at s occupies the first
// d working days at-or-after s; finish = day after the last occupied day
// (exclusive). Milestones (d=0) have finish == start.
// ============================================================================
import { posHeap } from './posHeap.ts';

// ----------------------------------------------------------- RNG (seeded)
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ----------------------------------------------------------- Calendars
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// opts (optional, P6-style calendar exceptions on the day grid):
//   nonWorkDays: iterable of day indices removed from the weekly pattern (holidays)
//   workDays:    iterable of day indices added to it (working exceptions)
// A day listed in both is non-working. Without opts the calendar is the plain
// weekly pattern (byte-identical behaviour to the original makeCalendar).
export function makeCalendar(id, name, week, day0, horizon, opts) {
  // week: 7 bools starting Monday; day0: weekday index (0=Mon) of project day 0
  const toSet = (v) => (v instanceof Set ? v : new Set(v || []));
  const nonWork = toSet(opts && opts.nonWorkDays), workX = toSet(opts && opts.workDays);
  const isWork = new Uint8Array(horizon + 2);
  const workList = [];
  const idxBefore = new Int32Array(horizon + 2); // # working days strictly before t
  let c = 0;
  for (let t = 0; t <= horizon + 1; t++) {
    idxBefore[t] = c;
    let w = week[(day0 + t) % 7] ? 1 : 0;
    if (nonWork.has(t)) w = 0; else if (workX.has(t)) w = 1;
    isWork[t] = w;
    if (w && t <= horizon) { workList.push(t); c++; }
  }
  const firstIdxAtOrAfter = new Int32Array(horizon + 2);
  let j = 0;
  for (let t = 0; t <= horizon + 1; t++) {
    while (j < workList.length && workList[j] < t) j++;
    firstIdxAtOrAfter[t] = j;
  }
  const cal = { id, name, week, day0, horizon, isWork, workList, idxBefore, firstIdxAtOrAfter };
  if (nonWork.size || workX.size) {
    cal.exceptions = [...nonWork].filter(t => t >= 0 && t <= horizon + 1).sort((a, b) => a - b);
    cal.workExceptions = [...workX].filter(t => t >= 0 && t <= horizon + 1).sort((a, b) => a - b);
  }
  return cal;
}

// Same shape as makeCalendar(), with individual calendar days removed (holidays).
// Shared by the Spider / XER importers. nonWorkDays: Set or array of day indices.
export function makeCalendarWithExceptions(id, name, week, day0, horizon, nonWorkDays, workDays) {
  return makeCalendar(id, name, week, day0, horizon, { nonWorkDays, workDays });
}
export function calendarHasExceptions(cal) {
  return !!(cal && ((cal.exceptions && cal.exceptions.length) || (cal.workExceptions && cal.workExceptions.length)));
}

export function dayLabel(cal, t) { return DAY_NAMES[(cal.day0 + t) % 7]; }

// finish (exclusive) of an activity of duration d starting at-or-after s
export function addWork(cal, s, d) {
  if (d <= 0) return s;
  const i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(s, cal.horizon))];
  const k = i + d - 1;
  if (k >= cal.workList.length) return cal.horizon + 1;
  return cal.workList[k] + 1;
}
// day the work actually begins (snap forward to a working day)
export function snapStart(cal, s, d) {
  if (d <= 0) return s;
  const i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(s, cal.horizon))];
  return i < cal.workList.length ? cal.workList[i] : cal.horizon + 1;
}
// minimal start s such that finish(s,d) >= X   (used for FF / SF implied starts)
export function minStartForFinish(cal, X, d) {
  if (d <= 0) return X;
  let lo = 0, hi = cal.workList.length - 1, j = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (cal.workList[m] + 1 >= X) { j = m; hi = m - 1; } else lo = m + 1; }
  if (j < 0) return cal.horizon + 1;
  const i = Math.max(0, j - d + 1);
  return cal.workList[i];
}
// maximal start s such that finish(s,d) <= F   (backward pass)
export function maxStartForFinish(cal, F, d) {
  if (d <= 0) return F;
  let lo = 0, hi = cal.workList.length - 1, j = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (cal.workList[m] + 1 <= F) { j = m; lo = m + 1; } else hi = m - 1; }
  if (j < 0 || j - d + 1 < 0) return -1;
  return cal.workList[j - d + 1];
}
// t advanced by `lag` working days (lag may be 0 or negative)
export function advanceWork(cal, t, lag) {
  if (!lag) return t;
  if (lag > 0) {
    const i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(t, cal.horizon))];
    const k = i + lag - 1;
    return k >= cal.workList.length ? cal.horizon + 1 : cal.workList[k] + 1;
  }
  // negative lag: step back |lag| working days
  const n = -lag;
  const i = cal.idxBefore[Math.max(0, Math.min(t, cal.horizon + 1))];
  const k = i - n;
  return k < 0 ? 0 : cal.workList[k];
}
// true when `d` working days from s do not fit the day grid (project horizon H): addWork and the usage arrays would clip them silently
function runsOffGrid(cal, H, s, d) {
  if (s > cal.horizon) return true;
  const k = cal.firstIdxAtOrAfter[Math.max(0, s)] + d - 1;
  return k >= cal.workList.length || cal.workList[k] > H + 1;
}
// why activity `a` cannot be placed: demand above what a resource holds (never fits), else the horizon is too short
function gridError(a, cap, H) {
  const big = Object.entries(a.req || {}).find(([rid, u]) => u > (cap[rid] ?? Infinity));
  return big ? `${a.id} needs ${big[1]} ${big[0]} but only ${cap[big[0]]} exist: it never fits (raise the capacity or lower the demand)`
    : `${a.id} does not fit the ${H}-day horizon: extend the horizon or free its resources`;
}
// working days in [0, t) for a calendar
export function wdBefore(cal, t) { return cal.idxBefore[Math.max(0, Math.min(t, cal.horizon + 1))]; }

// working days of an activity placed at start s with duration d (list of day indices)
function occupiedDays(cal, s, d) {
  const out = [];
  if (d <= 0) return out;
  let i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(s, cal.horizon))];
  for (let k = 0; k < d && i + k < cal.workList.length; k++) out.push(cal.workList[i + k]);
  return out;
}

// ----------------------------------------------------------- Project helpers
export function topoOrder(acts) {
  const ids = acts.map(a => a.id);
  const indeg = new Map(ids.map(id => [id, 0]));
  const succs = new Map(ids.map(id => [id, []]));
  for (const a of acts) for (const p of a.preds) {
    if (!succs.has(p.id)) continue;
    succs.get(p.id).push(a.id);
    indeg.set(a.id, indeg.get(a.id) + 1);
  }
  const q = ids.filter(id => indeg.get(id) === 0);
  const out = [];
  for (let h = 0; h < q.length; h++) { // a cursor, not q.shift(): the same order, linear on a wide network (test:pl6-scale)
    const id = q[h]; out.push(id);
    for (const s of succs.get(id)) { indeg.set(s, indeg.get(s) - 1); if (indeg.get(s) === 0) q.push(s); }
  }
  return out.length === ids.length ? out : null; // null => cycle
}
// One precedence loop as ids in link order (A, B, C: A -> B -> C -> A), null on an acyclic network. Iterative DFS along the predecessors.
export function findCycle(acts) {
  const by = new Map(acts.map(a => [a.id, a])), state = new Map();
  for (const a0 of acts) {
    if (state.has(a0.id)) continue;
    const path = [a0.id], next = [0]; state.set(a0.id, 1);
    while (path.length) {
      const id = path[path.length - 1], preds = by.get(id).preds || [], k = next[next.length - 1]++;
      if (k >= preds.length) { state.set(id, 2); path.pop(); next.pop(); continue; }
      const q = preds[k].id, st = state.get(q);
      if (!by.has(q) || st === 2) continue;
      if (st === 1) return path.slice(path.indexOf(q)).reverse();
      state.set(q, 1); path.push(q); next.push(0);
    }
  }
  return null;
}
export const cycleMessage = cyc => 'Precedence cycle detected: ' + [...cyc, cyc[0]].join(' -> ');
// solveCPM for callers that read its arrays: a refused network throws an Error that says why (never a TypeError on undefined)
function cpmOrThrow(project, opts = {}) {
  const cpm = solveCPM(project, opts);
  if (!cpm.ok) { const e = new Error(cpm.error); e.cycle = cpm.cycle; throw e; }
  return cpm;
}

function byId(project) { const m = new Map(); for (const a of project.activities) m.set(a.id, a); return m; }
function calOf(project, a) { return project.calendars[a.cal || project.defaultCal]; }

// implied earliest start of succ j given pred i at (Si, Fi)
function impliedStart(project, pred, link, succ, Si, Fi, dSucc) {
  const cp = calOf(project, pred), cs = calOf(project, succ);
  const lag = link.lag || 0;
  switch (link.type || 'FS') {
    case 'FS': return advanceWork(cp, Fi, lag);
    case 'SS': return advanceWork(cp, Si, lag);
    case 'FF': return minStartForFinish(cs, advanceWork(cp, Fi, lag), dSucc);
    case 'SF': return minStartForFinish(cs, advanceWork(cp, Si, lag), dSucc);
    default: return advanceWork(cp, Fi, lag);
  }
}

// ----------------------------------------------------------- Status / constraints / LOE (P6 semantics, optional)
// All of these fields are OPTIONAL. A project without them schedules exactly as
// before (plain CPM from day 0). See README-xer.md for the P6 mapping.
//   project.dataDate            day index of the data date (default 0)
//   a.status                    'NotStart' (default) | 'Active' | 'Complete'
//   a.actStart / a.actFinish    day indices (finish exclusive) for started / completed work
//   a.remain                    remaining working days of an Active activity
//   a.cstr / a.cstr2            { type, day }  type ∈ SNET SNLT FNET FNLT SO FO MSO MFO ALAP
//   a.kind                      'LOE' → level of effort: spans preds→succs, never drives
export const CSTR_TYPES = ['SNET', 'SNLT', 'FNET', 'FNLT', 'SO', 'FO', 'MSO', 'MFO', 'ALAP'];
const statusOf = (a) => {
  const s = a.status || 'NotStart';
  if (s === 'In Progress' || s === 'TK_Active') return 'Active';
  if (s === 'Completed' || s === 'TK_Complete') return 'Complete';
  return s;
};
const isLOE = (a) => a.kind === 'LOE';
const isComplete = (a) => statusOf(a) === 'Complete';
const isActive = (a) => statusOf(a) === 'Active';
function cstrList(a) { const out = []; if (a.cstr && a.cstr.type) out.push(a.cstr); if (a.cstr2 && a.cstr2.type) out.push(a.cstr2); return out; }
const hasCstr = (a, ...types) => cstrList(a).some(c => types.includes(c.type));
// Un-interruptible activity (a.intr.continuous, the F69 "continuous work" box; ENG-016): its d working days are d days in a row, never
// around a weekend or a holiday. wholeStart = the earliest such start at or after s, wholeStartBack = the latest at or before s; both
// give s back when the calendar has no run of d working days (nothing to keep whole). A mandatory date pins the activity as before.
const noSplit = (a) => !!(a.intr && a.intr.continuous) && !hasCstr(a, 'MSO', 'MFO');
const isWhole = (cal, t, d) => cal.isWork[t] === 1 && addWork(cal, t, d) === t + d;
function wholeStart(cal, s, d) { for (let t = Math.max(0, s); t <= cal.horizon; t++) if (isWhole(cal, t, d)) return t; return s; }
function wholeStartBack(cal, s, d) { for (let t = Math.min(s, cal.horizon); t >= 0; t--) if (isWhole(cal, t, d)) return t; return s; }
// Interruptible activity on the day grid (F69 / Spider Split; P1). Opt-in twice: the activity flag a.intr.split AND the interruption option
// ('allow' | 'restrict') carried by the project (ext.F69.options, else the Spider source's schedmate.interruptions); off = placed whole, as before.
// An activity that can split works while its resources are free and pauses on a day one is short, with the same rules as the Spider RSC
// (spiderRsc.js placeSplit): a free window shorter than the minimum continuous run is skipped unless it finishes the work; with 'restrict' a
// pause longer than the limit restarts the activity after that pause. Calendar breaks are not pauses (runs count working days). Continuous work,
// stages, in-progress work and mandatory dates keep it whole. Hours (minimum, limit) become days at the calendar's mean work day.
// The minimum is the larger of the activity's (f_InterruptNotLong) and the project's (the option's minChunk, Spider WORKMIN); ASSUMED: the Spider text does not say how the
// two combine, both are "not less than" bounds so both must hold.
const interruptOpt = (project) => {
  const v = (project.ext && project.ext.F69 && project.ext.F69.options) || (project.spiderSource && project.spiderSource.schedmate && project.spiderSource.schedmate.interruptions);
  return v && (v.mode === 'allow' || v.mode === 'restrict') ? v : null;
};
const canSplit = (a) => !!(a.intr && a.intr.split) && !a.intr.stages && !noSplit(a) && !hasCstr(a, 'MSO', 'MFO') && a.dur > 0 && !!a.req && Object.values(a.req).some(Boolean);
export const projectSplits = (project) => !!interruptOpt(project) && project.activities.some(canSplit);
function meanDayHours(project, a) { // hpdFor (activityTypes.js) without its imports: Spider source calendar, else the F03 calendar book, else 8 h
  const src = project.spiderSource, code = String(a.cal || project.defaultCal), n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  const bk = !src && project.ext && project.ext.F03 && project.ext.F03.book, bc = bk && (bk.calendars || []).find(x => String(x.code) === code), bw = bc && (bk.weeks || []).find(x => x.code === bc.weekCode);
  const hs = (bw && bw.days || []).map(iv => (iv || []).reduce((s, [x, y]) => s + Math.max(0, y - x), 0) / 60).filter(h => h > 0); // meanWorkDay of calendarBook.js
  if (hs.length) return hs.reduce((s, h) => s + h, 0) / hs.length;
  const c = src && (src.calendars || []).find(x => String(x.Code) === code), w = c && (src.weeks || []).find(x => String(x.Code) === String(c.WeekCode));
  const wd = c ? n(c.WorkDays) || n(w && w.WorkDays) : 0;
  return (c && (n(c.MeanWorkDay) || n(w && w.MeanWorkDay) || (wd ? (n(c.WorkHours) || n(w && w.WorkHours)) / wd : 0))) || 8;
}
// working days (day indices) of d days of work from es: runs of free working days, free(t) says whether day t holds the demand; null = off the grid
function splitDays(cal, es, d, minRun, maxPause, free) {
  const W = cal.workList;
  if (es > cal.horizon) return null;
  let i = cal.firstIdxAtOrAfter[Math.max(0, es)];
  for (;;) {
    const got = []; let end = -1, restart = false;
    while (got.length < d) {
      if (i >= W.length) return null;
      const rem = d - got.length; let j = i;
      while (j < W.length && j - i < rem && free(W[j])) j++;
      const run = j - i;
      if (run === 0) { i++; continue; }
      if (run < minRun && run < rem) { i = j; continue; } // a window shorter than the minimum continuous run
      if (end >= 0 && maxPause != null && i - end > maxPause) { restart = true; break; }
      for (let k = i; k < j; k++) got.push(W[k]);
      end = i = j;
    }
    if (!restart) return got;
  }
}
// [start, finish) pieces of a day list: a new piece starts where a working day was skipped
function piecesOfDays(cal, days) {
  const out = [[days[0], days[0] + 1]];
  for (let k = 1; k < days.length; k++) { if (cal.idxBefore[days[k]] === cal.idxBefore[days[k - 1]] + 1) out[out.length - 1][1] = days[k] + 1; else out.push([days[k], days[k] + 1]); }
  return out;
}
export function projectHasProgress(project) {
  if ((project.dataDate | 0) > 0) return true;
  return project.activities.some(a => a.status && a.status !== 'NotStart');
}
export function projectHasConstraints(project) { return project.activities.some(a => cstrList(a).length > 0); }
export function projectHasLOE(project) { return project.activities.some(isLOE); }
export function projectHasExceptions(project) { return Object.values(project.calendars || {}).some(calendarHasExceptions); }
// true when none of the P6 extensions are in use → every legacy code path applies unchanged
export function isPlainProject(project) {
  return !projectHasProgress(project) && !projectHasConstraints(project) && !projectHasLOE(project) && !projectHasExceptions(project);
}
// latest start for finish lf; when the grid has fewer than d working days before lf
// (only reachable through date constraints) extrapolate so negative float stays finite
function lsFromLf(cal, lf, d) { if (d <= 0) return lf; const r = maxStartForFinish(cal, lf, d); return r < 0 ? lf - d : r; }

// Forward-pass constraints: SNET/SO/FNET/FO can only push early dates later; MSO/MFO
// pin them (P6 mandatory) and a logic violation is recorded when the pin is earlier
// than logic allows. SNLT/FNLT/ALAP act on late dates only.
function applyForwardCstr(a, cal, d, esLogic, violations) {
  let es = esLogic, efFixed = null;
  for (const c of cstrList(a)) {
    const day = c.day | 0;
    switch (c.type) {
      case 'SNET': case 'SO': es = Math.max(es, day); break;
      case 'FNET': case 'FO': es = Math.max(es, d > 0 ? minStartForFinish(cal, day, d) : day); break;
      case 'MSO':
        if (day < esLogic) violations.push({ id: a.id, type: 'MSO', day, logic: esLogic, msg: a.id + ': mandatory start day ' + day + ' is before logic allows (' + esLogic + ')' });
        es = day; break;
      case 'MFO': {
        const efLogic = d > 0 ? addWork(cal, esLogic, d) : esLogic;
        if (day < efLogic) violations.push({ id: a.id, type: 'MFO', day, logic: efLogic, msg: a.id + ': mandatory finish day ' + day + ' is before logic allows (' + efLogic + ')' });
        es = d > 0 ? minStartForFinish(cal, day, d) : day; efFixed = day; break;
      }
      default: break;
    }
  }
  return { es, efFixed };
}
// Backward-pass constraints: caps on late dates (negative float allowed).
function applyBackwardCstr(a, cal, d, ls, lf) {
  for (const c of cstrList(a)) {
    const day = c.day | 0;
    switch (c.type) {
      case 'SNLT': case 'SO': if (day < ls) { ls = day; lf = d > 0 ? addWork(cal, ls, d) : ls; } break;
      case 'FNLT': case 'FO': if (day < lf) { lf = day; ls = lsFromLf(cal, lf, d); } break;
      case 'MSO': ls = day; lf = d > 0 ? addWork(cal, day, d) : day; break;
      case 'MFO': lf = day; ls = lsFromLf(cal, day, d); break;
      default: break;
    }
  }
  return { ls, lf };
}
// Backward-pass twins of advanceWork / addWork that keep going below project day 0 (QA-10): before the grid every day
// counts as one working day and day t < 0 has working-day index t, the same extrapolation as wdAt. On days >= 0 they
// return exactly what advanceWork / addWork return, so only dates that used to be clamped to day 0 change.
function advanceWorkBack(cal, t, lag) {
  if (!lag) return t;
  if (t >= 0 && lag > 0) return advanceWork(cal, t, lag);
  const i = t < 0 ? t : cal.idxBefore[Math.min(t, cal.horizon + 1)];
  if (lag > 0) { const k = i + lag - 1; return k < 0 ? k + 1 : k >= cal.workList.length ? cal.horizon + 1 : cal.workList[k] + 1; }
  const k = i + lag;
  return k < 0 ? k : cal.workList[k];
}
function addWorkBack(cal, s, d) {
  if (d <= 0 || s >= 0) return addWork(cal, s, d);
  const k = s + d - 1;
  return k < 0 ? k + 1 : k >= cal.workList.length ? cal.horizon + 1 : cal.workList[k] + 1;
}
// latest finish of `id` such that every successor keeps the given (start, finish) dates
function latestFinishFromSuccs(project, map, id, links, base, sStart, sFinish, d, skip, neg) {
  const a = map.get(id), cal = calOf(project, a);
  const adv = neg ? advanceWorkBack : advanceWork, add = neg ? addWorkBack : addWork; // neg (date constraints): late dates may run below day 0
  let lf = base;
  for (const { succ, link } of links) {
    const sa = map.get(succ); if (!sa || skip(sa)) continue;
    const lag = link.lag || 0, cp = cal;
    switch (link.type || 'FS') {
      case 'FS': lf = Math.min(lf, adv(cp, sStart(succ), -lag)); break;
      case 'SS': { const ls = adv(cp, sStart(succ), -lag); lf = Math.min(lf, add(cal, ls, d)); break; }
      case 'FF': lf = Math.min(lf, adv(cp, sFinish(succ), -lag)); break;
      case 'SF': { const ls = adv(cp, sFinish(succ), -lag); lf = Math.min(lf, add(cal, ls, d)); break; }
    }
  }
  return lf;
}
// LOE / hammock dates from the dates of what it is linked to (P6: start = earliest
// FS/SS predecessor date, finish = latest FF/SF-successor date; never drives anything).
function placeLOE(project, map, succLinks, id, S, F, DD) {
  const a = map.get(id), cal = calOf(project, a);
  const starts = [], fins = [];
  for (const p of a.preds) {
    const pa = map.get(p.id); if (!pa || isLOE(pa) || S[p.id] == null) continue;
    const cp = calOf(project, pa), lag = p.lag || 0;
    switch (p.type || 'FS') {
      case 'FS': starts.push(advanceWork(cp, F[p.id], lag)); break;
      case 'SS': starts.push(advanceWork(cp, S[p.id], lag)); break;
      case 'FF': fins.push(advanceWork(cp, F[p.id], lag)); break;
      case 'SF': fins.push(advanceWork(cp, S[p.id], lag)); break;
    }
  }
  for (const { succ, link } of succLinks.get(id) || []) {
    const sa = map.get(succ); if (!sa || isLOE(sa) || S[succ] == null) continue;
    const lag = link.lag || 0;
    switch (link.type || 'FS') {
      case 'FF': fins.push(advanceWork(cal, F[succ], -lag)); break;
      case 'FS': fins.push(advanceWork(cal, S[succ], -lag)); break;
      case 'SS': starts.push(advanceWork(cal, S[succ], -lag)); break;
      case 'SF': fins.push(advanceWork(cal, F[succ], -lag)); break;
    }
  }
  let s, f;
  if (isComplete(a)) { s = a.actStart ?? DD; f = Math.max(s, a.actFinish ?? s); }
  else {
    s = isActive(a) ? (a.actStart ?? DD) : (starts.length ? Math.min(...starts) : DD);
    f = fins.length ? Math.max(...fins) : addWork(cal, Math.max(s, DD), a.dur || 0);
    if (f < s) f = s;
    if (!starts.length && fins.length && !isActive(a)) s = Math.max(DD, a.dur > 0 ? lsFromLf(cal, f, a.dur) : f);
  }
  S[id] = s; F[id] = f;
  return wdBetween(cal, s, f);
}
export function wdBetween(cal, s, f) { return wdBefore(cal, f) - wdBefore(cal, s); }
// the project finish as a calendar day (UX-04): one convention for every screen, see util/finishDay.js
export { finishDayOf } from '../util/finishDay.js';
// Working days of `cal` before day t, continued as one-per-day outside the grid (negative days, past the horizon) so
// float stays finite and ordered for constraint-induced extrapolated dates. On a calendar where every day works this
// is t itself, so float on a continuous calendar is exactly the elapsed-day difference it always was.
function wdAt(cal, t) {
  if (t < 0) return t;
  const h = cal.horizon + 1;
  return t > h ? cal.idxBefore[h] + (t - h) : cal.idxBefore[t];
}
// Float from day `from` to day `to` measured in WORKING time of the activity's own calendar (P6 / SDPM Layout).
// The grid keeps early starts unsnapped (a successor of a Friday finish has ES = Saturday while it really starts
// Monday), so a plain `to - from` counts the weekend as float; counting working days does not.
function floatWd(cal, from, to) { return wdAt(cal, to) - wdAt(cal, from); }

// ----------------------------------------------------------- CPM
// opts.durOverride {id: dur}; opts.outOfSequence 'retained' (default, P6 retained
// logic: remaining work of an in-progress activity waits for its predecessors) |
// 'progressOverride' (remaining work starts at the data date, predecessors ignored).
// SCH-002 on the day grid, all opt-in (absent: the code below runs byte for byte as before; the golden hashes pin it):
//   opts.direction 'backward' [+ opts.targetFinish, a day]: the backward pass starts from the target (else the forward finish) and the schedule on screen is res.placed = { S, F }: the
//     forward pass re-run from the earliest late start of the not-started work (Spider: the project start moves, parallel work stays as soon as possible from there).
//   opts.asap 'alap': res.placed = every not-started activity at its late start (the forward pass re-run with each LS as a start floor, so logic still wins when the float is negative).
//   ES / EF / LS / LF / TF always describe the ASAP network (float = late start - early start); only res.placed moves. ASSUMED: backward + alap = alap (the PRD gives the flags, not the rule).
// opts.floor (a day, or { id: day }) and opts.placing are the internal start floor and flag of that re-run.
export function solveCPM(project, opts = {}) { return cpmSolve(project, opts, null); }

// SCH-014: the same solve, continued from an earlier one. `prev` = a solveCPM / solveCPMFrom result for an EARLIER version of `project` (an edit of some activities: a duration,
// a link, a calendar, a status, a constraint, a demand ...). Only the activities whose objects changed, and what their dates reach forward and backward, are recomputed by the
// very node rules the full solve runs; resource usage moves by the difference; the result equals the full solve's (key order included, scripts/test-cpm-incr-prop.mjs).
// What the dirty-set pass does not model solves in full, silently: a different calendar book / data date / horizon, activities added, removed or reordered, level-of-effort
// or ALAP activities, fractional demands, solver options, a bulk edit, a `prev` that was not made here. It never answers differently from solveCPM(project).
export function solveCPMFrom(prev, project, opts = {}) {
  const inc = prev && Object.keys(opts).length === 0 ? incPrepare(prev, project) : null;
  return cpmSolve(project, opts, inc);
}
const CPM_STATE = new WeakMap(); // result -> { project, acts, map, RLS, makespan0, order, succLinks, unsafe, cstr, intReq, oos }: what solveCPMFrom needs from the solve it continues
const anyCstr = (acts) => { for (const a of acts) if ((a.cstr && a.cstr.type) || (a.cstr2 && a.cstr2.type)) return true; return false; };
const incUnsafe = (acts) => { for (const a of acts) if ((a.cstr && a.cstr.type === 'ALAP') || (a.cstr2 && a.cstr2.type === 'ALAP')) return true; return false; }; // the ALAP pass reads the whole network
const intReqs = (a) => { if (a.req) for (const k in a.req) if (!Number.isInteger(a.req[k])) return false; return true; }; // an Int16Array add of a fraction is not undone by its subtraction
const samePreds = (x, y) => { if (x === y) return true; if (!x || !y || x.length !== y.length) return false; for (let i = 0; i < x.length; i++) if (x[i].id !== y[i].id || x[i].type !== y[i].type || x[i].lag !== y[i].lag) return false; return true; };
function succLinksOf(acts) {
  const m = new Map(acts.map(a => [a.id, []]));
  for (const a of acts) for (const p of a.preds) if (m.has(p.id)) m.get(p.id).push({ succ: a.id, link: p });
  return m;
}
function incPrepare(prev, project) {
  const st = CPM_STATE.get(prev);
  if (!st || !prev.ok || !st.intReq || st.oos !== 'retained' || !project || !Array.isArray(project.activities)) return null;
  const P0 = st.project, A0 = st.acts, A1 = project.activities, n = A1.length;
  if (P0.dataDate !== project.dataDate || P0.calendars !== project.calendars || P0.defaultCal !== project.defaultCal || P0.horizon !== project.horizon || A0.length !== n) return null;
  const changed = [];
  for (let i = 0; i < n; i++) if (A1[i] !== A0[i]) { if (A1[i].id !== A0[i].id || !intReqs(A1[i]) || isLOE(A1[i]) !== isLOE(A0[i])) return null; changed.push(i); }
  if (changed.length > 8 && changed.length * 4 > n) return null; // a bulk edit: the full solve is as fast
  if (st.unsafe || incUnsafe(A1) || anyCstr(A1) !== st.cstr) return null; // a first (or last) date constraint lets late dates run below day 0 for the whole network
  let linksChanged = false;
  for (const i of changed) if (!samePreds(A0[i].preds, A1[i].preds)) { linksChanged = true; break; }
  let order = st.order, succLinks = st.succLinks;
  if (linksChanged) { order = topoOrder(A1); if (!order) return null; succLinks = succLinksOf(A1); }
  const pos = new Map(); order.forEach((id, k) => pos.set(id, k));
  return { res: prev, st, order, pos, succLinks, changed, orderChanged: linksChanged && order.some((id, k) => id !== st.order[k]), A0, resChanged: P0.resources !== project.resources };
}
function cpmSolve(project, opts, inc) {
  const durOv = opts.durOverride || {};
  const oos = opts.outOfSequence || 'retained';
  const DD = project.dataDate | 0;
  const acts = project.activities;
  const map = byId(project);
  const order = inc ? inc.order : topoOrder(acts);
  if (!order) { const cycle = findCycle(acts); return { ok: false, error: cycle ? cycleMessage(cycle) : 'Precedence cycle detected', cycle }; }
  const D = id => (id in durOv ? durOv[id] : map.get(id).dur);
  // an incremental solve starts from copies of the earlier result: that result stays as it was. The copy walks the keys in the order the earlier solve gave them (forward values in
  // topological order, backward ones in reverse, hammocks last): about 6x quicker than { ...o } on 5,000 keys, and the same property order.
  let fkeys = null, bkeys = null;
  if (inc) {
    const lo = inc.st.order.filter(id => isLOE(inc.st.map.get(id))), nl = inc.st.order.filter(id => !isLOE(inc.st.map.get(id)));
    fkeys = nl.concat(lo); bkeys = nl.reverse().concat(lo);
  }
  const from = (k) => {
    if (!inc) return {};
    const o = k === 'RLS' ? inc.st.RLS : inc.res[k], keys = k === 'LF' || k === 'LS' || k === 'RLS' || k === 'TF' ? bkeys : fkeys, r = {};
    for (let i = 0; i < keys.length; i++) r[keys[i]] = o[keys[i]];
    return r;
  };
  let ES = from('ES'), EF = from('EF'), S = from('S'), F = from('F'), RS = from('RS'), REM = from('REM');
  const violations = [];
  const loes = [];
  // ---- forward pass. fwd(id, vio) is the one node rule: the full pass runs it down the order, the incremental pass on the dirty nodes only
  const fwd = (id, vio) => {
    const a = map.get(id), cal = calOf(project, a), st = statusOf(a);
    if (isLOE(a)) { if (!inc) loes.push(id); return; }
    const d = D(id);
    if (st === 'Complete') { // frozen at actuals
      const s = a.actStart ?? DD, f = Math.max(s, a.actFinish ?? addWork(cal, s, d));
      ES[id] = s; EF[id] = f; S[id] = s; F[id] = f; RS[id] = f; REM[id] = 0;
      return;
    }
    const rem = st === 'Active' ? Math.max(0, a.remain ?? d) : d;
    let logic = 0;
    if (st !== 'Active' || oos !== 'progressOverride') {
      for (const p of a.preds) {
        const pa = map.get(p.id); if (!pa || isLOE(pa)) continue;
        logic = Math.max(logic, impliedStart(project, pa, p, a, ES[p.id], EF[p.id], rem));
      }
    }
    if (st === 'Active') { // started: start frozen, remaining work from max(data date, retained logic)
      const s = a.actStart ?? DD, rs = Math.max(DD, logic, s);
      ES[id] = s; S[id] = s; RS[id] = rs; REM[id] = rem;
      EF[id] = rem > 0 ? addWork(cal, rs, rem) : rs; F[id] = EF[id];
      return;
    }
    const es0 = Math.max(DD, logic, opts.floor ? (typeof opts.floor === 'number' ? opts.floor : opts.floor[id] || 0) : 0);
    let { es, efFixed } = applyForwardCstr(a, cal, d, es0, vio);
    if (d > 0 && noSplit(a)) es = wholeStart(cal, es, d);
    ES[id] = es; EF[id] = efFixed != null ? efFixed : addWork(cal, es, d);
    S[id] = d > 0 ? snapStart(cal, es, d) : es; F[id] = EF[id]; RS[id] = S[id]; REM[id] = d;
  };
  let fwdMoved = null, fwdTouched = 0; // incremental: the ids whose forward values moved; how many nodes the dirty set re-solved
  if (!inc) for (const id of order) fwd(id, violations);
  else {
    const vioBy = new Map(); // a node's violations are the ones of its own rule: kept for the nodes not recomputed, replaced for the others
    for (const v of inc.res.violations) { const l = vioBy.get(v.id); if (l) l.push(v); else vioBy.set(v.id, [v]); }
    fwdMoved = new Set();
    const heap = posHeap(1), queued = new Set(), mark = (id) => { if (!queued.has(id)) { queued.add(id); heap.push(inc.pos.get(id)); } };
    for (const i of inc.changed) { const id = acts[i].id; mark(id); for (const { succ } of inc.succLinks.get(id)) mark(succ); } // a successor reads the changed node's calendar and kind too
    while (heap.size) {
      const id = order[heap.pop()], o0 = ES[id], o1 = EF[id], o2 = S[id], o3 = F[id], o4 = RS[id], o5 = REM[id], vio = [];
      fwd(id, vio);
      if (vio.length) vioBy.set(id, vio); else vioBy.delete(id);
      if (ES[id] !== o0 || EF[id] !== o1 || S[id] !== o2 || F[id] !== o3 || RS[id] !== o4 || REM[id] !== o5) { fwdMoved.add(id); for (const { succ } of inc.succLinks.get(id)) mark(succ); }
    }
    fwdTouched = queued.size;
    if (vioBy.size) for (const id of order) { const l = vioBy.get(id); if (l) violations.push(...l); }
  }
  if (inc) for (const id of order) if (isLOE(map.get(id))) loes.push(id); // (the spans are placed again below, in the order the full pass finds them)
  let makespan = acts.reduce((m, a) => (isLOE(a) ? m : Math.max(m, EF[a.id])), 0);
  const makespan0 = makespan; // before the LOE spans // not Math.max(...list): the spread overflows the stack above about 120,000 activities
  // ---- backward pass
  const succLinks = inc ? inc.succLinks : succLinksOf(acts);
  let LF = from('LF'), LS = from('LS'), RLS = from('RLS'), TF = from('TF');
  const target = opts.direction === 'backward' && Number.isFinite(opts.targetFinish) ? opts.targetFinish : null;
  const allowNeg = projectHasConstraints(project) || target != null;
  const skipLate = (sa) => isLOE(sa) || isComplete(sa) || (oos === 'progressOverride' && isActive(sa));
  const lateStartOf = (sid) => (isActive(map.get(sid)) ? RLS[sid] : LS[sid]);
  const lateFinishOf = (sid) => LF[sid];
  const bwd = (id) => {
    const a = map.get(id), cal = calOf(project, a), st = statusOf(a);
    if (isLOE(a)) return;
    if (st === 'Complete') { LS[id] = S[id]; LF[id] = F[id]; RLS[id] = F[id]; TF[id] = 0; return; }
    const d = st === 'Active' ? REM[id] : D(id);
    let lf = latestFinishFromSuccs(project, map, id, succLinks.get(id), target != null ? target : makespan, lateStartOf, lateFinishOf, d, skipLate, allowNeg);
    if (st === 'Active') { LF[id] = lf; RLS[id] = lsFromLf(cal, lf, d); LS[id] = S[id]; TF[id] = floatWd(cal, EF[id], LF[id]); return; }
    let ls = lsFromLf(cal, lf, d);
    ({ ls, lf } = applyBackwardCstr(a, cal, d, ls, lf));
    if (d > 0 && noSplit(a)) { const w = wholeStartBack(cal, ls, d); if (w !== ls) { ls = w; lf = addWork(cal, w, d); } }
    if (ls < 0 && !allowNeg) ls = 0; // legacy clamp; negative float only through date constraints
    LF[id] = lf; LS[id] = ls; RLS[id] = ls;
    TF[id] = floatWd(cal, ES[id], LS[id]);
  };
  if (!inc || makespan !== inc.st.makespan0) for (let k = order.length - 1; k >= 0; k--) bwd(order[k]); // every node's latest finish is capped by the project finish: it moved, so walk them all
  else {
    const heap = posHeap(-1), queued = new Set(), mark = (id) => { if (!queued.has(id) && map.has(id)) { queued.add(id); heap.push(inc.pos.get(id)); } };
    for (const i of inc.changed) { const id = acts[i].id; mark(id); for (const p of acts[i].preds) mark(p.id); for (const p of inc.A0[i].preds) mark(p.id); } // a link or a successor's kind moves a predecessor's late dates
    for (const id of fwdMoved) mark(id); // float reads the node's own early dates
    while (heap.size) {
      const id = order[heap.pop()], o0 = LF[id], o1 = LS[id], o2 = RLS[id], o3 = TF[id];
      bwd(id);
      if (LF[id] !== o0 || LS[id] !== o1 || RLS[id] !== o2 || TF[id] !== o3) for (const p of map.get(id).preds) mark(p.id);
    }
  }
  if (inc && inc.orderChanged) { // the same numbers, in the key order a full solve gives (forward objects in topological order, backward ones in reverse)
    const fw = (o) => { const r = {}; for (const id of order) if (!isLOE(map.get(id))) r[id] = o[id]; return r; }, bw = (o) => { const r = {}; for (let k = order.length - 1; k >= 0; k--) if (!isLOE(map.get(order[k]))) r[order[k]] = o[order[k]]; return r; };
    ES = fw(ES); EF = fw(EF); S = fw(S); F = fw(F); RS = fw(RS); REM = fw(REM); LF = bw(LF); LS = bw(LS); RLS = bw(RLS); TF = bw(TF);
  }
  // ---- ALAP (P6: as late as possible without delaying any successor's early dates,
  // i.e. free float is consumed; no successors → at the late finish). Reverse topo
  // order so chained ALAP activities move together.
  if (!inc) for (let k = order.length - 1; k >= 0; k--) { // (an incremental solve has no ALAP activity: incPrepare)
    const id = order[k], a = map.get(id);
    if (isLOE(a) || statusOf(a) !== 'NotStart' || !hasCstr(a, 'ALAP')) continue;
    const cal = calOf(project, a), d = D(id);
    const bound = latestFinishFromSuccs(project, map, id, succLinks.get(id), LF[id],
      (sid) => (isActive(map.get(sid)) ? RS[sid] : ES[sid]), (sid) => EF[sid], d, skipLate, allowNeg);
    let es2 = lsFromLf(cal, bound, d);
    if (d > 0 && noSplit(a)) es2 = wholeStartBack(cal, es2, d);
    if (es2 > ES[id]) {
      ES[id] = es2; EF[id] = d > 0 ? addWork(cal, es2, d) : es2;
      S[id] = d > 0 ? snapStart(cal, es2, d) : es2; F[id] = EF[id]; RS[id] = S[id];
      TF[id] = floatWd(cal, ES[id], LS[id]);
    }
  }
  // ---- LOE spans (after every driving activity has its dates)
  const loeDur = {};
  for (const id of loes) {
    loeDur[id] = placeLOE(project, map, succLinks, id, S, F, DD);
    ES[id] = S[id]; EF[id] = F[id]; LS[id] = S[id]; LF[id] = F[id]; RS[id] = S[id]; REM[id] = loeDur[id]; TF[id] = 0;
  }
  if (loes.length) makespan = Math.max(makespan, ...loes.map(id => F[id]));
  const critical = new Set();
  for (const a of acts) if (TF[a.id] <= 0 && !isLOE(a) && !isComplete(a)) critical.add(a.id);
  let placed;
  if ((opts.direction === 'backward' || opts.asap === 'alap') && !opts.placing) {
    let floor = 0;
    if (opts.asap === 'alap') { floor = {}; for (const a of acts) if (!isLOE(a) && statusOf(a) === 'NotStart') floor[a.id] = LS[a.id]; }
    else { let s0 = Infinity; for (const a of acts) if (!isLOE(a) && statusOf(a) === 'NotStart') s0 = Math.min(s0, LS[a.id]); floor = s0 < Infinity && s0 > DD ? s0 : 0; }
    const r = solveCPM(project, { ...opts, direction: undefined, asap: undefined, targetFinish: undefined, floor, placing: true });
    if (r.ok) placed = { S: r.S, F: r.F, makespan: r.makespan, usage: r.usage, overloads: r.overloads }; // usage / overloads: the histogram of the placed dates
  }
  let usage;
  if (inc && !inc.resChanged) { // the earlier usage, moved by what the changed activities booked before and book now
    usage = {};
    for (const r of project.resources) usage[r.id] = inc.res.usage[r.id].slice();
    const old = new Map(inc.changed.map(i => [inc.A0[i].id, inc.A0[i]]));
    for (const id of fwdMoved) if (!old.has(id)) old.set(id, map.get(id));
    for (const id of new Set([...fwdMoved, ...inc.changed.map(i => acts[i].id)])) {
      bookUsage(project, usage, old.get(id), inc.res.S, durOv, { RS: inc.res.RS, REM: inc.res.REM }, -1);
      bookUsage(project, usage, map.get(id), S, durOv, { RS, REM }, 1);
    }
  } else usage = computeUsage(project, S, F, durOv, { RS, REM });
  const res = {
    ok: true, mode: 'cpm', S, F, ES, EF, LS, LF, TF, critical, makespan, ...(placed ? { placed } : {}),
    makespanWd: wdBefore(project.calendars[project.defaultCal], makespan),
    usage, overloads: findOverloads(project, usage, makespan), order: inc && order === inc.st.order ? order.slice() : order,
    dataDate: DD, RS, REM, loeDur, violations,
  };
  if (inc) { Object.defineProperty(res, 'touched', { value: fwdTouched }); Object.defineProperty(res, 'incremental', { value: true }); } // touched = the status bar's "N of M act touched" (L-12); (not enumerable: the result is the full solve's, key for key; tests read this to see the dirty-set pass ran)
  if (!Object.keys(durOv).length && !opts.direction && !opts.asap && !opts.floor && !opts.placing) {
    CPM_STATE.set(res, { project, acts, map, RLS, makespan0, order: res.order.slice(), succLinks, oos, cstr: allowNeg, unsafe: inc ? false : incUnsafe(acts), intReq: inc ? inc.st.intReq : acts.every(intReqs) });
  }
  return res;
}

// Resource usage. ext {RS, REM}: in-progress activities consume their remaining
// window only; completed activities and LOE consume nothing (the past is not
// levelled; LOE effort is spread, not scheduled).
function computeUsage(project, S, F, durOv = {}, ext = null) {
  const H = project.horizon;
  const usage = {};
  for (const r of project.resources) usage[r.id] = new Int16Array(H + 2);
  for (const a of project.activities) bookUsage(project, usage, a, S, durOv, ext, 1);
  return usage;
}
// what one activity books on the usage arrays (sign -1 takes it back: solveCPMFrom)
function bookUsage(project, usage, a, S, durOv, ext, sign) {
  if (isLOE(a) || isComplete(a)) return;
  let d = (a.id in durOv ? durOv[a.id] : a.dur), s = S[a.id];
  if (isActive(a)) { d = ext && ext.REM ? ext.REM[a.id] : Math.max(0, a.remain ?? d); s = ext && ext.RS ? ext.RS[a.id] : Math.max(project.dataDate | 0, s); }
  if (d <= 0) return;
  const days = occupiedDays(calOf(project, a), s, d);
  for (const [rid, units] of Object.entries(a.req || {})) {
    if (!units || !usage[rid]) continue;
    for (const t of days) usage[rid][t] += sign * units;
  }
}

function findOverloads(project, usage, makespan) {
  const out = [];
  for (const r of project.resources) {
    const u = usage[r.id]; let runStart = -1, peak = 0;
    for (let t = 0; t <= makespan + 1; t++) {
      const over = u[t] > r.cap;
      if (over && runStart < 0) { runStart = t; peak = u[t]; }
      if (over) peak = Math.max(peak, u[t]);
      if (!over && runStart >= 0) { out.push({ res: r.id, from: runStart, to: t, peak }); runStart = -1; }
    }
  }
  return out;
}

// ----------------------------------------------------------- AIRL (serial placement)
// The loop, verbatim from the method:
//  1. go down the priority list to the first unscheduled task whose preds are all placed
//  2. find the earliest start allowed by precedence
//  3. push it later until every resource it needs is available for its whole run
//  4. repeat
// P6 extensions (all optional, no effect on a plain project): completed and
// in-progress activities are pre-placed at their actuals (in-progress ones book
// resources for their remaining window only, starting at max(data date, retained
// logic)); not-started work never starts before the data date; SNET/FNET/SO/FO
// and mandatory dates push the precedence start like in solveCPM; LOE activities
// are placed last, spanning their neighbours, and consume no resources. An ALAP
// activity starts at its CPM late start and moves only later, when logic or a
// resource is in the way. The CPM result still reports the ALAP dates.
export function airl(project, priority, opts = {}) {
  const durOv = opts.durOverride || {};
  const capOv = opts.capOverride || {};
  const capDay = opts.capDay || null; // F57 option: { rid: Int16Array } available quantity per project day; absent = constant capacity (default, byte-identical)
  // L-11 option (engineOptions.js varLoad): { mode: 'spider' | 'extend' | 'minimum', min: { actId: { rid: floorUnits } } }. Absent or no range = the placement below, byte-identical.
  // spider: a variable assignment books its floor while placing and rises towards its Number on free capacity afterwards (Spider's rule, durations unchanged; a start can move earlier); minimum: the floor for the whole
  // duration (RCS-014); extend: the lower load for a longer time (workload kept) when that finishes the activity earlier. ASSUMED: no Spider evidence for the day grid; units stay whole.
  const vlOpt = opts.varLoad || null, vl = vlOpt && vlOpt.min && Object.keys(vlOpt.min).length ? vlOpt : null, vlOut = vlOpt ? { mode: vlOpt.mode, acts: {}, extended: {} } : null, vlTop = [];
  const oos = opts.outOfSequence || 'retained';
  const DD = project.dataDate | 0;
  const acts = project.activities;
  const map = byId(project);
  const H = project.horizon;
  const D = id => (id in durOv ? durOv[id] : map.get(id).dur);
  const cap = {}; for (const r of project.resources) cap[r.id] = (r.id in capOv ? capOv[r.id] : r.cap);
  const usage = {}; for (const r of project.resources) usage[r.id] = new Int16Array(H + 2);
  const S = {}, F = {};
  const placed = new Set();
  const events = [];
  const violations = [];
  const splitOpt = interruptOpt(project), splitOn = !!splitOpt, pieces = {}; // P1: pieces[id] only for an activity that really paused
  const dayFree = (req, t) => { for (const [rid, units] of Object.entries(req)) { if (!units || !usage[rid]) continue; const lim = capDay && capDay[rid] ? capDay[rid][t] : cap[rid]; if (usage[rid][t] + units > lim) return false; } return true; };
  const list = priority.slice();
  let alapLS = null;
  if (acts.some(a => !isLOE(a) && statusOf(a) === 'NotStart' && hasCstr(a, 'ALAP'))) {
    const cpm = solveCPM(project, { outOfSequence: oos, durOverride: durOv });
    if (cpm.ok && cpm.LS) alapLS = cpm.LS;
  }
  const loes = acts.filter(isLOE).map(a => a.id);
  const nDriving = acts.length - loes.length;
  for (const id of loes) placed.add(id); // LOE never gates a successor; placed at the end
  // pre-place completed activities (frozen, no resource booking: the past is not levelled)
  for (const a of acts) {
    if (isLOE(a) || !isComplete(a)) continue;
    const s = a.actStart ?? DD, f = Math.max(s, a.actFinish ?? addWork(calOf(project, a), s, D(a.id)));
    S[a.id] = s; F[a.id] = f; placed.add(a.id);
    events.push({ id: a.id, orderIdx: -1, precStart: s, start: s, finish: f, delayed: 0, fixed: 'Complete' });
  }
  let guard = 0;
  while (placed.size < acts.length && guard++ < acts.length + 5) {
    let progressed = false;
    for (let li = 0; li < list.length; li++) {
      const id = list[li];
      if (placed.has(id)) continue;
      const a = map.get(id);
      const active = isActive(a);
      const ignorePreds = active && oos === 'progressOverride';
      if (!ignorePreds && !a.preds.every(p => placed.has(p.id) || !map.has(p.id))) continue; // step 1
      const cal = calOf(project, a);
      let d = active ? Math.max(0, a.remain ?? D(id)) : D(id);
      let es = 0;
      if (!ignorePreds) for (const p of a.preds) {
        const pa = map.get(p.id); if (!pa || isLOE(pa)) continue;
        es = Math.max(es, impliedStart(project, pa, p, a, S[p.id], F[p.id], d)); // step 2
      }
      if (DD > 0 || active) es = Math.max(es, DD);
      if (!active) es = applyForwardCstr(a, cal, d, es, violations).es;
      if (!active && alapLS && hasCstr(a, 'ALAP') && alapLS[id] > es) es = alapLS[id];
      const mand = !active && hasCstr(a, 'MSO', 'MFO');
      const whole = !active && d > 0 && noSplit(a) && isWhole(cal, wholeStart(cal, es, d), d);
      if (whole) es = wholeStart(cal, es, d);
      let s = es, fits = false, spDays = null, reqNow = a.req;
      const mnr = vl && !active && !mand && d > 0 && a.req && vl.min[id] ? vl.min[id] : null, lo = (rid, u) => (mnr[rid] > 0 && mnr[rid] < u ? mnr[rid] : u);
      if (mnr && Object.entries(a.req).some(([rid, u]) => lo(rid, u) < u)) {
        if (vl.mode !== 'extend') reqNow = Object.fromEntries(Object.entries(a.req).map(([rid, u]) => [rid, lo(rid, u)])); // spider rule / minimum: the floor is what is placed
        else if (!whole && !(splitOn && canSplit(a))) { // extend: the earliest finish over the run at full load and the stretched runs at the lower loads (work per resource kept, units never below the floor)
          const fitFrom = (dd, rq) => { for (let t = es; t <= H; t++) { const days = occupiedDays(cal, t, dd); let free = true; for (const [rid, u] of Object.entries(rq)) { if (!u || !usage[rid]) continue; const cd = capDay && capDay[rid] ? capDay[rid] : null; for (const x of days) if (usage[rid][x] + u > (cd ? cd[x] : cap[rid])) { free = false; break; } if (!free) break; } if (free) return t; } return -1; };
          const dMax = Math.max(d, ...Object.entries(a.req).map(([rid, u]) => (lo(rid, u) < u ? Math.ceil(d * u / lo(rid, u)) : 0)));
          let best = null, prev = null;
          for (let dd = d; dd <= dMax; dd++) {
            const rq = Object.fromEntries(Object.entries(a.req).map(([rid, u]) => [rid, lo(rid, u) < u ? Math.max(lo(rid, u), Math.ceil(d * u / dd)) : u])), key = JSON.stringify(rq);
            if (key === prev) continue; prev = key;
            const t = fitFrom(dd, rq); if (t < 0) continue;
            const f = addWork(cal, t, dd);
            if (!best || f < best.f) best = { f, dd, rq };
          }
          if (best && best.dd !== d) { d = best.dd; reqNow = best.rq; vlOut.extended[id] = { dur: d, from: D(id), req: reqNow }; }
        }
      }
      if (splitOn && !active && !mand && canSplit(a)) { // P1: an interruptible activity works on the free days and pauses on the others
        const it = a.intr, hpd = meanDayHours(project, a), days = (c) => (c.minChunk > 0 ? Math.ceil(c.minChunk / (c.minChunkUnit === 'Day' ? 1 : hpd) - 1e-9) : 1);
        const minRun = Math.max(days(it), days(splitOpt)), maxPause = splitOpt.mode === 'restrict' ? (+splitOpt.restrictH || 0) / hpd : null;
        spDays = splitDays(cal, es, d, minRun, maxPause, (t) => dayFree(reqNow, t));
        if (spDays) { s = spDays[0]; fits = true; }
      }
      while (!fits && s <= H) { // step 3
        fits = !whole || isWhole(cal, s, d);
        if (fits && d > 0 && reqNow && !mand) {
          const days = occupiedDays(cal, s, d);
          outer: for (const [rid, units] of Object.entries(reqNow)) {
            if (!units || !usage[rid]) continue;
            if (capDay && capDay[rid]) { const cd = capDay[rid]; for (const t of days) if (usage[rid][t] + units > cd[t]) { fits = false; break outer; } continue; } // F57 option branch: per-day quantity
            for (const t of days) if (usage[rid][t] + units > cap[rid]) { fits = false; break outer; }
          }
        }
        if (!fits) s++;
      }
      if (d > 0 && (!fits || (!spDays && runsOffGrid(cal, H, s, d)))) return { ok: false, error: gridError(a, cap, H), activity: id }; // never book a plan that runs off the day grid
      const start = active ? (a.actStart ?? DD) : (d > 0 ? snapStart(cal, s, d) : s);
      const fin = spDays ? spDays[spDays.length - 1] + 1 : addWork(cal, s, d);
      S[id] = start; F[id] = fin;
      const pcs = spDays ? piecesOfDays(cal, spDays) : null;
      if (pcs && pcs.length > 1) pieces[id] = pcs;
      if (d > 0 && reqNow) {
        const days = spDays || occupiedDays(cal, s, d);
        for (const [rid, units] of Object.entries(reqNow)) { if (!units || !usage[rid]) continue; for (const t of days) usage[rid][t] += units; }
        if (mnr) vlTop.push({ id, days, floor: reqNow, full: a.req, extended: vl.mode === 'extend' });
      }
      placed.add(id);
      const ps = active ? start : (d > 0 ? snapStart(cal, es, d) : es);
      events.push({ id, orderIdx: li, precStart: ps, start, finish: fin, delayed: active ? 0 : start - ps, ...(pieces[id] ? { pieces: pieces[id] } : {}), ...(active ? { fixed: 'Active', remainStart: d > 0 ? snapStart(cal, s, d) : s } : {}) });
      progressed = true;
      break; // back to step 1: restart from top of list
    }
    if (!progressed) { const cycle = findCycle(acts); return { ok: false, error: cycle ? cycleMessage(cycle) : 'Deadlock: unsatisfiable precedence (cycle?)', cycle }; }
    guard = 0;
    if (placed.size === acts.length) break;
  }
  if (vl) { // L-11: record what each ranged assignment books per day; the spider rule tops the floors up in placement order on the capacity left (starts and durations as placed)
    for (const e of vlTop) for (const [rid, floor] of Object.entries(e.floor)) {
      const full = e.extended ? floor : e.full[rid], units = e.days.map(() => floor);
      if (vl.mode === 'spider' && usage[rid] && full > floor) e.days.forEach((t, k) => { const lim = capDay && capDay[rid] ? capDay[rid][t] : cap[rid], add = Math.max(0, Math.min(lim - usage[rid][t], full - floor)); usage[rid][t] += add; units[k] += add; });
      if (full !== e.full[rid] || floor < e.full[rid]) (vlOut.acts[e.id] = vlOut.acts[e.id] || {})[rid] = { days: e.days, units, floor, full: e.full[rid] };
    }
  }
  const loeDur = {};
  if (loes.length) {
    const succLinks = new Map(acts.map(a => [a.id, []]));
    for (const a of acts) for (const p of a.preds) if (succLinks.has(p.id)) succLinks.get(p.id).push({ succ: a.id, link: p });
    for (const id of loes) { loeDur[id] = placeLOE(project, map, succLinks, id, S, F, DD); events.push({ id, orderIdx: -1, precStart: S[id], start: S[id], finish: F[id], delayed: 0, fixed: 'LOE' }); }
  }
  const makespan = Math.max(0, ...acts.map(a => F[a.id]));
  return {
    ok: true, mode: 'airl', S, F, makespan,
    makespanWd: wdBefore(project.calendars[project.defaultCal], makespan),
    usage, overloads: findOverloads(project, usage, makespan), events, order: priority.slice(),
    ...(Object.keys(pieces).length ? { pieces } : {}),
    ...(nDriving !== acts.length || DD || violations.length ? { dataDate: DD, loeDur, violations } : {}),
    ...(vlOut ? { varLoad: vlOut } : {}),
  };
}

// Resource-constrained float/criticality: re-run AIRL with each activity delayed
// is expensive; for display we mark activities on the longest driving chain.
export function airlCritical(project, res) {
  // chain back from latest finisher via tight precedence or resource contiguity
  const map = byId(project);
  const critical = new Set();
  let cur = null, curF = -1;
  for (const a of project.activities) if (res.F[a.id] > curF) { curF = res.F[a.id]; cur = a.id; }
  let guard = 0;
  while (cur && guard++ < project.activities.length + 2) {
    critical.add(cur);
    const a = map.get(cur);
    let next = null;
    // tight predecessor?
    for (const p of a.preds) {
      const pa = map.get(p.id); if (!pa) continue;
      const d = a.dur;
      const imp = impliedStart(project, pa, p, a, res.S[p.id], res.F[p.id], d);
      const snap = d > 0 ? snapStart(calOf(project, a), imp, d) : imp;
      if (snap >= res.S[cur]) { next = p.id; break; }
    }
    if (!next) {
      // resource-driving predecessor: an activity sharing a resource that finishes exactly when we start
      for (const b of project.activities) {
        if (b.id === cur || res.F[b.id] !== res.S[cur]) continue;
        const shares = Object.keys(a.req || {}).some(r => (b.req || {})[r]);
        if (shares) { next = b.id; break; }
      }
    }
    cur = next;
  }
  return critical;
}

// ----------------------------------------------------------- Priority rules
export function makeOrder(project, rule, seed = 1, solved = null) { // solved: the solveCPM result of this very project, when the caller has it (saves the second full solve)
  const cpm = solved && solved.ok ? solved : cpmOrThrow(project);
  const acts = project.activities.slice();
  const rnd = mulberry32(seed);
  let tsucc = null;                                   // MTS: transitive successor count per activity
  if (rule === 'MTS') {
    const succs = {}; for (const a of acts) succs[a.id] = [];
    for (const a of acts) for (const p of a.preds) if (succs[p.id]) succs[p.id].push(a.id);
    tsucc = {};
    for (const a of acts) { const seen = new Set(), st = [a.id]; while (st.length) for (const s of succs[st.pop()]) if (!seen.has(s)) { seen.add(s); st.push(s); } tsucc[a.id] = seen.size; }
  }
  const key = {
    LST: a => cpm.LS[a.id],
    LFT: a => cpm.LF[a.id],
    SLK: a => cpm.TF[a.id],
    ES: a => cpm.ES[a.id],
    MTS: a => -tsucc[a.id],
    RND: () => rnd(),
  }[rule] || (a => cpm.LS[a.id]);
  const tie = rule === 'MTS' ? (a => cpm.LS[a.id]) : (a => cpm.ES[a.id]);
  if (rule === 'RND') { acts.sort((a, b) => key(a) - key(b) || tie(a) - tie(b) || (a.id > b.id ? 1 : -1)); return acts.map(a => a.id); } // (the random key is drawn per comparison: the sort order is part of the seed)
  const rows = acts.map(a => ({ id: a.id, k: key(a), t: tie(a) })); // the keys once, not on every comparison of the sort
  rows.sort((a, b) => a.k - b.k || a.t - b.t || (a.id > b.id ? 1 : -1));
  return rows.map(a => a.id);
}

// ----------------------------------------------------------- Costs
export function computeCosts(project, res) {
  const dayCost = project.dayCost || 0;
  const cal = project.calendars[project.defaultCal];
  const timeCost = res.makespanWd * dayCost;
  let idleCost = 0;
  const idleByRes = {};
  for (const r of project.resources) {
    const u = res.usage[r.id];
    let first = -1, last = -1, peak = 0;
    for (let t = 0; t < res.makespan + 1; t++) if (u[t] > 0) { if (first < 0) first = t; last = t; peak = Math.max(peak, u[t]); }
    let idle = 0;
    if (first >= 0) for (let t = first; t <= last; t++) if (cal.isWork[t]) idle += Math.max(0, peak - u[t]);
    idleByRes[r.id] = { peak, idleUnitDays: idle, cost: idle * (r.rate || 0) };
    idleCost += idle * (r.rate || 0);
  }
  const lateWd = Math.max(0, res.makespanWd - (project.deadlineWd ?? Infinity));
  const penalty = isFinite(lateWd) ? lateWd * (project.penaltyPerDay || 0) : 0;
  return { timeCost, idleCost, penalty, total: timeCost + idleCost + penalty, idleByRes, lateWd };
}

export function scoreOf(project, res, objective) {
  if (!res.ok) return Infinity;
  const c = computeCosts(project, res);
  return objective === 'cost' ? c.total : res.makespan + c.total / 1e12;
}

// r^(1/n) for 0 < r < 1 and integer n >= 1 from * and / only (correctly rounded by IEEE 754): Math.pow is the C
// library's and differs by an ulp between platforms, which changes the annealing path. Bisection on c in (0, 1]
// with c^n by squaring in a fixed order, until the interval cannot shrink: the smallest such c with c^n >= r.
function nthRoot(r, n) {
  const powi = (c) => { let out = 1, b = c; for (let k = n; k > 0; k = Math.floor(k / 2)) { if (k % 2) out *= b; b *= b; } return out; };
  let lo = 0, hi = 1;
  for (;;) {
    const mid = (lo + hi) / 2;
    if (mid === lo || mid === hi) return hi;
    if (powi(mid) < r) lo = mid; else hi = mid;
  }
}

// ----------------------------------------------------------- Optimizer (search over orderings)
// Simulated annealing over the space of priority orderings; moves biased toward
// activities that were resource-delayed or critical (changes likely to change
// the output schedule — the AIRL parameterization insight).
function createLegacyOptimizer(project, opts = {}) {
  const objective = opts.objective || 'time';
  const cpmOpts = opts.cpm || {}; // the caller's solver options (outOfSequence ...): every plan is airl(project, order, opts.cpm)
  const seed = opts.seed ?? 12;
  const rnd = mulberry32(seed);
  const rules = ['LST', 'LFT', 'SLK', 'ES', 'RND', 'RND'];
  const seedEvals = rules.map((r, i) => {
    const ord = makeOrder(project, r, seed + i * 17);
    const res = airl(project, ord, cpmOpts);
    return { rule: r, order: ord, res, score: scoreOf(project, res, objective) };
  });
  // Warm starts: known-good orders from previous (deeper) runs are evaluated up
  // front, so any budget can only match or improve on them — never regress.
  for (const w of (opts.warmStarts || [])) {
    if (!Array.isArray(w) || w.length !== project.activities.length) continue;
    const res = airl(project, w, cpmOpts);
    if (res && res.ok) seedEvals.push({ rule: 'warm', order: w.slice(), res, score: scoreOf(project, res, objective) });
  }
  seedEvals.sort((a, b) => a.score - b.score);
  let best = seedEvals[0];
  if (!best.res.ok) throw new Error(best.res.error); // no priority rule gives a plan that fits (horizon or demand)
  let cur = { order: best.order.slice(), res: best.res, score: best.score };
  const span0 = best.res.makespan || 100;
  let T = Math.max(2, span0 * 0.06);
  const cool = nthRoot(0.02 / T, Math.max(1, Math.round(opts.iters || 900)));
  let iter = 0, accepted = 0;
  const idIndex = () => { const m = new Map(); cur.order.forEach((id, i) => m.set(id, i)); return m; };

  function interestingIds() {
    const out = [];
    if (cur.res.events) for (const e of cur.res.events) if (e.delayed > 0) out.push(e.id);
    const crit = airlCritical(project, cur.res);
    for (const id of crit) out.push(id);
    return out.length ? out : cur.order;
  }

  function step() {
    iter++;
    const ord = cur.order.slice();
    const idx = idIndex();
    const pool = interestingIds();
    const pickA = pool[Math.floor(rnd() * pool.length)];
    const i = idx.get(pickA);
    let moveType, j;
    const roll = rnd();
    if (roll < 0.55) { // shift to random position within ±window
      moveType = 'shift';
      const w = Math.max(2, Math.floor(ord.length * 0.25));
      j = Math.max(0, Math.min(ord.length - 1, i + Math.floor((rnd() * 2 - 1) * w)));
      const [x] = ord.splice(i, 1); ord.splice(j, 0, x);
    } else if (roll < 0.85) { // swap with another interesting activity
      moveType = 'swap';
      const pickB = pool[Math.floor(rnd() * pool.length)];
      j = idx.get(pickB);
      [ord[i], ord[j]] = [ord[j], ord[i]];
    } else { // swap adjacent
      moveType = 'adj';
      j = Math.min(ord.length - 1, i + 1);
      [ord[i], ord[j]] = [ord[j], ord[i]];
    }
    const res = airl(project, ord, cpmOpts);
    const score = scoreOf(project, res, objective);
    const dE = score - cur.score;
    const accept = dE <= 0 || rnd() < Math.exp(-dE / T);
    let isBest = false;
    if (accept) { cur = { order: ord, res, score }; accepted++; }
    if (score < best.score - 1e-9) { best = { order: ord.slice(), res, score, rule: 'SA' }; isBest = true; }
    T *= cool;
    return {
      iter, T, moveType, a: pickA, b: cur.order[j] === pickA ? ord[i] : ord[j], i, j,
      makespan: res.makespan, makespanWd: res.makespanWd, score, accepted: accept, isBest,
      curScore: cur.score, bestScore: best.score, bestMakespan: best.res.makespan, bestMakespanWd: best.res.makespanWd,
      acceptRate: accepted / iter, curOrder: cur.order,
    };
  }
  return {
    step, seedEvals, objective,
    get best() { return best; }, get cur() { return cur; }, get iter() { return iter; }, get T() { return T; },
  };
}

// ----------------------------------------------------------- Fast path (PSPLIB-style RCPSP)
// Eligible when every link is FS lag-0 and every activity runs on one continuous
// (7-day) calendar — i.e. classic RCPSP. Then the day grid is unit time and we
// can afford tens of thousands of schedule evaluations. The search is memetic:
//   1. regret-biased random sampling (LST/LFT/SLK keys) seeds a population,
//   2. every candidate is polished by randomized double justification
//      (right-justify latest-fit, rebuild forward, fresh tie-breaks per pass),
//   3. order crossover + precedence-safe swap mutation evolve the population,
//      with signature dedup, sum-of-finishes tie-break fitness, and
//      stall-triggered restocking from fresh samples.
// Every evaluated candidate records its effective placement order, so
// airl(project, order) reproduces the reported schedule exactly.
export function isFastProject(project) {
  const cal = project.calendars[project.defaultCal];
  if (!cal || !cal.week.every(Boolean)) return false;
  if (!isPlainProject(project)) return false; // exceptions / constraints / progress / LOE → general path
  if (projectSplits(project)) return false; // the unit-grid kernel places every activity whole
  for (const a of project.activities) {
    if ((a.cal || project.defaultCal) !== project.defaultCal) return false;
    for (const p of a.preds) if ((p.type || 'FS') !== 'FS' || (p.lag || 0) !== 0) return false;
  }
  return true;
}

function compileFast(project) {
  const acts = project.activities;
  const n = acts.length;
  const ids = acts.map(a => a.id);
  const idx = new Map(ids.map((id, i) => [id, i]));
  const dur = acts.map(a => a.dur);
  const preds = acts.map(a => a.preds.map(x => idx.get(x.id)).filter(v => v !== undefined));
  const succs = acts.map(() => []);
  acts.forEach((a, i) => { for (const q of preds[i]) succs[q].push(i); });
  const caps = project.resources.map(r => r.cap);
  const req = acts.map(a => project.resources.map(r => (a.req || {})[r.id] || 0));
  const cpm = cpmOrThrow(project);
  const LF = ids.map(id => cpm.LF[id]);
  return { n, ids, dur, preds, succs, caps, req, LF, nR: caps.length, H: project.horizon + 2 };
}

function createFastOptimizer(project, opts = {}) {
  const seed = opts.seed ?? 12;
  const rnd = mulberry32(seed);
  const C = compileFast(project);
  const { n, ids, dur, preds, succs, caps, nR, H } = C;
  const req = C.req.map(row => { const f = []; row.forEach((u, k) => { if (u) f.push(k, u); }); return f; });
  const cpm = solveCPM(project);
  const LSv = ids.map(id => cpm.LS[id]), LFv = ids.map(id => cpm.LF[id]), TFv = ids.map(id => cpm.TF[id]);
  const keys = [LSv, LFv, TFv];
  const idIdx = new Map(ids.map((id, i) => [id, i]));
  const idxAll = []; for (let i = 0; i < n; i++) idxAll.push(i);
  const jit = new Float64Array(n);

  // ---- forward serial SGS: earliest resource-feasible start, end-anchored
  // conflict scan (jump past the latest blocking day). Robust to lists that are
  // not topologically sorted (defer & retry); records the effective placement
  // order so airl(project, order) reproduces S/F exactly.
  function sgsF(list) {
    const S = new Int32Array(n).fill(-1), F = new Int32Array(n);
    const usage = []; for (let k = 0; k < nR; k++) usage.push(new Int16Array(H));
    const eff = [];
    let pending = list;
    while (eff.length < n) {
      const defer = [];
      for (const i of pending) {
        if (S[i] >= 0) continue;
        let es = 0, ready = true;
        for (const q of preds[i]) { if (S[q] < 0) { ready = false; break; } if (F[q] > es) es = F[q]; }
        if (!ready) { defer.push(i); continue; }
        const d = dur[i], rq = req[i];
        let s = es;
        if (d > 0 && rq.length) {
          scan: for (;;) {
            for (let t = s + d - 1; t >= s; t--)
              for (let q = 0; q < rq.length; q += 2)
                if (usage[rq[q]][t] + rq[q + 1] > caps[rq[q]]) { s = t + 1; continue scan; }
            break;
          }
          for (let q = 0; q < rq.length; q += 2) { const U = usage[rq[q]], u = rq[q + 1]; for (let t = s; t < s + d; t++) U[t] += u; }
        }
        S[i] = s; F[i] = s + d; eff.push(i);
      }
      if (defer.length === pending.length) break; // cycle guard
      pending = defer;
    }
    let mk = 0; for (let i = 0; i < n; i++) if (F[i] > mk) mk = F[i];
    return { S, F, mk, order: eff };
  }

  // ---- randomized double justification: right-justify (latest-fit, succs
  // first), rebuild forward from the right-justified start order, repeat while
  // it improves. Fresh random tie-breaks per pass turn repeated evaluation of
  // the same list into a stochastic descent. The right pass only shapes an
  // ORDER — feasibility is re-enforced by the forward rebuild.
  function justify(r0) {
    let best = r0;
    for (let pass = 0; pass < 14; pass++) {
      for (let i = 0; i < n; i++) jit[i] = rnd();
      const T = best.mk, F0 = best.F;
      const ordR = idxAll.slice().sort((a, b) => (F0[b] - F0[a]) || ((dur[a] ? 1 : 0) - (dur[b] ? 1 : 0)) || (jit[b] - jit[a]));
      const S2 = new Int32Array(n).fill(-1);
      const usage = []; for (let k = 0; k < nR; k++) usage.push(new Int16Array(H));
      let pending = ordR, placedN = 0;
      while (placedN < n) {
        const defer = [];
        for (const i of pending) {
          if (S2[i] >= 0) continue;
          let lf = T, ready = true;
          for (const s2 of succs[i]) { if (S2[s2] < 0) { ready = false; break; } if (S2[s2] < lf) lf = S2[s2]; }
          if (!ready) { defer.push(i); continue; }
          const d = dur[i], rq = req[i];
          let s = lf - d;
          if (d > 0 && rq.length) {
            scan: for (;;) {
              if (s < 0) { s = 0; break; }
              for (let t = s; t < s + d; t++)
                for (let q = 0; q < rq.length; q += 2)
                  if (usage[rq[q]][t] + rq[q + 1] > caps[rq[q]]) { s = t - d; continue scan; }
              break;
            }
            if (s < 0) s = 0;
            for (let q = 0; q < rq.length; q += 2) { const U = usage[rq[q]], u = rq[q + 1]; for (let t = s; t < s + d; t++) U[t] += u; }
          } else if (s < 0) s = 0;
          S2[i] = s; placedN++;
        }
        if (defer.length === pending.length) break;
        pending = defer;
      }
      for (let i = 0; i < n; i++) jit[i] = rnd();
      const ordL = idxAll.slice().sort((a, b) => (S2[a] - S2[b]) || ((dur[a] ? 1 : 0) - (dur[b] ? 1 : 0)) || (jit[a] - jit[b]));
      const f = sgsF(ordL);
      if (f.mk < best.mk) { best = f; continue; }
      if (f.mk === best.mk) best = f; // equal span, fresh tie-breaks = diversity
      break;
    }
    return best;
  }

  let evals = 0;
  function evalOrder(list) {
    evals++;
    const j = justify(sgsF(list));
    let sf = 0; for (let i = 0; i < n; i++) sf += j.F[i];
    return { mk: j.mk, sf, order: j.order, S: j.S, F: j.F };
  }
  const cmp = (a, b) => (a.mk - b.mk) || (a.sf - b.sf);

  // regret-biased biased-random sampling over the eligible set, key = rule value.
  // Weight = regret^alpha with alpha in quarter steps, built from * and Math.sqrt only: both are correctly rounded
  // (IEEE 754), while Math.pow is the C library's and differs by an ulp between platforms, which changes the draw.
  function sampleOrder(alpha, K) {
    const a4 = Math.round(alpha * 4), ip = a4 >> 2, half = a4 & 2, quarter = a4 & 1;
    const npred = new Int32Array(n); for (let i = 0; i < n; i++) npred[i] = preds[i].length;
    const elig = []; for (let i = 0; i < n; i++) if (!npred[i]) elig.push(i);
    const order = [];
    while (order.length < n) {
      let mx = -Infinity; for (const i of elig) if (K[i] > mx) mx = K[i];
      let tot = 0; const w = elig.map(i => {
        const x = mx - K[i] + 1; let v = 1;
        for (let k = 0; k < ip; k++) v *= x;
        if (half) v *= Math.sqrt(x);
        if (quarter) v *= Math.sqrt(Math.sqrt(x));
        tot += v; return v;
      });
      let r = rnd() * tot, pick = elig.length - 1;
      for (let q = 0; q < elig.length; q++) { r -= w[q]; if (r <= 0) { pick = q; break; } }
      const act = elig[pick]; elig.splice(pick, 1); order.push(act);
      for (const s2 of succs[act]) if (--npred[s2] === 0) elig.push(s2);
    }
    return order;
  }
  function crossover(mom, dad) { // two-point order crossover (precedence-preserving)
    let q1 = Math.floor(rnd() * n), q2 = Math.floor(rnd() * n);
    if (q1 > q2) { const t = q1; q1 = q2; q2 = t; }
    const child = mom.slice(0, q1);
    const inC = new Uint8Array(n); for (const g of child) inC[g] = 1;
    for (const g of dad) { if (child.length >= q2) break; if (!inC[g]) { child.push(g); inC[g] = 1; } }
    for (const g of mom) if (!inC[g]) { child.push(g); inC[g] = 1; }
    return child;
  }
  function mutate(ord, pm) { // adjacent swaps that never invert a precedence
    const o = ord.slice();
    for (let i = 0; i < n - 1; i++) if (rnd() < pm && !preds[o[i + 1]].includes(o[i])) { const t = o[i]; o[i] = o[i + 1]; o[i + 1] = t; }
    return o;
  }

  // ---- population state
  const POP = Math.min(140, Math.max(40, n));
  const KEEP = Math.min(12, Math.max(4, POP >> 3));
  const itersB = opts.iters ?? 90000;
  const samples = Math.max(3, Math.min(opts.samples ?? Math.max(POP * 2, Math.min(1500, Math.round(itersB * 0.05))), itersB));
  const total = samples + itersB;
  const ruleSeeds = ['LST', 'LFT', 'SLK'].map(r => makeOrder(project, r).map(id => idIdx.get(id)));

  let pop = [], best = null, lastE = null;
  let gen = 0, stall = 0, restock = 0, genBestMk = Infinity;
  let kidsBuf = [], kidsTotal = 0, kidsAccepted = 0;
  let bestCacheE = null, bestCache = null, curCacheE = null, curCache = null;

  function mergePop(extra) {
    pop = pop.concat(extra).sort(cmp);
    const seen = new Set(); const np = [];
    for (const c of pop) { const s2 = c.mk + ':' + c.sf; if (!seen.has(s2)) { seen.add(s2); np.push(c); } if (np.length >= POP) break; }
    pop = np;
  }
  function takeBest(e) {
    if (!best || cmp(e, best) < 0) { const strict = !best || e.mk < best.mk; best = e; return strict; }
    return false;
  }
  // eval #1 at construction so cur/best are always defined
  { const e0 = evalOrder(ruleSeeds[0]); pop.push(e0); takeBest(e0); lastE = e0; }
  // Warm starts: known-good orders from previous (deeper) runs are evaluated
  // before the search begins, so any budget can only match or improve on them.
  for (const w of (opts.warmStarts || [])) {
    if (!Array.isArray(w) || w.length !== n) continue;
    const ix = w.map(id => idIdx.get(id));
    if (ix.some(v => v === undefined)) continue;
    const e = evalOrder(ix); pop.push(e); takeBest(e); lastE = e;
  }

  function step() {
    let e, moveType, accepted = true;
    if (evals < samples) {
      moveType = 'sample';
      if (evals < ruleSeeds.length) e = evalOrder(ruleSeeds[evals]);
      else e = evalOrder(sampleOrder(1 + rnd() * 3, keys[Math.floor(rnd() * 3)]));
      pop.push(e);
      if (evals >= samples) { mergePop([]); genBestMk = pop[0].mk; }
    } else if (restock > 0) {
      moveType = 'restock';
      e = evalOrder(sampleOrder(1 + rnd() * 2.5, keys[Math.floor(rnd() * 3)]));
      const slot = KEEP + ((restock - 1) % Math.max(1, pop.length - KEEP));
      if (pop.length > KEEP) pop[slot] = e; else pop.push(e);
      restock--;
      if (restock === 0) { pop.sort(cmp); genBestMk = pop[0].mk; }
    } else {
      kidsTotal++;
      if (kidsBuf.length < (POP >> 1)) {
        moveType = 'cross';
        const half = Math.max(1, Math.min(pop.length, Math.ceil(POP / 2)));
        const mom = pop[Math.floor(rnd() * half)].order;
        const dad = pop[Math.floor(rnd() * pop.length)].order;
        e = evalOrder(mutate(crossover(mom, dad), 0.06));
      } else {
        moveType = 'elite'; // fresh justification tie-breaks on a lightly mutated elite
        e = evalOrder(mutate(pop[Math.floor(rnd() * Math.min(KEEP, pop.length))].order, 0.02));
      }
      accepted = pop.length < POP || cmp(e, pop[pop.length - 1]) < 0;
      if (accepted) kidsAccepted++;
      kidsBuf.push(e);
      if (kidsBuf.length >= (POP >> 1) + 8) {
        mergePop(kidsBuf); kidsBuf = []; gen++;
        if (pop[0].mk < genBestMk) { genBestMk = pop[0].mk; stall = 0; } else stall++;
        if (stall > 60) { restock = Math.max(0, pop.length - KEEP); stall = 0; }
      }
    }
    const isBest = takeBest(e);
    lastE = e; curCacheE = null;
    const aId = ids[e.order[Math.floor(rnd() * n)] | 0];
    return {
      iter: evals, T: stall, moveType, a: aId, b: aId, i: 0, j: 0,
      makespan: e.mk, makespanWd: e.mk, score: e.mk, accepted, isBest,
      curScore: e.mk, bestScore: best.mk, bestMakespan: best.mk, bestMakespanWd: best.mk,
      acceptRate: kidsTotal ? kidsAccepted / kidsTotal : 1, curOrder: e.order.map(i => ids[i]),
    };
  }

  // Build a full result object straight from a candidate's stored schedule.
  // Identical to airl(project, order) — the order IS the placement order.
  function buildRes(e) {
    const over = e.order.find(i => dur[i] > 0 && e.S[i] + dur[i] - 1 > project.horizon); // ran off the grid: the usage arrays dropped it, flag it like airl()
    if (over !== undefined) return { ok: false, mode: 'airl', error: gridError(project.activities[over], Object.fromEntries(project.resources.map(r => [r.id, r.cap])), project.horizon), activity: ids[over], order: e.order.map(i => ids[i]) };
    const S = {}, F = {};
    for (let i = 0; i < n; i++) { S[ids[i]] = e.S[i]; F[ids[i]] = e.F[i]; }
    const usage = {}; for (const r of project.resources) usage[r.id] = new Int16Array(project.horizon + 2);
    for (let i = 0; i < n; i++) {
      const d = dur[i]; if (d <= 0) continue;
      const rq = req[i];
      for (let q = 0; q < rq.length; q += 2) {
        const U = usage[project.resources[rq[q]].id], u = rq[q + 1];
        for (let t = e.S[i]; t < e.S[i] + d && t < U.length; t++) U[t] += u;
      }
    }
    const events = e.order.map((i, li) => {
      let es = 0; for (const q of preds[i]) if (e.F[q] > es) es = e.F[q];
      return { id: ids[i], orderIdx: li, precStart: es, start: e.S[i], finish: e.F[i], delayed: e.S[i] - es };
    });
    return {
      ok: true, mode: 'airl', S, F, makespan: e.mk,
      makespanWd: wdBefore(project.calendars[project.defaultCal], e.mk),
      usage, overloads: findOverloads(project, usage, e.mk), events,
      order: e.order.map(i => ids[i]),
    };
  }

  return {
    step, fast: true, total, objective: 'time', seedEvals: [],
    get phase() { return evals < samples ? 'sampling' : restock > 0 ? 'restocking' : 'evolving'; },
    get gen() { return gen; },
    get best() {
      if (bestCacheE !== best) { bestCache = buildRes(best); bestCacheE = best; }
      return { order: bestCache.order, res: bestCache, score: best.mk, rule: 'GA·DJ' };
    },
    get cur() {
      const e = lastE || best;
      if (curCacheE !== e) { curCache = buildRes(e); curCacheE = e; }
      return { order: curCache.order, res: curCache, score: e.mk };
    },
    get iter() { return evals; },
    get T() { return stall; },
  };
}
export function createOptimizer(project, opts = {}) {
  if ((opts.objective || 'time') === 'time' && isFastProject(project)) return createFastOptimizer(project, opts);
  return createLegacyOptimizer(project, opts);
}

// ----------------------------------------------------------- Drag (removal-based)
// planlab-style: for each activity, set duration to 0, re-solve, and the drag is
// the difference in project duration. Under CPM (pure logic) or under AIRL
// (resource-constrained, same priority ordering). opts.cpm = solver options for every re-solve (outOfSequence ...).
export function computeDragTable(project, opts = {}) {
  const mode = opts.mode || 'cpm';
  const order = opts.order || makeOrder(project, 'LST');
  const cpmOpts = opts.cpm || {}; // the caller's solver options (calcEngineOptions(p).opts, e.g. outOfSequence), on every re-solve; none = as before
  const solve = (durOverride) => mode === 'airl'
    ? airl(project, order, { ...cpmOpts, durOverride })
    : solveCPM(project, { ...cpmOpts, durOverride });
  const base = solve({});
  if (!base.ok) throw new Error(base.error);
  const cpm = cpmOrThrow(project, cpmOpts);
  const rows = [];
  for (const a of project.activities) {
    if (a.dur <= 0) continue;
    const zero = solve({ [a.id]: 0 });
    const dragEl = base.makespan - zero.makespan;
    const dragWd = base.makespanWd - zero.makespanWd;
    rows.push({
      id: a.id, name: a.name, dur: a.dur,
      withDur: base.makespan, withoutDur: zero.makespan,
      withWd: base.makespanWd, withoutWd: zero.makespanWd,
      drag: dragEl, dragWd,
      dragCost: dragWd * (project.dayCost || 0),
      critical: mode === 'cpm' ? cpm.critical.has(a.id) : dragEl > 0,
      float: cpm.TF[a.id],
    });
  }
  rows.sort((x, y) => y.drag - x.drag || x.id.localeCompare(y.id));
  return { base, rows, mode };
}

// Crash what-if: cut an activity's duration, re-solve, net payoff.
export function crashWhatIf(project, actId, cut, opts = {}) {
  const map = byId(project);
  const a = map.get(actId);
  if (!a || !a.crash) return null;
  const mode = opts.mode || 'airl';
  const order = opts.order || makeOrder(project, 'LST');
  const solve = (durOverride) => mode === 'airl' ? airl(project, order, { durOverride }) : solveCPM(project, { durOverride });
  const base = solve({});
  const cutD = Math.min(cut, a.crash.maxCut, a.dur);
  const after = solve({ [actId]: a.dur - cutD });
  const cb = computeCosts(project, base), ca = computeCosts(project, after);
  const savedWd = base.makespanWd - after.makespanWd;
  const crashCost = cutD * a.crash.costPerDay;
  return {
    actId, cut: cutD, baseMakespan: base.makespan, newMakespan: after.makespan,
    savedWd, savedEl: base.makespan - after.makespan,
    timeSaving: cb.timeCost - ca.timeCost, penaltySaving: cb.penalty - ca.penalty,
    crashCost, net: (cb.timeCost - ca.timeCost) + (cb.penalty - ca.penalty) - crashCost,
  };
}

// ----------------------------------------------------------- Feasibility audit
export function auditSchedule(project, res) {
  const map = byId(project);
  const problems = [];
  let checkedLinks = 0, checkedResDays = 0;
  const DD = project.dataDate | 0;
  for (const a of project.activities) {
    if (isLOE(a) || isComplete(a) || isActive(a)) continue; // frozen / spanning — logic not re-checked
    if (DD > 0 && res.S[a.id] < DD) problems.push(`${a.id}: starts ${res.S[a.id]} before data date ${DD}`);
    for (const c of cstrList(a)) {
      if ((c.type === 'SNET' || c.type === 'SO' || c.type === 'MSO') && res.S[a.id] < c.day) problems.push(`${a.id}: starts ${res.S[a.id]} before ${c.type} day ${c.day}`);
      if ((c.type === 'FNET' || c.type === 'FO' || c.type === 'MFO') && res.F[a.id] < c.day) problems.push(`${a.id}: finishes ${res.F[a.id]} before ${c.type} day ${c.day}`);
    }
    for (const p of a.preds) {
      const pa = map.get(p.id); if (!pa || isLOE(pa)) continue;
      if (hasCstr(a, 'MSO', 'MFO')) continue; // mandatory dates override logic (violations are reported by the solver)
      checkedLinks++;
      const imp = impliedStart(project, pa, p, a, res.S[p.id], res.F[p.id], a.dur);
      const startEff = a.dur > 0 ? snapStart(calOf(project, a), res.S[a.id], a.dur) : res.S[a.id];
      if (startEff < imp - 1e-9 && (p.type || 'FS') !== 'FF' && (p.type || 'FS') !== 'SF') {
        problems.push(`${a.id}: starts ${res.S[a.id]} before ${p.type || 'FS'} constraint from ${p.id} (needs ≥ ${imp})`);
      }
      if (((p.type || 'FS') === 'FF' || (p.type || 'FS') === 'SF')) {
        const cp = calOf(project, pa);
        const target = (p.type === 'FF') ? advanceWork(cp, res.F[p.id], p.lag || 0) : advanceWork(cp, res.S[p.id], p.lag || 0);
        if (res.F[a.id] < target - 1e-9) problems.push(`${a.id}: finishes ${res.F[a.id]} before ${p.type} constraint from ${p.id} (needs ≥ ${target})`);
      }
    }
  }
  for (const r of project.resources) {
    const u = res.usage[r.id];
    for (let t = 0; t <= res.makespan; t++) { checkedResDays++; if (u[t] > r.cap) { problems.push(`${r.id}: ${u[t]}/${r.cap} at day ${t}`); break; } }
  }
  return { ok: problems.length === 0, problems, checkedLinks, checkedResDays };
}

// ============================================================================
// DATASETS
// ============================================================================
const wk5 = [1, 1, 1, 1, 1, 0, 0], wk7 = [1, 1, 1, 1, 1, 1, 1];

export function buildConstruction() {
  const H = 220;
  const A = (id, name, dur, preds, req, crash) => ({ id, name, dur, preds, req: req || {}, crash: crash || null, cal: 'wd5' });
  const P = (s) => s.split(',').filter(Boolean).map(tok => {
    const m = tok.trim().match(/^(\d+)(FS|SS|FF|SF)?([+-]\d+)?$/);
    return { id: 'A' + m[1], type: m[2] || 'FS', lag: m[3] ? parseInt(m[3], 10) : 0 };
  });
  const acts = [
    A('A1', 'Notice to proceed', 0, [], {}),
    A('A2', 'Mobilise & site setup', 5, P('1'), { LAB: 3 }),
    A('A3', 'Site clearing', 6, P('2'), { LAB: 4, EXC: 1 }),
    A('A4', 'Bulk excavation — zone A', 8, P('3'), { EXC: 2, LAB: 3 }, { maxCut: 2, costPerDay: 1800 }),
    A('A5', 'Bulk excavation — zone B', 7, P('3'), { EXC: 2, LAB: 3 }),
    A('A6', 'Drainage trenching', 6, P('4SS+3'), { EXC: 1, LAB: 2 }),
    A('A7', 'Piling — zone A', 9, P('4'), { PIL: 1, LAB: 2 }, { maxCut: 2, costPerDay: 2600 }),
    A('A8', 'Piling — zone B', 8, P('5'), { PIL: 1, LAB: 2 }),
    A('A9', 'Pile caps & beams A', 7, P('7'), { LAB: 4, CRP: 2 }),
    A('A10', 'Pile caps & beams B', 6, P('8'), { LAB: 4, CRP: 2 }),
    A('A11', 'U/G drainage install', 5, P('6'), { LAB: 3 }),
    A('A12', 'Ground slab A', 6, P('9,11'), { LAB: 4, CRP: 2 }),
    A('A13', 'Ground slab B', 6, P('10,11'), { LAB: 4, CRP: 2 }),
    A('A14', 'Steel frame A', 10, P('12'), { STL: 2 }, { maxCut: 3, costPerDay: 2200 }),
    A('A15', 'Steel frame B', 9, P('13'), { STL: 2 }),
    A('A16', 'Roof structure', 8, P('14,15'), { STL: 2, CRP: 1 }, { maxCut: 2, costPerDay: 2400 }),
    A('A17', 'Roof covering', 6, P('16'), { LAB: 2, CRP: 2 }),
    A('A18', 'Envelope — elevation A', 9, P('14'), { LAB: 3, CRP: 2 }),
    A('A19', 'Envelope — elevation B', 8, P('15'), { LAB: 3, CRP: 2 }),
    A('A20', 'Windows & doors', 6, P('18,19'), { CRP: 2 }),
    A('A21', 'MEP first fix A', 8, P('14'), { MEP: 2 }),
    A('A22', 'MEP first fix B', 7, P('15'), { MEP: 2 }),
    A('A23', 'Internal partitions', 8, P('17,18'), { CRP: 3, LAB: 2 }),
    A('A24', 'Plastering & linings', 7, P('23,22'), { LAB: 4 }, { maxCut: 2, costPerDay: 1500 }),
    A('A25', 'MEP second fix', 7, P('21,22,23SS+3'), { MEP: 3 }),
    A('A26', 'Floor finishes', 6, P('24'), { LAB: 3, CRP: 1 }),
    A('A27', 'Decorations', 5, P('24FS+2'), { LAB: 3 }),
    A('A28', 'External works', 9, P('20,6'), { LAB: 4, EXC: 1 }, { maxCut: 3, costPerDay: 900 }),
    A('A29', 'Test & commissioning', 6, P('25,26,27'), { MEP: 2 }, { maxCut: 2, costPerDay: 2000 }),
    A('A30', 'Handover', 0, P('28,29'), {}),
  ];
  const wbsMap = {
    'Set-up & enabling': ['A1', 'A2', 'A3'],
    'Groundworks & foundations': ['A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12', 'A13'],
    'Superstructure': ['A14', 'A15', 'A16', 'A17'],
    'Envelope': ['A18', 'A19', 'A20'],
    'Internals & MEP': ['A21', 'A22', 'A23', 'A24', 'A25', 'A26', 'A27'],
    'Externals & handover': ['A28', 'A29', 'A30'],
  };
  for (const [w, list] of Object.entries(wbsMap)) for (const id of list) { const a = acts.find(x => x.id === id); if (a) a.wbs = w; }
  // Soft seeded activity codes (PlanLab-style CNC short codes + soft names).
  const codeSeed = {
    A3: ['clearing', 'CLR'],
    A4: ['excavation', 'EXC'], A5: ['excavation', 'EXC'],
    A6: ['drainage', 'DRN'], A11: ['drainage', 'DRN'],
    A7: ['piling', 'PIL'], A8: ['piling', 'PIL'],
    A9: ['concrete', 'CON'], A10: ['concrete', 'CON'],
    A12: ['concrete', 'CON'], A13: ['concrete', 'CON'],
    A14: ['steel', 'STL'], A15: ['steel', 'STL'],
    A18: ['envelope', 'ENV'], A19: ['envelope', 'ENV'],
  };
  for (const [id, codes] of Object.entries(codeSeed)) {
    const a = acts.find(x => x.id === id);
    if (a) a.codes = codes;
  }
  return {
    key: 'construction', name: 'Riverside Depot — new build', unit: 'wd',
    horizon: H, defaultCal: 'wd5',
    calendars: { wd5: makeCalendar('wd5', '5-day week', wk5, 0, H), all7: makeCalendar('all7', '24/7', wk7, 0, H) },
    resources: [
      { id: 'LAB', name: 'Laborers', cap: 8, rate: 220, color: '#3E7CB1' },
      { id: 'EXC', name: 'Excavators', cap: 2, rate: 600, color: '#C88A2D' },
      { id: 'PIL', name: 'Piling rig', cap: 1, rate: 1400, color: '#B04A5A' },
      { id: 'CRP', name: 'Carpenters', cap: 4, rate: 260, color: '#2F6B4F' },
      { id: 'STL', name: 'Steel crew', cap: 3, rate: 340, color: '#7D5BA6' },
      { id: 'MEP', name: 'MEP crew', cap: 3, rate: 310, color: '#4A8C8C' },
    ],
    activities: acts,
    dayCost: 8500, deadlineWd: 105, penaltyPerDay: 15000, currency: '£',
    note: 'Fictional but realistic UK-style new build. Time-related cost £8.5k/wd; LDs £15k/wd past working day 105.',
  };
}

// ---- PSPLIB j301_1.sm  (Kolisch & Sprecher). Proven optimal makespan: 43. CPM (MPM) time: 38.
const J30 = {
  caps: [12, 13, 4, 12],
  // [dur, [succs], [r1,r2,r3,r4]]
  jobs: {
    1: [0, [2, 3, 4], [0, 0, 0, 0]], 2: [8, [6, 11, 15], [4, 0, 0, 0]], 3: [4, [7, 8, 13], [10, 0, 0, 0]],
    4: [6, [5, 9, 10], [0, 0, 0, 3]], 5: [3, [20], [3, 0, 0, 0]], 6: [8, [30], [0, 0, 0, 8]],
    7: [5, [27], [4, 0, 0, 0]], 8: [9, [12, 19, 27], [0, 1, 0, 0]], 9: [2, [14], [6, 0, 0, 0]],
    10: [7, [16, 25], [0, 0, 0, 1]], 11: [9, [20, 26], [0, 5, 0, 0]], 12: [2, [14], [0, 7, 0, 0]],
    13: [6, [17, 18], [4, 0, 0, 0]], 14: [3, [17], [0, 8, 0, 0]], 15: [9, [25], [3, 0, 0, 0]],
    16: [10, [21, 22], [0, 0, 0, 5]], 17: [6, [22], [0, 0, 0, 8]], 18: [5, [20, 22], [0, 0, 0, 7]],
    19: [3, [24, 29], [0, 1, 0, 0]], 20: [7, [23, 25], [0, 10, 0, 0]], 21: [2, [28], [0, 0, 0, 6]],
    22: [7, [23], [2, 0, 0, 0]], 23: [2, [24], [3, 0, 0, 0]], 24: [3, [30], [0, 9, 0, 0]],
    25: [3, [30], [4, 0, 0, 0]], 26: [7, [31], [0, 0, 4, 0]], 27: [8, [28], [0, 0, 0, 7]],
    28: [3, [31], [0, 8, 0, 0]], 29: [7, [32], [0, 7, 0, 0]], 30: [2, [32], [0, 7, 0, 0]],
    31: [2, [32], [0, 0, 2, 0]], 32: [0, [], [0, 0, 0, 0]],
  },
};

function buildFromRcpsp(key, name, jobs, caps, horizon, refs) {
  const preds = {}; Object.keys(jobs).forEach(j => preds[j] = []);
  for (const [j, [, succs]] of Object.entries(jobs)) for (const s of succs) preds[s].push({ id: 'J' + j, type: 'FS', lag: 0 });
  const rids = caps.map((_, i) => 'R' + (i + 1));
  const acts = Object.entries(jobs).map(([j, [dur, succs, dem]]) => ({
    id: 'J' + j,
    name: dur === 0 ? (preds[j].length === 0 ? 'Start' : (succs.length === 0 ? 'Finish' : 'Milestone ' + j)) : 'Job ' + j,
    dur, preds: preds[j],
    req: Object.fromEntries(dem.map((d, i) => [rids[i], d]).filter(([, d]) => d > 0)),
    cal: 'all7', crash: null,
  }));
  return {
    key, name, unit: 'd', horizon, defaultCal: 'all7',
    calendars: { all7: makeCalendar('all7', 'Continuous', wk7, 0, horizon), wd5: makeCalendar('wd5', '5-day week', wk5, 0, horizon) },
    resources: rids.map((r, i) => ({ id: r, name: 'Resource ' + (i + 1), cap: caps[i], rate: 150 + i * 20, color: ['#3E7CB1', '#2F6B4F', '#C88A2D', '#7D5BA6'][i % 4] })),
    activities: acts, dayCost: 5000, deadlineWd: null, penaltyPerDay: 0, currency: '£', ...refs,
  };
}

export function buildJ30() {
  return buildFromRcpsp('j30', 'PSPLIB j301_1 (benchmark)', J30.jobs, J30.caps, 158,
    { refOptimal: 43, refCPM: 38, note: 'Single-mode RCPSP instance j301_1 from PSPLIB (Kolisch & Sprecher 1997). Proven optimal makespan 43; CPM lower bound 38.' });
}

// ---- PSPLIB j1201_1.sm (120 activities + 2 dummies). No proven optimum published here.
const J120_DUR = [0, 6, 4, 2, 2, 3, 10, 2, 7, 4, 6, 4, 7, 4, 10, 9, 1, 9, 10, 5, 9, 8, 3, 3, 7, 8, 10, 9, 5, 2, 10, 6, 9, 10, 6, 9, 10, 9, 2, 8, 2, 2, 2, 8, 2, 2, 1, 2, 7, 5, 7, 2, 9, 9, 1, 10, 10, 8, 9, 3, 4, 2, 7, 10, 2, 5, 5, 3, 2, 6, 3, 7, 6, 1, 7, 5, 4, 5, 6, 10, 1, 9, 1, 8, 6, 9, 2, 7, 3, 7, 10, 1, 5, 5, 3, 1, 3, 5, 5, 10, 6, 5, 8, 10, 10, 6, 2, 2, 2, 10, 1, 3, 4, 5, 9, 3, 1, 10, 3, 8, 9, 0];
const J120_SUCC = [[2, 3, 4], [12, 65, 75], [5, 6, 10], [8, 9, 13], [25, 26, 99], [7, 21, 38], [11], [15, 23, 60], [16, 59, 110], [19, 53, 71], [18], [14, 17, 20], [33, 44, 78], [32, 34, 66], [22, 30, 39], [28], [19, 24, 51], [33, 61, 73], [83], [58, 76], [46, 69, 106], [56, 77, 97], [27, 29, 35], [25], [85, 101], [77], [90], [37], [31], [37, 42], [96], [43, 48], [36, 41, 45], [55], [48, 64], [43], [100], [47, 72, 95], [40, 54], [74], [116], [75], [49, 77], [91], [71], [57, 70], [58], [78], [50, 52], [110], [67, 91, 98], [63], [54], [88], [62, 105], [59, 103], [121], [87], [80, 113], [71], [68, 111], [67], [74], [109], [93], [106], [79], [93], [104], [95, 98], [81], [84, 86], [79, 94, 115], [87, 91, 98], [112], [112], [86], [112], [82, 113], [89], [103], [102], [118], [114], [108], [92], [105], [90], [107], [100], [102], [117], [100], [118], [118], [99], [107], [114], [103], [119], [111], [107], [105], [115], [115], [109], [116], [121], [119], [113], [119], [116], [117], [120], [120], [117], [121], [120], [122], [122], [122], []];
const J120_DEM = [[0, 0, 0, 0], [9, 0, 0, 0], [0, 0, 4, 0], [2, 0, 0, 0], [0, 0, 6, 0], [1, 0, 0, 0], [6, 0, 0, 0], [0, 6, 0, 0], [0, 7, 0, 0], [10, 0, 0, 0], [3, 0, 0, 0], [0, 0, 9, 0], [0, 1, 0, 0], [0, 0, 0, 4], [0, 0, 0, 1], [0, 0, 0, 5], [0, 0, 5, 0], [0, 0, 10, 0], [0, 8, 0, 0], [0, 0, 0, 6], [5, 0, 0, 0], [7, 0, 0, 0], [9, 0, 0, 0], [9, 0, 0, 0], [10, 0, 0, 0], [0, 0, 6, 0], [0, 0, 9, 0], [4, 0, 0, 0], [0, 5, 0, 0], [0, 2, 0, 0], [0, 0, 0, 1], [0, 0, 3, 0], [0, 0, 3, 0], [0, 0, 0, 4], [0, 0, 9, 0], [0, 5, 0, 0], [8, 0, 0, 0], [0, 0, 0, 4], [0, 0, 0, 6], [4, 0, 0, 0], [0, 0, 0, 1], [9, 0, 0, 0], [0, 0, 0, 2], [0, 7, 0, 0], [3, 0, 0, 0], [0, 6, 0, 0], [0, 0, 6, 0], [0, 0, 0, 7], [0, 0, 0, 3], [9, 0, 0, 0], [0, 0, 0, 3], [0, 0, 3, 0], [3, 0, 0, 0], [0, 0, 0, 1], [0, 0, 7, 0], [0, 6, 0, 0], [0, 0, 2, 0], [0, 3, 0, 0], [4, 0, 0, 0], [0, 8, 0, 0], [0, 0, 0, 4], [0, 0, 0, 5], [0, 4, 0, 0], [0, 0, 9, 0], [4, 0, 0, 0], [4, 0, 0, 0], [2, 0, 0, 0], [0, 3, 0, 0], [0, 0, 10, 0], [0, 0, 0, 5], [0, 6, 0, 0], [5, 0, 0, 0], [2, 0, 0, 0], [2, 0, 0, 0], [5, 0, 0, 0], [0, 0, 0, 6], [0, 6, 0, 0], [0, 0, 2, 0], [0, 0, 0, 7], [0, 4, 0, 0], [7, 0, 0, 0], [0, 0, 4, 0], [0, 0, 0, 5], [0, 10, 0, 0], [0, 0, 0, 5], [3, 0, 0, 0], [3, 0, 0, 0], [0, 0, 10, 0], [0, 0, 8, 0], [9, 0, 0, 0], [0, 0, 0, 5], [0, 0, 0, 4], [8, 0, 0, 0], [4, 0, 0, 0], [0, 0, 0, 2], [0, 0, 9, 0], [0, 9, 0, 0], [4, 0, 0, 0], [0, 6, 0, 0], [0, 0, 0, 6], [0, 0, 0, 1], [0, 0, 0, 7], [9, 0, 0, 0], [5, 0, 0, 0], [0, 3, 0, 0], [6, 0, 0, 0], [0, 0, 10, 0], [3, 0, 0, 0], [3, 0, 0, 0], [7, 0, 0, 0], [8, 0, 0, 0], [0, 0, 8, 0], [0, 0, 0, 6], [3, 0, 0, 0], [5, 0, 0, 0], [0, 4, 0, 0], [0, 0, 4, 0], [0, 9, 0, 0], [0, 0, 0, 7], [0, 7, 0, 0], [6, 0, 0, 0], [0, 0, 0, 0]];

export function buildJ120() {
  const jobs = {};
  for (let i = 0; i < 122; i++) jobs[i + 1] = [J120_DUR[i], J120_SUCC[i], J120_DEM[i]];
  return buildFromRcpsp('j120', 'PSPLIB j1201_1 (120 activities)', jobs, [14, 12, 13, 9], 667,
    { refOptimal: null, refCPM: null, note: 'PSPLIB j1201_1 — the 120-activity class is hard enough that no proven optimum exists for most instances.' });
}

// ---- Drag Lab samples --------------------------------------------------
export function buildDragFig1() {
  const H = 40;
  return {
    key: 'fig1', name: 'Four activities (A–D)', unit: 'd', horizon: H, defaultCal: 'all7',
    calendars: { all7: makeCalendar('all7', 'Continuous', wk7, 0, H) },
    resources: [], dayCost: 10000, deadlineWd: null, penaltyPerDay: 0, currency: '£',
    activities: [
      { id: 'A', name: 'A', dur: 3, preds: [], req: {} },
      { id: 'B', name: 'B', dur: 5, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {} },
      { id: 'C', name: 'C', dur: 2, preds: [{ id: 'B', type: 'FS', lag: 0 }], req: {} },
      { id: 'D', name: 'D', dur: 4, preds: [{ id: 'B', type: 'SS', lag: 0 }], req: {} },
    ],
    note: 'A→B→C finish-to-start; B→D start-to-start. Baseline duration 10 days.',
  };
}

export function buildDragReverse() {
  const H = 60;
  return {
    key: 'reverse', name: 'Reverse critical path (FF)', unit: 'd', horizon: H, defaultCal: 'all7',
    calendars: { all7: makeCalendar('all7', 'Continuous', wk7, 0, H) },
    resources: [], dayCost: 10000, deadlineWd: null, penaltyPerDay: 0, currency: '£',
    activities: [
      { id: 'A', name: 'A', dur: 10, preds: [], req: {} },
      { id: 'B', name: 'B', dur: 5, preds: [{ id: 'A', type: 'FF', lag: 0 }], req: {} },
      { id: 'C', name: 'C', dur: 10, preds: [{ id: 'B', type: 'SS', lag: 0 }], req: {} },
    ],
    note: 'A finish-to-finish B, B start-to-start C. Shortening B moves its start later — and the project finishes LATER. Negative drag.',
  };
}

export function buildDragCalendar() {
  const H = 30;
  return {
    key: 'calendar', name: 'Multiple calendars (sand)', unit: 'd', horizon: H, defaultCal: 'wd5',
    // day 0 = Friday
    calendars: { wd5: makeCalendar('wd5', '5-day week', wk5, 4, H), all7: makeCalendar('all7', '24/7', wk7, 4, H) },
    resources: [], dayCost: 10000, deadlineWd: null, penaltyPerDay: 0, currency: '£',
    activities: [
      { id: 'L', name: 'Lay sand', dur: 2, cal: 'wd5', preds: [], req: {} },
      { id: 'S', name: 'Sand sets (24/7)', dur: 2, cal: 'all7', preds: [{ id: 'L', type: 'FS', lag: 0 }], req: {} },
      { id: 'F', name: 'Setting works', dur: 1, cal: 'wd5', preds: [{ id: 'S', type: 'FS', lag: 0 }], req: {} },
    ],
    note: 'Project starts Friday. “Lay sand” works a 5-day week and straddles the weekend; the set happens 24/7. Zeroing 2 days of laying wins 3 days — drag can exceed duration.',
  };
}

export const datasets = { construction: buildConstruction, j30: buildJ30, j120: buildJ120 };

// ============================================================================
// SELF-TESTS — the truths this engine must hold
// ============================================================================
export function runSelfTests() {
  const T = [];
  const t0 = () => performance.now();
  function test(id, name, fn) {
    const s = t0();
    try { const r = fn(); T.push({ id, name, ...r, ms: Math.round(performance.now() - s) }); }
    catch (e) { T.push({ id, name, pass: false, expected: '—', got: 'threw: ' + e.message, ms: Math.round(performance.now() - s) }); }
  }

  test('fig1', 'Removal-based drag on the 4-activity sample (A,B,C,D)', () => {
    const p = buildDragFig1();
    const { base, rows } = computeDragTable(p, { mode: 'cpm' });
    const d = Object.fromEntries(rows.map(r => [r.id, r.drag]));
    const got = `dur ${base.makespan}; drag A=${d.A} B=${d.B} C=${d.C} D=${d.D}`;
    return { pass: base.makespan === 10 && d.A === 3 && d.B === 3 && d.C === 2 && d.D === 0, expected: 'dur 10; drag A=3 B=3 C=2 D=0', got };
  });

  test('reverse', 'Reverse critical path ⇒ negative drag (FF link)', () => {
    const p = buildDragReverse();
    const { base, rows } = computeDragTable(p, { mode: 'cpm' });
    const b = rows.find(r => r.id === 'B');
    return { pass: base.makespan === 15 && b.drag === -5, expected: 'dur 15; drag B = −5', got: `dur ${base.makespan}; drag B = ${b.drag}` };
  });

  test('calendar', 'Multi-calendar drag can exceed activity duration', () => {
    const p = buildDragCalendar();
    const { base, rows } = computeDragTable(p, { mode: 'cpm' });
    const l = rows.find(r => r.id === 'L');
    return { pass: l.drag > l.dur && l.drag === 3 && base.makespan === 7, expected: 'dur(L)=2, drag(L)=3 (>2), project 7d', got: `dur(L)=${l.dur}, drag(L)=${l.drag}, project ${base.makespan}d` };
  });

  test('j30cpm', 'j301_1 CPM lower bound equals PSPLIB MPM time (38)', () => {
    const r = solveCPM(buildJ30());
    return { pass: r.makespan === 38, expected: '38', got: String(r.makespan) };
  });

  test('j30airl', 'AIRL on j301_1: feasible, and never beats the proven optimum (43)', () => {
    const p = buildJ30();
    const res = airl(p, makeOrder(p, 'LST'));
    const audit = auditSchedule(p, res);
    const pass = res.ok && audit.ok && res.makespan >= 43 && res.makespan <= 60;
    return { pass, expected: 'feasible; 43 ≤ makespan ≤ 60', got: `${audit.ok ? 'feasible' : 'INFEASIBLE: ' + audit.problems[0]}; makespan ${res.makespan}` };
  });

  test('opt', 'Ordering search improves (or matches) the first-fit schedule', () => {
    const p = buildJ30();
    const first = airl(p, makeOrder(p, 'LST'));
    const opt = createOptimizer(p, { objective: 'time', seed: 7, iters: 400 });
    for (let i = 0; i < 400; i++) opt.step();
    const b = opt.best.res.makespan;
    return { pass: b <= first.makespan && b >= 43, expected: `43 ≤ best ≤ ${first.makespan}`, got: `best ${b}` };
  });

  test('fastopt', 'Memetic search: best order replays identically through the AIRL loop', () => {
    const p = buildJ30();
    const opt = createOptimizer(p, { objective: 'time', seed: 3, iters: 900, samples: 150 });
    while (opt.iter < opt.total) opt.step();
    const b = opt.best;
    const re = airl(p, b.order);
    const audit = auditSchedule(p, re);
    const same = p.activities.every(a => re.S[a.id] === b.res.S[a.id] && re.F[a.id] === b.res.F[a.id]);
    const pass = re.ok && audit.ok && same && re.makespan === b.score && b.score >= 43 && b.score <= 46;
    return { pass, expected: 'identical dates; feasible; 43 ≤ span ≤ 46', got: `${same ? 'identical dates' : 'DATES DIFFER'}; ${audit.ok ? 'feasible' : 'INFEASIBLE'}; span ${b.score} (airl ${re.makespan})` };
  });

  test('nocap', 'With unlimited resources AIRL reproduces CPM exactly', () => {
    const p = buildConstruction();
    const capOverride = Object.fromEntries(p.resources.map(r => [r.id, 999]));
    const cpm = solveCPM(p);
    const res = airl(p, makeOrder(p, 'LST'), { capOverride });
    const same = p.activities.every(a => res.S[a.id] === cpm.S[a.id] && res.F[a.id] === cpm.F[a.id]);
    return { pass: same && res.makespan === cpm.makespan, expected: 'identical dates', got: same ? 'identical dates' : 'dates differ' };
  });

  test('feas', 'Construction dataset: CPM overloads exist; AIRL removes all of them', () => {
    const p = buildConstruction();
    const cpm = solveCPM(p);
    const res = airl(p, makeOrder(p, 'LST'));
    const audit = auditSchedule(p, res);
    const pass = cpm.overloads.length > 0 && res.overloads.length === 0 && audit.ok;
    return { pass, expected: 'CPM overloads > 0; AIRL overloads = 0; audit clean', got: `CPM ${cpm.overloads.length}; AIRL ${res.overloads.length}; audit ${audit.ok ? 'clean' : audit.problems[0]}` };
  });

  return T;
}

// ============================================================================
// PSPLIB .sm IMPORT  ·  CSV / XER EXPORT
// ============================================================================

// Parse a PSPLIB single-mode .sm file (the j30/j60/j90/j120 sets from
// http://www.om-db.wi.tum.de/psplib/). Returns { jobs, caps, horizon, nJobs, nRes }
// with jobs[j] = [dur, [successors], [demands]]. Throws a readable Error on
// anything unreadable (including multi-mode .mm files).
export function parseSM(text) {
  const lines = String(text).split(/\r?\n/);
  const find = (re) => { for (const L of lines) { const m = L.match(re); if (m) return m; } return null; };
  const secIdx = (marker) => lines.findIndex(L => L.toUpperCase().includes(marker));
  const iPrec = secIdx('PRECEDENCE RELATIONS');
  const iReq = secIdx('REQUESTS/DURATIONS');
  const iAvail = secIdx('RESOURCEAVAILABILIT');
  if (iPrec < 0 || iReq < 0 || iAvail < 0)
    throw new Error('not a PSPLIB single-mode .sm file (missing PRECEDENCE RELATIONS / REQUESTS-DURATIONS / RESOURCEAVAILABILITIES section)');
  const mRes = find(/renewable\s*:\s*(\d+)/i);
  let nRes = mRes ? parseInt(mRes[1], 10) : 0;

  const jobs = {}; // job -> [dur, [succs], [demands]]
  for (let i = iPrec + 1; i < iReq; i++) {
    const L = lines[i];
    if (/jobnr/i.test(L) || /^\*/.test(L)) continue;
    const n = (L.match(/\d+/g) || []).map(Number);
    if (n.length < 3) continue;
    const [job, modes, nSucc] = n;
    if (modes !== 1) throw new Error('job ' + job + ' has ' + modes + ' modes \u2014 multi-mode (.mm) files are not supported, use a single-mode .sm');
    jobs[job] = [0, n.slice(3, 3 + nSucc), []];
  }
  const jl = Object.keys(jobs).map(Number);
  if (!jl.length) throw new Error('no jobs found under PRECEDENCE RELATIONS');
  for (const j of jl) for (const s of jobs[j][1]) if (!jobs[s]) throw new Error('job ' + j + ' lists unknown successor ' + s);

  for (let i = iReq + 1; i < iAvail; i++) {
    const L = lines[i];
    if (/jobnr/i.test(L) || /^\*/.test(L)) continue;
    const n = (L.match(/\d+/g) || []).map(Number);
    if (n.length < 3) continue;
    const job = n[0];
    if (!jobs[job]) continue;
    jobs[job][0] = n[2];
    jobs[job][2] = nRes ? n.slice(3, 3 + nRes) : n.slice(3);
    if (!nRes) nRes = jobs[job][2].length;
  }

  let caps = null;
  for (let i = iAvail + 1; i < lines.length; i++) {
    const L = lines[i];
    if (/^\*/.test(L)) { if (caps) break; continue; }
    if (/[A-Za-z]/.test(L)) continue; // the "R 1  R 2 \u2026" header row
    const n = (L.match(/\d+/g) || []).map(Number);
    if (!n.length) continue;
    caps = nRes ? n.slice(0, nRes) : n;
    break;
  }
  if (!caps || !caps.length) throw new Error('RESOURCEAVAILABILITIES section is missing or unreadable');
  const mHor = find(/horizon\s*:?\s*(\d+)/i);
  const horizon = mHor ? parseInt(mHor[1], 10) : jl.reduce((t, j) => t + jobs[j][0], 0) + 10;
  return { jobs, caps, horizon, nJobs: jl.length, nRes: caps.length };
}

export function buildFromSMText(text, fileName) {
  const { jobs, caps, horizon, nJobs, nRes } = parseSM(text);
  const nm = String(fileName || 'imported.sm');
  return buildFromRcpsp('custom', nm, jobs, caps, horizon, {
    refOptimal: null, refCPM: null,
    note: 'Imported PSPLIB single-mode instance ' + nm + ' \u2014 ' + nJobs + ' jobs (incl. 2 dummies), ' + nRes + ' renewable resources, horizon ' + horizon + '.',
  });
}

const csvCell = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

// One flat table: instance data + CPM dates + leveled dates (all values are
// project-day indices, day 0 = project start), then resource capacities.
export function scheduleCSV(project, cpm, leveled) {
  const rids = project.resources.map(r => r.id);
  const lev = leveled && leveled.ok ? leveled : null;
  const fmtP = (p) => p.id + (p.type && p.type !== 'FS' ? p.type : '') + (p.lag ? (p.lag > 0 ? '+' + p.lag : String(p.lag)) : '');
  const rows = [['id', 'name', 'duration', 'calendar', 'predecessors', ...rids.map(r => 'req_' + r),
    'cpm_es', 'cpm_ef', 'cpm_ls', 'cpm_lf', 'total_float', 'critical', 'leveled_start', 'leveled_finish', 'resource_delay']];
  for (const a of project.activities) {
    rows.push([a.id, a.name, a.dur, a.cal || project.defaultCal, (a.preds || []).map(fmtP).join(','),
      ...rids.map(r => (a.req && a.req[r]) || 0),
      cpm ? cpm.ES[a.id] : '', cpm ? cpm.EF[a.id] : '', cpm ? cpm.LS[a.id] : '', cpm ? cpm.LF[a.id] : '',
      cpm ? cpm.TF[a.id] : '', cpm && cpm.critical.has(a.id) ? 'yes' : '',
      lev ? lev.S[a.id] : '', lev ? lev.F[a.id] : '', lev && cpm ? lev.S[a.id] - cpm.ES[a.id] : '']);
  }
  rows.push([], ['resource', 'name', 'capacity', 'rate_per_day']);
  for (const r of project.resources) rows.push([r.id, r.name, r.cap, r.rate]);
  rows.push([], ['cpm_makespan', cpm ? cpm.makespan : '', 'leveled_makespan', lev ? lev.makespan : '']);
  return rows.map(r => r.map(csvCell).join(',')).join('\n');
}

// Zero-duration activity kind: 'start' (P6 TT_Mile, dated by its start) or 'finish' (TT_FinMile, dated by its finish); null for work.
// The kind the importer kept (a.msKind from TT_Mile / TT_FinMile) wins; otherwise predecessors decide, the rule the MSP importer already uses.
// ASSUMED: without an imported type a milestone with no predecessor is a start milestone (Spider has one Milestone type; its dates come from its own source).
export const milestoneKind = (a) => (a.dur > 0 ? null
  : a.msKind || ((a.preds || []).length ? 'finish' : 'start'));

// Classic Layout .xer (tab-separated). Project day 0 is mapped onto opts.start
// (ISO date or Date; default: today). opts.hoursPerDay (default 8) sets
// day_hr_cnt and the hour scale of every duration/lag/qty; opts.cpm supplies
// late dates + total float; activity.wbs paths ('A / B / C') become a PROJWBS
// tree and each TASK sits in its leaf node. Emits CURRTYPE / CALENDAR /
// PROJECT / PROJWBS / RSRC / RSRCRATE / TASK / TASKPRED / TASKRSRC.
// Callers passing no new opts keep the old behaviour (8h days, single WBS node
// when activities carry no wbs) except that day 0 defaults to today instead of
// a fixed 2026-07-13 — pass opts.start for a deterministic file.
export function toXER(project, res, opts = {}) {
  const cpm = opts.cpm && opts.cpm.ok ? opts.cpm : null;
  const HPD = Number.isFinite(+opts.hoursPerDay) && +opts.hoursPerDay > 0 ? +opts.hoursPerDay : 8;
  const pad = (n) => String(n).padStart(2, '0');
  // Day 0 is a calendar date held as UTC midnight (QA-11): callers pass new Date(startUTC()) and the importer reads stamps in
  // UTC, so local getters would move every date one day back west of UTC. Only the default (today) uses the local date.
  const toStart = (v) => {
    const m = typeof v === 'string' && v.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    const d = new Date(v); return isNaN(d) ? null : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };
  const start = (opts.start != null && opts.start !== '' && toStart(opts.start)) || (() => { const n = new Date(); return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())); })();
  const hh0 = HPD >= 24 ? '00:00' : '08:00';
  const hh1 = HPD >= 24 ? '00:00' : (() => { const h = 8 + Math.floor(HPD), mm = Math.round((HPD % 1) * 60); return pad(h % 24) + ':' + pad(mm); })();
  const dstr = (t, hh) => { const d = new Date(start.getTime() + (t || 0) * 86400000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + hh; };
  const sD = (t) => dstr(t || 0, hh0);
  // finish is exclusive on the day grid: the last working day is t-1; milestones get their start-day stamp
  const fD = (t, dur) => (dur > 0 ? dstr(Math.max((t || 0) - 1, 0), HPD >= 24 ? '23:59' : hh1) : dstr(t || 0, hh0));
  const clean = (s) => String(s == null ? '' : s).replace(/[\t\r\n]/g, ' ');
  const cur = project.currency === '\u00a3' || project.currency === 'GBP' ? 'GBP' : (project.currency === '\u20ac' ? 'EUR' : (/^[A-Z]{3}$/.test(project.currency || '') ? project.currency : 'USD'));
  const curSym = cur === 'GBP' ? '\u00a3' : cur === 'EUR' ? '\u20ac' : '$';
  const curName = { GBP: 'Pound Sterling', EUR: 'Euro', USD: 'US Dollar' }[cur] || cur;

  const shift = HPD >= 24 ? '(0||0(s|00:00|f|00:00)())' : '(0||0(s|' + hh0 + '|f|' + hh1 + ')())';
  const calBlob = (week) => {
    const p6 = [week[6], week[0], week[1], week[2], week[3], week[4], week[5]]; // P6: 1=Sun \u2026 7=Sat
    const days = p6.map((w, i) => '(0||' + (i + 1) + '()(' + (w ? shift : '') + '))').join('');
    return '(0||CalendarData()(' + '(0||DaysOfWeek()(' + days + '))' + '(0||Exceptions()())' + '))';
  };

  const L = [];
  const now = new Date();
  L.push(['ERMHDR', '19.12', now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()), 'Project', 'admin', 'admin', 'AIRL', 'Project Management', cur].join('\t'));
  const T = (n) => L.push('%T\t' + n);
  const F = (...f) => L.push('%F\t' + f.join('\t'));
  const R = (...v) => L.push('%R\t' + v.map(clean).join('\t'));

  T('CURRTYPE');
  F('curr_id', 'decimal_digit_cnt', 'curr_symbol', 'decimal_symbol', 'digit_group_symbol', 'pos_curr_fmt_type', 'neg_curr_fmt_type', 'curr_type', 'curr_short_name', 'group_digit_cnt', 'base_exch_rate');
  R(1, 2, curSym, '.', ',', '#1.1', '(#1.1)', curName, cur, 3, 1);

  const calIds = {}; let ci = 100;
  const wk5 = [1, 1, 1, 1, 1, 0, 0];
  T('CALENDAR');
  F('clndr_id', 'default_flag', 'clndr_name', 'proj_id', 'base_clndr_id', 'last_chng_date', 'clndr_type', 'day_hr_cnt', 'week_hr_cnt', 'month_hr_cnt', 'year_hr_cnt', 'rsrc_private', 'clndr_data');
  for (const [cid, cal] of Object.entries(project.calendars || {})) {
    calIds[cid] = ++ci;
    const week = cal.week || wk5, wd = week.filter(Boolean).length;
    R(calIds[cid], cid === project.defaultCal ? 'Y' : 'N', cal.name || cid, '', '', '', 'CA_Base', HPD, HPD * wd, HPD * wd * 4, HPD * wd * 52, 'N', calBlob(week));
  }
  if (!calIds[project.defaultCal]) { calIds[project.defaultCal] = ++ci; R(ci, 'Y', 'Default', '', '', '', 'CA_Base', HPD, HPD * 5, HPD * 20, HPD * 260, 'N', calBlob(wk5)); }

  const PROJ = 1000, WBS = 2000;
  const endT = Math.max(1, ...project.activities.map(a => res.F[a.id] || 0));
  const shortName = (clean(project.key === 'custom' && project.name ? project.name : (project.key || 'AIRL')).slice(0, 20).toUpperCase().replace(/\s+/g, '_')) || 'AIRL';
  T('PROJECT');
  F('proj_id', 'proj_short_name', 'clndr_id', 'plan_start_date', 'plan_end_date', 'scd_end_date', 'last_recalc_date', 'export_flag');
  R(PROJ, shortName, calIds[project.defaultCal], sD(0), fD(endT, 1), fD(endT, 1), sD(0), 'Y');

  // WBS tree from activity.wbs paths ('A / B / C'); one node per distinct prefix
  T('PROJWBS');
  F('wbs_id', 'proj_id', 'obs_id', 'seq_num', 'proj_node_flag', 'sum_data_flag', 'status_code', 'wbs_short_name', 'wbs_name', 'parent_wbs_id');
  R(WBS, PROJ, '', 1, 'Y', 'N', 'WS_Open', shortName, project.name || 'AIRL export', '');
  const wbsIdOf = { '': WBS }; let wi = WBS, seq = 1;
  const wbsFor = (path) => {
    const segs = String(path || '').split('/').map(s => s.trim()).filter(Boolean);
    let key = '', parent = WBS;
    for (const seg of segs) {
      key = key ? key + ' / ' + seg : seg;
      if (!wbsIdOf[key]) { wbsIdOf[key] = ++wi; R(wi, PROJ, '', ++seq, 'N', 'N', 'WS_Open', seg, seg, parent); }
      parent = wbsIdOf[key];
    }
    return parent;
  };
  const taskWbs = {};
  for (const a of project.activities) taskWbs[a.id] = wbsFor(a.wbs);

  T('RSRC');
  F('rsrc_id', 'parent_rsrc_id', 'clndr_id', 'rsrc_seq_num', 'rsrc_name', 'rsrc_short_name', 'rsrc_type', 'active_flag');
  const rsrcIds = {}; let ri = 3000;
  for (const r of project.resources || []) { rsrcIds[r.id] = ++ri; R(rsrcIds[r.id], '', calIds[project.defaultCal], ri - 3000, r.name, r.id, 'RT_Labor', 'Y'); }
  if ((project.resources || []).length) {
    T('RSRCRATE');
    F('rsrc_rate_id', 'rsrc_id', 'max_qty_per_hr', 'cost_per_qty', 'start_date');
    let rri = 3500;
    for (const r of project.resources) R(++rri, rsrcIds[r.id], r.cap || 1, r.rate ? +(r.rate / HPD).toFixed(4) : 0, sD(0));
  }

  T('TASK');
  F('task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'duration_type', 'status_code', 'complete_pct_type', 'phys_complete_pct', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt', 'target_start_date', 'target_end_date', 'early_start_date', 'early_end_date', 'late_start_date', 'late_end_date', 'total_float_hr_cnt', 'driving_path_flag');
  const taskIds = {}; let ti = 4000;
  for (const a of project.activities) {
    taskIds[a.id] = ++ti;
    const S0 = res.S[a.id] || 0, F0 = res.F[a.id] || S0;
    const type = a.dur > 0 ? 'TT_Task' : milestoneKind(a) === 'finish' ? 'TT_FinMile' : 'TT_Mile';
    const ls = cpm ? (cpm.LS[a.id] ?? S0) : S0, lf = cpm ? (cpm.LF[a.id] ?? F0) : F0;
    const tf = cpm && cpm.TF && cpm.TF[a.id] != null ? HPD * cpm.TF[a.id] : '';
    // driving_path_flag: Y when the activity is on the critical path (TF <= 0); the XER import reads it back (p6Dates.driving)
    const drive = cpm && cpm.TF && cpm.TF[a.id] != null ? (cpm.TF[a.id] <= 0 ? 'Y' : 'N') : '';
    R(taskIds[a.id], PROJ, taskWbs[a.id] || WBS, calIds[a.cal || project.defaultCal] || calIds[project.defaultCal], a.id, a.name, type, 'DT_FixedDrtn', 'TK_NotStart', 'CP_Drtn', 0,
      HPD * a.dur, HPD * a.dur, sD(S0), fD(F0, a.dur), sD(S0), fD(F0, a.dur), sD(ls), fD(lf, a.dur), tf, drive);
  }

  T('TASKPRED');
  F('task_pred_id', 'task_id', 'pred_task_id', 'proj_id', 'pred_proj_id', 'pred_type', 'lag_hr_cnt');
  let pi = 5000;
  for (const a of project.activities) for (const pr of (a.preds || [])) {
    if (!taskIds[pr.id]) continue;
    R(++pi, taskIds[a.id], taskIds[pr.id], PROJ, PROJ, 'PR_' + (pr.type || 'FS'), HPD * (pr.lag || 0));
  }

  T('TASKRSRC');
  F('taskrsrc_id', 'task_id', 'proj_id', 'rsrc_id', 'target_qty', 'remain_qty', 'target_qty_per_hr', 'remain_qty_per_hr');
  let xi = 6000;
  for (const a of project.activities) for (const [rid, u0] of Object.entries(a.req || {})) {
    if (!u0 || !rsrcIds[rid] || a.dur <= 0) continue;
    const raw = a.reqRaw && a.reqRaw[rid], u = raw > 0 && Math.max(1, Math.round(raw)) === u0 ? raw : u0; // FEAT-05: the P6 fraction, unless edited since
    R(++xi, taskIds[a.id], PROJ, rsrcIds[rid], HPD * a.dur * u, HPD * a.dur * u, u, u);
  }
  L.push('%E');
  return L.join('\r\n');
}
