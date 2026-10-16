// Time-varying resource data (F57): availability and cost periods with recurrence, seasonal productivity, overtime rules and pay tiers, production
// events. Pure. The data lives in project.ext.F57 (saved with every version):
//
//   ext.F57 = { v: 1,
//     avail:  { [resourceId]: [{ id, start 'YYYY-MM-DD', finish 'YYYY-MM-DD' (inclusive), qty, cost (per day, optional), repeat: 'none' | 'weekly' | 'monthly' | 'yearly' }] },
//     prod:   { [resourceId]: { months: [12 percentages, Jan..Dec], repeat: true } },
//     ot:     { rules: [...] , ... }  events: { [resourceId]: [...] } }          (the other tables are defined where they are used below)
//
// What the engines do with it (stated, not hidden): the availability periods feed the loading and overload reports of F14 and the histogram's
// stepped "available" line; the Spider levelling enforces them once applyAvailability() has copied them to spiderSource.schedmate.availability (rscAvailability(); spiderRsc.js firstConflict: capacity per period, jump to the period end).
// A resource that is NOT available at all (quantity 0) can also be turned into
// calendar exceptions of the resource's own Spider calendar, which the Spider CPM and RSC do use (effective calendar): see applyUnavailability().
import { readOvertimeObjects } from './overtimeObjects.js';
import { readResources, readAssignments, srcOf, extOf, withExt, hoursPerDay, activityHours, setActivityHours, otRule, otBaseHours, str, num, round6 } from './resModel.js';
import { normalizeRule, checkTier, timeFactor } from './overtime.js';
import { weekShifts } from './calShifts.js';
import { formatSpiderDate } from '../../io/spider.js';
import { spiderFingerprint, spiderResourceFingerprint } from '../../io/spider.js';

const DAY = 86400000;
export const REPEATS = ['none', 'weekly', 'monthly', 'yearly'];
export const parseDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
export const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

const addMonths = (ms, k) => { const d = new Date(ms), day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + k); const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(day, last)); return d.getTime(); };

/** the start (ms) of the instance of `period` that covers day `dayMs`, or null. A repeating period covers the same stretch every week / month / year from its first one on. */
export function periodCovers(period, dayMs) {
  const s = parseDay(period.start), f = parseDay(period.finish);
  if (s == null || f == null || f < s || period.use === false) return null; // use:false = the period is kept but not used in calculations (Spider 'Use in calculations')
  if (dayMs < s) return null;
  const rep = period.repeat || 'none';
  if (rep === 'none') return dayMs <= f ? s : null;
  const len = f - s;
  if (rep === 'weekly') { const k = Math.floor((dayMs - s) / (7 * DAY)); const st = s + k * 7 * DAY; return dayMs - st <= len ? st : null; }
  const step = rep === 'yearly' ? 12 : 1;
  const d0 = new Date(s), d1 = new Date(dayMs);
  const approx = Math.floor(((d1.getUTCFullYear() - d0.getUTCFullYear()) * 12 + (d1.getUTCMonth() - d0.getUTCMonth())) / step);
  for (const k of [approx, approx - 1]) { if (k < 0) continue; const st = addMonths(s, k * step), en = st + len; if (dayMs >= st && dayMs <= en) return st; }
  return null;
}

/** Available quantity of a resource on a day: the covering period with the latest start wins (a leave week inside a longer period), else the base quantity. */
export function availableOn(base, periods, dayMs) {
  let best = null, bestStart = -Infinity;
  for (const p of periods || []) {
    const st = periodCovers(p, dayMs);
    if (st != null && st >= bestStart) { best = p; bestStart = st; }
  }
  return best && Number.isFinite(+best.qty) ? +best.qty : base;
}
/** Cost per day on a day: the covering period's cost, else the base. */
export function costOn(baseCost, periods, dayMs) {
  let best = null, bestStart = -Infinity;
  for (const p of periods || []) { const st = periodCovers(p, dayMs); if (st != null && st >= bestStart && p.cost != null && p.cost !== '') { best = p; bestStart = st; } }
  return best ? +best.cost : baseCost;
}
/**
 * Cost per day of resource `rid` on day `dayMs` (the resource's base day rate `base` when no cost period covers it). A period's cost is the sum of the cost components
 * in its properties (F104 resPeriod, key `<resource>|<period id>`) when it has any, else its Cost cell; a period whose "Use in calculations" is off is skipped.
 */
export function resourceDayCost(project, rid, base, dayMs) {
  const list = ((project.ext && project.ext.F57 && project.ext.F57.avail) || {})[rid];
  if (!list || !list.length) return base;
  const pr = (((project.ext || {}).F104 || {}).props || {}).resPeriod || {};
  const eff = list.filter(p => (pr[rid + '|' + p.id] || {}).use !== false).map(p => {
    const cs = (pr[rid + '|' + p.id] || {}).comps;
    return cs && cs.length ? { ...p, cost: cs.reduce((a, c) => a + (+c.value || 0), 0) } : p;
  });
  return costOn(base, eff, dayMs);
}

/**
 * Availability periods as instants for the Spider RSC leveller (spiderRsc.js `model.resources.get(code).avail`): { [resourceId]: [{ s, f, cap }] }, [s, f) in ms,
 * only the stretches a period covers (the base Number applies elsewhere), the latest-starting covering period wins, repeats expanded over [fromMs, toMs].
 */
export function rscAvailability(project, fromMs, toMs) {
  const av = (project && project.ext && project.ext.F57 && project.ext.F57.avail) || {}, out = {};
  const d0 = Math.floor(fromMs / DAY) * DAY;
  for (const id of Object.keys(av)) {
    const list = av[id] || []; if (!list.length) continue;
    const rows = [];
    for (let d = d0; d <= toMs; d += DAY) {
      let best = null, bs = -Infinity;
      for (const p of list) { const st = periodCovers(p, d); if (st != null && st >= bs && Number.isFinite(+p.qty)) { best = p; bs = st; } }
      if (!best) continue;
      const last = rows[rows.length - 1];
      if (last && last.f === d && last.cap === +best.qty) last.f = d + DAY; else rows.push({ s: d, f: d + DAY, cap: +best.qty });
    }
    if (rows.length) out[id] = rows;
  }
  return out;
}

/**
 * (resource row, project day) -> available quantity of that day: the base quantity, changed by the availability periods and by the production events.
 * undefined when the project has neither (the loading then uses the constant capacity). plan = { S, F } of the plan shown (anchored events follow its activities).
 */
export function availabilityFn(project, day0Ms, plan = null) {
  const x = project && project.ext && project.ext.F57;
  const av = (x && x.avail) || {}, ev = (x && x.events) || {};
  const hasAv = Object.values(av).some(l => l && l.length), hasEv = Object.values(ev).some(l => l && l.length);
  if (!hasAv && !hasEv) return undefined;
  const evFn = hasEv ? eventsFn(ev, day0Ms, plan) : null, zero = (x && x.zeroBase) || {};
  return (r, t) => availableOn(zero[r.id] ? 0 : r.cap, av[r.id], day0Ms + t * DAY) + (evFn ? evFn(r.id, t) : 0);
}

// ------------------------------------------------------------------------------------------------------------ production events
/** a production event: { id, kind: 'date' | 'start' | 'finish', date 'YYYY-MM-DD', act, offset (days), delta (+ / - quantity) } */
export const EVENT_KINDS = ['date', 'start', 'finish'];
/** the project day an event takes effect: a date, or the start / finish (exclusive, so the day after the last working day) of its activity in the plan, plus its offset */
export function eventDay(ev, plan, day0Ms) {
  if (ev.kind === 'date') { const d = parseDay(ev.date); return d == null ? null : Math.round((d - day0Ms) / DAY); }
  const base = plan && (ev.kind === 'start' ? plan.S : plan.F)[ev.act];
  return base == null ? null : base + (Number(ev.offset) || 0);
}
/** (resource id, day) -> units added by the events up to and including that day */
export function eventsFn(events, day0Ms, plan) {
  const byRes = {};
  for (const [rid, list] of Object.entries(events)) byRes[rid] = (list || []).map(e => ({ d: eventDay(e, plan, day0Ms), delta: Number(e.delta) || 0 })).filter(e => e.d != null).sort((a, b) => a.d - b.d);
  return (rid, t) => { let s = 0; for (const e of byRes[rid] || []) { if (e.d > t) break; s += e.delta; } return s; };
}
/** the stepped available line of a resource over days 0..span: [{ d, qty }] at every change, the quantity before the first one included */
export function eventSteps(project, rid, plan, day0Ms, span) {
  const x = extOf(project, 'F57') || {}, list = (x.events || {})[rid] || [], r = readResources(project).find(q => q.id === rid);
  const base = r && !(x.zeroBase && x.zeroBase[rid]) ? r.cap : 0, fn = eventsFn({ [rid]: list }, day0Ms, plan);
  const days = [...new Set(list.map(e => eventDay(e, plan, day0Ms)).filter(d => d != null && d >= 0 && d <= span))].sort((a, b) => a - b);
  const steps = [{ d: 0, qty: availableOn(base, ((x.avail || {})[rid] || []), day0Ms) + fn(rid, 0) }];
  for (const d of days) { const q = availableOn(base, ((x.avail || {})[rid] || []), day0Ms + d * DAY) + fn(rid, d); if (q !== steps[steps.length - 1].qty) steps.push({ d, qty: q }); }
  return steps;
}
export function checkEvent(e) {
  if (!EVENT_KINDS.includes(e.kind)) return 'kind';
  if (e.kind === 'date' && parseDay(e.date) == null) return 'date';
  if (e.kind !== 'date' && !str(e.act)) return 'act';
  if (!(Number.isFinite(+e.delta) && +e.delta !== 0)) return 'delta';
  if (e.offset != null && e.offset !== '' && !Number.isFinite(+e.offset)) return 'offset';
  return null;
}

/** consumables of a pool resource: ext.F57.consume[rid] = [{ unit, perHour }] per resource-hour. consumption of an activity = its resource-hours x perHour. -> { act: { unit: amount } } and totals */
export function consumption(project, rid, assignments = readAssignments(project)) {
  const list = (((extOf(project, 'F57') || {}).consume || {})[rid]) || [], byAct = {}, total = {};
  for (const r of assignments.rows) {
    const hours = r.members ? r.members.filter(m => m.res === rid).reduce((s, m) => s + m.hours, 0) : r.code === rid ? r.hours : 0;
    if (!hours) continue;
    const o = byAct[r.act] || (byAct[r.act] = { hours: 0, units: {} });
    o.hours += hours;
    for (const c of list) { const v = hours * (Number(c.perHour) || 0); o.units[c.unit] = (o.units[c.unit] || 0) + v; total[c.unit] = (total[c.unit] || 0) + v; }
  }
  return { byAct, total, list };
}

/** the rows of a periods table in start order, with the derived "Qty %" and "Cost %" against the previous period (the first against the base) */
export function periodRows(base, baseCost, periods) {
  const rows = [...(periods || [])].map(p => ({ ...p, _s: parseDay(p.start) ?? 0 })).sort((a, b) => a._s - b._s);
  let pq = base, pc = baseCost;
  return rows.map(p => {
    const q = +p.qty, c = p.cost == null || p.cost === '' ? null : +p.cost;
    const out = { ...p, qtyPct: pq > 0 && Number.isFinite(q) && q !== pq ? Math.round((q - pq) / pq * 1000) / 10 : null, costPct: pc > 0 && c != null && c !== pc ? Math.round((c - pc) / pc * 1000) / 10 : null };
    delete out._s;
    if (Number.isFinite(q)) pq = q; if (c != null) pc = c;
    return out;
  });
}

/** validate one period: null or the first problem ('dates' | 'order' | 'qty' | 'cost' | 'repeat') */
export function checkPeriod(p) {
  if (parseDay(p.start) == null || parseDay(p.finish) == null) return 'dates';
  if (parseDay(p.finish) < parseDay(p.start)) return 'order';
  if (!(Number.isFinite(+p.qty) && +p.qty >= 0)) return 'qty';
  if (p.cost != null && p.cost !== '' && !(Number.isFinite(+p.cost) && +p.cost >= 0)) return 'cost';
  if (p.repeat && !REPEATS.includes(p.repeat)) return 'repeat';
  return null;
}
/** the resources' base quantity and cost per day, for the table's first row */
export function baseOf(project, rid) { const r = readResources(project).find(x => x.id === rid); return r ? { qty: r.cap, cost: r.perHour * hoursPerDay(project, project.defaultCal) } : { qty: 0, cost: 0 }; }

// ------------------------------------------------------------------------------------------------------------ writers
const clone = (x) => JSON.parse(JSON.stringify(x));
const f57 = (p) => clone(extOf(p, 'F57') || { v: 1 });
/** replace the availability / cost periods of a resource -> { project } | { error: 'unknown' | 'dates' | 'order' | 'qty' | 'cost' | 'repeat' } */
export function setPeriods(project, rid, periods) {
  if (!project.resources.some(r => r.id === rid)) return { error: 'unknown' };
  for (const p of periods) { const e = checkPeriod(p); if (e) return { error: e }; }
  const x = f57(project); x.avail = x.avail || {};
  const list = periods.map((p, i) => ({ id: p.id || 'p' + (i + 1), start: p.start, finish: p.finish, qty: +p.qty, ...(p.cost != null && p.cost !== '' ? { cost: +p.cost } : {}), repeat: p.repeat || 'none', ...(p.use === false ? { use: false } : {}), ...(str(p.note) ? { note: str(p.note) } : {}) }));
  if (list.length) x.avail[rid] = list; else delete x.avail[rid];
  return { project: withExt(project, 'F57', x) };
}

/** production events of a resource (replaces the list) -> { project } | { error: 'unknown' | 'kind' | 'date' | 'act' | 'delta' | 'offset' } */
export function setEvents(project, rid, events, { zeroBase } = {}) {
  if (!project.resources.some(r => r.id === rid)) return { error: 'unknown' };
  for (const e of events) { const c = checkEvent(e); if (c) return { error: c }; }
  const x = f57(project); x.events = x.events || {};
  if (zeroBase !== undefined) { x.zeroBase = x.zeroBase || {}; if (zeroBase) x.zeroBase[rid] = true; else delete x.zeroBase[rid]; }
  const list = events.map((e, i) => ({ id: e.id || 'e' + (i + 1), kind: e.kind, ...(e.kind === 'date' ? { date: e.date } : { act: e.act, offset: Number(e.offset) || 0 }), delta: +e.delta }));
  if (list.length) x.events[rid] = list; else delete x.events[rid];
  return { project: withExt(project, 'F57', x) };
}
/** consumables of a pool resource: [{ unit, perHour }] per resource-hour */
export function setConsumables(project, rid, list) {
  if (!project.resources.some(r => r.id === rid)) return { error: 'unknown' };
  if (list.some(c => !str(c.unit).trim() || !(Number.isFinite(+c.perHour) && +c.perHour >= 0))) return { error: 'consume' };
  const x = f57(project); x.consume = x.consume || {};
  if (list.length) x.consume[rid] = list.map(c => ({ unit: str(c.unit).trim(), perHour: +c.perHour })); else delete x.consume[rid];
  return { project: withExt(project, 'F57', x) };
}

// ------------------------------------------------------------------------------------------------------------ overtime rule
/** the pay-tier example of the Spider acceptance test (AT-050): 16-22 +20 %, 22-24 +50 %, weekend +100 % */
export const OT_PRESET = Object.freeze({
  tiers: [
    { comp: '*', from: '16:00', to: '22:00', days: [0, 1, 2, 3, 4, 5, 6], pct: 20, label: '16-22' },
    { comp: '*', from: '22:00', to: '24:00', days: [0, 1, 2, 3, 4, 5, 6], pct: 50, label: '22-24' },
    { comp: '*', from: '00:00', to: '24:00', days: [5, 6], pct: 100, label: 'weekend' },
  ],
  weekly: { regular: 40, pct: 0 }, applies: 'cost',
});
/** the three pay cases of the tier card, with the working hours behind each one stated (the PRD does not give them): week = [{ day, from, to }] */
export const OT_CASES = Object.freeze([
  { id: 'weekend', rate: 100, segments: [0, 1, 2, 5, 6].map(day => ({ day, from: '08:00', to: '16:00' })), assumed: true, computed: false },
  { id: 'weekdays', rate: 100, segments: [0, 1, 2, 3, 4].map(day => ({ day, from: '08:00', to: '16:00' })), assumed: true, computed: false },
  { id: 'to18', rate: 100, segments: [...[0, 1, 2, 3, 4].map(day => ({ day, from: '08:00', to: '16:00' })), { day: 5, from: '08:00', to: '18:00' }], assumed: true, computed: true },
]);
/** change the overtime rule of the project; null removes it -> { project } | { error: 'time' | 'order' | 'days' | 'pct' | 'weekly' } */
export function setOvertime(project, rule) {
  const x = f57(project);
  if (rule == null) { delete x.ot; return { project: withExt(project, 'F57', x) }; }
  for (const t of rule.tiers || []) { const e = checkTier(t); if (e) return { error: e }; }
  if (!(Number(rule.weekly && rule.weekly.regular) > 0) || !(Number(rule.weekly && rule.weekly.pct) >= 0)) return { error: 'weekly' };
  x.ot = normalizeRule(rule);
  return { project: withExt(project, 'F57', x) };
}
/** what the rule does to the project cost: base cost, cost with the tiers, and per resource the factor on the activity calendars: { base, withRule, delta, byRes: [{ id, base, cost, factor }] } */
export function overtimeEffect(project) {
  const A = readAssignments(project), res = readResources(project);
  if (!otRule(project) && !readOvertimeObjects(project).length) return { base: 0, withRule: 0, delta: 0, byRes: [] };
  const byRes = new Map();
  let base = 0, withRule = 0;
  const add = (rid, h, c) => { const r = res.find(x => x.id === rid); if (!r) return; const b = h * r.perHour; const o = byRes.get(rid) || { id: rid, base: 0, cost: 0 }; o.base += b; o.cost += c; byRes.set(rid, o); base += b; withRule += c; };
  for (const row of A.rows) { if (row.members) for (const m of row.members) add(m.res, m.hours, m.cost); else add(row.code, row.hours, row.cost); }
  return { base, withRule, delta: withRule - base, byRes: [...byRes.values()].map(o => ({ ...o, factor: o.base ? o.cost / o.base : 1 })) };
}

/**
 * Overtime "cost-time" (rule.applies): the work is done in the week extended by the tier windows, so each activity that has resources needs its work content divided
 * by timeFactor(). -> { rows: [{ act, name, baseHours, hours, factor }] }, [] unless the rule is in cost-time mode. The day grid holds whole days: hours round UP to a day (never promises a gain the grid cannot show).
 */
export function overtimeTimeEffect(project) {
  const rule = otRule(project);
  if (!rule || rule.applies !== 'cost-time') return { rows: [] };
  const A = readAssignments(project), rows = [];
  for (const a of project.activities) {
    if (!(a.dur > 0) || !(A.byAct.get(a.id) || []).length) continue;
    const cal = a.cal || project.defaultCal, hpd = hoursPerDay(project, cal), f = timeFactor(rule, weekShifts(project, cal));
    if (!(f > 1)) continue;
    const baseHours = otBaseHours(project, a, activityHours(project, a)), h = baseHours / f;
    rows.push({ act: a.id, name: a.name, baseHours, hours: srcOf(project) ? round6(h) : Math.ceil(h / hpd - 1e-9) * hpd, factor: f });
  }
  return { rows };
}
/**
 * Write the shortened durations of overtimeTimeEffect (remembering each activity's own hours in ext.F57.otApplied, so a second apply does not shorten twice and the
 * assignments keep their work content); { remove: true } restores them. -> { project, rows } | { error: 'mode' }
 */
export function applyOvertimeTime(project, { remove = false } = {}) {
  const x = f57(project), applied = x.otApplied || {};
  let next = project;
  if (remove) {
    for (const [act, b] of Object.entries(applied)) {
      const a = next.activities.find(q => q.id === act);
      if (a && Math.abs(activityHours(next, a) - b.hours) < 1e-6) { const r = setActivityHours(next, act, b.baseHours); if (!r.error) next = r.project; } // an activity edited since stays as edited
    }
    delete x.otApplied;
    return { project: withExt(next, 'F57', x) };
  }
  const rule = otRule(project);
  if (!rule || rule.applies !== 'cost-time') return { error: 'mode' };
  const rows = overtimeTimeEffect(project).rows;
  for (const r of rows) { const w = setActivityHours(next, r.act, r.hours); if (!w.error) { next = w.project; applied[r.act] = { baseHours: r.baseHours, hours: r.hours }; } }
  x.otApplied = applied;
  return { project: withExt(next, 'F57', x), rows };
}

// ------------------------------------------------------------------------------------------------------------ zero availability -> calendar exceptions (Spider)
/** the periods of a resource with quantity 0: the resource is not there. The Spider calculation can honour exactly these, through the resource's calendar. */
export const zeroPeriods = (project, rid) => ((((extOf(project, 'F57') || {}).avail || {})[rid]) || []).filter(p => +p.qty === 0 && !checkPeriod(p));
const UNIT = { weekly: 'Week', monthly: 'Month', yearly: 'Year' };
/**
 * Write the quantity-0 periods of a resource into a calendar of its own in the Spider source: a copy of the resource's calendar (or the main one) with one
 * exception per period (non-working, repeating weekly / monthly / yearly as the period does), set as the resource's calendar. The activity's effective calendar is
 * its own AND the resource's, so the CPM and the levelling do not work on that resource in those periods. Idempotent: the copy is rebuilt.
 * -> { project, calendar } | { error: 'no-source' | 'none' | 'unknown' }
 */
export function applyUnavailability(project, rid) {
  const src = srcOf(project);
  if (!src) return { error: 'no-source' };
  const row = (src.resources || []).find(r => str(r.Code) === rid); if (!row) return { error: 'unknown' };
  const zero = zeroPeriods(project, rid); if (!zero.length) return { error: 'none' };
  const s = clone(src), cal0 = str(row.Calen), main = str(s.obsCont && s.obsCont[0] && s.obsCont[0].Calen) || (s.calendars || []).find(c => str(c.Main) === 'Main')?.Code || (s.calendars || [])[0]?.Code;
  let baseCode = cal0 || main; if (/~off$/.test(baseCode || '')) baseCode = baseCode.replace(new RegExp('-' + rid + '~off$'), '');
  const base = (s.calendars || []).find(c => str(c.Code) === baseCode); if (!base) return { error: 'unknown' };
  const code = `${baseCode}-${rid}~off`;
  s.calendars = (s.calendars || []).filter(c => str(c.Code) !== code); s.excepts = (s.excepts || []).filter(e => !str(e.Code).startsWith(`${rid}~off`));
  s.calendarsExcepts = (s.calendarsExcepts || []).filter(r => str(r.Calen) !== code);
  s.calendars.push({ ...base, Code: code, Name: `${str(base.Name, baseCode)} without ${rid}`, Main: 'No' });
  for (const r of (s.calendarsExcepts || []).filter(r => str(r.Calen) === baseCode)) s.calendarsExcepts.push({ Except: r.Except, Calen: code });
  zero.forEach((p, i) => {
    const a = parseDay(p.start), b = parseDay(p.finish) + DAY, ec = `${rid}~off${i + 1}`;
    s.excepts.push({ Code: ec, Name: `${rid} unavailable`, Start: formatSpiderDate(new Date(a)), Fin: formatSpiderDate(new Date(b)), WeekCode: '0', ...(UNIT[p.repeat] ? { f_ExPeriod: '1', f_ExPeriodUnit: UNIT[p.repeat] } : {}) });
    s.calendarsExcepts.push({ Except: ec, Calen: code });
  });
  const r2 = (s.resources || []).find(r => str(r.Code) === rid); r2.Calen = code;
  return { project: { ...project, spiderSource: s }, calendar: code };
}

/**
 * Put the availability periods where the Spider RSC reads them: spiderSource.schedmate.availability = rscAvailability(...) over five years from the earliest period
 * (idempotent; no periods removes the key, so the levelling is then byte-identical to one without). -> { project } | { error: 'no-source' }
 */
export function applyAvailability(project) {
  const src = srcOf(project);
  if (!src) return { error: 'no-source' };
  const av = (extOf(project, 'F57') || {}).avail || {}, starts = Object.values(av).flat().map(p => parseDay(p.start)).filter(v => v != null);
  const table = starts.length ? rscAvailability(project, Math.min(...starts), Math.min(...starts) + 5 * 366 * DAY) : {};
  const s = clone(src), sm = { ...(s.schedmate || {}) };
  if (Object.keys(table).length) sm.availability = table; else delete sm.availability;
  if (Object.keys(sm).length) s.schedmate = sm; else delete s.schedmate;
  return { project: { ...project, spiderSource: s } };
}

/** What the F57 Save does: setPeriods, then (Spider project) applyAvailability so the levelling sees the periods. -> { project } | { error } */
export function savePeriods(project, rid, periods) {
  const r = setPeriods(project, rid, periods);
  if (r.error) return r;
  const a = applyAvailability(r.project);
  return a.error ? r : a;
}

// ------------------------------------------------------------------------------------------------------------ seasonal productivity
/**
 * seasonal productivity of a resource: { months: [12 percentages Jan..Dec], dated: [{ start, finish, pct, repeat? }] } (ext.F57.prod[rid]); a dated period wins over the month.
 * ASSUMED: a productivity period recurs with the same units and rule as a resource period (periodCovers: weekly / monthly / yearly from its first instance on); the docs give the recurrence only for resource periods.
 */
export const seasonOf = (project, rid) => { const c = ((((extOf(project, 'F57') || {}).prod || {})[rid])) || {}; return { months: Array.from({ length: 12 }, (_, i) => (c.months && Number.isFinite(+c.months[i]) ? +c.months[i] : 100)), dated: c.dated || [] }; };
export function seasonalFactor(season, dayMs) {
  let hit = null, st = -Infinity;
  for (const d of season.dated || []) { const s0 = periodCovers(d, dayMs); if (s0 != null && s0 >= st) { hit = d; st = s0; } }
  return (hit ? +hit.pct : season.months[new Date(dayMs).getUTCMonth()]) / 100;
}
export function setSeason(project, rid, season) {
  if (!project.resources.some(r => r.id === rid)) return { error: 'unknown' };
  const months = season.months || [];
  if (months.length !== 12 || months.some(m => !(Number.isFinite(+m) && +m > 0 && +m <= 200))) return { error: 'pct' };
  for (const d of season.dated || []) { if (parseDay(d.start) == null || parseDay(d.finish) == null || parseDay(d.finish) < parseDay(d.start)) return { error: 'dates' }; if (!(+d.pct > 0 && +d.pct <= 200)) return { error: 'pct' }; if (d.repeat && !REPEATS.includes(d.repeat)) return { error: 'repeat' }; }
  const x = f57(project); x.prod = x.prod || {};
  const flat = months.every(m => +m === 100) && !(season.dated || []).length;
  if (flat) delete x.prod[rid]; else x.prod[rid] = { months: months.map(Number), dated: (season.dated || []).map(d => ({ start: d.start, finish: d.finish, pct: +d.pct, ...(d.repeat && d.repeat !== 'none' ? { repeat: d.repeat } : {}), ...(d.use === false ? { use: false } : {}), ...(str(d.note) ? { note: str(d.note) } : {}) })) };
  return { project: withExt(project, 'F57', x) };
}
/**
 * Working days an activity needs when its productive output per day is hpd x factor of that day: starting on project day `start`, each working day of the
 * calendar contributes hpd x factor productive hours until `hours` (the work at normal productivity) are done. -> days (fractional; the last day counts for the part used)
 */
export function seasonalDays({ hours, hpd, start, day0Ms, isWork, season, horizon = 4000 }) {
  let left = hours, days = 0;
  for (let t = Math.max(0, start); t < horizon && left > 1e-9; t++) {
    if (!isWork(t)) continue;
    const f = seasonalFactor(season, day0Ms + t * DAY), cap = hpd * f;
    if (cap <= 0) { days += 1; continue; }
    if (left >= cap - 1e-9) { left -= cap; days += 1; } else { days += left / cap; left = 0; }
  }
  return days;
}
/**
 * The season that governs one assignment: the resource's own (seasonOf) plus the productivity periods of the assignment (F104 asg prodPeriods, key `<act>|r|<resource>`), which win on their days.
 * A period's Productivity is an absolute value, so its factor is value / the assignment's own productivity (`prod`); with "Value change as percentage of previous period" the value is
 * the % change on the previous period's factor (the first one on the assignment's own productivity). A period whose "Use in calculations" is off is skipped.
 */
export function assignmentSeason(project, rid, actId, prod, season = seasonOf(project, rid)) {
  const rows = ((((extOf(project, 'F104') || {}).props || {}).asg || {})[actId + '|r|' + rid] || {}).prodPeriods || [];
  let prev = 1; const dated = [];
  for (const r of [...rows].sort((a, b) => String(a.start).localeCompare(String(b.start)))) {
    if (r.use === false) continue;
    const f = r.pctPrev ? prev * (1 + (+r.value) / 100) : prod > 0 ? +r.value / prod : null;
    if (f == null || !(f >= 0)) continue;
    prev = f; dated.push({ start: r.start, finish: r.finish, pct: f * 100, ...(r.repeat && r.repeat !== 'none' ? { repeat: r.repeat } : {}) });
  }
  return dated.length ? { ...season, dated: [...season.dated, ...dated] } : season;
}
/** the activities a resource's seasonal productivity governs: those where the resource's assignment has a productivity (F11 Prod) */
export function drivenBy(project, rid, assignments = readAssignments(project)) { return [...new Set(assignments.rows.filter(r => r.code === rid && r.prod != null && r.kind === 'res').map(r => r.act))]; }

/**
 * Preview (and build) what a seasonal productivity does to the activities it drives, on the day grid: durations stretch by the days the season costs, the CPM is
 * solved again (E.solveCPM) and the float used and the finish are reported. The start of each activity follows the stretched plan (a few passes until stable).
 * plan = { S } day starts of the plan shown (the unleveled CPM). -> { rows: [{ act, name, base, dur, start, tfBefore, tfAfter }], project (edited copy), finishBefore, finishAfter }
 */
export function seasonalEffect(project, rid, plan, day0Ms, E) {
  const season = seasonOf(project, rid), applied = (extOf(project, 'F57') || {}).prodApplied || {};
  const A = readAssignments(project), acts = drivenBy(project, rid, A);
  const base = (a) => (applied[a.id] ? applied[a.id].baseDur : a.dur);
  const baseP = { ...project, activities: project.activities.map(a => (applied[a.id] ? { ...a, dur: applied[a.id].baseDur } : a)) };
  const cal0 = E.solveCPM(baseP);
  const durs = {}; for (const id of acts) durs[id] = base(project.activities.find(a => a.id === id));
  let S = plan && plan.S ? plan.S : cal0.S, edited = baseP, cpm = cal0;
  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    for (const id of acts) {
      const a = baseP.activities.find(x => x.id === id); if (a.dur <= 0) continue;
      const cal = project.calendars[a.cal || project.defaultCal], hpd = hoursPerDay(project, a.cal || project.defaultCal);
      const d = Math.ceil(seasonalDays({ hours: base(a) * hpd, hpd, start: S[id] ?? 0, day0Ms, isWork: t => !!cal.isWork[t], season: assignmentSeason(project, rid, id, (A.rows.find(r => r.act === id && r.code === rid && r.kind === 'res') || {}).prod, season), horizon: cal.horizon }) - 1e-9);
      const nd = Math.max(base(a), d);
      if (nd !== durs[id]) { durs[id] = nd; moved = true; }
    }
    edited = { ...baseP, activities: baseP.activities.map(a => (a.id in durs && durs[a.id] !== a.dur ? { ...a, dur: durs[a.id] } : a)) };
    cpm = E.solveCPM(edited);
    if (!moved || !cpm.ok) break;
    S = cpm.S;
  }
  const rows = acts.map(id => { const a = baseP.activities.find(x => x.id === id); return { act: id, name: a.name, base: base(a), dur: durs[id], start: (cpm.ok ? cpm.S : cal0.S)[id], tfBefore: cal0.TF ? cal0.TF[id] : null, tfAfter: cpm.ok && cpm.TF ? cpm.TF[id] : null }; });
  return { rows, project: edited, finishBefore: cal0.makespanWd ?? cal0.makespan, finishAfter: cpm.ok ? (cpm.makespanWd ?? cpm.makespan) : null, ok: cpm.ok };
}
/** write the stretched durations (remembering each activity's own duration so a second apply does not stretch twice); { remove: true } restores them */
export function applySeasonal(project, rid, plan, day0Ms, E, { remove = false } = {}) {
  const x = f57(project), applied = x.prodApplied || {};
  if (remove) {
    let next = project;
    for (const [act, b] of Object.entries(applied)) { if (!b.res || b.res !== rid) continue; const r = setActivityHours(next, act, b.baseHours); if (!r.error) next = r.project; delete applied[act]; }
    x.prodApplied = applied; return { project: withExt(next, 'F57', x) };
  }
  const eff = seasonalEffect(project, rid, plan, day0Ms, E); if (!eff.ok) return { error: 'cpm' };
  let next = project;
  for (const r of eff.rows) {
    const a = project.activities.find(q => q.id === r.act), hpd = hoursPerDay(project, a.cal || project.defaultCal);
    if (!applied[r.act]) applied[r.act] = { res: rid, baseDur: a.dur, baseHours: activityHours(project, a) };
    const hours = r.dur === applied[r.act].baseDur ? applied[r.act].baseHours : r.dur * hpd;
    const w = setActivityHours(next, r.act, hours); if (!w.error) next = w.project;
  }
  x.prodApplied = applied;
  return { project: withExt(next, 'F57', x), rows: eff.rows };
}
