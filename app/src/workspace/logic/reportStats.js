// F47 schedule statistics and the resource overload report. Pure; they only read what the day-grid CPM and the loading model already computed, so the
// figures are the ones the KPI strip, the DCMA suite and the loading window show.
//   scheduleStats    counts (all / working / milestones), working days of the project, durations, the float distribution (bands of the engine's total float),
//                    critical count (float 0) and the DCMA summary when the findings are given
//   overloadReport   the F14 overload windows (resource, dates, working days, peak, capacity, deficit) with the activities that use the resource in the window
import { dcmaHealthScore, dcmaSummary } from '../../agent/dcma.js';
import { readResources } from './resModel.js';
import { loadingModel } from './loading.js';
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
