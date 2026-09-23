// Excel "daily-grid vessel Gantt" import/export (ClientA offshore schedule .xlsm family).
//
// Reads OOXML directly with fflate (no SheetJS): the community SheetJS build does not
// expose cell fills, and the workbook encodes activities as merged horizontal spans whose
// top-left cell carries the label and a solid fill. Writing is hand-built OOXML (fresh
// workbook, or the schedule sheet rewritten inside the original package when `template`
// is given). See README-xlsx.md for the layout contract and measured numbers.
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { makeCalendar, solveCPM } from '../engine/engine.js';

// ───────────────────────── small helpers ─────────────────────────
const XML_ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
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
export function slug(s, max = 24) {
  return String(s).toUpperCase().replace(/\(.*?\)/g, ' ').replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, max).replace(/-$/, '') || 'ROW';
}
function toU8(input) {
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
  return { fills, xfFill };
}

// ───────────────────────── package + sheet parsing ─────────────────────────
function parseSharedStrings(xmlText) {
  if (!xmlText) return [];
  return [...xmlText.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
}
function listSheets(pkg) {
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
function parseSheet(xmlText, sst) {
  const rows = new Map(); // row → Map(col → cell)
  for (const rm of xmlText.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = +(rm[1].match(/\br="(\d+)"/) || [0, 0])[1];
    if (!r) continue;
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
  const merges = [...xmlText.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)].map(m => ({ r1: +m[2], c1: colToIdx(m[1]), r2: +m[4], c2: colToIdx(m[3]) }));
  return { rows, merges };
}

// ───────────────────────── readGanttWorkbook ─────────────────────────
export function pickSheet(sheets, want) {
  if (want) { const s = sheets.find(x => x.name === want) || sheets.find(x => x.name.toLowerCase().includes(String(want).toLowerCase())); if (s) return s; }
  return sheets.find(x => /^rev/i.test(x.name) && !x.hidden) || sheets.find(x => /^rev/i.test(x.name)) || sheets.find(x => !x.hidden) || sheets[0];
}
function findDateHeader(rows) {
  for (let r = 1; r <= 12; r++) {
    const cells = rows.get(r); if (!cells) continue;
    const cols = [...cells.keys()].sort((a, b) => a - b);
    let best = null, runStart = null, prev = null;
    for (const c of cols) {
      const v = cells.get(c).v;
      const ok = typeof v === 'number' && v > 20000 && v < 80000 && (prev == null || (c === prev.c + 1 && Math.floor(v) === Math.floor(prev.v) + 1));
      if (ok) { if (runStart == null) runStart = c; prev = { c, v }; }
      else { if (runStart != null && prev.c - runStart + 1 >= 30 && (!best || prev.c - runStart > best.end - best.start)) best = { start: runStart, end: prev.c }; runStart = null; prev = null; if (typeof v === 'number' && v > 20000 && v < 80000) { runStart = c; prev = { c, v }; } }
    }
    if (runStart != null && prev.c - runStart + 1 >= 30 && (!best || prev.c - runStart > best.end - best.start)) best = { start: runStart, end: prev.c };
    if (best) return { row: r, startCol: best.start, endCol: best.end, startSerial: Math.floor(cells.get(best.start).v) };
  }
  return null;
}
const MILESTONE_RE = /completion date|\bHO date|RFLO at|handover date|sail ?away|ready for/i;
const SUPPLIER_RE = /\bCUEL\b|\bRFLO\b|\bROS\b|supplier|vendor/i;

export function readGanttWorkbook(input, opts = {}) {
  const pkg = unzipSync(toU8(input));
  const sheets = listSheets(pkg);
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const theme = parseTheme(pkg['xl/theme/theme1.xml'] && strFromU8(pkg['xl/theme/theme1.xml']));
  const styles = parseStyles(strFromU8(pkg['xl/styles.xml']), theme);
  const sheet = pickSheet(sheets, opts.sheet);
  if (!sheet || !pkg[sheet.path]) throw new Error('Schedule sheet not found');
  const { rows, merges } = parseSheet(strFromU8(pkg[sheet.path]), sst);
  const hdr = findDateHeader(rows);
  if (!hdr) throw new Error(`No daily date header found on sheet "${sheet.name}"`);
  const dateOfCol = c => serialToIso(hdr.startSerial + (c - hdr.startCol));
  const colOfDate = {}; for (let c = hdr.startCol; c <= hdr.endCol; c++) colOfDate[dateOfCol(c)] = c;
  const fillOf = cell => { const f = styles.fills[styles.xfFill[cell.s] ?? 0]; return f && f.pattern === 'solid' ? f : null; };
  const fillKey = cell => { const f = fillOf(cell); return f ? (f.rgb || 'theme' + JSON.stringify(f.theme)) : ''; };
  const isBg = f => !f || !f.rgb || f.rgb === 'FFFFFF' || (f.theme && f.theme.theme === 0 && !f.theme.tint);
  const mergeStart = new Map(), inMerge = new Set();
  for (const m of merges) { if (m.r1 !== m.r2) continue; mergeStart.set(m.r1 + ':' + m.c1, m); for (let c = m.c1; c <= m.c2; c++) inMerge.add(m.r1 + ':' + c); }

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
      if (typeof cell.v === 'number' && !m) { numericGrid++; markers.push({ date: dateOfCol(c), col: c, text: t, value: cell.v }); continue; }
      const fill = fillOf(cell);
      if (!m && (t == null)) continue;
      if (!m && !isBg(fill) === false && t != null) { /* text on plain background: still a span/marker */ }
      let end = c;
      if (m) end = Math.min(m.c2, hdr.endCol);
      else if (!isBg(fill)) { const k = fillKey(cell); while (end + 1 <= hdr.endCol) { const n = cells.get(end + 1); if (!n || n.v != null || inMerge.has(r + ':' + (end + 1)) || fillKey(n) !== k) break; end++; } }
      if (m && t == null && isBg(fill)) continue; // empty unfilled merge = layout only
      for (let k = c; k <= end; k++) consumed.add(k);
      if (t != null) textGrid++;
      spans.push({ label: t ?? '', start: dateOfCol(c), end: dateOfCol(end), days: end - c + 1, col: c, colEnd: end,
        colorRgb: fill ? fill.rgb : null, colorTheme: fill && fill.theme ? fill.theme : undefined, merged: !!m });
    }
    let kind = 'other';
    if (label == null && totalB != null && numericGrid > 0) kind = 'counter';
    else if (label && MILESTONE_RE.test(label)) kind = 'milestone';
    else if (label && SUPPLIER_RE.test(label)) kind = 'supplier';
    else if (label && spans.length) kind = 'vessel';
    if (!label && !spans.length && !markers.length && totalB == null) continue;
    const row = { kind, row: r, label: label ?? (totalB != null ? String(totalB) : ''), spans: [], markers: [] };
    if (kind === 'vessel') { row.spans = spans; row.markers = markers; }
    else if (kind === 'counter') { row.totalDays = totalB; row.counted = numericGrid; row.maxCount = Math.max(0, ...markers.map(x => x.value)); row.markers = []; row.spans = []; }
    else { row.markers = [...spans.map(s => ({ date: s.start, col: s.col, text: s.label, end: s.end })), ...markers].sort((a, b) => a.col - b.col); row.spans = spans; }
    if (aCell && typeof aCell.v === 'string') row.colA = aCell.v.trim();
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
    if (best) { best.totalDays = out[i].totalDays; best.counterRow = out[i].row; best.counted = out[i].counted; }
  }
  meta_bodyStart = bodyStart;
  const titleCell = rows.get(1)?.get(2); const revCell = rows.get(hdr.row + 4)?.get(1);
  const meta = {
    title: typeof titleCell?.v === 'string' ? titleCell.v.trim() : '',
    revision: typeof revCell?.v === 'string' ? revCell.v.trim() : sheet.name,
    sheets: sheets.map(s => s.name), mergedRanges: merges.length, headerRow: hdr.row, bodyStartRow: meta_bodyStart,
    platforms: readPlatforms(pkg, sheets, sst),
  };
  return { sheetName: sheet.name, dateHeader: { startDate: dateOfCol(hdr.startCol), endDate: dateOfCol(hdr.endCol), startCol: hdr.startCol, endCol: hdr.endCol, row: hdr.row, colOfDate }, rows: out, meta };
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
export function ganttToProject(gantt, opts = {}) {
  const vessels = gantt.rows.filter(r => r.kind === 'vessel' && r.spans.length);
  if (!vessels.length) throw new Error('No vessel rows with spans');
  const allSpans = vessels.flatMap(v => v.spans);
  const day0 = opts.day0 || allSpans.reduce((m, s) => s.start < m ? s.start : m, allSpans[0].start);
  const lastEnd = allSpans.reduce((m, s) => s.end > m ? s.end : m, allSpans[0].end);
  const horizon = daysBetween(day0, lastEnd) + 1 + (opts.horizonPad ?? 60);
  const d0 = new Date(day0 + 'T00:00:00Z'); const day0Weekday = (d0.getUTCDay() + 6) % 7; // Mon=0
  const resources = [], activities = [], asPlanned = {}, warnings = [];
  const usedIds = new Set();
  activities.push({ id: 'START', name: 'Project start (day 0)', dur: 0, preds: [], req: {}, cal: 'all7', crash: null, wbs: 'Milestones' });
  asPlanned.START = { start: day0, end: day0, offset: 0, color: null, vessel: null };
  vessels.forEach((v, vi) => {
    let rid = slug(v.label); while (usedIds.has(rid)) rid += '-' + (vi + 1); usedIds.add(rid);
    resources.push({ id: rid, name: v.label, cap: 1, rate: 0, color: PALETTE[vi % PALETTE.length], totalDays: v.totalDays ?? null });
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
      asPlanned[id] = { start: s.start, end: s.end, offset, color: s.colorRgb, colorTheme: s.colorTheme, vessel: rid, row: v.row };
      prev = { id, end: s.end };
    });
  });
  const project = {
    key: 'custom', name: opts.name || gantt.meta?.title || gantt.sheetName, unit: 'd', horizon, defaultCal: 'all7',
    calendars: { all7: makeCalendar('all7', 'Continuous', [true, true, true, true, true, true, true], day0Weekday, horizon) },
    resources, activities, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD',
  };
  const meta = { day0, day0Weekday, horizon, asPlanned, warnings, sheetName: gantt.sheetName, revision: gantt.meta?.revision, title: gantt.meta?.title, bodyStartRow: gantt.meta?.bodyStartRow,
    suggestedLinks: suggestLinks(vessels, activities, asPlanned, gantt.meta?.platforms || []) };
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

// ───────────────────────── projectToGanttWorkbook ─────────────────────────
function groupVessels(project) {
  const byRes = new Map(project.resources.map(r => [r.id, r]));
  const groups = new Map();
  for (const a of project.activities) {
    if (a.id === 'START' || a.dur === 0 && !Object.keys(a.req || {}).length) continue;
    const rid = Object.keys(a.req || {})[0];
    const key = a.wbs || byRes.get(rid)?.name || rid || 'Activities';
    if (!groups.has(key)) groups.set(key, { label: key, rid, acts: [] });
    groups.get(key).acts.push(a);
  }
  return [...groups.values()];
}
function buildRowsModel(project, res, opts) {
  const meta = opts.meta || {}; const asPlanned = meta.asPlanned || {};
  const day0 = opts.day0 || meta.day0; if (!day0) throw new Error('projectToGanttWorkbook: opts.day0 (ISO date of engine day 0) is required');
  const S = res?.S, F = res?.F;
  const byRes = new Map(project.resources.map(r => [r.id, r]));
  const vessels = groupVessels(project).map(g => {
    const spans = g.acts.map(a => {
      const start = S ? addDays(day0, S[a.id]) : asPlanned[a.id]?.start;
      const end = S ? addDays(day0, Math.max(S[a.id], F[a.id] - 1)) : asPlanned[a.id]?.end;
      const color = opts.colors?.[a.id] || asPlanned[a.id]?.color || (byRes.get(g.rid)?.color || '#4472C4').replace('#', '');
      return { id: a.id, label: a.name, start, end, days: daysBetween(start, end) + 1, colorRgb: color.toUpperCase() };
    }).sort((x, y) => x.start.localeCompare(y.start));
    const active = new Set(); for (const s of spans) for (let d = 0; d < s.days; d++) active.add(isoToSerial(s.start) + d);
    return { label: g.label, spans, activeSerials: [...active].sort((a, b) => a - b), totalDays: active.size };
  });
  const starts = vessels.flatMap(v => v.spans.map(s => s.start)), ends = vessels.flatMap(v => v.spans.map(s => s.end));
  const dateStart = opts.dateStart || starts.reduce((m, s) => s < m ? s : m, starts[0]);
  const dateEnd = opts.dateEnd || ends.reduce((m, s) => s > m ? s : m, ends[0]);
  return { vessels, dateStart, dateEnd, day0 };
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
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet ${XLNS}><fonts count="4"><font><sz val="10"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font><font><sz val="8"/><name val="Calibri"/></font><font><sz val="7"/><color rgb="FF808080"/><name val="Calibri"/></font></fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${base.length + spanXfs.length}">${base.join('')}${spanXfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}
const cStr = (col, row, text, s) => `<c r="${idxToCol(col)}${row}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
const cNum = (col, row, v, s) => `<c r="${idxToCol(col)}${row}" s="${s}"><v>${v}</v></c>`;
function bodyRows(model, firstRow, colOf, xfOfColor, xf) {
  const rowsXml = [], merges = []; let r = firstRow;
  for (const v of model.vessels) {
    rowsXml.push(`<row r="${r}"/>`); r++;
    const cells = [cStr(2, r, v.label, xf.label)];
    for (const s of v.spans) {
      const c1 = colOf(s.start), c2 = colOf(s.end); if (c1 == null || c2 == null) continue;
      cells.push(cStr(c1, r, s.label, xfOfColor(s.colorRgb)));
      for (let c = c1 + 1; c <= c2; c++) cells.push(`<c r="${idxToCol(c)}${r}" s="${xfOfColor(s.colorRgb)}"/>`);
      if (c2 > c1) merges.push(`${idxToCol(c1)}${r}:${idxToCol(c2)}${r}`);
    }
    rowsXml.push(`<row r="${r}" ht="30" customHeight="1">${cells.join('')}</row>`); r++;
    const cnt = [cNum(2, r, v.totalDays, xf.counter)];
    v.activeSerials.forEach((serial, i) => { const c = colOf(serialToIso(serial)); if (c != null) cnt.push(cNum(c, r, i + 1, xf.counter)); });
    rowsXml.push(`<row r="${r}">${cnt.join('')}</row>`); r++;
  }
  return { rowsXml, merges, lastRow: r - 1 };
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
  const colors = [...new Set(model.vessels.flatMap(v => v.spans.map(s => s.colorRgb)))];
  if (opts.template) { try { return rewriteTemplate(opts.template, model, colors, opts); } catch (e) { if (opts.strictTemplate) throw e; (opts.warnings || []).push?.('template rewrite failed, wrote fresh workbook: ' + e.message); } }
  const xf = { title: 1, date: 2, day: 3, counter: 4, label: 5 };
  const xfOfColor = c => 6 + colors.indexOf(c);
  const hdr = headerRows(model, { ...opts, sheetName: opts.sheetName || 'REV' }, xf);
  const body = bodyRows(model, 8, hdr.colOf, xfOfColor, xf);
  const merges = [...hdr.merges, ...body.merges];
  const lastCol = idxToCol(hdr.C0 + hdr.nCols - 1);
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ${XLNS}><dimension ref="A1:${lastCol}${body.lastRow}"/><sheetViews><sheetView workbookViewId="0" zoomScale="70"><pane xSplit="2" ySplit="7" topLeftCell="C8" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="14"/><cols><col min="1" max="1" width="4" customWidth="1"/><col min="2" max="2" width="38" customWidth="1"/><col min="3" max="${hdr.C0 + hdr.nCols - 1}" width="3.2" customWidth="1"/></cols><sheetData>${hdr.rows.join('')}${body.rowsXml.join('')}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}</worksheet>`;
  const sheetName = xml((opts.sheetName || 'REV').slice(0, 31));
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${XLNS}><sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': stylesXml(colors),
    'xl/worksheets/sheet1.xml': sheet,
  };
  const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6 });
  return zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength);
}
// Rewrite only the schedule sheet inside the original package (keeps NTP, calendars, macros…).
function rewriteTemplate(template, model, colors, opts) {
  const pkg = unzipSync(toU8(template));
  const sheets = listSheets(pkg); const sheet = pickSheet(sheets, opts.sheetName);
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const sx = strFromU8(pkg[sheet.path]);
  const { rows } = parseSheet(sx, sst);
  const hdr = findDateHeader(rows); if (!hdr) throw new Error('template has no date header');
  const colOf = iso => { const k = isoToSerial(iso) - hdr.startSerial; return k >= 0 && k <= hdr.endCol - hdr.startCol ? hdr.startCol + k : null; };
  if (colOf(model.dateStart) == null || colOf(model.dateEnd) == null) throw new Error('template date header does not cover the schedule range');
  // styles: append fills + xfs
  let st = strFromU8(pkg['xl/styles.xml']);
  const nFills = +st.match(/<fills count="(\d+)"/)[1], nXfs = +st.match(/<cellXfs count="(\d+)"/)[1];
  st = st.replace(/<fills count="\d+">/, `<fills count="${nFills + colors.length}">`).replace('</fills>', colors.map(c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('') + '</fills>');
  const extraXfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>', '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
    ...colors.map((c, i) => `<xf numFmtId="0" fontId="0" fillId="${nFills + i}" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`)];
  st = st.replace(/<cellXfs count="\d+">/, `<cellXfs count="${nXfs + extraXfs.length}">`).replace('</cellXfs>', extraXfs.join('') + '</cellXfs>');
  pkg['xl/styles.xml'] = strToU8(st);
  const xf = { label: nXfs, counter: nXfs + 1 }; const xfOfColor = c => nXfs + 2 + colors.indexOf(c);
  const bodyStart = opts.bodyStartRow || opts.meta?.bodyStartRow || hdr.row + 6;
  const body = bodyRows(model, bodyStart, colOf, xfOfColor, xf);
  // keep rows < bodyStart verbatim, then our rows
  const kept = [...sx.matchAll(/<row\b([^>]*?)(?:\/>|>[\s\S]*?<\/row>)/g)].filter(m => +(m[1].match(/\br="(\d+)"/) || [0, 0])[1] < bodyStart).map(m => m[0]);
  const keptMerges = [...sx.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g)].filter(m => +m[2] < bodyStart).map(m => m[0]);
  const merges = [...keptMerges, ...body.merges.map(m => `<mergeCell ref="${m}"/>`)];
  let out = sx.replace(/<sheetData>[\s\S]*?<\/sheetData>/, () => `<sheetData>${kept.join('')}${body.rowsXml.join('')}</sheetData>`)
    .replace(/<mergeCells count="\d+">[\s\S]*?<\/mergeCells>/, () => merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : '')
    .replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:${idxToCol(hdr.endCol)}${Math.max(body.lastRow, bodyStart)}"/>`)
    .replace(/<conditionalFormatting[\s\S]*?<\/conditionalFormatting>/g, '').replace(/<dataValidations[\s\S]*?<\/dataValidations>/g, '');
  pkg[sheet.path] = strToU8(out);
  // stale calc chain would make Excel "repair" the file
  if (pkg['xl/calcChain.xml']) {
    delete pkg['xl/calcChain.xml'];
    pkg['[Content_Types].xml'] = strToU8(strFromU8(pkg['[Content_Types].xml']).replace(/<Override PartName="\/xl\/calcChain.xml"[^>]*\/>/, ''));
    pkg['xl/_rels/workbook.xml.rels'] = strToU8(strFromU8(pkg['xl/_rels/workbook.xml.rels']).replace(/<Relationship [^>]*calcChain.xml"[^>]*\/>/, ''));
  }
  const zipped = zipSync(pkg, { level: 6 });
  return zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength);
}

// ───────────────────────── roundTrip ─────────────────────────
export function roundTrip(buf, opts = {}) {
  const g1 = readGanttWorkbook(buf, opts);
  const { project, meta } = ganttToProject(g1, opts);
  const cpm = solveCPM(project);
  if (!cpm.ok) throw new Error('CPM failed: ' + cpm.error);
  const out = projectToGanttWorkbook(project, cpm, { ...opts, meta, day0: meta.day0, title: g1.meta.title, sheetName: opts.sheetName || g1.sheetName });
  const g2 = readGanttWorkbook(out, { sheet: opts.sheetName || g1.sheetName });
  const v1 = g1.rows.filter(r => r.kind === 'vessel' && r.spans.length), v2 = g2.rows.filter(r => r.kind === 'vessel' && r.spans.length);
  const mismatches = []; const diff = { rows: 0, spans: 0, dates: 0, labels: 0, colors: 0, counters: 0 };
  if (v1.length !== v2.length) { diff.rows++; mismatches.push(`vessel rows ${v1.length} → ${v2.length}`); }
  const byLabel = new Map(v2.map(v => [v.label, v]));
  for (const a of v1) {
    const b = byLabel.get(a.label); if (!b) { diff.rows++; mismatches.push(`row missing after export: ${a.label}`); continue; }
    const sa = [...a.spans].sort((x, y) => x.col - y.col), sb = [...b.spans].sort((x, y) => x.col - y.col);
    if (sa.length !== sb.length) { diff.spans++; mismatches.push(`${a.label}: spans ${sa.length} → ${sb.length}`); }
    for (let i = 0; i < Math.min(sa.length, sb.length); i++) {
      const x = sa[i], y = sb[i];
      if ((x.label || '(unlabeled)') !== y.label) { diff.labels++; mismatches.push(`${a.label}#${i + 1}: label "${x.label}" → "${y.label}"`); }
      if (x.start !== y.start || x.end !== y.end) { diff.dates++; mismatches.push(`${a.label}#${i + 1}: ${x.start}→${x.end} vs ${y.start}→${y.end}`); }
      if (x.colorRgb && x.colorRgb !== y.colorRgb) { diff.colors++; mismatches.push(`${a.label}#${i + 1}: color ${x.colorRgb} → ${y.colorRgb}`); }
    }
    const active = new Set(); for (const s of sa) for (let d = 0; d < s.days; d++) active.add(isoToSerial(s.start) + d);
    if (b.totalDays !== active.size) { diff.counters++; mismatches.push(`${a.label}: counter ${b.totalDays} ≠ active days ${active.size}`); }
  }
  return { ok: mismatches.length === 0, diff, mismatches, gantt: g1, reread: g2, project, meta, cpm, workbook: out };
}
