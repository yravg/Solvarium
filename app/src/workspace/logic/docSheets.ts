// Table documents (F70, SP-AB-15): a typed-column sheet (TEXT / NUM / TIME), fields, a filter, a formula run, compare and merge with another document, and
// apply to the activity table with accept / reject per row. The formula is parsed here (numbers, field names, + - * / ( ), ROUND FLOOR CEIL ABS MIN MAX):
// no eval. Pure: every function returns a new document; the caller stores it (ext.F70.docs).
import { tableToCsv, tableToJson, tableToHtml, tableToXlsx } from './tableExport.ts';

export const TYPES = ['TEXT', 'NUM', 'TIME'];
const iso = /^\d{4}-\d{2}-\d{2}$/;
export const typeOfColumn = (vals?: any) => { const v = vals.filter((x?: any) => x !== '' && x != null); return v.length && v.every((x?: any) => iso.test(String(x))) ? 'TIME' : v.length && v.every((x?: any) => x !== '' && !isNaN(+x)) ? 'NUM' : 'TEXT'; };
export const newDoc = (code?: any, ver = '1', name = '') => ({ code: String(code), ver: String(ver), name: name || String(code), notes: '', key: '', fields: [], rows: [], hidden: [], filter: null });
const up = (s?: any) => String(s).trim().toUpperCase();

export function addField(doc?: any, code?: any, name?: any, type = 'TEXT') {
  const c = up(code); if (!c) throw new Error('field code is empty');
  if (!TYPES.includes(up(type))) throw new Error('type must be TEXT, NUM or TIME');
  if (doc.fields.some((f?: any) => f.code === c)) throw new Error('field ' + c + ' exists');
  return { ...doc, fields: [...doc.fields, { code: c, name: name || c, type: up(type) }], rows: doc.rows.map((r?: any) => ({ ...r, [c]: '' })) };
}
export function delField(doc?: any, code?: any) {
  const c = up(code); if (!doc.fields.some((f?: any) => f.code === c)) throw new Error('no field ' + c);
  return { ...doc, fields: doc.fields.filter((f?: any) => f.code !== c), rows: doc.rows.map((r?: any) => { const { [c]: _, ...rest } = r; return rest; }), hidden: doc.hidden.filter((h?: any) => h !== c), key: doc.key === c ? '' : doc.key, ...(doc.connect ? { connect: doc.connect.filter((x?: any) => x !== c) } : {}) };
}
export const setKey = (doc?: any, code?: any) => { const c = up(code); if (!doc.fields.some((f?: any) => f.code === c)) throw new Error('no field ' + c); return { ...doc, key: c }; };
/** DOCFIELDSETPROP: NAME (the label) and TYPE (TEXT | NUM | TIME; the values stay as they are) */
export function setFieldProp(doc?: any, code?: any, pcode?: any, val?: any) {
  const c = up(code), p = up(pcode); if (!doc.fields.some((f?: any) => f.code === c)) throw new Error('no field ' + c);
  if (p !== 'NAME' && p !== 'TYPE') throw new Error('field property must be NAME or TYPE, not "' + pcode + '"');
  if (p === 'NAME' && (val == null || !String(val).trim())) throw new Error('NAME needs a value');
  if (p === 'TYPE' && !TYPES.includes(up(val))) throw new Error('type must be TEXT, NUM or TIME');
  return { ...doc, fields: doc.fields.map((f?: any) => (f.code === c ? (p === 'NAME' ? { ...f, name: String(val) } : { ...f, type: up(val) }) : f)) };
}
/** DOCSETCONNECTINGFIELDS: the fields that pair the rows of two documents (compare, merge); [] clears. ASSUMED: one field is the key field too */
export function setConnecting(doc?: any, codes?: any) {
  const cs = codes.map(up); for (const c of cs) if (!doc.fields.some((f?: any) => f.code === c)) throw new Error('no field ' + c);
  return { ...doc, connect: cs, ...(cs.length === 1 ? { key: cs[0] } : {}) };
}
// the fields that pair rows: the connecting fields of a, else of b, else the key field; a row's key is their values joined
const pairBy = (a?: any, b?: any) => {
  const c = a.connect && a.connect.length ? a.connect : b.connect && b.connect.length ? b.connect : null, f = (c || [a.key || b.key]).filter(Boolean); if (!f.length) throw new Error('set a key field first');
  for (const x of c || []) if (![a, b].every((d?: any) => d.fields.some((g?: any) => g.code === x))) throw new Error('connecting field ' + x + ' is not in both documents');
  return f;
};
const rowKey = (f?: any, r?: any) => f.map((c?: any) => String(r[c] ?? '')).join(' | ');
export function fromTable(table?: any, { code = 'DOC', key = null }: any = {}) {
  const fields = table.cols.map((label?: any, i?: any) => ({ code: up(String(label).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'COL' + (i + 1)), name: String(label), type: typeOfColumn(table.rows.map((r?: any) => r[i])) }));
  const seen = new Set<any>(); fields.forEach((f?: any) => { let c = f.code, n = 2; while (seen.has(c)) c = f.code + '_' + n++; f.code = c; seen.add(c); });
  const rows = table.rows.map((r?: any) => Object.fromEntries(fields.map((f?: any, i?: any) => [f.code, f.type === 'NUM' ? (r[i] === '' || r[i] == null ? '' : +r[i]) : (r[i] == null ? '' : String(r[i]))])));
  return { ...newDoc(code, '1', table.title || code), fields, rows, key: key ? up(key) : fields[0] ? fields[0].code : '' };
}
/** the activity table as a document: ID, NAME, WBS, DUR, START (TIME, ISO) */
export function fromProject(project?: any, { code = 'ACT', start = null }: any = {}) {
  const d: any = newDoc(code, '1', 'Activities'); d.fields = [{ code: 'ID', name: 'ID', type: 'TEXT' }, { code: 'NAME', name: 'Name', type: 'TEXT' }, { code: 'WBS', name: 'WBS', type: 'TEXT' }, { code: 'DUR', name: 'Duration', type: 'NUM' }, { code: 'START', name: 'Start', type: 'TIME' }]; d.key = 'ID';
  d.rows = project.activities.map((a?: any) => ({ ID: a.id, NAME: a.name, WBS: a.wbs || '', DUR: a.dur, START: start && start[a.id] != null ? start[a.id] : '' }));
  return d;
}

// ---------------------------------------------------------------- filter
const OPS = { '=': (a?: any, b?: any) => String(a) === String(b), '!=': (a?: any, b?: any) => String(a) !== String(b), contains: (a?: any, b?: any) => String(a).toLowerCase().includes(String(b).toLowerCase()), '>': (a?: any, b?: any) => +a > +b, '<': (a?: any, b?: any) => +a < +b, '>=': (a?: any, b?: any) => +a >= +b, '<=': (a?: any, b?: any) => +a <= +b };
export function applyFilter(doc?: any, code?: any, op?: any, value?: any) {
  const c = up(code); if (!doc.fields.some((f?: any) => f.code === c)) throw new Error('no field ' + c);
  if (!(OPS as Record<string, any>)[op]) throw new Error('condition must be one of ' + Object.keys(OPS).join(' '));
  return { ...doc, filter: { field: c, op, value: String(value), invert: false } };
}
export const clearFilter = (doc?: any) => ({ ...doc, filter: null });
export const invertFilter = (doc?: any) => (doc.filter ? { ...doc, filter: { ...doc.filter, invert: !doc.filter.invert } } : doc);
/** indexes of the rows the filter lets through */
export function visibleRows(doc?: any) {
  const f = doc.filter; if (!f) return doc.rows.map((_?: any, i?: any) => i);
  return doc.rows.map((r?: any, i?: any) => ((OPS as Record<string, any>)[f.op](r[f.field] ?? '', f.value) !== f.invert ? i : -1)).filter((i?: any) => i >= 0);
}
export const hideColumns = (doc?: any, codes?: any) => ({ ...doc, hidden: [...new Set([...doc.hidden, ...codes.map(up).filter((c?: any) => doc.fields.some((f?: any) => f.code === c))])] });
export const showColumns = (doc?: any, codes?: any) => ({ ...doc, hidden: doc.hidden.filter((h?: any) => !codes.map(up).includes(h)) });
export const clearColumns = (doc?: any) => ({ ...doc, hidden: [] });
export function deleteRows(doc?: any, which?: any) { const vis = new Set(which === 'filtered' ? visibleRows(doc) : doc.rows.map((_?: any, i?: any) => i)); return { ...doc, rows: doc.rows.filter((_?: any, i?: any) => !vis.has(i)) }; }

// ---------------------------------------------------------------- formula
const FUNCS = { ROUND: (x?: any, n = 0) => { const k = 10 ** n; return Math.round(x * k) / k; }, FLOOR: Math.floor, CEIL: Math.ceil, ABS: Math.abs, MIN: Math.min, MAX: Math.max };
function tokenize(s?: any) {
  const t: any[] = []; const re = /\s*(?:(\d+\.?\d*|\.\d+)|([A-Za-z_][A-Za-z0-9_]*)|([-+*/(),=]))/y; let m: any;
  re.lastIndex = 0;
  while (re.lastIndex < s.length) { m = re.exec(s); if (!m) { if (/^\s*$/.test(s.slice(re.lastIndex))) break; throw new Error('unexpected character at ' + (re.lastIndex + 1) + ': "' + s[re.lastIndex] + '"'); } t.push(m[1] != null ? { n: +m[1] } : m[2] != null ? { id: m[2].toUpperCase() } : { op: m[3] }); }
  return t;
}
/** "NEWDUR = ROUND(DUR * 1.10)" -> { target, eval(row) } */
export function compileFormula(text?: any): any {
  const t = tokenize(String(text)); let i = 0;
  const peek = () => t[i], take = () => t[i++];
  const expect = (op?: any) => { const x = take(); if (!x || x.op !== op) throw new Error('expected ' + op); };
  const primary = () => {
    const x = take(); if (!x) throw new Error('the formula ends too early');
    if (x.n != null) return () => x.n;
    if (x.op === '(') { const e: any = sum(); expect(')'); return e; }
    if (x.op === '-') { const e = primary(); return (r?: any) => -e(r); }
    if (x.id) {
      if (peek() && peek().op === '(') { take(); const args: any[] = []; if (!(peek() && peek().op === ')')) { do { args.push(sum()); } while (peek() && peek().op === ',' && take()); } expect(')'); const f = (FUNCS as Record<string, any>)[x.id]; if (!f) throw new Error('unknown function ' + x.id); return (r?: any) => f(...args.map((a?: any) => a(r))); }
      return (r?: any) => { const v = r[x.id]; if (v === undefined) throw new Error('unknown field ' + x.id); if (v === '' || v === null || isNaN(+v)) throw new Error('field ' + x.id + ' is not a number'); return +v; };
    }
    throw new Error('unexpected ' + x.op);
  };
  const product = () => { let a: any = primary(); while (peek() && (peek().op === '*' || peek().op === '/')) { const op = take().op, b = primary(), l = a; a = op === '*' ? (r?: any) => l(r) * b(r) : (r?: any) => { const d = b(r); if (d === 0) throw new Error('division by zero'); return l(r) / d; }; } return a; };
  const sum = () => { let a: any = product(); while (peek() && (peek().op === '+' || peek().op === '-')) { const op = take().op, b = product(), l = a; a = op === '+' ? (r?: any) => l(r) + b(r) : (r?: any) => l(r) - b(r); } return a; };
  if (!t[0] || !t[0].id || !t[1] || t[1].op !== '=') throw new Error('the formula is FIELD = expression');
  const target = t[0].id; i = 2; const e = sum(); if (i < t.length) throw new Error('unexpected text after the expression');
  return { target, eval: e };
}
/** run on the visible rows; the target field is added (NUM) when missing. -> { doc, errors: [{ row, key, message }], changed } */
export function runFormula(doc?: any, text?: any) {
  const f = compileFormula(text); let d = doc;
  if (!d.fields.some((x?: any) => x.code === f.target)) d = addField(d, f.target, f.target, 'NUM');
  const vis = new Set(visibleRows(d)), errors: any[] = []; let changed = 0;
  const rows = d.rows.map((r?: any, i?: any) => { if (!vis.has(i)) return r; try { const v = f.eval(r); const nv = Math.round(v * 1e9) / 1e9; if (r[f.target] !== nv) changed++; return { ...r, [f.target]: nv }; } catch (e: any) { errors.push({ row: i + 1, key: d.key ? r[d.key] : '', message: e.message }); return r; } });
  return { doc: { ...d, rows }, errors, changed };
}

// ---------------------------------------------------------------- compare and merge
/** two documents by key (or connecting fields): { changed: [{ key, field, a, b }], added (in b only), removed (in a only), rows }; opts.fields (a Set) limits the compared fields */
export function compareDocs(a?: any, b?: any, opts: any = {}) {
  const kf = pairBy(a, b);
  const A = new Map(a.rows.map((r?: any) => [rowKey(kf, r), r])), B = new Map(b.rows.map((r?: any) => [rowKey(kf, r), r])), changed: any[] = [];
  const fields = a.fields.filter((f?: any) => !kf.includes(f.code) && b.fields.some((x?: any) => x.code === f.code) && (!opts.fields || opts.fields.has(f.code)));
  for (const [key, ra] of A) { const rb = B.get(key); if (!rb) continue; for (const f of fields) if (String((ra as any)[f.code] ?? '') !== String((rb as Record<string, any>)[f.code] ?? '')) changed.push({ key, field: f.code, a: (ra as any)[f.code], b: (rb as Record<string, any>)[f.code] }); }
  return { changed, added: [...B.keys()].filter((x?: any) => !A.has(x)), removed: [...A.keys()].filter((x?: any) => !B.has(x)), rows: new Set(changed.map((c?: any) => c.key)).size };
}
/** DOCMERGEDOC: b into a by key. opts = { newRow, newCol, existRowExistCol (overwrite), existRowNewCol (fill a column the merge added), fields (a Set: the fields of b that move) }, all on by default */
export function mergeDocs(a?: any, b?: any, opts: any = {}) {
  const o = { newRow: true, newCol: true, existRowExistCol: true, existRowNewCol: true, fields: null, ...opts }, kf = pairBy(a, b), moves = (c?: any) => kf.includes(c) || !o.fields || o.fields.has(c);
  let d = a; const added = { rows: 0, cols: 0, cells: 0 }, fresh = new Set<any>();
  if (o.newCol) for (const f of b.fields) if (!d.fields.some((x?: any) => x.code === f.code) && moves(f.code)) { d = addField(d, f.code, f.name, f.type); fresh.add(f.code); added.cols++; }
  const idx = new Map(d.rows.map((r?: any, i?: any) => [rowKey(kf, r), i])), rows = d.rows.map((r?: any) => ({ ...r }));
  for (const rb of b.rows) {
    const key = rowKey(kf, rb), at = idx.get(key);
    if (at == null) { if (o.newRow) { rows.push({ ...Object.fromEntries(d.fields.map((f?: any) => [f.code, ''])), ...Object.fromEntries((Object.entries(rb) as [string, any][]).filter(([c]: any) => d.fields.some((f?: any) => f.code === c) && moves(c))) }); added.rows++; } continue; }
    for (const f of d.fields) { if (kf.includes(f.code) || rb[f.code] === undefined || !moves(f.code)) continue; if (fresh.has(f.code) ? o.existRowNewCol : o.existRowExistCol) if (String(rows[(at as any)][f.code]) !== String(rb[f.code])) { rows[(at as any)][f.code] = rb[f.code]; added.cells++; } }
  }
  return { doc: { ...d, rows }, added };
}
/** DOCADDCOLUMNDOC: columns of b added to a under new codes, filled by the pairing key. cols = [{ code, name, newCode }] */
/** Save As (Spider help, Saving a document): a copy under a new code and version; an existing code is replaced only when `overwrite` is true. -> { docs, doc } | { error: 'code' | 'exists' } */
export function saveAs(docs?: any, doc?: any, code?: any, ver?: any, overwrite = false) {
  const c = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  if (!c) return { error: 'code' };
  if (docs.some((d?: any) => d.code === c) && !overwrite) return { error: 'exists' };
  const copy = { ...JSON.parse(JSON.stringify(doc)), code: c, ver: String(ver || '1').trim() || '1' };
  return { doc: copy, docs: docs.some((d?: any) => d.code === c) ? docs.map((d?: any) => (d.code === c ? copy : d)) : [...docs, copy] };
}

export function addColumnsFrom(a?: any, b?: any, cols?: any) {
  const kf = pairBy(a, b), src = new Map(b.rows.map((r?: any) => [rowKey(kf, r), r])); let d = a;
  for (const c of cols) {
    const f = b.fields.find((x?: any) => x.code === up(c.code)); if (!f) throw new Error('the other document has no field ' + up(c.code));
    d = addField(d, c.newCode, c.name || f.name, f.type);
  }
  const rows = d.rows.map((r?: any) => { const rb = src.get(rowKey(kf, r)); return rb ? { ...r, ...Object.fromEntries(cols.map((c?: any) => [up(c.newCode), (rb as Record<string, any>)[up(c.code)] ?? ''])) } : r; });
  return { ...d, rows };
}

/** REFSELECT (507): rows of a reference book (as a document) picked by index go into the columns of a that have the same code; a row whose key value a already holds is skipped. -> { doc, added, skipped } */
export function addRowsFromBook(a?: any, book?: any, idx?: any) {
  const have = new Set(a.key ? a.rows.map((r?: any) => String(r[a.key])) : []), rows = [...a.rows]; let added = 0, skipped = 0;
  for (const i of idx) {
    const rb = book.rows[i]; if (!rb) continue;
    if (a.key && book.fields.some((f?: any) => f.code === a.key) && have.has(String(rb[a.key]))) { skipped++; continue; }
    rows.push(Object.fromEntries(a.fields.map((f?: any) => [f.code, rb[f.code] ?? '']))); added++;
  }
  return { doc: { ...a, rows }, added, skipped };
}

// ---------------------------------------------------------------- apply to the activity table
const TARGETS = { ID: null, NAME: 'name', WBS: 'wbs', DUR: 'dur', NEWDUR: 'dur', DURATION: 'dur' };
/** preview: one proposal per visible row and mapped field: [{ id, field ('name' | 'wbs' | 'dur'), code, before, after, decision: 'accept' | 'skip' }] */
export function applyPreview(project?: any, doc?: any, { map = null, only = null, fields = null }: any = {}) {
  const k = doc.key; if (!k) throw new Error('set a key field first');
  const byId = new Map(project.activities.map((a?: any) => [a.id, a])), out: any[] = [], skipped: any[] = [];
  const m = map || Object.fromEntries(doc.fields.filter((f?: any) => f.code !== k && (TARGETS as Record<string, any>)[f.code] && (!fields || fields.has(f.code))).map((f?: any) => [f.code, (TARGETS as Record<string, any>)[f.code]]));
  for (const i of visibleRows(doc)) {
    const r = doc.rows[i], a = byId.get(String(r[k])); if (!a) { skipped.push(String(r[k])); continue; }
    for (const [code, field] of (Object.entries(m) as [string, any][])) {
      let after = r[code]; if (after === '' || after === undefined) continue;
      if (field === 'dur') { after = Math.round(+after); if (!(after >= 0)) { out.push({ id: (a as any).id, field, code, before: (a as any).dur, after: r[code], decision: 'skip', problem: 'not a duration' }); continue; } }
      const before = (a as Record<string, any>)[(field as any)];
      if (String(before) === String(after)) continue;
      out.push({ id: (a as any).id, field, code, before, after, decision: only && !only.has((a as any).id + ':' + field) ? 'skip' : 'accept' });
    }
  }
  return { rows: out, skipped, outsideFilter: doc.rows.length - visibleRows(doc).length };
}
/** apply the accepted proposals: -> { project, applied } */
export function applyAccepted(project?: any, rows?: any) {
  const by = new Map<any, any>(); for (const r of rows) if (r.decision === 'accept') (by.get(r.id) || by.set(r.id, {}).get(r.id))[r.field] = r.after;
  return { project: { ...project, activities: project.activities.map((a?: any) => (by.has(a.id) ? { ...a, ...by.get(a.id) } : a)) }, applied: [...by.entries()].reduce((n: any, [, v]: any) => n + Object.keys(v).length, 0) };
}

// ---------------------------------------------------------------- exports (visible rows, visible columns)
export function docTable(doc?: any) {
  const cols = doc.fields.filter((f?: any) => !doc.hidden.includes(f.code)), vis = visibleRows(doc);
  return { title: doc.name || doc.code, cols: cols.map((f?: any) => f.name), rows: vis.map((i?: any) => cols.map((f?: any) => doc.rows[i][f.code] ?? '')) };
}
export const exportDoc = (doc?: any, fmt?: any, stamp = '') => { const t = docTable(doc); return fmt === 'csv' || fmt === 'text' ? tableToCsv(t, { stamp }) : fmt === 'json' ? tableToJson(t, { stamp }) : fmt === 'html' ? tableToHtml(t, { stamp }) : tableToXlsx(t, { stamp }); };

/** A mailto link for a document: subject and body only. A web page cannot attach a file, so the body says to attach the downloaded one by hand. */
export const mailto = (doc?: any, note = '', to = '') => {
  const body = [String(note).trim(), doc.code + ' v' + doc.ver + ': ' + doc.rows.length + ' rows', 'Attach the downloaded file to this message.'].filter(Boolean).join('\r\n');
  return 'mailto:' + encodeURIComponent(to).replace(/%40/g, '@') + '?subject=' + encodeURIComponent('Document ' + doc.code + ' v' + doc.ver) + '&body=' + encodeURIComponent(body);
};
