// F16 step 2: the source-to-target mapping grid. Which source field feeds which SchedMate field, with a sample value and a tag:
//   auto     the reader maps it by name (XER, P6 XML, MS Project, Spider tables / JSON are read by fixed rules; an Excel header guessed from its name)
//   learned  a saved template of an earlier import maps it
//   manual   the planner chose it
//   unmapped a source field no reader uses: listed, never dropped silently
// Excel is editable (a header's target changes `mapping`, the same { field: header } the wizard already applies); the other formats show what
// their reader does. Pure: no DOM, no app.
import { normHeader } from '../../io/xlsxTemplates.ts';

export type MappingTag = 'auto' | 'learned' | 'manual' | 'unmapped';

export interface MappingGridRow {
  source: string;
  sample: string;
  target: string;
  targetName?: string;
  tag: MappingTag;
}

export interface MappingGridResult {
  rows: MappingGridRow[];
  total: number;
  mapped: number;
  unmapped: number;
}

export const MAP_TARGETS: readonly string[] = ['id', 'name', 'duration', 'start', 'finish', 'float', 'progress'];

// [table, field, target id] of the P6-shaped tables (XER, and the tables MS Project / P6 XML are translated into); the field list is what io/xer.js xerToProject reads
export const XER_MAP: ReadonlyArray<readonly [string, string, string]> = [
  ['TASK', 'task_code', 'id'], ['TASK', 'task_name', 'name'], ['TASK', 'task_type', 'type'], ['TASK', 'target_drtn_hr_cnt', 'duration'], ['TASK', 'remain_drtn_hr_cnt', 'remaining'],
  ['TASK', 'target_start_date', 'start'], ['TASK', 'target_end_date', 'finish'], ['TASK', 'act_start_date', 'actual_start'], ['TASK', 'act_end_date', 'actual_finish'],
  ['TASK', 'phys_complete_pct', 'progress'], ['TASK', 'complete_pct_type', 'progress_type'], ['TASK', 'cstr_type', 'constraint'], ['TASK', 'cstr_date', 'constraint_date'],
  ['TASK', 'clndr_id', 'calendar'], ['TASK', 'wbs_id', 'wbs'], ['TASK', 'total_float_hr_cnt', 'float'], ['TASK', 'status_code', 'status'],
  ['TASKPRED', 'pred_task_id', 'pred'], ['TASKPRED', 'pred_type', 'link_type'], ['TASKPRED', 'lag_hr_cnt', 'lag'],
  ['TASKRSRC', 'rsrc_id', 'resource'], ['TASKRSRC', 'target_qty', 'quantity'], ['TASKRSRC', 'target_qty_per_hr', 'demand'], ['TASKRSRC', 'cost_per_qty', 'cost'],
  ['RSRC', 'rsrc_name', 'resource_name'], ['RSRC', 'rsrc_type', 'resource_type'], ['RSRC', 'max_qty_per_hr', 'capacity'],
  ['CALENDAR', 'clndr_name', 'calendar_name'], ['CALENDAR', 'day_hr_cnt', 'hours_day'], ['CALENDAR', 'clndr_data', 'work_week'],
];
// [JSON key, field, target id] of Spider JSON rows (the tables read as oper / link / assign / res)
export const SPIDER_MAP: ReadonlyArray<readonly [string, string, string]> = [
  ['activities', 'Code', 'id'], ['activities', 'Name', 'name'], ['activities', 'DPH', 'type'], ['activities', 'DurPlan', 'duration'], ['activities', 'Start', 'start'], ['activities', 'Fin', 'finish'],
  ['activities', 'FactStart', 'actual_start'], ['activities', 'FactFin', 'actual_finish'], ['activities', 'StartDir', 'constraint'], ['activities', 'FinDir', 'constraint_date'], ['activities', 'Calen', 'calendar'],
  ['activities', 'VolPlan', 'quantity'], ['activities', 'Unit', 'unit'],
  ['links', 'PredCode', 'pred'], ['links', 'TypeSF', 'link_type'], ['links', 'Lag', 'lag'], ['links', 'LagType', 'lag_type'], ['links', 'f_UseInSched', 'link_used'],
  ['assigns', 'ResCode', 'resource'], ['assigns', 'Number', 'demand'], ['assigns', 'Load', 'load'],
  ['resources', 'Name', 'resource_name'], ['resources', 'Number', 'capacity'], ['resources', 'Calen', 'calendar'],
];
// the tables whose unread fields are listed as unmapped
const XER_LIST = ['TASK', 'TASKPRED', 'TASKRSRC'], SPIDER_LIST = ['activities', 'links', 'assigns'];

const firstRow = (rows: unknown): Record<string, unknown> | null => (Array.isArray(rows) && rows[0] && typeof rows[0] === 'object' ? (rows[0] as Record<string, unknown>) : null);
const short = (v: unknown): string => { const s = v == null ? '' : String(v); return s.length > 28 ? s.slice(0, 27) + '~' : s; };

/**
 * The grid of a reader that maps by name. kind 'XER' | 'P6XML' | 'MSPXML' (data = { tables: { TASK: { rows } ... }, userData }) or
 * 'TSV' | 'SPJ' | 'JSONT' (data = { sp: the Spider JSON the tables were turned into }).
 * -> { rows: [{ source, sample, target, tag }], total, mapped, unmapped } ; a mapped field absent from the file is left out (it has no value to show)
 */
export function readerGrid(kind: string, data: any): MappingGridResult {
  const rows: MappingGridRow[] = [], spider = kind === 'TSV' || kind === 'SPJ' || kind === 'JSONT';
  const map = spider ? SPIDER_MAP : XER_MAP, list = spider ? SPIDER_LIST : XER_LIST, src = spider ? (data.sp || {}) : (data.tables || {});
  const tableRows = (tb: string): unknown => (spider ? src[tb] : src[tb] && src[tb].rows);
  const used = new Set<string>();
  for (const [tb, field, target] of map) {
    const r = firstRow(tableRows(tb)); if (!r || !(field in r)) continue;
    used.add(tb + '.' + field);
    rows.push({ source: tb + '.' + field, sample: short(r[field]), target, tag: 'auto' });
  }
  const ud = data.userData;
  if (ud && Array.isArray(ud.userFields)) for (const u of ud.userFields) {
    const sample = Object.values<any>(ud.values || {}).map(v => v && v[u.label]).find(v => v != null && v !== '');
    rows.push({ source: 'UDF.' + u.label, sample: short(sample), target: 'user_field', targetName: u.label, tag: 'auto' });
  }
  if (ud && Array.isArray(ud.codeTypes)) for (const c of ud.codeTypes) {
    const sample = Object.values<any>(ud.codes || {}).map(v => v && v[c.name]).find(v => v != null && v !== '');
    rows.push({ source: 'ACTVCODE.' + c.name, sample: short(sample), target: 'activity_code', targetName: c.name, tag: 'auto' });
  }
  const mapped = rows.length;
  for (const tb of list) { const r = firstRow(tableRows(tb)); if (r) for (const f of Object.keys(r)) if (!used.has(tb + '.' + f)) rows.push({ source: tb + '.' + f, sample: short(r[f]), target: '', tag: 'unmapped' }); }
  return { rows, total: rows.length, mapped, unmapped: rows.length - mapped };
}

// ---------------------------------------------------------------- Excel: headers to fields
/** the learned templates that fit this sheet -> { field: header } (a template fits when its fingerprint equals the sheet's, or every required column matches a header) */
export function learnedMapping(templates: any[] | null | undefined, headers: string[], fingerprint: unknown = null): Record<string, string> {
  const heads = headers.filter(Boolean), out: Record<string, string> = {};
  for (const tpl of templates || []) {
    if (!tpl || !tpl.columns) continue;
    const found: Record<string, string> = {};
    for (const [field, res] of Object.entries<any>(tpl.columns)) {
      if (!MAP_TARGETS.includes(field)) continue;
      const h = heads.find(x => (Array.isArray(res) ? res : [res]).some((re: string) => { try { return new RegExp(re, 'i').test(normHeader(x)); } catch { return false; } }));
      if (h) found[field] = h;
    }
    const fits = (fingerprint && tpl.fingerprint && String(tpl.fingerprint) === String(fingerprint)) || (tpl.required || []).every((f: string) => found[f]);
    if (fits) for (const [f, h] of Object.entries(found)) if (!(f in out)) out[f] = h;
  }
  return out;
}

/** the grid of an Excel sheet: one row per source header with the field it feeds and why. mapping = { field: header } as the wizard holds it */
export function excelGrid({ headers, sample, guess = {}, learned = {}, mapping = {} }: { headers: string[]; sample?: any[][]; guess?: Record<string, string>; learned?: Record<string, string>; mapping?: Record<string, string> }): MappingGridResult {
  const head = (sample && sample[0]) || headers, data = (sample || []).slice(1);
  const rows: MappingGridRow[] = headers.map(h => {
    const field = MAP_TARGETS.find(f => mapping[f] === h) || '', col = head.indexOf(h);
    const smp = col < 0 ? '' : (data.find(r => r[col] != null && r[col] !== '') || [])[col];
    const tag: MappingTag = !field ? 'unmapped' : learned[field] === h ? 'learned' : guess[field] === h ? 'auto' : 'manual';
    return { source: h, sample: short(smp), target: field, tag };
  });
  const mapped = rows.filter(r => r.target).length;
  return { rows, total: rows.length, mapped, unmapped: rows.length - mapped };
}

/** point a header at a field ('' = nothing): the field's earlier header and the header's earlier field are freed, so a header feeds one field and a field has one header */
export function setHeaderTarget(mapping: Record<string, string> | null | undefined, header: string, field: string): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [f, h] of Object.entries(mapping || {})) if (h !== header && f !== field) next[f] = h;
  if (field) next[field] = header;
  return next;
}
