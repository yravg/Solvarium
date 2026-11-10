// Chat references: a file dropped or attached with a question that is not a schedule (a reconciliation workbook, a register, a CSV list) is
// kept beside the composer as a read-only reference instead of failing as an import. A model reads its tables with the question; the rules
// say what the file holds. Pure: no React, no DOM, no storage. Reading the bytes is io/xlsxDsvBook.js readDsvBook (safe unzip, personal
// sheets left out); this module only turns rows into text.
//
// Contract
//   refFromBook(name, size, book) -> ref   book = readDsvBook(bytes): { sheets: [{ name, rows }] }; a cell is a value or { v, f }
//   refFromText(name, size, text) -> ref   a CSV / TXT file: one sheet named after the file, one row per non-empty record (RFC 4180 quotes;
//       the first line picks the separator: tab, else ';' without ',', else ',')
//   ref = { name, size, sheets: [{ name, rows: [[text]] }] }   empty rows and trailing empty cells dropped; a date cell is YYYY-MM-DD
//   refsBlock(refs, max = REF_MAX_CHARS) -> string   what the model reads before the question ('' for no refs); cut at max characters on a
//       row boundary, the cut said in the text
//   refReadout(refs) -> string   the rules answer (markdown): per file its sheets and row counts, the first rows of the first sheet, and that a
//       model is needed to read it with the question
//   refKey(ref) -> string   name + size (the same file twice is one reference)
//   turnRefs(refs, live) -> { list, live, text, take(msg), done() }   one chat turn: text = refsBlock + agent/docsBlock.js docsBlock for a ready
//       model (live), else ''; with no model take adds the one-line refsNote (WF-T02: the files are read as context, never a table dump) to the
//       first agent reply, once, and passes every other message unchanged; done() marks the note as given (a reply that is about the files)
// Date cells: readDsvBook gives a date-formatted number as integer minutes since 1970. A whole number of days (minutes % 1440 === 0) between
//   2000-01-01 and 2100-01-01 is read as a date; a plain number in that range would also need to be a multiple of 1440 above 15.7 million.
// Refusals: nothing throws; missing input gives an empty ref.
import { docsBlock, refsNote } from '../../agent/docsBlock.js'; // pure, no imports
import { readCsv } from '../../util/csv.js'; // RFC 4180 (WF-T21: quoted commas stay in their cell)

export const REF_MAX_CHARS = 20000;
export const READOUT_ROWS = 8;
const D2000 = 15778080, D2100 = 68374080; // minutes since 1970 at 2000-01-01 and 2100-01-01

const cellText = (c) => {
  const v = c && typeof c === 'object' && !Array.isArray(c) ? c.v : c;
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') {
    if (Number.isInteger(v) && v % 1440 === 0 && v >= D2000 && v < D2100) return new Date(v * 60000).toISOString().slice(0, 10);
    return String(Math.round(v * 1e6) / 1e6);
  }
  return String(v).replace(/\s+/g, ' ').trim();
};
const cleanRow = (row) => { const r = Array.from(row || [], cellText); while (r.length && !r[r.length - 1]) r.pop(); return r; };
const rowsOf = (rows) => (rows || []).map(cleanRow).filter(r => r.some(Boolean));

export function refFromBook(name, size, book) {
  const sheets = ((book && book.sheets) || []).map(s => ({ name: String(s.name || ''), rows: rowsOf(s.rows) })).filter(s => s.rows.length);
  return { name: String(name || ''), size: Number(size) || 0, sheets };
}

export function refFromText(name, size, text) {
  const t = String(text || '').replace(/^\uFEFF/, ''), first = t.split(/\r?\n/).find(l => l.trim()) || '';
  const delim = first.includes('\t') ? '\t' : first.includes(';') && !first.includes(',') ? ';' : ','; // the header line decides, as before per line
  const rows = readCsv(t, delim).map(r => r.map(x => x.trim()));
  return { name: String(name || ''), size: Number(size) || 0, sheets: rows.length ? [{ name: String(name || ''), rows: rowsOf(rows) }] : [] };
}

export const refKey = (r) => String((r && r.name) || '') + ':' + String((r && r.size) || 0);
const line = (r) => r.join(' | ');

export function refsBlock(refs, max = REF_MAX_CHARS) {
  const list = (refs || []).filter(r => r && r.sheets && r.sheets.length);
  if (!list.length) return '';
  let out = 'The planner attached these files as references (read-only tables; they are not the open schedule). Use them to answer the question.\n', cut = 0;
  for (const r of list) for (const s of r.sheets) {
    const title = '\n### ' + r.name + ' · sheet ' + s.name + ' (' + s.rows.length + ' rows)\n';
    if (cut || out.length + title.length > max) { cut += s.rows.length; continue; }
    out += title;
    for (const row of s.rows) { const t = line(row) + '\n'; if (cut || out.length + t.length > max) cut++; else out += t; }
  }
  return out + (cut ? '\n[' + cut + ' more rows not sent: the references are cut at ' + max + ' characters]\n' : '');
}

export function refReadout(refs) {
  const list = (refs || []).filter(r => r && r.name);
  if (!list.length) return '';
  const parts = list.map(r => {
    const sh = r.sheets || [];
    const what = sh.length ? sh.map(s => s.name + ' (' + s.rows.length + ' rows)').join(', ') : 'no readable rows';
    const pair = (row) => row.length <= 3 && row.filter(Boolean).length === 2;
    const first = sh[0] ? sh[0].rows.slice(0, READOUT_ROWS).map(row => '- ' + (pair(row) ? row.filter(Boolean).join(': ') : line(row)).slice(0, 180)) : [];
    return '**Reference: ' + r.name + '** · ' + what + '\n' + (first.length ? '\nFirst rows of **' + sh[0].name + '**:\n' + first.join('\n') + (sh[0].rows.length > READOUT_ROWS ? '\n- …' : '') + '\n' : '');
  });
  return parts.join('\n') + '\nThe rule-based Skedy does not read free tables. Connect a model or use Solvarium credits and ask again: the model reads these files with your question and the schedule.';
}

export function turnRefs(refs, live) {
  const list = Array.isArray(refs) ? refs : [], text = list.length && live ? refsBlock(list) + docsBlock(list) : '', note = list.length && !live ? refsNote(list) : '';
  let noted = false;
  return { list, live: !!live, text, done: () => { noted = true; },
    take: (m) => { if (!note || noted || !m || m.role !== 'agent') return m; noted = true; return { ...m, text: (m.text ? m.text + '\n\n' : '') + note }; } };
}
