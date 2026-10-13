// F48 Reference books and norm application (SP-13-01, SP-13-02): a reference book is a typed table of norms kept in the user's library;
//   book = { id, code, name, kind, version, organisation, attached:[project names], rows:[{ key, value, unit, note }] }
// kinds: productivity (key = activity type + '_' + resource type, "ZEM_EX", value = volume per resource unit per hour, unit "m3/h"), consumption, unitcost,
// crew, calendar, phase (stored, edited, imported and exported as typed tables). Applying is defined for productivity books: every resource assignment whose type
// key (F11 ext, else the suggested one) has a norm gets that productivity, the activity's duration is recalculated from its volume when every assignment has one
// (hours = volume / sum(prod x number x load / 100), the relation of F11 / F04), and the result is a diff the user accepts or rejects. Pure.
import * as RM from './resModel.js';
import { solveCPM, computeCosts } from '../../engine/engine.js';
import { writeXlsx } from '../../analysis/quality/xlsx.js';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../../io/safeZip.js';
import { toU8, parseSharedStrings, listSheets, parseSheet } from '../../io/xlsxGantt.js';

// text kinds (PRD 13.1 REF-001): scripts, filters, formulas and report templates are stored as named text rows (key = name, value = the text); ASSUMED: the PRD gives no rule to apply them
export const TEXT_KINDS = ['script', 'filter', 'formula', 'report'];
export const KINDS = ['productivity', 'consumption', 'unitcost', 'crew', 'calendar', 'phase', ...TEXT_KINDS];
const KEYED = ['productivity', 'consumption']; // activity type + '_' + resource / material type
const KEY = /^[A-Z0-9]+_[A-Z0-9]+$/;
const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : NaN; };

export const newBook = ({ code, name, kind = 'productivity', version = 1, organisation = '', rows = [] }) => ({ id: String(code || '').trim().toLowerCase() + '@' + version, code: String(code || '').trim(), name: name || code, kind, version, organisation, attached: [], rows });

/** the gate: -> [{ code, detail }], empty = valid */
export function validateBook(b) {
  const p = [], add = (code, detail = '') => p.push({ code, detail });
  if (!b || typeof b !== 'object') return [{ code: 'not_book', detail: '' }];
  if (!String(b.code || '').trim()) add('no_code');
  if (!KINDS.includes(b.kind)) add('kind', String(b.kind));
  if (!Array.isArray(b.rows)) { add('no_rows'); return p; }
  const seen = new Set();
  b.rows.forEach((r, i) => {
    const key = String(r.key || '').trim().toUpperCase();
    if (!key) add('row_key', String(i + 1));
    else if (KEYED.includes(b.kind) && !KEY.test(key)) add('row_key_form', key);
    else if (seen.has(key)) add('row_dup', key);
    seen.add(key);
    if (TEXT_KINDS.includes(b.kind) ? !String(r.value == null ? '' : r.value).trim() : !(num(r.value) > 0)) add('row_value', key || String(i + 1));
  });
  return p;
}

/** typed starter books: one per kind, synthetic norms plus the open project's own resources / calendars / phases where the kind is about them */
export function standardBooks(project) {
  const mk = (code, name, kind, rows) => newBook({ code, name, kind, organisation: 'Standard', rows });
  const calendars = Object.keys(project.calendars || {}).map(key => ({ key, value: 8, unit: 'h/day' }));
  return [
    mk('STD-PROD', 'Standard productivity', 'productivity', [{ key: 'ZEM_EX', value: 32, unit: 'm3/h', note: 'excavator, bulk earthworks' }, { key: 'CON_LB', value: 1.5, unit: 'm3/h', note: 'concrete gang member' }, { key: 'FRM_CP', value: 4, unit: 'm2/h', note: 'formwork carpenter' }]),
    mk('STD-CONS', 'Standard consumption', 'consumption', [{ key: 'CON_CM', value: 0.35, unit: 't/m3', note: 'cement per m3 of concrete' }, { key: 'FRM_TB', value: 0.03, unit: 'm3/m2', note: 'timber per m2 of formwork' }]),
    mk('STD-COST', 'Standard unit cost', 'unitcost', (project.resources || []).map(r => ({ key: r.id, value: r.rate > 0 ? r.rate : 1, unit: 'per day' }))),
    mk('STD-CREW', 'Standard crews', 'crew', [{ key: 'CRW_A', value: 4, unit: 'people', note: 'concrete gang' }, { key: 'CRW_B', value: 6, unit: 'people', note: 'excavation team' }]),
    mk('STD-CAL', 'Standard calendars', 'calendar', calendars.length ? calendars : [{ key: 'wd5', value: 8, unit: 'h/day' }]),
    mk('STD-PHASE', 'Standard phase durations', 'phase', [{ key: 'GRND', value: 20, unit: 'wd', note: 'groundworks' }, { key: 'SUPR', value: 35, unit: 'wd', note: 'superstructure' }]),
    mk('STD-SCRIPT', 'Standard scripts', 'script', [{ key: 'MONTHLY CLOSE', value: 'PROJCALC; PROJSAVE', note: 'calculate and save' }]),
    mk('STD-FILTER', 'Standard filters', 'filter', [{ key: 'CRITICAL OPEN', value: 'Critical = Yes and Status <> Complete', note: 'open critical activities' }]),
    mk('STD-FORMULA', 'Standard formulas', 'formula', [{ key: 'COST PER DAY', value: 'CostPlan / DurPlanD', note: 'a user field formula' }]),
    mk('STD-REPORT', 'Standard report templates', 'report', [{ key: 'WEEKLY STATUS', value: 'Activities by phase, week grid, totals', note: 'tabular template' }]),
  ];
}

// ---------------------------------------------------------------- JSON and XLSX
export const booksToJson = (books) => JSON.stringify({ format: 'schedmate-reference-books', v: 1, books }, null, 1);
export function parseBooks(text) {
  let o; try { o = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { return { books: [], problems: [{ code: 'json', detail: String(e.message || e) }] }; }
  const list = Array.isArray(o) ? o : o && Array.isArray(o.books) ? o.books : null;
  if (!list) return { books: [], problems: [{ code: 'not_book', detail: '' }] };
  const books = [], problems = [];
  for (const b of list) {
    const c = { ...newBook({ code: b && b.code, name: b && b.name, kind: b && b.kind, version: (b && b.version) || 1, organisation: b && b.organisation, rows: !(b && b.rows) ? [] : Array.isArray(b.rows) ? b.rows.map(r => (r = r || {}, { key: String(r.key || '').trim().toUpperCase(), value: TEXT_KINDS.includes(b.kind) ? String(r.value == null ? '' : r.value) : num(r.value), unit: String(r.unit || ''), note: String(r.note || '') })) : b.rows /* not a list: the gate reports no_rows, an import never throws */ }), attached: (b && b.attached) || [] };
    const bad = validateBook(c);
    if (bad.length) problems.push(...bad.map(x => ({ ...x, detail: c.code + (x.detail ? ': ' + x.detail : '') }))); else books.push(c);
  }
  return { books, problems };
}
const HEAD = ['Book', 'Kind', 'Version', 'Organisation', 'Key', 'Value', 'Unit', 'Note'];
export const booksToSheets = (books) => [{ name: 'Norms', rows: [HEAD, ...books.flatMap(b => b.rows.map(r => [b.code, b.kind, b.version, b.organisation, r.key, r.value, r.unit || '', r.note || '']))] }];
/** one sheet "Norms" (the export layout) back to books; rows of one Book code form one book */
export function readBooksXlsx(buf) {
  let pkg; try { pkg = safeUnzip(toU8(buf)); } catch { return { books: [], problems: [{ code: 'not_xlsx', detail: '' }] }; }
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const sheet = listSheets(pkg).find(s => pkg[s.path]); if (!sheet) return { books: [], problems: [{ code: 'not_xlsx', detail: '' }] };
  const { rows } = parseSheet(strFromU8(pkg[sheet.path]), sst);
  const order = [...rows.keys()].sort((a, b) => a - b), head = rows.get(order[0]) || new Map(), col = {};
  for (const [k, cell] of head) { const h = HEAD.find(x => x.toLowerCase() === String(cell.v).trim().toLowerCase()); if (h) col[h] = k; }
  if (!HEAD.every(h => col[h] != null)) return { books: [], problems: [{ code: 'xlsx_header', detail: HEAD.join(', ') }] };
  const by = new Map();
  for (const r of order.slice(1)) {
    const g = (h) => { const c = rows.get(r).get(col[h]); return c == null || c.v == null ? '' : c.v; };
    const code = String(g('Book')).trim(); if (!code) continue;
    if (!by.has(code)) by.set(code, { code, kind: String(g('Kind')).trim(), version: num(g('Version')) || 1, organisation: String(g('Organisation')), rows: [] });
    by.get(code).rows.push({ key: String(g('Key')), value: g('Value'), unit: String(g('Unit')), note: String(g('Note')) });
  }
  return parseBooks({ books: [...by.values()] });
}

// ---------------------------------------------------------------- application (productivity)
/**
 * -> { project, rows: [{ key, act, res, typeKey, unit, before, after, changed }], unmatched: [{ key, act, res, typeKey, reason }], durations: [{ act, before, after, hours, skipped }], problems }
 * reasons: 'crew' (a crew / skill row has no single productivity), 'no_key', 'no_norm', 'unit' (the norm's volume unit differs from the activity's).
 * Nothing is applied when the book fails the gate or is not a productivity book.
 */
/** finish (working days) and cost of the project before and after, from the engine CPM and cost roll-up; null when either does not solve */
function impactOf(before, after) {
  const one = (q) => { const c = solveCPM(q); return c && c.ok ? { wd: c.makespanWd, cost: computeCosts(q, c).total } : null; };
  const a = one(before), b = one(after);
  return a && b ? { finish: { before: a.wd, after: b.wd }, cost: { before: a.cost, after: b.cost } } : null;
}
/** Add norm (from an unmatched row): the book plus one row; refused for a duplicate key, a key that is not AA_BB or a value that is not positive. -> { book } | { error: 'dup' | 'key' | 'value' } */
export function addNormRow(book, key, { value, unit = '', note = '' } = {}) {
  const k = String(key || '').trim().toUpperCase(), v = num(value);
  if (!KEY.test(k)) return { error: 'key' };
  if (!(v > 0)) return { error: 'value' };
  if (book.rows.some(r => String(r.key).trim().toUpperCase() === k)) return { error: 'dup' };
  return { book: { ...book, rows: [...book.rows, { key: k, value: v, unit, note }] } };
}
/** Duration of an activity from its volume: hours = volume / sum(prod x number x load / 100), on the day grid min 1 day. -> { project, dur, hours } | { skipped: 'no_volume' | 'no_prod' | error } */
export function durationFromVolume(p, act) {
  const list = RM.readAssignments(p).byAct.get(act) || [], vol = RM.volumeOf(p, act);
  if (!vol || !(vol.vol > 0)) return { skipped: 'no_volume' };
  if (!list.length || list.some(x => x.kind !== 'res' || !(x.prod > 0))) return { skipped: 'no_prod' };
  const hours = vol.vol / list.reduce((s, x) => s + x.prod * x.number * x.load / 100, 0), r = RM.setActivityHours(p, act, hours);
  return r.error ? { skipped: r.error } : { project: r.project, dur: r.dur, hours };
}
export function applyNorms(project, book, { recalc = true } = {}) {
  const none = (problems) => ({ project, rows: [], unmatched: [], durations: [], problems, impact: null });
  const bad = validateBook(book); if (bad.length) return none(bad);
  if (book.kind !== 'productivity') return none([{ code: 'not_applicable', detail: book.kind }]);
  const norm = new Map(book.rows.map(r => [String(r.key).trim().toUpperCase(), r]));
  const rows = [], unmatched = [], touched = new Set();
  let p = project;
  for (const r of RM.readAssignments(project).rows) {
    const base = { key: r.key, act: r.act, res: r.code, unit: r.unit || '' };
    if (r.kind !== 'res') { unmatched.push({ ...base, typeKey: r.typeKey, reason: 'crew' }); continue; }
    const typeKey = (r.typeKey || RM.suggestTypeKey(project, r.act, r.code)).toUpperCase();
    if (!typeKey) { unmatched.push({ ...base, typeKey, reason: 'no_key' }); continue; }
    const n = norm.get(typeKey);
    if (!n) { unmatched.push({ ...base, typeKey, reason: 'no_norm' }); continue; }
    const vu = String(n.unit || '').split('/')[0].trim().toLowerCase();
    if (vu && r.unit && vu !== String(r.unit).trim().toLowerCase()) { unmatched.push({ ...base, typeKey, reason: 'unit' }); continue; }
    const after = num(n.value), changed = r.prod !== after || r.typeKey !== typeKey;
    rows.push({ ...base, typeKey, unit: n.unit || '', before: r.prod, after, changed });
    if (!changed) continue;
    const s = RM.setAssignment(p, r.key, { prod: after, typeKey });
    if (s.error) { unmatched.push({ ...base, typeKey, reason: 'refused:' + s.error }); rows.pop(); continue; }
    p = s.project; touched.add(r.act);
  }
  const durations = [];
  if (recalc) {
    for (const act of touched) {
      const a0 = project.activities.find(x => x.id === act), d = durationFromVolume(p, act);
      if (d.skipped) { durations.push({ act, before: a0.dur, after: a0.dur, skipped: d.skipped }); continue; }
      p = d.project; durations.push({ act, before: a0.dur, after: d.dur, hours: d.hours });
    }
  }
  return { project: p, rows, unmatched, durations, problems: [], impact: impactOf(project, p) };
}

/**
 * Unit-cost book -> resource rates (per day, the unit standardBooks writes): key = resource id (any case), value = the new rate.
 * -> { project, rows: [{ key, res, before, after, changed }], unmatched: [{ key, reason: 'no_resource' }], problems }. Nothing is applied when the book fails the gate or is not a unit-cost book.
 * ASSUMED: Spider's own unit-cost book matching is undocumented; a resource is matched by its id. Only the day-grid rate changes, not a Spider source.
 */
export function applyUnitCosts(project, book) {
  const none = (problems) => ({ project, rows: [], unmatched: [], problems });
  const bad = validateBook(book); if (bad.length) return none(bad);
  if (book.kind !== 'unitcost') return none([{ code: 'not_applicable', detail: book.kind }]);
  const byId = new Map((project.resources || []).map(r => [String(r.id).toUpperCase(), r])), rate = new Map(), rows = [], unmatched = [];
  for (const n of book.rows) {
    const key = String(n.key).trim().toUpperCase(), r = byId.get(key);
    if (!r) { unmatched.push({ key, reason: 'no_resource' }); continue; }
    const before = +r.rate || 0, after = num(n.value);
    rows.push({ key, res: r.id, before, after, changed: before !== after }); rate.set(r.id, after);
  }
  return { project: rate.size ? { ...project, resources: project.resources.map(r => (rate.has(r.id) ? { ...r, rate: rate.get(r.id) } : r)) } : project, rows, unmatched, problems: [] };
}
