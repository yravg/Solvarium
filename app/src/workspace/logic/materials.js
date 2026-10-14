// Materials (F59: SP-05-12, SP-07-13, SP-07-17, SP-18-15, SP-18-18, SP-20-18, SP-AA-17; F68: SP-07-14/15/16, SP-11-23, SP-06-32 share the flows).
// A material has a unit and a price (with dated price periods); consumption and supply attach to activities, assignments, resources or
// phases as FIXED quantity, PER HOUR (hours of the object, resource-hour driven for an assignment / resource), PER VOLUME unit, or a
// PROFILE (a quantity at the start and at the finish). Negative consumption is supply (a hammock that supplies water at -30 L/h), and
// dated deliveries add supply. Balance(t) = opening stock + supply to day t - consumption to day t. Materials group in sets (kits) and
// centres. Everything is a pure function of the model and the schedule the screens show (ctx.cpm); nothing here changes a date.
//
//   material  { id, code, name, unit, type: 'consumable' | 'reusable' | 'supply', price, opening, flag }
//   entry     { id, mat, kind: 'activity' | 'assignment' | 'resource' | 'phase', obj, mode: 'fixed' | 'hour' | 'volume' | 'profile',
//               qty, rate, timing: 'even' | 'start' | 'finish', atStart, atFinish, volume }       mat may be a SET id (a kit: each member gets qty)
//   delivery  { id, mat, date, qty, ref }                                                          dated supply (a purchase order, a drop)
import { num, dayToIso, isoToDay, validIso, actDays, sliceShares, hpdOf, phaseOf, runs, activityVolume, r2, bucketOf } from './ctx.js';

export const MODES = ['fixed', 'hour', 'volume', 'profile'];
export const TYPES = ['consumable', 'reusable', 'supply'];
export const TIMINGS = ['even', 'start', 'finish'];
export const KINDS = ['activity', 'assignment', 'resource', 'phase'];

export const emptyMaterials = () => ({ v: 1, materials: [], sets: [], centres: [], prices: {}, entries: [], deliveries: [], actuals: [], budgets: {}, constrained: false, applied: [], seq: 0 });
export function normalizeMaterials(raw) {
  if (!raw || typeof raw !== 'object') return emptyMaterials();
  const m = { ...emptyMaterials(), ...raw };
  m.materials = (raw.materials || []).map(x => ({ type: 'consumable', price: 0, opening: 0, flag: '', unit: 'pcs', ...x }));
  m.entries = (raw.entries || []).map(e => ({ kind: 'activity', mode: 'fixed', qty: 0, rate: 0, timing: 'even', atStart: 0, atFinish: 0, volume: null, ...e }));
  for (const k of ['sets', 'centres', 'deliveries', 'actuals', 'applied']) m[k] = raw[k] || [];
  m.prices = raw.prices || {}; m.budgets = raw.budgets || {};
  return m;
}

/** G-01 Error state: can the stored material rows be read at all? (a non-list `materials` / `entries` is invalid; the Gantt then stays on Activities) */
export function materialsReadable(raw) {
  try { normalizeMaterials(raw); return true; } catch { return false; }
}

// ---------------------------------------------------------------- edits (immutable)
const nid = (m, p) => { let n = (m.seq || 0) + 1; const used = new Set([...m.materials, ...m.sets, ...m.centres, ...m.entries, ...m.deliveries, ...m.actuals].map(x => x.id)); while (used.has(p + n)) n++; return { id: p + n, seq: n }; };
export function addMaterial(model, patch = {}) {
  const { id, seq } = nid(model, 'M'), code = patch.code || id;
  if (model.materials.some(x => x.code.toLowerCase() === String(code).toLowerCase())) return { ok: false, error: 'material code ' + code + ' is already used' };
  if (!(patch.name || code)) return { ok: false, error: 'a material needs a name' };
  const mat = { id, code, name: patch.name || code, unit: 'pcs', type: 'consumable', price: 0, opening: 0, flag: '', ...patch, id, code };
  if (!TYPES.includes(mat.type)) return { ok: false, error: 'type must be one of ' + TYPES.join(', ') };
  return { ok: true, id, model: { ...model, seq, materials: [...model.materials, mat] } };
}
export function updateMaterial(model, id, patch) {
  const cur = model.materials.find(x => x.id === id); if (!cur) return { ok: false, error: 'no material ' + id };
  if ('code' in patch && model.materials.some(x => x.id !== id && x.code.toLowerCase() === String(patch.code).toLowerCase())) return { ok: false, error: 'material code ' + patch.code + ' is already used' };
  if ('type' in patch && !TYPES.includes(patch.type)) return { ok: false, error: 'type must be one of ' + TYPES.join(', ') };
  return { ok: true, model: { ...model, materials: model.materials.map(x => (x.id === id ? { ...x, ...patch } : x)) } };
}
export function removeMaterial(model, id) {
  const prices = { ...model.prices }; delete prices[id]; const budgets = { ...model.budgets }; delete budgets[id];
  const drop = (g) => ({ ...g, members: (g.members || []).filter(x => x !== id) });
  return { ...model, materials: model.materials.filter(x => x.id !== id), entries: model.entries.filter(e => e.mat !== id), deliveries: model.deliveries.filter(d => d.mat !== id),
    actuals: model.actuals.filter(a => a.mat !== id), sets: model.sets.map(drop), centres: model.centres.map(drop), prices, budgets };
}
// T-02 mock wording for a duplicate set code (the same pattern as the activity code check); centres keep the old text.
const dup = (key, code) => (key === 'sets' ? 'Code ' + code + ' is already used by another set.' : 'code ' + code + ' is already used');
const grp = (key, p) => ({
  add(model, patch = {}) { const { id, seq } = nid(model, p), code = patch.code || id; if (model[key].some(x => x.code.toLowerCase() === String(code).toLowerCase())) return { ok: false, error: dup(key, code) }; return { ok: true, id, model: { ...model, seq, [key]: [...model[key], { name: code, members: [], ...patch, id, code }] } }; },
  update(model, id, patch) { if (!model[key].some(x => x.id === id)) return { ok: false, error: 'not found: ' + id }; if ('code' in patch && model[key].some(x => x.id !== id && x.code.toLowerCase() === String(patch.code).toLowerCase())) return { ok: false, error: dup(key, patch.code) }; return { ok: true, model: { ...model, [key]: model[key].map(x => (x.id === id ? { ...x, ...patch } : x)) } }; },
  remove(model, id) { return { ...model, [key]: model[key].filter(x => x.id !== id), entries: key === 'sets' ? model.entries.filter(e => e.mat !== id) : model.entries }; },
});
export const sets = grp('sets', 'S'), centres = grp('centres', 'G');
/** Put a material in a set / centre (a material is in at most one centre; any number of sets). */
export function setMember(model, key, groupId, matId, on) {
  const g = model[key].map(x => {
    if (x.id === groupId) { const s = new Set(x.members || []); on ? s.add(matId) : s.delete(matId); return { ...x, members: [...s] }; }
    if (key === 'centres' && on) return { ...x, members: (x.members || []).filter(y => y !== matId) };
    return x;
  });
  return { ...model, [key]: g };
}

export function addEntry(model, e) {
  const isSet = model.sets.some(s => s.id === e.mat);
  if (!isSet && !model.materials.some(x => x.id === e.mat)) return { ok: false, error: 'no material ' + e.mat };
  if (e.kind && !KINDS.includes(e.kind)) return { ok: false, error: 'kind must be one of ' + KINDS.join(', ') };
  if (e.mode && !MODES.includes(e.mode)) return { ok: false, error: 'mode must be one of ' + MODES.join(', ') };
  for (const k of ['qty', 'rate', 'atStart', 'atFinish']) if (e[k] != null && e[k] !== '' && !isFinite(+e[k])) return { ok: false, error: k + ' must be a number' };
  const { id, seq } = nid(model, 'N');
  return { ok: true, id, model: { ...model, seq, entries: [...model.entries, { id, kind: 'activity', mode: 'fixed', qty: 0, rate: 0, timing: 'even', atStart: 0, atFinish: 0, volume: null, obj: '', ...e }] } };
}
export function updateEntry(model, id, patch) {
  if (!model.entries.some(e => e.id === id)) return { ok: false, error: 'no entry ' + id };
  for (const k of ['qty', 'rate', 'atStart', 'atFinish']) if (k in patch && patch[k] !== '' && !isFinite(+patch[k])) return { ok: false, error: k + ' must be a number' };
  return { ok: true, model: { ...model, entries: model.entries.map(e => (e.id === id ? { ...e, ...patch } : e)) } };
}
export const removeEntry = (model, id) => ({ ...model, entries: model.entries.filter(e => e.id !== id) });

export function addDelivery(model, d) {
  if (!model.materials.some(x => x.id === d.mat)) return { ok: false, error: 'no material ' + d.mat };
  if (!validIso(d.date)) return { ok: false, error: 'a delivery needs a valid date (YYYY-MM-DD)' };
  if (!isFinite(+d.qty) || !(+d.qty > 0)) return { ok: false, error: 'a delivery needs a quantity above zero' };
  const { id, seq } = nid(model, 'D');
  return { ok: true, id, model: { ...model, seq, deliveries: [...model.deliveries, { id, ref: '', ...d, qty: +d.qty }] } };
}
export const removeDelivery = (model, id) => ({ ...model, deliveries: model.deliveries.filter(d => d.id !== id) });
export function updateDelivery(model, id, patch) {
  if (patch.date != null && !validIso(patch.date)) return { ok: false, error: 'a delivery needs a valid date (YYYY-MM-DD)' };
  if (patch.qty != null && !(+patch.qty > 0)) return { ok: false, error: 'a delivery needs a quantity above zero' };
  return { ok: true, model: { ...model, deliveries: model.deliveries.map(d => (d.id === id ? { ...d, ...patch, ...(patch.qty != null ? { qty: +patch.qty } : {}) } : d)) } };
}
/** Price periods of a material: [{ date, price }] from that date. */
export function setPrices(model, matId, periods) {
  for (const p of periods) { if (!validIso(p.date)) return { ok: false, error: 'a price period needs a valid start date' }; if (!isFinite(+p.price)) return { ok: false, error: 'a price period needs a price' }; }
  const next = { ...model.prices }; const clean = periods.map(p => ({ date: p.date, price: +p.price })).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (clean.length) next[matId] = clean; else delete next[matId];
  return { ok: true, model: { ...model, prices: next } };
}
export function priceAt(model, mat, t, startIso) {
  let p = num(mat.price); const ps = model.prices[mat.id]; if (!ps) return p;
  const iso = dayToIso(startIso, t);
  for (const x of ps) { if (x.date > iso) break; p = x.price; }
  return p;
}

// ---------------------------------------------------------------- events: where the quantities fall
// [{ mat, act, t, qty, entry, mode }], qty > 0 consumption, qty < 0 supply.
function entryTargets(ctx, e) {
  const proj = ctx.project, byId = ctx.byId;
  if (e.kind === 'activity') {
    const a = byId.get(e.obj); if (!a) return null;
    const hours = runs(ctx, a) ? hpdOf(ctx, a) : 0;
    return [{ act: a, sh: sliceShares(ctx, a), days: actDays(ctx, a), h: hours, vol: e.volume != null && e.volume !== '' ? +e.volume : activityVolume(ctx, a) }];
  }
  if (e.kind === 'assignment') {
    const [aid, rid] = String(e.obj).split('|'), a = byId.get(aid);
    if (!a || !(a.req && a.req[rid] > 0)) return null;
    return [{ act: a, sh: sliceShares(ctx, a), days: actDays(ctx, a), h: runs(ctx, a) ? hpdOf(ctx, a) * a.req[rid] : 0, vol: e.volume != null && e.volume !== '' ? +e.volume : activityVolume(ctx, a) }];
  }
  if (e.kind === 'resource') {
    if (!proj.resources.some(r => r.id === e.obj)) return null;
    return proj.activities.filter(a => a.req && a.req[e.obj] > 0 && runs(ctx, a)).map(a => ({ act: a, sh: sliceShares(ctx, a), days: actDays(ctx, a), h: hpdOf(ctx, a) * a.req[e.obj], vol: 0 }));
  }
  if (e.kind === 'phase') {
    const list = proj.activities.filter(a => phaseOf(a) === e.obj); if (!list.length) return null;
    return list.map(a => ({ act: a, sh: sliceShares(ctx, a), days: actDays(ctx, a), h: runs(ctx, a) ? hpdOf(ctx, a) : 0, vol: activityVolume(ctx, a) }));
  }
  return null;
}
// sh = sliceShares(ctx, a): the working time per day of a Spider plan, else null (equal days)
const place = (days, timing, sh) => (timing === 'start' ? [[days[0], 1]] : timing === 'finish' ? [[days[days.length - 1], 1]] : days.map((t, i) => [t, sh ? sh.w[i] : 1 / days.length]));

/** Quantity of a member per ONE unit of its set (a kit): set.qty[matId], default 1. ASSUMED: Spider matSetsCont carries a quantity per member; the field name and the default 1 are not documented. */
export const setQty = (set, matId) => { const q = set && set.qty ? Number(set.qty[matId]) : NaN; return Number.isFinite(q) ? q : 1; };
/** Replace a set's contents with [{ mat, qty }]: members and quantities together; a quantity must be a number above zero, a material may appear once. */
export function setContents(model, setId, items) {
  const cur = model.sets.find(x => x.id === setId); if (!cur) return { ok: false, error: 'not found: ' + setId };
  const members = [], qty = {};
  for (const it of items) {
    if (!model.materials.some(m => m.id === it.mat)) return { ok: false, error: 'no material ' + it.mat };
    if (members.includes(it.mat)) return { ok: false, error: 'material ' + it.mat + ' appears twice' };
    const q = Number(it.qty); if (it.qty === '' || !Number.isFinite(q) || !(q > 0)) return { ok: false, error: 'quantity per unit must be a number above zero' };
    members.push(it.mat); qty[it.mat] = q;
  }
  return { ok: true, model: { ...model, sets: model.sets.map(x => (x.id === setId ? { ...x, members, qty } : x)) } };
}

/** Members a material id stands for: the material itself, or every member of a set (a kit). */
export const membersOf = (model, id) => { const s = model.sets.find(x => x.id === id); return s ? s.members.slice() : [id]; };

export function entryEvents(model, ctx, e) {
  const tg = entryTargets(ctx, e); if (!tg) return [];
  const out = [], mats = membersOf(model, e.mat), kit = model.sets.find(x => x.id === e.mat);
  for (const g of tg) {
    if (!g.days.length) continue;
    const parts = [];   // [[t, qty]]
    if (e.mode === 'fixed') for (const [t, w] of place(g.days, e.timing, g.sh)) parts.push([t, num(e.qty) * w]);
    else if (e.mode === 'hour') g.days.forEach((t, i) => parts.push([t, num(e.rate) * (g.sh ? g.sh.h[i] * g.h / hpdOf(ctx, g.act) : g.h)]));
    else if (e.mode === 'volume') for (const [t, w] of place(g.days, e.timing, g.sh)) parts.push([t, num(e.rate) * g.vol * w]);
    else if (e.mode === 'profile') { parts.push([g.days[0], num(e.atStart)]); parts.push([g.days[g.days.length - 1], num(e.atFinish)]); }
    for (const [t, q] of parts) if (q !== 0) for (const m of mats) out.push({ mat: m, act: g.act.id, t, qty: kit ? q * setQty(kit, m) : q, entry: e.id, mode: e.mode });
  }
  return out;
}
export function deliveryEvents(model, ctx) {
  return model.deliveries.map(d => ({ mat: d.mat, act: null, t: isoToDay(ctx.startIso, d.date), qty: -num(d.qty), entry: d.id, mode: 'delivery', ref: d.ref }));
}
export function consumptionEvents(model, ctx) {
  const m = normalizeMaterials(model);
  const ev = [];
  for (const e of m.entries) ev.push(...entryEvents(m, ctx, e));
  ev.push(...deliveryEvents(m, ctx));
  return ev;
}

// ---------------------------------------------------------------- balance, summary, warnings
/** Step series of one material: [{ t, change, bal }] on the days something happens (supply before consumption within a day). */
export function balanceSteps(events, opening) {
  const byDay = new Map();
  for (const e of events) byDay.set(e.t, (byDay.get(e.t) || 0) + e.qty);
  let bal = num(opening); const out = [];
  for (const t of [...byDay.keys()].sort((a, b) => a - b)) { bal -= byDay.get(t); out.push({ t, change: -byDay.get(t), bal }); }
  return out;
}

/** One row per material: totals, cost plan, balance steps, lowest balance, the first day it goes negative and who causes it, and the Quantity [Deficit]
 *  = max(0, demand - available) over the whole plan (available = opening stock + supply); `min` is the worst moment (lowest balance). */
export function summarize(rawModel, ctx, events) {
  const model = normalizeMaterials(rawModel), ev = events || consumptionEvents(model, ctx);
  return model.materials.map(mat => {
    const mine = ev.filter(e => e.mat === mat.id);
    const cons = mine.filter(e => e.qty > 0), sup = mine.filter(e => e.qty < 0);
    const consumption = cons.reduce((s, e) => s + e.qty, 0), supply = -sup.reduce((s, e) => s + e.qty, 0);
    const cost = cons.reduce((s, e) => s + e.qty * priceAt(model, mat, e.t, ctx.startIso), 0);
    const steps = balanceSteps(mine, mat.opening);
    let min = num(mat.opening), minT = null, firstNeg = null;
    for (const s of steps) { if (s.bal < min) { min = s.bal; minT = s.t; } if (firstNeg == null && s.bal < -1e-9) firstNeg = s; }
    let cause = null;
    if (firstNeg) { // the activity consuming that day (largest), else the last consumer before it
      const day = cons.filter(e => e.t === firstNeg.t).sort((a, b) => b.qty - a.qty)[0] || cons.filter(e => e.t < firstNeg.t).sort((a, b) => b.t - a.t)[0];
      cause = day ? day.act : null;
    }
    const acts = [...new Set(cons.map(e => e.act).filter(Boolean))];
    return { mat, id: mat.id, consumption, supply, net: consumption - supply, cost, steps, min: min, minT, negFrom: firstNeg ? firstNeg.t : null, cause, deficit: Math.max(0, consumption - supply - num(mat.opening)), acts, opening: num(mat.opening) };
  });
}

/** The warnings (never aborts): a negative balance with the date and the causing activity, and a cost above its budget. */
export function warnings(rawModel, ctx, rows) {
  const model = normalizeMaterials(rawModel), sum = rows || summarize(model, ctx), out = [];
  for (const r of sum) {
    if (r.negFrom != null) out.push({ kind: 'negative', mat: r.id, t: r.negFrom, date: dayToIso(ctx.startIso, r.negFrom), act: r.cause, min: r.min, minDate: r.minT != null ? dayToIso(ctx.startIso, r.minT) : null, text: r.mat.name + ' goes negative on ' + dayToIso(ctx.startIso, r.negFrom) + (r.cause ? ' (' + r.cause + ')' : '') });
    const b = model.budgets[r.id];
    if (b != null && r.cost > b + 0.005) out.push({ kind: 'budget', mat: r.id, cost: r.cost, budget: b, over: r.cost - b, text: r.mat.name + ' cost ' + r2(r.cost) + ' is above the budget ' + r2(b) + ' (+' + r2(r.cost - b) + ')' });
  }
  return out;
}

/** Quantity [Deficit] per activity and material: max(0, demand - available) where available = opening + supply received by the day it starts. */
export function deficitByActivity(rawModel, ctx) {
  const model = normalizeMaterials(rawModel), ev = consumptionEvents(model, ctx), out = [];
  for (const mat of model.materials) {
    const mine = ev.filter(e => e.mat === mat.id), cons = mine.filter(e => e.qty > 0);
    const acts = [...new Set(cons.map(e => e.act))];
    let given = 0; // supply already used up by the earlier activities
    for (const aid of acts.sort((a, b) => (ctx.cpm.S[a] || 0) - (ctx.cpm.S[b] || 0))) {
      const demand = cons.filter(e => e.act === aid).reduce((s, e) => s + e.qty, 0);
      const t0 = Math.min(...cons.filter(e => e.act === aid).map(e => e.t));
      const avail = num(mat.opening) - mine.filter(e => e.qty < 0 && e.t <= t0).reduce((s, e) => s + e.qty, 0) - given;
      const short = Math.max(0, demand - Math.max(0, avail));
      out.push({ mat: mat.id, act: aid, demand, available: Math.max(0, avail), deficit: short });
      given += Math.min(demand, Math.max(0, avail));
    }
  }
  return out;
}

/** Material totals beside resource totals: per material what the plan consumes, supplies and costs. */
export function materialTotals(rawModel, ctx) { return summarize(rawModel, ctx).map(r => ({ id: r.id, code: r.mat.code, name: r.mat.name, unit: r.mat.unit, consumption: r.consumption, supply: r.supply, net: r.net, cost: r.cost })); }

/** Per-activity material rows (Expand materials on activities): [{ act, mats: [{ mat, qty }] }], consumption only, in schedule order. */
export function materialsOnActivities(rawModel, ctx) {
  const model = normalizeMaterials(rawModel), ev = consumptionEvents(model, ctx).filter(e => e.act);
  const map = new Map();
  for (const e of ev) { const a = map.get(e.act) || new Map(); a.set(e.mat, (a.get(e.mat) || 0) + e.qty); map.set(e.act, a); }
  return [...map.entries()].map(([act, mm]) => ({ act, mats: [...mm.entries()].map(([mat, qty]) => ({ mat, qty })) }))
    .sort((a, b) => (ctx.cpm.S[a.act] || 0) - (ctx.cpm.S[b.act] || 0));
}

// ---------------------------------------------------------------- per-day series (F14 material histogram, SP-11-13)
/** Per-day consumption, supply and running balance of one material (matId null = all materials together) over days [0, span). Opening stock counts. */
export function materialSeries(rawModel, ctx, matId, span) {
  const model = normalizeMaterials(rawModel), n = Math.max(0, Math.floor(span) || 0);
  const cons = new Array(n).fill(0), sup = new Array(n).fill(0), bal = new Array(n).fill(0);
  const mats = matId ? model.materials.filter(x => x.id === matId) : model.materials, ids = new Set(mats.map(x => x.id));
  for (const e of consumptionEvents(model, ctx)) {
    if (!ids.has(e.mat) || e.t < 0 || e.t >= n) continue;
    if (e.qty > 0) cons[e.t] += e.qty; else sup[e.t] -= e.qty;
  }
  let b = mats.reduce((s, x) => s + num(x.opening), 0);
  for (let t = 0; t < n; t++) { b += sup[t] - cons[t]; bal[t] = b; }
  return { cons, sup, bal };
}

/** The materials table's columns (F59 chooser); a saved list is cut to known keys in table order, code and name always stay; null = all. */
export const MATERIAL_COLUMNS = ['code', 'name', 'unit', 'type', 'opening', 'consumption', 'supply', 'net', 'price', 'cost_plan', 'periods', 'deficit'];
export const visibleMaterialColumns = (saved) => (Array.isArray(saved) ? MATERIAL_COLUMNS.filter(k => k === 'code' || k === 'name' || saved.includes(k)) : MATERIAL_COLUMNS.slice());

// ---------------------------------------------------------------- the materials table as CSV, both ways (F59 export + import)
/** Rows for the CSV export: the importable columns first (code, name, unit, type, opening, price), then what the plan derives from them. */
export function materialsCsvRows(rawModel, ctx) {
  const rows = summarize(rawModel, ctx);
  return [['code', 'name', 'unit', 'type', 'opening', 'price', 'consumption', 'supply', 'net', 'cost plan', 'deficit'],
    ...rows.map(r => [r.mat.code, r.mat.name, r.mat.unit, r.mat.type, num(r.mat.opening), num(r.mat.price), r.consumption, r.supply, r.net, r.cost.toFixed(2), r.deficit])];
}
const csvSplit = (line) => { // one line, comma / semicolon / tab, double-quoted cells with "" escapes
  const sep = /[;\t]/.test(line) && !line.includes(',') ? (line.includes(';') ? ';' : '\t') : (line.includes(',') ? ',' : ';');
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === sep) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  out.push(cur.trim()); return out;
};
/**
 * Import materials from CSV text: a header with code (required) and any of name, unit, type, opening, price; no header = that order. A known code is
 * updated with the non-empty cells, a new code is added. Bad rows are listed in `errors`, never guessed; entries, deliveries and prices are not touched.
 * -> { model, added, updated, errors }
 */
export function parseMaterialsCsv(model, text) {
  const lines = String(text || '').replace(/^﻿/, '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const out = { model, added: 0, updated: 0, errors: [] };
  if (!lines.length) return out;
  const COLS = ['code', 'name', 'unit', 'type', 'opening', 'price'];
  let head = csvSplit(lines[0]).map(x => x.toLowerCase()), start = 1;
  if (!head.some(h => COLS.includes(h))) { head = COLS; start = 0; }
  const idx = Object.fromEntries(COLS.map(c => [c, head.indexOf(c)]));
  if (idx.code < 0) { out.errors.push('the file needs a code column'); return out; }
  let m = model;
  for (let i = start; i < lines.length; i++) {
    const c = csvSplit(lines[i]), get = (k) => (idx[k] >= 0 && c[idx[k]] != null ? c[idx[k]] : ''), code = get('code');
    if (!code) { out.errors.push('line ' + (i + 1) + ': a row needs a code'); continue; }
    const patch = {};
    if (get('name')) patch.name = get('name');
    if (get('unit')) patch.unit = get('unit');
    if (get('type')) patch.type = get('type');
    let bad = null;
    for (const k of ['opening', 'price']) if (get(k) !== '') { const v = num(get(k), NaN); if (!isFinite(v)) bad = k + ' must be a number'; else patch[k] = v; }
    if (bad) { out.errors.push(code + ': ' + bad); continue; }
    const cur = m.materials.find(x => x.code.toLowerCase() === code.toLowerCase());
    const r = cur ? updateMaterial(m, cur.id, patch) : addMaterial(m, { code, ...patch });
    if (!r.ok) { out.errors.push(code + ': ' + r.error); continue; }
    m = r.model; if (cur) out.updated++; else out.added++;
  }
  out.model = m; return out;
}

// ---------------------------------------------------------------- material rows under the Gantt bars and the Material Gantt mode (SP-11-23)
/** For the Gantt tab: rows per activity { mat, code, name, unit, qty, S, F } (qty signed: negative is supply), the activities that use material in schedule order,
 *  and one balance summary per material { min, negFrom, negative } so a negative balance is flagged on the Gantt. Same numbers as F59 / F68. */
export function ganttMaterials(rawModel, ctx) {
  const model = normalizeMaterials(rawModel), by = new Map(model.materials.map(x => [x.id, x]));
  const on = materialsOnActivities(model, ctx), byAct = new Map();
  for (const r of on) {
    const rows = r.mats.map(x => { const mt = by.get(x.mat); return mt ? { mat: mt.id, code: mt.code, name: mt.name, unit: mt.unit, qty: x.qty, S: ctx.cpm.S[r.act], F: ctx.cpm.F[r.act] } : null; }).filter(Boolean);
    if (rows.length) byAct.set(r.act, rows);
  }
  const summary = summarize(model, ctx).map(r => ({ id: r.id, code: r.mat.code, name: r.mat.name, unit: r.mat.unit, consumption: r.consumption, supply: r.supply, min: r.min, minT: r.minT, negFrom: r.negFrom, negative: r.negFrom != null }));
  return { byAct, summary, acts: on.map(r => r.act).filter(a => byAct.has(a)) };
}

// ---------------------------------------------------------------- flows histogram (supply vs consumption per period)
export function flows(rawModel, ctx, matId, kind = 'weekly') {
  const model = normalizeMaterials(rawModel), mat = model.materials.find(x => x.id === matId); if (!mat) return [];
  const ev = consumptionEvents(model, ctx).filter(e => e.mat === matId);
  if (!ev.length) return [];
  const map = new Map(), order = [];
  const t0 = Math.min(...ev.map(e => e.t)), t1 = Math.max(...ev.map(e => e.t));
  const steps = balanceSteps(ev, mat.opening);
  let si = 0, bal = num(mat.opening);
  for (let t = t0; t <= t1; t++) {
    const b = bucketOf(ctx.startIso, t, kind);
    let r = map.get(b.key); if (!r) { r = { key: b.key, from: b.from, supply: 0, consumption: 0, balance: bal }; map.set(b.key, r); order.push(r); }
    for (const e of ev) if (e.t === t) { if (e.qty > 0) r.consumption += e.qty; else r.supply -= e.qty; }
    while (si < steps.length && steps[si].t <= t) { bal = steps[si].bal; si++; }
    r.balance = bal;
  }
  return order;
}

// ---------------------------------------------------------------- actual material costs (SP-07-16)
/** Rows: { id, mat, period 'YYYY-MM', qty, unitCost, cost, source: 'hand' | 'cost template' }. Planned rows (display) are made by plannedRows. */
export function addActual(model, row) {
  if (!model.materials.some(x => x.id === row.mat)) return { ok: false, error: 'no material ' + row.mat };
  if (!/^\d{4}-\d{2}$/.test(row.period || '')) return { ok: false, error: 'period is a month: YYYY-MM' };
  if (!isFinite(+row.qty) || +row.qty < 0) return { ok: false, error: 'quantity must be a number' };
  const unit = row.unitCost != null && row.unitCost !== '' ? +row.unitCost : null;
  const mat = model.materials.find(x => x.id === row.mat);
  const uc = unit != null ? unit : num(mat.price);
  const cost = row.cost != null && row.cost !== '' ? +row.cost : +row.qty * uc;
  const { id, seq } = nid(model, 'A');
  return { ok: true, id, model: { ...model, seq, actuals: [...model.actuals, { id, source: 'hand', ...row, qty: +row.qty, unitCost: uc, cost }] } };
}
export const removeActual = (model, id) => ({ ...model, actuals: model.actuals.filter(a => a.id !== id) });
export const actualCost = (model) => (model.actuals || []).reduce((s, a) => s + num(a.cost), 0);
/** Import from the cost template: CSV lines `code,period,qty[,unit cost]` (header optional). Unknown material codes are listed, not guessed. */
export function parseActualsCsv(model, text) {
  const rows = [], bad = [];
  let m = model;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const c = line.split(/[,;\t]/).map(x => x.trim());
    if (/^(code|material)$/i.test(c[0])) continue;
    const mat = m.materials.find(x => x.code.toLowerCase() === (c[0] || '').toLowerCase());
    if (!mat) { bad.push('unknown material ' + c[0]); continue; }
    const r = addActual(m, { mat: mat.id, period: c[1], qty: c[2], unitCost: c[3] != null && c[3] !== '' ? c[3] : null, source: 'cost template' });
    if (!r.ok) { bad.push(c[0] + ': ' + r.error); continue; }
    m = r.model; rows.push(r.id);
  }
  return { model: m, added: rows.length, errors: bad };
}
/** The planned consumption by month with its cost, for the rows after the last actual period (shown as planned, never counted as actual). */
export function plannedRows(rawModel, ctx) {
  const model = normalizeMaterials(rawModel), ev = consumptionEvents(model, ctx).filter(e => e.qty > 0), map = new Map();
  for (const e of ev) {
    const mat = model.materials.find(x => x.id === e.mat); if (!mat) continue;
    const period = dayToIso(ctx.startIso, e.t).slice(0, 7), k = mat.id + '|' + period;
    const r = map.get(k) || { mat: mat.id, period, qty: 0, cost: 0, source: 'planned' };
    r.qty += e.qty; r.cost += e.qty * priceAt(model, mat, e.t, ctx.startIso); map.set(k, r);
  }
  return [...map.values()].sort((a, b) => (a.period < b.period ? -1 : a.period > b.period ? 1 : a.mat < b.mat ? -1 : 1));
}

// ---------------------------------------------------------------- material totals beside resource totals (SP-18-15)
/** Work hours per resource over the plan: units x hours per day x the days each activity runs (the resource totals the material totals sit beside). */
export function resourceTotals(ctx) {
  const out = new Map(ctx.project.resources.map(r => [r.id, { id: r.id, name: r.name, hours: 0 }]));
  for (const a of ctx.project.activities) {
    if (!a.req || !runs(ctx, a)) continue;
    const d = actDays(ctx, a).length, h = hpdOf(ctx, a);
    for (const [rid, u] of Object.entries(a.req)) { const r = out.get(rid); if (r && u > 0) r.hours += u * h * d; }
  }
  return [...out.values()];
}

// ---------------------------------------------------------------- the Riverside example (concrete on A12 / A13, a rebar kit, safety kit)
/** A ready set of materials on the Riverside demo: concrete C30/37 with two price periods and two deliveries (10 m3 short on A12 / A13), rebar, formwork, drain pipe and a safety kit. */
export function riversideExample() {
  let m = emptyMaterials();
  const mat = (p) => { const r = addMaterial(m, p); m = r.model; return r.id; };
  const c30 = mat({ code: 'C30', name: 'Concrete C30/37', unit: 'm3', price: 115 }), r50 = mat({ code: 'R50', name: 'Rebar B500B', unit: 't', price: 780 }), f18 = mat({ code: 'F18', name: 'Formwork plywood', unit: 'm2', price: 14.5 }),
    p30 = mat({ code: 'P30', name: 'Drain pipe 300 mm', unit: 'm', price: 38 }), h01 = mat({ code: 'H01', name: 'Hard hat', unit: 'pcs', type: 'reusable', price: 6.8 }), h02 = mat({ code: 'H02', name: 'Hi-vis vest', unit: 'pcs', type: 'reusable', price: 4.5 }), h03 = mat({ code: 'H03', name: 'Safety glasses', unit: 'pcs', type: 'reusable', price: 3.2 });
  m = setPrices(m, c30, [{ date: '2024-09-02', price: 121 }]).model;
  const kit = sets.add(m, { code: 'KIT', name: 'Safety kit' }); m = kit.model; for (const x of [h01, h02, h03]) m = setMember(m, 'sets', kit.id, x, true);
  const cs = [['STR', 'Structure', [c30, r50, f18]], ['PIP', 'Pipework', [p30]], ['PPE', 'Safety and PPE', [h01, h02, h03]]];
  for (const [code, name, mem] of cs) { const c = centres.add(m, { code, name }); m = c.model; for (const x of mem) m = setMember(m, 'centres', c.id, x, true); }
  const put = (e) => { const r = addEntry(m, e); m = r.model; };
  for (const a of ['A12', 'A13']) {
    put({ mat: c30, kind: 'activity', obj: a, mode: 'volume', rate: 1, volume: 20 });
    put({ mat: r50, kind: 'activity', obj: a, mode: 'fixed', qty: 1.6, timing: 'start' });
    put({ mat: f18, kind: 'activity', obj: a, mode: 'fixed', qty: 160, timing: 'start' });
  }
  put({ mat: p30, kind: 'activity', obj: 'A11', mode: 'fixed', qty: 120 });
  put({ mat: kit.id, kind: 'activity', obj: 'A2', mode: 'fixed', qty: 24, timing: 'start' });
  const dl = (mt, date, qty, ref) => { const r = addDelivery(m, { mat: mt, date, qty, ref }); m = r.model; };
  dl(c30, '2024-08-26', 10, 'D1'); dl(c30, '2024-09-04', 20, 'D2');
  dl(r50, '2024-08-20', 3.2, 'D1'); dl(f18, '2024-08-20', 320, 'D1'); dl(p30, '2024-07-30', 120, 'D1');
  for (const x of [h01, h02, h03]) dl(x, '2024-07-15', 24, 'D1');
  m = { ...m, budgets: { [c30]: 4500 } };
  return m;
}

// ---------------------------------------------------------------- Quantity [Deficit] of a resource (SP-07-17)
/**
 * Per resource over a plan's usage: deficit = max(0, demand - available) summed over the days (units x days), the worst single day and the number
 * of days that are short. usage = res.usage from the engine (resource id -> per-day units); a levelled plan with no overload sums to zero.
 */
export function resourceDeficits(project, usage) {
  return project.resources.map(r => {
    const u = (usage && usage[r.id]) || []; let total = 0, peak = 0, days = 0;
    for (let t = 0; t < u.length; t++) { const d = Math.max(0, (u[t] || 0) - r.cap); if (d > 0) { total += d; days++; peak = Math.max(peak, d); } }
    return { id: r.id, name: r.name, cap: r.cap, deficit: total, peak, days };
  });
}
