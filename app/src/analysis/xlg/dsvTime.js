// Minute clock of the DSV book cores (XLG-20..59): every moment is an integer count of minutes since 1970-01-01 00:00 UTC, the book's
// local time read as UTC (the sheets carry no zone). Days are 1440 minutes. JS helpers only; the Rust ports take the same integers.
export const MIN_DAY = 1440;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** 'YYYY-MM-DD HH:MM' (or 'YYYY-MM-DD') to minutes; throws on anything else */
export function tmin(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(String(s));
  if (!m) throw new Error(`not a date (YYYY-MM-DD HH:MM): ${s}`);
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  if (new Date(t).getUTCDate() !== +m[3]) throw new Error(`not a date (YYYY-MM-DD HH:MM): ${s}`);
  return t / 60000;
}
const d = (min) => new Date(min * 60000);
const p2 = (n) => String(n).padStart(2, '0');
/** '14-Feb 06:00' (the book's own style); year added with { year: true } */
export function fmtMin(min, { year = false, time = true } = {}) {
  if (min == null || !Number.isFinite(min)) return '';
  const x = d(min), day = p2(x.getUTCDate()) + '-' + MON[x.getUTCMonth()] + (year ? '-' + String(x.getUTCFullYear()).slice(2) : '');
  return time ? day + ' ' + p2(x.getUTCHours()) + ':' + p2(x.getUTCMinutes()) : day;
}
/** 'YYYY-MM-DD' of a minute */
export const isoOfMin = (min) => d(min).toISOString().slice(0, 10);
export const weekdayOf = (min) => WD[d(min).getUTCDay()];
export const hourOf = (min) => d(min).getUTCHours();
/** Excel serial (1900 system, fraction = time of day) to minutes, rounded to the minute */
export const minOfSerial = (serial) => Math.round((serial - 25569) * MIN_DAY);
export const serialOfMin = (min) => min / MIN_DAY + 25569;
