// Build the analysis-CPM network (timeCpm.js) from a P6 XER or from the engine project.
//
//   networkFromXer(parsedOrText, { unit })        -> net   (P6 dates kept on each task as task.p6)
//   networkFromProject(project, startDate, { unit }) -> net (day-grid project: shift 08:00 + hours per day)
//   readSchedOptions(parsed)                      -> [{ key, label, value, field, raw }]  every option from the file
import { parseXER, parseP6Date } from '../../io/xer.js';
import { WorkCalendar } from './timeCpm.js';

const DAY = 86400000;
const EPOCH = Date.UTC(1899, 11, 30);
const ms = (v) => { const d = parseP6Date(v); return d ? d.getTime() : null; };
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const hm = (s) => { const [h, m] = s.split(':'); return +h * 60 + +m; };
const SHIFT = /\((?:s\|(\d{1,2}:\d{2})\|f\|(\d{1,2}:\d{2})|f\|(\d{1,2}:\d{2})\|s\|(\d{1,2}:\d{2}))\)/g;
const shiftsIn = (s) => { const out = []; let m; SHIFT.lastIndex = 0; while ((m = SHIFT.exec(s))) out.push(m[1] ? [hm(m[1]), hm(m[2])] : [hm(m[4]), hm(m[3])]); return out; };

// clndr_data -> { week: { 1..7 (P6: 1 = Sunday): [[startMin, endMin]] }, exc: { dayMs: [[s, e]] } }
export function parseShifts(data) {
  const s = String(data || '');
  const dow = s.indexOf('DaysOfWeek'), exs = s.indexOf('Exceptions');
  const week = {}, exc = {};
  const dowPart = dow >= 0 ? s.slice(dow, exs > dow ? exs : undefined) : '';
  const idx = [...dowPart.matchAll(/\(0\|\|(\d)\(\)\(/g)].map(m => [m.index, +m[1]]);
  idx.forEach(([pos, day], i) => { week[day] = shiftsIn(dowPart.slice(pos, i + 1 < idx.length ? idx[i + 1][0] : undefined)); });
  if (exs >= 0) {
    const part = s.slice(exs);
    const hits = [...part.matchAll(/\(d\|(\d+)\)/g)].map(m => [m.index, +m[1]]);
    hits.forEach(([pos, serial], i) => { exc[EPOCH + serial * DAY] = shiftsIn(part.slice(pos, i + 1 < hits.length ? hits[i + 1][0] : undefined)); });
  }
  if (!dowPart) for (let d = 2; d <= 6; d++) week[d] = [[480, 720], [780, 1020]]; // no pattern: 5 × 8
  for (let d = 1; d <= 7; d++) if (!week[d]) week[d] = [];
  return { week, exc };
}
const p6dow = (dayMs) => new Date(dayMs).getUTCDay() + 1;

// Every scheduling option the analysis CPM reads, with the file field it came from (F01 task 1).
export function readSchedOptions(px) {
  const T = (n) => (px.tables[n] && px.tables[n].rows) || [];
  const proj = pickProject(px);
  const so = T('SCHEDOPTIONS').find(r => r.proj_id === proj.proj_id) || {};
  const yes = (v) => v === 'Y';
  const LAG = { rcal_Predecessor: 'Predecessor calendar', rcal_Successor: 'Successor calendar', rcal_24hr: '24-hour calendar', rcal_Project: 'Project default calendar' };
  const FT = { FT_FF: 'Finish float (LF − EF)', FT_SF: 'Start float (LS − ES)', FT_Smallest: 'Smallest of start and finish float' };
  const OUT = { SD_None: 'Ignored', SD_Start: 'External early start used', SD_Finish: 'External late finish used', SD_Both: 'External early start and late finish used' };
  const progress = yes(so.sched_progress_override) ? 'Progress override' : so.sched_retained_logic === 'N' ? 'Actual dates' : 'Retained logic';
  const critH = num(proj.critical_drtn_hr_cnt);
  return {
    proj, so,
    opts: {
      progress, retained: progress === 'Retained logic', override: progress === 'Progress override',
      lagCal: so.sched_calendar_on_relationship_lag || 'rcal_Predecessor',
      floatType: so.sched_float_type || 'FT_FF',
      criticalType: proj.critical_path_type || 'CT_TotFloat', criticalHours: critH,
      openCritical: yes(so.sched_open_critical_flag),
      outer: so.sched_outer_depend_type || 'SD_None',
      useProjectEnd: yes(so.sched_use_project_end_date_for_float),
      multiPath: yes(so.enable_multiple_longest_path_calc),
      lagEarlyStart: yes(so.sched_lag_early_start_flag),
      useExpectEnd: yes(so.sched_use_expect_end_flag),
    },
    rows: [
      { key: 'progress', label: 'Progress logic', value: progress, field: 'retained_logic ' + (so.sched_retained_logic || '—') + (yes(so.sched_progress_override) ? ' · override Y' : '') },
      { key: 'lagCal', label: 'Lag calendar', value: LAG[so.sched_calendar_on_relationship_lag] || so.sched_calendar_on_relationship_lag || 'Predecessor calendar', field: so.sched_calendar_on_relationship_lag || 'rcal_Predecessor' },
      { key: 'float', label: 'Total float', value: FT[so.sched_float_type] || so.sched_float_type || FT.FT_FF, field: so.sched_float_type || 'FT_FF' },
      { key: 'critical', label: 'Critical when', value: proj.critical_path_type === 'CT_DrivPath' ? 'Longest path' : 'Total float ≤ ' + critH + 'h', field: (proj.critical_path_type || 'CT_TotFloat') + ' · ' + critH + 'h' },
      { key: 'open', label: 'Open ends', value: yes(so.sched_open_critical_flag) ? 'Critical' : 'Not critical', field: 'open_critical ' + (so.sched_open_critical_flag || 'N') },
      { key: 'outer', label: 'External links', value: OUT[so.sched_outer_depend_type] || 'Ignored', field: 'outer_depend ' + (so.sched_outer_depend_type || 'SD_None').replace('SD_', '') },
      { key: 'multi', label: 'Float paths', value: yes(so.enable_multiple_longest_path_calc) ? 'Multiple paths on' : 'Multiple paths off', field: 'multi_path ' + (so.enable_multiple_longest_path_calc || 'N') },
      { key: 'projEnd', label: 'Float to', value: yes(so.sched_use_project_end_date_for_float) && proj.plan_end_date ? 'Must-finish-by ' + proj.plan_end_date : 'Project early finish', field: 'proj_end_float ' + (so.sched_use_project_end_date_for_float || 'N') },
    ],
  };
}

export function pickProject(px) {
  const rows = (px.tables.PROJECT && px.tables.PROJECT.rows) || [];
  const tasks = (px.tables.TASK && px.tables.TASK.rows) || [];
  const cnt = {}; for (const t of tasks) cnt[t.proj_id] = (cnt[t.proj_id] || 0) + 1;
  const exp = rows.filter(p => p.export_flag === 'Y' && cnt[p.proj_id]);
  const pool = exp.length ? exp : rows.filter(p => cnt[p.proj_id]);
  const p = (pool.length ? pool : rows).slice().sort((a, b) => (cnt[b.proj_id] || 0) - (cnt[a.proj_id] || 0))[0];
  if (!p) throw new Error('XER has no PROJECT row');
  return p;
}

const TYPE = { TT_Mile: 'start', TT_FinMile: 'finish', TT_LOE: 'loe', TT_WBS: 'wbs' };
const STATUS = { TK_NotStart: 'NotStart', TK_Active: 'Active', TK_Complete: 'Complete' };

export function networkFromXer(input, { unit = 60000 } = {}) {
  const px = typeof input === 'string' ? parseXER(input) : input;
  const T = (n) => (px.tables[n] && px.tables[n].rows) || [];
  const { proj, opts, rows } = readSchedOptions(px);
  const pid = proj.proj_id;
  const dataDate = ms(proj.last_recalc_date) ?? ms(proj.plan_start_date);
  const raw = T('TASK').filter(t => t.proj_id === pid);
  const U = 3600000 / unit; // units per hour
  // calendar range: a year before anything in the file to fifteen years after the data date
  const firstMs = Math.min(dataDate, ...raw.map(t => ms(t.act_start_date) ?? Infinity), ms(proj.plan_start_date) ?? Infinity);
  const from = firstMs - 400 * DAY, to = dataDate + 15 * 366 * DAY;
  const calRows = {}; for (const c of T('CALENDAR')) calRows[c.clndr_id] = c;
  const cals = {}, calMeta = {};
  const getCal = (id) => {
    if (cals[id]) return id;
    const row = calRows[id];
    const { week, exc } = parseShifts(row && row.clndr_data);
    cals[id] = new WorkCalendar((d) => exc[d] || week[p6dow(d)], from, to, unit);
    calMeta[id] = { id, missing: !row, name: row ? row.clndr_name : 'Missing calendar ' + id, hoursPerDay: row && num(row.day_hr_cnt) > 0 ? num(row.day_hr_cnt) : cals[id].unitsPerDay() / U, week, exceptions: Object.keys(exc).length };
    return id;
  };
  const cal24 = '__24h';
  cals[cal24] = new WorkCalendar(() => [[0, 1440]], from, to, unit);
  const projCal = proj.clndr_id && calRows[proj.clndr_id] ? getCal(proj.clndr_id) : null;
  // WBS subtree membership for WBS-summary activities
  const wbsParent = {}; for (const w of T('PROJWBS')) wbsParent[w.wbs_id] = w.parent_wbs_id;
  const index = {}, tasks = [];
  raw.forEach((t) => {
    const type = TYPE[t.task_type] || 'task';
    const remain = t.remain_drtn_hr_cnt !== '' && t.remain_drtn_hr_cnt != null ? t.remain_drtn_hr_cnt : t.target_drtn_hr_cnt;
    const cstr = [];
    for (const [k, dk] of [['cstr_type', 'cstr_date'], ['cstr_type2', 'cstr_date2']]) if (t[k]) cstr.push({ type: t[k], t: ms(t[dk]) });
    index[t.task_id] = tasks.length;
    tasks.push({
      id: t.task_id, code: t.task_code || 'T' + t.task_id, name: t.task_name || '', type, status: STATUS[t.status_code] || 'NotStart',
      cal: getCal(t.clndr_id), dur: type === 'start' || type === 'finish' ? 0 : Math.round(num(remain) * U),
      actStart: ms(t.act_start_date), actEnd: ms(t.act_end_date),
      cstr: cstr.filter(k => k.t != null || k.type === 'CS_ALAP'), extES: ms(t.external_early_start_date), extLF: ms(t.external_late_end_date), wbsId: t.wbs_id,
      p6: { ES: ms(t.early_start_date), EF: ms(t.early_end_date), LS: ms(t.late_start_date), LF: ms(t.late_end_date), TFh: t.total_float_hr_cnt === '' || t.total_float_hr_cnt == null ? null : num(t.total_float_hr_cnt), RS: ms(t.restart_date), RF: ms(t.reend_date) },
    });
  });
  for (const t of tasks) if (t.type === 'wbs') {
    const under = (w) => { for (let k = 0; w && k < 64; k++, w = wbsParent[w]) if (w === t.wbsId) return true; return false; };
    t.members = tasks.map((x, j) => (x.type !== 'wbs' && x.type !== 'loe' && under(x.wbsId) ? j : -1)).filter(j => j >= 0);
  }
  const links = []; let external = 0;
  for (const r of T('TASKPRED')) {
    const a = index[r.pred_task_id], b = index[r.task_id];
    if (a == null && b == null) continue;
    if (a == null || b == null) {
      // the other end is in another project of the file: P6 stores the date it imposes on this end (lag included)
      external++;
      const type = (r.pred_type || 'PR_FS').replace('PR_', '');
      if (b != null && (type === 'FS' || type === 'SS') && ms(r.aref) != null) tasks[b].extES = Math.max(tasks[b].extES ?? -Infinity, ms(r.aref));
      if (a != null && (type === 'FS' || type === 'FF') && ms(r.arls) != null) tasks[a].extLF = Math.min(tasks[a].extLF ?? Infinity, ms(r.arls));
      continue;
    }
    links.push({ from: a, to: b, type: (r.pred_type || 'PR_FS').replace('PR_', ''), lag: Math.round(num(r.lag_hr_cnt) * U) });
  }
  const hasSucc = new Uint8Array(tasks.length), hasPred = new Uint8Array(tasks.length);
  for (const l of links) { hasSucc[l.from] = 1; hasPred[l.to] = 1; }
  const openEnds = tasks.filter((t, i) => t.type !== 'loe' && t.type !== 'wbs' && t.status !== 'Complete' && (!hasSucc[i] || !hasPred[i])).length;
  return {
    source: 'XER', unit, dataDate, cals, calMeta, tasks, links,
    options: { ...opts, projCal, cal24, projectEnd: ms(proj.plan_end_date), criticalUnits: Math.round(opts.criticalHours * U) },
    optionRows: rows,
    info: { project: proj.proj_short_name || '', projId: pid, version: px.header.version, dataDate, scdEnd: ms(proj.scd_end_date), external, openEnds, lastSchedule: ms(proj.last_schedule_date) },
  };
}

// Engine project (day grid) -> net. Each working day of an engine calendar is one shift from
// 08:00 lasting the calendar's hours per day (24 h calendars run round the clock).
export function networkFromProject(project, startDate, { unit = 60000 } = {}) {
  const day0 = Date.UTC(+startDate.slice(0, 4), +startDate.slice(5, 7) - 1, +startDate.slice(8, 10));
  const U = 3600000 / unit;
  const from = day0 - 30 * DAY, to = day0 + ((project.horizon || 400) * 3 + 400) * DAY;
  const cals = {}, calMeta = {};
  for (const [id, c] of Object.entries(project.calendars || {})) {
    const hpd = c.hoursPerDay || 8;
    const shift = hpd >= 24 ? [[0, 1440]] : [[480, 480 + Math.round(hpd * 60)]];
    cals[id] = new WorkCalendar((d) => {
      const t = Math.round((d - day0) / DAY);
      const w = t >= 0 && c.isWork && t < c.isWork.length ? c.isWork[t] : (c.week ? c.week[(((c.day0 + t) % 7) + 7) % 7] : 1);
      return w ? shift : [];
    }, from, to, unit);
    calMeta[id] = { id, name: c.name || id, hoursPerDay: hpd, week: c.week, exceptions: (c.exceptions || []).length };
  }
  const defCal = project.defaultCal && cals[project.defaultCal] ? project.defaultCal : Object.keys(cals)[0];
  const index = {}; project.activities.forEach((a, i) => { index[a.id] = i; });
  const dayMs = (i) => (i == null ? null : day0 + i * DAY);
  const tasks = project.activities.map((a) => {
    const cal = a.cal && cals[a.cal] ? a.cal : defCal;
    const hpd = calMeta[cal].hoursPerDay;
    const dur = a.status === 'Active' && a.remain != null ? a.remain : a.dur;
    return {
      id: a.id, code: a.id, name: a.name || a.id, type: a.kind === 'LOE' ? 'loe' : a.dur === 0 ? 'finish' : 'task', status: a.status || 'NotStart', cal,
      dur: Math.round(dur * hpd * U), actStart: a.status ? dayMs(a.actStart) + 8 * 3600000 : null, actEnd: a.status === 'Complete' ? cals[cal].finishAt(cals[cal].idx(dayMs(a.actFinish))) : null,
      cstr: [], extES: null, extLF: null,
    };
  });
  const links = [];
  project.activities.forEach((a, i) => (a.preds || []).forEach(p => {
    const j = index[p.id]; if (j == null) return;
    links.push({ from: j, to: i, type: p.type || 'FS', lag: Math.round((p.lag || 0) * calMeta[tasks[j].cal].hoursPerDay * U) });
  }));
  return {
    source: 'project', unit, dataDate: day0 + (project.dataDate || 0) * DAY + 8 * 3600000, cals, calMeta, tasks, links,
    options: { lagCal: 'rcal_Predecessor', floatType: 'FT_FF', criticalType: 'CT_TotFloat', criticalUnits: 0, retained: true, progress: 'Retained logic' },
    optionRows: null, info: { project: project.name || '', external: 0, openEnds: 0 },
  };
}
