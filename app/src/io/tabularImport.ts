// Excel (.xlsx) & CSV column-mapping preview, date-format detection, structured diagnostics,
// and schedule builder. Delegates grid analysis to Rust `solvarium-io::analyze_tabular_grid`
// via WASM when loaded, with an exact pure-JS fallback for Node tests and pre-WASM boot.
import { makeCalendar, solveCPM, findCycle } from '../engine/engine.js';
import { engineApi } from '../engine/engineApi.js';
import { parsePreds } from '../workspace/logic/importText.ts';
import { decodeXERBytesWithInfo } from './xer.js';
import { grids } from './importTemplates.ts';
import { serialToIso, addDays, daysBetween } from './xlsxGantt.js';

export interface TabularFieldDef {
  key: keyof TabularColumnMapping;
  label: string;
  requiredHint: string;
}

export interface TabularColumnMapping {
  id: number;
  name: number;
  dur: number;
  start: number;
  finish: number;
  preds: number;
  wbs: number;
  pct: number;
  cal: number;
}

export interface TabularEncodingInfo {
  encoding: string;
  fallback: boolean;
  replacementChars?: number;
}

export interface TabularSource {
  kind: 'CSV' | 'XLSX';
  sheetName: string;
  sheetNames: string[];
  sheets: { name: string; grid: string[][] }[];
  grid: string[][];
  encoding: TabularEncodingInfo | null;
}

export interface TabularDiagnostic {
  severity: string;
  code: string;
  row?: number;
  column?: string;
  message: string;
  suggestion: string;
}

export interface TabularAnalysis {
  ok: boolean;
  needsMapping: boolean;
  error: string | null;
  headerRow: number;
  headers: string[];
  sampleRows: string[][];
  mapping: TabularColumnMapping;
  unit: string;
  unknownColumns: string[];
  detectedDateFormat: string | null;
  title: string;
  day0: string | null;
  horizon: number;
  makespan: number | null;
  finish: string | null;
  rowCount: number;
  activities: Record<string, any>[];
  skippedRows: { row: number; id: string; reason: string }[];
  droppedLinks: { row: number; id: string; link: string; reason: string }[];
  diagnostics: TabularDiagnostic[];
  warnings: string[];
}

export const TABULAR_FIELDS: TabularFieldDef[] = [
  { key: 'id', label: 'Activity ID', requiredHint: 'ID or Name' },
  { key: 'name', label: 'Name', requiredHint: 'ID or Name' },
  { key: 'dur', label: 'Duration', requiredHint: 'Duration or Start+Finish' },
  { key: 'start', label: 'Start', requiredHint: 'Optional (or with Finish)' },
  { key: 'finish', label: 'Finish', requiredHint: 'Optional (or with Start)' },
  { key: 'preds', label: 'Predecessors', requiredHint: 'Optional (e.g. A10FS+2)' },
  { key: 'wbs', label: 'WBS', requiredHint: 'Optional' },
  { key: 'pct', label: '% Complete', requiredHint: 'Optional (0-100)' },
  { key: 'cal', label: 'Calendar', requiredHint: 'Optional (5d/6d/7d)' },
];

const norm = (h: unknown): string => String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim();
const ID_H = ['id', 'activity id', 'act id', 'activity no', 'activity number', 'task id', 'task no', 'activity code', 'task code', 'code', 'ref', 'reference', 'no', 'item no'];
const NAME_H = ['name', 'activity name', 'task name', 'description', 'activity description', 'task description', 'task', 'title', 'activity title', 'scope'];
const DUR_H = ['duration', 'dur', 'original duration', 'orig dur', 'od', 'planned duration', 'working days', 'days', 'wd', 'weeks', 'hours', 'remaining duration', 'rem dur', 'at completion duration', 'at comp dur', 'actual duration'];
const START_H = ['start', 'start date', 'planned start', 'early start', 'target start', 'begin', 'snet', 'not before', 'start no earlier than', 'baseline start', 'bl start', 'actual start'];
const FINISH_H = ['finish', 'finish date', 'planned finish', 'early finish', 'target finish', 'baseline finish', 'bl finish', 'end', 'end date', 'due date'];
const PRED_H = ['predecessors', 'predecessor', 'preds', 'pred', 'depends on', 'dependencies', 'dependency', 'logic', 'predecessor id', 'predecessor ids', 'pred id', 'pred ids'];
const WBS_H = ['wbs', 'wbs code', 'wbs name', 'wbs path', 'phase', 'outline', 'group', 'area', 'discipline', 'section'];
const PCT_H = ['complete', 'percent complete', 'pct complete', 'activity complete', 'physical complete', 'duration complete', 'units complete', 'progress', 'done', 'pct', 'percent'];
const CAL_H = ['calendar', 'cal', 'calendar name', 'calendar id', 'work week'];
const UNIT_RE = /\s(days?|d|wd|weeks?|wks?|w|hours?|hrs?|h)$/;
const unitOf = (w: string): string => (/^(w|wks?|weeks?)$/.test(w) ? 'w' : /^(h|hrs?|hours?)$/.test(w) ? 'h' : 'd');
const PER_WEEK: Record<string, number> = { wd5: 5, wd6: 6, all7: 7 };
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const cellStr = (v: unknown): string => (v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v).trim());

export function parseCsvGrid(text: unknown): string[][] {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const firstLine = (clean.split(/\r?\n/).find(l => l.trim()) || '');
  const countSep = (sep: string): number => {
    let q = false, n = 0;
    for (let i = 0; i < firstLine.length; i++) {
      if (firstLine[i] === '"') q = !q;
      else if (firstLine[i] === sep && !q) n++;
    }
    return n;
  };
  const sep = ['\t', ';', ','].reduce((b, s) => (countSep(s) > countSep(b) ? s : b), ',');
  const rows: string[][] = [];
  let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (q) {
      if (ch === '"') {
        if (clean[i + 1] === '"') { cur += '"'; i++; }
        else q = false;
      } else cur += ch;
    } else if (ch === '"') {
      q = true;
    } else if (ch === sep) {
      row.push(cur.trim()); cur = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(cur.trim()); rows.push(row); row = []; cur = '';
    } else if (ch === '\n') {
      row.push(cur.trim()); rows.push(row); row = []; cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.length || row.length) { row.push(cur.trim()); rows.push(row); }
  return rows.filter(r => r.some(c => c !== ''));
}

export function extractTabularSource(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>, buf?: ArrayBuffer | Uint8Array | null, name = '', opts: { sheet?: string } = {}): TabularSource {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array((bytes || 0) as ArrayBuffer);
  const ext = (String(name || '').match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
  const isZip = u8.length >= 2 && u8[0] === 0x50 && u8[1] === 0x4B;
  if (ext === 'csv' && !isZip) {
    const enc = decodeXERBytesWithInfo(u8);
    const grid = parseCsvGrid(enc.text);
    const encoding = enc.fallback ? { encoding: enc.encoding, fallback: true, replacementChars: enc.replacementChars } : null;
    return { kind: 'CSV', sheetName: 'CSV', sheetNames: ['CSV'], sheets: [{ name: 'CSV', grid }], grid, encoding };
  }
  const rawSheets = grids(buf || u8);
  const sheets = rawSheets.map((s: any) => ({
    name: s.name as string,
    grid: (s.grid || []).map((r: any[]) => (r || []).map(cellStr)),
  }));
  const picked = (opts.sheet && sheets.find((s: any) => s.name === opts.sheet)) || sheets.find((s: any) => s.grid.some((r: string[]) => r.some(Boolean))) || sheets[0];
  return {
    kind: 'XLSX',
    sheetName: picked ? picked.name : 'Sheet1',
    sheetNames: sheets.map((s: any) => s.name),
    sheets,
    grid: picked ? picked.grid : [],
    encoding: null,
  };
}

export function autoMapTabularHeader(row: unknown[]): { mapping: TabularColumnMapping; unit: string; score: number } {
  const m: TabularColumnMapping = { id: -1, name: -1, dur: -1, start: -1, finish: -1, preds: -1, wbs: -1, pct: -1, cal: -1 };
  let unit = 'd';
  const h = (row || []).map(norm);
  h.forEach((c, i) => {
    if (!c) return;
    const rawLow = String(row[i] || '').toLowerCase();
    const base = c.replace(UNIT_RE, '');
    if (m.dur < 0 && (DUR_H.includes(c) || (base !== c && DUR_H.includes(base)))) {
      m.dur = i;
      unit = base !== c ? unitOf(c.slice(base.length + 1)) : (c === 'weeks' ? 'w' : c === 'hours' ? 'h' : 'd');
      return;
    }
    if (m.pct < 0 && (PCT_H.includes(c) || rawLow.includes('% complete') || rawLow.includes('% done'))) m.pct = i;
    else if (m.id < 0 && ID_H.includes(c)) m.id = i;
    else if (m.name < 0 && NAME_H.includes(c)) m.name = i;
    else if (m.start < 0 && START_H.includes(c)) m.start = i;
    else if (m.finish < 0 && FINISH_H.includes(c)) m.finish = i;
    else if (m.preds < 0 && PRED_H.includes(c)) m.preds = i;
    else if (m.wbs < 0 && WBS_H.includes(c)) m.wbs = i;
    else if (m.cal < 0 && CAL_H.includes(c)) m.cal = i;
  });
  const actIdx = h.indexOf('activity');
  if (actIdx >= 0) {
    if (m.name >= 0) { if (m.id < 0) m.id = actIdx; }
    else m.name = actIdx;
  }
  const score = Object.values(m).filter(v => v >= 0).length;
  return { mapping: m, unit, score };
}

function cleanDateToken(raw: unknown): string {
  const t = String(raw || '').trim().replace(/[*Aa\s]+$/, '').trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) return t.slice(0, 10);
  const sp = t.indexOf(' ');
  if (sp > 0 && t.slice(sp + 1).includes(':')) return t.slice(0, sp).trim();
  return t;
}

function makeValidIso(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const s = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dt = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === s ? s : null;
}

function detectDateFormat(samples: string[]): { label: string | null; order: 'DMY' | 'MDY' } {
  let isoCnt = 0, monCnt = 0, slashDmy = 0, slashMdy = 0, slashAmbig = 0, serialCnt = 0;
  for (const raw of samples) {
    const t = cleanDateToken(raw);
    if (!t) continue;
    const num = Number(t);
    if (Number.isFinite(num) && num >= 20000 && num <= 80000 && /^\d+(?:\.\d+)?$/.test(t)) { serialCnt++; continue; }
    if (/^\d{4}-\d{2}-\d{2}$/.test(t) && makeValidIso(+t.slice(0, 4), +t.slice(5, 7), +t.slice(8, 10))) { isoCnt++; continue; }
    const parts = t.split(/[/\-.\s]+/).filter(Boolean);
    if (parts.length === 3) {
      if (MONTHS[parts[1].slice(0, 3).toLowerCase()] || MONTHS[parts[0].slice(0, 3).toLowerCase()]) { monCnt++; continue; }
      const a = Number(parts[0]), b = Number(parts[1]), c = Number(parts[2]);
      if (Number.isInteger(a) && Number.isInteger(b) && Number.isInteger(c)) {
        if (a >= 1900) isoCnt++;
        else if (c >= 0) {
          if (a > 12 && b >= 1 && b <= 12) slashDmy++;
          else if (b > 12 && a >= 1 && a <= 12) slashMdy++;
          else if (a >= 1 && a <= 12 && b >= 1 && b <= 12) slashAmbig++;
        }
      }
    }
  }
  const order: 'DMY' | 'MDY' = slashMdy > slashDmy ? 'MDY' : 'DMY';
  const slashTotal = slashDmy + slashMdy + slashAmbig;
  const maxCnt = Math.max(isoCnt, monCnt, slashTotal, serialCnt);
  if (!maxCnt) return { label: null, order };
  const label = isoCnt === maxCnt ? 'YYYY-MM-DD'
    : monCnt === maxCnt ? 'DD-MMM-YY'
      : slashTotal === maxCnt ? (order === 'MDY' ? 'MM/DD/YYYY' : 'DD/MM/YYYY')
        : 'Excel serial date';
  return { label, order };
}

function parseTabularDate(raw: unknown, order: 'DMY' | 'MDY'): string | null {
  const t = cleanDateToken(raw);
  if (!t) return null;
  if (/^\d+(?:\.\d+)?$/.test(t)) {
    const num = Number(t);
    if (num >= 20000 && num <= 80000) return serialToIso(num);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return makeValidIso(+t.slice(0, 4), +t.slice(5, 7), +t.slice(8, 10));
  const parts = t.split(/[/\-.\s]+/).filter(Boolean);
  if (parts.length === 3) {
    const m1 = MONTHS[parts[1].slice(0, 3).toLowerCase()];
    if (m1) {
      const d = Number(parts[0]), yRaw = Number(parts[2].replace(/,$/, ''));
      if (Number.isInteger(d) && Number.isInteger(yRaw)) return makeValidIso(yRaw < 100 ? yRaw + 2000 : yRaw, m1, d);
    }
    const m0 = MONTHS[parts[0].slice(0, 3).toLowerCase()];
    if (m0) {
      const d = Number(parts[1].replace(/,$/, '')), yRaw = Number(parts[2]);
      if (Number.isInteger(d) && Number.isInteger(yRaw)) return makeValidIso(yRaw < 100 ? yRaw + 2000 : yRaw, m0, d);
    }
    const a = Number(parts[0]), b = Number(parts[1]), c = Number(parts[2]);
    if (Number.isInteger(a) && Number.isInteger(b) && Number.isInteger(c)) {
      if (a >= 1900) return makeValidIso(a, b, c);
      const yr = c < 100 ? c + 2000 : c;
      return order === 'MDY' ? makeValidIso(yr, a, b) : makeValidIso(yr, b, a);
    }
  }
  return null;
}

function calOf(v: unknown): { cal: string; warn?: string } {
  const c = norm(v);
  if (!c) return { cal: 'wd5' };
  if (/24 ?\/ ?7|\b7\b|seven|continuous|calendar day/.test(c)) return { cal: 'all7' };
  if (/\b6\b|six/.test(c)) return { cal: 'wd6' };
  if (/\b5\b|five|standard|mon.*fri|weekday/.test(c)) return { cal: 'wd5' };
  return { cal: 'wd5', warn: `calendar "${cellStr(v)}" is not known: the 5-day week is used` };
}

function durOf(v: unknown, headUnit: string, cal: string): { dur?: number; error?: string } {
  const t = cellStr(v);
  if (!t) return { error: 'has no duration' };
  const m = /^(-?\d+(?:[.,]\d+)?)\s*(days?|d|wd|weeks?|wks?|w|hours?|hrs?|h)?\.?$/i.exec(t);
  if (!m) return { error: `duration "${t}" is not a whole number of working days` };
  const n = Number(m[1].replace(',', '.'));
  const u = m[2] ? unitOf(m[2].toLowerCase()) : headUnit || 'd';
  const d = u === 'w' ? n * PER_WEEK[cal] : u === 'h' ? n / 8 : n;
  if (!Number.isInteger(d) || d < 0) return { error: `duration "${t}" is not a whole number of ${u === 'h' ? '8-hour ' : 'working '}days` };
  return { dur: d };
}

function pctOf(v: unknown): { pct?: number | null; error?: string } {
  const t = cellStr(v);
  if (!t) return { pct: null };
  const hadPct = t.endsWith('%');
  const n = Number(t.replace(/%$/, '').trim().replace(',', '.'));
  if (!Number.isFinite(n)) return { error: `"${t}" is not a valid percentage` };
  const p = (!hadPct && n > 0 && n <= 1) ? n * 100 : n;
  if (p < 0 || p > 100) return { error: `"${t}" is outside 0-100%` };
  return { pct: Math.round(p * 100) / 100 };
}

const weekdayMon0 = (iso: string): number => (new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7;

function workingDaysBetween(startIso: string, finishIso: string, cal: string): number | null {
  const diff = daysBetween(startIso, finishIso);
  if (diff < 0) return null;
  if (diff === 0) return 0;
  if (cal === 'all7') return diff + 1;
  const wd0 = weekdayMon0(startIso), limit = cal === 'wd6' ? 6 : 5;
  let cnt = 0;
  for (let off = 0; off <= diff; off++) if ((wd0 + off) % 7 < limit) cnt++;
  return Math.max(1, cnt);
}

function findHeaderRow(grid: string[][], overrideRow?: number | null): ({ at: number; mapping: TabularColumnMapping; unit: string; score: number }) | null {
  if (overrideRow != null && overrideRow >= 0 && overrideRow < grid.length) {
    const a = autoMapTabularHeader(grid[overrideRow]);
    return { at: overrideRow, ...a };
  }
  const lim = Math.min(grid.length, 30);
  let best: ({ at: number; mapping: TabularColumnMapping; unit: string; score: number }) | null = null;
  for (let i = 0; i < lim; i++) {
    const row = grid[i] || [];
    if (row.filter(c => cellStr(c)).length < 2) continue;
    const a = autoMapTabularHeader(row);
    if (a.score >= 2 && (!best || a.score > best.score)) best = { at: i, ...a };
  }
  if (best) return best;
  for (let i = 0; i < lim; i++) {
    const row = grid[i] || [];
    if (row.filter(c => cellStr(c)).length >= 2) return { at: i, ...autoMapTabularHeader(row) };
  }
  return null;
}

function analyzeTabularGridJs(grid: string[][], opts: Record<string, any> = {}): TabularAnalysis {
  const g = Array.isArray(grid) ? grid : [];
  const rawTitle = String(opts.name || opts.sheetName || 'Imported schedule');
  const title = rawTitle.replace(/\.[^.]+$/, '') || rawTitle;
  const H = findHeaderRow(g, opts.headerRow);
  if (!H) {
    return {
      ok: false, needsMapping: false, error: 'No readable header row found in this spreadsheet.',
      headerRow: 0, headers: [], sampleRows: [], mapping: { id: -1, name: -1, dur: -1, start: -1, finish: -1, preds: -1, wbs: -1, pct: -1, cal: -1 },
      unit: 'd', unknownColumns: [], detectedDateFormat: null, title, day0: null, horizon: 0, makespan: null, finish: null,
      rowCount: 0, activities: [], skippedRows: [], droppedLinks: [], diagnostics: [], warnings: [],
    };
  }
  const headers = (g[H.at] || []).map((h, i) => cellStr(h) || `Column ${i + 1}`);
  const mapping: TabularColumnMapping = opts.mapping ? { id: -1, name: -1, dur: -1, start: -1, finish: -1, preds: -1, wbs: -1, pct: -1, cal: -1, ...opts.mapping } : H.mapping;
  let unit = H.unit || 'd';
  if (mapping.dur >= 0 && g[H.at] && g[H.at][mapping.dur] != null) {
    const c = norm(g[H.at][mapping.dur]), base = c.replace(UNIT_RE, '');
    unit = base !== c ? unitOf(c.slice(base.length + 1)) : (c === 'weeks' ? 'w' : c === 'hours' ? 'h' : unit);
  }
  const sampleRows = g.slice(H.at + 1).filter(r => (r || []).some(c => cellStr(c))).slice(0, 3).map(r => headers.map((_, i) => cellStr((r || [])[i])));
  const mappedIdx = new Set(Object.values(mapping).filter(v => v >= 0));
  const unknownColumns = (g[H.at] || []).map((h, i) => ({ h: cellStr(h), i })).filter(x => x.h && !mappedIdx.has(x.i)).map(x => x.h);
  const diagnostics: TabularDiagnostic[] = [], warnings: string[] = [];
  if (unknownColumns.length) {
    const previewCols = unknownColumns.length <= 5 ? unknownColumns.join(', ') : `${unknownColumns.slice(0, 5).join(', ')}, +${unknownColumns.length - 5} more`;
    const msg = `${unknownColumns.length} unmapped column(s) will be ignored: ${previewCols}`;
    diagnostics.push({ severity: 'info', code: 'TABULAR_UNKNOWN_COLUMNS', row: H.at + 1, message: msg, suggestion: 'Use the column mapping dropdowns to assign any needed column, or leave unmapped to ignore.' });
    warnings.push(msg);
  }
  const dateSamples: string[] = [];
  for (const r of g.slice(H.at + 1)) {
    if (mapping.start >= 0 && cellStr((r || [])[mapping.start])) dateSamples.push(cellStr(r[mapping.start]));
    if (mapping.finish >= 0 && cellStr((r || [])[mapping.finish])) dateSamples.push(cellStr(r[mapping.finish]));
  }
  const { label: detectedDateFormat, order: dateOrder } = detectDateFormat(dateSamples);
  const hasId = mapping.id >= 0 || mapping.name >= 0;
  const hasTiming = mapping.dur >= 0 || (mapping.start >= 0 && mapping.finish >= 0);
  if (!hasId || !hasTiming) {
    const miss: string[] = [];
    if (!hasId) miss.push('Activity ID or Name');
    if (!hasTiming) miss.push('Duration (or both Start and Finish)');
    return {
      ok: false, needsMapping: sampleRows.length > 0, error: `Map ${miss.join(' and ')} column(s) to import this spreadsheet.`,
      headerRow: H.at + 1, headers, sampleRows, mapping, unit, unknownColumns, detectedDateFormat,
      title, day0: null, horizon: 0, makespan: null, finish: null, rowCount: 0, activities: [], skippedRows: [], droppedLinks: [], diagnostics, warnings,
    };
  }
  const at = (r: string[], k: keyof TabularColumnMapping): string => (mapping[k] < 0 ? '' : cellStr((r || [])[mapping[k]]));
  const fmtNote = detectedDateFormat || 'YYYY-MM-DD or DD-MMM-YY';
  const refused: { row: number; id: string; reason: string }[] = [], kept: Record<string, any>[] = [], seen = new Map<string, number>();
  let nRows = 0;
  g.slice(H.at + 1).forEach((cells, j) => {
    const rowNum = H.at + 2 + j;
    if (!(cells || []).some(c => cellStr(c))) return;
    nRows++;
    const id = mapping.id >= 0 ? at(cells, 'id') : `A${nRows}`;
    if (!id) {
      const msg = `Row ${rowNum}: missing Activity ID; row skipped.`;
      refused.push({ row: rowNum, id: '', reason: 'missing Activity ID' });
      diagnostics.push({ severity: 'warning', code: 'TABULAR_MISSING_ID', row: rowNum, column: 'Activity ID', message: msg, suggestion: 'Fill in a unique Activity ID in Excel/CSV, or map Activity ID to a different column.' });
      warnings.push(msg);
      return;
    }
    if (seen.has(id)) {
      const prevRow = seen.get(id);
      const msg = `Row ${rowNum} (${id}): duplicate Activity ID (first seen on row ${prevRow}); row skipped.`;
      refused.push({ row: rowNum, id, reason: `duplicate Activity ID (repeats row ${prevRow})` });
      diagnostics.push({ severity: 'warning', code: 'TABULAR_DUPLICATE_ID', row: rowNum, column: 'Activity ID', message: msg, suggestion: 'Make every Activity ID unique in Excel/CSV or remove duplicate rows before importing.' });
      warnings.push(msg);
      return;
    }
    const rawName = at(cells, 'name');
    let name = rawName;
    if (!name) {
      if (mapping.name < 0) name = id;
      else {
        const msg = `Row ${rowNum} (${id}): missing Activity Name; defaulted to "${id}".`;
        diagnostics.push({ severity: 'warning', code: 'TABULAR_MISSING_NAME', row: rowNum, column: 'Name', message: msg, suggestion: 'Add an Activity Name in Excel/CSV or verify the Name column mapping.' });
        warnings.push(msg);
        name = id;
      }
    }
    const c = calOf(at(cells, 'cal'));
    if (c.warn) warnings.push(`Row ${rowNum} (${id}): ${c.warn}`);
    const startRaw = at(cells, 'start'), finishRaw = at(cells, 'finish');
    let startIso: string | null = null, finishIso: string | null = null;
    if (startRaw) {
      startIso = parseTabularDate(startRaw, dateOrder);
      if (!startIso) {
        const msg = `Row ${rowNum} (${id}): Start date "${startRaw}" could not be parsed (detected date format: ${fmtNote}).`;
        diagnostics.push({ severity: 'warning', code: 'TABULAR_UNPARSEABLE_DATE', row: rowNum, column: 'Start', message: msg, suggestion: `Format dates consistently as ${fmtNote} in Excel/CSV and re-import.` });
        warnings.push(msg);
      }
    }
    if (finishRaw) {
      finishIso = parseTabularDate(finishRaw, dateOrder);
      if (!finishIso) {
        const msg = `Row ${rowNum} (${id}): Finish date "${finishRaw}" could not be parsed (detected date format: ${fmtNote}).`;
        diagnostics.push({ severity: 'warning', code: 'TABULAR_UNPARSEABLE_DATE', row: rowNum, column: 'Finish', message: msg, suggestion: `Format dates consistently as ${fmtNote} in Excel/CSV and re-import.` });
        warnings.push(msg);
      }
    }
    const durRaw = at(cells, 'dur');
    let dur: number | null = null;
    if (durRaw) {
      const dr = durOf(durRaw, unit, c.cal);
      if (dr.error) {
        const derived = startIso && finishIso ? workingDaysBetween(startIso, finishIso, c.cal) : null;
        if (derived != null) {
          const msg = `Row ${rowNum} (${id}): ${dr.error}; derived ${derived} working day(s) from Start and Finish.`;
          diagnostics.push({ severity: 'warning', code: 'TABULAR_INVALID_DURATION', row: rowNum, column: 'Duration', message: msg, suggestion: 'Enter whole working days (for example 5 or 5d) in the Duration column.' });
          warnings.push(msg);
          dur = derived;
        } else {
          const msg = `Row ${rowNum} (${id}): ${dr.error}; row skipped.`;
          refused.push({ row: rowNum, id, reason: dr.error });
          diagnostics.push({ severity: 'warning', code: 'TABULAR_INVALID_DURATION', row: rowNum, column: 'Duration', message: msg, suggestion: 'Enter whole working days (for example 5 or 5d) or provide both valid Start and Finish dates.' });
          warnings.push(msg);
          return;
        }
      } else dur = dr.dur!;
    } else if (startIso && finishIso) {
      const wd = workingDaysBetween(startIso, finishIso, c.cal);
      if (wd == null) {
        const msg = `Row ${rowNum} (${id}): Finish (${finishIso}) is earlier than Start (${startIso}); row skipped.`;
        refused.push({ row: rowNum, id, reason: 'Finish date is earlier than Start date' });
        diagnostics.push({ severity: 'warning', code: 'TABULAR_UNPARSEABLE_DATE', row: rowNum, column: 'Finish', message: msg, suggestion: 'Ensure Finish date is on or after Start date in Excel/CSV.' });
        warnings.push(msg);
        return;
      }
      dur = wd;
    } else if (startIso || finishIso) {
      dur = 0;
    } else {
      const msg = `Row ${rowNum} (${id}): missing Duration and Start/Finish dates; row skipped.`;
      refused.push({ row: rowNum, id, reason: 'missing duration and dates' });
      diagnostics.push({ severity: 'warning', code: 'TABULAR_MISSING_DURATION_AND_DATES', row: rowNum, column: 'Duration', message: msg, suggestion: 'Provide a Duration or Start/Finish dates for every activity row.' });
      warnings.push(msg);
      return;
    }
    const pr = pctOf(at(cells, 'pct'));
    if (pr.error) {
      const msg = `Row ${rowNum} (${id}): % Complete ${pr.error}; ignored.`;
      diagnostics.push({ severity: 'warning', code: 'TABULAR_INVALID_PCT', row: rowNum, column: '% Complete', message: msg, suggestion: 'Use a number from 0 to 100 (or 0% to 100%) in the % Complete column.' });
      warnings.push(msg);
    }
    seen.set(id, rowNum);
    kept.push({ row: rowNum, id, name, dur, cal: c.cal, wbs: at(cells, 'wbs') || undefined, start: startIso || finishIso, finish: finishIso, pct: pr.pct ?? null, predsRaw: at(cells, 'preds'), links: [] });
  });

  if (!kept.length) {
    return {
      ok: false, needsMapping: true, error: `No readable activity rows found (${refused.length} row(s) skipped).`,
      headerRow: H.at + 1, headers, sampleRows, mapping, unit, unknownColumns, detectedDateFormat,
      title, day0: null, horizon: 0, makespan: null, finish: null, rowCount: nRows, activities: [], skippedRows: refused, droppedLinks: [], diagnostics, warnings,
    };
  }

  const ids = new Set<string>(kept.map(k => k.id)), gone = new Set<string>(refused.map(r => r.id).filter(Boolean)), droppedLinks: { row: number; id: string; link: string; reason: string }[] = [];
  for (const k of kept) {
    const links: { id: string; type?: string; lag?: number }[] = [];
    for (const raw of String(k.predsRaw).split(/[,;\n]/)) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      const tok = trimmed.replace(/([+-]\s*\d+)\s*(?:days?|d|wd)$/i, '$1');
      const r = parsePreds(tok, k.id, ids);
      if (r.links.length) { if (!links.some(l => l.id === r.links[0].id)) links.push(r.links[0]); continue; }
      const self = /itself/.test(r.errors[0] || '');
      const wasGone = !self && parsePreds(tok, k.id, gone).links.length > 0;
      const reason = self ? 'self-link (cannot depend on itself)' : wasGone ? 'references a skipped row' : 'unknown activity ID or invalid predecessor syntax';
      const msg = `Row ${k.row} (${k.id}): bad predecessor "${trimmed}" ignored (${reason}).`;
      droppedLinks.push({ row: k.row, id: k.id, link: trimmed, reason });
      diagnostics.push({ severity: 'warning', code: 'TABULAR_BAD_PREDECESSOR', row: k.row, column: 'Predecessors', message: msg, suggestion: 'Use P6/MSP predecessor syntax like A10, A10FS+2, or A10SS-1 referencing an existing Activity ID.' });
      warnings.push(msg);
    }
    k.links = links;
  }

  const fileStart: string | null = kept.reduce((m: string | null, k) => (k.start && (!m || k.start < m) ? k.start : m), null);
  const day0: string = opts.start || fileStart || opts.today || new Date().toISOString().slice(0, 10);
  const activities: Record<string, any>[] = kept.map(k => {
    const day = k.start ? daysBetween(day0, k.start) : 0;
    return {
      id: k.id, name: k.name, dur: k.dur, preds: k.links, cal: k.cal,
      ...(k.wbs ? { wbs: k.wbs } : {}),
      ...(day > 0 ? { cstr: { type: 'SNET', day } } : {}),
      ...(k.pct != null ? { pct: k.pct } : {}),
      ...(k.start ? { start: k.start } : {}),
      ...(k.finish ? { finish: k.finish } : {}),
    };
  });

  for (let guard = 0; guard < activities.length; guard++) {
    const cyc = findCycle(activities);
    if (!cyc) break;
    const a = activities.find(x => x.id === cyc[0])!, predId = cyc[cyc.length - 1];
    a.preds = a.preds.filter((l: any) => l.id !== predId);
    const chain = [...cyc, cyc[0]].join(' -> ');
    const rowNum = kept.find(k => k.id === a.id)?.row || 0;
    const msg = `Row ${rowNum} (${a.id}): circular link to ${predId} removed to break loop ${chain}.`;
    droppedLinks.push({ row: rowNum, id: a.id, link: predId, reason: `closes circular loop ${chain}` });
    diagnostics.push({ severity: 'warning', code: 'TABULAR_CIRCULAR_LINK', row: rowNum, column: 'Predecessors', message: msg, suggestion: 'Break the circular logic loop in Excel/CSV or open Logic Check (F21) to review predecessor links.' });
    warnings.push(msg);
  }

  const sum = activities.reduce((s, a) => s + a.dur + a.preds.reduce((t: number, l: any) => t + Math.max(0, l.lag || 0), 0), 0);
  const horizon = activities.reduce((m, a) => Math.max(m, a.cstr ? a.cstr.day : 0), 0) + Math.ceil(sum * 7 / 5) + 30;
  const wd0 = weekdayMon0(day0);
  const cals: Record<string, any> = { wd5: makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], wd0, horizon), all7: makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], wd0, horizon) };
  if (activities.some(a => a.cal === 'wd6')) cals.wd6 = makeCalendar('wd6', '6-day week', [1, 1, 1, 1, 1, 1, 0], wd0, horizon);
  const cpm = solveCPM({ name: title, unit: 'wd', horizon, defaultCal: 'wd5', calendars: cals, resources: [], activities });
  const makespan = cpm && cpm.ok !== false && Number.isFinite(cpm.makespan) ? cpm.makespan : null;
  const finish = makespan == null ? null : addDays(day0, Math.max(0, makespan - 1));
  return {
    ok: true, needsMapping: false, error: null, headerRow: H.at + 1, headers, sampleRows, mapping, unit,
    unknownColumns, detectedDateFormat, title, day0, horizon, makespan, finish, rowCount: nRows,
    activities, skippedRows: refused, droppedLinks, diagnostics, warnings,
  };
}

export function analyzeTabularGrid(grid: unknown[][], opts: Record<string, any> = {}): TabularAnalysis {
  const strGrid = (Array.isArray(grid) ? grid : []).map(r => (Array.isArray(r) ? r.map(cellStr) : []));
  const rust = engineApi.analyzeTabularGrid(strGrid, opts);
  if (rust && typeof rust.ok === 'boolean') return rust;
  return analyzeTabularGridJs(strGrid, opts);
}

export function buildTabularProject(analysis: TabularAnalysis | null | undefined, opts: Record<string, any> = {}): { project: Record<string, any>; meta: Record<string, any> } | null {
  if (!analysis || !analysis.ok) return null;
  const day0 = analysis.day0 || opts.today || new Date().toISOString().slice(0, 10);
  const wd0 = weekdayMon0(day0);
  const horizon = analysis.horizon || 180;
  const activities = (analysis.activities || []).map(a => ({
    id: a.id,
    name: a.name,
    dur: a.dur,
    preds: (a.preds || []).map((p: any) => ({ id: p.id, type: p.type || 'FS', lag: p.lag || 0 })),
    req: {},
    crash: null,
    cal: a.cal || 'wd5',
    ...(a.wbs ? { wbs: a.wbs } : {}),
    ...(a.cstr ? { cstr: a.cstr } : {}),
    ...(a.pct != null ? { pct: a.pct, progress: a.pct } : {}),
  }));
  const calendars: Record<string, any> = {
    wd5: makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], wd0, horizon),
    all7: makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], wd0, horizon),
  };
  if (activities.some(a => a.cal === 'wd6')) {
    calendars.wd6 = makeCalendar('wd6', '6-day week', [1, 1, 1, 1, 1, 1, 0], wd0, horizon);
  }
  const actuals: Record<string, { pct: number }> = {};
  for (const a of activities) {
    if (a.pct != null && a.pct > 0) actuals[a.id] = { pct: a.pct };
  }
  const diagnostics = [...(analysis.diagnostics || [])];
  const warnings = [...(analysis.warnings || [])];
  if (opts.encoding && opts.encoding.fallback) {
    const encMsg = `File was not valid UTF-8; decoded using ${opts.encoding.encoding}` + (opts.encoding.replacementChars ? ` (${opts.encoding.replacementChars} unrecognized character(s) replaced)` : '');
    if (!warnings.includes(encMsg)) warnings.unshift(encMsg);
    diagnostics.unshift({
      severity: 'warning',
      code: 'TABULAR_NON_UTF8_ENCODING',
      message: encMsg,
      suggestion: 'Check activity and WBS names with accents or non-Latin characters; save the CSV as UTF-8 if any names look garbled.',
    });
  }
  const project = {
    name: analysis.title || 'Imported schedule',
    unit: 'wd',
    horizon,
    defaultCal: 'wd5',
    calendars,
    resources: [],
    activities,
    dayCost: 0,
    deadlineWd: null,
    penaltyPerDay: 0,
    currency: '£',
  };
  const meta = {
    day0,
    dataDate: day0,
    day0Weekday: wd0,
    horizon,
    sheetName: opts.sheetName || null,
    sheetNames: opts.sheetNames || (opts.sheetName ? [opts.sheetName] : []),
    title: analysis.title || 'Imported schedule',
    encoding: opts.encoding || null,
    detectedDateFormat: analysis.detectedDateFormat || null,
    actuals: Object.keys(actuals).length ? actuals : null,
    warnings,
    diagnostics,
    skipped: analysis.skippedRows || [],
    tabular: {
      headerRow: analysis.headerRow,
      headers: analysis.headers,
      sampleRows: analysis.sampleRows,
      mapping: analysis.mapping,
      unit: analysis.unit,
      unknownColumns: analysis.unknownColumns || [],
      detectedDateFormat: analysis.detectedDateFormat || null,
      rowCount: analysis.rowCount || 0,
      skippedRows: analysis.skippedRows || [],
      droppedLinks: analysis.droppedLinks || [],
      makespan: analysis.makespan,
      finish: analysis.finish,
    },
  };
  return { project, meta };
}
