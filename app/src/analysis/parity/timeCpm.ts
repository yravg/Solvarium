// Analysis CPM (F01): a forward/backward pass to the minute (seconds optional) on each
// activity's own working calendar, ported from the reference prototype xer_parity.py.
// It sits beside engine.js (whose day-grid CPM stays for levelling and optimisation).
//
// Moments are UTC wall-clock milliseconds. Durations, lags and float are integer
// "units" of working time: one unit = net.unit ms (60 000 = minute, 1 000 = second).
//
//   new WorkCalendar(shiftsOf, fromMs, toMs, unit)   shiftsOf(dayMs) -> [[startMin, endMin], …]
//   solveTimeCpm(net)                                -> { ok, ES, EF, LS, LF, TF, critical, order, finish, … }
//
// net = { unit, dataDate, cals: { id: WorkCalendar }, tasks: [...], links: [...], options }
//   task = { code, name, type: 'task'|'start'|'finish'|'loe'|'wbs', status: 'NotStart'|'Active'|'Complete',
//            cal, dur (units; remaining for progressed work), actStart, actEnd, cstr: [{ type: 'CS_…', t }],
//            extES, extLF, extSucc ([{ type, lag, ES, EF }] successors in another project, free float only), members (wbs: task indexes it spans) }
//   link = { from, to, type: 'FS'|'SS'|'FF'|'SF', lag (units), cal (Spider only: id of the calendar the lag is counted in) }
//   options = { lagCal: 'rcal_Predecessor'|'rcal_Successor'|'rcal_24hr'|'rcal_Project', projCal, cal24,
//               floatType: 'FT_FF'|'FT_SF'|'FT_Smallest', retained, override, useProjectEnd, projectEnd,
//               openCritical, outer: 'SD_None'|'SD_Start'|'SD_Finish'|'SD_Both', criticalType, criticalUnits }

// Two scheduling-semantics profiles share this entry point: default (P6) and 'spider'.
// P6 supports Retained logic, Progress override, Actual dates, overnight shifts, native Expected Finish,
// Suspend/Resume, driving relationship flags, relationship free float, Longest Path and Multiple Float Paths.

import { elapsedCalendar } from './lagCalendar.ts';
import { engineApi } from '../../engine/engineApi.js';
import { posHeap } from '../../engine/posHeap.ts';

const DAY = 86400000;

function bisectRight(a: number[], x: number): number { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo; }
function bisectLeft(a: number[], x: number): number { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }

// Working time as cumulative units; start and finish moments are handled separately
// (a start snaps forward to the next shift, a finish stays at the shift end).
export class WorkCalendar {
  starts: number[];
  ends: number[];
  cum: number[];
  unit: number;
  total: number;
  late?: WorkCalendar;
  _upd?: number;
  constructor(shiftsOf: (dayMs: number) => number[][] | null | undefined, fromMs: number, toMs: number, unit = 60000) {
    const starts: number[] = [], ends: number[] = [], cum: number[] = [];
    let total = 0;
    const pushSeg = (a: number, b: number) => {
      if (b <= a) return;
      if (ends.length && a <= ends[ends.length - 1]) { if (b > ends[ends.length - 1]) ends[ends.length - 1] = b; }
      else { starts.push(a); ends.push(b); }
    };
    let carry: [number, number][] = [];
    const d0 = Math.floor(fromMs / DAY) * DAY;
    const prevRaw = shiftsOf(d0 - DAY) || [];
    for (const [s, e] of prevRaw) if (e > 0 && e <= s) carry.push([0, e]);
    for (let d = d0; d <= toMs; d += DAY) {
      const nextCarry: [number, number][] = [];
      const dayIvs: [number, number][] = carry.slice();
      for (const [s, e] of shiftsOf(d) || []) {
        if (s === 0 && e === 0) dayIvs.push([0, 1440]);
        else if (e === 0) { if (s < 1440) dayIvs.push([s, 1440]); }
        else if (e > s) dayIvs.push([s, e]);
        else { if (s < 1440) dayIvs.push([s, 1440]); if (e > 0) nextCarry.push([0, e]); }
      }
      dayIvs.sort((x, y) => x[0] - y[0]);
      for (const [s, e] of dayIvs) pushSeg(d + s * 60000, d + e * 60000);
      carry = nextCarry;
    }
    // cumulative units per merged interval (whole units, so an hour step on a 07:30 shift stays consistent)
    for (let i = 0; i < starts.length; i++) { cum.push(total); total += Math.floor((ends[i] - starts[i]) / unit); }
    if (!starts.length) { starts.push(fromMs); ends.push(fromMs + DAY); cum.push(0); } // no working time at all: treat as 24h
    this.starts = starts; this.ends = ends; this.cum = cum; this.unit = unit; this.total = total;
  }
  // working units elapsed before moment t
  idx(t: number): number {
    const i = bisectRight(this.starts, t) - 1;
    if (i < 0) return 0;
    if (t >= this.ends[i]) return this.cum[i] + Math.floor((this.ends[i] - this.starts[i]) / this.unit);
    return this.cum[i] + Math.floor((t - this.starts[i]) / this.unit);
  }
  // moment working unit m begins (start semantics: skip to the next shift)
  startAt(m: number): number {
    let i = bisectRight(this.cum, m) - 1;
    if (i < 0) return this.starts[0];
    const span = Math.floor((this.ends[i] - this.starts[i]) / this.unit);
    if (m - this.cum[i] >= span) { i++; return i < this.starts.length ? this.starts[i] : this.ends[i - 1] + (m - this.cum[i - 1] - span) * this.unit; }
    return this.starts[i] + (m - this.cum[i]) * this.unit;
  }
  // moment working unit m ends (finish semantics: stay at the shift end)
  finishAt(m: number): number {
    if (m <= 0) return this.starts[0];
    const i = bisectLeft(this.cum, m) - 1;
    return this.starts[i] + (m - this.cum[i]) * this.unit;
  }
  add(t: number, n: number, asStart?: boolean): number { const m = this.idx(t) + n; return asStart ? this.startAt(m) : this.finishAt(m); }
  snapStart(t: number): number { return this.startAt(this.idx(t)); }
  snapFinish(t: number): number { return this.finishAt(this.idx(t)); }
  // t itself when it is working time or a shift start, else the end of the previous shift
  snapBack(t: number): number { const i = bisectRight(this.starts, t) - 1; return i < 0 || t < this.ends[i] ? t : this.ends[i]; }
  // working units in one working day (for "TF in working days" on the activity's own calendar)
  unitsPerDay(): number {
    if (this._upd) return this._upd;
    const byDay = new Map<number, number>();
    for (let i = 0; i < this.starts.length && byDay.size < 60; i++) {
      const d = Math.floor(this.starts[i] / DAY);
      byDay.set(d, (byDay.get(d) || 0) + (this.ends[i] - this.starts[i]) / this.unit);
    }
    const v = [...byDay.values()].sort((a, b) => b - a);
    return (this._upd = v.length ? Math.min(v[0], 86400000 / this.unit) : 480 * 60000 / this.unit);
  }
}

// F69 continuous work (Spider f_ContinuousWork): an activity of d units must lie inside ONE working interval of its calendar (no lunch,
// night or weekend break inside it). Working interval k of a WorkCalendar covers the units (cum[k], cum[k] + span_k].
//   fitContinuous(c, w, d)      the earliest w' >= w whose units (w', w' + d] are in one interval (a start at an interval's end rolls on)
//   fitContinuousBack(c, w, d)  the latest w'' <= w whose units (w'' - d, w''] are in one interval
// Both return the input when d fits in no interval at all (the activity is longer than every interval: nothing to keep continuous).
export function fitContinuous(c: any, w: number, d: number): number {
  const span = (k: number) => Math.floor((c.ends[k] - c.starts[k]) / c.unit);
  let k = Math.max(0, bisectRight(c.cum, w) - 1);
  for (; k < c.starts.length; k++) {
    const lo = Math.max(w, c.cum[k]);
    if (lo - c.cum[k] < span(k) && lo + d <= c.cum[k] + span(k)) return lo;
  }
  return w;
}
export function fitContinuousBack(c: WorkCalendar, w: number, d: number): number {
  const span = (k: number) => Math.floor((c.ends[k] - c.starts[k]) / c.unit);
  let k = Math.min(c.starts.length - 1, bisectLeft(c.cum, w) - 1);
  for (; k >= 0; k--) {
    const hi = Math.min(w, c.cum[k] + span(k));
    if (hi > c.cum[k] && hi - d >= c.cum[k]) return hi;
  }
  return w;
}

// Topological order (Kahn). null when the logic has a loop.
export function topoOrder(n: number, links: any[]): number[] | null {
  const indeg = new Int32Array(n), succ: number[][] = Array.from({ length: n }, () => []);
  for (const l of links) { succ[l.from].push(l.to); indeg[l.to]++; }
  const q: number[] = [], order: number[] = [];
  for (let i = 0; i < n; i++) if (!indeg[i]) q.push(i);
  for (let h = 0; h < q.length; h++) { const t = q[h]; order.push(t); for (const s of succ[t]) if (--indeg[s] === 0) q.push(s); }
  return order.length === n ? order : null;
}

// Tasks still inside a loop after removing everything Kahn can order (for the "loop" reason).
export function loopMembers(n: number, links: any[]): number[] {
  const indeg = new Int32Array(n), outdeg = new Int32Array(n), succ: number[][] = Array.from({ length: n }, () => []), pred: number[][] = Array.from({ length: n }, () => []);
  for (const l of links) { succ[l.from].push(l.to); pred[l.to].push(l.from); indeg[l.to]++; outdeg[l.from]++; }
  const gone = new Uint8Array(n), q: number[] = [];
  for (let i = 0; i < n; i++) if (!indeg[i] || !outdeg[i]) { gone[i] = 1; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const t = q[h];
    for (const s of succ[t]) if (!gone[s] && --indeg[s] === 0) { gone[s] = 1; q.push(s); }
    for (const p of pred[t]) if (!gone[p] && --outdeg[p] === 0) { gone[p] = 1; q.push(p); }
  }
  const out: number[] = []; for (let i = 0; i < n; i++) if (!gone[i]) out.push(i);
  return out;
}

// Cache the order and adjacency on the net so repeated runs (Monte Carlo) skip them.
function prepared(net: any): any {
  if (net._prep) return net._prep;
  const n = net.tasks.length;
  const isLoe = (i: number) => net.tasks[i].type === 'loe' || net.tasks[i].type === 'wbs' || net.tasks[i].type === 'hammock';
  // LOE / WBS summary never drive; links between two completed activities carry no logic (P6
  // schedules files whose only loops run through completed work)
  const done = (i: number) => net.tasks[i].status === 'Complete';
  // a completed activity's push travels on through completed successors, so those links stay unless they close a loop
  const live = net.links.filter((l: any) => !isLoe(l.from) && !isLoe(l.to));
  let drive = live, order = topoOrder(n, drive);
  if (!order) { drive = live.filter((l: any) => !(done(l.from) && done(l.to))); order = topoOrder(n, drive); }
  const pred: any[][] = Array.from({ length: n }, () => []), succ: any[][] = Array.from({ length: n }, () => []);
  for (const l of drive) { pred[l.to].push(l); succ[l.from].push(l); }
  return (net._prep = { order, pred, succ, loops: order ? [] : loopMembers(n, drive), filtered: drive !== live });
}

export function solveTimeCpm(net: any, over: any = {}): any {
  const { tasks, cals } = net;
  const o = net.options || {};
  const P = prepared(net);
  if (!P.order) return { ok: false, error: 'loop in logic', loops: P.loops };
  if (o.profile === 'spider') {
    const res = solveSpiderPlaced(net, over, P);
    if (o.withoutFloat && res.floats) for (const f of res.floats) if (f) f.withoutFloat = true; // Spider WITHOUTFLOAT Y: spiderExportFields blanks the extended float families
    return res;
  }
  const n = tasks.length, dd = net.dataDate;
  const durOf = over.dur ? (i: number) => (i in over.dur ? over.dur[i] : tasks[i].dur) : (i: number) => tasks[i].dur;
  const calOf = (i: number): WorkCalendar => cals[(tasks[i].type === 'rsrc' && tasks[i].rsrcCal != null) ? tasks[i].rsrcCal : tasks[i].cal];
  const elapsed = cals[o.cal24] ?? elapsedCalendar(net.unit);
  const lagCal = (pi: number, si: number): WorkCalendar => o.lagCal === 'rcal_Successor' ? calOf(si) : o.lagCal === 'rcal_24hr' ? elapsed
    : o.lagCal === 'rcal_Project' ? cals[o.projCal] || calOf(pi) : calOf(pi);
  const extStart = o.outer === 'SD_Start' || o.outer === 'SD_Both', extFinish = o.outer === 'SD_Finish' || o.outer === 'SD_Both';
  const ES: any[] = new Array(n).fill(null), EF: any[] = new Array(n).fill(null), LS: any[] = new Array(n).fill(null), LF: any[] = new Array(n).fill(null);
  const LSx: any[] = new Array(n).fill(null); // late start as predecessors see it (start milestones: the finish-side moment)
  const isActualDates = o.actualDates === true || o.progress === 'Actual dates';
  const off = (l: any) => o.override && tasks[l.to].status === 'Active' && (l.type === 'FS' || l.type === 'SS');
  const pushed = new Uint8Array(n);
  const RS: any[] = new Array(n).fill(null), effectiveDur: number[] = tasks.map((_: any, i: number) => durOf(i));
  const TF: any[] = new Array(n).fill(null), FF: any[] = new Array(n).fill(null), startDriven = new Uint8Array(n), drv: number[][] = Array.from({ length: n }, () => []);
  const candsOf = new Map<number, [boolean, number, number, number][]>();

  const doneES: any[] = [];
  // ---- forward pass
  for (const i of P.order) {
    const t = tasks[i];
    if (t.type === 'loe' || t.type === 'wbs') continue;
    // a completed activity keeps its actual dates, unless an unfinished predecessor (out of sequence)
    // pushes it: then it is zero remaining work after that predecessor and drives its successors (P6)
    const isDone = t.status === 'Complete';
    const actual = () => { ES[i] = t.actStart ?? dd; EF[i] = t.actEnd ?? ES[i]; };
    if (isDone && (o.override || isActualDates || !P.pred[i].length)) { actual(); continue; }
    const c = calOf(i), useExp = o.useExpectEnd && !isDone && t.expEnd != null && t.type !== 'start' && t.type !== 'finish';
    let d = isDone ? 0 : durOf(i);
    let es = isDone ? -Infinity : c.snapStart(t.status === 'NotStart' && o.planStart > dd ? o.planStart : dd), efMin: number | null = null;
    const cands: [boolean, number, number, number][] = [];
    for (const l of P.pred[i]) {
      const lc = lagCal(l.from, i), p = l.from, pt = tasks[p];
      if (off(l) || isDone && pt.status === 'Complete' && !pushed[p]) continue;
      if (useExp && (l.type === 'FF' || l.type === 'SF')) continue;
      const at = (v: number, act: any, startSide?: boolean): number => {
        if (isActualDates) {
          if (pt.status === 'Complete') v = act ?? v;
          else if (pt.status === 'Active' && startSide) v = pt.actStart ?? v;
          const lag0 = isDone && pt.status === 'Complete' ? 0 : l.lag;
          return lag0 ? lc.add(v, lag0, lag0 < 0) : v;
        }
        const rs = pt.status === 'Active' && startSide ? RS[p] : null;
        if (pt.status === 'Complete' && !pushed[p]) v = Math.min(v, dd);
        if (rs != null) v = o.override && !l.lag ? dd : Math.max(rs, dd);
        const lag0 = isDone && pt.status === 'Complete' ? 0 : l.lag;
        const lag = (pushed[p] || rs != null) && lag0 > 0 ? Math.max(lag0 - Math.max(lc.idx(dd) - lc.idx(act ?? dd), 0), 0) : lag0;
        if (lag) v = lc.add(v, lag, lag < 0);
        return rs != null && !(o.override && !l.lag) ? Math.max(v, rs) : v;
      };
      const raw = l.type === 'FS' || l.type === 'FF' ? at(EF[p], pt.actEnd) : at(ES[p], pt.actStart, true);
      cands.push(l.type === 'FS' || l.type === 'SS' ? [true, c.snapStart(raw), p, raw] : [false, c.snapFinish(raw), p, raw]);
    }
    for (const [isStart, m] of cands) {
      if (isStart) es = Math.max(es, m); else efMin = efMin == null ? m : Math.max(efMin, m);
    }
    if (extStart && t.extES != null && t.status === 'NotStart') es = Math.max(es, c.snapStart(t.extES));
    if (t.status === 'Active' && t.resume != null) es = Math.max(es, c.snapStart(t.resume)); // a suspended activity's remaining work restarts at its resume date (P6BP-220)
    for (const k of isDone ? [] : t.cstr || []) {
      if (k.type === 'CS_MSO' && t.status === 'Active') continue; // the actual start replaces a start constraint (P6: 17 / 17 in-progress activities with a later one)
      if (k.type === 'CS_MSOA' || k.type === 'CS_MSO') es = Math.max(es, c.snapStart(k.t));
      else if (k.type === 'CS_MANDSTART') es = c.snapStart(k.t);
      else if (k.type === 'CS_MEOA' || k.type === 'CS_MEO') { const f = c.snapFinish(k.t); efMin = efMin == null ? f : Math.max(efMin, f); }
    }
    if (useExp) { d = Math.max(0, c.idx(c.snapFinish(t.expEnd)) - c.idx(es)); effectiveDur[i] = d; }
    startDriven[i] = 1;
    if (efMin != null) {
      const back = c.startAt(Math.max(c.idx(efMin) - d, 0));
      if (back > es) { es = back; startDriven[i] = 0; }
    }
    for (const k of isDone ? [] : t.cstr || []) if (k.type === 'CS_MANDFIN') es = c.startAt(c.idx(c.snapFinish(k.t)) - d);
    // driving predecessors: the ones whose derived date equals what was taken
    for (const [isStart, m, p] of cands) {
      if (isStart ? m === es : efMin != null && !startDriven[i] && m === efMin) drv[i].push(p);
    }
    if ((t.cstr || []).some((q: any) => q.type === 'CS_ALAP')) candsOf.set(i, cands);
    // P6's longest path follows every relationship with no float left: a finish-side link that meets the early finish drives too, whatever set the start
    const finishDrivers = () => { for (const [isStart, m, p] of cands) if (!isStart && m === EF[i] && !drv[i].includes(p)) drv[i].push(p); };
    if (isDone) {
      doneES[i] = es; // P6's early start of a completed activity: this date, never before the data date
      const ef = t.type === 'finish' || efMin != null && !startDriven[i] ? c.snapFinish(es) : es;
      // pushed when its predecessors give it a date not before its actual finish (P6: one finished at the data date is pushed too, its late dates hold them)
      if (!(ef >= (t.actEnd ?? dd))) actual(); else { ES[i] = es; EF[i] = ef; pushed[i] = 1; }
      continue;
    }
    if (t.status === 'Active') {
      // actual start stays; remaining work runs from the data date (retained logic keeps it behind its predecessors)
      ES[i] = t.actStart ?? dd; RS[i] = es;
      EF[i] = d > 0 ? c.add(es, d, false) : c.snapFinish(es);
      finishDrivers();
      continue;
    }
    ES[i] = es;
    // a finish milestone held only by the data date (or by completed work pushed to it) sits on that working moment (P6)
    const lagLeft = (l: any, to: number) => { const lc = lagCal(l.from, to), pt = tasks[l.from], act = l.type === 'FS' || l.type === 'FF' ? pt.actEnd : pt.actStart; return l.lag - Math.max(lc.idx(dd) - lc.idx(act ?? dd), 0); };
    const atDD = drv[i].every((p: number) => pushed[p] && !P.pred[i].some((l: any) => l.from === p && lagLeft(l, i) > 0)) && efMin == null && !(t.cstr || []).length;
    EF[i] = d > 0 ? c.add(es, d, false) : (t.type === 'finish' && !atDD ? c.snapFinish(es) : es);
    finishDrivers();
    if (t.type === 'finish') {
      // a finish milestone held by its links sits on the latest moment they ask for, kept as is when that is working time or a shift
      // start or end of its calendar, else on the next shift start (P6 stored early finish: 1,626 / 1,626 milestones whose links all leave not-started activities)
      const raws = cands.filter(x => drv[i].includes(x[2]) && c.idx(x[3]) === c.idx(EF[i])).map(x => x[3]);
      if (!atDD && raws.length && !(t.cstr || []).some((q: any) => /^CS_(MSOA|MSO|MEOA|MEO|MANDSTART|MANDFIN)$/.test(q.type))) { const r = Math.max(...raws); EF[i] = c.snapStart(r) === r || c.snapFinish(r) === r ? r : c.snapStart(r); }
      ES[i] = EF[i];
    }
  }

  // ---- project finish for the backward pass
  let finish = -Infinity;
  for (let i = 0; i < n; i++) if (EF[i] != null && tasks[i].status !== 'Complete') finish = Math.max(finish, EF[i]);
  if (finish === -Infinity) for (let i = 0; i < n; i++) if (EF[i] != null) finish = Math.max(finish, EF[i]);
  const lateFrom = o.useProjectEnd && o.projectEnd != null ? o.projectEnd : finish;

  const lagOut = (l: any, lc: WorkCalendar) => {
    if (isActualDates) return l.lag;
    const t = tasks[l.from];
    if (!(pushed[l.from] || t.status === 'Active' && (l.type === 'SS' || l.type === 'SF')) || l.lag <= 0) return l.lag;
    const act = l.type === 'FS' || l.type === 'FF' ? t.actEnd : t.actStart;
    return Math.max(l.lag - Math.max(lc.idx(dd) - lc.idx(act ?? dd), 0), 0);
  };

  // A start milestone's late date is a start moment: the earliest raw limit (successor late start,
  // constraint date, project finish) kept as is when it is working time or a shift start, else moved
  // back to the end of the previous shift (P6: MSO Mon 00:00 on a holiday Monday -> Fri 17:00, while a
  // successor starting Mon 08:00 keeps Mon 08:00). Its predecessors finish by that same moment.
  const startMilestoneLate = (i: number, t: any, c: WorkCalendar) => {
    let m = lateFrom, open = true;
    for (const l of P.succ[i]) {
      if (off(l)) continue;
      const s = l.to;
      if (LS[s] == null) continue;
      open = false;
      const lc = lagCal(i, s);
      const lg = lagOut(l, lc);
      const v = l.type === 'FS' || l.type === 'SS' ? (lg ? lc.add(LSx[s], -lg, true) : LSx[s])
        : l.type === 'FF' ? (lg ? lc.add(LF[s], -lg, false) : LF[s]) : lc.add(LF[s], -lg, true);
      m = Math.min(m, v);
    }
    if (open && o.openCritical) m = Math.min(m, EF[i]);
    if (extFinish && t.extLF != null) m = Math.min(m, t.extLF);
    for (const q of t.status === 'Complete' ? [] : t.cstr || []) {
      if (q.type === 'CS_MEOB' || q.type === 'CS_MEO' || q.type === 'CS_MSOB' || q.type === 'CS_MSO') m = Math.min(m, q.t);
      else if (q.type === 'CS_MANDFIN' || q.type === 'CS_MANDSTART') m = q.t;
    }
    return c.snapBack(m);
  };

  // ---- backward pass
  for (let k = P.order.length - 1; k >= 0; k--) {
    const i = P.order[k], t = tasks[i];
    if (t.type === 'loe' || t.type === 'wbs' || ES[i] == null || (t.status === 'Complete' && !pushed[i])) continue;
    const c = calOf(i), d = t.status === 'Complete' ? 0 : effectiveDur[i];
    if (t.type === 'start') { LS[i] = LF[i] = LSx[i] = startMilestoneLate(i, t, c); continue; }
    // lsRaw: the start-side limit (SS/SF successor, start constraint) when it is what set the late
    // dates; P6 then keeps that moment as the late start (snapped back), not the next shift start.
    let lf = c.snapFinish(lateFrom), lsRaw: number | null = null;
    const fin = (v: number) => { if (v < lf) { lf = v; lsRaw = null; } };
    const sta = (raw: number) => { const v = c.add(c.snapStart(raw), d, false); if (v < lf) { lf = v; lsRaw = raw; } };
    let open = true;
    for (const l of P.succ[i]) {
      if (off(l)) continue;
      const s = l.to;
      if (LS[s] == null) continue;
      open = false;
      const lc = lagCal(i, s);
      const lg = lagOut(l, lc);
      if (l.type === 'FS') fin(c.snapFinish(lg ? lc.add(LSx[s], -lg, true) : LSx[s]));
      else if (l.type === 'FF') fin(c.snapFinish(lg ? lc.add(LF[s], -lg, false) : LF[s]));
      else if (l.type === 'SS') sta(lg ? lc.add(LSx[s], -lg, true) : LSx[s]);
      else sta(lc.add(LF[s], -lg, true));
    }
    if (open && o.openCritical) fin(EF[i]);
    if (extFinish && t.extLF != null) fin(c.snapFinish(t.extLF));
    for (const q of t.status === 'Complete' ? [] : t.cstr || []) {
      if (q.type === 'CS_MEOB' || q.type === 'CS_MEO') fin(c.snapFinish(q.t));
      else if (t.status === 'Active' && /^CS_(MSOB|MSO|MANDSTART)$/.test(q.type)) continue; // the actual start replaces a start constraint
      else if (q.type === 'CS_MSOB' || q.type === 'CS_MSO') { const l0 = lf; sta(q.t); if (d > 0 && lf < l0) lsRaw = null; } // P6 reports LF - duration (a shift start), not the snapped-back constraint date
      else if (q.type === 'CS_MANDFIN') { lf = c.snapFinish(q.t); lsRaw = null; }
      else if (q.type === 'CS_MANDSTART') { lf = c.add(c.snapStart(q.t), d, false); lsRaw = q.t; }
    }
    LF[i] = lf;
    // c.late (network.js): P6 places a not-started activity's late start on the work week without exceptions, back from the late finish by
    // the span its early dates take on that week (a holiday inside the early dates widens it, one inside the late dates is not seen)
    const cl = t.status === 'NotStart' && c.late;
    LS[i] = LSx[i] = d > 0 ? (lsRaw != null ? c.snapBack(lsRaw) : cl ? cl.startAt(Math.max(cl.idx(lf) - (cl.idx(EF[i]) - cl.idx(ES[i])), 0)) : c.startAt(Math.max(c.idx(lf) - d, 0))) : lf;
  }

  // ---- As Late As Possible: early dates slide right within free float (successors' early dates stay put)
  for (let k = P.order.length - 1; k >= 0; k--) {
    const i = P.order[k], t = tasks[i];
    if (t.status === 'Complete' || !(t.cstr || []).some((q: any) => q.type === 'CS_ALAP') || ES[i] == null) continue;
    const c = calOf(i), d = effectiveDur[i];
    let ef: number | null = null;
    const meets: [number, number, any, WorkCalendar, number][] = []; // [successor, the finish this link allows]: the links that hold the slide drive their successor
    for (const l of P.succ[i]) {
      if (off(l)) continue;
      const s = l.to;
      if (tasks[s].status === 'Complete' && !pushed[s] || ES[s] == null) continue;
      // a started successor's early start is where its remaining work starts; the SS lag of a started activity has partly run (lagOut)
      const lc = lagCal(i, s), lag = lagOut(l, lc), st = RS[s] ?? ES[s];
      let v: number;
      if (l.type === 'FS') v = c.snapFinish(lag ? lc.add(st, -lag, true) : st);
      else if (l.type === 'FF') v = c.snapFinish(lag ? lc.add(EF[s], -lag, false) : EF[s]);
      else if (l.type === 'SS') v = c.add(c.snapStart(lag ? lc.add(st, -lag, true) : st), d, false);
      else v = c.add(c.snapStart(lc.add(EF[s], -lag, true)), d, false);
      ef = ef == null ? v : Math.min(ef, v);
      meets.push([s, v, l, lc, lag]);
    }
    if (ef == null && t.status === 'Active') continue; // nothing open after a started activity: it stays
    if (ef == null) ef = c.snapFinish(finish);
    if (ef == null || ef <= EF[i]) continue;
    EF[i] = ef;
    const slidStart = t.status === 'Active' ? null : d > 0 ? c.startAt(Math.max(c.idx(ef) - d, 0)) : (t.type === 'start' ? c.snapStart(ef) : ef);
    // P6's longest path follows relationships with no float left, so a slid activity drives every successor it now meets, measured
    // like the forward pass: the link's date on the successor's own calendar (a gap the successor calendar works through is float)
    const from = t.status === 'Active' ? c.startAt(Math.max(c.idx(ef) - d, 0)) : (slidStart as number);
    for (const [s, v, l, lc, lag] of meets) {
      const raw = l.type === 'FS' || l.type === 'FF' ? (lag ? lc.add(ef, lag, lag < 0) : ef) : (lag ? lc.add(from, lag, lag < 0) : from), cs = calOf(s);
      const reach = cs.idx(raw) === cs.idx(l.type === 'FS' || l.type === 'SS' ? RS[s] ?? ES[s] : EF[s]);
      if (v === ef && reach && !drv[s].includes(i)) drv[s].push(i);
    }
    drv[i] = (candsOf.get(i) || []).filter(([isStart, m]) => (isStart ? slidStart != null && m === slidStart : m === ef)).map(x => x[2]);
    if (t.status === 'Active') { RS[i] = c.startAt(Math.max(c.idx(ef) - d, 0)); continue; } // the actual start stays; only the remaining work slides
    // a zero-duration task sits on a start moment like a start milestone (P6: a slide to a shift start keeps that start, not the previous shift end)
    ES[i] = d > 0 ? c.startAt(Math.max(c.idx(ef) - d, 0)) : (t.type !== 'finish' ? c.snapStart(ef) : ef);
    if (t.type === 'finish') ES[i] = EF[i]; else if (d === 0) EF[i] = ES[i];
  }

  // ---- LOE and WBS summary: span their links / members. A WBS summary never drives; P6's longest path runs through a level of effort
  // into every live predecessor of the LOE (P6's driving_path_flag: all 211 live predecessor links of a flagged LOE start at a flagged activity, 11 of them meet no LOE date)
  // and on along the LOE's links that meet a successor's date. A successor LOE never bounds an LOE's early finish; a predecessor LOE
  // bounds its start once known (repeated until nothing moves)
  for (let pass = 0, changed = true; changed && pass <= n; pass++) {
  changed = false;
  for (let i = 0; i < n; i++) {
    const t = tasks[i];
    if (t.type === 'wbs') {
      const m = (t.members || []).filter((j: number) => ES[j] != null);
      if (m.length) { ES[i] = Math.min(...m.map((j: number) => ES[j])); EF[i] = Math.max(...m.map((j: number) => EF[j])); LS[i] = Math.min(...m.map((j: number) => LS[j])); LF[i] = Math.max(...m.map((j: number) => LF[j])); }
      continue;
    }
    if (t.type !== 'loe') continue;
    let s: number | null = null, f: number | null = null;
    // the start: the earliest predecessor FS / SS date plus its lag (none: the data date); the finish: the latest bound on the finish, a
    // predecessor's FF / SF plus the lag or a successor's FS / FF less the lag (measured on the stored early dates of every reference file:
    // 1,474 of 1,474 not-started LOEs)
    for (const l of net.links) {
      if (l.to === i && ES[l.from] != null && tasks[l.from].type !== 'wbs') {
        const v0 = l.type === 'SS' || l.type === 'SF' ? ES[l.from] : EF[l.from], v = l.lag ? lagCal(l.from, i).add(v0, l.lag, false) : v0;
        if (l.type === 'FS' || l.type === 'SS') s = s == null ? v : Math.min(s, v); else f = f == null ? v : Math.max(f, v);
      }
      if (l.from === i && ES[l.to] != null && tasks[l.to].type !== 'wbs' && tasks[l.to].type !== 'loe' && (l.type === 'FS' || l.type === 'FF')) {
        const v0 = l.type === 'FF' ? EF[l.to] : ES[l.to], v = l.lag ? lagCal(i, l.to).add(v0, -l.lag, true) : v0;
        f = f == null ? v : Math.max(f, v);
      }
    }
    const c = calOf(i), es = t.status !== 'NotStart' && t.actStart != null ? t.actStart : c.snapStart(s ?? dd);
    const ef = t.status === 'Complete' && t.actEnd != null ? t.actEnd : f != null ? c.snapFinish(Math.max(f, es)) : c.add(es, durOf(i), false);
    if (es !== ES[i] || ef !== EF[i]) { ES[i] = LS[i] = es; EF[i] = LF[i] = ef; changed = true; }
  }
  }
  for (const l of net.links) if (tasks[l.to].type === 'loe' && tasks[l.to].status !== 'Complete' && ES[l.to] != null && ES[l.from] != null) drv[l.to].push(l.from);
  for (const l of net.links) {
    const i = l.from, s = l.to;
    if (tasks[i].type !== 'loe' || ES[i] == null || ES[s] == null || tasks[s].type === 'loe' || tasks[s].type === 'wbs' || tasks[s].status === 'Complete') continue;
    const cs = calOf(s), from = l.type === 'SS' || l.type === 'SF' ? ES[i] : EF[i], at = l.type === 'FF' || l.type === 'SF' ? EF[s] : ES[s];
    const v = l.lag ? lagCal(i, s).add(from, l.lag, false) : from;
    if (cs.idx(v) === cs.idx(at) && !drv[s].includes(i)) drv[s].push(i);
  }

  // completed activities report their actual dates
  for (let i = 0; i < n; i++) {
    const t = tasks[i];
    if (t.status !== 'Complete' || t.type === 'wbs' || t.type === 'loe') continue;
    ES[i] = LS[i] = t.actStart ?? dd; EF[i] = LF[i] = t.actEnd ?? ES[i];
  }

  // ---- LOE late dates and float (measured on every reference file on the neighbours' stored late dates: 1,394 of 1,394 not-started LOEs, 83 of
  // 83 late finishes of in-progress ones, total float 1,477 of 1,477). The late finish is the latest bound on the LOE's finish: a predecessor's FF / SF
  // (its late finish / start plus the lag) and a successor's FS / FF (its late start / finish less the lag); none: the predecessors' latest late
  // finish. The late start is the earliest bound on its start (predecessor FS / SS, successor SS / SF), never after the late finish; none: the late
  // finish. Completed neighbours do not count. Total float = late finish less early finish on the LOE's calendar.
  // The mirror image: a predecessor LOE never bounds an LOE's late dates, a successor LOE bounds them once known (two LOEs linked both ways
  // would otherwise settle on whichever is computed first).
  const loes: number[] = [], adj = new Map<number, any[]>(), known = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (tasks[i].type === 'loe' && tasks[i].status !== 'Complete' && ES[i] != null) { loes.push(i); adj.set(i, []); }
  for (const l of net.links) { if (adj.has(l.from)) adj.get(l.from)!.push(l); if (adj.has(l.to)) adj.get(l.to)!.push(l); }
  for (let pass = 0, changed = true; changed && pass < loes.length + 1; pass++) {
    changed = false;
    for (const i of loes) {
      let s: number | null = null, f: number | null = null, pf: number | null = null;
      for (const l of adj.get(i)!) {
        const out = l.from === i, j = out ? l.to : l.from, q = tasks[j];
        if (q.status === 'Complete' || q.type === 'wbs' || (q.type === 'loe' && (!out || !known[j])) || LS[j] == null) continue;
        const startSide = out ? l.type === 'SS' || l.type === 'SF' : l.type === 'FS' || l.type === 'SS';
        const v0 = out ? (l.type === 'FF' || l.type === 'SF' ? LF[j] : LS[j]) : (l.type === 'SS' || l.type === 'SF' ? LS[j] : LF[j]);
        const v = !l.lag ? v0 : out ? lagCal(i, j).add(v0, -l.lag, true) : lagCal(j, i).add(v0, l.lag, false);
        if (startSide) s = s == null ? v : Math.min(s, v); else f = f == null ? v : Math.max(f, v);
        if (!out) pf = pf == null ? LF[j] : Math.max(pf, LF[j]);
      }
      if (f == null) f = pf;
      if (f == null) continue;
      const ls = s == null ? f : Math.min(s, f);
      if (!known[i] || LF[i] !== f || LS[i] !== ls) { LF[i] = f; LS[i] = ls; known[i] = 1; changed = true; }
    }
  }
  for (const i of loes) if (known[i]) TF[i] = calOf(i).idx(LF[i]) - calOf(i).idx(EF[i]);

  // ---- float and critical
  const critical = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const t = tasks[i];
    if (LF[i] == null || t.status === 'Complete' || t.type === 'wbs' || t.type === 'loe') continue;
    const c = calOf(i), cf = t.status === 'NotStart' && c.late || c; // total float on the same week as the late start (c.late above)
    const ff = cf.idx(LF[i]) - cf.idx(EF[i]);
    const sf = cf.idx(LS[i]) - cf.idx(ES[i]);
    TF[i] = t.status === 'Active' || o.floatType === 'FT_FF' || !o.floatType ? ff : o.floatType === 'FT_SF' ? sf : Math.min(ff, sf);
    // Free float (P6): the smallest slack to a successor, counted on this activity's calendar between the date the link
    // asks for (early date of the end the link leaves, plus its lag on the lag calendar) and the date the successor has
    // at the end the link enters, P6's own early date there: under retained logic a completed successor counts at the date its predecessors
    // give it, never before the data date, an in-progress one at its remaining start, and an in-progress activity's start-side links leave
    // from its remaining start. Under progress override P6 leaves out completed successors, in-progress ones entered at their start and the
    // start-side links of an in-progress activity (measured on every reference file: 99.50 -> 99.95 % exact). LOE and WBS successors never
    // count. No successor left: slack to the project finish.
    // Never negative, and NOT clamped to total float (measured on every reference file: 99.2 % exact, against 94.7 % clamped; the
    // clamp lost a free float larger than TF on activities held by a constraint or a late finish). Stored as 0 by P6: an activity
    // with a mandatory start / finish, and one with an expected finish while Use Expected Finish Dates is on.
    let g: number | null = null;
    for (const l of P.succ[i]) {
      const s = l.to, st = tasks[s];
      if (ES[s] == null || st.type === 'loe' || st.type === 'wbs') continue;
      const toStart = l.type === 'FS' || l.type === 'SS', fromFinish = l.type === 'FS' || l.type === 'FF';
      if (o.override && (st.status === 'Complete' || (st.status === 'Active' && toStart) || (t.status === 'Active' && !fromFinish))) continue;
      const base = fromFinish ? EF[i] : t.status === 'Active' ? RS[i] ?? ES[i] : ES[i];
      // the lag as the forward pass counts it: what is left of an in-progress activity's start-side lag (P6's TASKPRED aref is the data date once it has run)
      const lc = lagCal(i, s), lg = lagOut(l, lc), req = lg ? lc.add(base, lg, lg < 0) : base;
      let at = st.status === 'Complete' ? Math.max(doneES[s] ?? dd, dd) : !toStart ? EF[s] : st.status === 'Active' ? RS[s] ?? ES[s] : ES[s];
      // a finish the link asks for in the successor's non-working time is the successor's next shift start (P6 stores that moment: 31 of 31
      // finish-side links of the reference files whose requirement falls off the successor's calendar and sets its finish), so the slack on
      // this activity's calendar runs to it, not to the shift end before
      if (!toStart && req > at && calOf(s).idx(req) === calOf(s).idx(at)) at = calOf(s).snapStart(at);
      const d = c.idx(at) - c.idx(req);
      if (g == null || d < g) g = d;
    }
    for (const x of t.extSucc || []) { // successors in another project of the file (lag on this activity's calendar)
      const base = x.type === 'FS' || x.type === 'FF' ? EF[i] : ES[i];
      const d = c.idx(x.type === 'FS' || x.type === 'SS' ? x.ES : x.EF) - c.idx(x.lag ? c.add(base, x.lag, false) : base);
      if (g == null || d < g) g = d;
    }
    const pinned = (o.useExpectEnd && t.expEnd != null) || (t.cstr || []).some((k: any) => k.type === 'CS_MANDSTART' || k.type === 'CS_MANDFIN');
    FF[i] = pinned ? 0 : Math.max(0, g ?? cf.idx(finish) - cf.idx(EF[i]));
  }
  if (o.criticalType === 'CT_DrivPath') {
    const onPath = longestPath(net, { EF, drv });
    for (let i = 0; i < n; i++) if (onPath[i] && tasks[i].status !== 'Complete') critical[i] = 1;
  } else {
    const lim = o.criticalUnits || 0;
    for (let i = 0; i < n; i++) if (TF[i] != null && TF[i] <= lim) critical[i] = 1;
  }
  const linkDriving: boolean[] = new Array(net.links.length).fill(false), linkFF: (number | null)[] = new Array(net.links.length).fill(null);
  for (let li = 0; li < net.links.length; li++) {
    const l = net.links[li], u = l.from, v = l.to, tu = tasks[u], tv = tasks[v];
    if (!tu || !tv || tu.type === 'loe' || tu.type === 'wbs' || tv.type === 'loe' || tv.type === 'wbs' || ES[u] == null || ES[v] == null) continue;
    const toStart = l.type === 'FS' || l.type === 'SS', fromFinish = l.type === 'FS' || l.type === 'FF';
    if (o.override && (tv.status === 'Complete' || (tv.status === 'Active' && toStart) || (tu.status === 'Active' && !fromFinish))) continue;
    const cu = calOf(u), cv = calOf(v);
    const base = fromFinish ? EF[u] : tu.status === 'Active' && !isActualDates ? RS[u] ?? ES[u] : ES[u];
    const lc = lagCal(u, v), lg = lagOut(l, lc), req = lg ? lc.add(base, lg, lg < 0) : base;
    let at = tv.status === 'Complete' ? Math.max(doneES[v] ?? dd, dd) : !toStart ? EF[v] : tv.status === 'Active' ? RS[v] ?? ES[v] : ES[v];
    if (!toStart && req > at && cv.idx(req) === cv.idx(at)) at = cv.snapStart(at);
    linkFF[li] = cu.idx(at) - cu.idx(req);
    if (drv[v].includes(u)) {
      const snappedReq = toStart ? cv.snapStart(req) : cv.snapFinish(req);
      if (snappedReq === at || cv.idx(req) === cv.idx(at)) linkDriving[li] = true;
    }
  }
  const out: any = { ok: true, ES, EF, LS, LF, TF, FF, RS, critical, startDriven, drv, linkDriving, linkFF, effectiveDur, order: P.order, finish, lateFrom };
  out.floatPaths = o.multiPath ? multipleFloatPaths(net, out, { orderBy: o.floatPathOrder, maxPaths: o.floatPathCount, target: o.floatPathTarget }) : [];
  return out;
}

export function multipleFloatPaths(net: any, res: any, opts: any = {}): any[] {
  const tasks = net.tasks || [], links = net.links || [], n = tasks.length;
  const maxPaths = opts.maxPaths ?? 10, orderBy = opts.orderBy || 'TotalFloat', target = opts.target ?? null;
  if (!n || maxPaths <= 0) return [];
  const isLive = (i: number) => tasks[i].status !== 'Complete' && tasks[i].type !== 'loe' && tasks[i].type !== 'wbs';
  const preds: [number, number][][] = Array.from({ length: n }, () => []);
  links.forEach((l: any, li: number) => { if (l.from < n && l.to < n) preds[l.to].push([l.from, li]); });
  const targets: number[] = [];
  if (target != null) { if (target >= 0 && target < n && res.EF[target] != null) targets.push(target); }
  else if (res.finish != null) for (let i = 0; i < n; i++) if (isLive(i) && res.EF[i] === res.finish) targets.push(i);
  if (!targets.length) return [];
  const reachable = new Uint8Array(n), stack = targets.slice();
  while (stack.length) {
    const u = stack.pop()!; if (reachable[u]) continue; reachable[u] = 1;
    for (const [p] of preds[u]) if (!reachable[p] && tasks[p].type !== 'wbs') stack.push(p);
  }
  const metric = (i: number, li: number | null): number => orderBy === 'FreeFloat'
    ? ((li != null && res.linkFF && res.linkFF[li] != null) ? res.linkFF[li] : res.FF[i] ?? 1e15)
    : (res.TF[i] ?? 1e15);
  const assigned = new Uint8Array(n), paths: any[] = [];
  const trace = (seed: number) => {
    const chain: number[] = []; let cur = seed, pf = metric(cur, null);
    for (let g = 0; g <= n && !assigned[cur]; g++) {
      assigned[cur] = 1; chain.push(cur);
      const curF = orderBy === 'FreeFloat' ? res.FF[cur] : res.TF[cur];
      if (curF != null && curF < pf) pf = curF;
      let best: [boolean, number, number] | null = null;
      for (const [p, li] of preds[cur]) {
        if (!reachable[p] || assigned[p] || !isLive(p)) continue;
        const isD = (res.drv[cur] || []).includes(p), sc = metric(p, li);
        if (!best || (!best[0] && isD) || (best[0] === isD && (sc < best[1] || (sc === best[1] && p < best[2])))) best = [isD, sc, p];
      }
      if (!best) break;
      cur = best[2];
    }
    return chain.length ? { float_units: pf, tasks: chain.reverse() } : null;
  };
  targets.sort((a, b) => metric(a, null) - metric(b, null) || a - b);
  for (const t of targets) {
    if (paths.length >= maxPaths) break;
    if (!assigned[t]) { const r = trace(t); if (r) paths.push({ path_no: paths.length + 1, ...r }); }
  }
  while (paths.length < maxPaths) {
    let best: [number, number] | null = null;
    for (let u = 0; u < n; u++) if (assigned[u]) for (const [p, li] of preds[u]) {
      if (!reachable[p] || assigned[p] || !isLive(p)) continue;
      const sc = metric(p, li);
      if (!best || sc < best[0] || (sc === best[0] && p < best[1])) best = [sc, p];
    }
    if (!best) break;
    const r = trace(best[1]);
    if (!r) break;
    paths.push({ path_no: paths.length + 1, float_units: orderBy === 'FreeFloat' ? best[0] : r.float_units, tasks: r.tasks });
  }
  return paths;
}

export function spreadAssignment(cal: WorkCalendar, start: number, finish: number, totalUnits: number, curvePoints?: any): Array<{ from: number; to: number; units: number }> {
  if (!(totalUnits > 0) || finish <= start) return [];
  const u0 = cal.idx(start), u1 = cal.idx(finish), span = u1 - u0;
  if (span <= 0) return [{ from: start, to: finish, units: totalUnits }];
  const pts = Array.isArray(curvePoints) && curvePoints.length === 21 ? curvePoints : null;
  const weights: number[] = new Array(20);
  let wsum = 0;
  for (let k = 0; k < 20; k++) { const w = pts ? Math.max(0, Number(pts[k + 1]) || 0) : 5; weights[k] = w; wsum += w; }
  if (wsum <= 0) { weights.fill(5); wsum = 100; }
  const out: Array<{ from: number; to: number; units: number }> = [];
  let prevU = u0, alloc = 0;
  for (let k = 0; k < 20; k++) {
    const nextU = k === 19 ? u1 : u0 + Math.floor((span * (k + 1)) / 20);
    const bFrom = k === 0 ? start : cal.startAt(prevU);
    const bTo = k === 19 ? finish : cal.finishAt(nextU);
    const units = k === 19 ? Math.max(0, totalUnits - alloc) : totalUnits * (weights[k] / wsum);
    alloc += units;
    if (bTo > bFrom && units > 0) out.push({ from: bFrom, to: bTo, units });
    prevU = nextU;
  }
  return out;
}

function firstConflictEnd(bookings: any[], from: number, to: number, rate: number, limit: number): number | null {
  if (to <= from || rate <= 0 || rate > limit + 1e-9) return null;
  const ev: [number, number][] = [];
  for (const b of bookings) {
    const a = Math.max(b.from, from), z = Math.min(b.to, to);
    if (z > a) { ev.push([a, b.rate]); ev.push([z, -b.rate]); }
  }
  if (!ev.length) return null;
  ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let cur = 0;
  for (let i = 0; i < ev.length;) {
    const t = ev[i][0];
    while (i < ev.length && ev[i][0] === t) { cur += ev[i][1]; i++; }
    if (cur + rate > limit + 1e-9) {
      let nextT: number | null = null;
      for (const b of bookings) if (b.from <= t && b.to > t) nextT = nextT == null ? b.to : Math.min(nextT, b.to);
      return nextT ?? to;
    }
  }
  return null;
}

export function levelP6Resources(net: any, resources: any[] = [], curves: any[] = [], assignments: any[] = [], levelOptions: any = {}): any {
  const tasks: any[] = (net.tasks || []).map((t: any) => ({ ...t })), links = net.links || [], n = tasks.length, dd = net.dataDate || 0;
  for (const a of assignments) {
    if (a.task < n && a.resource < resources.length && tasks[a.task].type === 'rsrc' && tasks[a.task].rsrcCal == null) {
      tasks[a.task].rsrcCal = resources[a.resource].cal;
    }
  }
  const cpm = solveTimeCpm({ ...net, tasks });
  if (!cpm.ok) return { ok: false, error: cpm.error, cpm, leveledES: [], leveledEF: [], leveledFinish: null, log: [], overloads: [], spreads: [] };
  const calOf = (i: number): WorkCalendar => net.cals[(tasks[i].type === 'rsrc' && tasks[i].rsrcCal != null) ? tasks[i].rsrcCal : tasks[i].cal];
  const taskAsgns: number[][] = Array.from({ length: n }, () => []);
  assignments.forEach((a: any, ai: number) => { if (a.task < n && a.resource < resources.length) taskAsgns[a.task].push(ai); });
  const toLevel = levelOptions.resourcesToLevel && levelOptions.resourcesToLevel.length ? new Set(levelOptions.resourcesToLevel) : null;
  const maxPct = Math.max(0, Number(levelOptions.maxOverAllocPct) || 0);
  const limitOf = (ri: number) => Math.max(0, Number(resources[ri]?.maxUnitsPerHour ?? 1)) * (1 + maxPct / 100);
  const crit: [string, string][] = levelOptions.sortCriteria && levelOptions.sortCriteria.length ? levelOptions.sortCriteria : [['TotalFloat', 'Asc'], ['EarlyStart', 'Asc'], ['Priority', 'Asc'], ['ActivityId', 'Asc']];
  const cmp = (a: number, b: number): number => {
    for (const [f, dir] of crit) {
      const va = f === 'TotalFloat' ? (cpm.TF[a] ?? 1e15) : f === 'EarlyStart' ? (cpm.ES[a] ?? 1e15) : f === 'LateStart' ? (cpm.LS[a] ?? 1e15) : f === 'Priority' ? (tasks[a].priority ?? 3) : f === 'FreeFloat' ? (cpm.FF[a] ?? 1e15) : f === 'OriginalDuration' ? (tasks[a].dur ?? 0) : String(tasks[a].code ?? a);
      const vb = f === 'TotalFloat' ? (cpm.TF[b] ?? 1e15) : f === 'EarlyStart' ? (cpm.ES[b] ?? 1e15) : f === 'LateStart' ? (cpm.LS[b] ?? 1e15) : f === 'Priority' ? (tasks[b].priority ?? 3) : f === 'FreeFloat' ? (cpm.FF[b] ?? 1e15) : f === 'OriginalDuration' ? (tasks[b].dur ?? 0) : String(tasks[b].code ?? b);
      const d = typeof va === 'string' ? va.localeCompare(String(vb)) : (va as number) - (vb as number);
      if (d !== 0) return dir === 'Desc' ? -d : d;
    }
    return a - b;
  };
  const isLoe = (i: number) => tasks[i].type === 'loe' || tasks[i].type === 'wbs';
  const indeg = new Int32Array(n), preds: any[][] = Array.from({ length: n }, () => []), succs: number[][] = Array.from({ length: n }, () => []);
  for (const l of links) if (l.from < n && l.to < n && !isLoe(l.from) && !isLoe(l.to)) { preds[l.to].push(l); succs[l.from].push(l.to); indeg[l.to]++; }
  const leveledES: any[] = cpm.ES.slice(), leveledEF: any[] = cpm.EF.slice(), bookings: any[][] = resources.map(() => []), log: any[] = [], done = new Uint8Array(n);
  const ready: number[] = [];
  for (let i = 0; i < n; i++) if (!isLoe(i) && !indeg[i]) ready.push(i);
  while (ready.length) {
    ready.sort(cmp);
    const i = ready.shift()!;
    if (done[i]) continue;
    done[i] = 1;
    const t = tasks[i], c = calOf(i), d = t.status === 'Complete' ? 0 : cpm.effectiveDur[i];
    if (t.status !== 'Complete') {
      const baseES = t.status === 'Active' ? (cpm.RS[i] ?? cpm.ES[i] ?? dd) : (cpm.ES[i] ?? dd);
      let minS = baseES;
      for (const l of preds[i]) {
        const anchor = l.type === 'SS' || l.type === 'SF' ? (leveledES[l.from] ?? dd) : (leveledEF[l.from] ?? dd);
        const shifted = l.lag ? calOf(l.from).add(anchor, l.lag, l.lag < 0) : anchor;
        const cand = l.type === 'FS' || l.type === 'SS' ? c.snapStart(shifted) : c.startAt(Math.max(0, c.idx(c.snapFinish(shifted)) - d));
        if (cand > minS) minS = cand;
      }
      const ceil = levelOptions.withinTotalFloat ? cpm.LS[i] : null;
      let curS = minS, curF = d > 0 ? c.add(curS, d, false) : c.snapFinish(curS), capped = false;
      const blockers: number[] = [];
      if (taskAsgns[i].length && d > 0) {
        for (let it = 0; it < 2048; it++) {
          let jump: number | null = null;
          for (const ai of taskAsgns[i]) {
            const asgn = assignments[ai], ri = asgn.resource;
            if (toLevel && !toLevel.has(ri)) continue;
            const rCal = net.cals[resources[ri].cal] || c;
            const aS = asgn.lag ? rCal.add(curS, asgn.lag, true) : curS;
            const nextT = firstConflictEnd(bookings[ri], aS, Math.max(curF, aS), asgn.unitsPerHour ?? 1, limitOf(ri));
            if (nextT != null) {
              if (!blockers.includes(ri)) blockers.push(ri);
              const s0 = asgn.lag ? c.snapStart(rCal.add(nextT, -asgn.lag, true)) : c.snapStart(nextT);
              const ns = Math.max(s0, curS + (net.unit || 60000));
              jump = jump == null ? ns : Math.max(jump, ns);
            }
          }
          if (jump == null) break;
          if (ceil != null && jump > ceil) { capped = true; break; }
          curS = jump; curF = c.add(curS, d, false);
        }
      }
      leveledES[i] = t.status === 'Active' ? cpm.ES[i] : curS;
      leveledEF[i] = curF;
      for (const ai of taskAsgns[i]) {
        const asgn = assignments[ai], ri = asgn.resource, rCal = net.cals[resources[ri].cal] || c;
        const aS = asgn.lag ? rCal.add(curS, asgn.lag, true) : curS;
        bookings[ri].push({ from: aS, to: Math.max(curF, aS), rate: asgn.unitsPerHour ?? 1 });
      }
      const delay = Math.max(0, c.idx(curS) - c.idx(baseES));
      if (delay > 0 || capped) {
        log.push({ task: i, code: String(t.code ?? i), earlyStart: baseES, leveledStart: curS, earlyFinish: cpm.EF[i] ?? curF, leveledFinish: curF, delayUnits: delay, reason: capped ? 'overloaded: within-total-float limit reached' : blockers.length ? 'delayed by resource limit' : 'delayed by leveled predecessor', blockingResources: blockers });
      }
    }
    for (const s of succs[i]) if (--indeg[s] === 0) ready.push(s);
  }
  let leveledFinish: number | null = null;
  for (let i = 0; i < n; i++) if (leveledEF[i] != null && tasks[i].status !== 'Complete') leveledFinish = leveledFinish == null ? leveledEF[i] : Math.max(leveledFinish, leveledEF[i]);
  const overloads: any[] = [];
  bookings.forEach((bks, ri) => {
    const lim = limitOf(ri), ev: [number, number][] = [];
    for (const b of bks) if (b.to > b.from && b.rate > 0) { ev.push([b.from, b.rate]); ev.push([b.to, -b.rate]); }
    ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    let cur = 0;
    for (let k = 0; k < ev.length;) {
      const t = ev[k][0];
      while (k < ev.length && ev[k][0] === t) { cur += ev[k][1]; k++; }
      if (k < ev.length && ev[k][0] > t && cur > lim + 1e-9) overloads.push({ resource: ri, from: t, to: ev[k][0], required: cur, limit: lim });
    }
  });
  const spreads = assignments.map((asgn: any) => {
    if (asgn.task >= n || asgn.resource >= resources.length) return [];
    const rCal = net.cals[resources[asgn.resource].cal] || calOf(asgn.task);
    const s = leveledES[asgn.task] ?? dd, f = leveledEF[asgn.task] ?? s;
    const pts = asgn.curve != null && curves[asgn.curve] ? curves[asgn.curve].points : null;
    return spreadAssignment(rCal, s, f, asgn.remainingUnits > 0 ? asgn.remainingUnits : (asgn.budgetedUnits || 0), pts);
  });
  return { ok: true, cpm, leveledES, leveledEF, leveledFinish, log, overloads, spreads };
}

/** P6's longest path (TASK driving_path_flag): every live activity that finishes last, traced back along the driving links (res.drv), levels of effort
 *  included. -> Uint8Array, 1 on the path. Measured against the flag P6 stored in every reference file: scripts/test-p6-golden.mjs (DRV). */
export function longestPath(net: any, res: any): Uint8Array {
  const live = (t: any) => t.status !== 'Complete' && t.type !== 'loe' && t.type !== 'wbs';
  let last = -Infinity; net.tasks.forEach((t: any, i: number) => { if (live(t) && res.EF[i] > last) last = res.EF[i]; });
  const on = new Uint8Array(net.tasks.length), stack: number[] = [];
  net.tasks.forEach((t: any, i: number) => { if (live(t) && res.EF[i] === last) stack.push(i); });
  // the trace runs on through completed activities that drive (P6 flags 2,105 completed activities on its longest path)
  while (stack.length) { const i = stack.pop()!; if (on[i]) continue; on[i] = 1; for (const p of res.drv[i] || []) if (net.tasks[p].type !== 'wbs') stack.push(p); }
  return on;
}

// ---------------------------------------------------------------------------------------------------------------------------
// SDPM Layout semantics (net.options.profile === 'spider'). Every moment is an absolute instant; an activity is measured in
// working time W of its own EFFECTIVE calendar (its calendar AND its resources' calendars, built by networkFromSpider):
//   idx(t) = working units before t;  startAt(w) = latest instant with W = w (rolls to the NEXT shift start);
//   finishAt(w) = earliest instant with W = w (stays at the END of a shift).
// forward   w_ES = max( W(data date), W(StartDir), W(lag-shifted anchor) [- d for FF / SF] )   ES = startAt(w_ES)   EF = finishAt(w_ES + d)
//           anchor = EF of the predecessor (FS, FF) or ES (SS, SF); the lag is counted in the LINK calendar (l.cal), finish semantics.
// backward  w_LF = min( W(project finish), W(FinDir), W(shifted successor anchor) [+ d for SS / SF] )
//           The project finish is always a ceiling, including when every successor link is SS or SF. Those links
//           limit the late start (then the duration is added), so without the ceiling the late finish and the total
//           float run past the project end. FS and FF already land at or before a successor late date.
//           anchor = LS of the successor (FS, SS) or LF (FF, SF); LF = finishAt(w_LF), LS = startAt(w_LF - d)
// float     TF = w_LS - w_ES (signed, effective-calendar units; negative when a FinDir ceiling cannot be met), critical = TF <= tolerance (0.01 h),
//           FF = min over links of W(actual) - W(required) with the SUCCESSOR early finish for FF and SF links, no successor: finish - EF.
//           The whole float set (finish / free per link type / flex / super reserves, hours and days, calendar days) and the project duration
//           are returned as res.floats / res.project by analysis/parity/spiderFloats.js; its header holds every definition.
// milestone zero duration: ES = EF = the constraining instant; only an instant strictly inside non-working time rolls
//           (forward on the forward pass, backward on the backward pass)
// progress  Complete (actEnd set): ES/EF are the actuals; dur is not applied, so an FS/FF successor anchors on the actual finish.
//           Active (actStart set): dur is the work REMAINING (DurPlan); it starts at the data date, or later when a FF / SF link says so
//           (FS / SS logic is ignored); ES / EF are the remaining work's (Spider AsapStart), the actual start stays what a SS / SF
//           successor anchors on (except link.fromRem, a volume SS lag: it runs from the remaining start). Project dates leave Complete work out.
// hammock   never drives: ES = earliest start-side predecessor date (FS, SS), EF = latest finish-side one (FF, SF); late dates from the
//           predecessors' late dates the same way; TF = W(LS) - W(ES) in its effective calendar; its free float (= super = flex) is the distance to
//           the project finish in the PLAIN calendar of the activity (task.plainCal; 91 h, not 80 h, in all the exports that hold a hammock).
//           [open] several predecessors on one side take min / max: no export has a hammock with two predecessors on the same side.
// Reference: the Spider CPM engine of the owner's Scheduling Agents project (cpm_spider.py run_cpm_engine); HANDOFF.md, 'Spider minute CPM'.
// Backward scheduling and ALAP placement (SCH-002, opt-in; net.options.direction 'backward' + targetFinish, or net.options.asap 'alap'; both absent = solveSpiderCpm
// untouched). The network (ES / EF / LS / LF / floats) is solved against the target finish (backward only, else the forward finish); res.placed = { ES, EF } is the schedule under the option.
// Backward (Spider DIRFORW N, probes MODE02_cpm_bwd and RSC33_rsc_backward cpm_bwd, exact against the exports): the backward pass from the target gives the late dates, the project starts at the
// earliest late start of the not-started work and the forward pass runs from there (AsapStart = Start; a parallel activity starts with the project, its float is late - early), so ES / floats /
// placed all follow; Complete / in-progress work is not moved. In a backward run with a target f_CritType is blank for a critical activity (no P) and the signed float
// fields f_ReservNegFin / Start are blank unless negative (row.backward; spiderExportFields): ASSUMED from the two probes, forward exports carry both. ALAP (asap 'alap'): the forward
// pass re-run with every late start as a start floor, so logic and the data date still win.
function solveSpiderPlaced(net: any, over: any, P: any): any {
  const o = net.options, back = o.direction === 'backward', target = back && o.targetFinish != null;
  // An activity flagged ALAP (Alap column) is planned at its late dates in the CPM itself (probe CPM21_ALAP: ES = LS, TF 0, flexStart = the distance to the ASAP start):
  // solve the ASAP network once, then re-run with the flagged activities' late starts as start floors. over.es0 keeps the ASAP starts for the flex start.
  const slide = (i: number) => isSlide(net.tasks[i]);
  if (net.tasks.some((_: any, i: number) => slide(i))) {
    const r0 = solveSpiderCpm(net, { ...over, floats: false, ...(back && o.targetFinish != null ? { finishAt: o.targetFinish } : {}) }, P);
    over = { ...over, es0: r0.ES, floor: r0.LS.map((v: any, i: number) => (slide(i) ? v : over.floor ? over.floor[i] : null)) };
  }
  if (!back && o.asap !== 'alap') return solveSpiderCpm(net, over, P);
  let res = solveSpiderCpm(net, target ? { ...over, finishAt: o.targetFinish } : over, P);
  if (back) {
    const s0 = Math.min(...net.tasks.map((t: any, i: number) => (t.type === 'hammock' || t.status === 'Complete' || t.status === 'Active' || res.LS[i] == null ? Infinity : res.LS[i])));
    if (s0 < Infinity && s0 > net.dataDate) res = solveSpiderCpm(net, { ...over, finishAt: res.finish, floor: net.tasks.map(() => s0) }, P);
    if (target && res.floats) for (const r of res.floats) if (r) { r.backward = true; if (r.critType === 'P') r.critType = null; }
  }
  if (o.asap !== 'alap') return { ...res, placed: { ES: res.ES, EF: res.EF } };
  const placed = solveSpiderCpm(net, { ...over, floats: false, finishAt: res.finish, floor: res.LS }, P);
  return { ...res, placed: { ES: placed.ES, EF: placed.EF } };
}

// SCH-014 / W-23: the Spider minute CPM continued from an earlier solve. `prev` = a solveTimeCpm / solveTimeCpmFrom result (profile 'spider', plain call) for an EARLIER version of `net`;
// `net` shares its options, calendars, data date and unit with that version and differs by tasks and links replaced by NEW objects (an edit of a duration, a status, a calendar, a
// constraint; a link added, removed or re-lagged): unchanged tasks and links are the same objects. The dates are recomputed on the dirty set by the very node rules the full solve runs
// (fwdNode / bwdNode below), the float set on the rows the change reaches (spiderFloats.js); the result equals solveTimeCpm(net) field for field (scripts/test-cpm-incr-prop.mjs).
// What the dirty-set pass does not model is solved in full, silently: another option / calendar book / data date / unit, tasks added or removed, a task that changes type, an ALAP-flagged
// or backward / ALAP-placed schedule, a bulk edit, solver overrides, a `prev` that was not made here. It never answers differently from solveTimeCpm(net).
const SPIDER_STATE = new WeakMap<object, any>(); // result -> { net, P, wES, wLS, finish0, fst }: what solveTimeCpmFrom needs from the solve it continues
const isSlide = (t: any) => { const a = t.spider && t.spider.alap; return typeof a === 'string' && a.toUpperCase() === 'ALAP' && t.status !== 'Complete' && t.status !== 'Active'; };
function spiderIncPrepare(prev: any, net: any): any {
  const st = prev && SPIDER_STATE.get(prev);
  const o = net.options;
  if (!st || !o || o.profile !== 'spider' || o.direction === 'backward' || o.asap === 'alap' || !prev.floats) return null;
  const n0 = st.net, T0 = n0.tasks, T1 = net.tasks, n = T1.length;
  if (n0.options !== o || n0.cals !== net.cals || n0.calMeta !== net.calMeta || n0.dataDate !== net.dataDate || n0.unit !== net.unit || T0.length !== n) return null;
  const changed: number[] = [];
  for (let i = 0; i < n; i++) if (T1[i] !== T0[i]) {
    const a = T0[i], b = T1[i];
    if (a.code !== b.code || a.type !== b.type || isSlide(b)) return null;
    if (st.P.filtered && (a.status === 'Complete') !== (b.status === 'Complete')) return null; // the links the earlier order left out (completed to completed, to break a loop) may now count
    changed.push(i);
  }
  const added: any[] = [], removed: any[] = [];
  if (net.links !== n0.links) {
    const old = new Set(n0.links), cur = new Set(net.links);
    for (const l of net.links) if (!old.has(l)) added.push(l);
    for (const l of n0.links) if (!cur.has(l)) removed.push(l);
  }
  if ((changed.length + added.length + removed.length > 8) && (changed.length + added.length + removed.length) * 4 > n) return null; // a bulk edit: the full solve is as fast
  let P = st.P;
  if (added.length || removed.length) { net._prep = undefined; P = prepared(net); if (!P.order || P.filtered || st.P.filtered) return null; } else net._prep = P;
  const ends = new Set<number>(); // the tasks whose own link lists changed, on either end
  for (const l of added) { ends.add(l.from); ends.add(l.to); }
  for (const l of removed) { ends.add(l.from); ends.add(l.to); }
  return { res: prev, st, P, changed, added, removed, ends: [...ends] };
}
export function solveTimeCpmFrom(prev: any, net: any, over: any = {}): any {
  const inc = Object.keys(over).length === 0 ? spiderIncPrepare(prev, net) : null;
  if (!inc) return solveTimeCpm(net, over);
  const res = solveSpiderCpm(net, over, inc.P, inc);
  if (net.options.withoutFloat && res.floats) for (const f of res.floats) if (f) f.withoutFloat = true;
  return res;
}

function solveSpiderCpm(net: any, over: any, P: any, inc: any = null): any {
  const { tasks, cals } = net, o = net.options, n = tasks.length, dd = net.dataDate;
  const durOf = (i: number) => Math.max(0, over.dur && i in over.dur ? over.dur[i] : tasks[i].dur);
  const calOf = (i: number): WorkCalendar => cals[(tasks[i].type === 'rsrc' && tasks[i].rsrcCal != null) ? tasks[i].rsrcCal : tasks[i].cal];
  const lagCal = (l: any): WorkCalendar => (l.cal && cals[l.cal]) || cals[o.projCal] || calOf(l.from);
  const shift = (v: number, lag: number, c: WorkCalendar) => (lag ? c.add(v, lag, false) : v);
  const isHam = (i: number) => tasks[i].type === 'hammock';
  const dir = (i: number, type: string): number | null => { for (const k of tasks[i].cstr || []) if (k.type === type && k.t != null) return k.t; return null; };
  const settle = (c: WorkCalendar, v: number, fwd: boolean) => { const w = c.idx(v), lo = c.finishAt(w), hi = c.startAt(w); return v <= lo || v >= hi ? v : fwd ? hi : lo; };
  // an incremental solve starts from copies of the earlier result: that result stays as it was
  const cp = (a: any): any[] => (inc ? a.slice() : new Array(n).fill(null));
  const ES = cp(inc && inc.res.ES), EF = cp(inc && inc.res.EF), LS = cp(inc && inc.res.LS), LF = cp(inc && inc.res.LF);
  const wES = cp(inc && inc.st.wES), wLS = cp(inc && inc.st.wLS), TF = cp(inc && inc.res.TF), FF = cp(inc && inc.res.FF);
  // the start a SS / SF successor anchors on: the actual start of a started activity (its ES is where the remaining work starts)
  // (a volume SS lag from a started activity counts from where its remaining work starts: link.fromRem, networkFromSpider)
  const sAt = (l: any) => (tasks[l.from].status === 'Active' && tasks[l.from].actStart != null && !l.fromRem ? tasks[l.from].actStart : ES[l.from]);

  // ---- forward pass. fwdNode(i) is the one node rule: the full pass runs it down the order, the incremental pass on the dirty nodes only
  // net.options.scopeFrom (F19 scope "following a date", SCH-002, opt-in): not-started work starts no earlier than that instant; started and complete work is not moved
  const from = o.scopeFrom != null && o.scopeFrom > dd ? o.scopeFrom : dd;
  const fwdNode = (i: number) => {
    if (isHam(i)) return;
    const t = tasks[i], c = calOf(i), d = durOf(i), sDir = dir(i, 'CS_MSOA');
    if (t.status === 'Complete' && t.actEnd != null) {
      ES[i] = t.actStart ?? t.actEnd; EF[i] = t.actEnd; wES[i] = c.idx(ES[i]);
      return;
    }
    if (t.status === 'Active' && t.actStart != null) {
      // Spider: the remaining work starts at the data date and only the finish side of the logic (FF, SF) can hold it back
      // net.options.restoreBroken 'inProgress' (LNK-005, opt-in): FS / SS hold the remaining work back too, a broken link is restored
      let w = c.idx(dd);
      for (const l of P.pred[i]) {
        const fsSs = l.type === 'FS' || l.type === 'SS';
        if (fsSs && o.restoreBroken !== 'inProgress') continue;
        const x = c.idx(shift(l.type === 'FF' || l.type === 'FS' ? EF[l.from] : sAt(l), l.lag, lagCal(l)));
        w = Math.max(w, fsSs ? x : x - d);
      }
      if (t.continuous && d > 0) w = fitContinuous(c, w, d);
      wES[i] = w; ES[i] = c.startAt(w);
      EF[i] = d > 0 ? c.finishAt(w + d) : c.startAt(w);
      return;
    }
    if (d <= 0) {
      let v = from; if (sDir != null) v = Math.max(v, sDir);
      for (const l of P.pred[i]) v = Math.max(v, shift(l.type === 'FS' || l.type === 'FF' ? EF[l.from] : sAt(l), l.lag, lagCal(l)));
      if (over.floor && over.floor[i] != null) v = Math.max(v, over.floor[i]);
      ES[i] = EF[i] = settle(c, v, true); wES[i] = c.idx(ES[i]);
      return;
    }
    let w = c.idx(from); if (sDir != null) w = Math.max(w, c.idx(sDir));
    for (const l of P.pred[i]) {
      const x = c.idx(shift(l.type === 'FS' || l.type === 'FF' ? EF[l.from] : sAt(l), l.lag, lagCal(l)));
      w = Math.max(w, l.type === 'FF' || l.type === 'SF' ? x - d : x);
    }
    if (over.floor && over.floor[i] != null) w = Math.max(w, c.idx(over.floor[i])); // ALAP placement (solveSpiderPlaced)
    if (tasks[i].continuous) w = fitContinuous(c, w, d); // F69: no calendar break inside a continuous activity
    wES[i] = w; ES[i] = c.startAt(w); EF[i] = c.finishAt(w + d);
  };
  let pos: Int32Array | null = null;
  if (inc) { pos = P._pos; if (!pos) { pos = P._pos = new Int32Array(n); P.order.forEach((t: number, k: number) => { pos![t] = k; }); } }
  if (!inc) for (const i of P.order) fwdNode(i);
  else {
    const p = pos!;
    const heap = posHeap(1), queued = new Uint8Array(n), mark = (i: number) => { if (!queued[i]) { queued[i] = 1; heap.push(p[i]); } };
    for (const i of inc.changed) { mark(i); for (const l of P.succ[i]) mark(l.to); } // a successor reads the changed task's status and calendar too
    for (const i of inc.ends) mark(i);
    while (heap.size) {
      const i = P.order[heap.pop()], a = ES[i], b = EF[i], w = wES[i];
      fwdNode(i);
      if (ES[i] !== a || EF[i] !== b || wES[i] !== w) { for (const l of P.succ[i]) mark(l.to); }
    }
  }
  let finish = -Infinity;
  for (let i = 0; i < n; i++) if (EF[i] != null && !isHam(i)) finish = Math.max(finish, EF[i]);
  if (finish === -Infinity) finish = dd;
  if (over.finishAt != null) finish = over.finishAt; // backward scheduling: the target finish is the ceiling of the backward pass

  // ---- backward pass (bwdNode(i): the one node rule, as above)
  const bwdNode = (i: number) => {
    if (isHam(i)) return;
    const c = calOf(i), d = durOf(i), succ = P.succ[i], fDir = dir(i, 'CS_MEOB');
    const anchorOf = (l: any) => (l.type === 'FS' || l.type === 'SS' ? LS[l.to] : LF[l.to]);
    if (d <= 0) {
      const ts = [finish]; if (fDir != null) ts.push(fDir);
      for (const l of succ) ts.push(shift(anchorOf(l), -l.lag, lagCal(l)));
      LS[i] = LF[i] = settle(c, Math.min(...ts), false); wLS[i] = c.idx(LS[i]);
      return;
    }
    const cands = [c.idx(finish)]; if (fDir != null) cands.push(c.idx(fDir));
    // the lag runs back in the LINK calendar to the LATEST instant that still meets the successor (a lag calendar flat over the activity's working time, CPM40: the
    // 6-day activity may run on to Saturday although the 5-day lag calendar has stood still since Friday): startAt, not the finishAt of shift()
    for (const l of succ) { const w = c.idx(l.lag ? lagCal(l).add(anchorOf(l), -l.lag, true) : anchorOf(l)); cands.push(l.type === 'SS' || l.type === 'SF' ? w + d : w); }
    let wLF = Math.min(...cands);
    if (tasks[i].continuous) wLF = fitContinuousBack(c, wLF, d);
    wLS[i] = wLF - d; LF[i] = c.finishAt(wLF); LS[i] = c.startAt(wLS[i]);
  };
  if (!inc || finish !== inc.st.finish0) { // (every node's latest finish is capped by the project finish: when it moved, walk them all)
    for (let k = P.order.length - 1; k >= 0; k--) bwdNode(P.order[k]);
  } else {
    const p = pos!;
    const heap = posHeap(-1), queued = new Uint8Array(n), mark = (i: number) => { if (!queued[i]) { queued[i] = 1; heap.push(p[i]); } };
    for (const i of inc.changed) mark(i);
    for (const i of inc.ends) mark(i);
    while (heap.size) {
      const i = P.order[heap.pop()], a = LS[i], b = LF[i], w = wLS[i];
      bwdNode(i);
      if (LS[i] !== a || LF[i] !== b || wLS[i] !== w) { for (const l of P.pred[i]) mark(l.from); }
    }
  }

  // ---- hammocks: dates from the predecessors, never drive
  for (let i = 0; i < n; i++) {
    if (!isHam(i)) continue;
    const c = calOf(i);
    let s: number | null = null, f: number | null = null, ls: number | null = null, lf: number | null = null;
    for (const l of net.links) {
      if (l.to !== i || ES[l.from] == null || isHam(l.from)) continue;
      const p = l.from, lc = lagCal(l), early = l.type === 'FS' || l.type === 'FF' ? EF[p] : ES[p], late = l.type === 'FS' || l.type === 'FF' ? LF[p] : LS[p];
      const ve = shift(early, l.lag, lc), vl = shift(late, l.lag, lc);
      if (l.type === 'FS' || l.type === 'SS') { s = s == null ? ve : Math.min(s, ve); ls = ls == null ? vl : Math.min(ls, vl); }
      else { f = f == null ? ve : Math.max(f, ve); lf = lf == null ? vl : Math.max(lf, vl); }
    }
    ES[i] = c.snapStart(s ?? dd);
    EF[i] = f != null ? c.snapFinish(Math.max(f, ES[i])) : durOf(i) > 0 ? c.add(ES[i], durOf(i), false) : ES[i];
    if (EF[i] < ES[i]) ES[i] = EF[i]; // F167: an inverted hammock (its end node precedes its start node) collapses to zero length at the end, as Spider stores it
    LS[i] = ls != null ? c.snapStart(ls) : ES[i];
    LF[i] = lf != null ? c.snapFinish(Math.max(lf, LS[i])) : EF[i];
    if (LF[i] < LS[i]) LS[i] = LF[i]; // same collapse for the late dates
    wES[i] = c.idx(ES[i]); wLS[i] = c.idx(LS[i]);
    TF[i] = wLS[i] - wES[i];
  }

  // ---- the float set (analysis/parity/spiderFloats.js): total / finish / free / flex / super reserves in hours and days, calendar days, criticality
  // over.floats === false skips it (callers that only need the dates and the finish, like a drag loop re-solving per activity)
  const base = { ES, EF, LS, LF, finish, dur: over.dur, es0: over.es0 };
  // RS-FLD.7: the float set and the project summary from solvarium-fields (engineApi), spiderFloats.js when it refuses, is not loaded, or for the incremental path
  const { set, project }: { set: any; project: any } = over.floats === false ? { set: { rows: null, st: null }, project: null } : engineApi.spiderFloats(net, base, inc && { rows: inc.res.floats, st: inc.st.fst, prev: inc.res, prevFinish: inc.st.finish0, changed: inc.changed, ends: inc.ends });
  for (let i = 0; i < n; i++) {
    if (ES[i] == null) continue;
    if (!isHam(i)) TF[i] = wLS[i] - wES[i];
    if (set.rows) FF[i] = set.rows[i].free; // null without floats (net.options.withoutFloat)
  }

  const critical = new Uint8Array(n), lim = o.criticalUnits || 0;
  for (let i = 0; i < n; i++) if (TF[i] != null && TF[i] <= lim) critical[i] = 1;
  // SCH-003: LS / LF above are the ESTIMATED ALAP dates (they honour a FinDir = NLT, so TF goes negative when it cannot be met). The dates Spider calls AlapStart / AlapFin ignore an
  // NLT that cannot be met: late = early there (Spider probes CPM20_FNL, CPM48_FNL_pred_chain). A met NLT shapes both.
  const alap = { LS: LS.map((v, i) => (v != null && ES[i] != null && v < ES[i] ? ES[i] : v)), LF: LF.map((v, i) => (v != null && EF[i] != null && v < EF[i] ? EF[i] : v)) };
  const res = { ok: true, profile: 'spider', alap, es0: over.es0 || null, ES, EF, LS, LF, TF, FF, critical, floats: set.rows, project, startDriven: new Uint8Array(n), drv: Array.from({ length: n }, () => [] as number[]), order: P.order, finish, lateFrom: finish };
  if (inc) Object.defineProperty(res, 'incremental', { value: true }); // (not enumerable: the result is the full solve's, field for field; tests read this to see the dirty-set pass ran)
  if (!over.dur && !over.floor && !over.es0 && over.finishAt == null && over.floats !== false && set.rows) SPIDER_STATE.set(res, { net, P, wES, wLS, finish0: finish, fst: set.st });
  return res;
}
