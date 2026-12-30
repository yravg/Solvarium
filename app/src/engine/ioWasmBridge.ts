// Strict TypeScript WASM bridge for Wave 1–4 Rust IO modules in `solvarium-wasm` (`src/io.rs`):
//   - Wave 1: PLF, RPT, SCNF, Spider Modes, EXIF, Acumen Metrics XML, PDF Gantt, XLSX Names,
//             XER Sched Options, P6 Task Fields, Assignments, XER Export Check
//   - Wave 2: SafeZip/Gunzip/SHA256, XER Archive, PLF Layout, AFW, Import Summary, PPTX Write,
//             Progress Sheet XLSX, XLSX Templates, Acumen Risk, SPRJ Knowledge, Spider Carry,
//             XER UDF, P6 Memo, P6 Alias
//   - Wave 3: Acumen Import, Field DOCX/PDF/XLSX, S-Curve XLSX, XLSX NTP/CD/DSV/Patch,
//             What-If Template, Spider Org/Model/Edit, XER Plan
//   - Wave 4: XLSX Gantt, Import Templates, Spider JSON, XER Export, Parity Interchange Audit,
//             Scenario Delivery
//
// Respects `engineApi.enabled()` (`?engine=js` opt-out) and returns `null` cleanly whenever
// WASM is unavailable, not yet loaded, or opted out so JS fallbacks continue seamlessly.

import { engineApi } from './engineApi.js';

interface WasmRawResult {
  ok: boolean;
  fallback: boolean;
  value: unknown;
}

interface WasmEngineDoor {
  enabled: () => boolean;
  isIoLoaded: () => boolean;
  load: (mod?: unknown) => Promise<boolean>;
  loadNodeSync: () => boolean;
  ioRawCall: (fnName: string, args: unknown[]) => WasmRawResult;
}

const door: WasmEngineDoor = {
  enabled: () => (engineApi as unknown as WasmEngineDoor).enabled(),
  isIoLoaded: () => (engineApi as unknown as WasmEngineDoor).isIoLoaded(),
  load: (mod) => (engineApi as unknown as WasmEngineDoor).load(mod),
  loadNodeSync: () => (engineApi as unknown as WasmEngineDoor).loadNodeSync(),
  ioRawCall: (fnName, args) =>
    (engineApi as unknown as WasmEngineDoor).ioRawCall(fnName, args),
};

function ensureIoWasm(): boolean {
  if (!door.enabled()) return false;
  if (door.isIoLoaded()) return true;
  return door.loadNodeSync();
}

export function preloadIoWasm(): Promise<boolean> {
  if (!door.enabled()) return Promise.resolve(false);
  if (door.isIoLoaded() || door.loadNodeSync()) return Promise.resolve(true);
  return door.load();
}

export function requireIoWasm<T>(op: string, result: T | null): T {
  if (result !== null) return result;
  if (!door.enabled()) {
    throw new Error(`[ioWasm] ${op} requires Rust/WASM (disabled via SOLV_ENGINE=js or ?engine=js)`);
  }
  throw new Error(`[ioWasm] ${op} requires solvarium-wasm (run: node scripts/build-engine-wasm.mjs)`);
}

export function isIoWasmEnabled(): boolean {
  return door.enabled();
}

export function isIoWasmReady(): boolean {
  if (!ensureIoWasm()) return false;
  const res = door.ioRawCall('io_sha256_hex', [new Uint8Array(0)]);
  return res.ok && typeof res.value === 'string' && res.value.length === 64;
}

export function b64ToBytes(b64: string): Uint8Array {
  if (typeof globalThis.atob === 'function') {
    const bin = globalThis.atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const Buf = (globalThis as unknown as { Buffer?: { from: (s: string, enc: string) => Uint8Array } }).Buffer;
  if (Buf) return new Uint8Array(Buf.from(b64, 'base64'));
  return new Uint8Array(0);
}

export function bytesToB64(bytes: Uint8Array): string {
  const Buf = (globalThis as unknown as { Buffer?: { from: (b: Uint8Array) => { toString: (enc: string) => string } } }).Buffer;
  if (Buf) return Buf.from(bytes).toString('base64');
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return globalThis.btoa(bin);
}

function callJson<T>(fnName: string, args: unknown[]): T | null {
  if (!ensureIoWasm()) return null;
  const res = door.ioRawCall(fnName, args);
  if (!res.ok || typeof res.value !== 'string') return null;
  try {
    return JSON.parse(res.value) as T;
  } catch {
    return null;
  }
}

function callString(fnName: string, args: unknown[]): string | null {
  if (!ensureIoWasm()) return null;
  const res = door.ioRawCall(fnName, args);
  if (!res.ok || typeof res.value !== 'string') return null;
  return res.value;
}

function callBytes(fnName: string, args: unknown[]): Uint8Array | null {
  if (!ensureIoWasm()) return null;
  const res = door.ioRawCall(fnName, args);
  if (!res.ok || !(res.value instanceof Uint8Array)) return null;
  return res.value;
}

function callNumber(fnName: string, args: unknown[]): number | null {
  if (!ensureIoWasm()) return null;
  const res = door.ioRawCall(fnName, args);
  if (!res.ok || typeof res.value !== 'number') return null;
  return res.value;
}

function toU8(input: Uint8Array | ArrayBuffer): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

// ============================================================================
// Wave 1 Bridges
// ============================================================================

export interface PlfParseResult {
  ok: boolean;
  doc?: Record<string, unknown>;
  error?: string;
  offset?: number;
}

export function wasmPlfParse(text: string): PlfParseResult | null {
  return callJson<PlfParseResult>('io_plf_parse', [text]);
}

export function wasmPlfParseBytes(bytes: Uint8Array | ArrayBuffer): PlfParseResult | null {
  return callJson<PlfParseResult>('io_plf_parse_bytes', [toU8(bytes)]);
}

export function wasmPlfWrite(doc: unknown): string | null {
  const res = callJson<{ ok: boolean; value?: string }>('io_plf_write', [JSON.stringify(doc)]);
  return res?.ok && typeof res.value === 'string' ? res.value : null;
}

export function wasmPlfWriteBytes(doc: unknown): Uint8Array | null {
  const out = callBytes('io_plf_write_bytes', [JSON.stringify(doc)]);
  return out && out.length > 0 ? out : null;
}

export function wasmRptParse<T = Record<string, unknown>>(text: string, fallbackName = ''): T | null {
  return callJson<T>('io_rpt_parse', [text, fallbackName]);
}

export function wasmScnfDecode(bytes: Uint8Array | ArrayBuffer): string | null {
  return callString('io_scnf_decode', [toU8(bytes)]);
}

export function wasmScnfRead<T = Record<string, unknown>>(text: string, fileName = ''): T | null {
  return callJson<T>('io_scnf_read', [text, fileName]);
}

export function wasmScnfWrite(input: unknown): string | null {
  const res = callJson<{ ok: boolean; value?: string }>('io_scnf_write', [JSON.stringify(input)]);
  return res?.ok && typeof res.value === 'string' ? res.value : null;
}

export function wasmSpiderModesImport<T = Record<string, unknown>>(rows: unknown[]): T | null {
  return callJson<T>('io_spider_modes_import', [JSON.stringify(rows)]);
}

export function wasmExifDate(bytes: Uint8Array | ArrayBuffer): string | null {
  const s = callString('io_exif_date', [toU8(bytes)]);
  return s === null ? null : s;
}

export function wasmAcumenMetricsXmlRead<T = Record<string, unknown>>(
  text: string,
): { ok: boolean; library?: T; error?: string } | null {
  return callJson('io_acumen_metrics_xml_read', [text]);
}

export function wasmPdfGanttExtract<T = Record<string, unknown>>(text: string): T | null {
  return callJson<T>('io_pdf_gantt_extract', [text]);
}

export function wasmPdfGanttDateCheck(row: unknown): { ok: boolean; issue?: string | null } | null {
  return callJson('io_pdf_gantt_date_check', [JSON.stringify(row)]);
}

export function wasmPdfGanttCsv(rows: unknown[]): string | null {
  const res = callJson<{ ok: boolean; value?: string }>('io_pdf_gantt_csv', [JSON.stringify(rows)]);
  return res?.ok && typeof res.value === 'string' ? res.value : null;
}

export function wasmXlsxNamesRemap<T = Record<string, unknown>>(input: unknown): T | null {
  return callJson<T>('io_xlsx_names_remap', [JSON.stringify(input)]);
}

export function wasmXlsxNamesParse<T = unknown[]>(wbXml: string): T | null {
  return callJson<T>('io_xlsx_names_parse', [wbXml]);
}

export function wasmXlsxNamesPatch(wbXml: string, refs: Array<string | null>): string | null {
  const res = callJson<{ ok: boolean; value?: string }>('io_xlsx_names_patch', [wbXml, JSON.stringify(refs)]);
  return res?.ok && typeof res.value === 'string' ? res.value : null;
}

export function wasmXerSchedOptions<T = Record<string, unknown>>(xerText: string, projId = ''): T | null {
  return callJson<T>('io_xer_sched_options', [xerText, projId]);
}

export function wasmP6TaskFields<T = Record<string, unknown>>(payload: unknown): T | null {
  return callJson<T>('io_p6_task_fields', [JSON.stringify(payload)]);
}

export function wasmDeriveDemand<T = Record<string, unknown>>(rows: unknown[]): T | null {
  return callJson<T>('io_derive_demand', [JSON.stringify(rows)]);
}

export function wasmXerCheckExport<T = Record<string, unknown>>(project: unknown, hoursPerDay = 8): T | null {
  return callJson<T>('io_xer_check_export', [JSON.stringify(project), hoursPerDay]);
}

// ============================================================================
// Wave 2 Bridges
// ============================================================================

export function wasmSafeZipNames(bytes: Uint8Array | ArrayBuffer): { ok: boolean; names?: string[]; error?: string } | null {
  return callJson('io_safe_zip_names', [toU8(bytes)]);
}

export function wasmSafeZipEntries(
  bytes: Uint8Array | ArrayBuffer,
): { ok: boolean; entries?: Array<Record<string, unknown>>; error?: string } | null {
  return callJson('io_safe_zip_entries', [toU8(bytes)]);
}

export function wasmSafeUnzip(
  bytes: Uint8Array | ArrayBuffer,
  opts?: Record<string, unknown>,
): { ok: boolean; files?: Record<string, Uint8Array>; error?: string } | null {
  const raw = callJson<{ ok: boolean; files?: Record<string, string>; error?: string }>(
    'io_safe_unzip',
    [toU8(bytes), opts ? JSON.stringify(opts) : ''],
  );
  if (!raw) return null;
  if (!raw.ok || !raw.files) return { ok: false, error: raw.error };
  const files: Record<string, Uint8Array> = {};
  for (const [k, b64] of Object.entries(raw.files)) {
    files[k] = b64ToBytes(b64);
  }
  return { ok: true, files };
}

export function wasmSafeZipWrite(
  entries: Array<{ name: string; data: Uint8Array | string }>,
  level = 6,
): Uint8Array | null {
  const encoded = entries.map((e) =>
    typeof e.data === 'string'
      ? { name: e.name, text: e.data }
      : { name: e.name, b64: bytesToB64(e.data) },
  );
  const out = callBytes('io_safe_zip_write', [JSON.stringify(encoded), level]);
  return out && out.length > 0 ? out : null;
}

export function wasmGunzipLimited(bytes: Uint8Array | ArrayBuffer, maxBytes = 0): Uint8Array | null {
  const out = callBytes('io_gunzip_limited', [toU8(bytes), maxBytes]);
  return out && out.length > 0 ? out : null;
}

export function wasmSha256Hex(bytes: Uint8Array | ArrayBuffer): string | null {
  return callString('io_sha256_hex', [toU8(bytes)]);
}

export function wasmXerArchiveRead(
  bytes: Uint8Array | ArrayBuffer,
): { ok: boolean; pack?: boolean; entries?: Array<{ name: string; bytes: Uint8Array }>; error?: string } | null {
  const raw = callJson<{
    ok: boolean;
    pack?: boolean;
    entries?: Array<{ name: string; b64: string }>;
    error?: string;
  }>('io_xer_archive_read', [toU8(bytes)]);
  if (!raw) return null;
  if (!raw.ok) return { ok: false, error: raw.error };
  if (raw.pack) return { ok: true, pack: true };
  return {
    ok: true,
    pack: false,
    entries: (raw.entries || []).map((e) => ({ name: e.name, bytes: b64ToBytes(e.b64) })),
  };
}

export function wasmPlfLayoutAll<T = Record<string, unknown>>(text: string, state?: unknown): T | null {
  return callJson<T>('io_plf_layout_all', [text, state ? JSON.stringify(state) : '']);
}

export function wasmPlfLayoutFromDoc<T = Record<string, unknown>>(doc: unknown): T | null {
  return callJson<T>('io_plf_layout_from_doc', [JSON.stringify(doc)]);
}

export function wasmAfwReadMetrics<T = Record<string, unknown>>(bytes: Uint8Array | ArrayBuffer): T | null {
  return callJson<T>('io_afw_read_metrics', [toU8(bytes)]);
}

export function wasmAfwReadRiskOutputs<T = Record<string, unknown>>(
  bytes: Uint8Array | ArrayBuffer,
  includeRaw = false,
): { ok: boolean; result?: T; error?: string } | null {
  return callJson('io_afw_read_risk_outputs', [toU8(bytes), includeRaw]);
}

export function wasmImportSuggestFix(warning: string, diags: unknown[] = []): string | null {
  const res = callJson<{ ok: boolean; fix?: string }>('io_import_suggest_fix', [
    warning,
    JSON.stringify(diags),
  ]);
  return res?.ok && typeof res.fix === 'string' ? res.fix : null;
}

export function wasmImportNormalizeWarnings<T = unknown[]>(warnings: unknown[], diags: unknown[] = []): T | null {
  return callJson<T>('io_import_normalize_warnings', [JSON.stringify(warnings), JSON.stringify(diags)]);
}

export function wasmImportSkippedAndChanged<T = unknown[]>(
  kind: string,
  project: unknown,
  meta: unknown,
): T | null {
  return callJson<T>('io_import_skipped_and_changed', [
    kind,
    project == null ? '' : JSON.stringify(project),
    JSON.stringify(meta ?? null),
  ]);
}

export function wasmImportLogText(summary: unknown): string | null {
  return callString('io_import_log_text', [JSON.stringify(summary ?? null)]);
}

export function wasmImportErrorSummary<T = Record<string, unknown>>(
  name: string,
  message: string,
  sizeBytes: number,
): T | null {
  return callJson<T>('io_import_error_summary', [name, message, sizeBytes]);
}

export function wasmPptxParts(model: unknown): Record<string, string> | null {
  return callJson<Record<string, string>>('io_pptx_parts', [JSON.stringify(model)]);
}

export function wasmPptxToBytes(model: unknown): Uint8Array | null {
  const out = callBytes('io_pptx_to_bytes', [JSON.stringify(model)]);
  return out && out.length > 0 ? out : null;
}

export function wasmProgressSheetExport(
  project: unknown,
  cpm: unknown,
  startIso: string,
): { filename: string; rowCount: number; bytes: Uint8Array } | null {
  const res = callJson<{ ok: boolean; filename?: string; rowCount?: number; bytesB64?: string }>(
    'io_progress_sheet_export',
    [JSON.stringify(project), cpm == null ? '' : JSON.stringify(cpm), startIso],
  );
  if (!res?.ok || !res.bytesB64 || !res.filename) return null;
  return { filename: res.filename, rowCount: res.rowCount ?? 0, bytes: b64ToBytes(res.bytesB64) };
}

export function wasmProgressSheetParse<T = Record<string, unknown>>(
  bytes: Uint8Array | ArrayBuffer,
  project: unknown,
  startIso: string,
): T | null {
  return callJson<T>('io_progress_sheet_parse', [toU8(bytes), JSON.stringify(project), startIso]);
}

export function wasmProgressSheetApply<T = Record<string, unknown>>(
  project: unknown,
  parsed: unknown,
  startIso: string,
): T | null {
  return callJson<T>('io_progress_sheet_apply', [JSON.stringify(project), JSON.stringify(parsed), startIso]);
}

export function wasmXlsxTemplatesNormHeader(header: string): string | null {
  return callString('io_xlsx_templates_norm_header', [header]);
}

export function wasmXlsxTemplatesCellSerial(cell: unknown, date1904 = false): number | null {
  const res = callJson<{ ok: boolean; serial?: number | null }>('io_xlsx_templates_cell_serial', [
    JSON.stringify(cell ?? null),
    date1904,
  ]);
  return res?.ok ? (res.serial ?? null) : null;
}

export function wasmXlsxTemplatesFingerprint<T = Record<string, unknown>>(
  rows: unknown,
  maxRows = 60,
): T | null {
  return callJson<T>('io_xlsx_templates_fingerprint', [JSON.stringify(rows), maxRows]);
}

export function wasmAcumenRiskParseUncertainty<T = Record<string, unknown>>(
  xml: string,
): { ok: boolean; template?: T; error?: string } | null {
  return callJson('io_acumen_risk_parse_uncertainty', [xml]);
}

export function wasmAcumenRiskParseEvent<T = Record<string, unknown>>(
  xml: string,
): { ok: boolean; template?: T; error?: string } | null {
  return callJson('io_acumen_risk_parse_event', [xml]);
}

export function wasmAcumenRiskSniff<T = Record<string, unknown>>(bytes: Uint8Array | ArrayBuffer): T | null {
  return callJson<T>('io_acumen_risk_sniff', [toU8(bytes)]);
}

export function wasmAcumenRiskEval<T = Record<string, unknown>>(payload: unknown): T | null {
  return callJson<T>('io_acumen_risk_eval', [JSON.stringify(payload)]);
}

export function wasmSprjKnowledge<T = Record<string, unknown>>(): T | null {
  return callJson<T>('io_sprj_knowledge', []);
}

export function wasmSpiderCarryRoundtrip<T = Record<string, unknown>>(
  sp: unknown,
  keep: unknown,
  reduced: unknown,
): T | null {
  return callJson<T>('io_spider_carry_roundtrip', [
    JSON.stringify(sp),
    JSON.stringify(keep),
    JSON.stringify(reduced),
  ]);
}

export function wasmXerAddUserFields(xer: string, project: unknown): string | null {
  const res = callJson<{ ok: boolean; value?: string }>('io_xer_add_user_fields', [
    xer,
    JSON.stringify(project),
  ]);
  return res?.ok && typeof res.value === 'string' ? res.value : null;
}

export function wasmP6SafeMemo(html: string): string | null {
  return callString('io_p6_safe_memo', [html]);
}

export function wasmP6ApplyW4Import<T = Record<string, unknown>>(
  xer: string,
  taskIdMap: Record<string, string>,
  stepCounts: Record<string, number>,
): T | null {
  return callJson<T>('io_p6_apply_w4_import', [
    xer,
    JSON.stringify(taskIdMap),
    JSON.stringify(stepCounts),
  ]);
}

export function wasmP6ApplyAliases<T = Record<string, unknown>>(project: unknown): T | null {
  return callJson<T>('io_p6_apply_aliases', [JSON.stringify(project)]);
}

// ============================================================================
// Wave 3 Bridges
// ============================================================================

export function wasmAcumenQuantile(hist: Array<[number, number]>, q: number): number | null {
  const res = callJson<{ ok: boolean; value?: number | null }>('io_acumen_quantile', [
    JSON.stringify(hist),
    q,
  ]);
  return res?.ok && typeof res.value === 'number' ? res.value : null;
}

export function wasmAcumenImport<T = Record<string, unknown>>(
  name: string,
  bytes: Uint8Array | ArrayBuffer,
  mode = 'risk',
): { ok: boolean; result?: T; error?: string } | null {
  return callJson('io_acumen_import', [name, toU8(bytes), mode]);
}

export function wasmFieldDocxRead<T = Record<string, unknown>>(
  bytes: Uint8Array | ArrayBuffer,
): { ok: boolean; doc?: T; error?: string } | null {
  return callJson('io_field_docx_read', [toU8(bytes)]);
}

export function wasmFieldDocxMom<T = Record<string, unknown>>(
  bytes: Uint8Array | ArrayBuffer,
): { ok: boolean; doc?: Record<string, unknown>; mom?: T; error?: string } | null {
  return callJson('io_field_docx_mom', [toU8(bytes)]);
}

export function wasmFieldDocxDiff<T = Record<string, unknown>>(
  bytes1: Uint8Array | ArrayBuffer,
  bytes2: Uint8Array | ArrayBuffer,
): T | null {
  return callJson<T>('io_field_docx_diff', [toU8(bytes1), toU8(bytes2)]);
}

export function wasmFieldPdfProbe<T = Record<string, unknown>>(pdfBytes: Uint8Array | ArrayBuffer): T | null {
  return callJson<T>('io_field_pdf_probe', [toU8(pdfBytes)]);
}

export function wasmFieldPdfAnchorMap<T = Record<string, unknown>>(words: unknown[], profile: unknown): T | null {
  return callJson<T>('io_field_pdf_anchor_map', [JSON.stringify(words), JSON.stringify(profile)]);
}

export function wasmFieldPdfCrossCheck<T = Record<string, unknown>>(
  pdfVals: Record<string, unknown>,
  twinVals: Record<string, unknown>,
): T | null {
  return callJson<T>('io_field_pdf_cross_check', [JSON.stringify(pdfVals), JSON.stringify(twinVals)]);
}

export function wasmFieldPdfHelpers<T = Record<string, unknown>>(
  payload: unknown,
  rgba: Uint8Array | ArrayBuffer = new Uint8Array(0),
): T | null {
  return callJson<T>('io_field_pdf_helpers', [JSON.stringify(payload), toU8(rgba)]);
}

export function wasmFieldPdfDespeckle(
  rgba: Uint8Array | ArrayBuffer,
  width: number,
  height: number,
): Uint8Array | null {
  return callBytes('io_field_pdf_despeckle', [toU8(rgba), width, height]);
}

export function wasmFieldXlsxReadPob<T = Record<string, unknown>>(
  bytes: Uint8Array | ArrayBuffer,
  vessel: string,
): { ok: boolean; pob?: T; error?: string } | null {
  return callJson('io_field_xlsx_read_pob', [toU8(bytes), vessel]);
}

export function wasmFieldXlsxMapTemplate<T = Record<string, unknown>>(
  bytes: Uint8Array | ArrayBuffer,
  profile: unknown,
): { ok: boolean; mapped?: T; error?: string } | null {
  return callJson('io_field_xlsx_map_template', [toU8(bytes), JSON.stringify(profile)]);
}

export function wasmFieldXlsxWriteRoster(rows: unknown[], dateIso: string): Uint8Array | null {
  const out = callBytes('io_field_xlsx_write_roster', [JSON.stringify(rows), dateIso]);
  return out && out.length > 0 ? out : null;
}

export function wasmFieldXlsxHelpers<T = Record<string, unknown>>(
  days: unknown[],
  filenames: string[],
  units: string[],
): T | null {
  return callJson<T>('io_field_xlsx_helpers', [
    JSON.stringify(days),
    JSON.stringify(filenames),
    JSON.stringify(units),
  ]);
}

export function wasmScurveBuildSeries<T = Record<string, unknown>>(
  project: unknown,
  cpm: unknown,
  opts: unknown = {},
): T | null {
  return callJson<T>('io_scurve_build_series', [
    JSON.stringify(project),
    JSON.stringify(cpm),
    JSON.stringify(opts),
  ]);
}

export function wasmScurveExportXlsx(
  project: unknown,
  cpm: unknown,
  opts: unknown = {},
): { name: string; bytes: Uint8Array } | null {
  const res = callJson<{ ok: boolean; name?: string; bytesB64?: string }>('io_scurve_export_xlsx', [
    JSON.stringify(project),
    JSON.stringify(cpm),
    JSON.stringify(opts),
  ]);
  if (!res?.ok || !res.name || !res.bytesB64) return null;
  return { name: res.name, bytes: b64ToBytes(res.bytesB64) };
}

export function wasmEarnedHoursExportXlsx(
  project: unknown,
  cpm: unknown,
  opts: unknown = {},
): { name: string; bytes: Uint8Array } | null {
  const res = callJson<{ ok: boolean; name?: string; bytesB64?: string }>(
    'io_earned_hours_export_xlsx',
    [JSON.stringify(project), JSON.stringify(cpm), JSON.stringify(opts)],
  );
  if (!res?.ok || !res.name || !res.bytesB64) return null;
  return { name: res.name, bytes: b64ToBytes(res.bytesB64) };
}

export function wasmXlsxNtpEval<T = Record<string, unknown>>(
  input: unknown,
  traceRef = '',
  depRef = '',
): T | null {
  return callJson<T>('io_xlsx_ntp_eval', [JSON.stringify(input), traceRef, depRef]);
}

export function wasmXlsxNtpSheetCells<T = unknown[]>(sheetXml: string, sst: string[]): T | null {
  return callJson<T>('io_xlsx_ntp_sheet_cells', [sheetXml, JSON.stringify(sst)]);
}

export function wasmXlsxNtpWriteCached(sheetXml: string, cells: unknown[]): string | null {
  return callString('io_xlsx_ntp_write_cached', [sheetXml, JSON.stringify(cells)]);
}

export function wasmXlsxCdBookRead<T = Record<string, unknown>>(cells: unknown[]): T | null {
  return callJson<T>('io_xlsx_cd_book_read', [JSON.stringify(cells)]);
}

export function wasmXlsxDsvShiftFormula(formula: string, rowDelta: number, colDelta: number): string | null {
  return callString('io_xlsx_dsv_shift_formula', [formula, rowDelta, colDelta]);
}

export function wasmXlsxDsvBookRead<T = Record<string, unknown>>(
  bytes: Uint8Array | ArrayBuffer,
): { ok: boolean; book?: T; error?: string } | null {
  return callJson('io_xlsx_dsv_book_read', [toU8(bytes)]);
}

export function wasmXlsxPatchSerialOf(ms: number): number | null {
  return callNumber('io_xlsx_patch_serial_of', [ms]);
}

export function wasmXlsxBookToBytes(book: unknown): Uint8Array | null {
  const out = callBytes('io_xlsx_book_to_bytes', [JSON.stringify(book)]);
  return out && out.length > 0 ? out : null;
}

export function wasmXlsxPatch(
  bytes: Uint8Array | ArrayBuffer,
  ops: unknown[],
): { ok: boolean; report?: Record<string, unknown>; bytes?: Uint8Array; error?: string } | null {
  const raw = callJson<{
    ok: boolean;
    report?: Record<string, unknown>;
    bytesB64?: string;
    error?: string;
  }>('io_xlsx_patch', [toU8(bytes), JSON.stringify(ops)]);
  if (!raw) return null;
  if (!raw.ok || !raw.bytesB64) return { ok: false, error: raw.error };
  return { ok: true, report: raw.report, bytes: b64ToBytes(raw.bytesB64) };
}

export function wasmXlsxLogRowsOp<T = Record<string, unknown>>(
  book: unknown,
  readMeta: unknown,
  fixed: unknown[],
  endMs: number,
): { ok: boolean; op?: T; error?: string } | null {
  return callJson('io_xlsx_log_rows_op', [
    JSON.stringify(book),
    JSON.stringify(readMeta),
    JSON.stringify(fixed),
    endMs,
  ]);
}

export function wasmWhatIfTemplateRewrite(
  bytes: Uint8Array | ArrayBuffer,
  sheet: string,
  bodyStartRow: number,
  startCol: number,
  endCol: number,
  plans: unknown[],
): { ok: boolean; rows?: number; recalc?: number; bytes?: Uint8Array; error?: string } | null {
  const raw = callJson<{
    ok: boolean;
    rows?: number;
    recalc?: number;
    bytesB64?: string;
    error?: string;
  }>('io_whatif_template_rewrite', [
    toU8(bytes),
    sheet,
    bodyStartRow,
    startCol,
    endCol,
    JSON.stringify(plans),
  ]);
  if (!raw) return null;
  if (!raw.ok || !raw.bytesB64) return { ok: false, error: raw.error };
  return { ok: true, rows: raw.rows, recalc: raw.recalc, bytes: b64ToBytes(raw.bytesB64) };
}

export function wasmSpiderOrgProgramme<T = Record<string, unknown>>(sp: unknown, name = ''): T | null {
  return callJson<T>('io_spider_org_programme', [JSON.stringify(sp), name]);
}

export function wasmSpiderModelExt<T = Record<string, unknown>>(sp: unknown, project: unknown): T | null {
  return callJson<T>('io_spider_model_ext', [JSON.stringify(sp), JSON.stringify(project)]);
}

export function wasmSpiderEditSync<T = Record<string, unknown>>(project: unknown, base: unknown): T | null {
  return callJson<T>('io_spider_edit_sync', [JSON.stringify(project), JSON.stringify(base)]);
}

export function wasmXerPlanApply<T = Record<string, unknown>>(
  project: unknown,
  cpm: unknown,
  startIso = '',
  xerText = '',
  code = '',
): T | null {
  return callJson<T>('io_xer_plan_apply', [
    JSON.stringify(project),
    cpm == null ? '' : JSON.stringify(cpm),
    startIso,
    xerText,
    code,
  ]);
}

// ============================================================================
// Wave 4 Bridges
// ============================================================================

export function wasmXlsxGanttCsvToWorkbook(csvBytes: Uint8Array | ArrayBuffer): Uint8Array | null {
  const out = callBytes('io_xlsx_gantt_csv_to_workbook', [toU8(csvBytes)]);
  return out && out.length > 0 ? out : null;
}

export function wasmXlsxGanttListSheets<T = Array<Record<string, unknown>>>(
  xlsxBytes: Uint8Array | ArrayBuffer,
): { ok: boolean; sheets?: T; error?: string } | null {
  return callJson('io_xlsx_gantt_list_sheets', [toU8(xlsxBytes)]);
}

export function wasmXlsxGanttUncertaintyToWorkbook(rows: unknown[]): Uint8Array | null {
  const out = callBytes('io_xlsx_gantt_uncertainty_to_workbook', [JSON.stringify(rows)]);
  return out && out.length > 0 ? out : null;
}

export function wasmXlsxGanttHelpers<T = Record<string, unknown>>(payload: unknown): T | null {
  return callJson<T>('io_xlsx_gantt_helpers', [JSON.stringify(payload)]);
}

export function wasmImportTemplatesGrids<T = Array<Record<string, unknown>>>(
  xlsxBytes: Uint8Array | ArrayBuffer,
): { ok: boolean; sheets?: T; error?: string } | null {
  return callJson('io_import_templates_grids', [toU8(xlsxBytes)]);
}

export function wasmImportTemplatesEotToWorkbook(eot: unknown): Uint8Array | null {
  const out = callBytes('io_import_templates_eot_to_workbook', [JSON.stringify(eot)]);
  return out && out.length > 0 ? out : null;
}

export function wasmImportTemplatesEotFromWorkbook<T = Record<string, unknown>>(
  xlsxBytes: Uint8Array | ArrayBuffer,
): T | null {
  return callJson<T>('io_import_templates_eot_from_workbook', [toU8(xlsxBytes)]);
}

export function wasmImportTemplatesBenchmarkToWorkbook(entries: unknown[]): Uint8Array | null {
  const out = callBytes('io_import_templates_benchmark_to_workbook', [JSON.stringify(entries)]);
  return out && out.length > 0 ? out : null;
}

export function wasmImportTemplatesBenchmarkFromWorkbook<T = Record<string, unknown>>(
  xlsxBytes: Uint8Array | ArrayBuffer,
): T | null {
  return callJson<T>('io_import_templates_benchmark_from_workbook', [toU8(xlsxBytes)]);
}

export function wasmImportTemplatesBuild(templateId: string): Uint8Array | null {
  const out = callBytes('io_import_templates_build', [templateId]);
  return out && out.length > 0 ? out : null;
}

export function wasmSpiderJsonParse<T = Record<string, unknown>>(
  text: string,
): { ok: boolean; value?: T; error?: string } | null {
  return callJson('io_spider_json_parse', [text]);
}

export function wasmSpiderJsonRepairText<T = Record<string, unknown>>(
  sp: unknown,
): { ok: boolean; value?: T; error?: string } | null {
  return callJson('io_spider_json_repair_text', [JSON.stringify(sp)]);
}

export function wasmSpiderJsonReduce<T = Record<string, unknown>>(
  sp: unknown,
  softBytes: number,
  hardBytes: number,
): { ok: boolean; value?: T; error?: string } | null {
  return callJson('io_spider_json_reduce', [JSON.stringify(sp), softBytes, hardBytes]);
}

export function wasmSpiderJsonHelpers<T = Record<string, unknown>>(payload: unknown): T | null {
  return callJson<T>('io_spider_json_helpers', [JSON.stringify(payload)]);
}

export function wasmSpiderFingerprint(project: unknown): string | null {
  return callString('io_spider_fingerprint', [JSON.stringify(project)]);
}

export function wasmSpiderResourceFingerprint(project: unknown): string | null {
  return callString('io_spider_resource_fingerprint', [JSON.stringify(project)]);
}

export function wasmSpiderProjectToTabText(project: unknown, hoursPerDay = 8): string | null {
  return callString('io_spider_project_to_tab_text', [JSON.stringify(project), hoursPerDay]);
}

export interface SpiderProjectDiff {
  activities: Array<Record<string, unknown>>;
  links: Array<Record<string, unknown>>;
  durations: Array<Record<string, unknown>>;
  lags: Array<Record<string, unknown>>;
  wbs: Array<Record<string, unknown>>;
}

export function wasmSpiderDiffProjects(prev: unknown, cur: unknown): SpiderProjectDiff | null {
  return callJson<SpiderProjectDiff>('io_spider_diff_projects', [JSON.stringify(prev), JSON.stringify(cur)]);
}

export function wasmXerExportBundle<T = Record<string, unknown>>(
  prev: unknown,
  cur: unknown,
  xerText = '',
  fromLabel = '',
  toLabel = '',
): T | null {
  return callJson<T>('io_xer_export_bundle', [
    JSON.stringify(prev),
    JSON.stringify(cur),
    xerText,
    fromLabel,
    toLabel,
  ]);
}

export function wasmXerToP6Xml(
  xerText: string,
): { ok: boolean; xml?: string; crossDates?: unknown[]; error?: string } | null {
  return callJson('io_xer_to_p6xml', [xerText]);
}

export function wasmXerExportFilename(code: string, label: string, dataDate: string, ext: string): string | null {
  return callString('io_xer_export_filename', [code, label, dataDate, ext]);
}

export function wasmXerFormatMspWarning(code: string, ids: string[]): string | null {
  return callString('io_xer_format_msp_warning', [code, JSON.stringify(ids)]);
}

export function wasmXerRoundTripCheck<T = Record<string, unknown>>(src: unknown, back: unknown): T | null {
  return callJson<T>('io_xer_round_trip_check', [JSON.stringify(src), JSON.stringify(back)]);
}

export function wasmParityInterchangeFixture<T = Record<string, unknown>>(): T | null {
  return callJson<T>('io_parity_interchange_fixture', []);
}

export function wasmParityInterchangeAudit<T = Record<string, unknown>>(): T | null {
  return callJson<T>('io_parity_interchange_audit', []);
}

export function wasmScenarioStableJson(obj: unknown): string | null {
  const res = callJson<{ ok: boolean; value?: string }>('io_scenario_stable_json', [JSON.stringify(obj)]);
  return res?.ok && typeof res.value === 'string' ? res.value : null;
}

export function wasmScenarioVerifySavedCase<T = Record<string, unknown>>(
  bytes: Uint8Array | ArrayBuffer,
): { ok: boolean; value?: T; error?: string } | null {
  return callJson('io_scenario_verify_saved_case', [toU8(bytes)]);
}

export function wasmScenarioDeliveryEval<T = Record<string, unknown>>(payload: unknown): T | null {
  return callJson<T>('io_scenario_delivery_eval', [JSON.stringify(payload)]);
}
