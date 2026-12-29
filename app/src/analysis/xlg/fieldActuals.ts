// XLG-120..123 DPR to schedule (board 51): time log to Logbook rows, actuals at the cut-off, forecast re-run with what moved it, and the
// write-back plan for the vessel book. Pure; moments are minutes (fieldUtil), hours print to 2 decimals.
// logbookRows(dpr, { types, dayStart }) -> { rows, total, closes, toConfirm, leftOut }
//   dpr: { id, date: ISO (report day, from dayStart to dayStart next day), confirmed, streams: [{ name, meanwhile, rows: [{ from: 'hh:mm',
//   to, type (as written), desc, sealine, loc, spool, activity }] }] }; types: [{ name, category }] (the book's lookup). A written type that
//   equals a lookup name (case, spaces and punctuation aside) is sure; anything else gets the closest name by word overlap, to confirm.
//   A meanwhile stream (ROV dive next to the divers) is named in leftOut and never posted. The day closes at exactly 24.00 h.
// actualsFromLog(rows, plan, { cutoff }) -> { [activity]: { start, finish, progress, remainingH, status } }
//   plan: { id: planned hours }. Only Operational rows are progress; downtime rows stay on their activity as standby (board 52 reads them).
// forecastRerun({ finish, dprs, buffer, open }) -> { before, after, deltaH, lines, shifted, stay }
//   Each downtime row (and each row flagged rework) of a confirmed DPR is a line; a row with `until` runs on to that clock (the weather
//   restart). The buffer absorbs min(its remaining hours, the sum of the lines). open: [{ id, offPath }].
// writeBackPlan(book, { logbook, actuals }) -> { append, cells, progress, starts, finishes, formulasOverwritten, complete, wasComplete }
//   book: { rows: [{ id, progress, start: { value, f }, finish: { value, f } }] }; matched by the stable ID, never by the activity text.
import { clock, span, moment, momentIso, h2, dayNo, isoOf } from './fieldUtil.ts';
import {
  wasmFieldActualsFromLog,
  wasmFieldForecastRerun,
  wasmFieldInWindow,
} from '../../engine/analysisWasmBridge.ts';

export interface LogbookTypeDef {
  name: string;
  category: string;
}

export interface DprStreamRow {
  from: string;
  to: string;
  type: string;
  desc?: string;
  sealine?: string;
  loc?: string;
  spool?: string;
  activity?: string | null;
  rework?: boolean;
  until?: string | null;
}

export interface DprInput {
  id: string;
  date: string;
  confirmed?: boolean;
  streams?: Array<{ name: string; meanwhile?: boolean; rows?: DprStreamRow[] }>;
}

export interface LogbookRow {
  dpr: string;
  date: string;
  from: string;
  to: string;
  start: number;
  end: number;
  hours: number;
  written: string;
  type: string | null;
  category: string | null;
  sure: boolean;
  desc: string;
  sealine: string;
  loc: string;
  spool: string;
  activity: string | null;
  rework: boolean;
  until: string | null;
}

export interface ActivityActualEntry {
  start: string | null;
  finish: string | null;
  progress: number;
  remainingH: number;
  status: 'Not started' | 'In progress' | 'Complete';
}

export interface WriteBackBookRow {
  id: string;
  progress: number;
  start?: { value?: string; f?: string };
  finish?: { value?: string; f?: string };
  [k: string]: unknown;
}

const key = (s: unknown): string => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const words = (s: unknown): Set<string> => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean));
function proposeType(written: string, types: LogbookTypeDef[]): { type: string | null; category: string | null; sure: boolean } {
  const exact = types.find((t) => key(t.name) === key(written));
  if (exact) return { type: exact.name, category: exact.category, sure: true };
  const W = words(written);
  const score = (t: LogbookTypeDef): number => { const T = words(t.name); let k = 0; for (const w of W) if (T.has(w)) k++; return k / Math.max(1, Math.max(W.size, T.size)); };
  const best = [...types].sort((a, b) => score(b) - score(a))[0];
  return best && score(best) > 0 ? { type: best.name, category: best.category, sure: false } : { type: null, category: null, sure: false };
}

export function logbookRows(dpr: DprInput, { types = [], dayStart = '06:00' }: { types?: LogbookTypeDef[]; dayStart?: string } = {}) {
  const d0 = clock(dayStart) as number, rows: LogbookRow[] = [], leftOut: string[] = [];
  for (const st of dpr.streams || []) {
    if (st.meanwhile) { leftOut.push(st.name); continue; }
    for (const r of st.rows || []) {
      const a = clock(r.from) as number | null, mins = span(r.from, r.to) as number | null;
      if (a == null || mins == null) throw new Error(`${dpr.id}: bad time ${r.from}-${r.to}`);
      const start = (moment(dpr.date, a) as number) + (a < d0 ? 1440 : 0), p = proposeType(r.type, types);
      rows.push({
        dpr: dpr.id, date: isoOf(Math.floor(start / 1440)) as string, from: r.from, to: r.to, start, end: start + mins, hours: h2(mins) as number, written: r.type,
        type: p.type, category: p.category, sure: p.sure, desc: r.desc || '', sealine: r.sealine || '', loc: r.loc || '', spool: r.spool || '',
        activity: r.activity || null, rework: !!r.rework, until: r.until || null,
      });
    }
  }
  rows.sort((p, q) => p.start - q.start);
  const minutes = rows.reduce((s, r) => s + r.end - r.start, 0);
  return { rows, total: h2(minutes) as number, closes: minutes === 1440, toConfirm: rows.filter((r) => !r.sure), leftOut };
}

export function actualsFromLog(rows: LogbookRow[], plan: Record<string, number> = {}, { cutoff }: { cutoff?: number | null } = {}): Record<string, ActivityActualEntry> {
  const ids = Object.keys(plan);
  if (ids.length) {
    const idMap = new Map<string, number>(ids.map((id, i) => [id, i]));
    const planHours = new Float64Array(ids.length);
    for (let i = 0; i < ids.length; i++) planHours[i] = plan[ids[i]];
    const actIds = new Int32Array(rows.length);
    const starts = new Float64Array(rows.length);
    const ends = new Float64Array(rows.length);
    const isOp = new Uint8Array(rows.length);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const ai = r.activity != null ? idMap.get(r.activity) : undefined;
      actIds[i] = ai === undefined ? -1 : ai;
      starts[i] = r.start;
      ends[i] = r.end;
      isOp[i] = r.category === 'Operational' ? 1 : 0;
    }
    const wr = wasmFieldActualsFromLog(actIds, starts, ends, isOp, planHours, cutoff ?? null);
    if (wr) {
      const ST: Array<'Not started' | 'In progress' | 'Complete'> = ['Not started', 'In progress', 'Complete'];
      const out: Record<string, ActivityActualEntry> = {};
      for (let i = 0; i < ids.length; i++) {
        const o = i * 5;
        out[ids[i]] = {
          start: Number.isNaN(wr[o]) ? null : (momentIso(wr[o]) as string),
          finish: Number.isNaN(wr[o + 1]) ? null : (momentIso(wr[o + 1]) as string),
          progress: wr[o + 2],
          remainingH: wr[o + 3],
          status: ST[wr[o + 4]] ?? 'Not started',
        };
      }
      return out;
    }
  }
  const out: Record<string, ActivityActualEntry> = {};
  for (const id of Object.keys(plan)) {
    const mine = rows.filter((r) => r.activity === id && (cutoff == null || r.start < cutoff));
    if (!mine.length) { out[id] = { start: null, finish: null, progress: 0, remainingH: plan[id], status: 'Not started' }; continue; }
    const work = mine.filter((r) => r.category === 'Operational');
    const done = work.reduce((s, r) => s + r.end - r.start, 0) / 60, progress = Math.min(1, Math.round(done / plan[id] * 100) / 100);
    const finish = progress >= 1 ? Math.max(...mine.map((r) => r.end)) : null;
    out[id] = {
      start: momentIso(Math.min(...mine.map((r) => r.start))) as string, finish: finish == null ? null : (momentIso(finish) as string), progress,
      remainingH: Math.max(0, Math.round((plan[id] - done) * 100) / 100), status: progress >= 1 ? 'Complete' : 'In progress',
    };
  }
  return out;
}

export function forecastRerun({ finish, dprs = [], buffer = null, open = [] }: {
  finish: string;
  dprs?: Array<{ id: string; confirmed?: boolean; rows: LogbookRow[] }>;
  buffer?: { id: string; remainingH: number } | null;
  open?: Array<{ id: string; offPath?: boolean }>;
}) {
  const [day, hm] = finish.split(' '), before = moment(day, clock(hm) as number) as number;
  const flatMeta: Array<{ dpr: string; activity: string | null; text: string }> = [];
  let totalRows = 0;
  for (const d of dprs) totalRows += d.rows.length;
  if (totalRows || open.length) {
    const rConf = new Uint8Array(totalRows);
    const rOp = new Uint8Array(totalRows);
    const rRew = new Uint8Array(totalRows);
    const rStart = new Float64Array(totalRows);
    const rEnd = new Float64Array(totalRows);
    const rUntil = new Float64Array(totalRows);
    let idx = 0;
    for (const d of dprs) {
      const conf = d.confirmed ? 1 : 0;
      for (const r of d.rows) {
        rConf[idx] = conf;
        rOp[idx] = r.category === 'Operational' ? 1 : 0;
        rRew[idx] = r.rework ? 1 : 0;
        rStart[idx] = r.start;
        rEnd[idx] = r.end;
        rUntil[idx] = r.until ? (clock(r.until) as number) : NaN;
        flatMeta.push({ dpr: d.id, activity: r.activity, text: r.desc || r.written });
        idx++;
      }
    }
    const openOff = new Uint8Array(open.length);
    for (let i = 0; i < open.length; i++) openOff[i] = open[i].offPath ? 1 : 0;
    const wr = wasmFieldForecastRerun(before, rConf, rOp, rRew, rStart, rEnd, rUntil, !!buffer, buffer ? buffer.remainingH : 0, openOff);
    if (wr && wr.length >= 6) {
      const lines: Array<{ dpr: string | null; activity: string | null; text: string; h: number }> = [];
      const nLines = wr[5];
      for (let k = 0; k < nLines; k++) {
        const m = flatMeta[wr[6 + k * 2]];
        lines.push({ dpr: m.dpr, activity: m.activity, text: m.text, h: wr[7 + k * 2] });
      }
      if (buffer) lines.push({ dpr: null, activity: buffer.id, text: 'Buffer ' + buffer.id + ' absorbed', h: wr[2] });
      return {
        before: momentIso(before) as string,
        after: momentIso(wr[0]) as string,
        deltaH: wr[1],
        lines,
        shifted: wr[3],
        stay: wr[4],
      };
    }
  }
  const lines: Array<{ dpr: string | null; activity: string | null; text: string; h: number }> = [];
  for (const d of dprs) {
    if (!d.confirmed) continue;
    for (const r of d.rows) {
      if (r.category === 'Operational' && !r.rework) continue;
      let mins = r.end - r.start;
      if (r.until) { const u = clock(r.until) as number; let t = Math.floor(r.end / 1440) * 1440 + u; if (t < r.end) t += 1440; mins += t - r.end; }
      lines.push({ dpr: d.id, activity: r.activity, text: r.desc || r.written, h: Math.round(mins / 6) / 10 });
    }
  }
  const sum = lines.reduce((s, l) => s + l.h, 0);
  if (buffer) lines.push({ dpr: null, activity: buffer.id, text: 'Buffer ' + buffer.id + ' absorbed', h: -Math.min(buffer.remainingH, sum) });
  const deltaH = Math.round(lines.reduce((s, l) => s + l.h, 0) * 10) / 10;
  return {
    before: momentIso(before) as string, after: momentIso(before + Math.round(deltaH * 60)) as string, deltaH, lines,
    shifted: open.filter((o) => !o.offPath).length, stay: open.filter((o) => o.offPath).length,
  };
}

export function writeBackPlan(book: { rows: WriteBackBookRow[] }, { logbook = [], actuals = {} }: { logbook?: unknown[]; actuals?: Record<string, ActivityActualEntry> }) {
  const cells: Array<{ id: string; col: string; value: number | string }> = []; let progress = 0, starts = 0, finishes = 0;
  const wasComplete = book.rows.filter((r) => r.progress >= 1).length;
  const byId = new Map(book.rows.map((r) => [r.id, r]));
  for (const [id, a] of Object.entries(actuals)) {
    const row = byId.get(id);
    if (!row || a.status === 'Not started') continue;
    if (row.progress !== a.progress) { cells.push({ id, col: 'progress', value: a.progress }); progress++; }
    for (const k of ['start', 'finish'] as const) {
      if (!a[k] || (row[k] && row[k]!.value === a[k])) continue;
      // a cell holding a formula keeps it; the actual goes in the Solvarium actual column next to it
      cells.push({ id, col: row[k] && row[k]!.f ? 'solvarium ' + k : k, value: a[k]! });
      if (k === 'start') starts++; else finishes++;
    }
  }
  const formulasOverwritten = cells.filter((c) => { const cell = byId.get(c.id)![c.col] as { f?: string } | undefined; return cell && cell.f; }).length;
  const after = book.rows.filter((r) => (actuals[r.id] ? actuals[r.id].progress : r.progress) >= 1).length;
  return { append: logbook.length, cells, progress, starts, finishes, formulasOverwritten, complete: after, wasComplete, total: book.rows.length };
}

/** the cut-off window: confirmed DPRs whose report day falls in [from, to) (ISO days); an unconfirmed one is never posted */
export function inWindow<T extends { confirmed?: boolean; date: string }>(dprs: T[], from: string, to: string): { posted: T[]; waiting: T[] } {
  const a = dayNo(from) as number, b = dayNo(to) as number;
  if (dprs.length) {
    const conf = new Uint8Array(dprs.length);
    const days = new Int32Array(dprs.length);
    for (let i = 0; i < dprs.length; i++) { conf[i] = dprs[i].confirmed ? 1 : 0; days[i] = dayNo(dprs[i].date) as number; }
    const wr = wasmFieldInWindow(conf, days, a, b);
    if (wr) {
      const posted: T[] = [], waiting: T[] = [];
      for (let i = 0; i < dprs.length; i++) {
        if (wr[i] === 1) posted.push(dprs[i]);
        else if (wr[i] === 2) waiting.push(dprs[i]);
      }
      return { posted, waiting };
    }
  }
  return { posted: dprs.filter((d) => d.confirmed && (dayNo(d.date) as number) >= a && (dayNo(d.date) as number) < b), waiting: dprs.filter((d) => !d.confirmed && (dayNo(d.date) as number) >= a && (dayNo(d.date) as number) < b) };
}
