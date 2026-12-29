// SCH-013 "Fill reason for delay" on the Spider minute CPM: for each activity the link that holds its start, in the text Spider writes to f_DelayReason.
//
//   spiderDelayReasons(net, res) -> per task index: { kind: 'link', pred, type, text } | null   (res = solveTimeCpm result of the plain CPM)
//   linkDelayText(rawLink, pred, projCal) -> 'Activity "Act A" (Code: A); Type: Finish-Start;  Calendar: 1;  Lag: 1 days;  Strict'
//
// The reason is the link whose required start (the lag-shifted anchor, minus the duration for FF / SF) lands exactly on the activity's early start in its working
// time; a start held by the data date or a constraint alone has none. Probes CPM01 .. CPM44 (SDPM Layout Academy 23.08): the text of FS / SS / FF links, negative and hour lags,
// a lag in another calendar, Strict, a double lag, a volume lag; a link that does not bind (CPM04 SF, CPM06 SS -1 d) gives an empty field; a link at the data date counts (CPM22 WORK); a link out of the automatic 00Str milestone (an ordinary milestone of the network) names it ('Activity "Start" (Code: 00Str)', Thesis ALICE).
// ASSUMED (no probe): several links binding at the same instant -> the LAST link of the table (CPM25 shows the second of two); a hammock reports its finish-side driver (CPM22 H);
// a started activity reads its remaining work like the forward pass does; a volume link with no link calendar prints a blank calendar (probe CPM10 / CPM34, whose link had none).
// Real exports (1km road, FinMat, Thesis BRIDGE and ALICE: 100+ reasons): the link calendar is printed for every lag type, '% of volume' is kept as is, 'Unit of volume' reads 'volume units',
// and the export trims the text, so an empty lag ends 'Lag:' (the probe JSON kept the blank after it; inside a double lag the blank stays).
// The per-activity ALAP flag reads 'ALAP; N days' (CPM21 B). Not covered: the RSC delay (spiderRsc.js has its own driver).

import { wasmSpiderDelayFindDrivers } from '../../engine/analysisWasmBridge.ts';

export interface RawSpiderDelayLink {
  LagUnit?: string;
  LagType?: string;
  Calen?: string;
  TypeSF?: string;
  Lag?: number | string;
  f_Double?: string;
  f_Calen2?: string;
  f_Lag2?: number | string;
  f_LagUnit2?: string;
  f_LagType2?: string;
  Severity?: string;
  f_Strict?: string;
}

export interface SpiderDelayCalendar {
  idx: (ms: number) => number;
  add: (ms: number, lag: number, flag: boolean) => number;
}

export interface SpiderDelayTask {
  code: string;
  name: string;
  type?: string;
  status?: string;
  cal: string;
  dur: number;
  actStart?: number | null;
  spider?: { alap?: string };
}

export interface SpiderDelayLink {
  from: number;
  to: number;
  type: 'FS' | 'SS' | 'FF' | 'SF' | string;
  lag: number;
  cal?: string;
  fromRem?: boolean;
  raw?: RawSpiderDelayLink;
}

export interface SpiderDelayNet {
  tasks: SpiderDelayTask[];
  cals: Record<string, SpiderDelayCalendar>;
  links: SpiderDelayLink[];
  options: { projCal: string; restoreBroken?: string };
  dataDate: number;
}

export interface SpiderDelayCpmResult {
  ES: Array<number | null>;
  EF: Array<number | null>;
  es0?: Array<number | null>;
}

export type SpiderDelayReason =
  | { kind: 'link'; pred: string; type: string; text: string }
  | { kind: 'alap'; pred: null; type: null; text: string };

const lagText = (lag: number | string | undefined, unit: string, type: string | undefined): string => {
  const v = Number(lag);
  if (!Number.isFinite(v) || v === 0) return '';
  return /%/.test(unit) ? `${v} % of volume` : type === 'Volume' || /volume/i.test(unit) ? `${v} volume units` : /^day/i.test(unit) ? `${v} days` : `${v} hours`;
};

export function linkDelayText(raw: RawSpiderDelayLink | null | undefined, pred: { name: string; code: string }, projCal?: string): string {
  const r = raw || {}, unit = String(r.LagUnit || 'Hour'), volume = String(r.LagType) === 'Volume' || /volume/i.test(unit);
  const cal = String(r.Calen || '').trim() || (volume ? '' : String(projCal || ''));
  let s = `Activity "${pred.name}" (Code: ${pred.code}); Type: ${r.TypeSF || 'Finish-Start'};  Calendar: ${cal};  Lag: ${lagText(r.Lag, unit, r.LagType)}`;
  if (String(r.f_Double) === 'Yes') s += `; Lag calendar 2: ${String(r.f_Calen2 || '').trim() || cal};  Lag 2: ${lagText(r.f_Lag2, String(r.f_LagUnit2 || 'Hour'), r.f_LagType2)}`;
  if (String(r.Severity) === 'Strict' || String(r.f_Strict) === 'Yes') s += ';  Strict';
  return s.trimEnd();
}

export function spiderDelayReasons(net: SpiderDelayNet, res: SpiderDelayCpmResult): Array<SpiderDelayReason | null> {
  const { tasks, cals, links } = net, o = net.options, n = tasks.length, ES = res.ES, EF = res.EF, dd = net.dataDate;
  const out: Array<SpiderDelayReason | null> = new Array(n).fill(null);
  const byTo: Array<Array<{ l: SpiderDelayLink; idx: number }>> = Array.from({ length: n }, () => []);
  for (let idx = 0; idx < links.length; idx++) byTo[links[idx].to].push({ l: links[idx], idx });
  const lagCal = (l: SpiderDelayLink): SpiderDelayCalendar => (l.cal && cals[l.cal]) || cals[o.projCal];
  const shift = (v: number, l: SpiderDelayLink): number => (l.lag ? lagCal(l).add(v, l.lag, false) : v);
  const isHam = (i: number): boolean => tasks[i].type === 'hammock';
  const reason = (l: SpiderDelayLink): SpiderDelayReason => { const p = tasks[l.from]; return { kind: 'link', pred: p.code, type: l.type, text: linkDelayText(l.raw, p, o.projCal) }; };
  const tHam = new Uint8Array(n), tComp = new Uint8Array(n), tAct = new Uint8Array(n), tNS = new Uint8Array(n), tHasEs = new Uint8Array(n), tAlap = new Uint8Array(n);
  const tDur = new Float64Array(n), tEsW = new Float64Array(n), tDdW = new Float64Array(n), tEsMs = new Float64Array(n), tEs0Ms = new Float64Array(n);
  const toOff = new Uint32Array(n + 1);
  let totalIn = 0;
  for (let i = 0; i < n; i++) {
    const t = tasks[i], esI = ES[i];
    tHam[i] = isHam(i) ? 1 : 0;
    tComp[i] = t.status === 'Complete' ? 1 : 0;
    tAct[i] = t.status === 'Active' && t.actStart != null ? 1 : 0;
    tNS[i] = t.status === 'NotStart' ? 1 : 0;
    tHasEs[i] = esI != null ? 1 : 0;
    tDur[i] = Math.max(0, t.dur);
    tEsMs[i] = esI != null ? esI : NaN;
    tEs0Ms[i] = res.es0 && res.es0[i] != null ? res.es0[i]! : NaN;
    tAlap[i] = String(t.spider && t.spider.alap).toUpperCase() === 'ALAP' ? 1 : 0;
    if (esI != null && t.status !== 'Complete' && !isHam(i)) {
      const c = cals[t.cal];
      tEsW[i] = c.idx(esI);
      tDdW[i] = c.idx(dd);
    }
    toOff[i] = totalIn;
    totalIn += byTo[i].length;
  }
  toOff[n] = totalIn;
  const lOrig = new Int32Array(totalIn), lFrom = new Uint32Array(totalIn), lType = new Uint8Array(totalIn);
  const lShW = new Float64Array(totalIn), lShMs = new Float64Array(totalIn);
  const typeCode = (tp: string): number => (tp === 'FS' ? 0 : tp === 'SS' ? 1 : tp === 'FF' ? 2 : 3);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = tasks[i], hamI = isHam(i), c = !hamI && ES[i] != null && t.status !== 'Complete' ? cals[t.cal] : null;
    for (const { l, idx } of byTo[i]) {
      lOrig[k] = idx; lFrom[k] = l.from; lType[k] = typeCode(l.type);
      const esFrom = ES[l.from], efFrom = EF[l.from];
      if (!isHam(l.from) && esFrom != null) {
        if (hamI && (l.type === 'FF' || l.type === 'SF')) {
          lShMs[k] = shift(l.type === 'FF' ? efFrom! : esFrom, l);
        } else if (c) {
          const p = tasks[l.from], sAt = p.status === 'Active' && p.actStart != null && !l.fromRem ? p.actStart : esFrom;
          const sh = shift(l.type === 'FS' || l.type === 'FF' ? efFrom! : sAt, l);
          lShMs[k] = sh;
          lShW[k] = c.idx(sh);
        }
      }
      k++;
    }
  }
  const wDrv = wasmSpiderDelayFindDrivers(tHam, tComp, tAct, tNS, tHasEs, tDur, tEsW, tDdW, tEsMs, tEs0Ms, tAlap, toOff, lOrig, lFrom, lType, lShW, lShMs, o.restoreBroken === 'inProgress' ? 1 : 0);
  if (wDrv) {
    for (let i = 0; i < n; i++) {
      const d = wDrv[i];
      if (d === -2) out[i] = { kind: 'alap', pred: null, type: null, text: `ALAP; ${+((ES[i]! - res.es0![i]!) / 86400000).toFixed(5)} days` };
      else if (d >= 0) out[i] = reason(links[d]);
    }
    return out;
  }
  for (let i = 0; i < n; i++) {
    const t = tasks[i];
    const esI = ES[i];
    if (esI == null || t.status === 'Complete') continue;
    let best: SpiderDelayLink | null = null;
    if (isHam(i)) {
      let f: number | null = null;
      for (const { l } of byTo[i]) {
        const esFrom = ES[l.from], efFrom = EF[l.from];
        if ((l.type !== 'FF' && l.type !== 'SF') || isHam(l.from) || esFrom == null) continue;
        const v = shift(l.type === 'FF' ? efFrom! : esFrom, l);
        if (f == null || v >= f) { f = v; best = l; }
      }
    } else {
      const c = cals[t.cal], w0 = c.idx(esI), d = Math.max(0, t.dur), started = t.status === 'Active' && t.actStart != null;
      for (const { l } of byTo[i]) {
        const esFrom = ES[l.from], efFrom = EF[l.from];
        if (isHam(l.from) || esFrom == null) continue;
        const startSide = l.type === 'FS' || l.type === 'SS';
        if (started && startSide && o.restoreBroken !== 'inProgress') continue;
        const p = tasks[l.from], sAt = p.status === 'Active' && p.actStart != null && !l.fromRem ? p.actStart : esFrom;
        const x = c.idx(shift(l.type === 'FS' || l.type === 'FF' ? efFrom! : sAt, l));
        if ((startSide ? x : x - d) === w0) best = l;
      }
    }
    if (!best && !isHam(i) && t.status === 'NotStart' && cals[t.cal].idx(esI) === cals[t.cal].idx(dd)) best = (byTo[i].find(({ l }) => tasks[l.from].status !== 'NotStart') || {}).l || null;
    if (best) out[i] = reason(best);
    if (res.es0 && res.es0[i] != null && esI > res.es0[i]! && String(t.spider && t.spider.alap).toUpperCase() === 'ALAP') out[i] = { kind: 'alap', pred: null, type: null, text: `ALAP; ${+((esI - res.es0[i]!) / 86400000).toFixed(5)} days` };
  }
  return out;
}
