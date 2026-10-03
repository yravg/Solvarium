// Synthetic P6 XER builder for the import tests (WP2). Every name, id and date is made up; nothing comes from a client file.
// mkXer({ header, projects, links, so, omit }) -> XER text.
//   header   'ERMHDR' line (default P6 19.12) or { version, product }
//   projects [{ id, name, flag ('Y'|'N'), planEnd, planStart, dd, sumBase, orig, tasks: [{ id, code, h, status, type, cal, tgtS, tgtE, es, ef, ls, lf, rs, re, tf, as, ae, cstr, cstrDate, wbs }] }]
//   links    [[succTaskId, predTaskId, type = 'FS', lagH = 0, succProj, predProj, aref, arls]]
//   so       SCHEDOPTIONS flags (object, merged over defaults) | null = no SCHEDOPTIONS table
//   omit     table names to leave out (e.g. ['PROJWBS', 'CALENDAR'])
export const DAY5 = '(0||CalendarData()((0||DaysOfWeek()(' + [1, 2, 3, 4, 5, 6, 7].map(d => `(0||${d}()(${d >= 2 && d <= 6 ? '(0||0(s|08:00|f|16:00)())' : ''}))`).join('') + '))(0||Exceptions()())))';

export const DAY24 = '(0||CalendarData()((0||DaysOfWeek()(' + [1, 2, 3, 4, 5, 6, 7].map(d => `(0||${d}()((0||0(s|00:00|f|00:00)())))`).join('') + '))(0||Exceptions()())))';
// calendars: [{ id, name, hpd, data }] (default: one 5 x 8 h calendar, id 1); a calendar's data may carry Exceptions (holidays)
export function mkXer({ header, projects, links = [], so = {}, omit = [], calData = DAY5, calendars, taskFields } = {}) {
  const hdr = typeof header === 'string' ? header : ['ERMHDR', (header && header.version) || '19.12', '2025-01-15', 'Project', 'admin', 'admin', 'SYN', (header && header.product) || 'Project Management', 'USD'].join('\t');
  const P = projects || [{ id: 1, name: 'MAIN', flag: 'Y', tasks: [{ id: 101, code: 'A', h: 16 }, { id: 102, code: 'B', h: 16 }] }];
  const out = [hdr];
  const T = (name, fields, rows) => { if (omit.includes(name)) return; out.push('%T\t' + name, '%F\t' + fields.join('\t'), ...rows.map(r => '%R\t' + fields.map(f => r[f] ?? '').join('\t'))); };
  T('CALENDAR', ['clndr_id', 'default_flag', 'clndr_name', 'clndr_type', 'day_hr_cnt', 'clndr_data'], (calendars || [{ id: 1, name: 'Standard', hpd: 8, data: calData }]).map((c, i) => ({ clndr_id: c.id, default_flag: i === 0 ? 'Y' : 'N', clndr_name: c.name, clndr_type: 'CA_Base', day_hr_cnt: c.hpd, clndr_data: c.data })));
  const pf = ['proj_id', 'proj_short_name', 'clndr_id', 'plan_start_date', 'plan_end_date', 'last_recalc_date', 'export_flag', 'sum_base_proj_id', 'orig_proj_id', 'critical_path_type', 'critical_drtn_hr_cnt'];
  T('PROJECT', pf, P.map(p => ({ proj_id: p.id, proj_short_name: p.name, clndr_id: 1, plan_start_date: p.planStart || '2025-01-06 08:00', plan_end_date: p.planEnd || '', last_recalc_date: p.dd || '2025-01-06 08:00', export_flag: p.flag || 'Y', sum_base_proj_id: p.sumBase || '', orig_proj_id: p.orig || '', critical_path_type: 'CT_TotFloat', critical_drtn_hr_cnt: 0 })));
  if (so) {
    const sof = { sched_retained_logic: 'Y', sched_progress_override: 'N', sched_float_type: 'FT_FF', sched_calendar_on_relationship_lag: 'rcal_Predecessor', sched_open_critical_flag: 'N', sched_outer_depend_type: 'SD_None', ...so };
    T('SCHEDOPTIONS', ['proj_id', ...Object.keys(sof)], P.filter(p => (p.flag || 'Y') === 'Y').map(p => ({ proj_id: p.id, ...sof })));
  }
  T('PROJWBS', ['wbs_id', 'proj_id', 'proj_node_flag', 'wbs_short_name', 'wbs_name', 'parent_wbs_id'], P.map(p => ({ wbs_id: p.id * 10, proj_id: p.id, proj_node_flag: 'Y', wbs_short_name: p.name, wbs_name: p.name, parent_wbs_id: '' })));
  const tf = taskFields || ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'status_code', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt', 'act_start_date', 'act_end_date', 'cstr_type', 'cstr_date', 'target_start_date', 'target_end_date', 'early_start_date', 'early_end_date', 'late_start_date', 'late_end_date', 'restart_date', 'reend_date', 'total_float_hr_cnt'];
  const rows = [];
  for (const p of P) for (const t of p.tasks || []) rows.push({ task_id: t.id, proj_id: p.id, wbs_id: p.id * 10, clndr_id: t.cal || 1, task_code: t.code, task_name: t.name || t.code, task_type: t.type || 'TT_Task', status_code: t.status || 'TK_NotStart', target_drtn_hr_cnt: t.h, remain_drtn_hr_cnt: t.rh != null ? t.rh : t.h,
    act_start_date: t.as || '', act_end_date: t.ae || '', cstr_type: t.cstr || '', cstr_date: t.cstrDate || '', target_start_date: t.tgtS || '', target_end_date: t.tgtE || '', early_start_date: t.es || '', early_end_date: t.ef || '', late_start_date: t.ls || '', late_end_date: t.lf || '', restart_date: t.rs || t.es || '', reend_date: t.re || t.ef || '', total_float_hr_cnt: t.tf != null ? t.tf : '', ...(t.extra || {}) });
  T('TASK', tf, rows);
  T('TASKPRED', ['task_pred_id', 'task_id', 'pred_task_id', 'proj_id', 'pred_proj_id', 'pred_type', 'lag_hr_cnt', 'aref', 'arls'],
    links.map(([s, p, type = 'FS', lag = 0, sp = 1, pp = 1, aref = '', arls = ''], k) => ({ task_pred_id: k + 1, task_id: s, pred_task_id: p, proj_id: sp, pred_proj_id: pp, pred_type: 'PR_' + type, lag_hr_cnt: lag, aref, arls })));
  out.push('%E');
  return out.join('\r\n');
}
