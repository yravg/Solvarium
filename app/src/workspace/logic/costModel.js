// Cost model (F32: SP-05-10, SP-08-01/02/03/05/06, SP-AA-16, SP-08-15): unlimited cost components, cost entries on activities, resources,
// assignments, materials and phases, dated component periods, formula components, and a planned / actual / total calculation with a
// time-phased profile. It lives on the project (project.ext.F32, saved with every version) and READS the schedule the screens show (ctx.cpm).
//
// Component  { id, code, name, basis, unitCost, quantity, formula, discount %, capital, sched, risk, system }
//   basis 'fixed'   entry Fix x unit cost          'hour'    rate x working hours   'volume'  rate x volume    'wd'  rate per working day
//         'amount'  quantity x unit cost (an estimate line: no entries)               'formula' the formula result x unit cost
//   system 'td' time-related cost (project level, per working day) | 'res' rate card (every assignment: units x resource rate x days)
//          | 'ld' delay penalty (working days past the deadline x rate): the three costs the app already had, so nothing changes.
//   unitCost is a multiplier; a negative unit cost is income / funding. periods: dated rates (absolute rate or % change).
//   funding: true marks a funding component (its amounts are money IN, not expense: F64); currency: a code of the F64 currency table ('' = the project currency).
//   sched: counts in cost-constrained scheduling (TD is off by default: delaying work cannot reduce a time-related cost); risk: counts in the cost-risk run
//   (f_UseInRisk) and doMC in its Monte Carlo (f_DoMC): a component takes part only with both on. calcOvertime (f_CalcOvertime): the F57 overtime tiers
//   scale this component's resource cost (resModel.otFactor); off = no surcharge on it. Components of older versions read both on.
// Entry      { id, comp, kind, obj, fix, hour, vol, volume, fact }
//   kind 'activity' (obj = id) | 'resource' (res id) | 'assignment' ('act|res') | 'material' (mat id) | 'phase' (wbs name) | 'project'.
//   Total of an entry = Fix + Hour x hours + PerVolume x volume, less the component's discount, priced DAY BY DAY at the rate in force.
//   hour / vol blank = the component's own (dated) rate. fact = actual entered by hand (else: the part that falls before the data date).
// Calculation: every line spreads over the working days its object runs on; before the data date it is actual, from it planned.
// FEAT-09: an activity with a distribution curve (a.curve, workspace/logic/curves.js) weights its days (front / back / bell / 21 points); the
// total is unchanged, only the timing moves. Uniform (no curve) is the old even spread, so every existing number stays the same.
import { fmtMoney, r2, num, dayToIso, makeCtx, actDays, sliceShares, hpdOf, phaseOf, projectDays, projectHpd, bucketSeries, validIso, runs, activityVolume, BUCKETS } from './ctx.js';
import { checkFormulas, evaluate } from './costFormula.js';
import { consumptionEvents } from './materials.js';
import { curveWeights } from './curves.js';
import { extOf, otFactor, otRule, readResources } from './resModel.js';
import { resourceDayCost, periodCovers, parseDay, isoDay, REPEATS } from './periods.js';

export { fmtMoney, r2 };
export const BUCKETS_LIST = BUCKETS;
export const BASES = ['fixed', 'hour', 'volume', 'wd', 'amount', 'formula'];
export const ENTRY_KINDS = ['activity', 'resource', 'assignment', 'material', 'phase', 'project'];
export const DISTRIBUTIONS = ['even', 'start', 'finish'];

export function emptyModel() {
  return { v: 1, components: [], entries: [], periods: {}, userFields: {}, volumes: {}, options: defaultOptions(), seq: 0 };
}
export const defaultOptions = () => ({ materialAssign: 'off', phaseSupply: 'start', archive: false, materialSchedule: 'off', distribution: 'even', resourceCentre: 'none' });

/** The three costs the app has today, as default components, so every existing total is unchanged (SP-08-01). */
export function seedComponents(project) {
  const out = [
    { id: 'TD', code: 'TD', name: 'Time-dependent (indirect)', basis: 'wd', unitCost: num(project.dayCost), system: 'td', sched: false, risk: true },
    { id: 'FX', code: 'FX', name: 'Fixed costs and lump sums', basis: 'fixed', unitCost: 1, system: null, sched: true, risk: true },
    { id: 'RES', code: 'RES', name: 'Resource hire (rate card)', basis: 'hour', unitCost: 0, system: 'res', sched: true, risk: true },
  ];
  if (num(project.penaltyPerDay) > 0) out.push({ id: 'LD', code: 'LD', name: 'Delay penalty (LDs)', basis: 'wd', unitCost: num(project.penaltyPerDay), system: 'ld', sched: false, risk: true });
  return out.map(c => ({ discount: 0, capital: false, quantity: 0, formula: '', funding: false, currency: '', calcOvertime: true, doMC: true, ...c }));
}
export function seedModel(project) { return { ...emptyModel(), components: seedComponents(project) }; }

/** Fill the defaults of whatever was saved (older or partial data never breaks a screen). null / undefined -> a seeded model. */
export function normalizeModel(raw, project) {
  if (!raw || typeof raw !== 'object') return seedModel(project || {});
  const m = { ...emptyModel(), ...raw, options: { ...defaultOptions(), ...(raw.options || {}) } };
  m.components = (raw.components || []).map(c => ({ discount: 0, capital: false, quantity: 0, formula: '', sched: true, risk: true, calcOvertime: true, doMC: true, system: null, unitCost: 0, basis: 'fixed', funding: false, currency: '', ...c }));
  m.entries = (raw.entries || []).map(e => ({ fix: 0, hour: null, vol: null, volume: null, fact: null, ...e }));
  m.periods = raw.periods || {}; m.userFields = raw.userFields || {}; m.volumes = raw.volumes || {};
  return m;
}

// ---------------------------------------------------------------- edits (immutable: every function returns a new model)
const nextId = (m, prefix) => { let n = (m.seq || 0) + 1; const used = new Set([...m.components.map(c => c.id), ...m.entries.map(e => e.id)]); while (used.has(prefix + n)) n++; return { id: prefix + n, seq: n }; };

export function addComponent(model, patch = {}) {
  const { id, seq } = nextId(model, 'C');
  const code = patch.code || id;
  if (model.components.some(c => c.code.toLowerCase() === String(code).toLowerCase())) return { ok: false, error: 'component code ' + code + ' is already used' };
  const c = { id, code, name: patch.name || code, basis: 'fixed', unitCost: 1, quantity: 0, formula: '', discount: 0, capital: false, sched: true, risk: true, calcOvertime: true, doMC: true, system: null, funding: false, currency: '', ...patch, id, code };
  return { ok: true, id, model: { ...model, seq, components: [...model.components, c] } };
}
export function updateComponent(model, id, patch) {
  const cur = model.components.find(c => c.id === id);
  if (!cur) return { ok: false, error: 'no component ' + id };
  const next = { ...cur, ...patch };
  if ('code' in patch) {
    if (!String(patch.code).trim()) return { ok: false, error: 'a component needs a code' };
    if (model.components.some(c => c.id !== id && c.code.toLowerCase() === String(patch.code).toLowerCase())) return { ok: false, error: 'component code ' + patch.code + ' is already used' };
  }
  if ('discount' in patch && !(num(patch.discount) >= 0 && num(patch.discount) <= 100)) return { ok: false, error: 'discount is a percentage from 0 to 100' };
  if ('basis' in patch && !BASES.includes(patch.basis)) return { ok: false, error: 'basis must be one of ' + BASES.join(', ') };
  const components = model.components.map(c => (c.id === id ? next : c));
  const chk = checkFormulas(components, model.userFields);
  if ('formula' in patch && next.formula && chk.errors[id]) return { ok: false, error: chk.errors[id], formulaError: true };
  return { ok: true, model: { ...model, components } };
}
export function removeComponent(model, id) {
  const cur = model.components.find(c => c.id === id);
  if (!cur) return { ok: false, error: 'no component ' + id };
  if (cur.system) return { ok: false, error: cur.code + ' is a default component: switch it off instead of deleting it' };
  const by = model.components.filter(c => c.id !== id && c.formula && (/'\s*Cost\s*:/.test(c.formula)) && formulaRefersTo(model.components, c, cur));
  if (by.length) return { ok: false, error: cur.name + ' is used by the formula of ' + by.map(c => c.name).join(', ') };
  const periods = { ...model.periods }; delete periods[id];
  return { ok: true, model: { ...model, components: model.components.filter(c => c.id !== id), entries: model.entries.filter(e => e.comp !== id), periods } };
}
function formulaRefersTo(components, c, target) {
  const chk = checkFormulas(components, {}); const p = chk.parsed[c.id];
  return !!(p && p.ok && p.refs.some(r => r.group === 'Cost' && [target.code, target.name].some(x => x.toLowerCase() === r.name.toLowerCase())));
}
export function moveComponent(model, id, dir) {
  const i = model.components.findIndex(c => c.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= model.components.length) return model;
  const comps = model.components.slice(); [comps[i], comps[j]] = [comps[j], comps[i]];
  return { ...model, components: comps };
}

export function addEntry(model, e) {
  const comp = model.components.find(c => c.id === e.comp);
  if (!comp) return { ok: false, error: 'no component ' + e.comp };
  if (comp.system || comp.basis === 'amount' || comp.basis === 'formula') return { ok: false, error: comp.code + ' is calculated (' + (comp.system ? 'default component' : comp.basis) + '): it takes no entries' };
  if (!ENTRY_KINDS.includes(e.kind)) return { ok: false, error: 'entry kind must be one of ' + ENTRY_KINDS.join(', ') };
  const { id, seq } = nextId(model, 'E');
  const entry = { id, fix: 0, hour: null, vol: null, volume: null, fact: null, obj: '', ...e };
  const bad = entryIssue(entry);
  if (bad) return { ok: false, error: bad };
  return { ok: true, id, model: { ...model, seq, entries: [...model.entries, entry] } };
}
function entryIssue(e) {
  for (const k of ['fix', 'hour', 'vol', 'volume', 'fact']) if (e[k] != null && e[k] !== '' && !isFinite(+e[k])) return k + ' must be a number';
  return null;
}
export function updateEntry(model, id, patch) {
  const cur = model.entries.find(e => e.id === id);
  if (!cur) return { ok: false, error: 'no entry ' + id };
  const next = { ...cur, ...patch };
  for (const k of ['hour', 'vol', 'volume', 'fact']) if (next[k] === '') next[k] = null;
  const bad = entryIssue(next); if (bad) return { ok: false, error: bad };
  return { ok: true, model: { ...model, entries: model.entries.map(e => (e.id === id ? next : e)) } };
}
export const removeEntry = (model, id) => ({ ...model, entries: model.entries.filter(e => e.id !== id) });

/**
 * Dated rates of one component: [{ date: 'YYYY-MM-DD', rate? , pct?, finish?, repeat?, use? }] (rate = new absolute unit cost, pct = % of the previous value).
 * Without a finish a period holds on from its start; with one it holds from Start to Finish inclusive, recurs weekly / monthly / yearly when asked, and is skipped when use is false.
 */
export function setPeriods(model, compId, periods) {
  for (const p of periods) {
    if (!validIso(p.date)) return { ok: false, error: 'a period needs a valid start date (YYYY-MM-DD)' };
    if ((p.rate == null || p.rate === '') === (p.pct == null || p.pct === '')) return { ok: false, error: 'a period gives a rate or a % change, not both and not neither' };
    if (p.finish && (!validIso(p.finish) || p.finish < p.date)) return { ok: false, error: 'the finish of a period must be a valid date on or after its start' };
    if (p.repeat && p.repeat !== 'none' && (!p.finish || !REPEATS.includes(p.repeat))) return { ok: false, error: 'a recurrence needs a finish and is weekly, monthly or yearly' };
  }
  const clean = periods.map(p => ({ date: p.date, ...(p.rate != null && p.rate !== '' ? { rate: +p.rate } : { pct: +p.pct }), ...(p.finish ? { finish: p.finish } : {}), ...(p.repeat && p.repeat !== 'none' ? { repeat: p.repeat } : {}), ...(p.use === false ? { use: false } : {}) })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const next = { ...model.periods }; if (clean.length) next[compId] = clean; else delete next[compId];
  return { ok: true, model: { ...model, periods: next } };
}

export const setUserField = (model, name, value) => { const uf = { ...model.userFields }; if (value == null || value === '') delete uf[name]; else uf[name] = +value; return { ...model, userFields: uf }; };
export const setVolume = (model, actId, qty, unit) => { const v = { ...model.volumes }; if (qty == null || qty === '' || !(+qty > 0)) delete v[actId]; else v[actId] = { qty: +qty, unit: unit || (model.volumes[actId] && model.volumes[actId].unit) || 'm3' }; return { ...model, volumes: v }; };
export const setOptions = (model, patch) => ({ ...model, options: { ...model.options, ...patch } });

// ---------------------------------------------------------------- unit cost in force (periods)
/** Unit cost of a component on day t: the base unit cost, then every period dated on or before the day, in date order. */
export function rateAt(model, comp, t, startIso) {
  let r = num(comp.unitCost);
  for (const p of inForce(model.periods[comp.id], dayToIso(startIso, t))) r = p.rate != null ? +p.rate : r * (1 + (+p.pct) / 100);
  return r;
}
/** The periods that apply on a day, in the order they stack: every open-ended one dated on or before it, then the finished one covering it (the latest start wins). Periods switched off never apply. */
function inForce(ps, iso) {
  const out = []; let cover = null, cs = '';
  for (const p of ps || []) {
    if (p.use === false) continue;
    if (!p.finish) { if (p.date <= iso) out.push(p); continue; }
    const st = periodCovers({ start: p.date, finish: p.finish, repeat: p.repeat }, parseDay(iso));
    if (st != null && isoDay(st) >= cs) { cover = p; cs = isoDay(st); }
  }
  if (cover) out.push(cover);
  return out;
}
/** Resource rate card scale on day t: product of the % changes in force on the day (an absolute rate on the rate card is ignored). */
function cardFactor(model, comp, t, startIso) {
  const ps = model.periods[comp.id]; if (!ps || !ps.length) return 1;
  let f = 1;
  for (const p of inForce(ps, dayToIso(startIso, t))) if (p.pct != null) f *= 1 + (+p.pct) / 100;
  return f;
}
/** Rows for the periods table: each period's start, the rate in force from it, and how many days of the given activity it prices. */
export function periodRows(model, comp, startIso, days) {
  const ps = model.periods[comp.id] || [], out = [{ date: null, label: 'base', rate: num(comp.unitCost), kind: 'base' }];
  let r = num(comp.unitCost);
  for (const p of ps) { r = p.rate != null ? +p.rate : r * (1 + (+p.pct) / 100); out.push({ date: p.date, label: p.rate != null ? 'rate ' + p.rate : (p.pct >= 0 ? '+' : '') + p.pct + ' %', rate: r, kind: p.rate != null ? 'rate' : 'pct' }); }
  if (days) for (let i = 0; i < out.length; i++) {
    const from = out[i].date || '0000-00-00', to = i + 1 < out.length ? out[i + 1].date : '9999-99-99';
    out[i].days = days.filter(t => { const iso = dayToIso(startIso, t); return iso >= from && iso < to; }).length;
  }
  return out;
}

// ---------------------------------------------------------------- the calculation
const volOf = (model, ctx, a) => {
  if (!a) return 0;
  const v = model.volumes[a.id]; if (v && v.qty > 0) return v.qty; // the model being calculated first: a draft may not be on the project yet
  return activityVolume(ctx, a);
};
export const volumeUnit = (model, a) => (model.volumes[a.id] && model.volumes[a.id].unit) || (a && a.volumeUnit) || 'm3';

// the objects an entry runs over: [{ act, res, days, hoursOn(t), weight, vol }]
function targets(model, ctx, e, matEvents) {
  const proj = ctx.project;
  const acts = proj.activities, byId = ctx.byId;
  if (e.kind === 'activity') {
    const a = byId.get(e.obj); if (!a) return null;
    const days = actDays(ctx, a), h = runs(ctx, a) ? hpdOf(ctx, a) : 0;
    return [{ act: a, days, hours: () => h, weight: 1, vol: e.volume != null ? +e.volume : volOf(model, ctx, a) }];
  }
  if (e.kind === 'assignment') {
    const [aid, rid] = String(e.obj).split('|'), a = byId.get(aid);
    if (!a || !(a.req && a.req[rid] > 0)) return null;
    const days = actDays(ctx, a), h = runs(ctx, a) ? hpdOf(ctx, a) * a.req[rid] : 0;
    return [{ act: a, res: rid, days, hours: () => h, weight: 1, vol: e.volume != null ? +e.volume : volOf(model, ctx, a) }];
  }
  if (e.kind === 'resource') {
    if (!proj.resources.some(r => r.id === e.obj)) return null;
    const out = []; let tot = 0;
    for (const a of acts) if (a.req && a.req[e.obj] > 0 && runs(ctx, a)) {
      const days = actDays(ctx, a), h = hpdOf(ctx, a) * a.req[e.obj];
      const sd = sliceShares(ctx, a), nd = sd ? sd.h.reduce((s, x) => s + x, 0) / hpdOf(ctx, a) : days.length; // worked days: the plan's working time, else the day count
      out.push({ act: a, res: e.obj, days, hours: () => h, weight: h * nd, vol: 0 }); tot += h * nd;
    }
    for (const t of out) { t.vol = tot > 0 && e.volume != null ? +e.volume * t.weight / tot : 0; t.weight = tot > 0 ? t.weight / tot : 0; }
    return out;
  }
  if (e.kind === 'phase') {
    const list = acts.filter(a => phaseOf(a) === e.obj); if (!list.length) return null;
    const set = new Set(); list.forEach(a => actDays(ctx, a).forEach(t => set.add(t)));
    const days = [...set].sort((x, y) => x - y), h = projectHpd(ctx);
    return [{ act: null, phase: e.obj, days, hours: () => h, weight: 1, vol: e.volume != null ? +e.volume : list.reduce((s, a) => s + volOf(model, ctx, a), 0) }];
  }
  if (e.kind === 'project') {
    const days = projectDays(ctx), h = projectHpd(ctx);
    return [{ act: null, phase: '(project)', days, hours: () => h, weight: 1, vol: e.volume != null ? +e.volume : 0 }];
  }
  if (e.kind === 'material') {
    const ev = (matEvents || []).filter(x => x.mat === e.obj); if (!ev.length) return [];
    // one target per consumption event: the quantity consumed on that day (supply, negative consumption, is not priced as cost)
    return ev.filter(x => x.qty > 0).map(x => ({ act: ctx.byId.get(x.act) || null, mat: e.obj, days: [x.t], hours: () => 0, weight: 0, vol: x.qty, material: true }));
  }
  return null;
}

/**
 * Calculate. ctx = makeCtx(project, cpm, startIso); opts.materials = the F59 material model (cost entries on materials need its flows).
 * Returns { lines, components: {id: row}, byPhase, byActivity, total: {planned, actual, total}, daily: Map(t -> {actual, planned}), issues, formulaErrors }.
 */
export function calcModel(rawModel, ctx, opts = {}) {
  const model = normalizeModel(rawModel, ctx.project);
  const startIso = ctx.startIso, dd = ctx.dd, proj = ctx.project;
  const lines = [], issues = [];
  const matEvents = opts.materials ? consumptionEvents(opts.materials, ctx) : [];
  const compRows = {};
  const row = (c) => compRows[c.id] || (compRows[c.id] = { id: c.id, code: c.code, name: c.name, gross: 0, discountAmt: 0, planned: 0, actual: 0, total: 0, qty: 0, formulaTotal: null, error: null });
  const fcheck = checkFormulas(model.components, model.userFields);

  const pushLine = (c, base, daily, extra = {}) => {
    // daily: [[t, grossAmount, qty]] at the rate in force; discount applied here
    const disc = 1 - num(c.discount) / 100;
    let gross = 0, net = 0, qty = 0, before = 0, after = 0;
    const d = [];
    for (const [t, g, q] of daily) { gross += g; const n = g * disc; net += n; qty += q || 0; if (t < dd) before += n; else after += n; d.push([t, n]); }
    const fact = extra.fact != null && extra.fact !== '' ? +extra.fact : null;
    const actual = fact != null ? fact : before;
    const planned = after;
    // time-phase a hand-entered fact over the days already behind the data date (scaled), else on the last day before it
    let series = d;
    if (fact != null) {
      const past = d.filter(([t]) => t < dd), fut = d.filter(([t]) => t >= dd);
      if (before > 0) series = past.map(([t, v]) => [t, v * fact / before]).concat(fut);
      else series = [[Math.max(0, dd - 1), fact]].concat(fut);
    }
    const ln = { comp: c.id, ...base, gross, plan: net, qty, fact, actual, planned, total: actual + planned, daily: series, ...extra };
    lines.push(ln);
    const r = row(c); r.gross += gross; r.planned += planned; r.actual += actual; r.total += ln.total; r.qty += qty; r.discountAmt += gross - net;
    return ln;
  };

  const compById = new Map(model.components.map(c => [c.id, c])), byId0 = (id) => ctx.byId.get(id);
  for (const c of model.components) row(c);

  // 1 system components: time-related cost, rate card, delay penalty
  for (const c of model.components) {
    if (c.system === 'td') {
      const days = projectDays(ctx);
      pushLine(c, { kind: 'project', obj: '', phase: '(project)', label: c.name }, days.map(t => [t, rateAt(model, c, t, startIso), 1]));
    } else if (c.system === 'res') {
      const rrows = new Map(readResources(proj).map(x => [x.id, x])), otr = c.calcOvertime === false ? null : otRule(proj);   // overtime surcharge (F57 tiers and objects) as in the assignment cost
      for (const a of proj.activities) {
        if (!a.req || !runs(ctx, a)) continue;
        const days = actDays(ctx, a), h = hpdOf(ctx, a), w = curveWeights(a.curve, days.length), sd = sliceShares(ctx, a);
        for (const [rid, u] of Object.entries(a.req)) {
          const r = proj.resources.find(x => x.id === rid); if (!r || !(u > 0)) continue;
          const ot = c.calcOvertime === false || !rrows.get(rid) ? 1 : otFactor(proj, otr, rrows.get(rid), a.cal || proj.defaultCal);
          pushLine(c, { kind: 'assignment', obj: a.id + '|' + rid, act: a.id, res: rid, phase: phaseOf(a), label: a.id + ' ' + rid },
            days.map((t, k) => { const f = sd ? sd.h[k] / h * w[k] : w[k]; return [t, ot * u * resourceDayCost(proj, rid, num(r.rate), parseDay(dayToIso(startIso, t))) * cardFactor(model, c, t, startIso) * f, u * h * f]; }));
        }
      }
    } else if (c.system === 'ld') {
      const mk = (ctx.cpm && ctx.cpm.makespan) || 0;
      const wd = projectDays(ctx).length, late = proj.deadlineWd != null ? Math.max(0, wd - proj.deadlineWd) : 0;
      const last = Math.max(0, Math.ceil(mk) - 1);
      pushLine(c, { kind: 'project', obj: '', phase: '(project)', label: c.name }, late > 0 ? [[last, late * rateAt(model, c, last, startIso), late]] : [[last, 0, 0]]);
    }
  }

  // 2 entries
  for (const e of model.entries) {
    const c = compById.get(e.comp);
    if (!c || c.system || c.basis === 'amount' || c.basis === 'formula') continue;
    const tg = targets(model, ctx, e, matEvents);
    if (!tg) { issues.push({ entry: e.id, text: 'object ' + e.kind + ' ' + e.obj + ' is not in the project' }); continue; }
    const hourOv = e.hour != null && e.hour !== '' ? +e.hour : null, volOv = e.vol != null && e.vol !== '' ? +e.vol : null;
    tg.forEach((g, gi) => {
      const n = Math.max(1, g.days.length), cw = g.act && g.act.curve ? curveWeights(g.act.curve, g.days.length) : null;
      const sh = g.act && !g.material ? sliceShares(ctx, g.act) : null, hp = sh ? hpdOf(ctx, g.act) : 8, part = (x, k) => (sh ? x * sh.w[k] : x / n); // a Spider plan: each day takes its share of the working time; the day grid keeps x / n, bit for bit
      const daily = g.days.map((t, k) => {
        const r = rateAt(model, c, t, startIso);
        const h = sh ? sh.h[k] * g.hours(t) / hp : g.hours(t);
        const fixAmt = part(num(e.fix) * (c.basis === 'fixed' ? r : 1), k);
        const hourAmt = (hourOv != null ? hourOv : c.basis === 'hour' ? r : 0) * h;
        const volAmt = part((volOv != null ? volOv : c.basis === 'volume' ? r : 0) * g.vol, k);
        const wdAmt = c.basis === 'wd' ? r : 0;
        const q = (c.basis === 'fixed' ? part(num(e.fix), k) : 0) + (hourOv != null || c.basis === 'hour' ? h : 0) + (volOv != null || c.basis === 'volume' ? part(g.vol, k) : 0) + (c.basis === 'wd' ? 1 : 0);
        const f = cw ? cw[k] : 1;
        return [t, (fixAmt + hourAmt + volAmt + wdAmt) * (g.weight || (g.material ? 1 : 1)) * f, q * (g.weight || 1) * f];
      });
      pushLine(c, { kind: e.kind, obj: e.obj, entry: e.id, act: g.act ? g.act.id : null, res: g.res || (e.kind === 'resource' ? e.obj : null), mat: g.mat || null, phase: g.act ? phaseOf(g.act) : (g.phase || (e.kind === 'phase' ? e.obj : '(project)')), label: e.kind + ' ' + e.obj, hours: g.days.length * g.hours(0) },
        daily, { fact: gi === 0 ? e.fact : null });
    });
  }

  // 2b fixed cost of assignments (Spider help 'Fixed cost of assignments', F104 asg.fixedCost): once per assignment whatever the duration, volume and units,
  // booked on the fixed component and spread over the activity's days like a Fix entry (curve, discount and actual / planned split apply)
  const asgFixed = (((extOf(proj, 'F104') || {}).props || {}).asg) || {}, fxc = compById.get('FX');
  for (const [k, v] of Object.entries(asgFixed)) {
    const amt = num(v && v.fixedCost), [aid, kd, code] = k.split('|'), a = byId0(aid);
    if (!(amt > 0) || !a || !runs(ctx, a)) continue;
    if (!fxc) { issues.push({ entry: k, text: 'fixed cost of ' + k + ' needs the fixed component FX' }); continue; }
    const days = actDays(ctx, a), w = curveWeights(a.curve, days.length), sh = sliceShares(ctx, a), nd = Math.max(1, days.length);
    pushLine(fxc, { kind: 'assignment', obj: aid + '|' + code, act: aid, res: kd === 'r' ? code : null, phase: phaseOf(a), label: aid + ' ' + code },
      days.map((t, i) => { const f = (sh ? sh.w[i] : 1 / nd) * w[i]; return [t, amt * rateAt(model, fxc, t, startIso) * f, amt * f]; }));
  }

  // 3 estimate lines (amount) and formulas, in dependency order
  const totalOf = (id) => (compRows[id] ? compRows[id].total : 0);
  const estimate = (c, value, formulaTotal) => {
    const dist = model.options.distribution;
    const days = projectDays(ctx); const last = Math.max(0, days.length - 1);
    let daily;
    if (!days.length) daily = [[0, value, 1]];
    else if (dist === 'start') daily = [[days[0], value, 1]];
    else if (dist === 'finish') daily = [[days[last], value, 1]];
    else daily = days.map(t => [t, value / days.length, 1 / days.length]);
    const ln = pushLine(c, { kind: 'estimate', obj: '', phase: '(estimate)', label: c.name }, daily);
    ln.qty = c.basis === 'formula' ? (formulaTotal != null ? formulaTotal : 0) : num(c.quantity);
    compRows[c.id].qty = ln.qty;
  };
  for (const c of model.components) if (c.basis === 'amount' && !c.system) estimate(c, num(c.quantity) * num(c.unitCost), null);
  for (const id of fcheck.order) {
    const c = compById.get(id), p = fcheck.parsed[id];
    if (!c || !p || !p.ok) continue;
    const ev = evaluate(c.formula, model.components, totalOf, model.userFields);
    if (!ev.ok) { compRows[id].error = ev.error; continue; }
    compRows[id].formulaTotal = ev.value;
    if (c.basis === 'formula') estimate(c, ev.value * num(c.unitCost), ev.value);
  }
  for (const [id, msg] of Object.entries(fcheck.errors)) if (compRows[id]) compRows[id].error = msg;
  // an amount component that carries a formula for reference only (C7): its formula total is shown beside, never applied

  // roll-ups
  const byPhase = {}, byActivity = {};
  const sum = (m, k, ln) => { const r = m[k] || (m[k] = { key: k, planned: 0, actual: 0, total: 0 }); r.planned += ln.planned; r.actual += ln.actual; r.total += ln.total; };
  const daily = new Map();
  let planned = 0, actual = 0;
  for (const ln of lines) {
    sum(byPhase, ln.phase, ln); if (ln.act) sum(byActivity, ln.act, ln);
    planned += ln.planned; actual += ln.actual;
    for (const [t, v] of ln.daily) { const d = daily.get(t) || { actual: 0, planned: 0 }; if (t < dd) d.actual += v; else d.planned += v; daily.set(t, d); }
  }
  for (const r of Object.values(compRows)) r.total = r.actual + r.planned;
  return { lines, components: compRows, byPhase, byActivity, total: { planned, actual, total: planned + actual }, daily, issues, formulaErrors: fcheck.errors, model };
}

/** Time-phased profile: buckets 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly'; actual before the data date, planned from it. */
export function profileOf(calc, ctx, kind = 'weekly') {
  return bucketSeries(calc.daily, ctx.startIso, kind);
}

// ---------------------------------------------------------------- reconcile (the numbers must agree to the cent)
/** Checks the screens print as chips: component sum = phase sum = profile sum, and each default component against the app's own number. */
export function reconcile(calc, ctx, engine) {
  const checks = [];
  const cent = (a, b) => Math.abs(r2(a) - r2(b)) < 0.005;
  const T = calc.total.total;
  const phaseSum = Object.values(calc.byPhase).reduce((s, r) => s + r.total, 0);
  const compSum = Object.values(calc.components).reduce((s, r) => s + r.total, 0);
  let profSum = 0; calc.daily.forEach(v => { profSum += v.actual + v.planned; });
  checks.push({ id: 'phases', label: 'phases add up to the total', a: phaseSum, b: T, ok: cent(phaseSum, T) });
  checks.push({ id: 'components', label: 'components add up to the total', a: compSum, b: T, ok: cent(compSum, T) });
  checks.push({ id: 'profile', label: 'time-phased profile adds up to the total', a: profSum, b: T, ok: cent(profSum, T) });
  if (engine && ctx.cpm && ctx.cpm.makespanWd != null) {
    const c = engine.computeCosts(ctx.project, ctx.cpm);
    const td = calc.components.TD, ld = calc.components.LD;
    // on the Spider profile the dates (so the working days) are Spider's: the day-grid figure is then a reference, not a test
    const same = ctx.cpm.makespanWd === projectDays(ctx).length;
    if (td) checks.push({ id: 'td', label: 'time-dependent cost equals the Dashboard / Time-Cost figure', a: td.total, b: c.timeCost, ok: !same || cent(td.total, c.timeCost), note: same ? null : 'Spider dates differ from the day grid' });
    if (ld) checks.push({ id: 'ld', label: 'delay penalty equals the Time-Cost figure', a: ld.total, b: c.penalty, ok: !same || cent(ld.total, c.penalty), note: same ? null : 'Spider dates differ from the day grid' });
  }
  return { ok: checks.every(c => c.ok), checks, total: T };
}

/** Total of the components flagged for a use: 'risk' (cost-risk run) or 'sched' (cost-constrained scheduling), by day. */
export function costByUse(calc, model, use) {
  const ids = new Set(model.components.filter(c => c[use]).map(c => c.id));
  const daily = new Map(); let total = 0;
  for (const ln of calc.lines) {
    if (!ids.has(ln.comp)) continue;
    for (const [t, v] of ln.daily) { daily.set(t, (daily.get(t) || 0) + v); total += v; }
  }
  return { total, daily, components: [...ids] };
}

// ---------------------------------------------------------------- migration from today's Time-Cost setup (default components)
/** Fixed amounts the Time-Cost setup holds (per-activity fixed, lump sums) become FX entries, so the old and the new total agree. */
export function migrateFixedFromSetup(model, project, setup) {
  let m = model;
  const fx = m.components.find(c => c.id === 'FX'); if (!fx) return { model: m, added: 0 };
  const ids = new Set(project.activities.map(a => a.id));
  let added = 0;
  for (const [id, v] of Object.entries((setup && setup.activities) || {})) {
    const amt = num(v && (v.fixed ?? v.normal)); if (!(amt !== 0) || !ids.has(id)) continue;
    if (m.entries.some(e => e.comp === 'FX' && e.kind === 'activity' && e.obj === id)) continue;
    const r = addEntry(m, { comp: 'FX', kind: 'activity', obj: id, fix: amt }); if (r.ok) { m = r.model; added++; }
  }
  // lump sums per activity, or split equally over the activities of a WBS node (the Time-Cost setup's lumpSums), keep working as fixed entries
  const under = (code, node) => !!code && (code === node || String(code).startsWith(node + '.'));
  for (const l of (setup && setup.lumpSums) || []) {
    const amt = num(l && l.amount); if (!(amt !== 0)) continue;
    const targets = project.activities.filter(a => (l.act ? a.id === l.act : under(a.wbs, l.wbs)) && a.status !== 'Complete' && a.kind !== 'LOE');
    for (const a of targets) { const r = addEntry(m, { comp: 'FX', kind: 'activity', obj: a.id, fix: amt / targets.length }); if (r.ok) { m = r.model; added++; } }
  }
  return { model: m, added };
}

// ---------------------------------------------------------------- the House A estimate (U7) as a fixture: reserve fee 4,010.00 and the centres of F58
export function houseAModel() {
  let m = emptyModel(); m.options = defaultOptions();
  const add = (patch) => { const r = addComponent(m, patch); m = r.model; return r.id; };
  add({ code: 'C1', name: 'Custo Basico', basis: 'amount', quantity: 40100, unitCost: 1 });
  add({ code: 'C2', name: 'Equipamentos', basis: 'amount', quantity: 3500, unitCost: 1 });
  add({ code: 'C3', name: 'Operacao', basis: 'amount', quantity: 2880, unitCost: 1 });
  add({ code: 'C4', name: 'Despesas', basis: 'amount', quantity: 1200, unitCost: 1 });
  add({ code: 'C5', name: 'Taxa de reserva', basis: 'formula', formula: "'Cost:Custo Basico' * 'UserField:cod_cost01'", unitCost: 1 });
  // income: unit cost -3.234 on a quantity that gives -55,000.00; its formula (EUR funding) is shown beside, not converted
  add({ code: 'C6', name: 'Financiamento', basis: 'amount', quantity: 55000 / 3.234, unitCost: -3.234, formula: "'UserField:eur_funding'" });
  m = setUserField(m, 'cod_cost01', 0.10); m = setUserField(m, 'eur_funding', 27368.58);
  return m;
}

// ---------------------------------------------------------------- for the other cost screens
/**
 * The cost items of the components flagged use-in-risk and Monte Carlo (f_UseInRisk and f_DoMC, both on), in the shape the cost-risk run reads (views/analysis/risk/common.jsx pricedCost):
 * { items: { [activityId]: { timeDep, fixed } }, total }. timeDep = lines priced per working day or per hour (they follow the sampled duration),
 * fixed = lines priced as a fixed amount, per volume or as an estimate; project-level lines (time-related cost) are returned as `projectLevel`.
 */
export function riskItems(calc, model) {
  const use = new Map(model.components.filter(c => c.risk && c.doMC !== false).map(c => [c.id, c]));
  const items = {}; let total = 0, projectLevel = 0;
  for (const ln of calc.lines) {
    const c = use.get(ln.comp); if (!c || !(ln.total > 0)) continue;
    total += ln.total;
    if (!ln.act) { projectLevel += ln.total; continue; }
    const it = items[ln.act] || (items[ln.act] = { timeDep: 0, fixed: 0 });
    if (c.basis === 'wd' || c.basis === 'hour' || c.system === 'res') it.timeDep += ln.total; else it.fixed += ln.total;
  }
  return { items, total, projectLevel };
}
/** Compare the FX (fixed) component with the fixed amounts the Time-Cost setup prices: price = priceProject(...). null when the setup holds no fixed amount. */
export function reconcileTimeCost(calc, price) {
  const fixed = Object.values((price && price.per) || {}).reduce((s, r) => s + (+r.fixed || 0), 0);
  if (!(fixed > 0) || !calc.components.FX) return null;
  return { id: 'tc', label: 'fixed costs equal the Time-Cost setup', a: calc.components.FX.total, b: fixed, ok: Math.abs(r2(calc.components.FX.total) - r2(fixed)) < 0.005 };
}
