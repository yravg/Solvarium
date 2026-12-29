// The SDPM Layout float set of an activity, from its early / late dates (analysis/parity/timeCpm.js, profile 'spider').
import { mainWbsCode } from '../../workspace/logic/wbsCodes.js';
import { posHeap } from '../../engine/posHeap.ts';
import { engineApi } from '../../engine/engineApi.js';
import {
  wasmSpiderSummaryUnion,
  wasmSpiderTopoOrder,
  wasmSpiderWorkDaysBatch,
} from '../../engine/analysisWasmBridge.ts';

type AnyRecord = Record<string, any>;

export interface SpiderFloatRow {
  i: number;
  code: string;
  name: string;
  hammock: boolean;
  milestone: boolean;
  tf: number;
  finFloat: number;
  tfH: number;
  tfD: number;
  finFloatH: number;
  finFloatD: number;
  free: number | null;
  freeH: number | null;
  freeD: number | null;
  freeBy?: { FS: number | null; SS: number | null; FF: number | null; SF: number | null };
  flexStart: number | null;
  flexStartH: number | null;
  flexStartD: number | null;
  flexFin: number | null;
  flexFinH: number | null;
  flexFinD: number | null;
  super: number | null;
  superH: number | null;
  superD: number | null;
  superOwn: number | null;
  superOwnH: number | null;
  superOwnD: number | null;
  critical: boolean;
  critType: 'M' | 'P' | null;
  lite?: boolean;
  backward?: boolean;
  withoutFloat?: boolean;
  numDays: number;
  reservNumDays: number | null;
  reservFinNumDays: number | null;
}

export interface SpiderFloatSetResult {
  rows: Array<SpiderFloatRow | null>;
  finish: number;
  st?: { SLF: Array<number | null>; NLF: Array<number | null> };
}

export interface SpiderSummaryResult {
  n: number;
  ES: number;
  EF: number;
  LS: number | null;
  LF: number | null;
  durPlan: number;
  durPlanH: number;
  durPlanD: number;
  numDays: number;
  reservH: number | null;
  reservD: number | null;
}

export interface SpiderWbsSummaryRow {
  code: string;
  name: string;
  level: number;
  bsc: string | null;
  summary: SpiderSummaryResult | null;
}

const DAY = 86400000;
const CRIT_H = 0.01;

function workDays(cal: AnyRecord, a: number, b: number): number {
  if (!(b > a)) return 0;
  const S: ArrayLike<number> = cal.starts, E: ArrayLike<number> = cal.ends;
  let lo = 0, hi = S.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (E[m] <= a) lo = m + 1; else hi = m; }
  let kk = lo; { let l2 = lo, h2 = S.length; while (l2 < h2) { const m = (l2 + h2) >> 1; if (S[m] < b) l2 = m + 1; else h2 = m; } kk = l2; }
  const dayLo = (k: number): number => Math.floor(Math.max(a, S[k]) / DAY);
  const dayHi = (k: number): number => Math.floor((Math.min(b, E[k]) - 1) / DAY);
  let n = 0, last: number | null = null;
  const seg = (k: number): void => { const d1 = dayLo(k), d2 = dayHi(k); if (d2 < d1 || !(Math.min(b, E[k]) > Math.max(a, S[k]))) return; n += d2 - d1 + 1 - (d1 === last ? 1 : 0); last = d2; };
  if (kk - lo <= 2) { for (let k = lo; k < kk; k++) seg(k); return n; }
  let D: Int32Array | undefined = cal._wdD;
  if (!D) { D = cal._wdD = new Int32Array(S.length); let c = 0, ld: number | null = null; for (let k = 0; k < S.length; k++) { const d1 = Math.floor(S[k] / DAY), d2 = Math.floor((E[k] - 1) / DAY); if (d2 >= d1) { c += d2 - d1 + 1 - (d1 === ld ? 1 : 0); ld = d2; } D[k] = c; } }
  seg(lo);
  const m1 = lo + 1, m2 = kk - 2;
  const f1 = Math.floor(S[m1] / DAY), l1 = Math.floor((E[m1 - 1] - 1) / DAY), shared = f1 === l1 ? 1 : 0;
  n += D[m2] - D[m1 - 1] + shared - (f1 === last ? 1 : 0); last = Math.floor((E[m2] - 1) / DAY);
  seg(kk - 1);
  return n;
}

function segmentsIn(cal: AnyRecord, a: number, b: number, out: Array<[number, number]>): void {
  let lo = 0, hi = cal.starts.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (cal.ends[m] <= a) lo = m + 1; else hi = m; }
  for (let k = lo; k < cal.starts.length && cal.starts[k] < b; k++) { const s = Math.max(a, cal.starts[k]), e = Math.min(b, cal.ends[k]); if (e > s) out.push([s, e]); }
}

export function workPerDay(cal: AnyRecord, a: number, b: number): Array<[number, number]> {
  if (!(b > a)) return [[Math.floor(a / DAY), 0]];
  const segs: Array<[number, number]> = [], out = new Map<number, number>();
  segmentsIn(cal, a, b, segs);
  for (const [s, e] of segs) for (let d = Math.floor(s / DAY); d <= Math.floor((e - 1) / DAY); d++) out.set(d, (out.get(d) || 0) + Math.min(e, (d + 1) * DAY) - Math.max(s, d * DAY));
  return out.size ? [...out].sort((x, y) => x[0] - y[0]) : [[Math.floor(a / DAY), 0]];
}

const meanDay = (net: AnyRecord, key: string, fallback = 8): number => {
  const m = net.calMeta && net.calMeta[key];
  return m && m.hoursPerDay > 0 ? m.hoursPerDay : fallback;
};

export function workDaysBatch(cal: AnyRecord, reqA: Float64Array, reqB: Float64Array): Int32Array {
  const q = Math.min(reqA.length, reqB.length);
  if (q === 0) return new Int32Array(0);
  if (engineApi.enabled()) {
    const sArr = cal.starts instanceof Float64Array ? cal.starts : Float64Array.from(cal.starts);
    const eArr = cal.ends instanceof Float64Array ? cal.ends : Float64Array.from(cal.ends);
    const wRes = wasmSpiderWorkDaysBatch(sArr, eArr, reqA, reqB);
    if (wRes) return wRes;
  }
  const out = new Int32Array(q);
  for (let i = 0; i < q; i++) out[i] = workDays(cal, reqA[i], reqB[i]);
  return out;
}

export function orderOf(n: number, links: Array<{ from: number; to: number }>): number[] | null {
  if (n > 0 && engineApi.enabled()) {
    const m = links.length;
    const fromIdx = new Uint32Array(m);
    const toIdx = new Uint32Array(m);
    for (let k = 0; k < m; k++) {
      fromIdx[k] = links[k].from;
      toIdx[k] = links[k].to;
    }
    const wRes = wasmSpiderTopoOrder(n, fromIdx, toIdx);
    if (wRes) return wRes.length === n ? Array.from(wRes) : null;
  }
  const indeg = new Int32Array(n), succ: number[][] = Array.from({ length: n }, () => []);
  for (const l of links) { succ[l.from].push(l.to); indeg[l.to]++; }
  const q: number[] = [], out: number[] = [];
  for (let i = 0; i < n; i++) if (!indeg[i]) q.push(i);
  for (let h = 0; h < q.length; h++) { const x = q[h]; out.push(x); for (const s of succ[x]) if (--indeg[s] === 0) q.push(s); }
  return out.length === n ? out : null;
}

export function spiderFloatSet(net: AnyRecord, base: AnyRecord, inc: AnyRecord | null = null): SpiderFloatSetResult {
  const { tasks, cals } = net, o = net.options || {}, n: number = tasks.length;
  const lite = o.withoutFloat === true;
  const U = 3600000 / net.unit;
  const { ES, EF, LS, LF, finish } = base;
  const durOf = (i: number): number => (base.dur && i in base.dur ? base.dur[i] : tasks[i].dur) || 0;
  const eff = (i: number): AnyRecord => cals[tasks[i].cal];
  const plain = (i: number): AnyRecord => cals[tasks[i].plainCal || tasks[i].cal];
  const lagCal = (l: AnyRecord): AnyRecord => (l.cal && cals[l.cal]) || cals[o.projCal] || eff(l.from);
  const shift = (v: number, lag: number, c: AnyRecord): number => (lag ? c.add(v, lag, false) : v);
  const ham = (i: number): boolean => tasks[i].type === 'hammock';
  const has = (i: number): boolean => ES[i] != null && EF[i] != null && LS[i] != null && LF[i] != null;
  const dir = (i: number, type: string): number | null => { for (const k of tasks[i].cstr || []) if (k.type === type && k.t != null) return k.t; return null; };
  const succ: AnyRecord[][] = Array.from({ length: n }, () => []), pred: AnyRecord[][] = Array.from({ length: n }, () => []);
  const live: AnyRecord[] = net.links.filter((l: AnyRecord) => !ham(l.from) && !ham(l.to) && ES[l.from] != null && ES[l.to] != null);
  for (const l of live) { succ[l.from].push(l); pred[l.to].push(l); }
  const ord = lite ? [] : orderOf(n, live as Array<{ from: number; to: number }>), order = ord || Array.from({ length: n }, (_, i) => i);
  const useInc = !!(inc && inc.rows && inc.st && ord && !lite && !base.dur && !base.es0 && inc.prevFinish === finish);

  const SLF: Array<number | null> = useInc ? inc.st.SLF.slice() : new Array(n).fill(null);
  const NLF: Array<number | null> = useInc ? inc.st.NLF.slice() : new Array(n).fill(null);
  const slfNode = (i: number): void => {
    if (ham(i) || !has(i)) { SLF[i] = NLF[i] = null; return; }
    const pc = plain(i), fin = (v: number): number => pc.snapFinish(v);
    let a: number = finish, b: number = finish;
    const fd = dir(i, 'CS_MEOB'); if (fd != null) { a = Math.min(a, fd); b = Math.min(b, fd); }
    for (const l of succ[i]) {
      const s: number = l.to; if (SLF[s] == null) continue;
      const lc = lagCal(l);
      if (l.type === 'FS') { const v = fin(shift(LS[s], -l.lag, lc)); a = Math.min(a, v); b = Math.min(b, v); }
      else if (l.type === 'FF') { a = Math.min(a, fin(shift(SLF[s]!, -l.lag, lc))); b = Math.min(b, fin(shift(LF[s], -l.lag, lc))); }
    }
    SLF[i] = a; NLF[i] = b;
  };
  const dirtyRows = useInc ? new Set<number>() : null;
  if (!useInc) for (let k = order.length - 1; k >= 0; k--) slfNode(order[k]);
  else {
    const P0 = inc.prev, M: number[] = [];
    for (let i = 0; i < n; i++) if (ES[i] !== P0.ES[i] || EF[i] !== P0.EF[i] || LS[i] !== P0.LS[i] || LF[i] !== P0.LF[i]) M.push(i);
    const late = new Uint8Array(n), touch = new Set<number>([...inc.changed, ...inc.ends, ...M]);
    for (const i of M) if (LS[i] !== P0.LS[i] || LF[i] !== P0.LF[i]) late[i] = 1;
    const posF = new Int32Array(n); order.forEach((x, k) => { posF[x] = k; });
    const heap = posHeap(-1) as { size: number; push: (v: number) => void; pop: () => number };
    const queued = new Uint8Array(n), mark = (i: number): void => { if (!queued[i]) { queued[i] = 1; heap.push(posF[i]); } };
    for (const i of touch) { mark(i); dirtyRows!.add(i); }
    while (heap.size) {
      const i = order[heap.pop()], a = SLF[i], b = NLF[i];
      slfNode(i);
      const moved = SLF[i] !== a || NLF[i] !== b;
      if (moved) dirtyRows!.add(i);
      if (moved || late[i]) for (const l of pred[i]) mark(l.from);
    }
    for (const i of M) { for (const l of succ[i]) dirtyRows!.add(l.to); for (const l of pred[i]) dirtyRows!.add(l.from); }
  }

  const volStretch = (i: number, pc: AnyRecord, at: Array<number | null>): number | null => {
    if (!succ[i].length || succ[i].some((l) => l.type !== 'SS')) return null;
    let m: number | null = null;
    for (const l of succ[i]) {
      if (!(l.volK > 0) || at[l.to] == null) continue;
      const v = (pc.idx(at[l.to]) - pc.idx(shift(ES[i], l.lag, lagCal(l)))) / l.volK;
      m = m == null ? v : Math.min(m, v);
    }
    return m;
  };
  const capBy = (v: number, m: number | null): number => (m == null ? v : Math.min(v, m));
  const buildRow = (i: number): SpiderFloatRow => {
    const t = tasks[i], ec = eff(i), pc = plain(i), isHam = ham(i), isMs = !isHam && durOf(i) <= 0;
    const effDay = meanDay(net, t.cal), plainDay = meanDay(net, t.plainCal || t.cal);
    const row = { i, code: t.code, name: t.name, hammock: isHam, milestone: isMs } as SpiderFloatRow;
    row.tf = ec.idx(LS[i]) - ec.idx(ES[i]);
    row.finFloat = ec.idx(LF[i]) - ec.idx(EF[i]);
    const H = (u: number): number => u / U;
    if (lite) {
      row.tfH = H(row.tf); row.tfD = row.tfH / effDay; row.finFloatH = H(row.finFloat); row.finFloatD = row.finFloatH / effDay;
      row.critical = row.tf <= (o.criticalUnits != null ? o.criticalUnits : Math.floor(CRIT_H * U + 1e-9));
      row.critType = null; row.lite = true;
      for (const k of ['free', 'flexStart', 'flexFin', 'super', 'superOwn'] as const) {
        (row as AnyRecord)[k] = (row as AnyRecord)[k + 'H'] = (row as AnyRecord)[k + 'D'] = null;
      }
      row.numDays = isMs ? 0 : workDays(ec, ES[i], EF[i]); row.reservNumDays = row.reservFinNumDays = null;
      return row;
    }
    const by: Record<'FS' | 'SS' | 'FF' | 'SF', number | null> = { FS: null, SS: null, FF: null, SF: null };
    let free: number | null = null;
    if (!isHam) {
      for (const l of succ[i]) {
        const early = l.type === 'FS' || l.type === 'FF' ? EF[i] : ES[i];
        const req = shift(early, l.lag, lagCal(l));
        const v: number = pc.idx(l.type === 'FS' || l.type === 'SS' ? ES[l.to] : EF[l.to]) - pc.idx(req);
        const lt = l.type as 'FS' | 'SS' | 'FF' | 'SF';
        by[lt] = by[lt] == null ? v : Math.min(by[lt]!, v);
        free = free == null ? v : Math.min(free, v);
      }
    }
    if (free == null) free = pc.idx(finish) - pc.idx(EF[i]);
    const fdir = dir(i, 'CS_MEOB');
    if (fdir != null) free = Math.min(free!, pc.idx(fdir) - pc.idx(EF[i]));
    row.free = Math.max(0, Math.min(free!, row.tf));
    row.freeBy = { FS: by.FS == null ? null : by.FS / U, SS: by.SS == null ? null : by.SS / U, FF: by.FF == null ? null : by.FF / U, SF: by.SF == null ? null : by.SF / U };
    if (isHam) {
      const v: number = pc.idx(finish) - pc.idx(EF[i]);
      row.super = row.superOwn = row.flexFin = row.flexStart = v;
    } else if (isMs && String(t.spider ? t.spider.dph : 'Milestone') !== 'Duration') {
      row.super = row.superOwn = row.flexFin = succ[i].length || pred[i].length ? 0 : pc.idx(finish) - pc.idx(EF[i]);
      row.flexStart = 0;
    } else {
      const lateRoom = volStretch(i, pc, LS);
      row.super = capBy(pc.idx(SLF[i]) - pc.idx(EF[i]), lateRoom);
      row.superOwn = capBy(pc.idx(NLF[i]) - pc.idx(EF[i]), lateRoom);
      let f: number | null = null;
      for (const l of succ[i]) {
        if (l.type !== 'FS' && l.type !== 'FF') continue;
        const v: number = pc.idx(l.type === 'FS' ? ES[l.to] : EF[l.to]) - pc.idx(shift(EF[i], l.lag, lagCal(l)));
        f = f == null ? v : Math.min(f, v);
      }
      row.flexFin = capBy(f == null ? pc.idx(finish) - pc.idx(EF[i]) : f, volStretch(i, pc, ES));
      let g: number | null = null;
      for (const l of pred[i]) {
        if (l.type !== 'FS' && l.type !== 'SS') continue;
        const v = shift(l.type === 'FS' ? EF[l.from] : ES[l.from], l.lag, lagCal(l));
        g = g == null ? v : Math.max(g, v);
      }
      if (g == null && pred[i].length && net.dataDate != null) g = net.dataDate;
      if (g == null && base.es0 && base.es0[i] != null) g = base.es0[i];
      row.flexStart = g == null ? 0 : Math.max(0, pc.idx(ES[i]) - pc.idx(g));
    }
    row.tfH = H(row.tf); row.tfD = row.tfH / effDay;
    row.finFloatH = H(row.finFloat); row.finFloatD = row.finFloatH / effDay;
    row.freeH = H(row.free); row.freeD = row.freeH / plainDay; row.flexStartH = H(row.flexStart); row.flexStartD = row.flexStartH / plainDay; row.flexFinH = H(row.flexFin); row.flexFinD = row.flexFinH / plainDay;
    row.superH = H(row.super); row.superD = row.superH / plainDay; row.superOwnH = H(row.superOwn); row.superOwnD = row.superOwnH / plainDay;
    row.critical = row.tf <= (o.criticalUnits != null ? o.criticalUnits : Math.floor(CRIT_H * U + 1e-9)) && !(isHam && o.hammockCritical === false);
    row.critType = row.critical && !isHam ? (row.tf < 0 ? 'M' : 'P') : null;
    row.numDays = isMs ? 0 : workDays(ec, ES[i], EF[i]);
    row.reservNumDays = row.tf > 0 ? workDays(ec, ES[i], LS[i]) : 0;
    row.reservFinNumDays = row.finFloat > 0 ? workDays(ec, EF[i], LF[i]) : 0;
    return row;
  };
  let rows: Array<SpiderFloatRow | null>;
  if (!useInc) { rows = new Array(n).fill(null); for (let i = 0; i < n; i++) if (has(i)) rows[i] = buildRow(i); }
  else { rows = inc.rows.slice(); for (const i of dirtyRows!) rows[i] = has(i) ? buildRow(i) : null; }
  const out: SpiderFloatSetResult = { rows, finish };
  if (!lite) Object.defineProperty(out, 'st', { value: { SLF, NLF } });
  return out;
}

const LITE_BLANK = ['f_ReservNumDays', 'f_ReservFinNumDays', 'ReservSuperH', 'ReservSuperD', 'f_ReservSuperNegH', 'f_ReservSuperNegD', 'f_ReservNegFinH', 'f_ReservNegFinD', 'f_ReservNegStartH', 'f_ReservNegStartD',
  'f_FreeReservH', 'f_FreeReservD', 'f_FlexFinH', 'f_FlexFinD', 'f_FlexStartH', 'f_FlexStartD', 'f_CritType'];
export function spiderExportFields(r: SpiderFloatRow | null | undefined): Record<string, number | string | null> | null {
  if (!r) return null;
  const pos = (x: number | null): number => Math.max(0, x || 0);
  const sg = (x: number): number => (r.backward && x >= 0 ? 0 : x);
  if (r.lite) return { ...Object.fromEntries(LITE_BLANK.map((k) => [k, ''])), Reserv: pos(r.tfH), ReservD: pos(r.tfD), ReservFinH: pos(r.finFloatH), ReservFinD: pos(r.finFloatD), f_Critical: r.critical ? '1' : '', NumDays: r.numDays };
  const x: Record<string, number | string | null> = {
    Reserv: pos(r.tfH), ReservD: pos(r.tfD), f_ReservNumDays: r.reservNumDays,
    ReservFinH: pos(r.finFloatH), ReservFinD: pos(r.finFloatD), f_ReservFinNumDays: r.reservFinNumDays,
    ReservSuperH: pos(r.superH), ReservSuperD: pos(r.superD),
    f_ReservSuperNegH: r.superOwnH, f_ReservSuperNegD: r.superOwnD,
    f_ReservNegFinH: sg(r.finFloatH), f_ReservNegFinD: sg(r.finFloatD), f_ReservNegStartH: r.hammock ? 0 : sg(r.tfH), f_ReservNegStartD: r.hammock ? 0 : sg(r.tfD),
    f_FreeReservH: r.freeH, f_FreeReservD: r.freeD,
    f_FlexFinH: pos(r.flexFinH), f_FlexFinD: pos(r.flexFinD), f_FlexStartH: pos(r.flexStartH), f_FlexStartD: pos(r.flexStartD),
    f_Critical: r.critical ? '1' : '', f_CritType: r.critType || '', NumDays: r.numDays,
  };
  if (r.hammock) x.ReservSuperD = x.f_ReservSuperNegD = x.f_FlexStartD = x.f_FlexFinD = '';
  if (r.withoutFloat) for (const k of Object.keys(x)) if (/^(ReservSuper|f_ReservSuperNeg|f_ReservNeg|f_FreeReserv|f_Flex)/.test(k) || k === 'f_CritType') x[k] = null;
  return x;
}

export function mergeSegmentsSummary(segs: Array<[number, number]>, extraDays: number[] = []): { total: number; numDays: number } {
  if (engineApi.enabled()) {
    const n = segs.length;
    const sArr = new Float64Array(n);
    const eArr = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      sArr[i] = segs[i][0];
      eArr[i] = segs[i][1];
    }
    const dArr = Int32Array.from(extraDays);
    const wRes = wasmSpiderSummaryUnion(sArr, eArr, dArr);
    if (wRes) return { total: wRes[0], numDays: Math.round(wRes[1]) };
  }

  const days = new Set<number>(extraDays);
  const sorted = segs.slice().sort((x, y) => x[0] - y[0]);
  let total = 0, cs: number | null = null, ce: number | null = null;
  const flush = (): void => { if (cs == null || ce == null) return; total += ce - cs; for (let d = Math.floor(cs / DAY); d <= Math.floor((ce - 1) / DAY); d++) days.add(d); };
  for (const [s, e] of sorted) { if (cs == null) { cs = s; ce = e; } else if (s <= ce!) ce = Math.max(ce!, e); else { flush(); cs = s; ce = e; } }
  flush();
  return { total, numDays: days.size };
}

export function spiderSummary(net: AnyRecord, base: AnyRecord, idxs?: number[] | null): SpiderSummaryResult | null {
  const { tasks, cals } = net, o = net.options || {}, U = 3600000 / net.unit;
  const { ES, EF, LS, LF } = base;
  const list = (idxs || (tasks as unknown[]).map((_, i) => i)).filter((i) => ES[i] != null && EF[i] != null && tasks[i].status !== 'Complete');
  if (!list.length) return null;
  const segs: Array<[number, number]> = [], extraDays: number[] = [];
  for (const i of list) {
    if (EF[i] > ES[i]) segmentsIn(cals[tasks[i].cal], ES[i], EF[i], segs);
    else extraDays.push(Math.floor(ES[i] / DAY));
  }
  const { total, numDays } = mergeSegmentsSummary(segs, extraDays);
  const pk = o.projCal, pc = cals[pk], projDay = meanDay(net, pk);
  const es = Math.min(...list.map((i) => ES[i])), ef = Math.max(...list.map((i) => EF[i]));
  const withLate = list.filter((i) => LS[i] != null && LF[i] != null);
  const ls = withLate.length ? Math.min(...withLate.map((i) => LS[i])) : null;
  const lf = withLate.length ? Math.max(...withLate.map((i) => LF[i])) : null;
  const durPlanH = total / 3600000;
  const reservH = ls != null && pc ? (pc.idx(ls) - pc.idx(es)) / U : null;
  return {
    n: list.length, ES: es, EF: ef, LS: ls, LF: lf,
    durPlan: total / net.unit, durPlanH, durPlanD: durPlanH / projDay, numDays,
    reservH, reservD: reservH == null ? null : reservH / projDay,
  };
}

export function wbsSummaries(net: AnyRecord, base: AnyRecord, source: AnyRecord | null | undefined): SpiderWbsSummaryRow[] {
  if (!source || !Array.isArray(source.wbsCont) || !source.wbsCont.length) return [];
  const struct = mainWbsCode(source);
  const rows: AnyRecord[] = source.wbsCont.filter((w: AnyRecord) => String(w.StructCode) === struct);
  const idx = new Map<string, number>(net.tasks.map((t: AnyRecord, i: number) => [t.code, i]));
  const own: Record<string, string[]> = {};
  for (const ob of source.wbsObjects || []) if (String(ob.StructCode) === struct) (own[String(ob.ParentCode)] = own[String(ob.ParentCode)] || []).push(String(ob.ObjCode));
  const byBsc = rows.every((w) => w.BSC !== undefined && w.BSC !== '');
  const under = (w: AnyRecord, k: number): boolean => {
    if (byBsc) { const b = String(w.BSC); return rows[k] === w || b === '0' || String(rows[k].BSC).startsWith(b + '.'); }
    return false;
  };
  const out: SpiderWbsSummaryRow[] = [];
  rows.forEach((w, j) => {
    let nodes: AnyRecord[];
    if (byBsc) nodes = rows.filter((_, k) => under(w, k));
    else { nodes = [w]; for (let k = j + 1; k < rows.length && +rows[k].Level > +w.Level; k++) nodes.push(rows[k]); }
    const members = [...new Set(nodes.flatMap((x) => (own[String(x.Code)] || []).map((c) => idx.get(c)).filter((v): v is number => v != null)))];
    const s = members.length ? spiderSummary(net, base, members) : null;
    out.push({ code: String(w.Code), name: String(w.Name || w.Code), level: +w.Level || 1, bsc: w.BSC === undefined ? null : String(w.BSC), summary: s });
  });
  return out;
}
