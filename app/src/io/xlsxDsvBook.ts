// XLG-20..59 the DSV tie-in book (.xlsx / .xlsm) read into the book model of analysis/xlg/bookHealth.js. Trust boundary: an imported file.
// Size and signature are checked before unzip, every unzip goes through safeUnzip, sheets that hold personal data (fieldXlsx PERSONAL_SHEET)
// are listed but never inflated. Hidden sheets ARE read: the activity-type list and the old cut-offs live there.
//
// readDsvBook(bytes) -> { sheets: [{ name, hidden, rows, shapes, cf, validations }], names, links, pivots, charts, active, saved, excluded }
//   rows: 0-based [row][col] of a value or { v (cached), f ('=...') } for a formula cell (shared formulas expanded); a date-formatted
//   number is integer minutes (dsvTime.js clock, 1900 and 1904 books); text trimmed to null when blank. links: { target, found: null } (a
//   browser cannot see the linked file; bookHealth reports them as not checked). active = the sheet name of the active tab; saved = the
//   docProps modified moment in minutes, or null.
import { strFromU8 } from 'fflate';
import { safeUnzip } from './safeZip.ts';
import { MAX_UPLOAD_BYTES } from './uploadGuard.ts';
import { listSheets, parseSharedStrings, unxml, colToIdx, isDate1904 } from './xlsxGantt.js';
import { parseDefinedNames, type NamedRef } from './xlsxNames.ts';
import { PERSONAL_SHEET } from './fieldXlsx.ts';
import { wasmXlsxDsvBookRead, wasmXlsxDsvShiftFormula } from '../engine/ioWasmBridge.ts';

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

interface RelTarget {
  id: string | null;
  target: string | null;
  external: boolean;
  path: string;
}

const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
// a format is a date when it shows a day, month name or year, or a clock time; [h]:mm is a duration and stays a number
const isDateCode = (code: string): boolean => { const c = code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ''); return /[dy]/i.test(c) || (/h/i.test(c) && !/\[h/i.test(code)); };
const attr = (s: string, n: string): string | null => { const m = new RegExp('\\b' + n + '="([^"]*)"').exec(s); return m ? unxml(m[1]) : null; };
const texts = (x: string): string => [...x.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) => unxml(m[1])).join('').trim();
const relTargets = (xml: string, base: string, type?: string): RelTarget[] => [...(xml || '').matchAll(/<Relationship\b([^>]*)\/>/g)].map((m) => m[1])
  .filter((a) => !type || new RegExp('/' + type + '"').test(a)).map((a) => ({ id: attr(a, 'Id'), target: attr(a, 'Target'), external: /TargetMode="External"/.test(a) }))
  .map((r) => ({ ...r, path: r.external ? (r.target || '') : resolve(base, r.target || '') }));

function resolve(base: string, t: string): string {
  if (t.startsWith('/')) return t.slice(1);
  const p = base.split('/').slice(0, -1);
  for (const s of t.split('/')) { if (s === '..') p.pop(); else if (s !== '.') p.push(s); }
  return p.join('/');
}
const relsOf = (path: string): string => path.replace(/([^/]+)$/, '_rels/$1.rels');

/** shift the relative A1 references of a shared formula by dr rows and dc columns (absolute $ parts stay) */
export function shiftFormula(f: string, dr: number, dc: number): string {
  if (!dr && !dc) return f;
  const w = wasmXlsxDsvShiftFormula(f, dr, dc);
  if (w !== null) return w;
  return f.replace(/("[^"]*")|(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_])/g, (all, str: string, c$: string, c: string, r$: string, r: string, off: number, s: string) => {
    if (str) return str;
    if (off > 0 && /[A-Za-z0-9_.]/.test(s[off - 1])) return all;
    const col = c$ ? c : colName(colToIdx(c) + dc), row = r$ ? r : String(+r + dr);
    return c$ + col + r$ + row;
  });
}
const colName = (n: number): string => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = (n - 1 - r) / 26; } return s; };

function readStyles(x: string): boolean[] {
  const fmts = new Map<number, string>([...(x || '').matchAll(/<numFmt\b([^>]*)\/>/g)].map((m) => [+(attr(m[1], 'numFmtId') || 0), attr(m[1], 'formatCode') || '']));
  const xfs = (x || '').slice((x || '').indexOf('<cellXfs'), (x || '').indexOf('</cellXfs>'));
  return [...xfs.matchAll(/<xf\b([^>]*)/g)].map((m) => { const id = +(attr(m[1], 'numFmtId') || 0); return DATE_IDS.has(id) || (fmts.has(id) && isDateCode(fmts.get(id)!)); });
}

function readCells(x: string, sst: string[], isDate: boolean[], epoch: number): DsvCellValue[][] {
  const rows: DsvCellValue[][] = [];
  const shared = new Map<string, { f: string; r: number; c: number }>();
  const toMin = (n: number): number => Math.round((n - epoch) * 1440);
  for (const rm of x.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = +(attr(rm[1], 'r') || 0) - 1;
    if (r < 0) continue;
    const row: DsvCellValue[] = [];
    for (const cm of (rm[2] || '').matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const c = colToIdx(cm[1]) - 1, a = cm[3], inner = cm[4] || '', t = attr(a, 't'), s = +(attr(a, 's') || 0);
      const vm = /<v>([\s\S]*?)<\/v>/.exec(inner), fm = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(inner);
      let v: DsvCellScalar = null;
      if (t === 'inlineStr') v = unxml([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((y) => y[1]).join(''));
      else if (vm) v = t === 's' ? sst[+vm[1]] ?? null : t === 'str' ? unxml(vm[1]) : t === 'b' ? vm[1] === '1' : t === 'e' ? unxml(vm[1]) : Number(vm[1]);
      if (typeof v === 'string') v = v.trim() === '' ? null : v.trim();
      if (typeof v === 'number') v = !Number.isFinite(v) ? null : isDate[s] ? toMin(v) : v;
      let f: string | null = null;
      if (fm) {
        const si = attr(fm[1], 'si'), body = fm[2] != null ? unxml(fm[2]) : '';
        if (body) { f = body; if (attr(fm[1], 't') === 'shared' && si != null) shared.set(si, { f: body, r, c }); }
        else if (si != null && shared.has(si)) { const m = shared.get(si)!; f = shiftFormula(m.f, r - m.r, c - m.c); }
      }
      row[c] = f ? { v, f: '=' + f } : v;
    }
    rows[r] = row;
  }
  for (let r = 0; r < rows.length; r++) if (!rows[r]) rows[r] = [];
  return rows;
}

export function readDsvBook(bytes: Uint8Array | ArrayBuffer | ArrayLike<number>): DsvBook {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer);
  if (u8.length > MAX_UPLOAD_BYTES) throw new Error('the workbook is larger than ' + Math.round(MAX_UPLOAD_BYTES / 1048576) + ' MB');
  const w = wasmXlsxDsvBookRead<DsvBook>(u8);
  if (w) {
    if (w.ok && w.book) return w.book;
    throw new Error(w.error || 'not an Excel workbook (.xlsx / .xlsm)');
  }
  if (!(u8[0] === 0x50 && u8[1] === 0x4B)) throw new Error('not an Excel workbook (.xlsx / .xlsm)');
  const meta = safeUnzip(u8, { filter: (f: { name: string }) => /^(xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml)|docProps\/core\.xml)$/.test(f.name) });
  if (!meta['xl/workbook.xml'] || !meta['xl/_rels/workbook.xml.rels']) throw new Error('not an Excel workbook (no xl/workbook.xml)');
  const wbXml = strFromU8(meta['xl/workbook.xml']);
  const list: Array<{ name: string; path: string; hidden: boolean }> = listSheets(meta);
  const excluded = list.filter((s) => PERSONAL_SHEET.test(s.name)).map((s) => s.name), want = new Set(excluded);
  const sst: string[] = meta['xl/sharedStrings.xml'] ? parseSharedStrings(strFromU8(meta['xl/sharedStrings.xml'])) : [];
  const isDate = readStyles(meta['xl/styles.xml'] ? strFromU8(meta['xl/styles.xml']) : ''), epoch = isDate1904(meta) ? 24107 : 25569;
  // every other part a sheet needs: the sheet, its rels, drawings, charts, pivot tables and caches, external links
  const parts = safeUnzip(u8, { filter: (f: { name: string }) => /^xl\/(worksheets|drawings|charts|pivotTables|pivotCache|externalLinks)\//.test(f.name) && !list.some((s) => want.has(s.name) && s.path === f.name) });
  const part = (p: string): string => (parts[p] ? strFromU8(parts[p]) : '');
  const charts: DsvChart[] = [];
  const pivots: DsvPivot[] = [];
  const sheets: DsvSheet[] = list.filter((s) => !want.has(s.name)).map((s) => {
    const x = part(s.path), rels = part(relsOf(s.path));
    const cf: DsvConditionalFormat[] = [...x.matchAll(/<conditionalFormatting\b([^>]*)>([\s\S]*?)<\/conditionalFormatting>/g)].flatMap((m) => {
      const range = attr(m[1], 'sqref') || '';
      return [...m[2].matchAll(/<formula>([\s\S]*?)<\/formula>/g)].map((y) => ({ range, formula: '=' + unxml(y[1]) }));
    });
    const validations: DsvValidation[] = [
      ...[...x.matchAll(/<dataValidation\b([^>]*)>([\s\S]*?)<\/dataValidation>/g)].filter((m) => attr(m[1], 'type') === 'list')
        .map((m) => ({ range: attr(m[1], 'sqref') || '', list: unxml((/<formula1>([\s\S]*?)<\/formula1>/.exec(m[2]) || [])[1] || '') })),
      ...[...x.matchAll(/<x14:dataValidation\b([^>]*)>([\s\S]*?)<\/x14:dataValidation>/g)].filter((m) => attr(m[1], 'type') === 'list')
        .map((m) => ({ range: unxml((/<xm:sqref>([\s\S]*?)<\/xm:sqref>/.exec(m[2]) || [])[1] || ''), list: unxml((/<xm:f>([\s\S]*?)<\/xm:f>/.exec(m[2]) || [])[1] || '') })),
    ];
    const shapes: string[] = [];
    for (const d of relTargets(rels, s.path, 'drawing')) {
      const dx = part(d.path), drels = part(relsOf(d.path));
      for (const sp of dx.matchAll(/<xdr:sp\b[\s\S]*?<\/xdr:sp>/g)) { const t = texts(sp[0]); if (t) shapes.push(t); }
      for (const c of relTargets(drels, d.path, 'chart')) { const cx = part(c.path), tm = /<c:title>([\s\S]*?)<\/c:title>/.exec(cx); charts.push({ sheet: s.name, title: tm ? texts(tm[1]) : '' }); }
    }
    for (const p of relTargets(rels, s.path, 'pivotTable')) {
      const px = part(p.path), cache = relTargets(part(relsOf(p.path)), p.path, 'pivotCacheDefinition')[0];
      pivots.push({ sheet: s.name, name: attr(px, 'name') || '', cacheRows: cache ? +(attr(part(cache.path), 'recordCount') || 0) : 0 });
    }
    return { name: s.name, hidden: s.hidden, rows: readCells(x, sst, isDate, epoch), shapes, cf, validations };
  });
  const links: DsvExternalLink[] = Object.keys(parts).filter((p) => /^xl\/externalLinks\/externalLink\d+\.xml$/.test(p))
    .map((p) => ({ target: (relTargets(part(relsOf(p)), p)[0] || {}).target || '', found: null }));
  const tab = +(attr((/<workbookView\b[^>]*>/.exec(wbXml) || [''])[0], 'activeTab') || 0);
  const core = meta['docProps/core.xml'] ? strFromU8(meta['docProps/core.xml']) : '', mod = /<dcterms:modified[^>]*>([^<]+)</.exec(core);
  const saved = mod && Number.isFinite(Date.parse(mod[1])) ? Math.round(Date.parse(mod[1]) / 60000) : null;
  return { sheets, names: parseDefinedNames(wbXml).map(({ name, ref }) => ({ name, ref })), links, pivots, charts, active: list[tab] ? list[tab].name : null, saved, excluded };
}
