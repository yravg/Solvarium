// FEAT-04 (owner decision 2026-10-05): show / hide the dates of the imported P6 file (project.p6Exact, kept by io/xer.js), shown by default.
// Display only: nothing here feeds the engine. Mixed into App; the Gantt (state/ganttView.js), the inspector and the KPI strip read it.
import { p6View, p6ProjectFinish, p6Delta, hasP6Dates, p6DatesOn } from '../analysis/p6dates/p6dates.js';
import { DEFAULT_UNITS } from '../analysis/parity/units.js';
import { monthShort } from '../i18n/format.js';
import { getLocale, tr } from '../i18n/index.js';

import { actFinishDay } from '../util/finishDay.js';
const DAY = 86400000;
const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (m) => (getLocale() === 'en' ? MON_EN[m] : monthShort(m));

export const p6DatesActions = {
  /** The P6 date view of the open project, or null when it has none or the planner hid them. Formatted in the header's display unit. */
  p6DatesView() {
    const p = this.project, st = this.state;
    if (!p || !hasP6Dates(p)) return null;
    const disp = ((st.an || {}).parity || {}).display || DEFAULT_UNITS.display;
    return p6View(p, st.gantt, { disp, monthName });
  },
  p6DatesHas() { return hasP6Dates(this.project); },
  p6DatesShown() { return p6DatesOn(this.project, this.state.gantt); },
  /** Show or hide them (gantt.p6Dates, saved with the layout); a toast says which. */
  p6DatesToggle(on) {
    if (!hasP6Dates(this.project)) return;
    const next = on == null ? !this.p6DatesShown() : !!on;
    this.setState(s => ({ gantt: { ...(s.gantt || {}), p6Dates: next } }));
    if (this.toastUndo) this.toastUndo(tr(next ? 'ws.p6d.shown' : 'ws.p6d.hidden'), 2500);
  },
  /** The engine dates of one activity the screens show next to the P6 ones: the P6-parity minute CPM when it drives, else the day grid. */
  p6EngineOf(id, dd, mv) {
    const a = this.actMap ? this.actMap().get(id) : (this.project.activities || []).find(x => x.id === id);
    const mr = mv && mv.passed ? mv.a.byCode.get(id) : null;
    if (mr) return { s: { ms: mr.ES, minute: true }, f: { ms: mr.EF, minute: true } };
    if (!dd || dd.S[id] === undefined || !a) return null;
    const d0 = this.startUTC(), S = dd.S[id], F = dd.F[id];
    return { s: { ms: d0 + S * DAY }, f: { ms: d0 + actFinishDay(a, F) * DAY }, finishDay: a.dur > 0 };
  },
  /** The P6 row of one activity for the inspector (null when hidden or absent). */
  p6DatesRow(id) {
    const v = this.p6DatesView(); if (!v) return null;
    let dd = null, mv = null;
    try { dd = this.displayData(); mv = dd && dd.kind === 'cpm' && !dd.crashed && !(this.spiderOn && this.spiderOn()) ? this.minuteView() : null; } catch { dd = null; } // the P6 dates still show, with no delta
    return v.row(id, this.p6EngineOf(id, dd, mv));
  },
  /** KPI Finish: the P6 finish of the file next to the engine finish. engMs: the engine finish (a moment when minute, else a day). */
  p6KpiPatch(kpis, engMs, minute) {
    const v = this.p6DatesView(); if (!v) return;
    const k = kpis.find(x => x.key === 'finish'); const f = p6ProjectFinish(this.project);
    if (!k || f == null) return;
    const d = p6Delta(f, engMs == null ? null : { ms: engMs, minute: !!minute }, { finish: true, disp: v.disp });
    k.p6 = { text: tr('ws.p6d.kpi', { date: v.fmt(f), delta: d.differs ? tr('ws.p6d.vs_engine', { d: d.text }) : tr('ws.p6d.same') }), short: 'P6 ' + v.fmt(f) + (d.differs ? ' (' + d.text + ')' : ''), differs: d.differs };
  },
};
