// WF-T02: read a file handed to the chat as context for the turn, with the readers the repo already has: PDF text layer (io/pdfText.js, unpdf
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
import { MAX_UPLOAD_BYTES } from '../io/uploadGuard.js';
import { serialToIso } from '../io/xlsxGantt.js';
import { textDate, addDays, weekday } from '../analysis/xlg/fieldUtil.js';
import { extOf, fileRole, refusal, sheetsOf } from './fileRole.js';

export const DOC_MAX_CHARS = 24000;
const MON = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DATE_RE = new RegExp([
  '\\b\\d{4}-\\d{2}-\\d{2}\\b',
  '\\b\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}\\b',
  '\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:' + MON + ')\\.?,?\\s+\\d{4}\\b',
  '\\b(?:' + MON + ')\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b',
].join('|'), 'gi');
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, fifteen: 15, twenty: 20, 'twenty-one': 21, 'twenty-eight': 28, thirty: 30, 'forty-two': 42, sixty: 60, ninety: 90 };
const NUM = '(\\d{1,3}|' + Object.keys(WORDS).join('|') + ')(?:\\s*\\((\\d{1,3})\\))?';
const PERIOD_RE = new RegExp('(?:within|no later than|not later than|not more than|before the expiry of|in)\\s+' + NUM + '\\s+(calendar\\s+|working\\s+|business\\s+)?(days?|weeks?)', 'gi');
const PERIOD_AFTER_RE = new RegExp('\\b' + NUM + '\\s+(calendar\\s+|working\\s+|business\\s+)?(days?|weeks?)\\s+(?:of|from|after|following)\\b', 'gi');
const CLAUSE_RE = /\b(?:sub-?clause|clause|article|section|cl\.)\s+(\d{1,2}(?:\.\d{1,2}){0,3}(?:\s*\([a-z0-9]{1,3}\))?)/gi;
const OBLIGE = /\b(shall|must|is required to|are required to|required to|submit|notify|notice|within|no later than|not later than|deadline|respond|reply)\b/i;
const EVENT = /\b(delay(?:ed|s)?|instruct(?:ion|ed)|suspen(?:d|ded|sion)|late|variation|disrupt(?:ion|ed)?|stoppage|stopped|access|failure|failed|withheld|postpone[d]?|change order|rfi|site instruction|force majeure|weather)\b/i;

/** a date as written -> ISO, or null */
export function dateOf(s) {
  const t = String(s || '').trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/, '$1').replace(/\bof\s+/, '').replace(/[.,]/g, (c, i, all) => (/\d/.test(all[i - 1] || '') && /\d/.test(all[i + 1] || '') ? c : ' ')).replace(/\s+/g, ' ').trim();
  const us = new RegExp('^(' + MON + ')\\s+(\\d{1,2})\\s+(\\d{4})$').exec(t);
  return textDate(us ? us[2] + ' ' + us[1] + ' ' + us[3] : t) || null;
}
const cut = (s, n = 300) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
/** text with "[page N]" markers -> [{ text, page }] sentences */
function sentences(text) {
  const out = [];
  let page = null;
  for (const part of String(text || '').split(/(\[page \d+\])/)) {
    const pm = /^\[page (\d+)\]$/.exec(part); if (pm) { page = +pm[1]; continue; }
    // a PDF text layer comes as one line per page: a letter's header labels (Date:, Subject:, Ref: ...) start a sentence of their own
    for (const s of part.split(/\n+|(?<=[.!?;])\s+(?=[A-Z0-9"(])|\s+(?=(?:Date|Dated|Subject|Re|Ref|Our ref|Your ref|From|To|Attention|Attn)\s*:)/)) if (s.trim()) out.push({ text: s.trim(), page });
  }
  return out;
}
const workingDaysAfter = (iso, n) => { let d = iso, k = 0; while (k < n) { d = addDays(d, 1); const w = weekday(d); if (w !== 0 && w !== 6) k++; } return d; };

export function docFacts(text, { dated = null } = {}) {
  const S = sentences(text), dates = [], periods = [], clauses = [], obligations = [], events = [];
  for (const s of S) {
    for (const m of s.text.matchAll(DATE_RE)) { const iso = dateOf(m[0]); if (iso) dates.push({ iso, text: m[0], page: s.page }); }
    const took = []; // [from, to) of the period phrases already read in this sentence ("within 14 days of" is one limit, not two)
    for (const re of [PERIOD_RE, PERIOD_AFTER_RE]) for (const m of s.text.matchAll(re)) {
      const n = m[2] ? +m[2] : /^\d+$/.test(m[1]) ? +m[1] : WORDS[m[1].toLowerCase()], at = [m.index, m.index + m[0].length];
      if (!n || took.some(([a, b]) => at[0] < b && a < at[1])) continue;
      took.push(at);
      const weeks = /^week/i.test(m[4]), work = /working|business/i.test(m[3] || '');
      const after = s.text.slice(m.index + m[0].length).match(new RegExp('^\\s*(?:of|from|after|following)\\s+(?:the\\s+)?(?:date\\s+of\\s+)?(' + DATE_RE.source + ')', 'i')), base = after && dateOf(after[1]);
      periods.push({ n, unit: weeks ? 'weeks' : work ? 'working days' : 'calendar days', days: weeks ? n * 7 : n, text: m[0], page: s.page, quote: cut(s.text), ...(base ? { from: { iso: base, text: after[1] } } : {}) });
    }
    for (const m of s.text.matchAll(CLAUSE_RE)) { const c = m[1].replace(/\s+/g, ''); if (!clauses.includes(c)) clauses.push(c); }
    if (OBLIGE.test(s.text) && s.text.length > 20) obligations.push({ quote: cut(s.text), page: s.page });
    if (EVENT.test(s.text) && s.text.length > 20) events.push({ quote: cut(s.text), page: s.page });
  }
  let letter = dated && dated.iso ? dated : null;
  if (!letter) { const m = /(?:^|\n|\]\s*)\s*date[d]?\s*:?\s*([^\n]{6,40})/i.exec(String(text)); const iso = m && (m[1].match(DATE_RE) || []).map(dateOf).find(Boolean); if (iso) letter = { iso, text: m[1].match(DATE_RE)[0] }; }
  if (!letter) { const d = String(text).slice(0, 600).match(DATE_RE); const iso = d && dateOf(d[0]); if (iso) letter = { iso, text: d[0] }; }
  for (const p of periods) { // counted from the date the sentence gives ("within 5 working days of 7 February 2025"), else from the letter date
    const b = p.from ? { iso: p.from.iso, what: 'the date the text gives' } : letter ? { iso: letter.iso, what: 'the letter date' } : null;
    if (!b) continue;
    p.due = p.unit === 'working days'
      ? { iso: workingDaysAfter(b.iso, p.n), rule: `${p.n} working days after ${b.what} ${b.iso}, Monday to Friday, holidays not counted` }
      : { iso: addDays(b.iso, p.days), rule: `${p.days} calendar days after ${b.what} ${b.iso}` };
  }
  const subj = S.map(s => /^(?:subject|re)\s*:\s*(.{3,})$/i.exec(s.text)).find(Boolean);
  return { dated: letter, dates, periods, clauses, obligations: obligations.slice(0, 12), events: events.slice(0, 12), subject: subj ? cut(subj[1], 160) : '' };
}

// ------------------------------------------------------------------ e-mail (.eml): headers and the text part, quoted-printable / base64 decoded
const unfold = (h) => h.replace(/\r?\n[ \t]+/g, ' ');
const header = (h, k) => { const m = new RegExp('^' + k + ':\\s*(.*)$', 'im').exec(h); return m ? m[1].trim() : ''; };
function decodePart(body, enc, charset = 'utf-8') {
  const e = String(enc || '').toLowerCase();
  if (e === 'base64') { const bin = atob(body.replace(/\s+/g, '')); return new TextDecoder(charset).decode(Uint8Array.from(bin, c => c.charCodeAt(0))); }
  if (e === 'quoted-printable') { const s = body.replace(/=\r?\n/g, ''); const bytes = []; for (let i = 0; i < s.length; i++) { if (s[i] === '=' && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) { bytes.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; } else bytes.push(s.charCodeAt(i) & 0xFF); } return new TextDecoder(charset).decode(new Uint8Array(bytes)); }
  return body;
}
const htmlText = (h) => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/p>|<\/div>|<\/tr>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[ \t]+/g, ' ');
/** .eml text -> { meta: { from, to, subject, date }, text } (the text/plain part, else the html part as text) */
export function emlText(raw) {
  const s = String(raw), cutAt = s.search(/\r?\n\r?\n/), head = unfold(cutAt < 0 ? s : s.slice(0, cutAt)), body = cutAt < 0 ? '' : s.slice(cutAt).replace(/^\r?\n\r?\n/, '');
  const meta = { from: header(head, 'From'), to: header(head, 'To'), subject: header(head, 'Subject'), date: header(head, 'Date') };
  const part = (h, b) => {
    const ct = header(h, 'Content-Type').toLowerCase(), bnd = /boundary="?([^";]+)"?/i.exec(header(h, 'Content-Type'));
    if (ct.startsWith('multipart/') && bnd) {
      const parts = b.split('--' + bnd[1]).slice(1).filter(p => !p.startsWith('--')).map(p => { const i = p.search(/\r?\n\r?\n/); return i < 0 ? null : { h: unfold(p.slice(0, i)), b: p.slice(i).replace(/^\r?\n\r?\n/, '') }; }).filter(Boolean);
      const texts = parts.map(p => ({ ct: header(p.h, 'Content-Type').toLowerCase(), t: part(p.h, p.b) })).filter(x => x.t);
      return (texts.find(x => x.ct.startsWith('text/plain') || x.ct.startsWith('multipart/')) || texts.find(x => x.ct.startsWith('text/html')) || { t: '' }).t;
    }
    if (ct && !ct.startsWith('text/')) return '';
    const cs = (/charset="?([\w-]+)"?/i.exec(ct) || [, 'utf-8'])[1];
    let t; try { t = decodePart(b, header(h, 'Content-Transfer-Encoding'), cs); } catch { t = b; } // an unknown charset or bad base64: the raw body is still text
    return ct.startsWith('text/html') ? htmlText(t) : t;
  };
  return { meta, text: part(head, body).trim() };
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
      const { pdfToText } = await import('../io/pdfText.js');
      const r = await pdfToText(u8, { maxChars: DOC_MAX_CHARS, ocr: opts.ocr }); text = r.text; pages = r.pages; truncated = r.truncated; ocr = r.ocr || null;
    } else if (ext === 'docx') {
      const { readDocx } = await import('../io/fieldDocx.js');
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

const cellText = (v) => (v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v).replace(/\s+/g, ' ').trim());
// WF-T21: a header names a date (Date, Start, Actual finish, End, Due, As of ...) and not an amount (Actual cost, Planned value, Start qty,
// Finish %, Spend, Hours ...); "Actual", "Forecast" or "Planned" alone name no date. A serial is a date from 25569 (1970) to 73051 (2100).
const DATE_HEAD = /\b(?:dates?|dated|start(?:s|ed)?|finish(?:es|ed)?|end(?:s|ed)?|due|deadline|as\s+of|complet(?:ion|ed)|commence(?:d|ment)?)\b/i;
const AMOUNT_HEAD = /\b(?:costs?|amounts?|values?|prices?|rates?|totals?|budget|spend|spent|qty|quantit(?:y|ies)|units?|hours?|hrs|percent|days?|duration|count|number|no|volume|weight|tonnes?|money|usd|eur|gbp|idr)\b|[%$€£]/i;
const serialDate = (v, h) => typeof v === 'number' && v >= 25569 && v < 73051 && typeof h === 'string' && DATE_HEAD.test(h) && !AMOUNT_HEAD.test(h);
/** rows -> text rows; a number in a column whose header names a date (an Excel serial, 1900 system) becomes YYYY-MM-DD; amounts stay numbers */
export function textRows(rows) {
  const out = (rows || []).map(r => Array.from(r || [], (v) => v)), head = out.findIndex(r => r.filter(c => typeof c === 'string' && c.trim()).length >= 2);
  const heads = head < 0 ? [] : out[head];
  return out.map((r, i) => r.map((v, j) => (i > head && serialDate(v, heads[j]) ? serialToIso(v) : cellText(v)))).filter(r => r.some(Boolean));
}
export async function readContextFile(bytes, name = '', opts = {}) {
  const { lastModified = null } = opts; // opts.ocr: the tests' stand-in for the OCR of a scan (io/pdfText.js)
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []), size = u8.length;
  const role = fileRole(name, { bytes: u8 });
  if (role === 'photo') { // WF-T13 (UPDATE-18): the date taken (EXIF), else the file's own date; the picture itself is not read
    if (size > MAX_UPLOAD_BYTES) return { ok: false, role, reason: `${name} is larger than ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB.` };
    const { exifDate } = await import('../io/exifDate.js'), ex = exifDate(u8), fd = Number.isFinite(lastModified) && lastModified > 0 ? new Date(lastModified).toISOString().slice(0, 10) : null;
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
