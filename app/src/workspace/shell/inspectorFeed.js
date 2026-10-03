// What the inspector reads of one activity from the App: the dates, float and critical flag exactly as the Gantt table shows them
// (Spider minute CPM / RSC plan when that profile is on, the P6 minute view when its parity passed, the day grid otherwise).

export function activityFacts(app, id) {
  const p = app.project, a = p && p.activities.find(x => x.id === id);
  if (!a || !app.state.ready) return null;
  const dd = app.displayData();
  let f = { start: '—', finish: '—', tf: '—', critical: false, source: 'grid' };
  if (!dd) return { a, ...f };
  const sv = app.agentSpider();
  if (sv && sv.view.row(id)) {
    const v = sv.view;
    return { a, start: v.start(id) || '—', finish: v.finish(id) || '—', tf: v.tf(id), critical: v.critical(id), source: v.rsc ? 'spider-rsc' : 'spider', rc: v.rsc ? v.rc(id) : null };
  }
  const S = dd.S[id], F = dd.F[id];
  f.critical = app.critSet(dd).has(id);
  if (S !== undefined) { f.start = app.fmtDate(S); f.finish = app.fmtDate(a.dur > 0 ? F - 1 : F); }
  const tf = app.baseline.TF[id];
  f.tf = tf === undefined ? '—' : tf + 'd';
  try {
    const mv = dd.kind === 'cpm' && !dd.crashed && !app.spiderOn() ? app.minuteView() : null;
    const mr = mv && mv.passed ? mv.a.byCode.get(id) : null;
    if (mr) { f = { ...f, start: mv.date(mr.ES), finish: mv.date(mr.EF), tf: mv.work(mr.TF, mr), critical: !!mr.critical, source: 'p6' }; }
  } catch { /* the day-grid values stand */ }
  return { a, ...f };
}
