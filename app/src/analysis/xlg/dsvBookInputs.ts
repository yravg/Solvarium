// XLG-20..59 the DSV book read from a file turned into the inputs of the pure cores (dsvGantt, dsvLog, dsvRegisters, bookHealth). Pure; works on
// the book model of io/xlsxDsvBook.js and the tables readTemplate finds by their anchors, every column found by its header text.
import { readTemplate } from './bookHealth.ts';
import type { BookTemplateModel, BookTemplateRead } from './bookHealth.ts';

type AnyRecord = Record<string, any>;

export interface DsvBookGanttRow {
  no: unknown;
  row: number;
  text: string;
  loc: string;
  level: number;
  progress: number | null;
  start: number;
  end: number;
  startF: string | null;
  endF: string | null;
}

export interface DsvBookGanttInput {
  sheet: string;
  rows: DsvBookGanttRow[];
  startCol: string;
  endCol: string;
}

export interface DsvBookSpoolInput {
  id: string;
  sealine: string;
  name: string;
  from: string;
  to: string;
  up: string;
  down: string;
  dry: number | null;
  fab: string;
  kind: 'removal' | 'new';
  side?: string;
}

export interface DsvBookInputsResult {
  gantt: DsvBookGanttInput | null;
  log: { rows: NonNullable<BookTemplateRead['log']>['rows']; end: number; lookup: Array<{ type: string; category: string }> } | null;
  spools: DsvBookSpoolInput[] | null;
  punch: Array<Record<string, string | number | null>> | null;
  missing: string[];
}

const val = (x: unknown): unknown => (x && typeof x === 'object' ? (x as AnyRecord).v : x);
const fx = (x: unknown): string | null => (x && typeof x === 'object' ? (x as AnyRecord).f || null : null);
const txt = (x: unknown): string => String(val(x) ?? '').trim();
const num = (x: unknown): number | null => { const v = val(x); return typeof v === 'number' ? v : null; };
const col = (c: number): string => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const sheetOf = (book: BookTemplateModel, name: string) => book.sheets.find((s) => s.name === name);

function gantt(book: BookTemplateModel, a: NonNullable<BookTemplateRead['activities']>): DsvBookGanttInput | null {
  const sh = sheetOf(book, a.sheet), c = a.cols;
  if (!sh || c.Start == null || c.Finish == null) return null;
  const at = (row: unknown[], n: string): unknown => (c[n] == null ? null : row[c[n]]);
  const rows = a.rows.map((r) => {
    const row = sh.rows[r.row], lv = num(at(row, 'Level'));
    return {
      no: num(at(row, 'No')) ?? r.no, row: r.row + 1, text: r.text, loc: txt(at(row, 'Location')), level: lv == null ? 3 : lv,
      progress: val(at(row, 'Progress')) == null || val(at(row, 'Progress')) === '' ? null : r.progress, start: num(at(row, 'Start')), end: num(at(row, 'Finish')),
      startF: fx(at(row, 'Start')), endF: fx(at(row, 'Finish')),
    };
  }).filter((r): r is DsvBookGanttRow => r.start != null && r.end != null);
  return { sheet: a.sheet, rows, startCol: col(c.Start), endCol: col(c.Finish) };
}

const SPOOL_COLS: Record<string, string> = { id: 'ID', sealine: 'Sealine', name: 'Name', from: 'From', to: 'To', up: 'Up', down: 'Down', dry: 'Dry t', fab: 'Fab', side: 'Side' };
function spools(book: BookTemplateModel, sp: NonNullable<BookTemplateRead['spools']>): DsvBookSpoolInput[] | null {
  const sh = sheetOf(book, 'Spools');
  const head = ((sh && sh.rows[2]) || []).map(txt);
  const ix = Object.fromEntries(Object.entries(SPOOL_COLS).map(([k, h]) => [k, head.indexOf(h)]));
  if (ix.id < 0 || ix.sealine < 0) return null;
  return sp.rows.map((row) => {
    const g = (k: string): unknown => (ix[k] < 0 ? null : row[ix[k]] ?? null), id = txt(g('id')), dry = typeof g('dry') === 'number' ? (g('dry') as number) : null;
    const s: DsvBookSpoolInput = {
      id, sealine: txt(g('sealine')), name: txt(g('name')), from: txt(g('from')), to: txt(g('to')), up: txt(g('up')), down: txt(g('down')), dry, fab: txt(g('fab')),
      kind: txt(g('fab')) === 'Removal' || id.startsWith('R-') ? 'removal' : 'new',
    };
    if (ix.side >= 0 && txt(g('side'))) s.side = txt(g('side')).toLowerCase();
    return s;
  });
}

const PUNCH_COLS: Record<string, string> = { no: 'No', topic: 'Topic', related: 'Related', desc: 'Description', action: 'Action', by: 'By', date: 'Date', owner: 'Owner', due: 'Due', status: 'Status' };
function punch(book: BookTemplateModel, pl: NonNullable<BookTemplateRead['punch']>): Array<Record<string, string | number | null>> | null {
  const sh = sheetOf(book, 'Punch List');
  const head = ((sh && sh.rows[0]) || []).map(txt);
  const ix = Object.fromEntries(Object.entries(PUNCH_COLS).map(([k, h]) => [k, head.indexOf(h)]));
  if (ix.no < 0 || ix.status < 0) return null;
  return pl.rows.map((row) => Object.fromEntries(Object.keys(PUNCH_COLS).map((k) => {
    const v = ix[k] < 0 ? null : row[ix[k]] ?? null;
    return [k, k === 'date' || k === 'due' ? (typeof v === 'number' ? v : null) : txt(v)];
  })));
}

export function bookInputs(book: BookTemplateModel, read: BookTemplateRead = readTemplate(book)): DsvBookInputsResult {
  const missing = [...read.missing];
  const out: DsvBookInputsResult = {
    gantt: read.activities ? gantt(book, read.activities) : null,
    log: null,
    spools: read.spools ? spools(book, read.spools) : null,
    punch: read.punch ? punch(book, read.punch) : null,
    missing,
  };
  if (read.activities && !out.gantt) missing.push('activities: no Start / Finish column');
  if (read.log) out.log = { rows: read.log.rows, end: read.log.end, lookup: read.types ? read.types.rows.map(({ type, category }) => ({ type, category })) : [] };
  if (read.spools && !out.spools) missing.push('spools: no ID / Sealine header on row 3');
  if (read.punch && !out.punch) missing.push('punch: no No / Status header');
  return out;
}
