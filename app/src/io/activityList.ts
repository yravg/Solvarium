// WF-T09 (PLAN-03): an Excel / CSV activity list without dates (ID, name, duration, predecessors; optional WBS, start, calendar) becomes a
// schedule, offline: headers mapped by rules, every row read or refused with its reason, links parsed (FS / SS / FF / SF, +/- lag), the
// finish computed by the engine. readSchedule.readWorkbook tries it after the Gantt grid, the task table and the import templates, so the
// Home drop, the chat attach, the header Import and the Import wizard all preview it before anything loads (state/io.js importPreview).
//
// Contract
//   mapListHeader(row) -> null | { cols: { id, name, dur, preds, wbs, start, cal } (column index, -1 = absent), unit: 'd' | 'w' | 'h' | null,
//       headers: row }   null unless there is a duration column, a name or an ID column, and an ID + name pair or a predecessors column.
//       "Activity" is the ID when a name / description column sits beside it, else the name.
//   readActivityList(grid, { start?, today?, name?, sheetName? }) -> { ok: true, value: { project, meta } } | { ok: false, code, error }
//       grid: rows of cells (the first 30 rows are searched for the header). code 'NO_HEADER' (not a list), 'NO_ROWS' (a list, no row
//       readable; error names the reasons). Day 0 = start (startFrom 'given'), else the earliest Start cell ('file'), else today ('today').
//       meta.list = { headerRow, mapping: [{ field, header }], unit, rows, activities, links, refused: [{ row, id, reason }],
//       droppedLinks: [{ row, id, link, reason }], start, startFrom, makespan, finish }; meta.warnings holds every refused row and dropped link;
//       meta.dataDate = day 0 (a plan with no progress: its first version is dated by its start, WF-T04).
//   listFromWorkbook(buf, opts) -> the same result for the first sheet of an .xlsx (opts.sheet: that sheet only) that holds a list
//   listAsk(msg, today) -> null | { start: ISO | null }   the chat asks to make a schedule of the waiting list ("build a schedule from this",
//       "make this a schedule starting 1 March"); a date without a year is the next one on or after today
//   mappingText(list) -> 'ID ← Activity ID · Name ← Activity Name · ...' (+ the duration unit when not days)
//   listReply(meta, name) -> string   the chat preview (markdown): counts, start, the engine finish, refused rows and links with reasons
// Units: durations and lags are whole working days. A week is the working days of the row's calendar week (5, 6 or 7); ASSUMED: an hour
//   is 1/8 of a working day. A fraction, a negative or an unreadable duration refuses the row; nothing is rounded.
// Rows are numbered as the sheet numbers them (the header row of a .csv is row 1). A link to a refused or unknown row is left out and listed.
// Pure: no DOM, no storage, no clock (today comes in), no model. The engine is only asked for the finish (solveCPM, findCycle).
import { makeCalendar, solveCPM, findCycle } from '../engine/engine.js';
import { parsePreds, parseDate } from '../workspace/logic/importText.js';
import { grids } from './importTemplates.ts';
import { serialToIso, parseTextDate, addDays, daysBetween } from './xlsxGantt.js';
import { dmy } from '../analysis/forensics/rev.ts';

export type ListField = 'id' | 'name' | 'dur' | 'preds' | 'wbs' | 'start' | 'cal';
export type DurationUnit = 'd' | 'w' | 'h';

export interface ListHeaderMapping {
  cols: Record<ListField, number>;
  unit: DurationUnit | null;
  headers: unknown[];
}

export interface ActivityListOptions {
  start?: string;
  today?: string;
  name?: string;
  sheetName?: string;
  sheet?: string;
}

export interface ActivityListResult {
  ok: boolean;
  code?: string;
  error?: string;
  value?: {
    project: Record<string, any>;
    meta: Record<string, any>;
  };
}

const norm = (h: unknown): string => String(h == null ? '' : h).toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim();
const ID = ['id', 'activity id', 'act id', 'activity no', 'activity number', 'task id', 'task no', 'activity code', 'task code', 'code', 'ref', 'reference', 'no', 'item no'];
const NAME = ['name', 'activity name', 'task name', 'description', 'activity description', 'task description', 'task', 'title', 'activity title', 'scope'];
const DUR = ['duration', 'dur', 'original duration', 'orig dur', 'od', 'planned duration', 'working days', 'days', 'wd', 'weeks', 'hours'];
const PRED = ['predecessors', 'predecessor', 'preds', 'pred', 'depends on', 'dependencies', 'dependency', 'logic', 'predecessor id', 'predecessor ids', 'pred id', 'pred ids'];
const WBS = ['wbs', 'wbs code', 'wbs name', 'wbs path', 'phase'];
const START = ['start', 'start date', 'planned start', 'early start', 'target start', 'begin', 'snet', 'not before', 'start no earlier than'];
const CAL = ['calendar', 'cal', 'calendar name', 'calendar id', 'work week'];
const UNIT = /\s(days?|d|wd|weeks?|wks?|w|hours?|hrs?|h)$/;
const unitOf = (w: string): DurationUnit => (/^(w|wks?|weeks?)$/.test(w) ? 'w' : /^(h|hrs?|hours?)$/.test(w) ? 'h' : 'd');
const LABEL: Record<ListField, string> = { id: 'ID', name: 'Name', dur: 'Duration', preds: 'Predecessors', wbs: 'WBS', start: 'Start', cal: 'Calendar' };
const FIELDS: readonly ListField[] = ['id', 'name', 'dur', 'preds', 'wbs', 'start', 'cal'];

export function mapListHeader(row: unknown[] | null | undefined): ListHeaderMapping | null {
  const h = (row || []).map(norm), cols = Object.fromEntries(FIELDS.map(f => [f, -1])) as Record<ListField, number>;
  let unit: DurationUnit | null = null;
  const take = (f: ListField, i: number) => { if (cols[f] < 0) cols[f] = i; };
  h.forEach((c, i) => {
    if (!c) return;
    const base = c.replace(UNIT, '');
    if (cols.dur < 0 && (DUR.includes(c) || (base !== c && DUR.includes(base)))) { cols.dur = i; unit = base !== c ? unitOf(c.slice(base.length + 1)) : ['weeks', 'hours'].includes(c) ? unitOf(c) : 'd'; return; }
    if (ID.includes(c)) take('id', i); else if (NAME.includes(c)) take('name', i); else if (PRED.includes(c)) take('preds', i);
    else if (WBS.includes(c)) take('wbs', i); else if (START.includes(c)) take('start', i); else if (CAL.includes(c)) take('cal', i);
  });
  const act = h.indexOf('activity');
  if (act >= 0) { if (cols.name >= 0) take('id', act); else take('name', act); }
  if (cols.dur < 0 || (cols.id < 0 && cols.name < 0) || !((cols.id >= 0 && cols.name >= 0) || cols.preds >= 0)) return null;
  return { cols, unit, headers: row || [] };
}

const cellText = (v: unknown): string => (v == null ? '' : typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v).trim());
function calOf(v: unknown): { cal: 'wd5' | 'wd6' | 'all7'; warn?: string } {
  const c = norm(v);
  if (!c) return { cal: 'wd5' };
  if (/24 ?\/ ?7|\b7\b|seven|continuous|calendar day/.test(c)) return { cal: 'all7' };
  if (/\b6\b|six/.test(c)) return { cal: 'wd6' };
  if (/\b5\b|five|standard|mon.*fri|weekday/.test(c)) return { cal: 'wd5' };
  return { cal: 'wd5', warn: 'calendar "' + cellText(v) + '" is not known: the 5-day week is used' };
}
const PER_WEEK: Record<'wd5' | 'wd6' | 'all7', number> = { wd5: 5, wd6: 6, all7: 7 };
function durOf(v: unknown, headUnit: DurationUnit | null, cal: 'wd5' | 'wd6' | 'all7'): { dur?: number; error?: string } {
  const t = cellText(v);
  if (!t) return { error: 'has no duration' };
  const m = /^(-?\d+(?:[.,]\d+)?)\s*(days?|d|wd|weeks?|wks?|w|hours?|hrs?|h)?\.?$/i.exec(t);
  if (!m) return { error: 'duration "' + t + '" is not a whole number of working days' };
  const n = Number(m[1].replace(',', '.')), u = m[2] ? unitOf(m[2].toLowerCase()) : headUnit || 'd';
  const d = u === 'w' ? n * PER_WEEK[cal] : u === 'h' ? n / 8 : n;
  if (!Number.isInteger(d) || d < 0) return { error: 'duration "' + t + '" is not a whole number of ' + (u === 'h' ? '8-hour ' : 'working ') + 'days' };
  return { dur: d };
}
function dateOf(v: unknown): string | null {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? serialToIso(v) : null;
  const t = cellText(v);
  if (!t) return null;
  const s = parseTextDate(t);
  return s != null ? serialToIso(s) : parseDate(t.slice(0, 10), 'DMY');
}
const weekday = (isoStr: string): number => (new Date(isoStr + 'T00:00:00Z').getUTCDay() + 6) % 7;

function findHeader(grid: unknown[][]): (ListHeaderMapping & { at: number }) | null {
  for (let i = 0; i < Math.min(grid.length, 30); i++) { const m = mapListHeader(grid[i]); if (m) return { ...m, at: i }; }
  return null;
}

const linkLine = (d: { row: number; id: string; link: string; reason: string }): string => 'Row ' + d.row + ' (' + d.id + '): link to ' + d.link + ' left out (' + d.reason + ')';
export function readActivityList(grid: unknown[][], opts: ActivityListOptions = {}): ActivityListResult {
  const g = Array.isArray(grid) ? grid : [], H = findHeader(g);
  if (!H) return { ok: false, code: 'NO_HEADER', error: 'No activity list header (an ID or name column and a duration column)' };
  const { cols, unit } = H, at = (cells: unknown[] | null | undefined, f: ListField) => (cols[f] < 0 ? '' : (cells || [])[cols[f]]);
  const refused: { row: number; id: string; reason: string }[] = [], warnings: string[] = [], kept: Record<string, any>[] = [], seen = new Map<string, number>();
  let n = 0;
  g.slice(H.at + 1).forEach((cells, j) => {
    const row = H.at + 2 + j;
    if (!(cells || []).some(c => cellText(c))) return;
    n++;
    const id = cols.id >= 0 ? cellText(at(cells, 'id')) : String(n), name = cellText(at(cells, 'name')) || (cols.name < 0 ? id : '');
    const refuse = (reason: string) => { refused.push({ row, id, reason }); };
    if (!id) return refuse('has no ID');
    if (seen.has(id)) return refuse('ID ' + id + ' repeats row ' + seen.get(id));
    if (!name) return refuse('has no name');
    const c = calOf(at(cells, 'cal')), d = durOf(at(cells, 'dur'), unit, c.cal);
    if (d.error) return refuse(d.error);
    seen.set(id, row);
    if (c.warn) warnings.push('Row ' + row + ' (' + id + '): ' + c.warn);
    const startCell = at(cells, 'start'), start = dateOf(startCell);
    if (cellText(startCell) && !start) warnings.push('Row ' + row + ' (' + id + '): start "' + cellText(startCell) + '" is not a date, not used');
    kept.push({ row, id, name, dur: d.dur, cal: c.cal, wbs: cellText(at(cells, 'wbs')) || undefined, start, preds: cellText(at(cells, 'preds')) });
  });
  const reasons = (list: { row: number; reason: string }[]) => list.slice(0, 5).map(r => 'row ' + r.row + ' ' + r.reason).join('; ') + (list.length > 5 ? '; +' + (list.length - 5) + ' more' : '');
  if (!kept.length) return { ok: false, code: 'NO_ROWS', error: 'Activity list: no row could be read (' + (reasons(refused) || 'no rows under the header') + ')' };

  const ids = new Set<string>(kept.map(k => k.id)), gone = new Set<string>(refused.map(r => r.id).filter(Boolean)), droppedLinks: { row: number; id: string; link: string; reason: string }[] = [];
  for (const k of kept) {
    const links: Record<string, any>[] = [];
    for (const raw of k.preds.split(/[,;\n]/)) {
      const tok = raw.trim().replace(/([+-]\s*\d+)\s*(?:days?|d|wd)$/i, '$1');
      if (!tok) continue;
      const r = parsePreds(tok, k.id, ids);
      if (r.links.length) { if (!links.some(l => l.id === r.links[0].id)) links.push(r.links[0]); continue; }
      const self = /itself/.test(r.errors[0] || ''), wasGone = !self && parsePreds(tok, k.id, gone).links.length;
      droppedLinks.push({ row: k.row, id: k.id, link: raw.trim(), reason: self ? 'to itself' : wasGone ? 'a refused row' : 'not in the list' });
    }
    k.links = links;
  }
  const fileStart = kept.reduce<string | null>((m, k) => (k.start && (!m || k.start < m) ? k.start : m), null);
  const day0 = opts.start || fileStart || opts.today, startFrom = opts.start ? 'given' : fileStart ? 'file' : 'today';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day0))) return { ok: false, code: 'NO_START', error: 'Activity list: no start date (pass start or today)' };
  const day0Str = String(day0);
  const activities: Record<string, any>[] = kept.map(k => {
    const a: Record<string, any> = { id: k.id, name: k.name, dur: k.dur, preds: k.links, req: {}, crash: null, cal: k.cal, ...(k.wbs ? { wbs: k.wbs } : {}) };
    const day = k.start ? daysBetween(day0Str, k.start) : 0;
    if (day > 0) a.cstr = { type: 'SNET', day };
    return a;
  });
  for (let guard = 0; guard < activities.length; guard++) { // a loop in the logic: the link that closes it is left out and named
    const cyc = findCycle(activities); if (!cyc) break;
    const a = activities.find(x => x.id === cyc[0])!, p = cyc[cyc.length - 1];
    a.preds = a.preds.filter((l: Record<string, any>) => l.id !== p);
    droppedLinks.push({ row: kept.find(k => k.id === a.id)!.row, id: a.id, link: p, reason: 'it closes a loop ' + [...cyc, cyc[0]].join(' -> ') });
  }
  const sum = activities.reduce((s, a) => s + a.dur + a.preds.reduce((t: number, l: Record<string, any>) => t + Math.max(0, l.lag), 0), 0);
  const horizon = activities.reduce((m, a) => Math.max(m, a.cstr ? a.cstr.day : 0), 0) + Math.ceil(sum * 7 / 5) + 30, wd0 = weekday(day0Str);
  const calendars: Record<string, any> = { wd5: makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], wd0, horizon), all7: makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], wd0, horizon) };
  if (activities.some(a => a.cal === 'wd6')) calendars.wd6 = makeCalendar('wd6', '6-day week', [1, 1, 1, 1, 1, 1, 0], wd0, horizon);
  const title = String(opts.name || opts.sheetName || 'Activity list').replace(/\.[^.]+$/, '');
  const project = { name: title, unit: 'wd', horizon, defaultCal: 'wd5', calendars, resources: [], activities, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£' };
  const cpm = solveCPM(project), makespan = cpm && cpm.ok !== false && Number.isFinite(cpm.makespan) ? cpm.makespan : null;
  const finish = makespan == null ? null : addDays(day0Str, Math.max(0, makespan - 1));
  for (const r of refused) warnings.push('Row ' + r.row + (r.id ? ' (' + r.id + ')' : '') + ' refused: ' + r.reason);
  for (const d of droppedLinks) warnings.push(linkLine(d));
  const list = {
    headerRow: H.at + 1, mapping: FIELDS.filter(f => cols[f] >= 0).map(f => ({ field: f, header: cellText(H.headers[cols[f]]) })), unit: unit || 'd',
    rows: n, activities: activities.length, links: activities.reduce((s, a) => s + a.preds.length, 0), refused, droppedLinks, start: day0Str, startFrom, makespan, finish,
  };
  return { ok: true, value: { project, meta: { day0: day0Str, dataDate: day0Str, day0Weekday: wd0, horizon, sheetName: opts.sheetName || null, title, warnings, skipped: refused, list } } };
}

export function listFromWorkbook(buf: Uint8Array | ArrayBuffer, opts: ActivityListOptions = {}): ActivityListResult {
  let sheets: { name: string; grid: unknown[][] }[] = [];
  try { sheets = grids(buf); } catch (e: any) { return { ok: false, code: 'NO_HEADER', error: String(e && e.message || e) }; }
  let first: ActivityListResult | null = null;
  for (const s of sheets.filter(x => !opts.sheet || x.name === opts.sheet)) {
    const r = readActivityList(s.grid, { ...opts, sheetName: s.name });
    if (r.ok) return r;
    if (!first || (first.code === 'NO_HEADER' && r.code === 'NO_ROWS')) first = r;
  }
  return first || { ok: false, code: 'NO_HEADER', error: 'No sheet' };
}

// ------------------------------------------------------------------ the chat
const ASK = /\b(?:build|make|create|turn|convert|generate|bikin|buat\w*|susun)\b[^.?!]{0,40}\b(?:schedules?|programmes?|programs?|jadwal)\b/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(jan\\w*|feb\\w*|mar\\w*|apr\\w*|may|jun\\w*|jul\\w*|aug\\w*|sep\\w*|oct\\w*|nov\\w*|dec\\w*)';
const iso = (y: number, m: number, d: number): string | null => { const s = String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); return m >= 1 && m <= 12 && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s ? s : null; };
function startIn(msg: string, today: string): string | null {
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(msg);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(msg);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MON + '\\.?(?:,?\\s+(\\d{4}))?\\b', 'i').exec(msg);
  let d: number, mo: number, y: string | undefined;
  if (m) [d, mo, y] = [+m[1], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, m[3]];
  else if ((m = new RegExp('\\b' + MON + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b', 'i').exec(msg))) [d, mo, y] = [+m[2], MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, m[3]];
  else return null;
  if (y) return iso(+y, mo, d);
  const ty = +String(today).slice(0, 4), here = iso(ty, mo, d);
  return here && here >= today ? here : iso(ty + 1, mo, d);
}

export function listAsk(msg: unknown, today?: string): { start: string | null } | null {
  const s = String(msg == null ? '' : msg);
  return ASK.test(s) ? { start: startIn(s, String(today || '')) } : null;
}

export const mappingText = (L: Record<string, any>): string => (L.mapping || []).map((x: { field: ListField; header: string }) => LABEL[x.field] + ' ← ' + x.header).join(' · ') + (L.unit === 'w' ? ' (durations in weeks)' : L.unit === 'h' ? ' (durations in hours, 8 h = 1 day)' : '');
const FROM: Record<string, string> = { given: 'from your message', file: 'the earliest start in the file', today: 'today: the file gives no start; say "starting <date>" to move it' };
export function listReply(meta: Record<string, any>, name: string): string {
  const L = (meta && meta.list) || {}, refused: any[] = L.refused || [], dropped: any[] = L.droppedLinks || [];
  const lines = ['I read **' + name + '** as an activity list (header on row ' + L.headerRow + '): **' + L.activities + ' activities**, **' + L.links + ' links**' +
    (refused.length ? ', **' + refused.length + (refused.length === 1 ? ' row refused' : ' rows refused') + '**' : '') + '.',
  '- Columns: ' + mappingText(L),
  '- Start: ' + dmy(L.start) + ' (' + FROM[L.startFrom] + ')',
  '- Finish: ' + (L.finish ? '**' + dmy(L.finish) + '** (engine CPM, ' + L.makespan + ' calendar days from the start)' : 'not computed')];
  if (refused.length) lines.push('', 'Rows refused:', ...refused.slice(0, 8).map(r => '- Row ' + r.row + (r.id ? ' (' + r.id + ')' : '') + ': ' + r.reason), ...(refused.length > 8 ? ['- +' + (refused.length - 8) + ' more in the import check'] : []));
  if (dropped.length) lines.push('', 'Links left out:', ...dropped.slice(0, 8).map(d => '- ' + linkLine(d)), ...(dropped.length > 8 ? ['- +' + (dropped.length - 8) + ' more in the import check'] : []));
  lines.push('', 'Nothing is created yet. Press **Import** in the check above to create it as a new project and open it; **Cancel** leaves everything as it is.');
  return lines.join('\n');
}
