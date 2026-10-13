// Lossless carry of a Spider JSON export (SP-AD-03): the reduced source kept on the project (io/spider.js reduceSpiderSource) holds the columns the
// calculation reads; this keeps the rest, per row (the columns the source drops) and per table (the ~130 tables it does not keep), so the project
// can be written back as the Spider file it came from, with the edits made since. Empty-string cells are not kept (the JSON export omits them).
// Pure. Stored as project.ext.F13j; above CARRY_MAX_CHARS only the counts are kept (the report says so).
export const CARRY_MAX_CHARS = 600000;
const KEYS = { activities: ['Code'], links: ['PredCode', 'SuccCode', 'TypeSF'], resources: ['Code'], assigns: ['OperCode', 'ResCode'], assignsResourcesMults: ['OperCode', 'Code'], assignsResourcesSkills: ['OperCode', 'Code', 'ResMultCode'], resourcesSkills: ['Code'], resourcesMults: ['Code'], wbsCont: ['StructCode', 'Code'], wbsObjects: ['StructCode', 'ObjCode'], wbs: ['Code'], obsCont: ['Code'] };
const SLICED = new Set(['project', 'obsCont']); // the source keeps their first row only
const has = (v) => v !== undefined && v !== null && v !== '';

// the key of every row; a repeated key gets an occurrence number so two links between the same activities do not collide
function rowKeys(key, rows) {
  const cols = KEYS[key] || [], seen = new Map();
  return rows.map(r => { const k = cols.map(c => r[c] ?? '').join('\u0001'), n = seen.get(k) || 0; seen.set(k, n + 1); return k + '#' + n; });
}

/** sp = the parsed export; keep = KEEP_COLS of io/spider.js, keepWhole = the table names kept with every column -> carry or { dropped, chars, tables } */
export function buildSpiderCarry(sp, keep, keepWhole = []) {
  const extras = {}, whole = {}; let rowsWithExtra = 0, columns = new Set(), tables = [];
  for (const key of Object.keys(sp)) {
    const v = sp[key];
    if (key === 'project' || SLICED.has(key)) { if (v && typeof v === 'object') whole[key] = v; continue; }
    if (keepWhole.includes(key)) continue;
    if (!keep[key] || !KEYS[key]) { if (v !== undefined && v !== null && !(Array.isArray(v) && !v.length)) { whole[key] = v; tables.push(key); } continue; }
    if (!Array.isArray(v)) continue;
    const keys = rowKeys(key, v);
    v.forEach((r, i) => { const ex = {}; for (const c of Object.keys(r)) if (!keep[key].includes(c) && has(r[c])) { ex[c] = r[c]; columns.add(key + '.' + c); } if (Object.keys(ex).length) { (extras[key] || (extras[key] = {}))[keys[i]] = ex; rowsWithExtra++; } });
  }
  const chars = JSON.stringify({ extras, whole }).length;
  const counts = { rowsWithExtra, extraColumns: [...columns].sort(), tables: tables.sort() };
  if (!rowsWithExtra && !tables.length && !Object.keys(whole).length) return null;
  if (chars > CARRY_MAX_CHARS) return { v: 1, dropped: true, chars, counts };
  return { v: 1, dropped: false, chars, counts, extras, whole };
}

/** the Spider JSON object again: the reduced source (with the edits made since) plus everything the carry kept */
export function spiderFromSource(source, carry) {
  const out = {}, whole = (carry && !carry.dropped && carry.whole) || {}, extras = (carry && !carry.dropped && carry.extras) || {};
  for (const key of Object.keys(source)) {
    if (key === 'v' || key === 'kept' || key === 'fileRows') continue; // fileRows: the limit rows of a reduced source, the carry holds the whole tables
    const v = source[key];
    if (key === 'project') { out.project = { ...(whole.project || {}), ...(v || {}) }; continue; }
    if (SLICED.has(key)) { const rest = Array.isArray(whole[key]) ? whole[key] : []; out[key] = (v || []).map((r, i) => ({ ...(rest[i] || {}), ...r })).concat(rest.slice((v || []).length)); continue; }
    if (!Array.isArray(v)) { out[key] = v; continue; }
    const ex = extras[key]; if (!ex || !KEYS[key]) { out[key] = v; continue; }
    const keys = rowKeys(key, v);
    out[key] = v.map((r, i) => (ex[keys[i]] ? { ...r, ...ex[keys[i]] } : r));
  }
  for (const key of Object.keys(whole)) if (!(key in out)) out[key] = whole[key];
  return out;
}
/** the attributes a Spider export carries that the day grid has no field for, with counts: for the fidelity report */
export function carriedAttributes(source, carry) {
  const out = [], acts = (source && source.activities) || [], links = (source && source.links) || [];
  const n = (f) => acts.filter(f).length;
  const add = (label, count) => { if (count) out.push({ label, count }); };
  add('Volume (VolPlan)', n(a => has(a.VolPlan)));
  add('Priority (Prior)', n(a => has(a.Prior)));
  add('ALAP / ASAP direction (Alap)', n(a => has(a.Alap) && String(a.Alap) !== 'ASAP'));
  add('Hammock activities', n(a => a.DPH === 'Hammock'));
  add('Switch / Trigger activities', n(a => a.DPH === 'Switch' || a.DPH === 'Trigger'));
  add('Imposed start (StartDir)', n(a => has(a.StartDir)));
  add('Imposed finish (FinDir)', n(a => has(a.FinDir)));
  add('Links not used in scheduling', links.filter(l => has(l.f_UseInSched) && String(l.f_UseInSched) !== 'Yes').length);
  add('Links with a lag in volume', links.filter(l => l.LagType === 'Volume').length);
  add('Resource pools and crews', ((source && source.resourcesSkills) || []).length + ((source && source.resourcesMults) || []).length);
  add('Assignments with a variable load', ((source && source.assigns) || []).filter(a => String(a.Variable || '') === 'Yes').length);
  if (carry && carry.counts) { add('Rows with columns beyond the kept ones', carry.counts.rowsWithExtra); add('Whole tables carried', (carry.counts.tables || []).length); }
  return out;
}
