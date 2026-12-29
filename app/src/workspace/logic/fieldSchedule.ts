// XLG-121..123 the Logbook posted in F128 onto the open schedule and back into the vessel book. Pure (no DOM, no app): the window passes the
// open project, its CPM and day 0, and commits what comes back through api.commit (one undoable step) or saves the written book.
// planHours(project) -> { id: planned hours }: the day-grid duration times its calendar's hours per day (activityTypes hpdFor).
// toSchedule(project, logbook, { day0Min, cutoff }) -> { actuals (fieldActuals actualsFromLog over the activities the log names that the
//   schedule has), unknown (named in the log, not in the schedule), rows (statusUpdate rows { id, pct, actStart, actFinish, remain }: day
//   indices from day 0, finish exclusive, remain in working days rounded up), statusDay (the day of the cut-off) }.
// forecastFor(project, cpm, logbook, { finish, bufferId }) -> forecastRerun over the posted DPRs: open = activities not complete, off the
//   path when their total float is above 0; the buffer's remaining hours = its planned hours less its logged work.
// bookRows(read, gantt) -> writeBackPlan rows from the vessel book's activity table, the stable ID = the No column (never the task text);
//   start / finish = the Actual start / Actual finish column when the book has one, else Start / Finish.
// writeOps(dsv, plan, logbook) -> { ops, appended, already }: patchXlsx ops: the posted rows after the book's Last Row appended to the Logbook
//   (logRowsOp, End formulas kept), progress and actual cells set on the row of their ID; an actual whose cell holds a formula is written to
//   the Solvarium notes sheet instead, so no formula is overwritten.
import { actualsFromLog, forecastRerun } from '../../analysis/xlg/fieldActuals.ts';
import { clock, moment } from '../../analysis/xlg/fieldUtil.ts';
import { hpdFor } from './activityTypes.js';
import { logRowsOp } from '../../io/xlsxPatch.ts';

export interface FieldScheduleRow {
  id: string;
  pct: number;
  actStart: number;
  actFinish: number | null;
  remain: number;
  source: 'dpr';
}

export interface ToScheduleResult {
  actuals: Record<string, any>;
  unknown: string[];
  rows: FieldScheduleRow[];
  statusDay: number;
}

export interface BookRowItem {
  id: string;
  row: number;
  progress: number;
  cols: { start: string; finish: string };
  start: { value: null; f: any };
  finish: { value: null; f: any };
}

export interface WriteOpsResult {
  ops: any[];
  appended: number;
  already: number;
}

const minOf = (s: unknown): number => { const [d, hm] = String(s).split(' '); return moment(d, clock(hm || '00:00') ?? 0) ?? 0; };
const col = (c: number): string => { let s = ''; for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

export function planHours(project: any): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of project.activities || []) out[a.id] = Math.round(a.dur * hpdFor(project, a.cal) * 100) / 100;
  return out;
}

export function toSchedule(project: any, logbook: any[], { day0Min, cutoff = null }: { day0Min: number; cutoff?: string | null }): ToScheduleResult {
  const H = planHours(project), named = [...new Set<string>(logbook.map((r) => r.activity).filter(Boolean))];
  const plan = Object.fromEntries(named.filter((id) => id in H).map((id) => [id, H[id]])), unknown = named.filter((id) => !(id in H));
  const cut = cutoff ? minOf(cutoff) : undefined, actuals = actualsFromLog(logbook, plan, cut != null ? { cutoff: cut } : {});
  const dayOf = (m: number): number => Math.floor((m - day0Min) / 1440), byId = new Map<string, any>(project.activities.map((a: any) => [a.id, a]));
  const rows: FieldScheduleRow[] = Object.entries<any>(actuals).filter(([, a]) => a.status !== 'Not started').map(([id, a]) => {
    const hpd = hpdFor(project, byId.get(id).cal);
    return { id, pct: Math.round(a.progress * 100), actStart: Math.max(0, dayOf(minOf(a.start))), actFinish: a.finish ? Math.max(0, dayOf(minOf(a.finish))) + 1 : null,
      remain: a.finish ? 0 : Math.ceil(a.remainingH / hpd - 1e-9), source: 'dpr' as const };
  });
  const last = logbook.length ? Math.max(...logbook.map((r) => r.end)) : day0Min;
  return { actuals, unknown, rows, statusDay: Math.max(0, dayOf(cut ?? last)) };
}

export function forecastFor(project: any, cpm: any, logbook: any[], { finish, bufferId = null }: { finish: any; bufferId?: string | null }): any {
  const byDpr = new Map<string, any[]>();
  for (const r of logbook) { if (!byDpr.has(r.dpr)) byDpr.set(r.dpr, []); byDpr.get(r.dpr)!.push(r); }
  const dprs = [...byDpr.entries()].map(([id, rows]) => ({ id, confirmed: true, rows })); // only a confirmed DPR is ever posted (F128)
  const H = planHours(project), tf: Record<string, number> = (cpm && cpm.TF) || {};
  const logged = (id: string): number => logbook.filter((r) => r.activity === id && r.category === 'Operational').reduce((s, r) => s + (r.end - r.start) / 60, 0);
  const buffer = bufferId && bufferId in H ? { id: bufferId, remainingH: Math.max(0, H[bufferId] - logged(bufferId)) } : null;
  const open = project.activities.filter((a: any) => a.status !== 'Complete' && a.id !== bufferId).map((a: any) => ({ id: a.id, offPath: tf[a.id] > 0 }));
  return forecastRerun({ finish, dprs, buffer, open });
}

// shortcut: the book's No must equal the schedule's activity ID; a book numbered 1..n against A-codes matches no row (the panel shows 0 cells), add an ID map when a real book needs one
export function bookRows(read: any, gantt: any): any[] {
  const a = read.activities, c = a.cols, sh = (k: 'start' | 'finish'): string => (c['Actual ' + k] != null ? 'Actual ' + k : k === 'start' ? 'Start' : 'Finish');
  const S = sh('start'), F = sh('finish');
  return gantt.rows.map((g: any) => ({ id: String(g.no), row: g.row, progress: g.progress ?? 0, cols: { start: S, finish: F },
    start: { value: null, f: S === 'Start' ? g.startF : null }, finish: { value: null, f: F === 'Finish' ? g.endF : null } }));
}

export function writeOps(dsv: any, plan: any, logbook: any[]): WriteOpsResult {
  const { book, read, inputs } = dsv, ops: any[] = [], L = read.log;
  let appended = 0, already = 0;
  if (L) {
    const fresh = logbook.filter((r) => r.start >= L.end).sort((x, y) => x.start - y.start);
    already = logbook.length - fresh.length;
    if (fresh.length) {
      const rows = [...L.rows, ...fresh.map((r) => ({ start: r.start, type: r.type || r.written, desc: r.desc, sealine: r.sealine, platform: r.loc, spool: r.spool, note: r.dpr }))];
      ops.push(logRowsOp(book, read, rows, Math.max(...fresh.map((r) => r.end))));
      appended = fresh.length;
    }
  }
  const a = read.activities, rows = inputs.gantt ? bookRows(read, inputs.gantt) : [], byId = new Map(rows.map((r) => [r.id, r]));
  for (const cell of plan.cells) {
    const r = byId.get(cell.id);
    const k = cell.col.replace(/^solvarium /, '') as 'start' | 'finish', name = r && (cell.col === 'progress' ? 'Progress' : r.cols[k]);
    if (!r || !name || a.cols[name] == null) continue; // a column the book does not have: nothing to write there
    const ref = col(a.cols[name]) + r.row;
    const v = cell.col === 'progress' ? cell.value : { d: minOf(cell.value) };
    if (/^solvarium /.test(cell.col)) ops.push({ op: 'note', sheet: a.sheet, ref, note: `Actual ${k} ${cell.value} (the cell keeps its formula)` });
    else ops.push({ op: 'set', sheet: a.sheet, ref, v });
  }
  return { ops, appended, already };
}
