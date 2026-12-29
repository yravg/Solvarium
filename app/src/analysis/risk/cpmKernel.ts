// Typed-array CPM kernel for the Monte Carlo loop (WP4, US-MC01).
//
// solveCPM (engine.js) is built for one-off solves: object maps per id, Set-based criticality, resource usage and
// overload scans. The simulation solves the same network 10,000 to 100,000 times with only the durations changing,
// so everything that does not change is computed once here: the topological order, predecessor and successor
// links in CSR form, per-activity calendar / status / constraint tables and each calendar's working-day tables
// (the engine's own workList / firstIdxAtOrAfter / idxBefore arrays, as typed arrays).
//
// The arithmetic is the engine's, line for line (forward pass with P6 status, retained logic and SNET / SO / FNET /
// FO / MSO / MFO; backward pass with SNLT / FNLT / MSO / MFO caps; Active activities on remaining duration;
// FS / SS / FF / SF with lags on the predecessor's calendar), so for the same durations the dates and the critical
// set are identical, which test:montecarlo asserts against solveCPM itself.
//
// What it does not model falls back to solveCPM (buildKernel returns { ok:false, reason }):
//   level-of-effort activities, ALAP constraints, non-integer durations or remaining durations, a missing
//   calendar, an unknown link type, a precedence loop. Resource-levelled iterations (opts.rc) never use it.
import { topoOrder } from '../../engine/engine.js';
import { wasmCpmKernelSolveBatch } from '../../engine/analysisWasmBridge.ts';

export interface CsrGraph {
  pS: Int32Array;
  pA: Int32Array;
  pT: Int8Array;
  pL: Int32Array;
  at: Map<string, number>;
}

export interface CpmKernelBatchResult {
  makespans: Int32Array;
  critCounts: Int32Array;
}

export interface CpmKernelOk {
  ok: true;
  solve: (D: Int32Array, REM: Int32Array) => void;
  solveBatch: (dBatch: Int32Array, remBatch: Int32Array, nIters: number) => CpmKernelBatchResult;
  update: (D: Int32Array, REM: Int32Array, changed: Iterable<number>) => { fwd: number; bwd: number };
  ES: Int32Array;
  EF: Int32Array;
  S: Int32Array;
  F: Int32Array;
  LS: Int32Array;
  LF: Int32Array;
  RLS: Int32Array;
  crit: Uint8Array;
  n: number;
  order: Int32Array;
  readonly makespan: number;
}

export type CpmKernelResult = CpmKernelOk | { ok: false; reason: string };

const LINK: Record<string, number> = { FS: 0, SS: 1, FF: 2, SF: 3 };
const CT: Record<string, number> = { SNET: 1, SO: 2, FNET: 3, FO: 4, MSO: 5, MFO: 6, SNLT: 7, FNLT: 8 };
const STATUS: Record<string, number> = { NotStart: 0, Active: 1, Complete: 2 };

const cstrOf = (a: any): any[] => { const out: any[] = []; if (a.cstr && a.cstr.type) out.push(a.cstr); if (a.cstr2 && a.cstr2.type) out.push(a.cstr2); return out; };
const calKey = (project: any, a: any): string => a.cal || project.defaultCal;
const isInt = (v: unknown): boolean => Number.isInteger(v);

// Why the kernel cannot reproduce solveCPM on this project, or '' when it can.
export function kernelBlocker(project: any): string {
  const cals = project.calendars || {}, ids = new Set<string>(project.activities.map((a: any) => a.id));
  for (const a of project.activities) {
    if (a.kind === 'LOE') return 'level-of-effort activity ' + a.id;
    if (a.intr && a.intr.continuous) return 'continuous (un-interruptible) activity ' + a.id;
    if (!cals[calKey(project, a)]) return 'no calendar for ' + a.id;
    if (!isInt(a.dur)) return 'fractional duration on ' + a.id;
    if (a.remain != null && (!isInt(a.remain) || a.remain < 0)) return 'unusual remaining duration on ' + a.id;
    if (a.status && !(a.status in STATUS)) return 'unknown status on ' + a.id;
    for (const c of cstrOf(a)) if (c.type === 'ALAP') return 'ALAP constraint on ' + a.id;
    for (const p of a.preds || []) if (ids.has(p.id) && !((p.type || 'FS') in LINK)) return 'unknown link type on ' + a.id;
  }
  return '';
}

// Predecessor links in CSR form by activity index (links to unknown activities dropped, as the engine skips them).
// pT: 0 FS, 1 SS, 2 FF, 3 SF, -1 anything else (the driving-path walk only asks "SS or SF").
export function buildCsr(project: any): CsrGraph {
  const acts: any[] = project.activities, n = acts.length, at = new Map<string, number>(acts.map((a, i) => [a.id, i]));
  const pS = new Int32Array(n + 1);
  let m = 0;
  for (let i = 0; i < n; i++) { pS[i] = m; for (const p of acts[i].preds || []) if (at.has(p.id)) m++; }
  pS[n] = m;
  const pA = new Int32Array(m), pT = new Int8Array(m), pL = new Int32Array(m);
  m = 0;
  for (let i = 0; i < n; i++) for (const p of acts[i].preds || []) {
    if (!at.has(p.id)) continue;
    pA[m] = at.get(p.id)!; pT[m] = (p.type || 'FS') in LINK ? LINK[p.type || 'FS'] : -1; pL[m] = p.lag || 0; m++;
  }
  return { pS, pA, pT, pL, at };
}

/**
 * buildKernel(project) → { ok:true, solve(D, REM), ES, EF, S, F, crit, n, order } | { ok:false, reason }.
 * project: the prepared engine project (calendars on their wide horizon). Arrays are indexed by position in
 * project.activities. solve(D, REM): D[i] = duration of activity i this iteration (Int32Array, the base duration
 * unless overridden), REM[i] = remaining duration of an Active activity, -1 to use D[i]. After it returns,
 * ES / EF / S / F hold the engine's dates and crit[i] is 1 for a critical, unfinished activity.
 * update(D, REM, changed) re-solves after an edit of those activities' durations from the edited nodes only (SCH-014, below); LS / LF / RLS / makespan are read the same way.
 */
export function buildKernel(project: any): CpmKernelResult {
  const why = kernelBlocker(project);
  if (why) return { ok: false, reason: why };
  const acts: any[] = project.activities, n = acts.length;
  const orderIds: string[] | null = topoOrder(acts);
  if (!orderIds) return { ok: false, reason: 'precedence loop' };
  const { pS, pA, pT, pL, at } = buildCsr(project);
  const ord = Int32Array.from(orderIds, id => at.get(id)!);
  const DD = project.dataDate | 0;

  // calendars: the engine's tables as typed arrays
  const keys = Object.keys(project.calendars), ck = new Map(keys.map((k, i) => [k, i]));
  const WL = keys.map(k => Int32Array.from(project.calendars[k].workList));
  const FI = keys.map(k => Int32Array.from(project.calendars[k].firstIdxAtOrAfter));
  const IB = keys.map(k => Int32Array.from(project.calendars[k].idxBefore));
  const HZ = Int32Array.from(keys.map(k => project.calendars[k].horizon));
  const cal = new Int32Array(n), status = new Uint8Array(n), s0 = new Int32Array(n), hasFin = new Uint8Array(n), actFin = new Int32Array(n);
  const cOff = new Int32Array(n + 1), cTypeL: number[] = [], cDayL: number[] = [];
  let anyCstr = false;
  for (let i = 0; i < n; i++) {
    const a = acts[i];
    cal[i] = ck.get(calKey(project, a))!; status[i] = STATUS[a.status || 'NotStart'];
    s0[i] = a.actStart ?? DD; if (a.actFinish != null) { hasFin[i] = 1; actFin[i] = a.actFinish; }
    cOff[i] = cTypeL.length;
    for (const c of cstrOf(a)) { cTypeL.push(CT[c.type] || 0); cDayL.push(c.day | 0); anyCstr = true; }
  }
  cOff[n] = cTypeL.length;
  const cType = Int8Array.from(cTypeL), cDay = Int32Array.from(cDayL);
  const allowNeg = anyCstr; // projectHasConstraints

  // successors of each activity for the backward pass: links into unfinished activities only (the engine's skipLate)
  const sS = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) for (let k = pS[i]; k < pS[i + 1]; k++) if (status[i] !== 2) sS[pA[k] + 1]++;
  for (let i = 0; i < n; i++) sS[i + 1] += sS[i];
  const sA = new Int32Array(sS[n]), sT = new Int8Array(sS[n]), sL = new Int32Array(sS[n]), fill = sS.slice(0, n);
  for (let i = 0; i < n; i++) for (let k = pS[i]; k < pS[i + 1]; k++) if (status[i] !== 2) { const q = fill[pA[k]]++; sA[q] = i; sT[q] = pT[k]; sL[q] = pL[k]; }

  // ---- calendar arithmetic (engine.js addWork / snapStart / minStartForFinish / maxStartForFinish / advanceWork)
  const addWork = (c: number, s: number, d: number): number => {
    if (d <= 0) return s;
    const h = HZ[c], i = FI[c][s < 0 ? 0 : s > h ? h : s], k = i + d - 1, wl = WL[c];
    return k >= wl.length ? h + 1 : wl[k] + 1;
  };
  const snapStart = (c: number, s: number, d: number): number => {
    if (d <= 0) return s;
    const h = HZ[c], i = FI[c][s < 0 ? 0 : s > h ? h : s], wl = WL[c];
    return i < wl.length ? wl[i] : h + 1;
  };
  const minStartForFinish = (c: number, X: number, d: number): number => {
    if (d <= 0) return X;
    const wl = WL[c];
    let lo = 0, hi = wl.length - 1, j = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (wl[m] + 1 >= X) { j = m; hi = m - 1; } else lo = m + 1; }
    if (j < 0) return HZ[c] + 1;
    const i = j - d + 1;
    return wl[i < 0 ? 0 : i];
  };
  const maxStartForFinish = (c: number, F: number, d: number): number => {
    if (d <= 0) return F;
    const wl = WL[c];
    let lo = 0, hi = wl.length - 1, j = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (wl[m] + 1 <= F) { j = m; lo = m + 1; } else hi = m - 1; }
    if (j < 0 || j - d + 1 < 0) return -1;
    return wl[j - d + 1];
  };
  const advanceWork = (c: number, t: number, lag: number): number => {
    if (!lag) return t;
    const h = HZ[c];
    if (lag > 0) {
      const i = FI[c][t < 0 ? 0 : t > h ? h : t], k = i + lag - 1, wl = WL[c];
      return k >= wl.length ? h + 1 : wl[k] + 1;
    }
    const i = IB[c][t < 0 ? 0 : t > h + 1 ? h + 1 : t], k = i + lag; // lag < 0: step back |lag| working days
    return k < 0 ? 0 : WL[c][k];
  };
  // backward-pass twins that extrapolate below day 0 one working day per day (engine.js advanceWorkBack / addWorkBack, QA-10)
  const advanceWorkNeg = (c: number, t: number, lag: number): number => {
    if (!lag) return t;
    if (t >= 0 && lag > 0) return advanceWork(c, t, lag);
    const h = HZ[c], wl = WL[c], i = t < 0 ? t : IB[c][t > h + 1 ? h + 1 : t];
    if (lag > 0) { const k = i + lag - 1; return k < 0 ? k + 1 : k >= wl.length ? h + 1 : wl[k] + 1; }
    const k = i + lag;
    return k < 0 ? k : wl[k];
  };
  const addWorkNeg = (c: number, s: number, d: number): number => {
    if (d <= 0 || s >= 0) return addWork(c, s, d);
    const k = s + d - 1, wl = WL[c];
    return k < 0 ? k + 1 : k >= wl.length ? HZ[c] + 1 : wl[k] + 1;
  };
  const advanceWorkBack = allowNeg ? advanceWorkNeg : advanceWork, addWorkBack = allowNeg ? addWorkNeg : addWork;
  // working days of calendar c before day t (engine.js wdAt): float and the critical flag are measured in working time
  const wdAt = (c: number, t: number): number => { if (t < 0) return t; const h = HZ[c] + 1; return t > h ? IB[c][h] + (t - h) : IB[c][t]; };
  const lsFromLf = (c: number, lf: number, d: number): number => { if (d <= 0) return lf; const r = maxStartForFinish(c, lf, d); return r < 0 ? lf - d : r; };

  const ES = new Int32Array(n), EF = new Int32Array(n), S = new Int32Array(n), F = new Int32Array(n), crit = new Uint8Array(n);
  const RS = new Int32Array(n), REMD = new Int32Array(n), LS = new Int32Array(n), LF = new Int32Array(n), RLS = new Int32Array(n);

  let makespan = 0;
  // one activity of the forward pass: reads the early dates of its predecessors, writes its own (SCH-014: update() calls it for the nodes an edit reaches)
  function fwd(i: number, D: Int32Array, REM: Int32Array): void {
    {
      const st = status[i], c = cal[i], d = D[i];
      if (st === 2) { // frozen at actuals
        const s = s0[i]; let f = hasFin[i] ? actFin[i] : addWork(c, s, d);
        if (f < s) f = s;
        ES[i] = s; EF[i] = f; S[i] = s; F[i] = f; REMD[i] = 0;
        return;
      }
      let rem = d;
      if (st === 1) { rem = REM[i] >= 0 ? REM[i] : d; if (rem < 0) rem = 0; }
      let logic = 0;
      for (let k = pS[i], e = pS[i + 1]; k < e; k++) {
        const p = pA[k], t = pT[k], lag = pL[k], cp = cal[p];
        let v: number;
        if (t === 0) v = advanceWork(cp, EF[p], lag);
        else if (t === 1) v = advanceWork(cp, ES[p], lag);
        else if (t === 2) v = minStartForFinish(c, advanceWork(cp, EF[p], lag), rem);
        else v = minStartForFinish(c, advanceWork(cp, ES[p], lag), rem);
        if (v > logic) logic = v;
      }
      if (st === 1) { // started: start frozen, remaining work from max(data date, retained logic)
        const s = s0[i]; let rs = DD > logic ? DD : logic; if (s > rs) rs = s;
        const ef = rem > 0 ? addWork(c, rs, rem) : rs;
        ES[i] = s; S[i] = s; RS[i] = rs; REMD[i] = rem; EF[i] = ef; F[i] = ef;
        return;
      }
      let es = DD > logic ? DD : logic, fixed = 0, efFixed = 0;
      for (let k = cOff[i], e = cOff[i + 1]; k < e; k++) {
        const day = cDay[k];
        switch (cType[k]) {
          case 1: case 2: if (day > es) es = day; break; // SNET, SO
          case 3: case 4: { const v = d > 0 ? minStartForFinish(c, day, d) : day; if (v > es) es = v; break; } // FNET, FO
          case 5: es = day; break; // MSO
          case 6: es = d > 0 ? minStartForFinish(c, day, d) : day; fixed = 1; efFixed = day; break; // MFO
          default: break;
        }
      }
      const ef = fixed ? efFixed : addWork(c, es, d);
      ES[i] = es; EF[i] = ef; S[i] = d > 0 ? snapStart(c, es, d) : es; F[i] = ef; RS[i] = S[i]; REMD[i] = d;
    }
  }
  // one activity of the backward pass: reads the late dates of its successors and the makespan, writes its own
  function bwd(i: number, D: Int32Array): void {
    {
      const st = status[i];
      if (st === 2) { crit[i] = 0; return; }
      const c = cal[i], d = st === 1 ? REMD[i] : D[i];
      let lf = makespan;
      for (let k = sS[i], e = sS[i + 1]; k < e; k++) {
        const s = sA[k], t = sT[k], lag = -sL[k];
        if (t === 0) { const v = advanceWorkBack(c, status[s] === 1 ? RLS[s] : LS[s], lag); if (v < lf) lf = v; }
        else if (t === 1) { const v = addWorkBack(c, advanceWorkBack(c, status[s] === 1 ? RLS[s] : LS[s], lag), d); if (v < lf) lf = v; }
        else if (t === 2) { const v = advanceWorkBack(c, LF[s], lag); if (v < lf) lf = v; }
        else if (t === 3) { const v = addWorkBack(c, advanceWorkBack(c, LF[s], lag), d); if (v < lf) lf = v; }
      }
      if (st === 1) { // started: late start of the remaining work; float is finish float
        LF[i] = lf; RLS[i] = lsFromLf(c, lf, d); LS[i] = S[i];
        crit[i] = wdAt(c, lf) - wdAt(c, EF[i]) <= 0 ? 1 : 0;
        return;
      }
      let ls = lsFromLf(c, lf, d);
      for (let k = cOff[i], e = cOff[i + 1]; k < e; k++) {
        const day = cDay[k];
        switch (cType[k]) {
          case 7: case 2: if (day < ls) { ls = day; lf = d > 0 ? addWork(c, ls, d) : ls; } break; // SNLT, SO
          case 8: case 4: if (day < lf) { lf = day; ls = lsFromLf(c, lf, d); } break; // FNLT, FO
          case 5: ls = day; lf = d > 0 ? addWork(c, day, d) : day; break; // MSO
          case 6: lf = day; ls = lsFromLf(c, day, d); break; // MFO
          default: break;
        }
      }
      if (ls < 0 && !allowNeg) ls = 0; // legacy clamp; negative float only through date constraints
      LF[i] = lf; LS[i] = ls; RLS[i] = ls;
      crit[i] = wdAt(c, ls) - wdAt(c, ES[i]) <= 0 ? 1 : 0;
    }
  }
  function solve(D: Int32Array, REM: Int32Array): void {
    makespan = 0;
    for (let q = 0; q < n; q++) { const i = ord[q]; fwd(i, D, REM); if (EF[i] > makespan) makespan = EF[i]; }
    for (let q = n - 1; q >= 0; q--) bwd(ord[q], D);
  }

  // ---- SCH-014 incremental re-solve. After solve(), update(D, REM, changed) takes the new durations / remaining durations of the activities
  // listed in `changed` (indexes) and gives the arrays of a full solve of D / REM, touching only what the edit reaches: the forward pass walks
  // from the edited nodes along the successors for as long as an early date moves, the backward pass walks from every node the forward pass
  // recomputed along the predecessors for as long as a late date moves. Links, calendars, status and constraints must be unchanged (rebuild the
  // kernel for those). A makespan that moves seeds the whole backward pass, because every late finish starts from it: that is the worst case,
  // one incremental forward walk plus one full backward walk. Returns { fwd, bwd }: the nodes recomputed.
  const pos = new Int32Array(n); for (let q = 0; q < n; q++) pos[ord[q]] = q;
  const heap = new Int32Array(n), queued = new Uint8Array(n); let hn = 0; // min-heap of topological positions (backward: n-1-position); each node is queued once
  const push = (key: number, i: number): void => { if (queued[i]) return; queued[i] = 1; let c = hn++; while (c > 0) { const p = (c - 1) >> 1; if (heap[p] <= key) break; heap[c] = heap[p]; c = p; } heap[c] = key; };
  const pop = (): number => {
    const top = heap[0], last = heap[--hn]; let c = 0;
    for (;;) { let k = 2 * c + 1; if (k >= hn) break; if (k + 1 < hn && heap[k + 1] < heap[k]) k++; if (heap[k] >= last) break; heap[c] = heap[k]; c = k; }
    heap[c] = last; return top;
  };
  function update(D: Int32Array, REM: Int32Array, changed: Iterable<number>): { fwd: number; bwd: number } {
    let nf = 0, nb = 0;
    const touched: number[] = [];
    for (const i of changed) push(pos[i], i);
    while (hn) {
      const i = ord[pop()]; queued[i] = 0;
      const oES = ES[i], oEF = EF[i];
      fwd(i, D, REM); nf++; touched.push(i);
      if (ES[i] !== oES || EF[i] !== oEF) for (let k = sS[i], e = sS[i + 1]; k < e; k++) push(pos[sA[k]], sA[k]);
    }
    const before = makespan; makespan = 0;
    for (let i = 0; i < n; i++) if (EF[i] > makespan) makespan = EF[i];
    if (makespan !== before) for (let q = n - 1; q >= 0; q--) push(n - 1 - q, ord[q]);
    else for (const i of touched) push(n - 1 - pos[i], i);
    while (hn) {
      const i = ord[n - 1 - pop()]; queued[i] = 0;
      const oLS = LS[i], oLF = LF[i], oRLS = RLS[i];
      bwd(i, D); nb++;
      if (LS[i] !== oLS || LF[i] !== oLF || RLS[i] !== oRLS) for (let k = pS[i], e = pS[i + 1]; k < e; k++) push(n - 1 - pos[pA[k]], pA[k]);
    }
    return { fwd: nf, bwd: nb };
  }

  let flatCals: {
    wlOff: Uint32Array; wlData: Int32Array;
    fiOff: Uint32Array; fiData: Int32Array;
    ibOff: Uint32Array; ibData: Int32Array;
  } | null = null;
  function getFlatCals() {
    if (flatCals) return flatCals;
    const nc = WL.length;
    const wlOff = new Uint32Array(nc + 1), fiOff = new Uint32Array(nc + 1), ibOff = new Uint32Array(nc + 1);
    let wLen = 0, fLen = 0, iLen = 0;
    for (let c = 0; c < nc; c++) {
      wlOff[c] = wLen; wLen += WL[c].length;
      fiOff[c] = fLen; fLen += FI[c].length;
      ibOff[c] = iLen; iLen += IB[c].length;
    }
    wlOff[nc] = wLen; fiOff[nc] = fLen; ibOff[nc] = iLen;
    const wlData = new Int32Array(wLen), fiData = new Int32Array(fLen), ibData = new Int32Array(iLen);
    for (let c = 0; c < nc; c++) {
      wlData.set(WL[c], wlOff[c]);
      fiData.set(FI[c], fiOff[c]);
      ibData.set(IB[c], ibOff[c]);
    }
    flatCals = { wlOff, wlData, fiOff, fiData, ibOff, ibData };
    return flatCals;
  }

  function solveBatch(dBatch: Int32Array, remBatch: Int32Array, nIters: number): CpmKernelBatchResult {
    if (nIters > 0 && n > 0) {
      const fc = getFlatCals();
      const raw = wasmCpmKernelSolveBatch(
        ord, pS, pA, pT, pL, sS, sA, sT, sL,
        cal, status, s0, hasFin, actFin, cOff, cType, cDay,
        fc.wlOff, fc.wlData, fc.fiOff, fc.fiData, fc.ibOff, fc.ibData, HZ,
        DD, allowNeg, nIters, dBatch, remBatch,
      );
      if (raw) {
        const makespans = raw.slice(0, nIters);
        const critCounts = raw.slice(nIters, nIters + n);
        let pos = nIters + n;
        ES.set(raw.subarray(pos, pos + n)); pos += n;
        EF.set(raw.subarray(pos, pos + n)); pos += n;
        S.set(raw.subarray(pos, pos + n)); pos += n;
        F.set(raw.subarray(pos, pos + n)); pos += n;
        LS.set(raw.subarray(pos, pos + n)); pos += n;
        LF.set(raw.subarray(pos, pos + n)); pos += n;
        RLS.set(raw.subarray(pos, pos + n)); pos += n;
        for (let i = 0; i < n; i++) crit[i] = raw[pos + i];
        makespan = makespans[nIters - 1];
        return { makespans, critCounts };
      }
    }
    const makespans = new Int32Array(nIters);
    const critCounts = new Int32Array(n);
    for (let it = 0; it < nIters; it++) {
      const off = it * n;
      solve(dBatch.subarray(off, off + n), remBatch.subarray(off, off + n));
      makespans[it] = makespan;
      for (let i = 0; i < n; i++) critCounts[i] += crit[i];
    }
    return { makespans, critCounts };
  }

  return { ok: true, solve, solveBatch, update, ES, EF, S, F, LS, LF, RLS, crit, n, order: ord, get makespan() { return makespan; } };
}
