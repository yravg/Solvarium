// F54 Monthly control cycle, corrective actions, change requests, new baseline, closing and truncation. Pure over day-grid projects and forensic
// revisions; the control log and the period metrics are the existing ones (analysis/forensics/monthly.js), the cost at completion is F46's forecast.
//
//   cycleRows(revs)              one row per revision: measured month-end, baseline, status (Confirmed / Probable / Unknown), period metrics, finish, vs BL
//   itemCost(project, item)      cost of an action / change item and the formula text, e.g. "24 h x (2 x 100.00)"
//   addItems(project, items, p)  add rework / change-request activities (links to existing activities only)
//   actionPreview(project, items, ctx)   finish and cost at completion before / after, the added cost, with the data it came from
//   crImpact(before, items cost) BAC and EAC of the new baseline: both rise by the added scope at plan cost (no performance history yet)
//   truncate(project, o)         the work after / before the data date, or an interval, with a treatment for links from removed work
//   checkpoints(trend, names)    the control checkpoint strip m1..mN
import * as E from '../../engine/engine.js';
import { controlLog, periodMetrics } from '../../analysis/forensics/monthly.js';
import { prep, finishIso, finishActivity, wdDiff, dataDateIso } from '../../analysis/forensics/rev.js';
import { activityBac } from '../../analysis/gantt/progress.js';
import { forecastCost } from './eva.js';
import { hpdOf } from './perfInput.js';

const r2 = (v) => Math.round(v * 100) / 100;
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const money = (v) => r2(v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------------------------------------------------------------- the monthly cycle
export function cycleRows(revs) {
  const log = controlLog(revs), byLabel = new Map(revs.map((r, i) => [r.label, i]));
  const first = revs[0];
  const fin = (r) => finishIso(r, finishActivity(r));
  return log.map((x, i) => {
    const r = revs[i], base = { i, rev: x.rev, dd: x.dd, measured: x.measured, baseline: x.blRev, status: x.measured ? x.blStatus : null, finish: fin(r), vsBl: i === 0 ? 0 : wdDiff(r, fin(first), fin(r)), plan: null };
    if (!x.measured || x.blRev == null || !byLabel.has(x.blRev)) return base;
    let m = null; try { m = periodMetrics(r, revs[byLabel.get(x.blRev)]).metrics; } catch { m = null; }
    if (!m) return base;
    const v = (k) => { const q = m.find(y => y.key === k); return q ? q.v : null; };
    return { ...base, plan: { starts: v('ps'), started: v('pss'), finishes: v('pf'), finished: v('pff'), critical: v('crit'), near: v('near'), spit: v('spit') } };
  });
}

// ---------------------------------------------------------------- items: corrective action rework, change request work
// item: { name, dur (working days), req: { RES: units }, cost (fixed, optional), preds: [ids], succs: [ids] }
export function itemCost(project, item) {
  const a = { cost: num(item.cost), req: item.req || {}, dur: num(item.dur), cal: project.defaultCal }, hpd = hpdOf(project, a);
  const rates = Object.fromEntries((project.resources || []).map(r => [r.id, num(r.rate)]));
  const cost = r2(activityBac(a, rates));
  const terms = Object.entries(a.req).filter(([, n]) => n > 0).map(([k, n]) => (n === 1 ? '' : n + ' x ') + money(rates[k] / hpd));
  const hours = a.dur * hpd;
  return { cost, hours, formula: a.cost > 0 ? money(a.cost) + ' (fixed)' : terms.length ? hours + ' h x (' + terms.join(' + ') + ')' : '0' };
}
export function addItems(project, items, { prefix = 'RW', start = 1 } = {}) {
  const has = new Set(project.activities.map(a => a.id)), made = [], ids = [];
  let k = start; while (has.has(prefix + k)) k++;
  items.forEach((it, j) => {
    const id = prefix + (k + j); ids.push(id);
    made.push({ id, name: it.name || id, dur: Math.max(0, Math.round(num(it.dur))), preds: [], req: { ...(it.req || {}) }, ...(num(it.cost) > 0 ? { cost: num(it.cost) } : {}), crash: null, cal: it.cal || project.defaultCal, wbs: it.wbs || undefined, fromAction: true });
  });
  const acts = project.activities.map(a => ({ ...a, preds: (a.preds || []).map(p => ({ ...p })) }));
  const byId = new Map([...acts, ...made].map(a => [a.id, a]));
  items.forEach((it, j) => {
    const a = made[j];
    for (const p of it.preds || []) if (byId.has(p) && p !== a.id) a.preds.push({ id: p, type: 'FS', lag: 0 });
    for (const s of it.succs || []) { const t = byId.get(s); if (t && s !== a.id && !(t.preds || []).some(q => q.id === a.id)) t.preds.push({ id: a.id, type: 'FS', lag: 0 }); }
  });
  return { project: { ...project, activities: [...acts, ...made] }, ids };
}
// before / after: forecast finish (ISO day), working-day span, cost at completion; cost = the added cost at plan rates plus the time cost of the extra days
export function actionPreview(project, items, { startDate, acwp = 0, prefix = 'RW' } = {}) {
  const added = addItems(project, items, { prefix }), P = added.project;
  const side = (p) => {
    const c = E.solveCPM(p); if (!c.ok) return null;
    const fc = forecastCost(p, acwp);
    return { finish: startDate ? new Date(Date.parse(startDate + 'T00:00:00Z') + fc.finishDay * 86400000).toISOString().slice(0, 10) : null, days: c.makespan, wd: c.makespanWd, cost: fc.total };
  };
  const before = side(project), after = side(P);
  if (!before || !after) return { ok: false, error: !after ? 'The schedule with this action cannot be solved' : 'The current schedule cannot be solved' };
  const costs = items.map(it => itemCost(project, it)), activity = r2(costs.reduce((t, c) => t + c.cost, 0));
  return { ok: true, project: P, ids: added.ids, before, after, shiftWd: after.wd - before.wd, shiftDays: after.days - before.days, addedCost: activity, costChange: r2(after.cost - before.cost), timeCost: r2(after.cost - before.cost - activity), items: costs };
}
// the new baseline after a change request: BAC and EAC rise by the cost of the added scope
export const crImpact = ({ bac, eac }, addedCost) => ({ bac: r2(bac + addedCost), eac: r2(eac + addedCost) });

// ---------------------------------------------------------------- truncation
// o: { mode 'after' | 'before' | 'interval', dd (day index, default project.dataDate), from, to (day indexes, interval), link 'snet' | 'drop' | 'milestone' }
export const LINK_TREATMENTS = ['snet', 'drop', 'milestone'];
export function truncate(project, o = {}) {
  const cpm = E.solveCPM(project); if (!cpm.ok) return { ok: false, error: cpm.error };
  const mode = o.mode || 'after', dd = o.dd != null ? o.dd : (project.dataDate | 0), link = LINK_TREATMENTS.includes(o.link) ? o.link : 'snet';
  const from = mode === 'interval' ? num(o.from) : mode === 'after' ? dd : -Infinity, to = mode === 'interval' ? num(o.to) : mode === 'before' ? dd : Infinity;
  if (mode === 'interval' && !(to > from)) return { ok: false, error: 'The interval must end after it starts' };
  const keepIt = (a) => {
    if (a.status === 'Complete' && mode === 'after') return false;
    const s = cpm.S[a.id], f = cpm.F[a.id];
    if (s == null) return false;
    if (mode === 'after') return f > dd || (a.dur === 0 && f >= dd);
    if (mode === 'before') return s < dd;
    return s < to && (f > from || (a.dur === 0 && f >= from));
  };
  const kept = new Set(project.activities.filter(keepIt).map(a => a.id));
  const removed = project.activities.filter(a => !kept.has(a.id)).map(a => a.id);
  if (!kept.size) return { ok: false, error: 'Nothing is left after the truncation' };
  const startAt = mode === 'interval' ? from : dd; // links from removed (earlier) work are held at this day
  let msId = null;
  const acts = project.activities.filter(a => kept.has(a.id)).map(a => {
    const lost = (a.preds || []).filter(p => !kept.has(p.id)), preds = (a.preds || []).filter(p => kept.has(p.id)).map(p => ({ ...p }));
    const out = { ...a, preds };
    if (lost.length && mode !== 'before') {
      if (link === 'snet') out.cstr = a.cstr && a.cstr.type === 'SNET' && a.cstr.day >= startAt ? a.cstr : { type: 'SNET', day: startAt };
      else if (link === 'milestone') { msId = msId || 'TRUNC'; out.preds = [...preds, { id: msId, type: 'FS', lag: 0 }]; }
    }
    return out;
  });
  if (msId) acts.unshift({ id: msId, name: 'Truncation start', dur: 0, preds: [], req: {}, crash: null, cal: project.defaultCal, cstr: { type: 'SNET', day: startAt } });
  const next = { ...project, activities: acts, dataDate: mode === 'before' ? project.dataDate : dd };
  const solved = E.solveCPM(next);
  if (!solved.ok) return { ok: false, error: solved.error };
  return { ok: true, project: next, kept: kept.size, removed: removed.length, removedIds: removed, mode, dd, link, cpm: solved };
}

// ---------------------------------------------------------------- checkpoints
// trend rows (eva.evaTrend) -> the strip: one column per version named m1..mN, rows Finish, BCWS, BCWP, ACWP, SPI, CPI, cost at completion
export function checkpoints(trend, names = null) {
  return trend.map((x, i) => ({ name: names && names[i] ? names[i] : 'm' + (i + 1), label: x.label, date: x.cutoff, finish: x.finish, bcws: x.bcws, bcwp: x.bcwp, acwp: x.acwp, spi: x.spi, cpi: x.cpi, cost: x.cost }));
}
// the control checkpoints published with the Casa Feliz fixture (only the values the requirements state: empty until the fixture exists)
export const CASA_FELIZ = {
  m1: { date: '2009-08-01', bcws: 288009.60, bcwp: 268736.20, acwp: 268736.30, spi: 0.933, cpi: 1.000, cost: 508514.68 },
  m2: { date: '2009-09-01', spi: 0.937, cpi: 0.989, cost: 516568.40 },
  m3: { date: '2009-09-15', spi: 0.975, cpi: 0.973 },
  m4: { date: '2009-10-01', bcws: 502094.40, bcwp: 502094.40, acwp: 519486.05, spi: 1.000, cpi: 0.967, cost: 519486.05, finish: '2009-09-30' },
  rework: { cost: 522360.05, change: 2874, formula: '24 h x (42.75 + 2 x 38.50)', finish: '2009-10-05' },
  cr: { bac: 511674.40, eac: 529066.05, cost: 9580, finish: '2009-10-14' },
};
export { dataDateIso, prep };
