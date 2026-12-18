// One reader dispatch for every schedule file (header import state/io.js, chat attach, Compare, Portfolio; the import wizard reuses
// detectFormat and readWorkbook; the drop toast reuses detectFormat). detectFormat is the one sniffer, READERS the one reader per format.
// Throws an Error with a plain-language message; a workbook with no known layout throws ImportError NO_TASK_TABLE (io/importError.js)
// with detail { buf, sheet }, so a caller can map its columns (AI mapping, the wizard's column mapper). Callers branch on the code, never
// on the message. PSPLIB .sm text is returned as { kind: 'SM', text } for the caller's own loader.
import { decodeXERBytesWithInfo, xerToProject, writeXER } from './xer.js';
import { applyW4Import } from './p6Memo.js';
import { p6xmlToProject } from './p6xml.js';
import { mspxmlToProject, isMSPXML } from './mspxml.js';
import { mppToProject, isOleCompound } from './mpp.js';
import { xmlProblem, noActivities } from './importCheck.js';
import { guardUpload } from './uploadGuard.js';
import { spiderToProject } from './spider.js';
import { isSprj, sprjToSpiderJSON } from './sprj.js';
import { readGanttWorkbook, ganttToProject, taskSheetToProject, csvToWorkbook } from './xlsxGantt.js';
import { importWithTemplates } from './xlsxTemplates.js';
import { listFromWorkbook } from './activityList.js';
import { IMPORT_CODES, isImportError } from './importError.js';
import { tr } from '../i18n/index.js';
import { isRecipeMatrix, parseRecipeMatrix, recipeProject, recipeWorkbook, csvRows } from '../analysis/alice/recipeMatrix.js';
import { isSlvBytes, decodeSlvDocument } from './slvFormat.js';
import { isYrmBytes, isYrmObject, yrmToProject } from './yrmFormat.js';
import { isUniversalXlsxWorkbook, parseUniversalXlsxWorkbook } from './xlsxUniversal.js';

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
  if (none) throw new Error(none);
  meta = meta || {};
  if (kind === 'XLSX') meta.sheetNames = meta.sheetNames || [meta.sheetName];
  return { kind, project, meta, xerText: null, ...extra };
}

function readXml(bytes) {
  // P6 XML or MS Project XML: mapped onto XER tables, so parity and write-back read it like an XER (F04)
  let text, encInfo = { encoding: 'utf-8', fallback: false, replacementChars: 0 };
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch (_) {
    text = new TextDecoder('windows-1252').decode(bytes).replace(/^\uFEFF/, '');
    encInfo = { encoding: 'windows-1252', fallback: true, replacementChars: (text.match(/\uFFFD/g) || []).length };
  }
  const bad = xmlProblem(text);
  if (bad) throw new Error(bad);
  const msp = isMSPXML(text.slice(0, 4096));
  const { project, meta, px } = msp ? mspxmlToProject(text, {}) : p6xmlToProject(text, {});
  if (encInfo.fallback) {
    meta.encoding = encInfo;
    (meta.warnings ||= []).unshift(`File was not valid UTF-8; decoded using ${encInfo.encoding}` + (encInfo.replacementChars ? ` (${encInfo.replacementChars} unrecognized character(s) replaced)` : ''));
  }
  return [msp ? 'MSPXML' : 'P6XML', { project, meta }, { xerText: writeXER(px) }];
}

// one reader per format: (bytes, buf, opts) -> [kind, { project, meta }, extra fields of the result]
const READERS = {
  SLV: (bytes) => { const r = decodeSlvDocument(bytes); return ['SLV', { project: r.project, meta: r.meta }, { slvDoc: r.doc }]; },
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
      const j = sprjToSpiderJSON(bytes, { name: opts.name || '' });
      if (j._decoder.status === 'ERROR') throw new Error('Spider .sprj not read: ' + j._decoder.errors.join('; '));
      const r = spiderToProject(j, {});
      (r.meta.warnings ||= []).push(...j._decoder.warnings); // what the .sprj reader could not read shows with the other import warnings
      return ['SPJ', r, {}];
    }
    const text = new TextDecoder('utf-8').decode(bytes);
    let obj; try { obj = JSON.parse(text); } catch (e) { throw new Error(tr('parity.import_json_malformed', { detail: e.message })); }
    if (isYrmObject(obj)) return ['YRM', yrmToProject(obj, { name: opts.name || '', today: opts.today || localToday() }), {}];
    if (!obj || !Array.isArray(obj.activities)) throw new Error('JSON has no "activities" array (expected a Spider Project export)');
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
