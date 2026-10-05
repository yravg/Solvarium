// The project finish as a calendar day, the ONE convention every screen prints (UX-04). Finishes on the day grid are exclusive (work of
// [S, F) ends on day F-1, the Gantt row shows F-1), so the finish date of a plan with exclusive finish index t (res.makespan) is day t-1:
// the end of the last working day, as P6 shows it. A closing milestone at t (the morning after its predecessor) reads the same day as that
// predecessor. t <= 0 gives day 0. Pure and engine-free so agent modules may import it (AGT-001); engine.js re-exports it.
export function finishDayOf(t) { return t > 0 ? Math.ceil(t) - 1 : 0; }
