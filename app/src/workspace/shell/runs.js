// The plan on screen as the Gantt and the KPI strip state it, and the run history the bottom panel keeps (a run = a distinct state of the
// plan). Main-bundle module: the history is recorded even while the dock is closed, the report and the console (lazy) read it.
import { useEffect, useRef, useState } from 'react';
import { projectKey } from './adapter.js';
import * as RP from '../logic/runReport.js';
import { finishDayOf } from '../../util/finishDay.js';

// The plan on screen as the Gantt and the KPI strip state it (Spider view when it is on screen, the day grid otherwise); null while it is moving.
export function planFacts(app) {
  try {
    if (!app.state.ready || !app.project) return null;
    const dd = app.displayData();
    if (!dd || dd.kind === 'search' || dd.kind === 'placing') return null;
    const sv = app.agentSpider(), crit = app.critSet(dd).size, over = app.overloadCount(dd), n = app.project.activities.length;
    if (sv) {
      const h = sv.view.headline(), c = sv.view.cpmHeadline();
      return { plan: { kind: sv.view.rsc ? 'rsc' : 'cpm', label: sv.view.label, finish: h.finishText, span: h.dur, unit: 'wd', over, critical: crit, activities: n }, cpmSpan: c.dur };
    }
    const unit = app.unit(), span = app.span(dd.res || app.baseline);
    return { plan: { kind: dd.kind, label: dd.kind === 'cpm' ? 'CPM' : 'AIRL levelled', finish: app.fmtDate(finishDayOf(dd.makespan)), span, unit, over, critical: crit, activities: n }, cpmSpan: app.span(app.baseline) };
  } catch { return null; }
}

// Records every distinct plan state as a run (persisted per project), newest first.
export function useRuns(app) {
  const pref = app.wsApi().prefs('U05'), key = 'runs:' + projectKey(app);
  const [runs, setRuns] = useState(() => pref.get(key, []));
  const keyRef = useRef(key);
  useEffect(() => {
    if (keyRef.current !== key) { keyRef.current = key; setRuns(pref.get(key, [])); return; }
    const pf = planFacts(app);
    if (!pf) return;
    const { kind, label, span, finish, over } = pf.plan;
    setRuns(cur => { const next = RP.pushRun(cur, { at: Date.now(), kind, label, span, finish, over, unit: pf.plan.unit }); if (next !== cur) pref.set(key, next); return next; });
  });
  return runs;
}
