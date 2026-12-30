// Solvarium Field (rows 10-11, XLG-100..139): day and clock helpers shared by the field cores. Pure: whole days as ISO dates
// ('2026-02-13'), clock times as minutes of the day (0..1440), moments as minutes since 1970-01-01 00:00 local (an integer).
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export const MONTHS = MON;

/** '2026-02-13' -> days since 1970-01-01 (throws on anything else). */
export function dayNo(iso: unknown): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!m) throw new Error('not a date: ' + iso);
  const y = +m[1], mo = +m[2], d = +m[3], n = Date.UTC(y, mo - 1, d) / 86400000;
  if (isoOf(n) !== iso) throw new Error('not a date: ' + iso);
  return n;
}
export function isoOf(n: number): string { return new Date(n * 86400000).toISOString().slice(0, 10); }
export const addDays = (iso: unknown, k: number): string => isoOf(dayNo(iso) + k);
/** ISO day -> 0 = Sunday .. 6 = Saturday */
export const weekday = (iso: unknown): number => (dayNo(iso) + 4) % 7;
/** days in the month of an ISO day */
export const monthEnd = (y: number, m: number): string => isoOf(Date.UTC(y, m, 0) / 86400000); // m 1-based

/** 'hh:mm' (00:00..24:00) -> minutes, else null */
export function clock(s: unknown): number | null {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(s == null ? '' : s).trim());
  if (!m) return null;
  const v = +m[1] * 60 + +m[2];
  return +m[2] < 60 && v <= 1440 ? v : null;
}
/** minutes between two clock times; a 'to' at or before 'from' runs past midnight (21:00 - 06:00 = 9 h) */
export function span(from: unknown, to: unknown): number | null {
  const a = clock(from), b = clock(to);
  if (a == null || b == null) return null;
  return b > a ? b - a : b + 1440 - a;
}
export const moment = (iso: unknown, min: number): number => dayNo(iso) * 1440 + min;
export function momentIso(t: number): string { const d = Math.floor(t / 1440), m = t - d * 1440; return isoOf(d) + ' ' + String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
/** hours to 2 decimals, as the books print them */
export const h2 = (min: number): number => Math.round(min / 60 * 100) / 100;
export const r1 = (x: number): number => Math.round(x * 10) / 10;

/** Text date as the report writes it -> ISO day, else null. Day before month ('12/02', '13.02', '17-Feb', '23 NOV 25',
 *  '10-Dec-25', '11 December 2025', '2025-12-10'); a missing year comes from `ref` (the nearest such date to ref). */
export function textDate(s: unknown, ref?: string | null): string | null {
  const t = String(s == null ? '' : s).trim().toLowerCase();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2}|\d{4}))?$/.exec(t);
  if (m) return withYear(+m[1], +m[2], m[3], ref);
  m = /^(\d{1,2})[\s_-]*([a-z]{3})[a-z]*[\s_.-]*(\d{2}|\d{4})?$/.exec(t);
  if (m && MON.includes(m[2])) return withYear(+m[1], MON.indexOf(m[2]) + 1, m[3], ref);
  return null;
}
function withYear(d: number, mo: number, y: string | undefined, ref?: string | null): string | null {
  if (y) return valid(y.length === 2 ? 2000 + +y : +y, mo, d);
  if (!ref) return null;
  const ry = +ref.slice(0, 4), cands = [ry - 1, ry, ry + 1].map(yy => valid(yy, mo, d)).filter(Boolean);
  if (!cands.length) return null;
  const r = dayNo(ref);
  return cands.reduce((a: any, b: any) => Math.abs(dayNo(b) - r) < Math.abs(dayNo(a) - r) ? b : a);
}
function valid(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const iso = `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  try { dayNo(iso); return iso; } catch { return null; }
}
/** '12 Feb' for an ISO day */
export const dm = (iso: string): string => iso.slice(8, 10) + ' ' + MON[+iso.slice(5, 7) - 1].replace(/^./, (c: any) => c.toUpperCase());
/** '2026-02-04 06:00' (or 'T', or a bare day = 00:00) -> moment in minutes, else null */
export function atMoment(s: unknown): number | null {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?$/.exec(String(s == null ? '' : s).trim());
  if (!m) return null;
  const c = m[2] ? clock(m[2]) : 0;
  try { return c == null ? null : moment(m[1], c); } catch { return null; }
}
