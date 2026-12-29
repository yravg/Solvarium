// Microsoft Project XML (MSPDI) import (F04).
//
//   mspxmlToTables(text)       -> { px: { header, tables }, unmapped: [..] }   XER-shaped tables
//   mspxmlToProject(text, o)   -> { project, meta, px }                        same model as XER
//
// Tasks, links, calendars, resources and the baseline map onto the XER tables and go through
// xerToProject. MSP task types map to P6 activity types: a zero-duration milestone becomes a
// start milestone when it has no predecessors, else a finish milestone; summary tasks become
// WBS nodes; everything else is a task-dependent activity.
import { engineApi } from '../engine/engineApi.js';
import { networkFromXer } from '../analysis/parity/network.js';
import { presentMspProgress } from '../analysis/parity/mspProgress.ts';
import { xerToProject } from './xer.js';
import { parseXML, kid, kidsOf, txt, findAll, xerDate, clndrData, tables, hoursOfWeek } from './p6xml.ts';
import { calendarParts } from './p6xmlWrite.ts';
import { projectSelection } from './schedOptions.js';
import { STANDARD } from '../workspace/logic/userFields.js';

export interface MspXmlTablesResult {
  px: {
    header: Record<string, any>;
    tables: Record<string, any>;
  };
  unmapped: string[];
}

export interface MspXmlProjectResult {
  project: Record<string, any>;
  meta: Record<string, any>;
  px: {
    header: Record<string, any>;
    tables: Record<string, any>;
  };
}

export interface MspExportOptions {
  links?: boolean;
  resources?: boolean;
  manual?: boolean;
  deadline?: boolean;
  durFormat?: number;
  lagFormat?: number;
  minutesPerDay?: number;
  minutesPerWeek?: number;
  daysPerMonth?: number;
  costs?: Record<string, number>;
  spiderCode?: boolean;
}

export function isMSPXML(head: string): boolean { return /<Project\b[^>]*schemas\.microsoft\.com\/project/.test(head); }

// PT16H30M0S -> 16.5 hours
const hoursOf = (v: unknown): number => { const m = String(v || '').match(/^-?P(?:(\d+(?:\.\d+)?)D)?T?(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?/); if (!m) return 0; const h = (+(m[1] || 0)) * 24 + +(m[2] || 0) + (+(m[3] || 0)) / 60 + (+(m[4] || 0)) / 3600; return String(v).startsWith('-') ? -h : h; };
const LINK: Record<string, string> = { 0: 'PR_FF', 1: 'PR_FS', 2: 'PR_SF', 3: 'PR_SS' };
const CSTR: Record<number, string> = { 1: 'CS_ALAP', 2: 'CS_MANDSTART', 3: 'CS_MANDFIN', 4: 'CS_MSOA', 5: 'CS_MSOB', 6: 'CS_MEOA', 7: 'CS_MEOB' };
const hm = (v: unknown): string => String(v || '').slice(0, 5);

export function mspxmlToTables(text: string): MspXmlTablesResult {
  const doc = parseXML(text);
  const P = findAll(doc, 'Project')[0];
  if (!P) throw new Error('MSP XML has no <Project>');
  const unmapped = new Set<string>();
  const minPerDay = +txt(P, 'MinutesPerDay') || 480;
  const projCal = txt(P, 'CalendarUID') || '1';
  const shiftsOf = (wt: any): [string, string][] => kidsOf(kid(wt, 'WorkingTimes'), 'WorkingTime').map(w => [hm(txt(w, 'FromTime')), hm(txt(w, 'ToTime')) === '00:00' ? '24:00' : hm(txt(w, 'ToTime'))] as [string, string]).filter(([s, f]) => !!s && !!f);
  const days = (a: string, b: string): string[] => { const out: string[] = []; for (let t = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10)), e = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)); t <= e && out.length < 3700; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10)); return out; };
  const cals: Record<string, any> = {};
  for (const c of kidsOf(kid(P, 'Calendars'), 'Calendar')) cals[txt(c, 'UID')] = c;
  const CAL: Record<string, any>[] = [];
  for (const [uid, c] of Object.entries(cals)) {
    const base = cals[txt(c, 'BaseCalendarUID')];
    const week: Record<number, [string, string][]> = {}, exc: { date: string; shifts: [string, string][] }[] = [];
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
  const PROJECT = [{ proj_id: pid, proj_short_name: txt(P, 'Name') || txt(P, 'Title') || 'MSP', clndr_id: projCal, plan_start_date: xerDate(txt(P, 'StartDate')), plan_end_date: '', scd_end_date: xerDate(txt(P, 'FinishDate')), last_recalc_date: xerDate(txt(P, 'StatusDate')) || xerDate(txt(P, 'CurrentDate')) || xerDate(txt(P, 'StartDate')), export_flag: 'Y' }];
  const SCHED = [{ proj_id: pid, sched_retained_logic: 'Y', sched_progress_override: 'N', sched_calendar_on_relationship_lag: 'rcal_Successor', sched_float_type: 'FT_FF', sched_open_critical_flag: 'N' }];
  const WBS: Record<string, any>[] = [{ wbs_id: 'W0', proj_id: pid, proj_node_flag: 'Y', wbs_short_name: PROJECT[0].proj_short_name, wbs_name: PROJECT[0].proj_short_name, parent_wbs_id: '' }];
  const TASK: Record<string, any>[] = [], PRED: Record<string, any>[] = [], TR: Record<string, any>[] = [], RSRC: Record<string, any>[] = [], RSRCRATE: Record<string, any>[] = [], TASKMEMO: Record<string, any>[] = [];
  // ExtendedAttribute -> UDFTYPE / UDFVALUE, OutlineCode -> ACTVTYPE / ACTVCODE / TASKACTV: the tables a P6 file holds, so the import wizard, the
  // XER export and the Codes tab read them as they read P6 user fields and activity codes. ASSUMED (no sample file here): the field type follows the
  // FieldName (Number, Start / Date, Finish; Text, Cost, Duration and Flag stay text); a task's value for an outline code is the code value's ValueID.
  const UDFT = new Map<string, Record<string, any>>(), UDFV: Record<string, any>[] = [], OCT = new Map<string, { type: Record<string, any>; byValue: Map<string, Record<string, any>> }>(), ACV: Record<string, any>[] = [], TAK: Record<string, any>[] = [];
  for (const d of kidsOf(kid(P, 'ExtendedAttributes'), 'ExtendedAttribute')) {
    const id = txt(d, 'FieldID'), name = txt(d, 'FieldName'); if (!id) continue;
    UDFT.set(id, { udf_type_id: 9100 + UDFT.size + 1, table_name: 'TASK', udf_type_name: name || id, udf_type_label: txt(d, 'Alias') || name || id, super_flag: 'N',
      logical_data_type: /^Number/i.test(name) ? 'FT_FLOAT' : /^(Start|Date)/i.test(name) ? 'FT_START_DATE' : /^Finish/i.test(name) ? 'FT_END_DATE' : 'FT_TEXT' });
  }
  for (const oc of kidsOf(kid(P, 'OutlineCodes'), 'OutlineCode')) {
    const id = txt(oc, 'FieldID'), name = txt(oc, 'Alias') || txt(oc, 'FieldName'); if (!id || !name) continue;
    const type = { actv_code_type_id: 9200 + OCT.size + 1, actv_short_len: 1, seq_num: OCT.size + 1, actv_code_type: name, proj_id: '', wbs_id: '', actv_code_type_scope: 'AS_Global' }, byValue = new Map<string, Record<string, any>>();
    for (const v of kidsOf(kid(oc, 'Values'), 'Value')) {
      const desc = txt(v, 'Description'); if (!desc) continue;
      const row: Record<string, any> = { actv_code_id: 9300 + ACV.length + 1, parent_actv_code_id: txt(v, 'ParentValueID'), actv_code_type_id: type.actv_code_type_id, actv_code_name: desc, short_name: txt(v, 'Value') || desc, seq_num: ACV.length + 1 }; // ASSUMED: a value's <Value> is its short code, <Description> its name
      byValue.set(txt(v, 'ValueID'), row); ACV.push(row); type.actv_short_len = Math.max(type.actv_short_len, desc.length);
    }
    for (const r of byValue.values()) r.parent_actv_code_id = byValue.has(r.parent_actv_code_id) ? byValue.get(r.parent_actv_code_id)!.actv_code_id : '';
    OCT.set(id, { type, byValue });
  }
  let sumAttrs = 0, resAttrs = 0, badCode = 0;
  const tasks = kidsOf(kid(P, 'Tasks'), 'Task').filter(t => txt(t, 'IsNull') !== '1');
  const parentAt: string[] = []; // outline level -> wbs id
  let baseline = 0, otherBaselines = 0, manualTasks = 0, recurringTasks = 0, splitTasks = 0;
  const leaf = new Set<string>();
  for (const t of tasks) {
    const lvl = txt(t, 'OutlineLevel') === '' ? 1 : +txt(t, 'OutlineLevel'), uid = txt(t, 'UID'); // level 0 = the project summary task (a falsy 0 must not become 1)
    if (lvl === 0) continue; // project summary task
    const parent = parentAt[lvl - 1] || 'W0';
    if (txt(t, 'Summary') === '1') { WBS.push({ wbs_id: 'W' + uid, proj_id: pid, proj_node_flag: 'N', wbs_short_name: txt(t, 'WBS') || txt(t, 'OutlineNumber') || uid, wbs_name: txt(t, 'Name'), parent_wbs_id: parent }); parentAt[lvl] = 'W' + uid; parentAt.length = lvl + 1; sumAttrs += kidsOf(t, 'ExtendedAttribute').length; continue; }
    leaf.add(uid);
    if (txt(t, 'Manual') === '1') manualTasks++;
    if (txt(t, 'Recurring') === '1') recurringTasks++;
    if (kid(t, 'SplitParts')) splitTasks++;
    for (const e of kidsOf(t, 'ExtendedAttribute')) {
      const fid = txt(e, 'FieldID'), v = txt(e, 'Value'), f = UDFT.get(fid), oc = OCT.get(fid); if (v === '') continue;
      if (f) {
        const kind = f.logical_data_type, row: Record<string, any> = { udf_type_id: f.udf_type_id, fk_id: uid, proj_id: pid, udf_date: '', udf_number: '', udf_text: '', udf_code_id: '' };
        if (kind === 'FT_FLOAT' && Number.isFinite(+v)) row.udf_number = String(+v); else if (kind !== 'FT_TEXT' && xerDate(v)) row.udf_date = xerDate(v); else row.udf_text = v;
        UDFV.push(row);
      }
      else if (oc) { const c = oc.byValue.get(v); if (c) TAK.push({ task_id: uid, actv_code_type_id: oc.type.actv_code_type_id, actv_code_id: c.actv_code_id, proj_id: pid }); else badCode++; }
    }
    const dur = hoursOf(txt(t, 'Duration'));
    const aS = xerDate(txt(t, 'ActualStart')), aF = xerDate(txt(t, 'ActualFinish'));
    const pct = aF ? 100 : Math.max(0, Math.min(100, +txt(t, 'PercentComplete') || 0));
    const rem = pct === 100 ? 0 : txt(t, 'RemainingDuration') ? Math.max(0, hoursOf(txt(t, 'RemainingDuration'))) : dur * (100 - pct) / 100;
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
      target_drtn_hr_cnt: dur, remain_drtn_hr_cnt: rem, phys_complete_pct: txt(t, 'PhysicalPercentComplete') || pct,
      msp_percent_complete: pct, msp_start: xerDate(txt(t, 'Start')), suspend_date: xerDate(txt(t, 'Stop')), resume_date: xerDate(txt(t, 'Resume')), act_start_date: aS, act_end_date: aF,
      target_start_date: bl ? xerDate(txt(bl, 'Start')) : '', target_end_date: bl ? xerDate(txt(bl, 'Finish')) : '',
      early_start_date: xerDate(txt(t, 'EarlyStart') || txt(t, 'Start')), early_end_date: xerDate(txt(t, 'EarlyFinish') || txt(t, 'Finish')), late_start_date: xerDate(txt(t, 'LateStart')), late_end_date: xerDate(txt(t, 'LateFinish')),
      total_float_hr_cnt: txt(t, 'TotalSlack') ? +txt(t, 'TotalSlack') / 600 : '', cstr_type: CSTR[ct] || '', cstr_date: CSTR[ct] ? xerDate(txt(t, 'ConstraintDate')) : '' });
    const note = txt(t, 'Notes');
    if (note) TASKMEMO.push({ memo_id: TASKMEMO.length + 1, memo_type_id: '1', proj_id: pid, task_id: uid, task_memo: note });
    for (const l of preds) {
      const fmt = +txt(l, 'LagFormat');
      // LinkLag is always in tenths of a minute whatever LagFormat shows; percent lags (19, 20) are not
      if (fmt === 19 || fmt === 20) unmapped.add('percent lag on a link into ' + txt(t, 'Name') + ' (read as 0)');
      PRED.push({ task_pred_id: PRED.length + 1, task_id: uid, pred_task_id: txt(l, 'PredecessorUID'), proj_id: pid, pred_proj_id: pid, pred_type: LINK[txt(l, 'Type')] || 'PR_FS', lag_hr_cnt: fmt === 19 || fmt === 20 ? 0 : (+txt(l, 'LinkLag') || 0) / 600 });
    }
  }
  const dropped = PRED.filter(r => !leaf.has(r.pred_task_id)).length;
  if (dropped) unmapped.add(dropped + ' link(s) to or from summary tasks');
  for (const r of kidsOf(kid(P, 'Resources'), 'Resource')) {
    if (!txt(r, 'Name')) continue;
    const rid = txt(r, 'UID');
    RSRC.push({ rsrc_id: rid, rsrc_short_name: txt(r, 'Initials') || txt(r, 'Name'), rsrc_name: txt(r, 'Name'), rsrc_type: txt(r, 'Type') === '0' ? 'RT_Mat' : txt(r, 'Type') === '2' ? 'RT_Equip' : 'RT_Labor', def_qty_per_hr: txt(r, 'MaxUnits') || '1' });
    const sr = +txt(r, 'StandardRate');
    if (Number.isFinite(sr) && sr > 0) RSRCRATE.push({ rsrc_rate_id: RSRCRATE.length + 1, rsrc_id: rid, cost_per_qty: String(sr) });
  }
  for (const a of kidsOf(kid(P, 'Assignments'), 'Assignment')) if (leaf.has(txt(a, 'TaskUID')) && RSRC.some(r => r.rsrc_id === txt(a, 'ResourceUID'))) TR.push({ taskrsrc_id: txt(a, 'UID'), task_id: txt(a, 'TaskUID'), proj_id: pid, rsrc_id: txt(a, 'ResourceUID'), target_qty_per_hr: txt(a, 'Units') || '1' });
  for (const r of kidsOf(kid(P, 'Resources'), 'Resource')) resAttrs += kidsOf(r, 'ExtendedAttribute').length;
  if (sumAttrs) unmapped.add(sumAttrs + ' extended attribute value(s) on summary tasks (user fields are read on activities only)');
  if (resAttrs) unmapped.add(resAttrs + ' extended attribute value(s) on resources');
  if (badCode) unmapped.add(badCode + ' outline code value(s) not in their code\'s value list (skipped)');
  if (otherBaselines) unmapped.add('baselines 1-10 on ' + otherBaselines + ' activities (only baseline 0 is read, as the baseline start / finish)');
  if (manualTasks) unmapped.add(manualTasks + ' manually scheduled task(s) (imported as auto-scheduled CPM activities)');
  if (recurringTasks) unmapped.add(recurringTasks + ' recurring task(s) (imported as standard activities without recurrence rule)');
  if (splitTasks) unmapped.add(splitTasks + ' split task(s) (imported as continuous durations)');
  void baseline;
  const px = { header: { raw: 'ERMHDR\tMSP XML\t\tProject\t\t\t\tMS Project XML\t', version: 'MSP XML ' + (txt(P, 'SaveVersion') || ''), date: '', kind: 'Project', user: '', db: '', dbName: '', product: 'MS Project XML', currency: txt(P, 'CurrencyCode') },
    tables: tables({ CALENDAR: CAL, PROJECT, SCHEDOPTIONS: SCHED, PROJWBS: WBS, RSRC, ...(RSRCRATE.length ? { RSRCRATE } : {}), TASK, TASKPRED: PRED.filter(r => leaf.has(r.pred_task_id)), TASKRSRC: TR, UDFTYPE: [...UDFT.values()], UDFVALUE: UDFV, ACTVTYPE: [...OCT.values()].map(o => o.type), ACTVCODE: ACV, TASKACTV: TAK, ...(TASKMEMO.length ? { MEMOTYPE: [{ memo_type_id: '1', memo_type: 'Notes' }], TASKMEMO } : {}) }) };
  return { px, unmapped: [...unmapped] };
}

export function mspxmlToProject(text: string, opts: Record<string, any> = {}): MspXmlProjectResult {
  const parsed = /<(?:ActualStart|ActualFinish|PercentComplete|PhysicalPercentComplete|RemainingDuration|Resume)\b/.test(text)
    ? engineApi.ioMspXmlParse(text)
    : mspxmlToTables(text);
  const { px, unmapped } = parsed?.px ? parsed : mspxmlToTables(text);
  const { project, meta }: { project: Record<string, any>; meta: Record<string, any> } = xerToProject(px, { targetIsBaseline: true, p6Exact: false, ...opts }) as any; // MSP baseline 0 rides in the planned dates; it is the baseline
  if (px.tables.TASK?.rows.some((t: Record<string, string>) => t.status_code !== 'TK_NotStart')) {
    project.mspProgress = true;
    presentMspProgress(project, meta, networkFromXer(px, { unit: 60000 }));
  }
  meta.source = 'MSP XML'; meta.unmapped = unmapped;
  for (const u of unmapped) meta.warnings.push('not mapped: ' + u);
  project.note = String(project.note || '').replace('Imported from XER', 'Imported from MS Project XML');
  const f49 = userFieldsExt(px, meta.taskIdMap || {});
  if (f49) project.ext = { ...(project.ext || {}), F49: f49 };
  return { project, meta, px };
}

// The user fields of the UDF tables as the F49 model: the code is the label made safe (letters, digits, _; a standard field name gets "_"), the type
// follows the UDF type, the values sit on the activity ID. A number field with text in it is skipped, as the Spider import does.
function userFieldsExt(px: { tables: Record<string, any> }, idOf: Record<string, any>): { fields: Record<string, any>[]; values: Record<string, Record<string, any>>; renames: Record<string, string> } | null {
  const T = (n: string): Record<string, any>[] => (px.tables[n] && px.tables[n].rows) || [], seen = new Set(STANDARD.map((s: string) => s.toLowerCase())), fields: Record<string, any>[] = [], by = new Map<any, Record<string, any>>(), values: Record<string, Record<string, any>> = {};
  for (const t of T('UDFTYPE')) {
    let code = t.udf_type_label.replace(/[^A-Za-z0-9_]/g, '_'); if (/^[^A-Za-z_]/.test(code)) code = 'F_' + code; while (seen.has(code.toLowerCase())) code += '_';
    seen.add(code.toLowerCase());
    const f = { code, name: t.udf_type_label, type: t.logical_data_type === 'FT_FLOAT' ? 'number' : /^FT_(START|END)/.test(t.logical_data_type) ? 'date' : 'text', options: [], byFormula: false, formula: '', sumToPhase: '', signal: false, monteCarlo: false, useInRisk: false, changeInTables: false };
    fields.push(f); by.set(t.udf_type_id, f);
  }
  for (const v of T('UDFVALUE')) {
    const f = by.get(v.udf_type_id), id = idOf[v.fk_id]; if (!f || id == null) continue;
    const raw = f.type === 'number' ? v.udf_number : f.type === 'date' ? v.udf_date.slice(0, 10) : v.udf_text; if (raw === '') continue;
    (values[id] = values[id] || {})[f.code] = f.type === 'number' ? Number(raw) : raw;
  }
  return fields.length ? { fields, values, renames: {} } : null;
}

// ------------------------------------------------------------ writer (inverse of mspxmlToTables)
//
//   writeMSPXML(px, { report })   px = { header, tables } (XER-shaped) -> MSPDI XML text (SaveVersion 14: Project 2010-2021)
//
// The subject project (export_flag Y, largest) becomes one MSP project: calendars with their weekly shifts and holiday /
// working exceptions, a summary task per WBS node (OutlineLevel = depth) with the activities beneath, durations and remaining
// durations in hours, status, actual dates and percent complete, links (FF 0 / FS 1 / SF 2 / SS 3, lag in tenths of a minute),
// constraints, resources and assignments, and the planned (target) dates as baseline 0. mspxmlToTables(writeMSPXML(px)) gives
// the schedule back: same activity IDs, WBS, durations, links, constraints, status and calendars.
// Conventions, so the round trip is exact: a leaf task's <WBS> holds its P6 activity ID (the reader takes the activity ID from
// it); a WBS summary's <WBS> holds the P6 WBS short name. MSP has no level-of-effort or WBS-summary activity type, no
// secondary constraint and no external (inter-project) links: those are written as plain tasks / left out and named in
// report.warnings ({ code, ids }). P6 'Start On' / 'Finish On' go out as Must Start On / Must Finish On. User fields and activity codes (UDF / ACTV
// tables) are written as ExtendedAttribute / OutlineCode (W-35): a field takes the next free slot of its kind (Text1-10, Number1-5, Start1-10, Finish1-10, Outline Code1-10);
// those that find none are named in the 'msp-udf' warning. ASSUMED (no real MS Project file with custom fields here): the FieldID of each slot (MS Project's field
// numbering, Text1 188743731 and Number1 188743767 are the sure ones), and a task's outline code value is the ValueID.
const ESC_XML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const X = (v: unknown): string => String(v).replace(/[&<>"]/g, c => ESC_XML[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const E = (n: string, v: unknown): string => (v == null || v === '' ? '' : '<' + n + '>' + X(v) + '</' + n + '>');
const mdate = (v: unknown): string => { const m = String(v || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/); return m ? m[1] + 'T' + m[2] + ':00' : (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) + 'T00:00:00' : ''); };
const mdur = (h: unknown): string => { const m = Math.max(0, Math.round((+(h as any) || 0) * 60)); return 'PT' + Math.floor(m / 60) + 'H' + (m % 60) + 'M0S'; };
const MSP_LINK: Record<string, number> = { PR_FF: 0, PR_FS: 1, PR_SF: 2, PR_SS: 3 };
const MSP_CSTR: Record<string, number> = { CS_ALAP: 1, CS_MANDSTART: 2, CS_MANDFIN: 3, CS_MSOA: 4, CS_MSOB: 5, CS_MEOA: 6, CS_MEOB: 7, CS_MSO: 2, CS_MEO: 3 };

// msp = export options (all default off / as before): links:false and resources:false leave those blocks out; manual writes the tasks as manually scheduled;
// deadline writes a Finish No Later Than constraint as the task Deadline (task stays As Soon As Possible); durFormat / lagFormat 5 = hours, 7 = days;
// minutesPerDay / minutesPerWeek / daysPerMonth are MS Project's conversion values; costs = { activity code: amount } written as the task Cost (F12 cost centre as total cost).
export function writeMSPXML(px: { header?: Record<string, any>; tables: Record<string, any> }, { report, msp = {} }: { report?: Record<string, any>; msp?: MspExportOptions } = {}): string {
  const T = (n: string): Record<string, any>[] => (px.tables[n] && px.tables[n].rows) || [];
  const warn = (code: string, ids: any[]): void => { if (report && ids.length) (report.warnings || (report.warnings = [])).push({ code, ids }); };
  const { proj } = projectSelection(px);
  if (!proj) throw new Error('no PROJECT row to write');
  const pid = proj.proj_id;
  const tasks = T('TASK').filter(t => t.proj_id === pid).slice().sort((a, b) => (+a.task_id || 0) - (+b.task_id || 0));
  const mine = new Set(tasks.map(t => t.task_id));
  const num = (v: unknown): number => { const n = parseFloat(String(v)); return Number.isFinite(n) ? n : 0; };

  // ---- calendars (those the project uses; one default when the file has none)
  const calRows = T('CALENDAR');
  const used = new Set(tasks.map(t => t.clndr_id).filter(Boolean)); if (proj.clndr_id) used.add(proj.clndr_id);
  let cals = calRows.filter(c => used.has(c.clndr_id));
  if (!cals.length) cals = [{ clndr_id: '1', clndr_name: 'Standard', day_hr_cnt: 8, clndr_data: '' }];
  const calUid = new Set(cals.map(c => String(c.clndr_id)));
  const defCal = String(calUid.has(String(proj.clndr_id)) ? proj.clndr_id : cals[0].clndr_id);
  const hpdOf = (c: Record<string, any>): number => num(c.day_hr_cnt) > 0 ? num(c.day_hr_cnt) : 8;
  const defHpd = hpdOf(cals.find(c => String(c.clndr_id) === defCal) || cals[0]);
  const durFmt = msp.durFormat === 5 ? 5 : 7, lagFmt = msp.lagFormat === 7 ? 7 : 5;
  const tt = (a: [string, string][]): string => a.map(([s, f]) => '<WorkingTime><FromTime>' + s + ':00</FromTime><ToTime>' + f + ':00</ToTime></WorkingTime>').join('');
  const calXml = cals.map(c => {
    const parts = calendarParts(c);
    const hpd = hpdOf(c), full = hpd >= 24;
    const week: Record<number, [string, string][]> = parts.hasDays ? parts.week : { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
    if (!parts.hasDays) for (let d = 2; d <= 6; d++) week[d] = full ? [['00:00', '00:00']] : [['08:00', '12:00'], ['13:00', '17:00']];
    const days = [1, 2, 3, 4, 5, 6, 7].map(d => '<WeekDay><DayType>' + d + '</DayType><DayWorking>' + (week[d].length ? 1 : 0) + '</DayWorking>' + (week[d].length ? '<WorkingTimes>' + tt(week[d]) + '</WorkingTimes>' : '') + '</WeekDay>').join('');
    const exc = parts.holidays.map((h: any) => '<Exception><EnteredByOccurrences>0</EnteredByOccurrences><TimePeriod><FromDate>' + h.date + 'T00:00:00</FromDate><ToDate>' + h.date + 'T23:59:00</ToDate></TimePeriod><Type>1</Type><DayWorking>' + (h.shifts.length ? 1 : 0) + '</DayWorking>' + (h.shifts.length ? '<WorkingTimes>' + tt(h.shifts) + '</WorkingTimes>' : '') + '</Exception>').join('');
    return '<Calendar><UID>' + X(c.clndr_id) + '</UID><Name>' + X(c.clndr_name || 'Calendar ' + c.clndr_id) + '</Name><IsBaseCalendar>1</IsBaseCalendar><WeekDays>' + days + '</WeekDays>' + (exc ? '<Exceptions>' + exc + '</Exceptions>' : '') + '</Calendar>';
  }).join('');

  // ---- UIDs: leaf tasks keep their numeric task_id when it is usable; WBS nodes and the rest take free numbers above them
  const uidOf: Record<string, number> = {}, taken = new Set<number>([0]);
  for (const t of tasks) { const n = /^\d+$/.test(String(t.task_id)) ? +t.task_id : 0; if (n > 0 && !taken.has(n)) { uidOf[t.task_id] = n; taken.add(n); } }
  let nextUid = Math.max(0, ...taken) + 1; const freeUid = (): number => { while (taken.has(nextUid)) nextUid++; taken.add(nextUid); return nextUid; };
  for (const t of tasks) if (uidOf[t.task_id] == null) uidOf[t.task_id] = freeUid();

  // ---- WBS tree -> summary tasks (project node = the level-0 summary, dropped by the reader)
  const wbs = T('PROJWBS').filter(w => w.proj_id === pid || !w.proj_id);
  const root = wbs.find(w => w.proj_node_flag === 'Y') || null;
  const kidsOfWbs: Record<string, Record<string, any>[]> = {}; for (const w of wbs) if (w !== root) (kidsOfWbs[w.parent_wbs_id || (root ? root.wbs_id : '')] || (kidsOfWbs[w.parent_wbs_id || (root ? root.wbs_id : '')] = [])).push(w);
  for (const k of Object.values(kidsOfWbs)) k.sort((a, b) => num(a.seq_num) - num(b.seq_num));
  const tasksBy: Record<string, Record<string, any>[]> = {}; const rootId = root ? root.wbs_id : '__root';
  const known = new Set(wbs.map(w => w.wbs_id));
  for (const t of tasks) (tasksBy[known.has(t.wbs_id) ? t.wbs_id : rootId] || (tasksBy[known.has(t.wbs_id) ? t.wbs_id : rootId] = [])).push(t);
  const pred: Record<string, Record<string, any>[]> = {}; for (const r of T('TASKPRED')) if (mine.has(r.task_id) && mine.has(r.pred_task_id)) (pred[r.task_id] || (pred[r.task_id] = [])).push(r);
  const extOnly = T('TASKPRED').filter(r => (mine.has(r.task_id) !== mine.has(r.pred_task_id)));
  if (extOnly.length) { const code = new Map(tasks.map(t => [t.task_id, t.task_code])); warn('msp-ext-links', [...new Set(extOnly.map(r => code.get(r.task_id) || code.get(r.pred_task_id) || r.task_id))]); }
  const loeIds = tasks.filter(t => t.task_type === 'TT_LOE' || t.task_type === 'TT_WBS').map(t => t.task_code); warn('msp-loe', loeIds);
  // ---- user fields and activity codes: only those a leaf task of this project carries
  const SLOTS: Record<string, [number, number, number]> = { Text: [10, 188743731, 3], Start: [10, 188743732, 3], Finish: [10, 188743733, 3], Number: [5, 188743767, 1] };
  const slotN: Record<string, number> = {}, lost: string[] = [], udf = new Map<string, { id: number; name: string; alias: string; kind: string }>(), occ = new Map<any, string[]>();
  const same = (a: unknown, b: unknown): boolean => String(a) === String(b), pid1 = (r: Record<string, any>): boolean => !r.proj_id || r.proj_id === pid;
  const vals = T('UDFVALUE').filter(v => mine.has(v.fk_id) && pid1(v));
  // Spider_Code (Spider help: MS Project export): the object code of every task in the first Text slot, so the codes survive a round trip. Off unless msp.spiderCode.
  if (msp.spiderCode) {
    slotN.Text = 1; udf.set('\u0000spider', { id: SLOTS.Text[1], name: 'Text1', alias: 'Spider_Code', kind: 'Text' });
    for (const t of tasks) if (t.task_code) { let arr = occ.get(t.task_id); if (!arr) { arr = []; occ.set(t.task_id, arr); } arr.push('<ExtendedAttribute><FieldID>' + SLOTS.Text[1] + '</FieldID>' + E('Value', t.task_code) + '</ExtendedAttribute>'); }
  }
  for (const u of T('UDFTYPE').filter(u => !u.table_name || u.table_name === 'TASK')) {
    if (!vals.some(v => same(v.udf_type_id, u.udf_type_id))) continue;
    const kind = /^FT_(INT|FLOAT|DOUBLE|MONEY)/.test(u.logical_data_type) ? 'Number' : u.logical_data_type === 'FT_START_DATE' ? 'Start' : u.logical_data_type === 'FT_END_DATE' ? 'Finish' : 'Text';
    const n = (slotN[kind] = (slotN[kind] || 0) + 1), [max, first, step] = SLOTS[kind], alias = u.udf_type_label || u.udf_type_name;
    if (n > max) { lost.push(alias); continue; }
    udf.set(String(u.udf_type_id), { id: first + step * (n - 1), name: kind + n, alias, kind });
  }
  const put = (task: any, xml: string): void => { let arr = occ.get(task); if (!arr) { arr = []; occ.set(task, arr); } arr.push(xml); };
  for (const v of vals) {
    const d = udf.get(String(v.udf_type_id)); if (!d) continue;
    const x = d.kind === 'Number' ? v.udf_number : d.kind === 'Text' ? v.udf_text || v.udf_number || v.udf_date : mdate(v.udf_date);
    if (x !== '' && x != null) put(v.fk_id, '<ExtendedAttribute><FieldID>' + d.id + '</FieldID>' + E('Value', x) + '</ExtendedAttribute>');
  }
  const actv = T('TASKACTV').filter(a => mine.has(a.task_id) && pid1(a)), codes = new Map<string, { id: number; name: string; alias: string; values: Record<string, any>[] }>();
  let ocN = 0;
  for (const t of T('ACTVTYPE').slice().sort((a, b) => num(a.seq_num) - num(b.seq_num))) {
    if (!actv.some(a => same(a.actv_code_type_id, t.actv_code_type_id))) continue;
    if (++ocN > 10) { lost.push(t.actv_code_type); continue; }
    codes.set(String(t.actv_code_type_id), { id: 188744000 + ocN - 1, name: 'Outline Code' + ocN, alias: t.actv_code_type, values: T('ACTVCODE').filter(c => same(c.actv_code_type_id, t.actv_code_type_id)) });
  }
  for (const a of actv) { const c = codes.get(String(a.actv_code_type_id)); if (c && c.values.some(v => same(v.actv_code_id, a.actv_code_id))) put(a.task_id, '<ExtendedAttribute><FieldID>' + c.id + '</FieldID>' + E('Value', a.actv_code_id) + '</ExtendedAttribute>'); }
  warn('msp-udf', lost);
  const defXml = (codes.size ? '<OutlineCodes>' + [...codes.values()].map(c => '<OutlineCode><FieldID>' + c.id + '</FieldID><FieldName>' + c.name + '</FieldName>' + E('Alias', c.alias) + '<Values>'
    + c.values.map(v => '<Value>' + E('ValueID', v.actv_code_id) + E('ParentValueID', v.parent_actv_code_id) + E('Value', v.short_name) + E('Description', v.actv_code_name || v.short_name) + '</Value>').join('') + '</Values></OutlineCode>').join('') + '</OutlineCodes>' : '')
    + (udf.size ? '<ExtendedAttributes>' + [...udf.values()].map(d => '<ExtendedAttribute><FieldID>' + d.id + '</FieldID><FieldName>' + d.name + '</FieldName>' + E('Alias', d.alias) + '</ExtendedAttribute>').join('') + '</ExtendedAttributes>' : '');
  const softCstr = tasks.filter(t => t.cstr_type === 'CS_MSO' || t.cstr_type === 'CS_MEO' || t.cstr_type2).map(t => t.task_code); warn('msp-constraint', softCstr);

  // Lags: P6 holds hours on its lag calendar (predecessor / successor / 24 h / project default); MS Project (and this reader) count a
  // link's lag on the successor's calendar. The same number of working days is written, in successor-calendar hours.
  const hpdById: Record<string, number> = {}; for (const c of cals) hpdById[String(c.clndr_id)] = hpdOf(c);
  const hpdFor = (id: unknown): number => hpdById[String(id)] || defHpd;
  const lagRule = (T('SCHEDOPTIONS').find(o => o.proj_id === pid) || T('SCHEDOPTIONS')[0] || {}).sched_calendar_on_relationship_lag || 'rcal_Successor';
  const taskById: Record<string, Record<string, any>> = {}; for (const t of tasks) taskById[t.task_id] = t;
  const lagHours = (r: Record<string, any>, succ: Record<string, any>): number => {
    const h = lagRule === 'rcal_Predecessor' ? hpdFor((taskById[r.pred_task_id] || {}).clndr_id) : lagRule === 'rcal_24hr' ? 24 : lagRule === 'rcal_Project' ? hpdFor(proj.clndr_id) : hpdFor(succ.clndr_id);
    return num(r.lag_hr_cnt) / h * hpdFor(succ.clndr_id);
  };
  const notesByTask: Record<string, string[]> = {};
  for (const m of T('TASKMEMO')) {
    const body = String(m.task_memo || '').trim();
    if (m.task_id && body) (notesByTask[m.task_id] || (notesByTask[m.task_id] = [])).push(body);
  }
  const rateByRsrc: Record<string, string> = {};
  for (const rr of T('RSRCRATE')) {
    if (rr.rsrc_id && num(rr.cost_per_qty) > 0 && !rateByRsrc[rr.rsrc_id]) rateByRsrc[rr.rsrc_id] = String(rr.cost_per_qty);
  }
  let seqId = 0;
  const out: string[] = [];
  const taskXml = (t: Record<string, any>, level: number, outline: string): string => {
    const mile = t.task_type === 'TT_Mile' || t.task_type === 'TT_FinMile';
    const tgt = num(t.target_drtn_hr_cnt), rem = t.status_code === 'TK_Complete' ? 0 : (t.remain_drtn_hr_cnt === '' || t.remain_drtn_hr_cnt == null ? tgt : num(t.remain_drtn_hr_cnt));
    let durationPercent: number | null = t.phys_complete_pct !== '' && t.phys_complete_pct != null ? num(t.phys_complete_pct) : null;
    if (t.status_code === 'TK_Complete') durationPercent = 100;
    else if (durationPercent == null || (t.status_code === 'TK_Active' && durationPercent === 0)) durationPercent = t.status_code === 'TK_Active' && tgt > 0 ? Math.max(1, Math.round(100 * (1 - rem / tgt))) : 0;
    if (t.status_code === 'TK_NotStart') durationPercent = 0;
    const pct = t.phys_complete_pct !== '' && t.phys_complete_pct != null ? num(t.phys_complete_pct) : durationPercent;
    const imported = t.msp_percent_complete !== '' && t.msp_percent_complete != null;
    if (imported) durationPercent = num(t.msp_percent_complete);
    const es = t.msp_start || t.early_start_date || t.restart_date || t.target_start_date, ef = t.early_end_date || t.reend_date || t.target_end_date;
    const aS = t.act_start_date || (!imported && t.status_code !== 'TK_NotStart' ? proj.last_recalc_date : ''), aF = t.act_end_date || (!imported && t.status_code === 'TK_Complete' ? ef : '');
    let cs: number | undefined = MSP_CSTR[t.cstr_type];
    const asDeadline = msp.deadline && t.cstr_type === 'CS_MEOB'; if (asDeadline) cs = undefined;
    const links = msp.links === false ? '' : (pred[t.task_id] || []).map(r => '<PredecessorLink><PredecessorUID>' + uidOf[r.pred_task_id] + '</PredecessorUID><Type>' + (MSP_LINK[r.pred_type] ?? 1) + '</Type><CrossProject>0</CrossProject><LinkLag>' + Math.round(lagHours(r, t) * 600) + '</LinkLag><LagFormat>' + lagFmt + '</LagFormat></PredecessorLink>').join('');
    const bl = t.target_start_date || t.target_end_date ? '<Baseline><Number>0</Number>' + E('Start', mdate(t.target_start_date)) + E('Finish', mdate(t.target_end_date)) + '</Baseline>' : '';
    return '<Task>' + E('UID', uidOf[t.task_id]) + E('ID', ++seqId) + E('Name', t.task_name || t.task_code) + (msp.manual ? '<Manual>1</Manual>' : '') + '<Type>0</Type><IsNull>0</IsNull>' + E('WBS', t.task_code) + E('OutlineNumber', outline) + E('OutlineLevel', level)
      + E('Start', mdate(es)) + E('Finish', mdate(ef)) + E('Duration', mdur(mile ? 0 : tgt)) + (msp.manual ? E('ManualStart', mdate(es)) + E('ManualFinish', mdate(ef)) + E('ManualDuration', mdur(mile ? 0 : tgt)) : '') + '<DurationFormat>' + durFmt + '</DurationFormat><Milestone>' + (mile ? 1 : 0) + '</Milestone><Summary>0</Summary>'
      + E('EarlyStart', mdate(t.early_start_date)) + E('EarlyFinish', mdate(t.early_end_date)) + E('LateStart', mdate(t.late_start_date)) + E('LateFinish', mdate(t.late_end_date))
      + (t.total_float_hr_cnt !== '' && t.total_float_hr_cnt != null ? '<TotalSlack>' + Math.round(num(t.total_float_hr_cnt) * 600) + '</TotalSlack>' : '')
      + '<PercentComplete>' + durationPercent + '</PercentComplete>' + E('ActualStart', mdate(aS)) + E('ActualFinish', mdate(aF)) + E('Stop', mdate(t.suspend_date)) + E('Resume', mdate(t.resume_date)) + E('RemainingDuration', mdur(mile ? 0 : rem))
      + '<ConstraintType>' + (cs != null ? cs : 0) + '</ConstraintType>' + (calUid.has(String(t.clndr_id)) ? '<CalendarUID>' + X(t.clndr_id) + '</CalendarUID>' : '') + (cs != null && cs !== 1 ? E('ConstraintDate', mdate(t.cstr_date)) : '') + (asDeadline ? E('Deadline', mdate(t.cstr_date)) : '')
      + (msp.costs && msp.costs[t.task_code] != null ? E('Cost', Math.round(num(msp.costs[t.task_code]) * 100)) : '') // MSPDI keeps a cost in hundredths of the currency unit
      + '<PhysicalPercentComplete>' + pct + '</PhysicalPercentComplete>' + links + (occ.get(t.task_id) || []).join('') + bl + (notesByTask[t.task_id] ? E('Notes', notesByTask[t.task_id].join('\n')) : '') + '</Task>';
  };
  const emit = (w: Record<string, any> | null, level: number, outline: string): void => { // summary task for the WBS node, its activities, then its child nodes
    const isRoot = w === root || w === null;
    const name = isRoot ? (proj.proj_short_name || 'Project') : w.wbs_name || w.wbs_short_name;
    const uid = isRoot ? 0 : freeUid();
    out.push('<Task>' + E('UID', uid) + E('ID', ++seqId) + E('Name', name) + '<Type>0</Type><IsNull>0</IsNull>' + (isRoot ? '' : E('WBS', w.wbs_short_name || w.wbs_name)) + E('OutlineNumber', outline || '0') + E('OutlineLevel', level) + '<Milestone>0</Milestone><Summary>1</Summary></Task>');
    let n = 0;
    for (const t of tasksBy[isRoot ? rootId : w.wbs_id] || []) out.push(taskXml(t, level + 1, (outline ? outline + '.' : '') + (++n)));
    for (const c of kidsOfWbs[isRoot ? rootId : w.wbs_id] || []) emit(c, level + 1, (outline ? outline + '.' : '') + (++n));
  };
  emit(root, 0, '');
  // activities in a WBS node the tree does not reach (orphaned parents) are appended under the project node
  const reached = new Set<string>(); { const walk = (id: string): void => { reached.add(id); for (const c of kidsOfWbs[id] || []) walk(c.wbs_id); }; walk(rootId); }
  const orphans = tasks.filter(t => !reached.has(known.has(t.wbs_id) ? t.wbs_id : rootId));
  let on = 0; for (const t of orphans) out.push(taskXml(t, 1, 'x' + (++on)));

  // ---- resources and assignments
  const asg = T('TASKRSRC').filter(x => mine.has(x.task_id) && x.rsrc_id);
  const rids = [...new Set(asg.map(x => x.rsrc_id))];
  const rsrc = T('RSRC').filter(r => rids.includes(r.rsrc_id));
  const resXml = msp.resources === false ? '' : rsrc.map((r, i) => '<Resource>' + E('UID', r.rsrc_id) + E('ID', i + 1) + E('Name', r.rsrc_name || r.rsrc_short_name) + '<Type>' + (r.rsrc_type === 'RT_Mat' ? 0 : r.rsrc_type === 'RT_Equip' ? 2 : 1) + '</Type>' + E('Initials', r.rsrc_short_name) + E('MaxUnits', r.def_qty_per_hr || 1) + (rateByRsrc[r.rsrc_id] ? E('StandardRate', rateByRsrc[r.rsrc_id]) : '') + '</Resource>').join('');
  const known2 = new Set(rsrc.map(r => r.rsrc_id));
  const asgXml = msp.resources === false ? '' : asg.filter(x => known2.has(x.rsrc_id)).map((x, i) => '<Assignment>' + E('UID', x.taskrsrc_id || i + 1) + E('TaskUID', uidOf[x.task_id]) + E('ResourceUID', x.rsrc_id) + E('Units', x.target_qty_per_hr || 1) + '</Assignment>').join('');

  const cur = (px.header && px.header.currency) || '';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Project xmlns="http://schemas.microsoft.com/project"><SaveVersion>14</SaveVersion>'
    + E('Name', proj.proj_short_name || 'Project') + E('Title', proj.proj_short_name || 'Project') + '<ScheduleFromStart>1</ScheduleFromStart>' + E('StartDate', mdate(proj.plan_start_date)) + E('FinishDate', mdate(proj.scd_end_date || proj.plan_end_date))
    + (/^[A-Z]{3}$/.test(cur) ? E('CurrencyCode', cur) : '') + E('CalendarUID', defCal) + '<DefaultStartTime>08:00:00</DefaultStartTime><DefaultFinishTime>17:00:00</DefaultFinishTime><MinutesPerDay>' + (msp.minutesPerDay || Math.round(defHpd * 60)) + '</MinutesPerDay><MinutesPerWeek>' + (msp.minutesPerWeek || Math.round(defHpd * 60 * 5)) + '</MinutesPerWeek><DaysPerMonth>' + (msp.daysPerMonth || 20) + '</DaysPerMonth>'
    + E('StatusDate', mdate(proj.last_recalc_date)) + E('CurrentDate', mdate(proj.last_recalc_date));
  return head + defXml + '<Calendars>' + calXml + '</Calendars><Tasks>' + out.join('') + '</Tasks>' + (resXml ? '<Resources>' + resXml + '</Resources>' : '') + (asgXml ? '<Assignments>' + asgXml + '</Assignments>' : '') + '</Project>';
}
