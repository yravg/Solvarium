// F06/F07 DCMA 14-point to specification (spec s2 point 4). Beside agent/dcma.js runHealth (the active metric set).
import { population, linkPopulation, criticalPathTest, strictCpli, CSTR_LABEL, CSTR_ORDER, HARD } from './schedule.ts';
import { engineApi } from '../../engine/engineApi.js';
import { wasmDcma14Eval } from '../../engine/analysisWasmBridge.ts';

// DCMA-EA PAM 200.1 (2012) 14-point limits: the default set. A project stores only the values it overrides.
export const THRESHOLD_SET = 'DCMA-EA PAM 200.1';

export interface DcmaThresholds {
  logicPct: number;
  lagsPct: number;
  fsPct: number;
  hardPct: number;
  floatWd: number;
  floatPct: number;
  durWd: number;
  durPct: number;
  missedPct: number;
  cpli: number;
  bei: number;
  warnPt: number;
  lagWd: number;
}

export type DcmaThresholdKey = keyof DcmaThresholds;
export type DcmaResultStatus = 'pass' | 'warn' | 'fail' | 'n/c' | 'info';

export interface DcmaThresholdRow {
  key: DcmaThresholdKey;
  label: string;
  fmt: (v: number) => string;
}

export interface DcmaLinkItem {
  from: string;
  to: string;
  type: string;
  lag: number;
}

export interface DcmaCptResult {
  finishShift: number;
  delay: number;
  id?: string | null;
  pass?: boolean;
  gated?: boolean;
  state?: string;
  minute?: boolean;
}

export interface DcmaRow {
  no: number;
  key: string;
  name: string;
  num: number | string | null;
  den: number | null;
  value: number | null;
  fmt: string;
  thr: string;
  over: string;
  result: DcmaResultStatus;
  ids: string[];
  links?: DcmaLinkItem[];
  overridden?: boolean;
  cpt?: DcmaCptResult | null;
  drill?: DcmaDrillRow[];
}

export interface DcmaCounts {
  pass: number;
  warn: number;
  fail: number;
  'n/c': number;
  info: number;
}

export interface DcmaRunResult {
  rows: DcmaRow[];
  counts: DcmaCounts;
  thresholds: DcmaThresholds;
  set: {
    name: string;
    overrides: DcmaThresholdKey[];
    text: string;
  };
  denomNote: string;
}

export interface DcmaDrillRow {
  id: string;
  name: string;
  wbs: string;
  cal: string;
  es: number | null | undefined;
  ef: number | null | undefined;
  lf: number | null | undefined;
  efN?: number | null;
  lfN?: number | null;
  value: string;
  [key: string]: unknown;
}

export interface DcmaConstraintRow {
  type: string;
  label: string;
  cls: 'hard' | 'soft';
  n: number;
  ids: string[];
}

export interface DcmaReportMeta {
  name?: string;
  rev?: string;
  dataDate?: string;
  score?: number | null;
  uncertainty?: UncertaintyCoverage | null;
}

export interface UncertaintyCoverage {
  ranged: number;
  total: number;
  det: number;
  crit?: Array<{ ranged?: boolean }>;
}

export interface AssuranceRecord {
  scheme: string;
  thresholds: Partial<DcmaThresholds>;
}

export const DEFAULT_THRESHOLDS: DcmaThresholds = { logicPct: 5, lagsPct: 5, fsPct: 90, hardPct: 5, floatWd: 44, floatPct: 5, durWd: 44, durPct: 5, missedPct: 5, cpli: 0.95, bei: 0.95, warnPt: 1,
  lagWd: 5 }; // lagWd: a link with a lag longer than this many working days is an "excessive lag" (PRD US-DG01); default 5 wd

// Editable rows of the Thresholds panel (artboard order).
export const THRESHOLD_ROWS: DcmaThresholdRow[] = [
  { key: 'logicPct', label: '#1 Logic', fmt: v => '≤ ' + v + '%' },
  { key: 'lagsPct', label: '#3 Lags', fmt: v => '≤ ' + v + '%' },
  { key: 'lagWd', label: '#3 Excessive lag limit', fmt: v => v + ' wd' },
  { key: 'fsPct', label: '#4 FS relationships', fmt: v => '≥ ' + v + '%' },
  { key: 'floatWd', label: '#6 High float limit', fmt: v => v + ' wd' },
  { key: 'floatPct', label: '#6 High float share', fmt: v => '≤ ' + v + '%' },
  { key: 'durWd', label: '#8 High duration limit', fmt: v => v + ' wd' },
  { key: 'durPct', label: '#8 High duration share', fmt: v => '≤ ' + v + '%' },
  { key: 'missedPct', label: '#11 Missed tasks', fmt: v => '≤ ' + v + '%' },
  { key: 'hardPct', label: '#5 Hard constraints', fmt: v => '≤ ' + v + '%' },
  { key: 'cpli', label: '#13 CPLI', fmt: v => '≥ ' + v.toFixed(2) },
  { key: 'bei', label: '#14 BEI', fmt: v => '≥ ' + v.toFixed(2) },
  { key: 'warnPt', label: 'Warn band', fmt: v => '± ' + v + ' pt' },
];
// GAO Schedule Assessment Guide (GAO-16-89G) best practices, and which DCMA check speaks to each: a cross-reference, not a GAO scoring.
export const GAO_GUIDE = 'GAO-16-89G';
export const GAO_PRACTICES: Record<number, string> = { 1: 'Capturing all activities', 2: 'Sequencing all activities', 3: 'Assigning resources to all activities', 4: 'Establishing the duration of all activities', 5: 'Verifying traceability horizontally and vertically', 6: 'Confirming that the critical path is valid', 7: 'Ensuring reasonable total float', 8: 'Conducting a schedule risk analysis', 9: 'Updating the schedule using actual progress and logic', 10: 'Maintaining a baseline schedule' };
const GAO_OF: Record<number, number[]> = { 1: [2], 2: [2], 3: [2], 4: [2], 5: [2, 6], 6: [7], 7: [7], 8: [4], 9: [9], 10: [3], 11: [9, 10], 12: [6], 13: [6], 14: [9, 10] };
export const gaoRef = (no: number): string => (GAO_OF[no] || []).map(n => 'BP' + n).join(', ');
export const gaoTip = (no: number): string => (GAO_OF[no] || []).map(n => `BP${n} ${GAO_PRACTICES[n]}`).join(' · ');
export const overriddenKeys = (T?: Partial<DcmaThresholds> | null): DcmaThresholdKey[] =>
  (Object.keys(DEFAULT_THRESHOLDS) as DcmaThresholdKey[]).filter(k => T && T[k] != null && T[k] !== DEFAULT_THRESHOLDS[k]);
/** One line naming the limit set a run used: the PAM 200.1 defaults, or the defaults with the project's overrides listed. */
export function thresholdSetText(T?: Partial<DcmaThresholds> | null): string {
  const over = overriddenKeys(T);
  if (!over.length) return THRESHOLD_SET + ' defaults';
  const one = (k: DcmaThresholdKey): string => {
    const val = T![k] as number;
    const t = THRESHOLD_ROWS.find(x => x.key === k);
    return t ? t.label + ' ' + t.fmt(val) : k + ' ' + val;
  };
  return `${THRESHOLD_SET} defaults with ${over.length} project override${over.length === 1 ? '' : 's'}: ${over.map(one).join(', ')}`;
}
export const parseThreshold = (s: unknown): number | null => { const m = /-?\d+(\.\d+)?/.exec(String(s)); return m ? parseFloat(m[0]) : null; };

const pct = (n: number, d: number): number => (d ? (100 * n) / d : 0);
// lower-is-better % check with a warn band of `w` points above the limit; `= 0` limits have no warn band.
const bandLow = (v: number, lim: number, w: number): DcmaResultStatus => (v <= lim ? 'pass' : lim > 0 && v <= lim + w ? 'warn' : 'fail');
const bandHigh = (v: number, lim: number, w: number): DcmaResultStatus => (v >= lim ? 'pass' : v >= lim - w ? 'warn' : 'fail');

/** Why CPLI cannot be computed, in words: names what is missing (the contract finish date, a solved CPM, or remaining work). */
export function cpliMissing(s: any): string {
  if (!s.cpm) return 'no CPM result · network did not solve';
  if (s.deadlineWd == null) return 'no contract finish date (deadline) set · CPLI needs one';
  if (!s.remainWd) return 'no remaining duration · finish not after data date';
  return 'no contract or baseline finish set';
}

/** Excessive lags: links (successor incomplete) whose lag is longer than `wd` working days. Returns { wd, n, links, ids }. */
export function longLags(s: any, wd = DEFAULT_THRESHOLDS.lagWd): { wd: number; n: number; links: DcmaLinkItem[]; ids: string[] } {
  const links: DcmaLinkItem[] = linkPopulation(s).filter((l: DcmaLinkItem) => l.lag > wd);
  return { wd, n: links.length, links, ids: [...new Set(links.map(l => l.to))] };
}

export interface PackedDcma14Schedule {
  nActs: number;
  nLinks: number;
  actFlags: Uint8Array;
  tfWd: Float64Array;
  remDur: Float64Array;
  actStart: Float64Array;
  actFinish: Float64Array;
  esArr: Float64Array;
  blFinish: Float64Array;
  linkFlags: Uint8Array;
  linkLag: Float64Array;
  hasCpm: boolean;
  hasResources: boolean;
  dataDate: number;
}

export function packDcma14Schedule(s: any): PackedDcma14Schedule {
  const allActs: any[] = s.acts || [];
  const allLinks: DcmaLinkItem[] = s.links || [];
  const nActs = allActs.length;
  const nLinks = allLinks.length;
  const actFlags = new Uint8Array(nActs);
  const tfWd = new Float64Array(nActs);
  const remDur = new Float64Array(nActs);
  const actStart = new Float64Array(nActs);
  const actFinish = new Float64Array(nActs);
  const esArr = new Float64Array(nActs);
  const blFinish = new Float64Array(nActs);

  for (let i = 0; i < nActs; i++) {
    const a = allActs[i];
    let fl = 0;
    if (a.incomplete) fl |= 1;
    if (a.loe) fl |= 2;
    if (a.openEnd) fl |= 4;
    if (a.hard) fl |= 8;
    if (a.task) fl |= 16;
    if (a.hasRes) fl |= 32;
    if (a.done) fl |= 64;
    if (a.status === 'NotStart') fl |= 128;
    actFlags[i] = fl;
    tfWd[i] = a.tfWd != null ? a.tfWd : Number.NaN;
    remDur[i] = a.rem != null ? a.rem : 0;
    actStart[i] = a.aS != null ? a.aS : Number.NaN;
    actFinish[i] = a.aF != null ? a.aF : Number.NaN;
    esArr[i] = a.es != null ? a.es : Number.NaN;
    blFinish[i] = a.blF != null ? a.blF : Number.NaN;
  }

  const linkFlags = new Uint8Array(nLinks);
  const linkLag = new Float64Array(nLinks);
  const byId = s.byId;
  for (let j = 0; j < nLinks; j++) {
    const l = allLinks[j];
    const b = byId ? byId.get(l.to) : null;
    const tCode = l.type === 'FS' ? 0 : l.type === 'SS' ? 1 : l.type === 'FF' ? 2 : 3;
    linkFlags[j] = (b && b.incomplete ? 1 : 0) | (tCode << 1);
    linkLag[j] = l.lag || 0;
  }

  return {
    nActs,
    nLinks,
    actFlags,
    tfWd,
    remDur,
    actStart,
    actFinish,
    esArr,
    blFinish,
    linkFlags,
    linkLag,
    hasCpm: !!s.cpm,
    hasResources: !!s.hasResources,
    dataDate: s.DD,
  };
}

export function evalDcma14Packed(
  packed: PackedDcma14Schedule,
  floatWd: number = DEFAULT_THRESHOLDS.floatWd,
  durWd: number = DEFAULT_THRESHOLDS.durWd,
): Int32Array {
  if (engineApi.enabled()) {
    const wRes = wasmDcma14Eval(
      packed.actFlags,
      packed.tfWd,
      packed.remDur,
      packed.actStart,
      packed.actFinish,
      packed.esArr,
      packed.blFinish,
      packed.linkFlags,
      packed.linkLag,
      packed.hasCpm,
      packed.hasResources,
      packed.dataDate,
      floatWd,
      durWd,
    );
    if (wRes) return wRes;
  }

  const { nActs: n, nLinks: m, actFlags, tfWd, remDur, actStart, actFinish, esArr, blFinish, linkFlags, linkLag, hasCpm, hasResources, dataDate } = packed;
  const out = new Int32Array(16 + n + m);
  let popCount = 0, logicCount = 0, hardCount = 0, highFloatCount = 0, negFloatCount = 0;
  let highDurCount = 0, invalidCount = 0, noResCount = 0, dueCount = 0, missedCount = 0, doneDueCount = 0, loeIncCount = 0;

  for (let i = 0; i < n; i++) {
    const fl = actFlags[i];
    const incomplete = (fl & 1) !== 0;
    const loe = (fl & 2) !== 0;
    const done = (fl & 64) !== 0;
    let mask = 0;
    if (loe && incomplete) loeIncCount++;
    if (incomplete && !loe) {
      popCount++;
      if (fl & 4) { logicCount++; mask |= 1; }
      if (fl & 8) { hardCount++; mask |= 2; }
      if (hasCpm) {
        const tf = tfWd[i];
        if (!Number.isNaN(tf)) {
          if (tf > floatWd) { highFloatCount++; mask |= 4; }
          if (tf < 0) { negFloatCount++; mask |= 8; }
        }
      }
      const isTask = (fl & 16) !== 0;
      if (isTask && remDur[i] > durWd) { highDurCount++; mask |= 16; }
      const aS = actStart[i], aF = actFinish[i], es = esArr[i];
      if ((!Number.isNaN(aS) && aS > dataDate) || (!Number.isNaN(aF) && aF > dataDate) || ((fl & 128) !== 0 && !Number.isNaN(es) && es < dataDate)) {
        invalidCount++; mask |= 32;
      }
      if (hasResources && isTask && (fl & 32) === 0) { noResCount++; mask |= 64; }
    }
    if (!loe) {
      const bf = blFinish[i];
      if (!Number.isNaN(bf) && bf <= dataDate) {
        dueCount++;
        if (done) doneDueCount++;
        else { missedCount++; mask |= 128; }
      }
    }
    out[16 + i] = mask;
  }

  let lpCount = 0, leadsCount = 0, lagsCount = 0, fsCount = 0;
  for (let j = 0; j < m; j++) {
    const lf = linkFlags[j];
    if ((lf & 1) === 0) continue;
    lpCount++;
    let lmask = 1;
    const lag = linkLag[j];
    if (lag < 0) { leadsCount++; lmask |= 2; }
    else if (lag > 0) { lagsCount++; lmask |= 4; }
    if (((lf >> 1) & 3) === 0) fsCount++;
    else lmask |= 8;
    out[16 + n + j] = lmask;
  }

  out[0] = popCount; out[1] = lpCount; out[2] = logicCount; out[3] = leadsCount;
  out[4] = lagsCount; out[5] = fsCount; out[6] = hardCount; out[7] = highFloatCount;
  out[8] = negFloatCount; out[9] = highDurCount; out[10] = invalidCount; out[11] = noResCount;
  out[12] = dueCount; out[13] = missedCount; out[14] = doneDueCount; out[15] = loeIncCount;
  return out;
}

/** Run the 14 checks. Returns rows { no, key, name, num, den, value, fmt, thr, over, result, ids, cols } plus counts. */
export function runDcma14(s: any, thresholds?: Partial<DcmaThresholds> | null, opts: { cpt?: DcmaCptResult | null } = {}): DcmaRunResult {
  const T: DcmaThresholds = { ...DEFAULT_THRESHOLDS, ...(thresholds || {}) };
  const allActs: any[] = s.acts || [];
  const allLinks: DcmaLinkItem[] = s.links || [];
  const nActs = allActs.length;
  const nLinks = allLinks.length;
  const rows: DcmaRow[] = [];
  const w = T.warnPt;

  let P = 0;
  let L = 0;
  let loe = 0;
  let dueLen = 0;

  // Zero-JSON Rust/WASM single-pass evaluator (caches read-only packed buffers on `s`, like metrics.js `_rows`)
  let usedWasm = false;
  if (nActs > 0 && engineApi.enabled()) {
    const packed: PackedDcma14Schedule = s._dcmaPacked || (s._dcmaPacked = packDcma14Schedule(s));
    const wRes = wasmDcma14Eval(
      packed.actFlags,
      packed.tfWd,
      packed.remDur,
      packed.actStart,
      packed.actFinish,
      packed.esArr,
      packed.blFinish,
      packed.linkFlags,
      packed.linkLag,
      packed.hasCpm,
      packed.hasResources,
      packed.dataDate,
      T.floatWd,
      T.durWd,
    );
    if (wRes) {
      usedWasm = true;
      P = wRes[0];
      L = wRes[1];
      const fsCount = wRes[5];
      dueLen = wRes[12];
      const doneDue = wRes[14];
      loe = wRes[15];

      const logicIds: string[] = [];
      const hardIds: string[] = [];
      const highFloatIds: string[] = [];
      const negIds: string[] = [];
      const highDurIds: string[] = [];
      const invalidIds: string[] = [];
      const noResIds: string[] = [];
      const missedIds: string[] = [];

      for (let i = 0; i < nActs; i++) {
        const mask = wRes[16 + i];
        if (mask === 0) continue;
        const id = allActs[i].id;
        if (mask & 1) logicIds.push(id);
        if (mask & 2) hardIds.push(id);
        if (mask & 4) highFloatIds.push(id);
        if (mask & 8) negIds.push(id);
        if (mask & 16) highDurIds.push(id);
        if (mask & 32) invalidIds.push(id);
        if (mask & 64) noResIds.push(id);
        if (mask & 128) missedIds.push(id);
      }

      const leads: DcmaLinkItem[] = [];
      const lags: DcmaLinkItem[] = [];
      const nonFs: DcmaLinkItem[] = [];
      const leadSet = new Set<string>();
      const lagSet = new Set<string>();
      const nonFsSet = new Set<string>();
      const linkOff = 16 + nActs;
      for (let j = 0; j < nLinks; j++) {
        const lm = wRes[linkOff + j];
        if (lm === 0) continue;
        const l = allLinks[j];
        if (lm & 2) { leads.push(l); leadSet.add(l.to); }
        if (lm & 4) { lags.push(l); lagSet.add(l.to); }
        if (lm & 8) { nonFs.push(l); nonFsSet.add(l.to); }
      }

      const act = (no: number, key: string, name: string, ids: string[], lim: number, thrTxt: string, extra?: Partial<DcmaRow>): void => {
        const v = pct(ids.length, P);
        rows.push({ no, key, name, num: ids.length, den: P, value: v, fmt: v.toFixed(1) + '%', thr: thrTxt, over: 'incomplete normal + milestones', result: P ? (lim === 0 ? (ids.length ? 'fail' : 'pass') : bandLow(v, lim, T.warnPt)) : 'n/c', ids, ...extra });
      };
      act(1, 'logic', 'Logic · missing predecessor or successor', logicIds, T.logicPct, '≤ ' + T.logicPct + '%');
      rows.push({ no: 2, key: 'leads', name: 'Leads', num: leads.length, den: L, value: pct(leads.length, L), fmt: pct(leads.length, L).toFixed(1) + '%', thr: '= 0%', over: 'links, successor incomplete', result: leads.length ? 'fail' : 'pass', ids: [...leadSet], links: leads });
      rows.push({ no: 3, key: 'lags', name: 'Lags', num: lags.length, den: L, value: pct(lags.length, L), fmt: pct(lags.length, L).toFixed(1) + '%', thr: '≤ ' + T.lagsPct + '%', over: 'links, successor incomplete', result: L ? bandLow(pct(lags.length, L), T.lagsPct, w) : 'n/c', ids: [...lagSet], links: lags, overridden: T.lagsPct !== DEFAULT_THRESHOLDS.lagsPct });
      rows.push({ no: 4, key: 'fs', name: 'Relationship types · FS share', num: fsCount, den: L, value: pct(fsCount, L), fmt: pct(fsCount, L).toFixed(1) + '%', thr: '≥ ' + T.fsPct + '%', over: 'links, successor incomplete', result: L ? bandHigh(pct(fsCount, L), T.fsPct, w) : 'n/c', ids: [...nonFsSet], links: nonFs });
      act(5, 'hard', 'Hard constraints · primary + secondary', hardIds, T.hardPct, '≤ ' + T.hardPct + '%');
      act(6, 'float', `High float · TF > ${T.floatWd} wd on own calendar`, highFloatIds, T.floatPct, '≤ ' + T.floatPct + '%');
      act(7, 'neg', 'Negative float' + (negIds.length ? ' · ' + negIds.slice(0, 3).join(', ') + (negIds.length > 3 ? ' …' : '') : ''), negIds, 0, '= 0%');
      act(8, 'dur', `High duration · > ${T.durWd} wd on own calendar`, highDurIds, T.durPct, '≤ ' + T.durPct + '%');
      act(9, 'invalid', 'Invalid dates', invalidIds, 0, '= 0%');
      if (s.hasResources) {
        rows.push({ no: 10, key: 'res', name: 'Resources · work without resources', num: noResIds.length, den: P, value: pct(noResIds.length, P), fmt: pct(noResIds.length, P).toFixed(1) + '%', thr: 'informational', over: 'incomplete normal + milestones · informational', result: 'info', ids: noResIds });
      } else {
        rows.push({ no: 10, key: 'res', name: 'Resources · work without resources', num: null, den: P, value: null, fmt: '—', thr: 'informational', over: 'no resources loaded', result: 'n/c', ids: [] });
      }
      if (dueLen) {
        rows.push({ no: 11, key: 'missed', name: 'Missed tasks', num: missedIds.length, den: dueLen, value: pct(missedIds.length, dueLen), fmt: pct(missedIds.length, dueLen).toFixed(1) + '%', thr: '≤ ' + T.missedPct + '%', over: 'baseline finish ≤ data date, not finished', result: bandLow(pct(missedIds.length, dueLen), T.missedPct, w), ids: missedIds });
        const bei = doneDue / dueLen;
        rows.push({ no: 14, key: 'bei', name: 'BEI · baseline execution index', num: doneDue, den: dueLen, value: bei, fmt: bei.toFixed(2), thr: '≥ ' + T.bei.toFixed(2), over: 'done ÷ baseline finish ≤ data date', result: bandHigh(bei, T.bei, w / 100), ids: missedIds });
      } else {
        const placeholders: Array<[number, string, string, string]> = [[11, 'missed', 'Missed tasks', '≤ ' + T.missedPct + '%'], [14, 'bei', 'BEI · baseline execution index', '≥ ' + T.bei.toFixed(2)]];
        for (const [no, key, name, thr] of placeholders)
          rows.push({ no, key, name, num: null, den: null, value: null, fmt: '—', thr, over: 'no baseline dates in the file', result: 'n/c', ids: [] });
      }
    }
  }

  if (!usedWasm) {
  const pop: any[] = population(s);
  P = pop.length;
  const lp: DcmaLinkItem[] = linkPopulation(s);
  L = lp.length;
  const act = (no: number, key: string, name: string, ids: string[], lim: number, thrTxt: string, extra?: Partial<DcmaRow>): void => {
    const v = pct(ids.length, P);
    rows.push({ no, key, name, num: ids.length, den: P, value: v, fmt: v.toFixed(1) + '%', thr: thrTxt, over: 'incomplete normal + milestones', result: P ? (lim === 0 ? (ids.length ? 'fail' : 'pass') : bandLow(v, lim, T.warnPt)) : 'n/c', ids, ...extra });
  };
  act(1, 'logic', 'Logic · missing predecessor or successor', pop.filter(a => a.openEnd).map(a => a.id), T.logicPct, '≤ ' + T.logicPct + '%');
  const leads = lp.filter(l => l.lag < 0), lags = lp.filter(l => l.lag > 0), fs = lp.filter(l => l.type === 'FS');
  const lk = (ls: DcmaLinkItem[]): string[] => [...new Set(ls.map(l => l.to))];
  rows.push({ no: 2, key: 'leads', name: 'Leads', num: leads.length, den: L, value: pct(leads.length, L), fmt: pct(leads.length, L).toFixed(1) + '%', thr: '= 0%', over: 'links, successor incomplete', result: leads.length ? 'fail' : 'pass', ids: lk(leads), links: leads });
  rows.push({ no: 3, key: 'lags', name: 'Lags', num: lags.length, den: L, value: pct(lags.length, L), fmt: pct(lags.length, L).toFixed(1) + '%', thr: '≤ ' + T.lagsPct + '%', over: 'links, successor incomplete', result: L ? bandLow(pct(lags.length, L), T.lagsPct, w) : 'n/c', ids: lk(lags), links: lags, overridden: T.lagsPct !== DEFAULT_THRESHOLDS.lagsPct });
  rows.push({ no: 4, key: 'fs', name: 'Relationship types · FS share', num: fs.length, den: L, value: pct(fs.length, L), fmt: pct(fs.length, L).toFixed(1) + '%', thr: '≥ ' + T.fsPct + '%', over: 'links, successor incomplete', result: L ? bandHigh(pct(fs.length, L), T.fsPct, w) : 'n/c', ids: lk(lp.filter(l => l.type !== 'FS')), links: lp.filter(l => l.type !== 'FS') });
  act(5, 'hard', 'Hard constraints · primary + secondary', pop.filter(a => a.hard).map(a => a.id), T.hardPct, '≤ ' + T.hardPct + '%');
  act(6, 'float', `High float · TF > ${T.floatWd} wd on own calendar`, s.cpm ? pop.filter(a => a.tfWd > T.floatWd).map(a => a.id) : [], T.floatPct, '≤ ' + T.floatPct + '%');
  const neg = s.cpm ? pop.filter(a => a.tfWd < 0) : [];
  act(7, 'neg', 'Negative float' + (neg.length ? ' · ' + neg.slice(0, 3).map(a => a.id).join(', ') + (neg.length > 3 ? ' …' : '') : ''), neg.map(a => a.id), 0, '= 0%');
  act(8, 'dur', `High duration · > ${T.durWd} wd on own calendar`, pop.filter(a => a.task && a.rem > T.durWd).map(a => a.id), T.durPct, '≤ ' + T.durPct + '%');
  act(9, 'invalid', 'Invalid dates', pop.filter(a => (a.aS != null && a.aS > s.DD) || (a.aF != null && a.aF > s.DD) || (a.status === 'NotStart' && a.es != null && a.es < s.DD)).map(a => a.id), 0, '= 0%');
  // #10 is informational in the specification: the count is shown and drillable, it never passes or fails.
  if (s.hasResources) { const ids = pop.filter(a => a.task && !a.hasRes).map(a => a.id); rows.push({ no: 10, key: 'res', name: 'Resources · work without resources', num: ids.length, den: P, value: pct(ids.length, P), fmt: pct(ids.length, P).toFixed(1) + '%', thr: 'informational', over: 'incomplete normal + milestones · informational', result: 'info', ids }); }
  else rows.push({ no: 10, key: 'res', name: 'Resources · work without resources', num: null, den: P, value: null, fmt: '—', thr: 'informational', over: 'no resources loaded', result: 'n/c', ids: [] });
  // #11 / #14 need baseline finishes on or before the data date.
  const due: any[] = s.acts.filter((a: any) => !a.loe && a.blF != null && a.blF <= s.DD);
  dueLen = due.length;
  if (dueLen) {
    const missed = due.filter(a => !a.done); // baseline-due and NOT finished; finished-late activities are BEI's business, not #11's
    const done = due.filter(a => a.done);
    rows.push({ no: 11, key: 'missed', name: 'Missed tasks', num: missed.length, den: dueLen, value: pct(missed.length, dueLen), fmt: pct(missed.length, dueLen).toFixed(1) + '%', thr: '≤ ' + T.missedPct + '%', over: 'baseline finish ≤ data date, not finished', result: bandLow(pct(missed.length, dueLen), T.missedPct, w), ids: missed.map(a => a.id) });
    const bei = done.length / dueLen;
    rows.push({ no: 14, key: 'bei', name: 'BEI · baseline execution index', num: done.length, den: dueLen, value: bei, fmt: bei.toFixed(2), thr: '≥ ' + T.bei.toFixed(2), over: 'done ÷ baseline finish ≤ data date', result: bandHigh(bei, T.bei, w / 100), ids: due.filter(a => !a.done).map(a => a.id) });
  } else {
    const placeholders: Array<[number, string, string, string]> = [[11, 'missed', 'Missed tasks', '≤ ' + T.missedPct + '%'], [14, 'bei', 'BEI · baseline execution index', '≥ ' + T.bei.toFixed(2)]];
    for (const [no, key, name, thr] of placeholders)
      rows.push({ no, key, name, num: null, den: null, value: null, fmt: '—', thr, over: 'no baseline dates in the file', result: 'n/c', ids: [] });
  }
  loe = s.acts.filter((a: any) => a.loe && a.incomplete).length;
  }
  const cpt: DcmaCptResult | null = opts.cpt !== undefined ? opts.cpt : criticalPathTest(s); // opts.cpt: minuteCriticalPathTest (parity-gated)
  rows.push({ no: 12, key: 'cpt', name: 'Critical path test · delay inserted, CPM re-run', num: cpt ? '+' + cpt.finishShift : null, den: null, value: cpt ? cpt.finishShift : null, fmt: cpt ? '+' + cpt.finishShift : '—', thr: 'finish moves', over: cpt && cpt.gated ? `not run · P6 parity ${cpt.state}` : cpt && cpt.id ? `wd, +${cpt.delay} wd at ${cpt.id}${cpt.minute ? ' · minute CPM' : ''}` : 'no not-started critical activity', result: !cpt || cpt.gated ? 'n/c' : cpt.pass ? 'pass' : 'fail', ids: cpt && cpt.id && !cpt.pass ? [cpt.id] : [], cpt });
  const c = strictCpli(s); // AUD2-C2: the strict DCMA rule, against the baseline finish (as the DCMA 14 metric set), not a deadline
  rows.push(c
    ? { no: 13, key: 'cpli', name: 'CPLI · vs baseline completion', num: c.cp + c.ff, den: c.cp, value: c.value, fmt: c.value.toFixed(2), thr: '≥ ' + T.cpli.toFixed(2), over: 'CP wd + finish float ÷ CP wd', result: bandHigh(c.value, T.cpli, w / 100), ids: [] }
    : { no: 13, key: 'cpli', name: 'CPLI · vs baseline completion', num: null, den: null, value: null, fmt: '—', thr: '≥ ' + T.cpli.toFixed(2), over: !s.hasBaseline ? 'no baseline finish · strict CPLI is against the baseline' : !s.cpm ? 'no CPM result · network did not solve' : 'no remaining duration · finish not after data date', result: 'n/c', ids: [] });
  rows.sort((a, b) => a.no - b.no);
  const counts: DcmaCounts = { pass: 0, warn: 0, fail: 0, 'n/c': 0, info: 0 };
  for (const r of rows) counts[r.result]++;
  return {
    rows, counts, thresholds: T, set: { name: THRESHOLD_SET, overrides: overriddenKeys(T), text: thresholdSetText(T) },
    denomNote: `denominators: ${s.acts.length} activities · ${s.acts.filter((a: any) => a.incomplete).length} incomplete → ${P} normal + milestones (LOE / WBS summary ${loe} excluded) · #2–4: ${L} links` + (dueLen ? ` · #11/#14: ${dueLen} with baseline finish ≤ data date` : ''),
  };
}

/** Constraint mapping panel: every P6 constraint type, hard/soft, count in either slot, ids. */
export function constraintMap(s: any): DcmaConstraintRow[] {
  const pop = new Set<string>(s.acts.filter((a: any) => a.incomplete && !a.loe).map((a: any) => a.id));
  return (CSTR_ORDER as string[]).map(t => {
    const ids: string[] = s.acts.filter((a: any) => pop.has(a.id) && a.cstr.some((c: any) => c.type === t)).map((a: any) => a.id);
    return { type: t, label: (CSTR_LABEL as Record<string, string>)[t], cls: HARD.has(t) ? 'hard' : 'soft', n: ids.length, ids };
  });
}

/** Drill-down rows for one check: ID, name, WBS, calendar, dates and the failing value. */
export function drillRows(s: any, row: DcmaRow): DcmaDrillRow[] {
  if (row.links) return row.links.map(l => { const b = s.byId.get(l.to); return { id: l.to, name: b ? b.name : '', wbs: b ? b.wbs : '', cal: b ? b.calName : '', es: b && b.es, ef: b && b.ef, lf: b && b.lf, value: `${l.from} → ${l.to} ${l.type}${l.lag ? (l.lag > 0 ? '+' : '') + l.lag : ''}` }; });
  return row.ids.map(id => {
    const a = s.byId.get(id);
    const value = row.key === 'float' || row.key === 'neg' ? a.tfWd + ' wd' : row.key === 'dur' ? a.rem + ' wd' : row.key === 'hard' ? a.cstr.filter((c: any) => HARD.has(c.type)).map((c: any) => c.type).join(' ') : row.key === 'logic' ? (!a.nPred ? 'no predecessor' : 'no successor') : row.key === 'res' ? 'no resource' : a.status;
    return { id, name: a.name, wbs: a.wbs, cal: a.calName, es: a.es, ef: a.ef, lf: a.lf, value };
  });
}

/** Printable DCMA-format tabular report (HTML). */
/** Issue report: project, version, data date, scheme, thresholds used and the 14-row table, as on screen. */
export function dcmaMarkdown(meta: DcmaReportMeta, res: DcmaRunResult, scheme = 'DCMA 14-point', logicMd = ''): string {
  const esc = (x: unknown): string => String(x ?? '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const c = res.counts || ({} as Partial<DcmaCounts>);
  return [
    `# Issue report · ${esc(meta.name)}`, '',
    `- Project: ${esc(meta.name)}`, `- Version: ${esc(meta.rev)}`, `- Data date: ${esc(meta.dataDate)}`, `- Scheme: ${esc(scheme)}`, `- Threshold set: ${esc(setText(res))}`, `- Cross-reference: ${GAO_GUIDE} best practices (BP column)`,
    `- Result: ${c.pass ?? 0} pass · ${c.warn ?? 0} warn · ${c.fail ?? 0} fail`,
    ...(meta.score != null ? [`- Health score: ${Number(meta.score).toFixed(1)} / 100`] : []),
    ...(meta.uncertainty ? [`- ${uncertaintyLine(meta.uncertainty)}`] : []), '',
    '## Thresholds used', '',
    ...res.rows.map(r => `- ${String(r.no).padStart(2, '0')} ${esc(r.name)}: ${esc(r.thr)}${r.overridden ? ' (override)' : ''}`), '',
    '## Checks', '',
    '| # | Check | BP | Num | Denom | Value | Threshold | Counted over | Result |', '|---|---|---|---|---|---|---|---|---|',
    ...res.rows.map(r => `| ${r.no} | ${esc(r.name)} | ${esc(gaoRef(r.no))} | ${esc(r.num)} | ${esc(r.den)} | ${esc(r.fmt)} | ${esc(r.thr)} | ${esc(r.over)} | ${r.result} |`), '',
    ...failing(res).flatMap(r => [`## ${String(r.no).padStart(2, '0')} ${esc(r.name)} · ${r.result} · threshold ${esc(r.thr)}`, '',
      '| ID | Name | WBS | Value |', '|---|---|---|---|', ...(r.drill || []).map(x => `| ${esc(x.id)} | ${esc(x.name)} | ${esc(x.wbs)} | ${esc(x.value)} |`), '']),
    ...(logicMd ? [logicMd] : []),
  ].join('\n');
}

// T-46-10: one line on how much of the schedule carries three-point ranges (coverage() in analysis/risk/uncertainty.ts).
export function uncertaintyLine(u: UncertaintyCoverage): string {
  const c = u.crit || [], cr = c.filter(x => x.ranged).length;
  return `Uncertainty coverage: ${u.ranged} of ${u.total} activities ranged · ${u.det} deterministic${c.length ? ` · critical path ${cr} of ${c.length} ranged` : ''}`;
}

const setText = (res: Pick<DcmaRunResult, 'set' | 'thresholds'>): string => (res.set ? res.set.text : thresholdSetText(res.thresholds));
function failing(res: { rows: DcmaRow[] }): DcmaRow[] { return res.rows.filter(r => (r.result === 'fail' || r.result === 'warn') && r.drill && r.drill.length); }
const csvQ = (v: unknown): string => { const t = v == null ? '' : String(v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
/** Whole detailed result as one CSV: one line per failing item, and one line for each check with no items. */
export function dcmaReportCsv(meta: DcmaReportMeta, res: DcmaRunResult): string {
  const head = ['Project', 'Version', 'Data date', 'Health score', 'Check', 'Check name', 'Result', 'Value', 'Threshold', GAO_GUIDE, 'Threshold set', 'Activity ID', 'Activity name', 'WBS', 'Item value'];
  const base = (r: DcmaRow): unknown[] => [meta.name, meta.rev, meta.dataDate, meta.score != null ? Number(meta.score).toFixed(1) : '', r.no, r.name, r.result, r.fmt, r.thr, gaoRef(r.no), setText(res)];
  const lines = res.rows.flatMap(r => (failing({ rows: [r] }).length ? (r.drill || []).map(x => [...base(r), x.id, x.name, x.wbs, x.value]) : [[...base(r), '', '', '', '']]));
  return [head, ...lines].map(r => r.map(csvQ).join(',')).join('\r\n') + '\r\n';
}

/** CSV of one check's drill-down rows (ID, name, WBS, calendar, EF, LF, value), in the order given (the panel's sort). */
export function drillCsv(rows: DcmaDrillRow[]): string {
  const q = (v: unknown): string => { const t = v == null ? '' : String(v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  return [['ID', 'Name', 'WBS', 'Calendar', 'EF', 'LF', 'Value'], ...rows.map(x => [x.id, x.name, x.wbs, x.cal, x.ef, x.lf, x.value])].map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
}

/** Drill-down columns that click-to-sort (id, name, wbs, cal, ef, lf, value) and how each reads a row. Dates sort on the day
 * index (efN / lfN, else ef / lf when numeric), the value on its leading number when it has one ("12 wd", "-3 wd"). */
export const DRILL_SORT_KEYS = ['id', 'name', 'wbs', 'cal', 'ef', 'lf', 'value'] as const;
export type DrillSortKey = (typeof DRILL_SORT_KEYS)[number];
const lead = (v: unknown): number | null => { const m = /^\s*(-?\d+(?:\.\d+)?)/.exec(String(v == null ? '' : v)); return m ? parseFloat(m[1]) : null; };
const sortKeyOf = (key: string, r: DcmaDrillRow): string | number | null =>
  (key === 'ef' ? (r.efN != null ? r.efN : lead(r.ef)) : key === 'lf' ? (r.lfN != null ? r.lfN : lead(r.lf)) : key === 'value' ? (lead(r.value) ?? String(r.value ?? '').toLowerCase()) : String(r[key] ?? '').toLowerCase());
/** Stable sort of drill rows by a column, dir 1 = ascending, -1 = descending; empty values go last either way. */
export function sortDrill<T extends DcmaDrillRow>(rows: T[], key: string, dir = 1): T[] {
  if (!(DRILL_SORT_KEYS as readonly string[]).includes(key)) return rows.slice();
  const d = dir < 0 ? -1 : 1;
  return rows.map((r, i): [T, number, string | number | null] => [r, i, sortKeyOf(key, r)]).sort((a, b) => {
    const x = a[2], y = b[2], ex = x == null || x === '', ey = y == null || y === '';
    if (ex || ey) return ex === ey ? a[1] - b[1] : ex ? 1 : -1;
    const c = typeof x === 'number' && typeof y === 'number' ? x - y : typeof x === 'number' ? -1 : typeof y === 'number' ? 1 : x < y ? -1 : x > y ? 1 : 0;
    return c ? c * d : a[1] - b[1];
  }).map(x => x[0]);
}

const defaultHtmlEsc = (x: unknown): string => String(x).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] || c));

export function dcmaReportHtml(meta: DcmaReportMeta, res: DcmaRunResult, esc: (x: unknown) => string = defaultHtmlEsc): string {
  const tr = res.rows.map(r => `<tr><td>${r.no}</td><td>${esc(r.name)}</td><td>${r.num ?? '—'}</td><td>${r.den ?? '—'}</td><td>${esc(r.fmt)}</td><td>${esc(r.thr)}</td><td>${esc(gaoRef(r.no))}</td><td>${esc(r.over)}</td><td class="${r.result.replace('/', '')}">${r.result}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>DCMA 14-point · ${esc(meta.name)}</title><style>body{font:13px system-ui,sans-serif;margin:24px;color:#171717}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 6px;text-align:left}th{background:#F0F0F0}.pass{color:#2F6B4F}.warn{color:#9A6C12}.fail{color:#B4451F;font-weight:700}</style></head><body><h1>DCMA 14-point assessment</h1><p>${esc(meta.name)} · ${esc(meta.rev)} · data date ${esc(meta.dataDate)} · ${res.counts.pass} pass · ${res.counts.warn} warn · ${res.counts.fail} fail</p><p>${esc(res.denomNote)}</p><p>Threshold set: ${esc(setText(res))} · cross-reference: ${GAO_GUIDE} best practices (BP)</p>${meta.uncertainty ? `<p class="unc">${esc(uncertaintyLine(meta.uncertainty))}</p>` : ''}<table><tr><th>#</th><th>Check</th><th>Num</th><th>Denom</th><th>Value</th><th>Threshold</th><th>BP</th><th>Counted over</th><th>Result</th></tr>${tr}</table></body></html>`;
}

// Version schema (Projects store records): one carried 'assurance' row per version,
// { id: 'dcma', scheme, thresholds } — thresholds hold only the values that differ from DEFAULT_THRESHOLDS.
// Carried, so a new version starts from its parent's thresholds and an older version keeps its own.
export const DCMA_SCHEME = 'DCMA 14-point';
export function loadAssurance(api: any, cid: string | null | undefined): AssuranceRecord | null {
  try {
    const r = api && cid ? api.loadRecords(cid, 'assurance').find((x: any) => x.id === 'dcma') : null;
    return r ? { scheme: r.scheme || DCMA_SCHEME, thresholds: r.thresholds || {} } : null;
  } catch { return null; }
}
export const saveAssurance = (api: any, cid: string, thresholds: Partial<DcmaThresholds>, scheme = DCMA_SCHEME): unknown =>
  api.saveRecord(cid, 'assurance', { id: 'dcma', scheme, thresholds: { ...thresholds } }, { carry: true });
