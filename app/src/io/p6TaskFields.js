// P6 TASK fields the day grid stores and the panel edits. engine.js does not read them (D6); the expected finish sets the remaining duration (p6Alias.js, P6BP-220).
// xer.js applies fieldsFromRow while it builds each activity (before the p6 bag is stripped) and taskPatch
// in writeBackXER after the source-copy of task_type / duration_type / complete_pct_type / phys / KEEP_TASK.
// A date patch is { day } (day index). The exporter stamps it, keeping the source text when it is the same day.

export const ACTIVITY_TYPES = [
  ['TT_Task', 'Task Dependent'],
  ['TT_Rsrc', 'Resource Dependent'],
  ['TT_LOE', 'Level of Effort'],
  ['TT_Mile', 'Start Milestone'],
  ['TT_FinMile', 'Finish Milestone'],
  ['TT_WBS', 'WBS Summary'],
];
// code, panel caption, P6 XML DurationType / PercentCompleteType
export const DUR_TYPES = [
  ['DT_FixedRate', 'Fixed Units/Time', 'Fixed Units/Time'],
  ['DT_FixedDUR2', 'Fixed Duration and Units/Time', 'Fixed Duration and Units/Time'],
  ['DT_FixedQty', 'Fixed Units', 'Fixed Units'],
  ['DT_FixedDrtn', 'Fixed Duration & Units', 'Fixed Duration and Units'],
];
export const PCT_TYPES = [
  ['CP_Phys', 'Physical', 'Physical'],
  ['CP_Drtn', 'Duration', 'Duration'],
  ['CP_Units', 'Units', 'Units'],
  ['CP_Scope', 'Scope', 'Scope'],
];

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null };
const byXml = (rows, label) => { const hit = rows.find((r) => r[2] === label || r[1] === label); return hit ? hit[0] : ''; };
const xmlOf = (rows, code) => { const hit = rows.find((r) => r[0] === code); return hit ? hit[2] : ''; };

export const durCode = (label) => byXml(DUR_TYPES, label);
export const pctCode = (label) => byXml(PCT_TYPES, label);
export const durXml = (code) => xmlOf(DUR_TYPES, code);
export const pctXml = (code) => xmlOf(PCT_TYPES, code);

/** Fields to copy onto the activity. dayOf(raw) -> day index or null. Absent columns stay absent. */
export function fieldsFromRow(row, dayOf) {
  const o = {};
  if (!row) return o;
  if (row.task_type) o.p6Type = row.task_type;
  if (row.duration_type) o.durType = row.duration_type;
  if (row.complete_pct_type) o.pctType = row.complete_pct_type;
  if (row.phys_complete_pct != null && row.phys_complete_pct !== '') {
    const n = num(row.phys_complete_pct);
    if (n != null) o.phys = n;
  }
  const day = (col, key) => {
    if (!row[col]) return;
    const i = dayOf(row[col]);
    if (i != null) o[key] = Math.max(0, i);
  };
  day('expect_end_date', 'expFinish');
  day('suspend_date', 'suspendDay');
  day('resume_date', 'resumeDay');
  return o;
}

/** Cells the export writes from the activity. Date values are { day }; '' clears. Unset activity fields are omitted so the source copy stands. */
export function taskPatch(a, src) {
  const patch = {};
  if (!a) return patch;
  const text = (field, val, srcVal) => { if (val) patch[field] = srcVal === val ? srcVal : val; };
  text('task_type', a.p6Type, src && src.task_type);
  text('duration_type', a.durType, src && src.duration_type);
  text('complete_pct_type', a.pctType, src && src.complete_pct_type);
  if (a.phys != null && a.phys !== '') {
    const srcN = src && src.phys_complete_pct !== '' && src.phys_complete_pct != null ? num(src.phys_complete_pct) : null;
    patch.phys_complete_pct = srcN === +a.phys ? src.phys_complete_pct : String(a.phys);
  }
  const date = (field, day) => {
    if (day === undefined) return;
    patch[field] = day == null ? '' : { day };
  };
  date('expect_end_date', a.expFinish);
  date('suspend_date', a.suspendDay);
  date('resume_date', a.resumeDay);
  return patch;
}
