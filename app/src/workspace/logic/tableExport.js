// Any table to CSV (UTF-8 BOM), JSON, self-contained HTML and XLSX (F12, SP-11-19 / SP-AA-05). A table is { title, cols: [label], rows: [[cell]] }; the
// caller decides which rows and columns (the Gantt table as filtered and collapsed on screen, or a project table). Pure.
import { writeXlsx } from '../../analysis/quality/xlsx.js';
import { csvCell } from '../../util/csv.js';
import { normalizeModel } from './costModel.js';
import { normalizeFunding, baseCodeOf, exportMultipliers } from './finance.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (v) => (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? +v : v);

/** unique, non-empty column keys for JSON objects (a repeated label gets _2, _3 ...) */
export function columnKeys(cols) {
  const seen = new Map();
  return cols.map((c, i) => { const base = String(c || 'col' + (i + 1)); const n = (seen.get(base) || 0) + 1; seen.set(base, n); return n > 1 ? base + '_' + n : base; });
}
/** Spider "First Lines": a unique code for each field (lower case, underscores, _2 for a repeat) */
export function columnCodes(cols) {
  const seen = new Map();
  return cols.map((c, i) => { const base = String(c || 'col' + (i + 1)).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'col' + (i + 1); const n = (seen.get(base) || 0) + 1; seen.set(base, n); return n > 1 ? base + '_' + n : base; });
}
/** Spider "Assignment Level" (Excel / text export of a performance input table): the letter A in the Level field of every assignment row */
export function withAssignmentLevel(t) {
  const i = t.cols.findIndex(c => String(c).toLowerCase() === 'level');
  if (i >= 0) return { ...t, rows: t.rows.map(r => r.map((v, j) => (j === i && (v === '' || v == null) ? 'A' : v))) };
  return { ...t, cols: [...t.cols, 'Level'], rows: t.rows.map(r => [...r, 'A']) };
}
/** Spider export option "Full values": off = decimals of the workspace options and date-time to the minute; on (default) = every digit and the seconds.
 *  "Replace blank values with zeros": blank cells become 0. Returns a new table. */
export function shapeTable(t, { fullValues = true, decimals = 2, zeroBlank = false } = {}) {
  if (fullValues && !zeroBlank) return t;
  const q = 10 ** Math.max(0, Math.min(8, decimals | 0));
  const cell = (v) => {
    if (zeroBlank && (v === '' || v == null)) return 0;
    if (fullValues) return v;
    if (typeof v === 'number') return Number.isInteger(v) ? v : Math.round(v * q) / q;
    return typeof v === 'string' ? v.replace(/^(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}):\d{2}(?:\.\d+)?$/, '$1') : v;
  };
  return { ...t, rows: t.rows.map(r => r.map(cell)) };
}
/** Spider export option "Export hidden columns": the columns of the full table that the screen table does not show, appended and looked up by the ID column.
 *  Without an ID column on screen nothing is added. */
export function addHiddenColumns(screen, full) {
  const idCol = (t) => t.cols.findIndex(c => String(c).toLowerCase() === 'id');
  const si = idCol(screen), fi = idCol(full);
  if (si < 0 || fi < 0) return screen;
  const shown = new Set(screen.cols.map(c => String(c).toLowerCase())), extra = full.cols.map((c, i) => i).filter(i => !shown.has(String(full.cols[i]).toLowerCase()));
  const by = new Map(full.rows.map(r => [String(r[fi]), r]));
  return { ...screen, cols: [...screen.cols, ...extra.map(i => full.cols[i])], rows: screen.rows.map(r => { const f = by.get(String(r[si])); return [...r, ...extra.map(i => (f ? f[i] : ''))]; }) };
}
// First Lines: names (default) and / or codes; codes come first
export const tableToCsv = (t, { stamp = '', names = true, codes = false } = {}) => '\ufeff' + (stamp ? '# ' + stamp + '\r\n' : '')
  + [...(codes ? [t.codes || columnCodes(t.cols)] : []), ...(names ? [t.cols] : []), ...t.rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
export function tableToJson(t, { stamp = '' } = {}) {
  const keys = columnKeys(t.cols);
  return JSON.stringify({ title: t.title || '', ...(stamp ? { calculation: stamp } : {}), columns: t.cols, rows: t.rows.map(r => Object.fromEntries(keys.map((k, i) => [k, num(r[i] ?? '')]))) }, null, 1);
}
export function tableToHtml(t, { stamp = '' } = {}) {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(t.title || 'Table') + '</title>'
    + '<style>body{font:13px/1.4 system-ui,sans-serif;margin:24px;color:#1f2a24;background:#fff}h1{font-size:16px;margin:0 0 4px}p{margin:0 0 12px;color:#5c6b60;font-size:12px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e2d9c6;padding:4px 8px;text-align:left;white-space:nowrap}th{background:#f6f0e2;position:sticky;top:0}td.n{text-align:right;font-variant-numeric:tabular-nums}</style></head><body>'
    + '<h1>' + esc(t.title || 'Table') + '</h1><p>' + esc(stamp) + (stamp ? ' · ' : '') + t.rows.length + ' rows</p><table><thead><tr>' + t.cols.map(c => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>'
    + t.rows.map(r => '<tr>' + r.map(v => '<td' + (typeof num(v) === 'number' ? ' class="n"' : '') + '>' + esc(v) + '</td>').join('') + '</tr>').join('') + '</tbody></table></body></html>';
}
export const tableToXlsx = (t, { stamp = '' } = {}) => writeXlsx([{ name: t.title || 'Table', rows: [t.cols, ...t.rows.map(r => r.map(num))] }, ...(stamp ? [{ name: 'Info', rows: [[t.title || 'Table'], [stamp]] }] : [])]);
/** the tables a project can export without any screen: activities (every field), links, resources, assignments, cost components with their currency multipliers.
 *  startIso: the day the rates are read on when the project sets no report date. */
export function projectTables(project, cpm = null, startIso = '') {
  const tf = (id) => (cpm && cpm.TF ? cpm.TF[id] : '');
  const acts = { title: 'Activities', cols: ['ID', 'Name', 'WBS', 'Duration (wd)', 'Calendar', 'Predecessors', 'Early start', 'Early finish', 'Total float', 'Critical'],
    rows: project.activities.map(a => [a.id, a.name, a.wbs || '', a.dur, a.cal || project.defaultCal, (a.preds || []).map(p => p.id + (p.type && p.type !== 'FS' ? p.type : '') + (p.lag ? (p.lag > 0 ? '+' : '') + p.lag : '')).join(', '),
      cpm && cpm.ES ? cpm.ES[a.id] : '', cpm && cpm.EF ? cpm.EF[a.id] : '', tf(a.id), cpm && cpm.critical && cpm.critical.has && cpm.critical.has(a.id) ? 'yes' : '']) };
  const links = { title: 'Links', cols: ['Predecessor', 'Successor', 'Type', 'Lag (wd)'], rows: project.activities.flatMap(a => (a.preds || []).map(p => [p.id, a.id, p.type || 'FS', p.lag || 0])) };
  const res = { title: 'Resources', cols: ['ID', 'Name', 'Capacity', 'Rate per day'], rows: (project.resources || []).map(r => [r.id, r.name, r.cap, r.rate || 0]) };
  const asg = { title: 'Assignments', cols: ['Activity', 'Resource', 'Units'], rows: project.activities.flatMap(a => Object.entries(a.req || {}).filter(([, n]) => n > 0).map(([r, n]) => [a.id, r, n])) };
  const fund = normalizeFunding(project.ext && project.ext.F64), base = baseCodeOf(fund, project.currency);
  const costs = { title: 'Cost components', cols: ['Component', 'Code', 'Currency', 'Unit cost', 'Rate to ' + base, 'Exported multiplier', 'Note'],
    rows: exportMultipliers(normalizeModel(project.ext && project.ext.F32, project), base, fund.currencies, fund.reportDate || startIso).map(r => [r.name, r.code, r.currency, r.unitCost, r.rate == null ? '' : r.rate, r.multiplier == null ? '' : r.multiplier, r.error || (r.kept ? 'unit cost kept as the multiplier' : '')]) };
  return { activities: acts, links, resources: res, assignments: asg, costs };
}
