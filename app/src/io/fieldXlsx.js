// Solvarium Field workbook readers (XLG-109..113 GridCraft DPR templates, XLG-128 / 131 POB lists). Trust boundary: an imported file.
// Size is checked before unzip (uploadGuard limit), every unzip goes through safeUnzip, and a sheet is inflated only when it is read:
// hidden sheets and sheets that hold personal data (embarkation, passport, crew detail) are never inflated, so their values cannot leak.
// Cells keep the cached value and the formula text both; a formula without a cached value is reported (the book was saved without
// calculation). Values of a column are resolved only when asked for, so an identity column of a POB list is never decoded (the shared-
// string table is one part and is inflated whole, but no identity cell is resolved, kept or written).
import { strFromU8 } from 'fflate';
import { safeUnzip } from './safeZip.js';
import { MAX_UPLOAD_BYTES } from './uploadGuard.js';
import { listSheets, parseSharedStrings, unxml, colToIdx, idxToCol } from './xlsxGantt.js';
import { writeXlsx } from '../analysis/quality/xlsx.js';
import { isIdentity } from '../analysis/xlg/fieldPob.js';

export const PERSONAL_SHEET = /emb|embark|passport|personal|crew detail|identity|\bpii\b/i;

/** bytes -> workbook handle; nothing but the workbook parts is inflated until read(name) */
export function openWorkbook(bytes, { personal = PERSONAL_SHEET } = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length > MAX_UPLOAD_BYTES) throw new Error('the workbook is larger than ' + Math.round(MAX_UPLOAD_BYTES / 1048576) + ' MB');
  if (!(u8[0] === 0x50 && u8[1] === 0x4B)) throw new Error('not an Excel workbook (.xlsx / .xlsm)');
  const head = safeUnzip(u8, { filter: f => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|tables\/table\d+\.xml|worksheets\/_rels\/[^/]+\.rels)$/.test(f.name) });
  if (!head['xl/workbook.xml']) throw new Error('not an Excel workbook (no xl/workbook.xml)');
  const sheets = listSheets(head).map(s => ({ ...s, excluded: s.hidden || personal.test(s.name) }));
  const sstXml = head['xl/sharedStrings.xml'] ? strFromU8(head['xl/sharedStrings.xml']) : '';
  let sst = null; const strings = () => (sst || (sst = parseSharedStrings(sstXml)));
  const cache = new Map();
  function read(name) {
    const s = sheets.find(x => x.name === name);
    if (!s) throw new Error('no sheet ' + name);
    if (s.excluded) throw new Error('sheet ' + name + ' is excluded (hidden or personal data) and is never read');
    if (!cache.has(name)) {
      const part = safeUnzip(u8, { filter: f => f.name === s.path })[s.path];
      cache.set(name, part ? parseCells(strFromU8(part), strings) : { rows: new Map(), missingCache: [], strings });
    }
    return cache.get(name);
  }
  // tables (XLG-111): name, sheet, header row and data rows by header name; no cell address leaves this reader
  function tables() {
    const out = [];
    for (const s of sheets) {
      if (s.excluded || !s.path) continue;
      const relPath = s.path.replace(/worksheets\//, 'worksheets/_rels/') + '.rels', rels = head[relPath] ? strFromU8(head[relPath]) : '';
      for (const m of rels.matchAll(/Target="([^"]*tables\/(table\d+\.xml))"/g)) {
        const tx = head['xl/tables/' + m[2]] ? strFromU8(head['xl/tables/' + m[2]]) : '';
        const name = unxml((tx.match(/<table\b[^>]*\bname="([^"]*)"/) || [])[1] || ''), ref = (tx.match(/<table\b[^>]*\bref="([A-Z]+\d+:[A-Z]+\d+)"/) || [])[1];
        if (!name || !ref) continue;
        const [, c1, r1, c2, r2] = /([A-Z]+)(\d+):([A-Z]+)(\d+)/.exec(ref), sh = read(s.name), cols = [];
        for (let c = colToIdx(c1); c <= colToIdx(c2); c++) cols.push(c);
        const header = cols.map(c => text(sh, +r1, c)), rows = [];
        for (let r = +r1 + 1; r <= +r2; r++) { const o = {}; cols.forEach((c, i) => { o[header[i]] = value(sh, r, c); }); if (Object.values(o).some(v => v != null)) rows.push(o); }
        out.push({ name, sheet: s.name, header, rows });
      }
    }
    return out;
  }
  return { sheets, excluded: sheets.filter(s => s.excluded).map(s => s.name), read, tables };
}

function parseCells(x, strings) {
  const rows = new Map(), missingCache = [];
  for (const rm of x.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = +(rm[1].match(/\br="(\d+)"/) || [0, 0])[1];
    if (!r) continue;
    const cells = new Map();
    for (const cm of (rm[2] || '').matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const inner = cm[4] || '', t = (cm[3].match(/\bt="(\w+)"/) || [])[1], fm = inner.match(/<f\b[^>]*?(?:\/>|>([\s\S]*?)<\/f>)/), vm = inner.match(/<v>([\s\S]*?)<\/v>/);
      const is = t === 'inlineStr' ? [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(y => y[1]).join('') : null;
      const cell = { t, raw: vm ? vm[1] : is, f: fm ? unxml(fm[1] || '') || '(shared)' : null };
      if (cell.f && cell.raw == null) missingCache.push(cm[1] + cm[2]);
      cells.set(colToIdx(cm[1]), cell);
    }
    rows.set(r, cells);
  }
  return { rows, missingCache, strings };
}
/** value of one cell: number, text, boolean or null (decoded here, on demand) */
export function value(sh, r, c) {
  const cell = sh.rows.get(r) && sh.rows.get(r).get(c);
  if (!cell || cell.raw == null) return null;
  if (cell.t === 's') { const s = sh.strings()[+cell.raw]; return s == null || s.trim() === '' ? null : s; }
  if (cell.t === 'str' || cell.t === 'inlineStr') { const s = unxml(cell.raw); return s.trim() === '' ? null : s; }
  if (cell.t === 'b') return cell.raw === '1';
  if (cell.t === 'e') return null;
  const n = Number(cell.raw); return Number.isFinite(n) ? n : null;
}
export const text = (sh, r, c) => { const v = value(sh, r, c); return v == null ? '' : String(v).trim(); };
export const formula = (sh, r, c) => { const cell = sh.rows.get(r) && sh.rows.get(r).get(c); return cell ? cell.f : null; };
export const ref = (r, c) => idxToCol(c) + r;

/** POB list (XLG-128 / 131): every visible, non-personal sheet with an ID column -> { vessel, sheet, header, rows }. Identity columns keep
 *  their header (so the roster can say what was excluded) but none of their cells is decoded. */
export function readPobSheets(bytes, { vessel }) {
  const wb = openWorkbook(bytes), out = [];
  for (const s of wb.sheets) {
    if (s.excluded) continue;
    const sh = wb.read(s.name), rowNos = [...sh.rows.keys()].sort((a, b) => a - b);
    const hr = rowNos.find(r => [...sh.rows.get(r).keys()].some(c => /^(id|person ref|p-?ref|badge)\b/i.test(text(sh, r, c))));
    if (hr == null) continue;
    const cols = [...sh.rows.get(hr).keys()].sort((a, b) => a - b), header = cols.map(c => text(sh, hr, c));
    const keep = cols.map((c, i) => !isIdentity(header[i]));
    const rows = rowNos.filter(r => r > hr).map(r => cols.map((c, i) => keep[i] ? value(sh, r, c) : null));
    out.push({ vessel, sheet: s.name, header, rows: rows.filter(r => r.some(v => v != null)) });
  }
  return { sources: out, excludedSheets: wb.excluded };
}

export const ROSTER_COLS = ['ID', 'Role', 'Company', 'Group', 'Vessel', 'Arrived', 'Days on board', 'Bed', 'BOSIET', 'Medical', 'Status'];
/** the roster workbook Solvarium writes: kept columns only (XLG-131) */
export function writeRoster(rows, { date, status = () => 'OK' } = {}) {
  return writeXlsx([{ name: 'Roster ' + (date || ''), rows: [ROSTER_COLS, ...rows.map(r => [r.id, r.role, r.company, r.group, r.vessel, r.arrived || '', r.days == null ? '' : r.days, r.bed, r.bosiet || '', r.medical || '', status(r)])] }]);
}
