// F53 "Why?" trace, the app side: which date or cost is being explained (state.why = { id, field }), the model the panel and the F53 window draw
// (workspace/logic/whyTrace.js, read from the schedule on screen: the CPM the Validation tab scores, or the levelled plan the Gantt shows) and the
// "Reason of delay" column. Nothing here edits the schedule.
// The trace maths (workspace/logic/whyTrace.js) loads on first use, so the main bundle does not carry it: until it has loaded the model is null and the
// app re-renders when it arrives.
import { dayGridPlan } from '../workspace/logic/dayGridCalc.ts';
import type { MethodGroup } from './mixin.ts';

export type WhyField = 'start' | 'finish' | 'cost';

export interface WhyPlanContext {
  project: Record<string, any>;
  cpm: Record<string, any>;
  plan: Record<string, any>;
  spiderRows: Map<string, any> | null;
  levelled: boolean;
  placed: Record<string, any> | null;
}

let TRACE: Record<string, any> | null = null;
let LOADING: Promise<void> | null = null;
function trace(app: Record<string, any> | null): Record<string, any> | null {
  if (TRACE) return TRACE;
  if (!LOADING) LOADING = import('../workspace/logic/whyTrace.js').then(m => { TRACE = m; if (app && app.forceUpdate) app.forceUpdate(); }).catch(() => { LOADING = null; });
  return null;
}

const FIELDS: readonly WhyField[] = ['start', 'finish', 'cost'];

export const whyActions: MethodGroup = {
  /** true once the trace maths has loaded (it loads on first use) */
  whyReady(this: any): boolean { return !!trace(this); },
  /** open the panel on an activity's start, finish or cost (a click on the cell, a bar end, the context menu, or the F53 window) */
  whyOpen(this: any, id: string, field: string): void {
    const f: WhyField = (FIELDS as readonly string[]).includes(field) ? field as WhyField : 'start';
    this.setState((s: Record<string, any>) => ({ why: { id, field: f }, selection: id === s.selection ? s.selection : id }));
  },
  whyClose(this: any): void { this.setState({ why: null }); },
  whyField(this: any, field: string): void { if ((FIELDS as readonly string[]).includes(field)) this.setState((s: Record<string, any>) => (s.why ? { why: { ...s.why, field } } : null)); },

  /** the plan the explanation reads and the Spider rows, from what the Gantt shows: a levelled plan (AIRL / Spider RSC) or the CPM */
  whyPlan(this: any): WhyPlanContext | null {
    if (!this.state.ready || !this.project || !this.baseline || this.baseline.ok === false) return null;
    const lev = this.state.display === 'airl' && this.leveled && this.leveled.ok !== false ? this.leveled : null;
    let plan: Record<string, any> = lev || this.baseline, rows: Map<string, any> | null = null;
    if (lev && lev.mode === 'spider-rsc' && typeof this.spiderRunOf === 'function') { try { const run = this.spiderRunOf(lev); rows = run && run.rows ? run.rows : null; } catch { rows = null; } }
    if (!lev && typeof this.spiderOn === 'function' && this.spiderOn()) {
      // the Spider profile: the bars and dates are the Spider minute CPM's, in the day index the Gantt draws
      try { const dd = this.displayData(); if (dd && dd.S && dd.F) plan = { S: dd.S, F: dd.F, makespan: dd.makespan, mode: 'cpm' }; } catch { /* keep the day-grid CPM */ }
    }
    const g = !lev && this.calcProfile() === 'day' ? dayGridPlan(this.project, this.state.startDate) : null; // F19 backward / ALAP on the day grid: the placed dates are the plan on screen
    if (g) plan = g.plan;
    return { project: this.project, cpm: this.baseline, plan, spiderRows: rows, levelled: !!lev, placed: g };
  },
  /** explainWhy for one activity on the plan on screen, or null */
  whyModel(this: any, id: string, field?: string): Record<string, any> | null {
    const w = this.whyPlan(), T = trace(this); if (!w || !id || !T) return null;
    try {
      const m = T.explainWhy({ project: w.project, cpm: w.cpm, plan: w.plan, id, field: field || 'start', spiderRow: w.spiderRows ? w.spiderRows.get(id) : null });
      return m && m.ok ? { ...m, planLabel: w.levelled ? (w.plan.mode === 'spider-rsc' ? 'Spider RSC' : 'AIRL') : 'CPM' } : null;
    } catch { return null; }
  },
  /** the reason of every activity of the plan on screen, cached per plan object */
  whyReasons(this: any): { byId: Map<string, any>; counts: Record<string, number> } | null {
    const w = this.whyPlan(), T = trace(this); if (!w || !T) return null;
    const c = this._whyCache;
    if (c && c.project === w.project && c.plan === w.plan && c.rows === w.spiderRows) return c.value;
    let value: { byId: Map<string, any>; counts: Record<string, number> } | null = null;
    try { value = T.delayReasons({ project: w.project, cpm: w.cpm, plan: w.plan, spiderRows: w.spiderRows }); } catch { value = null; }
    if (value && w.placed && w.placed.delays.size) { // ALAP: the activities slid late read 'ALAP; N days' (probe CPM21_ALAP)
      const byId = new Map(value.byId), counts = { ...value.counts };
      for (const [id, days] of w.placed.delays) { const was = byId.get(id); counts[(was && was.kind) || 'empty']--; byId.set(id, { kind: 'alap', days }); counts.alap = (counts.alap || 0) + 1; }
      value = { byId, counts };
    }
    this._whyCache = { project: w.project, plan: w.plan, rows: w.spiderRows, value };
    return value;
  },
  /** Reports > Trace and Forensics > Windows for the same activity */
  whyGoReports(this: any, id?: string): void { if (id) this.setState((s: Record<string, any>) => ({ an: { ...s.an, reports: { ...(s.an.reports || {}), traceId: id } } })); this.setState((s: Record<string, any>) => ({ tab: 'reports', sub: { ...s.sub, reports: 'trace' } })); },
  whyGoForensics(this: any): void { this.setState((s: Record<string, any>) => ({ tab: 'forensics', sub: { ...s.sub, forensics: 'windows' } })); },
  whyGoGantt(this: any, id: string): void { this.setState({ tab: 'gantt', selection: id }); },
};
