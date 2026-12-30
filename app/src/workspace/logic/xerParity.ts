// I-09 XER field parity: which Solvarium fields the XER export writes into which P6 table.column, MEASURED, not listed from memory.
// `xerParity` builds a small project that carries every field in the catalog, exports it with the real writer (`projectToXER` + `addUserFields`, no source file,
// so nothing is copied from an import), parses the text back and asks each catalog row's witness what the file holds. The state is the answer:
//   written       the column holds the value of the project
//   approximated  the column holds a value, not the same one (rounded, widened)
//   dropped       the project carries the field, the file has no column for it
// A change in the writer moves a row by itself; `test:imex` pins the rows that are known today. Pure; the engine and the writers are untouched.
import { projectToXER, parseXER } from '../../io/xer.js';
import { addUserFields } from '../../io/xerUdf.ts';

export type XerParityState = 'written' | 'approximated' | 'dropped';

export interface XerWitnessContext {
  a: any;
  res: { id: string; rate: number };
  lag: number;
  predType: string;
}

export interface XerCatalogEntry {
  id: string;
  table: string;
  cols: string;
  w: (px: any, c: XerWitnessContext) => XerParityState;
}

export interface XerParityRow {
  id: string;
  table: string;
  cols: string;
  state: XerParityState;
}

export interface XerParityResult {
  rows: XerParityRow[];
  counts: Record<XerParityState, number>;
  error?: string;
}

export const STATES: readonly XerParityState[] = ['written', 'approximated', 'dropped'];
const HPD = 8;
const col = (px: any, t: string, f: string): any => { const T = px.tables[t]; return T && T.fields.includes(f) ? T : null; };
const has = (px: any, t: string, f: string, pred?: (r: any) => boolean): boolean => { const T = col(px, t, f); return !!T && T.rows.some((r: any) => (pred ? pred(r) : r[f] !== '' && r[f] != null)); };
const taskOf = (px: any, code: string): any => (px.tables.TASK ? px.tables.TASK.rows.find((r: any) => r.task_code === code) : null);
const ok = (b: unknown): XerParityState => (b ? 'written' : 'dropped');

// id, P6 table and columns (shown), witness(px, ctx) -> state
export const CATALOG: readonly XerCatalogEntry[] = [
  { id: 'activity', table: 'TASK', cols: 'task_code, task_name, target_drtn_hr_cnt', w: (px, c) => { const r = taskOf(px, c.a.id); return ok(r && r.task_name === c.a.name && +r.target_drtn_hr_cnt === c.a.dur * HPD); } },
  { id: 'links', table: 'TASKPRED', cols: 'pred_type, lag_hr_cnt', w: (px, c) => ok(has(px, 'TASKPRED', 'lag_hr_cnt', r => +r.lag_hr_cnt === c.lag * HPD && r.pred_type === 'PR_' + c.predType)) },
  { id: 'cstr1', table: 'TASK', cols: 'cstr_type, cstr_date', w: (px, c) => { const r = taskOf(px, c.a.id); return ok(r && r.cstr_type === 'CS_MSOA' && r.cstr_date); } },
  { id: 'cstr2', table: 'TASK', cols: 'cstr_type2, cstr_date2', w: (px, c) => { const r = taskOf(px, c.a.id); return ok(r && r.cstr_type2 === 'CS_MEOB' && r.cstr_date2); } },
  { id: 'status', table: 'TASK', cols: 'status_code, act_start_date', w: (px, c) => { const r = taskOf(px, c.a.id); return ok(r && r.status_code === 'TK_Active' && r.act_start_date); } },
  { id: 'remain', table: 'TASK', cols: 'remain_drtn_hr_cnt', w: (px, c) => { const r = taskOf(px, c.a.id); return ok(r && +r.remain_drtn_hr_cnt === c.a.remain * HPD); } },
  { id: 'float', table: 'TASK', cols: 'total_float_hr_cnt', w: (px) => ok(has(px, 'TASK', 'total_float_hr_cnt')) },
  { id: 'calendar', table: 'CALENDAR', cols: 'clndr_data', w: (px) => ok(has(px, 'CALENDAR', 'clndr_data')) },
  { id: 'wbs', table: 'PROJWBS', cols: 'wbs_short_name, parent_wbs_id', w: (px) => ok(has(px, 'PROJWBS', 'parent_wbs_id', r => r.parent_wbs_id !== '')) },
  { id: 'resource', table: 'RSRC', cols: 'rsrc_name, rsrc_short_name', w: (px, c) => ok(has(px, 'RSRC', 'rsrc_short_name', r => r.rsrc_short_name === c.res.id)) },
  { id: 'rate', table: 'RSRCRATE', cols: 'cost_per_qty', w: (px, c) => { const r = px.tables.RSRCRATE && px.tables.RSRCRATE.rows.find((x: any) => x.cost_per_qty !== ''); return !r ? 'dropped' : Math.abs(+r.cost_per_qty * HPD - c.res.rate) < 1e-9 ? 'written' : 'approximated'; } },
  { id: 'assign', table: 'TASKRSRC', cols: 'target_qty, target_qty_per_hr', w: (px) => ok(has(px, 'TASKRSRC', 'target_qty', r => +r.target_qty > 0)) },
  { id: 'udf', table: 'UDFTYPE / UDFVALUE', cols: 'udf_type_label, udf_text', w: (px) => ok(has(px, 'UDFVALUE', 'udf_text', r => r.udf_text === 'north')) },
  { id: 'codes', table: 'ACTVTYPE / ACTVCODE / TASKACTV', cols: 'actv_code_type, short_name', w: (px) => ok(has(px, 'ACTVCODE', 'short_name', r => r.short_name === 'Pier')) },
  { id: 'notes', table: 'TASKMEMO', cols: 'memo_type_id, task_memo', w: (px) => ok(px.tables.TASKMEMO && px.tables.TASKMEMO.rows.length > 0) },
  { id: 'steps', table: 'TASKPROC', cols: 'proc_name, proc_wt, complete_pct', w: (px) => ok(px.tables.TASKPROC && px.tables.TASKPROC.rows.length > 0) },
  { id: 'asgcost', table: 'TASKRSRC', cols: 'target_cost', w: (px) => ok(has(px, 'TASKRSRC', 'target_cost', r => +r.target_cost > 0)) },
  { id: 'actcost', table: 'TASKRSRC', cols: 'act_reg_cost, act_ot_cost', w: (px) => ok(has(px, 'TASKRSRC', 'act_reg_cost', r => +r.act_reg_cost > 0)) },
  { id: 'sched', table: 'SCHEDOPTIONS', cols: 'sched_retained_logic, sched_calendar_on_relationship_lag', w: (px) => ok(px.tables.SCHEDOPTIONS && px.tables.SCHEDOPTIONS.rows.length > 0) },
  { id: 'currency', table: 'CURRTYPE', cols: 'curr_short_name, curr_symbol', w: (px) => ok(has(px, 'CURRTYPE', 'curr_short_name')) },
];

/** -> { rows: [{ id, table, cols, state }], counts: { written, approximated, dropped } }; ctx = { E, startISO } */
export function xerParity({ E, startISO = '2024-07-15' }: { E: any; startISO?: string }): XerParityResult {
  const P = structuredClone(E.buildConstruction());
  const a = P.activities.find((x: any) => x.dur > 2 && (x.preds || []).length) || P.activities[1], res = (P.resources || [])[0];
  if (res) { res.rate = 100.01; a.req = { ...(a.req || {}), [res.id]: 1 }; }   // a rate that does not survive division by the 8 h day
  a.cstr = { type: 'SNET', day: 3 }; a.cstr2 = { type: 'FNLT', day: 40 };
  a.status = 'Active'; a.actStart = 1; a.remain = Math.max(1, a.dur - 1);
  a.uf = { Zone: 'north' }; a.steps = [{ name: 'Form', weight: 1, pct: 50 }]; a.actCost = 250;
  P.ext = { ...(P.ext || {}), F16: { codes: { [a.id]: { Element: 'Pier' } } }, U04: { notes: { [a.id]: [{ id: 'n1', at: 0, text: 'Check the cover', by: 'me' }] } } };
  const cpm = E.solveCPM(P), pr = a.preds[0];
  let px: any;
  try { px = parseXER(addUserFields(projectToXER(P, cpm, { cpm, start: startISO }), P)); } catch (e: unknown) { return { rows: CATALOG.map(c => ({ id: c.id, table: c.table, cols: c.cols, state: 'dropped' as XerParityState })), counts: { written: 0, approximated: 0, dropped: CATALOG.length }, error: String((e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message) || e) }; }
  const ctx: XerWitnessContext = { a, res: res || { id: '', rate: 0 }, lag: pr.lag || 0, predType: pr.type || 'FS' };
  const rows: XerParityRow[] = CATALOG.map(c => { let state: XerParityState; try { state = c.w(px, ctx) || 'dropped'; } catch { state = 'dropped'; } return { id: c.id, table: c.table, cols: c.cols, state }; });
  const counts = Object.fromEntries(STATES.map(s => [s, rows.filter(r => r.state === s).length])) as Record<XerParityState, number>;
  return { rows, counts };
}
