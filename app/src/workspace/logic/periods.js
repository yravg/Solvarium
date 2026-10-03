// Time-varying resource data (F57): availability and cost periods with recurrence, seasonal productivity, overtime rules and pay tiers, production
// events. Pure. The data lives in project.ext.F57 (saved with every version):
//
//   ext.F57 = { v: 1,
//     avail:  { [resourceId]: [{ id, start 'YYYY-MM-DD', finish 'YYYY-MM-DD' (inclusive), qty, cost (per day, optional), repeat: 'none' | 'weekly' | 'monthly' | 'yearly' }] },
//     prod:   { [resourceId]: { months: [12 percentages, Jan..Dec], repeat: true } },
//     ot:     { rules: [...] , ... }  events: { [resourceId]: [...] } }          (the other tables are defined where they are used below)
//
// What the engines do with it (stated, not hidden): the availability periods feed the loading and overload reports of F14 and the histogram's
// stepped "available" line; the Spider levelling books against the resource's constant Number, so a period that changes the quantity is shown and
// reported but not enforced by the levelling (the window says so). A resource that is NOT available at all (quantity 0) can be turned into
// calendar exceptions of the resource's own Spider calendar, which the Spider CPM and RSC do use (effective calendar): see unavailabilityExceptions().
import { readResources } from './resModel.js';

const DAY = 86400000;
export const REPEATS = ['none', 'weekly', 'monthly', 'yearly'];
export const parseDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
export const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

const addMonths = (ms, k) => { const d = new Date(ms), day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + k); const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(day, last)); return d.getTime(); };

/** the start (ms) of the instance of `period` that covers day `dayMs`, or null. A repeating period covers the same stretch every week / month / year from its first one on. */
export function periodCovers(period, dayMs) {
  const s = parseDay(period.start), f = parseDay(period.finish);
  if (s == null || f == null || f < s) return null;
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

/** (resource row, project day) -> available quantity, or undefined when no resource has periods (the loading then uses the constant capacity). */
export function availabilityFn(project, day0Ms) {
  const x = project && project.ext && project.ext.F57;
  const av = x && x.avail;
  if (!av || !Object.values(av).some(l => l && l.length)) return undefined;
  const ev = x.events;
  const evFn = ev ? eventsFn(project, ev, day0Ms) : null;
  return (r, t) => availableOn(r.cap, av[r.id], day0Ms + t * DAY) + (evFn ? evFn(r.id, t) : 0);
}

// production events are added in the production section below (kept next to their tests)
function eventsFn() { return null; }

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
export function baseOf(project, rid) { const r = readResources(project).find(x => x.id === rid); return r ? { qty: r.cap, cost: r.perHour * 8 } : { qty: 0, cost: 0 }; }
