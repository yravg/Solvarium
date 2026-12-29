// New schedule wizard (docs/research/new-schedule-research.md section 4): a dropped file -> merge-ready project + partial answers.
// Pure: no React, no DOM, no engine, no clock. The caller reads the file (Excel/CSV rows, or a structured reader) and hands the result in.
//
// Contract
//   fileToAnswers(read, opts = {}) -> { ok, kind, project, partial, cites, unmapped, warnings }
//     read  { kind: 'rows', headers: [string], rows: [[cell]], sheet?, name? }   Excel / CSV: first row of the sheet is the header
//         | { kind: 'project', project, startDate?: 'yyyy-mm-dd' }                an engine project from the XER / P6 XML / MSP XML / Spider / .sm readers
//     opts  { hoursPerDay = 8 (converts 40h to 5 wd), dateFormat = 'dd/mm/yyyy', pack = 'none' (kept in the identity answer) }
//     project   { name, unit:'wd', resources:[{name,cap,rate}], activities:[{ id, name, wbs, dur, preds:[{id,type,lag}], req, cost?, materials? }] }
//         For rows, req is keyed by resource NAME (the file has no ids) and pct / startDate / finishDate / calName ride along; build.ts maps them.
//     partial   answers keyed like questions.ts (identity, dates, week, holidays, units, structure, resources, materials, contract), only what the file holds
//     cites     { key: 'Sheet row 4 start' | 'XER calendar' } text for the summary
//     unmapped  headers nothing used (never dropped silently)
//     warnings  { kind: 'rounded_duration' | 'bad_pred' | 'bad_date' | 'no_columns' | 'calendar_not_applied', row?, id?, value? }
// shortcut: wizard-local header grid on top of the rows, the F16 mapper (importWizard MAP_FIELDS) is not changed; upgrade when F16 maps pred / resource / cost.
// shortcut: Excel dates are read as serial numbers or text in opts.dateFormat; locale month names beyond English are not read.
import { validateAnswer, type WizardAnswers } from './questions.ts';
import { isoAddDays as addDays } from '../../util/dates.js';

export interface ParsedDuration {
  wd: number;
  rounded: boolean;
}

export interface ParsedPred {
  id: string;
  type: string;
  lag: number;
}

export interface AdapterWarning {
  kind: string;
  row?: number;
  id?: string;
  value?: string;
}

export interface AdapterActivity {
  id: string;
  name: string;
  wbs?: string;
  dur?: number | null;
  preds: ParsedPred[];
  req: Record<string, number>;
  startDate?: string;
  finishDate?: string;
  cost?: number;
  pct?: number;
  calName?: string;
  materials?: Array<{ name: string; qty: number; unit: string }>;
  cstr?: { type: string; day: number };
  [k: string]: unknown;
}

export interface AdapterProject {
  key?: string;
  code?: string;
  name: string;
  unit?: string;
  defaultCal?: string;
  dataDate?: number;
  currency?: string;
  calendars?: Record<string, { id?: string; name?: string; week?: unknown[]; hoursPerDay?: number; exceptions?: number[] }>;
  resources: Array<{ id?: string; name: string; cap: number; rate: number }>;
  activities: AdapterActivity[];
  [k: string]: unknown;
}

export type AdapterReadInput =
  | { kind: 'rows'; headers: unknown[]; rows: unknown[][]; sheet?: string; name?: string }
  | { kind: 'project'; project: AdapterProject | unknown; startDate?: string }
  | { kind?: string | null; project?: unknown; headers?: unknown[]; rows?: unknown[][]; sheet?: string; name?: string; startDate?: string };

export interface FileToAnswersOptions {
  hoursPerDay?: number;
  dateFormat?: string;
  pack?: string;
  src?: string;
}

export interface FileToAnswersResult {
  ok: boolean;
  kind: string | undefined;
  project: AdapterProject;
  partial: Partial<WizardAnswers>;
  cites: Record<string, string>;
  unmapped: string[];
  warnings: AdapterWarning[];
}

const DAY = 864e5;
const norm = (h: unknown): string => String(h ?? '').toLowerCase().replace(/[^a-z0-9%]+/g, '');
const ALIAS: Record<string, string[]> = {
  id: ['id', 'activityid', 'taskid', 'code', 'activitycode'],
  name: ['name', 'activityname', 'description', 'task', 'taskname', 'activity'],
  dur: ['duration', 'dur', 'originalduration', 'od'],
  pred: ['predecessors', 'predecessor', 'pred', 'preds', 'dependson'],
  start: ['start', 'earlystart', 'plannedstart', 'startdate'],
  finish: ['finish', 'end', 'earlyfinish', 'finishdate', 'enddate'],
  wbs: ['wbs', 'phase', 'section', 'level'],
  res: ['resource', 'resources', 'crew', 'trade'],
  qty: ['qty', 'quantity'],
  unit: ['unit', 'uom'],
  cost: ['cost', 'budget', 'amount'],
  pct: ['%complete', 'complete', 'progress', 'physical%', 'percentcomplete', 'pctcomplete'],
  cal: ['calendar'],
};
const FIELD: Record<string, string> = Object.fromEntries(Object.entries(ALIAS).flatMap(([f, l]) => l.map((a) => [a, f])));
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const sanitize = (v: unknown, n: number): string => String(v ?? '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, n);

/** Cell -> 'yyyy-mm-dd' or null. Serial numbers, Date objects, ISO, d/m/y or m/d/y by fmt, 'd-Mon-yy'. */
export function parseDate(v: unknown, fmt = 'dd/mm/yyyy'): string | null {
  if (v == null || v === '') return null;
  let y: number, m: number, d: number;
  if (v instanceof Date) return Number.isNaN(+v) ? null : v.toISOString().slice(0, 10);
  if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * DAY).toISOString().slice(0, 10) : null;
  const s = String(v).trim();
  let x: RegExpExecArray | null;
  if ((x = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s))) { [y, m, d] = fmt.startsWith('mm') ? [+x[3], +x[1], +x[2]] : [+x[3], +x[2], +x[1]]; }
  else if ((x = /^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -](\d{2,4})$/.exec(s))) [y, m, d] = [+x[3], MONTHS.indexOf(x[2].toLowerCase()) + 1, +x[1]];
  else return null;
  if (y < 100) y += 2000;
  const iso = String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  return m >= 1 && m <= 12 && new Date(iso + 'T00:00:00Z').toISOString().slice(0, 10) === iso ? iso : null;
}

/** '5', '5d', '5 days', '40h', '2w' -> { wd } (rounded up, rounded:true when it was not whole) | null. Hours use hpd. */
export function parseDuration(v: unknown, hpd = 8): ParsedDuration | null {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? { wd: Math.ceil(v), rounded: !Number.isInteger(v) } : null;
  const x = /^(\d+(?:\.\d+)?)\s*(d|day|days|h|hr|hrs|hour|hours|w|wk|wks|week|weeks)?$/i.exec(String(v ?? '').trim());
  if (!x) return null;
  const u = (x[2] || 'd').toLowerCase()[0], n = (u === 'h' ? +x[1] / hpd : u === 'w' ? +x[1] * 5 : +x[1]);
  return { wd: Math.ceil(n - 1e-9), rounded: Math.abs(n - Math.round(n)) > 1e-9 };
}

/** 'A10, A20FS+2, 30SS-1d' -> [{id,type,lag}]; tokens that do not parse come back in bad. */
export function parsePreds(v: unknown, hpd = 8): { preds: ParsedPred[]; bad: string[] } {
  const out: ParsedPred[] = [], bad: string[] = [];
  for (const tok of String(v ?? '').split(/[,;]/).map((t) => t.trim()).filter(Boolean)) {
    const x = /^([A-Za-z0-9_.-]+?)\s*(FS|SS|FF|SF)?\s*(?:([+-])\s*(\d+(?:\.\d+)?)\s*([dh])?)?$/i.exec(tok);
    if (!x) { bad.push(tok); continue; }
    const lag = x[3] ? (x[3] === '-' ? -1 : 1) * Math.round(x[5] && x[5].toLowerCase() === 'h' ? +x[4] / hpd : +x[4]) : 0;
    out.push({ id: x[1], type: (x[2] || 'FS').toUpperCase(), lag });
  }
  return { preds: out, bad };
}

const money = (v: unknown): { n: number; sym: string } | null => { // '$1,500.50' / 'Rp 2000' -> { n, sym }
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? { n: v, sym: '' } : null;
  const s = String(v ?? '').trim(), sym = (/^[^\d\s.,-]{1,3}/.exec(s) || [''])[0], n = Number(s.slice(sym.length).replace(/[,\s]/g, ''));
  return s && Number.isFinite(n) && n >= 0 ? { n, sym: sym.trim() } : null;
};
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const CREW_UNIT = /^(crew|crews|men|man|pax|nos?|gang|persons?)$/i;

/** levels / prefix / step of the ids and wbs a file holds (null when too little to tell). */
function structureOf(acts: AdapterActivity[]): WizardAnswers['structure'] | null {
  const depth = Math.max(0, ...acts.map((a) => (a.wbs ? String(a.wbs).split(/\s*[/>.]\s*/).filter(Boolean).length : 0)));
  const ids = acts.map((a) => /^([A-Za-z]*)(\d+)$/.exec(String(a.id))).filter((m): m is RegExpExecArray => Boolean(m));
  const prefix = ids.length ? ids[0][1].toUpperCase() : '';
  const same = ids.filter((m) => m[1].toUpperCase() === prefix).map((m) => +m[2]);
  const step = same.length >= 3 ? same.slice(1).reduce((g, n, i) => gcd(g, Math.abs(n - same[i])), 0) : 0;
  const s = { levels: Math.min(5, Math.max(1, depth || 1)), prefix: prefix || 'A', step: step || 10 };
  return validateAnswer('structure', s) ? null : s;
}

interface InternalOpts {
  hoursPerDay: number;
  dateFormat: string;
  pack: string;
  prefix: string;
  src?: string;
}

function fromRows(
  read: Extract<AdapterReadInput, { kind: 'rows' }>,
  o: InternalOpts,
  W: AdapterWarning[],
  cites: Record<string, string>,
  partial: Partial<WizardAnswers>,
): { project: AdapterProject; unmapped: string[] } {
  const heads = (read.headers || []).map(String), col: Record<string, number> = {}, unmapped: string[] = [];
  heads.forEach((h, i) => { const f = FIELD[norm(h)]; if (f && col[f] == null) col[f] = i; else unmapped.push(h); });
  const proj: AdapterProject = { key: 'file', name: String(read.name || read.sheet || 'File'), unit: 'wd', resources: [], activities: [] };
  if (col.name == null && col.id == null) { W.push({ kind: 'no_columns' }); return { project: proj, unmapped }; }
  const sheet = read.sheet || 'Sheet';
  const cell = (r: unknown[], f: string): unknown => (col[f] == null ? '' : r[col[f]]);
  const res = new Map<string, number>(), mats = new Map<string, { name: string; unit: string; qty: number }>();
  const starts: Array<[string, number]> = [], currencies: string[] = [];
  let calSeen = false, n = 0;
  (read.rows || []).forEach((r, i) => {
    const row = i + 2, name = String(cell(r, 'name') ?? '').trim(), rid = String(cell(r, 'id') ?? '').trim();
    if (!name && !rid) return;
    const id = rid || o.prefix + (++n * 10);
    const a: AdapterActivity = { id, name: name || id, preds: [], req: {} };
    const wbs = String(cell(r, 'wbs') ?? '').trim(); if (wbs) a.wbs = wbs;
    const dv = cell(r, 'dur');
    if (dv !== '' && dv != null) {
      const d = parseDuration(dv, o.hoursPerDay);
      if (!d) a.dur = null; else { a.dur = d.wd; if (d.rounded) W.push({ kind: 'rounded_duration', row, id, value: String(dv) }); }
    } else a.dur = null;
    const pp = parsePreds(cell(r, 'pred'), o.hoursPerDay); a.preds = pp.preds;
    for (const t of pp.bad) W.push({ kind: 'bad_pred', row, id, value: t });
    for (const f of ['start', 'finish'] as const) {
      const v = cell(r, f); if (v === '' || v == null) continue;
      const iso = parseDate(v, o.dateFormat);
      if (!iso) W.push({ kind: 'bad_date', row, id, value: String(v) });
      else { a[(f + 'Date') as 'startDate' | 'finishDate'] = iso; if (f === 'start') starts.push([iso, row]); }
    }
    const unit = String(cell(r, 'unit') ?? '').trim(), qty = Number(cell(r, 'qty'));
    const list = String(cell(r, 'res') ?? '').split(/[;,]/).map((t) => t.trim()).filter(Boolean);
    for (const t of list) {
      const x = /^(.*?)\s*[x×*]\s*(\d+(?:\.\d+)?)$/i.exec(t), rn = (x ? x[1] : t).trim(), q = x ? +x[2] : CREW_UNIT.test(unit) && qty > 0 && list.length === 1 ? qty : 1;
      if (!rn) continue;
      a.req[rn] = q; res.set(rn, Math.max(res.get(rn) || 0, q));
    }
    if (qty > 0 && unit && !CREW_UNIT.test(unit)) { // a quantity with a unit is a material (m3, t, m)
      (a.materials = a.materials || []).push({ name: a.name, qty, unit: unit.slice(0, 8) });
      const k = a.name + '|' + unit; mats.set(k, { name: a.name, unit: unit.slice(0, 8), qty: (mats.get(k)?.qty || 0) + qty });
    }
    const cv = cell(r, 'cost');
    if (cv !== '' && cv != null) { const m = money(cv); if (m) { a.cost = m.n; if (m.sym) currencies.push(m.sym); } }
    const pv = Number(String(cell(r, 'pct')).replace('%', '')); if (cell(r, 'pct') !== '' && Number.isFinite(pv)) a.pct = pv;
    const cn = String(cell(r, 'cal') ?? '').trim(); if (cn) { a.calName = cn; calSeen = true; }
    proj.activities.push(a);
  });
  if (calSeen) W.push({ kind: 'calendar_not_applied' });
  proj.resources = [...res].map(([name, cap]) => ({ name, cap: Math.ceil(cap), rate: 0 }));
  if (proj.resources.length) { partial.resources = { resources: proj.resources }; cites.resources = sheet + ' resource column'; }
  if (mats.size) { partial.materials = { materials: [...mats.values()] }; cites.materials = sheet + ' quantity and unit columns'; }
  if (starts.length) {
    const [first, row] = starts.reduce((m, x) => (x[0] < m[0] ? x : m));
    partial.dates = { start: first, dataDate: first }; cites.dates = sheet + ' row ' + row + ' start (earliest; data date = start)';
  }
  if (currencies.length) { partial.units = { currency: currencies[0].slice(0, 4), dateFormat: o.dateFormat }; cites.units = sheet + ' cost column'; }
  return { project: proj, unmapped };
}

function fromProject(
  read: { kind: 'project'; project: AdapterProject; startDate?: string },
  o: InternalOpts,
  cites: Record<string, string>,
  partial: Partial<WizardAnswers>,
): { project: AdapterProject; unmapped: string[] } {
  const p = read.project, acts = p.activities || [], start = parseDate(read.startDate), src = (o.src || 'file');
  const code = sanitize(p.code || p.key, 20), name = String(p.name || '').trim();
  if (code && name) { partial.identity = { code, name, pack: o.pack }; cites.identity = src + ' project name'; }
  if (start) {
    partial.dates = { start, dataDate: addDays(start, Math.max(0, Math.round(p.dataDate || 0))) as string }; cites.dates = src + ' start and data date';
  }
  const cals = p.calendars || {}, main = cals[p.defaultCal || 'main'] || Object.values(cals)[0];
  const wd = main && Array.isArray(main.week) ? main.week.reduce((s: number, x) => s + (x ? 1 : 0), 0) : 0;
  if ([5, 6, 7].includes(wd) && main) {
    const hpd = main.hoursPerDay && main.hoursPerDay >= 1 && main.hoursPerDay <= 24 ? main.hoursPerDay : o.hoursPerDay;
    partial.week = { workdays: wd, hoursPerDay: hpd }; cites.week = src + ' calendar ' + (main.name || main.id || '');
    if (start) {
      const hol = (main.exceptions || []).map((t) => addDays(start, t) as string);
      const extra = Object.values(cals).filter((c) => c !== main && c.week).slice(0, 3).map((c) => ({ id: String(c.id), workdays: (c.week || []).reduce((s: number, x) => s + (x ? 1 : 0), 0) })).filter((c) => [5, 6, 7].includes(c.workdays));
      if (hol.length || extra.length) { partial.holidays = { holidays: hol, extra }; cites.holidays = src + ' calendar exceptions'; }
    }
  }
  if (typeof p.currency === 'string' && p.currency && p.currency.length <= 4) { partial.units = { currency: p.currency, dateFormat: o.dateFormat }; cites.units = src + ' currency'; }
  const st = structureOf(acts); if (st) { partial.structure = st; cites.structure = src + ' ids and WBS'; }
  if ((p.resources || []).length) {
    partial.resources = { resources: p.resources.map((r) => ({ name: String(r.name), cap: Math.max(0, Math.round(r.cap ?? 1)), rate: Math.max(0, Number(r.rate) || 0) })) }; cites.resources = src + ' resources';
  }
  const mats = new Map<string, { name: string; unit: string; qty: number }>();
  for (const a of acts) for (const m of a.materials || []) { const k = m.name + '|' + (m.unit || ''); mats.set(k, { name: String(m.name), unit: String(m.unit || '').slice(0, 8), qty: (mats.get(k)?.qty || 0) + (Number(m.qty) || 0) }); }
  if (mats.size) { partial.materials = { materials: [...mats.values()] }; cites.materials = src + ' materials'; }
  if (start) {
    const ms = acts.filter((a) => a.dur === 0 && a.cstr && Number.isFinite(a.cstr.day)).map((a) => ({ id: String(a.name || a.id), date: addDays(start, a.cstr!.day - (/^M?F/.test(a.cstr!.type) ? 1 : 0)) as string }));
    if (ms.length) { partial.contract = { milestones: ms, form: null }; cites.contract = src + ' milestone constraints'; }
  }
  const nm = new Map((p.resources || []).map((r) => [r.id, String(r.name)])); // a schedule file keys requirements by resource id; the wizard merges by name
  const named = acts.map((x) => (x.req ? { ...x, req: Object.fromEntries(Object.entries(x.req).map(([k, q]) => [nm.get(k) || k, q])) } : x));
  return { project: { ...p, activities: named }, unmapped: [] };
}

export function fileToAnswers(read: AdapterReadInput | null | undefined, opts: FileToAnswersOptions = {}): FileToAnswersResult {
  const o: InternalOpts = { hoursPerDay: opts.hoursPerDay && opts.hoursPerDay > 0 ? opts.hoursPerDay : 8, dateFormat: opts.dateFormat || 'dd/mm/yyyy', pack: opts.pack || 'none', prefix: 'A', src: opts.src };
  const W: AdapterWarning[] = [], cites: Record<string, string> = {}, partial: Partial<WizardAnswers> = {};
  let r: { project: AdapterProject; unmapped: string[] };
  if (read && read.kind === 'project' && read.project && typeof read.project === 'object' && Array.isArray((read.project as AdapterProject).activities)) r = fromProject(read as { kind: 'project'; project: AdapterProject; startDate?: string }, o, cites, partial);
  else if (read && read.kind === 'rows' && Array.isArray(read.headers) && Array.isArray(read.rows)) {
    r = fromRows(read as { kind: 'rows'; headers: unknown[]; rows: unknown[][]; sheet?: string; name?: string }, o, W, cites, partial);
    const st = structureOf(r.project.activities); if (st && r.project.activities.length) { partial.structure = st; cites.structure = (read.sheet || 'Sheet') + ' ids and wbs'; }
  } else { W.push({ kind: 'no_columns' }); r = { project: { key: 'file', name: 'File', unit: 'wd', resources: [], activities: [] }, unmapped: [] }; }
  for (const k of Object.keys(partial)) if (validateAnswer(k, partial[k as keyof WizardAnswers])) { W.push({ kind: 'bad_answer', value: k }); delete partial[k as keyof WizardAnswers]; delete cites[k]; }
  return { ok: r.project.activities.length > 0, kind: (read && read.kind) || undefined, project: r.project, partial, cites, unmapped: r.unmapped, warnings: W };
}
