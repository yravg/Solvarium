// T-01 F09 view catalogue: every table view the Table window can open, in the groups of the owner-approved mock, each with the Spider table it shows and its engine
// state: 'model' (read into the models, editable in the grid), 'raw' (parked: the rows come from the lossless carry of the import, read-only, written back as read) or
// 'none' (no engine data). The state is read from the import map (docs/prds/spider-import-map.md), never from running the engine. Pure; no DOM, no React.
import { TABLE_JSON, MODEL_TABLES } from './spiderSchema.js';

const V = (id, table, state, key) => ({ id, table, state, key: key || null });
/** group id -> its views. ASSUMED: the grouping and the order are the T-01 mock's proposal; the Spider table names that are not in the 77-table list of Appendix C are the JSON key (the TSV name is unknown). */
export const CATALOGUE = [
  { id: 'act', views: [V('activities', 'oper', 'model'), V('links', 'link', 'model'), V('teams', 'teams', 'model'), V('interruptions', 'interruptions', 'raw', 'interruptions'), V('markers', 'markers', 'raw', 'markers'), V('types', 'types', 'raw', 'types'), V('piquets', 'piquets', 'raw', 'piquets')] },
  { id: 'res', views: [V('resources', 'res', 'model'), V('assignments', 'assign', 'model'), V('skills', 'respool', 'raw', 'resourcesSkills'), V('crews', 'resmult', 'raw', 'resourcesMults'), V('resPeriods', 'resourcesPeriods', 'raw', 'resourcesPeriods'), V('resProduction', 'resourcesProduction', 'raw', 'resourcesProduction')] },
  { id: 'cal', views: [V('calendars', 'calen', 'model'), V('weeks', 'week', 'raw', 'weeks'), V('excepts', 'except', 'raw', 'excepts')] },
  { id: 'cost', views: [V('costComponents', 'cost', 'model'), V('costCentres', 'costcenter', 'model'), V('materials', 'mat', 'model'), V('materialSets', 'matSets', 'model'), V('costsPeriods', 'costsPeriods', 'raw', 'costsPeriods'), V('materialsCosts', 'mat_cost', 'raw', 'materialsCosts'), V('activitiesCosts', 'oper_cost', 'raw', 'activitiesCosts')] },
  { id: 'str', views: [V('wbs', 'wbs', 'raw', 'wbs'), V('obs', 'obs', 'raw', 'obs'), V('rbs', 'rbs', 'raw', 'rbs'), V('mbs', 'mbs', 'raw', 'mbs')] },
  { id: 'risk', views: [V('project', 'proj', 'model'), V('risks', 'risks', 'raw', 'risks'), V('monteCarlo', 'montecarlo', 'raw', 'monteCarlo'), V('statistic', 'statistic', 'raw', 'statistic')] },
  { id: 'admin', views: [V('users', 'user', 'model'), V('accessRights', 'access', 'raw', 'accessRights'), V('archive', 'archive', 'none')] },
];
export const CAT_VIEWS = CATALOGUE.flatMap(g => g.views.map(v => ({ ...v, group: g.id })));
export const viewDef = (id) => CAT_VIEWS.find(v => v.id === id) || null;
/** the views of the first eight (before T-01): the others carry the NEW chip */
export const OLD_VIEWS = ['activities', 'links', 'resources', 'calendars', 'assignments', 'costComponents', 'costCentres', 'materials'];
/** ASSUMED: the Pro-only views of the edition lock (the mock names Archive only; which views are Pro-only is not documented) */
export const PRO_VIEWS = ['archive'];

const tsvName = (key) => { for (const m of [TABLE_JSON, MODEL_TABLES]) for (const [t, j] of Object.entries(m)) if (j === key) return t; return String(key).toLowerCase(); };
const cache = new WeakMap(); // a source table (array of objects, or a TSV table) -> its normalised { fields, rows }
const isTsv = (t) => t && Array.isArray(t.fields) && Array.isArray(t.rows);

/**
 * The rows the import carried for a raw view: { fields: [names], rows: [{ id, c: { field: value } }] }, or null when the project holds none.
 * Looks in the TSV table carry (ext.F13), then the JSON carry (ext.F13j whole tables), then the reduced Spider source. Never reads a model; never edits.
 */
export function rawTable(project, key) {
  const ext = (project && project.ext) || {}, src = project && project.spiderSource;
  const hit = (ext.F13 && ext.F13.tables && ext.F13.tables[tsvName(key)]) || (ext.F13j && !ext.F13j.dropped && ext.F13j.whole && ext.F13j.whole[key]) || (src && src[key]) || null;
  if (!hit || typeof hit !== 'object') return null;
  let out = cache.get(hit);
  if (!out) {
    let fields, rows;
    if (isTsv(hit)) { fields = hit.fields.slice(); rows = hit.rows.map(r => Object.fromEntries(fields.map((f, i) => [f, r[i]]))); }
    else if (Array.isArray(hit)) { const seen = new Set(); for (const r of hit) if (r && typeof r === 'object') for (const f of Object.keys(r)) seen.add(f); fields = [...seen]; rows = hit.filter(r => r && typeof r === 'object'); }
    else return null;
    out = { fields, rows: rows.map((c, i) => ({ id: String(i + 1), c })) };
    cache.set(hit, out);
  }
  return out.rows.length ? out : null;
}
/** a cell of a raw row: a number when the text is exactly that number (so the status bar can sum a column), else the text */
export const rawCell = (v) => { if (v == null || v === '') return ''; if (typeof v === 'number') return v; const s = String(v); const n = Number(s); return s.trim() !== '' && Number.isFinite(n) && String(n) === s ? n : s; };
/** is a raw view's data present at all (the dot and the count of the catalogue pane) */
export const rawCount = (project, id) => { const d = viewDef(id); const t = d && d.key ? rawTable(project, d.key) : null; return t ? t.rows.length : 0; };
