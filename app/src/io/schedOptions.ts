// P6 scheduling options and subject-project selection, shared by the XER importer (io/xer.js) and the analysis
// CPM (analysis/parity/network.js). Pure functions of the parsed XER tables ({ header, tables }); no imports, so
// both sides can use them without a cycle.
//
//   projectSelection(px, projId?)   -> { proj, subjects, stubs, tasksBy }   which PROJECT row is the subject
//   pickProject(px)                 -> the subject PROJECT row
//   readSchedOptions(px, proj?)     -> { proj, so, opts, rows, present }    every SCHEDOPTIONS flag + project-level options
//   xerVersionInfo(header)          -> { version, major, minor, date, product, ... , supported, range }

export type XerRow = Record<string, string | undefined>;
export interface ParsedXer {
  tables: Record<string, { rows?: XerRow[] } | undefined>;
  header?: Record<string, string | undefined>;
}

const num = (v: any) => { const n = parseFloat(String(v)); return Number.isFinite(n) ? n : 0; };

/** Which PROJECT row is the subject of the file. Only PROJECT.export_flag = Y with TASK rows is a subject; the other
 * projects are external-link stubs (kept for external relationships, never counted or scored). When no project is
 * flagged, the projects that have tasks stand in; the largest wins. `projId` (a user pick) overrides. */
export function projectSelection(px: ParsedXer, projId: string | number | null = null) {
  const rows = (px.tables.PROJECT && px.tables.PROJECT.rows) || [];
  const tasks = (px.tables.TASK && px.tables.TASK.rows) || [];
  const tasksBy: Record<string, number> = {}; for (const t of tasks) tasksBy[String(t.proj_id)] = (tasksBy[String(t.proj_id)] || 0) + 1;
  const withTasks = rows.filter(p => (tasksBy[String(p.proj_id)] || 0) > 0);
  const flagged = withTasks.filter(p => p.export_flag === 'Y');
  const subjects = (flagged.length ? flagged : withTasks).slice().sort((a, b) => (tasksBy[String(b.proj_id)] || 0) - (tasksBy[String(a.proj_id)] || 0));
  let proj = null;
  if (projId != null) proj = rows.find(p => String(p.proj_id) === String(projId)) || null;
  if (!proj) proj = subjects[0] || rows[0] || null;
  const stubs = rows.filter(p => proj && p.proj_id !== proj.proj_id && !subjects.some(s => s.proj_id === p.proj_id));
  return { proj, subjects, stubs, tasksBy };
}

export function pickProject(px: ParsedXer) {
  const { proj } = projectSelection(px);
  if (!proj) throw new Error('XER has no PROJECT row');
  return proj;
}

// Every scheduling option the analysis CPM reads, with the file field it came from (F01 task 1).
// `proj` (optional) names the PROJECT row; default is the subject. `present` = the file has a SCHEDOPTIONS row for it
// (P6 19.12 keeps the flags there; older exports and Spider / MSP files do not carry the table, so defaults apply).
export function readSchedOptions(px: ParsedXer, proj0: XerRow | null = null) {
  const T = (n: string): XerRow[] => (px.tables[n] && px.tables[n].rows) || [];
  const proj = proj0 || pickProject(px);
  const soRow = T('SCHEDOPTIONS').find(r => r.proj_id === proj.proj_id);
  const so: XerRow = soRow || {};
  const yes = (v: any) => v === 'Y';
  const LAG: Record<string, string> = { rcal_Predecessor: 'Predecessor calendar', rcal_Successor: 'Successor calendar', rcal_24hr: '24-hour calendar', rcal_Project: 'Project default calendar' };
  const FT: Record<string, string> = { FT_FF: 'Finish float (LF − EF)', FT_SF: 'Start float (LS − ES)', FT_Smallest: 'Smallest of start and finish float' };
  const OUT: Record<string, string> = { SD_None: 'Ignored', SD_Start: 'External early start used', SD_Finish: 'External late finish used', SD_Both: 'External early start and late finish used' };
  const progress = yes(so.sched_progress_override) ? 'Progress override' : so.sched_retained_logic === 'N' ? 'Actual dates' : 'Retained logic';
  const critH = num(proj.critical_drtn_hr_cnt);
  return {
    proj, so, present: !!soRow,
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
      { key: 'lagCal', label: 'Lag calendar', value: LAG[so.sched_calendar_on_relationship_lag || ''] || so.sched_calendar_on_relationship_lag || 'Predecessor calendar', field: so.sched_calendar_on_relationship_lag || 'rcal_Predecessor' },
      { key: 'float', label: 'Total float', value: FT[so.sched_float_type || ''] || so.sched_float_type || FT.FT_FF, field: so.sched_float_type || 'FT_FF' },
      { key: 'critical', label: 'Critical when', value: proj.critical_path_type === 'CT_DrivPath' ? 'Longest path' : 'Total float ≤ ' + critH + 'h', field: (proj.critical_path_type || 'CT_TotFloat') + ' · ' + critH + 'h' },
      { key: 'open', label: 'Open ends', value: yes(so.sched_open_critical_flag) ? 'Critical' : 'Not critical', field: 'open_critical ' + (so.sched_open_critical_flag || 'N') },
      { key: 'outer', label: 'External links', value: OUT[so.sched_outer_depend_type || ''] || 'Ignored', field: 'outer_depend ' + (so.sched_outer_depend_type || 'SD_None').replace('SD_', '') },
      { key: 'multi', label: 'Float paths', value: yes(so.enable_multiple_longest_path_calc) ? 'Multiple paths on' : 'Multiple paths off', field: 'multi_path ' + (so.enable_multiple_longest_path_calc || 'N') },
      { key: 'projEnd', label: 'Float to', value: yes(so.sched_use_project_end_date_for_float) && proj.plan_end_date ? 'Must-finish-by ' + proj.plan_end_date : 'Project early finish', field: 'proj_end_float ' + (so.sched_use_project_end_date_for_float || 'N') },
    ],
  };
}

// ERMHDR: ERMHDR <version> <export date> <kind> <user> <db> <db name> <product> <currency>.
// P6 writes "19.12", "8.4", "23.12", older builds "7.0"; Spider writes "5.0.0"; the P6 XML / MSP XML readers write a
// text such as "P6 XML 19.12". Supported range for the P6 schema is v7 through v23 (PRD s. Integration Requirements).
export const XER_MIN = 7, XER_MAX = 23;
export function xerVersionInfo(header?: Record<string, string | undefined> | null) {
  const h = header || {};
  const version = String(h.version || '').trim();
  const m = /^(\d+)(?:\.(\d+))?/.exec(version);
  const major = m ? +m[1] : null, minor = m && m[2] != null ? +m[2] : null;
  const textual = !!version && !m; // "P6 XML …" / "MSP XML …": not a P6 database export
  return {
    version, major, minor, date: h.date || '', product: h.product || '', kind: h.kind || '', user: h.user || '', db: h.db || '', dbName: h.dbName || '', currency: h.currency || '',
    range: XER_MIN + '–' + XER_MAX, textual,
    supported: major == null ? null : major >= XER_MIN && major <= XER_MAX,
  };
}
