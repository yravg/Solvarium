// Timeline overlays of an alert (TLC-030..032): which schedule the timeline draws for Baseline · Alert · Recommendation, which of the three can
// be picked, and the view state that survives a switch. Baseline = the live schedule, Alert = do-nothing after the disruption, Recommendation =
// the selected candidate's scenario; each one is placed exactly as its card was scored (AIRL, LST order or the candidate's order), so the chart
// and the card days agree. Pure: the engine is passed in, the layout is the Gantt timeline's own (views/timelineLayout.js).
import { applySpec } from './disruption.ts';
import { scenarioOf } from './recommend.ts';
import { placeOrder } from './metrics.ts';
import { layoutTimeline } from '../views/timelineLayout.ts';
import { offPage, BIG } from '../workspace/logic/offPage.js';
export { BIG };

export type OverlayKind = 'baseline' | 'alert' | 'recommendation';

export interface OverlayViewState {
  overlay: OverlayKind;
  ppd: number;
  loading: boolean;
}

export type OverlayViewAction =
  | { type: 'pick'; overlay: OverlayKind }
  | { type: 'load' }
  | { type: 'loaded' }
  | { type: 'zoom'; by: number };

export const OVERLAYS: readonly OverlayKind[] = ['baseline', 'alert', 'recommendation'];
const READY = ['ready', 'opened', 'accepted'];

export const overlayOptions = (alert: any, rec: any): Array<{ v: OverlayKind; disabled: boolean }> => [
  { v: 'baseline', disabled: false },
  { v: 'alert', disabled: !(alert && alert.spec) },
  { v: 'recommendation', disabled: !(alert && alert.spec && rec && READY.includes(rec.status) && rec.order && rec.order.length) },
];
export const pickOverlay = (want: OverlayKind, alert: any, rec: any): OverlayKind => (overlayOptions(alert, rec).some(o => o.v === want && !o.disabled) ? want : 'baseline');

export function overlaySchedule(E: any, live: any, alert: any, rec: any, want: OverlayKind) {
  const sc = scenarioFor(E, live, alert, rec, want);
  return placed(sc, placeOrder(E, sc.project, sc.order));
}
const scenarioFor = (E: any, live: any, alert: any, rec: any, want: OverlayKind) => {
  const overlay = pickOverlay(want, alert, rec);
  const sc = overlay === 'recommendation' ? scenarioOf(live, alert, rec) : { project: overlay === 'alert' ? applySpec(live, alert.spec) : live, order: undefined as string[] | undefined };
  return { overlay, project: sc.project, order: sc.order || E.makeOrder(sc.project, 'LST') };
};
const placed = ({ overlay, project }: { overlay: OverlayKind; project: any }, r: any) => (r.ok ? { ok: true as const, overlay, project, S: r.S, F: r.F, makespan: r.makespan, crit: r.crit } : { ok: false as const, overlay, error: r.error || 'the schedule cannot be placed' });

export const overlayAsync = (E: any, live: any, alert: any, rec: any, want: OverlayKind) => { const sc = scenarioFor(E, live, alert, rec, want); return offPage('place', [sc.project, sc.order], () => placeOrder(E, sc.project, sc.order)).then((r: any) => placed(sc, r)); };

export const horizonOf = (alert: any, recs: readonly any[] = []): number => Math.ceil(Math.max(1, (alert.baseline || {}).days || 0, (alert.doNothing || {}).days || 0, ...recs.map(r => (r.metrics && r.metrics.days) || 0))) + 5;

export const overlayLayout = (sched: any, { ppd, win, dayOf, base = null }: { ppd: number; win: any; dayOf: any; base?: any }) => layoutTimeline({
  activities: sched.project.activities, resources: sched.project.resources, S: sched.S, F: sched.F, crit: sched.crit, laneMode: 'wbs',
  ppd, win, makespan: sched.makespan, baseline: base && base !== sched ? { S: base.S, F: base.F } : null, dayOf, zoom: ppd >= 14 ? 'day' : ppd >= 5 ? 'week' : 'month',
});

export const ZOOMS = [3, 5, 7, 10, 14, 18];
export const initView = (): OverlayViewState => ({ overlay: 'baseline', ppd: 7, loading: false });
export function viewStep(view: OverlayViewState, action: OverlayViewAction): OverlayViewState {
  if (action.type === 'pick') return action.overlay === view.overlay ? view : { ...view, overlay: action.overlay, loading: true }; // TLC-032
  if (action.type === 'load') return view.loading ? view : { ...view, loading: true };
  if (action.type === 'loaded') return view.loading ? { ...view, loading: false } : view;
  if (action.type === 'zoom') return { ...view, ppd: ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(view.ppd) + action.by))] };
  return view;
}
