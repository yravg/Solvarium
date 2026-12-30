import { downloadFile } from '../util/download.ts';
import {
  requireIoWasm,
  wasmProgressSheetApply,
  wasmProgressSheetExport,
  wasmProgressSheetParse,
} from '../engine/ioWasmBridge.ts';

export const PROGRESS_XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const PROGRESS_SHEET_HEADERS = [
  'Activity ID',
  'Activity Name',
  'WBS',
  'Planned Start',
  'Planned Finish',
  'Status',
  '% Complete',
  'Actual Start',
  'Actual Finish',
  'Remaining Duration',
  'Site Notes',
] as const;

export type ProgressStatusValue = 'Not Started' | 'In Progress' | 'Complete';

export interface SiteProgressRow {
  id: string;
  name: string;
  wbs: string;
  plannedStart: string;
  plannedFinish: string;
  status: ProgressStatusValue;
  pct: number;
  actualStart: string;
  actualFinish: string;
  remDur: number;
  siteNotes: string;
}

export interface ProgressFieldChange {
  field: 'status' | 'pct' | 'actualStart' | 'actualFinish' | 'remDur' | 'siteNotes';
  label: string;
  before: string;
  after: string;
}

export interface ProgressActivityDiff {
  id: string;
  name: string;
  fields: ProgressFieldChange[];
  patch: {
    status: ProgressStatusValue;
    pct: number;
    actualStart: string;
    actualFinish: string;
    remDur: number;
    siteNotes: string;
  };
}

export interface SiteProgressParseResult {
  ok: boolean;
  sheetName: string;
  totalRows: number;
  matchedCount: number;
  unchangedCount: number;
  changes: ProgressActivityDiff[];
  unknownIds: string[];
  warnings: string[];
  errors: string[];
}

export interface SiteProgressExportResult {
  bytes: Uint8Array;
  filename: string;
  rowCount: number;
  mime: string;
}

export function exportSiteProgressSheetXlsx(
  project: Record<string, unknown>,
  cpm?: Record<string, unknown> | null,
  startISO = '2026-01-05',
): SiteProgressExportResult {
  const w = requireIoWasm('exportSiteProgressSheetXlsx', wasmProgressSheetExport(project, cpm ?? null, startISO));
  return { bytes: w.bytes, filename: w.filename, rowCount: w.rowCount, mime: PROGRESS_XLSX_MIME };
}

export function downloadSiteProgressSheet(
  project: Record<string, unknown>,
  cpm?: Record<string, unknown> | null,
  startISO = '2026-01-05',
): SiteProgressExportResult {
  const out = exportSiteProgressSheetXlsx(project, cpm, startISO);
  downloadFile(out.filename, new Blob([out.bytes as unknown as BlobPart], { type: out.mime }), out.mime);
  return out;
}

export function parseSiteProgressSheetXlsx(
  bytes: Uint8Array | ArrayBuffer,
  project: Record<string, unknown>,
  startISO = '2026-01-05',
): SiteProgressParseResult {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return requireIoWasm('parseSiteProgressSheetXlsx', wasmProgressSheetParse<SiteProgressParseResult>(u8, project, startISO));
}

export function applySiteProgressDiff(
  project: Record<string, unknown>,
  diff: SiteProgressParseResult | ProgressActivityDiff[],
  startISO = '2026-01-05',
): Record<string, unknown> {
  return requireIoWasm('applySiteProgressDiff', wasmProgressSheetApply<Record<string, unknown>>(project, diff, startISO));
}
