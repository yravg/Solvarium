// XLG-216..219 the panels of the production-rate dashboard (row 15, board 73). Pure; Rust twin solvarium-xlg rates.rs.
//
// lineTable(lines) -> rows + total: avg = joints / layDays (jts / calendar day), perProdH = joints / prodH, u = prodH / 24 / layDays.
// sCurve(series, planRate) -> { total, planDone, actualDone, count, hours }
// pearson(xs, ys) -> r to 2 decimals (null when a side has no spread)
// downtimeSplit(rows, causes) -> { total, byCause, byLine }
// repairRates(lines) -> { rows, total }
// histogram(events, bounds) -> counts per bin
// pareto(events, kind) -> { total, rows }
// matrix(m) -> { rows, totals, total, held }

import { r1, r2 } from './rateProfile.ts';
import {
  requireAnalysisWasm,
  requireAnalysisWasmDefined,
  wasmXlgRateDowntimeSplit,
  wasmXlgRateHistogram,
  wasmXlgRateLineTable,
  wasmXlgRateMatrix,
  wasmXlgRatePearson,
  wasmXlgRateRepairRates,
  wasmXlgRateSCurve,
} from '../../engine/analysisWasmBridge.ts';

export interface LineTableInput {
  line: string;
  km: number;
  layDays: number;
  joints: number;
  prodH: number;
  [k: string]: unknown;
}

export interface SCurvePoint {
  qty: number;
  prodMin?: number;
}

export interface DowntimeLineRow {
  line: string;
  h: number[];
}

export interface RepairLineInput {
  line: string;
  repairs: number;
  joints: number;
}

export interface RateEventInput {
  min: number;
  kind?: string;
  cat?: string;
}

export interface ActivityMatrixInput {
  locations: string[];
  rows: Array<{ activity: string; h: number[] }>;
  held?: Array<{ activity: string; location: string; check: string }>;
}

export function lineTable<T extends LineTableInput>(lines: T[]) {
  const n = lines.length;
  if (!n) return { rows: [], total: { km: 0, layDays: 0, joints: 0, prodH: 0, avg: NaN, perProdH: NaN, u: NaN } };
  const km = new Float64Array(n), layDays = new Float64Array(n), joints = new Float64Array(n), prodH = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    km[i] = lines[i].km; layDays[i] = lines[i].layDays; joints[i] = lines[i].joints; prodH[i] = lines[i].prodH;
  }
  const w = requireAnalysisWasm('rateCurves.lineTable', wasmXlgRateLineTable(km, layDays, joints, prodH), new Float64Array(n * 3 + 7));
  const rows = new Array(n);
  for (let i = 0; i < n; i++) {
    const off = i * 3;
    rows[i] = { ...lines[i], avg: w[off], perProdH: w[off + 1], u: w[off + 2] };
  }
  const b = n * 3;
  return {
    rows,
    total: { km: w[b], layDays: w[b + 1], joints: w[b + 2], prodH: w[b + 3], avg: w[b + 4], perProdH: w[b + 5], u: w[b + 6] },
  };
}

export function sCurve(series: SCurvePoint[], planRate: number) {
  if (!(planRate > 0)) throw new Error('the plan needs a rate');
  const n = series.length;
  if (!n) return { total: 0, planDone: 0, actualDone: null, count: [], hours: [] };
  const qty = new Float64Array(n), prodMin = new Float64Array(n);
  for (let i = 0; i < n; i++) { qty[i] = series[i].qty; prodMin[i] = series[i].prodMin || 0; }
  const w = requireAnalysisWasm('rateCurves.sCurve', wasmXlgRateSCurve(qty, prodMin, planRate), new Float64Array(3 + n * 2));
  const count = new Array<number>(n), hours = new Array<number>(n);
  for (let i = 0; i < n; i++) { count[i] = w[3 + i]; hours[i] = w[3 + n + i]; }
  return { total: w[0], planDone: w[1], actualDone: w[2] < 0 ? null : w[2], count, hours };
}

export function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n !== ys.length || n < 2) throw new Error('a correlation needs two or more pairs');
  const xf = xs instanceof Float64Array ? xs : Float64Array.from(xs);
  const yf = ys instanceof Float64Array ? ys : Float64Array.from(ys);
  const w = requireAnalysisWasmDefined('rateCurves.pearson', wasmXlgRatePearson(xf, yf), Number.NaN);
  return Number.isNaN(w) ? null : w;
}

export function downtimeSplit(rows: DowntimeLineRow[], causes: string[]) {
  const nRows = rows.length, nCauses = causes.length;
  if (!nRows || !nCauses) return { total: 0, byCause: causes.map((cause) => ({ cause, h: 0, pct: 0 })), byLine: rows.map((r) => ({ line: r.line, h: 0, split: r.h })) };
  const hFlat = new Float64Array(nRows * nCauses);
  for (let r = 0; r < nRows; r++) {
    const rh = rows[r].h;
    const off = r * nCauses;
    for (let c = 0; c < nCauses; c++) hFlat[off + c] = rh[c];
  }
  const w = requireAnalysisWasm('rateCurves.downtimeSplit', wasmXlgRateDowntimeSplit(hFlat, nRows, nCauses), new Float64Array(1 + 2 * nCauses + nRows));
  const total = w[0];
  const byCause = new Array(nCauses);
  for (let c = 0; c < nCauses; c++) byCause[c] = { cause: causes[c], h: w[1 + c], pct: w[1 + nCauses + c] };
  const byLine = new Array(nRows);
  const lineOff = 1 + 2 * nCauses;
  for (let r = 0; r < nRows; r++) byLine[r] = { line: rows[r].line, h: w[lineOff + r], split: rows[r].h };
  return { total, byCause, byLine };
}

export function repairRates(lines: RepairLineInput[]) {
  const n = lines.length;
  if (!n) return { rows: [], total: { repairs: 0, joints: 0, pct: NaN } };
  const rep = new Float64Array(n), jts = new Float64Array(n);
  for (let i = 0; i < n; i++) { rep[i] = lines[i].repairs; jts[i] = lines[i].joints; }
  const w = requireAnalysisWasm('rateCurves.repairRates', wasmXlgRateRepairRates(rep, jts), new Float64Array(n + 3));
  const rows = new Array(n);
  for (let i = 0; i < n; i++) rows[i] = { line: lines[i].line, repairs: lines[i].repairs, joints: lines[i].joints, pct: w[i] };
  return { rows, total: { repairs: w[n], joints: w[n + 1], pct: w[n + 2] } };
}

export function histogram(events: Array<RateEventInput | unknown>, bounds: number[]): number[] {
  const n = events.length;
  const mins = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const e = events[i] as RateEventInput;
    if (!Number.isInteger(e.min) || e.min < 0) throw new Error('event duration is not whole minutes: ' + e.min);
    mins[i] = e.min;
  }
  const bArr = bounds instanceof Float64Array ? bounds : Float64Array.from(bounds);
  return Array.from(requireAnalysisWasm('rateCurves.histogram', wasmXlgRateHistogram(mins, bArr), new Uint32Array(bounds.length + 1)));
}

export function pareto(events: Array<RateEventInput | unknown>, kind: string) {
  const by = new Map<string, number>();
  for (const raw of events) { const e = raw as RateEventInput; if (e.kind === kind && e.cat != null) by.set(e.cat, (by.get(e.cat) || 0) + e.min); }
  const list = [...by.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const tot = list.reduce((s, x) => s + x[1], 0);
  let cum = 0;
  return { total: r1(tot / 60), rows: list.map(([cat, min]) => { cum += min; return { cat, h: r1(min / 60), cumPct: r1(cum / tot * 100) }; }) };
}

export function matrix(m: ActivityMatrixInput) {
  const nRows = m.rows.length, nLocs = m.locations.length;
  if (!nRows || !nLocs) return { rows: [], totals: new Array<number>(nLocs).fill(0), total: 0, held: m.held || [] };
  const hFlat = new Float64Array(nRows * nLocs);
  for (let r = 0; r < nRows; r++) {
    const rh = m.rows[r].h;
    const off = r * nLocs;
    for (let c = 0; c < nLocs; c++) hFlat[off + c] = rh[c];
  }
  const w = requireAnalysisWasm('rateCurves.matrix', wasmXlgRateMatrix(hFlat, nRows, nLocs), new Float64Array(3 * nRows + nLocs + 1));
  const rows = new Array(nRows);
  for (let r = 0; r < nRows; r++) {
    const lo = w[r], hi = w[nRows + r], spread = w[2 * nRows + r];
    const rh = m.rows[r].h;
    const fastest: string[] = [], slowest: string[] = [];
    for (let c = 0; c < nLocs; c++) {
      if (rh[c] === lo) fastest.push(m.locations[c]);
      if (rh[c] === hi) slowest.push(m.locations[c]);
    }
    rows[r] = { activity: m.rows[r].activity, h: rh, fastest, slowest, spread };
  }
  const totals = new Array<number>(nLocs);
  const tOff = 3 * nRows;
  for (let c = 0; c < nLocs; c++) totals[c] = w[tOff + c];
  return { rows, totals, total: w[tOff + nLocs], held: m.held || [] };
}
