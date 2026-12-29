import { requireIoWasm, wasmRptParse } from '../engine/ioWasmBridge.ts';

export interface ParsedRptSuccess {
  ok: true;
  name: string;
  area: string;
  columns: string[];
  groupBy: string;
  sortBy: string;
  filterSummary: string;
  rawFields: string[];
  warnings: string[];
}

export interface ParsedRptError {
  ok: false;
  error: string;
  warnings: string[];
}

export type ParsedRptResult = ParsedRptSuccess | ParsedRptError;

export function parseRptText(text: unknown, fallbackName = 'Imported Report'): ParsedRptResult {
  return requireIoWasm('parseRptText', wasmRptParse<ParsedRptResult>(String(text || ''), fallbackName));
}
