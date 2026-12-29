// Classic Layout XML (APIBusinessObjects) import (F04).
//
//   parseXML(text)             -> { name, attrs, kids, text } tree (small, dependency-free)
//   p6xmlToTables(text)        -> { px: { header, tables }, unmapped: [..] }   XER-shaped tables
//   p6xmlToProject(text, o)    -> { project, meta, px }                        same model as XER
//
// The XML is mapped onto the XER tables (PROJECT, SCHEDOPTIONS, CALENDAR, PROJWBS, TASK, TASKPRED,
// RSRC, TASKRSRC, plus activity codes and activity UDFs) and handed to xerToProject, so both formats give the same project model and the
// analysis CPM reads either one. Anything not mapped is listed in meta.unmapped and the warnings.
import { xerToProject } from './xer.js';
import { durCode, pctCode } from './p6TaskFields.ts';
import { engineApi } from '../engine/engineApi.js';

export interface XmlElement {
  name: string;
  attrs?: Record<string, string>;
  kids: XmlElement[];
  text: string;
}

export interface XerTable {
  fields: string[];
  rows: Record<string, string>[];
}

export interface XerTablesDocument {
  header: Record<string, string>;
  tables: Record<string, XerTable>;
}

// ------------------------------------------------------------ tiny XML reader
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unesc = (s: string): string => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
function parseXMLJs(text: string): XmlElement {
  const s = String(text).replace(/^\uFEFF/, '');
  const root: XmlElement = { name: '#root', attrs: {}, kids: [], text: '' };
  const stack: XmlElement[] = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const top = stack[stack.length - 1];
    if (m[1] != null) top.text += m[1];
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const attrs: Record<string, string> = {}; const ar = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g; let a: RegExpExecArray | null;
      while ((a = ar.exec(m[4] || ''))) attrs[a[1].replace(/^.*:/, '')] = unesc(a[2] ?? a[3]);
      const el: XmlElement = { name: m[3].replace(/^.*:/, ''), attrs, kids: [], text: '' };
      top.kids.push(el);
      if (!m[5]) stack.push(el);
    } else if (m[6] != null) top.text += unesc(m[6]);
  }
  return root;
}
export function parseXML(text: string): XmlElement {
  return engineApi.parseXml(text, parseXMLJs);
}
export const kid = (el: XmlElement | null | undefined, name: string): XmlElement | null => (el ? el.kids.find(k => k.name === name) || null : null);
export const kidsOf = (el: XmlElement | null | undefined, name: string): XmlElement[] => (el ? el.kids.filter(k => k.name === name) : []);
export const txt = (el: XmlElement | null | undefined, name: string): string => { const k = kid(el, name); return k ? k.text.trim() : ''; };
export function findAll(el: XmlElement, name: string, out: XmlElement[] = []): XmlElement[] { for (const k of el.kids) { if (k.name === name) out.push(k); else findAll(k, name, out); } return out; }

// ------------------------------------------------------------ shared XER builders
export const xerDate = (v: unknown): string => { const m = String(v || '').match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/); return m ? m[1] + ' ' + m[2] : (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) + ' 00:00' : ''); };
const serial = (d: string): number => Math.round((Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86400000);
const hm = (v: unknown): string => String(v || '').slice(0, 5);
// week: { 1..7 (P6: 1 = Sunday): [[ 'HH:MM', 'HH:MM' ]] }, exc: [{ date: 'YYYY-MM-DD', shifts: [[..]] }]
export function clndrData(week: Record<number, [string, string][]>, exc?: { date: string; shifts?: [string, string][] }[]): string {
  const sh = (list: [string, string][]) => list.map(([s, f], i) => '(0||' + i + '(s|' + s + '|f|' + (f === '24:00' ? '00:00' : f) + ')())').join('');
  const days = [1, 2, 3, 4, 5, 6, 7].map(d => '(0||' + d + '()(' + sh(week[d] || []) + '))').join('');
  const ex = (exc || []).map((e, i) => '(0||' + i + '(d|' + serial(e.date) + ')(' + sh(e.shifts || []) + '))').join('');
  return '(0||CalendarData()((0||DaysOfWeek()(' + days + '))(0||Exceptions()(' + ex + '))))';
}
// Activity codes and activity UDFs, in the XER table shape xerUserData already reads.
function p6UserTables(api: XmlElement): Record<string, Record<string, any>[]> {
  const types: Record<string, any>[] = [], codes: Record<string, any>[] = [], asg: Record<string, any>[] = [], udfTypes: Record<string, any>[] = [], udfValues: Record<string, any>[] = [];
  const seenT = new Set<string>(), seenC = new Set<string>(), seenA = new Set<string>(), seenU = new Set<string>(), seenV = new Set<string>();
  const walk = (el: XmlElement, typeId: string, fk: string) => {
    for (const k of el.kids || []) {
      if (k.name === 'ActivityCodeType') {
        const id = txt(k, 'ObjectId');
        if (id && !seenT.has(id)) { seenT.add(id); types.push({ actv_code_type_id: id, actv_code_type: txt(k, 'Name') || id, actv_short_len: txt(k, 'Length') || '10' }); }
        walk(k, id || typeId, fk);
      } else if (k.name === 'ActivityCode') {
        const id = txt(k, 'ObjectId'), tid = txt(k, 'CodeTypeObjectId') || typeId || '';
        if (id && !seenC.has(id)) { seenC.add(id); codes.push({ actv_code_id: id, actv_code_type_id: tid, short_name: txt(k, 'CodeValue') || '', actv_code_name: txt(k, 'Description') || txt(k, 'CodeValue') || '' }); }
        walk(k, tid, fk);
      } else if (k.name === 'ActivityCodeAssignment') {
        const key = txt(k, 'ActivityObjectId') + '\t' + txt(k, 'ActivityCodeObjectId');
        if (!seenA.has(key)) { seenA.add(key); asg.push({ task_id: txt(k, 'ActivityObjectId'), actv_code_type_id: txt(k, 'ActivityCodeTypeObjectId'), actv_code_id: txt(k, 'ActivityCodeObjectId'), proj_id: txt(k, 'ProjectObjectId') }); }
      } else if (k.name === 'UDFType') {
        const id = txt(k, 'ObjectId'), area = txt(k, 'SubjectArea');
        if (id && (!area || /activity/i.test(area)) && !seenU.has(id)) { seenU.add(id); udfTypes.push({ udf_type_id: id, table_name: 'TASK', udf_type_label: txt(k, 'Title') || txt(k, 'Name') || id, logical_data_type: txt(k, 'DataType') }); }
        walk(k, typeId, fk);
      } else if (k.name === 'UDFValue') {
        const tid = txt(k, 'UDFTypeObjectId'), foreign = txt(k, 'ForeignObjectId') || fk || '';
        const key = tid + '\t' + foreign;
        if (tid && foreign && !seenV.has(key)) { seenV.add(key); udfValues.push({ udf_type_id: tid, fk_id: foreign, udf_text: txt(k, 'Text') || txt(k, 'Indicator'), udf_number: txt(k, 'Double') || txt(k, 'Integer') || txt(k, 'Cost'), udf_date: xerDate(txt(k, 'StartDate') || txt(k, 'FinishDate')) }); }
      } else walk(k, typeId, k.name === 'Activity' ? (txt(k, 'ObjectId') || fk) : fk);
    }
  };
  walk(api, '', '');
  const typeOf: Record<string, string> = {}; for (const c of codes) typeOf[c.actv_code_id] = c.actv_code_type_id;
  for (const r of asg) if (!r.actv_code_type_id) r.actv_code_type_id = typeOf[r.actv_code_id] || '';
  const keepU = new Set(udfTypes.map(t => t.udf_type_id));
  return { ACTVTYPE: types, ACTVCODE: codes, TASKACTV: asg, UDFTYPE: udfTypes, UDFVALUE: udfValues.filter(v => keepU.has(v.udf_type_id)) };
}

export function tables(spec: Record<string, Record<string, any>[]>): Record<string, XerTable> {
  const out: Record<string, XerTable> = {};
  for (const [name, rows] of Object.entries(spec)) {
    if (!rows.length && name !== 'TASKPRED') continue;
    const fields = [...new Set(rows.flatMap(r => Object.keys(r)))];
    out[name] = { fields, rows: rows.map(r => Object.fromEntries(fields.map(f => [f, r[f] == null ? '' : String(r[f])]))) };
  }
  return out;
}
export const hoursOfWeek = (week: Record<number, [string, string][]>): { hpd: number; days: number } => { let h = 0, n = 0; for (const d of Object.values(week)) { let dh = 0; for (const [s, f] of d) { const a = +s.slice(0, 2) * 60 + +s.slice(3, 5), b = f === '00:00' || f === '24:00' ? 1440 : +f.slice(0, 2) * 60 + +f.slice(3, 5); dh += Math.max(0, b - a) / 60; } if (dh) { h = Math.max(h, dh); n++; } } return { hpd: h || 8, days: n }; };

// ------------------------------------------------------------ P6 XML
export const P6_TYPE: Record<string, string> = { 'Task Dependent': 'TT_Task', 'Resource Dependent': 'TT_Rsrc', 'Level of Effort': 'TT_LOE', 'Start Milestone': 'TT_Mile', 'Finish Milestone': 'TT_FinMile', 'WBS Summary': 'TT_WBS' };
export const P6_STATUS: Record<string, string> = { 'Not Started': 'TK_NotStart', 'In Progress': 'TK_Active', Completed: 'TK_Complete' };
export const P6_REL: Record<string, string> = { 'Finish to Start': 'PR_FS', 'Start to Start': 'PR_SS', 'Finish to Finish': 'PR_FF', 'Start to Finish': 'PR_SF' };
export const P6_CSTR: Record<string, string> = { 'Start On': 'CS_MSO', 'Start On or After': 'CS_MSOA', 'Start On or Before': 'CS_MSOB', 'Finish On': 'CS_MEO', 'Finish On or After': 'CS_MEOA', 'Finish On or Before': 'CS_MEOB', 'As Late As Possible': 'CS_ALAP', 'Mandatory Start': 'CS_MANDSTART', 'Mandatory Finish': 'CS_MANDFIN' };
export const DOW: Record<string, number> = { Sunday: 1, Monday: 2, Tuesday: 3, Wednesday: 4, Thursday: 5, Friday: 6, Saturday: 7 };
export const P6_LAGCAL: Record<string, string> = { Predecessor: 'rcal_Predecessor', Successor: 'rcal_Successor', '24 Hour': 'rcal_24hr', 'Project Default': 'rcal_Project' };
export const P6_FLOAT: Record<string, string> = { 'Finish Float = Late Finish - Early Finish': 'FT_FF', 'Start Float = Late Start - Early Start': 'FT_SF', 'Smallest of Start Float and Finish Float': 'FT_Smallest' };

export function isP6XML(head: string): boolean { return /<APIBusinessObjects\b/.test(head); }

export function p6xmlToTables(text: string): { px: XerTablesDocument; unmapped: string[] } {
  const doc = parseXML(text);
  const api = findAll(doc, 'APIBusinessObjects')[0] || doc;
  const projects = findAll(api, 'Project');
  if (!projects.length) throw new Error('P6 XML has no <Project>');
  const unmapped = new Set<string>();
  // P6 XML writes a shift end one minute early (11:59 for a shift ending at 12:00)
  const upEnd = (f: string) => { if (!/:59$/.test(f)) return f; const h = +f.slice(0, 2) + 1; return String(h).padStart(2, '0') + ':00'; };
  const work = (el: XmlElement): [string, string][] => kidsOf(el, 'WorkTime').map(w => [hm(txt(w, 'Start')), upEnd(hm(txt(w, 'Finish')))] as [string, string]).filter(([s, f]) => !!s && !!f);
  const CAL: Record<string, any>[] = [];
  for (const c of findAll(api, 'Calendar')) {
    const week: Record<number, [string, string][]> = {};
    for (const h of findAll(c, 'StandardWorkHours')) { const d = DOW[txt(h, 'DayOfWeek')]; if (d) week[d] = work(h); }
    const exc = findAll(c, 'HolidayException').map(h => ({ date: txt(h, 'Date').slice(0, 10), shifts: work(h) })).filter(e => e.date);
    const { hpd } = hoursOfWeek(week);
    CAL.push({ clndr_id: txt(c, 'ObjectId'), clndr_name: txt(c, 'Name'), clndr_type: txt(c, 'Type') === 'Resource' ? 'CA_Rsrc' : txt(c, 'Type') === 'Project' ? 'CA_Project' : 'CA_Base', default_flag: txt(c, 'IsDefault') === '1' || txt(c, 'IsDefault') === 'true' ? 'Y' : 'N', day_hr_cnt: txt(c, 'HoursPerDay') || hpd, clndr_data: clndrData(week, exc) });
  }
  const PROJECT: Record<string, any>[] = [], SCHED: Record<string, any>[] = [], WBS: Record<string, any>[] = [], TASK: Record<string, any>[] = [], PRED: Record<string, any>[] = [], RSRC: Record<string, any>[] = [], TR: Record<string, any>[] = [];
  for (const p of projects) {
    const pid = txt(p, 'ObjectId');
    const so = kid(p, 'ScheduleOptions');
    PROJECT.push({ proj_id: pid, proj_short_name: txt(p, 'Id') || txt(p, 'Name'), clndr_id: txt(p, 'ActivityDefaultCalendarObjectId') || txt(p, 'DefaultCalendarObjectId'), plan_start_date: xerDate(txt(p, 'PlannedStartDate')), plan_end_date: xerDate(txt(p, 'MustFinishByDate')), last_recalc_date: xerDate(txt(p, 'DataDate')), scd_end_date: xerDate(txt(p, 'ScheduledFinishDate')), export_flag: 'Y', critical_path_type: txt(p, 'CriticalActivityPathType') === 'Longest Path' ? 'CT_DrivPath' : 'CT_TotFloat', critical_drtn_hr_cnt: txt(p, 'CriticalActivityFloatThreshold') || '0' });
    if (so) {
      const over = txt(so, 'OutOfSequenceScheduleType') ? txt(so, 'OutOfSequenceScheduleType') === 'Progress Override' : txt(so, 'UseProgressOverride') === 'true';
      SCHED.push({ proj_id: pid, sched_retained_logic: over ? 'N' : 'Y', sched_progress_override: over ? 'Y' : 'N',
        sched_outer_depend_type: txt(so, 'IncludeExternalLinks') === 'true' ? 'SD_Both' : 'SD_None', sched_use_expect_end_flag: txt(so, 'UseExpectedFinishDates') === 'true' ? 'Y' : 'N',
        sched_calendar_on_relationship_lag: P6_LAGCAL[txt(so, 'RelationshipLagCalendar')] || 'rcal_Predecessor', sched_float_type: P6_FLOAT[txt(so, 'ComputeTotalFloatType')] || 'FT_FF',
        sched_open_critical_flag: txt(so, 'MakeOpenEndedActivitiesCritical') === 'true' ? 'Y' : 'N', sched_use_project_end_date_for_float: txt(so, 'CalculateFloatBasedOnFinishDate') === 'true' ? 'Y' : 'N', enable_multiple_longest_path_calc: txt(so, 'MultipleFloatPathsEnabled') === 'true' ? 'Y' : 'N' });
    }
    WBS.push({ wbs_id: 'P' + pid, proj_id: pid, proj_node_flag: 'Y', wbs_short_name: txt(p, 'Id'), wbs_name: txt(p, 'Name'), parent_wbs_id: '' });
    for (const w of findAll(p, 'WBS')) WBS.push({ wbs_id: txt(w, 'ObjectId'), proj_id: pid, proj_node_flag: 'N', wbs_short_name: txt(w, 'Code'), wbs_name: txt(w, 'Name'), parent_wbs_id: txt(w, 'ParentObjectId') || 'P' + pid, seq_num: txt(w, 'SequenceNumber') });
    for (const a of findAll(p, 'Activity')) {
      const type = P6_TYPE[txt(a, 'Type')]; if (!type) unmapped.add('activity type "' + txt(a, 'Type') + '"');
      const cs = txt(a, 'PrimaryConstraintType'), cs2 = txt(a, 'SecondaryConstraintType');
      if (cs && cs !== '<None>' && !P6_CSTR[cs]) unmapped.add('constraint "' + cs + '"');
      TASK.push({ task_id: txt(a, 'ObjectId'), proj_id: pid, wbs_id: txt(a, 'WBSObjectId') || 'P' + pid, clndr_id: txt(a, 'CalendarObjectId'), task_code: txt(a, 'Id'), task_name: txt(a, 'Name'), task_type: type || 'TT_Task', status_code: P6_STATUS[txt(a, 'Status')] || 'TK_NotStart',
        target_drtn_hr_cnt: txt(a, 'PlannedDuration'), remain_drtn_hr_cnt: txt(a, 'RemainingDuration'), phys_complete_pct: txt(a, 'PhysicalPercentComplete'),
        act_start_date: xerDate(txt(a, 'ActualStartDate')), act_end_date: xerDate(txt(a, 'ActualFinishDate')), target_start_date: xerDate(txt(a, 'PlannedStartDate')), target_end_date: xerDate(txt(a, 'PlannedFinishDate')),
        early_start_date: xerDate(txt(a, 'EarlyStartDate')), early_end_date: xerDate(txt(a, 'EarlyFinishDate')),
        restart_date: xerDate(txt(a, 'RemainingEarlyStartDate')), reend_date: xerDate(txt(a, 'RemainingEarlyFinishDate')), expect_end_date: xerDate(txt(a, 'ExpectedFinishDate')), late_start_date: xerDate(txt(a, 'LateStartDate')), late_end_date: xerDate(txt(a, 'LateFinishDate')), total_float_hr_cnt: txt(a, 'TotalFloat'),
        cstr_type: P6_CSTR[cs] || '', cstr_date: xerDate(txt(a, 'PrimaryConstraintDate')), cstr_type2: P6_CSTR[cs2] || '', cstr_date2: xerDate(txt(a, 'SecondaryConstraintDate')),
        duration_type: durCode(txt(a, 'DurationType')), complete_pct_type: pctCode(txt(a, 'PercentCompleteType')),
        suspend_date: xerDate(txt(a, 'SuspendDate')), resume_date: xerDate(txt(a, 'ResumeDate')),
        external_early_start_date: xerDate(txt(a, 'ExternalEarlyStartDate')), external_late_end_date: xerDate(txt(a, 'ExternalLateFinishDate')) });
    }
    for (const r of findAll(p, 'Relationship')) {
      const t = P6_REL[txt(r, 'Type')]; if (!t) unmapped.add('relationship type "' + txt(r, 'Type') + '"');
      PRED.push({ task_pred_id: txt(r, 'ObjectId'), task_id: txt(r, 'SuccessorActivityObjectId'), pred_task_id: txt(r, 'PredecessorActivityObjectId'), proj_id: txt(r, 'SuccessorProjectObjectId') || pid, pred_proj_id: txt(r, 'PredecessorProjectObjectId') || pid, pred_type: t || 'PR_FS', lag_hr_cnt: txt(r, 'Lag') || '0' });
    }
    for (const x of findAll(p, 'ResourceAssignment')) TR.push({ taskrsrc_id: txt(x, 'ObjectId'), task_id: txt(x, 'ActivityObjectId'), proj_id: pid, rsrc_id: txt(x, 'ResourceObjectId'), target_qty: txt(x, 'PlannedUnits'), target_qty_per_hr: txt(x, 'PlannedUnitsPerTime'), ...(txt(x, 'ActualUnits') ? { act_reg_qty: txt(x, 'ActualUnits') } : {}), ...(txt(x, 'RemainingUnits') ? { remain_qty: txt(x, 'RemainingUnits') } : {}), ...(txt(x, 'PlannedCost') ? { target_cost: txt(x, 'PlannedCost') } : {}), ...(txt(x, 'ActualCost') ? { act_reg_cost: txt(x, 'ActualCost') } : {}), ...(txt(x, 'RemainingCost') ? { remain_cost: txt(x, 'RemainingCost') } : {}) });
  }
  // relationships may sit at the root (exports of several projects)
  if (!PRED.length) for (const r of kidsOf(api, 'Relationship')) PRED.push({ task_pred_id: txt(r, 'ObjectId'), task_id: txt(r, 'SuccessorActivityObjectId'), pred_task_id: txt(r, 'PredecessorActivityObjectId'), proj_id: txt(r, 'SuccessorProjectObjectId'), pred_proj_id: txt(r, 'PredecessorProjectObjectId'), pred_type: P6_REL[txt(r, 'Type')] || 'PR_FS', lag_hr_cnt: txt(r, 'Lag') || '0' });
  const RSRCRATE: Record<string, any>[] = [];
  for (const r of kidsOf(api, 'Resource')) {
    const rid = txt(r, 'ObjectId');
    RSRC.push({ rsrc_id: rid, rsrc_short_name: txt(r, 'Id'), rsrc_name: txt(r, 'Name'), rsrc_type: txt(r, 'ResourceType') === 'Nonlabor' ? 'RT_Equip' : txt(r, 'ResourceType') === 'Material' ? 'RT_Mat' : 'RT_Labor', clndr_id: txt(r, 'CalendarObjectId'), def_qty_per_hr: txt(r, 'DefaultUnitsPerTime') || '1' });
    const ppu = +txt(r, 'DefaultPricePerUnit');
    if (rid && Number.isFinite(ppu) && ppu > 0) RSRCRATE.push({ rsrc_rate_id: RSRCRATE.length + 1, rsrc_id: rid, cost_per_qty: String(ppu) });
  }
  const MEMOTYPE: Record<string, any>[] = [], TASKMEMO: Record<string, any>[] = [];
  const topicSeen = new Set<string>();
  for (const nt of findAll(api, 'NotebookTopic')) {
    const id = txt(nt, 'ObjectId'), name = txt(nt, 'Name');
    if (id && !topicSeen.has(id)) { topicSeen.add(id); MEMOTYPE.push({ memo_type_id: id, memo_type: name || 'Note' }); }
  }
  for (const an of findAll(api, 'ActivityNote')) {
    const aid = txt(an, 'ActivityObjectId'), body = txt(an, 'Note') || txt(an, 'RawTextNote');
    if (!aid || !body) continue;
    let tid = txt(an, 'NotebookTopicObjectId') || '1';
    const tname = txt(an, 'NotebookTopicName');
    if (!topicSeen.has(tid)) { topicSeen.add(tid); MEMOTYPE.push({ memo_type_id: tid, memo_type: tname || 'Note' }); }
    TASKMEMO.push({ memo_id: txt(an, 'ObjectId') || String(TASKMEMO.length + 1), memo_type_id: tid, task_id: aid, task_memo: body });
  }
  for (const k of ['Baseline', 'BaselineProject', 'ActivityStep', 'ProjectIssue', 'Risk', 'ResourceCurve', 'FinancialPeriod']) if (findAll(api, k).length) unmapped.add(findAll(api, k).length + ' ' + k + ' element(s)');
  const px: XerTablesDocument = { header: { raw: 'ERMHDR\t' + (api.attrs?.version || 'P6 XML') + '\t\tProject\t\t\t\tP6 XML\t', version: 'P6 XML ' + (api.attrs?.version || ''), date: '', kind: 'Project', user: '', db: '', dbName: '', product: 'P6 XML', currency: '' },
    tables: tables({ CALENDAR: CAL, PROJECT, SCHEDOPTIONS: SCHED, PROJWBS: WBS, RSRC, ...(RSRCRATE.length ? { RSRCRATE } : {}), TASK, TASKPRED: PRED, TASKRSRC: TR, ...(MEMOTYPE.length ? { MEMOTYPE } : {}), ...(TASKMEMO.length ? { TASKMEMO } : {}), ...p6UserTables(api) }) };
  return { px, unmapped: [...unmapped] };
}

function p6xmlDiagnosticsFallback(px: XerTablesDocument, unmapped: string[]): Record<string, any>[] {
  const diags: Record<string, any>[] = [];
  const calRows = (px.tables.CALENDAR && px.tables.CALENDAR.rows) || [];
  const taskRows = (px.tables.TASK && px.tables.TASK.rows) || [];
  const projRows = (px.tables.PROJECT && px.tables.PROJECT.rows) || [];
  const calIds = new Set(calRows.map(c => c.clndr_id).filter(Boolean));
  if (projRows.length > 1) {
    diags.push({
      severity: 'info', code: 'P6XML_MULTI_PROJECT', table: 'Project',
      message: `P6 XML file holds ${projRows.length} projects; Solvarium imports the selected project and keeps others as external-link stubs.`,
      suggestion: 'Re-import and pick a different project in the Import Preview dropdown if you want another project from this file.',
    });
  }
  if (!calRows.length && taskRows.length) {
    diags.push({
      severity: 'warning', code: 'P6XML_MISSING_CALENDARS', table: 'Calendar',
      message: 'P6 XML file has no <Calendar> definitions; defaulting to 5-day 8h/day calendar.',
      suggestion: 'Open Calendars (F05) or Activity Inspector to assign the intended working calendar.',
    });
  } else if (calIds.size) {
    const missing = [...new Set(taskRows.map(t => t.clndr_id).filter(id => id && !calIds.has(id)))];
    if (missing.length) {
      diags.push({
        severity: 'warning', code: 'P6XML_MISSING_CALENDAR_REF', table: 'Calendar',
        message: `${missing.length} missing calendar reference(s) (${missing.join(', ')}) not found in <Calendar>; defaulted to 5x8.`,
        suggestion: 'Open Calendars (F05) or Activity Inspector to assign the intended working calendar.',
      });
    }
  }
  for (const u of unmapped) {
    if (/element\(s\)$/.test(u)) {
      diags.push({
        severity: 'info', code: 'P6XML_PRESERVED_ELEMENT', table: u,
        message: `${u} preserved on round-trip.`,
        suggestion: 'No action needed: extra P6 XML elements are preserved verbatim on export.',
      });
    }
  }
  return diags;
}

export function p6xmlToProject(text: string, opts: Record<string, any> = {}): { project: Record<string, any>; meta: Record<string, any>; px: XerTablesDocument } {
  const { px, unmapped } = p6xmlToTables(text);
  const { project, meta }: { project: Record<string, any>; meta: Record<string, any> } = xerToProject(px, opts) as any;
  const rv = engineApi.validateXml(text);
  const xmlDiags = rv && Array.isArray(rv.diagnostics) ? rv.diagnostics : p6xmlDiagnosticsFallback(px, unmapped);
  meta.source = 'P6 XML'; meta.unmapped = unmapped;
  meta.diagnostics = [...(meta.diagnostics || []), ...xmlDiags];
  const surfaceCodes = new Set(['P6XML_MISSING_CALENDARS', 'P6XML_MISSING_CALENDAR_REF', 'P6XML_UNKNOWN_TOP_ELEMENT']);
  for (const d of xmlDiags) {
    if (surfaceCodes.has(d.code) && !meta.warnings.includes(d.message)) meta.warnings.push(d.message);
  }
  for (const u of unmapped) meta.warnings.push('not mapped: ' + u);
  project.note = String(project.note || '').replace('Imported from XER', 'Imported from P6 XML');
  return { project, meta, px };
}
