// F34 Performance Input: the period-scoped progress table, its rules, Apply and the performance archive. Pure (no React, no App, no storage).
//
// Data kept on the project (api.setExt('F34', ...), saved with every version):
//   plan     { [actId]: { vol, unit, productivity } }   planned volume per activity (a Spider import brings `a.spider.volPlan` / `a.spider.dph`)
//   input    { periodEnd 'yyyy-mm-dd', volMode 'cum' | 'period', ids: [added to the input], rows: { [actId]: entry } }   the table being filled
//   archive  [ { id, start, finish, fromVer, toVer, rows: [fact] } ]   one entry per applied period, read-only
// entry  = { volDone, volRem, pct, durSpentH, durRemainH, qtyActual, resHours, workload, matConsumed, matFixed, actStart, actFinish }  (yellow cells; '' = empty)
// fact   = { id, name, kind, volDone (cumulative), volPeriod, pct, status, remainH, spentH, resHours, workload, qtyActual, matCost, matFixed, actualCost, flags }
//
// Rules (Spider's, as the screen's help states them):
//   Duration activity    progress comes from VOLUME done (or an actual finish): Dur. h Spent and Workload are ignored and flagged by name (AT-064).
//   Productivity activity remaining duration comes from VOLUME remaining: Dur. h Remain is ignored and flagged.
//   % rule               100 % Complete, 0 % NotStart (unless an actual start is given), else Active.
//   Without a planned volume the physical % is typed (or follows Dur. h Remain / an actual finish).
// Day grid: durations are whole working days; hours = days x the calendar's hours per day. Derived remaining = round(dur x (1 - pct)) (the same rule as
// the progress rounds, analysis/reports/portfolio.js applyProposals); an explicit Dur. h Remain or a volume remaining rounds UP to whole days.
import { dayOf, isoOf } from './projectProps.js';
import { activityBac } from '../../analysis/gantt/progress.js';

export const ENTRY_FIELDS = ['volDone', 'volRem', 'pct', 'durSpentH', 'durRemainH', 'qtyActual', 'resHours', 'workload', 'matConsumed', 'matFixed', 'actStart', 'actFinish'];
export const DATE_FIELDS = ['actStart', 'actFinish'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r2 = (v) => Math.round(v * 100) / 100;
export const hpdOf = (project, a) => { const c = project.calendars && (project.calendars[a.cal] || project.calendars[project.defaultCal]); return (c && c.hoursPerDay) || 8; };

// ---------------------------------------------------------------- the record on the project
export const emptyInput = (periodEnd) => ({ periodEnd: periodEnd || '', volMode: 'cum', ids: [], rows: {} });
export function readRecord(project) {
  const r = (project && project.ext && project.ext.F34) || {};
  return {
    plan: r.plan && typeof r.plan === 'object' ? r.plan : {},
    input: { ...emptyInput(''), ...(r.input && typeof r.input === 'object' ? r.input : {}), ids: Array.isArray(r.input && r.input.ids) ? r.input.ids : [], rows: (r.input && r.input.rows) || {} },
    archive: Array.isArray(r.archive) ? r.archive : [],
  };
}
export const withRecord = (project, rec) => ({ ...project, ext: { ...(project.ext || {}), F34: { plan: rec.plan, input: rec.input, archive: rec.archive } } });

// ---------------------------------------------------------------- what an activity is
export function planOf(a, plan) {
  const p = (plan && plan[a.id]) || {};
  const sp = a.spider || {};
  const vol = Number.isFinite(+p.vol) && p.vol !== '' && p.vol != null ? +p.vol : (sp.volPlan > 0 ? +sp.volPlan : null);
  return { vol: vol > 0 ? vol : null, unit: p.unit || sp.unit || '', productivity: p.productivity != null ? !!p.productivity : sp.dph === 'Productivity' };
}
export const kindOf = (a, plan) => (a.dur === 0 ? 'milestone' : planOf(a, plan).productivity ? 'productivity' : 'duration');
export const isWork = (a) => a.dur > 0 && a.kind !== 'LOE' && a.kind !== 'WBS';
export const pctNow = (a) => (a.p6 && a.p6.phys != null ? clamp(+a.p6.phys, 0, 100) : a.status === 'Complete' ? 100 : a.status === 'Active' && a.dur > 0 ? Math.round((1 - (a.remain ?? a.dur) / a.dur) * 100) : 0);

// ---------------------------------------------------------------- the period
// base = the open version: its data date is the period start; the period ends at the new data date (default +7 days)
export function periodOf({ startDate, startIso, endIso }) {
  const ddFrom = dayOf(startIso, startDate), ddTo = dayOf(endIso, startDate);
  return { start: startIso, end: endIso, ddFrom, ddTo, ok: ddFrom != null && ddTo != null && ddTo > ddFrom };
}
// Activities that belong in the table by themselves: planned to work inside the period, or started and not finished.
export function autoIds(project, cpm, period) {
  const out = [];
  if (!cpm || !cpm.ok) return out;
  for (const a of project.activities) {
    if (!isWork(a) || a.status === 'Complete') continue;
    const s = cpm.S[a.id], f = cpm.F[a.id];
    if (a.status === 'Active' || (s != null && f != null && s < period.ddTo && f > period.ddFrom)) out.push(a.id);
  }
  return out;
}
export const includedIds = (project, cpm, period, input) => { const set = new Set([...(input.ids || []), ...autoIds(project, cpm, period)]); return project.activities.filter(a => set.has(a.id)).map(a => a.id); };

// ---------------------------------------------------------------- context columns: what was there before the period
export function lastFact(archive, id) { for (let i = archive.length - 1; i >= 0; i--) { const f = (archive[i].rows || []).find(r => r.id === id); if (f) return f; } return null; }
export function rowBefore(a, plan, archive) {
  const f = lastFact(archive, a.id), p = planOf(a, plan), pct = pctNow(a);
  const sum = (k) => archive.reduce((t, per) => t + (((per.rows || []).find(r => r.id === a.id) || {})[k] || 0), 0);
  return { pct, volBefore: f && f.volDone != null ? f.volDone : p.vol ? r2(p.vol * pct / 100) : null, spentH: sum('spentH'), matBefore: r2(sum('matCost')), costBefore: r2(sum('actualCost')) };
}
// average cost per resource-hour of an activity's assigned resources (units-weighted); resource.rate is per unit-day
export function rateHour(project, a) {
  const req = Object.entries(a.req || {}).filter(([, n]) => n > 0); if (!req.length) return 0;
  const byId = new Map((project.resources || []).map(r => [r.id, r])), units = req.reduce((t, [, n]) => t + n, 0);
  const perDay = req.reduce((t, [k, n]) => t + n * ((byId.get(k) || {}).rate || 0), 0) / units;
  return perDay / hpdOf(project, a);
}

// ---------------------------------------------------------------- one row: entry -> result
const num = (v) => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);
export const FLAG_TEXT = {
  durSpentH: 'Dur. h Spent is ignored: a Duration activity takes its progress from volume done and the actual finish.',
  workload: 'Workload Actual is ignored: a Duration activity takes its progress from volume done and the actual finish.',
  volRem: 'Volume Remaining is ignored: a Duration activity takes its progress from Volume Done.',
  durRemainH: 'Dur. h Remain is ignored: a Productivity activity takes its remaining duration from the volume remaining.',
  noVolume: 'No planned volume: type the physical % complete, or give an actual finish.',
};
// ctx: { project, plan, archive, mode, ddFrom, ddTo, startDate } ; returns null when the row carries no progress input
export function evaluateRow(a, entry, ctx) {
  const e = entry || {}, p = planOf(a, ctx.plan), kind = kindOf(a, ctx.plan), hpd = hpdOf(ctx.project, a), before = rowBefore(a, ctx.plan, ctx.archive);
  const flags = [], errors = [];
  const given = (k) => num(e[k]);
  const flag = (field) => flags.push({ field, text: FLAG_TEXT[field] });
  // volume
  let V = p.vol, volDone = null;
  const vd = given('volDone'), vr = given('volRem');
  if (vd != null) volDone = ctx.mode === 'period' ? (before.volBefore || 0) + vd : vd;
  else if (vr != null && V != null) volDone = V - vr;
  if (kind === 'productivity' && vd != null && vr != null) V = volDone + vr; // done + remaining re-estimates the total
  else if (kind === 'duration' && vr != null && vd != null) flag('volRem');
  if (kind === 'duration') { if (given('durSpentH') != null) flag('durSpentH'); if (given('workload') != null) flag('workload'); }
  if (kind === 'productivity' && given('durRemainH') != null) flag('durRemainH');
  if (volDone != null && volDone < 0) errors.push({ field: 'volDone', text: 'Volume cannot be negative' });
  if (V != null && volDone != null && volDone > V * 1.0001) errors.push({ field: 'volDone', text: 'Volume done is above the planned volume' });
  // dates
  const sIso = e.actStart || '', fIso = e.actFinish || '';
  const actStartDay = sIso ? dayOf(sIso, ctx.startDate) : null, actFinishDay = fIso ? dayOf(fIso, ctx.startDate) : null;
  if (sIso && actStartDay == null) errors.push({ field: 'actStart', text: 'Actual start must be a date' });
  if (fIso && actFinishDay == null) errors.push({ field: 'actFinish', text: 'Actual finish must be a date' });
  if (actStartDay != null && actStartDay >= ctx.ddTo) errors.push({ field: 'actStart', text: 'Actual start is after the period end' });
  if (actFinishDay != null && actFinishDay >= ctx.ddTo) errors.push({ field: 'actFinish', text: 'Actual finish is after the period end' });
  if (actStartDay != null && actFinishDay != null && actFinishDay < actStartDay) errors.push({ field: 'actFinish', text: 'Actual finish is before the actual start' });
  // physical % complete
  let pct = null;
  if (fIso && actFinishDay != null) pct = 100;
  else if (V != null && volDone != null) pct = clamp(volDone / V * 100, 0, 100);
  else if (given('pct') != null) pct = clamp(given('pct'), 0, 100);
  else if (kind === 'duration' && given('durRemainH') != null && a.dur > 0) pct = clamp((1 - given('durRemainH') / (a.dur * hpd)) * 100, 0, 100);
  if (V == null && (vd != null || vr != null)) flag('noVolume');
  const factInput = ['resHours', 'matConsumed', 'matFixed', 'qtyActual', 'workload', 'durSpentH'].some(k => given(k) != null);
  if (pct == null && !factInput) return null;
  const status = pct == null ? (a.status || 'NotStart') : pct >= 100 ? 'Complete' : pct <= 0 && actStartDay == null ? 'NotStart' : 'Active';
  // remaining duration, whole working days
  let remain = null;
  if (status === 'Complete') remain = 0;
  else if (status === 'Active') {
    if (kind === 'productivity' && V != null && volDone != null) remain = Math.max(1, Math.ceil(a.dur * (V - volDone) / V - 1e-9));
    else if (kind !== 'productivity' && given('durRemainH') != null) remain = Math.max(0, Math.ceil(given('durRemainH') / hpd - 1e-9));
    else if (pct != null) remain = Math.max(1, Math.round(a.dur * (1 - pct / 100)));
    else remain = a.remain ?? a.dur;
  }
  const actStart = status === 'NotStart' ? null : (actStartDay != null ? actStartDay : (a.actStart ?? ctx.ddFrom));
  const actFinish = status === 'Complete' ? (actFinishDay != null ? actFinishDay + 1 : ctx.ddTo) : null; // finish is an exclusive day index
  const matConsumed = given('matConsumed') || 0, matFixed = given('matFixed') || 0, resHours = given('resHours') || 0;
  const matCost = r2(matConsumed + matFixed), actualCost = r2(resHours * rateHour(ctx.project, a) + matCost);
  const pctOut = pct == null ? before.pct : r2(pct);
  const volOut = V != null ? (volDone != null ? r2(volDone) : (pct != null ? r2(V * pct / 100) : before.volBefore)) : null;
  return {
    id: a.id, name: a.name, kind, status, pct: pctOut, remain, remainH: remain == null ? null : r2(remain * hpd), actStart, actFinish, V, volDone: volOut,
    volPeriod: volOut != null && before.volBefore != null ? r2(volOut - before.volBefore) : null,
    spentH: given('durSpentH') || 0, resHours, workload: given('workload') || 0, qtyActual: given('qtyActual') || 0, matCost, matFixed, actualCost, flags, errors, changed: pct != null,
  };
}

// ---------------------------------------------------------------- apply to a project
// Returns { project (next), period (archive entry), results, errors, flags }. `ids` = the rows in the table. Nothing is changed when errors is not empty.
export function applyInput(project, rec, { startDate, startIso, endIso, ids, fromVer = null, toVer = null }) {
  const per = periodOf({ startDate, startIso, endIso });
  if (!per.ok) return { project, errors: [{ id: '', field: 'periodEnd', text: 'The period end must be after the period start' }], results: [], flags: [], period: null };
  const ctx = { project, plan: rec.plan, archive: rec.archive, mode: rec.input.volMode, ddFrom: per.ddFrom, ddTo: per.ddTo, startDate };
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const results = [], errors = [], flags = [];
  for (const id of ids) {
    const a = byId.get(id); if (!a) continue;
    const r = evaluateRow(a, rec.input.rows[id], ctx); if (!r) continue;
    results.push(r);
    for (const e of r.errors) errors.push({ id, ...e });
    for (const f of r.flags) flags.push({ id, ...f });
  }
  if (errors.length) return { project, errors, results, flags, period: per };
  const res = new Map(results.map(r => [r.id, r]));
  const activities = project.activities.map(a => {
    const r = res.get(a.id); if (!r || !r.changed) return a;
    const next = { ...a, status: r.status, p6: { ...(a.p6 || {}), phys: r.pct } };
    if (r.status === 'NotStart') { delete next.actStart; delete next.actFinish; delete next.remain; }
    else if (r.status === 'Active') { next.actStart = r.actStart; next.remain = r.remain; delete next.actFinish; }
    else { next.actStart = r.actStart; next.actFinish = r.actFinish; next.remain = 0; }
    return next;
  });
  const facts = results.map(r => ({ id: r.id, name: r.name, kind: r.kind, volDone: r.volDone, volPeriod: r.volPeriod, pct: r.pct, status: r.status, remainH: r.remainH, spentH: r.spentH, resHours: r.resHours, workload: r.workload, qtyActual: r.qtyActual, matCost: r.matCost, matFixed: r.matFixed, actualCost: r.actualCost, flags: r.flags.map(f => f.field) }));
  const period = { id: (rec.archive.length ? Math.max(...rec.archive.map(p => p.id || 0)) : 0) + 1, start: startIso, finish: endIso, fromVer, toVer, rows: facts };
  const nextRec = { plan: rec.plan, input: emptyInput(''), archive: [...rec.archive, period] };
  const next = withRecord({ ...project, activities, dataDate: per.ddTo }, nextRec);
  return { project: next, period, results, errors: [], flags };
}

// ---------------------------------------------------------------- the archive
// Cumulative facts per activity over the periods up to `upTo` (inclusive id), for the drill-down and the EVA actual cost
export function archiveTotals(archive, upTo = Infinity) {
  const out = new Map();
  for (const per of archive) {
    if ((per.id || 0) > upTo) break;
    for (const f of per.rows || []) {
      const t = out.get(f.id) || { id: f.id, name: f.name, volDone: 0, pct: 0, resHours: 0, spentH: 0, matCost: 0, matFixed: 0, actualCost: 0, periods: 0 };
      t.volDone = f.volDone != null ? f.volDone : t.volDone; t.pct = f.pct; t.periods++;
      for (const k of ['resHours', 'spentH', 'matCost', 'matFixed', 'actualCost']) t[k] = r2(t[k] + (f[k] || 0));
      out.set(f.id, t);
    }
  }
  return out;
}
// assignments of an activity's period facts: resource hours and cost split pro rata to the assigned units (the day grid keeps no per-assignment actuals)
export function assignmentSplit(project, a, fact) {
  const req = Object.entries(a.req || {}).filter(([, n]) => n > 0); if (!req.length) return [];
  const units = req.reduce((t, [, n]) => t + n, 0), byId = new Map((project.resources || []).map(r => [r.id, r])), hpd = hpdOf(project, a);
  return req.map(([k, n]) => ({ resource: k, name: (byId.get(k) || {}).name || k, hours: r2((fact.resHours || 0) * n / units), cost: r2((fact.resHours || 0) * n / units * (((byId.get(k) || {}).rate || 0) / hpd)) }));
}
export { activityBac, dayOf, isoOf };
