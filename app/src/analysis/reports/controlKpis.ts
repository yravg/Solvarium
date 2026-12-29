// WF-T15 project controls numbers for the chat: the weekly KPI set, the trend over the saved updates, the milestone trend (MTA), the S-curve
// planned vs actual, the manpower peak, threshold rules (early warning) and the portfolio summary. Pure: no DOM, no storage, no clock. Every
// number is read from a calculation the app already runs (forensics/trend.ts trendSeries + cumulativePlan, agent/update/periodUpdate.js
// updateCycle, forensics/rev.js); nothing here estimates.
//
// Contract
//   byDataDate(revs) -> { revs, reordered }                     stable sort of versions by data date (a later file imported first stays in time order)
//   trendOverUpdates(revs) -> { ok: true, value: { baseline, reordered, skipped, rows, slipped } } | { ok: false, code: 'too-few', n, skipped }
//     rows[i] = { label, dd, finish, movePrev (wd, null on the first), moveBase (wd), bei, spit, critical, eroded (count, null on the first),
//                 worst ({ name, from, to } | null) }                  baseline = the earliest version by data date
//   milestoneTrend(revs) -> { ok: true, value: { versions: [{ label, dd }], rows: [{ id, name, dates: [iso|null], moveCd, lastCd }], reordered } } | { ok: false, code }
//   sCurve(revs) -> { ok: true, value: { basis: 'cost'|'count', baseline, total, months: [{ month, planned, pct }], points: [{ label, dd, planned, earned, plannedPct, earnedPct }] } } | { ok: false, code }
//   manpowerPeak({ resources, usage, startIso, fromDay, days }) -> { ok: true, value: { rows, combined, window } } | { ok: false, code: 'no-resources' }
//   kpiOf({ facts, bei, trendRow }) -> KPI set (finish, spi, cpi, bei, critical, erosion, lookahead), each value or null when the schedule lacks it
//   parseThresholds(msg) -> { ok: true, value: [rule] } | { ok: false, code: 'none' }    rule = { measure, op: '<'|'>', value, dflt? }
//   checkThresholds(rules, kpi) -> { breaches: [{ ...rule, actual }], unknown: [rule] }
//   mergeRules(have, add) -> rules   a measure named again replaces its old rule
//   portfolioSummary(snaps) -> { rows (red first), counts: { red, amber, green, error } }
// Units: dates 'YYYY-MM-DD'; finish moves and float in working days (rev.js wdDiff / tfWd); milestone moves in calendar days.
import { prepChain, dataDateIso, finishIso, isLOE, daysBetweenIso, addDaysIso } from '../forensics/rev.ts';
import { trendSeries, cumulativePlan } from '../forensics/trend.ts';
import { updateCycle, NEAR_WD } from '../../agent/update/periodUpdate.ts';
import { wasmManpowerPeak } from '../../engine/analysisWasmBridge.ts';

export type ThresholdMeasure = 'cpi' | 'spi' | 'spit' | 'bei' | 'floatLoss';
export type ThresholdOp = '<' | '>';
export type RagColor = 'red' | 'amber' | 'green';

export interface ThresholdRule {
  measure: ThresholdMeasure;
  op: ThresholdOp;
  value: number;
  dflt?: boolean;
}

export interface ThresholdBreach extends ThresholdRule {
  actual: number;
}

export interface FloatErosionItem {
  name: string;
  from: number;
  to: number;
}

export interface TrendUpdateRow {
  label: string;
  dd: string;
  finish: string | null;
  movePrev: number | null;
  moveBase: number | null;
  bei: number | null;
  spit: number | null;
  critical: number;
  eroded: number | null;
  worst: FloatErosionItem | null;
}

export type TrendOverUpdatesResult =
  | { ok: true; value: { baseline: string; reordered: boolean; skipped: unknown[]; rows: TrendUpdateRow[]; slipped: number } }
  | { ok: false; code: 'too-few'; n: number; skipped: unknown[] };

export interface MilestoneTrendRow {
  id: string;
  name: string;
  dates: Array<string | null>;
  moveCd: number | null;
  lastCd: number | null;
}

export type MilestoneTrendResult =
  | { ok: true; value: { versions: Array<{ label: string; dd: string }>; rows: MilestoneTrendRow[]; reordered: boolean } }
  | { ok: false; code: 'too-few' | 'no-milestones'; n?: number };

export interface SCurveMonth {
  month: string;
  planned: number;
  pct: number | null;
}

export interface SCurvePoint {
  label: string;
  dd: string;
  planned: number;
  earned: number;
  plannedPct: number | null;
  earnedPct: number | null;
}

export type SCurveResult =
  | { ok: true; value: { basis: 'cost' | 'count'; baseline: string; total: number; months: SCurveMonth[]; points: SCurvePoint[] } }
  | { ok: false; code: 'no-schedule' };

export interface ManpowerResource {
  id: string;
  name?: string;
  cap?: number | null;
}

export interface ManpowerPeakInput {
  resources?: ManpowerResource[] | null;
  usage?: Record<string, ArrayLike<number>> | null;
  startIso: string;
  fromDay?: number;
  days?: number;
}

export interface ManpowerPeakRow {
  id: string;
  name: string;
  cap: number | null;
  peak: number;
  peakIso: string | null;
  windowPeak: number;
  windowIso: string | null;
  over: boolean;
}

export type ManpowerPeakResult =
  | {
      ok: true;
      value: {
        rows: ManpowerPeakRow[];
        combined: { peak: number; iso: string | null; windowPeak: number; windowIso: string | null };
        window: { from: string; to: string; days: number };
      };
    }
  | { ok: false; code: 'no-resources' };

export interface KpiInput {
  facts: {
    evm?: { spi?: number | null; cpi?: number | null; bcwp: number; acwp: number } | null;
    period?: { finish: { movePrev: number | null }; floatErosion: FloatErosionItem[] } | null;
    finish: { iso: string | null; name: string };
    baseline?: { iso: string | null; varCd: number | null } | null;
    critical: unknown[];
    nearCritical: unknown[];
    lookahead: { rows: Array<{ critical?: boolean }>; weeks: number };
  };
  bei?: { value?: number | null; num?: number; den?: number } | null;
  trendRow?: { bei?: number | null; spit?: number | null } | null;
}

export interface KpiSummary {
  finish: { iso: string | null; name: string; blIso: string | null; varCd: number | null; movePrev: number | null };
  spi: number | null;
  cpi: number | null;
  costLoaded: boolean;
  bei: { value: number; num?: number; den?: number; from: string } | null;
  spit: number | null;
  critical: number;
  near: number;
  erosion: { count: number; worst: { name: string; from: number; to: number; lost: number } | null } | null;
  lookahead: { n: number; weeks: number; critical: number };
}

export interface PortfolioSnap {
  code?: string;
  rag?: RagColor;
  slipWd?: number;
  error?: unknown;
  [key: string]: unknown;
}

export interface PortfolioSummaryResult {
  rows: PortfolioSnap[];
  counts: { red: number; amber: number; green: number; error: number };
}

interface PreppedRevLike {
  label: string;
  startDate: string;
  project: { activities: Array<{ id: string; name?: string; dur: number; [key: string]: unknown }> };
  cpm: { F: Record<string, number> };
  byId: Map<string, { id: string; name?: string }>;
}

export function byDataDate<T>(revs: T[] | null | undefined): { revs: T[]; reordered: boolean } {
  const tagged = (revs || []).map((r, i) => ({ r, i, dd: String(dataDateIso(r)) }));
  const sorted = [...tagged].sort((a, b) => a.dd.localeCompare(b.dd) || a.i - b.i);
  return { revs: sorted.map(x => x.r), reordered: sorted.some((x, k) => x.i !== k) };
}

export function trendOverUpdates(revs0: unknown[]): TrendOverUpdatesResult {
  const { revs: solved, skipped } = prepChain(revs0) as { revs: PreppedRevLike[]; skipped: unknown[] };
  const { revs, reordered } = byDataDate(solved);
  if (revs.length < 2) return { ok: false, code: 'too-few', n: revs.length, skipped };
  const T = trendSeries(revs as Parameters<typeof trendSeries>[0]);
  if (!T) return { ok: false, code: 'too-few', n: revs.length, skipped };
  const cyc = updateCycle(revs) as Array<{ finish: { movePrev: number | null }; floatErosion: FloatErosionItem[] }>;
  const rows: TrendUpdateRow[] = T.points.map((p, i) => {
    const u = i ? cyc[i - 1] : null;
    return {
      label: p.label, dd: p.dd, finish: p.finish, movePrev: u ? u.finish.movePrev : null, moveBase: p.dFinish, bei: p.bei, spit: p.spit, critical: p.critical,
      eroded: u ? u.floatErosion.length : null, worst: u && u.floatErosion.length ? u.floatErosion[0] : null,
    };
  });
  return { ok: true, value: { baseline: T.baseline, reordered, skipped, rows, slipped: rows.filter(r => (r.movePrev ?? 0) > 0).length } };
}

export function milestoneTrend(revs0: unknown[]): MilestoneTrendResult {
  const { revs: solved } = prepChain(revs0) as { revs: PreppedRevLike[] };
  const { revs, reordered } = byDataDate(solved);
  if (revs.length < 2) return { ok: false, code: 'too-few', n: revs.length };
  const last = revs[revs.length - 1];
  const ids = last.project.activities.filter(a => a.dur === 0 && !isLOE(a)).sort((a, b) => (last.cpm.F[a.id] ?? 0) - (last.cpm.F[b.id] ?? 0) || String(a.id).localeCompare(String(b.id))).map(a => a.id);
  if (!ids.length) return { ok: false, code: 'no-milestones' };
  const rows: MilestoneTrendRow[] = ids.map(id => {
    const dates: Array<string | null> = revs.map(r => (r.byId.has(id) ? finishIso(r, id) : null));
    const have = dates.filter((d): d is string => Boolean(d));
    const prev = dates.length > 1 ? dates[dates.length - 2] : null, cur = dates[dates.length - 1];
    return { id, name: last.byId.get(id)?.name || id, dates, moveCd: have.length > 1 ? daysBetweenIso(have[0], have[have.length - 1]) : null, lastCd: prev && cur ? daysBetweenIso(prev, cur) : null };
  });
  return { ok: true, value: { versions: revs.map(r => ({ label: r.label, dd: dataDateIso(r) })), rows, reordered } };
}

const monthEnd = (iso: string): string => { const y = +iso.slice(0, 4), m = +iso.slice(5, 7); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
export function sCurve(revs0: unknown[]): SCurveResult {
  const { revs: solved } = prepChain(revs0) as { revs: PreppedRevLike[] };
  const { revs } = byDataDate(solved);
  if (!revs.length) return { ok: false, code: 'no-schedule' };
  const BL = revs[0], cost = cumulativePlan(BL as Parameters<typeof cumulativePlan>[0], 'cost').hasCost, basis: 'cost' | 'count' = cost ? 'cost' : 'count';
  const plan = cumulativePlan(BL as Parameters<typeof cumulativePlan>[0], basis);
  if (!plan.curve.length) return { ok: false, code: 'no-schedule' };
  const total = plan.curve[plan.curve.length - 1].w;
  const pct = (v: number): number | null => (total > 0 ? Math.round(v / total * 1000) / 10 : null);
  // planned by the end of day d (an item finishes at the end of day t - 1): every item with t <= d + 1
  const plannedBy = (d: number): number => { let w = 0; for (const x of plan.curve) if (x.t <= d + 1) w = x.w; else break; return w; };
  const months: SCurveMonth[] = [];
  const endIso: string = addDaysIso(BL.startDate, plan.curve[plan.curve.length - 1].t - 1);
  for (let me = monthEnd(BL.startDate); ; me = monthEnd(addDaysIso(me, 1))) {
    const v = plannedBy(daysBetweenIso(BL.startDate, me)); months.push({ month: me.slice(0, 7), planned: v, pct: pct(v) });
    if (me >= endIso || months.length >= 120) break;
  }
  const T = trendSeries(revs as Parameters<typeof trendSeries>[0]);
  if (!T) return { ok: false, code: 'no-schedule' };
  const points: SCurvePoint[] = T.points.map(p => {
    const planned = (cost ? p.plannedCost : p.planned) ?? 0, earned = (cost ? p.actualCost : p.actual) ?? 0;
    return { label: p.label, dd: p.dd, planned, earned, plannedPct: pct(planned), earnedPct: pct(earned) };
  });
  return { ok: true, value: { basis, baseline: BL.label, total, months, points } };
}

/** usage: { resourceId: per-day units (index = day from the project start) }; the window is [fromDay, fromDay + days). */
export function manpowerPeak({ resources, usage, startIso, fromDay = 0, days = 91 }: ManpowerPeakInput): ManpowerPeakResult {
  const rs = (resources || []).filter(r => {
    const u = usage && usage[r.id];
    if (!u || !u.length) return false;
    for (let i = 0; i < u.length; i++) if (u[i] > 0) return true;
    return false;
  });
  if (!rs.length || !usage) return { ok: false, code: 'no-resources' };
  const iso = (t: number): string => addDaysIso(startIso, t);
  let totalLen = 0;
  for (let i = 0; i < rs.length; i++) totalLen += usage[rs[i].id].length;
  const usageFlat = new Float64Array(totalLen);
  const offsets = new Uint32Array(rs.length);
  const lens = new Uint32Array(rs.length);
  const caps = new Float64Array(rs.length);
  let pos = 0;
  for (let i = 0; i < rs.length; i++) {
    const r = rs[i];
    const u = usage[r.id];
    offsets[i] = pos;
    lens[i] = u.length;
    caps[i] = r.cap != null ? r.cap : Number.NaN;
    if (u instanceof Float64Array) usageFlat.set(u, pos);
    else for (let d = 0; d < u.length; d++) usageFlat[pos + d] = u[d] || 0;
    pos += u.length;
  }
  const wRaw = wasmManpowerPeak(usageFlat, offsets, lens, caps, fromDay, days);
  if (wRaw) {
    const rows: ManpowerPeakRow[] = rs.map((r, i) => {
      const b = 4 + i * 5;
      const pDay = wRaw[b + 1];
      const wDay = wRaw[b + 3];
      return {
        id: r.id,
        name: r.name || r.id,
        cap: r.cap ?? null,
        peak: wRaw[b],
        peakIso: pDay < 0 ? null : iso(pDay),
        windowPeak: wRaw[b + 2],
        windowIso: wDay < 0 ? null : iso(wDay),
        over: wRaw[b + 4] === 1,
      };
    }).sort((a, b) => b.peak - a.peak || String(a.id).localeCompare(String(b.id)));
    const cDay = wRaw[1], cwDay = wRaw[3];
    return {
      ok: true,
      value: {
        rows,
        combined: {
          peak: wRaw[0],
          iso: cDay < 0 ? null : iso(cDay),
          windowPeak: wRaw[2],
          windowIso: cwDay < 0 ? null : iso(cwDay),
        },
        window: { from: iso(fromDay), to: iso(fromDay + days - 1), days },
      },
    };
  }
  const len = Math.max(...rs.map(r => usage[r.id].length));
  const peakOf = (arr: ArrayLike<number>, a: number, b: number): { v: number; t: number | null } => {
    let v = 0, t: number | null = null;
    for (let d = a; d < Math.min(b, arr.length); d++) if ((arr[d] || 0) > v) { v = arr[d]; t = d; }
    return { v, t };
  };
  const sum = new Array<number>(len).fill(0);
  const rows: ManpowerPeakRow[] = rs.map(r => {
    const u = usage[r.id]; for (let d = 0; d < u.length; d++) sum[d] += u[d] || 0;
    const all = peakOf(u, 0, len), w = peakOf(u, fromDay, fromDay + days);
    return { id: r.id, name: r.name || r.id, cap: r.cap ?? null, peak: all.v, peakIso: all.t == null ? null : iso(all.t), windowPeak: w.v, windowIso: w.t == null ? null : iso(w.t), over: r.cap != null && all.v > r.cap };
  }).sort((a, b) => b.peak - a.peak || String(a.id).localeCompare(String(b.id)));
  const c = peakOf(sum, 0, len), cw = peakOf(sum, fromDay, fromDay + days);
  return { ok: true, value: { rows, combined: { peak: c.v, iso: c.t == null ? null : iso(c.t), windowPeak: cw.v, windowIso: cw.t == null ? null : iso(cw.t) }, window: { from: iso(fromDay), to: iso(fromDay + days - 1), days } } };
}

/** facts = analysis/drafts/facts.js draftFacts value; bei = the strict DCMA #14 finding ({ num, den, value } from the baseline dates) or null;
 *  trendRow = the open version's row of trendOverUpdates or null. */
export function kpiOf({ facts: f, bei = null, trendRow = null }: KpiInput): KpiSummary {
  const e = f.evm, er = f.period ? f.period.floatErosion : null;
  return {
    finish: { iso: f.finish.iso, name: f.finish.name, blIso: f.baseline ? f.baseline.iso : null, varCd: f.baseline ? f.baseline.varCd : null, movePrev: f.period ? f.period.finish.movePrev : null },
    spi: e && e.spi != null && e.bcwp > 0 ? e.spi : null, cpi: e && e.cpi != null && e.acwp > 0 ? e.cpi : null, costLoaded: !!e,
    bei: bei && bei.value != null ? { value: bei.value, num: bei.num, den: bei.den, from: 'baseline dates' } : trendRow && trendRow.bei != null ? { value: trendRow.bei, from: 'first saved version' } : null,
    spit: trendRow && trendRow.spit != null ? trendRow.spit : null,
    critical: f.critical.length, near: f.nearCritical.length,
    erosion: er ? { count: er.length, worst: er[0] ? { name: er[0].name, from: er[0].from, to: er[0].to, lost: Math.round((er[0].from - er[0].to) * 100) / 100 } : null } : null,
    lookahead: { n: f.lookahead.rows.length, weeks: f.lookahead.weeks, critical: f.lookahead.rows.filter(r => r.critical).length },
  };
}

// ---------------------------------------------------------------- early warning rules
export const MEASURES: Record<ThresholdMeasure, string> = { cpi: 'CPI', spi: 'SPI', spit: 'SPI(t)', bei: 'BEI', floatLoss: 'Float erosion' };
const NUM = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
const BELOW = '(?:<=?|≤|below|under|less\\s+than|lower\\s+than|drops?\\s+(?:below|under)|falls?\\s+(?:below|under)|goes\\s+(?:below|under))';
const ABOVE = '(?:>=?|≥|above|over|more\\s+than|greater\\s+than|exceeds?|goes\\s+(?:above|over)|rises?\\s+above)';
const IDX = '(cpi|spi\\s*\\(\\s*t\\s*\\)|spi|bei)';
export function parseThresholds(msg: unknown): { ok: true; value: ThresholdRule[] } | { ok: false; code: 'none' } {
  const t = String(msg || '').toLowerCase(), out: ThresholdRule[] = [];
  const key = (m: string): ThresholdMeasure => (/^spi\s*\(/.test(m) ? 'spit' : (m as ThresholdMeasure));
  for (const m of t.matchAll(new RegExp('\\b' + IDX + '(?![a-z(])[^.?!\\d]{0,12}?' + BELOW + '\\s*' + NUM, 'g'))) out.push({ measure: key(m[1]), op: '<', value: +m[2] });
  for (const m of t.matchAll(new RegExp('\\b' + IDX + '(?![a-z(])[^.?!\\d]{0,12}?' + ABOVE + '\\s*' + NUM, 'g'))) out.push({ measure: key(m[1]), op: '>', value: +m[2] });
  const D = '(\\d+)\\s*(?:wd|working\\s+days?|days?|d)\\b';
  const fl = new RegExp('\\b(?:loses?|lost|loss\\s+of)\\b[^.?!\\d]{0,20}?' + D + '\\s+(?:of\\s+)?(?:total\\s+)?float|\\bfloat\\b[^.?!]{0,30}?\\b(?:erod\\w*|loses?|lost|drops?|falls?|shrinks?)\\b(?:[^.?!\\d]{0,25}?' + D + ')?|\\bfloat\\s+erosion\\b(?:[^.?!\\d]{0,25}?' + D + ')?').exec(t);
  if (fl) { const n = fl[1] || fl[2] || fl[3]; out.push(n ? { measure: 'floatLoss', op: '>', value: +n } : { measure: 'floatLoss', op: '>', value: NEAR_WD, dflt: true }); }
  const seen = new Set<string>(), rules = out.filter(r => { const k = r.measure + r.op; if (seen.has(k)) return false; seen.add(k); return true; });
  return rules.length ? { ok: true, value: rules } : { ok: false, code: 'none' };
}
export const ruleText = (r: ThresholdRule): string =>
  (r.measure === 'floatLoss' ? `an open activity loses more than ${r.value} working days of float since the previous version` : `${MEASURES[r.measure]} ${r.op === '<' ? 'below' : 'above'} ${r.value}`);
export const mergeRules = (have: ThresholdRule[] | null | undefined, add: ThresholdRule[]): ThresholdRule[] =>
  [...(have || []).filter(h => !add.some(a => a.measure === h.measure && a.op === h.op)), ...add];
const actualOf = (k: KpiSummary, r: ThresholdRule): number | null =>
  (r.measure === 'bei' ? (k.bei ? k.bei.value : null) : r.measure === 'floatLoss' ? (k.erosion ? (k.erosion.worst ? k.erosion.worst.lost : 0) : null) : k[r.measure] ?? null);
export function checkThresholds(rules: ThresholdRule[] | null | undefined, kpi: KpiSummary): { breaches: ThresholdBreach[]; unknown: ThresholdRule[] } {
  const breaches: ThresholdBreach[] = [], unknown: ThresholdRule[] = [];
  for (const r of rules || []) {
    const v = actualOf(kpi, r);
    if (v == null) unknown.push(r);
    else if (r.op === '<' ? v < r.value : v > r.value) breaches.push({ ...r, actual: v });
  }
  return { breaches, unknown };
}

// ---------------------------------------------------------------- portfolio
const RAG: Record<RagColor, number> = { red: 0, amber: 1, green: 2 };
export function portfolioSummary(snaps: PortfolioSnap[] | null | undefined): PortfolioSummaryResult {
  const ok = (snaps || []).filter(s => !s.error), bad = (snaps || []).filter(s => s.error);
  const rows = [...ok].sort((a, b) => RAG[a.rag!] - RAG[b.rag!] || (b.slipWd || 0) - (a.slipWd || 0) || String(a.code).localeCompare(String(b.code)));
  const counts = { red: 0, amber: 0, green: 0, error: bad.length };
  for (const s of ok) if (s.rag) counts[s.rag] = (counts[s.rag] || 0) + 1;
  return { rows: [...rows, ...bad], counts };
}
