// WF-T02: read a file handed to the chat as context for the turn, with the readers the repo already has: PDF text layer (io/pdfText.ts, unpdf
// loaded lazily), Word .docx (io/fieldDocx.js readDocx, safe unzip), e-mail .eml (here: headers + the text part), plain text, and workbooks
// (io/importTemplates.js grids through agent/fileRole.js sheetsOf). Nothing is imported and nothing is sent anywhere.
//
// Contract
//   readContextFile(bytes, name, { lastModified? }) -> Promise<{ ok: true, role, ref } | { ok: false, role, reason }>
//     WF-T13: a photo (.jpg / .jpeg / .png) -> ref { kind: 'photo', sheets: [], date: 'YYYY-MM-DD' | null, dateFrom: 'exif' | 'file' | null }
//     (io/exifDate.js, else the file's lastModified); the picture itself is never read
//     role: fileRole(name, { bytes }); reason: what failed AND the path that works (fileRole.refusal). A spreadsheet whose header looks like a
//     task table (role 'schedule') but reached here because the import could not open it is read as a table reference; an activity list is
//     refused with its import path; a schedule file (.xer, .xml ...) is refused: it imports.
//     ref (the chat reference shape of workspace/logic/chatRefs.js, plus kind / text / facts):
//       document:      { name, size, kind: 'document', sheets: [], text, pages, truncated, facts, ocr? }   ocr { confidence, lowPages }: a scan read by OCR
//       progress | table-context: { name, size, kind: 'progress' | 'table', sheets: [{ name, rows: [[text]] }] }
//   readDocument(bytes, name) -> Promise<{ ok, text, pages, truncated, facts, meta } | { ok: false, reason }>
//   docFacts(text, { dated } = {}) -> { dated, dates, periods, clauses, obligations, events, subject }   pure
//     dated: { iso, text } the letter date (the e-mail Date header, a "Date:" line, else the first date in the first 600 characters)
//     dates: [{ iso, text, page }]; periods: [{ n, unit: 'calendar days' | 'working days' | 'weeks', days, text, page, quote, from?, due? }]
//       (due: { iso, rule } counted from the date the sentence names after "of / from / after", else the letter date: calendar days, or
//       Monday to Friday with no holidays when the text says working / business days; no base date -> no due)
//     clauses: ['20.1', '8.4(b)']; obligations / events: [{ quote, page }] sentences quoted as written (cut at 300 characters)
//   Every date and number in the facts is one the text states, or a day count from two the text states (the rule says which).
import { MAX_UPLOAD_BYTES } from '../io/uploadGuard.ts';
import { extOf, fileRole, refusal, sheetsOf } from './fileRole.js';
import { requireAgentWasm, requireAgentWasmNullable, wasmAgentContextRead } from '../engine/agentWasmBridge.ts';

export const DOC_MAX_CHARS = 24000;
const MON = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DATE_RE = new RegExp([
  '\\b\\d{4}-\\d{2}-\\d{2}\\b',
  '\\b\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}\\b',
  '\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:' + MON + ')\\.?,?\\s+\\d{4}\\b',
  '\\b(?:' + MON + ')\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b',
].join('|'), 'gi');

export function dateOf(s) {
  return requireAgentWasmNullable('dateOf', wasmAgentContextRead({ fn: 'date_of', s: String(s || '') }), () => null);
}

export function docFacts(text, { dated = null } = {}) {
  return requireAgentWasm('docFacts', wasmAgentContextRead({ fn: 'doc_facts', text: String(text || ''), dated }));
}

export function emlText(raw) {
  return requireAgentWasm('emlText', wasmAgentContextRead({ fn: 'eml_text', raw: String(raw || '') }));
}

const docxText = (doc) => doc.blocks.map(b => (b.kind === 'table' ? b.rows.map(r => r.join(' | ')).join('\n') : b.text)).filter(t => t && t.trim()).join('\n');
const isText = (b) => !b.subarray(0, 4096).includes(0);

export async function readDocument(bytes, name = '', opts = {}) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []), ext = extOf(name);
  if (!u8.length) return { ok: false, reason: `${name} is empty.` };
  if (u8.length > MAX_UPLOAD_BYTES) return { ok: false, reason: `${name} is larger than ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB.` };
  let text = '', pages = null, truncated = false, meta = {}, ocr = null;
  try {
    if (ext === 'pdf') {
      const { pdfToText } = await import('../io/pdfText.ts');
      const r = await pdfToText(u8, { maxChars: DOC_MAX_CHARS, ocr: opts.ocr }); text = r.text; pages = r.pages; truncated = r.truncated; ocr = r.ocr || null;
    } else if (ext === 'docx') {
      const { readDocx } = await import('../io/fieldDocx.ts');
      text = docxText(readDocx(u8));
    } else {
      if (!isText(u8)) return { ok: false, reason: `${name} is not a text file.` };
      const raw = new TextDecoder('utf-8').decode(u8).replace(/^﻿/, '');
      if (ext === 'eml') { const e = emlText(raw); meta = e.meta; text = [e.meta.subject && 'Subject: ' + e.meta.subject, e.meta.from && 'From: ' + e.meta.from, e.meta.date && 'Date: ' + e.meta.date, '', e.text].filter(x => x != null).join('\n'); }
      else text = raw;
    }
  } catch (e) {
    return { ok: false, reason: `${name} could not be read: ${(e && e.message) || e}.` + (ext === 'pdf' ? ' Copy its text into the chat instead.' : '') };
  }
  if (text.length > DOC_MAX_CHARS) { text = text.slice(0, DOC_MAX_CHARS); truncated = true; }
  if (!text.trim()) return { ok: false, reason: `${name} has no text to read.` };
  const dIso = meta.date ? dateOf((meta.date.match(DATE_RE) || [])[0]) : null;
  return { ok: true, text: text.trim(), pages, truncated, meta, ...(ocr ? { ocr } : {}), facts: docFacts(text, { dated: dIso ? { iso: dIso, text: meta.date } : null }) };
}

export function textRows(rows) {
  return requireAgentWasm('textRows', wasmAgentContextRead({ fn: 'text_rows', rows: rows || [] }), () => []);
}
export async function readContextFile(bytes, name = '', opts = {}) {
  const { lastModified = null } = opts; // opts.ocr: the tests' stand-in for the OCR of a scan (io/pdfText.ts)
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []), size = u8.length;
  const role = fileRole(name, { bytes: u8 });
  if (role === 'photo') { // WF-T13 (UPDATE-18): the date taken (EXIF), else the file's own date; the picture itself is not read
    if (size > MAX_UPLOAD_BYTES) return { ok: false, role, reason: `${name} is larger than ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB.` };
    const { exifDate } = await import('../io/exifDate.ts'), ex = exifDate(u8), fd = Number.isFinite(lastModified) && lastModified > 0 ? new Date(lastModified).toISOString().slice(0, 10) : null;
    return { ok: true, role, ref: { name, size, kind: 'photo', sheets: [], date: ex || fd, dateFrom: ex ? 'exif' : fd ? 'file' : null } };
  }
  if (role === 'document') {
    const r = await readDocument(u8, name, opts);
    return r.ok ? { ok: true, role, ref: { name, size, kind: 'document', sheets: [], text: r.text, pages: r.pages, truncated: r.truncated, facts: r.facts, ...(r.ocr ? { ocr: r.ocr } : {}) } } : { ok: false, role, reason: r.reason };
  }
  // a workbook the import could not open but whose header looks like a task table is still context; an activity list names its import path
  const sheetFile = ['xlsx', 'xlsm', 'csv', 'txt'].includes(extOf(name)), why = role === 'schedule' && sheetFile ? refusal(name, { bytes: u8 }) : '';
  if (role === 'progress' || role === 'table-context' || (role === 'schedule' && sheetFile && !why)) {
    if (size > MAX_UPLOAD_BYTES) return { ok: false, role, reason: `${name} is larger than ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB.` };
    const sheets = sheetsOf(u8, name).map(s => ({ name: s.name, rows: textRows(s.rows) })).filter(s => s.rows.length);
    if (!sheets.length) return { ok: false, role, reason: `${name} has no readable rows.` };
    return { ok: true, role, ref: { name, size, kind: role === 'progress' ? 'progress' : 'table', sheets } };
  }
  return { ok: false, role, reason: why || refusal(name, { bytes: u8 }) || `${name} is a schedule: drop it alone to import it.` };
}
