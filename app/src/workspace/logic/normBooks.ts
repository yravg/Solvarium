// F48 Reference books and norm application (SP-13-01, SP-13-02): a reference book is a typed table of norms kept in the user's library;
//   book = { id, code, name, kind, version, organisation, attached:[project names], rows:[{ key, value, unit, note }] }
// kinds: productivity (key = activity type + '_' + resource type, "ZEM_EX", value = volume per resource unit per hour, unit "m3/h"), consumption, unitcost,
// crew, calendar, phase (stored, edited, imported and exported as typed tables). Applying is defined for productivity books: every resource assignment whose type
// key (F11 ext, else the suggested one) has a norm gets that productivity, the activity's duration is recalculated from its volume when every assignment has one
// (hours = volume / sum(prod x number x load / 100), the relation of F11 / F04), and the result is a diff the user accepts or rejects. Pure.
import * as RM from './resModel.js';
import * as DS from './docSheets.ts';
import * as DT from './dataTransfer.ts';
import * as UF from './userFields.js';
import * as FB from './filterBuilder.ts';
import { newScript } from './scriptLib.ts';
import { solveCPM, computeCosts } from '../../engine/engine.js';
import { writeXlsx } from '../../analysis/quality/xlsx.ts';
import { strFromU8 } from 'fflate';
import { safeUnzip } from '../../io/safeZip.ts';
import { toU8, parseSharedStrings, listSheets, parseSheet } from '../../io/xlsxGantt.js';

export const TEXT_KINDS = ['script', 'filter', 'formula', 'report'];
export const RULEBOOK_KINDS = ['credit', 'risk'];
export const TYPED_KINDS = ['resources', 'materials', 'costcenters', 'rescenters', 'matcenters', 'matsets', 'assignments', 'links', 'calendars', 'calexc', 'weeks', 'enums', 'costcomps',
  'resperiods', 'costperiods', 'matperiods', 'prodperiods', 'production', 'overtime', 'skillassign', 'crewassign', 'teams', 'phases', 'structures', 'structnodes', 'perfarchive', 'matgroups', 'resgroups', 'linchars', 'matactuals', 'pbs'];
export const KINDS = ['productivity', 'consumption', 'unitcost', 'crew', 'calendar', 'phase', ...RULEBOOK_KINDS, ...TEXT_KINDS, ...TYPED_KINDS];
export const isTyped = (kind?: any) => TYPED_KINDS.includes(kind);
const isTextValued = (kind?: any) => TEXT_KINDS.includes(kind) || RULEBOOK_KINDS.includes(kind);
export const isOpenNormRow = (r?: any) => !!r && r.ratePerDay === null && (r.value == null || r.value === '');
export const bookColumns = (kind?: any) => (isTyped(kind) ? DT.TABLES[kind].fields : [{ code: 'KEY', type: 'TEXT' }, { code: 'VALUE', type: isTextValued(kind) ? 'TEXT' : 'NUM' }, { code: 'UNIT', type: 'TEXT' }, { code: 'NOTE', type: 'TEXT' }]);
const KEYED = ['productivity', 'consumption']; // activity type + '_' + resource / material type
const KEY = /^[A-Z0-9]+_[A-Z0-9]+$/;
const num = (v?: any) => { const x = Number(v); return Number.isFinite(x) ? x : NaN; };

export const newBook = ({ code, name, kind = 'productivity', version = 1, organisation = '', rows = [], sourceKind, sourceNote }: any) => ({
  id: String(code || '').trim().toLowerCase() + '@' + version,
  code: String(code || '').trim(),
  name: name || code,
  kind,
  version,
  organisation,
  attached: [],
  rows,
  ...(sourceKind ? { sourceKind } : {}),
  ...(sourceNote ? { sourceNote } : {}),
});

/** the gate: -> [{ code, detail }], empty = valid */
export function validateBook(b?: any) {
  const p: any[] = [], add = (code?: any, detail = '') => p.push({ code, detail });
  if (!b || typeof b !== 'object') return [{ code: 'not_book', detail: '' }];
  if (!String(b.code || '').trim()) add('no_code');
  if (!KINDS.includes(b.kind)) add('kind', String(b.kind));
  if (!Array.isArray(b.rows)) { add('no_rows'); return p; }
  const seen = new Set<any>(), typed = isTyped(b.kind);
  b.rows.forEach((r?: any, i?: any) => {
    const key = String(r.key || '').trim().toUpperCase();
    if (typed) { if (!key) add('row_key', String(i + 1)); else if (seen.has(key)) add('row_dup', key); seen.add(key); return; }
    if (!key) add('row_key', String(i + 1));
    else if (KEYED.includes(b.kind) && !KEY.test(key)) add('row_key_form', key);
    else if (seen.has(key)) add('row_dup', key);
    seen.add(key);
    if (isTextValued(b.kind)) {
      if (!String(r.value == null ? '' : r.value).trim()) add('row_value', key || String(i + 1));
    } else if (b.kind === 'productivity') {
      const hasDaily = r.ratePerDay != null && num(r.ratePerDay) > 0;
      const hasHourly = r.value != null && r.value !== '' && num(r.value) > 0;
      if (!hasDaily && !hasHourly && !isOpenNormRow(r)) add('row_value', key || String(i + 1));
    } else if (!(num(r.value) > 0)) {
      add('row_value', key || String(i + 1));
    }
  });
  return p;
}

/** typed starter books: one per kind, synthetic norms plus the open project's own resources / calendars / phases where the kind is about them */
export function standardBooks(project?: any) {
  const mk = (code?: any, name?: any, kind?: any, rows?: any) => newBook({ code, name, kind, organisation: 'Standard', rows });
  const calendars = Object.keys(project.calendars || {}).map((key?: any) => ({ key, value: 8, unit: 'h/day' }));
  return [
    mk('STD-PROD', 'Standard productivity', 'productivity', [{ key: 'ZEM_EX', value: 32, unit: 'm3/h', note: 'excavator, bulk earthworks' }, { key: 'CON_LB', value: 1.5, unit: 'm3/h', note: 'concrete gang member' }, { key: 'FRM_CP', value: 4, unit: 'm2/h', note: 'formwork carpenter' }]),
    mk('STD-CONS', 'Standard consumption', 'consumption', [{ key: 'CON_CM', value: 0.35, unit: 't/m3', note: 'cement per m3 of concrete' }, { key: 'FRM_TB', value: 0.03, unit: 'm3/m2', note: 'timber per m2 of formwork' }]),
    mk('STD-COST', 'Standard unit cost', 'unitcost', (project.resources || []).map((r?: any) => ({ key: r.id, value: r.rate > 0 ? r.rate : 1, unit: 'per day' }))),
    mk('STD-CREW', 'Standard crews', 'crew', [{ key: 'CRW_A', value: 4, unit: 'people', note: 'concrete gang' }, { key: 'CRW_B', value: 6, unit: 'people', note: 'excavation team' }]),
    mk('STD-CAL', 'Standard calendars', 'calendar', calendars.length ? calendars : [{ key: 'wd5', value: 8, unit: 'h/day' }]),
    mk('STD-PHASE', 'Standard phase durations', 'phase', [{ key: 'GRND', value: 20, unit: 'wd', note: 'groundworks' }, { key: 'SUPR', value: 35, unit: 'wd', note: 'superstructure' }]),
    mk('STD-CREDIT', 'Standard rules of credit', 'credit', [{ key: 'PIPING', value: 'erect 60, weld 30, test 10', unit: '%', note: 'weighted progress steps summing to 100' }]),
    mk('STD-RISK', 'Standard risk template', 'risk', [{ key: 'RANGE_01', value: 'Engineering: -10% to +30%', unit: '%', note: 'triangular duration uncertainty band' }]),
    mk('STD-SCRIPT', 'Standard scripts', 'script', [{ key: 'MONTHLY CLOSE', value: 'PROJCALC; PROJSAVE', note: 'calculate and save' }]),
    mk('STD-FILTER', 'Standard filters', 'filter', [{ key: 'CRITICAL OPEN', value: 'Critical = Yes and Status <> Complete', note: 'open critical activities' }]),
    mk('STD-FORMULA', 'Standard formulas', 'formula', [{ key: 'COST PER DAY', value: 'CostPlan / DurPlanD', note: 'a user field formula' }]),
    mk('STD-REPORT', 'Standard report templates', 'report', [{ key: 'WEEKLY STATUS', value: 'Activities by phase, week grid, totals', note: 'tabular template' }]),
    ...TYPED_KINDS.map((k?: any) => bookFromProject(project, k, { code: 'STD-' + k.toUpperCase(), name: 'Project ' + DT.TABLES[k].label.toLowerCase(), organisation: 'Standard' })),
  ];
}

// ---------------------------------------------------------------- JSON and XLSX
export const booksToJson = (books?: any) => JSON.stringify({ format: 'schedmate-reference-books', v: 1, books }, null, 1);
export function parseBooks(text?: any) {
  let o: any; try { o = typeof text === 'string' ? JSON.parse(text) : text; } catch (e: any) { return { books: [], problems: [{ code: 'json', detail: String(e.message || e) }] }; }
  const list = Array.isArray(o) ? o : o && Array.isArray(o.books) ? o.books : null;
  if (!list) return { books: [], problems: [{ code: 'not_book', detail: '' }] };
  const books: any[] = [], problems: any[] = [];
  for (const b of list) {
    const parseRow = (r?: any) => {
      const row = r || {};
      const prov = { ...(row.sourceKind ? { sourceKind: String(row.sourceKind) } : {}), ...(row.sourceNote ? { sourceNote: String(row.sourceNote) } : {}) };
      if (isTyped(b.kind)) return { key: String(row.key || '').trim().toUpperCase(), cells: { ...(row.cells || {}) }, ...prov };
      if (isTextValued(b.kind)) {
        const extra: Record<string, any> = {};
        for (const k of ['creditKey', 'steps', 'riskType', 'bucket', 'wbs', 'minPct', 'maxPct', 'eventName', 'probabilityPct', 'impactMinWd', 'impactMlWd', 'impactMaxWd']) {
          if (row[k] !== undefined) extra[k] = row[k];
        }
        return { key: String(row.key || '').trim().toUpperCase(), value: String(row.value == null ? '' : row.value), unit: String(row.unit || ''), note: String(row.note || ''), ...prov, ...extra };
      }
      const daily: Record<string, any> = {};
      if ('ratePerDay' in row) daily.ratePerDay = row.ratePerDay === null || row.ratePerDay === '' ? null : num(row.ratePerDay);
      if (row.crews != null && row.crews !== '') daily.crews = num(row.crews);
      if (row.crewSize != null && row.crewSize !== '') daily.crewSize = num(row.crewSize);
      if (row.hoursPerDay != null && row.hoursPerDay !== '') daily.hoursPerDay = num(row.hoursPerDay);
      const val = row.value === null && 'ratePerDay' in row ? null : num(row.value);
      return { key: String(row.key || '').trim().toUpperCase(), value: val, unit: String(row.unit || ''), note: String(row.note || ''), ...daily, ...prov };
    };
    const c = { ...newBook({ code: b && b.code, name: b && b.name, kind: b && b.kind, version: (b && b.version) || 1, organisation: b && b.organisation, sourceKind: b && b.sourceKind, sourceNote: b && b.sourceNote, rows: !(b && b.rows) ? [] : Array.isArray(b.rows) ? b.rows.map(parseRow) : b.rows }), attached: (b && b.attached) || [] };
    const bad = validateBook(c);
    if (bad.length) problems.push(...bad.map((x?: any) => ({ ...x, detail: c.code + (x.detail ? ': ' + x.detail : '') }))); else books.push(c);
  }
  return { books, problems };
}
// ---------------------------------------------------------------- typed books: create from the project, edit rows, Data Transfer source
const keyOf = (kind?: any, cells?: any) => DT.TABLES[kind].key.map((k?: any) => String(cells[k] == null ? '' : cells[k]).trim()).join('|').toUpperCase();
/** a typed book made from the project table of that kind (Spider: create a reference book from the table) */
export function bookFromProject(project?: any, kind?: any, { code, name, organisation = '' }: any = {}) {
  const T = DT.TABLES[kind];
  return newBook({ code: code || kind.toUpperCase(), name: name || code || T.label, kind, organisation, rows: (() => { try { return T.read(project); } catch { return []; } })().map((cells?: any) => ({ key: keyOf(kind, cells), cells })) });
}
export const setCell = (b?: any, key?: any, col?: any, val?: any) => ({ ...b, rows: b.rows.map((r?: any) => { if (r.key !== key) return r; const cells = { ...r.cells, [col]: val }; return { key: keyOf(b.kind, cells), cells }; }) });
export const addRow = (b?: any, cells?: any) => ({ ...b, rows: [...b.rows, { key: keyOf(b.kind, cells), cells: { ...cells } }] });
export const removeRow = (b?: any, key?: any) => ({ ...b, rows: b.rows.filter((r?: any) => r.key !== key) });
/** a book as a Data Transfer source document: typed -> its columns (key = first key column), norm book -> KEY / VALUE / UNIT / NOTE */
export function bookToDoc(b?: any) {
  const cols = bookColumns(b.kind), typed = isTyped(b.kind);
  let d = DS.newDoc(b.code);
  for (const c of cols) d = DS.addField(d, c.code, c.code, c.type);
  d = { ...d, rows: b.rows.map((r?: any) => Object.fromEntries(cols.map((c?: any) => { const v = typed ? r.cells[c.code] : r[c.code.toLowerCase()]; return [c.code, v == null ? '' : v]; }))) };
  return DS.setKey(d, typed ? DT.TABLES[b.kind].key[0] : 'KEY');
}

const HEAD = ['Book', 'Kind', 'Version', 'Organisation', 'Key', 'Value', 'Unit', 'Note'];
// norm books share the sheet "Norms"; a typed book is its own sheet (name = code): row 1 '#kind' | kind | version | organisation | code, row 2 the columns, then one row per book row
export const booksToSheets = (books?: any) => [
  { name: 'Norms', rows: [HEAD, ...books.filter((b?: any) => !isTyped(b.kind)).flatMap((b?: any) => b.rows.map((r?: any) => [b.code, b.kind, b.version, b.organisation, r.key, r.value, r.unit || '', r.note || '']))] },
  ...books.filter((b?: any) => isTyped(b.kind)).map((b?: any) => ({ name: b.code.replace(/[[\]:*?/\\]/g, '_').slice(0, 31), rows: [['#kind', b.kind, b.version, b.organisation, b.code], bookColumns(b.kind).map((c?: any) => c.code), ...b.rows.map((r?: any) => bookColumns(b.kind).map((c?: any) => (r.cells[c.code] == null ? '' : r.cells[c.code])))] })),
];
function typedFromSheet(rows?: any) {
  const order = [...rows.keys()].sort((a?: any, b?: any) => a - b), c0 = Math.min(...(rows.get(order[0]) || new Map([[0, 0]])).keys()), cell = (r?: any, c?: any) => { const x = rows.get(r) && rows.get(r).get(c0 + c); return x == null || x.v == null ? '' : x.v; };
  if (String(cell(order[0], 0)).trim() !== '#kind') return null;
  const kind = String(cell(order[0], 1)).trim(), code = String(cell(order[0], 4)).trim(), head = rows.get(order[1]) || new Map<any, any>();
  const cols = [...head.entries()].map(([k, c]: any) => [k - c0, String(c.v).trim()]);
  return { code, kind, version: num(cell(order[0], 2)) || 1, organisation: String(cell(order[0], 3)), rows: order.slice(2).map((r?: any) => { const cells = Object.fromEntries(cols.map(([k, name]: any) => [name, cell(r, k)])); return { key: isTyped(kind) ? keyOf(kind, cells) : '', cells }; }) };
}
/** one sheet "Norms" (the export layout) back to books; rows of one Book code form one book */
export function readBooksXlsx(buf?: any) {
  let pkg: any; try { pkg = safeUnzip(toU8(buf)); } catch { return { books: [], problems: [{ code: 'not_xlsx', detail: '' }] }; }
  const sst = parseSharedStrings(pkg['xl/sharedStrings.xml'] && strFromU8(pkg['xl/sharedStrings.xml']));
  const sheet = listSheets(pkg).find((s?: any) => pkg[s.path]); if (!sheet) return { books: [], problems: [{ code: 'not_xlsx', detail: '' }] };
  const { rows } = parseSheet(strFromU8(pkg[sheet.path]), sst);
  const order = [...rows.keys()].sort((a?: any, b?: any) => a - b), head = rows.get(order[0]) || new Map<any, any>(), col: Record<string, any> = {};
  for (const [k, cell] of head) { const h = HEAD.find((x?: any) => x.toLowerCase() === String(cell.v).trim().toLowerCase()); if (h) col[h] = k; }
  if (!HEAD.every((h?: any) => col[h] != null)) return { books: [], problems: [{ code: 'xlsx_header', detail: HEAD.join(', ') }] };
  const by = new Map<any, any>();
  for (const r of order.slice(1)) {
    const g = (h?: any) => { const c = rows.get(r).get(col[h]); return c == null || c.v == null ? '' : c.v; };
    const code = String(g('Book')).trim(); if (!code) continue;
    if (!by.has(code)) by.set(code, { code, kind: String(g('Kind')).trim(), version: num(g('Version')) || 1, organisation: String(g('Organisation')), rows: [] });
    by.get(code).rows.push({ key: String(g('Key')), value: g('Value'), unit: String(g('Unit')), note: String(g('Note')) });
  }
  for (const s of listSheets(pkg).filter((x?: any) => x !== sheet && pkg[x.path])) { const t = typedFromSheet(parseSheet(strFromU8(pkg[s.path]), sst).rows); if (t) by.set(t.code, t); }
  return parseBooks({ books: [...by.values()] });
}

// ---------------------------------------------------------------- application (productivity)
/**
 * -> { project, rows: [{ key, act, res, typeKey, unit, before, after, changed }], unmatched: [{ key, act, res, typeKey, reason }], durations: [{ act, before, after, hours, skipped }], problems }
 * reasons: 'crew' (a crew / skill row has no single productivity), 'no_key', 'no_norm', 'unit' (the norm's volume unit differs from the activity's).
 * Nothing is applied when the book fails the gate or is not a productivity book.
 */
/** finish (working days) and cost of the project before and after, from the engine CPM and cost roll-up; null when either does not solve */
function impactOf(before?: any, after?: any) {
  const one = (q?: any) => { const c = solveCPM(q); return c && c.ok ? { wd: c.makespanWd, cost: computeCosts(q, c).total } : null; };
  const a = one(before), b = one(after);
  return a && b ? { finish: { before: a.wd, after: b.wd }, cost: { before: a.cost, after: b.cost } } : null;
}
/** Add norm (from an unmatched row): the book plus one row; refused for a duplicate key, a key that is not AA_BB or a value that is not positive. -> { book } | { error: 'dup' | 'key' | 'value' } */
export function addNormRow(book?: any, key?: any, { value, unit = '', note = '' }: any = {}) {
  const k = String(key || '').trim().toUpperCase(), v = num(value);
  if (!KEY.test(k)) return { error: 'key' };
  if (!(v > 0)) return { error: 'value' };
  if (book.rows.some((r?: any) => String(r.key).trim().toUpperCase() === k)) return { error: 'dup' };
  return { book: { ...book, rows: [...book.rows, { key: k, value: v, unit, note }] } };
}
/** Duration of an activity from its volume: hours = volume / sum(prod x number x load / 100), on the day grid min 1 day. -> { project, dur, hours } | { skipped: 'no_volume' | 'no_prod' | error } */
export function durationFromVolume(p?: any, act?: any) {
  const list = RM.readAssignments(p).byAct.get(act) || [], vol = RM.volumeOf(p, act);
  if (!vol || !(vol.vol > 0)) return { skipped: 'no_volume' };
  if (!list.length || list.some((x?: any) => x.kind !== 'res' || !(x.prod > 0))) return { skipped: 'no_prod' };
  const hours = vol.vol / list.reduce((s?: any, x?: any) => s + x.prod * x.number * x.load / 100, 0), r = RM.setActivityHours(p, act, hours);
  return r.error ? { skipped: r.error } : { project: r.project, dur: r.dur, hours };
}
export function applyNorms(project?: any, book?: any, { recalc = true }: any = {}) {
  const none = (problems?: any) => ({ project, rows: [], unmatched: [], durations: [], problems, impact: null });
  const bad = validateBook(book); if (bad.length) return none(bad);
  if (book.kind !== 'productivity') return none([{ code: 'not_applicable', detail: book.kind }]);
  const norm = new Map(book.rows.map((r?: any) => [String(r.key).trim().toUpperCase(), r]));
  const rows: any[] = [], unmatched: any[] = [], touched = new Set<any>();
  let p = project;
  for (const r of RM.readAssignments(project).rows) {
    const base = { key: r.key, act: r.act, res: r.code, unit: r.unit || '' };
    if (r.kind !== 'res') { unmatched.push({ ...base, typeKey: r.typeKey, reason: 'crew' }); continue; }
    const typeKey = (r.typeKey || RM.suggestTypeKey(project, r.act, r.code)).toUpperCase();
    if (!typeKey) { unmatched.push({ ...base, typeKey, reason: 'no_key' }); continue; }
    const n = norm.get(typeKey);
    if (!n) { unmatched.push({ ...base, typeKey, reason: 'no_norm' }); continue; }
    const vu = String((n as any).unit || '').split('/')[0].trim().toLowerCase();
    if (vu && r.unit && vu !== String(r.unit).trim().toLowerCase()) { unmatched.push({ ...base, typeKey, reason: 'unit' }); continue; }
    const after = num((n as any).value), changed = r.prod !== after || r.typeKey !== typeKey;
    rows.push({ ...base, typeKey, unit: (n as any).unit || '', before: r.prod, after, changed });
    if (!changed) continue;
    const s = RM.setAssignment(p, r.key, { prod: after, typeKey });
    if (s.error) { unmatched.push({ ...base, typeKey, reason: 'refused:' + s.error }); rows.pop(); continue; }
    p = s.project; touched.add(r.act);
  }
  const durations: any[] = [];
  if (recalc) {
    for (const act of touched) {
      const a0 = project.activities.find((x?: any) => x.id === act), d = durationFromVolume(p, act);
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
export function applyUnitCosts(project?: any, book?: any) {
  const none = (problems?: any) => ({ project, rows: [], unmatched: [], problems });
  const bad = validateBook(book); if (bad.length) return none(bad);
  if (book.kind !== 'unitcost') return none([{ code: 'not_applicable', detail: book.kind }]);
  const byId = new Map((project.resources || []).map((r?: any) => [String(r.id).toUpperCase(), r])), rate = new Map<any, any>(), rows: any[] = [], unmatched: any[] = [];
  for (const n of book.rows) {
    const key = String(n.key).trim().toUpperCase(), r = byId.get(key);
    if (!r) { unmatched.push({ key, reason: 'no_resource' }); continue; }
    const before = +(r as any).rate || 0, after = num(n.value);
    rows.push({ key, res: (r as any).id, before, after, changed: before !== after }); rate.set((r as any).id, after);
  }
  return { project: rate.size ? { ...project, resources: project.resources.map((r?: any) => (rate.has(r.id) ? { ...r, rate: rate.get(r.id) } : r)) } : project, rows, unmatched, problems: [] };
}

// ---------------------------------------------------------------- application (script / filter / formula)
const FOPS = [['starts with', 'starts with'], ['is not empty', 'is not empty'], ['is empty', 'is empty'], ['contains', 'contains'], ['>=', '≥'], ['<=', '≤'], ['<>', '≠'], ['!=', '≠'], ['=', '='], ['>', '>'], ['<', '<']];
/** "dur > 5 and name contains Mobil" -> conds [{ join, field, op, value }]; null when a part has no known operator */
function parseConds(text?: any) {
  const parts = String(text).split(/\s+(and|or)\s+/i), conds: any[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const t = parts[i].trim(), lc = t.toLowerCase();
    const hit = FOPS.map(([tok, op]: any) => ({ tok, op, word: /^[a-z ]+$/.test(tok), at: /^[a-z ]+$/.test(tok) ? lc.search(new RegExp('\\s' + tok + '(\\s|$)')) : lc.indexOf(tok) })).filter((h?: any) => h.at > 0).sort((a?: any, b?: any) => a.at - b.at)[0];
    if (!hit) return null;
    const field = t.slice(0, hit.at).trim(), value = t.slice(hit.at + hit.tok.length + (hit.word ? 1 : 0)).trim();
    if (!field || (!hit.op.startsWith('is ') && !value)) return null;
    conds.push({ join: i ? parts[i - 1].toUpperCase() : '', field, op: hit.op, value: hit.op.startsWith('is ') ? '' : value });
  }
  return conds;
}
/**
 * Script, filter and formula books were stored and never applied (REF-001). Now every row goes to its library: a script to the project scripts (ext.F71.scripts, by name),
 * a filter to the saved filters (ext.F24; the text is conditions joined by and / or: field op value), a formula to a user field (ext.F49, code = name with _ for spaces).
 * -> { project, rows: [{ key, action: 'add' | 'update' | 'error', error? }], problems }; report templates have no target (not_applicable).
 */
export function applyTextBook(project?: any, book?: any) {
  const none = (problems?: any) => ({ project, rows: [], problems });
  const bad = validateBook(book); if (bad.length) return none(bad);
  if (!['script', 'filter', 'formula'].includes(book.kind)) return none([{ code: 'not_applicable', detail: book.kind }]);
  let p = project; const rows: any[] = [];
  for (const r of book.rows) {
    const name = String(r.key).trim(), text = String(r.value).trim(), out = { key: name, action: 'add' }; rows.push(out);
    if (book.kind === 'script') {
      const ext = RM.extOf(p, 'F71') || {}, list = ext.scripts || [], old = list.find((s?: any) => s.name.toUpperCase() === name.toUpperCase());
      out.action = old ? 'update' : 'add';
      p = RM.withExt(p, 'F71', { ...ext, scripts: old ? list.map((s?: any) => (s === old ? { ...s, text } : s)) : [...list, newScript(name, text, 'me', 'project')] });
    } else if (book.kind === 'filter') {
      const conds = parseConds(text); if (!conds) { out.action = 'error'; (out as any).error = 'unreadable filter: ' + text; continue; }
      out.action = FB.savedOf(p).some((s?: any) => s.name === name) ? 'update' : 'add';
      p = RM.withExt(p, 'F24', FB.saveFilter(p, name, { conds }));
    } else {
      const ex = UF.extOf(p).fields.find((f?: any) => f.name.toUpperCase() === name.toUpperCase());
      const def = { ...(ex || { type: 'number', options: [] }), code: ex ? ex.code : name.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^(\d)/, '_$1'), name: ex ? ex.name : name, byFormula: true, formula: text };
      const errs = UF.checkField(def, UF.extOf(p).fields.filter((f?: any) => f.code !== def.code)); if (errs.length) { out.action = 'error'; (out as any).error = errs[0].msg; continue; }
      out.action = ex ? 'update' : 'add'; p = UF.saveField(p, def, ex && ex.code);
    }
  }
  return { project: p, rows, problems: [] };
}
