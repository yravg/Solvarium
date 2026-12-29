// WF-T02: what a file handed to the chat is for, before anything tries to import it. A schedule imports; a progress return becomes a progress
// proposal (agent/contextAnswer.js, Accept / Reject); a workbook with no task table and a letter, MOM or clause are read as context for the turn;
// anything else is refused with the path that works. Pure: no DOM, no storage, no engine.
//
// Contract
//   fileRole(name, sniff = {}) -> 'schedule' | 'progress' | 'table-context' | 'document' | 'photo' | 'unsupported'
//     sniff: { bytes?: Uint8Array, text?: string, sheets?: [{ name, rows | grid }] }. A spreadsheet is judged on its sheets (given, or read from
//     bytes); with neither, a spreadsheet answers 'schedule' (the import decides, as today). A .txt is a document unless its lines are a table.
//   sheetKind(rows) -> 'progress' | 'task-table' | 'activity-list' | 'cost' | 'other'   the first 30 rows are searched for a header row; 'cost' is a
//     cost report (agent/costActuals.js costSheet): its role is 'table-context', and the chat on Home loads it as actual cost (WF-T08)
//   sheetsOf(bytes, name) -> [{ name, rows }]   an .xlsx / .xlsm through io/importTemplates.js grids, a .csv / .txt split on its delimiter;
//     [] when the bytes are not readable (never throws)
//   refusal(name, sniff = {}) -> string   the reason a file is not opened as a schedule AND the path that works (Import wizard, Import from text,
//     MS Project "Save As XML", the chat as context); '' for a file that does import
// Refusals never mention connecting a model: every role here has an offline path.
import { grids } from '../io/importTemplates.ts';
import { progressFromGrid } from './progressAttach.ts';
import { costSheet } from './costActuals.ts';
import { wasmSheetKind } from '../engine/agentWasmBridge.ts';

export const SCHEDULE_EXTS = ['xer', 'xml', 'p6xml', 'sprj', 'sm', 'json', 'mpp']; // .mpp: IMP-004 reads Project 2010+ (io/mpp.js)
export const SHEET_EXTS = ['xlsx', 'xlsm', 'csv'];

export const extOf = (name) => ((/\.([^.\\/]+)$/.exec(String(name || '')) || [])[1] || '').toLowerCase();
const norm = (h) => String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const isZip = (b) => !!b && b[0] === 0x50 && b[1] === 0x4B;
const isOle = (b) => !!b && b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0; // binary Office (.mpp, .msg, .xls, .doc)

const ID = ['id', 'activity id', 'task id', 'activity code', 'task code', 'wbs code', 'code', 'ref', 'no'];
const NAME = ['name', 'activity name', 'task name', 'description', 'activity description', 'task', 'activity', 'title'];
const DUR = ['duration', 'original duration', 'dur', 'duration days', 'duration d', 'od', 'planned duration'];
const PRED = ['predecessors', 'predecessor', 'preds', 'pred', 'depends on', 'logic'];
const START = ['start', 'start date', 'planned start', 'early start', 'begin'];
const END = ['finish', 'finish date', 'end', 'end date', 'planned finish', 'early finish'];
const has = (h, list) => h.some(c => list.includes(c));

/** a sheet's rows -> what its header row says it is */
export function sheetKind(rows) {
  const grid = Array.isArray(rows) ? rows : [];
  const w = wasmSheetKind(grid);
  if (w) return w;
  for (let i = 0; i < Math.min(grid.length, 30); i++) {
    const h = (grid[i] || []).map(norm).filter(Boolean);
    if (h.length < 2) continue;
    if (has(h, NAME) && has(h, START) && has(h, END)) return 'task-table';
    if ((has(h, ID) || has(h, NAME)) && (has(h, DUR) || has(h, PRED))) return 'activity-list';
  }
  if (costSheet(grid)) return 'cost'; // "Actual to date" is cost, not progress
  // a progress return: an id column and a progress column, no duration / predecessor column, and a column that can only be progress
  // (a %, remaining, or an "actual" date): a plain Start / Finish table is a schedule, not a return
  const r = progressFromGrid(grid, 'sheet');
  if (r.ok) {
    for (let i = 0; i < Math.min(grid.length, 30); i++) {
      const h = (grid[i] || []).map(norm);
      if (h.some(c => /%|percent|progress|remain|actual|^act |installed|qty done|steps? done/.test(c))) return 'progress';
    }
  }
  return 'other';
}

const splitLine = (l, sep) => (l.match(new RegExp(`("([^"]|"")*"|[^${sep}]*)(${sep}|$)`, 'g')) || []).slice(0, -1).map(c => c.replace(new RegExp(sep + '$'), '').replace(/^"|"$/g, '').replace(/""/g, '"').trim());
function delimiterOf(lines) {
  let best = '', n = 0;
  for (const sep of ['\t', ';', ',', '|']) {
    const counts = lines.slice(0, 20).map(l => l.split(sep).length - 1), same = counts.filter(c => c > 0 && c === counts[0]).length;
    if (counts[0] > 0 && same >= Math.max(2, Math.ceil(counts.length * 0.6)) && same > n) { best = sep; n = same; }
  }
  return best;
}
/** text -> rows when its lines are a table (one delimiter, the same count on most lines), else null */
export function textTable(text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return null;
  const sep = delimiterOf(lines);
  return sep ? lines.map(l => splitLine(l, sep === '|' ? '\\|' : sep)) : null;
}

export function sheetsOf(bytes, name = '') {
  const ext = extOf(name);
  try {
    if ((ext === 'xlsx' || ext === 'xlsm') && isZip(bytes)) return grids(bytes).map(s => ({ name: s.name, rows: s.grid }));
    if (ext === 'csv' || ext === 'txt') {
      const rows = textTable(new TextDecoder('utf-8').decode(bytes));
      return rows ? [{ name: String(name), rows }] : [];
    }
  } catch { return []; } // an unreadable workbook has no sheets: fileRole and refusal say so, nothing is thrown
  return [];
}

const rowsOf = (s) => (s && (s.rows || s.grid)) || [];
function sheetsFor(name, sniff) {
  if (sniff.sheets) return sniff.sheets;
  if (sniff.text != null) { const rows = textTable(sniff.text); return rows ? [{ name, rows }] : []; }
  return sniff.bytes ? sheetsOf(sniff.bytes, name) : null;
}

export function fileRole(name, sniff = {}) {
  const ext = extOf(name), b = sniff.bytes;
  if (ext !== 'mpp' && (ext === 'msg' || ext === 'xls' || ext === 'doc' || isOle(b))) return 'unsupported';
  if (SCHEDULE_EXTS.includes(ext)) return 'schedule';
  if (ext === 'pdf' || ext === 'docx' || ext === 'eml' || ext === 'md') return 'document';
  if (ext === 'jpg' || ext === 'jpeg' || ext === 'png') return 'photo'; // WF-T13 (UPDATE-18): dated progress evidence, no % read from it
  if (ext === 'txt') {
    const text = sniff.text != null ? sniff.text : b ? new TextDecoder('utf-8').decode(b) : '';
    if (/^ERMHDR/.test(text)) return 'schedule';
    const rows = textTable(text);
    if (!rows) return 'document';
    const k = sheetKind(rows);
    return k === 'progress' ? 'progress' : k === 'other' ? 'table-context' : 'schedule';
  }
  if (SHEET_EXTS.includes(ext)) {
    const sheets = sheetsFor(name, sniff);
    if (sheets == null) return 'schedule';
    const kinds = sheets.map(s => sheetKind(rowsOf(s)));
    if (kinds.includes('task-table') || kinds.includes('activity-list')) return 'schedule';
    if (kinds.includes('progress')) return 'progress';
    return 'table-context';
  }
  return 'unsupported';
}

const LIST_PATH = 'File > Import wizard maps its columns (ID, Name, Duration, Predecessors) into a new schedule; File > Import from text adds the rows to the open project.';
export function refusal(name, sniff = {}) {
  const ext = extOf(name), b = sniff.bytes, n = String(name || 'This file');
  if (ext !== 'mpp' && isOle(b) && ext !== 'msg' && ext !== 'xls' && ext !== 'doc') return `${n} looks like a binary MS Project file under another name. Rename it to .mpp (Project 2010 or later) and drop it alone to import it, or in MS Project use File > Save As > XML Format (.xml).`;
  if (ext === 'msg') return `${n} is an Outlook message file. In Outlook use File > Save As > Text only or PDF and attach that file: Skedy reads it as context.`;
  if (ext === 'xls' || ext === 'doc') return `${n} is an old binary Office file. Save it as .${ext === 'xls' ? 'xlsx' : 'docx'} and attach that file.`;
  const role = fileRole(name, sniff);
  if (role === 'document') return `${n} is a document, not a schedule. Attach it with your question on Home: Skedy reads it as context (dates, notice periods, clauses, the activities it names).`;
  if (role === 'progress') return `${n} is a progress return, not a schedule. Attach it with your question on Home: Skedy previews the update and Accept applies it.`;
  if (role === 'table-context' && (sheetsFor(name, sniff) || []).some(s => sheetKind(rowsOf(s)) === 'cost')) return `${n} is a cost report, not a schedule. Attach it with your question on Home and say "bring in actual cost": Skedy maps its rows to activities or WBS and Accept loads the actual cost (ACWP).`;
  if (role === 'table-context') return `${n} has no task table (a name, start and finish column, or an ID with a duration or predecessors). Attach it with your question on Home to read it as context, or map its columns in File > Import wizard.`;
  if (role === 'schedule' && SHEET_EXTS.concat('txt').includes(ext)) {
    const sheets = sheetsFor(name, sniff) || [];
    if (sheets.some(s => sheetKind(rowsOf(s)) === 'activity-list')) return `${n} is an activity list without dates. ${LIST_PATH}`;
    return '';
  }
  if (role === 'unsupported') return `Solvarium cannot open .${ext || '?'} files. Schedules: P6 .xer or .xml, MS Project .mpp or .xml, an .xlsx Gantt, Spider .json or .sprj, .sm. Letters, minutes and reports (.pdf, .docx, .eml, .txt) are read as context in the chat on Home.`;
  return '';
}
