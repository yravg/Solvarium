// Timeline overlays of an alert (TLC-030..032): which schedule the timeline draws for Baseline · Alert · Recommendation, which of the three can
// be picked, and the view state that survives a switch. Baseline = the live schedule, Alert = do-nothing after the disruption, Recommendation =
// the selected candidate's scenario; each one is placed exactly as its card was scored (AIRL, LST order or the candidate's order), so the chart
// and the card days agree. Pure: the engine is passed in, the layout is the Gantt timeline's own (views/timelineLayout.js).
import { applySpec } from './disruption.js';
import { scenarioOf } from './recommend.js';
import { placeOrder } from './metrics.js';
import { layoutTimeline } from '../views/timelineLayout.js';
import { offPage, BIG } from '../workspace/logic/offPage.js';
export { BIG };

export const OVERLAYS = ['baseline', 'alert', 'recommendation'];
const READY = ['ready', 'opened', 'accepted'];

/** the three segments with their disabled state: Alert needs a disruption spec, Recommendation a selected, computed candidate (TLC-030) */
export const overlayOptions = (alert, rec) => [
  { v: 'baseline', disabled: false },
  { v: 'alert', disabled: !(alert && alert.spec) },
  { v: 'recommendation', disabled: !(alert && alert.spec && rec && READY.includes(rec.status) && rec.order && rec.order.length) },
];
/** the overlay actually drawn: the wanted one, or the baseline when it cannot be picked (the selection went away, the alert has no spec) */
export const pickOverlay = (want, alert, rec) => (overlayOptions(alert, rec).some(o => o.v === want && !o.disabled) ? want : 'baseline');

/** the placed schedule of one overlay: { ok, overlay, project, S, F, makespan, crit } or { ok: false, overlay, error } */
export function overlaySchedule(E, live, alert, rec, want) {
  const sc = scenarioFor(E, live, alert, rec, want);
  return placed(sc, placeOrder(E, sc.project, sc.order));
}
const scenarioFor = (E, live, alert, rec, want) => {
  const overlay = pickOverlay(want, alert, rec);
  const sc = overlay === 'recommendation' ? scenarioOf(live, alert, rec) : { project: overlay === 'alert' ? applySpec(live, alert.spec) : live };
  return { overlay, project: sc.project, order: sc.order || E.makeOrder(sc.project, 'LST') };
};
const placed = ({ overlay, project }, r) => (r.ok ? { ok: true, overlay, project, S: r.S, F: r.F, makespan: r.makespan, crit: r.crit } : { ok: false, overlay, error: r.error || 'the schedule cannot be placed' });

/** NFR-003: the same placed schedule made in a worker (the timeline of a schedule of 2,000 activities or more) */
export const overlayAsync = (E, live, alert, rec, want) => { const sc = scenarioFor(E, live, alert, rec, want); return offPage('place', [sc.project, sc.order], () => placeOrder(E, sc.project, sc.order)).then(r => placed(sc, r)); };

/** one time horizon (days) for every overlay of the alert, from the numbers already on the cards: the chart height never changes on a switch (TLC-031) */
export const horizonOf = (alert, recs = []) => Math.ceil(Math.max(1, (alert.baseline || {}).days || 0, (alert.doNothing || {}).days || 0, ...recs.map(r => (r.metrics && r.metrics.days) || 0))) + 5;

/** the timeline blocks of a placed overlay; `base` (the baseline schedule) draws a ghost behind every block that moved */
export const overlayLayout = (sched, { ppd, win, dayOf, base = null }) => layoutTimeline({
  activities: sched.project.activities, resources: sched.project.resources, S: sched.S, F: sched.F, crit: sched.crit, laneMode: 'wbs',
  ppd, win, makespan: sched.makespan, baseline: base && base !== sched ? { S: base.S, F: base.F } : null, dayOf, zoom: ppd >= 14 ? 'day' : ppd >= 5 ? 'week' : 'month',
});

// ---- view state: the overlay and the zoom live here, the scroll position in the chart's scroll box, which is never remounted (TLC-031)
export const ZOOMS = [3, 5, 7, 10, 14, 18];
export const initView = () => ({ overlay: 'baseline', ppd: 7, loading: false });
export function viewStep(view, action) {
  if (action.type === 'pick') return action.overlay === view.overlay ? view : { ...view, overlay: action.overlay, loading: true }; // TLC-032
  if (action.type === 'load') return view.loading ? view : { ...view, loading: true };
  if (action.type === 'loaded') return view.loading ? { ...view, loading: false } : view;
  if (action.type === 'zoom') return { ...view, ppd: ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(view.ppd) + action.by))] };
  return view;
}
