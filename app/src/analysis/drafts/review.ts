// WF-T12 owner's-rep review of a contractor's update (CONTROL-19, UPDATE-10): the review comments register of the new update against the
// accepted previous one. Each row names the activity, what the reviewer finds and the evidence (previous value -> new value), read from the
// app's own calculations: the forensic compare (analysis/forensics/diff.js diffRevisions, AACE MIP 3.3), the engine CPM of both versions
// (rev.js prep, tfWd), the period update (agent/update/periodUpdate.js runUpdate) and the health checks (agent/dcma.js runHealth, the default
// metric set). Pure, deterministic, read-only: nothing here changes either schedule.
//
// Contract: reviewRegister({ previous, current }) -> { ok: true, value: Review } | { ok: false, code, error }
//   previous / current = { label, project, startDate }  (the accepted update and the contractor's new one; older -> newer)
//   Review = { prev, cur, prevDd, curDd, rows: [Row], counts: { high, medium, low }, byCat: [[cat, n]], status: { code, label, rule }, finish }
//   Row = { no, cat, id, name, finding, evidence, severity: 'high' | 'medium' | 'low' }   rows in CATS order, then by activity id
// Rules (each row says which): an actual date after the data date (the DCMA check 9 rule: actual start > data date, actual finish (exclusive
//   day) > data date); an actual date changed since the accepted update; an activity deleted or added; a link added, deleted or retyped, a lag
//   changed; an original duration changed on open work; remaining duration grown on work in progress; a constraint or calendar changed; a
//   scheduling option changed; work started while an FS predecessor is not finished (retained logic); total float down by FLOAT_WD working
//   days or more, or work that became critical; a health check that flags more activities than before; the forecast finish moved.
// Suggested status (a suggestion for the reviewer, never a decision): any high row -> 'Revise and resubmit'; any other row -> 'Accepted with
//   comments'; none -> 'Accepted'.
// Refuses: { code: 'two-versions' } without both versions; { code: 'cpm', error } when a version does not calculate.
import { prep, tfWd, dataDateIso, dayIso, dmy, isDone, isLOE, finishActivity } from '../forensics/rev.js';
import { diffRevisions } from '../forensics/diff.js';
import { runUpdate, outOfSeq } from '../../agent/update/periodUpdate.ts';
import { runHealth } from '../../agent/dcma.js';
import { bestEffort } from '../../util/safe.js';
import { finishDayOf } from '../../util/finishDay.js';
import { isoAddDays } from '../../util/dates.js';

export type ReviewSeverity = 'high' | 'medium' | 'low';

export interface ReviewRevisionInput {
  label?: string;
  project: {
    dataDate?: number;
    activities: Array<{
      id: string;
      name?: string;
      actStart?: number | null;
      actFinish?: number | null;
      preds?: Array<{ id: string; type?: string }>;
      [key: string]: unknown;
    }>;
    [key: string]: unknown;
  };
  startDate?: string;
}

export interface ReviewRegisterInput {
  previous?: ReviewRevisionInput | null;
  current?: ReviewRevisionInput | null;
}

export interface ReviewRow {
  no?: number;
  cat: string;
  id: string;
  name: string;
  finding: string;
  evidence: string;
  severity: ReviewSeverity;
}

export interface ReviewStatus {
  code: 'A' | 'B' | 'C';
  label: string;
  rule: string;
}

export interface ReviewRegisterValue {
  prev: string;
  cur: string;
  prevDd: string;
  curDd: string;
  rows: ReviewRow[];
  counts: { high: number; medium: number; low: number };
  byCat: Array<[string, number]>;
  status: ReviewStatus;
  finish: Record<string, unknown> | null;
  compareTotal: number;
}

export type ReviewRegisterResult =
  | { ok: true; value: ReviewRegisterValue }
  | { ok: false; code: 'two-versions' | 'cpm'; error: string };

interface PreparedReviewRev {
  label?: string;
  startDate: string;
  project: ReviewRevisionInput['project'];
  byId: Map<string, ReviewRevisionInput['project']['activities'][number]>;
  cpm: { F: Record<string, number> };
}

interface DiffChangeRow {
  cat: string;
  flag?: string;
  id: string;
  item: string;
  field: string;
  fkey?: string;
  a: string;
  b: string;
  note?: string;
  acts?: string[];
}

interface HealthItem {
  key: string;
  title: string;
  status: string;
  ids: string[];
}

export const FLOAT_WD = 5;
export const CATS: readonly string[] = ['Actual after the data date', 'Actual date changed', 'Scheduling option', 'Finish moved', 'Activity deleted', 'Activity added', 'Logic change',
  'Duration change', 'Constraint change', 'Calendar change', 'Out of sequence (retained logic)', 'Float change', 'Health check'];
const SEV: Record<string, ReviewSeverity> = { 'Actual after the data date': 'high', 'Actual date changed': 'high', 'Scheduling option': 'high', 'Activity deleted': 'high', 'Finish moved': 'medium',
  'Activity added': 'low', 'Logic change': 'medium', 'Duration change': 'medium', 'Constraint change': 'medium', 'Calendar change': 'medium',
  'Out of sequence (retained logic)': 'medium', 'Float change': 'medium', 'Health check': 'medium' };
const wdTxt = (n: number): string => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n) + ' wd';

export function reviewRegister({ previous, current }: ReviewRegisterInput = {}): ReviewRegisterResult {
  if (!previous || !current || !previous.project || !current.project) return { ok: false, code: 'two-versions', error: 'A review needs the accepted previous update and the new one.' };
  let P: PreparedReviewRev, C: PreparedReviewRev;
  try { P = prep(previous) as PreparedReviewRev; C = prep(current) as PreparedReviewRev; } catch (e) { return { ok: false, code: 'cpm', error: 'A version does not calculate: ' + (e instanceof Error ? e.message : String(e)) }; }
  const rows: ReviewRow[] = [];
  const add = (cat: string, id: string, name: string | undefined, finding: string, evidence: string, severity: ReviewSeverity = SEV[cat]): void => {
    rows.push({ cat, id: String(id), name: name || '', finding, evidence, severity });
  };
  const dd = (C.project.dataDate ?? 0) | 0, ddIso: string = dataDateIso(C), prevDd: string = dataDateIso(P);
  const at = (t: number | null | undefined, finish?: boolean): string => (t == null ? '—' : dmy(dayIso(C, finish ? t - 1 : t)));

  if (ddIso <= prevDd) add('Scheduling option', '—', 'Project', 'The data date did not move forward since the accepted update.', 'data date ' + dmy(prevDd) + ' → ' + dmy(ddIso));
  for (const a of C.project.activities) {
    if (isLOE(a)) continue;
    if (a.actStart != null && a.actStart > dd) add('Actual after the data date', a.id, a.name, 'Actual start after the data date (DCMA check 9 rule).', 'actual start ' + at(a.actStart) + ', data date ' + dmy(ddIso));
    if (a.actFinish != null && a.actFinish > dd) add('Actual after the data date', a.id, a.name, 'Actual finish after the data date (DCMA check 9 rule).', 'actual finish ' + at(a.actFinish, true) + ', data date ' + dmy(ddIso));
  }

  const d = diffRevisions(P, C) as { changes: DiffChangeRow[]; total: number };
  for (const r of d.changes) {
    const id = r.acts && r.acts.length ? r.acts[r.acts.length - 1] : r.id, ev = r.field + ': ' + r.a + ' → ' + r.b + (r.note ? ' (' + r.note + ')' : '');
    if (r.cat === 'general' && r.flag === 'red') add('Scheduling option', '—', r.item, 'A scheduling option changed between updates: dates are not comparable until it is explained.', ev);
    else if (r.cat === 'activities' && r.field === 'Deleted') add('Activity deleted', r.id, r.item, 'Activity removed since the accepted update: state why (scope change, merged, duplicate).', ev);
    else if (r.cat === 'activities' && r.field === 'Added') add('Activity added', r.id, r.item, 'New activity: state the scope or instruction it comes from.', ev);
    else if (r.cat === 'relationships' || r.cat === 'lags') add('Logic change', (r.acts && r.acts.length ? r.acts[1] || r.acts[0] : r.id.split(' → ').pop()) || r.id, r.item, 'Link ' + (r.field === 'Added' ? 'added' : r.field === 'Deleted' ? 'deleted' : r.field.toLowerCase() + ' changed') + ' (' + r.id + '): explain the logic change.', ev);
    else if (r.fkey === 'dur' && !isDone(C.byId.get(id) || {})) add('Duration change', id, r.item, 'Original duration changed on open work: give the basis.', ev);
    else if (r.fkey === 'remain' && parseFloat(r.b) > parseFloat(r.a)) add('Duration change', id, r.item, 'Remaining duration grew on work in progress: state the cause.', ev, 'low');
    else if (r.fkey === 'cstr' || r.fkey === 'cstr2') add('Constraint change', id, r.item, 'Constraint changed' + (/hard/.test(r.note || '') ? ' to a hard constraint, which can suppress float' : '') + ': justify it.', ev, /hard/.test(r.note || '') ? 'high' : 'medium');
    else if (r.fkey === 'cal' || r.cat === 'calendars') add('Calendar change', r.cat === 'calendars' ? r.id : id, r.item, 'Calendar changed between updates: state why.', ev);
    else if ((r.fkey === 'actStart' || r.fkey === 'actFinish') && r.a !== '—') add('Actual date changed', id, r.item, 'An actual date of the accepted update was changed: actuals are history and should not move.', ev);
  }

  const oosP = outOfSeq(P) as Set<string>;
  for (const id of outOfSeq(C) as Set<string>) {
    const a = C.byId.get(id)!;
    const late = (a.preds || []).filter(p => p.type === 'FS' && C.byId.get(p.id)).map(p => C.byId.get(p.id)!).filter(q => !isDone(q) || (q.actFinish != null && a.actStart != null && q.actFinish > a.actStart));
    const why = late.map(q => q.id + (isDone(q) ? ' finished ' + at(q.actFinish, true) : ' not finished')).join('; ');
    add('Out of sequence (retained logic)', id, a.name, 'Started before its FS predecessor finished' + (oosP.has(id) ? ' (already in the accepted update)' : '') + ': confirm the progress or fix the logic; retained logic holds the remaining work behind the predecessor.',
      'actual start ' + at(a.actStart) + '; predecessor ' + why, oosP.has(id) ? 'low' : 'medium');
  }

  for (const a of C.project.activities) {
    if (isLOE(a) || isDone(a) || !P.byId.has(a.id)) continue;
    const t0: number | null = tfWd(P, a.id), t1: number | null = tfWd(C, a.id);
    if (t0 == null || t1 == null) continue;
    if (t0 > 0 && t1 <= 0) add('Float change', a.id, a.name, 'Became critical since the accepted update.', 'total float ' + t0 + ' → ' + t1 + ' wd');
    else if (t0 - t1 >= FLOAT_WD) add('Float change', a.id, a.name, 'Total float dropped by ' + (t0 - t1) + ' working days.', 'total float ' + t0 + ' → ' + t1 + ' wd', 'low');
  }

  const hp = health(P), hc = health(C);
  for (const f of hc) {
    const o = hp.find(x => x.key === f.key), before = o ? o.ids.length : 0, newIds = f.ids.filter(id => !(o && o.ids.includes(id)));
    if (f.ids.length > before && newIds.length) add('Health check', newIds.slice(0, 5).join(', ') + (newIds.length > 5 ? ' +' + (newIds.length - 5) : ''), f.title,
      'Health check flags more activities than in the accepted update.', f.title + ': ' + before + ' (' + (o ? o.status : 'n/a') + ') → ' + f.ids.length + ' (' + f.status + ')');
  }

  let u: { finish: { movePrev: number; [key: string]: unknown }; critical: { added: string[] } } | null = null;
  try { u = runUpdate({ baseline: P, previous: P, current: C }) as unknown as { finish: { movePrev: number; [key: string]: unknown }; critical: { added: string[] } }; } catch (e) { bestEffort('review: the period update did not run, no finish-move row')(e); }
  if (u && u.finish.movePrev) { // the finish as every screen prints it (util/finishDay.js: a closing milestone reads its predecessor's day)
    const fid = C.byId.get(finishActivity(C)) || { id: undefined, name: undefined };
    const shown = (r: PreparedReviewRev): string => isoAddDays(r.startDate, finishDayOf(r.cpm.F[finishActivity(r)]));
    add('Finish moved', fid.id || '—', fid.name || 'Project finish', 'Forecast finish moved ' + (u.finish.movePrev > 0 ? 'later' : 'earlier') + ': the narrative must name the cause' + (u.critical.added.length ? ' (newly critical: ' + u.critical.added.slice(0, 4).join(', ') + ')' : '') + '.',
      'forecast finish ' + dmy(shown(P)) + ' → ' + dmy(shown(C)) + ' (' + wdTxt(u.finish.movePrev) + ')', u.finish.movePrev > 0 ? 'high' : 'medium');
  }

  const order = (r: ReviewRow): number => CATS.indexOf(r.cat);
  rows.sort((x, y) => order(x) - order(y) || x.id.localeCompare(y.id, 'en', { numeric: true }) || x.evidence.localeCompare(y.evidence));
  rows.forEach((r, i) => { r.no = i + 1; });
  const counts = { high: rows.filter(r => r.severity === 'high').length, medium: rows.filter(r => r.severity === 'medium').length, low: rows.filter(r => r.severity === 'low').length };
  const byCat: Array<[string, number]> = CATS.map(c => [c, rows.filter(r => r.cat === c).length] as [string, number]).filter(x => x[1]);
  const status: ReviewStatus = counts.high ? { code: 'C', label: 'Revise and resubmit', rule: counts.high + ' high finding' + (counts.high === 1 ? '' : 's') }
    : rows.length ? { code: 'B', label: 'Accepted with comments', rule: 'no high finding, ' + rows.length + ' other' } : { code: 'A', label: 'Accepted', rule: 'no finding' };
  return { ok: true, value: { prev: P.label || 'previous', cur: C.label || 'current', prevDd, curDd: ddIso, rows, counts, byCat, status, finish: u ? u.finish : null, compareTotal: d.total } };
}

// the health checks of one version: [{ key, title, status, ids }] (a version the checks cannot read gives none, so no delta is claimed)
function health(r: PreparedReviewRev): HealthItem[] {
  try {
    return ((runHealth(r.project, r.cpm, null) || []) as Array<{ id?: string; title: string; status: string; ids?: string[] }>)
      .filter(f => ['pass', 'warn', 'fail'].includes(f.status))
      .map(f => ({ key: f.id || f.title, title: f.title, status: f.status, ids: f.ids || [] }));
  } catch (e) { bestEffort('review: the health checks did not run on ' + (r.label || 'a version') + ', no check delta')(e); return []; }
}
