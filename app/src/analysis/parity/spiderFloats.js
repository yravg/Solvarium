// The Spider Project float set of an activity, from its early / late dates (analysis/parity/timeCpm.js, profile 'spider').
//
//   spiderFloatSet(net, base)       -> { rows, finish }   one row per task (null when it has no dates)
//   spiderExportFields(row)         -> the same numbers under the field names of Spider's ProjTabJSONExport
//   spiderSummary(net, base, idxs)  -> duration / days / dates / reserve of a set of activities (the project, a WBS node)
//   wbsSummaries(net, base, source) -> the same for every WBS node of the retained Spider source
//
// base = { ES, EF, LS, LF (ms, null = not scheduled), finish (ms, the latest early finish), dur? (units, default task.dur) }.
// The dates may be the CPM dates of solveSpiderCpm or the levelled dates of a resource-constrained export: the float set is a function of
// the dates and of the network (net.links, calendars), nothing else.
//
// Units: rows keep whatever net.unit is in *U fields (tf, finFloat, free ...: working units) and give hours (*H) and days (*D) next to
// them. Every definition below was derived from the owner's real Spider exports and is pinned by scripts/test-spider-floats.mjs; the
// evidence for each is in HANDOFF.md ('Spider float set'). In short (w = working time, eff = the activity's effective calendar =
// its calendar AND its resources' calendars, plain = its own calendar alone):
//
//   total float      TF  = w_eff(LS) - w_eff(ES), signed;  Reserv = max(0, TF);  ReservD = TF / MeanWorkDay(eff)
//   finish float         = w_eff(LF) - w_eff(EF), signed (same days rule)
//   free float           = min over successor links of w_plain(actual) - w_plain(required)   FS: ES(s) vs EF + lag, SS: ES(s) vs ES + lag,
//                          FF: EF(s) vs EF + lag, SF: EF(s) vs ES + lag (the successor's EARLY finish); no successor: project finish - EF;
//                          counted in the activity's own calendar and capped by its total float and by its FinDir; days / MeanWorkDay(plain)
//   flex start / fin     = the stretch of an activity that may start at its early start and finish later (or the reverse), counted in plain:
//     FlexFin   = min over FS / FF successor links of (ES(s) | EF(s)) - (EF + lag), no such link: project finish - EF  (SS / SF links ignored)
//     FlexStart = ES - max over FS / SS predecessor links of (EF(p) | ES(p)) + lag                                    (FF / SF links ignored);
//                 no predecessor at all: 0; only FF / SF predecessors: ES - project start (data date)
//   super reserve        = w_plain(SuperLF) - w_plain(EF), where SuperLF is a backward pass that ignores SS / SF links:
//                          FS successor: LS(s) - lag;  FF successor: SuperLF(s) - lag (accumulates);  none: project finish; capped by FinDir.
//     SuperNeg (own)     = the same with the successor's normal late finish LF(s) instead of SuperLF(s) (no accumulation)
//   zero-duration activities have no super / flex reserve (an isolated one, no link at all, reserves finish - EF); a hammock (no successor) has super / flex / free = finish - EF in its plain calendar
//   (its free float is that, capped by its total float)
//   critical             TF <= 0.01 h, critical type 'P' (logic) or 'M' (negative float: a FinDir = NLT that cannot be met; SCH-003, probes CPM20_FNL / CPM48_FNL_pred_chain)
//   NumDays              days with working time in [ES, EF); f_ReservNumDays in [ES, LS); f_ReservFinNumDays in [EF, LF) (effective calendar)
import { mainWbsCode } from '../../workspace/logic/wbsCodes.js';
import { posHeap } from '../../engine/posHeap.js';

const DAY = 86400000;
const CRIT_H = 0.01;

// distinct days that hold working time of `cal` inside [a, b). Linear scan over the segments in range for short spans; the segments strictly inside the range are counted from a per-calendar
// prefix of distinct days (cal._wdD, built once), so a reserve across a whole project costs O(log n), not O(segments) (SCH-014: 5,000 activities re-solved in under 50 ms).
function workDays(cal, a, b) {
  if (!(b > a)) return 0;
  const S = cal.starts, E = cal.ends;
  let lo = 0, hi = S.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (E[m] <= a) lo = m + 1; else hi = m; }
  let kk = lo; { let l2 = lo, h2 = S.length; while (l2 < h2) { const m = (l2 + h2) >> 1; if (S[m] < b) l2 = m + 1; else h2 = m; } kk = l2; }
  const dayLo = (k) => Math.floor(Math.max(a, S[k]) / DAY), dayHi = (k) => Math.floor((Math.min(b, E[k]) - 1) / DAY);
  let n = 0, last = null;
  const seg = (k) => { const d1 = dayLo(k), d2 = dayHi(k); if (d2 < d1 || !(Math.min(b, E[k]) > Math.max(a, S[k]))) return; n += d2 - d1 + 1 - (d1 === last ? 1 : 0); last = d2; };
  if (kk - lo <= 2) { for (let k = lo; k < kk; k++) seg(k); return n; }
  let D = cal._wdD;
  if (!D) { D = cal._wdD = new Int32Array(S.length); let c = 0, ld = null; for (let k = 0; k < S.length; k++) { const d1 = Math.floor(S[k] / DAY), d2 = Math.floor((E[k] - 1) / DAY); if (d2 >= d1) { c += d2 - d1 + 1 - (d1 === ld ? 1 : 0); ld = d2; } D[k] = c; } }
  seg(lo);
  const m1 = lo + 1, m2 = kk - 2; // segments m1..m2 lie wholly inside [a, b): they start at or after the end of segment lo (> a) and end before the start of kk - 1 (< b)
  const f1 = Math.floor(S[m1] / DAY), l1 = Math.floor((E[m1 - 1] - 1) / DAY), shared = f1 === l1 ? 1 : 0; // day shared with the segment before, which D left out of m1
  n += D[m2] - D[m1 - 1] + shared - (f1 === last ? 1 : 0); last = Math.floor((E[m2] - 1) / DAY);
  seg(kk - 1);
  return n;
}

// working segments of cal inside [a, b)
function segmentsIn(cal, a, b, out) {
  let lo = 0, hi = cal.starts.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cal.ends[m] <= a) lo = m + 1; else hi = m; }
  for (let k = lo; k < cal.starts.length && cal.starts[k] < b; k++) { const s = Math.max(a, cal.starts[k]), e = Math.min(b, cal.ends[k]); if (e > s) out.push([s, e]); }
}

// working time of a span per wall-clock day, in the calendar cal: [[epochDay, ms]], ascending; a span with no length is one entry with 0 ms on its day
export function workPerDay(cal, a, b) {
  if (!(b > a)) return [[Math.floor(a / DAY), 0]];
  const segs = [], out = new Map(); segmentsIn(cal, a, b, segs);
  for (const [s, e] of segs) for (let d = Math.floor(s / DAY); d <= Math.floor((e - 1) / DAY); d++) out.set(d, (out.get(d) || 0) + Math.min(e, (d + 1) * DAY) - Math.max(s, d * DAY));
  return out.size ? [...out].sort((x, y) => x[0] - y[0]) : [[Math.floor(a / DAY), 0]];
}

const meanDay = (net, key, fallback = 8) => { const m = net.calMeta && net.calMeta[key]; return m && m.hoursPerDay > 0 ? m.hoursPerDay : fallback; };

function orderOf(n, links) { // Kahn on the given links; null on a loop
  const indeg = new Int32Array(n), succ = Array.from({ length: n }, () => []);
  for (const l of links) { succ[l.from].push(l.to); indeg[l.to]++; }
  const q = [], out = [];
  for (let i = 0; i < n; i++) if (!indeg[i]) q.push(i);
  for (let h = 0; h < q.length; h++) { const x = q[h]; out.push(x); for (const s of succ[x]) if (--indeg[s] === 0) q.push(s); }
  return out.length === n ? out : null;
}

export function spiderFloatSet(net, base, inc = null) {
  const { tasks, cals } = net, o = net.options || {}, n = tasks.length;
  const lite = o.withoutFloat === true; // SCH-005: Spider's "without calculating floats" keeps the total and finish float (and the ALAP dates), nothing else (probe MODE09_cpm_withoutfloat)
  const U = 3600000 / net.unit;
  const { ES, EF, LS, LF, finish } = base;
  const durOf = (i) => (base.dur && i in base.dur ? base.dur[i] : tasks[i].dur) || 0;
  const eff = (i) => cals[tasks[i].cal];
  const plain = (i) => cals[tasks[i].plainCal || tasks[i].cal];
  const lagCal = (l) => (l.cal && cals[l.cal]) || cals[o.projCal] || eff(l.from);
  const shift = (v, lag, c) => (lag ? c.add(v, lag, false) : v);
  const ham = (i) => tasks[i].type === 'hammock';
  const has = (i) => ES[i] != null && EF[i] != null && LS[i] != null && LF[i] != null;
  const dir = (i, type) => { for (const k of tasks[i].cstr || []) if (k.type === type && k.t != null) return k.t; return null; };
  const succ = Array.from({ length: n }, () => []), pred = Array.from({ length: n }, () => []);
  const live = net.links.filter(l => !ham(l.from) && !ham(l.to) && ES[l.from] != null && ES[l.to] != null);
  for (const l of live) { succ[l.from].push(l); pred[l.to].push(l); }
  const ord = lite ? [] : orderOf(n, live), order = ord || Array.from({ length: n }, (_, i) => i);
  // SCH-014: inc = { rows, st, prev, prevFinish, changed, ends } continues the float set of the earlier solve (timeCpm.js solveTimeCpmFrom): the rows the change reaches are built again by the same
  // row rule, the others are the earlier ones. A moved project finish, a loop in the links, overrides or the lite set take the full path.
  const useInc = !!(inc && inc.rows && inc.st && ord && !lite && !base.dur && !base.es0 && inc.prevFinish === finish);

  // super reserve: backward pass in the plain calendar, SS / SF links ignored (the activity may start at its ES and stretch to the finish)
  const SLF = useInc ? inc.st.SLF.slice() : new Array(n).fill(null), NLF = useInc ? inc.st.NLF.slice() : new Array(n).fill(null);
  const slfNode = (i) => {
    if (ham(i) || !has(i)) { SLF[i] = NLF[i] = null; return; }
    const pc = plain(i), fin = (v) => pc.snapFinish(v);
    let a = finish, b = finish;
    const fd = dir(i, 'CS_MEOB'); if (fd != null) { a = Math.min(a, fd); b = Math.min(b, fd); }
    for (const l of succ[i]) {
      const s = l.to; if (SLF[s] == null) continue;
      const lc = lagCal(l);
      if (l.type === 'FS') { const v = fin(shift(LS[s], -l.lag, lc)); a = Math.min(a, v); b = Math.min(b, v); }
      else if (l.type === 'FF') { a = Math.min(a, fin(shift(SLF[s], -l.lag, lc))); b = Math.min(b, fin(shift(LF[s], -l.lag, lc))); }
    }
    SLF[i] = a; NLF[i] = b;
  };
  const dirtyRows = useInc ? new Set() : null;
  if (!useInc) for (let k = order.length - 1; k >= 0; k--) slfNode(order[k]);
  else {
    const P0 = inc.prev, M = []; // M: the tasks whose early or late dates moved
    for (let i = 0; i < n; i++) if (ES[i] !== P0.ES[i] || EF[i] !== P0.EF[i] || LS[i] !== P0.LS[i] || LF[i] !== P0.LF[i]) M.push(i);
    const late = new Uint8Array(n), touch = new Set([...inc.changed, ...inc.ends, ...M]);
    for (const i of M) if (LS[i] !== P0.LS[i] || LF[i] !== P0.LF[i]) late[i] = 1;
    const posF = new Int32Array(n); order.forEach((x, k) => { posF[x] = k; });
    const heap = posHeap(-1), queued = new Uint8Array(n), mark = (i) => { if (!queued[i]) { queued[i] = 1; heap.push(posF[i]); } };
    for (const i of touch) { mark(i); dirtyRows.add(i); }
    while (heap.size) { // a task's super reserve reads its successors' late dates and super finish: walk back from what moved, as far as a value moves
      const i = order[heap.pop()], a = SLF[i], b = NLF[i];
      slfNode(i);
      const moved = SLF[i] !== a || NLF[i] !== b;
      if (moved) dirtyRows.add(i);
      if (moved || late[i]) for (const l of pred[i]) mark(l.from);
    }
    for (const i of M) { for (const l of succ[i]) dirtyRows.add(l.to); for (const l of pred[i]) dirtyRows.add(l.from); } // free / flex read the neighbours' dates
  }

  // A start-to-start link with a VOLUME lag moves with the predecessor's duration (start + k x duration): stretching the predecessor's finish by e moves the successor by k x e,
  // so the successor's room (to its early start for flex, to its late start for super) bounds e / k. ASSUMED beyond a driving link (probes CPM10, CPM34: room 0, super and flex 0).
  const volStretch = (i, pc, at) => {
    // only when every successor link is start-to-start: a finish-driven link (client exports: SS plus FF volume pairs) bounds the finish itself
    if (!succ[i].length || succ[i].some((l) => l.type !== 'SS')) return null;
    let m = null;
    for (const l of succ[i]) {
      if (!(l.volK > 0) || at[l.to] == null) continue;
      const v = (pc.idx(at[l.to]) - pc.idx(shift(ES[i], l.lag, lagCal(l)))) / l.volK;
      m = m == null ? v : Math.min(m, v);
    }
    return m;
  };
  const capBy = (v, m) => (m == null ? v : Math.min(v, m));
  const buildRow = (i) => {
    const t = tasks[i], ec = eff(i), pc = plain(i), isHam = ham(i), isMs = !isHam && durOf(i) <= 0;
    const effDay = meanDay(net, t.cal), plainDay = meanDay(net, t.plainCal || t.cal);
    const row = { i, code: t.code, name: t.name, hammock: isHam, milestone: isMs };
    // total and finish float, signed, in the effective calendar
    row.tf = ec.idx(LS[i]) - ec.idx(ES[i]);
    row.finFloat = ec.idx(LF[i]) - ec.idx(EF[i]);
    if (lite) {
      const H = (u) => u / U;
      row.tfH = H(row.tf); row.tfD = row.tfH / effDay; row.finFloatH = H(row.finFloat); row.finFloatD = row.finFloatH / effDay;
      row.critical = row.tf <= (o.criticalUnits != null ? o.criticalUnits : Math.floor(CRIT_H * U + 1e-9));
      row.critType = null; row.lite = true;
      for (const k of ['free', 'flexStart', 'flexFin', 'super', 'superOwn']) { row[k] = row[k + 'H'] = row[k + 'D'] = null; }
      row.numDays = isMs ? 0 : workDays(ec, ES[i], EF[i]); row.reservNumDays = row.reservFinNumDays = null;
      return row;
    }
    // free float: counted in the activity's own (plain) calendar and never larger than its total float (a hammock has no successor: finish - EF)
    const by = { FS: null, SS: null, FF: null, SF: null }; let free = null;
    if (!isHam) {
      for (const l of succ[i]) {
        const early = l.type === 'FS' || l.type === 'FF' ? EF[i] : ES[i];
        const req = shift(early, l.lag, lagCal(l));
        const v = pc.idx(l.type === 'FS' || l.type === 'SS' ? ES[l.to] : EF[l.to]) - pc.idx(req);
        by[l.type] = by[l.type] == null ? v : Math.min(by[l.type], v);
        free = free == null ? v : Math.min(free, v);
      }
    }
    if (free == null) free = pc.idx(finish) - pc.idx(EF[i]);
    const fdir = dir(i, 'CS_MEOB'); // a FinDir is a deadline: the free float stops there too (hammock with FinDir: 0, not 64 h to the project finish)
    if (fdir != null) free = Math.min(free, pc.idx(fdir) - pc.idx(EF[i]));
    row.free = Math.max(0, Math.min(free, row.tf));
    row.freeBy = { FS: by.FS == null ? null : by.FS / U, SS: by.SS == null ? null : by.SS / U, FF: by.FF == null ? null : by.FF / U, SF: by.SF == null ? null : by.SF / U };
    // super and flex: plain calendar, none for a zero-duration activity, a hammock sits at the project finish
    if (isHam) {
      const v = pc.idx(finish) - pc.idx(EF[i]);
      row.super = row.superOwn = row.flexFin = row.flexStart = v;
    } else if (isMs && String(t.spider ? t.spider.dph : 'Milestone') !== 'Duration') { // a Milestone-type activity; a Duration activity of length 0 keeps its reserves (probe CPM17_hour_round)
      // an isolated milestone (no link at all: a stock / funding date) reserves up to the project finish like a hammock (probes MAT02, COST02: Super = FlexFin = finish - EF); one with a link keeps 0
      row.super = row.superOwn = row.flexFin = succ[i].length || pred[i].length ? 0 : pc.idx(finish) - pc.idx(EF[i]);
      row.flexStart = 0;
    } else {
      const lateRoom = volStretch(i, pc, LS);
      row.super = capBy(pc.idx(SLF[i]) - pc.idx(EF[i]), lateRoom);
      row.superOwn = capBy(pc.idx(NLF[i]) - pc.idx(EF[i]), lateRoom);
      let f = null;
      for (const l of succ[i]) {
        if (l.type !== 'FS' && l.type !== 'FF') continue;
        const v = pc.idx(l.type === 'FS' ? ES[l.to] : EF[l.to]) - pc.idx(shift(EF[i], l.lag, lagCal(l)));
        f = f == null ? v : Math.min(f, v);
      }
      row.flexFin = capBy(f == null ? pc.idx(finish) - pc.idx(EF[i]) : f, volStretch(i, pc, ES));
      let g = null;
      for (const l of pred[i]) {
        if (l.type !== 'FS' && l.type !== 'SS') continue;
        const v = shift(l.type === 'FS' ? EF[l.from] : ES[l.from], l.lag, lagCal(l));
        g = g == null ? v : Math.max(g, v);
      }
      // no FS / SS predecessor: 0 without any predecessor, else (only FF / SF links) the distance to the project start (the data date)
      if (g == null && pred[i].length && net.dataDate != null) g = net.dataDate;
      // an activity slid late by its ALAP flag (base.es0 = its ASAP start) measures its flex start from there
      if (g == null && base.es0 && base.es0[i] != null) g = base.es0[i];
      row.flexStart = g == null ? 0 : Math.max(0, pc.idx(ES[i]) - pc.idx(g));
    }
    // hours and days: total / finish float in the effective mean day, everything else in the plain mean day
    const H = (u) => u / U;
    row.tfH = H(row.tf); row.tfD = row.tfH / effDay;
    row.finFloatH = H(row.finFloat); row.finFloatD = row.finFloatH / effDay;
    row.freeH = H(row.free); row.freeD = row.freeH / plainDay; row.flexStartH = H(row.flexStart); row.flexStartD = row.flexStartH / plainDay; row.flexFinH = H(row.flexFin); row.flexFinD = row.flexFinH / plainDay; // explicit keys: row[k + 'H'] put the row in dictionary mode (5k rows, SCH-014)
    row.superH = H(row.super); row.superD = row.superH / plainDay; row.superOwnH = H(row.superOwn); row.superOwnD = row.superOwnH / plainDay;
    row.critical = row.tf <= (o.criticalUnits != null ? o.criticalUnits : Math.floor(CRIT_H * U + 1e-9)) && !(isHam && o.hammockCritical === false);
    // Academy 23.08 writes f_Critical=1 for a critical hammock but leaves f_CritType blank; Spider v26.10 leaves both blank (probe CPM22 cpm vs v26_cpm; CPM50 is Academy only).
    // net.options.hammockCritical = false is the v26 reading, opt-in (the edition is in neither a .sprj nor an export we read). ASSUMED from the one v26 hammock probe.
    row.critType = row.critical && !isHam ? (row.tf < 0 ? 'M' : 'P') : null; // M: critical through a deadline (an NLT / FinDir that cannot be met: negative float), P: critical through the logic
    // ASSUMED (SCH-003, parity/w4-dgrid): a float of exactly 0 under a binding NLT stays P (CPM20_FNL and CPM48 are both below 0; no probe or document states the 0 case); pinned in test-sch003-nlt.
    // calendar days
    row.numDays = isMs ? 0 : workDays(ec, ES[i], EF[i]);
    row.reservNumDays = row.tf > 0 ? workDays(ec, ES[i], LS[i]) : 0;
    row.reservFinNumDays = row.finFloat > 0 ? workDays(ec, EF[i], LF[i]) : 0;
    return row;
  };
  let rows;
  if (!useInc) { rows = new Array(n).fill(null); for (let i = 0; i < n; i++) if (has(i)) rows[i] = buildRow(i); }
  else { rows = inc.rows.slice(); for (const i of dirtyRows) rows[i] = has(i) ? buildRow(i) : null; }
  const out = { rows, finish };
  if (!lite) Object.defineProperty(out, 'st', { value: { SLF, NLF } }); // (not enumerable: the set is the same object shape as before)
  return out;
}

const LITE_BLANK = ['f_ReservNumDays', 'f_ReservFinNumDays', 'ReservSuperH', 'ReservSuperD', 'f_ReservSuperNegH', 'f_ReservSuperNegD', 'f_ReservNegFinH', 'f_ReservNegFinD', 'f_ReservNegStartH', 'f_ReservNegStartD',
  'f_FreeReservH', 'f_FreeReservD', 'f_FlexFinH', 'f_FlexFinD', 'f_FlexStartH', 'f_FlexStartD', 'f_CritType'];
// the numbers of a row under the names of Spider's ProjTabJSONExport (hours, days); negative families signed, the plain ones clipped at 0
export function spiderExportFields(r) {
  if (!r) return null;
  const pos = (x) => Math.max(0, x), sg = (x) => (r.backward && x >= 0 ? 0 : x); // r.backward (timeCpm solveSpiderPlaced): the signed f_ReservNeg fields are blank unless negative
  if (r.lite) return { ...Object.fromEntries(LITE_BLANK.map(k => [k, ''])), Reserv: pos(r.tfH), ReservD: pos(r.tfD), ReservFinH: pos(r.finFloatH), ReservFinD: pos(r.finFloatD), f_Critical: r.critical ? '1' : '', NumDays: r.numDays }; // without floats: the rest stays blank, as in Spider
  const x = {
    Reserv: pos(r.tfH), ReservD: pos(r.tfD), f_ReservNumDays: r.reservNumDays,
    ReservFinH: pos(r.finFloatH), ReservFinD: pos(r.finFloatD), f_ReservFinNumDays: r.reservFinNumDays,
    ReservSuperH: pos(r.superH), ReservSuperD: pos(r.superD),
    f_ReservSuperNegH: r.superOwnH, f_ReservSuperNegD: r.superOwnD,
    f_ReservNegFinH: sg(r.finFloatH), f_ReservNegFinD: sg(r.finFloatD), f_ReservNegStartH: r.hammock ? 0 : sg(r.tfH), f_ReservNegStartD: r.hammock ? 0 : sg(r.tfD), // not written for a hammock
    f_FreeReservH: r.freeH, f_FreeReservD: r.freeD,
    f_FlexFinH: pos(r.flexFinH), f_FlexFinD: pos(r.flexFinD), f_FlexStartH: pos(r.flexStartH), f_FlexStartD: pos(r.flexStartD),
    f_Critical: r.critical ? '1' : '', f_CritType: r.critType || '', NumDays: r.numDays,
  };
  // a hammock: Spider writes its super / flex reserves in hours only, the days blank (FinMat X6: H 91, D blank; its FreeD and ReservD are written)
  if (r.hammock) x.ReservSuperD = x.f_ReservSuperNegD = x.f_FlexStartD = x.f_FlexFinD = '';
  // WITHOUTFLOAT Y (r.withoutFloat, probe MODE09): Spider keeps only the total / finish float, NumDays, critical and DRAG; Super, Flex, Free, signed and CritType columns are blank (null)
  if (r.withoutFloat) for (const k of Object.keys(x)) if (/^(ReservSuper|f_ReservSuperNeg|f_ReservNeg|f_FreeReserv|f_Flex)/.test(k) || k === 'f_CritType') x[k] = null;
  return x;
}

// Duration of a set of activities (the project, a WBS node): the working time during which at least one of them is being worked on, each
// activity in its effective calendar, every moment counted once. NumDays = the days that hold such time, plus the day of a zero-duration member.
// Reserve = project-calendar working time between the earliest early start and the earliest late start of the members.
export function spiderSummary(net, base, idxs) {
  const { tasks, cals } = net, o = net.options || {}, U = 3600000 / net.unit;
  const { ES, EF, LS, LF } = base;
  const list = (idxs || tasks.map((_, i) => i)).filter(i => ES[i] != null && EF[i] != null && tasks[i].status !== 'Complete'); // duration / dates of what is still to do (a completed activity is behind the data date)
  if (!list.length) return null;
  const segs = [], days = new Set();
  for (const i of list) {
    if (EF[i] > ES[i]) segmentsIn(cals[tasks[i].cal], ES[i], EF[i], segs);
    else days.add(Math.floor(ES[i] / DAY));
  }
  segs.sort((x, y) => x[0] - y[0]);
  let total = 0, cs = null, ce = null;
  const flush = () => { if (cs == null) return; total += ce - cs; for (let d = Math.floor(cs / DAY); d <= Math.floor((ce - 1) / DAY); d++) days.add(d); };
  for (const [s, e] of segs) { if (cs == null) { cs = s; ce = e; } else if (s <= ce) ce = Math.max(ce, e); else { flush(); cs = s; ce = e; } }
  flush();
  const pk = o.projCal, pc = cals[pk], projDay = meanDay(net, pk);
  const es = Math.min(...list.map(i => ES[i])), ef = Math.max(...list.map(i => EF[i]));
  const withLate = list.filter(i => LS[i] != null && LF[i] != null);
  const ls = withLate.length ? Math.min(...withLate.map(i => LS[i])) : null, lf = withLate.length ? Math.max(...withLate.map(i => LF[i])) : null;
  const durPlanH = total / 3600000;
  const reservH = ls != null && pc ? (pc.idx(ls) - pc.idx(es)) / U : null;
  return {
    n: list.length, ES: es, EF: ef, LS: ls, LF: lf,
    durPlan: total / net.unit, durPlanH, durPlanD: durPlanH / projDay, numDays: days.size,
    reservH, reservD: reservH == null ? null : reservH / projDay,
  };
}

// every WBS node of the retained Spider source: BSC path prefix (children share the parent's BSC + '.'), else the Level order of the rows
export function wbsSummaries(net, base, source) {
  if (!source || !Array.isArray(source.wbsCont) || !source.wbsCont.length) return [];
  const struct = mainWbsCode(source);
  const rows = source.wbsCont.filter(w => String(w.StructCode) === struct);
  const idx = new Map(net.tasks.map((t, i) => [t.code, i]));
  const own = {};
  for (const ob of source.wbsObjects || []) if (String(ob.StructCode) === struct) (own[String(ob.ParentCode)] = own[String(ob.ParentCode)] || []).push(String(ob.ObjCode));
  const byBsc = rows.every(w => w.BSC !== undefined && w.BSC !== '');
  const under = (w, k) => {
    if (byBsc) { const b = String(w.BSC); return rows[k] === w || b === '0' || String(rows[k].BSC).startsWith(b + '.'); }
    return false;
  };
  const out = [];
  rows.forEach((w, j) => {
    let nodes;
    if (byBsc) nodes = rows.filter((x, k) => under(w, k));
    else { nodes = [w]; for (let k = j + 1; k < rows.length && +rows[k].Level > +w.Level; k++) nodes.push(rows[k]); }
    const members = [...new Set(nodes.flatMap(x => (own[String(x.Code)] || []).map(c => idx.get(c)).filter(v => v != null)))];
    const s = members.length ? spiderSummary(net, base, members) : null;
    out.push({ code: String(w.Code), name: String(w.Name || w.Code), level: +w.Level || 1, bsc: w.BSC === undefined ? null : String(w.BSC), summary: s });
  });
  return out;
}
