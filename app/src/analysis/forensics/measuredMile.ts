// CLAIMS-19 (WF-T19) disruption by the measured mile: the productivity of the unimpacted periods (quantity per hour) is the reference; each
// impacted period's lost hours are its hours minus the hours its quantity would have taken at the reference rate. Read from a quantities /
// hours sheet (a progress or labour return). Pure, deterministic; nothing is estimated that the sheet does not hold.
//
// Contract
//   measuredMile(sheets, { reference?: [from, to] period labels, rate?: number per hour }) ->
//     { ok: true, sheet, headerRow, cols: { period, qty, hours, flag? }, basis: 'flag' | 'reference', ref: { periods: [label], qty, hours, rate },
//       rows: [{ line, period, qty, hours, rate, impacted, lostH }], lostH, cost: number | null, unit (the quantity header's "(m3)", else 'units') }
//     | { ok: false, reason: 'no-header' | 'no-reference' | 'no-impacted' | 'no-rows', sheet?, cols? }
//   sheets: [{ name, rows }] (chat reference sheets). The header row names a period (period / week / month / date), a quantity (quantity /
//   qty / units / installed / output / production) and hours (hours / man-hours / mh / hrs). The impacted periods come from a column that
//   says so (impacted / disrupted / affected: yes / no, y / n, 1 / 0, true / false), else from `reference` (an inclusive range of period
//   labels in sheet order = the unimpacted periods, every other period impacted). Neither -> 'no-reference' (the caller asks which).
//   rate (unit per hour) = quantity / hours; lostH = max(0, hours - quantity / reference rate), rounded to 0.1 h; cost = lostH x `rate`.
//   referenceIn(msg) -> [from, to] | null   "reference periods W1 to W4", "unimpacted weeks 1-4", "measured mile W2-W5"

import { requireAnalysisWasm, wasmMeasuredMile } from '../../engine/analysisWasmBridge.ts';

export interface MeasuredMileSheet {
  name: string;
  rows?: unknown[][];
  grid?: unknown[][];
}

export interface MeasuredMileOptions {
  reference?: [string, string] | null;
  rate?: number | null;
}

export interface MeasuredMileCols {
  period?: string;
  qty?: string;
  hours?: string;
  flag?: string;
  [key: string]: string | undefined;
}

export interface MeasuredMileRow {
  line: number;
  period: string;
  qty: number;
  hours: number;
  rate: number;
  impacted: boolean;
  lostH: number;
}

export interface MeasuredMileRef {
  periods: string[];
  qty: number;
  hours: number;
  rate: number;
}

export type MeasuredMileResult =
  | {
      ok: true;
      sheet: string;
      headerRow: number;
      cols: MeasuredMileCols;
      basis: 'flag' | 'reference';
      ref: MeasuredMileRef;
      rows: MeasuredMileRow[];
      lostH: number;
      cost: number | null;
      unit: string;
    }
  | {
      ok: false;
      reason: 'no-header' | 'no-reference' | 'no-impacted' | 'no-rows';
      sheet?: string;
      cols?: MeasuredMileCols;
      periods?: string[];
    };

export function referenceIn(msg: unknown): [string, string] | null {
  const m = /\b(?:reference|unimpacted|un-impacted|measured\s+mile|baseline\s+productivity)\b[^.?!]{0,30}?\b(?:periods?|weeks?|months?|from)?\s*([a-z]*\s?\d+[a-z0-9]*)\s*(?:-|–|to|through|until)\s*([a-z]*\s?\d+[a-z0-9]*)\b/i.exec(String(msg || ''));
  return m ? [m[1].trim(), m[2].trim()] : null;
}

export function measuredMile(sheets: MeasuredMileSheet[] | null | undefined, { reference = null, rate = null }: MeasuredMileOptions = {}): MeasuredMileResult {
  return requireAnalysisWasm('measuredMile', wasmMeasuredMile<MeasuredMileResult>(sheets, { reference, rate }), { ok: false, reason: 'no-header' });
}
