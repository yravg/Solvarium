// Intelligent Scheduling S5 (docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-062, 071, 054, 075, 076; boards IS11, IS12, IS14, IS19). Pure
// views over a generated schedule and its CPM (the dates the screens show: S, the start snapped to a working day, and F, exclusive; day indices). Nothing here edits a schedule
// except bulkSet / withGenCodes, which return a copy for api.commit.
//   genNames(project, lib) -> Map(id -> { zone: 'B01 / L03', zones: [names], meth: 'Slabs' })      the read-only generated fields
//   lobByZone(project, cpm, zoneSet, { where }) -> { axis: [{ id, name }], lines: [{ meth, name, colour, pts: [{ zone, i, id, start, finish }] }] }
//        one line per methodology item over the zone items of one set, in set order; `where` = zone ids the other path positions must hold
//   lookahead(project, cpm, { from, to, groupBy, startISO, lib }) -> { groups, total }   tasks overlapping [from, to); qty and cost pro-rated
//        by working days of overlap; groupBy fields: 'month' | 'meth' | 'zone:<i>' (i-th zone of the path) | 'wbs' | 'uf:<code>' (user field)
//   lookaheadRows(result) -> sheet rows (header first) for the xlsx export
//   bulkSet(project, ids, code, value, { name, type }) -> project   one user field value on every selected task (the field is made if missing)
//   withGenCodes(project, lib) -> project   ZONE and METH activity codes (ext.F16) and the GENKEY user value for the P6 export (io/xerUdf.js)
//   biTables(project, cpm, lib, { startISO }) -> [{ name, rows }]   Tasks, Cost by zone, Planned value by month: flat sheets for dashboards
import { wdBefore } from '../../engine/engine.js';
import { extOf, saveField, setUserValue } from '../../workspace/logic/userFields.js';
import { PALETTE } from './template.js';

const DAY = 86400000;
const S = (cpm, id) => (cpm.S && cpm.S[id] != null ? cpm.S[id] : cpm.ES[id]), F = (cpm, id) => (cpm.F && cpm.F[id] != null ? cpm.F[id] : cpm.EF[id]);
const isoOf = (startISO, t) => new Date(Date.parse(startISO + 'T00:00:00Z') + t * DAY).toISOString().slice(0, 10);

export function genNames(project, lib = {}) {
  const zname = new Map((lib.zoneSets || []).flatMap(z => z.items.map(i => [i.id, i.name])));
  const mname = new Map((lib.methodologies || []).flatMap(m => m.items.map(i => [i.id, i.name])));
  const out = new Map();
  for (const a of project.activities || []) if (a.gen && a.gen.key) {
    const zones = (a.gen.path || []).map(z => zname.get(z) || z);
    out.set(a.id, { zone: zones.join(' / '), zones, meth: mname.get(a.gen.meth) || a.gen.meth });
  }
  return out;
}

export function lobByZone(project, cpm, zoneSet, { where = [] } = {}) {
  const pos = new Map(zoneSet.items.map((z, i) => [z.id, i]));
  const lines = new Map();
  for (const a of project.activities || []) {
    if (!a.gen || !a.gen.path || S(cpm, a.id) == null) continue;
    const z = a.gen.path.find(x => pos.has(x));
    if (z == null || !where.every(w => a.gen.path.includes(w))) continue;
    if (!lines.has(a.gen.meth)) lines.set(a.gen.meth, { meth: a.gen.meth, name: a.gen.meth, colour: PALETTE[lines.size % PALETTE.length], pts: [] });
    lines.get(a.gen.meth).pts.push({ zone: z, i: pos.get(z), id: a.id, start: S(cpm, a.id), finish: F(cpm, a.id) });
  }
  for (const l of lines.values()) l.pts.sort((x, y) => x.i - y.i || x.start - y.start);
  return { axis: zoneSet.items.map(z => ({ id: z.id, name: z.name })), lines: [...lines.values()] };
}

function fieldOf(project, a, f, ctx) {
  if (f === 'month') return null; // split by month, below
  if (f === 'meth') return (ctx.names.get(a.id) || {}).meth || '(manual)';
  if (f.startsWith('zone:')) return ((ctx.names.get(a.id) || {}).zones || [])[+f.slice(5)] || '(none)';
  if (f === 'wbs') return a.wbs || '(none)';
  if (f.startsWith('uf:')) { const v = ((ctx.uf.values || {})[a.id] || {})[f.slice(3)] ?? (a.uf || {})[f.slice(3)]; return v == null || v === '' ? '(none)' : String(v); }
  return '';
}

export function lookahead(project, cpm, { from, to, groupBy = [], startISO = '2024-07-15', lib = {} }) {
  const ctx = { names: genNames(project, lib), uf: extOf(project) }, parts = [];
  const cal = (a) => project.calendars[a.cal || project.defaultCal];
  for (const a of project.activities || []) {
    const es = S(cpm, a.id), ef = F(cpm, a.id);
    if (es == null || ef == null || !(es < to && ef > from) || !(a.dur > 0)) continue;
    const c = cal(a), wd = (t) => wdBefore(c, t), dur = wd(ef) - wd(es);
    if (!(dur > 0)) continue;
    const qty = a.gen ? +a.gen.qty || 0 : +a.volume || 0, cost = a.gen ? +a.gen.cost || 0 : 0;
    // cut the overlap at month starts when grouping by month, so a task across two months counts in both
    const cuts = [Math.max(es, from)];
    if (groupBy.includes('month')) for (let t = cuts[0] + 1; t < Math.min(ef, to); t++) if (isoOf(startISO, t).endsWith('-01')) cuts.push(t);
    cuts.push(Math.min(ef, to));
    for (let k = 0; k + 1 < cuts.length; k++) {
      const share = (wd(cuts[k + 1]) - wd(cuts[k])) / dur;
      if (!(share > 0)) continue;
      parts.push({ a, month: isoOf(startISO, cuts[k]).slice(0, 7), qty: qty * share, cost: cost * share, full: share >= 1 - 1e-9, start: isoOf(startISO, es), finish: isoOf(startISO, Math.max(es, ef - 1)) });
    }
  }
  const group = (list, fields) => {
    if (!fields.length) return { tasks: list.map(p => ({ id: p.a.id, name: p.a.name, start: p.start, finish: p.finish, qty: p.qty, qtyAll: p.a.gen ? +p.a.gen.qty || 0 : +p.a.volume || 0, full: p.full, cost: p.cost })) };
    const [f, ...rest] = fields, by = new Map();
    for (const p of list) { const k = f === 'month' ? p.month : fieldOf(project, p.a, f, ctx); if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
    return { groups: [...by.entries()].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map(([key, l]) => ({ key, field: f, cost: l.reduce((t, p) => t + p.cost, 0), ...group(l, rest) })) };
  };
  return { ...group(parts, groupBy), total: parts.reduce((t, p) => t + p.cost, 0), n: new Set(parts.map(p => p.a.id)).size };
}

export function lookaheadRows(res) {
  const out = [['Group', 'Task', 'Start', 'Finish', 'Qty in period', 'Qty', 'Cost in period']];
  const walk = (node, path) => {
    for (const g of node.groups || []) { out.push([[...path, g.key].join(' / '), '', '', '', '', '', Math.round(g.cost * 100) / 100]); walk(g, [...path, g.key]); }
    for (const t of node.tasks || []) out.push([path.join(' / '), t.name, t.start, t.finish, Math.round(t.qty * 100) / 100, t.qtyAll, Math.round(t.cost * 100) / 100]);
  };
  walk(res, []);
  return out;
}

export function bulkSet(project, ids, code, value, { name = code, type = 'text' } = {}) {
  let p = project;
  const ext = extOf(p), def = ext.fields.find(f => f.code === code);
  if (!def) p = saveField(p, { code, name, type, options: type === 'enum' ? [{ value: String(value), label: String(value) }] : [] });
  else if (def.type === 'enum' && !(def.options || []).some(o => String(o.value) === String(value))) p = saveField(p, { ...def, options: [...(def.options || []), { value: String(value), label: String(value) }] }, code);
  for (const id of ids) p = setUserValue(p, id, code, String(value));
  return p;
}

export function withGenCodes(project, lib = {}) {
  const names = genNames(project, lib), f16 = (project.ext && project.ext.F16) || {}, codes = { ...(f16.codes || {}) };
  for (const [id, n] of names) codes[id] = { ...(codes[id] || {}), ZONE: n.zone, METH: n.meth };
  const activities = project.activities.map(a => (a.gen && a.gen.key ? { ...a, uf: { ...(a.uf || {}), GENKEY: a.gen.key } } : a));
  return { ...project, activities, ext: { ...(project.ext || {}), F16: { ...f16, codes } } };
}

export function biTables(project, cpm, lib = {}, { startISO = '2024-07-15' } = {}) {
  const names = genNames(project, lib), acts = (project.activities || []).filter(a => S(cpm, a.id) != null);
  const tasks = [['Id', 'Task', 'Zone path', 'Methodology item', 'Qty', 'Cost', 'Start', 'Finish', 'gen_key'],
    ...acts.map(a => { const n = names.get(a.id) || {}; return [a.id, a.name, n.zone || '', n.meth || '', a.gen ? a.gen.qty : a.volume ?? '', a.gen ? a.gen.cost : 0, isoOf(startISO, S(cpm, a.id)), isoOf(startISO, Math.max(S(cpm, a.id), F(cpm, a.id) - 1)), a.gen ? a.gen.key : '']; })];
  const byZone = new Map();
  for (const a of acts) { const z = (names.get(a.id) || {}).zone; if (!z) continue; byZone.set(z, (byZone.get(z) || 0) + (+a.gen.cost || 0)); }
  const months = new Map();
  for (const a of acts) { if (!a.gen || !(a.dur > 0)) continue; const r = lookahead({ ...project, activities: [a] }, cpm, { from: S(cpm, a.id), to: F(cpm, a.id), groupBy: ['month'], startISO, lib });
    for (const g of r.groups || []) months.set(g.key, (months.get(g.key) || 0) + g.cost); }
  let cum = 0;
  const pv = [['Month', 'Planned value', 'Cumulative'], ...[...months.entries()].sort().map(([m, v]) => { cum += v; return [m, Math.round(v * 100) / 100, Math.round(cum * 100) / 100]; })];
  return [{ name: 'Tasks', rows: tasks }, { name: 'Cost by zone', rows: [['Zone path', 'Cost'], ...[...byZone.entries()].map(([z, c]) => [z, Math.round(c * 100) / 100])] }, { name: 'Planned value by month', rows: pv }];
}
