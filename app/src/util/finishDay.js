// The project finish as a calendar day, the ONE convention every screen prints (UX-04). Finishes on the day grid are exclusive (work of
// [S, F) ends on day F-1, the Gantt row shows F-1), so the finish date of a plan with exclusive finish index t (res.makespan) is day t-1:
// the end of the last working day, as P6 shows it. A closing milestone at t (the morning after its predecessor) reads the same day as that
// predecessor. t <= 0 gives day 0. Pure and engine-free so agent modules may import it (AGT-001); engine.js re-exports it.
export function finishDayOf(t) { return t > 0 ? Math.ceil(t) - 1 : 0; }

// A finish milestone (P6 TT_FinMile): zero duration, dated by its finish. The rule of engine milestoneKind (the imported msKind wins, else a
// milestone with predecessors is a finish milestone); kept here because engine.js stays untouched and agent modules may not import it
// (test-finish-date checks the two agree).
export const isFinishMilestone = (a) => !!a && a.dur === 0 && (a.msKind || ((a.preds || []).length ? 'finish' : 'start')) === 'finish';

/** The day an activity's finish prints on, from its exclusive finish index F (WF-T21): work ends on F-1; a finish milestone reads the day of
 *  the work it closes (finishDayOf, the status-bar rule, so a closing milestone shows the project finish); a start milestone sits on F (= S). */
export function actFinishDay(a, F) {
  if (F == null) return F;
  return a && a.dur > 0 ? F - 1 : isFinishMilestone(a) ? finishDayOf(F) : F;
}
/** The day an activity's start prints on: S, except a finish milestone, whose one date is its finish day (start = finish, as P6 shows it). */
export function actStartDay(a, S) {
  return S != null && isFinishMilestone(a) ? finishDayOf(S) : S;
}
/** The printed span of a set of activities (a scope, a WBS group): the earliest start day and the latest finish day, each by the rules above,
 *  so a closing milestone alone prints the day it reads on (WF-T21), not the morning after. S and F are maps by activity id. */
export function spanDays(acts, S, F) {
  let start = null, finish = null;
  for (const a of acts) {
    if (S[a.id] == null || F[a.id] == null) continue;
    const s = actStartDay(a, S[a.id]), f = actFinishDay(a, F[a.id]);
    start = start == null ? s : Math.min(start, s); finish = finish == null ? f : Math.max(finish, f);
  }
  return { start, finish };
}
