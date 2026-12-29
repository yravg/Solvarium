// Time and number helpers of the field books (HLV / PLV, canvas rows 8-9). A moment is an integer of minutes since 1970-01-01 00:00 in the
// book's local time (LT, no zone and no DST: offshore report days are fixed 24 h); a day number is floor(minute / 1440). Rounding is
// Math.round (half up), the same in solvarium-xlg (`(x * f + 0.5).floor() / f`), so a rounded number reads the same in JS and Rust.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAY = 1440;

/** 'YYYY-MM-DD' or 'YYYY-MM-DD HH:MM' -> minutes; throws on anything else */
export function toMin(s: string | number): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(String(s));
  if (!m) throw new Error(`fieldTime: '${s}' is not YYYY-MM-DD[ HH:MM]`);
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]) / 60000 + (m[4] ? +m[4] * 60 + +m[5] : 0);
  if (new Date(t * 60000).getUTCDate() !== +m[3] || (m[4] && (+m[4] > 23 || +m[5] > 59))) throw new Error(`fieldTime: '${s}' is not a date`);
  return t;
}
const d2 = (n: number): string => String(n).padStart(2, '0');
/** minutes -> 'YYYY-MM-DD HH:MM' */
export function isoOf(min: number): string { const d = new Date(min * 60000); return `${d.getUTCFullYear()}-${d2(d.getUTCMonth() + 1)}-${d2(d.getUTCDate())} ${d2(d.getUTCHours())}:${d2(d.getUTCMinutes())}`; }
/** minutes -> '01 Feb' */
export function fmtDay(min: number): string { const d = new Date(min * 60000); return `${d2(d.getUTCDate())} ${MON[d.getUTCMonth()]}`; }
/** minutes -> '01 Feb 06:00' */
export function fmt(min: number): string { return fmtDay(min) + ' ' + isoOf(min).slice(11); }
/** weekday of a day number, 0 = Monday */
export const weekday = (day: number): number => ((day % 7) + 10) % 7;
export const round = (x: number, dp = 0): number => { const f = 10 ** dp; return Math.round(x * f) / f; };
/** x rounded to dp decimals and written with exactly dp decimals */
export const fixed = (x: number, dp: number): string => round(x, dp).toFixed(dp);
