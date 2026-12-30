// Classic Layout XML (APIBusinessObjects) export (F03): the inverse of p6xml.js's p6xmlToTables.
//
//   writeP6XML(px)   px = { header, tables } (XER-shaped, from parseXER or p6xmlToTables) -> XML text
//
// Carries calendars (weekly shifts and holiday exceptions), scheduling options, WBS, activities with
// status, actuals, remaining dates and constraints, relationships and resource assignments, so
// p6xmlToTables(writeP6XML(px)) gives the same schedule back.
import { P6_TYPE, P6_STATUS, P6_REL, P6_CSTR, P6_LAGCAL, P6_FLOAT, DOW } from './p6xml.ts';
import { durXml, pctXml } from './p6TaskFields.ts';

export type ShiftInterval = [start: string, finish: string];

export interface CalendarHolidayException {
  date: string;
  shifts: ShiftInterval[];
}

export interface ParsedCalendarParts {
  week: Record<number, ShiftInterval[]>;
  holidays: CalendarHolidayException[];
  hasDays: boolean;
}

export type XerTableRow = Record<string, string | undefined>;

export interface XerTable {
  rows?: XerTableRow[];
}

export interface P6XmlInput {
  header?: { version?: string; [key: string]: unknown } | null;
  tables: Record<string, XerTable | undefined>;
}

const inv = (m: Record<string, string | number>): Record<string, string> => Object.fromEntries(Object.entries(m).map(([k, v]) => [String(v), k]));
const X_TYPE = inv(P6_TYPE), X_STATUS = inv(P6_STATUS), X_REL = inv(P6_REL), X_CSTR = inv(P6_CSTR), X_LAGCAL = inv(P6_LAGCAL), X_FLOAT = inv(P6_FLOAT), DAY_NAME = inv(DOW);
const ESC_MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (v: unknown): string => String(v).replace(/[&<>"]/g, c => ESC_MAP[c]);
const tag = (name: string, v: unknown): string => (v == null || v === '' ? '' : '<' + name + '>' + esc(v) + '</' + name + '>');
const xmlDate = (v: unknown): string => { const m = String(v || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/); return m ? m[1] + 'T' + m[2] + ':00' : ''; };
const yes = (v: unknown): boolean => v === 'Y';

const SHIFT = /\((?:s\|(\d{1,2}):(\d{2})\|f\|(\d{1,2}):(\d{2})|f\|(\d{1,2}):(\d{2})\|s\|(\d{1,2}):(\d{2}))\)/g;
const hh = (h: string | number, m: string): string => String(h).padStart(2, '0') + ':' + m;
const shiftsOf = (seg: string): ShiftInterval[] => [...seg.matchAll(SHIFT)].map(m => (m[1] != null ? [hh(m[1], m[2]), hh(m[3], m[4])] : [hh(m[7], m[8]), hh(m[5], m[6])]));
// the shift end goes out one minute early (12:00 -> 11:59), as P6 writes it; 00:00 is midnight
const endOut = (f: string): string => { const [h, m] = f.split(':').map(Number); return m ? f : hh((h + 23) % 24, '59'); };
const workTimes = (shifts: ReadonlyArray<ShiftInterval>): string => shifts.map(([s, f]) => '<WorkTime><Start>' + s + ':00</Start><Finish>' + endOut(f) + ':00</Finish></WorkTime>').join('');

/** clndr_data -> { week: { 1..7 (P6: 1 = Sunday): [['HH:MM', 'HH:MM']] }, holidays: [{ date: 'YYYY-MM-DD', shifts }] } (a holiday with shifts is a working exception). */
export function calendarParts(r: XerTableRow): ParsedCalendarParts {
  const s = String(r.clndr_data || ''), dow = s.indexOf('DaysOfWeek'), exc = s.indexOf('Exceptions');
  const block = dow >= 0 ? s.slice(dow, exc > dow ? exc : undefined) : '';
  const at = [1, 2, 3, 4, 5, 6, 7].map(d => block.indexOf('(0||' + d + '()('));
  const week: Record<number, ShiftInterval[]> = {};
  [1, 2, 3, 4, 5, 6, 7].forEach((d, i) => {
    const next = at.filter(x => x > at[i]).sort((a, b) => a - b)[0];
    week[d] = at[i] < 0 ? [] : shiftsOf(block.slice(at[i], next ?? block.length));
  });
  const body = exc >= 0 ? s.slice(exc) : '', hits = [...body.matchAll(/\(d\|(\d+)\)/g)];
  const holidays: CalendarHolidayException[] = hits.map((h, i) => ({ date: new Date(Date.UTC(1899, 11, 30) + +h[1] * 86400000).toISOString().slice(0, 10), shifts: shiftsOf(body.slice((h.index ?? 0) + h[0].length, i + 1 < hits.length ? hits[i + 1].index : undefined)) }));
  return { week, holidays, hasDays: dow >= 0 };
}

function calendarXml(r: XerTableRow): string {
  const s = String(r.clndr_data || ''), dow = s.indexOf('DaysOfWeek'), exc = s.indexOf('Exceptions');
  const block = dow >= 0 ? s.slice(dow, exc > dow ? exc : undefined) : '';
  const at = [1, 2, 3, 4, 5, 6, 7].map(d => block.indexOf('(0||' + d + '()('));
  const days = [1, 2, 3, 4, 5, 6, 7].map((d, i) => {
    const next = at.filter(x => x > at[i]).sort((a, b) => a - b)[0];
    const shifts = at[i] < 0 ? [] : shiftsOf(block.slice(at[i], next ?? block.length));
    return '<StandardWorkHours><DayOfWeek>' + DAY_NAME[String(d)] + '</DayOfWeek>' + workTimes(shifts) + '</StandardWorkHours>';
  }).join('');
  const body = exc >= 0 ? s.slice(exc) : '', hits = [...body.matchAll(/\(d\|(\d+)\)/g)];
  const holidays = hits.map((h, i) => {
    const seg = body.slice((h.index ?? 0) + h[0].length, i + 1 < hits.length ? hits[i + 1].index : undefined);
    const date = new Date(Date.UTC(1899, 11, 30) + +h[1] * 86400000).toISOString().slice(0, 10);
    return '<HolidayException><Date>' + date + 'T00:00:00</Date>' + workTimes(shiftsOf(seg)) + '</HolidayException>';
  }).join('');
  const calTypes: Record<string, string> = { CA_Rsrc: 'Resource', CA_Project: 'Project' };
  return '<Calendar>' + tag('ObjectId', r.clndr_id) + tag('Name', r.clndr_name) + tag('Type', (r.clndr_type && calTypes[r.clndr_type]) || 'Global') + tag('IsDefault', yes(r.default_flag) ? 1 : 0) + tag('HoursPerDay', r.day_hr_cnt)
    + '<StandardWorkWeek>' + days + '</StandardWorkWeek><HolidayExceptions>' + holidays + '</HolidayExceptions></Calendar>';
}

const optionsXml = (o: XerTableRow): string => '<ScheduleOptions>' + tag('OutOfSequenceScheduleType', yes(o.sched_progress_override) ? 'Progress Override' : 'Retained Logic') + tag('UseProgressOverride', yes(o.sched_progress_override))
  + tag('RelationshipLagCalendar', o.sched_calendar_on_relationship_lag ? X_LAGCAL[o.sched_calendar_on_relationship_lag] : undefined) + tag('ComputeTotalFloatType', o.sched_float_type ? X_FLOAT[o.sched_float_type] : undefined) + tag('MakeOpenEndedActivitiesCritical', yes(o.sched_open_critical_flag))
  + tag('CalculateFloatBasedOnFinishDate', yes(o.sched_use_project_end_date_for_float)) + tag('MultipleFloatPathsEnabled', yes(o.enable_multiple_longest_path_calc))
  + tag('IncludeExternalLinks', o.sched_outer_depend_type === 'SD_Both') + tag('UseExpectedFinishDates', yes(o.sched_use_expect_end_flag)) + '</ScheduleOptions>';

const activityXml = (a: XerTableRow, root: XerTableRow | undefined): string => '<Activity>' + tag('ObjectId', a.task_id) + tag('Id', a.task_code) + tag('Name', a.task_name) + tag('Type', (a.task_type && X_TYPE[a.task_type]) || 'Task Dependent') + tag('Status', (a.status_code && X_STATUS[a.status_code]) || 'Not Started')
  + tag('CalendarObjectId', a.clndr_id) + (root && a.wbs_id === root.wbs_id ? '' : tag('WBSObjectId', a.wbs_id)) + tag('PlannedDuration', a.target_drtn_hr_cnt) + tag('RemainingDuration', a.remain_drtn_hr_cnt) + tag('PhysicalPercentComplete', a.phys_complete_pct)
  + tag('ActualStartDate', xmlDate(a.act_start_date)) + tag('ActualFinishDate', xmlDate(a.act_end_date)) + tag('PlannedStartDate', xmlDate(a.target_start_date)) + tag('PlannedFinishDate', xmlDate(a.target_end_date))
  + tag('EarlyStartDate', xmlDate(a.early_start_date)) + tag('EarlyFinishDate', xmlDate(a.early_end_date)) + tag('RemainingEarlyStartDate', xmlDate(a.restart_date)) + tag('RemainingEarlyFinishDate', xmlDate(a.reend_date))
  + tag('LateStartDate', xmlDate(a.late_start_date)) + tag('LateFinishDate', xmlDate(a.late_end_date)) + tag('TotalFloat', a.total_float_hr_cnt) + tag('ExpectedFinishDate', xmlDate(a.expect_end_date))
  + tag('DurationType', durXml(a.duration_type || '')) + tag('PercentCompleteType', pctXml(a.complete_pct_type || '')) + tag('SuspendDate', xmlDate(a.suspend_date)) + tag('ResumeDate', xmlDate(a.resume_date))
  + (a.cstr_type && X_CSTR[a.cstr_type] ? tag('PrimaryConstraintType', X_CSTR[a.cstr_type]) + tag('PrimaryConstraintDate', xmlDate(a.cstr_date)) : '')
  + (a.cstr_type2 && X_CSTR[a.cstr_type2] ? tag('SecondaryConstraintType', X_CSTR[a.cstr_type2]) + tag('SecondaryConstraintDate', xmlDate(a.cstr_date2)) : '')
  + tag('ExternalEarlyStartDate', xmlDate(a.external_early_start_date)) + tag('ExternalLateFinishDate', xmlDate(a.external_late_end_date)) + '</Activity>';

export function writeP6XML(px: P6XmlInput): string {
  const T = (n: string): XerTableRow[] => (px.tables[n] && px.tables[n]!.rows) || [];
  const so: Record<string, XerTableRow> = Object.fromEntries(T('SCHEDOPTIONS').map(r => [r.proj_id || '', r]));
  const ver = String((px.header && px.header.version) || '').replace(/^P6 XML\s*/, '') || '19.12';
  const out: string[] = ['<?xml version="1.0" encoding="UTF-8"?>', '<APIBusinessObjects xmlns="http://xmlns.oracle.com/Primavera/P6/V' + ver + '/API/BusinessObjects" version="' + ver + '">'];
  const rsrcTypes: Record<string, string> = { RT_Equip: 'Nonlabor', RT_Mat: 'Material' };
  const rateByRsrc: Record<string, string> = {};
  for (const rr of T('RSRCRATE')) {
    if (rr.rsrc_id && rr.cost_per_qty && Number(rr.cost_per_qty) > 0 && !rateByRsrc[rr.rsrc_id]) rateByRsrc[rr.rsrc_id] = rr.cost_per_qty;
  }
  for (const c of T('CALENDAR')) out.push(calendarXml(c));
  for (const r of T('RSRC')) out.push('<Resource>' + tag('ObjectId', r.rsrc_id) + tag('Id', r.rsrc_short_name) + tag('Name', r.rsrc_name) + tag('ResourceType', (r.rsrc_type && rsrcTypes[r.rsrc_type]) || 'Labor') + tag('CalendarObjectId', r.clndr_id) + tag('DefaultUnitsPerTime', r.def_qty_per_hr) + tag('DefaultPricePerUnit', r.rsrc_id ? rateByRsrc[r.rsrc_id] : '') + '</Resource>');
  for (const ct of T('ACTVTYPE')) out.push('<ActivityCodeType>' + tag('ObjectId', ct.actv_code_type_id) + tag('Name', ct.actv_code_type) + tag('Length', ct.actv_short_len || '20') + '</ActivityCodeType>');
  for (const cv of T('ACTVCODE')) out.push('<ActivityCode>' + tag('ObjectId', cv.actv_code_id) + tag('CodeTypeObjectId', cv.actv_code_type_id) + tag('CodeValue', cv.short_name || cv.actv_code_name) + tag('Description', cv.actv_code_name || cv.short_name) + '</ActivityCode>');
  for (const ut of T('UDFTYPE')) out.push('<UDFType>' + tag('ObjectId', ut.udf_type_id) + tag('SubjectArea', 'Activity') + tag('Title', ut.udf_type_label || ut.udf_type_name) + tag('DataType', ut.logical_data_type || 'Text') + '</UDFType>');
  const topicById: Record<string, string> = {};
  for (const mt of T('MEMOTYPE')) {
    if (mt.memo_type_id) topicById[mt.memo_type_id] = mt.memo_type || 'Note';
    out.push('<NotebookTopic>' + tag('ObjectId', mt.memo_type_id) + tag('Name', mt.memo_type || 'Note') + '</NotebookTopic>');
  }
  for (const p of T('PROJECT')) {
    const pid = p.proj_id || '', wbs = T('PROJWBS').filter(w => w.proj_id === pid), root = wbs.find(w => yes(w.proj_node_flag));
    const tasks = T('TASK').filter(t => t.proj_id === pid), mine = new Set(tasks.map(t => t.task_id));
    out.push('<Project>' + tag('ObjectId', pid) + tag('Id', p.proj_short_name) + tag('Name', (root && root.wbs_name) || p.proj_short_name) + tag('ActivityDefaultCalendarObjectId', p.clndr_id)
      + tag('PlannedStartDate', xmlDate(p.plan_start_date)) + tag('MustFinishByDate', xmlDate(p.plan_end_date)) + tag('DataDate', xmlDate(p.last_recalc_date)) + tag('ScheduledFinishDate', xmlDate(p.scd_end_date))
      + tag('CriticalActivityPathType', p.critical_path_type === 'CT_DrivPath' ? 'Longest Path' : 'Total Float') + tag('CriticalActivityFloatThreshold', p.critical_drtn_hr_cnt)
      + (so[pid] ? optionsXml(so[pid]) : '')
      + wbs.filter(w => !yes(w.proj_node_flag)).map(w => '<WBS>' + tag('ObjectId', w.wbs_id) + tag('Code', w.wbs_short_name) + tag('Name', w.wbs_name) + (w.parent_wbs_id && (!root || w.parent_wbs_id !== root.wbs_id) ? tag('ParentObjectId', w.parent_wbs_id) : '') + tag('SequenceNumber', w.seq_num) + '</WBS>').join('')
      + tasks.map(a => activityXml(a, root)).join('')
      + T('TASKPRED').filter(r => mine.has(r.task_id)).map(r => '<Relationship>' + tag('ObjectId', r.task_pred_id) + tag('PredecessorActivityObjectId', r.pred_task_id) + tag('SuccessorActivityObjectId', r.task_id)
        + tag('PredecessorProjectObjectId', r.pred_proj_id) + tag('SuccessorProjectObjectId', r.proj_id) + tag('Type', (r.pred_type && X_REL[r.pred_type]) || 'Finish to Start') + tag('Lag', r.lag_hr_cnt || '0') + '</Relationship>').join('')
      + T('TASKRSRC').filter(r => mine.has(r.task_id)).map(x => '<ResourceAssignment>' + tag('ObjectId', x.taskrsrc_id) + tag('ActivityObjectId', x.task_id) + tag('ResourceObjectId', x.rsrc_id) + tag('PlannedUnits', x.target_qty) + tag('PlannedUnitsPerTime', x.target_qty_per_hr) + tag('ActualUnits', x.act_reg_qty) + tag('RemainingUnits', x.remain_qty) + tag('PlannedCost', x.target_cost) + tag('ActualCost', x.act_reg_cost) + tag('RemainingCost', x.remain_cost) + '</ResourceAssignment>').join('')
      + T('TASKACTV').filter(r => mine.has(r.task_id)).map(a => '<ActivityCodeAssignment>' + tag('ActivityObjectId', a.task_id) + tag('ActivityCodeTypeObjectId', a.actv_code_type_id) + tag('ActivityCodeObjectId', a.actv_code_id) + tag('ProjectObjectId', pid) + '</ActivityCodeAssignment>').join('')
      + T('UDFVALUE').filter(r => mine.has(r.fk_id)).map(v => '<UDFValue>' + tag('UDFTypeObjectId', v.udf_type_id) + tag('ForeignObjectId', v.fk_id) + tag('Text', v.udf_text) + tag('Double', v.udf_number) + tag('StartDate', xmlDate(v.udf_date)) + '</UDFValue>').join('')
      + T('TASKMEMO').filter(r => mine.has(r.task_id)).map(m => '<ActivityNote>' + tag('ObjectId', m.memo_id) + tag('ActivityObjectId', m.task_id) + tag('NotebookTopicObjectId', m.memo_type_id) + tag('NotebookTopicName', m.memo_type_id ? topicById[m.memo_type_id] : '') + tag('Note', m.task_memo) + '</ActivityNote>').join('')
      + '</Project>');
  }
  out.push('</APIBusinessObjects>');
  return out.join('\n');
}
