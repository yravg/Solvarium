// FEAT-04 (owner decision 2026-10-05): the dates the imported P6 file holds, with their hours, as information the planner can show or hide
// (shown by default). Display only: the engine never reads them, so scheduling is unchanged.
//
// project.p6Exact = { v: 1, day0: 'YYYY-MM-DD', rows: { <activity id>: [ES, EF, LS, LF, AS, AF, RS, RF, TS, TE] } }
//   each value is minutes after day0 00:00 (P6 wall-clock, read as UTC like io/xer.js) or null when the file has no such date.
//   ES/EF early, LS/LF late, AS/AF actual, RS/RF remaining early (restart / reend), TS/TE planned (target).
// Kept on the project (not in the import meta) so a saved version keeps them; compact so a 3,000-activity file stays small.
// Pure and import-free (io/xer.js uses it on import; the month name of the display is passed in by the caller).

import {
  wasmP6DatesDayBatch,
  wasmP6DatesDeltaBatch,
  wasmP6DatesProjectFinish,
} from '../../engine/analysisWasmBridge.ts';

export type P6Field = 'ES' | 'EF' | 'LS' | 'LF' | 'AS' | 'AF' | 'RS' | 'RF' | 'TS' | 'TE';
export type P6DispUnit = 'd' | 'h:mm' | 'h:mm:ss' | string;

export interface P6ExactRecord {
  v: 1;
  day0: string;
  rows: Record<string, Array<number | null>>;
}

export interface P6DatesProject {
  p6Exact?: P6ExactRecord | null;
  [key: string]: unknown;
}

export type P6DatesMap = Record<P6Field, number | null>;

export interface P6EngineDateLike {
  ms?: number | null;
  minute?: boolean;
}

export interface P6DeltaResult {
  v: number | null;
  text: string;
  differs: boolean;
}

export interface P6ViewRow {
  start: string;
  finish: string;
  ds: P6DeltaResult;
  df: P6DeltaResult;
  differs: boolean;
  early: string | null;
  late: string | null;
  actual: string | null;
  remaining: string | null;
  planned: string | null;
}

export interface P6ViewHandle {
  disp: P6DispUnit;
  fmt: (ms: number | null | undefined) => string;
  row: (id: string | number, eng?: { s?: P6EngineDateLike | null; f?: P6EngineDateLike | null; finishDay?: boolean } | null) => P6ViewRow | null;
}

const P6_FIELDS: readonly P6Field[] = ['ES', 'EF', 'LS', 'LF', 'AS', 'AF', 'RS', 'RF', 'TS', 'TE'];
const MIN = 60000, DAY = 86400000;
const pad = (n: number): string => String(n).padStart(2, '0');
const day0Ms = (iso: unknown): number | null => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };

/** day0: 'YYYY-MM-DD'; dates: { id: { ES: Date|null, ... } } -> the project.p6Exact record, or null when no activity has a date. */
export function buildP6Exact(day0: string, dates: Record<string, Partial<Record<P6Field, Date | null>>> | null | undefined): P6ExactRecord | null {
  const base = day0Ms(day0); if (base == null) return null;
  const rows: Record<string, Array<number | null>> = {}; let any = false;
  for (const [id, d] of Object.entries(dates || {})) {
    const row = P6_FIELDS.map(f => (d && d[f] instanceof Date && !isNaN(d[f]!.getTime()) ? Math.round((d[f]!.getTime() - base) / MIN) : null));
    if (row.some(v => v != null)) { rows[id] = row; any = true; }
  }
  return any ? { v: 1, day0: String(day0).slice(0, 10), rows } : null;
}

export const hasP6Dates = (project: P6DatesProject | null | undefined): boolean =>
  !!(project && project.p6Exact && project.p6Exact.rows && Object.keys(project.p6Exact.rows).length);

/** The P6 dates of one activity as UTC ms ({ ES, EF, ... }, null for a missing one), or null. */
export function p6Of(project: P6DatesProject | null | undefined, id: string | number): P6DatesMap | null {
  const x = project && project.p6Exact, row = x && x.rows && x.rows[String(id)];
  if (!row || !x) return null;
  const base = day0Ms(x.day0);
  const out = {} as P6DatesMap;
  P6_FIELDS.forEach((f, i) => { out[f] = row[i] == null || base == null ? null : base + row[i]! * MIN; });
  return out;
}

// the Start / Finish P6 itself shows: the actual date once there is one, else the (remaining) early date
const p6StartMs = (r: P6DatesMap | null | undefined): number | null => (r ? r.AS ?? r.ES ?? r.RS ?? null : null);
const p6FinishMs = (r: P6DatesMap | null | undefined): number | null => (r ? r.AF ?? r.EF ?? r.RF ?? null : null);

/** The setting (gantt.p6Dates): null = the default, ON whenever the project carries P6 dates; false hides them; true shows them. */
export const p6DatesOn = (project: P6DatesProject | null | undefined, gantt?: { p6Dates?: boolean | null } | null): boolean =>
  hasP6Dates(project) && !(gantt && gantt.p6Dates === false);

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** dd-MMM-yy hh:mm in the header's display unit: 'd' drops the time, 'h:mm:ss' adds the seconds. monthName(m) gives the UI language's month. */
export function fmtP6(ms: number | null | undefined, disp: P6DispUnit = 'h:mm', monthName?: (m: number) => string): string {
  if (ms == null) return '—';
  const d = new Date(ms);
  const mon = String(monthName ? monthName(d.getUTCMonth()) : MON[d.getUTCMonth()]).replace(/\./g, '');
  const day = pad(d.getUTCDate()) + '-' + mon + '-' + pad(d.getUTCFullYear() % 100);
  if (disp === 'd') return day;
  const hm = pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
  return day + ' ' + (disp === 'h:mm:ss' ? hm + ':' + pad(d.getUTCSeconds()) : hm);
}

/** The calendar day (UTC midnight ms) a P6 date falls on; a finish stamped 00:00 ends the day before (P6 24 h calendars). */
export function p6Day(ms: number | null | undefined, finish?: boolean): number | null {
  if (ms == null) return null;
  const d = Math.floor(ms / DAY) * DAY;
  return finish && ms === d ? d - DAY : d;
}

/** Batch p6Day (Rust/WASM accelerated). */
export function p6DayBatch(msList: Array<number | null | undefined>, finishFlags: boolean[]): Array<number | null> {
  const n = msList.length;
  if (n > 0) {
    const msArr = Float64Array.from(msList, (v) => (v == null ? NaN : v));
    const finArr = Uint8Array.from(finishFlags, (f) => (f ? 1 : 0));
    const w = wasmP6DatesDayBatch(msArr, finArr);
    if (w) return Array.from(w, (v) => (Number.isNaN(v) ? null : v));
  }
  return msList.map((m, i) => p6Day(m, finishFlags[i]));
}

/** Batch p6Delta numeric values & differs flags (Rust/WASM accelerated). */
export function p6DeltaBatch(
  p6List: Array<number | null | undefined>,
  engList: Array<P6EngineDateLike | null | undefined>,
  finishFlags: boolean[],
): Array<{ v: number | null; differs: boolean }> {
  const n = p6List.length;
  if (n > 0) {
    const p6Arr = Float64Array.from(p6List, (v) => (v == null ? NaN : v));
    const engArr = Float64Array.from(engList, (e) => (e && e.ms != null ? e.ms : NaN));
    const minArr = Uint8Array.from(engList, (e) => (e && e.minute ? 1 : 0));
    const finArr = Uint8Array.from(finishFlags, (f) => (f ? 1 : 0));
    const w = wasmP6DatesDeltaBatch(p6Arr, engArr, minArr, finArr);
    if (w) {
      const out: Array<{ v: number | null; differs: boolean }> = new Array(n);
      for (let i = 0; i < n; i++) {
        out[i] = { v: Number.isNaN(w[i * 2]) ? null : w[i * 2], differs: w[i * 2 + 1] !== 0 };
      }
      return out;
    }
  }
  return p6List.map((p, i) => {
    const r = p6Delta(p, engList[i], { finish: !!finishFlags[i] });
    return { v: r.v, differs: r.differs };
  });
}

/**
 * P6 date minus the engine date. eng: { ms, minute } — minute: the engine date is a moment (P6-parity minute CPM),
 * else a day of the day grid (UTC midnight; for a finish the last working day). -> { v, text, differs } (v in days or ms).
 */
export function p6Delta(p6ms: number | null | undefined, eng: P6EngineDateLike | null | undefined, { finish = false, disp = 'h:mm' }: { finish?: boolean; disp?: P6DispUnit } = {}): P6DeltaResult {
  if (p6ms == null || !eng || eng.ms == null) return { v: null, text: '—', differs: false };
  if (!eng.minute) {
    const dd = Math.round((p6Day(p6ms, finish)! - eng.ms) / DAY);
    return { v: dd, text: dd === 0 ? '0' : (dd > 0 ? '+' : '−') + Math.abs(dd) + 'd', differs: dd !== 0 };
  }
  const dm = p6ms - eng.ms, a = Math.abs(dm);
  if (a < MIN) return { v: 0, text: '0', differs: false };
  const sign = dm > 0 ? '+' : '−';
  if (disp === 'd') return { v: dm, text: sign + (Math.round(a / DAY * 10) / 10) + 'd', differs: true };
  const days = Math.floor(a / DAY), rest = a - days * DAY, hh = Math.floor(rest / 3600000), mm = Math.floor((rest % 3600000) / MIN), ss = Math.floor((rest % MIN) / 1000);
  const t = days ? days + 'd ' + pad(hh) + ':' + pad(mm) : hh + 'h' + (mm ? ' ' + pad(mm) + 'm' : '');
  return { v: dm, text: sign + t + (disp === 'h:mm:ss' && ss ? ' ' + pad(ss) + 's' : ''), differs: true };
}

/** The latest P6 finish of the file (actual, else early, else remaining): the project finish P6 reports. */
export function p6ProjectFinish(project: P6DatesProject | null | undefined): number | null {
  const x = project && project.p6Exact; if (!x || !x.rows) return null;
  const base = day0Ms(x.day0); if (base == null) return null;
  const vals = Object.values(x.rows);
  if (vals.length > 0) {
    const n = vals.length;
    const af = new Float64Array(n);
    const ef = new Float64Array(n);
    const rf = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const r = vals[i];
      af[i] = r[5] == null ? NaN : r[5];
      ef[i] = r[1] == null ? NaN : r[1];
      rf[i] = r[7] == null ? NaN : r[7];
    }
    const w = wasmP6DatesProjectFinish(af, ef, rf, base);
    if (w !== null) return Number.isNaN(w) ? null : w;
  }
  let max: number | null = null;
  for (const row of vals) { const v = row[5] ?? row[1] ?? row[7]; if (v != null && (max == null || v > max)) max = v; }
  return max == null ? null : base + max * MIN;
}

/** The P6 stamp ('YYYY-MM-DD HH:MM') of a ms value, the format the XER writer uses. */
export const p6Stamp = (ms: number): string => { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };

/**
 * What the screens show (Gantt columns, inspector, KPI) or null when the setting is off / the project has no P6 dates.
 * opts: disp (the header's display unit d | h:mm | h:mm:ss), monthName(m) (the UI language's month).
 * row(id, eng): eng = { s: { ms, minute }, f: { ms, minute }, finishDay } the engine dates the same screen shows.
 */
export function p6View(
  project: P6DatesProject | null | undefined,
  gantt?: { p6Dates?: boolean | null } | null,
  { disp = 'h:mm', monthName }: { disp?: P6DispUnit; monthName?: (m: number) => string } = {},
): P6ViewHandle | null {
  if (!p6DatesOn(project, gantt)) return null;
  const fmt = (ms: number | null | undefined): string => fmtP6(ms, disp, monthName);
  return {
    disp, fmt,
    row(id, eng) {
      const r = p6Of(project, id); if (!r) return null;
      const s = p6StartMs(r), f = p6FinishMs(r);
      const ds = p6Delta(s, eng && eng.s, { disp }), df = p6Delta(f, eng && eng.f, { finish: !!(eng && eng.finishDay), disp });
      const pair = (a: number | null, b: number | null): string | null => (a == null && b == null ? null : fmt(a) + ' \u2192 ' + fmt(b));
      return {
        start: fmt(s), finish: fmt(f), ds, df, differs: ds.differs || df.differs,
        early: pair(r.ES, r.EF), late: pair(r.LS, r.LF), actual: pair(r.AS, r.AF), remaining: pair(r.RS, r.RF), planned: pair(r.TS, r.TE),
      };
    },
  };
}
