// F15 · Half-step (bifurcated) analysis, MIP 3.4.
// A* = update A plus only the actual progress reported in update B (status, actual start/finish,
// remaining duration, data date). No logic, duration, constraint or option revisions from B.
// A* is rescheduled with A's options; progress = A* − A, revision = B − A*, both in working days
// on B's calendar, so progress + revision = total to the day.
import { prep, cloneProject, daysBetweenIso, dataDateIso, finishIso, wdDiff, finishActivity, milestoneIds, optionsOf, progressMode } from './rev.js';
import { matchActivities, diffRevisions } from './diff.js';

export const MIP_HALFSTEP = 'MIP 3.4';
export const RESPONSIBILITY_NOTE = 'Responsibility not assigned — needs an event log';

export function buildAStar(A0, B0) {
  const A = prep(A0), B = prep(B0), m = matchActivities(A, B);
  const off = daysBetweenIso(A.startDate, B.startDate); // B day index + off = A day index
  const sh = (t) => (t == null ? t : t + off);
  const q = cloneProject(A.project), byId = new Map(q.activities.map(a => [a.id, a]));
  for (const [x, y] of m.pairs) {
    const a = byId.get(x), b = B.byId.get(y);
    a.status = b.status; a.actStart = sh(b.actStart); a.actFinish = sh(b.actFinish); a.remain = b.remain;
    if (a.status == null) delete a.status;
    for (const k of ['actStart', 'actFinish', 'remain']) if (a[k] == null) delete a[k];
  }
  q.dataDate = Math.max(0, (B.project.dataDate | 0) + off);
  return { label: A.label + ' · A*', project: q, startDate: A.startDate, options: optionsOf(A) };
}

// → { mip, A, S (A*), B, rows: [{ id, name, a, s, b, progress, revision, total, finish? }], finish, optionsChanged }
export function halfStep(A0, B0, ids) {
  const A = prep(A0), B = prep(B0), S = prep(buildAStar(A, B)), m = matchActivities(A, B);
  const ba = new Map(m.pairs.map(([x, y]) => [y, x]));
  const fin = finishActivity(B);
  const list = [...new Set([...(ids || milestoneIds(B)), fin])].filter(id => B.byId.has(id) && ba.has(id));
  const rows = list.map(y => {
    const x = ba.get(y), a = finishIso(A, x), s = finishIso(S, x), b = finishIso(B, y);
    const progress = wdDiff(B, a, s), revision = wdDiff(B, s, b);
    return { id: y, name: B.byId.get(y).name, a, s, b, progress, revision, total: wdDiff(B, a, b), finish: y === fin };
  });
  const oA = optionsOf(A), oB = optionsOf(B);
  return { mip: MIP_HALFSTEP, note: RESPONSIBILITY_NOTE, A, S, B, rows, finish: rows.find(r => r.finish) || null,
    optionsChanged: oA && oB && progressMode(oA) !== progressMode(oB) ? [progressMode(oA), progressMode(oB)] : null };
}

// T-33-04 · Can this Baseline → Current pair be half-stepped? → { ok, errors: [{ code, msg }] } in pick order.
// A revision's project is r.projectId, else r.project.key. Messages name the dates, e.g.
// 'Current data date (12 Aug 2026) is earlier than Baseline (19 Aug 2026)'.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const longDate = (iso) => (iso ? +iso.slice(8, 10) + ' ' + MON[+iso.slice(5, 7) - 1] + ' ' + iso.slice(0, 4) : '—');
export function validatePair(A0, B0) {
  if (!A0 || !B0) return { ok: false, errors: [{ code: 'missing', msg: 'Pick a Baseline update and a Current update.' }] };
  const errors = [], pid = (r) => r.projectId ?? (r.project && r.project.key) ?? null;
  const pa = pid(A0), pb = pid(B0);
  if (pa != null && pb != null && pa !== pb) errors.push({ code: 'project', msg: 'The two updates belong to different projects.' });
  const A = prep(A0), B = prep(B0), da = dataDateIso(A), db = dataDateIso(B);
  if (da === db) errors.push({ code: 'same-date', msg: `Both updates have the same data date (${longDate(da)}).` });
  else if (db < da) errors.push({ code: 'reversed', msg: `Current data date (${longDate(db)}) is earlier than Baseline (${longDate(da)})` });
  if (!A.project.activities.some(a => B.byId.has(a.id))) errors.push({ code: 'no-shared', msg: 'The two updates share no activity IDs.' });
  return { ok: !errors.length, errors };
}

// T-33-06 · Plan changes between the Half-step schedule (A*) and Current (B): what the revision effect is made of.
// A* already carries B's progress, so only plan edits remain. Kinds, in report order:
export const PLAN_KINDS = ['added', 'deleted', 'logic', 'duration', 'constraint', 'calendar'];
const kindOf = (r) => {
  if (r.cat === 'activities') return r.field === 'Added' ? 'added' : r.field === 'Deleted' ? 'deleted' : r.fkey === 'cal' ? 'calendar' : null;
  if (r.cat === 'relationships' || r.cat === 'lags') return 'logic';
  if (r.cat === 'calendars') return 'calendar';
  if (r.fkey === 'dur') return 'duration';
  if (r.fkey === 'cstr' || r.fkey === 'cstr2') return 'constraint';
  return null;
};
// → { changes: [{ kind, id, item, field, a, b, note }] in PLAN_KINDS order, counts: { kind: n } }
export function planChanges(A0, B0, S0) {
  const d = diffRevisions(S0 || buildAStar(A0, B0), B0), rank = (k) => PLAN_KINDS.indexOf(k);
  const changes = d.changes.map(r => ({ kind: kindOf(r), id: r.id, item: r.item, field: r.field, a: r.a, b: r.b, note: r.note || '' }))
    .filter(r => r.kind).sort((x, y) => rank(x.kind) - rank(y.kind));
  const counts = Object.fromEntries(PLAN_KINDS.map(k => [k, changes.filter(r => r.kind === k).length]));
  return { changes, counts };
}
