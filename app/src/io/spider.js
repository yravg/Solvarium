// SDPM Layout JSON (ProjTabJSONExport) import / export for the AIRL engine.
//
// Import:  spiderToProject(textOrObj, opts) -> { project, meta }
// Export:  projectToSpiderJSON(project, res, opts) -> string
//          projectToSpiderTabText(project) -> string   (SPSC tab-text OPER + LINK tables)
// Check:   roundTrip(text) -> diff report (import → export → import)
//
// Field names below were verified on real Spider exports (see README-spider.md).
// Every Spider value is a STRING (numbers included); absent = empty/zero.
// Dates are `MM/DD/YY  HH:MM:SS` (two spaces). CurTime is unix seconds.

import { makeCalendar, makeCalendarWithExceptions, solveCPM } from '../engine/engine.js';
import { branchState, linkLive } from '../analysis/parity/branches.ts';
import { buildSpiderCarry } from './spiderCarry.ts';
import { spiderModelExt } from './spiderModel.ts';
import { mainWbsCode } from '../workspace/logic/wbsCodes.js';
import { checkDataDate, dataDateWarning } from '../analysis/progress/dataDate.ts';
import {
  wasmSpiderDiffProjects,
  wasmSpiderFingerprint,
  wasmSpiderProjectToTabText,
  wasmSpiderResourceFingerprint,
} from '../engine/ioWasmBridge.ts';

// ----------------------------------------------------------------- helpers
const num = (v, d = 0) => { if (v === undefined || v === null || v === '') return d; const n = Number(v); return Number.isFinite(n) ? n : d; };
const str = (v, d = '') => (v === undefined || v === null ? d : String(v));
// The proj header links the three SDPM scenario projects (probe cpm_v2_check 1km_road: 1km_road_opt / _exp / _pes, version 2, a folder path). Kept as text and written back on export.
export const SPIDER_REF_COLS = ['PesCode', 'PesVer', 'PesPath', 'ExpCode', 'ExpVer', 'ExpPath', 'OptCode', 'OptVer', 'OptPath'];
const DAY_KEYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MS_DAY = 86400000;
const TYPE_TO_SPIDER = { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' };
const SPIDER_TO_TYPE = { 'Finish-Start': 'FS', 'Start-Start': 'SS', 'Finish-Finish': 'FF', 'Start-Finish': 'SF' };
// Every activity type is kept. A Hammock becomes the day grid's level-of-effort kind (never drives; start from its start-side links, finish
// from its finish-side links), with its links (SP-05-44, SP-06-17). A Switch / Trigger is a zero-duration activity; the branch it does not take
// is cancelled (analysis/parity/branches.js, the decision the minute CPM takes too): zero duration, no demand, its links kept but not scheduled.
const SKIP_DPH = new Set();

export function parseSpiderJSON(text) {
  if (typeof text !== 'string') return text;
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  return JSON.parse(text);
}

// "01/06/20  15:37:09" -> Date (UTC, to keep day arithmetic timezone-free)
export function parseSpiderDate(s) {
  if (!s) return null;
  const m = String(s).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  let y = +m[3]; if (y < 100) y += y < 70 ? 2000 : 1900;
  return new Date(Date.UTC(y, +m[1] - 1, +m[2], +m[4], +m[5], +(m[6] || 0)));
}
export function formatSpiderDate(d) {
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())}/${p(d.getUTCFullYear() % 100)}  ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}
const midnightUTC = d => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
const dayIndex = (d, day0) => Math.floor((midnightUTC(d) - midnightUTC(day0)) / MS_DAY);
const weekdayMonFirst = d => (d.getUTCDay() + 6) % 7; // JS Sun=0 -> Mon=0

// ----------------------------------------------------------------- calendars
// Calendar days can be removed (Spider `excepts` holidays, incl. yearly recurrence
// via f_ExPeriod/f_ExPeriodUnit). The implementation lives in the engine
// (makeCalendar opts.nonWorkDays) so XER and Spider share one calendar builder.
export { makeCalendarWithExceptions };

// excepts[] rows -> per-calendar Set of non-working day indices (relative to day0Midnight)
function readExceptions(sp, day0Midnight, horizon, warnings) {
  const byCal = {};
  const exc = new Map((sp.excepts || []).map(e => [str(e.Code), e]));
  for (const ce of sp.calendarsExcepts || []) {
    const e = exc.get(str(ce.Except)); if (!e) continue;
    if (str(e.WeekCode, '0') !== '0' && num(e.WeekCode) !== 0) { warnings.push(`exception ${e.Code}: non-blank week (${e.WeekCode}) treated as non-working`); }
    const s = parseSpiderDate(e.Start), f = parseSpiderDate(e.Fin);
    if (!s || !f) continue;
    const period = num(e.f_ExPeriod), unit = str(e.f_ExPeriodUnit);
    const set = (byCal[str(ce.Calen)] = byCal[str(ce.Calen)] || new Set());
    const addRange = (a, b) => {
      let d0 = dayIndex(a, day0Midnight);
      // Fin at 00:00 means exclusive end
      const endExclusive = b.getUTCHours() === 0 && b.getUTCMinutes() === 0 && b.getTime() > a.getTime();
      let d1 = dayIndex(b, day0Midnight) - (endExclusive ? 1 : 0);
      for (let t = Math.max(0, d0); t <= Math.min(horizon + 1, d1); t++) set.add(t);
    };
    if (period > 0 && unit) {
      const step = (d, k) => { const x = new Date(d.getTime()); if (unit === 'Year') x.setUTCFullYear(x.getUTCFullYear() + k * period); else if (unit === 'Month') x.setUTCMonth(x.getUTCMonth() + k * period); else if (unit === 'Week') x.setUTCDate(x.getUTCDate() + 7 * k * period); else x.setUTCDate(x.getUTCDate() + k * period); return x; };
      const endMs = day0Midnight.getTime() + (horizon + 2) * MS_DAY;
      for (let k = -200; k < 400; k++) { const a = step(s, k), b = step(f, k); if (b.getTime() < day0Midnight.getTime() - MS_DAY) continue; if (a.getTime() > endMs) break; addRange(a, b); }
    } else addRange(s, f);
  }
  return byCal;
}

function readCalendars(sp, warnings) {
  const out = {};
  const weeks = new Map((sp.weeks || []).map(w => [str(w.Code), w]));
  for (const c of sp.calendars || []) {
    const wk = weeks.get(str(c.WeekCode)) || {};
    const hours = DAY_KEYS.map(k => num(c[k] !== undefined ? c[k] : wk[k]));
    const week = hours.map(h => h > 0);
    const workDays = week.filter(Boolean).length;
    let hpd = num(c.MeanWorkDay) || num(wk.MeanWorkDay);
    if (!hpd) { const wh = num(c.WorkHours) || num(wk.WorkHours), wd = num(c.WorkDays) || num(wk.WorkDays) || workDays; hpd = wd ? wh / wd : 0; }
    if (!hpd) { hpd = workDays ? hours.reduce((a, b) => a + b, 0) / workDays : 8; warnings.push(`calendar ${c.Code}: no MeanWorkDay/WorkHours, using ${hpd} h/day`); }
    if (!workDays) { warnings.push(`calendar ${c.Code}: no working weekdays found, assuming Mon-Fri`); for (let i = 0; i < 5; i++) week[i] = true; }
    out[str(c.Code)] = { code: str(c.Code), name: str(c.Name, str(c.Code)), hoursPerDay: hpd, week, hours };
  }
  return out;
}

// ----------------------------------------------------------------- full calendar model (minute CPM)
// The day grid above only needs "which weekdays work and how long". Spider's own CPM (and the minute CPM that reproduces it,
// analysis/parity/timeCpm.js, profile 'spider') needs everything the export holds about working time:
//   weeks[]            { Code, Mon..Sun }       code '0' = blank week (non-working)
//   days[]             { WeekCode, DayNumber 1 = Sunday .. 7 = Saturday, Start '8:00', Fin '12:00' } one row per intra-day shift
//   calendars[]        { Code, WeekCode, MeanWorkDay, Main, ContentCodes 'A|B' }
//   excepts[]          { Code, Start, Fin (exclusive), WeekCode, f_ExPeriod, f_ExPeriodUnit Year|Month|Week|Day|Hour, f_IsRisk }
//   calendarsExcepts[] { Except, Calen }        (same relation as ContentCodes: the union is used, once)
//   resources[].Calen, assigns[] { OperCode, ResCode }  -> an activity works only when its calendar AND all its resources' calendars are open
// Everything is kept in the model (meta.spiderCal) in Mon-first weekday order, minutes since midnight.
const hmMin = (s) => { const m = String(s ?? '').trim().match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
export const SPIDER_VIRTUAL = new Set(['00Str', '00Fin']); // Spider's automatic start / finish milestones (ordinary milestones of the minute network; left out of spiderStaleExport)

const mergeOverlap = (iv) => iv.slice().sort((a, b) => a[0] - b[0]).reduce((out, [s, f]) => { const l = out[out.length - 1]; if (l && s < l[1]) l[1] = Math.max(l[1], f); else out.push([s, f]); return out; }, []);

export function readSpiderCalendarModel(sp, warnings = []) {
  sp = parseSpiderJSON(sp);
  const weekRows = new Map((sp.weeks || []).map(w => [str(w.Code), w]));
  const ivals = {}; // week -> Mon-first weekday -> [[startMin, endMin]]
  for (const d of sp.days || []) {
    const n = num(d.DayNumber), s = hmMin(d.Start); let f = hmMin(d.Fin);
    if (n < 1 || n > 7 || s == null || f == null) continue;
    if (f === 0) f = 1440;
    if (f <= s) continue;
    const wc = str(d.WeekCode), wd = (n + 5) % 7; // DayNumber 1 (Sunday) -> 6, 2 (Monday) -> 0
    const byDay = (ivals[wc] = ivals[wc] || {});
    (byDay[wd] = byDay[wd] || []).push([s, f]);
  }
  const weeks = { '0': { code: '0', name: 'Blank week', hours: [0, 0, 0, 0, 0, 0, 0], days: [[], [], [], [], [], [], []] } };
  const addWeek = (code, name, hoursRow) => {
    if (weeks[code]) return;
    const hours = DAY_KEYS.map(k => num(hoursRow[k]));
    // a weekday without `days` rows works one block of its hours from 08:00 (24 h: from 00:00); with rows, exactly those intervals
    // (SP lists a week's rows once per calendar sharing it, so identical rows can repeat: overlapping rows are merged, never counted twice)
    const days = hours.map((h, wd) => (ivals[code] && ivals[code][wd] ? mergeOverlap(ivals[code][wd]) : h > 0 ? [[Math.min(480, 1440 - Math.round(h * 60)), Math.min(480, 1440 - Math.round(h * 60)) + Math.round(h * 60)]] : []));
    weeks[code] = { code, name, hours, days };
  };
  for (const w of sp.weeks || []) addWeek(str(w.Code), str(w.Name, str(w.Code)), w);
  const excRows = new Map((sp.excepts || []).filter(e => str(e.f_IsRisk, 'No').toLowerCase() !== 'yes').map(e => [str(e.Code), e]));
  const excByCal = {};
  for (const ce of sp.calendarsExcepts || []) (excByCal[str(ce.Calen)] = excByCal[str(ce.Calen)] || []).push(str(ce.Except));
  const calendars = {};
  for (const c of sp.calendars || []) {
    const code = str(c.Code);
    let wc = str(c.WeekCode);
    if (!wc || !(wc in weeks) && !ivals[wc]) { wc = '~' + code; addWeek(wc, str(c.Name, code), c); } // trimmed export: the calendar row carries the hours
    else addWeek(wc, str(c.WeekName, wc), c);
    const wk = weeks[wc];
    const worked = wk.hours.filter(h => h > 0);
    const meanWorkDay = num(c.MeanWorkDay) || num((weekRows.get(wc) || {}).MeanWorkDay) || (worked.length ? worked.reduce((a, b) => a + b, 0) / worked.length : 8);
    const codes = [...(excByCal[code] || []), ...String(c.ContentCodes || '').split('|').map(x => x.trim()).filter(Boolean)];
    const exceptions = [];
    for (const ec of [...new Set(codes)]) {
      const e = excRows.get(ec); if (!e) continue;
      const a = parseSpiderDate(e.Start), b = parseSpiderDate(e.Fin);
      if (!a || !b) { warnings.push(`calendar ${code}: exception ${ec} has an unreadable Start/Fin, ignored`); continue; }
      let weekCode = str(e.WeekCode, '0') || '0';
      if (!(weekCode in weeks)) { addWeek(weekCode, str(e.WeekName, weekCode), weekRows.get(weekCode) || {}); if (!weekRows.has(weekCode) && !ivals[weekCode]) { warnings.push(`calendar ${code}: exception ${ec} uses unknown week ${weekCode}, treated as non-working`); weekCode = '0'; } }
      const n = num(e.f_ExPeriod), unit = str(e.f_ExPeriodUnit, 'Year');
      const part = a.getUTCHours() + a.getUTCMinutes() + b.getUTCHours() + b.getUTCMinutes() > 0;
      if (part) warnings.push(`calendar ${code}: exception ${ec} has a part-day boundary, applied to whole days`);
      exceptions.push({ code: ec, name: str(e.Name, ec), start: a.getTime(), fin: b.getTime(), weekCode, repeat: n > 0 ? { n, unit } : null });
    }
    calendars[code] = { code, name: str(c.Name, code), weekCode: wc, meanWorkDay, hours: wk.hours.slice(), main: str(c.Main) === 'Main', exceptions };
  }
  const resources = {};
  for (const r of sp.resources || []) if (str(r.Calen)) resources[str(r.Code)] = str(r.Calen);
  const assigns = {};
  for (const as of sp.assigns || []) { const op = str(as.OperCode), rc = str(as.ResCode); if (!op || !rc) continue; const l = (assigns[op] = assigns[op] || []); if (!l.includes(rc)) l.push(rc); }
  const obsCal = str((sp.obsCont && sp.obsCont[0] && sp.obsCont[0].Calen) || '');
  const defaultCal = obsCal && calendars[obsCal] ? obsCal : Object.values(calendars).find(c => c.main)?.code || Object.keys(calendars)[0] || null;
  return { weeks, calendars, resources, assigns, defaultCal };
}

// dayMs + k x n units, the way Spider repeats an exception (Feb 29 -> Feb 28, month ends clipped); null for an unknown unit
export function addSpiderPeriod(ms, k, repeat) {
  const u = String(repeat.unit || '').trim().toLowerCase(), n = repeat.n * k;
  if (u === 'week') return ms + 7 * n * MS_DAY;
  if (u === 'day') return ms + n * MS_DAY;
  if (u === 'hour') return ms + n * 3600000;
  if (u !== 'year' && u !== 'month') return null;
  const d = new Date(ms), mo0 = d.getUTCMonth() + (u === 'year' ? 12 * n : n);
  const y = d.getUTCFullYear() + Math.floor(mo0 / 12), mo = ((mo0 % 12) + 12) % 12;
  const day = Math.min(d.getUTCDate(), new Date(Date.UTC(y, mo + 1, 0)).getUTCDate());
  return Date.UTC(y, mo, day, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
}

// [[s, e]] x [[s, e]] -> the minutes both are open
export function intersectShifts(a, b) {
  if (!a.length || !b.length) return [];
  const out = [];
  for (const [s1, e1] of a) for (const [s2, e2] of b) { const s = Math.max(s1, s2), e = Math.min(e1, e2); if (e > s) out.push([s, e]); }
  return out.sort((x, y) => x[0] - y[0]);
}

// shiftsOf(dayMs) -> [[startMin, endMin]] for one calendar over [fromMs, toMs]: its week, exceptions applied in file order
// (an exception replaces the day by the same weekday of its own week; whole days; blank week = closed)
export function spiderShiftsFn(model, calCode, fromMs, toMs, warnings = []) {
  const cal = model.calendars[calCode];
  const week = (code) => model.weeks[code] || model.weeks['0'];
  const over = new Map();
  for (const ex of cal ? cal.exceptions : []) {
    let rep = ex.repeat;
    for (let k = 0; k < 500000; k++) {
      let a = rep ? addSpiderPeriod(ex.start, k, rep) : ex.start, b = rep ? addSpiderPeriod(ex.fin, k, rep) : ex.fin;
      if (a == null || b == null) { warnings.push(`calendar ${calCode}: exception ${ex.code} has an unsupported repeat unit '${rep.unit}', applied once`); a = ex.start; b = ex.fin; rep = null; }
      if (a > toMs) break;
      if (b > a) for (let d = Math.max(Math.floor(a / MS_DAY), Math.floor(fromMs / MS_DAY)); d < Math.ceil(b / MS_DAY) && d * MS_DAY <= toMs; d++) over.set(d * MS_DAY, ex.weekCode);
      if (!rep) break;
    }
  }
  const base = week(cal ? cal.weekCode : '0');
  return (dayMs) => {
    const wd = (new Date(dayMs).getUTCDay() + 6) % 7;
    const o = over.get(dayMs);
    return (o != null ? week(o) : base).days[wd];
  };
}

// ----------------------------------------------------------------- WBS
function readWbs(sp, warnings) {
  const conts = sp.wbsCont || [], objs = sp.wbsObjects || [];
  const structCode = mainWbsCode(sp);
  const rows = conts.filter(w => !structCode || str(w.StructCode) === structCode);
  // parent inferred from Level (rows come in tree order)
  const nodes = [], stack = [], byCode = new Map();
  for (const w of rows) {
    const level = num(w.Level, 1);
    const node = { code: str(w.Code), name: str(w.Name, str(w.Code)), level, children: [], activities: [] };
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    node.parent = stack.length ? stack[stack.length - 1].code : null;
    node.path = (stack.length ? stack[stack.length - 1].path + ' / ' : '') + node.name;
    if (stack.length) stack[stack.length - 1].children.push(node); else nodes.push(node);
    stack.push(node); byCode.set(node.code, node);
  }
  const actWbs = new Map(), dups = [];
  for (const o of objs) {
    if (structCode && str(o.StructCode) !== structCode) continue;
    const n = byCode.get(str(o.ParentCode));
    if (!n) { warnings.push(`wbsObjects: unknown WBS parent ${o.ParentCode} for ${o.ObjCode}`); continue; }
    // Spider keeps an object once per structure ("included more than once! It will be excluded"): ASSUMED the first parent stays, the repeats are dropped and named
    if (actWbs.has(str(o.ObjCode))) { dups.push(str(o.ObjCode)); continue; }
    actWbs.set(str(o.ObjCode), n); n.activities.push(str(o.ObjCode));
  }
  if (dups.length) warnings.push(`wbsObjects: ${dups.length} activities are included more than once (several parents), the first parent is kept (${dups.slice(0, 5).join(', ')}${dups.length > 5 ? ', ...' : ''})`);
  return { structCode, tree: nodes, actWbs };
}

// ----------------------------------------------------------------- the Spider source kept on the project
// The minute CPM and the Spider float set (analysis/parity/network.js networkFromSpider, spiderFloats.js) need only a few of the ~150 tables of
// a ProjTabJSONExport: activities / links / WBS (a whitelist of columns), the whole calendar group, the resource calendars and the assignments.
// Dropping the Monte Carlo rows, layouts, costs and the rest keeps the source small enough to travel with every version of the project
// (project.spiderSource; the scenario store drops it again, like the calendars). What Spider exported for each activity (dates, float,
// super / flex, calendar days) is kept so the analysis can show its own figure next to Spider's. networkFromSpider(reduced) === networkFromSpider(full).
export const KEEP_COLS = {
  project: ['Code', 'Name', 'Version', 'CurTime', 'DirTime'],
  obsCont: ['Code', 'Name', 'Calen', 'Start', 'Fin', 'AsapStart', 'AsapFin', 'AlapStart', 'AlapFin', 'DurPlan', 'DurPlanD', 'NumDays', 'Reserv', 'ReservD'],
  activities: ['Code', 'Name', 'Calen', 'DPH', 'Type', 'Prior', 'f_PriorRelative', 'Alap', 'f_Adjusted', 'f_DRAGH', 'f_DRAGD', 'DurPlan', 'DurPlanD', 'VolPlan', 'VolFact', 'VolDone', 'Unit', 'MultSpend', 'f_SwitchState', 'f_SwitchCondition', 'f_TriggerProb', 'f_DoMC', 'Split', 'f_ContinuousWork', 'f_InterruptNotLong', 'f_InterruptNotLongUnit', 'f_IsSatellite', 'StartDir', 'FinDir', 'FactStart', 'FactFin', 'DurFact', 'Start', 'Fin', 'AsapStart', 'AsapFin', 'AlapStart', 'AlapFin', 'FinSuperAlap',
    'Reserv', 'ReservD', 'f_ReservNumDays', 'ReservFinH', 'ReservFinD', 'f_ReservFinNumDays', 'ReservSuperH', 'ReservSuperD', 'f_ReservSuperNegH', 'f_ReservSuperNegD', 'f_ReservNegFinH', 'f_ReservNegStartH',
    'f_FreeReservH', 'f_FreeReservD', 'f_FlexFinH', 'f_FlexFinD', 'f_FlexStartH', 'f_FlexStartD', 'f_Critical', 'f_CritType', 'NumDays',
    // RS-FLD.3 attributes of the Select-fields table (logic/spiderFields/attrs.js); blank in most exports, so they cost nothing there. The Yes / No flags every
    // export writes on every row (f_TakeInSched, CalcDif ...) stay in the carry: attrs.js reads them there, else their default
    'f_UniId', 'ObjCode', 'f_CodeIdent', 'Folder', 'f_FontColor', 'f_RowColor', 'f_Error', 'f_SpecType', 'f_PercProdAssign', 'f_InterruptCode', 'f_InterruptNotLongDur', 'LocStart', 'LocFin',
    'f_PortBoundBeg', 'f_PortBoundEnd', 'f_NotedStart', 'f_CompStatus', 'f_CompStatusCompared'],
  links: ['PredCode', 'SuccCode', 'TypeSF', 'LagType', 'Lag', 'LagUnit', 'Calen', 'f_UseInSched', 'f_ResourLink', 'f_LinkCondition', 'f_Double', 'f_LagType2', 'f_Lag2', 'f_LagUnit2', 'f_Calen2', 'f_LinkKind', 'f_Strict', 'f_BrokenLink', 'Severity'],
  resources: ['Code', 'Name', 'Calen', 'Number', 'NumPlan', 'NumFact', 'f_UseInSched'],
  assigns: ['OperCode', 'ResCode', 'Number', 'NumberMin', 'NumPlan', 'Load', 'LoadPlan', 'LoadMin', 'WorkLoadPlan', 'Variable', 'Prod', 'Start', 'Fin', 'CostTotal'], // Start / Fin / CostTotal: the assignment rows of the Activity Gantt (analysis/gantt/asgTree.js)
  // what the resource-constrained scheduling (spiderRsc.js readSpiderResourceModel) reads besides the above: skill pools, crews and their members
  resourcesSkills: ['Code', 'Name', 'ContentCodes'],
  resourcesMults: ['Code', 'Name', 'ContentCodes'],
  assignsResourcesMults: ['OperCode', 'Code', 'Number', 'NumPlan', 'NumberMin', 'Load', 'LoadMin', 'Variable', 'CostTotal'], // NumberMin: Select fields Quantity [Minimal] of a crew row (spiderFields/assign.js)
  assignsResourcesSkills: ['OperCode', 'Code', 'Number', 'Load', 'DPH', 'ResMultCode', 'Variable', 'NumberMin', 'LoadMin', 'CostTotal'], // assignrespool: a skill assigned straight to an activity (ResMultCode empty), else the result of a crew
  resourcesCosts: ['ResCode', 'CostCode', 'Hour'], // the hourly rate: "the cheaper resource" tie-break of a skill pool (spiderPools.js)
  wbs: ['Code', 'RespStruct'],
  wbsCont: ['StructCode', 'Code', 'Name', 'Level', 'BSC', 'Start', 'Fin', 'DurPlan', 'DurPlanD', 'NumDays', 'Reserv'],
  wbsObjects: ['StructCode', 'ObjCode', 'ParentCode'],
};
// material and cost rows of the file (analysis/parity/spiderLimits.js reads them for a MAT / TOTALCOST / COST : Y levelling), kept apart under `fileRows` and only when the file has them:
// a project without materials or costs keeps the source it had, and the Spider writer never sees them as tables of the source
export const KEEP_IF_PRESENT = {
  materials: ['Code', 'Name'],
  activitiesMaterials: ['OperCode', 'MatCode', 'Fix', 'Hour', 'Plan', 'PerVolume'],
  costs: ['Code', 'Name', 'Cost', 'ByFormula', 'Formula'],
  activitiesCosts: ['OperCode', 'CostCode', 'Fix', 'Hour', 'PerVolume'],
  // the rates the activity cost fields are computed from (workspace/logic/spiderFields/cost.js): resource fuel per hour, material prices, assignment entries
  resourcesMaterials: ['ResCode', 'MatCode', 'Hour'], materialsCosts: ['MatCode', 'CostCode', 'Fix'],
  assignsCosts: ['OperCode', 'ResCode', 'CostCode', 'Fix', 'Hour', 'PerVolume'], assignsMaterials: ['OperCode', 'ResCode', 'MatCode', 'Fix', 'Hour', 'PerVolume'],
  trendsProbability: ['ObjCode', 'SpentObjType', 'SpentObjCode', 'Directive', 'Date', 'ProbTerm', 'f_Method'], // the Success Probability Trends panes under the Gantt (analysis/gantt/spiderPanes.js)
  performance: ['OperCode', 'ResCode', 'Type', 'Start', 'Fin', 'Vol', 'CostFact'], // the actual cost and volume of each input period: ACWP / BCWP of the Earned value pane
  costCenters: ['Code', 'Name'], activitiesCenters: ['OperCode', 'CentCode', 'Total'], performanceCenters: ['OperCode', 'CentCode', 'ResCode', 'Start', 'Fin', 'Total'], // the Expenses cost center: BAC and actual cost of the Earned value pane
};
export const KEEP_WHOLE = ['weeks', 'days', 'calendars', 'excepts', 'calendarsExcepts', 'workInterruptions']; // small tables, every column (workInterruptions: F69 stages)
// A very large project must not make every saved version overflow the browser's storage (the server takes 8 MB per project record):
// above SOFT the columns Spider exported for display are dropped (the analysis is unchanged, only `exported` is empty), above MAX nothing is kept.
export const SPIDER_SOURCE_SOFT_CHARS = 600000, SPIDER_SOURCE_MAX_CHARS = 1200000;
const LOGIC_COLS = {
  obsCont: ['Code', 'Name', 'Calen', 'AsapStart'],
  activities: ['Code', 'Name', 'Calen', 'DPH', 'Prior', 'f_PriorRelative', 'Alap', 'f_Adjusted', 'DurPlan', 'DurPlanD', 'VolPlan', 'VolFact', 'f_SwitchState', 'f_TriggerProb', 'Split', 'f_ContinuousWork', 'f_InterruptNotLong', 'f_InterruptNotLongDur', 'f_InterruptNotLongUnit', 'f_IsSatellite', 'StartDir', 'FinDir', 'FactStart', 'FactFin', 'DurFact', 'AsapStart'],
  wbsCont: ['StructCode', 'Code', 'Name', 'Level', 'BSC'],
};
const pick = (row, cols) => { const o = {}; for (const c of cols) if (row[c] !== undefined && row[c] !== null && row[c] !== '') o[c] = row[c]; return o; };
function reduceTables(sp, cols) {
  const out = { v: 1 };
  for (const [table, cs] of Object.entries(cols)) {
    if (table === 'project' && sp.project && !Array.isArray(sp.project)) { out.project = pick(sp.project, cs); continue; } // an object in the real exports
    const rows = Array.isArray(sp[table]) ? sp[table] : [];
    out[table] = (table === 'project' || table === 'obsCont' ? rows.slice(0, 1) : rows).map(r => pick(r, cs));
  }
  if (cols === KEEP_COLS) for (const [table, cs] of Object.entries(KEEP_IF_PRESENT)) if (Array.isArray(sp[table]) && sp[table].length) (out.fileRows = out.fileRows || {})[table] = sp[table].map(r => pick(r, cs));
  for (const table of KEEP_WHOLE) out[table] = Array.isArray(sp[table]) ? sp[table].map(r => ({ ...r })) : [];
  if (sp.schedmate && typeof sp.schedmate === 'object') out.schedmate = JSON.parse(JSON.stringify(sp.schedmate)); // Solvarium calculation options (overlap rule, most likely schedule)
  return out;
}
// -> the reduced source ({ v: 1, kept: 'full' | 'logic', ...tables }) or null when even the logic-only source exceeds `max`
export function reduceSpiderSource(textOrObj, { soft = SPIDER_SOURCE_SOFT_CHARS, max = SPIDER_SOURCE_MAX_CHARS } = {}) {
  const sp = parseSpiderJSON(textOrObj);
  let out = reduceTables(sp, KEEP_COLS); out.kept = 'full';
  if (JSON.stringify(out).length > soft) { out = reduceTables(sp, { ...KEEP_COLS, ...LOGIC_COLS }); out.kept = 'logic'; }
  return JSON.stringify(out).length > max ? null : out;
}
// fingerprint of the day-grid project (ids, durations, links, calendars, date constraints): spiderAnalysis compares it with the project's
// current state to say that the Spider source no longer describes the open project (an edit after the import)
export function spiderFingerprint(project) {
  const w = wasmSpiderFingerprint(project);
  if (w !== null) return w;
  const text = JSON.stringify((project.activities || []).map(a => [a.id, a.dur, a.cal, a.cstr || null, (a.preds || []).map(p => [p.id, p.type || 'FS', p.lag || 0]), ...(a.cstr2 ? [a.cstr2] : [])]));
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0') + ':' + (project.activities || []).length;
}

// the same for what the fingerprint above leaves out: resource capacities and every activity's demand (an edit of either changes the levelling)
export function spiderResourceFingerprint(project) {
  const w = wasmSpiderResourceFingerprint(project);
  if (w !== null) return w;
  const text = JSON.stringify([(project.resources || []).map(r => [r.id, r.cap]), (project.activities || []).map(a => [a.id, Object.entries(a.req || {}).filter(([, n]) => n > 0).sort(([x], [y]) => (x < y ? -1 : 1))])]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

// Load (%) of one assigns row: 100 when nothing is stored. Spider's own JSON export of a Load 0 assignment has NO Load key and LoadPlan '0' (probes RSC09 / RSC40 / RSC41),
// so an absent Load with LoadPlan 0 is 0 (it books nothing), the same as the .sprj decoder writes.
export const spiderLoad = (r) => { const l = parseFloat(r.Load); return Number.isFinite(l) ? l : r.Load === '' || parseFloat(r.LoadPlan) === 0 ? 0 : 100; }; // a blank Load books nothing (LoadPlan 0)

// Assignments whose load varies over time (Spider's `Variable = Yes`, on assigns and on the crew rows). source = a Spider export or the source kept on a project
// (the reduce keeps Variable, NumberMin and LoadMin). `covered`: the RSC leveller books the range (spiderVariableLoad / spiderVarMin); the rest is levelled at Number x Load
// and stays a warning on the screens: a crew row, a skill pool, a split activity, a duration-from-work (Productivity) activity.
// Range of a variable assignment row = [min, Number x Load / 100]; min = NumberMin x LoadMin / 100, a blank LoadMin read as the Load. null: no range.
// ASSUMED: the floor is the product (Spider documents NumberMin and LoadMin as two limits, no export separates the product from either alone).
// ASSUMED: a blank NumberMin (a source saved before the reduce kept it, or a file without it) is not read as Number: no range, levelled flat and still a warning.
// ASSUMED: a floor of 0 (NumberMin or LoadMin 0) is no range: no Spider doc or probe lets an activity run its whole duration at 0 units and finish with no work.
const has = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const varActivity = (a) => !!a && !/^productivity$/i.test(String(a.DPH || '')) && String(a.Split) !== 'Yes'; // the activities whose variable assignment the leveller books as a range
export function spiderVarMin(r, act) {
  if (!r || String(r.Variable || '').toLowerCase() !== 'yes' || !varActivity(act)) return null;
  if (!has(r.NumberMin)) return null;
  const nr = (v, d) => (has(v) && Number.isFinite(Number(v)) ? Number(v) : d), n = nr(r.Number, 1), l = nr(r.Load, 100);
  const lo = nr(r.NumberMin, n) * nr(r.LoadMin, l) / 100;
  return lo > 1e-9 && lo < n * l / 100 - 1e-9 ? lo : null;
}
// mode (L-11, ext.F18.varLoad): 'spider' | 'extend' also cover a crew row whose LoadMin is below its Load (spiderRsc.js crewRatio); 'off' / 'minimum' keep the old answer
const crewRange = (r) => { const l = has(r.Load) ? Number(r.Load) : 100, lo = has(r.LoadMin) ? Number(r.LoadMin) : NaN; return lo > 0 && l > 0 && lo < l; };
export function spiderVariableLoad(input, mode = 'off') {
  const sp = parseSpiderJSON(input), acts = new Map((sp.activities || []).map(a => [String(a.Code), a])), items = [], seen = new Set();
  for (const [tbl, key] of [['assigns', 'ResCode'], ['assignsResourcesMults', 'Code']]) {
    for (const r of sp[tbl] || []) {
      if (String(r.Variable || '').toLowerCase() !== 'yes' || !acts.has(String(r.OperCode))) continue;
      const k = tbl + '|' + r.OperCode + '|' + r[key];
      if (!seen.has(k)) {
        seen.add(k);
        const a = acts.get(String(r.OperCode)), covered = tbl === 'assigns' ? varActivity(a) && has(r.NumberMin) : (mode === 'spider' || mode === 'extend') && varActivity(a) && crewRange(r);
        items.push({ activity: String(r.OperCode), resource: String(r[key]), covered });
      }
    }
  }
  return { n: items.length, items };
}

// A file whose stored dates were calculated at another data date than the one it carries. Spider never starts work that has not started before its data
// date, so when at least half of the not-started activities have an exported early start more than a day BEFORE project.CurTime, the export was made at an
// earlier data date and the file's own values cannot be reproduced from CurTime. -> null | { dataDate, exportedStart (earliest exported start), n, of } (ms)
export function spiderStaleExport(input) {
  const sp = parseSpiderJSON(input), cur = Number(sp.project && sp.project.CurTime);
  if (!Number.isFinite(cur) || !cur) return null;
  const dd = cur * 1000;
  let n = 0, of = 0, first = Infinity;
  for (const a of sp.activities || []) {
    if (SPIDER_VIRTUAL.has(String(a.Code)) || a.FactStart || a.FactFin) continue;
    const d = parseSpiderDate(a.AsapStart || a.Start); if (!d) continue;
    of++; first = Math.min(first, d.getTime());
    if (d.getTime() < dd - 86400000) n++;
  }
  return of && 2 * n >= of ? { dataDate: dd, exportedStart: first, n, of } : null;
}

// A version saved before the Spider source carried the resource model (the reduce kept resources as { Code, Calen } and assigns as { OperCode, ResCode }, and
// no spiderFpR existed) loads the way it was: the source says capacity 1 and no demand while the day grid has the real ones, so the first sync used to log
// every resource as an "edit since import". This brings such a project to the current format WITHOUT marking it stale: the resource columns of the source are
// written from the version's own day grid (capacity -> Number / NumPlan, demand -> Number of one assign row per activity and resource) and the resource
// fingerprint is stamped, but only when the source then describes exactly that day grid. What the old reduce threw away (crews, skill pools, Load, Prior,
// ALAP, f_Adjusted, the exported drag) cannot be recovered; re-importing the file brings them back. Logic edits made in the old app stay stale. Pure, idempotent
// (a project that already has spiderFpR is returned as is), never mutates its input.
export function migrateSpiderSource(project) {
  const src = project && project.spiderSource;
  if (!src || project.spiderFpR !== undefined) return project;
  const out = JSON.parse(JSON.stringify(src));
  const cap = new Map((project.resources || []).map(r => [String(r.id), r.cap]));
  const noNum = (r) => (r.Number === undefined || r.Number === '') && (r.NumPlan === undefined || r.NumPlan === '');
  for (const r of out.resources || []) if (noNum(r) && cap.has(String(r.Code))) { r.Number = String(cap.get(String(r.Code))); r.NumPlan = r.Number; }
  const req = new Map((project.activities || []).map(a => [String(a.id), a.req || {}]));
  const seen = new Set();
  out.assigns = (out.assigns || []).filter(r => {
    if (!noNum(r)) return true;
    const key = r.OperCode + '\u0000' + r.ResCode, n = (req.get(String(r.OperCode)) || {})[r.ResCode];
    if (!(n > 0)) return true; // no demand in the day grid: the row stays without a Number (it asks for nothing)
    if (seen.has(key)) return false; // one row carries the whole demand of the pair (the import summed the rows)
    seen.add(key); r.Number = String(n); r.NumPlan = r.Number; r.Load = '100'; // a blank Load books nothing in Spider
    return true;
  });
  const next = { ...project, spiderSource: out };
  try { if (spiderResourceFingerprint(spiderToProject(out).project) === spiderResourceFingerprint(project)) next.spiderFpR = spiderResourceFingerprint(project); } catch { /* the source is left as the old reduce made it */ }
  return next;
}

// ----------------------------------------------------------------- import
// Spider (Russian code page) writes its text as cp1251 bytes; the JSON export and the .sprj decoder read them as cp1252, so "Кран" arrives as "Êðàí" (every
// Cyrillic letter is a Latin-1 letter U+00C0..U+00FF, Ё/ё are U+00A8/U+00B8). A run of two or more such letters is decoded back as cp1251. A single accented
// letter ("Café") and any word with an ASCII letter in it are never touched. ponytail: a genuine run of two Latin-1 capitals ("ÄÖ") would be misread; none seen.
const MOJIBAKE = /[¨¸À-ÿ]{2,}/;
let cp1251;
const fixCyrillic = (v) => (typeof v === 'string' && MOJIBAKE.test(v) ? v.replace(new RegExp(MOJIBAKE.source, 'g'), (run) => (cp1251 = cp1251 || new TextDecoder('windows-1251')).decode(Uint8Array.from(run, (c) => c.charCodeAt(0)))) : v);
const fixCyrillicRow = (r) => { let out = r; for (const k in r) { const f = fixCyrillic(r[k]); if (f !== r[k]) { if (out === r) out = { ...r }; out[k] = f; } } return out; };
const OBJECT_KEYS = new Set(['project', 'schedmate']); // the two top-level keys that are objects, not row lists
const ROW_TABLES = new Set(['weeks', 'days', 'calendars', 'excepts', 'calendarsExcepts', 'activities', 'links', 'assigns', 'assignsResourcesMults', 'resources', 'resourcesCosts', 'obsCont', 'wbsCont', 'wbsObjects', 'workInterruptions']); // the tables the readers loop over with '|| []'
/** the Spider tables with their cp1251 mojibake repaired; objects and rows without any are returned as they are */
export function repairSpiderText(sp) {
  if (!sp || typeof sp !== 'object' || Array.isArray(sp)) throw new Error('not a Spider export: expected a JSON object whose tables are arrays of rows');
  let out = sp;
  const set = (k, v) => { if (out === sp) out = { ...sp }; if (v === undefined) delete out[k]; else out[k] = v; };
  for (const k in sp) {
    const t = sp[k]; if (k[0] === '_') continue;
    if (OBJECT_KEYS.has(k) ? !t || typeof t !== 'object' || Array.isArray(t) && k === 'schedmate' : ROW_TABLES.has(k) && !Array.isArray(t)) { set(k, OBJECT_KEYS.has(k) ? {} : undefined); continue; } // a reader table that is not an array is no table (the readers default to [])
    if (!Array.isArray(t) && !OBJECT_KEYS.has(k)) { const f = t && typeof t === 'object' ? fixCyrillicRow(t) : t; if (f !== t) set(k, f); continue; } // any other key (kind, name, performanceInputSettings) is carried to the re-export as it came
    const rows = Array.isArray(t) ? t.filter((r) => r && typeof r === 'object') : t; // a null / scalar row is no row
    const f = Array.isArray(rows) ? rows.map(fixCyrillicRow) : fixCyrillicRow(rows);
    if (Array.isArray(rows) ? rows.length !== t.length || f.some((r, i) => r !== rows[i]) : f !== t) set(k, f);
  }
  return out;
}

// Progress on the day grid (audit v2 B1 / B3), the rule of the minute CPM (analysis/parity/network.js): a Duration / Productivity activity is complete
// when FactStart and FactFin are both on or before the data date (it keeps its actual dates and its actual work DurFact as the duration), in progress
// when only FactStart is (DurPlan is the remaining work, from the data date); anything else is not started. Day indices: the grid works 08:00 + hours
// per day, so an instant at or after the end of that shift moves the data date to the next day (the FinDir rule), and an actual finish after midnight
// occupies its day (finish exclusive). Returns the day-grid data date (0 without a status date). Mutates acts.
function spiderProgress(acts, ddMs, day0, hpd) {
  const tod = (d) => d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
  const dd = ddMs == null ? null : new Date(ddMs);
  for (const a of acts) {
    const s = a.spider || {}, fs = s.factStart ? parseSpiderDate(s.factStart) : null, ff = s.factFin ? parseSpiderDate(s.factFin) : null;
    const timed = (s.dph === 'Duration' || s.dph === 'Productivity') && !a.cancelled;
    delete a.status; delete a.actStart; delete a.actFinish; delete a.remain;
    if (s.planD != null) a.dur = s.planD;
    if (dd && fs && fs <= dd && s.dph === 'Milestone' && !a.cancelled) { a.status = 'Complete'; a.actStart = a.actFinish = Math.max(0, dayIndex(fs, day0)); continue; } // a milestone that happened
    if (!dd || !timed || !fs || fs > dd) continue;
    a.actStart = Math.max(0, dayIndex(fs, day0));
    if (ff && ff <= dd) {
      a.status = 'Complete';
      a.actFinish = Math.max(a.actStart, dayIndex(ff, day0) + (tod(ff) > 0 ? 1 : 0));
      a.dur = s.factD > 0 ? Math.max(1, Math.round(s.factD)) : a.actFinish - a.actStart;
    } else { a.status = 'Active'; a.remain = a.dur; if (s.factD > 0) a.dur += Math.round(s.factD); } // duration = work done (DurFact) + remaining, so earned value sees the part done
  }
  return dd ? Math.max(0, dayIndex(dd, day0) + (tod(dd) >= 8 + hpd ? 1 : 0)) : 0;
}
/** The import's offer when the status date is missing or early (meta.dataDateCheck.latestActual): a project whose Spider source carries that instant as
 *  CurTime (so the minute CPM reads it) and whose day grid is statused from it. ms = unix milliseconds. The fingerprints are taken again (not an edit). */
export function setSpiderDataDate(project, ms) {
  const src = project.spiderSource;
  if (!src || !Number.isFinite(ms)) return project;
  const day0 = new Date(Date.parse(project.startDate + 'T00:00:00Z'));
  const cal = readCalendars(src, [])[String(project.defaultCal)], acts = project.activities.map(a => ({ ...a }));
  const dataDate = spiderProgress(acts, ms, day0, (cal && cal.hoursPerDay) || 8);
  const out = { ...project, activities: acts, dataDate, spiderSource: { ...src, project: { ...(src.project || {}), CurTime: String(Math.round(ms / 1000)) } } };
  if (project.spiderFp) out.spiderFp = spiderFingerprint(out);
  return out;
}

const HORIZON_MAX_DAYS = 73000; // 200 years of day grid
export function spiderToProject(textOrObj, opts = {}) {
  const sp = repairSpiderText(parseSpiderJSON(textOrObj));
  const warnings = [], skipped = [];
  const cals = readCalendars(sp, warnings);
  const rows = sp.activities || [];
  const defaultHpd = opts.hoursPerDay || 8;

  // calendar fallback when the file lacks calendar rows (trimmed exports):
  // hours/day from DurPlan/DurPlanD ratio, working weekdays from the weekdays Spider dated Start/Fin on.
  const calCodes = new Set(rows.map(a => str(a.Calen)).filter(Boolean));
  for (const code of calCodes) if (!cals[code]) {
    const mine = rows.filter(a => str(a.Calen) === code);
    const ratios = mine.filter(a => num(a.DurPlanD) > 0 && num(a.DurPlan) > 0).map(a => num(a.DurPlan) / num(a.DurPlanD));
    const hpd = ratios.length ? Math.round(ratios.reduce((s, x) => s + x, 0) / ratios.length * 100) / 100 : defaultHpd;
    const seen = new Set();
    for (const a of mine) for (const k of ['Start', 'Fin', 'AsapStart', 'AsapFin']) { const d = parseSpiderDate(a[k]); if (d) seen.add(weekdayMonFirst(d)); }
    const week = seen.size >= 5 ? DAY_KEYS.map((_, i) => seen.has(i)) : [1, 1, 1, 1, 1, 0, 0].map(Boolean);
    const wd = week.filter(Boolean).length;
    cals[code] = { code, name: `Calendar ${code} (inferred ${wd}d×${hpd}h)`, hoursPerDay: hpd, week, hours: week.map(w => (w ? hpd : 0)), assumed: true };
    warnings.push(`calendar ${code} not in file: inferred ${wd} d/week × ${hpd} h/day from activity rows`);
  }
  let defaultCal = opts.defaultCal || (sp.calendars || []).find(c => str(c.Main) === 'Main')?.Code || Object.keys(cals)[0];
  if (!defaultCal) { defaultCal = 'std'; cals.std = { code: 'std', name: 'Standard 5d', hoursPerDay: defaultHpd, week: [1, 1, 1, 1, 1, 0, 0].map(Boolean), hours: [8, 8, 8, 8, 8, 0, 0], assumed: true }; warnings.push('no calendars: assumed Mon-Fri'); }
  defaultCal = str(defaultCal);
  const calOf = code => cals[str(code)] || cals[defaultCal];
  const hpdOf = code => calOf(code).hoursPerDay || defaultHpd;

  // day 0 = earliest Spider Start (fallback CurTime, then today)
  const starts = rows.map(a => parseSpiderDate(a.Start)).filter(Boolean);
  let day0 = opts.day0 ? new Date(opts.day0) : (starts.length ? new Date(Math.min(...starts.map(d => d.getTime()))) : (sp.project?.CurTime ? new Date(num(sp.project.CurTime) * 1000) : new Date()));
  const day0Midnight = new Date(midnightUTC(day0));

  // activities
  const byCode = new Map(rows.map(a => [str(a.Code), a]));
  const wbs = readWbs(sp, warnings);
  const spiderDates = {};
  const acts = [];
  const kept = new Set();
  const bs = branchState({
    acts: rows.map(a => ({ code: str(a.Code), dph: str(a.DPH), state: a.f_SwitchState, prob: a.f_TriggerProb })),
    links: (sp.links || []).filter(l => str(l.f_UseInSched, 'Yes') === 'Yes' && str(l.f_ResourLink) !== 'Yes').map(l => ({ from: str(l.PredCode), to: str(l.SuccCode), cond: l.f_LinkCondition })),
    mostLikely: sp.schedmate && sp.schedmate.mostLikely,
  });
  const dayOfDate = (v) => { const d = parseSpiderDate(v); return d ? dayIndex(d, day0Midnight) : null; };
  for (const a of rows) {
    const code = str(a.Code);
    const dph = str(a.DPH, a.DurPlan !== undefined ? 'Duration' : 'Milestone');
    spiderDates[code] = {
      start: str(a.Start), fin: str(a.Fin), asapStart: str(a.AsapStart), asapFin: str(a.AsapFin),
      alapStart: str(a.AlapStart), alapFin: str(a.AlapFin), startDir: str(a.StartDir), finDir: str(a.FinDir), reservD: num(a.ReservD, null), dragH: a.f_DRAGH !== undefined ? num(a.f_DRAGH) : null,
      startDay: dayOfDate(a.Start), finDay: dayOfDate(a.Fin), // null for a blank or unreadable date
      dph, alap: str(a.Alap, 'ASAP'),
    };
    if (SKIP_DPH.has(dph)) { skipped.push({ code, name: str(a.Name), reason: `DPH=${dph}` }); continue; }
    const hpd = hpdOf(a.Calen);
    const cancelled = bs.cancelled.has(code);
    let dur = 0;
    if (dph !== 'Milestone' && dph !== 'Switch' && dph !== 'Trigger' && !cancelled) {
      const hours = a.DurPlan !== undefined ? num(a.DurPlan) : num(a.DurPlanD) * hpd;
      dur = Math.round(hours / hpd);
      if (hours > 0 && dur < 1) dur = 1;
    }
    kept.add(code);
    acts.push({
      id: code, name: str(a.Name, code), dur, preds: [], req: {}, cal: cals[str(a.Calen)] ? str(a.Calen) : defaultCal, crash: null,
      wbs: wbs.actWbs.get(code)?.path || '',
      ...(dph === 'Hammock' ? { kind: 'LOE', dph: 'Hammock' } : dph === 'Productivity' ? { dph: 'Productivity' } : {}),
      ...(dph === 'Hammock' && str(a.f_IsSatellite) === 'Yes' ? { satellite: true } : {}), // ACT-005: follows its main activity (workspace/logic/activityTypes.js satelliteMain)
      ...(num(a.VolPlan) > 0 && (a.Unit || dph === 'Productivity') ? { vol: { plan: num(a.VolPlan), done: num(a.VolDone), unit: str(a.Unit) } } : {}),
      ...(dph === 'Switch' ? { dph: 'Switch', sw: { state: str(a.f_SwitchState, 'Yes') === 'No' ? 'No' : 'Yes', ...(a.f_SwitchCondition ? { formula: str(a.f_SwitchCondition) } : {}) } } : {}),
      ...(dph === 'Trigger' ? { dph: 'Trigger', trig: { prob: num(a.f_TriggerProb), mc: str(a.f_DoMC, 'Yes') !== 'No' } } : {}),
      ...(cancelled ? { cancelled: true } : {}),
      ...(str(a.Notes) ? { notes: str(a.Notes) } : {}), ...(str(a.Prior) !== '' && Number.isFinite(num(a.Prior, NaN)) ? { priority: num(a.Prior) } : {}), // the property dialog's Notes and Priority (Select fields Notes / Prior)
      spider: { dph, alap: str(a.Alap, 'ASAP'), volPlan: num(a.VolPlan, null), unit: str(a.Unit), durPlanH: num(a.DurPlan, null), calen: str(a.Calen), ...(a.FactStart ? { factStart: str(a.FactStart) } : {}), ...(a.FactFin ? { factFin: str(a.FactFin) } : {}),
        planD: dur, ...(num(a.DurFact) > 0 && !cancelled ? { factH: num(a.DurFact), factD: +(num(a.DurFact) / hpd).toFixed(4) } : {}) }, // planD = DurPlan in days (the remaining work once started), factH / factD = DurFact (actual work) in hours / days: spiderProgress, the Spider rows of a completed activity
    });
  }
  const curMs = sp.project?.CurTime != null && str(sp.project.CurTime) !== '' && Number.isFinite(num(sp.project.CurTime, NaN)) ? num(sp.project.CurTime) * 1000 : null;
  const ddChk = checkDataDate(curMs, rows.flatMap(a => [parseSpiderDate(a.FactStart), parseSpiderDate(a.FactFin)]).filter(Boolean).map(d => d.getTime()));
  { const w = dataDateWarning(ddChk); if (w) warnings.push(w); }
  const dataDate = spiderProgress(acts, curMs, day0Midnight, hpdOf(defaultCal));
  const actMap = new Map(acts.map(a => [a.id, a]));
  // actual cost: the resource rows of the performance archive (CostFact of each input period per assignment), the same basis as the rate-based
  // budget (units x rate x duration), so EV / AC compares like with like; material and lump-sum actuals stay in the cost tables (spiderModel.js)
  { const ac = new Map(); for (const r of sp.performance || []) if (str(r.ResCode) && str(r.OperCode)) ac.set(str(r.OperCode), (ac.get(str(r.OperCode)) || 0) + num(r.CostFact));
    for (const [id, c] of ac) { const a = actMap.get(id); if (a && c > 0) a.actCost = +c.toFixed(6); } }
  // F69: interruptible activities and their work interruption stages (the duration already holds the lags between stages)
  for (const r of rows) {
    const a = actMap.get(str(r.Code)); if (!a) continue;
    const split = str(r.Split) === 'Yes', cont = str(r.f_ContinuousWork) === 'Yes', chunk = num(str(r.f_InterruptNotLong) === 'Yes' ? r.f_InterruptNotLongDur : r.f_InterruptNotLong); // Yes + Dur (Spider); a bare number = an older SchedMate source
    if (split || cont || chunk > 0) a.intr = { split, continuous: cont, ...(chunk > 0 ? { minChunk: chunk, minChunkUnit: str(r.f_InterruptNotLongUnit, 'Hour') === 'Day' ? 'Day' : 'Hour' } : {}) };
  }
  const stagesBy = new Map();
  for (const r of sp.workInterruptions || []) { const k = str(r.OperCode); (stagesBy.get(k) || stagesBy.set(k, []).get(k)).push(r); }
  for (const [code, list] of stagesBy) {
    const a = actMap.get(code); if (!a) continue;
    // LagUnit Hour (the default, like the minute net: network.js stagesOf) | Day; the day grid counts the lag in working days of the activity calendar, as a link lag
    const stages = list.sort((x, y) => num(x.Stage) - num(y.Stage)).map(r => ({ pct: num(r.Volume), lag: str(r.LagUnit, 'Hour') === 'Day' ? num(r.Lag) : Math.round(num(r.Lag) / hpdOf(a.cal)) }));
    a.intr = { ...(a.intr || {}), stages, workDur: Math.max(0, a.dur - stages.slice(0, -1).reduce((t, x) => t + x.lag, 0)) };
  }

  // links
  let linkCount = 0;
  for (const l of sp.links || []) {
    const pc = str(l.PredCode), sc = str(l.SuccCode);
    const type = SPIDER_TO_TYPE[str(l.TypeSF)] || 'FS';
    if (str(l.f_UseInSched, 'Yes') === 'No') {
      // kept on the successor as a link that does not schedule (shown dotted, skipped by CPM and levelling), not dropped (SP-05-22, SP-06-14)
      const so = actMap.get(sc);
      if (so && actMap.get(pc) && str(l.f_ResourLink) !== 'Yes') (so.predsOff = so.predsOff || []).push({ id: pc, type, lag: 0, spider: { lagType: str(l.LagType, 'Time'), lagUnit: str(l.LagUnit, 'Hour'), lag: num(l.Lag) } });
      warnings.push(`link ${pc}->${sc}: f_UseInSched=No, kept but not scheduled`); continue;
    }
    const pa = actMap.get(pc), sa = actMap.get(sc);
    if (!pa || !sa) {
      const why = !byCode.has(pc) || !byCode.has(sc) ? 'unknown activity' : 'endpoint skipped (hammock/switch/trigger)';
      warnings.push(`link ${pc}->${sc}: ${why}, dropped`); continue;
    }
    const lagRaw = num(l.Lag);
    let lagHours = 0;
    const lagType = str(l.LagType, 'Time'), unit = str(l.LagUnit, 'Hour');
    const refCode = (type === 'FF' || type === 'SF') ? sc : pc;           // which activity the volume refers to
    const ref = byCode.get(refCode);
    const refHours = num(ref?.DurPlan), refVol = num(ref?.VolPlan);
    if (lagRaw !== 0) {
      if (lagType === 'Volume' || unit === '% of volume' || unit === 'Unit of volume') {
        if (unit === '% of volume') lagHours = refHours * lagRaw / 100;
        else if (refVol > 0 && refHours > 0) lagHours = lagRaw / (refVol / refHours);
        else { warnings.push(`link ${pc}->${sc}: volume lag but ${refCode} has no VolPlan/DurPlan, lag=0`); lagHours = 0; }
      } else if (unit === 'Day') lagHours = lagRaw * hpdOf(l.Calen || pa.cal);
      else lagHours = lagRaw; // Hour
    }
    const lagHpd = hpdOf(l.Calen || (lagType === 'Volume' ? byCode.get(refCode)?.Calen : pa.cal));
    // a double link (f_Double = Yes) adds a second relationship whose lag refers to the successor: the later of the two holds (F15)
    let lag2Hours = null;
    if (str(l.f_Double) === 'Yes') {
      const v2 = num(l.f_Lag2), u2 = str(l.f_LagUnit2, 'Hour'), sRef = byCode.get(sc);
      lag2Hours = str(l.f_LagType2, 'Time') === 'Volume' ? (u2 === '% of volume' ? num(sRef?.DurPlan) * v2 / 100 : num(sRef?.VolPlan) > 0 && num(sRef?.DurPlan) > 0 ? v2 / (num(sRef.VolPlan) / num(sRef.DurPlan)) : 0)
        : u2 === 'Day' ? v2 * hpdOf(l.f_Calen2 || l.Calen || pa.cal) : v2;
    }
    const lag = Math.round(Math.max(lagHours, lag2Hours ?? -Infinity) / lagHpd);
    const entry = { id: pc, type, lag, ...(l.f_LinkCondition ? { cond: str(l.f_LinkCondition) } : {}), spider: { lagType, lagUnit: unit, lag: lagRaw, lagHours, ...(lag2Hours != null ? { lag2Hours } : {}) } };
    // a branch not taken (or a link touching a cancelled activity) stays on the activity, not scheduled (F61)
    if (!linkLive(bs, { from: pc, to: sc, cond: l.f_LinkCondition })) { (sa.predsOff = sa.predsOff || []).push({ ...entry, cx: true }); continue; }
    sa.preds.push(entry);
    linkCount++;
  }

  // StartDir / FinDir: Spider's imposed dates are a "not earlier than" floor on the early start and a "not later than" ceiling
  // on the late finish (soft: a ceiling the logic cannot meet shows as negative float). The engine carries both as date
  // constraints on the day grid: StartDir -> SNET on its calendar day; FinDir -> FNLT on the exclusive finish day (the grid works
  // 08:00 + hours per day, so a FinDir at or after the end of that shift counts the day as available, an earlier time-of-day does not).
  // The minute CPM (analysis/parity, networkFromSpider) reads the exact instants from the file instead.
  let dirCount = 0;
  if (opts.startDir !== 'ignore') for (const a of rows) {
    const act = actMap.get(str(a.Code)); if (!act) continue;
    const sdir = a.StartDir ? parseSpiderDate(a.StartDir) : null, fdir = a.FinDir ? parseSpiderDate(a.FinDir) : null;
    const list = [];
    if (sdir) { const day = dayIndex(sdir, day0Midnight); if (day >= 0) list.push({ type: 'SNET', day }); } // a StartDir on the project start changes nothing but Spider still shows it (Select fields StartDir)
    if (fdir) {
      const tod = fdir.getUTCHours() + fdir.getUTCMinutes() / 60 + fdir.getUTCSeconds() / 3600;
      list.push({ type: 'FNLT', day: dayIndex(fdir, day0Midnight) + (tod >= 8 + hpdOf(act.cal) ? 1 : 0) });
    }
    if (!list.length) continue;
    dirCount++;
    act.cstr = list[0]; if (list[1]) act.cstr2 = list[1];
  }
  if (dirCount) warnings.push(`${dirCount} activities with StartDir / FinDir: imported as SNET / FNLT date constraints`);
  { const se = spiderStaleExport(sp); if (se) warnings.push(`stale export: ${se.n} of ${se.of} not-started activities carry an exported start before the data date (${new Date(se.dataDate).toISOString().slice(0, 10)}), the earliest ${new Date(se.exportedStart).toISOString().slice(0, 10)}; the file was exported at a different data date, so its own dates cannot be reproduced`); }
  { const vl = spiderVariableLoad(sp), n = vl.items.filter(i => !i.covered).length; if (n) warnings.push(`${n} assignment${n === 1 ? '' : 's'} with a variable load (Variable = Yes): not modelled, the levelling books Number x Load for the whole duration (the opt-in useLoadMin option books Number x LoadMin, RCS-014)`); }

  // resources
  const rateOf = {};
  for (const rc of sp.resourcesCosts || []) rateOf[str(rc.ResCode)] = (rateOf[str(rc.ResCode)] || 0) + num(rc.Hour);
  const palette = ['#3E7CB1', '#2F6B4F', '#C88A2D', '#7D5BA6', '#B5473A', '#3A8F8A', '#8A6D3B', '#5B6FA6'];
  const resources = (sp.resources || []).map((r, i) => {
    let cap = num(r.Number) || num(r.NumPlan);
    if (!cap) { warnings.push(`resource ${r.Code}: Number=0, capacity set to 1`); cap = 1; }
    return { id: str(r.Code), name: str(r.Name, str(r.Code)), cap: Math.max(1, Math.round(cap)), rate: rateOf[str(r.Code)] ? +(rateOf[str(r.Code)] * hpdOf(r.Calen)).toFixed(2) : 0, color: palette[i % palette.length], spider: { calen: str(r.Calen), ratePerHour: rateOf[str(r.Code)] || 0 } };
  });
  const resIds = new Set(resources.map(r => r.id));
  for (const as of sp.assigns || []) {
    const a = actMap.get(str(as.OperCode)); if (!a || a.cancelled) continue;
    const rid = str(as.ResCode); if (!resIds.has(rid)) { warnings.push(`assign ${as.OperCode}/${rid}: unknown resource`); continue; }
    const n = num(as.Number) || num(as.NumPlan);
    if (n > 0) a.req[rid] = (a.req[rid] || 0) + n;
  }
  for (const a of acts) for (const k of Object.keys(a.req)) a.req[k] = Math.max(1, Math.round(a.req[k]));

  // horizon: generous — twice Spider's span, at least sum of durations
  const fins = rows.map(a => parseSpiderDate(a.Fin)).filter(Boolean);
  const spanDays = fins.length ? dayIndex(new Date(Math.max(...fins.map(d => d.getTime()))), day0Midnight) + 1 : 0;
  const sumDur = acts.reduce((s, a) => s + a.dur + a.preds.reduce((q, p) => q + Math.max(0, p.lag), 0), 0);
  const wantH = opts.horizon || Math.max(60, spanDays * 2, Math.ceil(sumDur * 1.6) + 10);
  const horizon = Math.min(wantH, HORIZON_MAX_DAYS); // a duration, lag or date in the far future (junk or a typo) must not allocate a calendar of millions of days
  if (horizon < wantH) warnings.push(`schedule horizon capped at ${HORIZON_MAX_DAYS} days (the file asks for ${Number.isFinite(wantH) ? wantH : 'an unbounded span'}): check durations, lags and dates`);
  const d0w = weekdayMonFirst(day0Midnight);
  const calendars = {};
  const excByCal = opts.exceptions === false ? {} : readExceptions(sp, day0Midnight, horizon, warnings);
  for (const [code, c] of Object.entries(cals)) {
    calendars[code] = makeCalendarWithExceptions(code, c.name, c.week, d0w, horizon, excByCal[code]);
    c.exceptionDays = excByCal[code] ? excByCal[code].size : 0;
  }
  for (const a of acts) if (!calendars[a.cal]) a.cal = defaultCal;
  const project = {
    key: 'custom', name: str(sp.project?.Name, str(sp.project?.Code, 'Spider project')), unit: 'd', horizon, defaultCal,
    calendars, resources, activities: acts, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: opts.currency || 'USD',
    startDate: day0Midnight.toISOString().slice(0, 10), ...(dataDate > 0 ? { dataDate } : {}),
  };
  const refs = Object.fromEntries(SPIDER_REF_COLS.map(k => [k, str(sp.project?.[k])]).filter(([, v]) => v !== ''));
  if (Object.keys(refs).length) project.spiderRefs = refs;
  const meta = {
    projectCode: str(sp.project?.Code), name: project.name, version: str(sp.project?.Version),
    curTime: sp.project?.CurTime ? new Date(num(sp.project.CurTime) * 1000).toISOString() : null,
    dataDate: curMs != null ? new Date(curMs).toISOString() : null, dataDateCheck: ddChk, // the data date = the file's status date (CurTime); dataDateCheck.issue 'missing' | 'early' offers latestActual (setSpiderDataDate)
    day0: day0Midnight.toISOString().slice(0, 10), day0Weekday: d0w,
    calendars: Object.values(cals).map(c => ({ code: c.code, name: c.name, hoursPerDay: c.hoursPerDay, week: c.week, assumed: !!c.assumed, exceptionDays: c.exceptionDays || 0 })),
    spiderCal: readSpiderCalendarModel(sp, warnings), // weeks / days / exceptions with repeat / resource calendars / assigns, for the minute CPM
    wbs: wbs.tree, wbsStruct: wbs.structCode, spiderDates, skipped, warnings,
    counts: { rows: rows.length, activities: acts.length, links: linkCount, linksInFile: (sp.links || []).length, resources: resources.length, assigns: (sp.assigns || []).length },
  };
  // the Spider source travels with the project (and with every version saved from it): spiderAnalysis(project) reads it
  const retained = reduceSpiderSource(sp);
  if (retained) { project.spiderSource = retained; project.spiderFp = spiderFingerprint(project); project.spiderFpR = spiderResourceFingerprint(project); meta.spiderSource = retained; }
  if (retained) { const carry = buildSpiderCarry(sp, KEEP_COLS, KEEP_WHOLE); if (carry) { project.ext = { ...(project.ext || {}), F13j: carry }; meta.spiderCarry = { dropped: carry.dropped, chars: carry.chars, ...carry.counts }; } } // what the reduced source drops, for a lossless re-export (io/spiderCarry.js)
  else warnings.push('the Spider source is too large to keep with the project: the Spider float set (super / flex reserves, project duration) is not available for this file');
  { // everything else the file holds (costs, materials, user fields, teams, structures) into the models the windows read (io/spiderModel.js)
    const mx = spiderModelExt(sp, project);
    if (Object.keys(mx.ext).length) project.ext = { ...(project.ext || {}), ...mx.ext };
    for (const a of project.activities) { const st = mx.structFor(a); if (Object.keys(st).length) a.struct = { ...(a.struct || {}), ...st }; }
    warnings.push(...mx.report.warnings); meta.modelImport = { imported: mx.report.imported, parked: mx.report.parked };
  }
  meta.spiderSourceKept = retained ? retained.kept : 'none';
  return { project, meta };
}

// ----------------------------------------------------------------- export
function calInfo(project, calId) {
  const c = project.calendars[calId] || project.calendars[project.defaultCal];
  return c;
}
function wbsTables(project, structCode) {
  const cont = [], objs = [], seen = new Map();
  const codeFor = (path, level) => { const c = 'W' + String(seen.size + 1).padStart(3, '0'); seen.set(path, { code: c, level }); return c; };
  for (const a of project.activities) {
    const parts = (a.wbs || '').split(' / ').map(s => s.trim()).filter(Boolean);
    let path = '';
    for (let i = 0; i < parts.length; i++) {
      path = path ? path + ' / ' + parts[i] : parts[i];
      if (!seen.has(path)) { const code = codeFor(path, i + 1); cont.push({ StructCode: structCode, Code: code, Name: parts[i], Level: String(i + 1), _path: path }); }
    }
    if (parts.length) objs.push({ StructCode: structCode, ObjCode: a.id, ParentCode: seen.get(path).code });
  }
  // depth-first order (parent before children) so Level-based parent inference works on re-import
  cont.sort((x, y) => (x._path < y._path ? -1 : x._path > y._path ? 1 : 0));
  for (const c of cont) delete c._path;
  return { cont, objs };
}

// project (+ optional schedule result with S/F day indices) -> Spider-importable JSON text
export function projectToSpiderJSON(project, res = null, opts = {}) {
  const hpd = opts.hoursPerDay || 8, startHour = opts.startHour || 8;
  const day0 = opts.day0 ? new Date(opts.day0) : new Date(Date.UTC(2024, 6, 15));
  const day0M = midnightUTC(day0);
  const sched = res && res.ok ? res : solveCPM(project);
  const S = sched.S || sched.ES, F = sched.F || sched.EF;
  const dateAt = (day, hour) => formatSpiderDate(new Date(day0M + day * MS_DAY + hour * 3600000));
  const startOf = a => dateAt(S[a.id] ?? 0, startHour);
  const finOf = a => a.dur > 0 ? dateAt((F[a.id] ?? 1) - 1, startHour + hpd) : startOf(a);
  const structCode = opts.structCode || 'struct_main';
  const calendars = [], weeks = [], days = [];
  for (const c of Object.values(project.calendars)) {
    const wd = c.week.filter(Boolean).length;
    const row = { Code: c.id, Name: c.name, MeanWorkDay: String(hpd), WorkDays: String(wd), WorkHours: String(wd * hpd), Main: c.id === project.defaultCal ? 'Main' : 'No', WeekCode: c.id, WeekName: c.name };
    DAY_KEYS.forEach((k, i) => { if (c.week[i]) row[k] = String(hpd); });
    calendars.push(row);
    const wk = { Code: c.id, Name: c.name, MeanWorkDay: String(hpd), WorkDays: String(wd), WorkHours: String(wd * hpd) };
    DAY_KEYS.forEach((k, i) => { if (c.week[i]) wk[k] = String(hpd); });
    weeks.push(wk);
    c.week.forEach((w, i) => { if (w) days.push({ WeekCode: c.id, DayNumber: String(i === 6 ? 1 : i + 2), Start: `${startHour}:00`, Fin: `${startHour + hpd}:00` }); });
  }
  const activities = project.activities.map(a => {
    const dph = a.dph || (a.kind === 'LOE' ? 'Hammock' : a.dur > 0 ? 'Duration' : 'Milestone');
    const row = { Code: a.id, Name: a.name, Calen: a.cal || project.defaultCal, DPH: dph, Alap: 'ASAP', Split: 'No', Start: startOf(a), Fin: finOf(a) };
    if (a.dur > 0) { row.DurPlan = String(a.durH > 0 ? a.durH : a.dur * hpd); row.DurPlanD = String(a.dur); row.VolPlan = String(a.dur * hpd); }
    else row.VolPlan = '100';
    if (a.vol && a.vol.plan > 0) { row.VolPlan = String(a.vol.plan); if (a.vol.unit) row.Unit = a.vol.unit; if (a.vol.done > 0) row.VolDone = String(a.vol.done); }
    row.AsapStart = row.Start; row.AsapFin = row.Fin; row.AlapStart = dateAt(sched.LS?.[a.id] ?? S[a.id] ?? 0, startHour); row.AlapFin = a.dur > 0 ? dateAt((sched.LF?.[a.id] ?? F[a.id] ?? 1) - 1, startHour + hpd) : row.AlapStart;
    if (sched.TF) { row.Reserv = String(sched.TF[a.id] * hpd); row.ReservD = String(sched.TF[a.id]); }
    return row;
  });
  const links = [];
  for (const a of project.activities) for (const p of a.preds) {
    const row = { PredCode: p.id, SuccCode: a.id, TypeSF: TYPE_TO_SPIDER[p.type || 'FS'], LagType: 'Time', LagUnit: 'Hour', Calen: a.cal || project.defaultCal, Main: 'Yes', f_UseInSched: 'Yes', Severity: 'Not earlier than' };
    if (p.lag) row.Lag = String(p.lag * hpd);
    links.push(row);
  }
  const resources = project.resources.map(r => ({ Code: r.id, Name: r.name, Calen: project.defaultCal, Number: String(r.cap), NumPlan: String(r.cap), f_UseInSched: 'Yes' }));
  const resourcesCosts = project.resources.filter(r => r.rate).map(r => ({ ResCode: r.id, CostCode: 'cost', Hour: String(+(r.rate / hpd).toFixed(4)) }));
  const assigns = [];
  for (const a of project.activities) for (const [rid, n] of Object.entries(a.req || {})) if (n > 0)
    assigns.push({ OperCode: a.id, ResCode: rid, Number: String(n), NumPlan: String(n), Load: '100', LoadPlan: '100', Start: startOf(a), Fin: finOf(a), DurPlan: String(a.dur * hpd), DurPlanD: String(a.dur), ...(a.prod && a.prod[rid] > 0 ? { Prod: String(a.prod[rid]) } : {}) });
  const wbs = wbsTables(project, structCode);
  const out = {
    project: { Code: opts.code || (project.key === 'custom' ? project.name : project.key).replace(/[^\w.-]+/g, '_').slice(0, 32), Version: '1', Name: project.name, Notes: opts.notes || 'Exported by AIRL Scheduling Engine', CurTime: Math.floor(day0M / 1000) + startHour * 3600, ...Object.fromEntries(SPIDER_REF_COLS.filter(k => typeof project.spiderRefs?.[k] === 'string' && project.spiderRefs[k] !== '').map(k => [k, project.spiderRefs[k]])) },
    activities, links, calendars, weeks, days, resources, resourcesCosts, assigns,
    costs: resourcesCosts.length ? [{ Code: 'cost', Name: 'Cost', Cost: '1' }] : [],
    wbs: [{ Code: structCode, Name: 'WBS 1', RespStruct: 'Yes' }], wbsCont: wbs.cont, wbsObjects: wbs.objs,
  };
  return (opts.bom === false ? '' : '\uFEFF') + JSON.stringify(out, null, opts.indent ?? 1);
}

// SPSC tab-text: one OPER block and one LINK block (headers are Spider field names)
export function projectToSpiderTabText(project, opts = {}) {
  const hpd = opts.hoursPerDay || 8;
  const w = wasmSpiderProjectToTabText(project, hpd);
  if (w !== null) return w;
  const esc = s => String(s ?? '').replace(/[\t\r\n]+/g, ' ');
  const L = ['OPER', ['Code', 'Name', 'DurPlan', 'DurPlanD', 'Calen', 'DPH'].join('\t')];
  for (const a of project.activities) L.push([esc(a.id), esc(a.name), a.dur * hpd, a.dur, a.cal || project.defaultCal, a.dur > 0 ? 'Duration' : 'Milestone'].join('\t'));
  L.push('', 'LINK', ['PredCode', 'SuccCode', 'TypeSF', 'LagType', 'Lag', 'LagUnit'].join('\t'));
  for (const a of project.activities) for (const p of a.preds) L.push([esc(p.id), esc(a.id), TYPE_TO_SPIDER[p.type || 'FS'], 'Time', (p.lag || 0) * hpd, 'Hour'].join('\t'));
  return L.join('\r\n') + '\r\n';
}

// ----------------------------------------------------------------- round trip
function snapshot(project) {
  const acts = {}, links = {};
  for (const a of project.activities) {
    acts[a.id] = { dur: a.dur, wbs: a.wbs || '' };
    for (const p of a.preds) links[`${p.id}>${a.id}:${p.type || 'FS'}`] = p.lag || 0;
  }
  return { acts, links };
}
export function diffProjects(p1, p2) {
  const w = wasmSpiderDiffProjects(p1, p2);
  if (w && Array.isArray(w.activities)) return w;
  const a = snapshot(p1), b = snapshot(p2);
  const activities = [], links = [], durations = [], lags = [], wbs = [];
  for (const id of Object.keys(a.acts)) {
    if (!b.acts[id]) { activities.push({ id, missingIn: 'second' }); continue; }
    if (a.acts[id].dur !== b.acts[id].dur) durations.push({ id, first: a.acts[id].dur, second: b.acts[id].dur });
    if (a.acts[id].wbs !== b.acts[id].wbs) wbs.push({ id, first: a.acts[id].wbs, second: b.acts[id].wbs });
  }
  for (const id of Object.keys(b.acts)) if (!a.acts[id]) activities.push({ id, missingIn: 'first' });
  for (const k of Object.keys(a.links)) {
    if (!(k in b.links)) { links.push({ link: k, missingIn: 'second' }); continue; }
    if (a.links[k] !== b.links[k]) lags.push({ link: k, first: a.links[k], second: b.links[k] });
  }
  for (const k of Object.keys(b.links)) if (!(k in a.links)) links.push({ link: k, missingIn: 'first' });
  const mismatches = activities.length + links.length + durations.length + lags.length + wbs.length;
  return { ok: mismatches === 0, mismatches, activities, links, durations, lags, wbs };
}

export function roundTrip(text, opts = {}) {
  const first = spiderToProject(text, opts);
  const hpd = first.meta.calendars[0]?.hoursPerDay || 8;
  const json = projectToSpiderJSON(first.project, solveCPM(first.project), { hoursPerDay: hpd, day0: first.meta.day0, code: first.meta.projectCode });
  const second = spiderToProject(json, { horizon: first.project.horizon });
  const diff = diffProjects(first.project, second.project);
  return { ...diff, first, second, json };
}
