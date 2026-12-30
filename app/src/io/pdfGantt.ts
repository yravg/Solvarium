import { requireIoWasm, wasmPdfGanttCsv, wasmPdfGanttDateCheck, wasmPdfGanttExtract } from '../engine/ioWasmBridge.ts';

export interface PdfGanttRow {
  id: string;
  name: string;
  dur: number;
  start: string;
  finish: string;
  page: number;
}

export interface PdfGanttRowsResult {
  rows: PdfGanttRow[];
  pages: number;
}

export function ganttRows(text: unknown): PdfGanttRowsResult {
  const w = requireIoWasm('ganttRows', wasmPdfGanttExtract<{ ok: boolean; rows: PdfGanttRow[]; pages: number }>(String(text || '')));
  return { rows: w.rows, pages: w.pages };
}

export function dateCheck(r: Pick<PdfGanttRow, 'dur' | 'start' | 'finish'>): string | null {
  const wr = requireIoWasm('dateCheck', wasmPdfGanttDateCheck({ id: '', name: '', page: 1, ...r }));
  return wr.issue ?? null;
}

export const ganttCsv = (rows: ReadonlyArray<Pick<PdfGanttRow, 'id' | 'name' | 'dur' | 'start'>>): string =>
  requireIoWasm('ganttCsv', wasmPdfGanttCsv(rows.map((r) => ({ finish: '', page: 1, ...r }))));
