// TIA-006: a recovery plan on the impacted schedule. Takes the update and the delay events (as tiaRun does), inserts the fragnets (insertFragnets),
// then shortens open, driving (zero-float) work, longest first, one cut at a time, re-solving after each, until the impacted finish is back on the
// unimpacted one or nothing is left to cut. Edits come back in the agent's edit shape; nothing is applied. The delay events themselves are never cut.
import { insertFragnets } from './tia.js';
import { prep, finishActivity, finishIso, wdDiff } from './rev.js';

/** -> { delayWd, recoveredWd, residualWd, edits: [{ activityId, activityName, field: 'duration', before, after }], steps, ok } */
export function recoveryPlan(r0, events, { maxEdits = 12, minDur = 1 } = {}) {
  const base = prep(r0), fin = finishActivity(base), baseFin = finishIso(base, fin);
  let cur = prep(insertFragnets(base, events));
  const lateBy = (r) => wdDiff(base, baseFin, finishIso(r, finishActivity(r)));
  const delayWd = lateBy(cur), edits = [];
  const open = (a) => a.status !== 'Complete' && a.status !== 'Active' && a.kind !== 'LOE' && a.kind !== 'WBS' && !a.tia && a.dur > minDur;
  const withDur = (r, id, dur) => prep({ ...r, cpm: undefined, byId: undefined, project: { ...r.project, activities: r.project.activities.map(a => (a.id === id ? { ...a, dur } : a)) } });
  while (lateBy(cur) > 0 && edits.length < maxEdits) {
    const crit = cur.project.activities.filter(a => open(a) && cur.cpm.TF[a.id] === 0).sort((x, y) => y.dur - x.dur || (x.id < y.id ? -1 : 1));
    let made = false;
    for (const a of crit) {
      const late = lateBy(cur);
      for (let cut = Math.min(a.dur - minDur, late); cut >= 1; cut--) {
        const next = withDur(cur, a.id, a.dur - cut);
        if (lateBy(next) < late) { edits.push({ activityId: a.id, activityName: a.name, field: 'duration', before: a.dur, after: a.dur - cut }); cur = next; made = true; break; }
      }
      if (made) break;
    }
    if (!made) break;
  }
  const residualWd = Math.max(0, lateBy(cur));
  return { delayWd, recoveredWd: Math.max(0, delayWd - residualWd), residualWd, edits, ok: residualWd === 0, steps: edits.length };
}
