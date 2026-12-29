// Classic Layout .xer import / export for the AIRL scheduling engine.
//
//   parseXER(text)                 -> { header, tables }          generic, lossless
//   xerToProject(textOrParsed, o)  -> { project, meta }           engine project model
//   projectToXER(project, res, o)  -> string                      hardened toXER
//   writeBackXER(xer, project, o)  -> string                      status, actuals, calendars, options (F03)
//   roundTrip(text, o)             -> diff report
//   decodeXERBytes(bytes)          -> string (utf-8 → cp1252 / cp1251 / gb18030 fallback)
//
// Engine model recap (see engine.js buildConstruction / buildFromRcpsp):
// durations and lags are INTEGER WORKING DAYS on a day grid; calendars are
// weekly 7-bool patterns plus per-day exceptions (holidays / working days).
// Day 0 = the earliest of plan start, data date and any actual/early start so
// every date in the file has a non-negative index; project.dataDate is the
// index of PROJECT.last_recalc_date. P6 constraints, status/actuals/remaining
// duration and LOE flags map onto the engine's optional activity fields
// (a.cstr, a.status, a.actStart, a.actFinish, a.remain, a.kind); P6's own
// dates and the raw values stay in `meta` for comparison.
import { makeCalendar, toXER, wdBetween, solveCPM } from '../engine/engine.js';
import { engineApi } from '../engine/engineApi.js';
import { drivingSet } from '../analysis/timecost/crash.js';
import { buildP6Exact, p6Of, p6Day, p6Stamp as p6ExactStamp } from '../analysis/p6dates/p6dates.ts';
import { projectSelection, readSchedOptions, xerVersionInfo, XER_MIN, XER_MAX } from './schedOptions.ts';
import { fieldsFromRow, taskPatch } from './p6TaskFields.ts';
import { applyP6Aliases } from './p6Alias.ts';
import { longestPath } from '../analysis/parity/timeCpm.js';
import { checkDataDate, dataDateWarning } from '../analysis/progress/dataDate.ts';
import { deriveDemand } from './assignments.ts';
import { bestEffort } from '../util/safe.ts';

// ------------------------------------------------------------ encoding
export function decodeXERBytesWithInfo(bytes, encoding) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const countBad = (s) => (s.match(/\uFFFD/g) || []).length;
  if (encoding) {
    const text = new TextDecoder(encoding).decode(u8);
    return { text, encoding, fallback: false, replacementChars: countBad(text) };
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(u8);
    return { text, encoding: 'utf-8', fallback: false, replacementChars: 0 };
  } catch (e) { bestEffort('xer utf-8 probe')(e); }
  const dec = (enc) => { try { return new TextDecoder(enc).decode(u8); } catch (_) { return null; } };
  const c1252 = dec('windows-1252'), c1251 = dec('windows-1251'), gb = dec('gb18030');
  const bad = (s) => (s.match(/[\uFFFD\u0080-\u009F]/g) || []).length;
  const cyr = c1251 ? (c1251.match(/[\u0400-\u04FF]/g) || []).length : 0;
  const latRun = c1252 ? (c1252.match(/[\u00C0-\u00FF]{4,}/g) || []).length : 0;
  // cp1251: Cyrillic words decode as runs of accented Latin under cp1252 (rare in real text)
  if (c1251 && cyr >= 8 && latRun >= 2 && bad(c1251) <= bad(c1252)) return { text: c1251, encoding: 'windows-1251', fallback: true, replacementChars: countBad(c1251) };
  // gb18030: only when cp1252 shows many C1/undefined bytes and GB gives CJK
  if (gb && c1252 && bad(c1252) > 8 && (gb.match(/[\u4E00-\u9FFF]/g) || []).length >= 4) return { text: gb, encoding: 'gb18030', fallback: true, replacementChars: countBad(gb) };
  if (c1252) return { text: c1252, encoding: 'windows-1252', fallback: true, replacementChars: countBad(c1252) };
  if (c1251) return { text: c1251, encoding: 'windows-1251', fallback: true, replacementChars: countBad(c1251) };
  const text = new TextDecoder('utf-8').decode(u8);
  return { text, encoding: 'utf-8-lossy', fallback: true, replacementChars: countBad(text) };
}
export function decodeXERBytes(bytes, encoding) {
  return decodeXERBytesWithInfo(bytes, encoding).text;
}

const KNOWN_XER_TABLES_JS = new Set([
  'CURRTYPE', 'FINTMPL', 'NONWORK', 'OBS', 'UDFTTYPE', 'UDFTYPE', 'ACCOUNT', 'MEMOTYPE',
  'PROJWBS', 'PROJECT', 'CALENDAR', 'SCHEDOPTIONS', 'RSRC', 'RSRCRATE', 'RSRCCURVDATA',
  'ACTVTYPE', 'ACTVCODE', 'TASK', 'TASKPRED', 'TASKRSRC', 'TASKACTV', 'TASKMEMO',
  'TASKFIN', 'TRSRCFIN', 'PROJCOST', 'WBSMEMO', 'UDFVALUE', 'FINDATES', 'PHASE',
  'ROLE', 'ROLERATE', 'RSRCROLE',
]);
const KNOWN_XER_COLS_JS = {
  PROJECT: new Set(['proj_id', 'fy_start_month_num', 'rsrc_self_add_flag', 'allow_complete_flag', 'rsrc_multi_assign_flag', 'checkout_flag', 'project_flag', 'step_complete_flag', 'cost_qty_recalc_flag', 'batch_sum_flag', 'name_sep_char', 'def_complete_pct_type', 'proj_short_name', 'acct_id', 'orig_proj_id', 'source_proj_id', 'base_type_id', 'clndr_id', 'sum_base_proj_id', 'task_code_base', 'task_code_step', 'priority_num', 'wbs_max_sum_level', 'strgy_priority_num', 'last_checksum', 'critical_drtn_hr_cnt', 'def_cost_per_qty', 'last_recalc_date', 'plan_start_date', 'plan_end_date', 'scd_end_date', 'add_date', 'last_tasksum_date', 'fcst_start_date', 'def_duration_type', 'task_code_prefix', 'guid', 'def_qty_type', 'add_by_name', 'web_local_root_path', 'proj_url', 'def_rate_type', 'add_act_remain_flag', 'act_this_per_link_flag', 'def_task_type', 'act_pct_link_flag', 'critical_path_type', 'task_code_prefix_flag', 'def_rollup_dates_flag', 'use_project_baseline_flag', 'rem_target_link_flag', 'reset_planned_flag', 'allow_neg_act_flag', 'sum_assign_level', 'last_fin_dates_id', 'fintmpl_id', 'last_baseline_update_date', 'cr_external_key', 'apply_actuals_date', 'location_id', 'loaded_scope_level', 'export_flag', 'new_fin_dates_id', 'baselines_to_export', 'baseline_names_to_export', 'next_data_date', 'close_period_flag', 'sum_refresh_date', 'trsrcsum_loaded', 'sumtask_loaded']),
  TASK: new Set(['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'phys_complete_pct', 'rev_fdbk_flag', 'est_wt', 'lock_plan_flag', 'auto_compute_act_flag', 'complete_pct_type', 'task_type', 'duration_type', 'status_code', 'task_code', 'task_name', 'rsrc_id', 'total_float_hr_cnt', 'free_float_hr_cnt', 'remain_drtn_hr_cnt', 'act_work_qty', 'remain_work_qty', 'target_work_qty', 'target_drtn_hr_cnt', 'target_equip_qty', 'act_equip_qty', 'remain_equip_qty', 'cstr_date', 'act_start_date', 'act_end_date', 'late_start_date', 'late_end_date', 'expect_end_date', 'early_start_date', 'early_end_date', 'restart_date', 'reend_date', 'target_start_date', 'target_end_date', 'rem_late_start_date', 'rem_late_end_date', 'cstr_type', 'priority_type', 'suspend_date', 'resume_date', 'float_path', 'float_path_order', 'guid', 'tmpl_guid', 'cstr_date2', 'cstr_type2', 'driving_path_flag', 'act_this_per_work_qty', 'act_this_per_equip_qty', 'external_early_start_date', 'external_late_end_date', 'create_date', 'update_date', 'create_user', 'update_user', 'location_id', 'crt_path_num']),
  CALENDAR: new Set(['clndr_id', 'default_flag', 'clndr_name', 'proj_id', 'base_clndr_id', 'last_chng_date', 'clndr_type', 'day_hr_cnt', 'week_hr_cnt', 'month_hr_cnt', 'year_hr_cnt', 'rsrc_private', 'clndr_data']),
  TASKPRED: new Set(['task_pred_id', 'task_id', 'pred_task_id', 'proj_id', 'pred_proj_id', 'pred_type', 'lag_hr_cnt', 'comments', 'float_path', 'aref', 'arls']),
  PROJWBS: new Set(['wbs_id', 'proj_id', 'obs_id', 'seq_num', 'est_wt', 'proj_node_flag', 'sum_data_flag', 'status_code', 'wbs_short_name', 'wbs_name', 'phase_id', 'parent_wbs_id', 'ev_user_pct', 'ev_etc_user_value', 'orig_cost', 'indep_remain_total_cost', 'ann_dscnt_rate_pct', 'dscnt_period_type', 'indep_remain_work_qty', 'anticip_start_date', 'anticip_end_date', 'ev_compute_type', 'ev_etc_compute_type', 'guid', 'tmpl_guid', 'plan_open_state']),
};

function xerDiagnosticsFallback(text) {
  const s = String(text || '').replace(/^\uFEFF/, '');
  const lines = s.split(/\r?\n/);
  let hasEnd = false, cur = null;
  const tables = [];
  for (const raw of lines) {
    if (!raw) continue;
    if (raw === '%E') { hasEnd = true; break; }
    if (raw.startsWith('%T\t')) { cur = { name: raw.slice(3).trim(), fields: [], rows: [] }; tables.push(cur); }
    else if (raw.startsWith('%F\t') && cur) cur.fields = raw.slice(3).split('\t').map(f => f.trim());
    else if (raw.startsWith('%R\t') && cur) cur.rows.push(raw.slice(3).split('\t'));
  }
  const diags = [];
  const hasTbl = (n) => tables.some(t => t.name === n);
  if (!hasEnd) diags.push({ severity: 'warning', code: 'XER_MISSING_END_MARKER', table: null, rowIndex: null, message: 'XER file is missing the trailing %E end marker (file may be truncated).', repairable: true, suggestion: 'Re-export the schedule from Classic Layout (File -> Export -> Primavera PM XER) and confirm the export completes.' });
  if (!hasTbl('CALENDAR')) diags.push({ severity: 'warning', code: 'XER_MISSING_CALENDAR_TABLE', table: 'CALENDAR', rowIndex: null, message: 'XER file has no CALENDAR table; a default 5-day 8h/day calendar will be assumed.', repairable: false, suggestion: 'Review and assign project calendars in Calendars (F05) after import, or re-export with calendars included.' });
  for (const t of tables) {
    if (!KNOWN_XER_TABLES_JS.has(t.name)) {
      diags.push({ severity: 'info', code: 'XER_UNKNOWN_TABLE_PRESERVED', table: t.name, rowIndex: null, message: `Unknown table ${t.name} (${t.rows.length} row(s)) preserved verbatim.`, repairable: false, suggestion: 'No action needed: unknown P6 tables are kept intact when you export back to XER.' });
    } else if (KNOWN_XER_COLS_JS[t.name]) {
      const unk = t.fields.filter(f => f && !KNOWN_XER_COLS_JS[t.name].has(f));
      if (unk.length) {
        const sample = unk.slice(0, 5).join(', ') + (unk.length > 5 ? ` (+${unk.length - 5} more)` : '');
        diags.push({ severity: 'info', code: 'XER_UNKNOWN_COLUMN_PRESERVED', table: t.name, rowIndex: null, message: `Table ${t.name} has ${unk.length} unknown field(s) preserved verbatim: ${sample}.`, repairable: false, suggestion: 'Extra fields are kept on XER round-trip; map any custom data to User Fields (F49) if you need to edit or filter it.' });
      }
    }
    if (t.fields.length > 1) {
      let shortCount = 0, firstShort = null;
      for (let i = 0; i < t.rows.length; i++) if (t.rows[i].length < t.fields.length) { shortCount++; if (firstShort == null) firstShort = i; }
      if (shortCount) diags.push({ severity: 'warning', code: 'XER_TRUNCATED_ROW', table: t.name, rowIndex: firstShort, message: `Table ${t.name} has ${shortCount} row(s) with fewer columns than its %F header (possible truncation).`, repairable: true, suggestion: 'Missing trailing columns were read as blank; check the last activities in Gantt or re-export the XER.' });
    }
  }
  return diags;
}

// ------------------------------------------------------------ generic parser
function parseXERJs(text) {
  const s = String(text);
  if (s.charCodeAt(0) === 0xFEFF) return parseXERJs(s.slice(1));
  const lines = s.split(/\r?\n/);
  if (!lines.length || !lines[0].startsWith('ERMHDR')) throw new Error('not an XER file (missing ERMHDR)');
  const h = lines[0].split('\t');
  const header = { raw: lines[0], version: h[1] || '', date: h[2] || '', kind: h[3] || '', user: h[4] || '', db: h[5] || '', dbName: h[6] || '', product: h[7] || '', currency: h[8] || '' };
  const tables = Object.create(null); // QA-01: names come from the file; a plain {} lets %T __proto__ reach Object.prototype
  let cur = null;
  for (let i = 1; i < lines.length; i++) {
    const L = lines[i];
    if (!L) continue;
    const tag = L.slice(0, 2);
    if (tag === '%T') { const name = L.slice(3).trim(); cur = tables[name] || (tables[name] = { fields: [], rows: [] }); }
    else if (tag === '%F') { if (cur) cur.fields = L.slice(3).split('\t').map(f => f.trim()); }
    else if (tag === '%R') {
      if (!cur) continue;
      const v = L.slice(3).split('\t'), row = Object.create(null);
      for (let k = 0; k < cur.fields.length; k++) row[cur.fields[k]] = k >= v.length ? '' : v[k].includes('""') ? v[k].replace(/""/g, '"') : v[k]; // P6 writes every " as ""
      cur.rows.push(row);
    } else if (tag === '%E') break;
  }
  return { header, tables };
}
export function parseXER(text) {
  return engineApi.parseXer(text, parseXERJs);
}

// ------------------------------------------------------------ helpers
const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
// the day-grid capacity of a P6 resource: the largest rate-table limit, else the default units, whole units and at least 1
const rsrcCap = (r, rateMax) => Math.max(1, Math.round(rateMax || num(r.def_qty_per_hr, 0) || 1));
const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => d ? d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) : null;
const isoDT = (d) => d ? isoDate(d) + 'T' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()) : null;

// P6 dates: 'YYYY-MM-DD HH:MM[:SS]'; Spider: 'YY-MM-DD HH:MM:SS'. Parsed as UTC wall-clock.
export function parseP6Date(v) {
  if (!v) return null;
  const m = String(v).trim().match(/^(\d{2,4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!m) return null;
  let y = parseInt(m[1], 10); if (m[1].length <= 2) y += y < 70 ? 2000 : 1900;
  return new Date(Date.UTC(y, parseInt(m[2], 10) - 1, parseInt(m[3], 10), num(m[4]), num(m[5]), num(m[6])));
}
const dayIndex = (d, day0) => d && day0 ? Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - day0.getTime()) / 86400000) : null;
// Excel/P6 serial (days since 1899-12-30)
const serialToDate = (n) => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);

// clndr_data: '(0||CalendarData()((0||DaysOfWeek()((0||1()())(0||2()((0||0(s|08:00|f|17:00)())))…))(0||Exceptions()(…))))'
// day 1 = Sunday … 7 = Saturday. A day with at least one shift is a work day.
export function parseCalendarData(blob) {
  const s = String(blob || '');
  const week = [1, 1, 1, 1, 1, 0, 0]; // Mon-first default
  let shiftHours = null, hasDays = false;
  const dow = s.indexOf('DaysOfWeek');
  const exc = s.indexOf('Exceptions');
  const dowBlock = dow >= 0 ? s.slice(dow, exc >= 0 && exc > dow ? exc : undefined) : '';
  const shiftRe = /\((?:s\|(\d{1,2}):(\d{2})\|f\|(\d{1,2}):(\d{2})|f\|(\d{1,2}):(\d{2})\|s\|(\d{1,2}):(\d{2}))\)/g;
  if (dowBlock) {
    hasDays = true;
    const starts = [];
    for (let d = 1; d <= 7; d++) { const i = dowBlock.indexOf('(0||' + d + '()('); starts.push(i); }
    for (let d = 1; d <= 7; d++) {
      const i = starts[d - 1]; if (i < 0) { week[(d + 5) % 7] = 0; continue; }
      let j = dowBlock.length;
      for (let e = d + 1; e <= 7; e++) if (starts[e - 1] > i) { j = Math.min(j, starts[e - 1]); }
      const slice = dowBlock.slice(i, j);
      let hrs = 0, m; shiftRe.lastIndex = 0;
      while ((m = shiftRe.exec(slice))) {
        const sh = m[1] != null ? num(m[1]) + num(m[2]) / 60 : num(m[7]) + num(m[8]) / 60;
        const fh = m[1] != null ? num(m[3]) + num(m[4]) / 60 : num(m[5]) + num(m[6]) / 60;
        let h = fh - sh; if (h <= 0) h += 24; hrs += h;
      }
      week[(d + 5) % 7] = hrs > 0 ? 1 : 0; // P6 1=Sun → Mon-first index 6, 2=Mon → 0
      if (hrs > 0) shiftHours = shiftHours == null ? hrs : Math.max(shiftHours, hrs);
    }
  }
  // exceptions: (0||n(d|serial)(shifts…)) — with shifts = working exception, without = non-working
  const exceptions = [];
  if (exc >= 0) {
    const excBlock = s.slice(exc);
    const re = /\(d\|(\d+)\)/g; let m; const hits = [];
    while ((m = re.exec(excBlock))) hits.push({ serial: num(m[1]), at: m.index + m[0].length });
    hits.forEach((h, i) => {
      const seg = excBlock.slice(h.at, i + 1 < hits.length ? hits[i + 1].at : undefined);
      exceptions.push({ date: isoDate(serialToDate(h.serial)), working: /s\|\d{1,2}:\d{2}/.test(seg) });
    });
  }
  return { week, hasDays, shiftHours, exceptions };
}

const CSTR = { CS_MSO: 'Start On', CS_MSOA: 'Start On or After', CS_MSOB: 'Start On or Before', CS_MEO: 'Finish On', CS_MEOA: 'Finish On or After', CS_MEOB: 'Finish On or Before', CS_ALAP: 'As Late As Possible', CS_MANDSTART: 'Mandatory Start', CS_MANDFIN: 'Mandatory Finish' };
// P6 cstr_type -> engine constraint type (verified on the client fixtures: CS_MSO, CS_MEO,
// CS_MSOA, CS_MSOB, CS_MEOB, CS_ALAP, CS_MANDSTART present; cstr_type2 always empty).
// NB: CS_MSO is "Start On" (soft, = SNET+SNLT); the MANDATORY codes are CS_MANDSTART / CS_MANDFIN.
export const CSTR_ENGINE = { CS_MSO: 'SO', CS_MEO: 'FO', CS_MSOA: 'SNET', CS_MEOA: 'FNET', CS_MSOB: 'SNLT', CS_MEOB: 'FNLT', CS_ALAP: 'ALAP', CS_MANDSTART: 'MSO', CS_MANDFIN: 'MFO' };
const CSTR_P6 = Object.fromEntries(Object.entries(CSTR_ENGINE).map(([p6, e]) => [e, p6]));
const FINISH_CSTR = { FO: 1, FNET: 1, FNLT: 1, MFO: 1 };
const STATUS_ENGINE = { TK_NotStart: 'NotStart', TK_Active: 'Active', TK_Complete: 'Complete' };
// exclusive finish index: a finish stamped after midnight occupies that day -> next day boundary
const finishIndex = (d, day0) => { if (!d || !day0) return null; const i = dayIndex(d, day0); return d.getUTCHours() + d.getUTCMinutes() > 0 ? i + 1 : i; };

// first non-empty value among alternative column names (older / other writers name some fields differently)
const pick = (row, ...names) => { for (const n of names) if (row[n] != null && row[n] !== '') return row[n]; return ''; };

// PROJWBS rows -> pathOf(wbs_id): the short names below the project node, joined with ' / ' (the day grid's a.wbs)
function wbsPather(rows) {
  const wbsById = {}; for (const w of rows) wbsById[w.wbs_id] = w;
  const wbsPath = {};
  const pathOf = (id, depth = 0) => {
    if (!id || !wbsById[id] || depth > 64) return '';
    if (wbsPath[id] != null) return wbsPath[id];
    const w = wbsById[id];
    if (w.proj_node_flag === 'Y') return (wbsPath[id] = '');
    const parent = pathOf(w.parent_wbs_id, depth + 1);
    const seg = (w.wbs_short_name || w.wbs_name || String(id)).trim();
    return (wbsPath[id] = parent ? parent + ' / ' + seg : seg);
  };
  return pathOf;
}

// ------------------------------------------------------------ importer
// One PROJCOST row becomes one expense line. Budgeted cost is target_cost when the file has it, otherwise units x price.
function expenseFromRow(x) {
  const units = num(x.target_qty, 0), price = num(x.cost_per_qty, 0);
  const hasBudget = x.target_cost !== '' && x.target_cost != null;
  const budgeted = hasBudget ? num(x.target_cost, 0) : +((units * price).toFixed(6));
  const actual = num(x.act_cost, 0);
  const hasRem = x.remain_cost !== '' && x.remain_cost != null;
  return {
    id: String(x.cost_item_id || ''), item: x.cost_name || '', category: x.cost_type_id || '', accrual: x.cost_load_type || 'CL_Uniform',
    units, price, budgeted, budgetedTyped: hasBudget, actual, remaining: hasRem ? num(x.remain_cost, 0) : +((budgeted - actual).toFixed(6)), remainingTyped: hasRem,
    vendor: x.vendor_name || '', auto: x.auto_compute_act_flag === 'Y', acct: x.acct_id || '', doc: x.po_number || '', uom: x.qty_name || '',
    actUnits: num(x.act_units, 0), remainUnits: num(x.remain_units, 0),
  };
}

export function xerToProject(textOrParsed, opts = {}) {
  const px = typeof textOrParsed === 'string' ? parseXER(textOrParsed) : textOrParsed;
  const T = (n) => (px.tables[n] && px.tables[n].rows) || [];
  const warnings = [];
  const warn = (m) => warnings.push(m);
  const encInfo = opts.encodingInfo || null;
  if (encInfo && encInfo.fallback) {
    warn(`File was not valid UTF-8; decoded using ${encInfo.encoding}` + (encInfo.replacementChars ? ` (${encInfo.replacementChars} unrecognized character(s) replaced)` : ''));
  }
  let diagnostics = [];
  if (typeof textOrParsed === 'string') {
    const rv = engineApi.validateXer(textOrParsed);
    diagnostics = rv && rv.ok && Array.isArray(rv.diagnostics) ? rv.diagnostics : xerDiagnosticsFallback(textOrParsed);
    const surfaceCodes = new Set(['XER_MISSING_END_MARKER', 'XER_TRUNCATED_ROW', 'XER_MISSING_CALENDAR_TABLE', 'XER_UNKNOWN_TABLE_PRESERVED', 'XER_UNKNOWN_COLUMN_PRESERVED']);
    for (const d of diagnostics) {
      if (surfaceCodes.has(d.code)) warn(d.message);
    }
  }

  // ---- project selection
  const projRows = T('PROJECT');
  const taskRows = T('TASK');
  const taskCountBy = {}; for (const t of taskRows) taskCountBy[t.proj_id] = (taskCountBy[t.proj_id] || 0) + 1;
  const projects = projRows.map(p => ({ id: p.proj_id, shortName: p.proj_short_name, exportFlag: p.export_flag, tasks: taskCountBy[p.proj_id] || 0, planStart: isoDT(parseP6Date(p.plan_start_date)), dataDate: isoDT(parseP6Date(p.last_recalc_date)) }));
  // Subject = PROJECT.export_flag 'Y' with tasks (largest when several). Every other project is an external-link stub (or a
  // baseline copy): its tasks are never counted or scored; links to them are carried on project.extLinks (below).
  const sel = projectSelection(px, opts.projId);
  const proj = sel.proj;
  if (!proj) throw new Error('XER has no PROJECT row');
  const PID = proj.proj_id;
  const otherSubjects = sel.subjects.filter(p => p.proj_id !== PID);
  if (projRows.length > 1) {
    warn('file holds ' + projRows.length + ' projects; imported "' + proj.proj_short_name + '" (' + (taskCountBy[PID] || 0) + ' tasks)'
      + (sel.stubs.length ? '; ' + sel.stubs.length + ' other project(s) are external-link stubs or baselines, kept for external relationships and not scored' : ''));
  }
  if (otherSubjects.length && opts.projId == null) warn(otherSubjects.length + ' other project(s) are also flagged for export (export_flag Y) and were not imported: ' + otherSubjects.map(p => '"' + (p.proj_short_name || p.proj_id) + '" (' + (taskCountBy[p.proj_id] || 0) + ' tasks)').join(', ') + '; pick one in the import preview to open it instead');
  // P6 version from ERMHDR: warn outside the supported schema range
  const hdr = xerVersionInfo(px.header);
  if (hdr.supported === false) warn('XER written by P6 v' + hdr.version + ', outside the supported v' + XER_MIN + '–v' + XER_MAX + ' range; missing tables or fields are tolerated but check the result against P6');
  else if (hdr.supported == null && !hdr.textual && px.header.raw) warn('XER header carries no readable P6 version; assuming a v' + XER_MIN + '–v' + XER_MAX + ' layout');
  const myTasks = taskRows.filter(t => t.proj_id === PID);
  // task_id -> its TASK row (the first one, as myTasks.find gave): the per-link and per-assignment lookups were a scan of every task each
  const myTaskById = new Map(); for (const t of myTasks) if (!myTaskById.has(t.task_id)) myTaskById.set(t.task_id, t);
  if (!myTasks.length) warn('project "' + proj.proj_short_name + '" has no TASK rows');

  // ---- dates. Day 0 = earliest of plan start, data date, and every actual /
  // early start in the file, so actuals before the data date get non-negative
  // indices; project.dataDate = index of last_recalc_date (P6's forward pass
  // starts there). opts.day0 / opts.day0From:'dataDate'|'planStart' override.
  const planStart = parseP6Date(proj.plan_start_date);
  const dataDate = parseP6Date(proj.last_recalc_date) || parseP6Date(proj.last_schedule_date);
  const earliest = myTasks.flatMap(t => [parseP6Date(t.act_start_date), parseP6Date(t.early_start_date), parseP6Date(t.target_start_date)]).filter(Boolean).sort((a, b) => a - b)[0] || null;
  let d0src;
  if (opts.day0) d0src = parseP6Date(opts.day0);
  else if (opts.day0From === 'planStart') d0src = planStart || dataDate;
  else if (opts.day0From === 'dataDate') d0src = dataDate || planStart;
  else d0src = [planStart, dataDate, earliest].filter(Boolean).sort((a, b) => a - b)[0];
  d0src = d0src || new Date(Date.UTC(2024, 0, 1));
  const day0 = new Date(Date.UTC(d0src.getUTCFullYear(), d0src.getUTCMonth(), d0src.getUTCDate()));
  if (earliest && dayIndex(earliest, day0) < 0) warn('some activities start before day 0 (' + isoDate(day0) + '); their indices are clamped to 0');
  const day0Weekday = (day0.getUTCDay() + 6) % 7; // Mon=0
  const dataDateIdx = dataDate ? Math.max(0, dayIndex(dataDate, day0)) : 0;

  // ---- calendars (weekly pattern + exception days mapped onto the day grid below)
  const schedOpt = T('SCHEDOPTIONS').find(r => r.proj_id === PID) || T('SCHEDOPTIONS')[0] || {};
  const lagCalRule = schedOpt.sched_calendar_on_relationship_lag || 'rcal_Successor';
  const calRowsAll = T('CALENDAR');
  const usedCal = new Set(myTasks.map(t => t.clndr_id));
  if (proj.clndr_id) usedCal.add(proj.clndr_id);
  const calInfo = {}; // clndr_id -> {id,name,hoursPerDay,week,exceptionsCount}
  for (const c of calRowsAll) {
    const cd = parseCalendarData(c.clndr_data);
    let hpd = num(c.day_hr_cnt, 0);
    if (!(hpd > 0)) hpd = cd.shiftHours || 8;
    calInfo[c.clndr_id] = { id: 'C' + c.clndr_id, p6Id: c.clndr_id, name: c.clndr_name || ('Calendar ' + c.clndr_id), hoursPerDay: hpd, week: cd.week, exceptionsCount: cd.exceptions.length, exceptions: cd.exceptions, type: c.clndr_type || '', hasDays: cd.hasDays };
  }
  for (const id of usedCal) if (id && !calInfo[id]) { calInfo[id] = { id: 'C' + id, p6Id: id, name: 'Missing calendar ' + id, hoursPerDay: 8, week: [1, 1, 1, 1, 1, 0, 0], exceptionsCount: 0, exceptions: [], type: '', hasDays: false }; warn('calendar ' + id + ' referenced but not in CALENDAR table; assumed 5×8'); }
  let defaultCalP6 = proj.clndr_id && calInfo[proj.clndr_id] ? proj.clndr_id : null;
  if (!defaultCalP6) { // most used by tasks, else first
    const cnt = {}; for (const t of myTasks) if (t.clndr_id) cnt[t.clndr_id] = (cnt[t.clndr_id] || 0) + 1; // a TASK table without clndr_id (older / partial export) counts nothing
    defaultCalP6 = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0] || Object.keys(calInfo)[0] || null;
  }
  if (!defaultCalP6 || !calInfo[defaultCalP6]) { calInfo['0'] = { id: 'C0', p6Id: '0', name: 'Default 5×8', hoursPerDay: 8, week: [1, 1, 1, 1, 1, 0, 0], exceptionsCount: 0, exceptions: [], hasDays: false }; defaultCalP6 = '0'; }
  const calId = (p6) => (calInfo[p6] ? calInfo[p6].id : calInfo[defaultCalP6].id);
  const hpdOf = (p6) => (calInfo[p6] ? calInfo[p6].hoursPerDay : calInfo[defaultCalP6].hoursPerDay);
  const noData = Object.values(calInfo).filter(c => usedCal.has(c.p6Id) && !c.hasDays && !/^Missing calendar/.test(c.name));
  if (noData.length) warn(noData.length + ' calendar(s) have no readable working-time data (clndr_data empty or in an unknown layout): ' + noData.slice(0, 3).map(c => c.name).join(', ') + (noData.length > 3 ? ', …' : '') + '; assumed a Mon–Fri week at ' + noData[0].hoursPerDay + ' h/day');
  const excTotal = Object.values(calInfo).filter(c => usedCal.has(c.p6Id)).reduce((s, c) => s + c.exceptionsCount, 0);
  if (excTotal) warn(excTotal + ' calendar exception days (holidays / working exceptions) applied to the engine calendars (also listed in meta.calendars)');

  // ---- WBS
  const wbsRows = T('PROJWBS').filter(w => w.proj_id === PID || !w.proj_id);
  const pathOf = wbsPather(wbsRows);
  const wbs = wbsRows.map(w => ({ id: w.wbs_id, parent: w.parent_wbs_id || null, code: w.wbs_short_name || '', name: w.wbs_name || '', path: pathOf(w.wbs_id), isProjectNode: w.proj_node_flag === 'Y', seq: num(w.seq_num) }));
  // the project node's own name (P6 shows it above the tree); the writer puts it back, the diff checks it
  const wbsRootName = ((wbs.find(w => w.isProjectNode) || {}).name || '').trim();
  // code path -> WBS name: a.wbs stays the short-code path, the agent resolves a #mention of the name through this map
  const wbsNames = {}; for (const w of wbs) if (w.path && w.name.trim() && wbsNames[w.path] == null) wbsNames[w.path] = w.name.trim();
  const obsById = {};
  for (const o of T('OBS')) if (o.obs_id) obsById[o.obs_id] = pick(o, 'obs_name', 'obs_descr') || o.obs_short_name || '';
  const wbsObs = {}, wbsObsId = {};
  for (const w of wbsRows) {
    if (!w.obs_id) continue;
    const path = pathOf(w.wbs_id);
    wbsObsId[path] = String(w.obs_id);
    if (path && obsById[w.obs_id]) wbsObs[path] = obsById[w.obs_id];
  }
  // the WBS tree in P6 order (siblings by seq_num, then code): the Gantt, navigator and tables group in this order, not by the TASK rows
  const wbsKids = {}; for (const w of wbs) (wbsKids[w.parent] ??= []).push(w);
  const wbsIds = new Set(wbs.map(w => w.id)), wbsOrder = [], seenWbs = new Set(), seenPath = new Set();
  const walkWbs = (w, depth) => {
    if (seenWbs.has(w.id) || depth > 64) return; seenWbs.add(w.id);
    if (w.path && !seenPath.has(w.path)) { seenPath.add(w.path); wbsOrder.push(w.path); }
    for (const k of (wbsKids[w.id] || []).sort((a, b) => a.seq - b.seq || a.code.localeCompare(b.code))) walkWbs(k, depth + 1);
  };
  for (const w of wbs.filter(w => !w.parent || !wbsIds.has(w.parent)).sort((a, b) => a.seq - b.seq || a.code.localeCompare(b.code))) walkWbs(w, 0);

  // ---- resources
  const rsrcById = {}; for (const r of T('RSRC')) rsrcById[r.rsrc_id] = r;
  const rateMax = {}; for (const rr of T('RSRCRATE')) { const q = num(rr.max_qty_per_hr, 0); if (q > 0) rateMax[rr.rsrc_id] = Math.max(rateMax[rr.rsrc_id] || 0, q); }
  const rateCost = {}; for (const rr of T('RSRCRATE')) { const c = num(rr.cost_per_qty, 0); if (c > 0 && rateCost[rr.rsrc_id] == null) rateCost[rr.rsrc_id] = c; }
  const taskIdSet = new Set(myTasks.map(t => t.task_id));
  const trByTask = {}; const usedRsrc = new Set();
  for (const x of T('TASKRSRC')) {
    if (!taskIdSet.has(x.task_id) || (!x.rsrc_id && !x.role_id)) continue;
    (trByTask[x.task_id] || (trByTask[x.task_id] = [])).push(x);
    if (x.rsrc_id) usedRsrc.add(x.rsrc_id);
  }
  const PALETTE = ['#3E7CB1', '#2F6B4F', '#C88A2D', '#7D5BA6', '#B5473F', '#2E8B8B', '#8A6D3B', '#5B5BA6'];
  const rsrcIdMap = {}; const usedRids = new Set();
  const resources = [];
  const rsrcList = [...usedRsrc].map(id => rsrcById[id] || { rsrc_id: id, rsrc_short_name: 'R' + id, rsrc_name: 'Resource ' + id, rsrc_type: 'RT_Labor' });
  rsrcList.sort((a, b) => num(a.rsrc_seq_num) - num(b.rsrc_seq_num) || String(a.rsrc_short_name).localeCompare(String(b.rsrc_short_name)));
  rsrcList.forEach((r, i) => {
    let rid = (r.rsrc_short_name || r.rsrc_name || 'R' + r.rsrc_id).trim() || 'R' + r.rsrc_id;
    if (usedRids.has(rid)) { let k = 2; while (usedRids.has(rid + '~' + k)) k++; rid = rid + '~' + k; }
    usedRids.add(rid); rsrcIdMap[r.rsrc_id] = rid;
    const cap = rsrcCap(r, rateMax[r.rsrc_id]);
    const hpd = hpdOf(r.clndr_id) || 8;
    resources.push({ id: rid, name: r.rsrc_name || rid, cap, rate: Math.round((rateCost[r.rsrc_id] || 0) * hpd), color: PALETTE[i % PALETTE.length], p6Id: r.rsrc_id, type: r.rsrc_type || '', ...(r.role_id ? { role: String(r.role_id) } : {}), ...(num(r.def_qty_per_hr, 0) > 0 ? { def_qty_per_hr: num(r.def_qty_per_hr, 0) } : {}) });
  });

  // ---- baseline: another project of the file that is this project's baseline (PROJECT.sum_base_proj_id, else a copy whose
  // orig_proj_id names it). Its task dates, matched by task_code, become a.blStart / a.blFinish (day grid, finish exclusive).
  // Without a baseline project the planned (target) dates stay on a.tgtStart / a.tgtFinish; opts.targetIsBaseline (MS Project
  // XML: its baseline 0 is carried as planned dates) promotes them to the baseline.
  let baseProj = null, baseAmbiguous = false;
  {
    const others = projRows.filter(p => p.proj_id !== PID && (taskCountBy[p.proj_id] || 0) > 0);
    baseProj = others.find(p => proj.sum_base_proj_id && String(p.proj_id) === String(proj.sum_base_proj_id)) || null;
    if (!baseProj) { const cs = others.filter(p => p.orig_proj_id && String(p.orig_proj_id) === String(PID)); baseProj = cs[0] || null; baseAmbiguous = cs.length > 1; }
  }
  const codeOfRow = (t) => (t.task_code || ('T' + t.task_id)).trim() || ('T' + t.task_id);
  const blByCode = {};
  if (baseProj) for (const t of taskRows) if (t.proj_id === baseProj.proj_id) blByCode[codeOfRow(t)] = t;
  const blDate = (r, fin) => (fin ? parseP6Date(r.act_end_date) || parseP6Date(r.reend_date) || parseP6Date(r.early_end_date) || parseP6Date(r.target_end_date)
    : parseP6Date(r.act_start_date) || parseP6Date(r.restart_date) || parseP6Date(r.early_start_date) || parseP6Date(r.target_start_date));
  const baseInfo = { source: 'none', projId: baseProj ? baseProj.proj_id : null, shortName: baseProj ? baseProj.proj_short_name || '' : '', dataDate: baseProj ? isoDT(parseP6Date(baseProj.last_recalc_date)) : null, matched: 0, unmatched: 0, clamped: 0, targets: 0, ambiguous: baseAmbiguous };
  let blLatest = null, tgtLatest = null;

  // ---- activities
  const ids = new Set(); const idOf = {}; const activities = []; const actuals = {}; const constraints = []; const p6Dates = {}; const byStatus = {}; const byType = {}; const p6Raw = {};
  const dupCodes = [], unknownCstr = [];
  myTasks.sort((a, b) => num(a.task_id) - num(b.task_id));
  for (const t of myTasks) {
    let id = (t.task_code || ('T' + t.task_id)).trim() || ('T' + t.task_id);
    if (ids.has(id)) { let k = 2; while (ids.has(id + '~' + k)) k++; dupCodes.push(id); id = id + '~' + k; }
    ids.add(id); idOf[t.task_id] = id;
    const hpd = hpdOf(t.clndr_id);
    const isMile = t.task_type === 'TT_Mile' || t.task_type === 'TT_FinMile';
    const dur = isMile ? 0 : Math.max(0, Math.round(num(t.target_drtn_hr_cnt, 0) / hpd));
    const remainDays = isMile ? 0 : Math.max(0, Math.round(num(t.remain_drtn_hr_cnt, 0) / hpd));
    const act = { id, name: t.task_name || id, dur, preds: [], req: {}, cal: calId(t.clndr_id), crash: null, wbs: pathOf(t.wbs_id), p6: { taskId: t.task_id, type: t.task_type, status: t.status_code, wbsId: t.wbs_id, phys: t.phys_complete_pct === '' || t.phys_complete_pct == null ? null : num(t.phys_complete_pct, 0), target: isMile ? 0 : num(t.target_drtn_hr_cnt, 0), remain: isMile ? 0 : num(t.remain_drtn_hr_cnt, 0), pctType: t.complete_pct_type || null } };
    Object.assign(act, fieldsFromRow(t, (raw) => { const d = parseP6Date(raw); return d ? dayIndex(d, day0) : null; })); // kept after the p6 bag is stripped (P6BP-140, 143)
    activities.push(act);
    byStatus[t.status_code || '?'] = (byStatus[t.status_code || '?'] || 0) + 1;
    byType[t.task_type || '?'] = (byType[t.task_type || '?'] || 0) + 1;
    if (t.task_type === 'TT_LOE' || t.task_type === 'TT_WBS') act.kind = 'LOE';
    const aS = parseP6Date(t.act_start_date), aF = parseP6Date(t.act_end_date);
    if (aS || aF || (t.status_code && t.status_code !== 'TK_NotStart')) actuals[id] = { actStart: isoDT(aS), actFinish: isoDT(aF), remainDays, pct: num(t.phys_complete_pct, 0), status: t.status_code };
    // status / actuals -> engine fields (Complete: frozen at actuals; Active: start frozen, `remain` working days left)
    const st = STATUS_ENGINE[t.status_code];
    if (st === 'Complete' || st === 'Active') {
      act.status = st;
      act.actStart = Math.max(0, aS ? dayIndex(aS, day0) : dataDateIdx);
      if (st === 'Complete') { const fi = aF ? finishIndex(aF, day0) : null; act.actFinish = isMile ? act.actStart : Math.max(act.actStart, fi != null ? fi : act.actStart + dur); }
      else act.remain = remainDays;
    } else if (st === 'NotStart' && !isMile && num(t.remain_drtn_hr_cnt, 0) > 0 && remainDays !== dur) {
      act.dur = remainDays; // P6 schedules not-started work with its REMAINING duration (differs from planned after expected-finish edits)
    }
    // constraints (primary + secondary) -> a.cstr / a.cstr2 on the day grid
    const cstrOf = (type, dateStr) => {
      const et = CSTR_ENGINE[type]; if (!et) return null;
      const d = parseP6Date(dateStr);
      if (et !== 'ALAP' && !d) return null;
      const finishKind = et === 'FO' || et === 'FNET' || et === 'FNLT' || et === 'MFO';
      return { type: et, day: d ? Math.max(0, finishKind && !isMile ? finishIndex(d, day0) : dayIndex(d, day0)) : 0, p6: type };
    };
    // constraint fields: P6 writes cstr_type / cstr_date (primary) and cstr_type2 / cstr_date2 (secondary, P6 8+). Other writers
    // use constraint_type / constraint_date or a numbered primary (cstr_type1); absent columns simply mean no constraint.
    const cT1 = pick(t, 'cstr_type', 'cstr_type1', 'constraint_type'), cD1 = pick(t, 'cstr_date', 'cstr_date1', 'constraint_date'), cT2 = pick(t, 'cstr_type2'), cD2 = pick(t, 'cstr_date2');
    if (cT1) { constraints.push({ id, type: cT1, label: CSTR[cT1] || cT1, date: isoDT(parseP6Date(cD1)) }); const c = cstrOf(cT1, cD1); if (c) act.cstr = c; else unknownCstr.push(cT1); }
    if (cT2) { constraints.push({ id, type: cT2, label: CSTR[cT2] || cT2, date: isoDT(parseP6Date(cD2)), secondary: true }); const c = cstrOf(cT2, cD2); if (c) act.cstr2 = c; else unknownCstr.push(cT2); }
    // planned (target) dates: carried as additive day-grid fields; a real baseline project overrides them below
    const tS = parseP6Date(t.target_start_date), tF = parseP6Date(t.target_end_date);
    if (tS) act.tgtStart = Math.max(0, dayIndex(tS, day0));
    if (tF) act.tgtFinish = isMile ? (act.tgtStart != null ? act.tgtStart : Math.max(0, dayIndex(tF, day0))) : Math.max(act.tgtStart || 0, finishIndex(tF, day0));
    if (tS || tF) baseInfo.targets++;
    if (tF && (!tgtLatest || tF > tgtLatest)) tgtLatest = tF;
    if (baseProj) {
      const br = blByCode[codeOfRow(t)];
      if (!br) baseInfo.unmatched++;
      else {
        const bs = blDate(br, false), bf = blDate(br, true);
        if (bs || bf) {
          baseInfo.matched++;
          if (bs) { const i = dayIndex(bs, day0); if (i < 0) baseInfo.clamped++; act.blStart = Math.max(0, i); }
          if (bf) { const i = isMile ? dayIndex(bf, day0) : finishIndex(bf, day0); if (i < 0) baseInfo.clamped++; act.blFinish = isMile ? (act.blStart != null ? act.blStart : Math.max(0, i)) : Math.max(act.blStart || 0, i); if (!blLatest || bf > blLatest) blLatest = bf; }
        }
      }
    } else if (opts.targetIsBaseline) {
      if (act.tgtStart != null) act.blStart = act.tgtStart;
      if (act.tgtFinish != null) act.blFinish = act.tgtFinish;
    }
    const ES = parseP6Date(t.early_start_date), EF = parseP6Date(t.early_end_date), LS = parseP6Date(t.late_start_date), LF = parseP6Date(t.late_end_date);
    // FEAT-04: every P6 date of the row with its hours (display only: show / hide P6 dates); the engine never reads them
    p6Raw[id] = { ES, EF, LS, LF, AS: aS, AF: aF, RS: parseP6Date(t.restart_date), RF: parseP6Date(t.reend_date), TS: tS, TE: tF };
    p6Dates[id] = { ES: isoDT(ES), EF: isoDT(EF), LS: isoDT(LS), LF: isoDT(LF), ESd: dayIndex(ES, day0), EFd: dayIndex(EF, day0), LSd: dayIndex(LS, day0), LFd: dayIndex(LF, day0), TF_days: t.total_float_hr_cnt === '' || t.total_float_hr_cnt == null ? null : Math.round(num(t.total_float_hr_cnt) / hpd), driving: t.driving_path_flag === 'Y' };
  }
  if (dupCodes.length) warn(dupCodes.length + ' duplicate task_code(s) suffixed with ~n: ' + dupCodes.slice(0, 5).join(', '));
  const actById = {}; for (const a of activities) actById[a.id] = a;
  let fracUnits = 0; const actCostOf = {};
  // FEAT-04 slice: durations and lags that are not whole days on their calendar are rounded to the day grid; count them so the import says so
  const subDay = { durations: 0, lags: 0 };
  const offGrid = (h, hpd) => { const d = h / hpd; return Math.abs(d - Math.round(d)) > 1e-6; };
  for (const t of myTasks) if (t.task_type !== 'TT_Mile' && t.task_type !== 'TT_FinMile' && num(t.target_drtn_hr_cnt, 0) > 0 && offGrid(num(t.target_drtn_hr_cnt, 0), hpdOf(t.clndr_id))) subDay.durations++;

  // resource demand: one a.asg row per TASKRSRC; a.req is still the summed whole-unit view the engine reads (deriveDemand)
  for (const [tid, list] of Object.entries(trByTask)) {
    const a = actById[idOf[tid]]; if (!a) continue;
    const task = myTaskById.get(tid);
    const hpd = hpdOf(task?.clndr_id);
    const asg = [];
    for (const x of list) {
      const rid = x.rsrc_id ? (rsrcIdMap[x.rsrc_id] || '') : '';
      const role = x.role_id ? String(x.role_id) : '';
      if (!rid && !role) continue;
      let u = num(x.target_qty_per_hr, 0);
      if (!(u > 0)) { const q = num(x.target_qty, 0); if (q > 0 && a.dur > 0) u = q / (a.dur * hpd); }
      const s = parseP6Date(x.target_start_date), f = parseP6Date(x.target_end_date);
      const lagH = num(x.target_lag_drtn_hr_cnt, num(x.lag_drtn_hr_cnt, 0));
      asg.push({
        rsrc: rid, role, unitsPerDay: u > 0 ? u : 0, rate0: u > 0 ? u : 0,
        lag: lagH ? Math.round(lagH / (hpd || 8)) : 0,
        start: s ? dayIndex(s, day0) : null, finish: f ? finishIndex(f, day0) : null,
        budgeted: x.target_qty !== '' && x.target_qty != null ? num(x.target_qty) : null,
        actual: +((num(x.act_reg_qty, 0) + num(x.act_ot_qty, 0)).toFixed(6)),
        remaining: x.remain_qty !== '' && x.remain_qty != null ? num(x.remain_qty) : null,
      });
    }
    if (asg.length) a.asg = asg;
    const d = deriveDemand(asg);
    a.req = d.req;
    if (d.reqRaw) a.reqRaw = d.reqRaw;
    fracUnits += d.frac;
    if (task && task.rsrc_id && rsrcIdMap[task.rsrc_id]) a.primary = rsrcIdMap[task.rsrc_id];
    // FEAT-07: actual cost and quantity to the data date (TASKRSRC act_reg / act_ot), read as ACWP (source 'import')
    let ac = 0, acSeen = false;
    for (const x of list) {
      const c = num(x.act_reg_cost, 0) + num(x.act_ot_cost, 0), q = num(x.act_reg_qty, 0) + num(x.act_ot_qty, 0), rid = rsrcIdMap[x.rsrc_id];
      if (c) { ac += c; acSeen = true; }
      if (q && rid) (a.actQty || (a.actQty = {}))[rid] = +(((a.actQty && a.actQty[rid]) || 0) + q).toFixed(6);
    }
    if (acSeen) actCostOf[a.id] = (actCostOf[a.id] || 0) + ac;
  }
  for (const x of T('PROJCOST')) {
    const a = actById[idOf[x.task_id]]; if (!a) continue;
    const line = expenseFromRow(x);
    if (!line.id) line.id = 'e' + ((a.exp && a.exp.length) || 0);
    (a.exp || (a.exp = [])).push(line);
    const c = num(x.act_cost, 0); if (c) actCostOf[a.id] = (actCostOf[a.id] || 0) + c;
  }
  let acTotal = 0;
  for (const [id, c] of Object.entries(actCostOf)) if (c > 0) { actById[id].actCost = +c.toFixed(6); acTotal += c; }
  const acCount = Object.values(actCostOf).filter(c => c > 0).length;
  if (fracUnits) warn(fracUnits + ' resource assignment(s) with fractional units (e.g. 0.5 or 1.5): levelling uses whole units, cost and export keep the P6 value (a.reqRaw)');
  if (acCount) warn('actual cost read for ' + acCount + ' activities (TASKRSRC act_reg_cost + act_ot_cost, PROJCOST act_cost): ' + (+acTotal.toFixed(2)) + ' to the data date, used as ACWP');

  // FEAT-06: notebooks (TASKMEMO, topic from MEMOTYPE, HTML to text) -> activity notes (ext.U04); steps (TASKPROC) -> a.steps
  const memoTopic = {}; for (const m of T('MEMOTYPE')) memoTopic[m.memo_type_id] = m.memo_type || '';
  const notes = {}; let nMemo = 0;
  const memoAt = (dataDate || day0).getTime();
  for (const m of T('TASKMEMO')) {
    const id = taskIdSet.has(m.task_id) ? idOf[m.task_id] : null; if (!id) continue;
    const body = memoText(m.task_memo), head = (memoTopic[m.memo_type_id] || '').trim();
    const text = (head ? head + (body ? '\n' + body : '') : body).slice(0, 2000); if (!text) continue;
    const upd = parseP6Date(m.update_date);
    (notes[id] || (notes[id] = [])).push({ id: 'p6' + (m.memo_id || nMemo), at: upd ? upd.getTime() : memoAt, text, by: 'P6', src: 'P6' });
    nMemo++;
  }
  let nSteps = 0;
  const procBy = {}; for (const r of T('TASKPROC')) if (taskIdSet.has(r.task_id) && idOf[r.task_id]) (procBy[r.task_id] || (procBy[r.task_id] = [])).push(r);
  for (const [tid, rows] of Object.entries(procBy)) {
    rows.sort((x, y) => num(x.seq_num) - num(y.seq_num) || num(x.proc_id) - num(y.proc_id));
    actById[idOf[tid]].steps = rows.map(r => ({ name: r.proc_name || '', weight: r.proc_wt === '' || r.proc_wt == null ? 1 : num(r.proc_wt, 0), pct: r.complete_flag === 'Y' ? 100 : Math.max(0, Math.min(100, num(r.complete_pct, 0))) }));
    nSteps += rows.length;
  }
  if (nMemo) warn(nMemo + ' activity notebook(s) (TASKMEMO) imported as activity notes');
  if (nSteps) warn(nSteps + ' activity step(s) (TASKPROC) imported on ' + Object.keys(procBy).length + ' activities: physical % can be derived from the weighted steps');

  // ---- relationships
  let unresolved = 0, external = 0, externalOut = 0, links = 0, leads = 0, duplicates = 0;
  const seenLink = new Set();
  // Relationships whose other end sits in another project of the file (an external-link stub): not part of the network, but
  // carried on project.extLinks (+ the stub rows on project.extStubs) so an export writes them back.
  const extLinks = [], extStubs = { projects: {}, tasks: {}, wbs: {} };
  const taskById = {}; for (const t of taskRows) taskById[t.task_id] = t;
  const projById = {}; for (const p of projRows) projById[p.proj_id] = p;
  const wbsAll = {}; for (const w of T('PROJWBS')) wbsAll[w.wbs_id] = w;
  const keepStub = (p, dir) => {
    const mineId = dir === 'in' ? p.task_id : p.pred_task_id, extTaskId = dir === 'in' ? p.pred_task_id : p.task_id;
    const extTask = taskById[extTaskId] || null;
    const extProjId = (dir === 'in' ? p.pred_proj_id : p.proj_id) || (extTask && extTask.proj_id) || '';
    if (!extProjId || extProjId === PID) return false;
    const lagCal = lagCalRule === 'rcal_Predecessor' ? (dir === 'in' ? extTask?.clndr_id : myTaskById.get(mineId)?.clndr_id) : lagCalRule === 'rcal_24hr' ? null : lagCalRule === 'rcal_Project' ? proj.clndr_id : (dir === 'in' ? myTaskById.get(mineId)?.clndr_id : extTask?.clndr_id);
    const hpd = lagCal === null ? 24 : hpdOf(lagCal);
    extLinks.push({ act: idOf[mineId], dir, type: (p.pred_type || 'PR_FS').replace(/^PR_/, ''), lagHr: num(p.lag_hr_cnt, 0), lag: Math.round(num(p.lag_hr_cnt, 0) / hpd), extTask: extTaskId, extCode: extTask ? extTask.task_code || '' : '', extName: extTask ? extTask.task_name || '' : '', extProj: extProjId, extProjName: (projById[extProjId] && projById[extProjId].proj_short_name) || '', row: { ...p } });
    if (projById[extProjId]) extStubs.projects[extProjId] = { ...projById[extProjId] };
    if (extTask) {
      extStubs.tasks[extTaskId] = { ...extTask };
      for (let w = wbsAll[extTask.wbs_id], k = 0; w && k < 64; w = wbsAll[w.parent_wbs_id], k++) extStubs.wbs[w.wbs_id] = { ...w };
    }
    return true;
  };
  for (const p of T('TASKPRED')) {
    const succMine = taskIdSet.has(p.task_id), predMine = taskIdSet.has(p.pred_task_id);
    if (predMine && !succMine && keepStub(p, 'out')) { externalOut++; continue; }
    if (!succMine) continue;
    const succ = actById[idOf[p.task_id]];
    const predId = idOf[p.pred_task_id];
    if (!predId) { if (p.pred_proj_id && p.pred_proj_id !== PID) { external++; keepStub(p, 'in'); } else unresolved++; continue; }
    const type = (p.pred_type || 'PR_FS').replace(/^PR_/, '');
    const st = myTaskById.get(p.task_id), pt = myTaskById.get(p.pred_task_id);
    const lagCal = lagCalRule === 'rcal_Predecessor' ? pt?.clndr_id : lagCalRule === 'rcal_24hr' ? null : lagCalRule === 'rcal_Project' ? proj.clndr_id : st?.clndr_id;
    const hpd = lagCal === null ? 24 : hpdOf(lagCal);
    const lagH = num(p.lag_hr_cnt, 0);
    const lag = Math.round(lagH / hpd);
    if (lagH && offGrid(lagH, hpd)) subDay.lags++;
    if (lag < 0) leads++;
    const key = predId + '|' + succ.id + '|' + type;
    if (seenLink.has(key)) { duplicates++; continue; }
    seenLink.add(key);
    succ.preds.push({ id: predId, type: ['FS', 'SS', 'FF', 'SF'].includes(type) ? type : 'FS', lag });
    links++;
  }
  if (unresolved) warn(unresolved + ' TASKPRED rows reference unknown tasks (dropped)');
  if (external || externalOut) warn((external + externalOut) + ' inter-project relationships (' + external + ' in, ' + externalOut + ' out) are outside this project: not in the network and not scored, kept as external links (project.extLinks) and written back on export');
  if (leads) warn(leads + ' negative lags (leads) kept as-is');
  if (constraints.length) warn(constraints.length + ' date constraints applied (a.cstr): ' + Object.entries(constraints.reduce((m, c) => (m[c.type] = (m[c.type] || 0) + 1, m), {})).map(([k, v]) => k + '×' + v).join(', ') + (unknownCstr.length ? '; ' + unknownCstr.length + ' unknown/undated constraint(s) skipped' : ''));
  if (subDay.durations || subDay.lags) warn(subDay.durations + ' duration(s) and ' + subDay.lags + ' lag(s) are not whole days on their calendar (hour-level P6 scheduling): rounded to the day grid, so their dates can differ from P6 by part of a day per rounding; the parity check (minute CPM) reproduces the P6 dates');
  const progressed = Object.keys(actuals).length;
  if (progressed) warn(progressed + ' progressed activities: status / actual start / finish / remaining applied (a.status …); data date = day ' + dataDateIdx);
  // audit v2 B1: last_recalc_date against the latest actual (analysis/progress/dataDate.js, the Spider import's rule); latestDay = the day-grid data date on offer
  const aStarts = myTasks.map(t => parseP6Date(t.act_start_date)).filter(Boolean), aEnds = myTasks.map(t => parseP6Date(t.act_end_date)).filter(Boolean);
  const ddChk = checkDataDate(dataDate ? dataDate.getTime() : null, [...aStarts, ...aEnds].map(d => d.getTime()));
  if (ddChk.issue) { ddChk.latestDay = Math.max(0, ...aStarts.map(d => dayIndex(d, day0)), ...aEnds.map(d => finishIndex(d, day0))); warn(dataDateWarning(ddChk)); }
  if (byType.TT_LOE || byType.TT_WBS) warn(((byType.TT_LOE || 0) + (byType.TT_WBS || 0)) + ' level-of-effort / WBS-summary activities imported as kind:LOE (span their links, never drive)');

  if (baseProj) baseInfo.source = baseInfo.matched ? 'baseline' : 'none';
  else if (opts.targetIsBaseline && baseInfo.targets) { baseInfo.source = 'target'; baseInfo.matched = baseInfo.targets; }
  if (baseProj && baseInfo.matched) warn('baseline "' + (baseProj.proj_short_name || baseProj.proj_id) + '" read from the file: start / finish carried for ' + baseInfo.matched + ' of ' + activities.length + ' activities' + (baseAmbiguous ? ' (several baseline copies found, took the first)' : '') + (baseInfo.clamped ? '; ' + baseInfo.clamped + ' date(s) before day 0 clamped to day 0' : ''));
  else if (baseProj) warn('baseline project "' + (baseProj.proj_short_name || baseProj.proj_id) + '" found but none of its tasks match by task_code; no baseline carried');

  // ---- contract finish for CPLI (never the EoT register; analysis reads that elsewhere). Order: PROJECT.plan_end_date (P6
  // "Must Finish By"), else the latest baseline finish (baseline project, else the planned/target finish), else none.
  // A finish date means the end of that day, so the exclusive day index is the date's index + 1.
  let dlDate = parseP6Date(proj.plan_end_date), deadlineSource = dlDate ? 'plan_end' : 'none', deadlineBasis = dlDate ? 'plan_end_date' : null;
  if (!dlDate) {
    const b = blLatest || tgtLatest;
    if (b) { dlDate = b; deadlineSource = 'baseline'; deadlineBasis = blLatest ? 'baseline project' : 'target (planned) dates'; }
  }
  let dlIdx = dlDate ? dayIndex(dlDate, day0) + 1 : null;
  if (dlIdx != null && dlIdx < 1) { warn('contract finish ' + isoDate(dlDate) + ' is before day 0; ignored for CPLI'); dlIdx = null; dlDate = null; deadlineSource = 'none'; deadlineBasis = null; }

  // ---- horizon & calendars
  const sumDur = activities.reduce((s, a) => s + a.dur, 0);
  const maxP6 = Math.max(0, ...Object.values(p6Dates).map(d => d.LFd || d.EFd || 0));
  const horizon = Math.min(Math.max(60, Math.ceil(Math.max(sumDur * 1.5, maxP6 * 1.5)) + 30, (dlIdx || 0) + 30), 400000);
  const calendars = {};
  for (const c of Object.values(calInfo)) {
    const nonWorkDays = [], workDays = [];
    for (const e of c.exceptions) {
      const d = parseP6Date(e.date); if (!d) continue;
      const i = dayIndex(d, day0); if (i < 0 || i > horizon) continue;
      (e.working ? workDays : nonWorkDays).push(i);
    }
    calendars[c.id] = Object.assign(makeCalendar(c.id, c.name, c.week.slice(), day0Weekday, horizon, { nonWorkDays, workDays }), { hoursPerDay: c.hoursPerDay, p6Id: c.p6Id });
  }

  const defCalObj = calendars[calInfo[defaultCalP6].id];
  const deadlineWd = dlIdx != null && defCalObj ? wdBetween(defCalObj, 0, dlIdx) : 0;
  if (!(deadlineWd > 0)) { deadlineSource = 'none'; deadlineBasis = null; dlDate = null; }
  const deadlineInfo = { source: deadlineSource, basis: deadlineBasis, date: dlDate ? isoDate(dlDate) : null, wd: deadlineWd > 0 ? deadlineWd : null };
  if (deadlineInfo.source === 'baseline') warn('CPLI is measured against the latest ' + deadlineInfo.basis + ' finish (' + deadlineInfo.date + '): the file has no Must Finish By date (PROJECT.plan_end_date)');
  const so = readSchedOptions(schedOpt && Object.keys(schedOpt).length ? { tables: { ...px.tables, SCHEDOPTIONS: { fields: Object.keys(schedOpt), rows: [{ ...schedOpt, proj_id: PID }] } } } : px, proj);
  // every SCHEDOPTIONS flag as booleans / codes (forensics diffs read retainedLogic + progressOverride; progress is the P6 mode name)
  const schedOptions = {
    present: !!(schedOpt && Object.keys(schedOpt).length),
    retainedLogic: schedOpt.sched_retained_logic !== 'N', progressOverride: schedOpt.sched_progress_override === 'Y',
    progress: so.opts.progress, lagCalendar: so.opts.lagCal, lagCalendarApplied: lagCalRule, floatType: so.opts.floatType,
    criticalType: so.opts.criticalType, criticalHours: so.opts.criticalHours, openCritical: so.opts.openCritical, externalLinks: so.opts.outer,
    useProjectEnd: so.opts.useProjectEnd, multiPath: so.opts.multiPath, lagEarlyStart: so.opts.lagEarlyStart, useExpectEnd: so.opts.useExpectEnd,
  };
  const ext = {};
  if (nMemo) ext.U04 = { notes };
  {
    const ctypeById = {}, codeTypes = [], typeMap = {};
    for (const ct of T('ACTVTYPE')) {
      const id = String(ct.actv_code_type_id || ''), name = String(ct.actv_code_type || id).trim();
      if (!id || !name) continue;
      ctypeById[id] = name;
      typeMap[id] = { id, name, values: [] };
      codeTypes.push(typeMap[id]);
    }
    const codeById = {};
    for (const c of T('ACTVCODE')) {
      const cid = String(c.actv_code_id || ''), tid = String(c.actv_code_type_id || '');
      const short = String(c.short_name || c.actv_code_name || '').trim();
      if (!cid || !short) continue;
      codeById[cid] = { tid, short };
      if (typeMap[tid] && !typeMap[tid].values.includes(short)) typeMap[tid].values.push(short);
    }
    const actCodes = {};
    for (const ta of T('TASKACTV')) {
      const aid = taskIdSet.has(ta.task_id) ? idOf[ta.task_id] : null;
      const cv = codeById[String(ta.actv_code_id || '')];
      if (!aid || !cv) continue;
      const tname = ctypeById[String(ta.actv_code_type_id || cv.tid || '')];
      if (!tname) continue;
      (actCodes[aid] || (actCodes[aid] = {}))[tname] = cv.short;
    }
    if (Object.keys(actCodes).length || codeTypes.length) ext.F16 = { codeTypes, codes: actCodes };
  }
  const p6bp = {};
  for (const t of myTasks) {
    const id = idOf[t.task_id];
    if (!id || !actById[id]) continue;
    if (t.rev_fdbk_flag === 'Y' || t.rev_fdbk_flag === 'N') (p6bp[id] || (p6bp[id] = {})).feedbackNew = t.rev_fdbk_flag === 'Y';
  }
  if (Object.keys(p6bp).length) ext.P6BP = p6bp;
  const roles = T('ROLES').filter(r => r.role_id).map(r => ({ id: String(r.role_id), code: r.role_short_name || '', name: r.role_name || r.role_short_name || String(r.role_id) }));
  const project = {
    key: 'custom', name: proj.proj_short_name || 'XER import', unit: 'd', horizon, defaultCal: calInfo[defaultCalP6].id, calendars, resources,
    dataDate: dataDateIdx,
    activities: activities.map(a => { const { p6, ...rest } = a; return p6.type === 'TT_FinMile' ? { ...rest, msKind: 'finish' } : p6.type === 'TT_Mile' ? { ...rest, msKind: 'start' } : rest; }), // msKind: P6 TT_Mile / TT_FinMile survives the import (milestoneKind, XER export)
    dayCost: 0, deadlineWd: deadlineInfo.wd, deadlineSource: deadlineInfo.source, penaltyPerDay: 0, currency: currencyOf(px) || 'USD',
    schedOptions,
    ...(Object.keys(wbsNames).length ? { wbsNames } : {}),
    ...(wbsRootName ? { wbsRootName } : {}),
    ...(Object.keys(wbsObs).length ? { wbsObs } : {}),
    ...(Object.keys(wbsObsId).length ? { wbsObsId } : {}),
    ...(wbsOrder.length ? { wbsOrder } : {}),
    ...(baseInfo.source !== 'none' ? { baselineSource: baseInfo.source } : {}),
    ...(extLinks.length ? { extLinks, extStubs } : {}),
    ...(Object.keys(ext).length ? { ext } : {}),
    ...(acCount ? { actualCostSource: 'import' } : {}),
    ...(roles.length ? { roles } : {}),
    ...((p6x) => (p6x ? { p6Exact: p6x } : {}))(opts.p6Exact === false ? null : buildP6Exact(isoDate(day0), p6Raw)), // MS Project XML passes false: those are not P6 dates
    note: 'Imported from XER "' + (proj.proj_short_name || '') + '" — ' + activities.length + ' activities, ' + links + ' relationships, data date ' + (isoDT(dataDate) || 'n/a') + '.',
    refOptimal: null, refCPM: null,
  };
  const meta = {
    projShortName: proj.proj_short_name || '', projId: PID, dataDate: isoDT(dataDate), dataDateIdx, dataDateCheck: ddChk, planStart: isoDT(planStart), day0: isoDate(day0), day0Weekday, lagCalendarRule: lagCalRule,
    schedOptions,
    deadline: deadlineInfo, deadlineSource: deadlineInfo.source, baseline: baseInfo,
    projects, xerVersion: px.header.version, xerHeader: hdr,
    otherSubjects: otherSubjects.map(p => ({ id: p.proj_id, shortName: p.proj_short_name || '', tasks: taskCountBy[p.proj_id] || 0 })),
    stubProjects: sel.stubs.map(p => ({ id: p.proj_id, shortName: p.proj_short_name || '', tasks: taskCountBy[p.proj_id] || 0, baseline: !!baseProj && p.proj_id === baseProj.proj_id })),
    extLinks: { in: external, out: externalOut, projects: [...new Set(extLinks.map(l => l.extProjName || l.extProj))] },
    calendars: Object.values(calInfo).map(c => ({ id: c.id, p6Id: c.p6Id, name: c.name, hoursPerDay: c.hoursPerDay, week: c.week, exceptionsCount: c.exceptionsCount, exceptions: c.exceptions, used: usedCal.has(c.p6Id) })),
    wbs, tasks: { count: activities.length, byStatus, byType, links, unresolvedLinks: unresolved, externalLinks: external, externalOut, duplicateLinks: duplicates },
    actuals, constraints, p6Dates, taskIdMap: idOf, warnings, diagnostics, encoding: encInfo,
    subDay, fractionalUnits: fracUnits, notebooks: nMemo, steps: nSteps,
    ...(acCount ? { actualCost: { source: 'import', total: +acTotal.toFixed(6), activities: acCount, dataDate: isoDT(dataDate) } } : {}),
  };
  return { project: applyP6Aliases(project), meta }; // P6BP-220: expected finish -> remaining duration
}

// TASKMEMO bodies are HTML (P6 notebook editor): block ends become line breaks, tags go, entities are decoded, blank lines dropped
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function memoText(html) {
  return String(html == null ? '' : html)
    .replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/\s*(p|div|li|tr|h[1-6])\s*>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m))
    .split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

// FEAT-23 / OPT-009: a soft (optimiser) relationship carries comments = "SOFT <run>" in TASKPRED, on every XER export, so P6 users can tell it
// from hard logic and remove it later. No soft link: the text comes back unchanged.
export function markSoftLinks(xer, project) {
  const soft = new Map();
  for (const a of (project && project.activities) || []) for (const l of a.preds || []) if (l.soft) soft.set(l.id + '>' + a.id + '>' + (l.type || 'FS'), l.run || '');
  if (!soft.size) return xer;
  const doc = parseXER(xer), tp = doc.tables.TASKPRED, tk = doc.tables.TASK;
  if (!tp || !tk) return xer;
  const code = Object.fromEntries(tk.rows.map(r => [r.task_id, r.task_code]));
  if (!tp.fields.includes('comments')) tp.fields.push('comments');
  for (const r of tp.rows) { const k = code[r.pred_task_id] + '>' + code[r.task_id] + '>' + String(r.pred_type).replace('PR_', ''); r.comments = soft.has(k) ? ('SOFT ' + soft.get(k)).trim() : (r.comments || ''); }
  return writeXER(doc);
}

function currencyOf(px) {
  const rows = (px.tables.CURRTYPE && px.tables.CURRTYPE.rows) || [];
  const base = rows.find(r => num(r.base_exch_rate, 0) === 1) || rows[0];
  if (base && base.curr_short_name) return base.curr_short_name === 'GBP' ? '£' : base.curr_short_name;
  return px.header.currency && px.header.currency !== 'GBP' ? px.header.currency : (px.header.currency === 'GBP' ? '£' : null);
}

// ------------------------------------------------------------ exporter
// A levelled start later than the logic-only early start is lost when P6 schedules (logic only).
// keepDates writes that start as Start On or After (CS_MSOA / SNET) unless the activity already has a constraint.
export function keepLevelledDates(project, res, cpm) {
  const ES = cpm && cpm.ES, S = res && res.S;
  if (!project || !Array.isArray(project.activities) || !ES || !S) return { project, added: [], warned: [] };
  const added = [], warned = [];
  const activities = project.activities.map(a => {
    const start = S[a.id] || 0, es = ES[a.id];
    if (es == null || !(start > es)) return a;
    if ((a.cstr && a.cstr.type) || (a.cstr2 && a.cstr2.type)) { warned.push(a.id); return a; }
    added.push(a.id);
    return { ...a, cstr: { type: 'SNET', day: start } };
  });
  return { project: added.length ? { ...project, activities } : project, added, warned };
}

export function projectToXER(project, res, opts = {}) {
  let r = res;
  if (!r || !r.S || !r.F) { // fall back to a zero-based placement so exports never throw
    const S = {}, F = {}; for (const a of project.activities) { S[a.id] = 0; F[a.id] = a.dur; }
    r = Object.assign({ ok: true, S, F, makespan: Math.max(0, ...Object.values(F)) }, res || {});
  }
  const src = opts.keepDates ? keepLevelledDates(project, r, opts.cpm).project : project;
  const out = toXER(src, r, opts);
  return opts.fidelity === false ? out : writeBackXER(out, src, opts); // opts.source = imported XER text, opts.taskIdMap = meta.taskIdMap
}

// ------------------------------------------------------------ write-back fidelity (F03)
// writeBackXER(xer, project, { source }) patches an engine export so P6 keeps what the day grid
// cannot hold: status, actuals and remaining work; each calendar's own hours and exceptions;
// the source file's minute-level durations, lags, shifts and scheduling options (source = the
// imported XER text). Values the planner did not change are copied verbatim from the source.
/** The import's data date offer (audit v2 B1): the same XER text with last_recalc_date of project projId set to ms (P6 'yyyy-mm-dd hh:mm'),
 *  every other byte unchanged; the column is added when the file has none. Re-importing it moves both the day grid and the P6 minute CPM. */
export function xerWithDataDate(text, projId, ms) {
  const nl = /\r\n/.test(text) ? '\r\n' : '\n', stamp = new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  let inProj = false, fields = null, add = false;
  return text.split(/\r?\n/).map(l => {
    if (l.startsWith('%T\t')) { inProj = l.slice(3).trim() === 'PROJECT'; fields = null; return l; }
    if (!inProj) return l;
    if (l.startsWith('%F\t')) { fields = l.slice(3).split('\t'); add = !fields.includes('last_recalc_date'); return add ? l + '\tlast_recalc_date' : l; }
    if (!l.startsWith('%R\t') || !fields) return l;
    const v = l.slice(3).split('\t'), mine = v[fields.indexOf('proj_id')] === String(projId);
    if (add) return l + '\t' + (mine ? stamp : '');
    if (mine) v[fields.indexOf('last_recalc_date')] = stamp;
    return '%R\t' + v.join('\t');
  }).join(nl);
}
function writeXERJs(px) {
  const L = [px.header.raw];
  for (const [name, t] of Object.entries(px.tables)) {
    L.push('%T\t' + name, '%F\t' + t.fields.join('\t'));
    for (const r of t.rows) L.push('%R\t' + t.fields.map(f => String(r[f] == null ? '' : r[f]).replace(/[\t\r\n]/g, ' ').replace(/"/g, '""')).join('\t'));
  }
  L.push('%E');
  return L.join('\r\n');
}
export function writeXER(px) {
  return engineApi.writeXer(px, writeXERJs);
}
const EPOCH_UTC = Date.UTC(1899, 11, 30);
const hhmmOf = (h) => String(Math.floor(h) % 24).padStart(2, '0') + ':' + String(Math.round((h % 1) * 60)).padStart(2, '0');
const p6Stamp = (ms, hh) => { const d = new Date(ms); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0') + ' ' + hh; };
const KEEP_TASK = ['est_wt', 'lock_plan_flag', 'auto_compute_act_flag', 'rev_fdbk_flag', 'expect_end_date', 'external_early_start_date', 'external_late_end_date'];
// Activities that carry a.exp[] replace their PROJCOST rows. A missing exp leaves the source rows alone.
function writeProjCost(px, project, codeOfTaskId) {
  const acts = (project && project.activities) || [];
  const have = new Set(acts.filter(a => Array.isArray(a.exp)).map(a => a.id));
  if (!have.size) return;
  const taskOf = {};
  for (const [tid, code] of Object.entries(codeOfTaskId || {})) taskOf[code] = tid;
  const table = px.tables.PROJCOST || (px.tables.PROJCOST = { fields: [], rows: [] });
  for (const f of ['cost_item_id', 'proj_id', 'task_id', 'cost_name', 'cost_load_type', 'target_qty', 'cost_per_qty', 'target_cost', 'act_cost', 'remain_cost', 'vendor_name', 'auto_compute_act_flag', 'po_number', 'qty_name', 'acct_id', 'cost_type_id', 'act_units', 'remain_units']) if (!table.fields.includes(f)) table.fields.push(f);
  const projId = (px.tables.PROJECT && px.tables.PROJECT.rows[0] && px.tables.PROJECT.rows[0].proj_id) || '';
  let next = 1;
  for (const r of table.rows) { const n = parseInt(r.cost_item_id, 10); if (n >= next) next = n + 1; }
  const rows = table.rows.filter(r => !have.has(codeOfTaskId[r.task_id]));
  for (const a of acts) {
    if (!have.has(a.id) || !taskOf[a.id]) continue;
    for (const e of a.exp) {
      rows.push({
        cost_item_id: e.id && /^\d+$/.test(String(e.id)) ? String(e.id) : String(next++), proj_id: projId, task_id: taskOf[a.id],
        cost_name: e.item || '', cost_load_type: e.accrual || '', target_qty: e.units == null ? '' : String(e.units), cost_per_qty: e.price == null ? '' : String(e.price),
        target_cost: e.budgeted == null ? '' : String(e.budgeted), act_cost: e.actual == null ? '' : String(e.actual), remain_cost: e.remaining == null ? '' : String(e.remaining),
        vendor_name: e.vendor || '', auto_compute_act_flag: e.auto ? 'Y' : 'N', po_number: e.doc || '', qty_name: e.uom || '', acct_id: e.acct || '', cost_type_id: e.category || '',
        act_units: e.actUnits == null ? '' : String(e.actUnits), remain_units: e.remainUnits == null ? '' : String(e.remainUnits),
      });
    }
  }
  table.rows = rows;
}

export function writeBackXER(xer, project, opts = {}) {
  const px = typeof xer === 'string' ? (opts.portable ? parseXERJs(xer) : parseXER(xer)) : xer;
  const src = opts.source ? (typeof opts.source === 'string' ? parseXER(opts.source) : opts.source) : null;
  const S = (n) => (src && src.tables[n] && src.tables[n].rows) || [];
  const T = (n) => px.tables[n] || (px.tables[n] = { fields: [], rows: [] });
  const field = (t, f) => { if (!t.fields.includes(f)) t.fields.push(f); };
  const projRow = T('PROJECT').rows[0];
  const d0 = parseP6Date(projRow.plan_start_date); // day 0 of the export
  const day0 = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate());
  const dayMs = (i) => day0 + i * 86400000;
  // the source project the import read (projectSelection: the flagged project with the most tasks), not the first flagged row
  const srcProj = src ? (projectSelection(src, opts.projId).proj || S('PROJECT')[0] || null) : null;
  const srcCal = {}; for (const c of S('CALENDAR')) srcCal[c.clndr_id] = c;

  // calendars: rows follow Object.keys(project.calendars) order (engine toXER)
  const calRows = T('CALENDAR').rows, calKeys = Object.keys(project.calendars || {});
  const calRowOf = {}; const hpdOf = {};
  calKeys.forEach((k, i) => {
    const cal = project.calendars[k], row = calRows[i]; if (!row) return;
    calRowOf[k] = row;
    const hpd = hpdOf[k] = cal.hoursPerDay > 0 ? cal.hoursPerDay : num(row.day_hr_cnt, 8);
    const s = cal.p6Id != null ? srcCal[cal.p6Id] : null;
    if (s) { for (const f of ['day_hr_cnt', 'week_hr_cnt', 'month_hr_cnt', 'year_hr_cnt', 'clndr_data']) row[f] = s[f]; return; }
    const week = cal.week || [1, 1, 1, 1, 1, 0, 0];
    const h0 = hpd >= 24 ? '00:00' : '08:00', h1 = hpd >= 24 ? '00:00' : hhmmOf(8 + hpd);
    const shift = '(0||0(s|' + h0 + '|f|' + h1 + ')())';
    const p6 = [week[6], week[0], week[1], week[2], week[3], week[4], week[5]];
    const days = p6.map((w, j) => '(0||' + (j + 1) + '()(' + (w ? shift : '') + '))').join('');
    const exc = [];
    const n = Math.min((cal.isWork || []).length, 40000);
    for (let t = 0; t < n; t++) {
      const w = week[((cal.day0 || 0) + t) % 7] ? 1 : 0;
      if ((cal.isWork[t] ? 1 : 0) === w) continue;
      const serial = Math.round((dayMs(t) - EPOCH_UTC) / 86400000);
      exc.push('(0||' + exc.length + '(d|' + serial + ')(' + (cal.isWork[t] ? shift : '') + '))');
    }
    row.day_hr_cnt = hpd; row.week_hr_cnt = hpd * week.filter(Boolean).length;
    row.clndr_data = '(0||CalendarData()((0||DaysOfWeek()(' + days + '))(0||Exceptions()(' + exc.join('') + '))))';
  });
  const defCal = project.defaultCal;
  const hpd = (k) => hpdOf[k] || hpdOf[defCal] || 8;
  const shiftStart = (k) => (hpd(k) >= 24 ? '00:00' : '08:00');
  const shiftEnd = (k) => (hpd(k) >= 24 ? '23:59' : hhmmOf(8 + hpd(k)));

  // tasks: status, actuals, remaining, per-calendar hours; untouched source values kept verbatim
  const srcTaskById = {}; for (const t of S('TASK')) srcTaskById[t.task_id] = t;
  const srcByCode = {};
  if (opts.taskIdMap) { for (const [tid, id] of Object.entries(opts.taskIdMap)) if (srcTaskById[tid]) srcByCode[id] = srcTaskById[tid]; }
  else for (const t of S('TASK')) srcByCode[t.task_code] = t;
  const task = T('TASK');
  for (const f of ['act_start_date', 'act_end_date', 'restart_date', 'reend_date', 'cstr_type', 'cstr_date', 'cstr_type2', 'cstr_date2', 'target_start_date', 'target_end_date']) field(task, f);
  // engine constraint -> P6 code + date; the finish kinds use the exclusive finish index, so the date is the last day's shift end
  // mile: the row is written as TT_Mile / TT_FinMile. The import reads a finish date inside the day as the end of that day for every
  // other task type, zero duration included (cstrOf / finishIndex), so the writer keys the same rule on the type, not on a.dur.
  const cstrOut = (c, a, k, srcType, srcDate, mile) => {
    if (!c) return ['', ''];
    const code = c.p6 || CSTR_P6[c.type]; if (!code) return ['', ''];
    if (c.type === 'ALAP') return [code, ''];
    const sd = srcType === code && parseP6Date(srcDate);
    const finishKind = !!FINISH_CSTR[c.type] && !mile;
    if (sd) { const i = Math.round((Date.UTC(sd.getUTCFullYear(), sd.getUTCMonth(), sd.getUTCDate()) - day0) / 86400000) + (finishKind && sd.getUTCHours() + sd.getUTCMinutes() > 0 ? 1 : 0); if (i === c.day) return [code, srcDate]; }
    return [code, finishKind && c.day > 0 ? p6Stamp(dayMs(c.day - 1), shiftEnd(k)) : p6Stamp(dayMs(c.day), shiftStart(k))];
  };
  const actOf = {}; for (const a of project.activities) actOf[a.id] = a;
  const codeOfTaskId = {};
  for (const row of task.rows) {
    const a = actOf[row.task_code]; codeOfTaskId[row.task_id] = row.task_code; if (!a) continue;
    const k = a.cal && project.calendars[a.cal] ? a.cal : defCal, h = hpd(k), s = srcByCode[a.id];
    const st = a.status === 'Complete' ? 'TK_Complete' : a.status === 'Active' ? 'TK_Active' : 'TK_NotStart';
    const remDays = st === 'TK_Complete' ? 0 : st === 'TK_Active' ? (a.remain != null ? a.remain : a.dur) : a.dur;
    const same = (hours, days) => hours !== '' && hours != null && Math.round(num(hours) / h) === days;
    row.status_code = st;
    const tt = (s && s.task_type) || row.task_type, mile = tt === 'TT_Mile' || tt === 'TT_FinMile';
    [row.cstr_type, row.cstr_date] = cstrOut(a.cstr, a, k, s && s.cstr_type, s && s.cstr_date, mile);
    [row.cstr_type2, row.cstr_date2] = cstrOut(a.cstr2, a, k, s && s.cstr_type2, s && s.cstr_date2, mile);
    row.target_drtn_hr_cnt = s && same(s.target_drtn_hr_cnt, a.dur) ? s.target_drtn_hr_cnt : h * a.dur;
    row.remain_drtn_hr_cnt = s && same(s.remain_drtn_hr_cnt, remDays) ? s.remain_drtn_hr_cnt : h * remDays;
    if (s && s.task_type) row.task_type = s.task_type;
    for (const f of ['duration_type', 'complete_pct_type', 'priority_type']) if (s && s[f]) { field(task, f); row[f] = s[f]; } // source copy; taskPatch writes a stored type back
    // P6 inputs the import does not model (weight, locks, auto-compute actuals, the expected finish Use Expected Finish Dates reads, the dates of links to another project)
    for (const f of KEEP_TASK) if (s && s[f]) { field(task, f); row[f] = s[f]; }
    const fb = project.ext && project.ext.P6BP && project.ext.P6BP[a.id];
    if (fb && Object.prototype.hasOwnProperty.call(fb, 'feedbackNew')) { field(task, 'rev_fdbk_flag'); row.rev_fdbk_flag = fb.feedbackNew ? 'Y' : 'N'; }
    if (s && s.phys_complete_pct != null) row.phys_complete_pct = s.phys_complete_pct;
    else if (a.pct != null && a.pct !== '') row.phys_complete_pct = Number(a.pct);
    else row.phys_complete_pct = st === 'TK_Complete' ? 100 : 0;
    // Derive suspend/resume from split segments when explicit suspendDay/resumeDay are unset
    const splitPatch = a.suspendDay === undefined && a.resumeDay === undefined && Array.isArray(a.segments) && a.segments.length >= 2
      ? { suspendDay: a.segments[0].finish, resumeDay: a.segments[1].start }
      : null;
    // Stored activity fields override that copy. An equal code, number or day keeps the source text.
    const patch = taskPatch(splitPatch ? { ...a, ...splitPatch } : a, s);
    for (const [f, v] of Object.entries(patch)) {
      field(task, f);
      if (v && typeof v === 'object' && v.day != null) {
        const src = s && s[f], sd = src && parseP6Date(src);
        const si = sd ? Math.max(0, Math.round((Date.UTC(sd.getUTCFullYear(), sd.getUTCMonth(), sd.getUTCDate()) - day0) / 86400000)) : null;
        row[f] = si === v.day ? src : p6Stamp(dayMs(v.day), shiftStart(k));
      } else row[f] = v;
    }
    // planned (target) dates: the engine export stamps the scheduled dates here, which would read back as a baseline. Write the planned dates the
    // import carried (a.tgtStart / a.tgtFinish; the source stamp when it still names the same day), else leave them blank.
    {
      const ts = a.tgtStart != null ? a.tgtStart : a.blStart, tf = a.tgtFinish != null ? a.tgtFinish : a.blFinish;
      const dIdx = (v, fin) => { const d = parseP6Date(v); return d ? Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - day0) / 86400000) + (fin && d.getUTCHours() + d.getUTCMinutes() > 0 && !mile ? 1 : 0) : null; };
      row.target_start_date = ts == null ? '' : s && dIdx(s.target_start_date, false) === ts ? s.target_start_date : p6Stamp(dayMs(ts), shiftStart(k));
      row.target_end_date = tf == null ? '' : s && dIdx(s.target_end_date, true) === tf ? s.target_end_date : !mile && tf > 0 ? p6Stamp(dayMs(tf - 1), shiftEnd(k)) : p6Stamp(dayMs(tf), shiftStart(k));
    }
    row.act_start_date = row.act_end_date = '';
    if (st !== 'TK_NotStart') {
      const sa = s && parseP6Date(s.act_start_date);
      row.act_start_date = sa && Math.round((Date.UTC(sa.getUTCFullYear(), sa.getUTCMonth(), sa.getUTCDate()) - day0) / 86400000) === a.actStart ? s.act_start_date : p6Stamp(dayMs(a.actStart || 0), shiftStart(k));
    }
    if (st === 'TK_Complete') {
      const fa = s && parseP6Date(s.act_end_date);
      const fin = a.actFinish != null ? a.actFinish : (a.actStart || 0) + a.dur;
      const fIdx = fa ? Math.round((Date.UTC(fa.getUTCFullYear(), fa.getUTCMonth(), fa.getUTCDate()) - day0) / 86400000) + (fa.getUTCHours() + fa.getUTCMinutes() > 0 ? 1 : 0) : null;
      row.act_end_date = fa && fIdx === fin ? s.act_end_date : fin > (a.actStart || 0) ? p6Stamp(dayMs(fin - 1), shiftEnd(k)) : p6Stamp(dayMs(fin), shiftStart(k));
    }
    // FEAT-04: the early / late columns carry the P6 date the import kept, with its hours, where the engine still puts it on the same day
    const p6r = project.p6Exact ? p6Of(project, a.id) : null;
    if (p6r) for (const [f, key, fin] of [['early_start_date', 'ES', false], ['early_end_date', 'EF', true], ['late_start_date', 'LS', false], ['late_end_date', 'LF', true]]) {
      const d = row[f] ? parseP6Date(row[f]) : null;
      if (d && p6r[key] != null && p6Day(p6r[key], fin && a.dur > 0) === Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())) row[f] = p6ExactStamp(p6r[key]);
    }
  }
  writeProjCost(px, project, codeOfTaskId);

  // P6 fields the importer reads, written from what it kept: the type and default units of each resource, the actual quantity of each assignment, and the
  // remaining quantity of an assignment that has started (rate x remaining hours, as P6 computes it; 0 when the activity is complete)
  const RSt = px.tables.RSRC, TRt = px.tables.TASKRSRC, shortOf = {};
  if (RSt) {
    field(RSt, 'def_qty_per_hr');
    const resOf = {}; for (const r of project.resources || []) resOf[r.id] = r;
    // def_qty_per_hr is the source's own unless the capacity derived from it changed (or the source has none): the day grid rounds it, P6 may hold 0.5
    const srcOf = {}, rateMax = {}; for (const r of S('RSRC')) srcOf[r.rsrc_short_name] = r; for (const rr of S('RSRCRATE')) rateMax[rr.rsrc_id] = Math.max(rateMax[rr.rsrc_id] || 0, num(rr.max_qty_per_hr, 0));
    for (const row of RSt.rows) {
      shortOf[row.rsrc_id] = row.rsrc_short_name; const r = resOf[row.rsrc_short_name]; if (!r) continue;
      if (r.type) row.rsrc_type = r.type;
      const o = srcOf[row.rsrc_short_name];
      row.def_qty_per_hr = o && num(o.def_qty_per_hr, 0) && rsrcCap(o, rateMax[o.rsrc_id]) === r.cap ? o.def_qty_per_hr : r.cap;
      if (r.role || (o && o.role_id)) { field(RSt, 'role_id'); row.role_id = r.role || o.role_id; }
    }
    // Emit RSRCRATE for resources carrying a daily rate when no source rate row exists
    const ratedResources = RSt.rows.filter(row => {
      const r = resOf[row.rsrc_short_name];
      return r && num(r.rate, 0) > 0;
    });
    if (ratedResources.length && !src) {
      const RR = T('RSRCRATE');
      for (const f of ['rsrc_rate_id', 'rsrc_id', 'max_qty_per_hr', 'cost_per_qty', 'start_date']) field(RR, f);
      const haveRate = new Set(RR.rows.map(r => String(r.rsrc_id)));
      let nrr = RR.rows.reduce((m, r) => Math.max(m, num(r.rsrc_rate_id, 0)), 0);
      for (const row of ratedResources) {
        if (haveRate.has(String(row.rsrc_id))) continue;
        const r = resOf[row.rsrc_short_name];
        const ch = hpd(defCal) || 8;
        RR.rows.push({
          rsrc_rate_id: String(++nrr),
          rsrc_id: String(row.rsrc_id),
          max_qty_per_hr: String(row.def_qty_per_hr || r.cap || 1),
          cost_per_qty: String(+(num(r.rate, 0) / ch).toFixed(4)),
          start_date: projRow.plan_start_date || '',
        });
        haveRate.add(String(row.rsrc_id));
      }
    }
  }
  if (TRt) {
    field(TRt, 'act_reg_qty');
    const taskOf = {}; for (const t of task.rows) taskOf[t.task_id] = t;
    for (const row of TRt.rows) {
      const a = actOf[codeOfTaskId[row.task_id]]; if (!a) continue;
      row.act_reg_qty = (a.actQty && a.actQty[shortOf[row.rsrc_id]]) || 0;
      if (a.status === 'Complete') row.remain_qty = 0; else if (a.status === 'Active') row.remain_qty = +(num(row.remain_qty_per_hr) * num(taskOf[row.task_id].remain_drtn_hr_cnt)).toFixed(4);
    }
  }

  // lags on the lag calendar in hours; unchanged source lags verbatim
  const srcLag = {};
  const srcCode = {}; for (const [id, t] of Object.entries(srcByCode)) srcCode[t.task_id] = id;
  for (const r of S('TASKPRED')) if (srcCode[r.task_id] && srcCode[r.pred_task_id]) srcLag[srcCode[r.pred_task_id] + '|' + srcCode[r.task_id] + '|' + (r.pred_type || 'PR_FS')] = r.lag_hr_cnt;
  const lagRule = (S('SCHEDOPTIONS')[0] || {}).sched_calendar_on_relationship_lag || (project.schedOptions && project.schedOptions.lagCalendarApplied) || 'rcal_Successor'; // no options in the file: the importer's default
  for (const r of T('TASKPRED').rows) {
    const from = codeOfTaskId[r.pred_task_id], to = codeOfTaskId[r.task_id]; if (!from || !to) continue;
    const pred = (actOf[to].preds || []).find(p => p.id === from && 'PR_' + (p.type || 'FS') === r.pred_type); if (!pred) continue;
    const lk = lagRule === 'rcal_24hr' ? null : lagRule === 'rcal_Successor' ? actOf[to].cal : lagRule === 'rcal_Project' ? defCal : actOf[from].cal;
    const h = lk === null ? 24 : hpd(lk || defCal);
    const sv = srcLag[from + '|' + to + '|' + r.pred_type];
    r.lag_hr_cnt = sv != null && Math.round(num(sv) / h) === (pred.lag || 0) ? sv : h * (pred.lag || 0);
  }

  // external-link stubs (other projects of the source file that this one has relationships with): written back as
  // export_flag N projects with their stub tasks, so the inter-project links survive. Ids are renumbered past the export's own.
  const extLinks = Array.isArray(project.extLinks) ? project.extLinks : [];
  if (extLinks.length) {
    const stubs = project.extStubs || { projects: {}, tasks: {}, wbs: {} };
    const PJ = T('PROJECT'), WB = T('PROJWBS'), TK = task, TP = T('TASKPRED');
    const maxId = (rows, k) => rows.reduce((m, r) => Math.max(m, num(r[k], 0)), 0);
    let nProj = maxId(PJ.rows, 'proj_id'), nWbs = maxId(WB.rows, 'wbs_id'), nTask = maxId(TK.rows, 'task_id'), nPred = maxId(TP.rows, 'task_pred_id');
    const addRow = (tbl, row) => { for (const k of Object.keys(row)) field(tbl, k); tbl.rows.push(row); };
    const taskIdOfCode = {}; for (const r of TK.rows) taskIdOfCode[r.task_code] = r.task_id;
    const myPid = projRow.proj_id, projMap = {}, wbsMap = {}, taskMap = {};
    const stubProj = (pid, name) => {
      if (projMap[pid] != null) return projMap[pid];
      const row = { ...(stubs.projects[pid] || { proj_short_name: name || ('EXT' + pid) }) };
      projMap[pid] = row.proj_id = ++nProj;
      Object.assign(row, { export_flag: 'N', clndr_id: projRow.clndr_id, sum_base_proj_id: '', orig_proj_id: '' });
      addRow(PJ, row);
      return projMap[pid];
    };
    const stubTask = (l) => {
      if (taskMap[l.extTask] != null) return taskMap[l.extTask];
      const row = { ...(stubs.tasks[l.extTask] || { task_code: l.extCode, task_name: l.extName, task_type: 'TT_Task', status_code: 'TK_NotStart' }) };
      const pid = stubProj(l.extProj, l.extProjName);
      // WBS chain of the stub task, parents first so parent_wbs_id can be remapped
      const chain = []; for (let w = stubs.wbs[row.wbs_id], k = 0; w && k < 64; w = stubs.wbs[w.parent_wbs_id], k++) chain.unshift(w);
      for (const w of chain) if (wbsMap[w.wbs_id] == null) { const wr = { ...w }; wbsMap[w.wbs_id] = wr.wbs_id = ++nWbs; wr.proj_id = pid; wr.parent_wbs_id = wbsMap[w.parent_wbs_id] != null ? wbsMap[w.parent_wbs_id] : ''; addRow(WB, wr); }
      taskMap[l.extTask] = row.task_id = ++nTask;
      Object.assign(row, { proj_id: pid, wbs_id: wbsMap[row.wbs_id] != null ? wbsMap[row.wbs_id] : '', clndr_id: projRow.clndr_id });
      addRow(TK, row);
      return taskMap[l.extTask];
    };
    for (const l of extLinks) {
      const mine = taskIdOfCode[l.act]; if (mine == null) continue; // the activity was removed since the import
      const ext = stubTask(l), epid = projMap[l.extProj];
      const row = { ...l.row, task_pred_id: ++nPred, pred_type: l.row.pred_type || 'PR_' + l.type, lag_hr_cnt: l.row.lag_hr_cnt != null ? l.row.lag_hr_cnt : l.lagHr };
      if (l.dir === 'in') Object.assign(row, { task_id: mine, proj_id: myPid, pred_task_id: ext, pred_proj_id: epid });
      else Object.assign(row, { task_id: ext, proj_id: epid, pred_task_id: mine, pred_proj_id: myPid });
      addRow(TP, row);
    }
  }

  // IMP-001: a table of the source file that this export does not write is carried through. The export renumbers activities, the project,
  // WBS nodes, resources, calendars and assignments, so each such key is re-pointed at the exported row (matched by activity ID, WBS path,
  // resource ID, calendar, activity + resource); a row whose key has no exported row (removed activity, another project, an unused resource,
  // a WBS node without activities) is dropped. UDFVALUE.fk_id follows the table of its UDF type; any other fk_id table is left out.
  if (src) {
    const M = { task: {}, proj: {}, wbs: {}, rsrc: {}, clndr: {}, taskrsrc: {} };
    const newTask = {}; for (const r of task.rows) newTask[r.task_code] = r.task_id;
    for (const [tid, id] of Object.entries(srcCode)) if (newTask[id] != null) M.task[tid] = newTask[id];
    if (srcProj) M.proj[srcProj.proj_id] = projRow.proj_id;
    const outWbs = T('PROJWBS').rows.filter(w => w.proj_id === projRow.proj_id), outPath = wbsPather(outWbs), wbsAt = {};
    for (const w of outWbs) wbsAt[outPath(w.wbs_id)] = w.wbs_id;
    const srcWbs = S('PROJWBS').filter(w => !srcProj || !w.proj_id || w.proj_id === srcProj.proj_id), srcPath = wbsPather(srcWbs);
    for (const w of srcWbs) { const id = wbsAt[srcPath(w.wbs_id)]; if (id != null) M.wbs[w.wbs_id] = id; }
    const rsAt = {}; for (const r of T('RSRC').rows) rsAt[r.rsrc_short_name] = r.rsrc_id;
    for (const r of project.resources || []) if (r.p6Id != null && rsAt[r.id] != null) M.rsrc[r.p6Id] = rsAt[r.id];
    for (const k of calKeys) if (project.calendars[k].p6Id != null && calRowOf[k]) M.clndr[project.calendars[k].p6Id] = calRowOf[k].clndr_id;
    const trAt = {}; for (const r of T('TASKRSRC').rows) trAt[r.task_id + '|' + r.rsrc_id] = r.taskrsrc_id;
    for (const r of S('TASKRSRC')) { const id = trAt[M.task[r.task_id] + '|' + M.rsrc[r.rsrc_id]]; if (id != null) M.taskrsrc[r.taskrsrc_id] = id; }
    // IMP-001: rows of the tables the export does write, which the export has no activity for, come back from the source: currencies other than the
    // base, WBS nodes without activities, resources nobody is assigned to (with their rates), assignments with no quantity (the export writes quantity >= 1 only).
    {
      const mx = (t, k) => t.rows.reduce((m, r) => Math.max(m, num(r[k], 0)), 0);
      const add = (t, r, kf, id) => { for (const f of Object.keys(r)) field(t, f); const o = { ...r }; if (kf) o[kf] = id; t.rows.push(o); return o; };
      const CT = T('CURRTYPE'), have = new Set(CT.rows.map(r => r.curr_short_name));
      for (const r of S('CURRTYPE')) if (!have.has(r.curr_short_name)) { const id = CT.rows.some(c => c.curr_id === r.curr_id) ? mx(CT, 'curr_id') + 1 : r.curr_id; add(CT, r, 'curr_id', id); have.add(r.curr_short_name); }
      const WB = T('PROJWBS'); let nw = mx(WB, 'wbs_id'), todo = srcWbs.filter(w => M.wbs[w.wbs_id] == null);
      for (let go = true; go && todo.length;) {
        go = false;
        todo = todo.filter(w => {
          if (w.parent_wbs_id && M.wbs[w.parent_wbs_id] == null) return true;
          M.wbs[w.wbs_id] = ++nw; add(WB, w, 'wbs_id', nw); const o = WB.rows[WB.rows.length - 1];
          o.proj_id = projRow.proj_id; o.parent_wbs_id = w.parent_wbs_id ? M.wbs[w.parent_wbs_id] : ''; o.proj_node_flag = w.proj_node_flag === 'Y' ? 'N' : w.proj_node_flag; go = true; return false;
        });
      }
      const RS = T('RSRC'); let nr = mx(RS, 'rsrc_id');
      const rsOut = new Set(RS.rows.map(r => r.rsrc_short_name)), defCl = T('CALENDAR').rows[0] ? T('CALENDAR').rows[0].clndr_id : '';
      for (const r of S('RSRC')) if (M.rsrc[r.rsrc_id] == null && !rsOut.has(r.rsrc_short_name)) {
        M.rsrc[r.rsrc_id] = ++nr; rsOut.add(r.rsrc_short_name);
        const o = add(RS, r, 'rsrc_id', nr); o.clndr_id = M.clndr[r.clndr_id] != null ? M.clndr[r.clndr_id] : defCl; o.parent_rsrc_id = '';
        for (const k of ['shift_id', 'user_id', 'pobs_id']) if (r[k]) o[k] = '';
      }
      const RR = T('RSRCRATE'); let nrr = mx(RR, 'rsrc_rate_id');
      const hasRate = new Set(RR.rows.map(r => r.rsrc_id));
      for (const r of S('RSRCRATE')) { const id = M.rsrc[r.rsrc_id]; if (id != null && !hasRate.has(id)) add(RR, r, 'rsrc_rate_id', ++nrr), RR.rows[RR.rows.length - 1].rsrc_id = id; }
      const TR = T('TASKRSRC'); let nt = mx(TR, 'taskrsrc_id');
      const trKeys = new Set(TR.rows.map(r => r.task_id + '|' + r.rsrc_id));
      // the same resource twice on one activity (two roles or accounts) is two source rows; the export wrote one of them, the other comes back whole
      const first = {}; for (const r of S('TASKRSRC')) { const k = r.task_id + '|' + r.rsrc_id; if (first[k] == null) first[k] = r.taskrsrc_id; }
      for (const r of S('TASKRSRC')) {
        const tk = M.task[r.task_id], rk = M.rsrc[r.rsrc_id]; if (tk == null || rk == null) continue;
        if (first[r.task_id + '|' + r.rsrc_id] === r.taskrsrc_id && (trKeys.has(tk + '|' + rk) || M.taskrsrc[r.taskrsrc_id] != null)) continue;
        const o = add(TR, r, 'taskrsrc_id', ++nt); Object.assign(o, { task_id: tk, rsrc_id: rk, proj_id: projRow.proj_id }); if (first[r.task_id + '|' + r.rsrc_id] === r.taskrsrc_id) M.taskrsrc[r.taskrsrc_id] = nt; trKeys.add(tk + '|' + rk);
      }
    }
    const preserveAll = opts.preserveUnknown === true;
    for (const [tname, keyCol] of [['TASK', 'task_code'], ['PROJECT', 'proj_short_name'], ['RSRC', 'rsrc_short_name'], ['CALENDAR', 'clndr_name'], ['PROJWBS', 'wbs_short_name']]) {
      const st = src.tables[tname], dt = px.tables[tname];
      if (!st || !dt) continue;
      const extras = st.fields.filter(f => !dt.fields.includes(f));
      if (!extras.length) continue;
      const byKey = new Map();
      st.rows.forEach((r) => { const k = r[keyCol]; if (k != null && k !== '' && !byKey.has(k)) byKey.set(k, r); });
      for (const f of extras) field(dt, f);
      dt.rows.forEach((r, idx) => {
        const sr = byKey.get(r[keyCol]) || (idx < st.rows.length ? st.rows[idx] : null);
        if (sr) for (const f of extras) if (sr[f] != null) r[f] = sr[f];
      });
    }
    const KEY = { task_id: 'task', pred_task_id: 'task', proj_id: 'proj', pred_proj_id: 'proj', wbs_id: 'wbs', rsrc_id: 'rsrc', clndr_id: 'clndr', taskrsrc_id: 'taskrsrc' };
    const UDF = { TASK: 'task', PROJECT: 'proj', PROJWBS: 'wbs', RSRC: 'rsrc', TASKRSRC: 'taskrsrc' };
    const udfKind = {}; for (const u of S('UDFTYPE')) udfKind[u.udf_type_id] = UDF[u.table_name || 'TASK'];
    const carried = [];
    for (const [name, t] of Object.entries(src.tables)) {
      if (px.tables[name] || (!preserveAll && name !== 'UDFVALUE' && t.fields.includes('fk_id'))) continue;
      const rows = [];
      row: for (const r of t.rows) {
        const o = { ...r };
        for (const f of t.fields) {
          const kind = f === 'fk_id' ? (name === 'UDFVALUE' ? udfKind[r.udf_type_id] : null) : KEY[f];
          if (name === 'UDFVALUE' && f === 'fk_id' && !kind) continue row;
          if (!kind || r[f] === '' || r[f] == null) continue;
          if (M[kind][r[f]] != null) o[f] = M[kind][r[f]];
          else if (!preserveAll) continue row;
        }
        rows.push(o);
      }
      if (rows.length || !t.rows.length) { px.tables[name] = { fields: t.fields.slice(), rows }; carried.push(name); }
    }
    // a carried row whose parent row was dropped (a code of another project's code type, its assignments, a value of a dropped UDF type)
    for (const [child, parent, f] of [['ACTVCODE', 'ACTVTYPE', 'actv_code_type_id'], ['TASKACTV', 'ACTVCODE', 'actv_code_id'], ['UDFVALUE', 'UDFTYPE', 'udf_type_id']]) {
      if (!carried.includes(child) || !src.tables[parent]) continue;
      const have = new Set(carried.includes(parent) ? px.tables[parent].rows.map(r => r[f]) : []);
      px.tables[child].rows = px.tables[child].rows.filter(r => have.has(r[f]));
    }
    // GNT-013: an activity code edited in SchedMate (project.ext.F16.codes, what the import read from these tables). The assignment the edit
    // changed or cleared goes, the new value is assigned by its code of the source dictionary; an unedited assignment stays as it was.
    // A source with the dictionary and no assignment carried gets its TASKACTV table with the first code assigned here.
    const kept = project.ext && project.ext.F16 && project.ext.F16.codes, TA = px.tables.TASKACTV || { fields: ['task_id', 'actv_code_type_id', 'actv_code_id', 'proj_id'], rows: [] };
    if (kept && ['ACTVCODE', 'ACTVTYPE'].every(n => carried.includes(n))) {
      const actOf = {}, tname = {}, tid = {}, short = {}, cid = {}, read = {};
      for (const r of task.rows) actOf[r.task_id] = r.task_code;
      for (const t of px.tables.ACTVTYPE.rows) { tname[t.actv_code_type_id] = t.actv_code_type; tid[t.actv_code_type] = t.actv_code_type_id; }
      for (const c of px.tables.ACTVCODE.rows) { short[c.actv_code_id] = c.short_name || c.actv_code_name || ''; cid[c.actv_code_type_id + '\t' + short[c.actv_code_id]] = c.actv_code_id; }
      const key = (r) => actOf[r.task_id] + '\t' + tname[r.actv_code_type_id];
      for (const r of TA.rows) read[key(r)] = short[r.actv_code_id];
      TA.rows = TA.rows.filter(r => ((kept[actOf[r.task_id]] || {})[tname[r.actv_code_type_id]] || '') === read[key(r)]);
      for (const a of project.activities) for (const [type, v] of Object.entries(kept[a.id] || {})) {
        const row = { task_id: newTask[a.id], actv_code_type_id: tid[type], actv_code_id: cid[tid[type] + '\t' + v], proj_id: projRow.proj_id };
        if (v !== read[a.id + '\t' + type] && row.actv_code_id != null && row.task_id != null) TA.rows.push(Object.fromEntries(TA.fields.map(f => [f, row[f] ?? ''])));
      }
      if (TA.rows.length) px.tables.TASKACTV = TA;
    }
  }

  // Emit MEMOTYPE / TASKMEMO for activity notes (project.ext.U04.notes or legacy project.ext.U04[id]) when not already carried from source
  const u04Raw = project.ext && project.ext.U04 && typeof project.ext.U04 === 'object' ? (project.ext.U04.notes && typeof project.ext.U04.notes === 'object' ? project.ext.U04.notes : project.ext.U04) : null;
  if (u04Raw && (!px.tables.TASKMEMO || !px.tables.TASKMEMO.rows.length)) {
    const taskIdOfCode = {};
    for (const r of task.rows) taskIdOfCode[r.task_code] = r.task_id;
    const noteEntries = [];
    for (const a of project.activities || []) {
      const tid = taskIdOfCode[a.id], list = u04Raw[a.id];
      if (!tid || !Array.isArray(list)) continue;
      for (const item of list) {
        const txt = String((item && item.text) || '').trim();
        if (txt) noteEntries.push({ tid, txt });
      }
    }
    if (noteEntries.length) {
      const MT = T('MEMOTYPE'), TM = T('TASKMEMO');
      for (const f of ['memo_type_id', 'seq_num', 'eps_flag', 'proj_flag', 'wbs_flag', 'task_flag', 'memo_type']) field(MT, f);
      for (const f of ['memo_id', 'memo_type_id', 'proj_id', 'task_id', 'task_memo']) field(TM, f);
      if (!MT.rows.length) MT.rows.push({ memo_type_id: '1', seq_num: '1', eps_flag: 'N', proj_flag: 'N', wbs_flag: 'N', task_flag: 'Y', memo_type: 'Notes' });
      const mtId = MT.rows[0].memo_type_id || '1';
      let nMemo = 1;
      for (const { tid, txt } of noteEntries) {
        TM.rows.push({ memo_id: String(nMemo++), memo_type_id: mtId, proj_id: projRow.proj_id, task_id: tid, task_memo: txt.replace(/[\r\n\t]+/g, ' ') });
      }
    }
  }

  // P6BP-149: PROJWBS.obs_id comes back from the source node, else from the id the import stored.
  {
    const WB = T('PROJWBS');
    const rows = WB.rows.filter(w => !projRow || !w.proj_id || w.proj_id === projRow.proj_id);
    const pathOf = wbsPather(rows);
    const fromSrc = {};
    if (src) {
      const srcRows = S('PROJWBS').filter(w => !srcProj || !w.proj_id || w.proj_id === srcProj.proj_id);
      const srcPath = wbsPather(srcRows);
      for (const w of srcRows) if (w.obs_id) fromSrc[srcPath(w.wbs_id)] = String(w.obs_id);
    }
    const stored = project.wbsObsId || {};
    let touched = false;
    for (const w of rows) {
      const id = fromSrc[pathOf(w.wbs_id)] || stored[pathOf(w.wbs_id)];
      if (id && String(w.obs_id || '') !== String(id)) { w.obs_id = String(id); touched = true; }
    }
    if (touched) field(WB, 'obs_id');
  }

  // WBS names and tree order: the engine export names each node by its short code and numbers it in TASK order. The names the import
  // stored (project.wbsNames, by path) and its tree order (project.wbsOrder) go back on the rows, so the next import reads the same tree.
  if (project.wbsNames || project.wbsOrder || project.wbsRootName) {
    const WB = T('PROJWBS');
    const rows = WB.rows.filter(w => !projRow || !w.proj_id || w.proj_id === projRow.proj_id);
    const pathOf = wbsPather(rows), names = project.wbsNames || {}, rank = {};
    (project.wbsOrder || []).forEach((p, i) => { if (rank[p] == null) rank[p] = i + 1; });
    const n = (project.wbsOrder || []).length;
    rows.forEach((w, i) => {
      const p = pathOf(w.wbs_id);
      if (!p) { if (project.wbsRootName && w.proj_node_flag === 'Y') w.wbs_name = project.wbsRootName; return; }
      if (names[p] && names[p] !== w.wbs_name) w.wbs_name = names[p];
      if (project.wbsOrder) w.seq_num = rank[p] != null ? rank[p] : n + 1 + i;
    });
    field(WB, 'wbs_name'); if (project.wbsOrder) field(WB, 'seq_num');
  }

  // P6BP-141 / P6BP-144: one TASKRSRC row per a.asg. A row whose rate still matches is left alone (the engine already wrote the P6 fraction).
  // Two assignments of one resource are split back off the summed row. role_id is written through.
  if ((project.activities || []).some(a => Array.isArray(a.asg))) {
    const TR = T('TASKRSRC');
    const shortOf = {}, idOfShort = {};
    const RS = px.tables.RSRC;
    if (RS) for (const r of RS.rows) { shortOf[r.rsrc_id] = r.rsrc_short_name; if (idOfShort[r.rsrc_short_name] == null) idOfShort[r.rsrc_short_name] = r.rsrc_id; }
    const taskIdOf = {}; for (const row of task.rows) taskIdOf[row.task_code] = row.task_id;
    const managed = new Set(project.activities.filter(a => Array.isArray(a.asg)).map(a => a.id));
    const pool = {}, keep = [];
    for (const r of TR.rows) {
      const code = codeOfTaskId[r.task_id];
      if (!managed.has(code)) { keep.push(r); continue; }
      (pool[code] || (pool[code] = [])).push(r);
    }
    let nx = TR.rows.reduce((m, r) => Math.max(m, num(r.taskrsrc_id, 0)), 6000);
    const take = (list, pred) => { const i = list.findIndex(pred); if (i < 0) return null; return list.splice(i, 1)[0]; };
    for (const a of project.activities) {
      if (!Array.isArray(a.asg) || taskIdOf[a.id] == null) continue;
      const list = pool[a.id] || [], h = hpd(a.cal);
      for (const g of a.asg) {
        const role = String(g.role || '');
        let row = g.rsrc
          ? (take(list, r => shortOf[r.rsrc_id] === g.rsrc && String(r.role_id || '') === role) || take(list, r => shortOf[r.rsrc_id] === g.rsrc && !r.role_id))
          : take(list, r => !r.rsrc_id && String(r.role_id || '') === role);
        if (!row) {
          const rid = g.rsrc ? idOfShort[g.rsrc] : '';
          if (g.rsrc && !rid) continue;
          row = { taskrsrc_id: ++nx, task_id: taskIdOf[a.id], proj_id: projRow.proj_id, rsrc_id: rid || '' };
        }
        if (role) { field(TR, 'role_id'); row.role_id = role; }
        const u = num(g.unitsPerDay, 0);
        if (Math.abs(num(row.target_qty_per_hr) - u) > 1e-6) {
          for (const f of ['target_qty_per_hr', 'remain_qty_per_hr', 'target_qty', 'remain_qty']) field(TR, f);
          row.target_qty_per_hr = u; row.remain_qty_per_hr = a.status === 'Complete' ? 0 : u;
          row.target_qty = +(u * h * (a.dur || 0)).toFixed(4);
          row.remain_qty = +(u * h * (a.status === 'Complete' ? 0 : (a.remain != null ? a.remain : (a.dur || 0)))).toFixed(4);
        }
        if (g.actual != null && Math.abs(num(row.act_reg_qty) + num(row.act_ot_qty) - num(g.actual)) > 1e-6) {
          field(TR, 'act_reg_qty'); row.act_reg_qty = g.actual; if (num(row.act_ot_qty)) row.act_ot_qty = 0;
        }
        keep.push(row);
      }
    }
    TR.rows = keep;
  }

  // driving_path_flag (Y on the live activities of the longest path, N elsewhere; a completed or level-of-effort activity keeps the source's flag) and the work / equipment
  // quantities of each task: the sums of its assignments, labour (a role counts as labour) and nonlabor (RT_Equip) apart. A task with no assignment keeps the source's value.
  // Runs after IMP-001 so the assignments it sums are the ones the file holds.
  // ASSUMED: a material resource counts in neither (no sample file assigns one). Rule and real-file check: scripts/test-xer-task-fields.mjs.
  {
    let drv = null; try { drv = drivingSet(project, opts.cpm && opts.cpm.EF ? opts.cpm : solveCPM(project)); } catch { drv = null; }
    const typeOf = {}; if (RSt) for (const r of RSt.rows) typeOf[r.rsrc_id] = r.rsrc_type;
    const asg = {}; if (TRt) for (const x of TRt.rows) (asg[x.task_id] || (asg[x.task_id] = [])).push(x);
    const Q = ['act_work_qty', 'remain_work_qty', 'target_work_qty', 'act_equip_qty', 'remain_equip_qty', 'target_equip_qty'];
    for (const f of ['driving_path_flag', ...Q]) field(task, f);
    for (const row of task.rows) {
      const a = actOf[row.task_code]; if (!a) continue;
      const s = srcByCode[a.id], list = asg[row.task_id] || [];
      row.driving_path_flag = drv && a.status !== 'Complete' && a.kind !== 'LOE' ? (drv.has(a.id) ? 'Y' : 'N') : (s && s.driving_path_flag) || 'N';
      const sum = (type, ...cols) => list.filter(x => (typeOf[x.rsrc_id] || 'RT_Labor') === type).reduce((t, x) => t + cols.reduce((q, c) => q + num(x[c], 0), 0), 0);
      const want = [sum('RT_Labor', 'act_reg_qty', 'act_ot_qty'), sum('RT_Labor', 'remain_qty'), sum('RT_Labor', 'target_qty'), sum('RT_Equip', 'act_reg_qty', 'act_ot_qty'), sum('RT_Equip', 'remain_qty'), sum('RT_Equip', 'target_qty')];
      Q.forEach((f, i) => {
        const sv = s && s[f] != null && s[f] !== '' ? s[f] : null;
        row[f] = !list.length ? (sv != null ? sv : 0) : sv != null && Math.abs(num(sv, 0) - want[i]) <= 1e-6 * Math.max(1, Math.abs(want[i])) ? sv : +want[i].toFixed(4);
      });
    }
  }

  // P6 profile with parity passed (opts.minute = { net, res }: the analysis CPM of the imported file, analysis/parity): every unfinished activity carries
  // P6's own numbers to the minute (early / late / remaining dates, total and free float in hours, driving_path_flag) instead of the day grid's.
  // P6 writes the remaining start as an in-progress activity's early start, and the remaining dates equal the early / late ones (99.6 % of the reference rows).
  if (opts.minute && opts.minute.net && opts.minute.res && opts.minute.res.ok) {
    const { net, res } = opts.minute, at = new Map(net.tasks.map((t, i) => [t.code, i])), on = longestPath(net, res), perH = 3600000 / net.unit;
    for (const f of ['early_start_date', 'early_end_date', 'late_start_date', 'late_end_date', 'restart_date', 'reend_date', 'rem_late_start_date', 'rem_late_end_date', 'total_float_hr_cnt', 'free_float_hr_cnt']) field(task, f);
    const hrs = (v) => (v == null ? '' : +(v / perH).toFixed(6));
    for (const row of task.rows) {
      const i = at.get(row.task_code), t = i == null ? null : net.tasks[i];
      if (!t || t.status === 'Complete' || t.type === 'wbs' || t.type === 'loe' || res.ES[i] == null) continue;
      row.early_start_date = row.restart_date = p6ExactStamp(t.status === 'Active' && res.RS[i] != null ? res.RS[i] : res.ES[i]);
      row.early_end_date = row.reend_date = p6ExactStamp(res.EF[i]);
      row.late_start_date = row.rem_late_start_date = p6ExactStamp(res.LS[i]);
      row.late_end_date = row.rem_late_end_date = p6ExactStamp(res.LF[i]);
      row.total_float_hr_cnt = hrs(res.TF[i]); row.free_float_hr_cnt = hrs(res.FF[i]);
      row.driving_path_flag = on[i] ? 'Y' : 'N';
    }
  }

  // project row: data date and the source file's scheduling options
  const P = T('PROJECT');
  for (const f of ['last_recalc_date', 'critical_path_type', 'critical_drtn_hr_cnt', 'plan_end_date']) field(P, f);
  // Must Finish By: the engine export stamps the scheduled finish here, which would read back as a contract date (CPLI = 1). Write the
  // imported must-finish date (the source's own stamp when it still names the same working day), else leave it blank.
  {
    const dcal = project.calendars && project.calendars[defCal], dl = project.deadlineWd;
    const sdl = srcProj && parseP6Date(srcProj.plan_end_date);
    const wdOf = (d) => (dcal ? wdBetween(dcal, 0, Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - day0) / 86400000) + 1) : null);
    if (project.deadlineSource === 'plan_end' && dl > 0 && dcal) projRow.plan_end_date = sdl && wdOf(sdl) === dl ? srcProj.plan_end_date : p6Stamp(dayMs(dcal.workList[Math.min(dl, dcal.workList.length) - 1] || 0), shiftEnd(defCal));
    else projRow.plan_end_date = '';
  }
  const ddIdx = project.dataDate || 0;
  const sdd = srcProj && parseP6Date(srcProj.last_recalc_date);
  projRow.last_recalc_date = sdd && Math.round((Date.UTC(sdd.getUTCFullYear(), sdd.getUTCMonth(), sdd.getUTCDate()) - day0) / 86400000) === ddIdx ? srcProj.last_recalc_date : p6Stamp(dayMs(ddIdx), shiftStart(defCal));
  const po = project.schedOptions;
  if (srcProj) { projRow.critical_path_type = srcProj.critical_path_type || ''; projRow.critical_drtn_hr_cnt = srcProj.critical_drtn_hr_cnt || ''; }
  else if (po && po.present) { projRow.critical_path_type = po.criticalType || ''; projRow.critical_drtn_hr_cnt = po.criticalHours != null ? po.criticalHours : ''; }
  const so = src ? (S('SCHEDOPTIONS').find(r => srcProj && r.proj_id === srcProj.proj_id) || S('SCHEDOPTIONS')[0]) : null;
  if (so) {
    const fields = Object.keys(so);
    px.tables.SCHEDOPTIONS = { fields, rows: [{ ...so, proj_id: projRow.proj_id }] };
  } else if (po && po.present) { // no source file: write the options the importer read (a saved version keeps them)
    const yn = (b) => (b ? 'Y' : 'N');
    const row = { proj_id: projRow.proj_id, sched_retained_logic: yn(po.retainedLogic !== false), sched_progress_override: yn(po.progressOverride), sched_calendar_on_relationship_lag: po.lagCalendarApplied || po.lagCalendar || 'rcal_Successor',
      sched_float_type: po.floatType || 'FT_FF', sched_open_critical_flag: yn(po.openCritical), sched_outer_depend_type: po.externalLinks || 'SD_None', sched_use_project_end_date_for_float: yn(po.useProjectEnd),
      enable_multiple_longest_path_calc: yn(po.multiPath), sched_lag_early_start_flag: yn(po.lagEarlyStart), sched_use_expect_end_flag: yn(po.useExpectEnd) };
    px.tables.SCHEDOPTIONS = { fields: Object.keys(row), rows: [row] };
  }
  // A role_id is written only when the ROLE row is in the file. project.roles fills any row the source did not carry; anything else is cleared.
  {
    const roles = (Array.isArray(project.roles) ? project.roles : []).filter(r => r && r.id != null && String(r.id) !== '');
    const RS = px.tables.RSRC, TR = px.tables.TASKRSRC;
    const referenced = (RS ? RS.rows : []).concat(TR ? TR.rows : []).some(row => row.role_id);
    if (roles.length || referenced || px.tables.ROLES) {
      const table = px.tables.ROLES || (px.tables.ROLES = { fields: ['role_id', 'role_short_name', 'role_name'], rows: [] });
      for (const f of ['role_id', 'role_short_name', 'role_name']) field(table, f);
      const have = new Set(table.rows.map(r => String(r.role_id)));
      for (const r of roles) {
        const id = String(r.id);
        if (have.has(id)) continue;
        const row = {};
        for (const f of table.fields) row[f] = '';
        row.role_id = id; row.role_short_name = r.code || id; row.role_name = r.name || r.code || id;
        table.rows.push(row); have.add(id);
      }
      const clear = (row) => { if (row.role_id && !have.has(String(row.role_id))) row.role_id = ''; };
      if (RS) for (const row of RS.rows) clear(row);
      if (TR) for (const row of TR.rows) clear(row);
    }
  }
  return opts.portable ? writeXERJs(px) : writeXER(px);
}

// ------------------------------------------------------------ round trip
function linkSet(project) {
  const s = new Map();
  for (const a of project.activities) for (const p of a.preds || []) s.set(p.id + '|' + a.id + '|' + (p.type || 'FS'), p.lag || 0);
  return s;
}
export function diffProjects(A, B) {
  const ma = new Map(A.activities.map(a => [a.id, a])), mb = new Map(B.activities.map(a => [a.id, a]));
  const mism = { activities: [], links: [], durations: [], lags: [], wbs: [], wbsTree: [], calendars: [] };
  for (const id of ma.keys()) if (!mb.has(id)) mism.activities.push('missing in B: ' + id);
  for (const id of mb.keys()) if (!ma.has(id)) mism.activities.push('extra in B: ' + id);
  for (const [id, a] of ma) { const b = mb.get(id); if (!b) continue; if ((a.dur | 0) !== (b.dur | 0)) mism.durations.push(id + ': ' + a.dur + ' → ' + b.dur); if ((a.wbs || '') !== (b.wbs || '')) mism.wbs.push(id + ': "' + (a.wbs || '') + '" → "' + (b.wbs || '') + '"'); }
  // WBS tree: name and place of every node (a path carries its parents), plus the project node's name; only what A names is compared (an engine-built project has no names yet). Calendars: by definition, not by id (the export renumbers ids).
  const wn = (P) => ({ ...(P.wbsNames || {}), '': P.wbsRootName || '' });
  const na = wn(A), nb = wn(B), ordA = (A.wbsOrder || []).join('|'), ordB = (B.wbsOrder || []).join('|');
  for (const k of Object.keys(na)) if (na[k] && na[k] !== (nb[k] || '')) mism.wbsTree.push((k || '<project>') + ': "' + (na[k] || '') + '" → "' + (nb[k] || '') + '"');
  if (ordA && ordA !== ordB) mism.wbsTree.push('order: ' + ordA + ' → ' + ordB);
  const calKey = (P, id) => { const c = (P.calendars || {})[id]; return c ? JSON.stringify([c.name, c.week, c.hoursPerDay || 8, c.exceptions || []]) : String(id || ''); };
  for (const [id, a] of ma) { const b = mb.get(id); if (b && calKey(A, a.cal) !== calKey(B, b.cal)) mism.calendars.push(id + ': ' + calKey(A, a.cal) + ' → ' + calKey(B, b.cal)); }
  const la = linkSet(A), lb = linkSet(B);
  for (const [k, lag] of la) { if (!lb.has(k)) mism.links.push('missing in B: ' + k); else if (lb.get(k) !== lag) mism.lags.push(k + ': ' + lag + ' → ' + lb.get(k)); }
  for (const k of lb.keys()) if (!la.has(k)) mism.links.push('extra in B: ' + k);
  const counts = { activities: ma.size, links: la.size, durations: ma.size, lags: la.size, wbs: ma.size, wbsTree: Object.keys(na).length, calendars: ma.size };
  const mismatches = Object.fromEntries(Object.entries(mism).map(([k, v]) => [k, v.length]));
  return { counts, mismatches, details: mism, ok: Object.values(mismatches).every(n => n === 0) };
}
export function roundTrip(text, opts = {}) {
  const first = xerToProject(text, opts);
  const xer = projectToXER(first.project, opts.res || null, { start: first.meta.day0, hoursPerDay: opts.hoursPerDay, source: text, taskIdMap: first.meta.taskIdMap });
  const second = xerToProject(xer, {});
  return Object.assign(diffProjects(first.project, second.project), { xer, first, second });
}
