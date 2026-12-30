import {
  requireIoWasm,
  wasmImportErrorSummary,
  wasmImportLogText,
  wasmImportNormalizeWarnings,
  wasmImportSkippedAndChanged,
  wasmImportSuggestFix,
} from '../engine/ioWasmBridge.ts';

export interface ImportDiagnosticLike {
  code?: string;
  severity?: string;
  message?: string;
  suggestion?: string;
}

export interface NormalizedImportWarning {
  message: string;
  fix: string;
  severity: string;
}

export interface SkippedOrChangedItem {
  what: string;
  why: string;
}

export interface ImportErrorSummary {
  status: 'error';
  kind: 'ERROR';
  name: string;
  size: number;
  headline: string;
  problem: string;
  whatToDo: string[];
  rawError: string;
  rows: [string, string | number][];
  flags: string[];
  changes: SkippedOrChangedItem[];
  warnings: string[];
  warningItems: NormalizedImportWarning[];
  logText?: string;
}

export function suggestFixForWarning(message: unknown, diagnostics: ImportDiagnosticLike[] = []): string {
  const msg = String(message || '').trim();
  return requireIoWasm('suggestFixForWarning', wasmImportSuggestFix(msg, Array.isArray(diagnostics) ? diagnostics : []));
}

export function normalizeWarnings(
  warnings: (string | { message?: string; fix?: string; severity?: string } | null | undefined)[] = [],
  diagnostics: ImportDiagnosticLike[] = [],
): NormalizedImportWarning[] {
  return requireIoWasm('normalizeWarnings', wasmImportNormalizeWarnings<NormalizedImportWarning[]>(warnings || [], diagnostics || []));
}

export function buildSkippedAndChanged(
  kind: string,
  project: Record<string, any> | null | undefined,
  meta: Record<string, any> = {},
): SkippedOrChangedItem[] {
  return requireIoWasm('buildSkippedAndChanged', wasmImportSkippedAndChanged<SkippedOrChangedItem[]>(kind, project ?? null, meta || {}));
}

export function buildImportLogText(summary: Record<string, any> | null | undefined): string {
  if (!summary) return '';
  return requireIoWasm('buildImportLogText', wasmImportLogText(summary));
}

export function buildImportErrorSummary(name: unknown, rawMessage: unknown, opts: { size?: number } = {}): ImportErrorSummary {
  const file = String(name || 'file');
  const raw = String(rawMessage || 'Unknown import error').trim();
  return requireIoWasm('buildImportErrorSummary', wasmImportErrorSummary<ImportErrorSummary>(file, raw, Number(opts?.size) || 0));
}
