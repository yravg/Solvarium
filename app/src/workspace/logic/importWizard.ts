// F16 Import wizard: one read of a schedule file (or a set of table files) that reports everything before anything is loaded: the format and
// encoding detected, the counts, the project to open in a multi-project file, a dry-run report per table (created / mapped / dropped / warnings),
// the validator findings (blank and duplicate codes, unparsable dates with the source row, unknown enumeration strings, unsupported link types,
// size / extension / renamed executables), what is carried but not scheduled and what is lost, and the column mapping of a spreadsheet.
// Then `loadImport` puts the project into the app the way the existing import does and `undoImport` restores the previous state (project, Spider
// source, undo step). Reuses the readers in src/io (no second parser). Pure except loadImport / undoImport, which take the app.
import { guardUpload, sizeProblem } from '../../io/uploadGuard.ts';
import { decodeXERBytes, parseXER, xerToProject, parseP6Date, writeXER, CSTR_ENGINE } from '../../io/xer.js';
import { applyW4Import } from '../../io/p6Memo.ts';
import { mspxmlToProject, isMSPXML } from '../../io/mspxml.ts';
import { mppToProject } from '../../io/mpp.ts';
import { p6xmlToProject } from '../../io/p6xml.ts';
import { xmlProblem, noActivities } from '../../io/importCheck.ts';
import { spiderToProject, parseSpiderDate } from '../../io/spider.js';
import { isYrmObject, yrmToProject } from '../../io/yrmFormat.ts';
import { listWorkbookSheets, csvToWorkbook } from '../../io/xlsxGantt.js';
import { applyTemplate, normHeader } from '../../io/xlsxTemplates.ts';
import { readWorkbook, detectFormat } from '../../io/readSchedule.js';
import { IMPORT_CODES, isImportError } from '../../io/importError.ts';
import { sampleSheet, templateFromAi } from '../../io/xlsxAiMap.ts';
import { readTsvSet, decodeTsvBytes, splitTableFiles } from './spiderTsv.ts';
import { TABLE_JSON } from './spiderSchema.ts';
import { readerGrid, learnedMapping } from './importMapping.ts';

export const FORMAT_LABEL = { SLV: 'Solvarium (.slv)', YRM: 'Milestonium (.yrm)', XER: 'Primavera XER', P6XML: 'P6 XML', MSPXML: 'MS Project XML', MPP: 'Microsoft Project (.mpp)', SPJ: 'Spider JSON', JSONT: 'JSON (tables as arrays)', XLSX: 'Excel', TSV: 'Spider tables (tab-text)', SM: 'PSPLIB .sm' };
const KNOWN = { task_type: ['TT_Task', 'TT_Rsrc', 'TT_LOE', 'TT_Mile', 'TT_FinMile', 'TT_WBS'], status_code: ['TK_NotStart', 'TK_Active', 'TK_Complete'], pred_type: ['PR_FS', 'PR_SS', 'PR_FF', 'PR_SF'] };
const SPIDER_ENUM = { DPH: ['Duration', 'Productivity', 'Milestone', 'Hammock', 'Switch', 'Trigger'], TypeSF: ['Finish-Start', 'Start-Start', 'Finish-Finish', 'Start-Finish'], LagType: ['Time', 'Volume'], LagUnit: ['Hour', 'Day', '% of volume', 'Unit of volume'] };
const SPIDER_DATES = ['Start', 'Fin', 'AsapStart', 'AsapFin', 'AlapStart', 'AlapFin', 'StartDir', 'FinDir'];
const XER_READ = new Set(['CALENDAR', 'PROJECT', 'PROJWBS', 'RSRC', 'RSRCRATE', 'SCHEDOPTIONS', 'TASK', 'TASKPRED', 'TASKRSRC', 'CURRTYPE', 'UDFTYPE', 'UDFVALUE', 'ACTVTYPE', 'ACTVCODE', 'TASKACTV']);
const CARRIED_XER = new Set(['UDFTYPE', 'UDFVALUE', 'ACTVTYPE', 'ACTVCODE', 'TASKACTV']);
const ext = (name?: any) => ((/\.([^.\\/]+)$/.exec(name) || [])[1] || '').toLowerCase();

// ---------------------------------------------------------------- guard and detection
/** a reason to refuse the file before any reader runs, or null: size, unknown extension, content that does not fit the extension, a renamed executable */
export function guardFile(bytes?: any, name?: any) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0x4D && b[1] === 0x5A) return name + ' is an executable program (MZ header) with a document name: refused.';
  if (b[0] === 0x7F && b[1] === 0x45 && b[2] === 0x4C && b[3] === 0x46) return name + ' is an executable program (ELF header): refused.';
  const bom16 = (b[0] === 0xFF && b[1] === 0xFE) || (b[0] === 0xFE && b[1] === 0xFF);
  if (bom16 && ['txt', 'tsv', 'csv'].includes(ext(name))) return sizeProblem(b.length); // UTF-16 text has NUL bytes: the text signature check does not apply
  return guardUpload(b, name);
}
const KNOWN_EXT = new Set(['slv', 'yrm', 'xer', 'xml', 'p6xml', 'mpp', 'json', 'xlsx', 'xlsm', 'sm', 'txt', 'tsv', 'csv', 'zip']);
/** the checks run before any reader (F16 "File checks before parsing"): -> [{ id: 'size' | 'ext' | 'sig', ok, value }]; a failing one says why in `value` */
export function fileChecks(bytes?: any, name?: any) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), e = ext(name), kb = Math.max(1, Math.round(b.length / 1024));
  const big = sizeProblem(b.length), known = KNOWN_EXT.has(e), refusal = big || !known ? null : guardFile(b, name);
  return [
    { id: 'size', ok: !big, value: kb + ' KB · limit 50 MB' + (big ? ': ' + big : '') },
    { id: 'ext', ok: known, value: e ? '.' + e + (known ? ' · known' : ' · not a known extension') : 'no extension' },
    { id: 'sig', ok: !refusal && known && !big, value: refusal ? (/executable/i.test(refusal) ? 'executable signature, renamed' : String(refusal)) : !known || big ? 'not checked' : sniff(b, name) === 'XER' ? 'ERMHDR matches .xer' : 'content matches .' + e },
  ];
}
/** kind of one file from its name and first bytes (no parsing): 'SLV' | 'XER' | 'XML' | 'JSON' | 'XLSX' | 'TEXT' | null */
export function sniff(bytes?: any, name?: any) {
  return WIZARD_KIND[detectFormat(bytes, name).kind]; // the one sniffer (io/readSchedule.js), in the wizard's coarser kinds
}
const WIZARD_KIND = { SLV: 'SLV', YRM: 'JSON', XLSX: 'XLSX', XER: 'XER', P6XML: 'XML', MSPXML: 'XML', MPP: 'MPP', SPJ: 'JSON', CSV: 'TEXT', SM: 'TEXT' };
const isSM = (text?: any) => /^\s*\*{20,}/.test(text) || /file with basedata|jobs \(incl\./.test(text.slice(0, 2000));
// a Spider table file named without its table suffix: a tab-separated header of Spider field codes (oper Code + DPH / DurPlan / VolPlan, link PredCode + SuccCode, assign OperCode + ResCode)
const spiderHeader = (text?: any) => {
  const h = new Set(String(text).split(/\r?\n/, 1)[0].split('\t').map((s?: any) => s.trim()));
  return h.size > 1 && ((h.has('Code') && ['DPH', 'DurPlan', 'VolPlan'].some((k?: any) => h.has(k))) || (h.has('PredCode') && h.has('SuccCode')) || (h.has('OperCode') && h.has('ResCode')));
};

// ---------------------------------------------------------------- the validator
const F = (code?: any, level?: any, text?: any, items?: any) => ({ code, level, text, count: items.length, items: items.slice(0, 50) });
const where = (table?: any, row?: any, column?: any, value?: any) => ({ where: table + ' row ' + row + (column ? ' column ' + column : ''), text: value == null ? '' : String(value) });

function xerFindings(px?: any, pid?: any) {
  const T = (n?: any) => (px.tables[n] && px.tables[n].rows) || [], out: any[] = [];
  const tasks = T('TASK').map((r?: any, i?: any) => ({ r, row: i + 1 })).filter((x?: any) => !pid || x.r.proj_id === pid);
  const blank = tasks.filter((x?: any) => !String(x.r.task_code || '').trim());
  if (blank.length) out.push(F('blank-code', 'warning', 'Activities without a code: the task id is used', blank.map((x?: any) => where('TASK', x.row, 'task_code', x.r.task_name))));
  const seen = new Map<any, any>(), dup: any[] = [];
  for (const x of tasks) { const c = String(x.r.task_code || '').trim(); if (!c) continue; if (seen.has(c)) dup.push(where('TASK', x.row, 'task_code', c)); else seen.set(c, 1); }
  if (dup.length) out.push(F('dup-code', 'warning', 'Duplicate codes are made unique with ~2, ~3 ...', dup));
  const dateCols = ['target_start_date', 'target_end_date', 'act_start_date', 'act_end_date', 'early_start_date', 'early_end_date', 'late_start_date', 'late_end_date', 'cstr_date', 'restart_date', 'reend_date'];
  const badDate: any[] = [];
  for (const x of tasks) for (const c of dateCols) { const v = x.r[c]; if (v !== '' && v != null && !parseP6Date(v)) badDate.push(where('TASK', x.row, c, v)); }
  if (badDate.length) out.push(F('bad-date', 'error', 'Dates that cannot be read', badDate));
  for (const [col, list] of (Object.entries(KNOWN) as [string, any][])) {
    const table = col === 'pred_type' ? 'TASKPRED' : 'TASK', bad: any[] = [];
    T(table).forEach((r?: any, i?: any) => { const v = r[col]; if (v !== '' && v != null && !list.includes(v)) bad.push(where(table, i + 1, col, v)); });
    if (bad.length) out.push(F(col === 'pred_type' ? 'link-type' : 'unknown-enum', 'warning', col === 'pred_type' ? 'Unsupported link types (read as finish-to-start)' : 'Unknown ' + col + ' values', bad));
  }
  const cs: any[] = [], known = new Set(Object.keys(CSTR_ENGINE));
  T('TASK').forEach((r?: any, i?: any) => { if (r.cstr_type && !known.has(r.cstr_type)) cs.push(where('TASK', i + 1, 'cstr_type', r.cstr_type)); });
  if (cs.length) out.push(F('unknown-enum', 'warning', 'Unknown constraint types (left out)', cs));
  return out;
}
// the importer's date parser lets a month 13 roll over; the validator does not
const spiderDateOk = (v?: any) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2})/.exec(String(v).trim()); return !!m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31 && +m[4] < 25 && +m[5] < 60 && !!parseSpiderDate(v); };
function spiderFindings(sp?: any) {
  const out: any[] = [], rows = Array.isArray(sp.activities) ? sp.activities : [];
  const blank: any[] = [], dup: any[] = [], seen = new Set<any>(), bad: any[] = [], enums: any[] = [];
  rows.forEach((a?: any, i?: any) => {
    const c = String(a.Code ?? '').trim();
    if (!c) blank.push(where('oper', i + 1, 'Code', a.Name)); else if (seen.has(c)) dup.push(where('oper', i + 1, 'Code', c)); else seen.add(c);
    for (const k of SPIDER_DATES) { const v = a[k]; if (v !== '' && v != null && !spiderDateOk(v)) bad.push(where('oper', i + 1, k, v)); }
    const d = a.DPH; if (d !== '' && d != null && !SPIDER_ENUM.DPH.includes(d)) enums.push(where('oper', i + 1, 'DPH', d));
  });
  if (blank.length) out.push(F('blank-code', 'error', 'Activities without a code are skipped', blank));
  if (dup.length) out.push(F('dup-code', 'error', 'Duplicate activity codes (the first one is used)', dup));
  if (bad.length) out.push(F('bad-date', 'error', 'Dates that cannot be read', bad));
  const lk: any[] = []; (sp.links || []).forEach((l?: any, i?: any) => { for (const k of ['TypeSF', 'LagType', 'LagUnit']) { const v = l[k]; if (v !== '' && v != null && !(SPIDER_ENUM as Record<string, any>)[k].includes(v)) lk.push(where('link', i + 1, k, v)); } });
  if (enums.length) out.push(F('unknown-enum', 'warning', 'Unknown activity types', enums));
  if (lk.length) out.push(F('link-type', 'warning', 'Unsupported link types or lag units', lk));
  return out;
}

// ---------------------------------------------------------------- user data: UDFs, activity codes, MSP UIDs (carried, not scheduled)
/** XER-shaped tables -> { userFields, values: { activityId: { label: value } }, codeTypes, codes: { activityId: { type: short name } }, risks } or null */
export function xerUserData(px?: any, idOf: any = {}, pid: any = null) {
  const T = (n?: any) => (px.tables[n] && px.tables[n].rows) || [];
  const types = T('UDFTYPE').filter((t?: any) => !t.table_name || t.table_name === 'TASK');
  const label = new Map(types.map((t?: any) => [t.udf_type_id, t.udf_type_label || t.udf_type_name || t.udf_type_id]));
  const values: Record<string, any> = {}; let nv = 0;
  for (const v of T('UDFVALUE')) {
    const lab = label.get(v.udf_type_id), act = idOf[v.fk_id]; if (lab == null || act == null) continue;
    const val = v.udf_text || v.udf_number || v.udf_date || ''; if (val === '' || val == null) continue;
    (values[act] || (values[act] = {}))[(lab as any)] = String(val); nv++;
  }
  const ctype = new Map(T('ACTVTYPE').map((t?: any) => [t.actv_code_type_id, t.actv_code_type])), code = new Map(T('ACTVCODE').map((c?: any) => [c.actv_code_id, c]));
  // the values of each code type (short names), the unassigned ones too: the Codes tab of the inspector picks from them (GNT-013)
  const cvals = (id?: any) => T('ACTVCODE').filter((c?: any) => c.actv_code_type_id === id).map((c?: any) => c.short_name || c.actv_code_name || '').filter(Boolean);
  const descOf: Record<string, any> = {};
  for (const c of T('ACTVCODE')) {
    const name = ctype.get(c.actv_code_type_id) || c.actv_code_type_id;
    const short = c.short_name || c.actv_code_name || '';
    const desc = String(c.actv_code_name || '').trim();
    if (!name || !short || !desc) continue;
    (descOf[name] || (descOf[name] = {}))[short] = desc;
  }
  const codes: Record<string, any> = {}; let nc = 0;
  for (const r of T('TASKACTV')) {
    const act = idOf[r.task_id], c = code.get(r.actv_code_id); if (act == null || !c) continue;
    (codes[act] || (codes[act] = {}))[ctype.get(r.actv_code_type_id) || r.actv_code_type_id] = (c as any).short_name || (c as any).actv_code_name || ''; nc++;
  }
  // IMP-001: the P6 risk register (RISKTYPE / PROJRISK / TASKRISK) of the subject project, as text. P6 scores a risk with levels of its own
  // scoring matrix (pre_rsp_* / post_rsp_* hold ids of that matrix, which the XER does not carry), so no probability or impact is read.
  const rtype = new Map(T('RISKTYPE').map((t?: any) => [t.risk_type_id, t.risk_type || ''])), onRisk: Record<string, any> = {};
  for (const r of T('TASKRISK')) if (idOf[r.task_id] != null) (onRisk[r.risk_id] || (onRisk[r.risk_id] = [])).push(idOf[r.task_id]);
  const risks = T('PROJRISK').filter((r?: any) => r.risk_name && (pid == null || !r.proj_id || String(r.proj_id) === String(pid))).map((r?: any) => ({
    code: r.risk_code || r.risk_id, name: r.risk_name, type: rtype.get(r.risk_type_id) || '', status: r.status_code || '', response: r.response_text || '',
    text: [r.risk_desc || r.risk_descr, r.risk_cause, r.risk_effect, r.notes].filter(Boolean).join(' '), acts: onRisk[r.risk_id] || [] }));
  if (!nv && !nc && !risks.length) return null;
  return { v: 1, source: 'XER', userFields: types.map((t?: any) => ({ id: t.udf_type_id, label: label.get(t.udf_type_id), type: t.logical_data_type || '' })), values, codeTypes: [...ctype.entries()].map(([id, name]: any) => ({ id, name, values: cvals(id), ...(descOf[name] ? { desc: descOf[name] } : {}) })), codes, ...(risks.length ? { risks } : {}), counts: { udfValues: nv, activityCodes: nc, ...(risks.length ? { risks: risks.length } : {}) } };
}
/** MS Project XML tables -> the XER user data (extended attributes arrive as UDF tables, outline codes as activity codes) plus { uids: { activityId: UID } }, the task UID kept as the alternate key */
export function mspUserData(px?: any, idOf: any = {}) {
  const uids = Object.fromEntries((Object.entries(idOf) as [string, any][]).map(([uid, id]: any) => [id, uid])), ud = xerUserData(px, idOf) || { userFields: [], values: {}, codeTypes: [], codes: {}, counts: {} };
  return { ...ud, v: 1, source: 'MSP', uids, counts: { ...ud.counts, uids: Object.keys(uids).length } };
}

/** I-04: the UID problems of an MSP file, read from its task rows: tasks without a UID and UIDs that more than one task carries */
export function mspUidCheck(px?: any) {
  const rows = ((px.tables.TASK && px.tables.TASK.rows) || []), by = new Map<any, any>(), missing: any[] = [];
  for (const r of rows) { if (r.task_id === '') missing.push({ id: r.task_code, name: r.task_name }); else (by.get(r.task_id) || by.set(r.task_id, []).get(r.task_id)).push(r.task_name); }
  return { missing, dups: [...by].filter(([, n]: any) => n.length > 1).map(([uid, names]: any) => ({ uid, names })) };
}
/** I-04: the task count of an MSP XML file for the "Reading ..." line, or null when the bytes are no MSP XML */
export function mspReading(bytes?: any) {
  return isMSPXML(new TextDecoder('utf-8').decode(bytes.subarray(0, 4096))) ? (new TextDecoder('utf-8').decode(bytes).match(/<Task>/g) || []).length : null;
}

// ---------------------------------------------------------------- Excel mapping
const GUESS = { id: /^(activity )?(id|code)$|^task id$|^wbs$/, name: /(activity|task) (name|description)$|^name$|^description$|^task$/, duration: /duration|^dur$/, start: /^(early |planned |baseline )?start( date)?$/, finish: /^(early |planned |baseline )?(finish|end)( date)?$/, float: /float|slack/, progress: /complete|progress/ };
export const MAP_FIELDS = ['id', 'name', 'duration', 'start', 'finish', 'float', 'progress'];
/** header row of the sampled sheet -> { field: header text } guessed from the header names */
export function guessMapping(sample?: any) {
  const heads = sample && sample.rows && sample.rows[0] ? sample.rows[0].filter(Boolean) : [], out: Record<string, any> = {};
  for (const f of MAP_FIELDS) { const h = heads.find((x?: any) => (GUESS as Record<string, any>)[f].test(normHeader(x)) && !(Object.values(out) as any[]).includes(x)); if (h) out[f] = h; }
  return out;
}
/** a mapping { field: header } -> a template for applyTemplate / saveLearned, or { error } */
export const mappingTemplate = (mapping?: any, sample?: any, indentWbs = false) => templateFromAi({ columns: Object.fromEntries((Object.entries(mapping) as [string, any][]).filter(([, v]: any) => v)), indentWbs, note: 'mapped in the import wizard' }, sample);

// ---------------------------------------------------------------- read
const tableRows = (px?: any, pid?: any) => {
  const T = (n?: any) => (px.tables[n] && px.tables[n].rows) || [];
  const tasks = T('TASK').filter((r?: any) => !pid || r.proj_id === pid);
  return { tasks, preds: T('TASKPRED').filter((r?: any) => !pid || r.proj_id === pid), rsrc: T('RSRC'), asg: T('TASKRSRC').filter((r?: any) => !pid || r.proj_id === pid), cal: T('CALENDAR'), wbs: T('PROJWBS').filter((r?: any) => !pid || r.proj_id === pid) };
};
const linkCount = (p?: any) => p.activities.reduce((n?: any, a?: any) => n + (a.preds || []).length, 0);
const asgCount = (p?: any) => p.activities.reduce((n?: any, a?: any) => n + (Object.values(a.req || {}) as any[]).filter((v?: any) => v > 0).length, 0);

function xerLike(A?: any, px?: any, project?: any, meta?: any, userData?: any) {
  const pid = meta.projId != null ? String(meta.projId) : null, t = tableRows(px, pid), rows: any[] = [];
  const nlinks = linkCount(project), lost: any[] = [], carried: any[] = [];
  rows.push({ table: 'TASK', read: t.tasks.length, created: project.activities.length, dropped: Math.max(0, t.tasks.length - project.activities.length), status: 'mapped' });
  rows.push({ table: 'TASKPRED', read: t.preds.length, created: nlinks, dropped: Math.max(0, t.preds.length - nlinks), status: 'mapped' });
  rows.push({ table: 'RSRC', read: t.rsrc.length, created: project.resources.length, dropped: Math.max(0, t.rsrc.length - project.resources.length), status: 'mapped' });
  rows.push({ table: 'TASKRSRC', read: t.asg.length, created: asgCount(project), dropped: Math.max(0, t.asg.length - asgCount(project)), status: 'mapped' });
  rows.push({ table: 'CALENDAR', read: t.cal.length, created: Object.keys(project.calendars || {}).length, dropped: Math.max(0, t.cal.length - Object.keys(project.calendars || {}).length), status: 'mapped' });
  rows.push({ table: 'PROJWBS', read: t.wbs.length, created: (meta.wbs && meta.wbs.length) || t.wbs.length, dropped: 0, status: 'mapped' });
  for (const [name, tb] of (Object.entries(px.tables) as [string, any][])) {
    const n = (tb.rows || []).length; if (!n || XER_READ.has(name) === true && !CARRIED_XER.has(name)) continue;
    if (CARRIED_XER.has(name)) { if (userData) carried.push({ text: name + ' (' + n + ' rows): kept as user fields and activity codes in the project, not scheduled' }); else lost.push({ text: name + ' (' + n + ' rows): not linked to a read activity' }); }
    else lost.push({ text: name + ' (' + n + ' rows): not read by Solvarium' });
  }
  if (userData && userData.counts && userData.counts.uids) carried.push({ text: userData.counts.uids + ' MS Project UIDs kept as the alternate key of each activity' });
  if (userData && userData.source === 'MSP' && userData.counts.udfValues) carried.push({ text: userData.counts.udfValues + ' custom field values kept as user fields, not scheduled' });
  for (const u of meta.unmapped || []) lost.push({ text: 'not mapped: ' + u });
  A.tables = rows; A.carried = carried; A.lost = lost;
  const byType = meta.tasks && meta.tasks.byType || {};
  A.specifics = { taskTypes: byType, outlineLevels: meta.wbs ? meta.wbs.length : null };
}

/**
 * Read and analyse. input: { files: [{ name, bytes }] } (a spreadsheet, a schedule file, or several table files / a zip);
 * opts: { projId, sheet, mapping ({ field: header }), indentWbs, dateOrder, E, learned }.
 * -> the analysis object described at the top of this file (A.ok false = nothing can be imported, A.error says why)
 */
export function analyze(input?: any, opts: any = {}) {
  const files = input.files || [], first = files[0];
  const A = { ok: false, error: '', kind: null, label: '', name: first ? first.name : '', size: files.reduce((n?: any, f?: any) => n + f.bytes.length, 0), encoding: '', eol: '', findings: [], tables: [], carried: [], lost: [], projects: [], sheets: [], warnings: [], project: null, meta: null, xerText: null, raw: null, userData: null, counts: null, needsDateOrder: false, dateOrder: null, mapping: null, tsv: null };
  if (!first) { A.error = 'No file chosen.'; return A; }
  for (const f of files) { const g = guardFile(f.bytes, f.name); if (g) { A.error = g; (A as any).guard = g; return A; } }
  try {
    const bytes = first.bytes instanceof Uint8Array ? first.bytes : new Uint8Array(first.bytes), kind0 = sniff(bytes, first.name);
    if (kind0 === 'MPP') {
      const { project, meta } = mppToProject(bytes, { name: first.name });
      return finish(A, project, meta, { kind: 'MPP', label: FORMAT_LABEL.MPP, encoding: 'binary' });
    }
    const dec = kind0 === 'XLSX' ? { encoding: 'binary', eol: '' } : decodeTsvBytes(bytes);
    A.encoding = dec.encoding; A.eol = dec.eol;
    const tsvish = files.length > 1 || /\.zip$/i.test(first.name) || (kind0 === 'TEXT' && splitTableFiles(files.map((f?: any) => f.name)).files.some((x?: any) => x.table === 'oper'));
    if (tsvish || (kind0 === 'TEXT' && spiderHeader((dec as any).text || ''))) return analyzeTsv(A, files, opts);
    if (kind0 === 'TEXT' && isSM((dec as any).text || '')) return analyzeSm(A, first, dec, opts);
    if (kind0 === 'TEXT') return analyzeXlsx(A, first, csvToWorkbook(bytes), opts); // review F116: a plain CSV / TXT table: the spreadsheet readers and the column mapper
    if (kind0 === 'XER') return analyzeXer(A, first, bytes, opts);
    if (kind0 === 'XML') return analyzeXml(A, first, bytes, opts);
    if (kind0 === 'JSON') return analyzeJson(A, first, bytes, dec, opts);
    return analyzeXlsx(A, first, bytes, opts);
  } catch (e: any) { A.ok = false; A.error = first.name + ': ' + ((e && e.message) || String(e)); return A; }
}

function finish(A?: any, project?: any, meta?: any, extra: any = {}) {
  const none = noActivities(project); if (none) { A.error = none; return A; }
  Object.assign(A, { ok: true, project, meta: meta || {} }, extra);
  A.counts = { activities: project.activities.length, links: linkCount(project), resources: project.resources.length, calendars: Object.keys(project.calendars || {}).length, dataDate: (meta && (meta.dataDate || meta.day0)) || '' };
  A.warnings = [...((meta && meta.warnings) || [])];
  return A;
}

function analyzeXer(A?: any, file?: any, bytes?: any, opts?: any) {
  const text = decodeXERBytes(bytes), px = parseXER(text);
  const { project, meta } = (applyW4Import(xerToProject(text, opts.projId != null ? { projId: opts.projId } : {}) as any, px) as any);
  A.kind = 'XER'; A.label = FORMAT_LABEL.XER;
  const pid = meta.projId != null ? String(meta.projId) : null;
  const userData = xerUserData(px, meta.taskIdMap || {}, pid);
  if (userData) project.ext = { ...(project.ext || {}), F16: userData };
  A.findings = xerFindings(px, pid); A.userData = userData; A.projects = projectList(meta);
  xerLike(A, px, project, meta, userData);
  A.grid = readerGrid('XER', { tables: px.tables, userData });
  A.specifics = { ...A.specifics, xerVersion: meta.xerVersion };
  return finish(A, project, meta, { xerText: text });
}
function analyzeXml(A?: any, file?: any, bytes?: any, opts?: any) {
  const text = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, ''), bad = xmlProblem(text);
  if (bad) throw new Error(bad);
  const msp = isMSPXML(text.slice(0, 4096));
  A.kind = msp ? 'MSPXML' : 'P6XML'; A.label = (FORMAT_LABEL as Record<string, any>)[A.kind];
  const { project, meta, px } = msp ? mspxmlToProject(text, {}) : p6xmlToProject(text, opts.projId != null ? { projId: opts.projId } : {});
  const pid = meta.projId != null ? String(meta.projId) : null;
  const userData = msp ? mspUserData(px, meta.taskIdMap || {}) : xerUserData(px, meta.taskIdMap || {}, pid);
  if (userData) project.ext = { ...(project.ext || {}), F16: userData };
  A.findings = xerFindings(px, pid); A.userData = userData; A.projects = projectList(meta);
  xerLike(A, px, project, meta, userData);
  A.grid = readerGrid(A.kind, { tables: px.tables, userData });
  if (msp) A.uidCheck = mspUidCheck(px);
  if (msp) A.specifics = { ...A.specifics, uids: userData ? Object.keys((userData as any).uids).length : 0, lagUnit: 'tenths of a minute -> working days' };
  return finish(A, project, meta, { xerText: writeXER(px) });
}
function projectList(meta?: any) {
  const stub = new Set((meta.stubProjects || []).map((s?: any) => String(s.id))), subj = meta.otherSubjects ? new Set(meta.otherSubjects.map((s?: any) => String(s.id))) : null;
  return (meta.projects || []).filter((x?: any) => x.tasks > 0 && (String(x.id) === String(meta.projId) || (subj ? subj.has(String(x.id)) : !stub.has(String(x.id))))).map((x?: any) => ({ id: String(x.id), name: x.shortName || x.name || String(x.id), tasks: x.tasks, current: String(x.id) === String(meta.projId) }));
}
function analyzeYrm(A?: any, obj?: any, file?: any) {
  A.kind = 'YRM';
  A.label = FORMAT_LABEL.YRM;
  const { project, meta } = yrmToProject(obj, { name: file.name });
  const rawLanes = Array.isArray(obj.lanes) ? obj.lanes.length : 0;
  const rawItems = Array.isArray(obj.items) ? obj.items.length : 0;
  const nLinks = linkCount(project);
  A.tables = [
    { table: 'lanes', read: rawLanes, created: (project.wbsOrder || []).length || rawLanes, dropped: 0, status: 'mapped' },
    { table: 'items', read: rawItems, created: project.activities.length, dropped: Math.max(0, rawItems - project.activities.length), status: 'mapped' },
    { table: 'links', read: nLinks, created: nLinks, dropped: 0, status: 'mapped' },
    { table: 'resources', read: project.resources.length, created: project.resources.length, dropped: 0, status: 'mapped' },
    { table: 'calendars', read: Object.keys(project.calendars || {}).length, created: Object.keys(project.calendars || {}).length, dropped: 0, status: 'mapped' },
  ];
  A.carried = [{ text: 'Milestonium swimlane colors, theme style, baselines, and custom fields preserved in project.ext.YRM for lossless .yrm write-back' }];
  A.lost = [];
  A.findings = [];
  return finish(A, project, meta);
}
function analyzeJson(A?: any, file?: any, bytes?: any, dec?: any, opts?: any) {
  let obj: any; try { obj = JSON.parse(dec.text.replace(/^﻿/, '')); } catch (e: any) { throw new Error('the JSON is malformed: ' + e.message); }
  if (isYrmObject(obj)) return (analyzeYrm as any)(A, obj, file, opts);
  let sp = obj;
  if (obj && !Array.isArray(obj.activities) && Array.isArray(obj.oper)) { // our schema: the TSV tables as arrays
    sp = {}; for (const [table, key] of (Object.entries(TABLE_JSON) as [string, any][])) { const v = obj[table]; if (table === 'proj') sp.project = Array.isArray(v) ? v[0] || {} : v || {}; else if (Array.isArray(v)) sp[key] = v; }
    A.kind = 'JSONT';
  } else A.kind = 'SPJ';
  if (!sp || !Array.isArray(sp.activities)) throw new Error('JSON has no "activities" array (expected an SDPM Layout export, or tables as arrays with an "oper" array)');
  A.label = (FORMAT_LABEL as Record<string, any>)[A.kind];
  const { project, meta } = spiderToProject(sp, {});
  A.findings = spiderFindings(sp); A.grid = readerGrid(A.kind, { sp });
  const c = meta.counts || {}, kept = !!(project as any).spiderSource;
  A.tables = [
    { table: 'activities', read: c.rows, created: project.activities.length, dropped: Math.max(0, (c.rows || 0) - project.activities.length), status: 'mapped' },
    { table: 'links', read: c.linksInFile, created: linkCount(project), dropped: Math.max(0, (c.linksInFile || 0) - linkCount(project)), status: 'mapped' },
    { table: 'resources', read: (sp.resources || []).length, created: project.resources.length, dropped: Math.max(0, (sp.resources || []).length - project.resources.length), status: 'mapped' },
    { table: 'assigns', read: c.assigns, created: asgCount(project), dropped: Math.max(0, (c.assigns || 0) - asgCount(project)), status: 'mapped' },
    { table: 'calendars', read: (sp.calendars || []).length, created: Object.keys(project.calendars || {}).length, dropped: 0, status: 'mapped' },
  ];
  A.carried = kept ? [{ text: 'Spider source kept (' + ((project as any).spiderSource.kept || 'full') + '): the minute CPM, floats, drag and levelling read it, not scheduled by the day grid' }] : [];
  A.lost = (meta.skipped || []).length ? [{ text: (meta.skipped || []).length + ' activities (hammocks, switches, triggers) are scheduled by the Spider calculation only, not by the day grid' }] : [];
  if (!kept) A.lost.push({ text: 'The Spider source is too large to keep: float set and levelling are not available' });
  return finish(A, project, meta);
}
function analyzeTsv(A?: any, files?: any, opts?: any) {
  const r = readTsvSet(files.map((f?: any) => ({ name: f.name, bytes: f.bytes })), { dateOrder: opts.dateOrder });
  A.kind = 'TSV'; A.label = FORMAT_LABEL.TSV; A.tsv = r; if ((r as any).prefix) A.name = (r as any).prefix.replace(/[_\s-]+$/, '') + ' (tables)'; A.scan = (r as any).scan; A.dateOrder = (r as any).dateOrder || null;
  if ((r as any).encoding) { A.encoding = (r as any).encoding; A.eol = (r as any).eol; }
  if (!r.ok) { A.error = r.error; A.needsDateOrder = !!(r as any).needsDateOrder; return A; }
  const sp = (r as any).spJson;
  A.findings = spiderFindings(sp); A.grid = readerGrid('TSV', { sp });
  A.tables = r.report.rows.map((x?: any) => ({ table: x.table, read: x.rows, created: x.status === 'mapped' ? x.rows : 0, dropped: 0, status: x.status === 'mapped' ? 'mapped' : x.status === 'ignored' ? 'ignored' : 'carried' }));
  A.carried = [{ text: (r.report.counts.parked + r.report.counts.ignored) + ' parked tables kept as raw rows and written back unchanged' + (r.report.counts.ignored ? ' (' + r.report.counts.ignored + ' of them display / print tables, ignored)' : '') + ((r as any).kept ? '' : ' (not kept: over the carry limit)') }];
  A.lost = r.report.ignored.map((x?: any) => ({ text: x.file + ': ' + x.reason }));
  if (r.report.refs.total) A.findings.push(F('missing-ref', 'warning', 'Parked rows that name a code missing from its table', r.report.refs.rows.map((x?: any) => where(x.table, x.row, x.column, x.code))));
  return finish(A, (r as any).project, (r as any).meta, { dateOrder: (r as any).dateOrder });
}
function analyzeSm(A?: any, file?: any, dec?: any, opts?: any) {
  if (!opts.E) throw new Error('the PSPLIB reader needs the engine');
  opts.E.parseSM(dec.text);
  const project = opts.E.buildFromSMText(dec.text, file.name);
  A.kind = 'SM'; A.label = FORMAT_LABEL.SM;
  A.tables = [{ table: 'jobs', read: project.activities.length, created: project.activities.length, dropped: 0, status: 'mapped' }];
  return finish(A, project, { warnings: [] }, { raw: dec.text });
}
function analyzeXlsx(A?: any, file?: any, bytes?: any, opts?: any) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  A.kind = 'XLSX'; A.label = FORMAT_LABEL.XLSX;
  A.sheets = listWorkbookSheets(buf);
  const sheet = opts.sheet || (A.sheets.find((s?: any) => !s.hidden) || A.sheets[0] || {}).name;
  const sample = sheet ? sampleSheet(buf, sheet) : null;
  A.mapping = { sheet, headers: sample && sample.rows[0] ? sample.rows[0].filter(Boolean) : [], sample: sample ? sample.rows : [], guess: sample ? guessMapping(sample) : {}, learned: sample ? learnedMapping(opts.learned, sample.rows[0] || [], sample.fingerprint) : {}, applied: null, fields: MAP_FIELDS };
  const so = sheet ? { sheet } : {};
  let project: any, meta: any, via = '';
  if (opts.mapping) {
    const tpl = mappingTemplate(opts.mapping, sample, !!opts.indentWbs);
    if (tpl.error) throw new Error(tpl.error);
    const r = applyTemplate(tpl as any, buf, so); if (!r) throw new Error('The mapping found no dated activities in sheet ' + sheet + '.');
    ({ project, meta } = r); via = 'your column mapping'; A.mapping.applied = opts.mapping; A.mapping.template = tpl;
  } else {
    // the Excel cascade of the one reader dispatch (io/readSchedule.js readWorkbook); no known layout: the column mapper below
    let r: any;
    try { r = readWorkbook(buf, { ...so, learnedTemplates: opts.learned || [] }); }
    catch (err: any) { if (!isImportError(err, IMPORT_CODES.NO_TASK_TABLE)) throw err; A.error = 'No known layout in sheet "' + sheet + '": map the columns below.'; A.needsMapping = true; return A; }
    ({ project, meta } = r);
    via = r.layout === 'gantt' ? 'Gantt grid with a daily date header' : r.layout === 'tasks' ? 'task table (Task / Start / End)' : 'import template ' + ((meta.template && meta.template.id) || '');
  }
  meta.sheetNames = meta.sheetNames || [meta.sheetName];
  A.layout = via;
  const s = meta.importSummary || {};
  A.tables = [{ table: 'sheet ' + (meta.sheetName || sheet), read: s.rows != null ? s.rows : project.activities.length, created: project.activities.length, dropped: s.skippedNoDates || 0, status: 'mapped' }];
  A.lost = (meta.skipped || []).length ? [{ text: meta.skipped.length + ' rows skipped' }] : [];
  A.findings = [];
  if (s.skippedNoDates) A.findings.push(F('bad-date', 'warning', 'Rows without dates are skipped', Array.from({ length: Math.min(s.skippedNoDates, 50) }, (_?: any, i?: any) => ({ where: 'row ' + (i + 1), text: '' }))));
  return finish(A, project, meta, { raw: meta.taskSheet ? null : buf });
}

// ---------------------------------------------------------------- the findings that block an import (error level)
export const errorCount = (A?: any) => A.findings.filter((f?: any) => f.level === 'error').length;

// ---------------------------------------------------------------- load into the app, and undo
/** the app state an import replaces: project, schedule, Spider source, custom dataset record and the one-step undo */
export function captureAppState(app?: any) {
  return { _custom: app._custom, _customText: app._customText, _customName: app._customName, project: app.project, baseline: app.baseline, order: app.order, orderRule: app.orderRule, leveled: app.leveled, levelEvents: app.levelEvents,
    changeBaseline: app.changeBaseline, _undo: app._undo, scenarios: app.scenarios, activeScenarioId: app.activeScenarioId,
    st: { customName: app.state.customName, customKind: app.state.customKind, startDate: app.state.startDate, datasetKey: app.state.datasetKey, display: app.state.display, importPanel: app.state.importPanel, importSummary: app.state.importSummary, tab: app.state.tab } };
}
/** put the captured state back (project object, undo step and all), as it was before the import */
export function restoreAppState(app?: any, snap?: any) {
  app.stopLoop && app.stopLoop(); app._opt = null;
  Object.assign(app, { _custom: snap._custom, _customText: snap._customText, _customName: snap._customName, project: snap.project, baseline: snap.baseline, order: snap.order, orderRule: snap.orderRule, leveled: snap.leveled, levelEvents: snap.levelEvents,
    changeBaseline: snap.changeBaseline, _undo: snap._undo, scenarios: snap.scenarios, activeScenarioId: snap.activeScenarioId, _dragCache: {}, _critCache: null, _spDrag: null, _spStale: null, _spCpm: null, _draft: null });
  app.setState((s?: any) => ({ ...snap.st, tab: s.tab, editRev: (s.editRev || 0) + 1, convRev: (s.convRev || 0) + 1, selection: null, toast: null, draft: null, draftErrors: [], lastMove: null }));
  if (app.calcRestore) app.calcRestore();
  if (app.pushUpdate) app.pushUpdate('reset', 'Undo import', snap.project ? snap.project.name : '');
}
/** import the analysed file as the open project (the same path as the header import); returns the snapshot Undo import needs */
export function loadImport(app?: any, A?: any, o: any = {}) {
  if (!A || !A.ok) throw new Error('nothing to import');
  const snap = captureAppState(app);
  const raw = A.kind === 'SM' ? A.raw : A.kind === 'XLSX' && !A.meta.taskSheet ? A.raw : null;
  app.finishImport(A.kind === 'JSONT' ? 'SPJ' : A.kind === 'TSV' ? 'SPJ' : A.kind, A.name, A.project, A.meta, raw, { toProject: !!o.toProject });
  if (A.xerText && app._custom) app._custom.xer = A.xerText;
  return snap;
}
