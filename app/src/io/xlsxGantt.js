// Excel "daily-grid vessel Gantt" import/export (offshore schedule .xlsm family).
//
// Reads OOXML directly with fflate (no SheetJS): the community SheetJS build does not
// expose cell fills, and the workbook encodes activities as merged horizontal spans whose
// top-left cell carries the label and a solid fill. Writing is hand-built OOXML (fresh
// workbook, or the schedule sheet rewritten inside the original package when `template`
// is given). See README-xlsx.md for the layout contract and measured numbers.
import { zipSync, strFromU8, strToU8 } from 'fflate';
import { safeUnzip } from './safeZip.ts';
import { makeCalendar, solveCPM } from '../engine/engine.js';
import { writeXlsx } from '../analysis/quality/xlsx.ts';
import { DISTS } from '../analysis/risk/sample.ts';
import { ImportError, IMPORT_CODES } from './importError.ts';
import { remapNames, parseDefinedNames, patchWorkbookXml } from './xlsxNames.ts';
import { evalNtp, ntpSheetCells, writeCachedValues } from './xlsxNtp.ts';
import { engineApi } from '../engine/engineApi.js';
import { parseUtmText } from '../analysis/xlg/tracks.ts';
// T-17-13: a fixed zip timestamp so the same schedule always exports the same bytes, in any language and at any time.
const ZIP_MTIME = new Date(2000, 0, 1);

// ───────────────────────── small helpers ─────────────────────────
const XML_ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
import { wasmXlsxGanttCsvToWorkbook, wasmXlsxGanttListSheets } from '../engine/ioWasmBridge.ts';

export function unxml(s) {
  return s == null ? '' : String(s).replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (XML_ENT[e] ?? m));
}
export function xml(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}
export function colToIdx(letters) { let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
export function idxToCol(n) { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = (n - 1 - r) / 26; } return s; }
export function serialToIso(serial) { return new Date(Math.round((Math.floor(serial) - 25569) * 86400000)).toISOString().slice(0, 10); }
export function isoToSerial(iso) { return Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000) + 25569; }
export function addDays(iso, n) { return serialToIso(isoToSerial(iso) + n); }
export function daysBetween(a, b) { return isoToSerial(b) - isoToSerial(a); }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DATE1904_OFFSET = 1462; // days between 1904-01-01 and 1900 system's serial 0
// Text date header cells ('1-Jan-27', '01 Jan 2027', '2027-01-01') → 1900-system serial, else null.
export function parseTextDate(s) {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  let m = t.match(/^(\d{1,2})[-/ .]([A-Za-z]{3,9})[-/ .,]*(\d{2}|\d{4})$/);
  if (m) {
    const mi = MONTHS.findIndex(x => m[2].slice(0, 3).toLowerCase() === x.toLowerCase()); if (mi < 0) return null;
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return isoToSerial(`${y}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`);
  }
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/);
  if (m) return isoToSerial(`${m[1]}-${m[2]}-${m[3]}`);
  return null;
}
export function slug(s, max = 24) {
  return String(s).toUpperCase().replace(/\(.*?\)/g, ' ').replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, max).replace(/-$/, '') || 'ROW';
}
/** CSV bytes (comma, semicolon or tab, quoted cells, BOM) → the bytes of a one-sheet workbook, so a CSV table goes through the same readers as Excel. */
export function csvToWorkbook(input) {
  const u8 = toU8(input);
  const w = wasmXlsxGanttCsvToWorkbook(u8);
  if (w) return w;
  const lines = new TextDecoder('utf-8').decode(u8).replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim()); // ponytail: a line break inside a quoted cell is not supported; a real CSV parser if such files turn up
  const n = (s) => (lines[0] ? lines[0].split(s).length : 0), sep = ['\t', ';', ','].reduce((b, s) => (n(s) > n(b) ? s : b), ','); // a .txt export is often tab-separated (review F116)
  const cells = (l) => {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out.map(c => (c.trim() !== '' && !isNaN(c) ? +c : parseTextDate(c) ?? c)); // a date as text (2026-01-05, 05-Jan-26) becomes the serial the sheet readers take (review F116)
  };
  return writeXlsx([{ name: 'CSV', rows: lines.map(cells) }]);
}
export function toU8(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (typeof input === 'string') { // Node path (sync builtin access, no static import → browser-safe)
    const fs = globalThis.process?.getBuiltinModule?.('node:fs');
    if (!fs) throw new Error('readGanttWorkbook(path) needs Node ≥22.3; pass an ArrayBuffer in the browser');
    return new Uint8Array(fs.readFileSync(input));
  }
  if (input && input.buffer instanceof ArrayBuffer) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  throw new Error('Unsupported input: expected ArrayBuffer, Uint8Array or file path');
}

// ───────────────────────── colors (theme + tint → RGB) ─────────────────────────
const THEME_SLOTS = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
function parseTheme(xmlText) {
  const out = {};
  if (!xmlText) return out;
  for (const slot of THEME_SLOTS) {
    const m = xmlText.match(new RegExp(`<a:${slot}>([\\s\\S]*?)</a:${slot}>`));
    if (!m) continue;
    const c = m[1].match(/srgbClr val="([0-9A-Fa-f]{6})"/) || m[1].match(/lastClr="([0-9A-Fa-f]{6})"/);
    if (c) out[slot] = c[1].toUpperCase();
  }
  return out;
}
export function applyTint(hex, tint) {
  if (!tint) return hex.toUpperCase();
  const r = parseInt(hex.slice(0, 2), 16) / 255, g = parseInt(hex.slice(2, 4), 16) / 255, b = parseInt(hex.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b); let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6;
  }
  const l2 = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  const h2r = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; };
  let R, G, B;
  if (s === 0) R = G = B = l2; else { const q = l2 < 0.5 ? l2 * (1 + s) : l2 + s - l2 * s, p = 2 * l2 - q; R = h2r(p, q, h + 1 / 3); G = h2r(p, q, h); B = h2r(p, q, h - 1 / 3); }
  return [R, G, B].map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function parseStyles(stylesXml, theme) {
  const fillsXml = stylesXml.slice(stylesXml.indexOf('<fills'), stylesXml.indexOf('</fills>'));
  const fills = [...fillsXml.matchAll(/<fill>([\s\S]*?)<\/fill>/g)].map(m => {
    const f = m[1];
    const pt = (f.match(/patternType="(\w+)"/) || [])[1];
    if (!pt || pt === 'none') return null;
    const fg = f.match(/<fgColor([^/]*)\/>/);
    if (!fg) return { pattern: pt, rgb: null };
    const rgb = (fg[1].match(/rgb="([0-9A-Fa-f]{8}|[0-9A-Fa-f]{6})"/) || [])[1];
    const th = fg[1].match(/theme="(\d+)"/); const tint = +((fg[1].match(/tint="([-\d.]+)"/) || [])[1] || 0);
    const idx = (fg[1].match(/indexed="(\d+)"/) || [])[1];
    let hex = rgb ? rgb.slice(-6).toUpperCase() : null;
    let themeRef = null;
    if (th) { themeRef = { theme: +th[1], tint }; const base = theme[THEME_SLOTS[+th[1]]]; hex = base ? applyTint(base, tint) : null; }
    if (idx != null && hex == null) hex = idx === '64' ? null : hex;
    return { pattern: pt, rgb: hex, theme: themeRef };
  });
  const xfsXml = stylesXml.slice(stylesXml.indexOf('<cellXfs'), stylesXml.indexOf('</cellXfs>'));
  const xfFill = [...xfsXml.matchAll(/<xf\b([^>]*)/g)].map(m => +((m[1].match(/fillId="(\d+)"/) || [0, 0])[1]));
  const nFonts = +((stylesXml.match(/<fonts count="(\d+)"/) || [0, 0])[1]);
  return { fills, xfFill, signature: `${xfFill.length}:${fills.length}:${nFonts}` };
}

// ───────────────────────── package + sheet parsing ─────────────────────────
export function parseSharedStrings(xmlText) {
  if (!xmlText) return [];
  return [...xmlText.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
}
export function listSheets(pkg) {
  const wb = strFromU8(pkg['xl/workbook.xml']);
  const rels = strFromU8(pkg['xl/_rels/workbook.xml.rels']);
  const relMap = {};
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/>/g)) {
    const id = (m[1].match(/Id="([^"]+)"/) || [])[1], target = (m[1].match(/Target="([^"]+)"/) || [])[1];
    if (id && target) relMap[id] = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
  }
  return [...wb.matchAll(/<sheet\b([^>]*)\/>/g)].map(m => {
    const a = m[1];
    return { name: unxml((a.match(/name="([^"]*)"/) || [])[1]), rId: (a.match(/r:id="([^"]+)"/) || [])[1], hidden: /state="hidden"/.test(a) };
  }).map(s => ({ ...s, path: relMap[s.rId] }));
}
/** Sheets of a workbook: [{ name, hidden }] (input = ArrayBuffer / Uint8Array). */
export function listWorkbookSheets(input) {
  const u8 = toU8(input);
  const w = wasmXlsxGanttListSheets(u8);
  if (w?.ok && Array.isArray(w.sheets)) return w.sheets.map(s => ({ name: s.name, hidden: !!s.hidden }));
  return listSheets(safeUnzip(u8)).map(s => ({ name: s.name, hidden: s.hidden }));
}
export const isDate1904 = pkg => /<workbookPr\b[^>]*\bdate1904="(1|true)"/.test(strFromU8(pkg['xl/workbook.xml']));
export function parseSheet(xmlText, sst) {
  const rows = new Map(); // row → Map(col → cell)
  const rowAttrs = new Map(); // row → raw attribute string (ht, customHeight, hidden, outlineLevel, s…)
  for (const rm of xmlText.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = +(rm[1].match(/\br="(\d+)"/) || [0, 0])[1];
    if (!r) continue;
    rowAttrs.set(r, rm[1]);
    const cells = new Map();
    for (const cm of (rm[2] || '').matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = colToIdx(cm[1]), attrs = cm[3], inner = cm[4] || '';
      const s = +((attrs.match(/\bs="(\d+)"/) || [0, 0])[1]);
      const t = (attrs.match(/\bt="(\w+)"/) || [])[1];
      let v = null, hasFormula = /<f[\s>\/]/.test(inner);
      const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
      if (t === 'inlineStr') v = unxml([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
      else if (vm) {
        if (t === 's') v = sst[+vm[1]] ?? '';
        else if (t === 'str') v = unxml(vm[1]);
        else if (t === 'b') v = vm[1] === '1';
        else if (t === 'e') v = null;
        else v = Number(vm[1]);
      }
      if (typeof v === 'string' && v.trim() === '') v = null;
      cells.set(col, { col, row: r, s, v, hasFormula });
    }
    rows.set(r, cells);
  }
  const merges = [...xmlText.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)].map(m => ({ ref: `${m[1]}${m[2]}:${m[3]}${m[4]}`, r1: +m[2], c1: colToIdx(m[1]), r2: +m[4], c2: colToIdx(m[3]) }));
  return { rows, merges, rowAttrs };
}

// ───────────────────────── readGanttWorkbook ─────────────────────────
export function pickSheet(sheets, want) {
  if (want) { const s = sheets.find(x => x.name === want) || sheets.find(x => x.name.toLowerCase().includes(String(want).toLowerCase())); if (s) return s; }
  return sheetCandidates(sheets)[0];
}
// Auto-pick order: visible REV* sheets, other visible sheets, then hidden ones. Workbooks that keep an
// old hidden 'Rev.09 (…)' master in front of the live scenario sheet need it.
export const sheetCandidates = sheets => {
  const rev = s => /^rev/i.test(s.name);
  return [...sheets.filter(s => !s.hidden && rev(s)), ...sheets.filter(s => !s.hidden && !rev(s)), ...sheets.filter(s => s.hidden)];
};
// Month label cell ('2027 Jan', 'April 2023', 'Jan-27', or a date serial) → { y, m } (m 0-based), else null.
function parseMonthLabel(v, date1904) {
  if (typeof v === 'number') {
    const s = Math.floor(v) + (date1904 ? DATE1904_OFFSET : 0); if (s <= 20000 || s >= 80000) return null;
    const iso = serialToIso(s); return { y: +iso.slice(0, 4), m: +iso.slice(5, 7) - 1 };
  }
  if (typeof v !== 'string') return null;
  const t = v.trim();
  const m = t.match(/^(\d{4})[ \-/.]+([A-Za-z]{3,9})$/) || t.match(/^([A-Za-z]{3,9})[ \-/.,']+(\d{2}|\d{4})$/);
  if (!m) return null;
  const [yy, mon] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
  const mi = MONTHS.findIndex(x => x.toLowerCase() === mon.slice(0, 3).toLowerCase()); if (mi < 0) return null;
  return { y: yy.length === 2 ? 2000 + +yy : +yy, m: mi };
}
// First row (≤12) holding a ≥30-column run of consecutive daily dates: numeric serials (1900 or
// 1904 system) or text dates. Returns the run and its first date as a 1900-system serial.
function findDateHeader(rows, date1904 = false) {
  const ser = v => {
    if (typeof v === 'number') { const s = Math.floor(v) + (date1904 ? DATE1904_OFFSET : 0); return s > 20000 && s < 80000 ? s : null; }
    return parseTextDate(v);
  };
  for (let r = 1; r <= 12; r++) {
    const cells = rows.get(r); if (!cells) continue;
    const cols = [...cells.keys()].sort((a, b) => a - b);
    let best = null, runStart = null, prev = null;
    const flush = () => { if (runStart != null && prev.c - runStart + 1 >= 30 && (!best || prev.c - runStart > best.end - best.start)) best = { start: runStart, end: prev.c }; };
    for (const c of cols) {
      const v = ser(cells.get(c).v);
      const ok = v != null && (prev == null || (c === prev.c + 1 && v === prev.v + 1));
      if (ok) { if (runStart == null) runStart = c; prev = { c, v }; }
      else { flush(); runStart = null; prev = null; if (v != null) { runStart = c; prev = { c, v }; } }
    }
    flush();
    if (best) return { row: r, startCol: best.start, endCol: best.end, startSerial: ser(cells.get(best.start).v), textHeader: typeof cells.get(best.start).v === 'string' };
  }
  // No date row: a month label ('2027 Jan') over a day-of-month row 1, 2 … 31, 1, 2 …
  // The first month label of a row anchors the grid; the day numbers must follow the calendar.
  for (let r = 1; r < 12; r++) {
    const cells = rows.get(r); if (!cells) continue;
    for (const [c0, cell] of [...cells].sort((a, b) => a[0] - b[0])) {
      const ym = parseMonthLabel(cell.v, date1904); if (!ym) continue;
      const start = isoToSerial(`${ym.y}-${String(ym.m + 1).padStart(2, '0')}-01`);
      for (let d = r + 1; d <= Math.min(r + 4, 12); d++) {
        const days = rows.get(d); if (!days || +days.get(c0)?.v !== 1) continue;
        let c = c0; while (+days.get(c + 1)?.v === +serialToIso(start + c + 1 - c0).slice(8)) c++;
        if (c - c0 + 1 >= 30) return { row: r, startCol: c0, endCol: c, startSerial: start, textHeader: true };
      }
      break;
    }
  }
  return null;
}
const MILESTONE_RE = /completion date|\bHO date|RFLO at|handover date|sail ?away|ready for/i;
const SUPPLIER_RE = /\bCUEL\b|\bRFLO\b|\bROS\b|supplier|vendor/i;

// Counter row cells (1,2,3… under the chargeable days) → runs of consecutive +1 columns.
function counterRuns(markers, dateOfCol) {
  const runs = []; let cur = null;
  for (const m of [...markers].sort((a, b) => a.col - b.col)) {
    if (cur && m.col === cur.colEnd + 1 && m.value === cur.last + 1) { cur.colEnd = m.col; cur.last = m.value; continue; }
    cur = { start: dateOfCol(m.col), end: dateOfCol(m.col), first: m.value, last: m.value, col: m.col, colEnd: m.col }; runs.push(cur);
  }
  for (const r of runs) { r.end = dateOfCol(r.colEnd); r.days = r.colEnd - r.col + 1; delete r.col; delete r.colEnd; delete r.last; }
  return runs;
}

export function readGanttWorkbook(input, opts = {}) {
  const pkg = safeUnzip(toU8(input));
  const sheets = listSheets(pkg);
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const theme = parseTheme(pkg['xl/theme/theme1.xml'] && strFromU8(pkg['xl/theme/theme1.xml']));
  const styles = parseStyles(strFromU8(pkg['xl/styles.xml']), theme);
  const date1904 = isDate1904(pkg);
  // an explicit opts.sheet is read or fails; otherwise the first candidate with a daily header wins
  const cands = (opts.sheet ? [pickSheet(sheets, opts.sheet)] : sheetCandidates(sheets)).filter(s => s && pkg[s.path]);
  if (!cands.length) throw new Error('Schedule sheet not found');
  let sheet, rows, merges, hdr;
  for (const s of cands) {
    sheet = s; ({ rows, merges } = parseSheet(strFromU8(pkg[s.path]), sst));
    hdr = findDateHeader(rows, date1904); if (hdr) break;
  }
  if (!hdr) throw new ImportError(IMPORT_CODES.NO_DATE_HEADER, cands.length > 1 ? `No daily date header found on any of ${cands.length} sheets` : `No daily date header found on sheet "${sheet.name}"`);
  const warnings = [];
  const dateOfCol = c => serialToIso(hdr.startSerial + (c - hdr.startCol));
  const colOfDate = {}; for (let c = hdr.startCol; c <= hdr.endCol; c++) colOfDate[dateOfCol(c)] = c;
  const fillOf = cell => { const f = styles.fills[styles.xfFill[cell.s] ?? 0]; return f?.rgb ? f : null; };
  const fillKey = cell => { const f = fillOf(cell); return f ? (f.pattern === 'solid' ? f.rgb : 'pattern:' + styles.xfFill[cell.s]) : ''; };
  const isBg = f => !f || !f.rgb || f.rgb === 'FFFFFF' || (f.theme && f.theme.theme === 0 && !f.theme.tint);
  const mergeStart = new Map(), inMerge = new Set();
  for (const m of merges) {
    if (m.r1 !== m.r2) { if (m.c2 >= hdr.startCol && m.c1 <= hdr.endCol) warnings.push(`multi-row merge ${m.ref} (${m.r2 - m.r1 + 1} rows) ignored: only the top row is read`); continue; }
    mergeStart.set(m.r1 + ':' + m.c1, m); for (let c = m.c1; c <= m.c2; c++) inMerge.add(m.r1 + ':' + c);
  }

  const textOf = v => v == null ? null : typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : String(v);
  const out = []; let meta_bodyStart = 0;
  const maxRow = Math.max(...rows.keys());
  // body starts after the day-of-month row (a row with ≥28 numeric cells 1..31 under the header)
  let bodyStart = hdr.row + 1;
  for (let r = hdr.row + 1; r <= Math.min(hdr.row + 8, maxRow); r++) {
    const cells = rows.get(r); if (!cells) continue;
    let n = 0; for (const [c, cell] of cells) if (c >= hdr.startCol && typeof cell.v === 'number' && cell.v >= 1 && cell.v <= 31) n++;
    if (n >= 28) { bodyStart = r + 1; break; }
  }
  for (let r = bodyStart; r <= maxRow; r++) {
    const cells = rows.get(r); if (!cells) continue;
    const bCell = cells.get(2), aCell = cells.get(1);
    const bv = bCell ? bCell.v : null;
    const label = typeof bv === 'string' ? bv.trim() : (typeof bv === 'number' ? null : null);
    const totalB = typeof bv === 'number' ? bv : null;
    const spans = [], markers = [];
    const cols = [...cells.keys()].filter(c => c >= hdr.startCol && c <= hdr.endCol).sort((a, b) => a - b);
    let numericGrid = 0, textGrid = 0;
    const consumed = new Set();
    for (const c of cols) {
      if (consumed.has(c)) continue;
      const cell = cells.get(c);
      const m = mergeStart.get(r + ':' + c);
      const t = textOf(cell.v);
      if (typeof cell.v === 'number' && !m) { numericGrid++; markers.push({ date: dateOfCol(c), col: c, text: t, value: cell.v, xf: cell.s }); continue; }
      const fill = fillOf(cell);
      if (!m && (t == null)) continue;
      let end = c;
      if (m) end = Math.min(m.c2, hdr.endCol);
      else if (!isBg(fill)) { const k = fillKey(cell); while (end + 1 <= hdr.endCol) { const n = cells.get(end + 1); if (!n || n.v != null || inMerge.has(r + ':' + (end + 1)) || fillKey(n) !== k) break; end++; } }
      if (m && t == null && isBg(fill)) continue; // empty unfilled merge = layout only
      for (let k = c; k <= end; k++) consumed.add(k);
      if (t != null) textGrid++;
      spans.push({ label: t ?? '', start: dateOfCol(c), end: dateOfCol(end), days: end - c + 1, col: c, colEnd: end,
        colorRgb: fill ? fill.rgb : null, colorTheme: fill && fill.theme ? fill.theme : undefined, merged: !!m, xf: cell.s });
    }
    let kind = 'other';
    if (label == null && totalB != null && numericGrid > 0) kind = 'counter';
    else if (label && MILESTONE_RE.test(label)) kind = 'milestone';
    else if (label && SUPPLIER_RE.test(label)) kind = 'supplier';
    else if (label && spans.length) kind = 'vessel';
    if (!label && !spans.length && !markers.length && totalB == null) continue;
    const row = { kind, row: r, label: label ?? (totalB != null ? String(totalB) : ''), spans: [], markers: [], labelXf: bCell ? bCell.s : undefined };
    if (kind === 'vessel') { row.spans = spans; row.markers = markers; }
    else if (kind === 'counter') {
      row.totalDays = totalB; row.counted = numericGrid; row.maxCount = Math.max(0, ...markers.map(x => x.value)); row.markers = []; row.spans = [];
      const runs = counterRuns(markers, dateOfCol);
      row.counter = { row: r, total: totalB, counted: numericGrid, start: runs[0]?.start ?? null, end: runs.length ? runs[runs.length - 1].end : null, runs, xf: markers[0]?.xf, labelXf: bCell.s };
    } else { row.markers = [...spans.map(s => ({ date: s.start, col: s.col, text: s.label, end: s.end, colorRgb: s.colorRgb, colorTheme: s.colorTheme, xf: s.xf, merged: s.merged })), ...markers].sort((a, b) => a.col - b.col); row.spans = spans; }
    if (aCell && typeof aCell.v === 'string') { row.colA = aCell.v.trim(); row.colAXf = aCell.s; }
    out.push(row);
  }
  // attach each counter row to the vessel row above it (≤3 rows) whose active-day count best
  // matches the total — sub-rows such as 'Post Lay Survey' sit between PLB and its counter.
  const activeDays = v => { const s = new Set(); for (const sp of v.spans) for (let c = sp.col; c <= sp.colEnd; c++) s.add(c); return s.size; };
  for (let i = 0; i < out.length; i++) {
    if (out[i].kind !== 'counter') continue;
    let best = null, bestErr = Infinity;
    for (let j = i - 1; j >= 0 && out[i].row - out[j].row <= 3; j--) {
      if (out[j].kind !== 'vessel' || out[j].totalDays != null) continue;
      const err = Math.abs(activeDays(out[j]) - out[i].totalDays);
      if (err < bestErr) { best = out[j]; bestErr = err; }
    }
    if (best) { best.totalDays = out[i].totalDays; best.counterRow = out[i].row; best.counted = out[i].counted; best.counter = out[i].counter; }
  }
  meta_bodyStart = bodyStart;
  const titleCell = rows.get(1)?.get(2); const revCell = rows.get(hdr.row + 4)?.get(1);
  const meta = {
    title: typeof titleCell?.v === 'string' ? titleCell.v.trim() : '',
    revision: typeof revCell?.v === 'string' ? revCell.v.trim() : sheet.name,
    sheets: sheets.map(s => s.name), mergedRanges: merges.length, headerRow: hdr.row, bodyStartRow: meta_bodyStart,
    date1904, textHeader: !!hdr.textHeader, styleSignature: styles.signature,
    platforms: readPlatforms(pkg, sheets, sst),
    fieldCoords: readFieldCoords(pkg, sheets, sst),
  };
  return { sheetName: sheet.name, dateHeader: { startDate: dateOfCol(hdr.startCol), endDate: dateOfCol(hdr.endCol), startCol: hdr.startCol, endCol: hdr.endCol, row: hdr.row, colOfDate }, rows: out, warnings, meta };
}

// XLG-9: the hidden FIELD COORDINATES sheet -> [{ code, e, n }] (UTM metres, zone chosen in the Vessel movement window). Each header
// cell with "coordinates" names a column of coordinate texts ("E 612 345.00 m / N ..."); its codes sit in the nearest column to the left
// whose header is not another coordinates or pipeline column ("New PF" -> "New PF Coordinates", "PLATFORM" -> "COORDINATES").
// "TTR (Donor is X)" reads as X, any other "(...)" is dropped; the first coordinates of a code win.
export function readFieldCoords(pkg, sheets, sst) {
  const sh = sheets.find(s => /^field\s*coordinates$/i.test(s.name.trim())); if (!sh || !pkg[sh.path]) return [];
  const { rows } = parseSheet(strFromU8(pkg[sh.path]), sst), out = [], seen = new Set(), pairs = [];
  for (const cells of rows.values()) {
    const hdr = [...cells].filter(([, x]) => typeof x.v === 'string' && x.v.trim()).map(([c, x]) => [c, x.v.trim()]);
    for (const [c, h] of hdr) {
      if (!/coordinates/i.test(h)) continue;
      const code = hdr.filter(([k, t]) => k < c && !/coordinates|pipeline/i.test(t)).pop();
      if (code) pairs.push([code[0], c]);
    }
  }
  for (const cells of rows.values()) for (const [cc, xc] of pairs) {
    const xy = parseUtmText(cells.get(xc)?.v), raw = cells.get(cc)?.v;
    if (!xy || typeof raw !== 'string') continue;
    const code = (/\(\s*donor\s+is\s+([^)]+)\)/i.exec(raw)?.[1] ?? raw.replace(/\([^)]*\)/g, '')).trim();
    if (!code || seen.has(code)) continue;
    seen.add(code); out.push({ code, ...xy });
  }
  return out;
}

function readPlatforms(pkg, sheets, sst) {
  const ntp = sheets.find(s => /^NTP$/i.test(s.name)); if (!ntp || !pkg[ntp.path]) return [];
  const { rows } = parseSheet(strFromU8(pkg[ntp.path]), sst);
  let hdrRow = null;
  for (const [r, cells] of rows) { if ([...cells.values()].some(c => typeof c.v === 'string' && /wellhead platform|^WHP$/i.test(c.v.trim()))) { hdrRow = r; break; } }
  if (!hdrRow) return [];
  const headers = new Map(); for (const [c, cell] of rows.get(hdrRow)) if (typeof cell.v === 'string') headers.set(c, cell.v.trim().replace(/\s+/g, ' '));
  const out = [];
  for (let r = hdrRow + 1; r <= hdrRow + 60; r++) {
    const cells = rows.get(r); if (!cells) continue;
    const rec = {}; let any = false;
    for (const [c, h] of headers) {
      const v = cells.get(c)?.v; if (v == null) continue; any = true;
      rec[h] = (typeof v === 'number' && /date|RFLO|ROS/i.test(h) && v > 20000 && v < 80000) ? serialToIso(v) : v;
    }
    const code = rec['Wellhead Platform'] ?? rec['WHP'];
    if (!any || typeof code !== 'string') continue;
    out.push({ code: code.trim(), donor: typeof rec['Donor'] === 'string' ? rec['Donor'].trim() : null, ...rec });
  }
  return out;
}

// ───────────────────────── ganttToProject ─────────────────────────
const PALETTE = ['#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47', '#264478', '#9E480E', '#636363', '#997300'];
// opts.linkAcrossVessels: promote meta.suggestedLinks (same platform token on another vessel,
// successor start after predecessor end) into real FS preds with lag = observed gap.
export function ganttToProject(gantt, opts = {}) {
  const vessels = gantt.rows.filter(r => r.kind === 'vessel' && r.spans.length);
  if (!vessels.length) throw new Error('No vessel rows with spans');
  const allSpans = vessels.flatMap(v => v.spans);
  const day0 = opts.day0 || allSpans.reduce((m, s) => s.start < m ? s.start : m, allSpans[0].start);
  const lastEnd = allSpans.reduce((m, s) => s.end > m ? s.end : m, allSpans[0].end);
  const horizon = daysBetween(day0, lastEnd) + 1 + (opts.horizonPad ?? 60);
  const d0 = new Date(day0 + 'T00:00:00Z'); const day0Weekday = (d0.getUTCDay() + 6) % 7; // Mon=0
  const resources = [], activities = [], asPlanned = {}, warnings = [...(gantt.warnings || [])];
  const counters = {}, layout = { bodyStartRow: gantt.meta?.bodyStartRow, vessels: {}, annotations: [] };
  const usedIds = new Set();
  activities.push({ id: 'START', name: 'Project start (day 0)', dur: 0, preds: [], req: {}, cal: 'all7', crash: null, wbs: 'Milestones' });
  asPlanned.START = { start: day0, end: day0, offset: 0, color: null, vessel: null };
  vessels.forEach((v, vi) => {
    let rid = slug(v.label); while (usedIds.has(rid)) rid += '-' + (vi + 1); usedIds.add(rid);
    resources.push({ id: rid, name: v.label, cap: 1, rate: 0, color: PALETTE[vi % PALETTE.length], totalDays: v.totalDays ?? null });
    if (v.counter) counters[rid] = v.counter;
    layout.vessels[rid] = { row: v.row, counterRow: v.counterRow ?? null, labelXf: v.labelXf, colA: v.colA, colAXf: v.colAXf, markers: v.markers };
    const spans = [...v.spans].sort((a, b) => a.col - b.col);
    let prev = null;
    spans.forEach((s, i) => {
      const id = `${rid}-${String(i + 1).padStart(2, '0')}`;
      const offset = daysBetween(day0, s.start);
      const preds = [];
      if (prev) {
        let lag = daysBetween(prev.end, s.start) - 1;
        if (lag < 0) { warnings.push(`${id}: overlaps previous span by ${-lag} d (lag clamped to 0)`); lag = 0; }
        preds.push({ id: prev.id, type: 'FS', lag });
      } else preds.push({ id: 'START', type: 'FS', lag: offset });
      activities.push({ id, name: s.label || '(unlabeled)', dur: s.days, preds, req: { [rid]: 1 }, cal: 'all7', crash: null, wbs: v.label });
      asPlanned[id] = { start: s.start, end: s.end, offset, color: s.colorRgb, colorTheme: s.colorTheme, xf: s.xf, vessel: rid, row: v.row };
      prev = { id, end: s.end };
    });
  });
  for (const r of gantt.rows) {
    if (r.kind === 'vessel' || r.kind === 'counter') continue;
    layout.annotations.push({ row: r.row, kind: r.kind, label: r.label, labelXf: r.labelXf, colA: r.colA, colAXf: r.colAXf, markers: r.markers });
  }
  const project = {
    key: 'custom', name: opts.name || gantt.meta?.title || gantt.sheetName, unit: 'd', horizon, defaultCal: 'all7',
    calendars: { all7: makeCalendar('all7', 'Continuous', [true, true, true, true, true, true, true], day0Weekday, horizon) },
    resources, activities, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD',
    // XLG-9: the platform coordinates ride on the project, so a saved version keeps the Vessel movement map
    ...(gantt.meta?.fieldCoords?.length ? { fieldCoords: gantt.meta.fieldCoords } : {}),
  };
  const suggestedLinks = suggestLinks(vessels, activities, asPlanned, gantt.meta?.platforms || []);
  const promotedLinks = [];
  if (opts.linkAcrossVessels) {
    const byId = new Map(activities.map(a => [a.id, a]));
    for (const l of suggestedLinks) {
      const A = asPlanned[l.from], B = asPlanned[l.to];
      if (!A || !B || daysBetween(A.end, B.start) < 1) continue; // successor must start after the predecessor ends
      const succ = byId.get(l.to); if (succ.preds.some(p => p.id === l.from)) continue;
      succ.preds.push({ id: l.from, type: 'FS', lag: daysBetween(A.end, B.start) - 1, token: l.token });
      promotedLinks.push(l);
    }
  }
  const meta = { day0, day0Weekday, horizon, asPlanned, warnings, sheetName: gantt.sheetName, revision: gantt.meta?.revision, title: gantt.meta?.title, bodyStartRow: gantt.meta?.bodyStartRow,
    styleSignature: gantt.meta?.styleSignature, counters, layout, suggestedLinks, promotedLinks, linked: !!opts.linkAcrossVessels, fieldCoords: gantt.meta?.fieldCoords || [], platforms: gantt.meta?.platforms || [] };
  return { project, meta };
}
function suggestLinks(vessels, activities, asPlanned, platforms) {
  let tokens = platforms.flatMap(p => [p.code, p.donor]).filter(Boolean);
  if (!tokens.length) { // derive: uppercase codes seen on ≥2 vessel rows
    const seen = new Map();
    for (const v of vessels) { const set = new Set(v.spans.flatMap(s => (s.label.match(/\b[A-Z]{2,}[A-Z0-9]{2,}\b/g) || []))); for (const t of set) seen.set(t, (seen.get(t) || 0) + 1); }
    tokens = [...seen].filter(([, n]) => n >= 2).map(([t]) => t).filter(t => !/^(WOW|TBA|FUWR|JKT|TS|MO|CSV|HLV|DSV|PLB)$/.test(t));
  }
  const links = [], seenPair = new Set();
  for (const tok of new Set(tokens)) {
    const re = new RegExp('(^|[^A-Z0-9])' + tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z0-9])');
    const hits = activities.filter(a => a.id !== 'START' && re.test(a.name)).map(a => ({ a, p: asPlanned[a.id] })).sort((x, y) => x.p.start.localeCompare(y.p.start) || x.p.end.localeCompare(y.p.end));
    for (let i = 0; i < hits.length; i++) for (let j = i + 1; j < hits.length; j++) {
      const A = hits[i], B = hits[j]; if (A.p.vessel === B.p.vessel) continue;
      const lag = daysBetween(A.p.end, B.p.start) - 1; if (lag < 0) continue;
      const key = A.a.id + '>' + B.a.id; if (seenPair.has(key)) continue; seenPair.add(key);
      links.push({ from: A.a.id, to: B.a.id, type: 'FS', lag, token: tok }); break; // nearest successor on another vessel
    }
  }
  return links;
}

// ───────────────────────── taskSheetToProject ─────────────────────────
// Task-table Gantt templates (one row per task: 'Task' + 'Start'/'End' or 'Start(Calculated)'/
// 'End(Calculated)' date-time columns, bars drawn by conditional formatting in 6-hour columns).
// The engine grid is whole days, so each task covers the calendar days it touches; the exact
// date-times stay in meta.asPlanned. Rows with a task text but no dates are section headers (WBS).
// Logic follows sheet order: FS with the observed gap when a task starts after the previous one
// ends, SS when it overlaps, START + offset when it starts earlier. CPM then reproduces every
// start and finish day; the one resource gets the peak daily task count as capacity so leveling
// keeps the as-planned days.
export function taskSheetToProject(input, opts = {}) {
  const pkg = safeUnzip(toU8(input));
  const sheets = listSheets(pkg);
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const date1904 = isDate1904(pkg);
  const cands = (opts.sheet ? [pickSheet(sheets, opts.sheet)] : sheetCandidates(sheets)).filter(s => s && pkg[s.path]);
  const ser = v => typeof v === 'number' && v + (date1904 ? DATE1904_OFFSET : 0) > 20000 ? v + (date1904 ? DATE1904_OFFSET : 0) : null;
  for (const sheet of cands) {
    const { rows } = parseSheet(strFromU8(pkg[sheet.path]), sst);
    let hdrRow = 0, col = null;
    for (let r = 1; r <= 80 && !col; r++) {
      const cells = rows.get(r); if (!cells) continue;
      const at = re => { for (const [c, cell] of cells) if (typeof cell.v === 'string' && re.test(cell.v.trim())) return c; return 0; };
      const c = { task: at(/^task$/i), start: at(/^start ?\(calculated\)$/i) || at(/^start$/i), end: at(/^end ?\(calculated\)$/i) || at(/^end$/i), progress: at(/^progress$/i) };
      if (c.task && c.start && c.end) { hdrRow = r; col = c; }
    }
    if (!col) continue;
    const tasks = []; let wbs = sheet.name;
    for (const r of [...rows.keys()].filter(r => r > hdrRow).sort((a, b) => a - b)) {
      const cells = rows.get(r); const text = cells.get(col.task)?.v;
      if (typeof text !== 'string') continue;
      const s = ser(cells.get(col.start)?.v), e = ser(cells.get(col.end)?.v);
      if (s == null || e == null) { wbs = text.trim(); continue; }
      tasks.push({ row: r, name: text.trim(), wbs, s, e: Math.max(s, e), progress: col.progress ? cells.get(col.progress)?.v ?? null : null });
    }
    if (!tasks.length) continue;
    const titleCell = [...(rows.get(2) || new Map()).values()].find(c => typeof c.v === 'string');
    return buildTaskProject(tasks, { sheetName: sheet.name, title: titleCell ? titleCell.v.trim() : sheet.name, hdrRow, opts });
  }
  throw new ImportError(IMPORT_CODES.NO_TASK_TABLE, 'No task table (Task + Start + End columns) found');
}

// Shared tail of every task-table reader: tasks [{ row, id?, name, wbs, s, e, progress?, float? }] (s/e = Excel serials,
// fractions kept) → engine project + meta. Logic follows list order; see taskSheetToProject for the rules.
const isoTime = x => { const d = new Date(Math.round((x - 25569) * 86400) * 1000); return d.toISOString().slice(0, 16).replace('T', ' '); };
export function buildTaskProject(tasks, { sheetName, title, hdrRow = 0, opts = {}, extraMeta = {} }) {
  const usedIds = new Set(['START']);
  const uniq = id => { let u = id, n = 2; while (usedIds.has(u)) u = id + '#' + n++; usedIds.add(u); return u; };
  const d0 = Math.floor(Math.min(...tasks.map(t => t.s)));
  const day0 = serialToIso(d0), day0Weekday = (new Date(day0 + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const rid = slug(sheetName) || 'VESSEL';
  const activities = [{ id: 'START', name: 'Project start (day 0)', dur: 0, preds: [], req: {}, cal: 'all7', crash: null, wbs: 'Milestones' }];
  const asPlanned = { START: { start: day0, end: day0, offset: 0 } };
  const perDay = new Map(); let prev = null;
  for (const t of tasks) {
    const S = Math.floor(t.s) - d0;
    const last = t.e > t.s && Number.isInteger(t.e) ? t.e - 1 : Math.floor(t.e); // an end at 00:00 does not touch that day
    const dur = t.e > t.s ? last - d0 - S + 1 : 0;
    const id = uniq(t.id || 'R' + t.row);
    const pred = !prev ? { id: 'START', type: 'FS', lag: S }
      : S >= prev.F ? { id: prev.id, type: 'FS', lag: S - prev.F }
      : S >= prev.S ? { id: prev.id, type: 'SS', lag: S - prev.S }
      : { id: 'START', type: 'FS', lag: S };
    activities.push({ id, name: t.name, dur, preds: [pred], req: dur ? { [rid]: 1 } : {}, cal: 'all7', crash: null, wbs: t.wbs });
    asPlanned[id] = { start: serialToIso(d0 + S), end: serialToIso(d0 + S + Math.max(dur, 1) - 1), startTime: isoTime(t.s), endTime: isoTime(t.e), offset: S, progress: t.progress, ...(t.float != null ? { float: t.float } : {}), row: t.row, vessel: rid };
    for (let k = S; k < S + dur; k++) perDay.set(k, (perDay.get(k) || 0) + 1);
    prev = { id, S, F: S + dur };
  }
  const lastDay = Math.max(...activities.map(a => (asPlanned[a.id].offset || 0) + a.dur));
  const horizon = lastDay + 1 + (opts.horizonPad ?? 60);
  const cap = Math.max(1, ...perDay.values());
  const project = {
    key: 'custom', name: opts.name || title, unit: 'd', horizon, defaultCal: 'all7',
    calendars: { all7: makeCalendar('all7', 'Continuous', [true, true, true, true, true, true, true], day0Weekday, horizon) },
    resources: [{ id: rid, name: sheetName, cap, rate: 0, color: PALETTE[0] }], activities, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD',
  };
  const warnings = [`day grid: ${tasks.length} tasks rounded to the calendar days they touch (hours kept in meta.asPlanned)`];
  if (cap > 1) warnings.push(`${sheetName}: up to ${cap} tasks share one day, capacity set to ${cap}`);
  return { project, meta: { day0, day0Weekday, horizon, asPlanned, warnings, sheetName, title: project.name, taskSheet: true, headerRow: hdrRow, ...extraMeta } };
}

// ───────────────────────── projectToGanttWorkbook ─────────────────────────
// Rows read from Excel group by resource id, so two rows with the same label ('Post Lay Survey'
// twice) stay two rows; other projects group by WBS.
function groupVessels(project, layout) {
  const byRes = new Map(project.resources.map(r => [r.id, r]));
  const groups = new Map();
  for (const a of project.activities) {
    if (a.id === 'START' || a.dur === 0 && !Object.keys(a.req || {}).length) continue;
    const rid = Object.keys(a.req || {})[0];
    const label = a.wbs || byRes.get(rid)?.name || rid || 'Activities';
    const key = layout?.vessels?.[rid] ? rid : label;
    if (!groups.has(key)) groups.set(key, { label, rid, acts: [] });
    groups.get(key).acts.push(a);
  }
  return [...groups.values()];
}
// Expand counter runs to {date,value} cells; fallback = 1..n over the active (coloured) days.
function counterCells(counter, activeSerials) {
  if (counter && counter.runs && counter.runs.length) {
    const cells = [];
    for (const r of counter.runs) { const n = r.days ?? daysBetween(r.start, r.end) + 1; for (let k = 0; k < n; k++) cells.push({ date: addDays(r.start, k), value: (r.first ?? 1) + k }); }
    return { total: counter.total, cells, original: true };
  }
  return { total: activeSerials.length, cells: activeSerials.map((s, i) => ({ date: serialToIso(s), value: i + 1 })), original: false };
}
function buildRowsModel(project, res, opts) {
  const meta = opts.meta || {}; const asPlanned = meta.asPlanned || {}; const layout = meta.layout || null; const counters = meta.counters || {};
  const day0 = opts.day0 || meta.day0; if (!day0) throw new Error('projectToGanttWorkbook: opts.day0 (ISO date of engine day 0) is required');
  const S = res?.S, F = res?.F;
  const byRes = new Map(project.resources.map(r => [r.id, r]));
  const vessels = groupVessels(project, layout).map(g => {
    const spans = g.acts.map(a => {
      const start = S ? addDays(day0, S[a.id]) : asPlanned[a.id]?.start;
      const end = S ? addDays(day0, Math.max(S[a.id], F[a.id] - 1)) : asPlanned[a.id]?.end;
      const p = asPlanned[a.id] || {};
      const color = opts.colors?.[a.id] || p.color || (byRes.get(g.rid)?.color || '#4472C4').replace('#', '');
      // keep the original cell style (fonts/borders/theme fill) unless the colour was overridden
      const keep = !opts.colors?.[a.id] && p.xf != null;
      return { id: a.id, label: a.name, start, end, days: daysBetween(start, end) + 1, colorRgb: color.toUpperCase(), colorTheme: keep ? p.colorTheme : undefined, xf: keep ? p.xf : undefined, xfRgb: p.color || null };
    }).sort((x, y) => x.start.localeCompare(y.start));
    const active = new Set(); for (const s of spans) for (let d = 0; d < s.days; d++) active.add(isoToSerial(s.start) + d);
    const activeSerials = [...active].sort((a, b) => a - b);
    const lay = layout?.vessels?.[g.rid] || null;
    const counter = counterCells(counters[g.rid], activeSerials);
    return { rid: g.rid, label: g.label, spans, activeSerials, totalDays: counter.total, counter, counterMeta: counters[g.rid] || null, layout: lay };
  });
  const annotations = layout?.annotations || [];
  const starts = vessels.flatMap(v => v.spans.map(s => s.start)), ends = vessels.flatMap(v => v.spans.map(s => s.end));
  for (const a of annotations) for (const m of a.markers || []) { starts.push(m.date); ends.push(m.end || m.date); }
  for (const v of vessels) for (const c of v.counter.cells) { starts.push(c.date); ends.push(c.date); }
  const dateStart = opts.dateStart || starts.reduce((m, s) => s < m ? s : m, starts[0]);
  const dateEnd = opts.dateEnd || ends.reduce((m, s) => s > m ? s : m, ends[0]);
  return { vessels, annotations, dateStart, dateEnd, day0, hasLayout: !!(layout && vessels.every(v => v.layout && v.layout.row)) };
}
const XLNS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
function stylesXml(colors) {
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>',
    ...colors.map(c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`)];
  const base = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
    '<xf numFmtId="15" fontId="2" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment horizontal="center" vertical="center" textRotation="90"/></xf>',
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>',
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment horizontal="center" vertical="center"/></xf>',
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>'];
  const spanXfs = colors.map((c, i) => `<xf numFmtId="0" fontId="2" fillId="${i + 2}" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet ${XLNS}><fonts count="4"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font><font><sz val="8"/><name val="Calibri"/></font><font><sz val="7"/><color rgb="FF808080"/><name val="Calibri"/></font></fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${base.length + spanXfs.length + 1}">${base.join('')}${spanXfs.join('')}<xf numFmtId="15" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}
const cStr = (col, row, text, s) => `<c r="${idxToCol(col)}${row}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
const cNum = (col, row, v, s) => `<c r="${idxToCol(col)}${row}" s="${s}"><v>${v}</v></c>`;
// Body rows. `ctx`: colOf(iso)→col, xfOfColor(rgb, span)→style id, xf{label,counter,plain},
// keepXf(id)→id|null (template mode: reuse an original style id when still valid), rowAttrs(row)→attr string.
// With a layout (from ganttToProject.meta.layout) every row is written at its original position,
// annotation rows (milestones, suppliers, SHIPMENT n, numeric notes) included; otherwise sequential.
function bodyRows(model, firstRow, ctx) {
  const { colOf, xfOfColor, xf } = ctx; const keepXf = ctx.keepXf || (() => null); const rowAttrs = ctx.rowAttrs || (() => null);
  const rowsXml = new Map(), merges = [], placed = [];
  const attrsFor = (r, fallback) => { const a = rowAttrs(r); return a != null ? a : fallback; };
  const put = (r, cellsXml, fallbackAttrs = '') => { rowsXml.set(r, `<row r="${r}"${attrsFor(r, fallbackAttrs)}>${cellsXml}</row>`); };
  const spanCells = (r, s, styleFn) => {
    const start = s.start ?? s.date; const c1 = colOf(start), c2 = colOf(s.end ?? start); if (c1 == null || c2 == null) return '';
    const sid = styleFn(s); let out = cStr(c1, r, s.label ?? s.text ?? '', sid);
    for (let c = c1 + 1; c <= c2; c++) out += `<c r="${idxToCol(c)}${r}" s="${sid}"/>`;
    if (c2 > c1) merges.push(`${idxToCol(c1)}${r}:${idxToCol(c2)}${r}`);
    if (s.id != null) placed.push({ key: s.id, row: r, col: c1, colEnd: c2 });
    return out;
  };
  const or = (a, b) => (a == null || a === false) ? b : a;
  const styleOfSpan = s => or(s.xf != null && keepXf(s.xf, s.xfRgb === undefined ? s.colorRgb : s.xfRgb), xfOfColor(s.colorRgb, s));
  const styleOfMarker = m => or(m.xf != null && keepXf(m.xf, m.colorRgb || null), m.colorRgb ? xfOfColor(m.colorRgb, m) : xf.plain);
  const labelStyle = id => or(id != null && keepXf(id, null), xf.label);
  const markerCells = (r, markers) => (markers || []).map(m => m.value != null && !m.end
    ? (colOf(m.date) != null ? cNum(colOf(m.date), r, m.value, or(m.xf != null && keepXf(m.xf, null), xf.counter)) : '')
    : spanCells(r, m, styleOfMarker)).join('');
  let r = firstRow;
  const shift = model.hasLayout ? Math.max(0, firstRow - Math.min(...model.vessels.map(v => v.layout.row), ...model.annotations.map(a => a.row), Infinity)) : 0;
  for (const v of model.vessels) {
    let vr, cr;
    if (model.hasLayout) { vr = v.layout.row + shift; cr = v.layout.counterRow != null ? v.layout.counterRow + shift : null; } // no original counter row → none written
    // without a source layout, bars that overlap in time take further rows under the label: one cell holds one bar
    const lanes = [[]];
    for (const s of v.spans) { const l = model.hasLayout ? lanes[0] : lanes.find(x => !x.length || x[x.length - 1].end < s.start); if (l) l.push(s); else lanes.push([s]); }
    if (!model.hasLayout) { put(r, '', ''); r++; vr = r; cr = r + lanes.length; r = cr + 1; }
    let cells = '';
    if (v.layout?.colA) cells += cStr(1, vr, v.layout.colA, labelStyle(v.layout.colAXf));
    cells += cStr(2, vr, v.label, labelStyle(v.layout?.labelXf));
    for (const s of lanes[0]) cells += spanCells(vr, s, styleOfSpan);
    cells += markerCells(vr, v.layout?.markers);
    put(vr, cells, ' ht="30" customHeight="1"');
    lanes.slice(1).forEach((lane, k) => put(vr + 1 + k, lane.map(s => spanCells(vr + 1 + k, s, styleOfSpan)).join(''), ' ht="30" customHeight="1"'));
    if (cr != null) {
      const cm = v.counterMeta || {};
      let cnt = cNum(2, cr, v.counter.total, or(cm.labelXf != null && keepXf(cm.labelXf, null), xf.counter));
      const cxf = or(cm.xf != null && keepXf(cm.xf, null), xf.counter);
      for (const c of v.counter.cells) { const col = colOf(c.date); if (col != null) cnt += cNum(col, cr, c.value, cxf); }
      put(cr, cnt, '');
    }
  }
  if (model.hasLayout) for (const a of model.annotations) {
    const ar = a.row + shift; if (rowsXml.has(ar)) continue;
    let cells = '';
    if (a.colA) cells += cStr(1, ar, a.colA, labelStyle(a.colAXf));
    if (a.label) cells += cStr(2, ar, a.label, labelStyle(a.labelXf));
    cells += markerCells(ar, a.markers);
    put(ar, cells, '');
  }
  const ordered = [...rowsXml.keys()].sort((a, b) => a - b);
  return { rowsXml: ordered.map(k => rowsXml.get(k)), rowNumbers: new Set(ordered), merges, lastRow: ordered.length ? ordered[ordered.length - 1] : firstRow, shift, placed };
}
function headerRows(model, opts, xf) {
  const s0 = isoToSerial(model.dateStart), s1 = isoToSerial(model.dateEnd), nCols = s1 - s0 + 1, C0 = 3;
  const rows = [], merges = [];
  rows.push(`<row r="1" ht="24" customHeight="1">${cStr(2, 1, opts.title || 'Vessel schedule', xf.title)}</row>`);
  let r2 = []; for (let i = 0; i < nCols; i++) r2.push(cNum(C0 + i, 2, s0 + i, xf.date));
  rows.push(`<row r="2" ht="48" customHeight="1">${r2.join('')}</row>`);
  rows.push('<row r="3"/><row r="4"/>');
  const r5 = []; let runStart = 0, runKey = null;
  for (let i = 0; i <= nCols; i++) {
    const key = i < nCols ? serialToIso(s0 + i).slice(0, 7) : null;
    if (key !== runKey) { if (runKey) { r5.push(cStr(C0 + runStart, 5, `${MONTHS[+runKey.slice(5, 7) - 1]}-${runKey.slice(0, 4)}`, xf.day)); if (i - 1 > runStart) merges.push(`${idxToCol(C0 + runStart)}5:${idxToCol(C0 + i - 1)}5`); } runStart = i; runKey = key; }
  }
  rows.push(`<row r="5">${r5.join('')}</row>`);
  const r6 = [cStr(1, 6, opts.sheetName || 'REV', xf.day), cStr(2, 6, opts.subtitle || (model.vessels.length + ' vessels'), xf.label)];
  for (let i = 0; i < nCols; i++) r6.push(cNum(C0 + i, 6, +serialToIso(s0 + i).slice(8, 10), xf.day));
  rows.push(`<row r="6">${r6.join('')}</row><row r="7"/>`);
  return { rows, merges, nCols, C0, colOf: iso => { const k = isoToSerial(iso) - s0; return k >= 0 && k < nCols ? C0 + k : null; } };
}
export function projectToGanttWorkbook(project, res, opts = {}) {
  const model = buildRowsModel(project, res, opts);
  const colors = [...new Set([...model.vessels.flatMap(v => v.spans.map(s => s.colorRgb)), ...model.annotations.flatMap(a => (a.markers || []).map(m => m.colorRgb).filter(Boolean))])];
  if (opts.template) { try { return rewriteTemplate(opts.template, model, colors, opts); } catch (e) { if (opts.strictTemplate) throw e; (opts.warnings || []).push?.('template rewrite failed, wrote fresh workbook: ' + e.message); } }
  return freshPackage([{ name: opts.sheetName || 'REV', xml: freshSheet(model, colors, opts) }], colors);
}
function freshSheet(model, colors, opts) {
  const xf = { title: 1, date: 2, day: 3, plain: 3, counter: 4, label: 5 };
  const xfOfColor = c => 6 + colors.indexOf(c);
  const hdr = headerRows(model, { ...opts, sheetName: opts.sheetName || 'REV' }, xf);
  const body = bodyRows(model, 8, { colOf: hdr.colOf, xfOfColor, xf });
  const merges = [...hdr.merges, ...body.merges];
  const lastCol = idxToCol(hdr.C0 + hdr.nCols - 1);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ${XLNS}><dimension ref="A1:${lastCol}${body.lastRow}"/><sheetViews><sheetView workbookViewId="0" zoomScale="70"><pane xSplit="2" ySplit="7" topLeftCell="C8" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="14"/><cols><col min="1" max="1" width="4" customWidth="1"/><col min="2" max="2" width="38" customWidth="1"/><col min="3" max="${hdr.C0 + hdr.nCols - 1}" width="3.2" customWidth="1"/></cols><sheetData>${hdr.rows.join('')}${body.rowsXml.join('')}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}</worksheet>`;
}
// sheets: [{ name, xml }] in tab order; the styles part is the last relationship
function freshPackage(sheets, colors) {
  const n = sheets.length, CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${XLNS}><sheets>${sheets.map((sh, i) => `<sheet name="${xml(sh.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': stylesXml(colors),
  };
  sheets.forEach((sh, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sh.xml; });
  const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6, mtime: ZIP_MTIME });
  return zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength);
}
// Rewrite only the schedule sheet inside the original package (keeps NTP, calendars, macros…).
// Row attributes (ht/customHeight/hidden/outlineLevel/row style) and <cols> come from the template;
// when the template is the workbook the project was read from (same style signature) the original
// cell style ids are reused, which keeps fonts, borders and theme-colour fills byte-for-byte.
function rewriteTemplate(template, model, colors, opts) {
  const t = openTemplate(template, opts);
  t.pkg[t.sheet.path] = strToU8(templateSheet(t, model, colors, opts));
  const report = followBars(t, opts.meta?.asPlanned || {});
  if (opts.report) Object.assign(opts.report, report);
  return closeTemplate(t.pkg);
}
// XLG-3 / XLG-4: every defined name on a moved bar follows it (xlsxNames.js), Excel recalculates on open, and the sheets that read the
// bars through GetFirstColumnOfMerge / GetLastColumnOfMerge get Solvarium's values as their cached values (xlsxNtp.js)
function followBars(t, asPlanned) {
  const { pkg, sheet, colOf } = t;
  let wb = strFromU8(pkg['xl/workbook.xml']);
  const r = engineApi.xlg('remapNames', { names: parseDefinedNames(wb), sheet: sheet.name, oldSpans: oldSpansOf(asPlanned, colOf), newSpans: t.placed || [] }, remapNames);
  wb = patchWorkbookXml(wb, r.names.map(n => n.ref));
  pkg['xl/workbook.xml'] = strToU8(wb);
  const report = { names: { moved: r.moved, kept: r.kept, orphans: r.orphans }, ntp: [] };
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const gantt = ganttOf(sheet.name, strFromU8(pkg[sheet.path]), t.bodyStart, sst);
  for (const s of ntpSheets(t)) {
    const res = engineApi.xlg('evalNtp', { sheet: s.name, cells: ntpSheetCells(s.sx, sst), names: r.names, gantt }, evalNtp);
    pkg[s.path] = strToU8(writeCachedValues(s.sx, res.cells));
    report.ntp.push({ sheet: s.name, ...ntpReport(res) });
  }
  return report;
}
const oldSpansOf = (asPlanned, colOf) => Object.entries(asPlanned).filter(([, p]) => p.row != null && p.start)
  .map(([key, p]) => ({ key, row: p.row, col: colOf(p.start), colEnd: colOf(p.end || p.start) })).filter(s => s.col != null && s.colEnd != null);
// what the milestone formulas read of a Gantt sheet: the header rows (dates) and every merge (the bars)
const ganttOf = (name, gx, bodyStart, sst) => ({
  sheet: name,
  cells: ntpSheetCells(gx.replace(/<row\b[^>]*?\br="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g, (row, n) => (+n < bodyStart ? row : '')), sst).map(c => ({ ref: c.ref, v: c.v })),
  merges: [...gx.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g)].map(m => ({ r1: +m[2], c1: colToIdx(m[1]), r2: +m[4], c2: colToIdx(m[3]) })),
});
// the sheets that read the bars through GetFirstColumnOfMerge / GetLastColumnOfMerge
const ntpSheets = (t) => listSheets(t.pkg).filter(s => s.path !== t.sheet.path && t.pkg[s.path]).map(s => ({ ...s, sx: strFromU8(t.pkg[s.path]) })).filter(s => /ColumnOfMerge\(/i.test(s.sx));
const ntpReport = (res) => ({ recomputed: res.recomputed, kept: res.kept, changed: res.cells.filter(c => c.changed).map(c => ({ ref: c.ref, value: c.value, cached: c.cached })), computed: res.cells.filter(c => c.how === 'computed').map(c => c.ref) });
// XLG-7: each scenario Gantt sheet of the book gets its own copy of every milestone sheet. The names the copy reads are local to it
// (localSheetId: Excel resolves a sheet's own names first) and refer to the scenario sheet; its cached values are computed on that scenario.
// Returns [{ name, sx, names: [{ name, ref }], report }]; the caller adds the sheets and the names.
function scenarioNtp(t, scen, gx, opts, nameOf, sst) {
  const { sheet } = t, q = (n) => `'${n.replace(/'/g, "''")}'`, esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const onGantt = `(^|[^\\w.'])(?:${esc(sheet.name)}|${esc(q(sheet.name))})!`;
  const r = engineApi.xlg('remapNames', { names: parseDefinedNames(strFromU8(t.pkg['xl/workbook.xml'])), sheet: sheet.name, oldSpans: oldSpansOf(opts.meta?.asPlanned || {}, t.colOf), newSpans: t.placed || [] }, remapNames);
  const local = r.names.filter(n => n.localSheetId == null && new RegExp(onGantt).test(n.ref)).map(n => ({ name: n.name, ref: n.ref.replace(new RegExp(onGantt, 'g'), (_, pre) => pre + q(scen) + '!') }));
  // evaluated as the original sheet with this scenario's bars: the header rows above the bars are the template's, the same on every copy
  const gantt = ganttOf(sheet.name, gx, t.bodyStart, sst);
  return ntpSheets(t).map(s => {
    const res = engineApi.xlg('evalNtp', { sheet: s.name, cells: ntpSheetCells(s.sx, sst), names: r.names, gantt }, evalNtp);
    const name = nameOf(s.name + ' ' + scen);
    return { name, sx: sheetOnly(writeCachedValues(s.sx, res.cells)), names: local, report: { sheet: name, from: s.name, ...ntpReport(res) } };
  });
}
function openTemplate(template, opts) {
  const pkg = safeUnzip(toU8(template));
  const sheets = listSheets(pkg); const sheet = pickSheet(sheets, opts.sheetName || opts.meta?.sheetName);
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const sx = strFromU8(pkg[sheet.path]);
  const { rows, rowAttrs } = parseSheet(sx, sst);
  const hdr = findDateHeader(rows, isDate1904(pkg)); if (!hdr) throw new Error('template has no date header');
  const colOf = iso => { const k = isoToSerial(iso) - hdr.startSerial; return k >= 0 && k <= hdr.endCol - hdr.startCol ? hdr.startCol + k : null; };
  // the styles as the source workbook has them: a sheet written later still reuses the original style ids
  const tplStyles = parseStyles(strFromU8(pkg['xl/styles.xml']), parseTheme(pkg['xl/theme/theme1.xml'] && strFromU8(pkg['xl/theme/theme1.xml'])));
  return { pkg, sheet, sx, rowAttrs, hdr, colOf, tplStyles };
}
function templateSheet(t, model, colors, opts) {
  const { pkg, sx, rowAttrs, hdr, colOf, tplStyles } = t;
  if (colOf(model.dateStart) == null || colOf(model.dateEnd) == null) throw new Error('template date header does not cover the schedule range');
  // styles: reuse original xf ids when valid, else append theme-aware fills + xfs
  let st = strFromU8(pkg['xl/styles.xml']);
  const sameBook = !!opts.meta?.styleSignature && opts.meta.styleSignature === tplStyles.signature;
  const keepXf = (id, rgb) => {
    if (!sameBook || id == null || id >= tplStyles.xfFill.length) return null;
    if (rgb == null) return id;
    const f = tplStyles.fills[tplStyles.xfFill[id]];
    return f && f.pattern === 'solid' && f.rgb === rgb ? id : null;
  };
  const themeOf = {}; // rgb → theme ref (first seen) so re-created fills stay theme-bound
  for (const v of model.vessels) for (const s of v.spans) if (s.colorTheme && !themeOf[s.colorRgb]) themeOf[s.colorRgb] = s.colorTheme;
  for (const a of model.annotations) for (const m of a.markers || []) if (m.colorTheme && m.colorRgb && !themeOf[m.colorRgb]) themeOf[m.colorRgb] = m.colorTheme;
  const fillXml = c => themeOf[c] ? `<fill><patternFill patternType="solid"><fgColor theme="${themeOf[c].theme}"${themeOf[c].tint ? ` tint="${themeOf[c].tint}"` : ''}/><bgColor indexed="64"/></patternFill></fill>`
    : `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`;
  const nFills = +st.match(/<fills count="(\d+)"/)[1], nXfs = +st.match(/<cellXfs count="(\d+)"/)[1];
  st = st.replace(/<fills count="\d+">/, `<fills count="${nFills + colors.length}">`).replace('</fills>', colors.map(fillXml).join('') + '</fills>');
  const extraXfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>', '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
    ...colors.map((c, i) => `<xf numFmtId="0" fontId="0" fillId="${nFills + i}" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`)];
  st = st.replace(/<cellXfs count="\d+">/, `<cellXfs count="${nXfs + extraXfs.length}">`).replace('</cellXfs>', extraXfs.join('') + '</cellXfs>');
  pkg['xl/styles.xml'] = strToU8(st);
  const xf = { label: nXfs, counter: nXfs + 1, plain: nXfs + 1 }; const xfOfColor = c => nXfs + 2 + colors.indexOf(c);
  const bodyStart = opts.bodyStartRow || opts.meta?.bodyStartRow || hdr.row + 6;
  const cleanAttrs = a => a == null ? null : a.replace(/\s*\bspans="[^"]*"/, '').replace(/\s*\br="\d+"/, '');
  const body = bodyRows(model, bodyStart, { colOf, xfOfColor, xf, keepXf, rowAttrs: r => cleanAttrs(rowAttrs.get(r)) });
  t.placed = body.placed; t.bodyStart = bodyStart;
  // keep rows < bodyStart verbatim, then our rows; template rows we do not write survive as empty
  // rows carrying their original attributes (heights, hidden/outline state)
  const kept = [...sx.matchAll(/<row\b([^>]*?)(?:\/>|>[\s\S]*?<\/row>)/g)].filter(m => +(m[1].match(/\br="(\d+)"/) || [0, 0])[1] < bodyStart).map(m => m[0]);
  const allRows = new Map(body.rowsXml.map(x => [+x.match(/<row r="(\d+)"/)[1], x]));
  if (model.hasLayout) for (const [r, a] of rowAttrs) if (r >= bodyStart && !allRows.has(r)) allRows.set(r, `<row r="${r}"${cleanAttrs(a)}/>`);
  const bodyXml = [...allRows.keys()].sort((a, b) => a - b).map(k => allRows.get(k));
  const keptMerges = [...sx.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g)].filter(m => +m[2] < bodyStart).map(m => m[0]);
  const merges = [...keptMerges, ...body.merges.map(m => `<mergeCell ref="${m}"/>`)];
  return sx.replace(/<sheetData>[\s\S]*?<\/sheetData>/, () => `<sheetData>${kept.join('')}${bodyXml.join('')}</sheetData>`)
    .replace(/<mergeCells count="\d+">[\s\S]*?<\/mergeCells>/, () => merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : '')
    .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:${idxToCol(hdr.endCol)}${Math.max(body.lastRow, bodyStart)}"/>`)
    .replace(/<conditionalFormatting[\s\S]*?<\/conditionalFormatting>/g, '').replace(/<dataValidations[\s\S]*?<\/dataValidations>/g, '');
}
function closeTemplate(pkg) {
  // stale calc chain would make Excel "repair" the file
  if (pkg['xl/calcChain.xml']) {
    delete pkg['xl/calcChain.xml'];
    pkg['[Content_Types].xml'] = strToU8(strFromU8(pkg['[Content_Types].xml']).replace(/<Override PartName="\/xl\/calcChain.xml"[^>]*\/>/, ''));
    pkg['xl/_rels/workbook.xml.rels'] = strToU8(strFromU8(pkg['xl/_rels/workbook.xml.rels']).replace(/<Relationship [^>]*calcChain.xml"[^>]*\/>/, ''));
  }
  const zipped = zipSync(pkg, { level: 6, mtime: ZIP_MTIME });
  return zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength);
}

// ───────────────────────── scenario book ─────────────────────────
// Several schedules in one workbook, the planner's scenario book: one Gantt sheet per entry plus plain table sheets (summary, change list).
// list: [{ name, project, res }]; opts as projectToGanttWorkbook, plus tables: [{ name, rows: [[cell…]…] }] (row 1 = header).
// With opts.template (the workbook the project was read from) each entry is a copy of the schedule sheet added to that workbook, in its
// own styles and row layout; the source sheet stays as it was. A copy carries no drawing, control, hyperlink or printer part.
// Without a template (or when a scenario runs past the template's date header) the book is fresh and every sheet shares one date axis.
// Returns { buf, template, sheets: [sheet names in the order of tables then list] }.
// A table cell: number, text, { d: ISO date }, { f: formula, v: value }, { b: bold text }. x = style ids { head, bold, date }; a table may carry widths and merges.
const plainCell = (v, c, r, x) => v == null || v === '' ? '' : typeof v === 'number' && isFinite(v) ? cNum(c, r, v, 0) : typeof v !== 'object' ? cStr(c, r, v, r > 1 ? 0 : x.head)
  : v.d ? cNum(c, r, isoToSerial(v.d), x.date) : v.f ? `<c r="${idxToCol(c)}${r}" s="0"><f>${xml(v.f)}</f><v>${+v.v || 0}</v></c>` : cStr(c, r, v.b, x.bold);
const plainSheet = (tb, x) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ${XLNS}>${tb.widths ? `<cols>${tb.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''}<sheetData>${tb.rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => plainCell(v, c + 1, i + 1, x)).join('')}</row>`).join('')}</sheetData>${tb.merges && tb.merges.length ? `<mergeCells count="${tb.merges.length}">${tb.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}</worksheet>`;
const modelColors = m => [...new Set([...m.vessels.flatMap(v => v.spans.map(s => s.colorRgb)), ...m.annotations.flatMap(a => (a.markers || []).map(k => k.colorRgb).filter(Boolean))])];
const sheetOnly = sx => sx.replace(/<(drawing|legacyDrawing|legacyDrawingHF|picture|tableParts)\b[^>]*\/>/g, '')
  .replace(/<(oleObjects|controls|tableParts|hyperlinks|customProperties|extLst|mc:AlternateContent)\b[\s\S]*?<\/\1>/g, '')
  .replace(/\s(r:id|codeName|tabSelected)="[^"]*"/g, '');
export function scenariosToGanttWorkbook(list, opts = {}) {
  const tables = opts.tables || [], taken = new Set();
  const nameOf = raw => {
    const base = String(raw || '').replace(/[[\]:*?/\\']/g, ' ').trim().slice(0, 31) || 'Scenario';
    let n = base, i = 2; while (taken.has(n.toLowerCase())) { const suf = ' ' + i++; n = base.slice(0, 31 - suf.length) + suf; }
    taken.add(n.toLowerCase()); return n;
  };
  const models = list.map(e => buildRowsModel(e.project, e.res, opts));
  if (opts.template) {
    try {
      const t = openTemplate(opts.template, opts), pkg = t.pkg, sheets = [];
      for (const s of listSheets(pkg)) taken.add(s.name.toLowerCase());
      let wb = strFromU8(pkg['xl/workbook.xml']), rels = strFromU8(pkg['xl/_rels/workbook.xml.rels']), ct = strFromU8(pkg['[Content_Types].xml']);
      let sid = Math.max(0, ...[...wb.matchAll(/\bsheetId="(\d+)"/g)].map(m => +m[1])), k = 0;
      const add = (name, sx) => {
        do k++; while (pkg[`xl/worksheets/scenario${k}.xml`]);
        pkg[`xl/worksheets/scenario${k}.xml`] = strToU8(sx);
        ct = ct.replace('</Types>', `<Override PartName="/xl/worksheets/scenario${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
        rels = rels.replace('</Relationships>', `<Relationship Id="rIdScenario${k}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/scenario${k}.xml"/></Relationships>`);
        wb = wb.replace('</sheets>', `<sheet name="${xml(name)}" sheetId="${++sid}" r:id="rIdScenario${k}"/></sheets>`);
        sheets.push(name);
      };
      // the table sheets get a bold font and a date style of their own, appended to the styles of the workbook
      let st = strFromU8(pkg['xl/styles.xml']); const nF = +st.match(/<fonts count="(\d+)"/)[1], nX = +st.match(/<cellXfs count="(\d+)"/)[1];
      st = st.replace(/<fonts count="\d+"/, `<fonts count="${nF + 1}"`).replace('</fonts>', '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>')
        .replace(/<cellXfs count="\d+">/, `<cellXfs count="${nX + 2}">`).replace('</cellXfs>', `<xf numFmtId="0" fontId="${nF}" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="15" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>`);
      pkg['xl/styles.xml'] = strToU8(st);
      const made = tables.map(tb => [nameOf(tb.name), plainSheet(tb, { head: nX, bold: nX, date: nX + 1 })]), scen = [];
      const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
      models.forEach((m, i) => {
        const name = nameOf(list[i].name), gx = templateSheet(t, m, modelColors(m), opts), copies = scenarioNtp(t, name, gx, opts, nameOf, sst);
        made.push([name, sheetOnly(gx)], ...copies.map(c => [c.name, c.sx, c.names]));
        scen.push({ sheet: name, from: t.sheet.name, ntp: copies.map(c => c.report) });
      });
      const dn = [];
      for (const [name, sx, names] of made) {
        const at = (wb.match(/<sheet\b/g) || []).length;
        add(name, sx);
        for (const n of names || []) dn.push(`<definedName name="${xml(n.name)}" localSheetId="${at}">${xml(n.ref)}</definedName>`);
      }
      if (dn.length) wb = patchWorkbookXml(wb.includes('</definedNames>') ? wb.replace('</definedNames>', dn.join('') + '</definedNames>') : wb.replace('</sheets>', '</sheets><definedNames>' + dn.join('') + '</definedNames>'), []);
      if (opts.report) opts.report.scenarios = scen;
      pkg['xl/workbook.xml'] = strToU8(wb); pkg['xl/_rels/workbook.xml.rels'] = strToU8(rels); pkg['[Content_Types].xml'] = strToU8(ct);
      return { buf: closeTemplate(pkg), template: true, sheets };
    } catch (e) { if (opts.strictTemplate) throw e; (opts.warnings || []).push?.('template rewrite failed, wrote fresh workbook: ' + e.message); taken.clear(); }
  }
  const dateStart = models.reduce((m, x) => x.dateStart < m ? x.dateStart : m, models[0].dateStart), dateEnd = models.reduce((m, x) => x.dateEnd > m ? x.dateEnd : m, models[0].dateEnd);
  const colors = [...new Set(models.flatMap(modelColors))];
  const sheets = tables.map(tb => ({ name: nameOf(tb.name), xml: plainSheet(tb, { head: 1, bold: 1, date: 6 + colors.length }) }));
  models.forEach((m, i) => { const name = nameOf(list[i].name); sheets.push({ name, xml: freshSheet({ ...m, dateStart, dateEnd }, colors, { ...opts, sheetName: name, title: (opts.title ? opts.title + ' · ' : '') + list[i].name }) }); });
  return { buf: freshPackage(sheets, colors), template: false, sheets: sheets.map(s => s.name) };
}

// ───────────────────────── roundTrip ─────────────────────────
// Diffs vessel rows (spans/labels/dates/colours), counters (original planner total when present,
// else active days) and annotation rows (milestone/supplier/other markers in document order).
export function roundTrip(buf, opts = {}) {
  const g1 = readGanttWorkbook(buf, opts);
  const { project, meta } = ganttToProject(g1, opts);
  const cpm = solveCPM(project);
  if (!cpm.ok) throw new Error('CPM failed: ' + cpm.error);
  const out = projectToGanttWorkbook(project, cpm, { ...opts, meta, day0: meta.day0, title: g1.meta.title, sheetName: opts.sheetName || g1.sheetName });
  const g2 = readGanttWorkbook(out, { sheet: opts.sheetName || g1.sheetName });
  const v1 = g1.rows.filter(r => r.kind === 'vessel' && r.spans.length), v2 = g2.rows.filter(r => r.kind === 'vessel' && r.spans.length);
  const mismatches = []; const diff = { rows: 0, spans: 0, dates: 0, labels: 0, colors: 0, counters: 0, markers: 0 };
  if (v1.length !== v2.length) { diff.rows++; mismatches.push(`vessel rows ${v1.length} → ${v2.length}`); }
  // pair rows in sheet order: labels can repeat ('Post Lay Survey' twice), so a label lookup would cross-match
  for (const [i, a] of v1.entries()) {
    const b = v2[i]; if (!b || b.label !== a.label) { diff.rows++; mismatches.push(`row ${i + 1} after export: ${a.label} → ${b ? b.label : 'missing'}`); continue; }
    const sa = [...a.spans].sort((x, y) => x.col - y.col), sb = [...b.spans].sort((x, y) => x.col - y.col);
    if (sa.length !== sb.length) { diff.spans++; mismatches.push(`${a.label}: spans ${sa.length} → ${sb.length}`); }
    for (let i = 0; i < Math.min(sa.length, sb.length); i++) {
      const x = sa[i], y = sb[i];
      if ((x.label || '(unlabeled)') !== y.label) { diff.labels++; mismatches.push(`${a.label}#${i + 1}: label "${x.label}" → "${y.label}"`); }
      if (x.start !== y.start || x.end !== y.end) { diff.dates++; mismatches.push(`${a.label}#${i + 1}: ${x.start}→${x.end} vs ${y.start}→${y.end}`); }
      if (x.colorRgb && x.colorRgb !== y.colorRgb) { diff.colors++; mismatches.push(`${a.label}#${i + 1}: color ${x.colorRgb} → ${y.colorRgb}`); }
    }
    const active = new Set(); for (const s of sa) for (let d = 0; d < s.days; d++) active.add(isoToSerial(s.start) + d);
    const expected = a.counter ? a.counter.total : active.size;
    if (b.totalDays != null && b.totalDays !== expected || (a.counter && b.totalDays == null)) { diff.counters++; mismatches.push(`${a.label}: counter ${b.totalDays} ≠ ${a.counter ? 'original ' : 'active days '}${expected}`); }
    if (a.counter && b.counter && (b.counter.counted !== a.counter.counted || b.counter.runs.length !== a.counter.runs.length)) { diff.counters++; mismatches.push(`${a.label}: counter cells ${a.counter.counted}/${a.counter.runs.length} runs → ${b.counter.counted}/${b.counter.runs.length}`); }
  }
  const ann = g => g.rows.filter(r => r.kind !== 'vessel' && r.kind !== 'counter');
  const a1 = ann(g1), a2 = ann(g2);
  if (a1.length !== a2.length) { diff.markers++; mismatches.push(`annotation rows ${a1.length} → ${a2.length}`); }
  for (let i = 0; i < Math.min(a1.length, a2.length); i++) {
    const x = a1[i], y = a2[i]; const tag = `row ${x.row} (${x.kind}${x.label ? ' ' + x.label.slice(0, 20) : ''})`;
    if (x.kind !== y.kind || x.label !== y.label) { diff.markers++; mismatches.push(`${tag}: became ${y.kind} "${y.label.slice(0, 20)}" at row ${y.row}`); continue; }
    const mx = x.markers, my = y.markers;
    if (mx.length !== my.length) { diff.markers++; mismatches.push(`${tag}: markers ${mx.length} → ${my.length}`); continue; }
    for (let k = 0; k < mx.length; k++) {
      const p = mx[k], q = my[k];
      if (p.date !== q.date || (p.end || p.date) !== (q.end || q.date) || (p.text ?? '') !== (q.text ?? '') || (p.colorRgb && p.colorRgb !== q.colorRgb)) { diff.markers++; mismatches.push(`${tag}#${k + 1}: ${p.date}→${p.end || p.date} "${(p.text || '').slice(0, 12)}" ${p.colorRgb || ''} vs ${q.date}→${q.end || q.date} "${(q.text || '').slice(0, 12)}" ${q.colorRgb || ''}`); }
    }
  }
  return { ok: mismatches.length === 0, diff, mismatches, gantt: g1, reread: g2, project, meta, cpm, workbook: out };
}

// ───────────────────────── uncertainty template (F25) ─────────────────────────
// One "Uncertainty" sheet: Activity ID · Name · Planned duration · O · ML · P · Distribution · Basis.
// Live activities only (not complete, not LOE, duration > 0); stored ranges are pre-filled.
const UNC_HEAD = ['Activity ID', 'Name', 'Planned duration', 'O', 'ML', 'P', 'Distribution', 'Basis'];
const liveAct = a => a.status !== 'Complete' && a.kind !== 'LOE' && ((a.status === 'Active' ? a.remain ?? a.dur : a.dur) || 0) > 0;
export function uncertaintyToWorkbook(project, inputs = {}) {
  const rows = [UNC_HEAD, ...project.activities.filter(liveAct).map(a => {
    const r = inputs[a.id] || {};
    return [a.id, a.name || '', a.status === 'Active' ? a.remain ?? a.dur : a.dur, r.o ?? '', r.ml ?? '', r.p ?? '', r.dist || '', r.basis || ''];
  })];
  return writeXlsx([{ name: 'Uncertainty', rows }]);
}

// Read a filled template back. Nothing is written: the caller shows the review and applies `rows`.
// → { ok, reason?, rows: [{ row, id, name, o, ml, p, dist, basis }], skipped: [{ row, id, reason, detail }] }
// skip reasons: 'unknown' (id not in the project), 'complete' (complete / LOE / zero duration), 'numbers'
// (O, ML or P not a number), 'range' (O ≤ ML ≤ P broken; detail names the activity), 'duplicate' (id seen above).
// A row with O, ML and P all blank is left out silently (the activity stays deterministic).
export function readUncertaintyWorkbook(input, project) {
  let pkg;
  try { pkg = safeUnzip(toU8(input)); } catch { return { ok: false, reason: 'not-xlsx', rows: [], skipped: [] }; }
  if (!pkg['xl/workbook.xml']) return { ok: false, reason: 'not-xlsx', rows: [], skipped: [] };
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const byId = new Map(project.activities.map(a => [String(a.id), a]));
  for (const sheet of listSheets(pkg).filter(s => pkg[s.path])) {
    const { rows } = parseSheet(strFromU8(pkg[sheet.path]), sst);
    let hdr = 0, c = null;
    for (let r = 1; r <= 20 && !c; r++) {
      const cells = rows.get(r); if (!cells) continue;
      const at = re => { for (const [k, cell] of cells) if (typeof cell.v === 'string' && re.test(cell.v.trim())) return k; return 0; };
      const m = { id: at(/^activity[ _]?id$/i), name: at(/^name$/i), o: at(/^(o|optimistic)$/i), ml: at(/^(ml|most likely)$/i), p: at(/^(p|pessimistic)$/i), dist: at(/^dist(ribution)?$/i), basis: at(/^basis$/i) };
      if (m.id && m.o && m.ml && m.p) { hdr = r; c = m; }
    }
    if (!c) continue;
    const out = [], skipped = [], seen = new Set();
    for (const r of [...rows.keys()].filter(r => r > hdr).sort((a, b) => a - b)) {
      const cells = rows.get(r), get = k => (c[k] ? cells.get(c[k])?.v ?? null : null);
      const id = get('id') == null ? '' : String(get('id')).trim();
      if (!id) continue;
      const raw = { o: get('o'), ml: get('ml'), p: get('p') };
      if (raw.o == null && raw.ml == null && raw.p == null) continue;
      const a = byId.get(id);
      const skip = (reason, detail = '') => skipped.push({ row: r, id, reason, detail });
      if (!a) { skip('unknown'); continue; }
      if (seen.has(id)) { skip('duplicate'); continue; }
      seen.add(id);
      if (!liveAct(a)) { skip('complete'); continue; }
      const num = v => (v == null ? null : Number(v));
      if (['o', 'ml', 'p'].some(k => raw[k] != null && !Number.isFinite(num(raw[k])))) { skip('numbers', `${id}: O, ML and P must be numbers`); continue; }
      const ml = num(raw.ml) ?? (a.status === 'Active' ? a.remain ?? a.dur : a.dur);
      const rec = { o: num(raw.o) ?? ml, ml, p: num(raw.p) ?? ml };
      const bad = rec.o < 0 ? `${id}: O is negative` : rec.o > rec.ml ? `${id}: O (${rec.o}) is greater than ML (${rec.ml})` : rec.ml > rec.p ? `${id}: ML (${rec.ml}) is greater than P (${rec.p})` : '';
      if (bad) { skip('range', bad); continue; }
      out.push({ row: r, id, name: a.name || '', ...rec, dist: DISTS[String(get('dist') || '').trim().toLowerCase()] ? String(get('dist')).trim().toLowerCase() : 'tri', basis: String(get('basis') || 'template').trim() || 'template' });
    }
    return { ok: true, sheet: sheet.name, rows: out, skipped };
  }
  return { ok: false, reason: 'no-header', rows: [], skipped: [] };
}
