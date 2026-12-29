// F12 / F36 · the object tables in the comparison (W-42, CMP-003): resource periods, overtime rule, cost components / periods / assignments / centres,
// materials / sets / centres / price periods / assignments. Spider's "Comparison setup" has one page per such table; here each table has one switch
// (FIELDS key = table key, used as `fkey` on its rows). Every table reads its rows through the owning model's own normaliser (the same defaults the
// windows show), keyed by id: a key on one side only is Added / Deleted, a key on both sides yields one row per field that differs.
// Nothing is compared unless one of the two projects has saved the owning model (ext F57 / F32 / F58 / F59), so a project that never opened the
// window is not reported as "all seeded cost components deleted".
// ASSUMED: Spider documents which fields of these tables are compared only as "pages per object table"; every stored field of the table is compared.
// ASSUMED: an overtime rule without tiers and without weekly surcharge counts as no rule (as the cost engine reads it, resModel.otRule).
import { normalizeModel } from '../../workspace/logic/costModel.js';
import { normalizeCentres } from '../../workspace/logic/costCentres.ts';
import { normalizeMaterials } from '../../workspace/logic/materials.js';
import { otRule, extOf } from '../../workspace/logic/resModel.js';

export interface DiffTableRowEntry {
  k: string;
  id: string;
  item: string;
  v: Record<string, unknown>;
}

export interface DiffTableDef {
  key: string;
  cat: string;
  label: string;
  ext: string;
  rows: (p: any) => DiffTableRowEntry[];
  fields: Array<[string, string]>;
}

export interface DiffTableChange {
  cat: string;
  id: string;
  item: string;
  field: string;
  fkey: string;
  a: string;
  b: string;
}

export const TABLE_CATS: Array<[string, string]> = [['resperiods', 'Resource periods'], ['overtime', 'Overtime'], ['costs', 'Costs'], ['materials', 'Materials']];

const val = (v: unknown): string => (v == null || v === '' ? '—' : v === true ? 'yes' : v === false ? 'no' : String(v));
const nameIn = (list: any[] | null | undefined, id: string): string => ((list || []).find(x => x.id === id) || {}).name || id;
const target = (p: any, e: any): string => (e.kind === 'activity' ? nameIn(p.activities, e.obj) : [e.kind, e.obj].filter(Boolean).join(' '));
const flatLists = (m: Record<string, any[]> | null | undefined): Array<[string, any]> => Object.entries(m || {}).flatMap(([id, list]) => (list || []).map((q): [string, any] => [id, q]));
const T = (key: string, cat: string, label: string, ext: string, rows: (p: any) => DiffTableRowEntry[], fields: Array<[string, string]>): DiffTableDef => ({ key, cat, label, ext, rows, fields });

export const TABLES: DiffTableDef[] = [
  T('resperiods', 'resperiods', 'Resource periods', 'F57', (p) => flatLists((extOf(p, 'F57') || {}).avail).map(([rid, q]) => ({ k: rid + '|' + (q.id || q.start), id: rid, item: nameIn(p.resources, rid) + ' · ' + q.start, v: q })),
    [['start', 'Start'], ['finish', 'Finish'], ['qty', 'Quantity'], ['cost', 'Cost per day'], ['repeat', 'Repeat']]),
  T('overtime', 'overtime', 'Overtime', 'F57', (p) => {
    const r = otRule(p);
    return r ? [{ k: 'rule', id: 'rule', item: 'Overtime rule', v: { regular: r.weekly.regular, wpct: r.weekly.pct, applies: r.applies } },
      ...r.tiers.map((t: any) => { const k = [t.comp, t.from, t.to, t.days.join('')].join('|'); return { k, id: k, item: 'Overtime tier ' + t.comp + ' ' + t.from + '-' + t.to, v: t }; })] : [];
  }, [['regular', 'Regular hours per week'], ['wpct', 'Weekly surcharge %'], ['applies', 'Applies to'], ['pct', 'Surcharge %']]),
  T('costcomp', 'costs', 'Cost components', 'F32', (p) => normalizeModel(extOf(p, 'F32'), p).components.map((c: any) => ({ k: c.id, id: c.code, item: c.name, v: c })),
    [['name', 'Name'], ['basis', 'Basis'], ['unitCost', 'Unit cost'], ['quantity', 'Quantity'], ['discount', 'Discount %'], ['formula', 'Formula'], ['currency', 'Currency'], ['capital', 'Capital'], ['funding', 'Funding'], ['sched', 'Cost-constrained'], ['risk', 'In cost risk']]),
  T('costper', 'costs', 'Cost periods', 'F32', (p) => { const m = normalizeModel(extOf(p, 'F32'), p); return flatLists(m.periods).map(([cid, q]) => { const c = m.components.find((x: any) => x.id === cid) || { code: cid, name: cid }; return { k: cid + '|' + q.date, id: c.code, item: c.name + ' · ' + q.date, v: q }; }); },
    [['rate', 'Rate'], ['pct', 'Change %']]),
  T('costassign', 'costs', 'Cost assignments', 'F32', (p) => { const m = normalizeModel(extOf(p, 'F32'), p); return m.entries.map((e: any) => ({ k: e.id, id: (m.components.find((c: any) => c.id === e.comp) || { code: e.comp }).code, item: target(p, e), v: e })); },
    [['fix', 'Fixed'], ['hour', 'Per hour'], ['vol', 'Per volume'], ['volume', 'Volume'], ['fact', 'Actual']]),
  T('costcent', 'costs', 'Cost centres', 'F58', (p) => normalizeCentres(extOf(p, 'F58')).centres.map((c: any) => ({ k: c.id, id: c.code, item: c.name, v: { ...c, members: c.members.map((m: any) => m.type + ' ' + m.id).sort().join(', ') } })),
    [['name', 'Name'], ['short', 'Short name'], ['incSpend', 'In spend'], ['incProfit', 'In profit'], ['members', 'Members']]),
  T('mat', 'materials', 'Materials', 'F59', (p) => normalizeMaterials(extOf(p, 'F59')).materials.map((m: any) => ({ k: m.id, id: m.code, item: m.name, v: m })),
    [['name', 'Name'], ['unit', 'Unit'], ['type', 'Type'], ['price', 'Price'], ['opening', 'Opening stock'], ['flag', 'Flag']]),
  ...([['matset', 'sets', 'Material sets'], ['matcent', 'centres', 'Material centres']] as const).map(([key, list, label]) => T(key, 'materials', label, 'F59', (p) => {
    const m = normalizeMaterials(extOf(p, 'F59')), code = (id: string): string => (m.materials.find((x: any) => x.id === id) || { code: id }).code;
    return m[list].map((g: any) => ({ k: g.id, id: g.code, item: g.name, v: { ...g, members: (g.members || []).map(code).sort().join(', ') } }));
  }, [['name', 'Name'], ['members', 'Members']])),
  T('matprice', 'materials', 'Material prices', 'F59', (p) => { const m = normalizeMaterials(extOf(p, 'F59')); return flatLists(m.prices).map(([mid, q]) => { const x = m.materials.find((y: any) => y.id === mid) || { code: mid, name: mid }; return { k: mid + '|' + q.date, id: x.code, item: x.name + ' · ' + q.date, v: q }; }); },
    [['price', 'Price']]),
  T('matassign', 'materials', 'Material assignments', 'F59', (p) => { const m = normalizeMaterials(extOf(p, 'F59')); return m.entries.map((e: any) => ({ k: e.id, id: ([...m.materials, ...m.sets].find((x: any) => x.id === e.mat) || { code: e.mat }).code, item: target(p, e), v: e })); },
    [['mode', 'Mode'], ['qty', 'Quantity'], ['rate', 'Rate'], ['timing', 'Timing'], ['atStart', 'At start'], ['atFinish', 'At finish'], ['volume', 'Volume']]),
];

const sum = (t: DiffTableDef, r: DiffTableRowEntry): string => t.fields.map(([f]) => val(r.v[f])).filter(x => x !== '—').join(' · ');

/** push the differences of every switched-on table between project pA (earlier) and pB (later); `on(key)` = the table is compared */
export function diffTables(pA: any, pB: any, on: (key: string) => boolean, push: (row: DiffTableChange) => void): void {
  for (const t of TABLES) {
    if (!on(t.key) || !(extOf(pA, t.ext) || extOf(pB, t.ext))) continue;
    const ra = new Map(t.rows(pA).map(r => [r.k, r])), rb = new Map(t.rows(pB).map(r => [r.k, r]));
    const row = (r: DiffTableRowEntry, field: string, a: string, b: string): void => push({ cat: t.cat, id: r.id, item: r.item, field, fkey: t.key, a, b });
    for (const [k, b] of rb) {
      const a = ra.get(k);
      if (!a) row(b, 'Added', '—', sum(t, b));
      else for (const [f, label] of t.fields) if (val(a.v[f]) !== val(b.v[f])) row(b, label, val(a.v[f]), val(b.v[f]));
    }
    for (const [k, a] of ra) if (!rb.has(k)) row(a, 'Deleted', sum(t, a), '—');
  }
}
