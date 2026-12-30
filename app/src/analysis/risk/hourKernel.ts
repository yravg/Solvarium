// Forward-only hour CPM for the Monte Carlo (WP4, US-MC01).
//
// The Monte Carlo reads one number from the hour-resolution CPM per iteration: the project finish (timeCpm.js
// solveTimeCpm → .finish). That number is fixed by the forward pass alone (the backward pass, ALAP slide, LOE spans,
// float and the critical set all come after it and never feed back), so this module runs just that pass: the same
// algorithm as solveTimeCpm's forward pass and project-finish step, statement for statement, on typed per-task and
// per-link tables prepared once (no per-task closures or candidate arrays, lag calendars resolved per link).
// The result is identical to solveTimeCpm(net, { dur }).finish for the same durations; test:montecarlo asserts it on
// generated nets with progress, constraints, all four link types, lags and every lag-calendar / progress option.
// It returns null when the net cannot be solved (a loop in the logic), in which case the caller keeps solveTimeCpm.

export interface HourKernel {
  begin: () => void;
  set: (i: number, units: number, asTask?: boolean) => void;
  finish: () => number;
  ef: (i: number) => number;
  drv: (i: number) => number;
  drvType: (i: number) => number;
  drvs: (i: number) => number[];
}
import { requireAnalysisWasm, wasmRiskHourKernelFwd } from '../../engine/analysisWasmBridge.ts';

const TYPE: Record<string, number> = { task: 0, start: 1, finish: 2, loe: 3, wbs: 4 };
const STATUS: Record<string, number> = { NotStart: 0, Active: 1, Complete: 2 };
const nz = (v: number | null | undefined, dd: number): number => (v == null ? dd : v);

/**
 * hourKernelFor(net) → { begin(), set(i, units, asTask), finish(), ef(i) } | null.
 * net: a timeCpm net (net._prep already built by one solveTimeCpm call). begin() clears the per-iteration
 * overrides, set(i, units, asTask) overrides task i's duration (and, for a lengthened milestone, runs it as a task
 * for this iteration), finish() returns the project finish (ms) of the iteration; after it, ef(i) is task i's early finish
 * and drv(i) the predecessor whose link set its early start / finish (-1: the data date, a constraint or progress did), so a
 * caller can walk the iteration's driving path back from any task; drvType(i) is that link's type (0 FS, 1 SS, 2 FF, 3 SF, -1 none).
 */
export function hourKernelFor(net: any): HourKernel | null {
  const P = net._prep;
  if (!P || !P.order) return null;
  const { tasks, cals } = net, o = net.options || {}, n: number = tasks.length, dd: number = net.dataDate;
  const extStart = o.outer === 'SD_Start' || o.outer === 'SD_Both';
  const typ = new Uint8Array(n), st = new Uint8Array(n), baseDur = new Float64Array(n), dur = new Float64Array(n);
  const aStart = new Float64Array(n), aEnd = new Float64Array(n), extES = new Float64Array(n), hasCstr = new Uint8Array(n), dateCstr = new Uint8Array(n);
  const calOf: any[] = tasks.map((t: any) => cals[t.cal]);
  const cs: Array<Array<{ type: string; t: number }>> = tasks.map((t: any) => (t.cstr || []).map((k: any) => ({ type: k.type, t: k.t })));
  tasks.forEach((t: any, i: number) => {
    typ[i] = TYPE[t.type] ?? 0; st[i] = STATUS[t.status] ?? 0; baseDur[i] = t.dur; dur[i] = t.dur;
    aStart[i] = t.actStart ?? NaN; aEnd[i] = t.actEnd ?? NaN; extES[i] = t.extES ?? NaN; hasCstr[i] = (t.cstr || []).length ? 1 : 0;
    dateCstr[i] = (t.cstr || []).some((q: any) => /^CS_(MSOA|MSO|MEOA|MEO|MANDSTART|MANDFIN)$/.test(q.type)) ? 1 : 0;
  });
  // links into each task, in the order solveTimeCpm walks them, with the lag calendar and "progress override" switch resolved
  const pS = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) pS[i + 1] = pS[i] + P.pred[i].length;
  const m = pS[n], pFrom = new Int32Array(m), pType = new Uint8Array(m), pLag = new Float64Array(m), pOff = new Uint8Array(m), pCal: any[] = new Array(m);
  let maxIn = 0;
  for (let i = 0; i < n; i++) {
    maxIn = Math.max(maxIn, P.pred[i].length);
    P.pred[i].forEach((l: any, k: number) => {
      const q = pS[i] + k;
      pFrom[q] = l.from; pType[q] = l.type === 'FS' ? 0 : l.type === 'SS' ? 1 : l.type === 'FF' ? 2 : 3; pLag[q] = l.lag;
      pCal[q] = o.lagCal === 'rcal_Successor' ? calOf[i] : o.lagCal === 'rcal_24hr' ? cals[o.cal24] || calOf[i]
        : o.lagCal === 'rcal_Project' ? cals[o.projCal] || calOf[l.from] : calOf[l.from];
      pOff[q] = o.override && tasks[l.to].status === 'Active' && (l.type === 'FS' || l.type === 'SS') ? 1 : 0;
    });
  }
  const order = Int32Array.from(P.order);
  const ES = new Float64Array(n), EF = new Float64Array(n), RS = new Float64Array(n), pushed = new Uint8Array(n), DRV = new Int32Array(n), DTY = new Int8Array(n);
  const dS = new Int32Array(n), dN = new Int32Array(n), dFrom = new Int32Array(m), dTyp = new Int8Array(m);
  const cStart = new Uint8Array(maxIn), cM = new Float64Array(maxIn), cP = new Int32Array(maxIn), cT = new Uint8Array(maxIn), cR = new Float64Array(maxIn);
  const touched: number[] = [], typed: number[] = [];

  const allLinear24h = calOf.every((c: any) => c && c.isLinear24h === true) && pCal.every((c: any) => c && c.isLinear24h === true);
  const cstrOff = new Uint32Array(n + 1);
  const cstrKinds: number[] = [], cstrTs: number[] = [];
  for (let i = 0; i < n; i++) {
    for (const k of cs[i]) {
      if (k.type === 'CS_MSO' && st[i] === 1) continue;
      if (k.type === 'CS_MSOA' || k.type === 'CS_MSO') { cstrKinds.push(0); cstrTs.push(k.t); }
      else if (k.type === 'CS_MANDSTART') { cstrKinds.push(1); cstrTs.push(k.t); }
      else if (k.type === 'CS_MEOA' || k.type === 'CS_MEO') { cstrKinds.push(2); cstrTs.push(k.t); }
      else if (k.type === 'CS_MANDFIN') { cstrKinds.push(3); cstrTs.push(k.t); }
    }
    cstrOff[i + 1] = cstrKinds.length;
  }
  const cstrKindA = Uint8Array.from(cstrKinds), cstrTA = Float64Array.from(cstrTs);
  const zeroTaskCal = new Uint32Array(n), zeroPCal = new Uint32Array(m);
  const emptyOff = new Uint32Array(0), emptyF64 = new Float64Array(0);

  // the lag/date a predecessor link hands to the successor, as solveTimeCpm's inner `at`
  function at(q: number, p: number, v: number, act: number | null, startSide: boolean, isDone: boolean): number {
    const lc = pCal[q];
    const active = st[p] === 1 && startSide;
    const rs = active ? RS[p] : null;
    if (st[p] === 2 && !pushed[p]) v = Math.min(v, dd);
    if (rs != null) v = Math.max(rs, dd);
    const lag0 = isDone && st[p] === 2 ? 0 : pLag[q];
    const lag = (pushed[p] || rs != null) && lag0 > 0 ? Math.max(lag0 - Math.max(lc.idx(dd) - lc.idx(nz(act, dd)), 0), 0) : lag0;
    if (lag) v = lc.add(v, lag, lag < 0);
    return rs != null ? Math.max(v, rs) : v;
  }
  const actOf = (a: number): number | null => (a !== a ? null : a); // NaN → null (task has no actual date)

  function finish(): number {
    if (allLinear24h) {
      const unitMs = (calOf[0] && calOf[0].unitMs) || 3600000;
      const raw = requireAnalysisWasm(
        'hourKernelFor',
        wasmRiskHourKernelFwd(
          order, typ, st, dur, aStart, aEnd, extES, hasCstr, dateCstr, zeroTaskCal,
          pS, pFrom, pType, pLag, pOff, zeroPCal, cstrOff, cstrKindA, cstrTA,
          emptyOff, emptyF64, emptyF64, emptyF64, unitMs, dd, o.override ? 1 : 0, extStart ? 1 : 0,
        ),
        new Float64Array(1 + n * 4),
      );
      for (let i = 0; i < n; i++) {
        ES[i] = raw[1 + i * 4];
        EF[i] = raw[1 + i * 4 + 1];
        DRV[i] = raw[1 + i * 4 + 2] | 0;
        DTY[i] = raw[1 + i * 4 + 3] | 0;
      }
      return raw[0];
    }
    ES.fill(NaN); EF.fill(NaN); RS.fill(NaN); pushed.fill(0); DRV.fill(-1); DTY.fill(-1); dN.fill(0);
    let dPos = 0;
    for (let r = 0; r < n; r++) {
      const i = order[r], ty = typ[i];
      if (ty === 3 || ty === 4) continue; // LOE / WBS summary never drive
      const isDone = st[i] === 2;
      const as = nz(actOf(aStart[i]), dd), ae = actOf(aEnd[i]);
      const nIn = pS[i + 1] - pS[i];
      if (isDone && (o.override || !nIn)) { ES[i] = as; EF[i] = ae ?? as; continue; }
      const c = calOf[i], d = isDone ? 0 : dur[i];
      let es = isDone ? -Infinity : c.snapStart(dd), efMin: number | null = null, nc = 0;
      for (let q = pS[i]; q < pS[i + 1]; q++) {
        const p = pFrom[q];
        if (pOff[q] || (isDone && st[p] === 2 && !pushed[p])) continue;
        const t = pType[q];
        const raw = t === 0 || t === 2 ? at(q, p, EF[p], actOf(aEnd[p]), false, isDone) : at(q, p, ES[p], actOf(aStart[p]), true, isDone);
        cStart[nc] = t <= 1 ? 1 : 0; cM[nc] = t <= 1 ? c.snapStart(raw) : c.snapFinish(raw); cR[nc] = raw;
        cT[nc] = t; cP[nc++] = p;
      }
      for (let k = 0; k < nc; k++) { if (cStart[k]) es = Math.max(es, cM[k]); else efMin = efMin == null ? cM[k] : Math.max(efMin, cM[k]); }
      if (extStart && !Number.isNaN(extES[i]) && st[i] === 0) es = Math.max(es, c.snapStart(extES[i]));
      const cst = isDone ? null : cs[i];
      if (cst) for (const k of cst) {
        if (k.type === 'CS_MSO' && st[i] === 1) continue; // the actual start replaces a start constraint
        if (k.type === 'CS_MSOA' || k.type === 'CS_MSO') es = Math.max(es, c.snapStart(k.t));
        else if (k.type === 'CS_MANDSTART') es = c.snapStart(k.t);
        else if (k.type === 'CS_MEOA' || k.type === 'CS_MEO') { const f = c.snapFinish(k.t); efMin = efMin == null ? f : Math.max(efMin, f); }
      }
      let startDriven = 1;
      if (efMin != null) { const back = c.startAt(Math.max(c.idx(efMin) - d, 0)); if (back > es) { es = back; startDriven = 0; } }
      if (cst) for (const k of cst) if (k.type === 'CS_MANDFIN') es = c.startAt(c.idx(c.snapFinish(k.t)) - d);
      for (let k = 0; k < nc; k++) if (cStart[k] ? startDriven && cM[k] === es : !startDriven && cM[k] === efMin) { DRV[i] = cP[k]; DTY[i] = cT[k]; break; }
      dS[i] = dPos;
      for (let k = 0; k < nc; k++) {
        const tie = cStart[k] ? cM[k] === es : efMin != null && cM[k] === efMin && c.idx(efMin) >= d && c.startAt(c.idx(efMin) - d) === es;
        if (tie) { dFrom[dPos] = cP[k]; dTyp[dPos++] = cT[k]; }
      }
      dN[i] = dPos - dS[i];
      if (isDone) {
        const ef = ty === 2 || efMin != null && !startDriven ? c.snapFinish(es) : es;
        if (!(ef >= (ae ?? dd))) { ES[i] = as; EF[i] = ae ?? as; dN[i] = 0; } else { ES[i] = es; EF[i] = ef; pushed[i] = 1; }
        continue;
      }
      if (st[i] === 1) { // actual start stays; remaining work runs from the data date (retained logic keeps it behind its predecessors)
        ES[i] = as; RS[i] = es;
        EF[i] = d > 0 ? c.add(es, d, false) : c.snapFinish(es);
        continue;
      }
      ES[i] = es;
      // a finish milestone held only by the data date (or by completed work pushed to it) sits on that working moment (P6)
      let atDD = ty === 2 && efMin == null && !hasCstr[i];
      if (atDD) for (let k = 0; k < nc && atDD; k++) {
        const driving = cStart[k] ? cM[k] === es : efMin != null && !startDriven && cM[k] === efMin;
        if (!driving) continue;
        const p = cP[k];
        if (!pushed[p]) { atDD = false; break; }
        for (let q = pS[i]; q < pS[i + 1]; q++) { // a driving, pushed predecessor with lag left over still holds the milestone
          if (pFrom[q] !== p) continue;
          const lc = pCal[q], act = pType[q] === 0 || pType[q] === 2 ? aEnd[p] : aStart[p];
          if (pLag[q] - Math.max(lc.idx(dd) - lc.idx(nz(actOf(act), dd)), 0) > 0) { atDD = false; break; }
        }
      }
      let ef = d > 0 ? c.add(es, d, false) : ty === 2 && !atDD ? c.snapFinish(es) : es;
      // a finish milestone held by its links: the latest moment a driving link asks for, as is on working time or a shift boundary, else the next shift start
      if (ty === 2 && !atDD && !dateCstr[i]) {
        let raw = -Infinity;
        for (let k = 0; k < nc; k++) {
          if (c.idx(cR[k]) !== c.idx(ef)) continue;
          let drives = false;
          for (let k2 = 0; k2 < nc && !drives; k2++) if (cP[k2] === cP[k]) drives = cStart[k2] ? cM[k2] === es : (efMin != null && !startDriven && cM[k2] === efMin) || cM[k2] === ef;
          if (drives) raw = Math.max(raw, cR[k]);
        }
        if (raw > -Infinity) ef = c.snapStart(raw) === raw || c.snapFinish(raw) === raw ? raw : c.snapStart(raw);
      }
      EF[i] = ef;
      if (ty === 2) ES[i] = ef;
    }
    // ---- project finish for the backward pass
    let fin = -Infinity;
    for (let i = 0; i < n; i++) if (!Number.isNaN(EF[i]) && st[i] !== 2) fin = Math.max(fin, EF[i]);
    if (fin === -Infinity) for (let i = 0; i < n; i++) if (!Number.isNaN(EF[i])) fin = Math.max(fin, EF[i]);
    return fin;
  }

  return {
    begin() { for (const i of touched) dur[i] = baseDur[i]; for (const i of typed) typ[i] = TYPE[tasks[i].type] ?? 0; touched.length = 0; typed.length = 0; },
    set(i: number, units: number, asTask?: boolean) { dur[i] = units; touched.push(i); if (asTask) { typ[i] = 0; typed.push(i); } },
    finish,
    ef: (i: number) => EF[i],
    drv: (i: number) => DRV[i],
    drvType: (i: number) => DTY[i],
    drvs: (i: number) => { const out: number[] = [], s = dS[i], e = s + dN[i]; for (let q = s; q < e; q++) out.push(dFrom[q], dTyp[q]); return out; },
  };
}
