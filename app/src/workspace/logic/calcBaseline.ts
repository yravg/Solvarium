// "Update baseline comparison after calculation" (board L-07, F18 Portfolio page and F19 Calculation page). Engine side of the option: when `updateBaseline` is on in the F19
// record, every calculation that reaches a plan (CPM F9, levelling Ctrl+F9) stores the calculated dates as the COMPARISON BASELINE of the open version. Off (default) = nothing is stored.
//
//   BASE_KEY                              the project.ext key (saved with every version, cloned by Save version)
//   baselineOf(project)                   -> the stored record | null            { v, at, cmd, engine, startDate, makespan, S: { id: day }, F: { id: day } }
//   snapshotPlan(plan, meta)              -> record | null                       null when the plan has no dates
//   storeBaseline(app, plan, meta)        -> true when written                   only when the option is on and the dates changed (a repeat of the same dates is not a new record)
//   clearBaseline(project)                -> project
//   compareBaseline(project, plan, startDate) -> { rows, moved, added, removed, finishDelta, base }   rows: [{ id, name, dStart, dFinish }] moved activities, biggest finish move first
// It is NOT the F23 designated baseline (a saved version, versions.js): that one stays the reference of the Compare window; this one follows the last calculation, so the
// next calculation can be read as "what moved since the last one".
// ASSUMED: no Spider text for this option in the repo. "Comparison baseline" = the dates of the previous calculation of this version, kept on the project (day grid indexes, project day 0 =
// the start date stored with them, so a changed start date is shifted). ponytail: one record per version, O(activities) size; a history of calculations is the Compare window's job.
import { utcOfIso, DAY_MS } from '../../util/dates.ts';

export const BASE_KEY = 'F19Base';

export interface CalcBaselineRecord {
  v: 1;
  at: string;
  cmd: string;
  engine: string;
  startDate: string;
  makespan: number;
  S: Record<string, number>;
  F: Record<string, number>;
}

export interface CalcPlanLike {
  S?: Record<string, number>;
  F?: Record<string, number>;
  makespan?: number;
}

export interface CalcBaselineMeta {
  at?: string;
  cmd?: string;
  engine?: string;
  startDate?: string;
}

export interface BaselineDiffRow {
  id: string;
  name: string;
  dStart: number;
  dFinish: number;
}

export interface CompareBaselineResult {
  base: CalcBaselineRecord | null;
  rows: BaselineDiffRow[];
  moved: number;
  added: number;
  removed: number;
  finishDelta: number;
}

export interface CalcBaselineProject {
  startDate?: string;
  activities?: Array<{ id?: string; name?: string; [key: string]: unknown }>;
  ext?: Record<string, unknown>;
  [key: string]: unknown;
}

const finite = (m: unknown): m is Record<string, number> => !!m && typeof m === 'object' && Object.values(m as Record<string, unknown>).every(Number.isFinite);

export function baselineOf(project: CalcBaselineProject | null | undefined): CalcBaselineRecord | null {
  const r = project && project.ext && (project.ext[BASE_KEY] as Partial<CalcBaselineRecord> | undefined);
  return r && r.v === 1 && finite(r.S) && finite(r.F) ? (r as CalcBaselineRecord) : null;
}

export function snapshotPlan(plan: CalcPlanLike | null | undefined, meta: CalcBaselineMeta = {}): CalcBaselineRecord | null {
  if (!plan || !plan.S || !plan.F) return null;
  const S: Record<string, number> = {}, F: Record<string, number> = {};
  for (const id of Object.keys(plan.S)) if (Number.isFinite(plan.S[id]) && Number.isFinite(plan.F[id])) { S[id] = plan.S[id]; F[id] = plan.F[id]; }
  return Object.keys(S).length ? { v: 1, at: meta.at || new Date().toISOString(), cmd: meta.cmd || 'cpm', engine: meta.engine || '', startDate: meta.startDate || '', makespan: Number.isFinite(plan.makespan) ? (plan.makespan as number) : 0, S, F } : null;
}

const same = (a: CalcBaselineRecord, b: CalcBaselineRecord): boolean =>
  a.makespan === b.makespan && a.cmd === b.cmd && a.startDate === b.startDate
  && (['S', 'F'] as const).every(k => { const x = Object.keys(a[k]); return x.length === Object.keys(b[k]).length && x.every(id => a[k][id] === b[k][id]); });

/** the option lives in the F19 record next to the other "after a calculation" switches; read raw like dayGridCalc.js (calcOptions.js stays out of the main bundle) */
export const updateBaselineOn = (project: CalcBaselineProject | null | undefined): boolean =>
  !!(project && project.ext && (project.ext.F19 as { updateBaseline?: boolean } | undefined)?.updateBaseline === true);

export function storeBaseline(
  app: { project?: CalcBaselineProject; state?: { startDate?: string }; setState?: (fn: (s: { editRev?: number }) => { editRev: number }) => void } | null | undefined,
  plan: CalcPlanLike | null | undefined,
  meta: CalcBaselineMeta = {},
): boolean {
  const p = app && app.project;
  if (!p || !updateBaselineOn(p)) return false;
  const rec = snapshotPlan(plan, { ...meta, startDate: (app.state && app.state.startDate) || p.startDate || '' });
  if (!rec) return false;
  const cur = baselineOf(p);
  if (cur && same(cur, rec)) return false;
  app.project = { ...p, ext: { ...(p.ext || {}), [BASE_KEY]: rec } }; // a derived record, not an edit: no Undo step of its own (as the calculation result itself)
  if (app.setState) app.setState(s => ({ editRev: (s.editRev || 0) + 1 }));
  return true;
}

export function clearBaseline<P extends CalcBaselineProject>(project: P): P {
  if (!baselineOf(project)) return project;
  const { [BASE_KEY]: gone, ...ext } = project.ext || {}; // eslint-disable-line no-unused-vars
  return { ...project, ext };
}

export function compareBaseline(project: CalcBaselineProject | null | undefined, plan: CalcPlanLike | unknown, startDate?: string): CompareBaselineResult {
  const base = baselineOf(project);
  const pl = (plan || null) as CalcPlanLike | null;
  if (!base || !pl || !pl.S || !pl.F) return { base: null, rows: [], moved: 0, added: 0, removed: 0, finishDelta: 0 };
  const u0 = utcOfIso(base.startDate), u1 = utcOfIso(startDate || ''), shift = u0 != null && u1 != null ? Math.round((u0 - u1) / DAY_MS) : 0;
  const rows: BaselineDiffRow[] = [];
  const names = new Map(((project && project.activities) || []).filter(a => a.id != null).map(a => [a.id!, a.name || a.id!]));
  let removed = 0, added = 0;
  for (const id of Object.keys(base.S)) {
    if (!(id in pl.S)) { removed++; continue; }
    const dS = pl.S[id] - (base.S[id] + shift), dF = pl.F[id] - (base.F[id] + shift);
    if (dS || dF) rows.push({ id, name: names.get(id) || id, dStart: dS, dFinish: dF });
  }
  for (const id of Object.keys(pl.S)) if (!(id in base.S)) added++;
  rows.sort((a, b) => Math.abs(b.dFinish) - Math.abs(a.dFinish) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
  return { base, rows, moved: rows.length, added, removed, finishDelta: (pl.makespan || 0) - (base.makespan + shift) };
}
