// P6 certificates: values P6 stored that no calculation over the file's own inputs can give, proven from other values P6 stored in the same file.
//   p6Certificates(net) -> { cert: Map(task index -> Map(field -> class)), counts: { class: activities } }
//   A field of an activity is certified only when the stored data contradicts itself; the gates (scripts/test-p6-golden.mjs, the parity reason)
//   then score equal / (compared - certified mismatches). Never a list of IDs: every class is a test on the stored values.
//
// The link dates P6 stores on each relationship (TASKPRED) are what the proofs read, on the successor's / predecessor's own calendar:
//   aref = the early start the link gives its successor (FS / SS: predecessor date + lag; FF / SF: the finish date less the successor's duration).
//   arls = the late date the link gives its predecessor: FS / FF its late finish; SS / SF its late start less its remaining duration.
// Measured on every reference file (62 projects that pass the preconditions): P6's stored early start is the latest of the data date and the
// arefs of its links, and its stored late finish / start is never later than a link's arls, except on the activities the classes below name.
//   early     a not-started activity without a start-side constraint whose stored early start is later than the data date and every aref of its
//             links: no input of the file gives that date (it came from a schedule of another project's activities the file does not hold).
//   late      an activity without a late-side constraint whose stored late dates are earlier than every limit P6 stored: each link's arls and the
//             project's stored finish (scd_end_date, the late pass's start for an open end): no input gives them.
//   link      an activity whose stored late date is later than the arls P6 stored for one of its own relationships (retained logic, no mandatory
//             constraint): P6's own late pass never leaves a link's limit, so the late dates and the link were not written by the same calculation.
//   chain     an activity whose link to a link-certified successor, with that successor held inside its own links' limits, bounds this
//             activity below its stored late date: the stored value needs the contradicted one.
//   calendar  an activity on a calendar that some activity of the project has a stored date strictly inside the non-working time of: P6 places
//             every date on working time or a shift boundary, so the calendar in the file is not the one the dates were scheduled on.
//   derived   an activity whose stored early start (late date) equals only arefs (arls) of links from (to) certified activities: the value was
//             computed from a certified one, so it inherits that certificate.

export type CertClass = 'early' | 'late' | 'link' | 'chain' | 'calendar' | 'derived';
import { wasmParityCertifyFixedpoint } from '../../engine/analysisWasmBridge.ts';
export type CertField = 'ES' | 'EF' | 'LS' | 'LF' | 'TF' | 'FF';

export interface CertCalendar {
  idx: (ms: number) => number;
  snapBack: (ms: number) => number;
}

export interface CertLink {
  from: number;
  to: number;
  type: 'FS' | 'SS' | 'FF' | 'SF' | string;
  lag: number;
  aref?: number | null;
  arls?: number | null;
}

export interface CertTaskP6 {
  ES?: number | null;
  EF?: number | null;
  LS?: number | null;
  LF?: number | null;
  TF?: number | null;
  FF?: number | null;
}

export interface CertTask {
  type?: string;
  status?: string;
  cal: string;
  dur: number;
  p6?: CertTaskP6 | null;
  expEnd?: number | null;
  extES?: number | null;
  extRef?: Array<{ aref?: number | null }>;
  extRls?: Array<{ arls?: number | null; type?: string }>;
  cstr: Array<{ type: string }>;
}

export interface CertNetwork {
  tasks: CertTask[];
  links: CertLink[];
  cals: Record<string, CertCalendar>;
  dataDate: number;
  options?: {
    progress?: string;
    planStart?: number | null;
    projectEnd?: number | null;
    lagCal?: string;
  };
  info?: { scdEnd?: number | null } | null;
}

export interface P6CertificatesResult {
  cert: Map<number, Map<CertField, CertClass>>;
  counts: Partial<Record<CertClass, number>>;
}

const NOT_START = new Set(['CS_MSOB', 'CS_MEOB']); // late-side only: no effect on the early dates
const NOT_LATE = new Set(['CS_MSOA', 'CS_MEOA', 'CS_ALAP']); // early-side only: no effect on the late dates
const FIELDS: Record<'early' | 'late' | 'calendar', readonly CertField[]> = {
  early: ['ES', 'EF', 'TF', 'FF'],
  late: ['LS', 'LF', 'TF'],
  calendar: ['ES', 'EF', 'LS', 'LF', 'TF', 'FF'],
};

export function p6Certificates(net: CertNetwork): P6CertificatesResult {
  const tasks = net.tasks, n = tasks.length, dd = net.dataDate, o = net.options || {};
  const cert = new Map<number, Map<CertField, CertClass>>(), counts: Partial<Record<CertClass, number>> = {};
  const mark = (i: number, cls: CertClass, fields: readonly CertField[]): boolean => {
    const m = cert.get(i) || new Map<CertField, CertClass>(); let added = false;
    for (const f of fields) if (!m.has(f)) { m.set(f, cls); added = true; }
    if (added) { cert.set(i, m); counts[cls] = (counts[cls] || 0) + 1; }
    return added;
  };
  const pred: CertLink[][] = Array.from({ length: n }, () => []);
  const succ: CertLink[][] = Array.from({ length: n }, () => []);
  const summary = (t: CertTask): boolean => t.type === 'loe' || t.type === 'wbs';
  for (const l of net.links) if (!summary(tasks[l.from]) && !summary(tasks[l.to])) { pred[l.to].push(l); succ[l.from].push(l); } // a level of effort / WBS summary never limits its neighbours
  const live = (t: CertTask): boolean => !summary(t) && t.status !== 'Complete' && !!t.p6;
  // under retained logic P6 also stores late dates on a completed activity its unfinished predecessors push (zero remaining work)
  const lateCarrier = (t: CertTask): boolean => live(t) || (!summary(t) && t.status === 'Complete' && !!t.p6 && t.p6.LS != null && o.progress === 'Retained logic');
  const cal = (i: number): CertCalendar => net.cals[tasks[i].cal];
  // the late value a link limits, on the predecessor's calendar: [stored idx, limit idx]
  const lateVs = (i: number, l: { type?: string; arls?: number | null }): [number, number] | null => {
    const t = tasks[i], c = cal(i), p = t.p6!;
    if (l.arls == null) return null;
    if (l.type === 'FS' || l.type === 'FF') return p.LF == null ? null : [c.idx(p.LF), c.idx(l.arls)];
    const d = t.status === 'Complete' ? 0 : t.dur;
    return t.status === 'Active' ? (p.LF == null ? null : [c.idx(p.LF), c.idx(l.arls) + 2 * d]) : (p.LS == null ? null : [c.idx(p.LS), c.idx(l.arls) + d]);
  };
  const outs = (i: number): Array<{ type?: string; arls?: number | null }> => [...succ[i].filter(l => l.arls != null), ...(tasks[i].extRls || []).filter(x => x.arls != null)];

  const staleCal = new Set<string>();
  for (const t of tasks) if (live(t) && (['ES', 'EF', 'LS', 'LF'] as const).some(f => t.p6![f] != null && net.cals[t.cal].snapBack(t.p6![f]!) !== t.p6![f])) staleCal.add(t.cal);

  if (n > 0) {
    const liveA = new Uint8Array(n), lateA = new Uint8Array(n), stA = new Uint8Array(n);
    const expA = new Uint8Array(n), nsOk = new Uint8Array(n), nlOk = new Uint8Array(n);
    const mandA = new Uint8Array(n), staleA = new Uint8Array(n);
    const ddIdx = new Float64Array(n), esIdx = new Float64Array(n), lsIdx = new Float64Array(n), lfIdx = new Float64Array(n);
    const durA = new Float64Array(n), maxInIdx = new Float64Array(n), finLimIdx = new Float64Array(n);
    const extRefEqEs = new Uint8Array(n), extRlsEqLf = new Uint8Array(n), finEqLf = new Uint8Array(n);
    const extRlsAllHave = new Uint8Array(n), extRlsAllLt = new Uint8Array(n);
    const predOff = new Uint32Array(n + 1), succOff = new Uint32Array(n + 1);
    const pFrom: number[] = [], pAref: number[] = [];
    const sTo: number[] = [], sType: number[] = [], sArls: number[] = [], sSame: number[] = [], sLag: number[] = [];
    const hasScd = net.info && net.info.scdEnd != null ? 1 : 0;
    const scdMin = hasScd ? Math.min(net.info!.scdEnd!, o.projectEnd ?? Infinity) : NaN;
    for (let i = 0; i < n; i++) {
      const t = tasks[i], c = cal(i), p = t.p6;
      liveA[i] = live(t) ? 1 : 0;
      lateA[i] = lateCarrier(t) ? 1 : 0;
      stA[i] = t.status === 'Complete' ? 2 : t.status === 'Active' ? 1 : 0;
      expA[i] = t.expEnd != null ? 1 : 0;
      nsOk[i] = t.cstr.every(k => NOT_START.has(k.type)) ? 1 : 0;
      nlOk[i] = t.cstr.every(k => NOT_LATE.has(k.type)) ? 1 : 0;
      mandA[i] = t.cstr.some(k => /MAND/.test(k.type)) ? 1 : 0;
      staleA[i] = staleCal.has(t.cal) ? 1 : 0;
      durA[i] = t.dur;
      if (c && lateA[i]) {
        ddIdx[i] = c.idx(dd);
        esIdx[i] = p && p.ES != null ? c.idx(p.ES) : NaN;
        lsIdx[i] = p && p.LS != null ? c.idx(p.LS) : NaN;
        lfIdx[i] = p && p.LF != null ? c.idx(p.LF) : NaN;
        const ins = [dd, o.planStart, t.extES, ...(t.extRef || []).map(x => x.aref)].filter((v): v is number => v != null);
        maxInIdx[i] = ins.length ? Math.max(...ins.map(v => c.idx(v))) : -Infinity;
        finLimIdx[i] = hasScd ? c.idx(scdMin) : NaN;
        extRefEqEs[i] = p && p.ES != null && (t.extRef || []).some(x => x.aref != null && c.idx(x.aref) === esIdx[i]) ? 1 : 0;
        extRlsEqLf[i] = p && p.LF != null && (t.extRls || []).some(x => x.arls != null && c.idx(x.arls) === lfIdx[i]) ? 1 : 0;
        finEqLf[i] = p && p.LF != null && [net.info && net.info.scdEnd, o.projectEnd].some(v => v != null && c.idx(v) === lfIdx[i]) ? 1 : 0;
        const ers = t.extRls || [];
        extRlsAllHave[i] = ers.every(x => x.arls != null) ? 1 : 0;
        extRlsAllLt[i] = ers.every(x => { const v = lateVs(i, x); return !!v && v[0] < v[1]; }) ? 1 : 0;
      } else {
        ddIdx[i] = NaN; esIdx[i] = NaN; lsIdx[i] = NaN; lfIdx[i] = NaN; maxInIdx[i] = NaN; finLimIdx[i] = NaN;
      }
      for (const l of pred[i]) { pFrom.push(l.from); pAref.push(c && l.aref != null ? c.idx(l.aref) : NaN); }
      predOff[i + 1] = pFrom.length;
      for (const l of succ[i]) {
        sTo.push(l.to);
        sType.push(l.type === 'FS' ? 0 : l.type === 'SS' ? 1 : l.type === 'FF' ? 2 : 3);
        sArls.push(c && l.arls != null ? c.idx(l.arls) : NaN);
        sSame.push(tasks[l.to].cal === t.cal ? 1 : 0);
        sLag.push(l.lag);
      }
      succOff[i + 1] = sTo.length;
    }
    const raw = wasmParityCertifyFixedpoint(
      n, liveA, lateA, stA, expA, nsOk, nlOk, mandA, staleA,
      ddIdx, esIdx, lsIdx, lfIdx, durA, maxInIdx, finLimIdx,
      hasScd, o.progress === 'Retained logic' ? 1 : 0,
      predOff, Uint32Array.from(pFrom), Float64Array.from(pAref),
      succOff, Uint32Array.from(sTo), Uint8Array.from(sType), Float64Array.from(sArls), Uint8Array.from(sSame), Float64Array.from(sLag),
      o.lagCal === 'rcal_24hr' || o.lagCal === 'rcal_Project' ? 1 : 0,
      extRefEqEs, extRlsEqLf, finEqLf, extRlsAllHave, extRlsAllLt,
    );
    if (raw) {
      const CLS: readonly CertClass[] = ['early', 'late', 'link', 'chain', 'calendar', 'derived'];
      const FLDS: readonly CertField[] = ['ES', 'EF', 'LS', 'LF', 'TF', 'FF'];
      for (let i = 0; i < n; i++) {
        let m: Map<CertField, CertClass> | null = null;
        for (let f = 0; f < 6; f++) {
          const cCode = raw[i * 6 + f];
          if (cCode > 0 && cCode <= 6) {
            if (!m) { m = new Map(); cert.set(i, m); }
            m.set(FLDS[f], CLS[cCode - 1]);
          }
        }
      }
      for (let k = 0; k < 6; k++) {
        const cnt = raw[n * 6 + k];
        if (cnt > 0) counts[CLS[k]] = cnt;
      }
      return { cert, counts };
    }
  }
  for (let i = 0; i < n; i++) {
    const t = tasks[i];
    if (!lateCarrier(t)) continue;
    const c = cal(i), p = t.p6!;
    if (!live(t)) { // a pushed completed activity: only its late dates
      if (succ[i].some(l => { if (l.arls == null) return false; const v = lateVs(i, l); return !!v && v[0] > v[1]; })) mark(i, 'link', FIELDS.late);
      continue;
    }
    if (staleCal.has(t.cal)) { mark(i, 'calendar', FIELDS.calendar); continue; }
    // early: no predecessor in the file and later than every input (data date, project start, the external links' dates)
    const ins = [dd, o.planStart, t.extES, ...(t.extRef || []).map(x => x.aref)].filter((v): v is number => v != null);
    if (t.status === 'NotStart' && !pred[i].length && p.ES != null && t.expEnd == null && t.cstr.every(k => NOT_START.has(k.type))
      && c.idx(p.ES) > Math.max(...ins.map(v => c.idx(v)))) mark(i, 'early', FIELDS.early);
    // link: later than one of its own links' limits
    if (o.progress === 'Retained logic' && !t.cstr.some(k => /MAND/.test(k.type))
      && succ[i].some(l => { if (l.arls == null) return false; const v = lateVs(i, l); return !!v && v[0] > v[1]; })) { mark(i, 'link', FIELDS.late); continue; }
    if (t.expEnd != null) continue;
    const ls = outs(i);
    // late: earlier than every limit (each link's arls and the project's stored finish)
    if (t.cstr.every(k => NOT_LATE.has(k.type)) && net.info && net.info.scdEnd != null && ls.length === succ[i].length + (t.extRls || []).length) {
      const vs = ls.map(l => lateVs(i, l)), fin = p.LF != null ? [c.idx(p.LF), c.idx(Math.min(net.info.scdEnd, o.projectEnd ?? Infinity))] : null;
      if (fin && vs.every(v => !!v && v[0] < v[1]) && fin[0] < fin[1]) mark(i, 'late', FIELDS.late);
    }
  }

  // chain: a link to a link-certified successor j. Any late pass that keeps j inside its own links' limits (P6's arls) gives j a late date no later
  // than those limits, and this link then bounds this activity below the late date P6 stored for it: the stored value needs j's contradicted date.
  // Same calendar on both ends and a lag on it (predecessor / successor lag calendar), so the bound is plain working-time arithmetic.
  const certIn = (j: number, f: CertField): boolean => cert.has(j) && cert.get(j)!.has(f);
  for (let i = 0; i < n; i++) {
    const t = tasks[i];
    if (!lateCarrier(t) || certIn(i, 'LF') || o.progress !== 'Retained logic' || t.cstr.some(k => /MAND/.test(k.type))) continue;
    const c = cal(i), p = t.p6!, d = t.status === 'Complete' ? 0 : t.dur;
    for (const l of succ[i]) {
      const j = l.to, u = tasks[j];
      if (!certIn(j, 'LS') || cert.get(j)!.get('LS') !== 'link' || u.cal !== t.cal || (l.lag && (o.lagCal === 'rcal_24hr' || o.lagCal === 'rcal_Project'))) continue;
      const dj = u.status === 'Complete' ? 0 : u.dur;
      // j's late start inside each of its links (FS / FF: arls is its late finish; SS / SF: arls + duration is its late start, as lateVs reads it)
      const lims = succ[j].filter((m): m is CertLink & { arls: number } => m.arls != null).map(m => m.type === 'FS' || m.type === 'FF' ? c.idx(m.arls) - dj : c.idx(m.arls) + dj);
      if (!lims.length) continue;
      const ls = Math.min(...lims), lf = ls + dj;
      const bound = (l.type === 'FS' || l.type === 'SS' ? ls : lf) - l.lag; // this activity's finish (FS / FF) or start (SS / SF)
      const toFinish = l.type === 'FS' || l.type === 'FF';
      const stored: [number, number] | null = t.status === 'Active' ? (p.LF == null ? null : [c.idx(p.LF), toFinish ? bound : bound + d]) : (p.LS == null ? null : [c.idx(p.LS), toFinish ? bound - d : bound]);
      if (stored && stored[0] > stored[1]) { mark(i, 'chain', FIELDS.late); break; }
    }
  }

  // derived: a stored value set only by links from / to certified activities (fixed point)
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < n; i++) {
      const t = tasks[i];
      if (!lateCarrier(t)) continue;
      const c = cal(i), p = t.p6!;
      if (!certIn(i, 'ES') && t.expEnd == null && t.status === 'NotStart' && p.ES != null && t.cstr.every(k => NOT_START.has(k.type)) && c.idx(p.ES) > c.idx(dd)) {
        const at = pred[i].filter(l => l.aref != null && c.idx(l.aref) === c.idx(p.ES!));
        if (at.length && at.every(l => certIn(l.from, 'EF') || certIn(l.from, 'ES')) && !(t.extRef || []).some(x => x.aref != null && c.idx(x.aref) === c.idx(p.ES!))) changed = mark(i, 'derived', FIELDS.early) || changed;
      }
      if (!certIn(i, 'LF') && t.cstr.every(k => NOT_LATE.has(k.type))) {
        const at = succ[i].filter(l => { if (l.arls == null) return false; const v = lateVs(i, l); return !!v && v[0] === v[1]; });
        const other = (t.extRls || []).some(x => x.arls != null && p.LF != null && c.idx(x.arls) === c.idx(p.LF)) || (p.LF != null && [net.info && net.info.scdEnd, o.projectEnd].some(v => v != null && c.idx(p.LF!) === c.idx(v)));
        if (at.length && !other && at.every(l => certIn(l.to, 'LS') || certIn(l.to, 'LF'))) changed = mark(i, 'derived', FIELDS.late) || changed;
      }
    }
  }
  return { cert, counts };
}
