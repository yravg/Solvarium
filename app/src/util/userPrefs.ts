// Per-user workplace settings (F40 Workplace settings), stored by the F40 window in api.prefs('F40') as airl.ws.F40.<key> (JSON).
// The eager code that honours them (Gantt palette and row height, float decimals, scenario backups) reads them here; an absent or unreadable
// value gives the caller's default, so nothing changes until the user sets one.
import { confirmDialog, type ConfirmDialogOptions } from './appDialog.ts';

export type StartTabChoice = 'dash' | 'gantt' | 'projects';
export type CritKind = 'hatched' | 'outline' | '';
export type PageSizeChoice = 'none' | 'A3' | 'A1';

export interface ScenarioLimit {
  unlimited: boolean;
  cap: number;
}

export interface UserGanttDefaults {
  highlightOver?: boolean;
  pageSize?: PageSizeChoice;
}

export interface DateFormatPref {
  dateDelim: string;
  timeDelim: string;
  dateOrder: string;
  year2: boolean;
}

export const userPref = <T = unknown>(key: string, def: T): T => {
  try { const r = localStorage.getItem('airl.ws.F40.' + key); return r == null ? def : (JSON.parse(r) as T); } catch { return def; }
};

/** Workspace option 'Open a project on' (F40): the tab a project opens on from the Projects home; the old behaviour (dashboard) unless the user chose another */
export const startTab = (): StartTabChoice => { const v = userPref<string>('startTab', 'dash'); return v === 'gantt' || v === 'projects' ? v : 'dash'; };

/** SCN-001: scenarios are kept without a count limit unless the user ticks "Limit" in F80 (then the newest `cap`, 1 to 50, are stored). */
export const scenarioLimit = (): ScenarioLimit => ({ unlimited: userPref<boolean>('scenarioKeepAll', true) !== false, cap: userPref<number>('backups', 10) });

/** F40 feature flag (spiderTsv, timeLocation, materials, changeHighlight): the user's choice, else the default of the flag */
const FLAG_DEF: Record<string, boolean> = { spiderTsv: true, timeLocation: true, materials: false, changeHighlight: true };
export const featureFlag = (k: string): boolean => { const o = userPref<Record<string, unknown> | null>('flags', null); return o && typeof o === 'object' && k in o ? !!o[k] : !!FLAG_DEF[k]; };

const HEX = /^#[0-9a-fA-F]{6}$/;
/** The user's colour of an EVA / trend series (key pv, ev, dur ...), or `def`. */
export const evaColor = (k: string, def: string): string => { const e = userPref<Record<string, string> | null>('eva', null); return e && HEX.test(e[k]) ? e[k] : def; };
/** The user's own defaults for new Gantt layouts: only the keys they set (highlight overloads, page format). */
export const userDefaults = (): UserGanttDefaults => {
  const o: UserGanttDefaults = {}, h = userPref<unknown>('highlightOver', null), p = userPref<unknown>('pageSize', null);
  if (typeof h === 'boolean') o.highlightOver = h;
  if (p === 'none' || p === 'A3' || p === 'A1') o.pageSize = p;
  return o;
};

/** F56 critical-bar style: 'hatched' | 'outline' | '' (colour only). A critical bar then also carries stripes or a 3 px outline, so colour is never the only signal. */
export const critKind = (): CritKind => { try { const s = JSON.parse(localStorage.getItem('airl.ws.F56.critStyle') || '""'); return s === 'hatched' || s === 'outline' ? s : ''; } catch { return ''; } };
/** The inline CSS of that style for a bar (stripes cannot sit on a two-tone progress fill, so that bar gets a 2 px outline instead). */
export const critCss = (kind: string, bg?: string): string => (kind === 'hatched' && bg ? 'background:repeating-linear-gradient(135deg,transparent 0 3px,rgba(22,38,31,.6) 3px 6px),' + bg + ';box-shadow:inset 0 0 0 1px rgba(22,38,31,.7);' : kind ? 'box-shadow:inset 0 0 0 ' + (kind === 'outline' ? 3 : 2) + 'px #171717;' : '');

/** Workspace options of the Spider pages Primary and Additional (workspace/logic/wsSpiderOptions.js): one stored key 'spider'; absent = every default. */
export const spiderOpt = <T = unknown>(k: string, def: T): T => { const o = userPref<Record<string, unknown> | null>('spider', null); return o && typeof o === 'object' && k in o ? (o[k] as T) : def; };
/** column names page: the user's renamed [Remaining] ... tokens ({} = all default) */
export const columnNames = (): Record<string, string> => { const o = userPref<Record<string, string> | null>('colNames', null); return o && typeof o === 'object' ? o : {}; };
/** Ask before an action when a Workspace option (Primary page) says so. Without a browser confirm (node, tests) the action goes ahead. */
export const askFirst = (k: string, def: boolean, msg: string, opts?: ConfirmDialogOptions): Promise<boolean> => {
  if (!spiderOpt(k, def)) return Promise.resolve(true);
  return confirmDialog({ message: msg, ...(opts || {}) });
};
/** The Additional page date and time settings, or null when "Use these date and time settings" is off (every date keeps the program's own look). */
export const dateFmt = (): DateFormatPref | null => (spiderOpt<boolean>('dateCustom', false) === true
  ? { dateDelim: spiderOpt<string>('dateDelim', '.'), timeDelim: spiderOpt<string>('timeDelim', ':'), dateOrder: spiderOpt<string>('dateOrder', 'dmy'), year2: spiderOpt<boolean>('year2', false) === true }
  : null);
/** Open "last active window": the screen a project was left on, kept per project id (written by the didUpdate effect 'lastTab'). */
const LAST_TAB = 'airl.lasttab.v1';
export const lastTab = (pid: string): string | null => { try { const o = JSON.parse(localStorage.getItem(LAST_TAB) || 'null') as Record<string, unknown> | null; return o && typeof o[pid] === 'string' ? (o[pid] as string) : null; } catch { return null; } };
export const rememberTab = (pid: string, tab: string): boolean => { try { const o = (JSON.parse(localStorage.getItem(LAST_TAB) || 'null') || {}) as Record<string, string>; if (o[pid] !== tab) { o[pid] = tab; localStorage.setItem(LAST_TAB, JSON.stringify(o)); } } catch { return false; /* storage blocked: the next open uses the start page */ } return true; };
