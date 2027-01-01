// WF-T06 hand-in drafts: the facts every draft is written from, each with the calculation it came from. Pure (no DOM, no clock, no storage).
//
// Contract: draftFacts(input) -> { ok: true, value: Facts } | { ok: false, code, error }
//   input = { revisions: [{ label, project, startDate }] oldest first, the LAST one is the open version (the one the draft is about),
//             name?, contract?: [{ act, name, contract: 'YYYY-MM-DD' }] (analysis/forensics/eot.ts contractDates), weeks? = 3 (look-ahead),
//             recentDays? = 14 (finished / started lately), withEvm? = true, withHealth? = true }
//   Facts = { name, version, prevLabel, baseLabel, startIso, dd, ddIso, counts, finish, baseline, critical, nearCritical, milestones, recent,
//             lateStarts, lookahead, period, changes, evm, health, calendars, wbs, resources, missing: [key], src: { key: label } }
// Units: dates 'YYYY-MM-DD'; float in working days of the activity's own calendar (rev.js tfWd); a variance between two dates in calendar days
//   (cd); a finish move between versions in working days (periodUpdate.js runUpdate); money as the project's own numbers, unrounded here.
// Refuses: { ok: false, code: 'no-schedule' } without an open version or activities; { code: 'cpm' } when the engine CPM does not solve.
// Source of rule: every number is read from a calculation the app already runs (src keys below); nothing is estimated here. A fact the
//   schedule does not hold is null and its key is in `missing`, so the draft says it plainly instead of guessing.
import { prep, finishActivity, tfWd, dataDateIso, daysBetweenIso, isDone, isLOE } from '../forensics/rev.ts';
import { finishDayOf, actFinishDay } from '../../util/finishDay.js';
import { runUpdate, NEAR_WD } from '../../agent/update/periodUpdate.ts';
import { lookahead } from '../lookahead/lookahead.ts';
import { evaCompute } from '../../workspace/logic/eva.ts';
import { runHealth, dcmaCounts, dcmaHealthScore } from '../../agent/dcma.js';
import { isoAddDays } from '../../util/dates.ts';

export interface DraftActivityPred {
  id: string;
  type?: string;
  lag?: number;
}

export interface DraftActivity {
  id: string;
  name?: string;
  dur: number;
  status?: string;
  kind?: string;
  wbs?: string;
  cal?: string;
  blStart?: number | null;
  blFinish?: number | null;
  actStart?: number | null;
  actFinish?: number | null;
  preds?: DraftActivityPred[];
  [key: string]: unknown;
}

export interface DraftCalendar {
  name?: string;
  week?: unknown[];
}

export interface DraftProject {
  name?: string;
  dataDate?: number;
  defaultCal?: string;
  activities: DraftActivity[];
  calendars?: Record<string, DraftCalendar>;
  resources?: unknown[];
  [key: string]: unknown;
}

export interface DraftRevisionInput {
  label?: string;
  project: DraftProject;
  startDate?: string;
}

export interface DraftContractDate {
  act: string;
  name?: string;
  contract: string;
}

export interface DraftFactsInput {
  revisions?: Array<DraftRevisionInput | null | undefined>;
  name?: string;
  contract?: Array<DraftContractDate | null | undefined>;
  weeks?: number;
  recentDays?: number;
  withEvm?: boolean;
  withHealth?: boolean;
}

export interface DraftActivityRow {
  id: string;
  name: string;
  start: string | null;
  finish: string | null;
  tf: number | null;
  wbs: string;
}

export interface DraftLateStartRow extends DraftActivityRow {
  blStart: string;
  lateCd: number | null;
}

export interface DraftMilestoneRow {
  id: string;
  name: string;
  done: boolean;
  forecast: string | null;
  baseline: string | null;
  varBlCd: number | null;
  previous: string | null;
  movePrevCd: number | null;
  contract: string | null;
  varConCd: number | null;
}

export interface DraftRecentEvent {
  id: string;
  name: string;
  date: string | null;
}

export interface DraftRecent {
  days: number;
  since: string | null;
  finished: DraftRecentEvent[];
  started: DraftRecentEvent[];
}

export interface DraftChanges {
  added: Array<{ id: string; name: string }>;
  removed: Array<{ id: string; name: string }>;
  duration: Array<{ id: string; name: string; from: number; to: number }>;
  logic: Array<{ id: string; name: string }>;
}

export interface DraftEvmFacts {
  bac: number;
  bcws: number;
  bcwp: number;
  acwp: number;
  cpi: number;
  spi: number;
  eac: number;
  baseOwn: boolean;
}

export interface DraftHealthFacts {
  pass: number;
  warn: number;
  fail: number;
  na: number;
  info: number;
  score: number | null;
  fails: Array<{ title: string; n: number }>;
  [key: string]: unknown;
}

export interface DraftCalendarSummary {
  id: string;
  name: string;
  days: number;
  used: number;
}

export interface DraftFactsValue {
  name: string;
  version: string;
  prevLabel: string | null;
  baseLabel: string | null;
  startIso: string;
  dd: number;
  ddIso: string;
  counts: { total: number; complete: number; active: number; notStarted: number; milestones: number };
  finish: { iso: string | null; id: string; name: string };
  baseline: { iso: string | null; varCd: number | null } | null;
  critical: DraftActivityRow[];
  nearCritical: DraftActivityRow[];
  milestones: DraftMilestoneRow[];
  recent: DraftRecent;
  lateStarts: DraftLateStartRow[];
  lookahead: { weeks: number; fromIso: string; toIso: string; rows: Array<Record<string, unknown>> };
  period: Record<string, unknown> | null;
  changes: DraftChanges | null;
  evm: DraftEvmFacts | null;
  health: DraftHealthFacts | null;
  calendars: DraftCalendarSummary[];
  wbs: string[];
  resources: number;
  missing: string[];
  src: Record<string, string>;
}

export type DraftFactsResult =
  | { ok: true; value: DraftFactsValue }
  | { ok: false; code: 'no-schedule' | 'cpm'; error: string };

interface PreparedRev {
  label?: string;
  project: DraftProject;
  startDate: string;
  byId: Map<string, DraftActivity>;
  cpm: { S: Record<string, number>; F: Record<string, number> };
}

/** Source labels by key; {v} = open version, {p} = previous version, {b} = first (baseline) version, {w} = look-ahead weeks. */
export const SOURCES: Record<string, string> = {
  cpm: 'Engine CPM of {v} (analysis/forensics/rev.ts prep: engine solveCPM, retained logic)',
  dd: 'Data date of {v}',
  status: 'Activity status and actual dates of {v}',
  bl: 'Baseline dates stored on the activities of {v} (imported P6 target / project baseline)',
  period: 'Period comparison {p} to {v}, baseline {b} (agent/update/periodUpdate.js runUpdate)',
  prev: 'Engine CPM of the previous version {p}',
  changes: 'Activity and duration differences {p} to {v}',
  la: '{w}-week look-ahead from the data date of {v} (analysis/lookahead/lookahead.ts)',
  health: 'Schedule health, default metric set (agent/dcma.js runHealth)',
  evm: 'Earned value of {v} against {b} (workspace/logic/eva.js evaCompute, F46)',
  contract: 'Contract dates of the EoT register (analysis/forensics/eot.ts contractDates, F18)',
  cal: 'Calendars of {v}',
};
/** What a missing fact means for the reader, by key. */
export const MISSING: Record<string, string> = {
  prev: 'No earlier saved version of this project: save last period\'s schedule as a version (Projects) to compare periods.',
  bl: 'No baseline dates on the activities: import a P6 file with a baseline, or set one, to state variances against the baseline.',
  contract: 'No contract dates: enter the contract milestones in the EoT register (F18) to compare against the contract.',
  evm: 'No cost loaded on the activities: earned value (CPI, SPI, EAC) cannot be stated.',
  health: 'The schedule health check did not run on this version.',
};

const tfMap = (r: PreparedRev): Map<string, number> =>
  new Map(
    r.project.activities
      .filter(a => !isLOE(a) && !isDone(a))
      .map(a => [a.id, tfWd(r, a.id)] as const)
      .filter((x): x is readonly [string, number] => x[1] != null),
  );
const lastDayIso = (r: PreparedRev, a: DraftActivity): string | null =>
  a.blFinish == null ? null : r.startDate ? isoAddDays(r.startDate, a.dur > 0 && a.blFinish > (a.blStart ?? -1) ? a.blFinish - 1 : a.blFinish) : null;
const byStart = (r: PreparedRev) => (x: DraftActivity, y: DraftActivity): number => (r.cpm.S[x.id] ?? 0) - (r.cpm.S[y.id] ?? 0) || String(x.id).localeCompare(String(y.id));

export function draftFacts(input: DraftFactsInput = {}): DraftFactsResult {
  const revs = (input.revisions || []).filter((v): v is DraftRevisionInput => Boolean(v && v.project));
  const raw = revs[revs.length - 1];
  if (!raw || !(raw.project.activities || []).length) return { ok: false, code: 'no-schedule', error: 'Open a schedule first: there is no activity to write about.' };
  let C: PreparedRev, P: PreparedRev | null = null, B: PreparedRev | null = null;
  try { C = prep({ ...raw, startDate: raw.startDate || '2024-07-15' }) as PreparedRev; } catch (e) { return { ok: false, code: 'cpm', error: 'The schedule does not calculate: ' + (e instanceof Error ? e.message : String(e || '')) }; }
  const missing: string[] = [];
  // earlier versions: one that does not solve is left out and named, never a silent gap
  const earlier: PreparedRev[] = [];
  for (const v of revs.slice(0, -1)) { try { earlier.push(prep({ ...v, startDate: v.startDate || C.startDate }) as PreparedRev); } catch { missing.push('unsolved:' + (v.label || '?')); } }
  if (earlier.length) { P = earlier[earlier.length - 1]; B = earlier[0]; } else missing.push('prev');

  const acts = C.project.activities.filter(a => !isLOE(a)), byId = C.byId, tf = tfMap(C);
  const dd = (C.project.dataDate ?? 0) | 0, ddIso: string = dataDateIso(C), weeks = input.weeks || 3;
  // "lately" = since the previous version's data date when there is one (the reporting period), else the last 14 days
  const span: number = P ? daysBetweenIso(dataDateIso(P), ddIso) : 0, recentDays = input.recentDays || (span > 0 ? span : 14);
  // dates as every screen prints them (util/finishDay.js, UX-04): a finish is the last working day F-1; a milestone reads that day too
  const finOf = (r: PreparedRev, id: string): string | null => (r.cpm.F[id] == null ? null : isoAddDays(r.startDate, finishDayOf(r.cpm.F[id])));
  const staOf = (r: PreparedRev, a: DraftActivity): string | null => (a.dur === 0 ? finOf(r, a.id) : r.cpm.S[a.id] == null ? null : isoAddDays(r.startDate, r.cpm.S[a.id]));
  const row = (a: DraftActivity): DraftActivityRow => ({ id: a.id, name: a.name || a.id, start: staOf(C, a), finish: finOf(C, a.id), tf: tf.has(a.id) ? tf.get(a.id) ?? null : null, wbs: a.wbs || '' });
  const counts = { total: acts.length, complete: acts.filter(isDone).length, active: acts.filter(a => a.status === 'Active').length,
    notStarted: acts.filter(a => !isDone(a) && a.status !== 'Active').length, milestones: acts.filter(a => a.dur === 0).length };
  const fa = byId.get(finishActivity(C))!;
  const finish = { iso: finOf(C, fa.id), id: fa.id, name: fa.name || fa.id };

  // baseline dates stored on the activities (P6 target dates); variance of the latest baseline finish against the forecast, calendar days
  const withBl = acts.filter(a => a.blFinish != null);
  let baseline: { iso: string | null; varCd: number | null } | null = null;
  if (withBl.length) {
    const iso = withBl.map(a => lastDayIso(C, a)).filter((x): x is string => x != null).sort().pop() ?? null;
    baseline = { iso, varCd: daysBetweenIso(iso, finish.iso) };
  } else missing.push('bl');

  const open = acts.filter(a => !isDone(a)).sort(byStart(C));
  const critical = open.filter(a => tf.has(a.id) && Math.round(tf.get(a.id)!) <= 0).map(row);
  const nearCritical = open.filter(a => tf.has(a.id) && tf.get(a.id)! > 0 && tf.get(a.id)! <= NEAR_WD).map(row);

  // milestones: forecast, baseline, previous version, contract
  const contract = new Map((input.contract || []).filter((c): c is DraftContractDate => Boolean(c && c.act && c.contract)).map(c => [c.act, c.contract]));
  if (!contract.size) missing.push('contract');
  const prevIso = (id: string): string | null => (P && P.byId.has(id) ? finOf(P, id) : null);
  const milestones: DraftMilestoneRow[] = acts.filter(a => a.dur === 0 || contract.has(a.id)).sort(byStart(C)).map(a => {
    const forecast = finOf(C, a.id); // a done milestone sits on its actual date in the CPM
    const bl = lastDayIso(C, a), prev = prevIso(a.id), con = contract.get(a.id) || null;
    return { id: a.id, name: a.name || a.id, done: isDone(a), forecast, baseline: bl, varBlCd: bl ? daysBetweenIso(bl, forecast) : null,
      previous: prev, movePrevCd: prev ? daysBetweenIso(prev, forecast) : null, contract: con, varConCd: con ? daysBetweenIso(con, forecast) : null };
  });

  // finished / started in the reporting period: against the previous version (status there differs), else the last recentDays calendar days
  const from = dd - recentDays, pa = (id: string): DraftActivity | undefined => (P ? P.byId.get(id) : undefined);
  const finishedNow = (a: DraftActivity): boolean => isDone(a) && (P ? !(pa(a.id) && isDone(pa(a.id))) : a.actFinish != null && a.actFinish > from && a.actFinish <= dd + 1);
  const startedNow = (a: DraftActivity): boolean => a.actStart != null && (P ? !(pa(a.id) && pa(a.id)!.actStart != null) : a.actStart > from && a.actStart <= dd);
  const at = (t: number | null | undefined): string | null => (t == null ? null : isoAddDays(C.startDate, t));
  const recent: DraftRecent = {
    days: recentDays, since: P ? P.label || null : null,
    finished: acts.filter(finishedNow).sort((x, y) => (x.actFinish ?? 0) - (y.actFinish ?? 0) || String(x.id).localeCompare(String(y.id)))
      .map(a => ({ id: a.id, name: a.name || a.id, date: at(a.actFinish == null ? null : actFinishDay(a, a.actFinish)) })),
    started: acts.filter(startedNow).sort((x, y) => (x.actStart ?? 0) - (y.actStart ?? 0) || String(x.id).localeCompare(String(y.id)))
      .map(a => ({ id: a.id, name: a.name || a.id, date: at(a.actStart) })),
  };
  // not started although the baseline start is before the data date
  const lateStarts: DraftLateStartRow[] = withBl.length ? open.filter(a => a.status !== 'Active' && a.actStart == null && a.blStart != null && a.blStart < dd)
    .map(a => ({ ...row(a), blStart: isoAddDays(C.startDate, a.blStart!), lateCd: daysBetweenIso(isoAddDays(C.startDate, a.blStart!), staOf(C, a)) })) : [];

  const crit = new Set(critical.map(x => x.id));
  const la = lookahead(C.project, { S: C.cpm.S, F: C.cpm.F, critical: crit, TF: Object.fromEntries(tf) }, { weeks, startISO: C.startDate }) as { fromIso: string; toIso: string; rows: Array<{ id: string; dur?: number; [key: string]: unknown }> };
  const near = new Set(nearCritical.map(x => x.id));
  const lookaheadF = { weeks, fromIso: la.fromIso, toIso: la.toIso, rows: la.rows.map(r => ({ ...r, ...(r.dur === 0 ? { start: finOf(C, r.id), finish: finOf(C, r.id) } : {}), near: near.has(r.id) })) };

  let period: Record<string, unknown> | null = null, changes: DraftChanges | null = null;
  if (P) {
    period = runUpdate({ baseline: B, previous: P, current: C }) as Record<string, unknown>;
    const paMap = new Map(P.project.activities.map(a => [a.id, a]));
    changes = { added: acts.filter(a => !paMap.has(a.id)).map(a => ({ id: a.id, name: a.name || a.id })),
      removed: P.project.activities.filter(a => !isLOE(a) && !byId.has(a.id)).map(a => ({ id: a.id, name: a.name || a.id })),
      duration: acts.filter(a => paMap.has(a.id) && paMap.get(a.id)!.dur !== a.dur && !isDone(a)).map(a => ({ id: a.id, name: a.name || a.id, from: paMap.get(a.id)!.dur, to: a.dur })),
      logic: acts.filter(a => paMap.has(a.id) && linkKey(paMap.get(a.id)!) !== linkKey(a)).map(a => ({ id: a.id, name: a.name || a.id })) };
  }

  let evm: DraftEvmFacts | null = null;
  if (input.withEvm !== false) {
    const e = safeRun(() => evaCompute({ project: C.project, baseline: B ? B.project : C.project, startDate: C.startDate })) as { ok?: boolean; project?: { bac: number; bcws: number; bcwp: number; acwp: number; cpi: number; spi: number; eac: number } };
    if (e && e.ok && e.project) { const x = e.project; evm = { bac: x.bac, bcws: x.bcws, bcwp: x.bcwp, acwp: x.acwp, cpi: x.cpi, spi: x.spi, eac: x.eac, baseOwn: !B }; }
    else missing.push('evm');
  }
  let health: DraftHealthFacts | null = null;
  if (input.withHealth !== false) {
    const f = safeRun(() => runHealth(C.project, C.cpm, null));
    if (Array.isArray(f) && f.length) {
      const items = f as Array<{ status: string; title: string; ids?: string[] }>;
      // UX-003 tally family: the facts carry every bucket in full (pass, warn, fail, N/A, informational), so each wording
      // surface quotes the one canonical clause whose buckets always sum to the stated total - no denominator hides a bucket.
      health = { ...dcmaCounts(items), score: dcmaHealthScore(items), fails: items.filter(x => x.status === 'fail').map(x => ({ title: x.title, n: (x.ids || []).length })) };
    }
    else missing.push('health');
  }

  const cals = C.project.calendars || {};
  const calendars: DraftCalendarSummary[] = [...new Set(acts.map(a => a.cal || C.project.defaultCal))].filter((id): id is string => Boolean(id && cals[id])).sort()
    .map(id => ({ id, name: cals[id].name || id, days: (cals[id].week || []).filter(Boolean).length, used: acts.filter(a => (a.cal || C.project.defaultCal) === id).length }));
  const wbs = [...new Set(acts.map(a => String(a.wbs || '').split(' / ')[0]).filter(Boolean))];

  const version = C.label || 'the open version', prevLabel = P ? P.label || null : null, baseLabel = B ? B.label || null : null;
  const fill = (s: string): string => s.replace('{v}', version).replace('{p}', prevLabel || 'none').replace('{b}', baseLabel || version).replace('{w}', String(weeks));
  const src = Object.fromEntries(Object.entries(SOURCES).map(([k, s]) => [k, fill(s)]));
  return { ok: true, value: { name: input.name || C.project.name || 'the project', version, prevLabel, baseLabel, startIso: C.startDate, dd, ddIso, counts, finish, baseline,
    critical, nearCritical, milestones, recent, lateStarts, lookahead: lookaheadF, period, changes, evm, health, calendars, wbs, resources: (C.project.resources || []).length,
    missing, src } };
}

const linkKey = (a: DraftActivity): string => (a.preds || []).map(p => p.id + ':' + (p.type || 'FS') + ':' + (p.lag || 0)).sort().join(',');
// a secondary calculation that does not run on this file (no cost, an unusual project shape) leaves its fact null and named in `missing`
function safeRun<T>(fn: () => T): T | { ok: false; error: string } { try { return fn(); } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e || '') }; } }
