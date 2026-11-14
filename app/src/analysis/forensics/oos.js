// AUD2-D2 · Out-of-sequence progress, per relationship, from the actual dates (P6 wording: progress that the logic does not allow yet).
// A link is out of sequence when its successor has progressed further than the link permits as of the data date:
//   FS  successor started  while the predecessor is unfinished, or before predecessor finish + lag
//   SS  successor started  while the predecessor is unstarted, or before predecessor start + lag
//   FF  successor finished while the predecessor is unfinished, or before predecessor finish + lag
//   SF  successor finished while the predecessor is unstarted, or before predecessor start + lag
// Lags run on the predecessor's calendar (engine impliedStart). Day indices are the engine's (finish exclusive). An actual date after
// the data date is not progress yet; an activity without actual dates falls back to its status (then only the open-predecessor test runs).
// `early` = working days (predecessor calendar) the successor's actual date lies before the date the link allows. Levels of effort are skipped.
import { advanceWork, wdBefore } from '../../engine/engine.js';

const calOf = (p, a) => p.calendars[(a && a.cal) || p.defaultCal] || p.calendars[p.defaultCal];

export function outOfSequence(project) {
  const dd = project.dataDate;
  const by = new Map(project.activities.map(a => [a.id, a]));
  // A recorded date after the data date is not progress yet. Status is the fallback only when that date was never recorded.
  const point = (raw, whenUndated) => {
    if (raw != null) { const at = dd == null || raw <= dd ? raw : null; return { at, on: at != null }; }
    return { at: null, on: whenUndated };
  };
  const st = (a) => point(a.actStart, (a.status || 'NotStart') !== 'NotStart');
  const fi = (a) => point(a.actFinish, a.status === 'Complete');
  const out = [];
  for (const b of project.activities) {
    if (b.kind === 'LOE' || b.kind === 'WBS') continue;
    for (const l of b.preds || []) {
      const a = by.get(l.id), type = l.type || 'FS', lag = l.lag || 0;
      if (!a || a.kind === 'LOE' || a.kind === 'WBS') continue;
      const succ = type === 'FS' || type === 'SS' ? st(b) : fi(b);
      if (!succ.on) continue;
      const pred = type === 'FS' || type === 'FF' ? fi(a) : st(a);
      const row = { from: a.id, to: b.id, type, lag };
      if (!pred.on) { out.push({ ...row, reason: type === 'FS' || type === 'FF' ? 'notFinished' : 'notStarted', early: null }); continue; }
      if (pred.at == null || succ.at == null) continue;
      const cal = calOf(project, a), allowed = advanceWork(cal, pred.at, lag);
      // a finish is exclusive: the successor finishes on time when its exclusive finish reaches the allowed day
      if (succ.at < allowed) out.push({ ...row, reason: 'early', early: wdBefore(cal, allowed) - wdBefore(cal, succ.at), allowed, actual: succ.at });
    }
  }
  return out;
}

/** count + the activities involved, for the badge and the list header */
export function oosSummary(list) {
  return { links: list.length, acts: new Set(list.map(r => r.to)).size };
}
