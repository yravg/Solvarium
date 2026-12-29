// WF-T17 (PLAN-05): the activity rows of a PDF Gantt printout, read from its TEXT LAYER (io/pdfText.js "[page N] ..." blocks). No OCR: a
// scanned page has no text, and the caller says so. Each row the print shows as "ID  Name  Duration  Start  Finish" becomes an activity with
// its page; the printed dates are checked against the printed duration; the rows go out as an activity-list CSV (io/activityList.js reads it,
// so the Home import check previews it and Import creates the new project). Pure: no DOM, no clock, no engine.
//
// Contract
//   ganttRows(text) -> { rows: [{ id, name, dur, start, finish, page }], pages: number }   start / finish ISO dates; a repeated id keeps its
//       first row (a print repeats the header rows on each page, never an activity)
//   dateCheck(row) -> null | string   null when the printed dates fit the printed duration on a 5-, 6- or 7-day week (inclusive working days),
//       else the reason ("5 d printed, 12 working days on a 5-day week (14 on 7)")
//   ganttCsv(rows) -> string   header "Activity ID,Activity Name,Original Duration,Start"; each start becomes the row's start-no-earlier-than
// Refusals: nothing throws; text with no rows gives rows [].

import { wasmPdfGanttCsv, wasmPdfGanttDateCheck, wasmPdfGanttExtract } from '../engine/ioWasmBridge.ts';

export interface PdfGanttRow {
  id: string;
  name: string;
  dur: number;
  start: string;
  finish: string;
  page: number;
}

export interface PdfGanttRowsResult {
  rows: PdfGanttRow[];
  pages: number;
}

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const D = '(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[-/ ](?:[A-Za-z]{3})[-/ ]\\d{2,4}|\\d{1,2}/\\d{1,2}/\\d{4})\\s?(?:A\\b|\\*)?';
const ID = '([A-Z]{1,6}[-_.]?\\d{1,6}(?:[-.]\\d{1,4})?)';
const ROW = new RegExp('(?:^|\\s)' + ID + '\\s+(\\S(?:(?!\\s[A-Z]{1,6}[-_.]?\\d{3,6}\\s).){0,80}?)\\s+(\\d{1,4})\\s?(?:d|wd|days?)?\\s+' + D + '\\s+' + D + '(?=\\s|$)', 'g');

const iso = (y: number, m: number, d: number): string | null => { const s = String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); return m >= 1 && m <= 12 && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s ? s : null; };
function dateIso(s: unknown): string | null {
  const t = String(s || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t); if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t); if (m) return iso(+m[3], +m[2], +m[1]); // day first (the house format dd/mm/yyyy)
  m = /^(\d{1,2})[-/ ]([A-Za-z]{3})[-/ ](\d{2,4})$/.exec(t);
  if (m && MON[m[2].toLowerCase()]) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return iso(y, MON[m[2].toLowerCase()], +m[1]); }
  return null;
}

export function ganttRows(text: unknown): PdfGanttRowsResult {
  const src = String(text || '');
  const w = wasmPdfGanttExtract<{ ok: boolean; rows: PdfGanttRow[]; pages: number }>(src);
  if (w && w.ok) return { rows: w.rows, pages: w.pages };
  const rows: PdfGanttRow[] = [], seen = new Set<string>();
  const blocks = src.split(/(?=\[page \d+\])/);
  for (const b of blocks) {
    const pg = /^\[page (\d+)\]/.exec(b), page = pg ? +pg[1] : 1, body = pg ? b.slice(pg[0].length) : b;
    for (const m of body.matchAll(ROW)) {
      const start = dateIso(m[4]), finish = dateIso(m[5]);
      if (!start || !finish || finish < start || seen.has(m[1])) continue;
      seen.add(m[1]);
      rows.push({ id: m[1], name: m[2].trim(), dur: +m[3], start, finish, page });
    }
  }
  return { rows, pages: blocks.filter(b => /^\[page \d+\]/.test(b)).length || (src.trim() ? 1 : 0) };
}

const DAY = 86400000;
const wdays = (a: string, b: string, n: number): number => { let c = 0; for (let t = Date.parse(a + 'T00:00:00Z'); t <= Date.parse(b + 'T00:00:00Z'); t += DAY) { const w = (new Date(t).getUTCDay() + 6) % 7; if (w < n) c++; } return c; }; // Mon-first; n working weekdays
export function dateCheck(r: Pick<PdfGanttRow, 'dur' | 'start' | 'finish'>): string | null {
  const wr = wasmPdfGanttDateCheck({ id: '', name: '', page: 1, ...r });
  if (wr && wr.ok) return wr.issue ?? null;
  if (!(r.dur > 0)) return null; // a milestone prints one date (or the same twice)
  const w = [5, 6, 7].map(n => wdays(r.start, r.finish, n));
  if (w.includes(r.dur)) return null;
  return `${r.dur} d printed, ${w[0]} working days on a 5-day week (${w[2]} on 7) from ${r.start} to ${r.finish}`;
}
const q = (s: unknown): string => (/[",\n]/.test(String(s)) ? '"' + String(s).replace(/"/g, '""') + '"' : String(s));
export const ganttCsv = (rows: ReadonlyArray<Pick<PdfGanttRow, 'id' | 'name' | 'dur' | 'start'>>): string => {
  const w = wasmPdfGanttCsv(rows.map((r) => ({ finish: '', page: 1, ...r })));
  if (w !== null) return w;
  return ['Activity ID,Activity Name,Original Duration,Start', ...rows.map(r => [r.id, r.name, r.dur, r.start].map(q).join(','))].join('\n');
};
