// P6BP-081. Captions are the trimmed P6 strings from column-catalog.json (TASKRSRC, TASKPRED). The file is not copied in.
// Only columns Solvarium can fill are rows below. The rest of those two tables are unavailable:
// TASKRSRC: taskrsrc_id, task_id, proj_id, cost_qty_link_flag, acct_id, pobs_id, skill_level, remain_qty_per_hr, act_ot_qty, relag_drtn_hr_cnt, ot_factor, cost_per_qty, target_cost, act_reg_cost, act_ot_cost, remain_cost, act_start_date, act_end_date, restart_date, reend_date, target_start_date, target_end_date, rem_late_start_date, rem_late_end_date, rollup_dates_flag, target_crv, remain_crv, actual_crv, ts_pend_act_end_flag, guid, rate_type, act_this_per_cost, act_this_per_qty, curv_id, cost_per_qty_source_type, create_user, create_date, act_qty, act_progress_date, total_qty, act_cost, total_cost, cost_type_id, has_rsrchours, total_period_act_qty, total_period_act_cost, taskrsrc_sum_id, row_count, target_drtn_hr_cnt, remain_drtn_hr_cnt, act_drtn_hr_cnt, total_drtn_hr_cnt, staffed_remain_qty, unstaffed_remain_qty, staffed_late_remain_qty, unstaffed_late_remain_qty, late_remain_qty, effort_complete_pct, lag_drtn_hr_cnt, remain_lag_drtn_hr_cnt, live_cost_per_qty, staffed_remain_cost, unstaffed_remain_cost, staffed_late_remain_cost, unstaffed_late_remain_cost, late_remain_cost, sum_rsrc_type, sum_rsrc_id, unit_of_measure, target_work_qty, target_equip_qty, target_mat_qty, remain_work_qty, remain_equip_qty, remain_mat_qty, act_work_reg_qty, act_equip_reg_qty, act_work_ot_qty, act_equip_ot_qty, act_work_qty, act_equip_qty, act_mat_qty, act_this_per_work_qty, act_this_per_equip_qty, act_this_per_mat_qty, total_work_qty, total_equip_qty, total_mat_qty, staffed_remain_work_qty, staffed_remain_equip_qty, unstaffed_remain_work_qty, unstaffed_remain_equip_qty, staffed_late_remain_work_qty, staffed_late_remain_equip_qty, unstaffed_late_remain_work_qty, unstaffed_late_remain_equip_qty, pend_act_reg_work_qty, pend_act_reg_equip_qty, pend_act_ot_work_qty, pend_act_ot_equip_qty, late_remain_work_qty, late_remain_equip_qty, late_remain_mat_qty, staffed_act_qty, unstaffed_act_qty, staffed_act_cost, unstaffed_act_cost, staffed_act_ot_qty, unstaffed_act_ot_qty, staffed_act_ot_cost, unstaffed_act_ot_cost, staffed_act_reg_cost, unstaffed_act_reg_cost, staffed_act_reg_qty, unstaffed_act_reg_qty, staffed_target_qty, unstaffed_target_qty, staffed_target_cost, unstaffed_target_cost, staffed_total_qty, unstaffed_total_qty, staffed_total_cost, unstaffed_total_cost, fin_period_act_qty, fin_period_act_cost, fin_period_total_qty, fin_period_total_cost, pend_remain_qty, pend_complete_pct, status, wbs_path, variance_units, cbs_id, approved_units.
// TASKPRED: task_pred_id, task_id, pred_task_id, proj_id, pred_proj_id, float_path, row_count, free_float, pred_detail, succ_detail, res, ref, rls, rlf, rtf, rff, rsed, rsff, rstf, aref, arls, comments.
// Inferred joins that are filled are Project ID, WBS, Activity ID, Activity Name, Activity Status, Primary Resource, Resource Name, Start, Finish, Original Duration, Remaining Duration and Activity % Complete. Other TASK dates and percent completes are unavailable.

const col = (id, caption, group, type, fill = true) => ({ id, caption, group, type, fill });

const LINK_OPTIONAL = [
  col('start', 'Start', 'Dates', 'date'),
  col('finish', 'Finish', 'Dates', 'date'),
  col('origDur', 'Original Duration', 'Durations', 'number'),
  col('remDur', 'Remaining Duration', 'Durations', 'number'),
  col('lag', 'Lag', 'Durations', 'number'),
  col('float', 'Total Float', 'Multiple Float Paths', 'number'),
  col('freeFloat', 'Relationship Free Float', 'Multiple Float Paths', 'number'),
  col('pct', 'Activity % Complete', 'Percent Completes', 'number'),
  col('driving', 'Driving', 'General', 'text'),
  col('critical', 'Critical', 'General', 'text'),
];
const LINK_GENERAL = [
  col('actId', 'Activity ID', 'General', 'text'),
  col('actName', 'Activity Name', 'General', 'text'),
  col('type', 'Relationship Type', 'General', 'combo'),
  col('status', 'Activity Status', 'General', 'text'),
  col('primaryRes', 'Primary Resource', 'General', 'text'),
  col('resName', 'Resource Name', 'General', 'text'),
  col('projId', 'Project ID', 'General', 'text'),
  col('wbs', 'WBS', 'General', 'text'),
];
export const GRIDS = {
  resources: {
    defaults: ['rsrcName', 'type', 'primary', 'units', 'lag', 'start', 'finish', 'budgeted', 'actual', 'remaining', 'role'],
    editColumn: false,
    columns: [
      col('rsrcName', 'Resource ID Name', 'General', 'text'),
      col('type', 'Resource Type', 'General', 'text'),
      col('primary', 'Primary Resource', 'General', 'checkbox'),
      col('role', 'Role', 'General', 'combo'),
      col('units', 'Budgeted Units / Time', 'General', 'number'),
      col('budgeted', 'Budgeted Units', 'Units', 'number'),
      col('actual', 'Actual Regular Units', 'Units', 'number'),
      col('remaining', 'Remaining Early Units', 'Units', 'number'),
      col('lag', 'Original Lag', 'Durations', 'number'),
      col('start', 'Start', 'Dates', 'date'),
      col('finish', 'Finish', 'Dates', 'date'),
    ],
  },
  predecessors: {
    defaults: ['actId', 'actName', 'type', 'lag', 'status', 'primaryRes'],
    editColumn: false,
    columns: [...LINK_GENERAL, ...LINK_OPTIONAL],
  },
  successors: {
    defaults: ['actId', 'actName', 'type', 'lag', 'status', 'resName'],
    editColumn: true,
    columns: [...LINK_GENERAL, ...LINK_OPTIONAL],
  },
  relationships: {
    defaults: ['projId', 'wbs', 'actId', 'actName', 'type', 'lag', 'status', 'primaryRes'],
    editColumn: false,
    columns: [...LINK_GENERAL, ...LINK_OPTIONAL],
  },
};

export const GRID_IDS = Object.keys(GRIDS);
export function gridCatalogue(id) { return GRIDS[id] || null; }
export function offeredColumns(id) { return (GRIDS[id] ? GRIDS[id].columns : []).filter(c => c.fill); }
export function unavailableColumns(id) { return (GRIDS[id] ? GRIDS[id].columns : []).filter(c => !c.fill); }
export function columnById(gridId, colId) { return (GRIDS[gridId] ? GRIDS[gridId].columns : []).find(c => c.id === colId) || null; }

/** Saved ids, or the P6 default set. Unknown and unfilled columns are dropped. */
export function chosenColumns(saved, gridId) {
  const g = GRIDS[gridId];
  if (!g) return [];
  const ok = new Set(g.columns.filter(c => c.fill).map(c => c.id));
  const ids = Array.isArray(saved) && saved.length ? saved : g.defaults;
  const out = ids.filter(id => ok.has(id));
  return out.length ? out : g.defaults.slice();
}
export function loadGridColumns(prefs, gridId, prefKey) {
  return chosenColumns(prefs ? prefs.get(prefKey || gridId, null) : null, gridId);
}
const DOCK_GRID = { preds: 'predecessors', succs: 'successors', resources: 'resources', pred: 'predecessors', succ: 'successors', assign: 'resources' };
/** The right-click column menu: the active grid's fillable columns and the selection stored for that grid. */
export function chooserFor(dock, prefs) {
  const gridId = DOCK_GRID[dock];
  const g = gridCatalogue(gridId);
  if (!g) return null;
  return {
    gridId,
    catalogue: offeredColumns(gridId).map(c => ({ field: c.id, group: c.group, caption: c.caption })),
    selected: loadGridColumns(prefs, gridId),
    defaults: g.defaults.slice(),
  };
}
export function saveGridColumns(prefs, gridId, ids, prefKey) {
  prefs.set(prefKey || gridId, chosenColumns(ids, gridId));
}
/** Groups in catalogue order, each with the columns Solvarium can fill. */
export function columnGroups(gridId) {
  const out = [], seen = new Map();
  for (const c of offeredColumns(gridId)) {
    if (!seen.has(c.group)) { const g = { group: c.group, columns: [] }; seen.set(c.group, g); out.push(g); }
    seen.get(c.group).columns.push(c);
  }
  return out;
}
