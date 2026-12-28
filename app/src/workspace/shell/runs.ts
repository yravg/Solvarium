import { useEffect, useRef, useState } from 'react';
import { projectKey } from './adapter.js';
import * as RP from '../logic/runReport.js';
import { finishDayOf } from '../../util/finishDay.js';

export interface PlanSummary {
  kind: string;
  label: string;
  finish: string;
  span: number;
  unit: string;
  over: number;
  critical: number;
  activities: number;
}

export interface PlanFactsResult {
  plan: PlanSummary;
  cpmSpan: number;
}

export interface RunHistoryEntry {
  at: number;
  kind: string;
  label: string;
  span: number;
  finish: string;
  over: number;
  unit: string;
  [key: string]: unknown;
}

interface SpiderViewLike {
  rsc?: unknown;
  label: string;
  headline: () => { finishText: string; dur: number };
  cpmHeadline: () => { dur: number };
}

export interface RunsAppLike {
  state: { ready?: boolean };
  project?: { activities: unknown[] } | null;
  baseline?: unknown;
  displayData: () => { kind: string; res?: unknown; makespan: number } | null;
  agentSpider: () => { view: SpiderViewLike } | null;
  critSet: (dd: unknown) => Set<string>;
  overloadCount: (dd: unknown) => number;
  unit: () => string;
  span: (res: unknown) => number;
  fmtDate: (day: number) => string;
  wsProjectKey: () => string;
  wsApi: () => {
    prefs: (id: string) => {
      get: <T>(key: string, fallback: T) => T;
      set: (key: string, value: unknown) => void;
    };
  };
}

export function planFacts(app: RunsAppLike): PlanFactsResult | null {
  try {
    if (!app.state.ready || !app.project) return null;
    const dd = app.displayData();
    if (!dd || dd.kind === 'search' || dd.kind === 'placing') return null;
    const sv = app.agentSpider();
    const crit = app.critSet(dd).size;
    const over = app.overloadCount(dd);
    const n = app.project.activities.length;
    if (sv) {
      const h = sv.view.headline(), c = sv.view.cpmHeadline();
      return {
        plan: { kind: sv.view.rsc ? 'rsc' : 'cpm', label: sv.view.label, finish: h.finishText, span: h.dur, unit: 'wd', over, critical: crit, activities: n },
        cpmSpan: c.dur,
      };
    }
    const unit = app.unit(), span = app.span(dd.res || app.baseline);
    return {
      plan: { kind: dd.kind, label: dd.kind === 'cpm' ? 'CPM' : 'AIRL levelled', finish: app.fmtDate(finishDayOf(dd.makespan)), span, unit, over, critical: crit, activities: n },
      cpmSpan: app.span(app.baseline),
    };
  } catch {
    return null;
  }
}

export function useRuns(app: RunsAppLike): RunHistoryEntry[] {
  const pref = app.wsApi().prefs('U05'), key = 'runs:' + projectKey(app);
  const [runs, setRuns] = useState<RunHistoryEntry[]>(() => pref.get<RunHistoryEntry[]>(key, []));
  const keyRef = useRef(key);
  useEffect(() => {
    if (keyRef.current !== key) { keyRef.current = key; setRuns(pref.get<RunHistoryEntry[]>(key, [])); return; }
    const pf = planFacts(app);
    if (!pf) return;
    const { kind, label, span, finish, over } = pf.plan;
    setRuns((cur) => {
      const next: RunHistoryEntry[] = RP.pushRun(cur, { at: Date.now(), kind, label, span, finish, over, unit: pf.plan.unit });
      if (next !== cur) pref.set(key, next);
      return next;
    });
  });
  return runs;
}
