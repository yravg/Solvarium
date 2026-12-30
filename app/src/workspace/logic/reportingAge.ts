// Reporting age (PlanLab: "how old is the status you are looking at"): the gap between the day the plan is read and the day its status was taken,
// for the project (data date) and for each running activity (its own status date after a Partial update, else the data date), plus the work that
// should have started by now and has no report. Pure: day indices on the engine's grid, finish exclusive, as in analysis/progress/status.ts.
//
//   reportingAge(project, { today, staleDays, solve }) -> { ok, dataDay, today, age, level, staleDays, active, staleCount, missing }
//     level   fresh up to `staleDays` (default 7), stale up to twice that, overdue beyond
//     active  running activities { id, name, asOf, age, stale }, oldest first
//     missing not started, no actual start, planned start before `today`: { id, name, plannedStart, lateBy }, latest first
//   or { ok: false, error: <i18n key> }
import * as E from '../../engine/engine.js';

export type ReportingAgeLevel = 'fresh' | 'stale' | 'overdue';

export interface ReportingAgeActivity {
  id: string;
  name?: string;
  dur: number;
  status?: string;
  kind?: string;
  actStart?: number | null;
  progDate?: number | null;
  [k: string]: unknown;
}

export interface ReportingAgeProject {
  dataDate?: number | null;
  activities?: ReportingAgeActivity[];
  [k: string]: unknown;
}

export interface ReportingAgeCpmResult {
  ok?: boolean;
  S?: Record<string, number>;
}

export interface ReportingAgeOptions {
  today?: number | string | null;
  staleDays?: number | string;
  solve?: (project: ReportingAgeProject) => ReportingAgeCpmResult | null | undefined;
}

export interface ReportingAgeActiveRow {
  id: string;
  name: string;
  asOf: number;
  age: number;
  stale: boolean;
}

export interface ReportingAgeMissingRow {
  id: string;
  name: string;
  plannedStart: number;
  lateBy: number;
}

export type ReportingAgeResult =
  | {
      ok: true;
      dataDay: number;
      today: number;
      age: number;
      level: ReportingAgeLevel;
      staleDays: number;
      active: ReportingAgeActiveRow[];
      staleCount: number;
      missing: ReportingAgeMissingRow[];
    }
  | { ok: false; error: string };

export function reportingAge(
  project: ReportingAgeProject,
  { today, staleDays = 7, solve = E.solveCPM as ReportingAgeOptions['solve'] }: ReportingAgeOptions = {},
): ReportingAgeResult {
  const dataDay = Number.isInteger(project.dataDate) && (project.dataDate as number) > 0 ? (project.dataDate as number) : 0;
  const t = Number(today), lim = Number.isFinite(+staleDays) && +staleDays >= 0 ? Math.round(+staleDays) : 7;
  if (today === '' || today == null || !Number.isFinite(t) || t < dataDay) return { ok: false, error: 'ws.plp.err.bad_today' };
  const res = solve!(project);
  if (!res || !res.ok) return { ok: false, error: 'ws.plp.err.no_cpm' };
  const age = t - dataDay;
  const active: ReportingAgeActiveRow[] = (project.activities || []).filter(a => a.status === 'Active')
    .map(a => { const asOf = a.progDate != null ? a.progDate : dataDay; return { id: a.id, name: a.name || '', asOf, age: Math.max(0, t - asOf), stale: t - asOf > lim }; })
    .sort((a, b) => b.age - a.age || (a.id > b.id ? 1 : -1));
  const S = res.S || {};
  const missing: ReportingAgeMissingRow[] = (project.activities || []).filter(a => !a.status && a.actStart == null && a.dur > 0 && a.kind !== 'LOE' && a.kind !== 'WBS' && S[a.id] < t)
    .map(a => ({ id: a.id, name: a.name || '', plannedStart: S[a.id], lateBy: t - S[a.id] }))
    .sort((a, b) => b.lateBy - a.lateBy || (a.id > b.id ? 1 : -1));
  return { ok: true, dataDay, today: t, age, level: age <= lim ? 'fresh' : age <= 2 * lim ? 'stale' : 'overdue', staleDays: lim, active, staleCount: active.filter(r => r.stale).length, missing };
}
