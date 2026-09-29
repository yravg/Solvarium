// F15 · Half-step (bifurcated) analysis, MIP 3.4.
// A* = update A plus only the actual progress reported in update B (status, actual start/finish,
// remaining duration, data date). No logic, duration, constraint or option revisions from B.
// A* is rescheduled with A's options; progress = A* − A, revision = B − A*, both in working days
// on B's calendar, so progress + revision = total to the day.
import { prep, cloneProject, daysBetweenIso, finishIso, wdDiff, finishActivity, milestoneIds, optionsOf, progressMode } from './rev.js';
import { matchActivities } from './diff.js';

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
