import { zipSync, strToU8, strFromU8 } from 'fflate';
import { safeUnzip } from './safeZip.js';
import { downloadFile } from '../util/download.ts';

import {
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

const DAY_MS = 86400000;
const EPOCH_EXCEL_MS = Date.UTC(1899, 11, 30);

function xmlEsc(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => {
    if (c === '&') return '&amp;';
    if (c === '<') return '&lt;';
    if (c === '>') return '&gt;';
    if (c === '"') return '&quot;';
    return '&apos;';
  });
}

function xmlUnesc(s: string): string {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function colLetter(n: number): string {
  let out = '';
  let idx = n + 1;
  while (idx > 0) {
    out = String.fromCharCode(65 + ((idx - 1) % 26)) + out;
    idx = Math.floor((idx - 1) / 26);
  }
  return out;
}

function colIndexFromRef(ref: string): number {
  const letters = ref.replace(/[0-9]/g, '').toUpperCase();
  let n = 0;
  for (let i = 0; i < letters.length; i++) {
    n = n * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, n - 1);
}

function dayToIso(startISO: string, dayOffset: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(startISO || ''));
  const t0 = m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : Date.UTC(2026, 0, 5);
  return new Date(t0 + Math.round(dayOffset) * DAY_MS).toISOString().slice(0, 10);
}

function isoToDayOffset(startISO: string, targetISO: string): number | null {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(startISO || ''));
  const m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(targetISO || '').trim());
  if (!m1 || !m2) return null;
  const t1 = Date.UTC(+m1[1], +m1[2] - 1, +m1[3]);
  const t2 = Date.UTC(+m2[1], +m2[2] - 1, +m2[3]);
  return Math.round((t2 - t1) / DAY_MS);
}

function normalizeStatus(raw: unknown, pctFallback: number): ProgressStatusValue {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'complete' || s === 'completed' || s === 'done' || s === 'tk_complete' || s === '100%') {
    return 'Complete';
  }
  if (s === 'in progress' || s === 'active' || s === 'started' || s === 'tk_active') {
    return 'In Progress';
  }
  if (s === 'not started' || s === 'planned' || s === 'tk_notstart' || s === 'open') {
    return 'Not Started';
  }
  if (pctFallback >= 100) return 'Complete';
  if (pctFallback > 0) return 'In Progress';
  return 'Not Started';
}

function normalizeDateCell(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const slash = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    const y = Number(slash[3]);
    const [m, d] = a > 12 ? [b, a] : [a, b];
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const num = Number(s);
  if (Number.isFinite(num) && num > 25000 && num < 80000) {
    return new Date(EPOCH_EXCEL_MS + Math.floor(num) * DAY_MS).toISOString().slice(0, 10);
  }
  return s;
}

function buildRowsFromProject(
  project: Record<string, unknown>,
  cpm: Record<string, unknown> | null | undefined,
  startISO: string,
): SiteProgressRow[] {
  const acts = Array.isArray(project.activities) ? (project.activities as Array<Record<string, unknown>>) : [];
  const sMap = (cpm?.S || cpm?.ES || {}) as Record<string, number>;
  const fMap = (cpm?.F || cpm?.EF || {}) as Record<string, number>;

  return acts.map((a) => {
    const id = String(a.id || '');
    const dur = Math.max(0, Math.round(Number(a.dur ?? 0)));
    const sDay = Number.isFinite(sMap[id]) ? sMap[id] : 0;
    const fDay = Number.isFinite(fMap[id]) ? fMap[id] : sDay + dur;
    const plannedStart = dayToIso(startISO, sDay);
    const plannedFinish = dayToIso(startISO, dur > 0 ? Math.max(sDay, fDay - 1) : sDay);
    const pct = Math.max(0, Math.min(100, Math.round(Number(a.pct ?? 0))));
    const status = normalizeStatus(a.status, pct);
    const remDur = a.remDur != null && Number.isFinite(Number(a.remDur))
      ? Math.max(0, Math.round(Number(a.remDur)))
      : status === 'Complete'
        ? 0
        : Math.max(0, Math.round(dur * (1 - pct / 100)));
    const actualStart = typeof a.actualStartISO === 'string' && a.actualStartISO
      ? a.actualStartISO.slice(0, 10)
      : a.actualStart != null && Number.isFinite(Number(a.actualStart))
        ? dayToIso(startISO, Number(a.actualStart))
        : '';
    const actualFinish = typeof a.actualFinishISO === 'string' && a.actualFinishISO
      ? a.actualFinishISO.slice(0, 10)
      : a.actualFinish != null && Number.isFinite(Number(a.actualFinish))
        ? dayToIso(startISO, Number(a.actualFinish))
        : '';
    const siteNotes = String(a.siteNotes ?? a.note ?? '');

    return {
      id,
      name: String(a.name || id),
      wbs: String(a.wbs || ''),
      plannedStart,
      plannedFinish,
      status,
      pct,
      actualStart,
      actualFinish,
      remDur,
      siteNotes,
    };
  });
}

export function exportSiteProgressSheetXlsx(
  project: Record<string, unknown>,
  cpm?: Record<string, unknown> | null,
  startISO = '2026-01-05',
): SiteProgressExportResult {
  const w = wasmProgressSheetExport(project, cpm ?? null, startISO);
  if (w) return { ...w, mime: PROGRESS_XLSX_MIME };
  const rows = buildRowsFromProject(project, cpm, startISO);
  const slug = String(project.code || project.name || 'schedule').trim().replace(/[^\w.-]+/g, '_') || 'schedule';
  const ddNum = Number(project.dataDate ?? 0);
  const ddIso = Number.isFinite(ddNum) ? dayToIso(startISO, ddNum) : startISO;

  const colWidths = [14, 34, 16, 14, 14, 15, 13, 14, 14, 18, 32];
  const colsXml = `<cols>${colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('')}</cols>`;

  const headerXml = `<row r="1">${PROGRESS_SHEET_HEADERS.map(
    (h, ci) => `<c r="${colLetter(ci)}1" s="1" t="inlineStr"><is><t>${xmlEsc(h)}</t></is></c>`,
  ).join('')}</row>`;

  const bodyXml = rows
    .map((r, ri) => {
      const rowNum = ri + 2;
      const cells: Array<{ v: string | number; locked: boolean }> = [
        { v: r.id, locked: true },
        { v: r.name, locked: true },
        { v: r.wbs, locked: true },
        { v: r.plannedStart, locked: true },
        { v: r.plannedFinish, locked: true },
        { v: r.status, locked: false },
        { v: r.pct, locked: false },
        { v: r.actualStart, locked: false },
        { v: r.actualFinish, locked: false },
        { v: r.remDur, locked: false },
        { v: r.siteNotes, locked: false },
      ];
      return `<row r="${rowNum}">${cells
        .map((cell, ci) => {
          const styleIdx = cell.locked ? 2 : 3;
          const ref = `${colLetter(ci)}${rowNum}`;
          if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
            return `<c r="${ref}" s="${styleIdx}"><v>${cell.v}</v></c>`;
          }
          if (cell.v === '') {
            return `<c r="${ref}" s="${styleIdx}"/>`;
          }
          return `<c r="${ref}" s="${styleIdx}" t="inlineStr"><is><t>${xmlEsc(String(cell.v))}</t></is></c>`;
        })
        .join('')}</row>`;
    })
    .join('');

  const sheet1Xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    colsXml +
    `<sheetData>${headerXml}${bodyXml}</sheetData>` +
    '<sheetProtection sheet="1" objects="1" scenarios="1" formatCells="1" formatColumns="1" formatRows="1" sort="1" autoFilter="1"/>' +
    '<pageSetup paperSize="9" orientation="landscape"/>' +
    '</worksheet>';

  const metaPairs: Array<[string, string | number]> = [
    ['Format', 'SolvariumSiteProgressV1'],
    ['ProjectCode', String(project.code || slug)],
    ['ProjectName', String(project.name || slug)],
    ['StartISO', startISO],
    ['DataDateISO', ddIso],
    ['ActivityCount', rows.length],
    ['LockedColumns', 'A:E (Activity ID, Name, WBS, Planned Start, Planned Finish)'],
    ['EditableColumns', 'F:K (Status, % Complete, Actual Start, Actual Finish, Remaining Duration, Site Notes)'],
  ];
  const metaRowsXml = metaPairs
    .map(
      ([k, v], i) =>
        `<row r="${i + 1}"><c r="A${i + 1}" s="2" t="inlineStr"><is><t>${xmlEsc(k)}</t></is></c>` +
        (typeof v === 'number'
          ? `<c r="B${i + 1}" s="2"><v>${v}</v></c>`
          : `<c r="B${i + 1}" s="2" t="inlineStr"><is><t>${xmlEsc(v)}</t></is></c>`) +
        '</row>',
    )
    .join('');
  const sheet2Xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${metaRowsXml}</sheetData>` +
    '<sheetProtection sheet="1" objects="1" scenarios="1"/>' +
    '</worksheet>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="2">' +
    '<font><sz val="10"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="4">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF3F5F8"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="2">' +
    '<border><left/><right/><top/><bottom/><diagonal/></border>' +
    '<border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border>' +
    '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="4">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyProtection="1"><protection locked="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyProtection="1"><protection locked="0"/></xf>' +
    '</cellXfs>' +
    '</styleSheet>';

  const files: Record<string, string> = {
    '[Content_Types].xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '</Types>',
    '_rels/.rels':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>',
    'xl/_rels/workbook.xml.rels':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>',
    'xl/workbook.xml':
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets>' +
      '<sheet name="Site Progress" sheetId="1" r:id="rId1"/>' +
      '<sheet name="Metadata" sheetId="2" r:id="rId2"/>' +
      '</sheets>' +
      '</workbook>',
    'xl/styles.xml': stylesXml,
    'xl/worksheets/sheet1.xml': sheet1Xml,
    'xl/worksheets/sheet2.xml': sheet2Xml,
  };

  const bytes = zipSync(
    Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])),
    { level: 6, mtime: new Date(2000, 0, 1) },
  );

  return {
    bytes,
    filename: `${slug}-site-progress.xlsx`,
    rowCount: rows.length,
    mime: PROGRESS_XLSX_MIME,
  };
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

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = siRe.exec(xml)) !== null) {
    const body = m[1];
    const parts: string[] = [];
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm: RegExpExecArray | null;
    while ((tm = tRe.exec(body)) !== null) parts.push(xmlUnesc(tm[1]));
    out.push(parts.join(''));
  }
  return out;
}

function parseWorksheetRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(xml)) !== null) {
    const body = rm[1];
    const rowVals: string[] = [];
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm: RegExpExecArray | null;
    let fallbackCol = 0;
    while ((cm = cellRe.exec(body)) !== null) {
      const attrs = cm[1] || '';
      const inner = cm[2] || '';
      const rAttr = /\br="([A-Za-z]+\d+)"/.exec(attrs);
      const tAttr = /\bt="([^"]+)"/.exec(attrs);
      const col = rAttr ? colIndexFromRef(rAttr[1]) : fallbackCol;
      fallbackCol = col + 1;
      const kind = tAttr ? tAttr[1] : '';
      let val = '';
      if (kind === 'inlineStr') {
        const parts: string[] = [];
        const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let tm: RegExpExecArray | null;
        while ((tm = tRe.exec(inner)) !== null) parts.push(xmlUnesc(tm[1]));
        val = parts.join('');
      } else if (kind === 's') {
        const vm = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner);
        const idx = vm ? Number(vm[1]) : -1;
        val = idx >= 0 && idx < shared.length ? shared[idx] : '';
      } else if (kind === 'str' || kind === 'b') {
        const vm = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner);
        val = vm ? xmlUnesc(vm[1]) : '';
      } else {
        const vm = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner);
        val = vm ? xmlUnesc(vm[1]) : '';
      }
      while (rowVals.length <= col) rowVals.push('');
      rowVals[col] = val;
    }
    if (rowVals.some((x) => x.trim() !== '')) rows.push(rowVals);
  }
  return rows;
}

function normHeader(h: string): string {
  return String(h || '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
}

export function parseSiteProgressSheetXlsx(
  bytes: Uint8Array | ArrayBuffer,
  project: Record<string, unknown>,
  startISO = '2026-01-05',
): SiteProgressParseResult {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  const w = wasmProgressSheetParse<SiteProgressParseResult>(u8, project, startISO);
  if (w && typeof w.ok === 'boolean') return w;
  const warnings: string[] = [];
  const errors: string[] = [];

  let entries: Record<string, Uint8Array>;
  try {
    entries = safeUnzip(u8);
  } catch (e) {
    return {
      ok: false,
      sheetName: '',
      totalRows: 0,
      matchedCount: 0,
      unchangedCount: 0,
      changes: [],
      unknownIds: [],
      warnings,
      errors: [`Invalid .xlsx archive: ${e instanceof Error ? e.message : String(e)}`],
    };
  }

  const sharedXml = entries['xl/sharedStrings.xml'] ? strFromU8(entries['xl/sharedStrings.xml']) : '';
  const shared = sharedXml ? parseSharedStrings(sharedXml) : [];

  const sheetKey = Object.keys(entries)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort()[0];
  if (!sheetKey) {
    return {
      ok: false,
      sheetName: '',
      totalRows: 0,
      matchedCount: 0,
      unchangedCount: 0,
      changes: [],
      unknownIds: [],
      warnings,
      errors: ['No worksheet found inside the .xlsx workbook.'],
    };
  }

  const grid = parseWorksheetRows(strFromU8(entries[sheetKey]), shared);
  if (grid.length < 2) {
    return {
      ok: false,
      sheetName: 'Site Progress',
      totalRows: 0,
      matchedCount: 0,
      unchangedCount: 0,
      changes: [],
      unknownIds: [],
      warnings,
      errors: ['Progress sheet has no activity rows below the header.'],
    };
  }

  const hdr = grid[0].map(normHeader);
  const findCol = (aliases: string[]): number => hdr.findIndex((h) => aliases.includes(h));
  const cId = findCol(['activity id', 'id', 'task id', 'code']);
  const cStatus = findCol(['status', 'activity status']);
  const cPct = findCol(['% complete', 'percent complete', 'pct complete', 'progress', 'pct']);
  const cActStart = findCol(['actual start', 'act start']);
  const cActFinish = findCol(['actual finish', 'act finish']);
  const cRem = findCol(['remaining duration', 'rem dur', 'remaining', 'remaining days']);
  const cNotes = findCol(['site notes', 'notes', 'note', 'comments', 'comment']);

  if (cId < 0) {
    return {
      ok: false,
      sheetName: 'Site Progress',
      totalRows: grid.length - 1,
      matchedCount: 0,
      unchangedCount: 0,
      changes: [],
      unknownIds: [],
      warnings,
      errors: ['Required column "Activity ID" was not found in row 1.'],
    };
  }

  const currentRows = buildRowsFromProject(project, null, startISO);
  const currentById = new Map(currentRows.map((r) => [r.id, r]));
  const acts = Array.isArray(project.activities) ? (project.activities as Array<Record<string, unknown>>) : [];
  const actById = new Map(acts.map((a) => [String(a.id || ''), a]));

  const changes: ProgressActivityDiff[] = [];
  const unknownIds: string[] = [];
  let matchedCount = 0;
  let unchangedCount = 0;

  for (let i = 1; i < grid.length; i++) {
    const row = grid[i];
    const id = String(row[cId] || '').trim();
    if (!id) continue;
    const cur = currentById.get(id);
    const act = actById.get(id);
    if (!cur || !act) {
      unknownIds.push(id);
      continue;
    }
    matchedCount++;

    const rawPct = cPct >= 0 ? String(row[cPct] ?? '').trim().replace(/%$/, '') : '';
    let nextPct = cur.pct;
    if (rawPct !== '') {
      const parsedPct = Number(rawPct);
      if (!Number.isFinite(parsedPct) || parsedPct < 0 || parsedPct > 100) {
        warnings.push(`${id}: invalid % Complete "${row[cPct]}" (expected 0-100); kept ${cur.pct}%.`);
      } else {
        nextPct = Math.round(parsedPct);
      }
    }

    const rawStatus = cStatus >= 0 ? String(row[cStatus] ?? '').trim() : '';
    let nextStatus = rawStatus ? normalizeStatus(rawStatus, nextPct) : cur.status;
    if (rawPct !== '' && !rawStatus) {
      nextStatus = nextPct >= 100 ? 'Complete' : nextPct > 0 ? 'In Progress' : 'Not Started';
    }
    if (nextStatus === 'Complete' && rawPct === '') nextPct = 100;
    if (nextStatus === 'Not Started' && rawPct === '') nextPct = 0;

    const nextActStart = cActStart >= 0 ? normalizeDateCell(row[cActStart] || '') : cur.actualStart;
    if (nextActStart && !/^\d{4}-\d{2}-\d{2}$/.test(nextActStart)) {
      warnings.push(`${id}: unrecognized Actual Start "${nextActStart}"; expected YYYY-MM-DD.`);
    }
    const nextActFinish = cActFinish >= 0 ? normalizeDateCell(row[cActFinish] || '') : cur.actualFinish;
    if (nextActFinish && !/^\d{4}-\d{2}-\d{2}$/.test(nextActFinish)) {
      warnings.push(`${id}: unrecognized Actual Finish "${nextActFinish}"; expected YYYY-MM-DD.`);
    }

    const origDur = Math.max(0, Math.round(Number(act.dur ?? 0)));
    const rawRem = cRem >= 0 ? String(row[cRem] ?? '').trim() : '';
    let nextRem = cur.remDur;
    if (rawRem !== '') {
      const parsedRem = Number(rawRem);
      if (!Number.isFinite(parsedRem) || parsedRem < 0) {
        warnings.push(`${id}: invalid Remaining Duration "${rawRem}"; kept ${cur.remDur}d.`);
      } else {
        nextRem = Math.round(parsedRem);
      }
    } else if (nextPct !== cur.pct || nextStatus !== cur.status) {
      nextRem = nextStatus === 'Complete' ? 0 : Math.max(0, Math.round(origDur * (1 - nextPct / 100)));
    }

    const nextNotes = cNotes >= 0 ? String(row[cNotes] ?? '').trim() : cur.siteNotes;

    const fields: ProgressFieldChange[] = [];
    if (nextStatus !== cur.status) {
      fields.push({ field: 'status', label: 'Status', before: cur.status, after: nextStatus });
    }
    if (nextPct !== cur.pct) {
      fields.push({ field: 'pct', label: '% Complete', before: `${cur.pct}%`, after: `${nextPct}%` });
    }
    if (nextActStart !== cur.actualStart) {
      fields.push({ field: 'actualStart', label: 'Actual Start', before: cur.actualStart || '—', after: nextActStart || '—' });
    }
    if (nextActFinish !== cur.actualFinish) {
      fields.push({ field: 'actualFinish', label: 'Actual Finish', before: cur.actualFinish || '—', after: nextActFinish || '—' });
    }
    if (nextRem !== cur.remDur) {
      fields.push({ field: 'remDur', label: 'Rem Dur', before: `${cur.remDur}d`, after: `${nextRem}d` });
    }
    if (nextNotes !== cur.siteNotes) {
      fields.push({ field: 'siteNotes', label: 'Site Notes', before: cur.siteNotes || '—', after: nextNotes || '—' });
    }

    if (fields.length > 0) {
      changes.push({
        id,
        name: cur.name,
        fields,
        patch: {
          status: nextStatus,
          pct: nextPct,
          actualStart: nextActStart,
          actualFinish: nextActFinish,
          remDur: nextRem,
          siteNotes: nextNotes,
        },
      });
    } else {
      unchangedCount++;
    }
  }

  if (unknownIds.length > 0) {
    warnings.push(`${unknownIds.length} unknown Activity ID(s) ignored: ${unknownIds.slice(0, 6).join(', ')}`);
  }

  return {
    ok: errors.length === 0,
    sheetName: 'Site Progress',
    totalRows: grid.length - 1,
    matchedCount,
    unchangedCount,
    changes,
    unknownIds,
    warnings,
    errors,
  };
}

export function applySiteProgressDiff(
  project: Record<string, unknown>,
  diff: SiteProgressParseResult,
  startISO = '2026-01-05',
): Record<string, unknown> {
  const w = wasmProgressSheetApply<Record<string, unknown>>(project, diff, startISO);
  if (w && Array.isArray(w.activities)) return w;
  const byId = new Map(diff.changes.map((c) => [c.id, c.patch]));
  const acts = Array.isArray(project.activities) ? (project.activities as Array<Record<string, unknown>>) : [];
  const nextActivities = acts.map((a) => {
    const patch = byId.get(String(a.id || ''));
    if (!patch) return a;
    const next: Record<string, unknown> = {
      ...a,
      status: patch.status,
      pct: patch.pct,
      remDur: patch.remDur,
      siteNotes: patch.siteNotes,
    };
    if (patch.actualStart) {
      const off = isoToDayOffset(startISO, patch.actualStart);
      next.actualStartISO = patch.actualStart;
      if (off != null) next.actualStart = off;
    } else {
      delete next.actualStart;
      delete next.actualStartISO;
    }
    if (patch.actualFinish) {
      const off = isoToDayOffset(startISO, patch.actualFinish);
      next.actualFinishISO = patch.actualFinish;
      if (off != null) next.actualFinish = off;
    } else {
      delete next.actualFinish;
      delete next.actualFinishISO;
    }
    return next;
  });
  return { ...project, activities: nextActivities };
}
