// Remaining Labor Units date grid (P6BP-162). Pure: reads the plan the screens show (S / F / makespan of displayData or a level run)
// and books each activity's labor assignment units per day on its remaining working days. The levelled dates are the plan's, never a CPM
// recalculation: an in-progress activity books only its Remaining Duration ending at the plan's finish (on or after the data date),
// a completed one books nothing, a LOE books nothing.
// Periods: day / week / month, bucketed on the project day grid (week = Monday, month = calendar when day0 is given).
const DAY = 86400000;
const num = (v) => { const n = +v; return Number.isFinite(n) ? n : 0; };

// A material, equipment or nonlabor resource is not labor (the same test the table uses for the labor unit columns).
function labor(project, rid, row) {
  const own = String((row && (row.type || row.rsrcType)) || '');
  if (/mat|equip|non/i.test(own)) return false;
  const r = (project.resources || []).find(x => x.id === rid);
  return !/mat|equip|non/i.test(String((r && (r.type || r.kind)) || ''));
}

// Units per day of every labor assignment of the activity, as the histogram books them (a.req is derived from a.asg on import).
function perDayOf(project, a) {
  let sum = 0;
  const rows = Array.isArray(a.asg) ? a.asg : null;
  if (rows) {
    for (const g of rows) {
      if (!g.rsrc || !labor(project, g.rsrc, g)) continue;
      const u = num(g.unitsPerDay) > 0 ? num(g.unitsPerDay) : g.budgeted != null && a.dur > 0 ? num(g.budgeted) / a.dur : 0;
      if (u > 0) sum += u;
    }
    return sum;
  }
  for (const [rid, u] of Object.entries(a.req || {})) if (u > 0 && labor(project, rid)) sum += num(u);
  return sum;
}

// Working days of the activity's calendar in [from, to) (the engine books units on the same days).
function workDays(project, a, from, to) {
  const out = [];
  if (!(to > from)) return out;
  const cal = project.calendars && project.calendars[a.cal || project.defaultCal];
  if (!cal || !cal.workList) { for (let t = Math.max(0, from); t < to; t++) out.push(t); return out; }
  let i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(from, cal.horizon))];
  for (; i < cal.workList.length && cal.workList[i] < to; i++) out.push(cal.workList[i]);
  return out;
}

// The last `d` working days before the plan's finish: the remaining work of an in-progress activity (ASSUMED: Spider's Remaining
// Duration in day-grid days; the levelled finish is where its remaining work ends).
function lastWorkDays(project, a, f, d) {
  const out = [];
  if (!(d > 0) || !(f > 0)) return out;
  const cal = project.calendars && project.calendars[a.cal || project.defaultCal];
  if (!cal || !cal.workList) { for (let t = f - 1; t >= 0 && out.length < d; t--) out.push(t); return out; }
  let i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(f, cal.horizon))] - 1;
  for (; i >= 0 && out.length < d; i--) out.push(cal.workList[i]);
  return out;
}

const monday = (day0, t) => t - ((new Date(day0 + t * DAY).getUTCDay() + 6) % 7);
function bucketStart(unit, day0, t) {
  if (unit === 'day') return t;
  if (day0 == null) return unit === 'month' ? Math.floor(t / 30) * 30 : Math.floor(t / 7) * 7;
  if (unit === 'week') return monday(day0, t);
  const d = new Date(day0 + t * DAY);
  return Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - day0) / DAY);
}
function bucketNext(unit, day0, s) {
  if (unit === 'day') return s + 1;
  if (day0 == null) return s + (unit === 'month' ? 30 : 7);
  if (unit === 'week') return s + 7;
  const d = new Date(day0 + s * DAY);
  return Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - day0) / DAY);
}

/**
 * remainingLaborGrid(project, plan, { unit = 'week', dataDay = project.dataDate, day0 }) ->
 *   { unit, dataDay, periods: [{ key, start, end }], rows: { activityId: number[] }, bands: { wbsKey: number[] } }
 * plan = the object displayData() returns (or an airl / levelledForApp result): S and F are day indices, F exclusive.
 * A period end is the bucket boundary (it may pass the makespan; the cells stay 0 there).
 */
export function remainingLaborGrid(project, plan, opts = {}) {
  const unit = opts.unit === 'day' || opts.unit === 'month' ? opts.unit : 'week';
  const dataDay = Number.isFinite(+opts.dataDay) ? Math.max(0, Math.floor(+opts.dataDay)) : Math.max(0, num(project && project.dataDate) | 0);
  const day0 = Number.isFinite(+opts.day0) ? +opts.day0 : null;
  const S = (plan && plan.S) || {}, F = (plan && plan.F) || {};
  const finish = Math.max(dataDay, Math.floor(num(plan && plan.makespan)));
  const periods = [];
  for (let s = bucketStart(unit, day0, dataDay); s < finish;) { const e = bucketNext(unit, day0, s); periods.push({ key: 'p' + s, start: s, end: e }); s = e; }
  const byStart = new Map(periods.map((p, i) => [p.start, i]));
  const rows = {}, bands = {};
  for (const a of (project && project.activities) || []) {
    if (a.kind === 'LOE' || a.status === 'Complete') continue;
    const perDay = perDayOf(project, a);
    const row = periods.map(() => 0);
    const s0 = S[a.id], f0 = F[a.id];
    if (perDay > 0 && Number.isFinite(+s0) && Number.isFinite(+f0)) {
      const active = a.status === 'Active';
      const days = active
        ? lastWorkDays(project, a, Math.floor(+f0), Math.max(0, Math.ceil(num(a.remain != null ? a.remain : a.dur))))
        : workDays(project, a, Math.max(0, Math.floor(+s0)), Math.floor(+f0));
      for (const t of days) {
        if (t < dataDay) continue;
        const bi = byStart.get(bucketStart(unit, day0, t));
        if (bi != null) row[bi] += perDay;
      }
    }
    rows[a.id] = row;
    for (let k = a.wbs || 'Other'; ;) { // the band itself and every WBS ancestor
      const b = bands[k] || (bands[k] = periods.map(() => 0));
      for (let i = 0; i < row.length; i++) b[i] += row[i];
      const cut = k.lastIndexOf(' / ');
      if (cut < 0) break;
      k = k.slice(0, cut);
    }
  }
  return { unit, dataDay, periods, rows, bands };
}
