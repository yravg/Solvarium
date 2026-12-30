// One reader dispatch for every schedule file (header import state/io.js, chat attach, Compare, Portfolio; the import wizard reuses
// detectFormat and readWorkbook; the drop toast reuses detectFormat). detectFormat is the one sniffer, READERS the one reader per format.
// Throws an Error with a plain-language message; a workbook with no known layout throws ImportError NO_TASK_TABLE (io/importError.js)
// with detail { buf, sheet }, so a caller can map its columns (AI mapping, the wizard's column mapper). Callers branch on the code, never
// on the message. PSPLIB .sm text is returned as { kind: 'SM', text } for the caller's own loader.
import { decodeXERBytesWithInfo, xerToProject, writeXER } from './xer.js';
import { applyW4Import } from './p6Memo.ts';
import { p6xmlToProject } from './p6xml.ts';
import { mspxmlToProject, isMSPXML } from './mspxml.ts';
import { mppToProject, isOleCompound } from './mpp.ts';
import { xmlProblem, noActivities } from './importCheck.ts';
import { guardUpload } from './uploadGuard.js';
import { spiderToProject } from './spider.js';
import { attachViewSource, structureOnly } from './spiderViewSource.ts';
import { isSprj, sprjToSpiderJSON } from './sprj.js';
import { readGanttWorkbook, ganttToProject, taskSheetToProject, csvToWorkbook } from './xlsxGantt.js';
import { importWithTemplates } from './xlsxTemplates.ts';
import { listFromWorkbook } from './activityList.ts';
import { IMPORT_CODES, isImportError } from './importError.ts';
import { tr } from '../i18n/index.js';
import { isRecipeMatrix, parseRecipeMatrix, recipeProject, recipeWorkbook, csvRows } from '../analysis/alice/recipeMatrix.ts';
import { isSlvBytes, decodeSlvDocument } from './slvFormat.js';
import { isYrmBytes, isYrmObject, yrmToProject } from './yrmFormat.ts';
import { isUniversalXlsxWorkbook, parseUniversalXlsxWorkbook } from './xlsxUniversal.js';
import { isIfcScheduleBytes, importIfc43ToProject } from './ifc43Adapter.ts';
import { engineApi } from '../engine/engineApi.js';

/** the local calendar day as ISO (the start of an activity list with no start of its own) */
export const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const extOf = (name) => (String(name || '').match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();

/**
 * The format of a file from its name and first bytes (no parsing).
 * @returns {{ kind: 'SLV'|'YRM'|'XLSX'|'CSV'|'XER'|'MSPXML'|'P6XML'|'SPJ'|'MPP'|'SM', ext: string }}
 */
export function detectFormat(bytes, name = '') {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0), ext = extOf(name);
  const head = new TextDecoder('latin1').decode(b.subarray(0, 4096)).replace(/^\xEF\xBB\xBF/, '').trimStart(); // a UTF-8 BOM read as latin1
  let kind;
  if (isSlvBytes(b, name) || ext === 'slv') kind = 'SLV';
  else if (isIfcScheduleBytes(b, name)) kind = 'IFC';
  else if (isSprj(b)) kind = 'SPJ'; // Spider native binary: READERS.SPJ turns it into the Spider JSON shape first
  else if ((b[0] === 0x50 && b[1] === 0x4B) || ext === 'xlsx' || ext === 'xlsm') kind = 'XLSX';
  else if (ext === 'csv') kind = 'CSV';
  else if (head.startsWith('ERMHDR') || ext === 'xer') kind = 'XER';
  else if (head.startsWith('<') || ext === 'xml' || ext === 'p6xml') kind = isMSPXML(head) ? 'MSPXML' : 'P6XML';
  else if (ext === 'mpp' || isOleCompound(b)) kind = 'MPP';
  else if (ext === 'yrm' || ((head.startsWith('{') || ext === 'json') && isYrmBytes(b, name))) kind = 'YRM';
  else if (head.startsWith('{') || head.startsWith('[') || ext === 'json') kind = 'SPJ';
  else kind = 'SM';
  return { kind, ext };
}

/**
 * The Excel cascade: a Gantt grid with a daily date header, else a task table (Task / Start / End), else the import templates, else an
 * activity list without dates (WF-T09, io/activityList.js: ID / name / duration / predecessors, day 0 = opts.listStart, else the file's
 * earliest start, else opts.today, else the local date).
 * buf: ArrayBuffer of an .xlsx (CSV already converted). opts: { sheet?, linkAcrossVessels?, learnedTemplates?, listStart?, today?, name? }.
 * -> { project, meta, layout: 'gantt' | 'tasks' | 'template' | 'list' }; no layout fits: throws ImportError NO_TASK_TABLE, detail { buf, sheet };
 * a list whose every row is refused throws an Error naming the reasons.
 */
export function readWorkbook(buf, opts = {}) {
  if (!opts.sheet && isUniversalXlsxWorkbook(buf)) {
    const u = parseUniversalXlsxWorkbook(buf);
    if (u.ok) return { project: u.project, meta: u.meta, sheets: u.sheets, layout: 'universal' };
  }
  const rm = !opts.sheet && recipeWorkbook(buf); // ALICE Recipe Matrix (Recipes + Resource pool sheets): G1, docs/roadmap/alice-parity.md
  if (rm) return { ...recipeProject(parseRecipeMatrix(rm.recipes, rm.pool), { name: rm.sheetName }), layout: 'recipes' };
  const so = opts.sheet ? { sheet: opts.sheet } : {};
  let gantt = null;
  try { gantt = readGanttWorkbook(buf, so); } catch (err) { if (!isImportError(err, IMPORT_CODES.NO_DATE_HEADER)) throw err; }
  if (gantt) return { ...ganttToProject(gantt, { linkAcrossVessels: !!opts.linkAcrossVessels }), layout: 'gantt' };
  try { return { ...taskSheetToProject(buf, so), layout: 'tasks' }; }
  catch (err) {
    if (!isImportError(err, IMPORT_CODES.NO_TASK_TABLE)) throw err;
    const t = importWithTemplates(buf, so, opts.learnedTemplates || []);
    if (t) return { ...t, layout: 'template' };
    const L = listFromWorkbook(buf, { sheet: opts.sheet, start: opts.listStart, today: opts.today || localToday(), name: opts.name });
    if (L.ok) return { ...L.value, layout: 'list' };
    if (L.code === 'NO_ROWS') throw new Error(L.error);
    err.detail = { buf, sheet: opts.sheet || null }; throw err;
  }
}

/** The common tail of every read: a workbook lists its sheet names, a project with nothing to schedule is refused. */
export function completeRead(kind, { project, meta }, extra = {}) {
  const none = noActivities(project);
  if (none && !(kind === 'SPJ' && extra.structureOnly === true)) throw new Error(none);
  meta = meta || {};
  if (kind === 'XLSX') meta.sheetNames = meta.sheetNames || [meta.sheetName];
  return { kind, project, meta, xerText: null, ...extra };
}

function readXml(bytes) {
  const encInfo = decodeXERBytesWithInfo(bytes);
  const text = encInfo.text.replace(/^\uFEFF/, '');
  const bad = xmlProblem(text);
  if (bad) throw new Error(bad);
  const msp = isMSPXML(text.slice(0, 4096));
  const { project, meta, px } = msp ? mspxmlToProject(text, {}) : p6xmlToProject(text, {});
  if (encInfo.fallback) {
    meta.encoding = { encoding: encInfo.encoding, fallback: true, replacementChars: encInfo.replacementChars };
    (meta.warnings ||= []).unshift(`File was not valid UTF-8; decoded using ${encInfo.encoding}` + (encInfo.replacementChars ? ` (${encInfo.replacementChars} unrecognized character(s) replaced)` : ''));
  }
  return [msp ? 'MSPXML' : 'P6XML', { project, meta }, { xerText: writeXER(px) }];
}

function sprjDiagnosticsFallback(j) {
  const diags = [];
  const dec = (j && j._decoder) || {};
  const tables = (dec.tables || []);
  const hasCals = Array.isArray(j.calendars) && j.calendars.length > 0;
  if (!hasCals) {
    diags.push({
      severity: 'warning', code: 'SPRJ_MISSING_CALENDARS', table: 'calendars',
      message: 'No calendars table (kind 116) found; defaulting to Mon-Fri 8h/day.',
      suggestion: 'Open Calendars (F05) or Activity Inspector to assign the intended working calendar.',
    });
  }
  for (const t of tables) {
    if (t && t.n != null && t.records != null && t.records !== t.n) {
      diags.push({
        severity: 'warning', code: 'SPRJ_COUNT_MISMATCH', table: t.key || `kind_${t.kind}`,
        message: `Table ${t.key || `kind_${t.kind}`} declared ${t.n} record(s) but segmented ${t.records}.`,
        suggestion: 'The .sprj file may be truncated; re-save the project in SDPM Layout and re-import.',
      });
    }
  }
  for (const w of dec.warnings || []) {
    if (/end of the last record not located/i.test(w)) {
      diags.push({
        severity: 'warning', code: 'SPRJ_LAST_RECORD_TRUNCATED', table: null,
        message: w,
        suggestion: 'Check the last item\'s links or assignments in Gantt and re-save in SDPM Layout if incomplete.',
      });
    }
  }
  return diags;
}

// one reader per format: (bytes, buf, opts) -> [kind, { project, meta }, extra fields of the result]
const READERS = {
  SLV: (bytes) => { const r = decodeSlvDocument(bytes); return ['SLV', { project: r.project, meta: r.meta }, { slvDoc: r.doc }]; },
  IFC: (bytes, buf, opts) => { const r = importIfc43ToProject(bytes, { name: opts.name || '' }); return ['IFC', { project: r.project, meta: r.meta }, {}]; },
  YRM: (bytes, buf, opts) => ['YRM', yrmToProject(bytes, { name: opts.name || '', today: opts.today || localToday() }), {}],
  XLSX: (bytes, buf, opts) => { const { layout, ...r } = readWorkbook(buf, opts); return ['XLSX', r, { buf, layout }]; },
  CSV: (bytes, buf, opts) => {
    const rows = csvRows(bytes);
    if (isRecipeMatrix(rows[0])) return ['XLSX', recipeProject(parseRecipeMatrix(rows, []), { name: opts.name || 'Recipe Matrix' }), { buf: csvToWorkbook(buf), layout: 'recipes' }];
    return READERS.XLSX(bytes, csvToWorkbook(buf), opts);
  },
  XER: (bytes, buf, opts) => { const encInfo = decodeXERBytesWithInfo(bytes); const xerText = encInfo.text; return ['XER', applyW4Import(xerToProject(xerText, { ...(opts.projId != null ? { projId: opts.projId } : {}), encodingInfo: encInfo }), xerText), { xerText }]; },
  P6XML: readXml, MSPXML: readXml,
  MPP: (bytes, buf, opts) => ['MPP', mppToProject(bytes, { name: opts.name || '' }), {}],
  SPJ: (bytes, buf, opts) => {
    if (isSprj(bytes)) {
      if (bytes.length < 64) throw new Error('Spider .sprj not read: file is truncated or incomplete');
      let j;
      try { j = sprjToSpiderJSON(bytes, { name: opts.name || '' }); }
      catch (e) { throw new Error('Spider .sprj not read: ' + (e && e.message || String(e))); }
      if (j._decoder.status === 'ERROR' && !structureOnly(j)) throw new Error('Spider .sprj not read: ' + j._decoder.errors.join('; '));
      const r = spiderToProject(j, {});
      attachViewSource(bytes, j, r.project);
      const rv = engineApi.validateSprj(bytes, 'windows-1252');
      const diags = rv && Array.isArray(rv.diagnostics) ? rv.diagnostics : sprjDiagnosticsFallback(j);
      r.meta.diagnostics = [...(r.meta.diagnostics || []), ...diags];
      const warns = (r.meta.warnings ||= []);
      for (const w of j._decoder.warnings) if (!warns.includes(w)) warns.push(w);
      const surfaceCodes = new Set(['SPRJ_COUNT_MISMATCH', 'SPRJ_LAST_RECORD_TRUNCATED', 'SPRJ_MISSING_CALENDARS', 'SPRJ_UNKNOWN_TABLE_PRESERVED', 'SPRJ_UNSUPPORTED_FEATURE', 'SPRJ_ENCODING_REPLACEMENT']);
      for (const d of diags) {
        if (surfaceCodes.has(d.code) && !warns.includes(d.message)) warns.push(d.message);
      }
      const encDiag = diags.find(d => d.code === 'SPRJ_ENCODING_REPLACEMENT');
      r.meta.encoding = { encoding: 'windows-1252', fallback: !!encDiag, replacementChars: encDiag ? 1 : 0 };
      return ['SPJ', r, structureOnly(j) ? { structureOnly: true } : {}];
    }
    const text = new TextDecoder('utf-8').decode(bytes);
    let obj; try { obj = JSON.parse(text); } catch (e) { throw new Error(tr('parity.import_json_malformed', { detail: e.message })); }
    if (isYrmObject(obj)) return ['YRM', yrmToProject(obj, { name: opts.name || '', today: opts.today || localToday() }), {}];
    if (!obj || !Array.isArray(obj.activities)) throw new Error('JSON has no "activities" array (expected an SDPM Layout export)');
    return ['SPJ', spiderToProject(obj, {}), {}];
  },
};

/**
 * buf: ArrayBuffer of the file. opts: { sheet?, linkAcrossVessels?, learnedTemplates?, projId? }.
 * -> { kind: 'SLV'|'YRM'|'XLSX'|'XER'|'MSPXML'|'P6XML'|'SPJ', project, meta, xerText, buf? (the workbook read, CSV converted), layout? }
 *    or { kind: 'SM', text }.
 */
export function readSchedule(buf, name = '', opts = {}) {
  const bytes = new Uint8Array(buf);
  if (!isSlvBytes(bytes, name)) {
    const pre = guardUpload(bytes, name);
    if (pre) throw new Error(pre);
  }
  const { kind } = detectFormat(bytes, name);
  if (kind === 'SM') return { kind: 'SM', text: new TextDecoder('utf-8').decode(bytes) };
  const [k, read, extra] = READERS[kind](bytes, buf, { ...opts, name });
  return completeRead(k, read, extra);
}
