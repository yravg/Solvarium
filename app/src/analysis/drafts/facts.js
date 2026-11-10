// WF-T06 hand-in drafts: the facts every draft is written from, each with the calculation it came from. Pure (no DOM, no clock, no storage).
//
// Contract: draftFacts(input) -> { ok: true, value: Facts } | { ok: false, code, error }
//   input = { revisions: [{ label, project, startDate }] oldest first, the LAST one is the open version (the one the draft is about),
//             name?, contract?: [{ act, name, contract: 'YYYY-MM-DD' }] (analysis/forensics/eot.js contractDates), weeks? = 3 (look-ahead),
//             recentDays? = 14 (finished / started lately), withEvm? = true, withHealth? = true }
//   Facts = { name, version, prevLabel, baseLabel, startIso, dd, ddIso, counts, finish, baseline, critical, nearCritical, milestones, recent,
//             lateStarts, lookahead, period, changes, evm, health, calendars, wbs, resources, missing: [key], src: { key: label } }
// Units: dates 'YYYY-MM-DD'; float in working days of the activity's own calendar (rev.js tfWd); a variance between two dates in calendar days
//   (cd); a finish move between versions in working days (periodUpdate.js runUpdate); money as the project's own numbers, unrounded here.
// Refuses: { ok: false, code: 'no-schedule' } without an open version or activities; { code: 'cpm' } when the engine CPM does not solve.
// Source of rule: every number is read from a calculation the app already runs (src keys below); nothing is estimated here. A fact the
//   schedule does not hold is null and its key is in `missing`, so the draft says it plainly instead of guessing.
import { prep, finishActivity, tfWd, dataDateIso, daysBetweenIso, isDone, isLOE } from '../forensics/rev.js';
import { finishDayOf, actFinishDay } from '../../util/finishDay.js';
import { runUpdate, NEAR_WD } from '../../agent/update/periodUpdate.js';
import { lookahead } from '../lookahead/lookahead.js';
import { evaCompute } from '../../workspace/logic/eva.js';
import { runHealth, dcmaSummary, dcmaHealthScore } from '../../agent/dcma.js';
import { isoAddDays } from '../../util/dates.js';

/** Source labels by key; {v} = open version, {p} = previous version, {b} = first (baseline) version, {w} = look-ahead weeks. */
export const SOURCES = {
  cpm: 'Engine CPM of {v} (analysis/forensics/rev.js prep: engine solveCPM, retained logic)',
  dd: 'Data date of {v}',
  status: 'Activity status and actual dates of {v}',
  bl: 'Baseline dates stored on the activities of {v} (imported P6 target / project baseline)',
  period: 'Period comparison {p} to {v}, baseline {b} (agent/update/periodUpdate.js runUpdate)',
  prev: 'Engine CPM of the previous version {p}',
  changes: 'Activity and duration differences {p} to {v}',
  la: '{w}-week look-ahead from the data date of {v} (analysis/lookahead/lookahead.js)',
  health: 'Schedule health, default metric set (agent/dcma.js runHealth)',
  evm: 'Earned value of {v} against {b} (workspace/logic/eva.js evaCompute, F46)',
  contract: 'Contract dates of the EoT register (analysis/forensics/eot.js contractDates, F18)',
  cal: 'Calendars of {v}',
};
/** What a missing fact means for the reader, by key. */
export const MISSING = {
  prev: 'No earlier saved version of this project: save last period\'s schedule as a version (Projects) to compare periods.',
  bl: 'No baseline dates on the activities: import a P6 file with a baseline, or set one, to state variances against the baseline.',
  contract: 'No contract dates: enter the contract milestones in the EoT register (F18) to compare against the contract.',
  evm: 'No cost loaded on the activities: earned value (CPI, SPI, EAC) cannot be stated.',
  health: 'The schedule health check did not run on this version.',
};

const tfMap = (r) => new Map(r.project.activities.filter(a => !isLOE(a) && !isDone(a)).map(a => [a.id, tfWd(r, a.id)]).filter(x => x[1] != null));
const lastDayIso = (r, a) => (a.blFinish == null ? null : r.startDate && isoAddDays(r.startDate, a.dur > 0 && a.blFinish > (a.blStart ?? -1) ? a.blFinish - 1 : a.blFinish));
const byStart = (r) => (x, y) => (r.cpm.S[x.id] ?? 0) - (r.cpm.S[y.id] ?? 0) || String(x.id).localeCompare(String(y.id));

export function draftFacts(input = {}) {
  const revs = (input.revisions || []).filter(v => v && v.project);
  const raw = revs[revs.length - 1];
  if (!raw || !(raw.project.activities || []).length) return { ok: false, code: 'no-schedule', error: 'Open a schedule first: there is no activity to write about.' };
  let C, P = null, B = null;
  try { C = prep({ ...raw, startDate: raw.startDate || '2024-07-15' }); } catch (e) { return { ok: false, code: 'cpm', error: 'The schedule does not calculate: ' + (e && e.message) }; }
  const missing = [];
  // earlier versions: one that does not solve is left out and named, never a silent gap
  const earlier = [];
  for (const v of revs.slice(0, -1)) { try { earlier.push(prep({ ...v, startDate: v.startDate || C.startDate })); } catch (e) { missing.push('unsolved:' + (v.label || '?')); } }
  if (earlier.length) { P = earlier[earlier.length - 1]; B = earlier[0]; } else missing.push('prev');

  const acts = C.project.activities.filter(a => !isLOE(a)), byId = C.byId, tf = tfMap(C);
  const dd = C.project.dataDate | 0, ddIso = dataDateIso(C), weeks = input.weeks || 3;
  // "lately" = since the previous version's data date when there is one (the reporting period), else the last 14 days
  const span = P ? daysBetweenIso(dataDateIso(P), ddIso) : 0, recentDays = input.recentDays || (span > 0 ? span : 14);
  // dates as every screen prints them (util/finishDay.js, UX-04): a finish is the last working day F-1; a milestone reads that day too
  const finOf = (r, id) => (r.cpm.F[id] == null ? null : isoAddDays(r.startDate, finishDayOf(r.cpm.F[id])));
  const staOf = (r, a) => (a.dur === 0 ? finOf(r, a.id) : r.cpm.S[a.id] == null ? null : isoAddDays(r.startDate, r.cpm.S[a.id]));
  const row = (a) => ({ id: a.id, name: a.name || a.id, start: staOf(C, a), finish: finOf(C, a.id), tf: tf.has(a.id) ? tf.get(a.id) : null, wbs: a.wbs || '' });
  const counts = { total: acts.length, complete: acts.filter(isDone).length, active: acts.filter(a => a.status === 'Active').length,
    notStarted: acts.filter(a => !isDone(a) && a.status !== 'Active').length, milestones: acts.filter(a => a.dur === 0).length };
  const fa = byId.get(finishActivity(C));
  const finish = { iso: finOf(C, fa.id), id: fa.id, name: fa.name || fa.id };

  // baseline dates stored on the activities (P6 target dates); variance of the latest baseline finish against the forecast, calendar days
  const withBl = acts.filter(a => a.blFinish != null);
  let baseline = null;
  if (withBl.length) {
    const iso = withBl.map(a => lastDayIso(C, a)).sort().pop();
    baseline = { iso, varCd: daysBetweenIso(iso, finish.iso) };
  } else missing.push('bl');

  const open = acts.filter(a => !isDone(a)).sort(byStart(C));
  const critical = open.filter(a => tf.has(a.id) && Math.round(tf.get(a.id)) <= 0).map(row);
  const nearCritical = open.filter(a => tf.has(a.id) && tf.get(a.id) > 0 && tf.get(a.id) <= NEAR_WD).map(row);

  // milestones: forecast, baseline, previous version, contract
  const contract = new Map((input.contract || []).filter(c => c && c.act && c.contract).map(c => [c.act, c.contract]));
  if (!contract.size) missing.push('contract');
  const prevIso = (id) => (P && P.byId.has(id) ? finOf(P, id) : null);
  const milestones = acts.filter(a => a.dur === 0 || contract.has(a.id)).sort(byStart(C)).map(a => {
    const forecast = finOf(C, a.id); // a done milestone sits on its actual date in the CPM
    const bl = lastDayIso(C, a), prev = prevIso(a.id), con = contract.get(a.id) || null;
    return { id: a.id, name: a.name || a.id, done: isDone(a), forecast, baseline: bl, varBlCd: bl ? daysBetweenIso(bl, forecast) : null,
      previous: prev, movePrevCd: prev ? daysBetweenIso(prev, forecast) : null, contract: con, varConCd: con ? daysBetweenIso(con, forecast) : null };
  });

  // finished / started in the reporting period: against the previous version (status there differs), else the last recentDays calendar days
  const from = dd - recentDays, pa = (id) => (P ? P.byId.get(id) : null);
  const finishedNow = (a) => isDone(a) && (P ? !(pa(a.id) && isDone(pa(a.id))) : a.actFinish != null && a.actFinish > from && a.actFinish <= dd + 1);
  const startedNow = (a) => a.actStart != null && (P ? !(pa(a.id) && pa(a.id).actStart != null) : a.actStart > from && a.actStart <= dd);
  const at = (t) => (t == null ? null : isoAddDays(C.startDate, t));
  const recent = {
    days: recentDays, since: P ? P.label : null,
    finished: acts.filter(finishedNow).sort((x, y) => (x.actFinish ?? 0) - (y.actFinish ?? 0) || String(x.id).localeCompare(String(y.id)))
      .map(a => ({ id: a.id, name: a.name || a.id, date: at(a.actFinish == null ? null : actFinishDay(a, a.actFinish)) })),
    started: acts.filter(startedNow).sort((x, y) => x.actStart - y.actStart || String(x.id).localeCompare(String(y.id)))
      .map(a => ({ id: a.id, name: a.name || a.id, date: at(a.actStart) })),
  };
  // not started although the baseline start is before the data date
  const lateStarts = withBl.length ? open.filter(a => a.status !== 'Active' && a.actStart == null && a.blStart != null && a.blStart < dd)
    .map(a => ({ ...row(a), blStart: isoAddDays(C.startDate, a.blStart), lateCd: daysBetweenIso(isoAddDays(C.startDate, a.blStart), staOf(C, a)) })) : [];

  const crit = new Set(critical.map(x => x.id));
  const la = lookahead(C.project, { S: C.cpm.S, F: C.cpm.F, critical: crit, TF: Object.fromEntries(tf) }, { weeks, startISO: C.startDate });
  const near = new Set(nearCritical.map(x => x.id));
  const lookaheadF = { weeks, fromIso: la.fromIso, toIso: la.toIso, rows: la.rows.map(r => ({ ...r, ...(r.dur === 0 ? { start: finOf(C, r.id), finish: finOf(C, r.id) } : {}), near: near.has(r.id) })) };

  let period = null, changes = null;
  if (P) {
    period = runUpdate({ baseline: B, previous: P, current: C });
    const pa = new Map(P.project.activities.map(a => [a.id, a]));
    changes = { added: acts.filter(a => !pa.has(a.id)).map(a => ({ id: a.id, name: a.name || a.id })),
      removed: P.project.activities.filter(a => !isLOE(a) && !byId.has(a.id)).map(a => ({ id: a.id, name: a.name || a.id })),
      duration: acts.filter(a => pa.has(a.id) && pa.get(a.id).dur !== a.dur && !isDone(a)).map(a => ({ id: a.id, name: a.name || a.id, from: pa.get(a.id).dur, to: a.dur })),
      logic: acts.filter(a => pa.has(a.id) && linkKey(pa.get(a.id)) !== linkKey(a)).map(a => ({ id: a.id, name: a.name || a.id })) };
  }

  let evm = null;
  if (input.withEvm !== false) {
    const e = safeRun(() => evaCompute({ project: C.project, baseline: B ? B.project : C.project, startDate: C.startDate }));
    if (e && e.ok && e.project) { const x = e.project; evm = { bac: x.bac, bcws: x.bcws, bcwp: x.bcwp, acwp: x.acwp, cpi: x.cpi, spi: x.spi, eac: x.eac, baseOwn: !B }; }
    else missing.push('evm');
  }
  let health = null;
  if (input.withHealth !== false) {
    const f = safeRun(() => runHealth(C.project, C.cpm, null));
    if (Array.isArray(f) && f.length) { const s = dcmaSummary(f); health = { ...s, score: dcmaHealthScore(f), checks: f.filter(x => ['pass', 'warn', 'fail'].includes(x.status)).length, fails: f.filter(x => x.status === 'fail').map(x => ({ title: x.title, n: (x.ids || []).length })) }; }
    else missing.push('health');
  }

  const cals = C.project.calendars || {};
  const calendars = [...new Set(acts.map(a => a.cal || C.project.defaultCal))].filter(id => cals[id]).sort()
    .map(id => ({ id, name: cals[id].name || id, days: (cals[id].week || []).filter(Boolean).length, used: acts.filter(a => (a.cal || C.project.defaultCal) === id).length }));
  const wbs = [...new Set(acts.map(a => String(a.wbs || '').split(' / ')[0]).filter(Boolean))];

  const version = C.label || 'the open version', prevLabel = P ? P.label : null, baseLabel = B ? B.label : null;
  const fill = (s) => s.replace('{v}', version).replace('{p}', prevLabel || 'none').replace('{b}', baseLabel || version).replace('{w}', String(weeks));
  const src = Object.fromEntries(Object.entries(SOURCES).map(([k, s]) => [k, fill(s)]));
  return { ok: true, value: { name: input.name || C.project.name || 'the project', version, prevLabel, baseLabel, startIso: C.startDate, dd, ddIso, counts, finish, baseline,
    critical, nearCritical, milestones, recent, lateStarts, lookahead: lookaheadF, period, changes, evm, health, calendars, wbs, resources: (C.project.resources || []).length,
    missing, src } };
}

const linkKey = (a) => (a.preds || []).map(p => p.id + ':' + (p.type || 'FS') + ':' + (p.lag || 0)).sort().join(',');
// a secondary calculation that does not run on this file (no cost, an unusual project shape) leaves its fact null and named in `missing`
function safeRun(fn) { try { return fn(); } catch (e) { return { ok: false, error: e && e.message }; } }
