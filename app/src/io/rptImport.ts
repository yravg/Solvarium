const FIELD_MAP: Record<string, string> = {
  task_code: 'id',
  task_name: 'name',
  target_drtn_hr_cnt: 'dur',
  remain_drtn_hr_cnt: 'remain',
  target_start_date: 'start',
  target_end_date: 'finish',
  early_start_date: 'es',
  early_end_date: 'ef',
  late_start_date: 'ls',
  late_end_date: 'lf',
  total_float_hr_cnt: 'tf',
  free_float_hr_cnt: 'ff',
  status_code: 'status',
  wbs_id: 'wbs',
  wbs_name: 'wbs',
  rsrc_short_name: 'resource',
  target_qty: 'budgetedUnits',
  act_reg_qty: 'actualUnits',
  remain_qty: 'remainingUnits',
};

import { wasmRptParse } from '../engine/ioWasmBridge.ts';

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
  const w = wasmRptParse<ParsedRptResult>(String(text || ''), fallbackName);
  if (w) return w;
  const raw = String(text || '').trim();
  if (!raw) return { ok: false, error: 'Empty report definition', warnings: [] };
  if (raw.startsWith('{')) {
    try {
      const j = JSON.parse(raw) as Record<string, unknown>;
      return {
        ok: true,
        name: String(j.name || j.title || fallbackName),
        area: String(j.area || j.subject || 'TASK'),
        columns: Array.isArray(j.columns) ? j.columns.map(String) : ['id', 'name', 'dur', 'es', 'ef', 'tf'],
        groupBy: String(j.groupBy || 'wbs'),
        sortBy: String(j.sortBy || 'es'),
        filterSummary: String(j.filter || ''),
        rawFields: Array.isArray(j.columns) ? j.columns.map(String) : [],
        warnings: [],
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { ok: false, error: 'Invalid JSON report: ' + msg, warnings: [] };
    }
  }

  let name = fallbackName, area = 'TASK', groupBy = 'wbs', sortBy = 'es';
  const rawFields: string[] = [], filters: string[] = [], warnings: string[] = [];
  const lines = raw.split(/\r?\n|;\s*(?=(?:REPORT_NAME|TITLE|NAME|SUBJECT_AREA|AREA|TABLE|GROUP_BY|GROUP|SORT_BY|ORDER_BY|SORT|FILTER|WHERE|COLUMNS|FIELDS|FIELD|COLUMN)\b)/i);

  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith('#') || t.startsWith(';')) continue;
    const mName = /^(?:REPORT_NAME|TITLE|NAME)(?:\s*[=:]\s*|\s+)(.+)$/i.exec(t) || /\(0\|\|Report\([^)]*name\|([^|)]+)/i.exec(t);
    if (mName) { name = mName[1].trim().replace(/^["']|["']$/g, ''); continue; }
    const mArea = /^(?:SUBJECT_AREA|AREA|TABLE)(?:\s*[=:]\s*|\s+)(.+)$/i.exec(t) || /\(0\|\|Section\([^)]*table\|([^|)]+)/i.exec(t);
    if (mArea) { area = mArea[1].trim().replace(/^["']|["']$/g, '').toUpperCase(); continue; }
    const mGrp = /^(?:GROUP_BY|GROUP)(?:\s*[=:]\s*|\s+)(.+)$/i.exec(t);
    if (mGrp) { groupBy = mGrp[1].trim().replace(/^["']|["']$/g, ''); continue; }
    const mSort = /^(?:SORT_BY|ORDER_BY|SORT)(?:\s*[=:]\s*|\s+)(.+)$/i.exec(t);
    if (mSort) { sortBy = mSort[1].trim().replace(/^["']|["']$/g, ''); continue; }
    const mFilt = /^(?:FILTER|WHERE)(?:\s*[=:]\s*|\s+)(.+)$/i.exec(t);
    if (mFilt) { filters.push(mFilt[1].trim()); continue; }
    const mCols = /^(?:COLUMNS|FIELDS)(?:\s*[=:]\s*|\s+)(.+)$/i.exec(t);
    if (mCols) {
      for (const c of mCols[1].split(/[,;|\t]+/).map(x => x.trim()).filter(Boolean)) rawFields.push(c);
      continue;
    }
    const mField = /^(?:FIELD|COLUMN)(?:\s*[=:]\s*|\s+)([^\s,;]+)/i.exec(t) || /\(0\|\|Field\([^)]*col\|([^|)]+)/i.exec(t);
    if (mField) { rawFields.push(mField[1].trim()); continue; }
  }

  const mapped: string[] = [];
  for (const f of rawFields) {
    const k = FIELD_MAP[f.toLowerCase()] || f;
    if (!mapped.includes(k)) mapped.push(k);
  }
  if (!mapped.length) {
    mapped.push('id', 'name', 'dur', 'es', 'ef', 'tf');
    warnings.push('No explicit columns found; applied default schedule columns.');
  }
  return {
    ok: true,
    name,
    area,
    columns: mapped,
    groupBy,
    sortBy,
    filterSummary: filters.join(' AND '),
    rawFields,
    warnings,
  };
}
