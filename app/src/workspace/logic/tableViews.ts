// T-01 F09 view catalogue: every table view the Table window can open, in the groups of the owner-approved mock, each with the Spider table it shows and its engine
// state: 'model' (read into the models, editable in the grid), 'raw' (parked: the rows come from the lossless carry of the import, read-only, written back as read) or
// 'none' (no engine data). The state is read from the import map (docs/prds/spider-import-map.md), never from running the engine. Pure; no DOM, no React.
import { TABLE_JSON, MODEL_TABLES, tableInfo } from './spiderSchema.ts';

export type TableViewState = 'model' | 'raw' | 'none';

export interface TableViewDef {
  id: string;
  table: string;
  state: TableViewState;
  key: string | null;
  group?: string;
}

export interface RawTableData {
  fields: string[];
  rows: Array<{ id: string; c: Record<string, any> }>;
}

const V = (id: string, table: string, state: TableViewState, key?: string): TableViewDef => ({ id, table, state, key: key || null });
/** group id -> its views. ASSUMED: the grouping and the order are the T-01 mock's proposal; the Spider table names that are not in the 77-table list of Appendix C are the JSON key (the TSV name is unknown). */
export const CATALOGUE: Array<{ id: string; views: TableViewDef[] }> = [
  { id: 'act', views: [V('activities', 'oper', 'model'), V('links', 'link', 'model'), V('teams', 'teams', 'model'), V('interruptions', 'interruptions', 'raw', 'interruptions'), V('markers', 'markers', 'raw', 'markers'), V('types', 'types', 'raw', 'types'), V('piquets', 'piquets', 'raw', 'piquets')] },
  { id: 'res', views: [V('resources', 'res', 'model'), V('assignments', 'assign', 'model'), V('skills', 'respool', 'raw', 'resourcesSkills'), V('crews', 'resmult', 'raw', 'resourcesMults'), V('resPeriods', 'resourcesPeriods', 'raw', 'resourcesPeriods'), V('resProduction', 'resourcesProduction', 'raw', 'resourcesProduction')] },
  { id: 'cal', views: [V('calendars', 'calen', 'model'), V('weeks', 'week', 'raw', 'weeks'), V('excepts', 'except', 'raw', 'excepts')] },
  { id: 'cost', views: [V('costComponents', 'cost', 'model'), V('costCentres', 'costcenter', 'model'), V('materials', 'mat', 'model'), V('materialSets', 'matSets', 'model'), V('costsPeriods', 'costsPeriods', 'raw', 'costsPeriods'), V('materialsCosts', 'mat_cost', 'raw', 'materialsCosts'), V('activitiesCosts', 'oper_cost', 'raw', 'activitiesCosts')] },
  { id: 'str', views: [V('wbs', 'wbs', 'raw', 'wbs'), V('obs', 'obs', 'raw', 'obs'), V('rbs', 'rbs', 'raw', 'rbs'), V('mbs', 'mbs', 'raw', 'mbs')] },
  { id: 'risk', views: [V('project', 'proj', 'model'), V('risks', 'risks', 'raw', 'risks'), V('monteCarlo', 'montecarlo', 'raw', 'monteCarlo'), V('statistic', 'statistic', 'raw', 'statistic')] },
  { id: 'admin', views: [V('users', 'user', 'model'), V('accessRights', 'access', 'raw', 'accessRights'), V('archive', 'archive', 'none')] },
];
export const CAT_VIEWS: Array<TableViewDef & { group: string }> = CATALOGUE.flatMap(g => g.views.map(v => ({ ...v, group: g.id })));
/** the sub-line of a view in the catalogue pane: the Spider table, except the two the mock names by their plural (oper -> activities, link -> links) */
export const catTag = (v: TableViewDef): string => (v.table === 'oper' ? 'activities' : v.table === 'link' ? 'links' : v.table);
export const viewDef = (id: string): (TableViewDef & { group: string }) | null => CAT_VIEWS.find(v => v.id === id) || null;
/** the views of the first eight (before T-01): the others carry the NEW chip */
export const OLD_VIEWS: string[] = ['activities', 'links', 'resources', 'calendars', 'assignments', 'costComponents', 'costCentres', 'materials'];
/** ASSUMED: the Pro-only views of the edition lock (the mock names Archive only; which views are Pro-only is not documented) */
export const PRO_VIEWS: string[] = ['archive'];

const tsvName = (key: string): string => { for (const m of [TABLE_JSON, MODEL_TABLES]) for (const [t, j] of Object.entries(m)) if (j === key) return t; return String(key).toLowerCase(); };
const cache = new WeakMap<object, RawTableData>(); // a source table (array of objects, or a TSV table) -> its normalised { fields, rows }
const isTsv = (t: any): t is { fields: string[]; rows: any[][] } => t && Array.isArray(t.fields) && Array.isArray(t.rows);

/** where the rows of a raw view live: { hit, via: 'F13' (TSV carry) | 'F13j' (JSON carry) | 'src' (the reduced Spider source), name (the TSV table) } or null */
function rawHit(project: any, key: string): { hit: any; via: 'F13' | 'F13j' | 'src'; name: string } | null {
  const ext = (project && project.ext) || {}, src = project && project.spiderSource, tabs = ext.F13 && ext.F13.tables;
  const name = key === 'types' && tabs && !tabs.types && tabs.typedescr ? 'typedescr' : tsvName(key); // the TSV set calls the types table typedescr (Appendix C)
  const a = tabs && tabs[name], b = ext.F13j && !ext.F13j.dropped && ext.F13j.whole && ext.F13j.whole[key], c = src && src[key];
  const hit = a || b || c || null;
  return !hit || typeof hit !== 'object' ? null : { hit, via: a ? 'F13' : b ? 'F13j' : 'src', name };
}
/**
 * The rows the import carried for a raw view: { fields: [names], rows: [{ id, c: { field: value } }] }, or null when the project holds none.
 * Looks in the TSV table carry (ext.F13), then the JSON carry (ext.F13j whole tables), then the reduced Spider source. Never reads a model; never edits.
 */
export function rawTable(project: any, key: string): RawTableData | null {
  const h = rawHit(project, key); if (!h) return null;
  const hit = h.hit;
  let out = cache.get(hit);
  if (!out) {
    let fields: string[], rows: Array<Record<string, any>>;
    if (isTsv(hit)) { fields = hit.fields.slice(); rows = hit.rows.map(r => Object.fromEntries(fields.map((f, i) => [f, r[i]]))); }
    else if (Array.isArray(hit)) { const seen = new Set<string>(); for (const r of hit) if (r && typeof r === 'object') for (const f of Object.keys(r)) seen.add(f); fields = [...seen]; rows = hit.filter(r => r && typeof r === 'object'); }
    else return null;
    out = { fields, rows: rows.map((c, i) => ({ id: String(i + 1), c })) };
    cache.set(hit, out);
  }
  return out.rows.length ? out : null;
}
/** a cell of a raw row: a number when the text is exactly that number (so the status bar can sum a column), else the text */
export const rawCell = (v: unknown): string | number => { if (v == null || v === '') return ''; if (typeof v === 'number') return v; const s = String(v); const n = Number(s); return s.trim() !== '' && Number.isFinite(n) && String(n) === s ? n : s; };
/** is a raw view's data present at all (the dot and the count of the catalogue pane) */
export const rawCount = (project: any, id: string): number => { const d = viewDef(id); const t = d && d.key ? rawTable(project, d.key) : null; return t ? t.rows.length : 0; };

// ---- raw views editable. The switch is ext.F09.rawEdit: 'ro' (today, the default) | 'doc' (the tables whose columns are documented, recommended) | 'all' (every parked table that is written back from the carry).
export const RAW_EDIT = ['ro', 'doc', 'all'] as const;
const RAW_MAX = 1000; // characters of one cell (the carry limit CARRY_MAX_CHARS, 600000, is for the whole set)
const MODELLED = new Set([...Object.values(TABLE_JSON), ...Object.values(MODEL_TABLES), 'accessRights']);
/** ASSUMED: the results of Spider's own run never take edits (the app recalculates them) */
const RESULTS = new Set(['monteCarlo', 'statistic']);
/** the Appendix C table that documents a view whose JSON key is not in the schema maps */
const DOC_TABLE: Record<string, string> = { types: 'typedescr', accessRights: 'access', monteCarlo: 'montecarlo' };
/** the content tables of the Resource family, documented in Appendix C beside the table itself */
const DOC_CONT: Record<string, string> = { skills: 'respool_cont', crews: 'resmult_cont' };
/** 'carry' = parked, written back from the carry as read (edits reach the export); 'model' = read into a model, the export is written from the model; 'result' = Spider's own run; null = not a raw view */
export function rawKind(id: string): 'result' | 'model' | 'carry' | null { const d = viewDef(id); if (!d || d.state !== 'raw' || !d.key) return null; return RESULTS.has(d.key) ? 'result' : MODELLED.has(d.key) ? 'model' : 'carry'; }
/**
 * The documented columns of a view: { src, table, cols, cont }. src 'appc' = Spider PRD Appendix C (the first columns of `table`, `cont` the content tables beside it),
 * 'f34' = the performance archive of F34 (perfInput.js: one entry per applied period), 'none' = ASSUMED: no evidence in the repo, only the names the carried file gives.
 * The resource periods / production tables, interruptions, markers, piquets, cost periods and risks are not in Appendix C and hold no rows in any export we have.
 */
export function rawDoc(id: string): { src: 'f34' | 'appc' | 'none'; table: string | null; cols: string[]; cont: Array<{ table: string; cols: string[] }> } {
  if (id === 'archive') return { src: 'f34', table: 'F34', cols: ['id', 'start', 'finish', 'fromVer', 'toVer', 'rows'], cont: [] };
  const d = viewDef(id); if (!d || !d.key) return { src: 'none', table: null, cols: [], cont: [] };
  const name = DOC_TABLE[d.key] || tsvName(d.key), info = tableInfo(name), c = DOC_CONT[id] ? tableInfo(DOC_CONT[id]) : null;
  return info ? { src: 'appc', table: name, cols: info.first.slice(), cont: c ? [{ table: c.table, cols: c.first.slice() }] : [] } : { src: 'none', table: name, cols: [], cont: [] };
}
/** may the cells of a raw view be edited with this switch value: { ok, why } (why = the ws.f09 string key of the reason). `project` + `key` also check the rows are in a carry. */
export function rawEditable(id: string, mode: string, project?: any, key?: string | null): { ok: boolean; why: string | null } {
  const kind = rawKind(id);
  if (kind === null || mode !== 'doc' && mode !== 'all') return { ok: false, why: 'raw_ro' };
  if (kind === 'result') return { ok: false, why: 'raw_result' };
  if (kind === 'model') return { ok: false, why: 'raw_model' };
  if (mode === 'doc' && rawDoc(id).src !== 'appc') return { ok: false, why: 'raw_undoc' };
  const h = project && key ? rawHit(project, key) : null;
  return h && h.via === 'src' ? { ok: false, why: 'raw_nocarrier' } : { ok: true, why: null };
}
const NUMBER = /^-?\d+(\.\d+)?$/;
/**
 * Write one cell of a raw view into the carry it was read from, after the checks: the switch allows the view, the column exists, no tab or line break (it is a table file),
 * at most RAW_MAX characters, a column that holds only numbers keeps taking numbers, and a Code column stays filled and unique (ASSUMED: Spider codes identify rows).
 * -> { project, error } like tableEngine.editCell; the input project is never changed. A JSON carry keeps a number as a number and a blank cell as ''.
 */
export function editRawCell(project: any, id: string, rowId: string | number, colKey: string, text: unknown, mode: string): { project: any; error: string } {
  const fail = (error: string) => ({ project, error });
  const d = viewDef(id), ed = rawEditable(id, mode, project, d && d.key);
  if (!ed.ok || !d || !d.key) return fail('This table is read-only');
  const tbl = rawTable(project, d.key), field = String(colKey).startsWith('c.') ? String(colKey).slice(2) : null, idx = Number(rowId) - 1;
  if (!tbl || field === null || !tbl.fields.includes(field)) return fail('Unknown column ' + String(colKey).replace(/^c\./, ''));
  if (!Number.isInteger(idx) || !tbl.rows[idx]) return fail('Row not found');
  const t = String(text == null ? '' : text).trim();
  if (/[\t\r\n]/.test(t)) return fail('A cell cannot hold a tab or a line break');
  if (t.length > RAW_MAX) return fail('A cell holds at most ' + RAW_MAX + ' characters');
  const vals = tbl.rows.map(r => rawCell(r.c[field])).filter(v => v !== '');
  if (t !== '' && vals.length && vals.every(v => typeof v === 'number') && !NUMBER.test(t)) return fail(field + ' is a number');
  if (field === 'Code') {
    if (t === '') return fail('A code is required');
    if (tbl.rows.some((r, i) => i !== idx && String(r.c.Code == null ? '' : r.c.Code) === t)) return fail('Code ' + t + ' already exists');
  }
  const { hit, via, name } = rawHit(project, d.key)!, ext = project.ext || {};
  if (via === 'F13') {
    const fi = hit.fields.indexOf(field), rows = hit.rows.map((r: any[], i: number) => { if (i !== idx) return r; const c = r.slice(); c[fi] = t; return c; });
    return { project: { ...project, ext: { ...ext, F13: { ...ext.F13, tables: { ...ext.F13.tables, [name]: { ...hit, rows } } } } }, error: '' };
  }
  const objAt = hit.map((r: any, i: number) => (r && typeof r === 'object' ? i : -1)).filter((i: number) => i >= 0)[idx];
  const rows = hit.map((r: any, i: number) => (i === objAt ? { ...r, [field]: typeof r[field] === 'number' && NUMBER.test(t) ? Number(t) : t } : r));
  return { project: { ...project, ext: { ...ext, F13j: { ...ext.F13j, whole: { ...ext.F13j.whole, [d.key]: rows } } } }, error: '' };
}
