// Table documents (F70, SP-AB-15): a typed-column sheet (TEXT / NUM / TIME), fields, a filter, a formula run, compare and merge with another document, and
// apply to the activity table with accept / reject per row. The formula is parsed here (numbers, field names, + - * / ( ), ROUND FLOOR CEIL ABS MIN MAX):
// no eval. Pure: every function returns a new document; the caller stores it (ext.F70.docs).
import { tableToCsv, tableToJson, tableToHtml, tableToXlsx } from './tableExport.js';

export const TYPES = ['TEXT', 'NUM', 'TIME'];
const iso = /^\d{4}-\d{2}-\d{2}$/;
export const typeOfColumn = (vals) => { const v = vals.filter(x => x !== '' && x != null); return v.length && v.every(x => iso.test(String(x))) ? 'TIME' : v.length && v.every(x => x !== '' && !isNaN(+x)) ? 'NUM' : 'TEXT'; };
export const newDoc = (code, ver = '1', name = '') => ({ code: String(code), ver: String(ver), name: name || String(code), notes: '', key: '', fields: [], rows: [], hidden: [], filter: null });
const up = (s) => String(s).trim().toUpperCase();

export function addField(doc, code, name, type = 'TEXT') {
  const c = up(code); if (!c) throw new Error('field code is empty');
  if (!TYPES.includes(up(type))) throw new Error('type must be TEXT, NUM or TIME');
  if (doc.fields.some(f => f.code === c)) throw new Error('field ' + c + ' exists');
  return { ...doc, fields: [...doc.fields, { code: c, name: name || c, type: up(type) }], rows: doc.rows.map(r => ({ ...r, [c]: '' })) };
}
export function delField(doc, code) {
  const c = up(code); if (!doc.fields.some(f => f.code === c)) throw new Error('no field ' + c);
  return { ...doc, fields: doc.fields.filter(f => f.code !== c), rows: doc.rows.map(r => { const { [c]: _, ...rest } = r; return rest; }), hidden: doc.hidden.filter(h => h !== c), key: doc.key === c ? '' : doc.key, ...(doc.connect ? { connect: doc.connect.filter(x => x !== c) } : {}) };
}
export const setKey = (doc, code) => { const c = up(code); if (!doc.fields.some(f => f.code === c)) throw new Error('no field ' + c); return { ...doc, key: c }; };
/** DOCFIELDSETPROP: NAME (the label) and TYPE (TEXT | NUM | TIME; the values stay as they are) */
export function setFieldProp(doc, code, pcode, val) {
  const c = up(code), p = up(pcode); if (!doc.fields.some(f => f.code === c)) throw new Error('no field ' + c);
  if (p !== 'NAME' && p !== 'TYPE') throw new Error('field property must be NAME or TYPE, not "' + pcode + '"');
  if (p === 'NAME' && (val == null || !String(val).trim())) throw new Error('NAME needs a value');
  if (p === 'TYPE' && !TYPES.includes(up(val))) throw new Error('type must be TEXT, NUM or TIME');
  return { ...doc, fields: doc.fields.map(f => (f.code === c ? (p === 'NAME' ? { ...f, name: String(val) } : { ...f, type: up(val) }) : f)) };
}
/** DOCSETCONNECTINGFIELDS: the fields that pair the rows of two documents (compare, merge); [] clears. ASSUMED: one field is the key field too */
export function setConnecting(doc, codes) {
  const cs = codes.map(up); for (const c of cs) if (!doc.fields.some(f => f.code === c)) throw new Error('no field ' + c);
  return { ...doc, connect: cs, ...(cs.length === 1 ? { key: cs[0] } : {}) };
}
// the fields that pair rows: the connecting fields of a, else of b, else the key field; a row's key is their values joined
const pairBy = (a, b) => {
  const c = a.connect && a.connect.length ? a.connect : b.connect && b.connect.length ? b.connect : null, f = (c || [a.key || b.key]).filter(Boolean); if (!f.length) throw new Error('set a key field first');
  for (const x of c || []) if (![a, b].every(d => d.fields.some(g => g.code === x))) throw new Error('connecting field ' + x + ' is not in both documents');
  return f;
};
const rowKey = (f, r) => f.map(c => String(r[c] ?? '')).join(' | ');
export function fromTable(table, { code = 'DOC', key = null } = {}) {
  const fields = table.cols.map((label, i) => ({ code: up(String(label).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'COL' + (i + 1)), name: String(label), type: typeOfColumn(table.rows.map(r => r[i])) }));
  const seen = new Set(); fields.forEach(f => { let c = f.code, n = 2; while (seen.has(c)) c = f.code + '_' + n++; f.code = c; seen.add(c); });
  const rows = table.rows.map(r => Object.fromEntries(fields.map((f, i) => [f.code, f.type === 'NUM' ? (r[i] === '' || r[i] == null ? '' : +r[i]) : (r[i] == null ? '' : String(r[i]))])));
  return { ...newDoc(code, '1', table.title || code), fields, rows, key: key ? up(key) : fields[0] ? fields[0].code : '' };
}
/** the activity table as a document: ID, NAME, WBS, DUR, START (TIME, ISO) */
export function fromProject(project, { code = 'ACT', start = null } = {}) {
  const d = newDoc(code, '1', 'Activities'); d.fields = [{ code: 'ID', name: 'ID', type: 'TEXT' }, { code: 'NAME', name: 'Name', type: 'TEXT' }, { code: 'WBS', name: 'WBS', type: 'TEXT' }, { code: 'DUR', name: 'Duration', type: 'NUM' }, { code: 'START', name: 'Start', type: 'TIME' }]; d.key = 'ID';
  d.rows = project.activities.map(a => ({ ID: a.id, NAME: a.name, WBS: a.wbs || '', DUR: a.dur, START: start && start[a.id] != null ? start[a.id] : '' }));
  return d;
}

// ---------------------------------------------------------------- filter
const OPS = { '=': (a, b) => String(a) === String(b), '!=': (a, b) => String(a) !== String(b), contains: (a, b) => String(a).toLowerCase().includes(String(b).toLowerCase()), '>': (a, b) => +a > +b, '<': (a, b) => +a < +b, '>=': (a, b) => +a >= +b, '<=': (a, b) => +a <= +b };
export function applyFilter(doc, code, op, value) {
  const c = up(code); if (!doc.fields.some(f => f.code === c)) throw new Error('no field ' + c);
  if (!OPS[op]) throw new Error('condition must be one of ' + Object.keys(OPS).join(' '));
  return { ...doc, filter: { field: c, op, value: String(value), invert: false } };
}
export const clearFilter = (doc) => ({ ...doc, filter: null });
export const invertFilter = (doc) => (doc.filter ? { ...doc, filter: { ...doc.filter, invert: !doc.filter.invert } } : doc);
/** indexes of the rows the filter lets through */
export function visibleRows(doc) {
  const f = doc.filter; if (!f) return doc.rows.map((_, i) => i);
  return doc.rows.map((r, i) => (OPS[f.op](r[f.field] ?? '', f.value) !== f.invert ? i : -1)).filter(i => i >= 0);
}
export const hideColumns = (doc, codes) => ({ ...doc, hidden: [...new Set([...doc.hidden, ...codes.map(up).filter(c => doc.fields.some(f => f.code === c))])] });
export const showColumns = (doc, codes) => ({ ...doc, hidden: doc.hidden.filter(h => !codes.map(up).includes(h)) });
export const clearColumns = (doc) => ({ ...doc, hidden: [] });
export function deleteRows(doc, which) { const vis = new Set(which === 'filtered' ? visibleRows(doc) : doc.rows.map((_, i) => i)); return { ...doc, rows: doc.rows.filter((_, i) => !vis.has(i)) }; }

// ---------------------------------------------------------------- formula
const FUNCS = { ROUND: (x, n = 0) => { const k = 10 ** n; return Math.round(x * k) / k; }, FLOOR: Math.floor, CEIL: Math.ceil, ABS: Math.abs, MIN: Math.min, MAX: Math.max };
function tokenize(s) {
  const t = []; const re = /\s*(?:(\d+\.?\d*|\.\d+)|([A-Za-z_][A-Za-z0-9_]*)|([-+*/(),=]))/y; let m;
  re.lastIndex = 0;
  while (re.lastIndex < s.length) { m = re.exec(s); if (!m) { if (/^\s*$/.test(s.slice(re.lastIndex))) break; throw new Error('unexpected character at ' + (re.lastIndex + 1) + ': "' + s[re.lastIndex] + '"'); } t.push(m[1] != null ? { n: +m[1] } : m[2] != null ? { id: m[2].toUpperCase() } : { op: m[3] }); }
  return t;
}
/** "NEWDUR = ROUND(DUR * 1.10)" -> { target, eval(row) } */
export function compileFormula(text) {
  const t = tokenize(String(text)); let i = 0;
  const peek = () => t[i], take = () => t[i++];
  const expect = (op) => { const x = take(); if (!x || x.op !== op) throw new Error('expected ' + op); };
  const primary = () => {
    const x = take(); if (!x) throw new Error('the formula ends too early');
    if (x.n != null) return () => x.n;
    if (x.op === '(') { const e = sum(); expect(')'); return e; }
    if (x.op === '-') { const e = primary(); return (r) => -e(r); }
    if (x.id) {
      if (peek() && peek().op === '(') { take(); const args = []; if (!(peek() && peek().op === ')')) { do { args.push(sum()); } while (peek() && peek().op === ',' && take()); } expect(')'); const f = FUNCS[x.id]; if (!f) throw new Error('unknown function ' + x.id); return (r) => f(...args.map(a => a(r))); }
      return (r) => { const v = r[x.id]; if (v === undefined) throw new Error('unknown field ' + x.id); if (v === '' || v === null || isNaN(+v)) throw new Error('field ' + x.id + ' is not a number'); return +v; };
    }
    throw new Error('unexpected ' + x.op);
  };
  const product = () => { let a = primary(); while (peek() && (peek().op === '*' || peek().op === '/')) { const op = take().op, b = primary(), l = a; a = op === '*' ? (r) => l(r) * b(r) : (r) => { const d = b(r); if (d === 0) throw new Error('division by zero'); return l(r) / d; }; } return a; };
  const sum = () => { let a = product(); while (peek() && (peek().op === '+' || peek().op === '-')) { const op = take().op, b = product(), l = a; a = op === '+' ? (r) => l(r) + b(r) : (r) => l(r) - b(r); } return a; };
  if (!t[0] || !t[0].id || !t[1] || t[1].op !== '=') throw new Error('the formula is FIELD = expression');
  const target = t[0].id; i = 2; const e = sum(); if (i < t.length) throw new Error('unexpected text after the expression');
  return { target, eval: e };
}
/** run on the visible rows; the target field is added (NUM) when missing. -> { doc, errors: [{ row, key, message }], changed } */
export function runFormula(doc, text) {
  const f = compileFormula(text); let d = doc;
  if (!d.fields.some(x => x.code === f.target)) d = addField(d, f.target, f.target, 'NUM');
  const vis = new Set(visibleRows(d)), errors = []; let changed = 0;
  const rows = d.rows.map((r, i) => { if (!vis.has(i)) return r; try { const v = f.eval(r); const nv = Math.round(v * 1e9) / 1e9; if (r[f.target] !== nv) changed++; return { ...r, [f.target]: nv }; } catch (e) { errors.push({ row: i + 1, key: d.key ? r[d.key] : '', message: e.message }); return r; } });
  return { doc: { ...d, rows }, errors, changed };
}

// ---------------------------------------------------------------- compare and merge
/** two documents by key (or connecting fields): { changed: [{ key, field, a, b }], added (in b only), removed (in a only), rows }; opts.fields (a Set) limits the compared fields */
export function compareDocs(a, b, opts = {}) {
  const kf = pairBy(a, b);
  const A = new Map(a.rows.map(r => [rowKey(kf, r), r])), B = new Map(b.rows.map(r => [rowKey(kf, r), r])), changed = [];
  const fields = a.fields.filter(f => !kf.includes(f.code) && b.fields.some(x => x.code === f.code) && (!opts.fields || opts.fields.has(f.code)));
  for (const [key, ra] of A) { const rb = B.get(key); if (!rb) continue; for (const f of fields) if (String(ra[f.code] ?? '') !== String(rb[f.code] ?? '')) changed.push({ key, field: f.code, a: ra[f.code], b: rb[f.code] }); }
  return { changed, added: [...B.keys()].filter(x => !A.has(x)), removed: [...A.keys()].filter(x => !B.has(x)), rows: new Set(changed.map(c => c.key)).size };
}
/** DOCMERGEDOC: b into a by key. opts = { newRow, newCol, existRowExistCol (overwrite), existRowNewCol (fill a column the merge added), fields (a Set: the fields of b that move) }, all on by default */
export function mergeDocs(a, b, opts = {}) {
  const o = { newRow: true, newCol: true, existRowExistCol: true, existRowNewCol: true, fields: null, ...opts }, kf = pairBy(a, b), moves = (c) => kf.includes(c) || !o.fields || o.fields.has(c);
  let d = a; const added = { rows: 0, cols: 0, cells: 0 }, fresh = new Set();
  if (o.newCol) for (const f of b.fields) if (!d.fields.some(x => x.code === f.code) && moves(f.code)) { d = addField(d, f.code, f.name, f.type); fresh.add(f.code); added.cols++; }
  const idx = new Map(d.rows.map((r, i) => [rowKey(kf, r), i])), rows = d.rows.map(r => ({ ...r }));
  for (const rb of b.rows) {
    const key = rowKey(kf, rb), at = idx.get(key);
    if (at == null) { if (o.newRow) { rows.push({ ...Object.fromEntries(d.fields.map(f => [f.code, ''])), ...Object.fromEntries(Object.entries(rb).filter(([c]) => d.fields.some(f => f.code === c) && moves(c))) }); added.rows++; } continue; }
    for (const f of d.fields) { if (kf.includes(f.code) || rb[f.code] === undefined || !moves(f.code)) continue; if (fresh.has(f.code) ? o.existRowNewCol : o.existRowExistCol) if (String(rows[at][f.code]) !== String(rb[f.code])) { rows[at][f.code] = rb[f.code]; added.cells++; } }
  }
  return { doc: { ...d, rows }, added };
}
/** DOCADDCOLUMNDOC: columns of b added to a under new codes, filled by the pairing key. cols = [{ code, name, newCode }] */
/** Save As (Spider help, Saving a document): a copy under a new code and version; an existing code is replaced only when `overwrite` is true. -> { docs, doc } | { error: 'code' | 'exists' } */
export function saveAs(docs, doc, code, ver, overwrite = false) {
  const c = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  if (!c) return { error: 'code' };
  if (docs.some(d => d.code === c) && !overwrite) return { error: 'exists' };
  const copy = { ...JSON.parse(JSON.stringify(doc)), code: c, ver: String(ver || '1').trim() || '1' };
  return { doc: copy, docs: docs.some(d => d.code === c) ? docs.map(d => (d.code === c ? copy : d)) : [...docs, copy] };
}

export function addColumnsFrom(a, b, cols) {
  const kf = pairBy(a, b), src = new Map(b.rows.map(r => [rowKey(kf, r), r])); let d = a;
  for (const c of cols) {
    const f = b.fields.find(x => x.code === up(c.code)); if (!f) throw new Error('the other document has no field ' + up(c.code));
    d = addField(d, c.newCode, c.name || f.name, f.type);
  }
  const rows = d.rows.map(r => { const rb = src.get(rowKey(kf, r)); return rb ? { ...r, ...Object.fromEntries(cols.map(c => [up(c.newCode), rb[up(c.code)] ?? ''])) } : r; });
  return { ...d, rows };
}

/** REFSELECT (507): rows of a reference book (as a document) picked by index go into the columns of a that have the same code; a row whose key value a already holds is skipped. -> { doc, added, skipped } */
export function addRowsFromBook(a, book, idx) {
  const have = new Set(a.key ? a.rows.map(r => String(r[a.key])) : []), rows = [...a.rows]; let added = 0, skipped = 0;
  for (const i of idx) {
    const rb = book.rows[i]; if (!rb) continue;
    if (a.key && book.fields.some(f => f.code === a.key) && have.has(String(rb[a.key]))) { skipped++; continue; }
    rows.push(Object.fromEntries(a.fields.map(f => [f.code, rb[f.code] ?? '']))); added++;
  }
  return { doc: { ...a, rows }, added, skipped };
}

// ---------------------------------------------------------------- apply to the activity table
const TARGETS = { ID: null, NAME: 'name', WBS: 'wbs', DUR: 'dur', NEWDUR: 'dur', DURATION: 'dur' };
/** preview: one proposal per visible row and mapped field: [{ id, field ('name' | 'wbs' | 'dur'), code, before, after, decision: 'accept' | 'skip' }] */
export function applyPreview(project, doc, { map = null, only = null, fields = null } = {}) {
  const k = doc.key; if (!k) throw new Error('set a key field first');
  const byId = new Map(project.activities.map(a => [a.id, a])), out = [], skipped = [];
  const m = map || Object.fromEntries(doc.fields.filter(f => f.code !== k && TARGETS[f.code] && (!fields || fields.has(f.code))).map(f => [f.code, TARGETS[f.code]]));
  for (const i of visibleRows(doc)) {
    const r = doc.rows[i], a = byId.get(String(r[k])); if (!a) { skipped.push(String(r[k])); continue; }
    for (const [code, field] of Object.entries(m)) {
      let after = r[code]; if (after === '' || after === undefined) continue;
      if (field === 'dur') { after = Math.round(+after); if (!(after >= 0)) { out.push({ id: a.id, field, code, before: a.dur, after: r[code], decision: 'skip', problem: 'not a duration' }); continue; } }
      const before = a[field];
      if (String(before) === String(after)) continue;
      out.push({ id: a.id, field, code, before, after, decision: only && !only.has(a.id + ':' + field) ? 'skip' : 'accept' });
    }
  }
  return { rows: out, skipped, outsideFilter: doc.rows.length - visibleRows(doc).length };
}
/** apply the accepted proposals: -> { project, applied } */
export function applyAccepted(project, rows) {
  const by = new Map(); for (const r of rows) if (r.decision === 'accept') (by.get(r.id) || by.set(r.id, {}).get(r.id))[r.field] = r.after;
  return { project: { ...project, activities: project.activities.map(a => (by.has(a.id) ? { ...a, ...by.get(a.id) } : a)) }, applied: [...by.entries()].reduce((n, [, v]) => n + Object.keys(v).length, 0) };
}

// ---------------------------------------------------------------- exports (visible rows, visible columns)
export function docTable(doc) {
  const cols = doc.fields.filter(f => !doc.hidden.includes(f.code)), vis = visibleRows(doc);
  return { title: doc.name || doc.code, cols: cols.map(f => f.name), rows: vis.map(i => cols.map(f => doc.rows[i][f.code] ?? '')) };
}
export const exportDoc = (doc, fmt, stamp = '') => { const t = docTable(doc); return fmt === 'csv' || fmt === 'text' ? tableToCsv(t, { stamp }) : fmt === 'json' ? tableToJson(t, { stamp }) : fmt === 'html' ? tableToHtml(t, { stamp }) : tableToXlsx(t, { stamp }); };

/** A mailto link for a document: subject and body only. A web page cannot attach a file, so the body says to attach the downloaded one by hand. */
export const mailto = (doc, note = '', to = '') => {
  const body = [String(note).trim(), doc.code + ' v' + doc.ver + ': ' + doc.rows.length + ' rows', 'Attach the downloaded file to this message.'].filter(Boolean).join('\r\n');
  return 'mailto:' + encodeURIComponent(to).replace(/%40/g, '@') + '?subject=' + encodeURIComponent('Document ' + doc.code + ' v' + doc.ver) + '&body=' + encodeURIComponent(body);
};
