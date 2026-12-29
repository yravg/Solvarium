// The plan an XER export writes and its round trip checks (audit v2, W5): the app's computed numbers of a version, per activity, in the units an XER holds
// (instants in ms on the file's wall clock, hours). The writer stamps them into TASK / PROJECT / CALENDAR / TASKRSRC (applyPlan) and the round trip reads the
// written file back as raw rows and compares it with the same plan (planDiffs), never with the writer's own output (decision #16).
//
//   spiderPlan(project, a, run)       -> plan   the Spider minute CPM (spiderAnalysis) or, with `run`, the Spider RSC levelled plan on screen
//   dayPlan(project, res, cpm, start) -> plan   the day grid (CPM or an AIRL levelled plan); dates compared by calendar day, durations in days
//   planFor(project, o)               -> plan   the plan of a stored version: { profile, level, res, cpm, start }
//   applyPlan(xer, project, plan, o)  -> xer    o.code = the project code (proj_short_name), o.baseline = a plan whose dates become target_* (E8)
//   planDiffs(xer, project, plan)     -> rows   [{ id, field, source, file }]: dates ±1 min, float / hours ±0.01 h, cost ±0.01, status, links and lags
//   shortName(code, name)             -> string P6 project ID (40 characters, no tab / line break)
// plan = { kind: 'spider' | 'spider-rsc' | 'day' | 'airl', byDay, dataDate, finish, rows: Map code -> row, cals?, assigns?, lags? (Map 'from>to>FS' -> hours) }
// row  = { status, type, cal, actStart, actEnd, ES, EF, LS, LF, TFh, FFh, origH, remH, pct, critical, cost }
import { parseXER, writeXER } from './xer.js';
import { milestoneKind } from '../engine/engine.js';
import { spiderAnalysis } from '../analysis/parity/api.js';
import { runSpiderLevel } from '../analysis/parity/spiderLevel.js';
import { p6Stamp } from '../analysis/p6dates/p6dates.ts';
import type { ExportFinding } from './xerCheck.ts';

export interface XerPlanRow {
  status: string;
  type: string;
  cal: string;
  hpd?: number;
  actStart: number | null;
  actEnd: number | null;
  ES: number | null;
  EF: number | null;
  LS: number | null;
  LF: number | null;
  TFh: number | null;
  FFh: number | null;
  origH?: number;
  remH?: number;
  origD?: number;
  remD?: number;
  pct: number | null;
  critical: boolean | null;
  cost: number;
  [k: string]: any;
}

export interface XerPlan {
  kind: 'spider' | 'spider-rsc' | 'day' | 'airl';
  byDay: boolean;
  dataDate: number;
  finish: number | null;
  rows: Map<string, XerPlanRow>;
  cals?: Record<string, { name: string; hpd: number; cal: Record<string, any> }>;
  assigns?: Map<string, Record<string, any>>;
  lags?: Map<string, number>;
}

export interface PlanForOptions {
  profile?: string | null;
  level?: Record<string, any> | null;
  res?: Record<string, any> | null;
  cpm?: Record<string, any> | null;
  start?: string;
}

export interface PlanDiffRow {
  id: string;
  field: string;
  source: string;
  file: string;
}

const H = 3600000, DAY = 86400000, MIN = 60000;
const num = (v: unknown): number => { const n = parseFloat(v as any); return Number.isFinite(n) ? n : 0; };
const r2 = (x: number): number => Math.round(x * 100) / 100;
const msOf = (s: unknown): number | null => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null; };
const stamp = (ms: number | null | undefined): string => (ms == null ? '' : p6Stamp(ms));

/** P6 project ID: the project code, trimmed to P6's 40 characters; a long name keeps a hash of the whole so two projects never collide */
export function shortName(code: unknown, name?: unknown): string {
  const s = String(code || name || 'SCHEDMATE').replace(/[\t\r\n]+/g, ' ').trim() || 'SCHEDMATE';
  if (s.length <= 40) return s;
  let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return s.slice(0, 33) + '-' + h.toString(36).slice(0, 6).toUpperCase();
}

// ------------------------------------------------------------ Spider
// Complete: original = the working time between the actuals on the activity's calendar, remaining 0; Active: worked up to the data date + remaining.
export function spiderPlan(project: Record<string, any>, a: Record<string, any>, run: Record<string, any> | null = null): XerPlan {
  const net = a.net, U: number = net.unit, rows = new Map<string, XerPlanRow>(), acts = new Map<string, Record<string, any>>(project.activities.map((x: Record<string, any>) => [x.id, x]));
  const assigns = new Map<string, Record<string, any>>(), costOf: Record<string, number> = {};
  for (const r of (project.spiderSource && project.spiderSource.assigns) || []) { assigns.set(String(r.OperCode) + '|' + String(r.ResCode), r); costOf[r.OperCode] = (costOf[r.OperCode] || 0) + r2(num(r.CostTotal)); }
  const lv: Map<string, Record<string, any>> | null = run && run.ok ? run.rows : null;
  let finish = -Infinity;
  net.tasks.forEach((t: Record<string, any>) => {
    const r = a.byCode.get(t.code); if (!r) return;
    const c = net.cals[t.cal], wh = (x: number | null, y: number | null) => (c && x != null && y != null ? (c.idx(y) - c.idx(x)) * U / H : 0);
    const done = t.status === 'Complete', act = t.status === 'Active';
    const remH = done ? 0 : t.dur * U / H;
    const origH = done ? wh(t.actStart, t.actEnd) : act ? wh(t.actStart, net.dataDate) + remH : remH;
    const L = lv && lv.get(t.code), ES = done ? t.actStart : L ? L.S : r.ES, EF = done ? t.actEnd : L ? L.F : r.EF;
    const ms = t.spider && /^(Milestone|Switch|Trigger)$/.test(t.spider.dph) && acts.get(t.code) ? milestoneKind({ ...acts.get(t.code), dur: 0 }) : null;
    finish = Math.max(finish, EF);
    rows.set(t.code, {
      status: t.status, type: t.type === 'hammock' ? 'TT_LOE' : ms === 'finish' ? 'TT_FinMile' : ms ? 'TT_Mile' : 'TT_Task', cal: t.cal,
      actStart: done || act ? t.actStart : null, actEnd: done ? t.actEnd : null, ES, EF, LS: done ? null : r.LS, LF: done ? null : r.LF,
      TFh: done || r.tfH == null ? null : r.tfH, FFh: done || r.freeH == null ? null : r.freeH, origH, remH,
      pct: done ? 100 : act && origH > 0 ? r2((origH - remH) / origH * 100) : 0, critical: !done && !!r.critical,
      cost: costOf[t.code] || 0,
    });
  });
  const cals: Record<string, { name: string; hpd: number; cal: Record<string, any> }> = {}; for (const t of net.tasks) if (!cals[t.cal]) cals[t.cal] = { name: (net.calMeta[t.cal] || {}).name || 'Calendar ' + t.cal, hpd: (net.calMeta[t.cal] || {}).hoursPerDay || 8, cal: net.cals[t.cal] };
  // the lag each link schedules with, in hours (a volume lag as the hours it comes to): with these P6 re-schedules the file to the app's dates
  const lags = new Map<string, number>(net.links.map((l: Record<string, any>) => [net.tasks[l.from].code + '>' + net.tasks[l.to].code + '>' + l.type, l.lag * U / H]));
  return { kind: lv ? 'spider-rsc' : 'spider', byDay: false, dataDate: net.dataDate, finish: Number.isFinite(finish) ? finish : null, rows, cals, assigns, lags };
}

// ------------------------------------------------------------ day grid
// Finish dates are exclusive day indexes: the last working day is F - 1, stamped at its shift end. A start milestone sits at the start of the first working day
// on or after its day, a finish milestone at the end of the last working day before it (so no milestone falls on a non-work day, E5).
export function dayPlan(project: Record<string, any>, res: Record<string, any> | null, cpm: Record<string, any> | null, start?: string): XerPlan {
  const day0 = msOf(start) ?? Date.UTC(2024, 0, 1), rows = new Map<string, XerPlanRow>(), plan = cpm && cpm.ok ? cpm : null;
  let finish = -Infinity;
  for (const a of project.activities) {
    const cal = project.calendars[a.cal] || project.calendars[project.defaultCal] || {};
    const hpd = cal.hoursPerDay > 0 ? cal.hoursPerDay : 8, h0 = hpd >= 24 ? 0 : 8, w = (t: number) => !cal.isWork || cal.isWork[t] !== false;
    const sMs = (t: number) => day0 + t * DAY + h0 * H, fMs = (t: number) => (hpd >= 24 ? day0 + t * DAY - MIN : day0 + (t - 1) * DAY + (h0 + hpd) * H);
    const kind = a.dur > 0 || (a.status === 'Complete' && a.actFinish > a.actStart) ? null : milestoneKind(a);
    const at = (t: number | null | undefined, fin: boolean): number | null => { if (t == null) return null; if (!kind) return fin ? fMs(t) : sMs(t); let d = kind === 'finish' ? t - 1 : t; for (let k = 0; k < 366 && !w(d); k++) d += kind === 'finish' ? -1 : 1; return kind === 'finish' ? fMs(d + 1) : sMs(d); };
    const S = res && res.S ? res.S[a.id] : null, F = res && res.F ? res.F[a.id] : null;
    const done = a.status === 'Complete', act = a.status === 'Active', remD = done ? 0 : act ? (a.remain != null ? a.remain : a.dur) : a.dur;
    const EF = at(F, true); if (EF != null) finish = Math.max(finish, EF);
    rows.set(a.id, {
      status: a.status || 'NotStart', type: kind === 'finish' ? 'TT_FinMile' : kind ? 'TT_Mile' : 'TT_Task', cal: a.cal, hpd,
      actStart: done || act ? sMs(a.actStart || 0) : null, actEnd: done ? fMs(a.actFinish != null ? a.actFinish : (a.actStart || 0) + a.dur) : null,
      ES: at(S, false), EF, LS: plan && plan.LS ? at(plan.LS[a.id], false) : null, LF: plan && plan.LF ? at(plan.LF[a.id], true) : null,
      TFh: done || !plan || !plan.TF || plan.TF[a.id] == null ? null : plan.TF[a.id] * hpd, FFh: null, origD: a.dur, remD, pct: null, critical: null,
      // the same units engine toXER writes on TASKRSRC (the P6 fraction unless edited since), at the day rate
      cost: Object.entries(a.req || {}).reduce((s, [rid, u0]: [string, any]) => { const r = (project.resources || []).find((x: Record<string, any>) => x.id === rid), raw = a.reqRaw && a.reqRaw[rid], u = raw > 0 && Math.max(1, Math.round(raw)) === u0 ? raw : u0; return s + (r && r.rate && u0 && a.dur > 0 ? r2(r.rate * u * a.dur) : 0); }, 0),
    });
  }
  return { kind: res && res !== cpm ? 'airl' : 'day', byDay: true, dataDate: day0 + (project.dataDate || 0) * DAY + 8 * H, finish: Number.isFinite(finish) ? finish : null, rows };
}

/** the plan of a stored version: the Spider minute CPM (and its RSC run when the version levels with Spider) for a Spider source on the Spider profile, else the day grid */
export function planFor(project: Record<string, any>, { profile = null, level = null, res = null, cpm = null, start }: PlanForOptions = {}): XerPlan {
  if (project.spiderSource && (profile == null || profile === 'spider')) {
    const a = spiderAnalysis(project);
    if (a && a.ok && !a.stale) return spiderPlan(project, a, level && level.on ? runSpiderLevel(project, level) : null);
  }
  return dayPlan(project, res || cpm, cpm, start);
}

/** what the file rounds or leaves out of this plan, as pre-export findings { code, ids, text } (the dialog names each one) */
export function planLosses(project: Record<string, any>, plan: XerPlan | null): ExportFinding[] {
  if (!plan || plan.byDay || !project.spiderSource) return [];
  const a = spiderAnalysis(project), net = a && a.net, out: ExportFinding[] = [];
  const add = (code: string, ids: string[], text: string) => out.push({ code, ids: [...new Set(ids)], text: text + (ids.length ? ' (' + new Set(ids).size + ')' : '') });
  if (net) {
    const vol: string[] = net.links.filter((l: Record<string, any>) => l.raw && l.raw.LagType === 'Volume' && l.lag).map((l: Record<string, any>) => net.tasks[l.to].code);
    if (vol.length) add('volume-lag', vol, 'Volume lags (% of volume), written as fixed hours');
    const eff: string[] = net.tasks.filter((t: Record<string, any>) => t.plainCal && t.cal !== t.plainCal).map((t: Record<string, any>) => t.code);
    if (eff.length) add('effective-calendar', eff, 'Activity calendars combined with resource calendars, written as one calendar each');
  }
  add('activity-costs', [], 'Activity-level costs (materials, fixed costs), not written: assignments carry their own cost only');
  return out;
}

// ------------------------------------------------------------ calendars (E10): the working intervals of each Spider calendar as P6 clndr_data
// Weekly pattern = the most common shifts of each weekday over the plan's span; every other day of the span is an exception with its own shifts (or none).
function clndrData(cal: Record<string, any>, from: number, to: number): { data: string; weekH: number } {
  const hm = (ms: number) => { const d = new Date(ms); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
  const sig = new Map<number, [string, string][]>(); // day -> 's|08:00|f|18:00 ...'
  for (let i = 0; i < cal.starts.length; i++) {
    const s = cal.starts[i], e = cal.ends[i]; if (e < from || s > to) continue;
    for (let d = Math.floor(s / DAY); d * DAY < e; d++) { const a = Math.max(s, d * DAY), b = Math.min(e, (d + 1) * DAY); if (b > a) sig.set(d, (sig.get(d) || []).concat([[hm(a), b === (d + 1) * DAY ? '00:00' : hm(b)]])); }
  }
  const shifts = (l: [string, string][] | undefined) => (l || []).map(([s, f], i) => '(0||' + i + '(s|' + s + '|f|' + f + ')())').join('');
  const key = (l: [string, string][] | undefined) => JSON.stringify(l || []);
  const d0 = Math.floor(from / DAY), d1 = Math.floor(to / DAY), byWd: Record<string, number>[] = [{}, {}, {}, {}, {}, {}, {}];
  for (let d = d0; d <= d1; d++) { const k = key(sig.get(d)); const b = byWd[new Date(d * DAY).getUTCDay()]; b[k] = (b[k] || 0) + 1; }
  const week = byWd.map(b => Object.entries(b).sort((x, y) => y[1] - x[1])[0]?.[0] || '[]');
  const days = week.map((k, j) => '(0||' + (j + 1) + '()(' + shifts(JSON.parse(k)) + '))').join('');
  const exc: string[] = [];
  for (let d = d0; d <= d1; d++) { const k = key(sig.get(d)); if (k !== week[new Date(d * DAY).getUTCDay()]) exc.push('(0||' + exc.length + '(d|' + (d + 25569) + ')(' + shifts(sig.get(d)) + '))'); }
  const hours = week.map(k => (JSON.parse(k) as [string, string][]).reduce((s, [a, b]) => s + ((msOf('2000-01-01 ' + (b === '00:00' ? '24:00' : b)) || 0) - (msOf('2000-01-01 ' + a) || 0)) / H, 0));
  return { data: '(0||CalendarData()((0||DaysOfWeek()(' + days + '))(0||Exceptions()(' + exc.join('') + '))))', weekH: r2(hours.reduce((s, h) => s + h, 0)) };
}

// ------------------------------------------------------------ writer
export function applyPlan(xer: string | Record<string, any>, project: Record<string, any>, plan: XerPlan, { code = null, baseline = null }: { code?: string | null; baseline?: XerPlan | Record<string, any> | null } = {}): string {
  const px: Record<string, any> = typeof xer === 'string' ? parseXER(xer) : xer, T = px.tables;
  const field = (t: Record<string, any>, f: string) => { if (!t.fields.includes(f)) t.fields.push(f); };
  const proj = T.PROJECT.rows.find((r: Record<string, any>) => r.export_flag === 'Y') || T.PROJECT.rows[0], pid = proj.proj_id, minute = !plan.byDay;
  const sn = shortName(code, project.name);
  proj.proj_short_name = sn;
  const root = (T.PROJWBS && T.PROJWBS.rows.find((w: Record<string, any>) => w.proj_id === pid && w.proj_node_flag === 'Y')); if (root) root.wbs_short_name = sn;
  const task = T.TASK, mine: Record<string, any>[] = task.rows.filter((r: Record<string, any>) => r.proj_id === pid);
  for (const f of ['task_type', 'early_start_date', 'early_end_date', 'late_start_date', 'late_end_date', 'target_start_date', 'target_end_date']) field(task, f);
  if (minute) for (const f of ['status_code', 'complete_pct_type', 'phys_complete_pct', 'act_start_date', 'act_end_date', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt', 'restart_date', 'reend_date', 'rem_late_start_date', 'rem_late_end_date', 'total_float_hr_cnt', 'free_float_hr_cnt', 'driving_path_flag']) field(task, f);
  // calendars: one P6 calendar per Spider (effective) calendar the activities schedule on, over the plan's span
  const calId: Record<string, string> = {};
  if (minute && plan.cals && T.CALENDAR) {
    let from = Infinity, to = -Infinity;
    for (const r of plan.rows.values()) for (const v of [r.actStart, r.ES, r.LF, r.EF]) if (v != null) { from = Math.min(from, v); to = Math.max(to, v); }
    const base = T.CALENDAR.rows[0] || {}; let n = 900;
    T.CALENDAR.rows = Object.entries(plan.cals).map(([k, c], i) => {
      const cd = clndrData(c.cal, from - 7 * DAY, to + 60 * DAY);
      calId[k] = String(++n);
      return { ...base, clndr_id: calId[k], default_flag: i === 0 ? 'Y' : 'N', clndr_name: c.name, clndr_type: 'CA_Base', day_hr_cnt: c.hpd, week_hr_cnt: cd.weekH, month_hr_cnt: r2(cd.weekH * 52 / 12), year_hr_cnt: r2(cd.weekH * 52), clndr_data: cd.data };
    });
    const def = T.CALENDAR.rows[0] ? T.CALENDAR.rows[0].clndr_id : '';
    for (const r of T.PROJECT.rows) r.clndr_id = def;
    for (const r of (T.RSRC || { rows: [] }).rows) r.clndr_id = def;
    for (const r of task.rows) r.clndr_id = def;
  }
  const bl = baseline && baseline.rows;
  for (const row of mine) {
    const p = plan.rows.get(row.task_code); if (!p) continue;
    row.task_type = row.task_type === 'TT_LOE' || row.task_type === 'TT_WBS' ? row.task_type : p.type; // E2: the type follows the activity, never its remaining duration
    if (minute || p.type !== 'TT_Task') { // the day grid's own stamps stay (they may carry P6's minutes); a milestone moves onto a working day (E5)
      row.early_start_date = stamp(p.ES); row.early_end_date = stamp(p.EF);
      if (p.LS != null || minute) { row.late_start_date = stamp(p.LS); row.late_end_date = stamp(p.LF); }
    }
    const b = bl && bl.get(row.task_code);
    if (b) { row.target_start_date = stamp(b.ES); row.target_end_date = stamp(b.EF); } // E8 decision #15: target dates from the version's baseline
    if (!minute) continue;
    if (calId[p.cal]) row.clndr_id = calId[p.cal];
    row.status_code = p.status === 'Complete' ? 'TK_Complete' : p.status === 'Active' ? 'TK_Active' : 'TK_NotStart';
    row.complete_pct_type = 'CP_Drtn'; row.phys_complete_pct = p.pct;
    row.act_start_date = stamp(p.actStart); row.act_end_date = stamp(p.actEnd);
    row.target_drtn_hr_cnt = +(p.origH || 0).toFixed(4); row.remain_drtn_hr_cnt = +(p.remH || 0).toFixed(4); // E3: hours, never rounded to days
    row.restart_date = p.status === 'Complete' ? '' : stamp(p.ES); row.reend_date = p.status === 'Complete' ? '' : stamp(p.EF);
    row.rem_late_start_date = stamp(p.LS); row.rem_late_end_date = stamp(p.LF);
    row.total_float_hr_cnt = p.TFh == null ? '' : +p.TFh.toFixed(4); row.free_float_hr_cnt = p.FFh == null ? '' : +p.FFh.toFixed(4);
    row.driving_path_flag = p.critical ? 'Y' : 'N';
  }
  const codeOf: Record<string, string> = {}; for (const r of mine) codeOf[r.task_id] = r.task_code;
  if (minute && plan.lags) for (const l of (T.TASKPRED || { rows: [] }).rows) { const h = plan.lags.get(codeOf[l.pred_task_id] + '>' + codeOf[l.task_id] + '>' + String(l.pred_type).replace('PR_', '')); if (h != null) l.lag_hr_cnt = +h.toFixed(4); }
  // PROJECT: data date and the finish the plan reaches (E4 / E5: the latest early finish)
  for (const f of ['scd_end_date', 'last_recalc_date']) field(T.PROJECT, f);
  if (minute) proj.last_recalc_date = stamp(plan.dataDate);
  const ef = mine.map(r => msOf(r.early_end_date)).filter((v): v is number => v != null);
  if (ef.length) proj.scd_end_date = stamp(Math.max(...ef));
  // E7: cost per assignment. Spider: the assignment's cost from the file (CostTotal), quantities on the original / remaining hours, split actual / remaining by
  // duration done; day grid: quantity x price (RSRCRATE cost_per_qty), as P6 computes it
  const TR = T.TASKRSRC, RS = T.RSRC;
  if (TR && RS) {
    for (const f of ['target_cost', 'remain_cost', 'act_reg_cost', 'act_reg_qty', 'target_qty', 'remain_qty', 'target_qty_per_hr', 'remain_qty_per_hr']) field(TR, f);
    const rsOf: Record<string, string> = {}, idOfRs: Record<string, string> = {}; for (const r of RS.rows) { rsOf[r.rsrc_id] = r.rsrc_short_name; idOfRs[r.rsrc_short_name] = r.rsrc_id; }
    const price: Record<string, number> = {}; for (const r of (T.RSRCRATE || { rows: [] }).rows) if (price[r.rsrc_id] == null) price[r.rsrc_id] = num(r.cost_per_qty);
    if (minute && plan.assigns) {
      const have = new Set(TR.rows.map((r: Record<string, any>) => codeOf[r.task_id] + '|' + rsOf[r.rsrc_id]));
      let nx = TR.rows.reduce((m: number, r: Record<string, any>) => Math.max(m, num(r.taskrsrc_id)), 6000);
      const taskId: Record<string, string> = {}; for (const r of mine) taskId[r.task_code] = r.task_id;
      for (const [k] of plan.assigns) if (!have.has(k)) { const [c, rs] = k.split('|'); if (taskId[c] && idOfRs[rs]) TR.rows.push({ taskrsrc_id: String(++nx), task_id: taskId[c], proj_id: pid, rsrc_id: idOfRs[rs] }); }
      for (const r of TR.rows) {
        const c = codeOf[r.task_id], p = plan.rows.get(c), x = plan.assigns.get(c + '|' + rsOf[r.rsrc_id]); if (!p || !x) continue;
        const origH = p.origH || 0, remH = p.remH || 0;
        const u = (num(x.Number) || 1) * ((num(x.LoadPlan || x.Load) || 100) / 100), cost = num(x.CostTotal), done = origH > 0 ? (origH - remH) / origH : 0;
        Object.assign(r, { target_qty_per_hr: u, remain_qty_per_hr: u, target_qty: +(u * origH).toFixed(4), remain_qty: +(u * remH).toFixed(4), act_reg_qty: +(u * (origH - remH)).toFixed(4),
          target_cost: r2(cost), act_reg_cost: r2(cost * done), remain_cost: r2(cost - r2(cost * done)) });
      }
    } else for (const r of TR.rows) {
      const k = price[r.rsrc_id] || 0;
      r.target_cost = r2(num(r.target_qty) * k); r.remain_cost = r2(num(r.remain_qty) * k); r.act_reg_cost = r2(num(r.act_reg_qty) * k);
    }
  }
  return writeXER(px);
}

// ------------------------------------------------------------ round trip against the plan (decision #16)
export function planDiffs(xer: string, project: Record<string, any>, plan: XerPlan): PlanDiffRow[] {
  const px: Record<string, any> = parseXER(xer), T = px.tables, out: PlanDiffRow[] = [];
  const proj = (T.PROJECT.rows.find((r: Record<string, any>) => r.export_flag === 'Y') || T.PROJECT.rows[0]), pid = proj.proj_id;
  const rows = new Map<string, Record<string, any>>(T.TASK.rows.filter((r: Record<string, any>) => r.proj_id === pid).map((r: Record<string, any>) => [r.task_code, r]));
  const fmt = (ms: number | null | undefined) => (ms == null ? '—' : stamp(ms));
  const dateOk = (want: number | null | undefined, got: number | null) => (want == null ? got == null : got != null && (plan.byDay ? Math.floor(want / DAY) === Math.floor(got / DAY) : Math.abs(want - got) <= MIN));
  const cost: Record<string, number> = {}; for (const r of (T.TASKRSRC || { rows: [] }).rows) cost[r.task_id] = (cost[r.task_id] || 0) + num(r.target_cost);
  const ST: Record<string, string> = { TK_Complete: 'Complete', TK_Active: 'Active', TK_NotStart: 'NotStart' };
  for (const [code, p] of plan.rows) {
    const r = rows.get(code);
    if (!r) { out.push({ id: code, field: 'activity', source: 'present', file: 'missing' }); continue; }
    const add = (field: string, source: unknown, file: unknown) => out.push({ id: code, field, source: String(source), file: String(file) });
    if ((ST[r.status_code] || 'NotStart') !== p.status) add('status', p.status, ST[r.status_code] || r.status_code || '—');
    if (r.task_type !== p.type && !(r.task_type === 'TT_LOE' || r.task_type === 'TT_WBS')) add('task type', p.type, r.task_type || '—');
    for (const [f, key] of [['act_start_date', 'actStart'], ['act_end_date', 'actEnd'], ['early_start_date', 'ES'], ['early_end_date', 'EF']] as const) {
      const got = msOf(r[f]); if (!dateOk(p[key], got)) add(f, fmt(p[key]), r[f] || '—');
    }
    if (!plan.byDay) {
      for (const [f, key] of [['late_start_date', 'LS'], ['late_end_date', 'LF']] as const) { const got = msOf(r[f]); if (!dateOk(p[key], got)) add(f, fmt(p[key]), r[f] || '—'); }
      for (const [f, key] of [['total_float_hr_cnt', 'TFh'], ['free_float_hr_cnt', 'FFh'], ['target_drtn_hr_cnt', 'origH'], ['remain_drtn_hr_cnt', 'remH']] as const) {
        const blank = r[f] == null || r[f] === '';
        if (p[key] == null ? !blank : blank || Math.abs(num(r[f]) - p[key]) > 0.01) add(f, p[key] == null ? '—' : r2(p[key]), blank ? '—' : r[f]);
      }
    } else for (const [f, key] of [['target_drtn_hr_cnt', 'origD'], ['remain_drtn_hr_cnt', 'remD']] as const) if (Math.round(num(r[f]) / (p.hpd || 8)) !== p[key]) add(f, (p[key] || 0) * (p.hpd || 8), r[f] || '—');
    if (Math.abs((cost[r.task_id] || 0) - p.cost) > 0.01) add('cost', r2(p.cost), r2(cost[r.task_id] || 0));
  }
  for (const code of rows.keys()) if (!plan.rows.has(code)) out.push({ id: code, field: 'activity', source: 'missing', file: 'present' });
  // links (T-E6): every link of the version with its type, and its lag in days of the hours the writer used
  const codeOf: Record<string, string> = {}; for (const r of rows.values()) codeOf[r.task_id] = r.task_code;
  const inFile = new Map<string, number>(((T.TASKPRED || { rows: [] }).rows).map((l: Record<string, any>) => [codeOf[l.pred_task_id] + '>' + codeOf[l.task_id] + '>' + String(l.pred_type).replace('PR_', ''), num(l.lag_hr_cnt)]));
  for (const a of project.activities) for (const l of a.preds || []) {
    const k = l.id + '>' + a.id + '>' + (l.type || 'FS'), h = plan.lags && plan.lags.get(k);
    if (rows.has(l.id) && !inFile.has(k)) out.push({ id: a.id, field: 'link', source: l.id + ' ' + (l.type || 'FS'), file: 'missing' });
    else if (h != null && Math.abs((inFile.get(k) ?? 0) - h) > 0.01) out.push({ id: a.id, field: 'lag ' + l.id + ' ' + (l.type || 'FS'), source: String(r2(h)), file: String(inFile.get(k)) });
  }
  if (!plan.byDay && !dateOk(plan.dataDate, msOf(proj.last_recalc_date))) out.push({ id: '—', field: 'data date', source: fmt(plan.dataDate), file: proj.last_recalc_date || '—' });
  if (plan.finish != null && !dateOk(plan.finish, msOf(proj.scd_end_date))) out.push({ id: '—', field: 'finish', source: fmt(plan.finish), file: proj.scd_end_date || '—' });
  return out;
}
