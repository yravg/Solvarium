// Microsoft Project XML (MSPDI) import (F04).
//
//   mspxmlToTables(text)       -> { px: { header, tables }, unmapped: [..] }   XER-shaped tables
//   mspxmlToProject(text, o)   -> { project, meta, px }                        same model as XER
//
// Tasks, links, calendars, resources and the baseline map onto the XER tables and go through
// xerToProject. MSP task types map to P6 activity types: a zero-duration milestone becomes a
// start milestone when it has no predecessors, else a finish milestone; summary tasks become
// WBS nodes; everything else is a task-dependent activity.
import { xerToProject } from './xer.js';
import { parseXML, kid, kidsOf, txt, findAll, xerDate, clndrData, tables, hoursOfWeek } from './p6xml.js';
import { calendarParts } from './p6xmlWrite.js';
import { projectSelection } from './schedOptions.js';

export function isMSPXML(head) { return /<Project\b[^>]*schemas\.microsoft\.com\/project/.test(head); }

// PT16H30M0S -> 16.5 hours
const hoursOf = (v) => { const m = String(v || '').match(/^-?P(?:(\d+(?:\.\d+)?)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?/); if (!m) return 0; const h = (+(m[1] || 0)) * 24 + +(m[2] || 0) + (+(m[3] || 0)) / 60 + (+(m[4] || 0)) / 3600; return String(v).startsWith('-') ? -h : h; };
const LINK = { 0: 'PR_FF', 1: 'PR_FS', 2: 'PR_SF', 3: 'PR_SS' };
const CSTR = { 1: 'CS_ALAP', 2: 'CS_MANDSTART', 3: 'CS_MANDFIN', 4: 'CS_MSOA', 5: 'CS_MSOB', 6: 'CS_MEOA', 7: 'CS_MEOB' };
const hm = (v) => String(v || '').slice(0, 5);

export function mspxmlToTables(text) {
  const doc = parseXML(text);
  const P = findAll(doc, 'Project')[0];
  if (!P) throw new Error('MSP XML has no <Project>');
  const unmapped = new Set();
  const minPerDay = +txt(P, 'MinutesPerDay') || 480;
  const projCal = txt(P, 'CalendarUID') || '1';
  const shiftsOf = (wt) => kidsOf(kid(wt, 'WorkingTimes'), 'WorkingTime').map(w => [hm(txt(w, 'FromTime')), hm(txt(w, 'ToTime')) === '00:00' ? '24:00' : hm(txt(w, 'ToTime'))]).filter(([s, f]) => s && f);
  const days = (a, b) => { const out = []; for (let t = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10)), e = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)); t <= e && out.length < 3700; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
  const cals = {};
  for (const c of kidsOf(kid(P, 'Calendars'), 'Calendar')) cals[txt(c, 'UID')] = c;
  const CAL = [];
  for (const [uid, c] of Object.entries(cals)) {
    const base = cals[txt(c, 'BaseCalendarUID')];
    const week = {}, exc = [];
    for (const src of [base, c]) for (const wd of kidsOf(kid(src, 'WeekDays'), 'WeekDay')) {
      const dt = +txt(wd, 'DayType'), on = txt(wd, 'DayWorking') === '1';
      if (dt >= 1 && dt <= 7) week[dt] = on ? (shiftsOf(wd).length ? shiftsOf(wd) : [['08:00', '12:00'], ['13:00', '17:00']]) : [];
      else if (dt === 0) { const tp = kid(wd, 'TimePeriod'); if (tp) for (const d of days(txt(tp, 'FromDate'), txt(tp, 'ToDate'))) exc.push({ date: d, shifts: on ? shiftsOf(wd) : [] }); }
    }
    for (const e of kidsOf(kid(c, 'Exceptions'), 'Exception')) {
      const tp = kid(e, 'TimePeriod'); if (!tp) continue;
      if (txt(e, 'Type') && txt(e, 'Type') !== '1') unmapped.add('recurring calendar exception on "' + txt(c, 'Name') + '" (first day kept)');
      const ds = days(txt(tp, 'FromDate'), txt(tp, 'ToDate'));
      for (const d of txt(e, 'Type') && txt(e, 'Type') !== '1' ? ds.slice(0, 1) : ds) exc.push({ date: d, shifts: txt(e, 'DayWorking') === '1' ? shiftsOf(e) : [] });
    }
    for (let d = 1; d <= 7; d++) if (!week[d]) week[d] = d === 1 || d === 7 ? [] : [['08:00', '12:00'], ['13:00', '17:00']];
    CAL.push({ clndr_id: uid, clndr_name: txt(c, 'Name') || 'Calendar ' + uid, clndr_type: txt(c, 'IsBaseCalendar') === '1' ? 'CA_Base' : 'CA_Rsrc', default_flag: uid === projCal ? 'Y' : 'N', day_hr_cnt: Object.values(week).some(d => d.length) ? hoursOfWeek(week).hpd : minPerDay / 60, clndr_data: clndrData(week, exc) });
  }
  const pid = '1';
  const PROJECT = [{ proj_id: pid, proj_short_name: txt(P, 'Name') || txt(P, 'Title') || 'MSP', clndr_id: projCal, plan_start_date: xerDate(txt(P, 'StartDate')), plan_end_date: '', scd_end_date: xerDate(txt(P, 'FinishDate')), last_recalc_date: xerDate(txt(P, 'StatusDate') || txt(P, 'CurrentDate') || txt(P, 'StartDate')), export_flag: 'Y' }];
  const SCHED = [{ proj_id: pid, sched_retained_logic: 'Y', sched_progress_override: 'N', sched_calendar_on_relationship_lag: 'rcal_Successor', sched_float_type: 'FT_FF', sched_open_critical_flag: 'N' }];
  const WBS = [{ wbs_id: 'W0', proj_id: pid, proj_node_flag: 'Y', wbs_short_name: PROJECT[0].proj_short_name, wbs_name: PROJECT[0].proj_short_name, parent_wbs_id: '' }];
  const TASK = [], PRED = [], TR = [], RSRC = [];
  const tasks = kidsOf(kid(P, 'Tasks'), 'Task').filter(t => txt(t, 'IsNull') !== '1');
  const parentAt = []; // outline level -> wbs id
  let baseline = 0, otherBaselines = 0;
  const leaf = new Set();
  for (const t of tasks) {
    const lvl = +txt(t, 'OutlineLevel') || 1, uid = txt(t, 'UID');
    if (lvl === 0) continue; // project summary task
    const parent = parentAt[lvl - 1] || 'W0';
    if (txt(t, 'Summary') === '1') { WBS.push({ wbs_id: 'W' + uid, proj_id: pid, proj_node_flag: 'N', wbs_short_name: txt(t, 'WBS') || txt(t, 'OutlineNumber') || uid, wbs_name: txt(t, 'Name'), parent_wbs_id: parent }); parentAt[lvl] = 'W' + uid; parentAt.length = lvl + 1; continue; }
    leaf.add(uid);
    const dur = hoursOf(txt(t, 'Duration')), rem = txt(t, 'RemainingDuration') ? hoursOf(txt(t, 'RemainingDuration')) : dur;
    const pct = +txt(t, 'PercentComplete') || 0;
    const aS = xerDate(txt(t, 'ActualStart')), aF = xerDate(txt(t, 'ActualFinish'));
    const mile = txt(t, 'Milestone') === '1' && dur === 0;
    const preds = kidsOf(t, 'PredecessorLink');
    const ct = +txt(t, 'ConstraintType') || 0;
    if (ct > 7) unmapped.add('constraint type ' + ct);
    const bl = kidsOf(t, 'Baseline').find(b => txt(b, 'Number') === '0');
    if (bl) baseline++;
    if (kidsOf(t, 'Baseline').some(b => txt(b, 'Number') !== '0')) otherBaselines++;
    const cal = txt(t, 'CalendarUID');
    TASK.push({ task_id: uid, proj_id: pid, wbs_id: parent, clndr_id: cal && cal !== '-1' && cals[cal] ? cal : projCal, task_code: txt(t, 'WBS') || txt(t, 'ID') || uid, task_name: txt(t, 'Name'),
      task_type: mile ? (preds.length ? 'TT_FinMile' : 'TT_Mile') : 'TT_Task', status_code: aF || pct >= 100 ? 'TK_Complete' : aS || pct > 0 ? 'TK_Active' : 'TK_NotStart',
      target_drtn_hr_cnt: dur, remain_drtn_hr_cnt: aF ? 0 : rem, phys_complete_pct: pct, act_start_date: aS, act_end_date: aF,
      target_start_date: bl ? xerDate(txt(bl, 'Start')) : '', target_end_date: bl ? xerDate(txt(bl, 'Finish')) : '',
      early_start_date: xerDate(txt(t, 'EarlyStart') || txt(t, 'Start')), early_end_date: xerDate(txt(t, 'EarlyFinish') || txt(t, 'Finish')), late_start_date: xerDate(txt(t, 'LateStart')), late_end_date: xerDate(txt(t, 'LateFinish')),
      total_float_hr_cnt: txt(t, 'TotalSlack') ? +txt(t, 'TotalSlack') / 600 : '', cstr_type: CSTR[ct] || '', cstr_date: CSTR[ct] ? xerDate(txt(t, 'ConstraintDate')) : '' });
    for (const l of preds) {
      const fmt = +txt(l, 'LagFormat');
      // LinkLag is always in tenths of a minute whatever LagFormat shows; percent lags (19, 20) are not
      if (fmt === 19 || fmt === 20) unmapped.add('percent lag on a link into ' + txt(t, 'Name') + ' (read as 0)');
      PRED.push({ task_pred_id: PRED.length + 1, task_id: uid, pred_task_id: txt(l, 'PredecessorUID'), proj_id: pid, pred_proj_id: pid, pred_type: LINK[txt(l, 'Type')] || 'PR_FS', lag_hr_cnt: fmt === 19 || fmt === 20 ? 0 : (+txt(l, 'LinkLag') || 0) / 600 });
    }
  }
  const dropped = PRED.filter(r => !leaf.has(r.pred_task_id)).length;
  if (dropped) unmapped.add(dropped + ' link(s) to or from summary tasks');
  for (const r of kidsOf(kid(P, 'Resources'), 'Resource')) { if (!txt(r, 'Name')) continue; RSRC.push({ rsrc_id: txt(r, 'UID'), rsrc_short_name: txt(r, 'Initials') || txt(r, 'Name'), rsrc_name: txt(r, 'Name'), rsrc_type: txt(r, 'Type') === '0' ? 'RT_Mat' : txt(r, 'Type') === '2' ? 'RT_Equip' : 'RT_Labor', def_qty_per_hr: txt(r, 'MaxUnits') || '1' }); }
  for (const a of kidsOf(kid(P, 'Assignments'), 'Assignment')) if (leaf.has(txt(a, 'TaskUID')) && RSRC.some(r => r.rsrc_id === txt(a, 'ResourceUID'))) TR.push({ taskrsrc_id: txt(a, 'UID'), task_id: txt(a, 'TaskUID'), proj_id: pid, rsrc_id: txt(a, 'ResourceUID'), target_qty_per_hr: txt(a, 'Units') || '1' });
  if (otherBaselines) unmapped.add('baselines 1-10 on ' + otherBaselines + ' activities (only baseline 0 is read, as the baseline start / finish)');
  const px = { header: { raw: 'ERMHDR\tMSP XML\t\tProject\t\t\t\tMS Project XML\t', version: 'MSP XML ' + (txt(P, 'SaveVersion') || ''), date: '', kind: 'Project', user: '', db: '', dbName: '', product: 'MS Project XML', currency: txt(P, 'CurrencyCode') },
    tables: tables({ CALENDAR: CAL, PROJECT, SCHEDOPTIONS: SCHED, PROJWBS: WBS, RSRC, TASK, TASKPRED: PRED.filter(r => leaf.has(r.pred_task_id)), TASKRSRC: TR }) };
  return { px, unmapped: [...unmapped] };
}

export function mspxmlToProject(text, opts = {}) {
  const { px, unmapped } = mspxmlToTables(text);
  const { project, meta } = xerToProject(px, { targetIsBaseline: true, ...opts }); // MSP baseline 0 rides in the planned dates; it is the baseline
  meta.source = 'MSP XML'; meta.unmapped = unmapped;
  for (const u of unmapped) meta.warnings.push('not mapped: ' + u);
  project.note = project.note.replace('Imported from XER', 'Imported from MS Project XML');
  return { project, meta, px };
}
