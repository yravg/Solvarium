// What the inspector reads of one activity from the App: the dates, float and critical flag exactly as the Gantt table shows them
// (Spider minute CPM / RSC plan when that profile is on, the P6 minute view when its parity passed, the day grid otherwise).

import { spiderAnalysis } from '../../analysis/parity/api.js';
import { daygridAnalysis } from '../logic/reserveView.js';
import { fmtFloatValue, spiderSortValue } from '../../analysis/gantt/spiderCols.js';

import { actFinishDay, actStartDay } from '../../util/finishDay.js';
// Free float in days as the Gantt's FF column states it (the Spider float set of the plan on screen, or the same set on the day grid schedule).
export function freeFloatOf(app, id) {
  try {
    const p = app.project, sa = p.spiderSource && app.spiderOn && app.spiderOn() ? spiderAnalysis(p) : null;
    let row = sa && sa.ok ? sa.byCode.get(id) : null;
    if (!row) { const d = daygridAnalysis(p, app.state.startDate); row = d.ok ? d.a.byCode.get(id) : null; }
    return row ? fmtFloatValue(spiderSortValue('ff', row, { unit: 'd' }), 'd') : '\u2014';
  } catch { return '\u2014'; }
}

export function activityFacts(app, id) {
  const p = app.project, a = p && p.activities.find(x => x.id === id);
  if (!a || !app.state.ready) return null;
  const dd = app.displayData();
  let f = { start: '—', finish: '—', tf: '—', critical: false, source: 'grid' };
  if (!dd) return { a, ...f };
  const sv = app.agentSpider();
  if (sv && sv.view.row(id)) {
    const v = sv.view;
    const r = v.row(id);
    return { a, start: v.start(id) || '—', finish: v.finish(id) || '—', ls: r ? v.fmt.date(r.LS) : null, lf: r ? v.fmt.date(r.LF) : null, tf: v.tf(id), critical: v.critical(id), source: v.rsc ? 'spider-rsc' : 'spider', rc: v.rsc ? v.rc(id) : null };
  }
  const S = dd.S[id], F = dd.F[id];
  f.critical = app.critSet(dd).has(id);
  if (S !== undefined) { f.start = app.fmtDate(actStartDay(a, S)); f.finish = app.fmtDate(actFinishDay(a, F)); }
  const b = app.baseline; // late dates: the day-grid CPM the Gantt already solved (same reading as the bottom Status)
  if (b && b.LS && b.LS[id] !== undefined) { f.ls = app.fmtDate(actStartDay(a, b.LS[id])); f.lf = app.fmtDate(actFinishDay(a, b.LF[id])); }
  const tf = app.baseline.TF[id];
  f.tf = tf === undefined ? '—' : tf + 'd';
  try {
    const mv = dd.kind === 'cpm' && !dd.crashed && !app.spiderOn() ? app.minuteView() : null;
    const mr = mv && mv.passed ? mv.a.byCode.get(id) : null;
    if (mr) { f = { ...f, start: mv.date(mr.ES), finish: mv.date(mr.EF), ls: mr.LS != null ? mv.date(mr.LS) : null, lf: mr.LF != null ? mv.date(mr.LF) : null, tf: mv.work(mr.TF, mr), critical: !!mr.critical, source: 'p6' }; }
  } catch { /* the day-grid values stand */ }
  const p6 = app.p6DatesRow ? app.p6DatesRow(id) : null; // FEAT-04: the dates of the P6 file, while the planner shows them
  return { a, ...f, ...(p6 ? { p6 } : {}) };
}
