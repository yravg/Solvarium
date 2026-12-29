// Solvarium Field workbook readers (XLG-109..113 GridCraft DPR templates, XLG-128 / 131 POB lists). Trust boundary: an imported file.
// Size is checked before unzip (uploadGuard limit), every unzip goes through safeUnzip, and a sheet is inflated only when it is read:
// hidden sheets and sheets that hold personal data (embarkation, passport, crew detail) are never inflated, so their values cannot leak.
// Cells keep the cached value and the formula text both; a formula without a cached value is reported (the book was saved without
// calculation). Values of a column are resolved only when asked for, so an identity column of a POB list is never decoded (the shared-
// string table is one part and is inflated whole, but no identity cell is resolved, kept or written).
import { strFromU8 } from 'fflate';
import { safeUnzip } from './safeZip.ts';
import { MAX_UPLOAD_BYTES } from './uploadGuard.ts';
import { listSheets, parseSharedStrings, unxml, colToIdx, idxToCol } from './xlsxGantt.js';
import { writeXlsx } from '../analysis/quality/xlsx.ts';
import { isIdentity } from '../analysis/xlg/fieldPob.ts';

export const PERSONAL_SHEET = /emb|embark|passport|personal|crew detail|identity|\bpii\b/i;

/** bytes -> workbook handle; nothing but the workbook parts is inflated until read(name) */
export function openWorkbook(bytes: any, { personal = PERSONAL_SHEET } = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.length > MAX_UPLOAD_BYTES) throw new Error('the workbook is larger than ' + Math.round(MAX_UPLOAD_BYTES / 1048576) + ' MB');
  if (!(u8[0] === 0x50 && u8[1] === 0x4B)) throw new Error('not an Excel workbook (.xlsx / .xlsm)');
  const head = safeUnzip(u8, { filter: f => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|tables\/table\d+\.xml|worksheets\/_rels\/[^/]+\.rels)$/.test(f.name) });
  if (!head['xl/workbook.xml']) throw new Error('not an Excel workbook (no xl/workbook.xml)');
  const sheets = listSheets(head).map(s => ({ ...s, excluded: s.hidden || personal.test(s.name) }));
  const sstXml = head['xl/sharedStrings.xml'] ? strFromU8(head['xl/sharedStrings.xml']) : '';
  let sst: any = null; const strings = () => (sst || (sst = parseSharedStrings(sstXml)));
  const cache = new Map<any, any>();
  function read(name: any) {
    const s = sheets.find(x => x.name === name);
    if (!s) throw new Error('no sheet ' + name);
    if (s.excluded) throw new Error('sheet ' + name + ' is excluded (hidden or personal data) and is never read');
    if (!cache.has(name)) {
      const part = safeUnzip(u8, { filter: f => f.name === s.path })[s.path];
      cache.set(name, part ? parseCells(strFromU8(part), strings) : { rows: new Map<any, any>(), missingCache: [], strings });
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
        const refM = /([A-Z]+)(\d+):([A-Z]+)(\d+)/.exec(ref); if (!refM) continue; const [, c1, r1, c2, r2] = refM, sh = read(s.name), cols: any[] = [];
        for (let c = colToIdx(c1); c <= colToIdx(c2); c++) cols.push(c);
        const header = cols.map(c => text(sh, +r1, c)), rows = [];
        for (let r = +r1 + 1; r <= +r2; r++) { const o: Record<string, any> = {}; cols.forEach((c, i) => { o[header[i]] = value(sh, r, c); }); if (Object.values(o).some(v => v != null)) rows.push(o); }
        out.push({ name, sheet: s.name, header, rows });
      }
    }
    return out;
  }
  return { sheets, excluded: sheets.filter(s => s.excluded).map(s => s.name), read, tables };
}

function parseCells(x: any, strings: any) {
  const rows = new Map<any, any>(), missingCache = [];
  for (const rm of x.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = +(rm[1].match(/\br="(\d+)"/) || [0, 0])[1];
    if (!r) continue;
    const cells = new Map<any, any>();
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
export function value(sh: any, r: any, c: any) {
  const cell = sh.rows.get(r) && sh.rows.get(r).get(c);
  if (!cell || cell.raw == null) return null;
  if (cell.t === 's') { const s = sh.strings()[+cell.raw]; return s == null || s.trim() === '' ? null : s; }
  if (cell.t === 'str' || cell.t === 'inlineStr') { const s = unxml(cell.raw); return s.trim() === '' ? null : s; }
  if (cell.t === 'b') return cell.raw === '1';
  if (cell.t === 'e') return null;
  const n = Number(cell.raw); return Number.isFinite(n) ? n : null;
}
export const text = (sh: any, r: any, c: any) => { const v = value(sh, r, c); return v == null ? '' : String(v).trim(); };
export const formula = (sh: any, r: any, c: any) => { const cell = sh.rows.get(r) && sh.rows.get(r).get(c); return cell ? cell.f : null; };
export const ref = (r: any, c: any) => idxToCol(c) + r;

/** POB list (XLG-128 / 131): every visible, non-personal sheet with an ID column -> { vessel, sheet, header, rows }. Identity columns keep
 *  their header (so the roster can say what was excluded) but none of their cells is decoded. */
export function readPobSheets(bytes: any, { vessel }: any) {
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
export function writeRoster(rows: any, { date, status = (_r?: any) => 'OK' }: any = {}) {
  return writeXlsx([{ name: 'Roster ' + (date || ''), rows: [ROSTER_COLS, ...rows.map((r: any) => [r.id, r.role, r.company, r.group, r.vessel, r.arrived || '', r.days == null ? '' : r.days, r.bed, r.bosiet || '', r.medical || '', status(r)])] }]);
}

// --- XLG-109..113 GridCraft: DPR templates mapped by column B anchors + offsets, never by a fixed row.
// A profile: { id, anchorCols: [col], fields: [{ field, anchor, label?, dr?, col }], totals: { anchor, today, prev, accum, causes } }.
// `anchor` matches the start of a cell text in an anchor column; `label` finds the first row under the anchor whose anchor-column text
// equals it; `dr` is a row offset from the anchor (or the label row). Columns are letters.
const F = (field: any, anchor: any, col: any, o: any = {}) => ({ field, anchor, col, ...o });
const plv = (v: any) => [F('no', 'FILE NO.', v), F('date', 'DATE', v), F('vessel', 'VESSEL', v), F('mode', 'MODE', v), F('depth', 'WATER DEPTH', v),
  ...['D', 'E', 'F', 'G'].map((c, i) => F('wind' + i, '01. POSITION AND WEATHER REPORTS:', c, { label: 'WIND' })), ...['D', 'E', 'F', 'G'].map((c, i) => F('sea' + i, '01. POSITION AND WEATHER REPORTS:', c, { label: 'SEA' })),
  F('fac', '2.1. HSE STATISTICS:', 'F', { label: 'FIRST AID CASE (FAC)' }), F('hrc', '2.1. HSE STATISTICS:', 'F', { label: 'HAZARD REPORT (HRC)' }),
  F('joints', '03.1 PIPELAY PRODUCTION TABLE', 'D', { label: 'TOTAL' }), F('length', '03.1 PIPELAY PRODUCTION TABLE', 'E', { label: 'TOTAL' }), F('jointsToDate', '03.1 PIPELAY PRODUCTION TABLE', 'D', { label: 'TO DATE' }),
  F('pob', 'GRAND-TOTAL POB', 'I')]; // PREPARED BY holds a person's name: never read
const totals = (today: any, prev: any, accum: any) => ({ anchor: '06. DOWN-TIME / BREAK-DOWN:', end: 'GRAND TOTAL', causeCol: 'C', today, prev, accum });
export const PROFILES = {
  'PLV-1': { id: 'PLV-1', anchorCols: ['B', 'C'], fields: plv('F'), totals: totals('F', 'G', 'H') },
  'HLV-1': { id: 'HLV-1', anchorCols: ['B', 'C'], fields: plv('G'), totals: totals('G', 'H', 'I') },
  'DSV-1': { id: 'DSV-1', anchorCols: ['B', 'C'], fields: plv('H'), totals: totals('H', 'I', 'J') },
  'DSV-0': { id: 'DSV-0', anchorCols: ['B', 'C'], fields: plv('H'), totals: totals('H', null, 'J') }, // first day: no Previous column
};
/** profile from the file-name scheme (xlsx and xlsm alike); null = coded tables or unknown */
export function profileFor(name: any) {
  if (/C-\d{4}-.*-DPR-/i.test(name)) return 'coded';
  if (/-PL-DPR-/i.test(name)) return 'PLV-1';
  if (/-HLV-DPR-/i.test(name)) return 'HLV-1';
  const m = /-DSV-DPR-(\d+)/i.exec(name);
  if (m) return +m[1] === 1 ? 'DSV-0' : 'DSV-1';
  return null;
}
const nrm = (s: any) => String(s == null ? '' : s).trim().toUpperCase().replace(/\s+/g, ' ');
/** wb from openWorkbook -> { profile, fields, unmatched, missingCache, totals, sheet } (the first visible sheet unless profile.sheet) */
export function mapTemplate(wb: any, profile: any) {
  const s = profile.sheet ? wb.sheets.find((x: any) => x.name === profile.sheet) : wb.sheets.find((x: any) => !x.excluded);
  if (!s) throw new Error('no readable sheet');
  const sh = wb.read(s.name), rowNos = [...sh.rows.keys()].sort((a, b) => a - b), acols = profile.anchorCols.map(colToIdx);
  const labelAt = (r: any) => acols.map((c: any) => nrm(text(sh, r, c))).find(Boolean) || '';
  const anchorRow = new Map<any, any>(), unmatched: any[] = [];
  const find = (a: any) => { if (!anchorRow.has(a)) anchorRow.set(a, rowNos.find(r => labelAt(r).startsWith(nrm(a))) ?? null); return anchorRow.get(a); };
  const fields: Record<string, any> = {};
  for (const f of profile.fields) {
    let r = find(f.anchor);
    if (r != null && f.label) r = rowNos.find(x => x > r && labelAt(x) === nrm(f.label)) ?? null;
    if (r == null) { if (!unmatched.includes(f.label || f.anchor)) unmatched.push(f.label || f.anchor); fields[f.field] = null; continue; }
    fields[f.field] = value(sh, r + (f.dr || 0), colToIdx(f.col));
  }
  let tot = null;
  if (profile.totals) {
    const t = profile.totals, a = find(t.anchor), e = a == null ? null : rowNos.find(r => r > a && labelAt(r).startsWith(nrm(t.end)));
    if (a == null || e == null) unmatched.push(a == null ? t.anchor : t.end);
    else {
      const causes = rowNos.filter(r => r > a + 1 && r < e).map(r => ({ cause: text(sh, r, colToIdx(t.causeCol)), today: value(sh, r, colToIdx(t.today)) })).filter(c => c.cause);
      const at = (col: any) => (col ? { value: value(sh, e, colToIdx(col)), ref: ref(e, colToIdx(col)), f: formula(sh, e, colToIdx(col)) } : null);
      tot = { causes, today: at(t.today), prev: at(t.prev), accum: at(t.accum) };
    }
  }
  return { profile: profile.id, sheet: s.name, fields, unmatched, missingCache: sh.missingCache, totals: tot };
}
/** coded DPR (XLG-111): its named tables by name and header, no cell address */
export function readCoded(wb: any) { return Object.fromEntries(wb.tables().map((t: any) => [t.name, { header: t.header, rows: t.rows }])); }

/** XLG-112 running totals, recomputed and never trusted. days: [{ day, totals }] (mapTemplate totals) in day order ->
 *  { days: [{ day, today, prev, accum }], mismatches: [{ day, ref, typed, computed, what }] } */
export function runningTotals(days: any) {
  const out = [], mismatches: any[] = [];
  let acc = 0;
  for (const d of [...days].sort((a, b) => a.day - b.day)) {
    const t = d.totals, today = Math.round(t.causes.reduce((s: any, c: any) => s + (+c.today || 0), 0) * 100) / 100, prev = acc;
    acc = Math.round((prev + today) * 100) / 100;
    const chk = (cell: any, computed: any, what: any) => { if (cell && cell.value != null && Math.abs(cell.value - computed) > 0.001) mismatches.push({ day: d.day, ref: cell.ref, typed: cell.value, computed, what, formula: !!cell.f }); };
    chk(t.prev, prev, 'previous'); chk(t.today, today, 'today'); chk(t.accum, acc, 'accumulated');
    out.push({ day: d.day, today, prev, accum: acc });
  }
  return { days: out, mismatches };
}

/** XLG-113 units on the way in: 'NE/ 14-18KNOT' -> 'NE 14-18 kn', 'MODERATE /1.2m' -> 'Moderate 1.2 m', '64 M' -> '64 m' */
export function normUnits(v: any) {
  if (typeof v !== 'string') return v;
  let s = v.trim().replace(/\s*\/\s*/g, ' ').replace(/\s+/g, ' ');
  s = s.replace(/(\d)\s*(?:KNOTS?|KTS?|KN)\b/gi, '$1 kn').replace(/(\d(?:[\d.]*))\s*M\b/gi, '$1 m').replace(/(\d)\s*NM\b/gi, '$1 NM');
  return s.replace(/^(MODERATE|SLIGHT|ROUGH|CALM|SMOOTH|FINE|CLOUDY)\b/i, w => w[0].toUpperCase() + w.slice(1).toLowerCase());
}
