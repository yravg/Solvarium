// FEAT-12: a progress return attached in the chat (.xlsx / .xlsm / .csv) goes straight into the chat progress preview (analysisLive.js
// parseProgress -> statusUpdate, PRG-001 / PRG-006) instead of the schedule import. The workbook is read by the import-template reader
// (io/importTemplates.js grids), so the F58 progress-return template and a contractor's own sheet are read the same way.
// Pure: nothing is committed. The result is the chat request the planner would have pasted; sending it previews the update, and
// "commit progress ..." with the same rows applies it as one named step (progressLive).
//
// Hook point (coordinator): in state/agentChat.ts agentVals, onAgAttach, before importFile:
//   const f = e.target.files[0]; const r = await progressFromAttachment(new Uint8Array(await f.arrayBuffer()), f.name, this.project);
//   if (r.ok) { e.target.value = ''; return this.agentSend(r.request); }   // else: importFile(f, { preview: true }) as today
// A file that is a schedule (it has a duration or predecessor column) or has no id + progress column answers { ok: false } and keeps
// today's import path.
import { grids } from '../io/importTemplates.ts';
import { serialToIso } from '../io/xlsxGantt.js';

export interface ProgressRow {
  id: string;
  pct?: number;
  start?: string;
  finish?: string;
  remain?: number;
  qty?: number;
  qtyTotal?: number;
  steps?: string;
}

export type ProgressGridResult =
  | { ok: true; rows: ProgressRow[]; statusDate: string; request: string; columns: Record<string, string>; sheet?: string }
  | { ok: false; reason: string; table?: boolean };

const norm = (h: unknown): string => String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
const COLS: Record<string, string[]> = {
  id: ['id', 'activity id', 'task id', 'activity', 'task', 'task code'],
  pct: ['proposed %', 'pct', 'percent', '%', 'percent complete', '% complete', 'physical %', 'physical % complete', 'progress', 'progress %'],
  start: ['actual start', 'act start', 'actstart', 'start', 'started'],
  finish: ['actual finish', 'act finish', 'actfinish', 'finish', 'finished'],
  remain: ['remaining', 'remain', 'remaining duration', 'remaining days', 'rem dur'],
  // WF-T13 (UPDATE-14, CONTROL-12): installed quantities and steps done; analysis/progress/credit.js rowPct turns them into a %
  qty: ['installed', 'installed qty', 'qty installed', 'installed quantity', 'quantity installed', 'qty done', 'done qty', 'cumulative qty', 'cum qty', 'qty to date'],
  qtyTotal: ['total qty', 'total quantity', 'planned qty', 'budget qty', 'scope qty'],
  steps: ['steps done', 'steps complete', 'completed steps', 'step done'],
};
const SCHEDULE_COLS = ['duration', 'original duration', 'predecessors', 'predecessor', 'successors', 'baseline start'];
const ISO = /^(\d{4})-(\d{2})-(\d{2})/;
const DMY = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/;

/** a cell -> dd/mm/yyyy, or '' when it is not a date. A number is an Excel serial (1900 system). */
export function cellDate(v: unknown): string {
  if (v == null || v === '') return '';
  if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v < 80000) { const i = serialToIso(v); return i.slice(8, 10) + '/' + i.slice(5, 7) + '/' + i.slice(0, 4); }
  const s = String(v).trim(), m = ISO.exec(s);
  if (m) return m[3] + '/' + m[2] + '/' + m[1];
  return DMY.test(s) ? s : '';
}
const num = (v: unknown): number | null => { const s = String(v ?? '').trim().replace(/%$/, ''); return s !== '' && Number.isFinite(+s) ? +s : null; };

/** The progress table of a grid: the first row (of the first 30) with an id column and at least one progress column. -> { head, col } | null */
function findHeader(grid: unknown[][]): { head: number; col: Record<string, number> } | null {
  for (let i = 0; i < Math.min(grid.length, 30); i++) {
    const h = (grid[i] || []).map(norm), col: Record<string, number> = {};
    if (h.some(c => SCHEDULE_COLS.includes(c))) return null; // a schedule, not a return
    for (const [k, names] of Object.entries(COLS)) { const at = names.map(n => h.indexOf(n)).find(x => x >= 0); if (at != null) col[k] = at; }
    if (col.id != null && ['pct', 'start', 'finish', 'remain', 'qty', 'steps'].some(k => col[k] != null)) return { head: i, col };
  }
  return null;
}
/** the status date the sheet states: a cell "Status date" / "Data date" / "As of" with the date in the next cell, or the "# round: yyyy-mm-dd" tag */
function statusDate(grid: unknown[][]): string {
  for (const row of grid) for (let j = 0; j < (row || []).length; j++) {
    const c = String(row[j] ?? '').trim();
    const tag = /^#\s*round:\s*(\d{4}-\d{2}-\d{2})/i.exec(c); if (tag) return cellDate(tag[1]);
    if (/^(status date|data date|as of|as at)\s*:?$/i.test(c)) { const d = cellDate(row[j + 1]); if (d) return d; }
  }
  return '';
}

/** grid (array of rows) -> { ok, rows: [{ id, pct?, start?, finish?, remain?, qty?, qtyTotal?, steps? }], statusDate, request, columns: { id, pct?, start?, finish?, remain?: header text } } | { ok: false, reason } */
export function progressFromGrid(grid: unknown[][] | null | undefined, name = 'return'): ProgressGridResult {
  const h = findHeader(grid || []);
  if (!h) return { ok: false, reason: 'no progress table (an id column and a %, start, finish or remaining column)' };
  const { col } = h, rows: ProgressRow[] = [];
  for (const r of (grid || []).slice(h.head + 1)) {
    const id = String((r || [])[col.id] ?? '').trim();
    if (!id || id.startsWith('#')) continue;
    const row: ProgressRow = { id };
    if (col.pct != null) { const v = num(r[col.pct]); if (v != null) row.pct = v; }
    if (col.start != null) { const d = cellDate(r[col.start]); if (d) row.start = d; }
    if (col.finish != null) { const d = cellDate(r[col.finish]); if (d) row.finish = d; }
    if (col.remain != null) { const v = num(r[col.remain]); if (v != null) row.remain = v; }
    if (col.qty != null) { const v = num(r[col.qty]); if (v != null) row.qty = v; }
    if (col.qtyTotal != null && row.qty != null) { const v = num(r[col.qtyTotal]); if (v != null) row.qtyTotal = v; }
    if (col.steps != null) { const v = String(r[col.steps] ?? '').trim(); if (v) row.steps = v; }
    if (Object.keys(row).length > 1) rows.push(row); // a row with nothing reported (an empty Proposed %) is not an update
  }
  if (!rows.length) return { ok: false, reason: 'the return reports no progress (every progress cell is empty)' };
  const sd = statusDate(grid || []), safe = String(name).replace(/[^\w .()-]+/g, ' ').replace(/progress/ig, 'return').trim();
  const cell = (v: unknown): string => (v == null ? '' : String(v));
  const request = [`Record progress${sd ? ' as of ' + sd : ''} from ${safe}`, 'id\tpct\tstart\tfinish\tremain',
    ...rows.map(r => [r.id, cell(r.pct), cell(r.start), cell(r.finish), cell(r.remain)].join('\t'))].join('\n');
  const columns = Object.fromEntries(Object.entries(col).map(([k, i]) => [k, String((grid || [])[h.head][i] ?? '')]));
  return { ok: true, rows, statusDate: sd, request, columns };
}

const isZip = (b: Uint8Array | null | undefined): boolean => !!(b && b[0] === 0x50 && b[1] === 0x4B);
/** bytes of an attached file -> progressFromGrid on the first sheet that holds a progress table. A file the reader cannot read answers { ok: false }. */
export function progressFromAttachment(bytes: Uint8Array, name = ''): ProgressGridResult {
  const ext = (String(name).match(/\.([^.]+)$/) || ['', ''])[1].toLowerCase();
  if (!['xlsx', 'xlsm', 'csv'].includes(ext)) return { ok: false, reason: 'not a spreadsheet' };
  let sheets: Array<{ name: string; grid: unknown[][] }>;
  try {
    if (ext === 'csv' || !isZip(bytes)) {
      const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, ''), lines = text.split(/\r?\n/).filter(l => l.trim());
      const sep = lines[0] && lines[0].split(';').length > lines[0].split(',').length ? ';' : ',';
      sheets = [{ name, grid: lines.map(l => (l.match(new RegExp(`("([^"]|"")*"|[^${sep}]*)(${sep}|$)`, 'g')) || []).map(c => c.replace(new RegExp(sep + '$'), '').replace(/^"|"$/g, '').replace(/""/g, '"'))) }];
    } else sheets = grids(bytes);
  } catch (e) { return { ok: false, reason: 'unreadable: ' + (e as Error).message }; }
  let last: { ok: false; reason: string; table?: boolean } = { ok: false, reason: 'no sheet' };
  for (const sh of sheets) { const r = progressFromGrid(sh.grid, name); if (r.ok) return { ...r, sheet: sh.name }; if (!last.table) last = { ...r, table: /reports no progress/.test(r.reason) }; }
  return last;
}
