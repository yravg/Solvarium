// Spider relational TSV table set (F13): read the files of an export (<prefix><table>.txt, header row of field codes, tab-delimited, cp1252 /
// UTF-8 / UTF-16) into the model and write them back. The tables the model reads become the Spider JSON shape io/spider.js already imports
// (so the day-grid project and the Spider minute engine both get their data); every table, mapped or not, is also kept as raw cells (the "carry")
// and written back unchanged, with the cells the planner edited patched in. Pure: no DOM, no React.
import { zipSync, strToU8 } from 'fflate';
import { safeUnzip } from '../../io/safeZip.ts';
import { spiderToProject, formatSpiderDate, parseSpiderDate, projectToSpiderJSON, parseSpiderJSON, KEEP_COLS } from '../../io/spider.js';
import { SPIDER_TABLES, TABLE_JSON, JSON_TABLE, MAPPED, MODEL_TABLES, MINIMAL_SET, tableInfo, tableStatus } from './spiderSchema.ts';
import { spiderOrder } from './spiderColumns.ts';
import { modelTables, mergeByCode } from './spiderTsvModel.ts';
import { exportOptsOf } from './finance.ts';

export const CARRY_MAX_CHARS = 1200000; // the carry is saved with every version (browser storage): above this only the report is kept
const DATE_RE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;
const CANON_RE = /^\d{2}\/\d{2}\/\d{2}  \d{2}:\d{2}:\d{2}$/;
const ALIAS = { proj: { ProjVer: 'Version' } }; // TSV column -> JSON key where the two exports name a field differently
// identity of a row, per table, to patch edits back into the carry
const KEYS = { proj: [], obs_cont: ['Code'], oper: ['Code'], link: ['PredCode', 'SuccCode'], calen: ['Code'], week: ['Code'], day: ['WeekCode', 'DayNumber', 'Start'], except: ['Code'], calen_except: ['Except', 'Calen'],
  res: ['Code'], assign: ['OperCode', 'ResCode'], res_cost: ['ResCode', 'CostCode'], resmult: ['Code'], respool: ['Code'], assignresmult: ['OperCode', 'Code'], assignrespool: ['OperCode', 'Code', 'ResMultCode'], wbs: ['Code'], wbs_cont: ['StructCode', 'Code'], wbs_obj: ['StructCode', 'ObjCode'], cost: ['Code'] };
// tables the reduced Spider source holds completely (a row missing from it was deleted); the others keep one row or a column subset
const COMPLETE = new Set(['oper', 'link', 'res', 'assign', 'wbs_cont', 'wbs_obj', 'calen', 'week', 'day', 'except', 'calen_except']);
const REF_COLS = { OperCode: 'oper', ResCode: 'res', CostCode: 'cost', MatCode: 'mat', ResPoolCode: 'respool', ResMultCode: 'resmult' };
const CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E,
  0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };

// ---------------------------------------------------------------- bytes -> text
/** -> { text, encoding: 'UTF-8' | 'UTF-8 BOM' | 'UTF-16LE' | 'UTF-16BE' | 'cp1252', eol: 'CRLF' | 'LF' } */
export function decodeTsvBytes(bytes?: any) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let encoding: any, text: any;
  if (b[0] === 0xFF && b[1] === 0xFE) { encoding = 'UTF-16LE'; text = new TextDecoder('utf-16le').decode(b.subarray(2)); }
  else if (b[0] === 0xFE && b[1] === 0xFF) { encoding = 'UTF-16BE'; text = new TextDecoder('utf-16be').decode(b.subarray(2)); }
  else if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) { encoding = 'UTF-8 BOM'; text = new TextDecoder('utf-8').decode(b.subarray(3)); }
  else if (b.length > 3 && b[1] === 0 && b[0] !== 0 && b[3] === 0) { encoding = 'UTF-16LE'; text = new TextDecoder('utf-16le').decode(b); }
  else if (b.length > 3 && b[0] === 0 && b[1] !== 0 && b[2] === 0) { encoding = 'UTF-16BE'; text = new TextDecoder('utf-16be').decode(b); }
  else { try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); encoding = 'UTF-8'; } catch { text = new TextDecoder('windows-1252').decode(b); encoding = 'cp1252'; } }
  return { text, encoding, eol: /\r\n/.test(text.slice(0, 20000)) ? 'CRLF' : 'LF' };
}

/** text -> bytes in the chosen encoding; `lossy` lists characters cp1252 cannot hold (written as '?') */
export function encodeTsvText(text?: any, encoding = 'utf-8', { bom = true }: any = {}) {
  const enc = String(encoding).toLowerCase();
  if (enc === 'utf-16le' || enc === 'utf-16') { const u = new Uint8Array(2 + text.length * 2); u[0] = 0xFF; u[1] = 0xFE; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); u[2 + i * 2] = c & 255; u[3 + i * 2] = c >> 8; } return { bytes: u, lossy: [] }; }
  if (enc === 'cp1252' || enc === 'windows-1252') {
    const out = new Uint8Array(text.length), lossy = new Set<any>();
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); if (c < 0x80 || (c >= 0xA0 && c <= 0xFF)) out[i] = c; else if ((CP1252 as Record<string, any>)[c] != null) out[i] = (CP1252 as Record<string, any>)[c]; else { out[i] = 0x3F; lossy.add(text[i]); } }
    return { bytes: out, lossy: [...lossy] };
  }
  const body = new TextEncoder().encode(text);
  if (!bom) return { bytes: body, lossy: [] };
  const u = new Uint8Array(3 + body.length); u.set([0xEF, 0xBB, 0xBF]); u.set(body, 3); return { bytes: u, lossy: [] };
}

// ---------------------------------------------------------------- one table
/** delimited text -> { fields, rows } (rows are arrays of strings, padded to the header). `;` and `,` honour double quotes, a tab does not. */
export function parseDelimited(text?: any, delimiter = '\t') {
  const lines = String(text).replace(/^﻿/, '').split(/\r\n|\n|\r/);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const quoted = delimiter !== '\t';
  const split = (l?: any) => {
    if (!quoted || !l.includes('"')) return l.split(delimiter);
    const out: any[] = []; let cur = '', q = false;
    for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === '"') { if (l[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === delimiter) { out.push(cur); cur = ''; } else cur += c; }
    out.push(cur); return out;
  };
  if (!lines.length) return { fields: [], rows: [] };
  const fields = split(lines[0]).map((f?: any) => f.trim());
  const rows = lines.slice(1).map((l?: any) => { const r = split(l); while (r.length < fields.length) r.push(''); return r; });
  return { fields, rows };
}

/** Spider names a file <prefix><table>.txt. Picks the prefix most files agree on; a file that does not match it is returned in `rest`. */
export function splitTableFiles(names?: any) {
  const known = SPIDER_TABLES.map((t?: any) => t.table), extra = ['except', 'calen_except'];
  const base = (n?: any) => n.replace(/^.*[\\/]/, '').replace(/\.(txt|tsv|csv)$/i, '');
  const cand = new Map<any, any>(); // prefix -> files
  for (const n of names) for (const t of [...known, ...extra]) { const b = base(n); if (b.endsWith(t) && b.length >= t.length) { const p = b.slice(0, b.length - t.length); (cand.get(p) || cand.set(p, new Set<any>()).get(p)).add(n); } }
  let best: any = null; for (const [p, s] of cand) if (!best || s.size > best.s.size || (s.size === best.s.size && p.length < best.p.length)) best = { p, s };
  const prefix = best ? best.p : '', out: any[] = [], rest: any[] = [];
  for (const n of names) {
    const b = base(n);
    if (best && b.startsWith(prefix) && b.length > prefix.length) out.push({ file: n, table: b.slice(prefix.length).toLowerCase() });
    else if (!best && b) out.push({ file: n, table: b.toLowerCase() }); else rest.push(n);
  }
  return { prefix, files: out, rest };
}

// ---------------------------------------------------------------- dates
const parseCell = (v?: any) => { const m = DATE_RE.exec(String(v).trim()); return m ? { a: +m[1], b: +m[2], y: +m[3], h: m[4] == null ? 0 : +m[4], mi: m[5] == null ? 0 : +m[5], s: m[6] == null ? 0 : +m[6] } : null; };
const yr4 = (y?: any) => (y < 100 ? (y < 70 ? 2000 + y : 1900 + y) : y);
/** which order do the date cells show? -> { order: 'MDY' | 'DMY' | 'ambiguous' | 'none' | 'conflict', cells, dmyAt, mdyAt } (dmyAt = first cell with a first field above 12) */
export function scanDateOrder(tables?: any) {
  let cells = 0, dmyAt: any = null, mdyAt: any = null;
  for (const [name, t] of (Object.entries(tables) as [string, any][])) t.rows.forEach((r?: any, ri?: any) => r.forEach((v?: any, ci?: any) => {
    if (typeof v !== 'string' || v.length < 6) return;
    const d = parseCell(v); if (!d) return;
    cells++;
    if (d.a > 12 && !dmyAt) dmyAt = { table: name, row: ri + 1, column: t.fields[ci], value: v };
    if (d.b > 12 && !mdyAt) mdyAt = { table: name, row: ri + 1, column: t.fields[ci], value: v };
  }));
  const order = !cells ? 'none' : dmyAt && mdyAt ? 'conflict' : dmyAt ? 'DMY' : mdyAt ? 'MDY' : 'ambiguous';
  return { order, cells, dmyAt, mdyAt };
}
export const toOrder = (o?: any) => (o === 1 || o === '1' || /^d/i.test(String(o)) ? 'DMY' : o === 0 || o === '0' || /^m/i.test(String(o)) ? 'MDY' : null);
const canon = (d?: any, order?: any) => { const month = order === 'DMY' ? d.b : d.a, day = order === 'DMY' ? d.a : d.b; return formatSpiderDate(new Date(Date.UTC(yr4(d.y), month - 1, day, d.h, d.mi, d.s))); };
const fromCanon = (v?: any, order?: any) => { const d = parseSpiderDate(v); if (!d) return v; const p = (n?: any) => String(n).padStart(2, '0'), y = p(d.getUTCFullYear() % 100), t = p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + ':' + p(d.getUTCSeconds()); return (order === 'DMY' ? p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) : p(d.getUTCMonth() + 1) + '/' + p(d.getUTCDate())) + '/' + y + '  ' + t; };
const normCell = (v?: any, order?: any) => { if (typeof v !== 'string' || v.length < 6) return v; const d = parseCell(v); return d ? canon(d, order) : v; };

// ---------------------------------------------------------------- the set -> model
const rowObj = (fields?: any, r?: any, alias?: any) => { const o: Record<string, any> = {}; fields.forEach((f?: any, i?: any) => { if (r[i] !== '' && r[i] != null) o[(alias && alias[f]) || f] = r[i]; }); return o; };
/** raw tables -> the object io/spider.js imports (mapped tables only), dates normalised */
export function tablesToSpiderJson(tables?: any, order?: any) {
  const sp: Record<string, any> = {};
  for (const [name, t] of (Object.entries(tables) as [string, any][])) {
    if (!MAPPED.has(name) && name !== 'cost' && !MODEL_TABLES[name]) continue;
    const key = TABLE_JSON[name] || MODEL_TABLES[name], rows = t.rows.map((r?: any) => rowObj(t.fields, r.map((v?: any) => normCell(v, order)), (ALIAS as Record<string, any>)[name]));
    if (name === 'proj') { const p = rows[0] || {}; if (p.CurTime && !/^\d+$/.test(p.CurTime)) { const d = parseSpiderDate(p.CurTime); if (d) p.CurTime = String(Math.floor(d.getTime() / 1000)); } sp.project = p; } else sp[key] = rows;
  }
  return sp;
}

/** referenced codes that do not exist: parked rows whose OperCode / ResCode / ... is not in the oper / res / ... table of the same set */
export function missingRefs(tables?: any, limit = 60) {
  const codes: Record<string, any> = {}; for (const t of (Object.values(REF_COLS) as any[])) if (tables[t]) { const ci = tables[t].fields.indexOf('Code'); if (ci >= 0) codes[t] = new Set(tables[t].rows.map((r?: any) => r[ci])); }
  const out: any[] = []; let total = 0;
  for (const [name, t] of (Object.entries(tables) as [string, any][])) {
    if (MAPPED.has(name)) continue;
    t.fields.forEach((f?: any, ci?: any) => { const target = (REF_COLS as Record<string, any>)[f]; if (!target || !codes[target]) return; t.rows.forEach((r?: any, ri?: any) => { if (r[ci] && !codes[target].has(r[ci])) { total++; if (out.length < limit) out.push({ table: name, row: ri + 1, column: f, code: r[ci], target }); } }); });
  }
  return { rows: out, total };
}

/** files [{ name, bytes }] (or one .zip) -> tables read, not yet interpreted: { prefix, tables, ignored, encoding, eol, delimiter } */
export function readTables(files?: any, opts: any = {}) {
  let list = files.map((f?: any) => ({ name: f.name, bytes: f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes) }));
  // a zip that inflates far beyond the upload limit is skipped file by file (the filter)
  if (list.length === 1 && /\.zip$/i.test(list[0].name)) { const z = safeUnzip(list[0].bytes, { filter: (f?: any) => f.originalSize <= 64 * 1024 * 1024 }); list = (Object.entries(z) as [string, any][]).filter(([n]: any) => /\.(txt|tsv|csv)$/i.test(n) && !/__MACOSX/.test(n)).map(([name, bytes]: any) => ({ name, bytes })); }
  const delimiter = opts.delimiter || '\t';
  const { prefix, files: named, rest } = splitTableFiles(list.map((f?: any) => f.name));
  const byName = new Map(list.map((f?: any) => [f.name, f]));
  const tables: Record<string, any> = {}, ignored = rest.map((f?: any) => ({ file: f.replace(/^.*[\\/]/, ''), reason: 'name does not match the table prefix ' + JSON.stringify(prefix) })), encs = new Set<any>(), eols = new Set<any>();
  for (const { file, table } of named) {
    const dec = decodeTsvBytes((byName as any).get(file).bytes); encs.add(dec.encoding); eols.add(dec.eol);
    const { fields, rows } = parseDelimited(dec.text, delimiter);
    if (!fields.length || (fields.length === 1 && !rows.length && !tableInfo(table))) { ignored.push({ file: file.replace(/^.*[\\/]/, ''), reason: 'no header row' }); continue; }
    if (tables[table]) { ignored.push({ file: file.replace(/^.*[\\/]/, ''), reason: 'second file for table ' + table }); continue; }
    tables[table] = { fields, rows, file: file.replace(/^.*[\\/]/, '') };
  }
  return { prefix, tables, ignored, encoding: [...encs].find((e?: any) => e !== 'UTF-8') || 'UTF-8', encodings: [...encs], eol: [...eols][0] || 'CRLF', delimiter };
}

const sizeOf = (tables?: any) => { let n = 0; for (const t of (Object.values(tables) as any[])) { n += t.fields.join('\t').length; for (const r of t.rows) n += r.reduce((s?: any, v?: any) => s + v.length + 1, 0); } return n; };

/** the per-table report: table, rows, columns in the file / in Appendix C, status, note */
export function tableReport(tables?: any, ignored: any = []) {
  const refs = missingRefs(tables);
  const rows = (Object.entries(tables) as [string, any][]).map(([name, t]: any) => {
    const info = tableInfo(name);
    return { table: name, rows: t.rows.length, columns: t.fields.length, schemaColumns: info ? info.columns : null, status: tableStatus(name), known: !!info,
      note: !info ? 'not in Appendix C: kept as raw rows' : tableStatus(name) === 'ignored' ? 'display / print table: no schedule meaning, kept raw' : MODEL_TABLES[name] ? 'kept raw and loaded into the window models (costs, materials, user fields, teams, structures)' : info.columns && t.fields.length !== info.columns ? 'file has ' + t.fields.length + ' columns, Appendix C lists ' + info.columns : '' };
  }).sort((a?: any, b?: any) => a.table.localeCompare(b.table));
  const missing = SPIDER_TABLES.filter((t?: any) => !tables[t.table]).map((t?: any) => t.table);
  return { rows, ignored, missingTables: missing, refs, counts: { tables: rows.length, mapped: rows.filter((r?: any) => r.status === 'mapped').length, parked: rows.filter((r?: any) => r.status === 'parked').length, ignored: rows.filter((r?: any) => r.status === 'ignored').length, skippedFiles: ignored.length } };
}

/**
 * Read a table set into a project. opts: { dateOrder: 'MDY' | 'DMY' | 0 | 1, delimiter }. Without a date order the files decide; when they cannot
 * ({ order: 'ambiguous' }) nothing is guessed: the result has needsDateOrder and no project.
 * -> { ok, error?, needsDateOrder?, dateOrder, scan, report, project, meta, carry, kept, summary }
 */
export function readTsvSet(files?: any, opts: any = {}) {
  const rt = readTables(files, opts);
  const names = Object.keys(rt.tables);
  if (!names.length) return { ok: false, error: 'No Spider table files found (expected <prefix><table>.txt with a header row of field codes).', report: tableReport({}, rt.ignored) };
  if (!rt.tables.oper) return { ok: false, error: 'The set has no oper table (activities): ' + names.length + ' tables read, nothing to schedule.', report: tableReport(rt.tables, rt.ignored) };
  const scan = scanDateOrder(rt.tables), want = toOrder(opts.dateOrder);
  let order = want || (scan.order === 'MDY' || scan.order === 'DMY' ? scan.order : null);
  const report = tableReport(rt.tables, rt.ignored);
  const base = { scan, report, encoding: rt.encoding, eol: rt.eol, delimiter: rt.delimiter, prefix: rt.prefix };
  if (scan.order === 'conflict') return { ok: false, error: 'The date cells disagree: ' + cellAt(scan.dmyAt) + ' is day-first, ' + cellAt(scan.mdyAt) + ' is month-first.', ...base };
  if (want === 'MDY' && scan.dmyAt) return { ok: false, error: 'Date order M-D-Y was chosen but the first field of ' + cellAt(scan.dmyAt) + ' is above 12.', ...base };
  if (want === 'DMY' && scan.mdyAt) return { ok: false, error: 'Date order D-M-Y was chosen but the second field of ' + cellAt(scan.mdyAt) + ' is above 12.', ...base };
  if (!order && scan.order === 'ambiguous') return { ok: false, needsDateOrder: true, error: 'Every date in these files is valid in both orders (' + scan.cells + ' date cells): choose M-D-Y or D-M-Y.', ...base };
  order = order || 'MDY';
  const sp = tablesToSpiderJson(rt.tables, order);
  let out: any; try { out = spiderToProject(sp, {}); } catch (e: any) { return { ok: false, error: 'The tables could not be read: ' + e.message, ...base, dateOrder: order }; }
  const { project, meta } = out;
  const raw = Object.fromEntries((Object.entries(rt.tables) as [string, any][]).map(([k, t]: any) => [k, { fields: t.fields, rows: t.rows }]));
  const chars = sizeOf(raw), kept = chars <= CARRY_MAX_CHARS;
  const carry = kept ? { v: 1, prefix: rt.prefix, dateOrder: order, encoding: rt.encoding, eol: rt.eol, delimiter: rt.delimiter, fp: project.spiderFp || null, tables: raw } : null;
  { const { F13j, ...rest } = project.ext || {}; project.ext = carry ? { ...rest, F13: carry } : rest; } // the table carry replaces the JSON one
  const warnings = [...(meta.warnings || [])];
  if (!kept) warnings.push('The raw tables (' + Math.round(chars / 1024) + ' KB) exceed the carry limit (' + Math.round(CARRY_MAX_CHARS / 1024) + ' KB): unmodelled columns and tables are not kept for re-export.');
  if (report.refs.total) warnings.push(report.refs.total + ' parked rows reference a code missing from its table (first: ' + report.refs.rows[0].table + ' row ' + report.refs.rows[0].row + ', ' + report.refs.rows[0].column + ' ' + report.refs.rows[0].code + ').');
  const nAct = project.activities.length, nLinks = project.activities.reduce((n?: any, a?: any) => n + (a.preds || []).length, 0);
  const summary = { activities: nAct, links: nLinks, resources: project.resources.length, assignments: (sp.assigns || []).length, tables: names.length, rowsRead: (Object.values(rt.tables) as any[]).reduce((n?: any, t?: any) => n + t.rows.length, 0) };
  return { ok: true, ...base, dateOrder: order, project, meta: { ...meta, warnings, tsv: { prefix: rt.prefix, tables: names.length, dateOrder: order, encoding: rt.encoding } }, carry, kept, summary, spJson: sp };
}
const cellAt = (c?: any) => c.table + ' row ' + c.row + ' column ' + c.column + ' (' + c.value + ')';

// ---------------------------------------------------------------- model -> tables
const unionFields = (rows?: any) => { const f: any[] = []; for (const r of rows) for (const k of Object.keys(r)) if (!f.includes(k)) f.push(k); return f; };
/** the Spider JSON export shape -> raw tables (dates in the chosen order, proj.CurTime as a date) */
export function spiderJsonToTables(sp?: any, order = 'MDY') {
  const tables: Record<string, any> = {};
  for (const [key, val] of (Object.entries(sp) as [string, any][])) {
    const name = JSON_TABLE[key]; if (!name) continue;
    const rows = key === 'project' ? [val] : Array.isArray(val) ? val : []; if (key !== 'project' && !Array.isArray(val)) continue;
    const back = Object.fromEntries(Object.entries((ALIAS as Record<string, any>)[name] || {}).map(([a, b]: any) => [b, a]));
    let fields = spiderOrder(name, unionFields(rows).map((f?: any) => back[f] || f));
    if (!fields.length) fields = (tableInfo(name) || { first: [] }).first.slice();
    tables[name] = { fields, rows: rows.map((r?: any) => fields.map((f?: any) => cellOut(name, f, r[((ALIAS as Record<string, any>)[name] && (ALIAS as Record<string, any>)[name][f]) || f], order))) };
  }
  return tables;
}
// Spider writes the hour of a day time padded to two characters (' 8:00', real export)
const cellOut = (table?: any, f?: any, v?: any, order?: any) => {
  if (v == null) return ''; const s = String(v);
  if (table === 'day' && (f === 'Start' || f === 'Fin')) return s.replace(/^\s*(\d:)/, ' $1');
  if (table === 'proj' && f === 'CurTime' && /^\d{9,11}$/.test(s)) return fromCanon(formatSpiderDate(new Date(+s * 1000)), order);
  return order === 'DMY' && CANON_RE.test(s) ? fromCanon(s, 'DMY') : s;
};
const keyOf = (name?: any, fields?: any, r?: any) => ((KEYS as Record<string, any>)[name] || []).map((k?: any) => r[fields.indexOf(k)] ?? '').join('\u0001');

/** apply the edits the Spider source holds on top of the carried raw tables: changed cells patched, new rows appended, deleted rows dropped */
function patchCarry(carry?: any, sp?: any, order?: any) {
  const out: Record<string, any> = {}, patched = { cells: 0, added: 0, removed: 0 };
  for (const [name, t] of (Object.entries(carry.tables) as [string, any][])) out[name] = { fields: t.fields.slice(), rows: t.rows.map((r?: any) => r.slice()) };
  for (const [name, t] of (Object.entries(out) as [string, any][])) {
    const key = TABLE_JSON[name]; if (!key || !(KEYS as Record<string, any>)[name] || !MAPPED.has(name) || name === 'proj' || name === 'obs_cont' || !Array.isArray(sp[key])) continue;
    const alias = (ALIAS as Record<string, any>)[name] || {}, cols = (KEEP_COLS as Record<string, any>)[key] || null, whole = !cols;
    // rows sharing a key (two links between the same activities) are matched in order: the n-th row of the set with the n-th row of the source
    const nth = () => { const n = new Map<any, any>(); return (k?: any) => { const i = n.get(k) || 0; n.set(k, i + 1); return i ? k + '\u0002' + i : k; }; };
    const srcKey = nth(), rowKey = nth();
    const src = new Map<any, any>(); for (const r of sp[key]) src.set(srcKey((KEYS as Record<string, any>)[name].map((k?: any) => r[k] ?? '').join('\u0001')), r);
    const seen = new Set<any>();
    const keep: any[] = [];
    for (const r of t.rows) {
      const k = rowKey(keyOf(name, t.fields, r)), s = src.get(k);
      if (!s) { if (COMPLETE.has(name)) { patched.removed++; continue; } keep.push(r); continue; }
      seen.add(k);
      t.fields.forEach((f?: any, i?: any) => {
        const jf = alias[f] || f; if (!whole && !cols.includes(jf)) return;
        const was = normCell(r[i] ?? '', carry.dateOrder), now = s[jf] == null ? '' : String(s[jf]);
        if (was !== now) { r[i] = cellOut(name, f, now, order); patched.cells++; }
      });
      keep.push(r);
    }
    for (const [k, s] of src) if (!seen.has(k)) { keep.push(t.fields.map((f?: any) => cellOut(name, f, s[alias[f] || f], order))); patched.added++; }
    t.rows = keep;
  }
  return { tables: out, patched };
}
const reorder = (tables?: any, from?: any, to?: any) => { if (from === to) return tables; for (const t of (Object.values(tables) as any[])) t.rows = t.rows.map((r?: any) => r.map((v?: any) => { const d = typeof v === 'string' && v.length >= 6 ? parseCell(v) : null; return d ? fromCanon(canon(d, from), to) : v; })); return tables; };

const ENC_OF = { 'UTF-8': 'utf-8', 'UTF-8 BOM': 'utf-8', 'UTF-16LE': 'utf-16le', 'UTF-16BE': 'utf-16le', cp1252: 'cp1252' };
// tables Spider reads only with a feature (Appendix C notes, PRD 14.2): not in the 77-table list, still known to CREATEPROJFILE
const FEATURE_TABLE = /^(fact|trenddif|signal|matset|projport|pbs|respool|resmult)/;
const carryOf = (project?: any) => (project && project.ext && project.ext.F13 && project.ext.F13.tables ? project.ext.F13 : null);

/**
 * The options an export uses: what the planner chose, else what the carried table set was read as (so an untouched set is written back as it came),
 * else Spider's own. Doc: PROJFILEEXPORT writes TSV in cp1252 with CRLF (Spider-Scheduling-Options 2); the real Spider 26 export has no byte order mark.
 * ASSUMED: a project with no table set behind it is written the way 23.08 writes it (cp1252, tab, CRLF, M-D-Y), whatever the later versions do for non-ASCII text;
 * Spider itself writes the system ANSI code page (not a fixed cp1252), so projectToTsv falls back to UTF-8 when the default would turn text into '?'.
 * -> { delimiter, encoding, bom, eol, dateOrder, prefix, pinned (the encoding was chosen: by the planner or the carried set) } (prefix null = <project code>_, PROJFILEEXPORT's default)
 */
export function tsvEffective(project?: any, o: any = {}) {
  const c = carryOf(project), pinned = o.encoding || (c && (ENC_OF as Record<string, any>)[c.encoding]) || null, encoding = pinned || 'cp1252';
  return { pinned: !!pinned, delimiter: o.delimiter || (c && c.delimiter) || '\t', encoding, bom: o.bom != null ? !!o.bom : encoding === 'utf-8' && !!c && c.encoding === 'UTF-8 BOM',
    eol: o.eol || (c && c.eol) || 'CRLF', dateOrder: toOrder(o.dateOrder) || (c && c.dateOrder) || 'MDY', prefix: o.prefix != null ? o.prefix : c ? c.prefix : null };
}

/**
 * The project as a Spider table set. opts: { prefix, delimiter ('\t' | ',' | ';'), encoding ('utf-8' | 'cp1252' | 'utf-16le'), bom, eol ('CRLF' | 'LF'), dateOrder, minimal }; see tsvEffective for the defaults.
 * With a carry (the project came from a TSV set) and nothing edited, every cell is written back as read (0 differing cells); edited cells are patched.
 * Without one the tables are written from the Spider source, or from the day grid.
 * -> { files: [{ name, text, bytes }], tables, report: { source: 'carry' | 'spider-source' | 'day-grid', patched, lossy, empty, unknownTables, warnings } }
 */
export function projectToTsv(project?: any, opts: any = {}) {
  const carry = carryOf(project), eff = tsvEffective(project, opts), order = eff.dateOrder, delimiter = eff.delimiter;
  const warnings: any[] = [];
  let tables: any, source: any, patched: any = null;
  const sp = project.spiderSource && project.spiderSource.activities ? project.spiderSource : null;
  if (carry) {
    source = 'carry';
    if (sp) ({ tables, patched } = patchCarry(carry, sp, carry.dateOrder)); // the Spider source follows the edits (io/spiderEdit.js)
    else tables = Object.fromEntries((Object.entries(carry.tables) as [string, any][]).map(([k, t]: any) => [k, { fields: t.fields.slice(), rows: t.rows.map((r?: any) => r.slice()) }]));
    if (carry.dateOrder !== order) reorder(tables, carry.dateOrder, order); // carried cells hold the carry's own order
  } else if (sp) {
    source = 'spider-source'; tables = spiderJsonToTables(sp, order);
    warnings.push('This project did not come from a table set: the tables hold only the columns Solvarium keeps from the Spider file; the cost, material and structure tables are written from the cost, material and structure models (input columns only).');
  } else {
    source = 'day-grid';
    const json = parseSpiderJSON(projectToSpiderJSON(project, null, { bom: false, day0: project.startDate }));
    tables = spiderJsonToTables(json, order);
    warnings.push('The day-grid project is written as a Spider table set (durations in hours, one shift a day): Spider-only attributes do not exist in it.');
  }
  if (!carry) { const m = modelTables(project); for (const [n, t] of (Object.entries(m.tables) as [string, any][])) if (!tables[n] || !tables[n].rows.length) tables[n] = t; else if (n === 'obs_cont') tables[n] = mergeByCode(n, tables[n], t); warnings.push(...m.warnings); } // cost, material and structure tables from the models (EXP-001)
  if (carry && exportOptsOf(project.ext && project.ext.F64).apply) warnings.push('Cost multipliers are not applied: a carried table set is written back as it was read (the cost table keeps its own unit costs).');
  const names = opts.minimal ? MINIMAL_SET : Object.keys(tables).sort((a?: any, b?: any) => (MINIMAL_SET.indexOf(a) < 0 ? 99 : MINIMAL_SET.indexOf(a)) - (MINIMAL_SET.indexOf(b) < 0 ? 99 : MINIMAL_SET.indexOf(b)) || a.localeCompare(b));
  // a carried set is written back with the files it came with (no empty tables added); any other source gets the minimal set filled in
  const all = opts.minimal || carry ? names : [...new Set([...names, ...MINIMAL_SET])];
  const pc = tables.proj && tables.proj.rows[0] && tables.proj.rows[0][tables.proj.fields.indexOf('Code')];
  const empty: any[] = [], eol = eff.eol === 'LF' ? '\n' : '\r\n', prefix = eff.prefix != null ? eff.prefix : String(pc || project.name || 'project').replace(/[^\w.-]+/g, '_').slice(0, 40) + '_';
  // Spider turns each CR and each LF inside a cell into one space (a CRLF becomes two), real export
  const esc = (v?: any) => { const s = String(v ?? ''); return delimiter === '\t' ? s.replace(/[\t\r\n]/g, ' ') : /["\r\n]/.test(s) || s.includes(delimiter) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const files: any[] = [], lossy = new Set<any>(), outTables: Record<string, any> = {};
  for (const name of all) {
    const t = tables[name] || { fields: (tableInfo(name) || { first: [] }).first.slice(), rows: [] };
    if (!t.rows.length) empty.push(name);
    outTables[name] = t;
    const text = [t.fields.map(esc).join(delimiter), ...t.rows.map((r?: any) => r.map(esc).join(delimiter))].join(eol) + eol;
    const enc = encodeTsvText(text, eff.encoding, { bom: eff.bom }); enc.lossy.forEach((c?: any) => lossy.add(c));
    files.push({ name: prefix + name + (delimiter === '\t' ? '.txt' : delimiter === ',' ? '.csv' : '.txt'), text, bytes: enc.bytes, table: name, rows: t.rows.length });
  }
  if (lossy.size && !eff.pinned) { // the default would lose text: write UTF-8 (no BOM, like Spider) and say so
    warnings.push('cp1252 cannot hold ' + [...lossy].slice(0, 8).join(' ') + ': the tables are written in UTF-8 instead (Spider reads the system code page; choose cp1252 to force it)');
    lossy.clear();
    for (const f of files) f.bytes = encodeTsvText(f.text, 'utf-8', { bom: false }).bytes;
  }
  if (lossy.size) warnings.push('cp1252 cannot hold ' + [...lossy].slice(0, 8).join(' ') + ': written as ?');
  // an unknown table file makes CREATEPROJFILE stop with a critical error (Spider-Scheduling-Options 1): name it, the planner decides
  const unknownTables = Object.keys(tables).filter((n?: any) => !tableInfo(n) && !FEATURE_TABLE.test(n));
  for (const n of unknownTables) warnings.push('Table ' + n + ' is not a Spider table: CREATEPROJFILE stops at an unknown table file, so remove ' + prefix + n + ' from the folder before loading it in Spider.');
  return { files, tables: outTables, report: { source, patched, empty, lossy: [...lossy], unknownTables, warnings, order, delimiter, prefix } };
}

/** the files of an export as one .zip (Uint8Array) */
export const tsvZip = (files?: any) => zipSync(Object.fromEntries(files.map((f?: any) => [f.name, f.bytes])), { level: 6 });

/** cells that differ between two table sets (by table, row position and column name); extra / missing tables count as one each */
export function diffTables(a?: any, b?: any) {
  const out: any[] = []; let cells = 0;
  for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[name], y = b[name];
    if (!x || !y) { out.push({ table: name, kind: !x ? 'extra' : 'missing' }); cells++; continue; }
    if (x.fields.join('\t') !== y.fields.join('\t')) { out.push({ table: name, kind: 'header' }); cells++; }
    const n = Math.max(x.rows.length, y.rows.length);
    for (let i = 0; i < n; i++) for (let j = 0; j < Math.max(x.fields.length, y.fields.length); j++) { const p = (x.rows[i] || [])[j] ?? null, q = (y.rows[i] || [])[j] ?? null; if (p !== q) { cells++; if (out.length < 60) out.push({ table: name, row: i + 1, column: x.fields[j] || y.fields[j], was: p, now: q }); } }
  }
  return { cells, rows: out };
}
export const tsvBytesOf = (files?: any) => files.map((f?: any) => ({ name: f.name, bytes: f.bytes }));
