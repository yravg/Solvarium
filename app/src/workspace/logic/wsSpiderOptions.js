// Workspace options, Spider pages Primary and Additional (Spider help: Workspace options): the options of the help that the F40 table did not have.
//   OPTS            every option: page, frame, default, clamp. `via` says what the web app does with it: 'used' (a screen reads it), 'bridge' (written to the Undo and saving
//                   preferences), 'stored' (kept for the user; the screen that would read it is not wired: the window says so), 'na' (a desktop-only thing, the window says so)
//   readAll(get)    all options clamped from get(key, def) (api.prefs('F40').get); one object under the key 'spider'
//   weekStart(o)    0 (Sunday) or 1 (Monday), the first day of a week in report period grids
//   groupDigits / dateWithOptions / timeWithOptions / parseTypedDate   the Additional page: digit groups with spaces, date and time delimiters and order, two-digit years, typing 7_3_21_15
const bool = (v) => v === true || v === 1 || v === 'true';
const int = (lo, hi, def) => (v) => (v === '' || v == null || !Number.isFinite(+v) ? def : Math.max(lo, Math.min(hi, Math.round(+v))));
const pick = (list, def) => (v) => (list.includes(v) ? v : def);
const text = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, '').slice(0, 240);
const O = (page, frame, def, norm, via) => ({ page, frame, def, norm, via });
export const OPTS = {
  // Primary > Autosave, Files, Undo
  autosaveMin: O('primary', 'autosave', 0.5, (v) => (v === '' || v == null || !Number.isFinite(+v) ? 0.5 : Math.max(0.2, Math.min(10, Math.round(+v * 10) / 10))), 'bridge'),
  tempFolder: O('primary', 'autosave', '', text, 'stored'),
  copyPrev: O('primary', 'files', true, bool, 'stored'),
  recycleBin: O('primary', 'files', true, bool, 'stored'),
  lockFiles: O('primary', 'files', false, bool, 'stored'),
  recentLen: O('primary', 'files', 8, int(0, 50, 8), 'used'),
  undoDepth: O('primary', 'undo', 200, int(1, 1000, 200), 'bridge'),
  askUndo: O('primary', 'undo', false, bool, 'stored'),
  // Primary > Windows
  openProjects: O('primary', 'windows', false, bool, 'stored'),
  openLastWindow: O('primary', 'windows', false, bool, 'stored'),
  taskbarAll: O('primary', 'windows', false, bool, 'na'),
  navBar: O('primary', 'windows', true, bool, 'stored'),
  twoMonitors: O('primary', 'windows', false, bool, 'na'),
  multiInstance: O('primary', 'windows', false, bool, 'na'),
  // Primary > Objects
  openProps: O('primary', 'objects', false, bool, 'stored'),
  linkProps: O('primary', 'objects', false, bool, 'stored'),
  linkPrevCal: O('primary', 'objects', false, bool, 'stored'),
  warnUsed: O('primary', 'objects', true, bool, 'stored'),
  confirmDelete: O('primary', 'objects', true, bool, 'stored'),
  // Additional > Appearance, Date and time, Export to spreadsheet, Working as a server
  digitSpaces: O('additional', 'appearance', false, bool, 'used'),
  linksInPredSucc: O('additional', 'appearance', false, bool, 'stored'),
  dateDelim: O('additional', 'datetime', '.', pick(['.', '/', '-'], '.'), 'stored'),
  timeDelim: O('additional', 'datetime', ':', pick([':', '.'], ':'), 'stored'),
  dateOrder: O('additional', 'datetime', 'dmy', pick(['dmy', 'mdy', 'ymd'], 'dmy'), 'stored'),
  year2: O('additional', 'datetime', false, bool, 'stored'),
  weekSun: O('additional', 'datetime', false, bool, 'used'),
  spreadsheet: O('additional', 'spreadsheet', 'excel', pick(['excel', 'calc'], 'excel'), 'stored'),
  notifText: O('additional', 'spreadsheet', '', (v) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, 600), 'stored'),
  serverIp: O('additional', 'server', '', (v) => { const s = String(v == null ? '' : v).trim(); return /^(\d{1,3}\.){3}\d{1,3}$/.test(s) && s.split('.').every(x => +x <= 255) ? s : ''; }, 'stored'),
  apiStartup: O('additional', 'server', false, bool, 'stored'),
  apiPort: O('additional', 'server', 8080, int(1024, 65535, 8080), 'stored'),
  noAuth: O('additional', 'server', false, bool, 'stored'),
  chatStartup: O('additional', 'server', false, bool, 'stored'),
  chatPort: O('additional', 'server', 8010, int(1024, 65535, 8010), 'stored'),
  // New projects and documents options (page of its own)
  newLayout: O('newdocs', 'project', '', text, 'stored'),
  newSetupWindow: O('newdocs', 'project', false, bool, 'stored'),
  newVarianceAll: O('newdocs', 'project', false, bool, 'stored'),
};
export const KEYS = Object.keys(OPTS);
export const norm = (k, v) => (OPTS[k] ? OPTS[k].norm(v) : undefined);
export function readAll(get) {
  const raw = (get && get('spider', {})) || {}, o = {};
  for (const k of KEYS) o[k] = OPTS[k].norm(k in raw ? raw[k] : OPTS[k].def);
  return o;
}
export const changed = (o) => KEYS.filter(k => o[k] !== OPTS[k].def);
export const weekStart = (o) => (o && o.weekSun ? 0 : 1);
export const recentCap = (len, n) => Math.min(Math.max(0, len | 0), n);

const p2 = (n) => String(n).padStart(2, '0');
export function groupDigits(x, decimals, on) {
  const s = Number(x).toFixed(decimals);
  if (!on) return s;
  const neg = s[0] === '-', [i, f] = (neg ? s.slice(1) : s).split('.');
  return (neg ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (f ? '.' + f : '');
}
/** 'yyyy-mm-dd' -> text in the user's order, delimiter and year width */
export function dateWithOptions(iso, o = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  const d = norm('dateDelim', o.dateDelim), y = o.year2 ? m[1].slice(2) : m[1], order = norm('dateOrder', o.dateOrder);
  return (order === 'mdy' ? [m[2], m[3], y] : order === 'ymd' ? [y, m[2], m[3]] : [m[3], m[2], y]).join(d);
}
export const timeWithOptions = (h, mi, o = {}) => p2(h) + norm('timeDelim', o.timeDelim) + p2(mi);
/** typed date and optional time with any delimiters (point, slash, hyphen, underscore, space): '7_3_21_15' -> { iso: '2021-03-07', time: '15:00' }; null when it is not a date */
export function parseTypedDate(s, o = {}) {
  const parts = String(s || '').trim().split(/[^0-9]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 5) return null;
  const [a, b, c] = parts.map(Number), order = norm('dateOrder', o.dateOrder);
  let dd, mm, yy;
  if (order === 'mdy') [mm, dd, yy] = [a, b, c]; else if (order === 'ymd') [yy, mm, dd] = [a, b, c]; else [dd, mm, yy] = [a, b, c];
  if (yy < 100) yy += 2000;
  const x = new Date(Date.UTC(yy, mm - 1, dd));
  if (!(mm >= 1 && mm <= 12 && dd >= 1) || x.getUTCFullYear() !== yy || x.getUTCMonth() !== mm - 1 || x.getUTCDate() !== dd) return null;
  const hh = parts[3] != null ? +parts[3] : null, mi = parts[4] != null ? +parts[4] : 0;
  if (hh != null && (hh > 23 || mi > 59)) return null;
  return { iso: yy + '-' + p2(mm) + '-' + p2(dd), time: hh == null ? '' : p2(hh) + ':' + p2(mi) };
}
