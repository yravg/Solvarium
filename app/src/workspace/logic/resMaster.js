// Resource master data (F17): the resource table of the plan on screen, resource properties (name, type, calendar, decimal quantity, cost per hour per
// component, flags use-in-scheduling / peak / aggregate, notify), flag-effect previews, resource centres with simple-sum limits, centres from P6 resource
// codes. Pure; every writer returns a new project ({ project }) or { error }. Where each value lives: workspace/logic/resModel.js (header).
import { srcOf, extOf, withExt, readResources, readAssignments, rollup, hoursPerDay, num, str, round6, activityHours } from './resModel.js';
import { resourceTypeToP6 } from './parityResCal.ts';
import { spiderFingerprint, spiderResourceFingerprint } from '../../io/spider.js';
import { loadingModel, sumGroup } from './loading.js';
import { availabilityFn } from './periods.js';
import { bookingsOf } from './plan.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const fresh = (p) => !!srcOf(p) && p.spiderFp !== undefined && p.spiderFp === spiderFingerprint(p) && p.spiderFpR === spiderResourceFingerprint(p);
const stamp = (p, was) => { if (was) { p.spiderFp = spiderFingerprint(p); p.spiderFpR = spiderResourceFingerprint(p); } return p; };
const f17 = (p) => clone(extOf(p, 'F17') || { v: 1 });

// ------------------------------------------------------------------------------------------------------------ the table
/**
 * One row per resource for the plan on screen (Spider shot 38): quantity, total cost, duration hours (days with the resource at work x hours per day),
 * number of workers (the peak units booked), volume remaining / actual (resource-hours, by progress), actual duration days, start, finish.
 *   plan { usage, S, F, makespan, day0 } (workspace/logic/plan.js usageOf)   assignments = readAssignments(project)
 * Also NumPlan / NumFact (the file's), WorkLoadAvailability (workloadAvail: the available quantity x the resource calendar's hours over the plan's working days) and
 * Quantity [Deficit] (deficit: the largest shortfall of the loading, 0 on a levelled plan). ASSUMED: the docs name WorkLoadAvailability without a formula; the plan window is day 0 to its finish.
 */
export function resourceTable(project, assignments, plan) {
  const res = readResources(project), roll = rollup(project, assignments.rows), hpd = hoursPerDay(project, project.defaultCal);
  const dd = project.dataDate | 0, byAct = new Map(project.activities.map(a => [a.id, a]));
  const avail = plan ? availabilityFn(project, plan.day0, plan) : undefined, lm = plan ? loadingModel({ project, resources: res, usage: plan.usage || {}, S: plan.S, F: plan.F, makespan: plan.makespan, avail }) : null;
  // remaining fraction of an activity's work: not started 1, active remain / dur, complete 0 (the engine's status model)
  const remFrac = (a) => (!a ? 1 : a.status === 'Complete' ? 0 : a.status === 'Active' && a.dur > 0 ? Math.max(0, Math.min(1, (a.remain ?? a.dur) / a.dur)) : 1);
  return res.map(r => {
    const u = (plan && plan.usage && plan.usage[r.id]) || [], span = plan ? plan.makespan + 1 : 0;
    let days = 0, peak = 0, first = null, last = null, actDays = 0;
    for (let t = 0; t <= span; t++) { const v = u[t] || 0; if (v > 0) { days++; if (v > peak) peak = v; if (first == null) first = t; last = t; if (t < dd) actDays++; } }
    const own = roll.byRes.get(r.id) || { hours: 0, cost: 0 };
    let rem = 0;
    for (const row of assignments.rows) {
      const parts = row.members ? row.members.filter(m => m.res === r.id).map(m => m.hours) : row.code === r.id ? [row.hours] : [];
      for (const h of parts) rem += h * remFrac(byAct.get(row.act));
    }
    let wl = null;
    if (plan) {
      const cal = (project.calendars && (project.calendars[r.calendar] || project.calendars[project.defaultCal])) || null, h = hoursPerDay(project, r.calendar || project.defaultCal);
      wl = 0; for (let t = 0; t < plan.makespan; t++) if (!cal || cal.isWork[t]) wl += (avail ? avail(r, t) : r.cap) * h;
    }
    return { numPlan: r.numPlan, numFact: r.numFact, workloadAvail: wl == null ? null : round6(wl), deficit: lm ? round6(lm.res.find(x => x.id === r.id).maxDeficit) : null, id: r.id, name: r.name, color: r.color, flags: { use: r.use, peak: r.peak, aggregate: r.aggregate }, type: r.type, pool: r.pool, qty: r.cap, cost: own.cost, perHour: r.perHour, durHours: days * hpd, workers: peak, volRemaining: rem, volActual: own.hours - rem, durDaysActual: actDays, start: first, finish: last };
  });
}

// ------------------------------------------------------------------------------------------------------------ pool filter, columns, export
/** The pool types of the board's example (people, machines, equipment, services); any other pool code a project uses is listed after them. */
export const POOL_TYPES = ['MO', 'MAQ', 'EQP', 'SRV'];
export const POOL_NONE = '(none)'; // filter value for resources that have no pool
/** The table's twelve columns in order, and the two extra ones the chooser can add (pool and type are shown inside the name cell by default). */
export const TABLE_COLUMNS = ['code', 'name', 'flags', 'qty', 'cost', 'dur', 'workers', 'vol_rem', 'vol_act', 'days_act', 'start', 'finish'];
const NEW_COLUMNS = ['num_plan', 'num_fact', 'wl_avail', 'deficit']; // NumPlan, NumFact, WorkLoadAvailability, Quantity [Deficit]
export const EXTRA_COLUMNS = ['pool', 'type', ...NEW_COLUMNS];
export const ALL_COLUMNS = [...TABLE_COLUMNS.slice(0, 2), 'pool', 'type', ...TABLE_COLUMNS.slice(2), ...NEW_COLUMNS];
const poolRank = (p) => { const i = POOL_TYPES.indexOf(p); return i < 0 ? POOL_TYPES.length : i; };
/** Pools in use: [{ pool, n }], the standard types first (even at 0), then the others by name, then '' (no pool) when some resource has none. */
export function poolsOf(table) {
  const n = new Map(POOL_TYPES.map(p => [p, 0]));
  for (const r of table) n.set(r.pool || '', (n.get(r.pool || '') || 0) + 1);
  const rest = [...n.keys()].filter(k => !POOL_TYPES.includes(k) && k !== '').sort();
  return [...POOL_TYPES, ...rest, ...(n.has('') ? [''] : [])].map(pool => ({ pool, n: n.get(pool) }));
}
/** The rows the toolbar shows: type chip (all, labour, nonlabour, nouse, nopeak), pool ('' / undefined = any) and the search text (code, name, pool). */
export function filterResourceTable(table, { filter = 'all', pool, q = '' } = {}) {
  return table.filter(r => (filter === 'all' || (filter === 'labour' && r.type === 'labour') || (filter === 'nonlabour' && r.type !== 'labour') || (filter === 'nouse' && !r.flags.use) || (filter === 'nopeak' && !r.flags.peak))
    && (!pool || (pool === POOL_NONE ? !r.pool : r.pool === pool)) && (!q || (r.id + ' ' + r.name + ' ' + (r.pool || '')).toLowerCase().includes(q.toLowerCase())));
}
/** Group by pool (standard order, then others, then no pool): [{ pool, rows, qty, cost }]. */
export function groupByPool(rows) {
  const m = new Map();
  for (const r of rows) { const k = r.pool || ''; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return [...m.entries()].sort((a, b) => (a[0] === '' ? 1 : b[0] === '' ? -1 : poolRank(a[0]) - poolRank(b[0]) || (a[0] < b[0] ? -1 : 1)))
    .map(([pool, rs]) => ({ pool, rows: rs, qty: rs.reduce((s, r) => s + r.qty, 0), cost: rs.reduce((s, r) => s + r.cost, 0) }));
}
/** Columns the chooser keeps: a saved list (or null = the default twelve) cut to known keys, in table order; code and name always stay. */
export function visibleColumns(saved) {
  if (!Array.isArray(saved)) return TABLE_COLUMNS.slice();
  const keep = new Set([...saved, 'code', 'name']);
  return ALL_COLUMNS.filter(k => keep.has(k));
}
/** The table as { title, cols: [label], rows } for tableToXlsx / tableToCsv: only the chosen columns of the rows given; dates through fmtDate. */
export function tableForExport(rows, cols, label, fmtDate) {
  const val = { code: r => r.id, name: r => r.name, pool: r => r.pool || '', type: r => r.type, flags: r => ['use', 'peak', 'aggregate'].map((k, i) => (r.flags[k] ? 'SPA'[i] : '-')).join(''), qty: r => r.qty, cost: r => r.cost, dur: r => r.durHours, workers: r => r.workers,
    num_plan: r => r.numPlan, num_fact: r => (r.numFact == null ? '' : r.numFact), wl_avail: r => (r.workloadAvail == null ? '' : r.workloadAvail), deficit: r => (r.deficit == null ? '' : r.deficit),
    vol_rem: r => r.volRemaining, vol_act: r => r.volActual, days_act: r => r.durDaysActual, start: r => (r.start == null ? '' : fmtDate(r.start)), finish: r => (r.finish == null ? '' : fmtDate(r.finish)) };
  const use = cols.filter(k => val[k]);
  return { title: 'Resources', cols: use.map(label), rows: rows.map(r => use.map(k => val[k](r))) };
}

// ------------------------------------------------------------------------------------------------------------ properties
export const RES_TYPES = ['labour', 'nonlabour', 'material'];
/**
 * Change one resource. patch: { name, cap (decimal), calendar ('' clears), use, type, pool, peak, aggregate, notify, email, costs: [{ comp, perHour }] }.
 * -> { project } | { error: 'unknown' | 'name' | 'cap' | 'fraction' | 'calendar' | 'type' | 'costs' | 'email' }
 * The day grid keeps whole units (cap) and the cost per day (rate = sum of the components x hours per day); the Spider source keeps the decimal Number.
 */
export function setResource(project, rid, patch) {
  const r0 = project.resources.find(r => r.id === rid);
  if (!r0) return { error: 'unknown' };
  if (patch.name !== undefined && !str(patch.name).trim()) return { error: 'name' };
  if (patch.cap !== undefined && !(Number.isFinite(patch.cap) && patch.cap > 0)) return { error: 'cap' };
  if (patch.type !== undefined && !RES_TYPES.includes(patch.type)) return { error: 'type' };
  if (patch.overtimeRate !== undefined && patch.overtimeRate !== '' && patch.overtimeRate !== null && !(Number.isFinite(+patch.overtimeRate) && +patch.overtimeRate >= 0)) return { error: 'costs' };
  if (patch.email !== undefined && patch.email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(patch.email))) return { error: 'email' };
  if (patch.costs !== undefined && !(Array.isArray(patch.costs) && patch.costs.every(c => str(c.comp).trim() && Number.isFinite(+c.perHour) && +c.perHour >= 0))) return { error: 'costs' };
  const src = srcOf(project), was = fresh(project), row = src && (src.resources || []).find(x => str(x.Code) === rid);
  if (patch.calendar !== undefined && patch.calendar !== '' && src && !(src.calendars || []).some(c => str(c.Code) === patch.calendar)) return { error: 'calendar' };
  if (patch.calendar !== undefined && patch.calendar !== '' && !src && project.calendars && !project.calendars[patch.calendar]) return { error: 'calendar' };
  if (!src && patch.cap !== undefined && !Number.isInteger(patch.cap)) return { error: 'fraction' };
  let next = { ...project };
  let s = null;
  if (src && row) s = clone(src);
  const srow = s && s.resources.find(x => str(x.Code) === rid);
  if (patch.name !== undefined) { next.resources = next.resources.map(r => (r.id === rid ? { ...r, name: str(patch.name).trim() } : r)); if (srow) srow.Name = str(patch.name).trim(); }
  if (patch.type !== undefined) { next.resources = next.resources.map(r => (r.id === rid ? { ...r, type: resourceTypeToP6(patch.type) } : r)); }
  if (patch.calendar !== undefined) { next.resources = next.resources.map(r => { if (r.id !== rid) return r; const nr = { ...r }; if (patch.calendar === '') delete nr.cal; else nr.cal = patch.calendar; return nr; }); }
  if (patch.overtimeRate !== undefined) {
    const ot = patch.overtimeRate === '' || patch.overtimeRate === null ? 0 : round6(+patch.overtimeRate);
    next.resources = next.resources.map(r => { if (r.id !== rid) return r; const nr = { ...r }; if (ot > 0) nr.overtimeRate = ot; else delete nr.overtimeRate; return nr; });
  }
  if (patch.cap !== undefined) {
    const cap = Math.max(1, Math.round(patch.cap)); // the importer's mirror
    next.resources = next.resources.map(r => (r.id === rid ? { ...r, cap } : r));
    if (srow) { srow.Number = String(round6(patch.cap)); srow.NumPlan = srow.Number; }
  }
  if (srow && patch.use !== undefined) srow.f_UseInSched = patch.use ? 'Yes' : 'No';
  if (srow && patch.calendar !== undefined) { if (patch.calendar === '') delete srow.Calen; else srow.Calen = patch.calendar; }
  if (s) { next.spiderSource = s; }
  // data the engines do not read stays on the project
  const x = f17(next), e = { ...((x.res || {})[rid] || {}) };
  for (const f of ['type', 'pool', 'notify', 'email']) if (patch[f] !== undefined) { if (patch[f] === '' || patch[f] == null) delete e[f]; else e[f] = patch[f]; }
  if (patch.overtimeRate !== undefined) { const ot = patch.overtimeRate === '' || patch.overtimeRate === null ? 0 : round6(+patch.overtimeRate); if (ot > 0) e.overtimeRate = ot; else delete e.overtimeRate; }
  for (const f of ['peak', 'aggregate']) if (patch[f] !== undefined) { if (patch[f]) delete e[f]; else e[f] = false; } // default on: only "off" is stored
  if (!srow) { if (patch.use !== undefined) { if (patch.use) delete e.use; else e.use = false; } if (patch.calendar !== undefined) { if (patch.calendar === '') delete e.calendar; else e.calendar = patch.calendar; } }
  if (patch.costs !== undefined) {
    e.costs = patch.costs.map(c => ({ comp: str(c.comp).trim(), perHour: round6(+c.perHour) }));
    const cal = (srow ? str(srow.Calen) : e.calendar) || project.defaultCal, hpd = hoursPerDay(project, cal);
    const rate = +(e.costs.reduce((a, c) => a + c.perHour, 0) * hpd).toFixed(2);
    next.resources = next.resources.map(r => (r.id === rid ? { ...r, rate } : r));
  }
  x.res = { ...(x.res || {}), [rid]: e }; if (!Object.keys(e).length) delete x.res[rid];
  next = withExt(next, 'F17', x);
  return { project: stamp(next, was) };
}

/** add a resource (code unique, name, quantity, cost per hour, optional type / overtimeRate / calendar) -> { project } | { error: ... } */
export function addResource(project, { id, name, cap = 1, perHour = 0, overtimeRate = 0, type = 'labour', calendar = '', color }) {
  const code = str(id).trim();
  if (!/^[A-Za-z0-9_.-]{1,16}$/.test(code)) return { error: 'code' };
  if (project.resources.some(r => r.id === code)) return { error: 'exists' };
  if (!str(name).trim()) return { error: 'name' };
  if (!(cap > 0)) return { error: 'cap' };
  if (!RES_TYPES.includes(type)) return { error: 'type' };
  if (overtimeRate != null && !(Number.isFinite(+overtimeRate) && +overtimeRate >= 0)) return { error: 'costs' };
  const src = srcOf(project);
  if (!src && !Number.isInteger(cap)) return { error: 'fraction' };
  if (calendar && !src && project.calendars && !project.calendars[calendar]) return { error: 'calendar' };
  const was = fresh(project), hpd = hoursPerDay(project, calendar || project.defaultCal), palette = ['#3E7CB1', '#2F6B4F', '#C88A2D', '#7D5BA6', '#B5473A', '#3A8F8A', '#8A6D3B', '#5B6FA6'];
  const ot = overtimeRate ? round6(+overtimeRate) : 0;
  const rec = {
    id: code, name: str(name).trim(), cap: Math.max(1, Math.round(cap)), rate: +(perHour * hpd).toFixed(2),
    type: resourceTypeToP6(type), color: color || palette[project.resources.length % palette.length],
    ...(calendar ? { cal: calendar } : {}),
    ...(ot > 0 ? { overtimeRate: ot } : {}),
  };
  let next = { ...project, resources: [...project.resources, rec] };
  if (src) { const s = clone(src); (s.resources = s.resources || []).push({ Code: code, Name: str(name).trim(), Number: String(round6(cap)), NumPlan: String(round6(cap)), ...(calendar ? { Calen: calendar } : {}) }); next.spiderSource = s; }
  const meta = {};
  if (perHour) meta.costs = [{ comp: 'Hire', perHour: round6(perHour) }];
  if (type && type !== 'labour') meta.type = type;
  if (calendar && !src) meta.calendar = calendar;
  if (ot > 0) meta.overtimeRate = ot;
  if (Object.keys(meta).length) { const x = f17(next); x.res = { ...(x.res || {}), [code]: meta }; next = withExt(next, 'F17', x); }
  return { project: stamp(next, was) };
}

/** remove a resource: refused while it has assignments unless { withAssignments: true } (then they go too). -> { project } | { error: 'in-use', n } */
export function removeResource(project, rid, { withAssignments = false } = {}) {
  if (!project.resources.some(r => r.id === rid)) return { error: 'unknown' };
  const rows = readAssignments(project).rows.filter(r => r.code === rid || (r.members && r.members.some(m => m.code === rid)));
  if (rows.length && !withAssignments) return { error: 'in-use', n: rows.length };
  const src = srcOf(project), was = fresh(project);
  let next = { ...project, resources: project.resources.filter(r => r.id !== rid), activities: project.activities.map(a => { if (!(a.req && rid in a.req)) return a; const req = { ...a.req }; delete req[rid]; return { ...a, req }; }) };
  if (src) {
    const s = clone(src);
    s.resources = (s.resources || []).filter(r => str(r.Code) !== rid);
    s.assigns = (s.assigns || []).filter(r => str(r.ResCode) !== rid);
    next.spiderSource = s;
  }
  const x = f17(next);
  if (x.res) delete x.res[rid];
  if (x.centres) x.centres = x.centres.map(c => ({ ...c, members: c.members.filter(m => m !== rid) }));
  const x11 = clone(extOf(next, 'F11') || { v: 1 });
  if (x11.asg) for (const k of Object.keys(x11.asg)) if (k.endsWith('|r|' + rid)) delete x11.asg[k];
  next = withExt(withExt(next, 'F17', x), 'F11', x11);
  return { project: stamp(next, was) };
}

// ------------------------------------------------------------------------------------------------------------ flag effects (preview before applying)
/**
 * What switching a flag does, computed on a copy before anything is written.
 *   flag 'use'       Spider levelling: the resource is not levelled (unlimited) but still priced -> { kind: 'use', cost (unchanged), levelled: { before, after } finish in working hours } (null without a Spider source)
 *   flag 'peak'      overloaded res-days of the plan with and without the resource in the report
 *   flag 'aggregate' the centre sums with and without the resource
 * plan = { usage, S, F, makespan, day0 } of the plan shown. -> { flag, rid, before, after, ... }
 */
export function flagPreview(project, rid, flag, plan, { runLevel = null } = {}) {
  const res = readResources(project), r = res.find(x => x.id === rid);
  if (!r || !plan) return null;
  const A = readAssignments(project), bk = bookingsOf(A.rows), cost = (rollup(project, A.rows).byRes.get(rid) || { cost: 0 }).cost;
  const model = (rs) => loadingModel({ project, resources: rs, usage: plan.usage, S: plan.S, F: plan.F, makespan: plan.makespan, bookings: bk, day0: plan.day0 });
  if (flag === 'peak') {
    const before = model(res).totals, after = model(res.map(x => (x.id === rid ? { ...x, peak: false } : x))).totals;
    const mine = model(res).res.find(x => x.id === rid);
    return { flag, rid, before: before.resDays, after: after.resDays, left: mine ? mine.overDays : 0, cost };
  }
  if (flag === 'aggregate') {
    const cs = ((extOf(project, 'F17') || {}).centres || []).filter(c => c.members.includes(rid));
    const m = model(res);
    return { flag, rid, centres: cs.map(c => { const rows = m.res.filter(x => c.members.includes(x.id)); return { id: c.id, name: c.name, before: sumGroup(rows, c.limit ?? null).peak, after: sumGroup(rows.filter(x => x.id !== rid), c.limit ?? null).peak, limit: c.limit ?? null }; }), cost };
  }
  if (flag === 'use') {
    if (!srcOf(project) || !runLevel) return { flag, rid, cost, levelled: null };
    const off = setResource(project, rid, { use: false }).project;
    const a = runLevel(project), b = runLevel(off), lev = (x, y) => (x && y && x.ok !== false && y.ok !== false ? { before: x.workingH, after: y.workingH } : null);
    // NFR-003: a runLevel that answers with a promise (spiderDragPool.js levelAsync, from 2,000 activities) gives a promise of the same line
    return { flag, rid, cost, levelled: a && typeof a.then === 'function' ? Promise.all([a, b]).then(([x, y]) => lev(x, y)) : lev(a, b) };
  }
  return null;
}

// ------------------------------------------------------------------------------------------------------------ centres
/** resource centres: [{ id, name, members: [resource ids], limit: simple-sum limit | null }] (ext.F17.centres) */
export function readCentres(project) { return ((extOf(project, 'F17') || {}).centres || []).map(c => ({ id: str(c.id), name: str(c.name), members: [...(c.members || [])], limit: c.limit == null || c.limit === '' ? null : num(c.limit), mode: 'sum', simpleSum: !!c.simpleSum, source: c.source || null })); }
export function setCentre(project, centre) {
  const id = str(centre.id).trim();
  if (!/^[A-Za-z0-9_.-]{1,16}$/.test(id)) return { error: 'code' };
  if (!str(centre.name).trim()) return { error: 'name' };
  const ids = new Set(project.resources.map(r => r.id));
  const members = [...new Set((centre.members || []).filter(m => ids.has(m)))];
  if (centre.limit != null && centre.limit !== '' && !(Number.isFinite(+centre.limit) && +centre.limit >= 0)) return { error: 'limit' };
  const x = f17(project), list = x.centres || [], rec = { id, name: str(centre.name).trim(), members, limit: centre.limit == null || centre.limit === '' ? null : +centre.limit, mode: 'sum', simpleSum: !!centre.simpleSum, ...(centre.source ? { source: centre.source } : {}) };
  x.centres = list.some(c => c.id === id) ? list.map(c => (c.id === id ? rec : c)) : [...list, rec];
  return { project: withExt(project, 'F17', x) };
}
/** Quantity [Scheduled] of a centre on one activity (help idh_dlgrescentprop): members assigned x number x load / 100. simpleSum = sum of each member's own
 *  maximum; otherwise the most that work at the same moment. `windows` { rid: [from, to) } says when a member works (default: the whole activity, so both agree). */
export function centreQuantity(centre, act, windows = {}) {
  const q = (centre.members || []).map(r => ({ r, v: num((act.req || {})[r]) * (((act.load || {})[r] ?? 100)) / 100 })).filter(x => x.v > 0);
  if (centre.simpleSum || !q.length) return q.reduce((s, x) => s + x.v, 0);
  const at = (t) => q.reduce((s, x) => { const w = windows[x.r]; return !w || (t >= w[0] && t < w[1]) ? s + x.v : s; }, 0);
  return Math.max(...[0, ...q.flatMap(x => windows[x.r] || [])].map(at));
}
export function removeCentre(project, id) {
  const x = f17(project); x.centres = (x.centres || []).filter(c => c.id !== id);
  return { project: withExt(project, 'F17', x) };
}
/** centre sum against its limit over a loading model: [{ id, name, members, limit, peak, over (res-days above), series, avail }] */
export function centreModel(project, model) {
  return readCentres(project).map(c => {
    const agg = new Map(readResources(project).map(r => [r.id, r.aggregate])), rows = model.res.filter(r => c.members.includes(r.id) && agg.get(r.id) !== false), g = sumGroup(rows, c.limit);
    return { ...c, peak: g.peak, over: g.overDays, series: g.series, avail: g.avail };
  });
}

/**
 * Centres from P6 resource codes (SP-05-09): every (code type, code value) becomes a centre named after the value, with the resources that carry it.
 * `tables` = the parsed XER tables ({ RCATTYPE, RCATVAL, RSRCRCAT }: rows of objects, io/xer.js parseXER(...).tables). Matching resources by the P6 id
 * the importer kept (resource.p6Id). -> [{ type, value, id, name, members }] (empty when the file has no resource codes)
 */
export function centresFromXer(project, tables) {
  const T = (n) => (tables && tables[n] && tables[n].rows) || [];
  const types = new Map(T('RCATTYPE').map(r => [str(r.rsrc_catg_type_id), str(r.rsrc_catg_type)]));
  const vals = new Map(T('RCATVAL').map(r => [str(r.rsrc_catg_id), { type: str(r.rsrc_catg_type_id), name: str(r.rsrc_catg_name || r.rsrc_catg_short_name), short: str(r.rsrc_catg_short_name) }]));
  const byP6 = new Map(project.resources.filter(r => r.p6Id != null).map(r => [str(r.p6Id), r.id]));
  const groups = new Map();
  for (const a of T('RSRCRCAT')) {
    const v = vals.get(str(a.rsrc_catg_id)), rid = byP6.get(str(a.rsrc_id));
    if (!v || !rid) continue;
    const k = str(a.rsrc_catg_id), g = groups.get(k) || { type: types.get(v.type) || v.type, value: v.name, short: v.short, members: [] };
    if (!g.members.includes(rid)) g.members.push(rid);
    groups.set(k, g);
  }
  return [...groups.values()].map(g => ({ type: g.type, value: g.value, id: (g.short || g.value).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 16) || 'C', name: g.value, members: g.members }));
}
