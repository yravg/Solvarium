// Workspace options, Spider pages Primary and Additional (Spider help: Workspace options): the options of the help that the F40 table did not have.
//   OPTS            every option: page, frame, default, clamp. `via` says what the web app does with it: 'used' (a screen reads it), 'bridge' (written to the Undo and saving
//                   preferences), 'na' (a desktop-only thing or one the web app covers another way: the window gives the reason, i18n key why_<option>)
//   readAll(get)    all options clamped from get(key, def) (api.prefs('F40').get); one object under the key 'spider'
//   weekStart(o)    0 (Sunday) or 1 (Monday), the first day of a week in report period grids
//   groupDigits / dateWithOptions / timeWithOptions / parseTypedDate   the Additional page: digit groups with spaces, date and time delimiters and order, two-digit years, typing 7_3_21_15
export type WsSpiderPage = 'primary' | 'additional' | 'newdocs';
export type WsSpiderVia = 'used' | 'bridge' | 'na';

export interface WsSpiderOptSpec<T = unknown> {
  page: WsSpiderPage;
  frame: string;
  def: T;
  norm: (v: unknown) => T;
  via: WsSpiderVia;
}

export interface ParsedTypedDate {
  iso: string;
  time: string;
}

const bool = (v: unknown): boolean => v === true || v === 1 || v === 'true';
const int = (lo: number, hi: number, def: number) => (v: unknown): number => (v === '' || v == null || !Number.isFinite(+v) ? def : Math.max(lo, Math.min(hi, Math.round(+v))));
const pick = <T extends string>(list: readonly T[], def: T) => (v: unknown): T => (list.includes(v as T) ? (v as T) : def);
const text = (v: unknown): string => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, '').slice(0, 240);
const O = <T,>(page: WsSpiderPage, frame: string, def: T, norm: (v: unknown) => T, via: WsSpiderVia): WsSpiderOptSpec<T> => ({ page, frame, def, norm, via });

export const OPTS = {
  // Primary > Autosave, Files, Undo
  autosaveMin: O('primary', 'autosave', 0.5, (v) => (v === '' || v == null || !Number.isFinite(+v) ? 0.5 : Math.max(0.2, Math.min(10, Math.round(+v * 10) / 10))), 'bridge'),
  tempFolder: O('primary', 'autosave', '', text, 'na'),
  copyPrev: O('primary', 'files', true, bool, 'na'),
  recycleBin: O('primary', 'files', true, bool, 'na'),
  lockFiles: O('primary', 'files', false, bool, 'na'),
  recentLen: O('primary', 'files', 8, int(0, 50, 8), 'used'),
  undoDepth: O('primary', 'undo', 200, int(1, 1000, 200), 'bridge'),
  askUndo: O('primary', 'undo', false, bool, 'used'),
  // Primary > Windows
  openProjects: O('primary', 'windows', false, bool, 'used'),
  openLastWindow: O('primary', 'windows', false, bool, 'used'),
  taskbarAll: O('primary', 'windows', false, bool, 'na'),
  navBar: O('primary', 'windows', true, bool, 'na'),
  twoMonitors: O('primary', 'windows', false, bool, 'na'),
  multiInstance: O('primary', 'windows', false, bool, 'na'),
  // Primary > Objects
  openProps: O('primary', 'objects', false, bool, 'used'),
  linkProps: O('primary', 'objects', false, bool, 'na'),
  linkPrevCal: O('primary', 'objects', false, bool, 'na'),
  warnUsed: O('primary', 'objects', true, bool, 'used'),
  confirmDelete: O('primary', 'objects', false, bool, 'used'),
  // Additional > Appearance, Date and time, Export to spreadsheet, Working as a server
  digitSpaces: O('additional', 'appearance', false, bool, 'used'),
  linksInPredSucc: O('additional', 'appearance', true, bool, 'used'),
  dateCustom: O('additional', 'datetime', false, bool, 'used'),
  dateDelim: O('additional', 'datetime', '.', pick(['.', '/', '-'] as const, '.'), 'used'),
  timeDelim: O('additional', 'datetime', ':', pick([':', '.'] as const, ':'), 'used'),
  dateOrder: O('additional', 'datetime', 'dmy', pick(['dmy', 'mdy', 'ymd'] as const, 'dmy'), 'used'),
  year2: O('additional', 'datetime', false, bool, 'used'),
  weekSun: O('additional', 'datetime', false, bool, 'used'),
  spreadsheet: O('additional', 'spreadsheet', 'excel', pick(['excel', 'calc'] as const, 'excel'), 'na'),
  notifText: O('additional', 'spreadsheet', '', (v) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, 600), 'used'),
  serverIp: O('additional', 'server', '', (v) => { const s = String(v == null ? '' : v).trim(); return /^(\d{1,3}\.){3}\d{1,3}$/.test(s) && s.split('.').every(x => +x <= 255) ? s : ''; }, 'na'),
  apiStartup: O('additional', 'server', false, bool, 'na'),
  apiPort: O('additional', 'server', 8080, int(1024, 65535, 8080), 'na'),
  noAuth: O('additional', 'server', false, bool, 'na'),
  chatStartup: O('additional', 'server', false, bool, 'na'),
  chatPort: O('additional', 'server', 8010, int(1024, 65535, 8010), 'na'),
  // New projects and documents options (page of its own)
  newDateFmt: O('newdocs', 'columns', 'h:mm', pick(['d', 'h:mm', 'h:mm:ss'] as const, 'h:mm'), 'used'),
  newLayout: O('newdocs', 'project', '', text, 'na'),
  newSetupWindow: O('newdocs', 'project', false, bool, 'na'),
  newVarianceAll: O('newdocs', 'project', false, bool, 'na'),
};

export type WsSpiderOptKey = keyof typeof OPTS;
export type WsSpiderOptions = { [K in WsSpiderOptKey]: ReturnType<(typeof OPTS)[K]['norm']> };

export const KEYS = Object.keys(OPTS) as WsSpiderOptKey[];
export const norm = <K extends WsSpiderOptKey>(k: K | string, v: unknown): unknown =>
  (Object.prototype.hasOwnProperty.call(OPTS, k) ? OPTS[k as WsSpiderOptKey].norm(v) : undefined);

export function readAll(get?: ((key: string, def?: unknown) => unknown) | null): WsSpiderOptions {
  const raw = ((get && get('spider', {})) || {}) as Record<string, unknown>;
  const o: Record<string, unknown> = {};
  for (const k of KEYS) o[k] = OPTS[k].norm(k in raw ? raw[k] : OPTS[k].def);
  return o as WsSpiderOptions;
}
export const changed = (o: Partial<WsSpiderOptions>): WsSpiderOptKey[] => KEYS.filter(k => o[k] !== OPTS[k].def);
export const weekStart = (o?: { weekSun?: boolean } | null): 0 | 1 => (o && o.weekSun ? 0 : 1);
export const recentCap = (len: number, n: number): number => Math.min(Math.max(0, len | 0), n);

const p2 = (n: number): string => String(n).padStart(2, '0');
export function groupDigits(x: number | string, decimals: number, on?: boolean): string {
  const s = Number(x).toFixed(decimals);
  if (!on) return s;
  const neg = s[0] === '-', [i, f] = (neg ? s.slice(1) : s).split('.');
  return (neg ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (f ? '.' + f : '');
}
export interface WsDateOptions {
  dateDelim?: string;
  timeDelim?: string;
  dateOrder?: string;
  year2?: boolean;
}

/** 'yyyy-mm-dd' -> text in the user's order, delimiter and year width */
export function dateWithOptions(iso: string | null | undefined, o: WsDateOptions = {}): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  const d = String(norm('dateDelim', o.dateDelim)), y = o.year2 ? m[1].slice(2) : m[1], order = norm('dateOrder', o.dateOrder);
  return (order === 'mdy' ? [m[2], m[3], y] : order === 'ymd' ? [y, m[2], m[3]] : [m[3], m[2], y]).join(d);
}
export const timeWithOptions = (h: number, mi: number, o: WsDateOptions = {}): string => p2(h) + String(norm('timeDelim', o.timeDelim)) + p2(mi);
/** typed date and optional time with any delimiters (point, slash, hyphen, underscore, space): '7_3_21_15' -> { iso: '2021-03-07', time: '15:00' }; null when it is not a date */
export function parseTypedDate(s: string | null | undefined, o: WsDateOptions = {}): ParsedTypedDate | null {
  const parts = String(s || '').trim().split(/[^0-9]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 5) return null;
  const [a, b, c] = parts.map(Number), order = norm('dateOrder', o.dateOrder);
  let dd: number, mm: number, yy: number;
  if (order === 'mdy') [mm, dd, yy] = [a, b, c]; else if (order === 'ymd') [yy, mm, dd] = [a, b, c]; else [dd, mm, yy] = [a, b, c];
  if (yy < 100) yy += 2000;
  const x = new Date(Date.UTC(yy, mm - 1, dd));
  if (!(mm >= 1 && mm <= 12 && dd >= 1) || x.getUTCFullYear() !== yy || x.getUTCMonth() !== mm - 1 || x.getUTCDate() !== dd) return null;
  const hh = parts[3] != null ? +parts[3] : null, mi = parts[4] != null ? +parts[4] : 0;
  if (hh != null && (hh > 23 || mi > 59)) return null;
  return { iso: yy + '-' + p2(mm) + '-' + p2(dd), time: hh == null ? '' : p2(hh) + ':' + p2(mi) };
}
