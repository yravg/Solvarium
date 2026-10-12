// F47 schedule statistics and the resource overload report. Pure; they only read what the day-grid CPM and the loading model already computed, so the
// figures are the ones the KPI strip, the DCMA suite and the loading window show.
//   scheduleStats    counts (all / working / milestones), working days of the project, durations, the float distribution (bands of the engine's total float),
//                    critical count (float 0) and the DCMA summary when the findings are given
//   overloadReport   the F14 overload windows (resource, dates, working days, peak, capacity, deficit) with the activities that use the resource in the window
import { dcmaHealthScore, dcmaSummary } from '../../agent/dcma.js';
import { readResources } from './resModel.js';
import { loadingModel, sumGroup } from './loading.js';
import { availabilityFn } from './periods.js';
import { isoOfDay } from './reportGrid.js';

export const FLOAT_BANDS = [
  { id: 'neg', from: -Infinity, to: -1 }, { id: 'zero', from: 0, to: 0 }, { id: '1_5', from: 1, to: 5 }, { id: '6_10', from: 6, to: 10 }, { id: '11_20', from: 11, to: 20 }, { id: 'over20', from: 21, to: Infinity },
];

export function scheduleStats(project, cpm, findings = null) {
  const acts = project.activities, work = acts.filter(a => a.dur > 0);
  const first = (arr, better) => arr.reduce((b, a) => (b == null || better(a, b) ? a : b), null);
  const longest = first(work, (a, b) => a.dur > b.dur), shortest = first(work, (a, b) => a.dur < b.dur);
  const tf = (a) => Math.round((cpm.TF && cpm.TF[a.id]) || 0);
  const totalDur = work.reduce((s, a) => s + a.dur, 0);
  return {
    activities: acts.length, working: work.length, milestones: acts.length - work.length, projectWd: cpm.makespanWd, totalDur, avgDur: work.length ? totalDur / work.length : 0,
    longest: longest ? { id: longest.id, name: longest.name, dur: longest.dur } : null, shortest: shortest ? { id: shortest.id, name: shortest.name, dur: shortest.dur } : null,
    critical: acts.filter(a => tf(a) === 0).length,
    bands: FLOAT_BANDS.map(b => ({ ...b, count: acts.filter(a => tf(a) >= b.from && tf(a) <= b.to).length })),
    dcma: findings ? { score: dcmaHealthScore(findings), ...dcmaSummary(findings) } : null,
  };
}

/** day0 = epoch day of project day 0 -> { resDays, overloaded (resources), maxDeficit, windows: [{ res, name, from, to (ISO, inclusive), wd, peak, cap, deficit, acts }] } */
export function overloadReport(project, cpm, day0) {
  const R = readResources(project), name = new Map(R.map(r => [r.id, r.name]));
  const m = loadingModel({ project, resources: R, usage: cpm.usage || {}, S: cpm.S, F: cpm.F, makespan: cpm.makespan || 0 });
  const windows = m.windows.map(w => ({
    res: w.res, name: name.get(w.res) || w.res, from: isoOfDay(day0 + w.from), to: isoOfDay(day0 + w.to), wd: w.wd, peak: w.peak, cap: w.cap, deficit: w.deficit,
    acts: project.activities.filter(a => (a.req && a.req[w.res] > 0) && cpm.F[a.id] > cpm.S[a.id] && cpm.S[a.id] <= w.to && cpm.F[a.id] > w.from).map(a => a.id),
  }));
  return { resDays: m.totals.resDays, overloaded: m.totals.overloaded, maxDeficit: m.totals.maxDeficit, windows };
}

const DAY = 86400000, r4 = (x) => Math.round(x * 1e4) / 1e4;
// entries [{ key, name, series, avail }] (one value per project day) x periods (reportGrid.periodGrid; day0 = epoch day of project day 0)
// -> { labels, rows: [{ key, name, kind: 'avail' | 'used' | 'free', cells }] }. Per period: avail = the lowest available quantity, used = the peak units booked,
// free = the smallest (available - booked), negative when overloaded; null where the period lies outside the plan (the loading model ends at makespan + 1).
function unitsReport(entries, periods, day0) {
  const rows = [];
  for (const e of entries) {
    const per = periods.map(p => {
      const a = Math.max(0, p.d0 - day0), b = Math.min(e.series.length - 1, p.d1 - day0);
      if (a > b) return null;
      let avail = Infinity, used = 0, free = Infinity;
      for (let t = a; t <= b; t++) { avail = Math.min(avail, e.avail[t]); used = Math.max(used, e.series[t]); free = Math.min(free, e.avail[t] - e.series[t]); }
      return { avail: r4(avail), used: r4(used), free: r4(free) };
    });
    for (const kind of ['avail', 'used', 'free']) rows.push({ key: e.key, name: e.name, kind, cells: per.map(c => (c ? c[kind] : null)) });
  }
  return { labels: periods.map(p => p.label), rows };
}
function planRows(project, cpm, day0) {
  const R = readResources(project);
  const m = loadingModel({ project, resources: R, usage: cpm.usage || {}, S: cpm.S, F: cpm.F, makespan: cpm.makespan || 0, avail: availabilityFn(project, day0 * DAY, { S: cpm.S, F: cpm.F }) });
  return { R, byId: new Map(m.res.map(r => [r.id, r])) };
}

/** Resources availability report: every resource, three lines each. Not the overload report (that lists the overloaded stretches). */
export function availabilityReport(project, cpm, day0, periods) {
  const { R, byId } = planRows(project, cpm, day0);
  return unitsReport(R.map(r => ({ key: r.id, name: r.name, series: byId.get(r.id).series, avail: byId.get(r.id).avail })), periods, day0);
}

/** Aggregate: the resources with the Aggregate flag (F17), one block per resource centre (the pool; none = ''), then the total. Quantities add up (loading.sumGroup).
 *  ASSUMED: Spider documents the f_UseInAggregate flag and "resource centre: group of resources for aggregate limits and reports", not the report layout. */
export function aggregateReport(project, cpm, day0, periods) {
  const { R, byId } = planRows(project, cpm, day0);
  const flagged = R.filter(r => r.aggregate !== false), pools = new Map();
  for (const r of flagged) { const k = r.pool || ''; if (!pools.has(k)) pools.set(k, []); pools.get(k).push(byId.get(r.id)); }
  const entries = [...pools].map(([pool, rows]) => ({ key: 'centre:' + pool, name: pool, ...sumGroup(rows) }));
  if (flagged.length) entries.push({ key: 'total', name: '', ...sumGroup(flagged.map(r => byId.get(r.id))) });
  return unitsReport(entries, periods, day0);
}

/** the report as sheet rows (XLSX / CSV / print); L = { res, measure, total, noCentre, kinds: { avail, used, free } } for the words */
export function unitsRows(rep, L = {}) {
  const kinds = L.kinds || {}, who = (r) => (r.key === 'total' ? L.total || 'Total' : r.key === 'centre:' ? L.noCentre || '(no centre)' : r.name);
  return [[L.res || 'Resource', L.measure || 'Measure', ...rep.labels], ...rep.rows.map(r => [who(r), kinds[r.kind] || r.kind, ...r.cells])];
}
