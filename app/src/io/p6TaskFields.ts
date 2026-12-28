// P6 TASK fields the day grid stores and the panel edits. engine.js does not read them (D6); the expected finish sets the remaining duration (p6Alias.js, P6BP-220).
// xer.js applies fieldsFromRow while it builds each activity (before the p6 bag is stripped) and taskPatch
// in writeBackXER after the source-copy of task_type / duration_type / complete_pct_type / phys / KEEP_TASK.
// A date patch is { day } (day index). The exporter stamps it, keeping the source text when it is the same day.

export type P6ActivityTypeEntry = readonly [code: string, caption: string];
export type P6XmlTypeEntry = readonly [code: string, caption: string, xmlLabel: string];

export interface P6TaskRow {
  task_type?: string;
  duration_type?: string;
  complete_pct_type?: string;
  phys_complete_pct?: string | number | null;
  expect_end_date?: string;
  suspend_date?: string;
  resume_date?: string;
  [key: string]: unknown;
}

export interface P6ActivityTaskFields {
  p6Type?: string;
  durType?: string;
  pctType?: string;
  phys?: number | string | null;
  expFinish?: number | null;
  suspendDay?: number | null;
  resumeDay?: number | null;
}

export interface P6DayPatch {
  day: number;
}

export type P6TaskPatch = Record<string, string | P6DayPatch>;

export const ACTIVITY_TYPES: ReadonlyArray<P6ActivityTypeEntry> = [
  ['TT_Task', 'Task Dependent'],
  ['TT_Rsrc', 'Resource Dependent'],
  ['TT_LOE', 'Level of Effort'],
  ['TT_Mile', 'Start Milestone'],
  ['TT_FinMile', 'Finish Milestone'],
  ['TT_WBS', 'WBS Summary'],
];
// code, panel caption, P6 XML DurationType / PercentCompleteType
export const DUR_TYPES: ReadonlyArray<P6XmlTypeEntry> = [
  ['DT_FixedRate', 'Fixed Units/Time', 'Fixed Units/Time'],
  ['DT_FixedDUR2', 'Fixed Duration and Units/Time', 'Fixed Duration and Units/Time'],
  ['DT_FixedQty', 'Fixed Units', 'Fixed Units'],
  ['DT_FixedDrtn', 'Fixed Duration & Units', 'Fixed Duration & Units'],
];
export const PCT_TYPES: ReadonlyArray<P6XmlTypeEntry> = [
  ['CP_Phys', 'Physical', 'Physical'],
  ['CP_Drtn', 'Duration', 'Duration'],
  ['CP_Units', 'Units', 'Units'],
  ['CP_Scope', 'Scope', 'Scope'],
];

const num = (v: unknown): number | null => { const n = parseFloat(String(v)); return Number.isFinite(n) ? n : null; };
const byXml = (rows: ReadonlyArray<P6XmlTypeEntry>, label: string): string => { const hit = rows.find((r) => r[2] === label || r[1] === label); return hit ? hit[0] : ''; };
const xmlOf = (rows: ReadonlyArray<P6XmlTypeEntry>, code: string): string => { const hit = rows.find((r) => r[0] === code); return hit ? hit[2] : ''; };

export const durCode = (label: string): string => byXml(DUR_TYPES, label);
export const pctCode = (label: string): string => byXml(PCT_TYPES, label);
export const durXml = (code: string): string => xmlOf(DUR_TYPES, code);
export const pctXml = (code: string): string => xmlOf(PCT_TYPES, code);

/** Fields to copy onto the activity. dayOf(raw) -> day index or null. Absent columns stay absent. */
export function fieldsFromRow(row: P6TaskRow | null | undefined, dayOf: (raw: string) => number | null | undefined): P6ActivityTaskFields {
  const o: P6ActivityTaskFields = {};
  if (!row) return o;
  if (row.task_type) o.p6Type = row.task_type;
  if (row.duration_type) o.durType = row.duration_type;
  if (row.complete_pct_type) o.pctType = row.complete_pct_type;
  if (row.phys_complete_pct != null && row.phys_complete_pct !== '') {
    const n = num(row.phys_complete_pct);
    if (n != null) o.phys = n;
  }
  const day = (col: 'expect_end_date' | 'suspend_date' | 'resume_date', key: 'expFinish' | 'suspendDay' | 'resumeDay'): void => {
    const raw = row[col];
    if (!raw) return;
    const i = dayOf(raw);
    if (i != null) o[key] = Math.max(0, i);
  };
  day('expect_end_date', 'expFinish');
  day('suspend_date', 'suspendDay');
  day('resume_date', 'resumeDay');
  return o;
}

/** Cells the export writes from the activity. Date values are { day }; '' clears. Unset activity fields are omitted so the source copy stands. */
export function taskPatch(a: P6ActivityTaskFields | null | undefined, src?: P6TaskRow | null): P6TaskPatch {
  const patch: P6TaskPatch = {};
  if (!a) return patch;
  const text = (field: string, val: string | undefined, srcVal: string | undefined): void => { if (val) patch[field] = srcVal === val ? srcVal : val; };
  text('task_type', a.p6Type, src?.task_type);
  text('duration_type', a.durType, src?.duration_type);
  text('complete_pct_type', a.pctType, src?.complete_pct_type);
  if (a.phys != null && a.phys !== '') {
    const srcN = src && src.phys_complete_pct !== '' && src.phys_complete_pct != null ? num(src.phys_complete_pct) : null;
    patch.phys_complete_pct = srcN === +a.phys && src?.phys_complete_pct != null ? String(src.phys_complete_pct) : String(a.phys);
  }
  const date = (field: string, day: number | null | undefined): void => {
    if (day === undefined) return;
    patch[field] = day == null ? '' : { day };
  };
  date('expect_end_date', a.expFinish);
  date('suspend_date', a.suspendDay);
  date('resume_date', a.resumeDay);
  return patch;
}
