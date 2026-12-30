// Data transfer (Spider help "Data transfer", "Data transfer window", "Linking fields settings"): rows of a document or reference book go into the rows of a project
// table. A row of the source is matched to a row of the target table by LINKING fields (one field or a group), the TRANSFER fields are written, and the method decides
// what happens to a row that is not there (complete: update + add, existing only: update, create: add only). Scope: whole document, filtered part or selected rows.
// Pure: transfer(project, source, opts) never changes its input; it returns the preview (a result per row, counts) AND the project after, so Apply = commit that project
// (one undo step in the window). Every target table is an adapter over the model the matching screen already edits (resModel, resMaster, materials, costModel,
// costCentres, calendarBook, links, crews, userFields), so a transfer obeys the same rules as typing the value in that screen; a row the model refuses is an error row.
//
//   TABLES[id] = { id, label, key: [target field codes that link by default], fields: [{ code, type: 'TEXT' | 'NUM' }], read(project) -> [row], put(project, patch, existing, ctx) -> { project } | { error } }
//   opts = { table, link: [{ from, to }], fields: [{ from, to }], scope: 'whole' | 'filtered' | 'selected', selected: Set(row index), skip: Set(row index), method: 'complete' | 'existing' | 'create' | 'add', E }
//   -> { table, rows: [{ n, key, action: 'update' | 'add' | 'unchanged' | 'skip' | 'error', reason?, error?, changes: [{ field, before, after }] }], counts, project, problem? }
// 'add' (enumerable fields): add new values to the existing ones; every other table treats it as complete.
import { visibleRows } from './docSheets.ts';
import * as RM from './resModel.js';
import * as MST from './resMaster.ts';
import * as MT from './materials.js';
import * as CM from './costModel.js';
import * as CC from './costCentres.ts';
import * as CB from './calendarBook.ts';
import * as LK from './links.ts';
import * as CR from './crews.ts';
import * as UF from './userFields.js';
import { BOOK_TABLES } from './dtTablesBooks.ts';

const up = (s?: any) => String(s).trim().toUpperCase();
const str = (v?: any) => (v == null ? '' : String(v).trim());
const list = (v?: any) => str(v).split(/[;,]/).map((s?: any) => s.trim()).filter(Boolean);
const first = (r?: any) => (r && r.error ? { error: r.error } : null);
const fail = (e?: any) => ({ error: String((e && e.error) || e) });
const pick = (patch?: any, ...codes: any[]) => Object.fromEntries(codes.filter((c?: any) => patch[c] !== undefined).map((c?: any) => [c, patch[c]]));
const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const f = (code?: any, type = 'TEXT') => ({ code, type });

// ---------------------------------------------------------------- adapters
const TABLES: Record<string, any> = {};
const def = (id?: any, label?: any, key?: any, fields?: any, read?: any, put?: any, extra: any = {}) => { TABLES[id] = { id, label, key, fields, read, put, ...extra }; };

def('activities', 'Activities', ['ID'], [f('ID'), f('NAME'), f('WBS'), f('DUR', 'NUM'), f('CAL')],
  (p?: any) => p.activities.map((a?: any) => ({ ID: a.id, NAME: a.name, WBS: a.wbs || '', DUR: a.dur, CAL: a.cal || '' })),
  (p?: any, v?: any, ex?: any) => {
    if (v.DUR !== undefined && !(Math.round(v.DUR) >= 0)) return { error: 'dur' };
    if (v.CAL !== undefined && !(p.calendars && p.calendars[v.CAL])) return { error: 'calendar' };
    const set = (a?: any) => ({ ...a, ...(v.NAME !== undefined ? { name: v.NAME } : {}), ...(v.WBS !== undefined ? { wbs: v.WBS } : {}), ...(v.DUR !== undefined ? { dur: Math.round(v.DUR) } : {}), ...(v.CAL !== undefined ? { cal: v.CAL } : {}) });
    if (ex) return { project: { ...p, activities: p.activities.map((a?: any) => (a.id === ex.ID ? set(a) : a)) } };
    if (!v.ID) return { error: 'code' };
    return { project: { ...p, activities: [...p.activities, set({ id: v.ID, name: v.ID, dur: 1, preds: [], req: {}, crash: null, cal: p.defaultCal, wbs: '' })] } };
  });

def('resources', 'Resources', ['CODE'], [f('CODE'), f('NAME'), f('CAP', 'NUM'), f('RATE', 'NUM'), f('TYPE'), f('CALENDAR')],
  (p?: any) => RM.readResources(p).map((r?: any) => ({ CODE: r.id, NAME: r.name, CAP: r.cap, RATE: Math.round(r.perHour * 1e6) / 1e6, TYPE: r.type, CALENDAR: r.calendar })),
  (p?: any, v?: any, ex?: any) => {
    const patch = { ...(v.NAME !== undefined ? { name: v.NAME } : {}), ...(v.CAP !== undefined ? { cap: v.CAP } : {}), ...(v.TYPE !== undefined ? { type: v.TYPE } : {}), ...(v.CALENDAR !== undefined ? { calendar: v.CALENDAR } : {}), ...(v.RATE !== undefined ? { costs: [{ comp: 'Hire', perHour: v.RATE }] } : {}) };
    if (ex) return MST.setResource(p, ex.CODE, patch).error ? fail(MST.setResource(p, ex.CODE, patch)) : MST.setResource(p, ex.CODE, patch);
    const a = MST.addResource(p, { id: v.CODE, name: v.NAME, cap: v.CAP === undefined ? 1 : v.CAP, perHour: v.RATE || 0 } as any);
    if (a.error) return fail(a);
    const rest = pick(patch, 'type', 'calendar'); return Object.keys(rest).length ? MST.setResource(a.project, v.CODE, rest) : a;
  });

// materials, sets and centres live in one model (ext.F59)
const matModel = (p?: any) => MT.normalizeMaterials(p.ext && p.ext.F59);
const putMat = (p?: any, m?: any) => ({ project: RM.withExt(p, 'F59', m) });
const matCodes = (m?: any) => new Map(m.materials.map((x?: any) => [up(x.code), x.id]));
def('materials', 'Materials', ['CODE'], [f('CODE'), f('NAME'), f('UNIT'), f('TYPE'), f('PRICE', 'NUM'), f('OPENING', 'NUM')],
  (p?: any) => matModel(p).materials.map((m?: any) => ({ CODE: m.code, NAME: m.name, UNIT: m.unit, TYPE: m.type, PRICE: m.price, OPENING: m.opening })),
  (p?: any, v?: any, ex?: any) => {
    const m = matModel(p), patch = { ...(v.NAME !== undefined ? { name: v.NAME } : {}), ...(v.UNIT !== undefined ? { unit: v.UNIT } : {}), ...(v.TYPE !== undefined ? { type: v.TYPE } : {}), ...(v.PRICE !== undefined ? { price: v.PRICE } : {}), ...(v.OPENING !== undefined ? { opening: v.OPENING } : {}) };
    const r = ex ? MT.updateMaterial(m, (m.materials.find((x?: any) => x.code === ex.CODE) || {}).id, patch) : MT.addMaterial(m, { code: v.CODE, ...patch });
    return r.ok ? putMat(p, r.model) : fail(r.error);
  });
const group = (id?: any, label?: any, api?: any) => def(id, label, ['CODE'], [f('CODE'), f('NAME'), f('MEMBERS')],
  (p?: any) => { const m = matModel(p), code = new Map(m.materials.map((x?: any) => [x.id, x.code])); return m[id === 'matsets' ? 'sets' : 'centres'].map((g?: any) => ({ CODE: g.code, NAME: g.name, MEMBERS: (g.members || []).map((x?: any) => code.get(x) || x).join(', ') })); },
  (p?: any, v?: any, ex?: any) => {
    const m = matModel(p), ids = matCodes(m), key = id === 'matsets' ? 'sets' : 'centres';
    const patch = { ...(v.NAME !== undefined ? { name: v.NAME } : {}), ...(v.MEMBERS !== undefined ? { members: list(v.MEMBERS).map((c?: any) => ids.get(up(c))).filter(Boolean) } : {}) };
    const r = ex ? api.update(m, (m[key].find((x?: any) => x.code === ex.CODE) || {}).id, patch) : api.add(m, { code: v.CODE, ...patch });
    return r.ok ? putMat(p, r.model) : fail(r.error);
  });
group('matsets', 'Material sets', MT.sets);
group('matcenters', 'Material centers', MT.centres);

const costModel = (p?: any) => CM.normalizeModel(p.ext && p.ext.F32, p);
def('costcomps', 'Cost components', ['CODE'], [f('CODE'), f('NAME'), f('BASIS'), f('UNITCOST', 'NUM')],
  (p?: any) => costModel(p).components.map((c?: any) => ({ CODE: c.code, NAME: c.name, BASIS: c.basis, UNITCOST: c.unitCost })),
  (p?: any, v?: any, ex?: any) => {
    const m = costModel(p), patch = { ...(v.NAME !== undefined ? { name: v.NAME } : {}), ...(v.BASIS !== undefined ? { basis: v.BASIS } : {}), ...(v.UNITCOST !== undefined ? { unitCost: v.UNITCOST } : {}) };
    if (patch.basis && !CM.BASES.includes(patch.basis)) return { error: 'basis must be one of ' + CM.BASES.join(', ') };
    const r = ex ? CM.updateComponent(m, (m.components.find((x?: any) => x.code === ex.CODE) || {}).id, patch) : CM.addComponent(m, { code: v.CODE, ...patch });
    return r.ok ? { project: RM.withExt(p, 'F32', r.model) } : fail(r.error);
  });

def('rescenters', 'Resource centers', ['CODE'], [f('CODE'), f('NAME'), f('LIMIT', 'NUM'), f('MEMBERS')],
  (p?: any) => MST.readCentres(p).map((c?: any) => ({ CODE: c.id, NAME: c.name, LIMIT: c.limit == null ? '' : c.limit, MEMBERS: c.members.join(', ') })),
  (p?: any, v?: any, ex?: any) => {
    const cur = ex ? MST.readCentres(p).find((c?: any) => c.id === ex.CODE) : { id: v.CODE, name: '', members: [], limit: null };
    const r = MST.setCentre(p, { ...cur, id: ex ? ex.CODE : v.CODE, ...(v.NAME !== undefined ? { name: v.NAME } : {}), ...(v.LIMIT !== undefined ? { limit: v.LIMIT } : {}), ...(v.MEMBERS !== undefined ? { members: list(v.MEMBERS) } : {}) });
    return r.error ? fail(r) : r;
  });

const ccModel = (p?: any) => CC.normalizeCentres(p.ext && p.ext.F58);
const ccMembers = (c?: any) => (c.members || []).map((m?: any) => m.type + ':' + m.id);
def('costcenters', 'Cost centers', ['CODE'], [f('CODE'), f('NAME'), f('SHORT'), f('MEMBERS')],
  (p?: any) => ccModel(p).centres.map((c?: any) => ({ CODE: c.code, NAME: c.name, SHORT: c.short, MEMBERS: ccMembers(c).join('; ') })),
  (p?: any, v?: any, ex?: any) => {
    let m = ccModel(p);
    const patch = { ...(v.NAME !== undefined ? { name: v.NAME } : {}), ...(v.SHORT !== undefined ? { short: v.SHORT } : {}) };
    const r = ex ? CC.updateCentre(m, (m.centres.find((x?: any) => x.code === ex.CODE) || {}).id, patch) : CC.addCentre(m, { code: v.CODE, ...patch });
    if (!r.ok) return fail(r.error);
    m = r.model; const id = ex ? (m.centres.find((x?: any) => x.code === ex.CODE) || {}).id : (r as any).id;
    if (v.MEMBERS !== undefined) {
      const comp = new Map(costModel(p).components.map((c?: any) => [up(c.code), c.id]));
      const want = list(v.MEMBERS).map((t?: any) => { const [type, ...rest] = t.split(':'), code = rest.join(':').trim(); return { type: type.trim().toLowerCase(), id: type.trim().toLowerCase() === 'component' ? (comp.get(up(code)) || code) : code }; });
      if (want.some((w?: any) => !['component', 'resource', 'material'].includes(w.type) || !w.id)) return { error: 'members are type:code (component, resource or material)' };
      for (const have of (m.centres.find((x?: any) => x.id === id)?.members || [])) if (!want.some((w?: any) => w.type === have.type && w.id === have.id)) m = CC.setMember(m, id, have.type, have.id, false);
      for (const w of want) m = CC.setMember(m, id, w.type, w.id, true);
    }
    return { project: RM.withExt(p, 'F58', m) };
  });

// calendars, exceptions and weeks edit the calendar book and write it back (day-grid calendars, Spider tables)
const book = (p?: any) => CB.readBook(p);
const cal = (p?: any, b?: any, ctx?: any) => { if (!ctx.E) return { error: 'engine' }; const w = CB.writeBook(p, b, { E: ctx.E }); return w.error ? fail(w) : { project: w.project || w }; };
const step = (r?: any) => (r.error ? r : r); // CB ops return { book } | { error }
def('calendars', 'Calendars', ['CODE'], [f('CODE'), f('NAME'), f('WEEK')],
  (p?: any) => book(p).calendars.map((c?: any) => ({ CODE: c.code, NAME: c.name, WEEK: c.weekCode })),
  (p?: any, v?: any, ex?: any, ctx?: any) => {
    let r: any = { book: book(p) };
    if (!ex) { r = CB.addCalendar(r.book, { code: v.CODE, name: v.NAME || v.CODE }); if ((r as any).error) return fail(r); }
    else if (v.NAME !== undefined) { r = CB.renameCalendar(r.book, ex.CODE, v.NAME); if ((r as any).error) return fail(r); }
    if (v.WEEK !== undefined) { r = CB.setCalendarWeek(r.book, ex ? ex.CODE : v.CODE, v.WEEK); if ((r as any).error) return fail(r); }
    return cal(p, r.book, ctx);
  });
def('calexc', 'Calendar exceptions', ['CAL', 'CODE'], [f('CAL'), f('CODE'), f('NAME'), f('FROM'), f('TO'), f('WEEK')],
  (p?: any) => book(p).calendars.flatMap((c?: any) => c.exceptions.map((e?: any) => ({ CAL: c.code, CODE: e.code, NAME: e.name, FROM: e.from, TO: e.to, WEEK: e.weekCode }))),
  (p?: any, v?: any, ex?: any, ctx?: any) => {
    const patch = { ...(v.NAME !== undefined ? { name: v.NAME } : {}), ...(v.FROM !== undefined ? { from: v.FROM } : {}), ...(v.TO !== undefined ? { to: v.TO } : {}), ...(v.WEEK !== undefined ? { weekCode: v.WEEK } : {}) };
    const r = ex ? CB.updateException(book(p), ex.CAL, ex.CODE, patch) : CB.addException(book(p), v.CAL, { code: v.CODE, ...patch });
    return r.error ? fail(r) : cal(p, r.book, ctx);
  });
const fmtDay = (iv?: any) => (iv || []).map(CB.fmtInterval).join(', ');
const normDay = (v?: any) => { const x = CB.parseIntervals(v); return x ? fmtDay(x) : v; };
def('weeks', 'Weeks', ['CODE'], [f('CODE'), f('NAME'), ...DAYS.map((d?: any) => f(d))],
  (p?: any) => book(p).weeks.map((w?: any) => ({ CODE: w.code, NAME: w.name, ...Object.fromEntries(DAYS.map((d?: any, i?: any) => [d, fmtDay(w.days[i])])) })),
  (p?: any, v?: any, ex?: any, ctx?: any) => {
    let r: any = { book: book(p) };
    if (!ex) { r = CB.addWeek(r.book, { code: v.CODE, name: v.NAME || v.CODE }); if ((r as any).error) return fail(r); }
    else if (v.NAME !== undefined) { r = CB.renameWeek(r.book, ex.CODE, v.NAME); if ((r as any).error) return fail(r); }
    for (const [i, d] of DAYS.entries()) if (v[d] !== undefined) {
      const iv = CB.parseIntervals(v[d]); if (!iv) return { error: 'unreadable intervals in ' + d + ': ' + v[d] };
      r = CB.setWeekDay(r.book, ex ? ex.CODE : v.CODE, i, iv); if ((r as any).error) return fail(r);
    }
    return cal(p, r.book, ctx);
  }, { norm: (code?: any, v?: any) => (DAYS.includes(code) ? normDay(v) : v) });

def('links', 'Links', ['PRED', 'SUCC', 'TYPE'], [f('PRED'), f('SUCC'), f('TYPE'), f('LAG', 'NUM'), f('KIND')],
  (p?: any) => LK.linkList(p).map((l?: any) => ({ PRED: l.pred, SUCC: l.succ, TYPE: l.type, LAG: l.lag, KIND: l.kind })),
  (p?: any, v?: any, ex?: any) => {
    const type = up(ex ? ex.TYPE : v.TYPE || 'FS'), patch = { ...(v.LAG !== undefined ? { lagVal: v.LAG, lagUnit: 'Day' } : {}), ...(v.KIND !== undefined ? { kind: v.KIND } : {}) };
    const r = ex ? LK.updateLink(p, LK.keyOf(ex.PRED, ex.SUCC, ex.TYPE), patch) : LK.addLink(p, { pred: v.PRED, succ: v.SUCC, type, lagVal: v.LAG || 0, lagUnit: 'Day', ...(v.KIND ? { kind: v.KIND } : {}) });
    return (r as any).error ? fail(r) : r;
  });

def('assignments', 'Assignments', ['ACT', 'RES'], [f('ACT'), f('RES'), f('NUMBER', 'NUM'), f('LOAD', 'NUM'), f('PROD', 'NUM')],
  (p?: any) => RM.readAssignments(p).rows.filter((r?: any) => r.kind === 'res').map((r?: any) => ({ ACT: r.act, RES: r.code, NUMBER: r.number, LOAD: r.load, PROD: r.prod == null ? '' : r.prod })),
  (p?: any, v?: any, ex?: any) => {
    const patch = { ...(v.NUMBER !== undefined ? { number: v.NUMBER } : {}), ...(v.LOAD !== undefined ? { load: v.LOAD } : {}), ...(v.PROD !== undefined ? { prod: v.PROD } : {}) };
    const key = RM.keyOf(ex ? ex.ACT : v.ACT, 'r', ex ? ex.RES : v.RES);
    let r = ex ? { project: p } : RM.addAssignment(p, v.ACT, v.RES, v.NUMBER === undefined ? 1 : v.NUMBER);
    if (r.error) return fail(r);
    const rest = ex ? patch : pick({ load: v.LOAD, prod: v.PROD }, 'load', 'prod');
    return Object.keys(rest).length ? (r = RM.setAssignment(r.project, key, rest), r.error ? fail(r) : r) : r;
  });
def('crewassign', 'Multi-resource assignments', ['ACT', 'CREW'], [f('ACT'), f('CREW')],
  (p?: any) => CR.readCrews(p).flatMap((c?: any) => c.usedBy.map((a?: any) => ({ ACT: a, CREW: c.code }))),
  (p?: any, v?: any, ex?: any) => { if (ex) return { project: p }; const r = CR.assignCrew(p, v.ACT, v.CREW); return r.error ? fail(r) : r; });

def('enums', 'Enumerable fields', ['CODE'], [f('CODE'), f('VALUES')],
  (p?: any) => UF.extOf(p).fields.filter((x?: any) => x.type === 'enum').map((x?: any) => ({ CODE: x.code, VALUES: x.options.map((o?: any) => o.value).join(';') })),
  (p?: any, v?: any, ex?: any) => {
    const cur = UF.extOf(p).fields.find((x?: any) => x.code === (ex ? ex.CODE : v.CODE)) || { code: v.CODE, name: v.CODE, type: 'enum', options: [] };
    const keep = new Map((cur.options || []).map((o?: any) => [String(o.value), o])), values = [...new Set(list(v.VALUES === undefined ? (ex ? ex.VALUES : '') : v.VALUES))];
    return { project: UF.saveField(p, { ...cur, type: 'enum', options: values.map((x?: any) => keep.get(x) || { value: x, label: x }) }, cur.code) };
  }, { adjust: (ex?: any, v?: any, method?: any) => (method === 'add' && ex && v.VALUES !== undefined ? { ...v, VALUES: [...new Set([...list(ex.VALUES), ...list(v.VALUES)])].join(';') } : v) });

for (const t of BOOK_TABLES) TABLES[t.id] = t; // periods, overtime, production, skill assignments, structures, performance archive (wave E3)

export { TABLES };

/** the target table a typed book (or a norm book) is for: its kind when a table has that id, else null */
export const defaultTable = (b?: any) => (b && TABLES[b.kind] ? b.kind : null);

// ---------------------------------------------------------------- the transfer
const same = (type?: any, a?: any, b?: any) => (type === 'NUM' ? Number(a) === Number(b) : str(a) === str(b));
const keyText = (vals?: any) => vals.map((v?: any) => str(v).toLowerCase()).join(' | ');
const ZERO = () => ({ updated: 0, added: 0, unchanged: 0, skipped: 0, errors: 0 });
const refuse = (project?: any, table?: any, problem?: any) => ({ table, rows: [], counts: ZERO(), project, problem });

export function transfer(project?: any, src?: any, opts: any = {}) {
  const T = TABLES[opts.table]; if (!T) return refuse(project, opts.table, 'no_table');
  const has = new Set(src.fields.map((x?: any) => x.code)), tf = new Map(T.fields.map((x?: any) => [x.code, x]));
  const link = (opts.link || (T.key.every((k?: any) => has.has(k)) ? T.key.map((k?: any) => ({ from: k, to: k })) : [])).map((l?: any) => ({ from: up(l.from), to: up(l.to) }));
  if (!link.length) return refuse(project, opts.table, 'no_link');
  if (link.some((l?: any) => !has.has(l.from))) return refuse(project, opts.table, 'link_field');
  if (link.some((l?: any) => !tf.has(l.to))) return refuse(project, opts.table, 'target_field');
  const lset = new Set(link.map((l?: any) => l.to));
  const fields = (opts.fields || src.fields.filter((x?: any) => tf.has(x.code) && !link.some((l?: any) => l.from === x.code)).map((x?: any) => ({ from: x.code, to: x.code }))).map((x?: any) => ({ from: up(x.from), to: up(x.to) })).filter((x?: any) => !lset.has(x.to));
  if (fields.some((x?: any) => !has.has(x.from))) return refuse(project, opts.table, 'transfer_field');
  if (fields.some((x?: any) => !tf.has(x.to))) return refuse(project, opts.table, 'target_field');
  const method = opts.method || 'complete', ctx = { E: opts.E };
  const idx = opts.scope === 'selected' ? [...(opts.selected || [])].filter((i?: any) => i >= 0 && i < src.rows.length).sort((a?: any, b?: any) => a - b) : opts.scope === 'filtered' ? visibleRows(src) : src.rows.map((_?: any, i?: any) => i);
  let p = project, existing = T.read(p);
  const counts = ZERO(), rows: any[] = [];
  const coerce = (to?: any, raw?: any) => { const t = (tf as any).get(to).type; if (t === 'NUM') { const x = Number(raw); return Number.isFinite(x) ? x : NaN; } return T.norm ? T.norm(to, str(raw)) : str(raw); };
  for (const i of idx) {
    const r = src.rows[i], row = { n: i + 1, key: '', action: 'skip', changes: [] }; rows.push(row);
    const lv = link.map((l?: any) => r[l.from]); row.key = lv.map(str).join(' | ');
    const done = (action?: any, reason?: any, bump?: any) => { row.action = action; if (reason) (row as any).reason = reason; (counts as Record<string, any>)[bump]++; };
    if (opts.skip && opts.skip.has(i)) { done('skip', 'declined', 'skipped'); continue; }
    if (lv.some((x?: any) => str(x) === '')) { done('skip', 'no_link', 'skipped'); continue; }
    let vals: Record<string, any> = {}, bad: any = null;
    for (const { from, to } of fields) { const raw = r[from]; if (raw === '' || raw === undefined || raw === null) continue; const v = coerce(to, raw); if (v !== v) { bad = 'not_number:' + to; break; } vals[to] = v; }
    if (bad) { (row as any).error = bad; done('error', 'invalid:' + bad, 'errors'); continue; }
    const key = keyText(lv), hits = existing.filter((e?: any) => keyText(link.map((l?: any) => e[l.to])) === key);
    if (hits.length > 1 && !T.multi) { (row as any).error = 'ambiguous'; done('error', 'ambiguous', 'errors'); continue; }
    const ex = hits[0] || null;
    if (T.adjust) vals = T.adjust(ex, vals, method);
    const linkVals = Object.fromEntries(link.map((l?: any, k?: any) => [l.to, (tf as any).get(l.to).type === 'NUM' ? Number(lv[k]) : str(lv[k])]));
    let res: any;
    if (ex) {
      if (method === 'create') { done('skip', 'exists', 'skipped'); continue; }
      (row as any).changes = (Object.entries(vals) as [string, any][]).filter(([c, v]: any) => hits.some((h?: any) => !same((tf as any).get(c).type, h[c], v))).map(([field, after]: any) => ({ field, before: (hits.find((h?: any) => !same((tf as any).get(field).type, h[field], after)) || ex)[field], after }));
      if (!row.changes.length) { done('unchanged', '', 'unchanged'); continue; }
      res = { project: p };
      for (const h of hits) { // one linking value can match many rows (multi): each is updated with the fields that differ on it
        const patch = Object.fromEntries((Object.entries(vals) as [string, any][]).filter(([c, v]: any) => !same((tf as any).get(c).type, h[c], v)));
        if (Object.keys(patch).length) { res = T.put(res.project, patch, h, ctx); if (!res || res.error) break; }
      }
    } else {
      if (method === 'existing') { done('skip', 'not_found', 'skipped'); continue; }
      (row as any).changes = (Object.entries(vals) as [string, any][]).map(([field, after]: any) => ({ field, before: '', after }));
      const targets = T.expand ? T.expand(p, linkVals) : null; // a type-keyed row is added for every object of that type
      if (targets && !targets.length) { (row as any).error = 'no_object'; done('error', 'invalid:no_object', 'errors'); row.changes = []; continue; }
      res = { project: p };
      for (const t of targets || [{}]) { res = T.put(res.project, { ...linkVals, ...vals, ...t }, null, ctx); if (!res || res.error) break; }
    }
    if (!res || res.error) { (row as any).error = (res && res.error) || 'refused'; done('error', 'invalid:' + (row as any).error, 'errors'); row.changes = []; continue; }
    p = res.project; existing = T.read(p);
    done(ex ? 'update' : 'add', '', ex ? 'updated' : 'added');
  }
  return { table: opts.table, rows, counts, project: p };
}
