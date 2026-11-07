// P6BP-220 alias reader (D6 answer): a P6 field with a date effect, mapped onto the field the day-grid engine already reads.
//   expect_end_date with Use Expected Finish Dates on (project.schedOptions.useExpectEnd) -> the remaining duration: a.remain (in progress),
//   a.dur (not started) = working days from where the remaining work starts to the end of the expected finish day, as P6 re-derives it
//   on every schedule run. The P6 value stays on a.expFinish and is exported unchanged.
// Not mapped (no field the day grid reads): suspend / resume (engine.js starts remaining work at max(data date, logic, actual start), with no
// floor of its own), and duration type, % complete type, physical % (P6 itself moves no date with them at a schedule run: it stores the
// remaining duration they imply, which the import reads).
import { solveCPM, wdBetween } from '../engine/engine.js';

export function applyP6Aliases(project) {
  if (!(project.schedOptions && project.schedOptions.useExpectEnd)) return project;
  const due = (a) => a.expFinish != null && a.kind !== 'LOE' && !a.msKind && (a.status === 'Active' || ((a.status || 'NotStart') === 'NotStart' && a.dur > 0));
  if (!project.activities.some(due)) return project;
  let p = project;
  // a start depends on the durations before it, so solve again until nothing moves (one round per chain of expected-finish activities)
  for (let round = 0; round <= project.activities.length; round++) {
    const res = solveCPM(p);
    let moved = false;
    const activities = p.activities.map((a) => {
      if (!due(a)) return a;
      const cal = p.calendars[a.cal || p.defaultCal], active = a.status === 'Active';
      const days = Math.max(0, wdBetween(cal, active ? res.RS[a.id] : res.S[a.id], a.expFinish + 1));
      if (days === (active ? a.remain : a.dur)) return a;
      moved = true;
      return active ? { ...a, remain: days } : { ...a, dur: days };
    });
    if (!moved) return p;
    p = { ...p, activities };
  }
  return p;
}
