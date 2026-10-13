// F19 "Adjust activity durations" on the day grid (board L-04, option B). Spider does this on its minute CPM (analysis/parity/spiderDrag.js rule 4); this is the same rule on the
// day-grid CPM, so a project without a Spider file can use it too. The owner chose to keep both: F19 `adjustEngine` 'spider' (default while the project has a Spider source) or 'airl'.
//
//   dayAdjust(project) -> null | { rows: [{ id, name, stored, adjusted, window, state }], durOverride: { id: days }, converged }
//     null = nothing asked (Adjust off, Cancel adjustment on, or the Spider engine is the one chosen): the plain day-grid CPM stays the plan.
//
// Rule: an eligible activity lasts the working time between its start bound (the latest of its FS / SS predecessors, the data date) and its finish bound (the latest of its FF / SF
// predecessors), never below its stored duration (option `adjustShrink` lets it go down to 1 working day). Re-solved until nothing moves.
// ASSUMED (no Spider text or probe for the day grid): eligible = not started, not level of effort, duration > 0, with at least one start-side and one finish-side predecessor (the only case
// where the two bounds define a window), minus the ids the user unticks (`adjustExclude`); no workload on the day grid, so the floor is the stored duration, not workload / full load;
// Cancel adjustment wins over Adjust (as on the Spider profile); constraints are not part of the bounds; capped at 25 passes (ponytail: raise if a real network needs more).
// Pure: reads the raw F19 record like dayGridCalc.js (calcOptions.js stays out of the main bundle).
import * as E from '../../engine/engine.js';

const START_SIDE = new Set(['FS', 'SS']);
const MAX_PASSES = 25;

/** which engine answers: the saved choice, or Spider while a Spider source exists, else the day grid */
export const adjustEngineOf = (rec, hasSpider) => (rec && rec.adjustEngine === 'airl') || !hasSpider ? 'airl' : 'spider';

/** the activities the rule can stretch (see the header), as { id, name, dur } */
export function adjustEligible(project) {
  const acts = (project && project.activities) || [], byId = new Map(acts.map(a => [a.id, a]));
  const real = (id) => { const p = byId.get(id); return p && p.kind !== 'LOE'; };
  const side = (a, start) => (a.preds || []).some(p => real(p.id) && START_SIDE.has(p.type || 'FS') === start);
  return acts.filter(a => a.kind !== 'LOE' && (a.status || 'NotStart') === 'NotStart' && a.dur > 0 && side(a, true) && side(a, false))
    .map(a => ({ id: a.id, name: a.name || a.id, dur: a.dur }));
}

export function dayAdjust(project, rec = (project && project.ext && project.ext.F19) || {}) {
  if (!project || !Array.isArray(project.activities) || rec.adjustDurations !== true || rec.cancelAdjust === true || adjustEngineOf(rec, !!project.spiderSource) !== 'airl') return null;
  const skip = new Set(Array.isArray(rec.adjustExclude) ? rec.adjustExclude : []), list = adjustEligible(project).filter(e => !skip.has(e.id));
  if (!list.length) return { rows: [], durOverride: {}, converged: true };
  const byId = new Map(project.activities.map(a => [a.id, a])), calOf = (a) => project.calendars[a.cal || project.defaultCal], DD = project.dataDate | 0;
  const floorOf = (e) => (rec.adjustShrink === true ? 1 : e.dur);
  const durOverride = {}, window = {}; let converged = false;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const res = E.solveCPM(project, { durOverride: { ...durOverride } });
    if (!res.ok) break;
    let changed = false;
    for (const e of list) {
      const a = byId.get(e.id), cal = calOf(a); let sb = DD, fb = null;
      for (const p of a.preds) {
        const pa = byId.get(p.id); if (!pa || pa.kind === 'LOE' || res.S[p.id] == null) continue;
        const cp = calOf(pa), type = p.type || 'FS', w = E.advanceWork(cp, type === 'FS' || type === 'FF' ? res.F[p.id] : res.S[p.id], p.lag || 0);
        if (START_SIDE.has(type)) sb = Math.max(sb, w); else fb = fb == null ? w : Math.max(fb, w);
      }
      window[e.id] = fb == null ? 0 : Math.max(0, E.wdBetween(cal, sb, fb));
      const want = Math.max(floorOf(e), window[e.id]);
      if (want !== (e.id in durOverride ? durOverride[e.id] : e.dur)) { durOverride[e.id] = want; changed = true; }
    }
    if (!changed) { converged = true; break; }
  }
  const rows = list.map(e => { const adjusted = e.id in durOverride ? durOverride[e.id] : e.dur; return { id: e.id, name: e.name, stored: e.dur, adjusted, window: window[e.id] ?? 0, state: adjusted > e.dur ? 'stretched' : adjusted < e.dur ? 'shortened' : window[e.id] < e.dur ? 'kept' : 'same' }; });
  for (const k of Object.keys(durOverride)) if (durOverride[k] === byId.get(k).dur) delete durOverride[k];
  return { rows, durOverride, converged };
}
