// Build the analysis-CPM network (timeCpm.js) from a P6 XER or from the engine project.
//
//   networkFromXer(parsedOrText, { unit })        -> net   (P6 dates kept on each task as task.p6)
//   networkFromProject(project, startDate, { unit }) -> net (day-grid project: shift 08:00 + hours per day)
//   networkFromSpider(spiderJsonOrText, { unit })  -> net   (Spider profile: effective calendars, hammocks, StartDir / FinDir; Spider dates kept on task.spider)
//   readSchedOptions(parsed)                      -> [{ key, label, value, field, raw }]  every option from the file
import { projectLagCalendar } from './lagCalendar.ts';
import { applyMspReplay } from './mspProgress.ts';
import { mppMinuteShifts, mppReplayDataDate, mppTime } from '../../io/mppProgress.ts';
import { parseXER, parseP6Date } from '../../io/xer.js';
import { parseSpiderJSON, spiderLoad, parseSpiderDate, readSpiderCalendarModel, spiderShiftsFn, intersectShifts } from '../../io/spider.js';
import { readSchedOptions, pickProject, projectSelection } from '../../io/schedOptions.ts';
import { WorkCalendar } from './timeCpm.ts';
import { milestoneKind } from '../../engine/engine.js';
import { branchState, linkLive } from './branches.ts';
import { requireAnalysisWasm, wasmParityNetworkOpenEndsAndWbs } from '../../engine/analysisWasmBridge.ts';

const DAY = 86400000;
const EPOCH = Date.UTC(1899, 11, 30);
const ms = (v: any): number | null => { const d = parseP6Date(v); return d ? d.getTime() : null; };
const num = (v: any): number => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const hm = (s: string): number => { const [h, m] = s.split(':'); return +h * 60 + +m; };
const SHIFT = /\((?:s\|(\d{1,2}:\d{2})\|f\|(\d{1,2}:\d{2})|f\|(\d{1,2}:\d{2})\|s\|(\d{1,2}:\d{2}))\)/g;
const shiftsIn = (s: string): [number, number][] => { const out: [number, number][] = []; let m: RegExpExecArray | null; SHIFT.lastIndex = 0; while ((m = SHIFT.exec(s))) out.push(m[1] ? [hm(m[1]), hm(m[2])] : [hm(m[4]), hm(m[3])]); return out; };

// clndr_data -> { week: { 1..7 (P6: 1 = Sunday): [[startMin, endMin]] }, exc: { dayMs: [[s, e]] } }
export function parseShifts(data: any): { week: Record<number, [number, number][]>; exc: Record<number, [number, number][]> } {
  const s = String(data || '');
  const dow = s.indexOf('DaysOfWeek'), exs = s.indexOf('Exceptions');
  const week: Record<number, [number, number][]> = {}, exc: Record<number, [number, number][]> = {};
  const dowPart = dow >= 0 ? s.slice(dow, exs > dow ? exs : undefined) : '';
  const idx = [...dowPart.matchAll(/\(0\|\|(\d)\(\)\(/g)].map(m => [m.index ?? 0, +m[1]] as [number, number]);
  idx.forEach(([pos, day], i) => { week[day] = shiftsIn(dowPart.slice(pos, i + 1 < idx.length ? idx[i + 1][0] : undefined)); });
  if (exs >= 0) {
    const part = s.slice(exs);
    const hits = [...part.matchAll(/\(d\|(\d+)\)/g)].map(m => [m.index ?? 0, +m[1]] as [number, number]);
    hits.forEach(([pos, serial], i) => { exc[EPOCH + serial * DAY] = shiftsIn(part.slice(pos, i + 1 < hits.length ? hits[i + 1][0] : undefined)); });
  }
  if (!dowPart) for (let d = 2; d <= 6; d++) week[d] = [[480, 720], [780, 1020]]; // no pattern: 5 × 8
  for (let d = 1; d <= 7; d++) if (!week[d]) week[d] = [];
  return { week, exc };
}
const p6dow = (dayMs: number): number => new Date(dayMs).getUTCDay() + 1;

// readSchedOptions / pickProject live in io/schedOptions.ts (shared with the XER importer); re-exported here.
export { readSchedOptions, pickProject };

const TYPE: Record<string, string> = { TT_Mile: 'start', TT_FinMile: 'finish', TT_LOE: 'loe', TT_WBS: 'wbs' };
const STATUS: Record<string, string> = { TK_NotStart: 'NotStart', TK_Active: 'Active', TK_Complete: 'Complete' };

// `projId` names the PROJECT row to build (a file such as a compiled demo set holds many); default is the subject project.
export function networkFromXer(input: any, { unit = 60000, projId = null }: { unit?: number; projId?: any } = {}): any {
  const px = typeof input === 'string' ? parseXER(input) : input;
  const T = (n: string): any[] => (px.tables[n] && px.tables[n].rows) || [];
  const { proj, opts, rows } = readSchedOptions(px, projId != null ? projectSelection(px, projId).proj : null);
  const pid = proj.proj_id;
  const dataDate = (ms(proj.last_recalc_date) ?? ms(proj.plan_start_date)) as number;
  const raw = T('TASK').filter((t: any) => t.proj_id === pid);
  const U = 3600000 / unit; // units per hour
  // calendar range: a year before anything in the file to fifteen years after the data date
  const firstMs = Math.min(dataDate, ...raw.map((t: any) => ms(t.act_start_date) ?? Infinity), ms(proj.plan_start_date) ?? Infinity);
  const from = firstMs - 400 * DAY, to = dataDate + 15 * 366 * DAY;
  const calRows: Record<string, any> = {}; for (const c of T('CALENDAR')) calRows[c.clndr_id] = c;
  const cals: Record<string, WorkCalendar> = {}, calMeta: Record<string, any> = {};
  const getCal = (id: string): string => {
    if (cals[id]) return id;
    const row = calRows[id];
    const { week, exc } = parseShifts(row && row.clndr_data);
    cals[id] = new WorkCalendar((d: number) => exc[d] || week[p6dow(d)], from, to, unit);
    // ASSUMED: a calendar whose data writes an hour with one digit ('8:00', old calendar data) is one on which P6 computes the late side
    // on the work week without exceptions (timeCpm.js c.late). Read from 2 reference projects (113 / 113 not-started activities); every
    // other reference calendar, with or without exceptions that carry their own hours, keeps the normal rule. What P6 itself keys on is not known.
    if (/\|\d:\d\d[|)]/.test(row ? row.clndr_data : '')) cals[id].late = new WorkCalendar((d: number) => week[p6dow(d)], from, to, unit);
    // bare: the row is there but carries no work pattern (some compiled demo files blank clndr_data), so the working time is unknown
    calMeta[id] = { id, missing: !row, bare: !!row && !/DaysOfWeek/.test(row.clndr_data || ''), name: row ? row.clndr_name : 'Missing calendar ' + id, hoursPerDay: row && num(row.day_hr_cnt) > 0 ? num(row.day_hr_cnt) : cals[id].unitsPerDay() / U, week, exceptions: Object.keys(exc).length };
    return id;
  };
  const cal24 = '__24h';
  cals[cal24] = new WorkCalendar(() => [[0, 1440]], from, to, unit);
  const projCal = proj.clndr_id && calRows[proj.clndr_id] ? getCal(proj.clndr_id) : null;
  // WBS subtree membership for WBS-summary activities
  const wbsParent: Record<string, any> = {}; for (const w of T('PROJWBS')) wbsParent[w.wbs_id] = w.parent_wbs_id;
  const index: Record<string, number> = {}, tasks: any[] = [];
  raw.forEach((t: any) => {
    const type = TYPE[t.task_type] || 'task';
    const remain = t.remain_drtn_hr_cnt !== '' && t.remain_drtn_hr_cnt != null ? t.remain_drtn_hr_cnt : t.target_drtn_hr_cnt;
    const cstr: { type: any; t: number | null }[] = [];
    for (const [k, dk] of [['cstr_type', 'cstr_date'], ['cstr_type2', 'cstr_date2']]) if (t[k]) cstr.push({ type: t[k], t: ms(t[dk]) });
    index[t.task_id] = tasks.length;
    tasks.push({
      id: t.task_id, code: t.task_code || 'T' + t.task_id, name: t.task_name || '', type, status: STATUS[t.status_code] || 'NotStart',
      cal: getCal(t.clndr_id), dur: type === 'start' || type === 'finish' ? 0 : Math.round(num(remain) * U),
      actStart: ms(t.act_start_date), actEnd: ms(t.act_end_date),
      cstr: cstr.filter(k => k.t != null || k.type === 'CS_ALAP'), extES: ms(t.external_early_start_date), extLF: ms(t.external_late_end_date), expEnd: ms(t.expect_end_date), suspended: ms(t.suspend_date) != null || ms(t.resume_date) != null, resume: ms(t.suspend_date) != null ? ms(t.resume_date) : null, wbsId: t.wbs_id,
      p6: { ES: ms(t.early_start_date), EF: ms(t.early_end_date), LS: ms(t.late_start_date), LF: ms(t.late_end_date), TFh: t.total_float_hr_cnt === '' || t.total_float_hr_cnt == null ? null : num(t.total_float_hr_cnt), FFh: t.free_float_hr_cnt === '' || t.free_float_hr_cnt == null ? null : num(t.free_float_hr_cnt), RS: ms(t.restart_date), RF: ms(t.reend_date) },
    });
    if (t.msp_percent_complete) applyMspReplay(tasks.at(-1), t, cals[t.clndr_id], U, ms);
  });
  for (const t of tasks) if (t.type === 'wbs') {
    const under = (w: any): boolean => { for (let k = 0; w && k < 64; k++, w = wbsParent[w]) if (w === t.wbsId) return true; return false; };
    t.members = tasks.map((x, j) => (x.type !== 'wbs' && x.type !== 'loe' && under(x.wbsId) ? j : -1)).filter(j => j >= 0);
  }
  const links: any[] = []; let external = 0;
  const extTask = new Map<any, any>(T('TASK').filter((t: any) => t.proj_id !== pid).map((t: any) => [t.task_id, t]));
  for (const r of T('TASKPRED')) {
    const a = index[r.pred_task_id], b = index[r.task_id];
    if (a == null && b == null) continue;
    if (a == null || b == null) {
      // the other end is in another project of the file: P6 stores the date it imposes on this end (lag included)
      external++;
      const type = (r.pred_type || 'PR_FS').replace('PR_', '');
      // aref is the date the other project had at the last reschedule; when that project is loaded in the same file, P6 uses its live early date
      // (activity X1: aref 10:23, live EF 09:23, P6 ES 09:23). Not with a lag: the lag is on the link's calendar.
      const live = b != null && num(r.lag_hr_cnt) === 0 ? ms((extTask.get(r.pred_task_id) || {})[type === 'FS' ? 'early_end_date' : 'early_start_date']) : null;
      const eDate = live ?? ms(r.aref);
      if (b != null && (type === 'FS' || type === 'SS') && eDate != null) tasks[b].extES = Math.max(tasks[b].extES ?? -Infinity, eDate);
      const arlsMs = ms(r.arls);
      if (a != null && (type === 'FS' || type === 'FF') && arlsMs != null) tasks[a].extLF = Math.min(tasks[a].extLF ?? Infinity, arlsMs);
      // P6's own link dates on this end (scripts/test-p6-golden.mjs certificates, parity.js p6Certificates)
      if (b != null) (tasks[b].extRef ||= []).push({ type, aref: ms(r.aref) });
      else (tasks[a].extRls ||= []).push({ type, arls: arlsMs });
      // free float also counts the early dates the successor has in the other project (activity X2: EF 08-24 15:11 meets the external successor's ES, FF 0)
      const xs = a != null ? extTask.get(r.task_id) : null;
      if (xs && ms(xs.early_start_date) != null) (tasks[a].extSucc ||= []).push({ type, lag: Math.round(num(r.lag_hr_cnt) * U), ES: ms(xs.early_start_date), EF: ms(xs.early_end_date) });
      continue;
    }
    links.push({ from: a, to: b, type: (r.pred_type || 'PR_FS').replace('PR_', ''), lag: Math.round(num(r.lag_hr_cnt) * U), aref: ms(r.aref), arls: ms(r.arls) });
  }
  const wbsIds = Object.keys(wbsParent);
  const wbsToIdx = new Map<string, number>(wbsIds.map((id, i) => [id, i]));
  const nT = tasks.length;
  const tType = new Uint8Array(nT), tStat = new Uint8Array(nT), tWbs = new Int32Array(nT);
  for (let i = 0; i < nT; i++) {
    const t = tasks[i];
    tType[i] = t.type === 'start' ? 1 : t.type === 'finish' ? 2 : t.type === 'loe' ? 3 : t.type === 'wbs' ? 4 : 0;
    tStat[i] = t.status === 'Active' ? 1 : t.status === 'Complete' ? 2 : 0;
    tWbs[i] = wbsToIdx.get(t.wbsId) ?? -1;
  }
  const wPar = new Int32Array(wbsIds.length);
  for (let i = 0; i < wbsIds.length; i++) {
    const p = wbsParent[wbsIds[i]];
    wPar[i] = p != null ? (wbsToIdx.get(p) ?? -1) : -1;
  }
  const lf = new Uint32Array(links.length), lt = new Uint32Array(links.length);
  for (let i = 0; i < links.length; i++) { lf[i] = links[i].from; lt[i] = links[i].to; }
  const wRes = requireAnalysisWasm('networkFromXer', wasmParityNetworkOpenEndsAndWbs(tType, tStat, tWbs, wPar, lf, lt), new Uint32Array([0, 0]));
  const openEnds = wRes[0];
  let pos = 2;
  const nW = wRes[1];
  for (let k = 0; k < nW; k++) {
    const ti = wRes[pos++];
    const cnt = wRes[pos++];
    const mems = new Array<number>(cnt);
    for (let j = 0; j < cnt; j++) mems[j] = wRes[pos++];
    tasks[ti].members = mems;
  }
  return {
    source: 'XER', unit, dataDate, cals, calMeta, tasks, links,
    options: { ...opts, projCal, cal24, planStart: ms(proj.plan_start_date), projectEnd: ms(proj.plan_end_date), criticalUnits: Math.round(opts.criticalHours * U) },
    optionRows: rows,
    info: { project: proj.proj_short_name || '', projId: pid, version: px.header.version, dataDate, scdEnd: ms(proj.scd_end_date), external, openEnds, lastSchedule: ms(proj.last_schedule_date) },
  };
}

// Engine project (day grid) -> net. Each working day of an engine calendar is one shift from
// 08:00 lasting the calendar's hours per day (24 h calendars run round the clock).
export function networkFromProject(project: any, startDate: string, { unit = 60000 }: { unit?: number } = {}): any {
  const day0 = Date.UTC(+startDate.slice(0, 4), +startDate.slice(5, 7) - 1, +startDate.slice(8, 10));
  const U = 3600000 / unit;
  const from = day0 - 30 * DAY, to = day0 + ((project.horizon || 400) * 3 + 400) * DAY;
  const cals: Record<string, WorkCalendar> = {}, calMeta: Record<string, any> = {};
  for (const [id, c] of Object.entries<any>(project.calendars || {})) {
    const hpd = c.hoursPerDay || 8;
    const shift: [number, number][] = hpd >= 24 ? [[0, 1440]] : [[480, 480 + Math.round(hpd * 60)]];
    cals[id] = new WorkCalendar((d: number) => {
      const t = Math.round((d - day0) / DAY);
      const w = t >= 0 && c.isWork && t < c.isWork.length ? c.isWork[t] : (c.week ? c.week[(((c.day0 + t) % 7) + 7) % 7] : 1);
      return mppMinuteShifts(c, d, w, shift);
    }, from, to, unit);
    calMeta[id] = { id, name: c.name || id, hoursPerDay: hpd, week: c.week, exceptions: (c.exceptions || []).length };
  }
  const defCal = project.defaultCal && cals[project.defaultCal] ? project.defaultCal : Object.keys(cals)[0];
  const index: Record<string, number> = {}; project.activities.forEach((a: any, i: number) => { index[a.id] = i; });
  const dayMs = (i: number | null | undefined): number | null => (i == null ? null : day0 + i * DAY);
  const CSTR_MAP: Record<string, string> = { SNET: 'CS_MSOA', SNLT: 'CS_MSOB', MSO: 'CS_MSO', FNET: 'CS_MEOA', FNLT: 'CS_MEOB', MFO: 'CS_MEO', MANDSTART: 'CS_MANDSTART', MANDFIN: 'CS_MANDFIN', ALAP: 'CS_ALAP' };
  const mapCstr = (k: any, cal: string) => {
    if (!k || !k.type) return null;
    const type = CSTR_MAP[k.type] || (String(k.type).startsWith('CS_') ? k.type : null);
    if (!type) return null;
    if (type === 'CS_ALAP') return { type, t: null };
    const isFin = /MEO|MANDFIN/.test(type);
    const h = calMeta[cal].hoursPerDay || 8;
    const t = Number.isFinite(k.t) ? k.t : (k.day != null ? (dayMs(k.day) as number) + (isFin ? (8 + h) : 8) * 3600000 : null);
    return { type, t };
  };
  const tasks = project.activities.map((a: any) => {
    const cal = a.cal && cals[a.cal] ? a.cal : defCal;
    const hpd = calMeta[cal].hoursPerDay;
    const dur = a.status === 'Active' && a.remain != null ? a.remain : a.dur;
    const type = a.kind === 'LOE' ? 'loe' : (a.type === 'TT_Rsrc' || a.kind === 'rsrc') ? 'rsrc' : milestoneKind(a) || 'task';
    const cstr = [mapCstr(a.cstr, cal), mapCstr(a.cstr2, cal)].filter(Boolean);
    const expEnd = Number.isFinite(a.expEnd) ? a.expEnd : (a.expFinish != null ? (dayMs(a.expFinish) as number) + (8 + hpd) * 3600000 : null);
    const nativeClock = project.calendars[cal]?.mppGaps;
    return {
      id: a.id, code: a.id, name: a.name || a.id, type, status: a.status || 'NotStart', cal,
      rsrcCal: a.rsrcCal && cals[a.rsrcCal] ? a.rsrcCal : null, priority: a.priority ?? 3,
      dur: Math.round(dur * hpd * U), actStart: a.status && a.actStart != null ? (nativeClock && mppTime(a.actualStart)) ?? (dayMs(a.actStart) as number) + 8 * 3600000 : null,
      actEnd: a.status === 'Complete' && a.actFinish != null ? (nativeClock && mppTime(a.actualFinish)) ?? cals[cal].finishAt(cals[cal].idx(dayMs(a.actFinish) as number)) : null,
      expEnd, suspend: Number.isFinite(a.suspend) ? a.suspend : null, resume: Number.isFinite(a.resume) ? a.resume : null,
      cstr, extES: null, extLF: null,
    };
  });
  const links: any[] = [];
  project.activities.forEach((a: any, i: number) => (a.preds || []).forEach((p: any) => {
    const j = index[p.id]; if (j == null) return;
    links.push({ from: j, to: i, type: p.type || 'FS', lag: Math.round((p.lag || 0) * calMeta[tasks[j].cal].hoursPerDay * U) });
  }));
  const p6o = { ...((project.schedOptions) || {}), ...((project.ext && project.ext.F19 && project.ext.F19.p6) || {}) };
  const progress = ['Retained logic', 'Progress override', 'Actual dates'].includes(p6o.progress) ? p6o.progress : 'Retained logic';
  return {
    source: 'project', unit, dataDate: mppReplayDataDate(project.mppStatusDate, day0 + (project.dataDate || 0) * DAY + 8 * 3600000), cals, calMeta, tasks, links,
    options: {
      lagCal: projectLagCalendar(project), projCal: defCal, floatType: p6o.floatType || 'FT_FF',
      criticalType: p6o.criticalType || 'CT_TotFloat', criticalUnits: Math.round((p6o.criticalHours || 0) * U),
      retained: progress === 'Retained logic', override: progress === 'Progress override', actualDates: progress === 'Actual dates', progress,
      useExpectEnd: !!p6o.useExpectEnd, multiPath: !!p6o.multiPath,
      floatPathOrder: p6o.floatPathOrder || 'TotalFloat', floatPathCount: p6o.floatPathCount ?? null, floatPathTarget: p6o.floatPathTarget ?? null,
    },
    optionRows: null, info: { project: project.name || '', external: 0, openEnds: 0 },
  };
}

// SDPM Layout export (ProjTabJSONExport) -> net for solveTimeCpm with net.options.profile = 'spider'.
// Reproduces what Spider's CPM works on (SPIDER_ALGO notes, section 1):
//  * calendars keep their intra-day shifts (`days`), exceptions with repeat, blank / part-day weeks (io/spider.js readSpiderCalendarModel);
//  * the calendar of an activity is its EFFECTIVE calendar: its own calendar AND the calendar of every assigned resource (a resource
//    without a Calen restricts nothing). Duration (DurPlan, hours), float and all four dates are measured in it;
//  * a lag is counted in the link calendar (Calen, default the project calendar): Hour as is, Day x MeanWorkDay of that calendar,
//    '% of volume' / 'Unit of volume' from the DurPlan / VolPlan of the predecessor (FS, SS) or the successor (FF, SF);
//  * StartDir -> CS_MSOA (early-start floor), FinDir -> CS_MEOB (late-finish ceiling); a Hammock is a task of type 'hammock';
//  * progress, DPH Duration | Productivity: FactStart and FactFin both <= the data date -> Complete (actStart/actEnd those instants, dur 0);
//    FactStart only, <= the data date -> Active (actStart that instant, dur = DurPlan = the work REMAINING: Spider exports DurSum = DurPlan + DurFact);
//    the data date is project.CurTime (unix seconds) when that field is set;
//    a volume SS lag from an Active predecessor is the volume still to do, from where its remaining work starts (link.fromRem, needs VolFact);
//  * Spider's automatic 00Str / 00Fin milestones are ordinary milestones (Thesis ALICE: their dates, float and delay reason are those of any milestone);
//    Switch / Trigger activities and links with f_UseInSched <> Yes (resource dependencies) are left out.
// task.spider keeps what Spider exported (ES / EF / LS / LF as UTC wall-clock ms, TFh / FFh in hours, critical) for the parity gate.
// task.cal = the effective calendar (total / finish float, dates), task.plainCal = the activity's own calendar (free float, super / flex reserves and
// their days, analysis/parity/spiderFloats.js); net.calMeta[key].hoursPerDay = the MeanWorkDay of either.
export function networkFromSpider(input: any, { unit = 60000, forced = null, cpmPools = false }: { unit?: number; forced?: any; cpmPools?: boolean } = {}): any {
  const sp = parseSpiderJSON(input);
  const warnings: string[] = [];
  const model: any = readSpiderCalendarModel(sp, warnings);
  const U = 3600000 / unit; // units per hour
  const ms = (v: any): number | null => { const d = parseSpiderDate(v); return d ? d.getTime() : null; };
  const nm = (v: any): number => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };
  // F69 minimum continuous chunk in units: Hour | Day (a day = the calendar's mean work day); projChunk = the project-wide WORKMIN of source.schedmate.interruptions
  const chunkU = (n: number, unit: any, cal: string): number => Math.round(n * (/^day/i.test(String(unit || 'Hour')) ? (calMeta[cal].hoursPerDay || 8) : 1) * U);
  const ip = sp.schedmate && sp.schedmate.interruptions, projChunk = ip && ip.mode !== 'off' && ip.minChunk > 0 ? ip : null;
  // F69 work interruption stages (source.workInterruptions: OperCode, Stage, Volume %, Lag, LagUnit Hour | Day): the duration already includes the lags;
  // [{ pct, lag }] in units, the last lag 0. Fewer than two stages, volumes not adding to 100 or lags that swallow the duration = no pattern.
  const stageRows = new Map<string, any[]>();
  for (const r of sp.workInterruptions || []) { const c = String(r.OperCode); if (!stageRows.has(c)) stageRows.set(c, []); stageRows.get(c)!.push(r); }
  const stagesOf = (code: string, cal: string, durU: number) => {
    const rs = (stageRows.get(code) || []).slice().sort((x: any, y: any) => nm(x.Stage) - nm(y.Stage));
    const st = rs.map((r: any, k: number) => ({ pct: nm(r.Volume), lag: k === rs.length - 1 ? 0 : chunkU(nm(r.Lag), r.LagUnit, cal) }));
    return st.length > 1 && st.every((x: any) => x.pct > 0 && x.lag >= 0) && Math.abs(st.reduce((q: number, x: any) => q + x.pct, 0) - 100) < 1e-6 && st.reduce((q: number, x: any) => q + x.lag, 0) < durU ? { stages: st } : {};
  };
  const rows: any[] = sp.activities || [];
  // Switch and Trigger activities are zero-duration decisions / risk events; the branch they do not take is cancelled (analysis/parity/branches.js, F61)
  const usable = rows;
  const bs = branchState({
    acts: usable.map((a: any) => ({ code: String(a.Code), dph: String(a.DPH || ''), state: a.f_SwitchState, prob: a.f_TriggerProb })),
    links: (sp.links || []).filter((l: any) => String(l.f_UseInSched === undefined ? 'Yes' : l.f_UseInSched) === 'Yes' && String(l.f_ResourLink) !== 'Yes').map((l: any) => ({ from: String(l.PredCode), to: String(l.SuccCode), cond: l.f_LinkCondition })),
    mostLikely: sp.schedmate && sp.schedmate.mostLikely, forced,
  });
  const byCode = new Map<string, any>(usable.map((a: any) => [String(a.Code), a]));
  const obs = (sp.obsCont && sp.obsCont[0]) || {};
  const starts = usable.map((a: any) => ms(a.AsapStart) ?? ms(a.Start)).filter((v: number | null): v is number => v != null);
  const curRaw = sp.project && sp.project.CurTime;
  const curNum = curRaw != null && String(curRaw).trim() !== '' ? Number(curRaw) : NaN;
  const dataDate = Number.isFinite(curNum) ? curNum * 1000 : (ms(obs.AsapStart) ?? (starts.length ? Math.min(...starts) : Date.UTC(2024, 0, 1, 8)));
  const dirs = usable.flatMap((a: any) => [ms(a.StartDir), ms(a.FinDir)]).filter((v: number | null): v is number => v != null);
  const facts = usable.flatMap((a: any) => [ms(a.FactStart), ms(a.FactFin)]).filter((v: number | null): v is number => v != null);
  const anchors = [dataDate, ...dirs, ...facts];
  const from = Math.min(...anchors) - 400 * DAY, to = Math.max(...anchors) + 30 * 366 * DAY;
  let projCalCode = model.defaultCal;
  if (!projCalCode) { projCalCode = 'std'; model.calendars.std = { code: 'std', name: 'Standard 5d', weekCode: 'std', meanWorkDay: 8, hours: [8, 8, 8, 8, 8, 0, 0], main: true, exceptions: [] }; model.weeks.std = { code: 'std', name: 'Standard 5d', hours: [8, 8, 8, 8, 8, 0, 0], days: [0, 1, 2, 3, 4, 5, 6].map(d => (d < 5 ? [[480, 960]] : [])) }; warnings.push('no calendars in the file: assumed Mon-Fri 08:00-16:00'); }
  const known = (c: any): string | null => (c && model.calendars[String(c)] ? String(c) : null);
  const shiftFns: Record<string, any> = {}, cals: Record<string, WorkCalendar> = {}, calMeta: Record<string, any> = {};
  const shiftsFn = (code: string) => (shiftFns[code] = shiftFns[code] || spiderShiftsFn(model, code, from, to, warnings));
  // mean working hours of a working day over the first year of the calendar (the MeanWorkDay of an effective calendar)
  const meanHours = (wc: WorkCalendar): number => {
    const byDay = new Map<number, number>();
    for (let i = 0; i < wc.starts.length; i++) { const d = Math.floor(wc.starts[i] / DAY); if (d * DAY < dataDate - DAY) continue; if (d * DAY > dataDate + 364 * DAY) break; byDay.set(d, (byDay.get(d) || 0) + (wc.ends[i] - wc.starts[i])); }
    const v = [...byDay.values()]; return v.length ? v.reduce((a, b) => a + b, 0) / v.length / 3600000 : 0;
  };
  const calCodes: Record<string, string[]> = {}; // effective calendar key -> the calendar codes it intersects (calWith)
  const calFor = (codes: string[], quiet = false): any => {
    const key = codes.join('+');
    if (cals[key]) return key;
    let wc: WorkCalendar;
    if (codes.length === 1) wc = new WorkCalendar(shiftsFn(codes[0]), from, to, unit);
    else {
      const fns = codes.map(shiftsFn);
      wc = new WorkCalendar((d: number) => { let acc = fns[0](d); for (let k = 1; k < fns.length && acc.length; k++) acc = intersectShifts(acc, fns[k](d)); return acc; }, from, to, unit);
      if (!wc.total) { if (quiet) return null; warnings.push(`calendars ${key} never work at the same time: the activity calendar ${codes[0]} is used alone`); return calFor([codes[0]]); }
    }
    cals[key] = wc; calCodes[key] = codes;
    const c0 = model.calendars[codes[0]];
    calMeta[key] = { id: key, name: codes.length === 1 ? c0.name : codes.map(c => model.calendars[c].name).join(' AND '), hoursPerDay: codes.length === 1 ? c0.meanWorkDay : Math.round(meanHours(wc) * 1e6) / 1e6, week: c0.hours, exceptions: [...new Set(codes.flatMap(c => model.calendars[c].exceptions.map((e: any) => e.code)))].length, effective: codes.length > 1 };
    return key;
  };
  const projCal = calFor([projCalCode]);
  // overlap rule (SchedMate calendar option, F03, kept on the source as schedmate.overlap): 'default' = the activity calendar AND its
  // resources' calendars (Spider); 'activity' = the activity calendar alone
  // 'code' = only the resource calendars whose code is in schedmate.overlapCodes join the intersection
  const activityOnly = !!(sp.schedmate && sp.schedmate.overlap === 'activity');
  const ovCodes = sp.schedmate && sp.schedmate.overlap === 'code' ? new Set((sp.schedmate.overlapCodes || []).map(String)) : null;
  const calOfAct = (a: any): string => {
    let ac = known(a.Calen);
    if (!ac) { if (a.Calen) warnings.push(`activity ${a.Code}: calendar '${a.Calen}' is not in the file, the project calendar ${projCalCode} is used`); ac = projCalCode; }
    const rc: string[] = activityOnly ? [] : (model.assigns[String(a.Code)] || []).map((r: any) => model.resources[r]).filter((c: any) => c && (!ovCodes || ovCodes.has(String(c))) && (known(c) || (warnings.push(`resource calendar '${c}' is not in the file, ignored`), false)));
    const key = calFor([...new Set<string>([ac as string, ...rc])].sort());
    // a calendar with no working time (a blank week) cannot place any work: dates, floats and links through the activity are not meaningful
    if (!cals[key].total) warnings.push(`activity ${a.Code}: calendar ${key} has no working time at all, its dates and floats are not meaningful`);
    return key;
  };
  const index: Record<string, number> = {}, tasks: any[] = [];
  const h = (v: any): number => nm(v);
  // [H] lower bound of a stretched (f_Adjusted) activity: workload at the highest load, WorkLoadPlan / (Number x LoadMin / 100) (see spiderDrag.js)
  const minDur = new Map<string, number>();
  // A DPH = Productivity activity stores no DurPlan in a .sprj (Spider calculates it): VolPlan / the sum of Number x Load / 100 x Prod over its assignments that carry a Number
  // (probes CPM10, CPM34, RSC14, RSC20). ASSUMED for a Load below 100 and for several resources outside any pool (no probe has either). The members of one skill pool
  // are alternatives, one counts (RSC14: R1 and R2 of pool S, Number 1, Prod 10, export DurPlan 10 h); a crew row is not read.
  const poolOf = new Map<string, string>(); // resource -> first skill pool it belongs to
  for (const r of sp.resourcesSkillsCont || []) if (!poolOf.has(String(r.ResCode))) poolOf.set(String(r.ResCode), String(r.ResPoolCode));
  const prodRows = new Map<string, Map<string, number>>(); // activity -> Map(pool or row index -> best rate): pool members are alternatives, other rows add up
  (sp.assigns || []).forEach((r: any, i: number) => {
    if (r.Number === undefined || r.Number === '') return;
    const c = String(r.OperCode), rate = nm(r.Number) * (spiderLoad(r) / 100) * nm(r.Prod), k = poolOf.get(String(r.ResCode)) ?? 'row' + i;
    if (!prodRows.has(c)) prodRows.set(c, new Map());
    const cm = prodRows.get(c)!;
    cm.set(k, Math.max(cm.get(k) || 0, rate));
  });
  // cpmPools (Spider CPM, resources unlimited): a Productivity activity that has not started is planned with the SLOWEST member of each pool it draws on, at the Number booked on the
  // pool, and its duration is recomputed from VolPlan whatever DurPlan a levelled file stored (probe cpm_v2_check 1km_road.002: the stored levelled state has drc on exc, Prod 32, DurPlan
  // 125 h; the CPM export has it on ex1, Prod 27, 4000 / 27 h; trn and pnd are on ex1, the slowest, in both). ASSUMED: "slowest member" is one of four readings that fit (slowest,
  // cheapest, last of the list, Code ascending); only this one export separates a CPM pick from a levelled one.
  const cpmPoolAct = new Set<string>(); // Productivity activities planned from a pool member
  if (cpmPools) {
    const g = new Map<string, Map<string, { u: number; p: number; n: number; m: number }>>(); // activity -> pool -> { u: booked Number x Load / 100, p: lowest Prod, n: member rows with a Number, m: member rows }
    for (const r of sp.assigns || []) {
      const k = poolOf.get(String(r.ResCode)), p = nm(r.Prod); if (k === undefined) continue;
      const c = String(r.OperCode), e = g.get(c) || g.set(c, new Map()).get(c)!, q = e.get(k) || e.set(k, { u: 0, p: 0, n: 0, m: 0 }).get(k)!;
      q.m++; if (r.Number !== undefined && r.Number !== '') { q.n++; q.u = Math.max(q.u, nm(r.Number) * (spiderLoad(r) / 100)); }
      if (p > 0) q.p = q.p ? Math.min(q.p, p) : p;
    }
    for (const [c, e] of g) { const rows = prodRows.get(c); if (!rows) continue; for (const [k, q] of e) if (q.n === 1 && q.m > 1 && q.u > 0 && q.p > 0) { rows.set(k, q.u * q.p); cpmPoolAct.add(c); } }
  }
  const prodRate = new Map<string, number>([...prodRows].map(([c, m]) => [c, [...m.values()].reduce((x, y) => x + y, 0)]));
  const prodH = (a: any): number => (a && String(a.DPH) === 'Productivity' && a.DurPlanD === undefined && (prodRate.get(String(a.Code)) || 0) > 0 ? nm(a.VolPlan) / prodRate.get(String(a.Code))! : 0);
  for (const r of sp.assigns || []) { const wl = nm(r.WorkLoadPlan); if (wl > 0) { const d = wl / ((nm(r.Number) || 1) * ((nm(r.LoadMin) || 100) / 100)); const c = String(r.OperCode); minDur.set(c, Math.max(minDur.get(c) || 0, d)); } }
  for (const a of usable) {
    const code = String(a.Code), dph = String(a.DPH || (a.DurPlan !== undefined ? 'Duration' : 'Milestone'));
    const cal = calOfAct(a);
    const cancelled = bs.cancelled.has(code);
    const factS = ms(a.FactStart), factF = ms(a.FactFin);
    // Spider writes DurPlan one second short of the duration it schedules with on some Productivity rows (1 km road ct1 / ct2: DurPlan 32.43222 h, DurPlanD 3.24325 d x MeanWorkDay 10 h
    // = 116757 s, and the dates span 116757 s): DurPlanD x MeanWorkDay of the activity calendar wins when it is within a second of DurPlan, else DurPlan stays the input.
    // ASSUMED (cause d): evidence is two rows of one export; the pack never shows the two disagreeing by more than that second.
    const durDays = a.DurPlanD !== undefined && a.DurPlanD !== '' ? nm(a.DurPlanD) * (calMeta[cal].hoursPerDay || 8) : null;
    const durH = dph === 'Milestone' || dph === 'Switch' || dph === 'Trigger' || cancelled ? 0 : cpmPoolAct.has(code) && dph === 'Productivity' && factS == null && (prodRate.get(code) || 0) > 0 ? Math.ceil(nm(a.VolPlan) / prodRate.get(code)! * 3600) / 3600 : a.DurPlan !== undefined && a.DurPlan !== '' ? (durDays != null && Math.abs(durDays - nm(a.DurPlan)) * 3600 <= 1.01 ? durDays : nm(a.DurPlan)) : durDays != null ? durDays : prodH(a);
    let status = 'NotStart', actStart: number | null = null, actEnd: number | null = null, durU = Math.round(durH * U);
    const timed = dph === 'Duration' || dph === 'Productivity';
    if (timed && factS != null && factF != null && factS <= dataDate && factF <= dataDate) {
      status = 'Complete'; actStart = factS; actEnd = factF; durU = 0;
    } else if (dph === 'Milestone' && factS != null && factS <= dataDate) {
      status = 'Complete'; actStart = factS; actEnd = factF != null && factF <= dataDate ? factF : factS; durU = 0; // a milestone that happened: its actual instant
    } else if (timed && factS != null && factF == null && factS <= dataDate) {
      // F162: all the volume is done (VolFact == VolPlan > 0) but the scenario export dropped FactFin: Spider shows it finished, not
      // re-planned. The finish is FactStart + DurFact working hours on the effective calendar. The recorded actual duration (DurFact > 0)
      // separates it from a synthetic half-done row that stores no actual duration: a completed activity has run, so it has DurFact.
      // ASSUMED (fit on drl only, the one Spider row that completes without FactFin, seen in the 9 exp/opt/pes .003-.005 copies): VolPlan is
      // the REMAINING volume (trn road .005: VolPlan 1650 + VolFact 350 = VolSum 2000), so VolFact == VolPlan is not a semantic "done"; the
      // scenario copy keeps a stale VolPlan / DurPlan for drl while Spider's own export of that copy shows it finished. Both this guard and the
      // whole-day rounding below reproduce Spider's 01/08 18:00 on those 9 rows; a second sample of this case would confirm or refute them.
      if (sp.schedmate?.remainingWorkIsExplicit !== true && nm(a.VolPlan) > 0 && nm(a.VolFact) === nm(a.VolPlan) && nm(a.DurFact) > 0) {
        status = 'Complete'; actStart = factS;
        // The finish falls at the end of the last working day the activity touched, so DurFact is rounded up to a
        // whole working day of the effective calendar (drl: 56 h over a 6-day span -> 6 x 10 h = 60 h -> 18:00, not the
        // 14:00 that the net 56 h gives). A DurFact that is already whole days (the F162 probe, 16 h on 8 h days) is unchanged.
        const hpd = calMeta[cal].hoursPerDay || 8;
        actEnd = cals[cal].add(factS, Math.round(Math.ceil(nm(a.DurFact) / hpd) * hpd * U), false); durU = 0;
      } else { status = 'Active'; actStart = factS; } // DurPlan is already the remaining duration (DurSum = DurPlan + DurFact)
    }
    const cstr: { type: string; t: number }[] = [];
    const sd = ms(a.StartDir), fd = ms(a.FinDir);
    if (sd != null) cstr.push({ type: 'CS_MSOA', t: sd });
    if (fd != null) cstr.push({ type: 'CS_MEOB', t: fd });
    index[code] = tasks.length;
    tasks.push({
      id: code, code, name: String(a.Name || code), type: dph === 'Hammock' ? 'hammock' : 'task', status, cal,
      // plainCal = the activity's own calendar without its resources' (analysis/parity/spiderFloats.js: free float of a hammock, super and flex
      // reserves and their days are counted in it; total and finish float in the effective calendar `cal`)
      plainCal: calFor([known(a.Calen) || projCalCode]),
      dur: durU, actStart, actEnd, cstr: cancelled ? [] : cstr, extES: null, extLF: null, ...(cancelled ? { cancelled: true } : {}),
      // F69: Split = Yes (the levelling may interrupt it, when the project allows interruptions), its minimum continuous chunk
      // (f_InterruptNotLong = Yes switches it on, f_InterruptNotLongDur in f_InterruptNotLongUnit Hour | Day; a number in f_InterruptNotLong = a source
      // SchedMate wrote before that), f_ContinuousWork = Yes (no calendar break inside the activity)
      ...(String(a.Split) === 'Yes' ? { split: true, minChunk: Math.max(chunkU(nm(String(a.f_InterruptNotLong) === 'Yes' ? a.f_InterruptNotLongDur : a.f_InterruptNotLong), a.f_InterruptNotLongUnit, cal), projChunk ? chunkU(projChunk.minChunk, projChunk.minChunkUnit, cal) : 0) } : {}),
      ...(String(a.f_ContinuousWork) === 'Yes' ? { continuous: true } : {}),
      ...(dph === 'Hammock' && String(a.f_IsSatellite) === 'Yes' ? { satellite: true } : {}), // ACT-005: the main is named below, once the links are read
      ...(status === 'NotStart' && !cancelled ? stagesOf(code, cal, durU) : {}), // planned stages: a rigid pattern in the leveller (spiderRsc.js)
      ownCal: calFor([known(a.Calen) || projCalCode]), // the activity's own calendar without its resources' (the drag calendar, spiderDrag.js)
      spider: { dph, durH, adjusted: String(a.f_Adjusted) === 'Yes', minDurH: minDur.get(code) || 0, prior: nm(a.Prior), alap: String(a.Alap || 'ASAP'), calen: String(a.Calen || projCalCode), resources: model.assigns[code] || [], ES: ms(a.AsapStart) ?? ms(a.Start), EF: ms(a.AsapFin) ?? ms(a.Fin), LS: ms(a.AlapStart), LF: ms(a.AlapFin), TFh: h(a.Reserv), FFh: h(a.f_FreeReservH), critical: a.f_Critical === '1' },
      p6: null,
    });
  }
  const links: any[] = [], resourceLinks: any[] = [];
  for (const l of sp.links || []) {
    const pc = String(l.PredCode), sc = String(l.SuccCode);
    // resource dependencies Spider generated in an earlier levelling (f_ResourLink = Yes, not used in scheduling): kept apart for spiderRsc.js
    if (String(l.f_ResourLink) === 'Yes' && index[pc] != null && index[sc] != null) resourceLinks.push({ from: index[pc], to: index[sc] });
    if (String(l.f_UseInSched === undefined ? 'Yes' : l.f_UseInSched) !== 'Yes') continue;
    if (!linkLive(bs, { from: pc, to: sc, cond: l.f_LinkCondition })) continue; // a branch not taken, or a cancelled end
    const a = index[pc], b = index[sc];
    if (b == null || a == null) { warnings.push(`link ${pc}->${sc}: unknown or unsupported activity, dropped`); continue; }
    const type = ({ 'Finish-Start': 'FS', 'Start-Start': 'SS', 'Finish-Finish': 'FF', 'Start-Finish': 'SF' } as Record<string, string>)[String(l.TypeSF)] || 'FS';
    // lag -> hours: Time (Hour, Day x MeanWorkDay of the lag calendar) or Volume ('% of volume', 'Unit of volume' of the reference activity)
    const lagHours = (lag: number, unitName: string, lagType: any, lcode: string, refCode: string, ss = false) => {
      let lagH = 0, volLag: { k: number } | null = null, fromRem = false; // volLag: hours of lag per hour of the reference activity's CURRENT duration (volume lags scale with it, spiderDrag.js)
      if (lag !== 0) {
        if (String(lagType) === 'Volume') {
          const ref = byCode.get(refCode), dur = ref && ref.DurPlan !== undefined && ref.DurPlan !== '' ? nm(ref.DurPlan) : prodH(ref), vol = nm(ref && ref.VolPlan);
          const rt = tasks[index[refCode]];
          if (rt && rt.status === 'Active' && dur > 0 && vol > 0) {
            // started reference: DurPlan / VolPlan are the REMAINING work at its current rate. A % of volume counts on the whole volume
            // (VolFact + VolPlan); a SS lag from the started predecessor has partly run, only the volume still to do counts and it runs from
            // where the remaining work starts (fromRem). FS / FF / SF lags count in full.
            const fact = nm(ref.VolFact), lv = /^%/.test(unitName) ? lag / 100 * (vol + fact) : lag, rem = ss ? Math.max(0, lv - fact) : lv;
            return { lagH: rem / vol * dur, volLag: { k: rem / vol }, fromRem: ss };
          }
          if (unitName === '% of volume' || unitName === '% of Volume') { lagH = dur > 0 ? lag / 100 * dur : 0; volLag = { k: lag / 100 }; }
          else if (/^unit of volume$/i.test(unitName)) { lagH = vol > 0 && dur > 0 ? lag / (vol / dur) : 0; volLag = vol > 0 ? { k: lag / vol } : null; }
        } else if (/^day$/i.test(unitName)) lagH = lag * (model.calendars[lcode].meanWorkDay || 8);
        else lagH = lag;
      }
      return { lagH, volLag, fromRem };
    };
    const lc = known(l.Calen) || projCalCode;
    const first = lagHours(nm(l.Lag), String(l.LagUnit || 'Hour'), l.LagType, lc, type === 'FF' || type === 'SF' ? sc : pc, type === 'SS');
    let lagH = first.lagH, vol: { k: number; ref: number } | null = first.volLag && { k: first.volLag.k, ref: type === 'FF' || type === 'SF' ? b : a };
    // double link (f_Double = Yes; probe CPM27_double_lag, doc "P2 not earlier than P1"): P1 = predecessor anchor + first lag; P2 = the successor's own
    // anchor point + the second lag (f_LagType2 / f_Lag2 / f_LagUnit2 / f_Calen2); P2 >= P1. The pair has ONE constraint, not two: the plain
    // link is NOT enforced (CPM27: B starts a day before A's finish). FS / SS: succ start = P1 - lag2. FF / SF: succ finish = P1 + lag2.
    // ASSUMED: the sign for FF / SF (mirror of FS / SS, no export has one), and a second lag in another calendar counts in the link calendar.
    // A volume lag keeps scaling with its reference (DRAG) only when the other lag is zero.
    if (String(l.f_Double) === 'Yes') {
      const lc2 = known(l.f_Calen2) || lc, second = lagHours(nm(l.f_Lag2), String(l.f_LagUnit2 || 'Hour'), l.f_LagType2 || 'Time', lc2, sc), sg = type === 'FS' || type === 'SS' ? -1 : 1;
      vol = first.volLag && !second.lagH ? vol : second.volLag && !first.lagH ? { k: sg * second.volLag.k, ref: b } : null;
      lagH += sg * second.lagH;
    }
    links.push({ from: a, to: b, type, lag: Math.round(lagH * U), cal: calFor([lc]), raw: l, ...(first.fromRem ? { fromRem: true } : {}), ...(vol ? { volK: vol.k, volRef: vol.ref } : {}) });
  }
  // ACT-005 satellite hammock (f_IsSatellite = Yes): it follows its main activity, interruptions included (spiderRsc.js hands it the main's working pieces).
  // ASSUMED: Spider's export names no main field, so the main is the one non-hammock activity that supplies every link of the satellite; else it stays an ordinary hammock.
  tasks.forEach((t, i) => {
    if (!t.satellite) return;
    const from = [...new Set(links.filter(l => l.to === i).map(l => l.from))];
    if (from.length === 1 && tasks[from[0]].type !== 'hammock') t.main = from[0];
    else warnings.push(`satellite ${t.code}: its links must all come from one activity (its main); treated as an ordinary hammock`);
  });
  const hasSucc = new Uint8Array(tasks.length), hasPred = new Uint8Array(tasks.length);
  for (const l of links) { hasSucc[l.from] = 1; hasPred[l.to] = 1; }
  // the effective calendar `key` AND the calendar `code` (ASG-003: the calendar of a team joins the overlap in the leveller); null when `code` is not in the file or never works with it
  // The F03 overlap option governs it like a resource calendar (CAL-002): 'activity' = the activity calendar alone, 'code' = only the listed codes join.
  const calWith = (key: string, code: any) => {
    if (activityOnly || (ovCodes && !ovCodes.has(String(code)))) return key;
    const base = calCodes[key]; if (!base || !known(code)) return null;
    const codes = [...new Set([...base, String(code)])].sort();
    return codes.length === base.length ? key : calFor(codes, true);
  };
  const net = {
    source: 'Spider', unit, dataDate, cals, calMeta, tasks, links, resourceLinks, warnings,
    options: { profile: 'spider', lagCal: 'rcal_Predecessor', projCal, floatType: 'FT_SF', criticalType: 'CT_TotFloat', criticalUnits: Math.floor(0.01 * U), retained: true, progress: 'Retained logic',
      // F69 scheduling option (source.schedmate.interruptions): null = interruptions disabled (every activity continuous, the default);
      // { mode: 'allow' } = Split activities may be interrupted; { mode: 'restrict', restrictH } = and no pause longer than restrictH working hours
      interruptions: sp.schedmate && sp.schedmate.interruptions && sp.schedmate.interruptions.mode !== 'off' ? { ...sp.schedmate.interruptions, restrict: sp.schedmate.interruptions.mode === 'restrict' ? Math.round((Number(sp.schedmate.interruptions.restrictH) || 0) * U) : null } : null },
    optionRows: null,
    info: { project: String(obs.Name || (sp.project && sp.project.Name) || ''), projId: String((sp.project && sp.project.Code) || ''), version: String((sp.project && sp.project.Version) || ''), dataDate, external: 0, openEnds: tasks.filter((t, i) => t.type !== 'hammock' && (!hasSucc[i] || !hasPred[i])).length },
  };
  Object.defineProperty(net, 'calWith', { value: calWith }); // not enumerable: a net stays plain data
  return net;
}
