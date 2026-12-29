// CLAIMS-10 (WF-T19) collapsed as-built / but-for: AACE 29R-03 MIP 3.8 (modelled, subtractive, single simulation). The as-built (the open
// update) is turned into a logic model of as-built durations, the delay events' fragnet activities are taken out of a copy, and the copy is
// solved again: the finish moves earlier by the days those events added ("but for" them). Pure, deterministic; the source is never changed.
//
// Contract
//   asBuiltModel(project) -> project copy: a complete activity's duration = its actual working days (actual start to actual finish on its
//     calendar), an activity in progress = working days done to the data date + its remaining duration; progress cleared, data date 0, logic kept
//   collapse(rev, events, { only? }) -> { ok: true, method, model: { finish }, actual: { finish }, fidelityWd, butFor: { finish, wd }, deltaWd,
//     removed: [{ id, title, tag, acts: [ids] }], missing: [{ id, title, tag }], each: [{ id, title, tag, deltaWd }] } | { ok: false, reason }
//     rev = { project, startDate, label } (rev.js shape: the as-built / latest update); events = the delay event log (tia.js event shape).
//     An event is "in the as-built" when activities carry its id (tia.js insertFragnets sets a.tia, wbs 'TIA <id>'). Removing an activity
//     bridges its logic: each predecessor of it drives each successor of it directly, with the successor's link type and lag.
//     deltaWd: working days from the model finish to the collapsed finish (negative = earlier). fidelityWd: model finish minus the actual finish
//     of the update (0 = the model reproduces the as-built). each: every removed event alone.
//     reason: 'no-events' (no event is in the as-built) | 'no-solve' (the model does not schedule: a loop, bad data).
//   MIP_COLLAPSED, MIP_COLLAPSED_NOTE
import * as E from '../../engine/engine.js';
import { requireAnalysisWasm, wasmCollapse } from '../../engine/analysisWasmBridge.ts';

export interface CollapsedPred {
  id: string;
  type?: string;
  lag?: number;
  [key: string]: unknown;
}

export interface CollapsedActivity {
  id: string;
  dur: number;
  cal?: string;
  wbs?: string;
  tia?: string;
  status?: string;
  actStart?: number | null;
  actFinish?: number | null;
  remain?: number | null;
  pct?: number | null;
  preds?: CollapsedPred[];
  req?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface CollapsedProject {
  dataDate?: number;
  defaultCal: string;
  calendars: Record<string, unknown>;
  activities: CollapsedActivity[];
  [key: string]: unknown;
}

export interface CollapsedRevision {
  project: CollapsedProject;
  startDate?: string;
  label?: string;
  cpm?: unknown;
  byId?: unknown;
  [key: string]: unknown;
}

export interface DelayEventInput {
  id: string;
  title?: string;
  tag?: string;
  [key: string]: unknown;
}

export interface CollapseOptions {
  only?: ((ev: DelayEventInput) => boolean) | null;
}

export interface CollapseRemovedEvent {
  id: string;
  title: string;
  tag: string;
  acts: string[];
}

export interface CollapseMissingEvent {
  id: string;
  title: string;
  tag: string;
}

export interface CollapseEachResult {
  id: string;
  title: string;
  tag: string;
  deltaWd: number | null;
}

export type CollapseResult =
  | {
      ok: true;
      method: string;
      note: string;
      model: { finish: string | null };
      actual: { finish: string | null };
      fidelityWd: number | null;
      butFor: { finish: string | null };
      deltaWd: number | null;
      removed: CollapseRemovedEvent[];
      missing: CollapseMissingEvent[];
      each: CollapseEachResult[];
    }
  | {
      ok: false;
      reason: 'no-events' | 'no-solve';
      missing?: CollapseMissingEvent[];
    };

export const MIP_COLLAPSED = 'AACE 29R-03 MIP 3.8 (modelled, subtractive, single simulation)';
export const MIP_COLLAPSED_NOTE = 'MIP 3.9 (subtractive, multiple base: one collapse per update window) is not run here; it needs each window\'s own as-built.';

const calOf = (p: CollapsedProject, a: CollapsedActivity | null | undefined): unknown =>
  p.calendars[(a && a.cal) || p.defaultCal] || p.calendars[p.defaultCal];

export function asBuiltModel(project: CollapsedProject): CollapsedProject {
  const dd = (project.dataDate ?? 0) | 0;
  const acts = project.activities.map(a => {
    const b: CollapsedActivity = { ...a, preds: (a.preds || []).map(x => ({ ...x })), req: { ...(a.req || {}) } };
    const cal = calOf(project, a);
    if (a.status === 'Complete' && a.actStart != null && a.actFinish != null) b.dur = Math.max(0, E.wdBetween(cal, a.actStart, a.actFinish));
    else if (a.status === 'Active' && a.actStart != null) b.dur = Math.max(0, E.wdBetween(cal, a.actStart, dd)) + Math.max(0, a.remain ?? a.dur);
    for (const k of ['status', 'actStart', 'actFinish', 'remain', 'pct'] as const) delete b[k];
    return b;
  });
  return { ...project, dataDate: 0, activities: acts };
}

export function collapse(rev: CollapsedRevision, events: DelayEventInput[] | null | undefined, { only = null }: CollapseOptions = {}): CollapseResult {
  const pick = (events || []).filter(ev => !only || only(ev));
  return requireAnalysisWasm('collapse', wasmCollapse<CollapseResult>(rev, pick), { ok: false, reason: 'no-events', missing: [] });
}
