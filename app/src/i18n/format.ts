// T-17-08 · Locale formatter for dates and numbers on screen (Gantt axis, KPI cards, S-curve, histogram,
// Data tab). Display only: exports (XER, Spider, Excel) never call it, so files stay identical in every language.
// English keeps SchedMate's P6 look (15-Jul-24, 'Jul', 1,234); every other locale formats through Intl.
import { getLocale, intlTag } from './index.ts';
import { dateFmt } from '../util/userPrefs.ts';
import { dateWithOptions } from '../workspace/logic/wsSpiderOptions.ts';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const dtfCache = new Map<string, Intl.DateTimeFormat>();
const nfCache = new Map<string, Intl.NumberFormat>();
const dtf = (code: string, opts: Intl.DateTimeFormatOptions) => {
  const k = code + JSON.stringify(opts);
  if (!dtfCache.has(k)) dtfCache.set(k, new Intl.DateTimeFormat(intlTag(code), { timeZone: 'UTC', ...opts }));
  return dtfCache.get(k)!;
};
const nf = (code: string, opts: Intl.NumberFormatOptions) => {
  const k = code + JSON.stringify(opts);
  if (!nfCache.has(k)) nfCache.set(k, new Intl.NumberFormat(intlTag(code), opts));
  return nfCache.get(k)!;
};
const parts = (f: Intl.NumberFormat, n: number) => Object.fromEntries(f.formatToParts(n).map(p => [p.type, p.value]));

/** Numeric day date in a project date order (F50): DMY 31/05/2010, MDY 05/31/2010, YMD 2010-05-31; null for any other order. */
export function fmtDayOrder(utcMs: number, order: string) {
  const t = new Date(utcMs), d = pad(t.getUTCDate()), m = pad(t.getUTCMonth() + 1), y = t.getUTCFullYear();
  return order === 'DMY' ? d + '/' + m + '/' + y : order === 'MDY' ? m + '/' + d + '/' + y : order === 'YMD' ? y + '-' + m + '-' + d : null;
}

/** Day date: 15-Jul-24 in English, the locale's short day-month-year elsewhere; with a project date order (F50) the numeric form. utcMs = UTC midnight. */
export function fmtDay(utcMs: number, code = getLocale(), order?: string) {
  const o = order && fmtDayOrder(utcMs, order);
  if (o) return o;
  const d = new Date(utcMs), own = dateFmt(); // Workspace options, Additional page: the user's own date look
  if (own) return dateWithOptions(d.toISOString().slice(0, 10), own);
  if (code === 'en') return pad(d.getUTCDate()) + '-' + MON[d.getUTCMonth()] + '-' + String(d.getUTCFullYear()).slice(-2);
  return dtf(code, { day: '2-digit', month: 'short', year: '2-digit' }).format(d);
}

/** Month name (0-11) for axis headers: 'Jul' in English. */
export function monthShort(m: number, code = getLocale()) {
  if (code === 'en') return MON[m];
  return dtf(code, { month: 'short' }).format(Date.UTC(2024, m, 15));
}

/** Month and year for axis headers: 'Jul 2024' in English. */
export function monthYear(utcMs: number, code = getLocale()) {
  const d = new Date(utcMs);
  if (code === 'en') return MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  return dtf(code, { month: 'short', year: 'numeric' }).format(d);
}

/** Day and month for week ticks: 15/07 in English, the locale's order and digits elsewhere. */
export function dayMonth(utcMs: number, code = getLocale()) {
  const d = new Date(utcMs);
  if (code === 'en') return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1);
  return dtf(code, { day: '2-digit', month: '2-digit' }).format(d);
}

/** Number with the locale's grouping and decimal marks: 1,234.5 in English, 1.234,5 in Indonesian. */
export function fmtNum(n: number | null | undefined, { digits, min }: { digits?: number; min?: number } = {}, code = getLocale()) {
  if (n == null || !isFinite(n)) return '—';
  const opts = digits == null ? { maximumFractionDigits: 20 } : { maximumFractionDigits: digits, minimumFractionDigits: min ?? digits };
  return nf(code === 'en' ? 'en-GB' : code, opts).format(n);
}

/** Parse a number typed in the locale's format (Data tab inputs) → number, NaN when it is not one.
 *  id: '1.234,5' → 1234.5, '2,5' → 2.5, and '2.5' → 2.5 (a dot not in thousands groups stays a decimal point). */
// any script's decimal digit (Devanagari, Bengali, Arabic-Indic …) → its ASCII digit
const ND = /\p{Nd}/u;
const asciiDigit = (ch: string) => { if (ch >= '0' && ch <= '9' || !ND.test(ch)) return ch; const cp = ch.codePointAt(0) || 0; let k = 0; while (k < 9 && ND.test(String.fromCodePoint(cp - k - 1))) k++; return String(k); };
const SPACES = /[\s\u00a0\u202f]/g;
export function parseNum(s: string | number | null | undefined, code = getLocale()) {
  if (typeof s === 'number') return s;
  const tag = code === 'en' ? 'en-GB' : code, p = parts(nf(tag, {}), 12345.6);
  const G = (p.group || '').replace(SPACES, ''), D = p.decimal || '.';
  let t = String(s ?? '').trim().replace(SPACES, '').replace(/−/g, '-');
  t = [...t].map(asciiDigit).join('');
  // thousands groups only when they look like groups: 1-3 digits, then blocks of exactly 3
  const [int, ...frac] = t.split(D);
  if (G && frac.length <= 1 && int.includes(G)) {
    const g = int.replace(/^[-+]/, '').split(G);
    if (g[0].length >= 1 && g[0].length <= 3 && g.slice(1).every(x => /^\d{3}$/.test(x))) t = int.split(G).join('') + (frac.length ? D + frac[0] : '');
  }
  if (D !== '.' && !t.includes('.')) t = t.replace(D, '.');
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? +t : NaN;
}
