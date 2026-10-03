// Shared helpers of the cluster c06 logic (cost, materials, finance): day index <-> ISO date, the working days an activity runs on,
// money rounding and buckets. Pure: no React, no DOM, no app. A "ctx" is { project, cpm, startIso, dd } where cpm is what api.cpm()
// returns (the day-grid shape: S / F per activity id, day 0 = startIso), so every number follows the profile the screens show.

const DAY = 86400000;
export const isoToMs = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const msToIso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const dayToIso = (startIso, t) => msToIso(isoToMs(startIso) + t * DAY);
export const isoToDay = (startIso, iso) => Math.round((isoToMs(iso) - isoToMs(startIso)) / DAY);
export const validIso = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && msToIso(isoToMs(s)) === s;

/** Money rounded to the cent (half away from zero, immune to 1.005 style float noise). */
export const r2 = (x) => { const n = +x; if (!isFinite(n)) return 0; const s = n < 0 ? -1 : 1; return s * Math.round(Math.abs(n) * 100 + 1e-9) / 100; };
export const num = (x, d = 0) => { const n = typeof x === 'string' ? parseFloat(x.replace(/,/g, '')) : +x; return isFinite(n) ? n : d; };

/** 1234.5 -> "1,234.50"; negative with an ASCII minus; null / NaN -> an en dash. */
export function fmtMoney(x, dec = 2) {
  if (x == null || !isFinite(+x)) return '–';
  const n = dec === 2 ? r2(x) : +x;
  const s = Math.abs(n).toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (n < 0 ? '-' : '') + s;
}

export function makeCtx(project, cpm, startIso) {
  const byId = new Map(((project && project.activities) || []).map(a => [a.id, a]));
  return { project, cpm, startIso: startIso || '2024-07-15', dd: ((project && project.dataDate) | 0), byId };
}

export const calOf = (ctx, a) => ctx.project.calendars[(a && a.cal) || ctx.project.defaultCal];
export const hpdOf = (ctx, a) => { const c = calOf(ctx, a); return (c && c.hoursPerDay) || 8; };
export const phaseOf = (a) => (a && a.wbs) || '(no WBS)';

/** True when the activity has a duration to spend: a normal one with dur > 0, or a hammock / LOE that spans a period between its anchors. */
export function runs(ctx, a) {
  if (!a) return false;
  if (a.kind === 'LOE') { const S = ctx.cpm && ctx.cpm.S && ctx.cpm.S[a.id], F = ctx.cpm && ctx.cpm.F && ctx.cpm.F[a.id]; return S != null && F != null && F > S; }
  return a.dur > 0;
}
/** Quantity (volume) of an activity: a.volume when the activity carries one, else the volume kept by the cost entries (project.ext.F32.volumes). */
export function activityVolume(ctx, a) {
  if (!a) return 0;
  if (num(a.volume) > 0) return num(a.volume);
  const f = ctx.project && ctx.project.ext && ctx.project.ext.F32, v = f && f.volumes && f.volumes[a.id];
  return v && v.qty > 0 ? +v.qty : 0;
}

/** Day indexes the activity runs on: the working days of its calendar in [S, F); a milestone or a zero-length run is the one day S. [] when unscheduled. */
export function actDays(ctx, a) {
  if (!a || !ctx.cpm || ctx.cpm.S == null) return [];
  const S = ctx.cpm.S[a.id], F = ctx.cpm.F[a.id];
  if (S == null || F == null) return [];
  const s = Math.floor(S), f = Math.ceil(F), cal = calOf(ctx, a), out = [];
  if (!runs(ctx, a) || f <= s) return [s];
  for (let t = s; t < f; t++) if (!cal || t > cal.horizon || cal.isWork[t]) out.push(t);
  return out.length ? out : [s];
}

/** Working days of the project's default calendar in [0, finish): what a time-related cost (per working day) runs over. Equals engine makespanWd on the day grid. */
export function projectDays(ctx) {
  const cal = ctx.project.calendars[ctx.project.defaultCal], n = Math.max(0, Math.ceil((ctx.cpm && ctx.cpm.makespan) || 0)), out = [];
  for (let t = 0; t < n; t++) if (!cal || t > cal.horizon || cal.isWork[t]) out.push(t);
  return out;
}
export const projectHpd = (ctx) => { const c = ctx.project.calendars[ctx.project.defaultCal]; return (c && c.hoursPerDay) || 8; };

// ---- buckets of the time-phased profile: daily .. yearly. Weeks start on Monday (ISO).
export const BUCKETS = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'];
export function bucketOf(startIso, t, kind) {
  const iso = dayToIso(startIso, t), y = +iso.slice(0, 4), m = +iso.slice(5, 7);
  if (kind === 'daily') return { key: iso, from: iso };
  if (kind === 'weekly') { const ms = isoToMs(iso), dow = (new Date(ms).getUTCDay() + 6) % 7, mon = msToIso(ms - dow * DAY); return { key: mon, from: mon }; }
  if (kind === 'monthly') return { key: iso.slice(0, 7), from: iso.slice(0, 7) + '-01' };
  if (kind === 'quarterly') { const q = Math.floor((m - 1) / 3); return { key: y + '-Q' + (q + 1), from: y + '-' + String(q * 3 + 1).padStart(2, '0') + '-01' }; }
  return { key: String(y), from: y + '-01-01' };
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 2024-07-15 -> "15-Jul-24" (the date style of the app's tables) */
export const fmtDate = (iso) => (iso ? iso.slice(8, 10) + '-' + MON[+iso.slice(5, 7) - 1] + '-' + iso.slice(2, 4) : '–');
export function bucketLabel(b, kind) {
  if (kind === 'daily' || kind === 'weekly') return fmtDate(b.from);
  if (kind === 'monthly') return MON[+b.key.slice(5, 7) - 1] + '-' + b.key.slice(2, 4);
  return b.key;
}

/** Sum of {actual, planned} per day -> bucketed series with gaps filled: [{ key, label, from, actual, planned, total, cum }]. */
export function bucketSeries(daily, startIso, kind) {
  const days = [...daily.keys()].sort((a, b) => a - b);
  if (!days.length) return [];
  const map = new Map(), order = [];
  const add = (t, a, p) => {
    const b = bucketOf(startIso, t, kind);
    let r = map.get(b.key);
    if (!r) { r = { key: b.key, from: b.from, label: bucketLabel(b, kind), actual: 0, planned: 0 }; map.set(b.key, r); order.push(r); }
    r.actual += a; r.planned += p;
  };
  // walk every day between the first and last so a quiet bucket still shows as zero
  for (let t = days[0]; t <= days[days.length - 1]; t++) { const v = daily.get(t); add(t, v ? v.actual : 0, v ? v.planned : 0); }
  let cum = 0;
  for (const r of order) { r.total = r.actual + r.planned; cum += r.total; r.cum = cum; }
  return order;
}
