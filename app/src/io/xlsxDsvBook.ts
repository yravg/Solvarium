import { MAX_UPLOAD_BYTES } from './uploadGuard.ts';
import type { NamedRef } from './xlsxNames.ts';
import { requireIoWasm, wasmXlsxDsvBookRead, wasmXlsxDsvShiftFormula } from '../engine/ioWasmBridge.ts';

export type DsvCellScalar = string | number | boolean | null;
export type DsvCellValue = DsvCellScalar | { v: DsvCellScalar; f: string };

export interface DsvConditionalFormat {
  range: string;
  formula: string;
}

export interface DsvValidation {
  range: string;
  list: string;
}

export interface DsvSheet {
  name: string;
  hidden: boolean;
  rows: DsvCellValue[][];
  shapes: string[];
  cf: DsvConditionalFormat[];
  validations: DsvValidation[];
}

export interface DsvExternalLink {
  target: string;
  found: null;
}

export interface DsvPivot {
  sheet: string;
  name: string;
  cacheRows: number;
}

export interface DsvChart {
  sheet: string;
  title: string;
}

export interface DsvBook {
  sheets: DsvSheet[];
  names: NamedRef[];
  links: DsvExternalLink[];
  pivots: DsvPivot[];
  charts: DsvChart[];
  active: string | null;
  saved: number | null;
  excluded: string[];
}

export function shiftFormula(f: string, dr: number, dc: number): string {
  if (!dr && !dc) return f;
  return requireIoWasm('shiftFormula', wasmXlsxDsvShiftFormula(f, dr, dc));
}

export function readDsvBook(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>): DsvBook {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer);
  if (u8.length > MAX_UPLOAD_BYTES) throw new Error('the workbook is larger than ' + Math.round(MAX_UPLOAD_BYTES / 1048576) + ' MB');
  const w = requireIoWasm('readDsvBook', wasmXlsxDsvBookRead<DsvBook>(u8));
  if (w.ok && w.book) {
    for (const s of w.book.sheets) {
      for (const row of s.rows) {
        for (let i = 0; i < row.length; i++) {
          const c = row[i];
          if (c && typeof c === 'object' && 'f' in c && 'v' in c) row[i] = { v: c.v, f: c.f };
        }
      }
    }
    return w.book;
  }
  throw new Error(w.error || 'not an Excel workbook (.xlsx / .xlsm)');
}
