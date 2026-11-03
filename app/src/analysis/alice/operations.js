// ALICE operation settings (docs/roadmap/alice-parity.md G9, G19, G14), over projects built by recipeMatrix.js (a.alice.hours = crew hours).
// G9 Operation Continuity: the engine's un-interruptible flag (a.intr.continuous, F69) plus ALICE's warning when the hours do not fit in one
// working period of the operation's calendar ("if the duration is 10 hours, but I only have 8 hour days ... will not be able to fit").
// G19 calendar override per operation: the hours are re-cut into whole days with that workweek's hours; the crew keeps its own calendar on other
// operations. ASSUMED workweek hours (the videos name the calendars, not their hours): Default and Night Shift = the project's hours per day,
// Overtime = 10 h. G14 overtime for one crew: every operation of that crew on the Overtime Calendar; premiumHours = hours worked beyond the
// normal day (ALICE's workweek overtime factor 1.5 applies to them; shortcut: the premium is reported, not added to the engine cost).
import { hoursToDays } from './formula.js';

export const WORKWEEKS = { 'Default Calendar': null, 'Night Shift Calendar': null, 'Overtime Calendar': 10 };
const hpdOf = (project, cal) => (cal && WORKWEEKS[cal]) || (project.alice && project.alice.hoursPerDay) || 8;

export function continuityCheck(project) {
  const out = [];
  for (const a of project.activities) {
    if (!(a.intr && a.intr.continuous) || !a.alice || !Number.isFinite(a.alice.hours)) continue;
    const hpd = hpdOf(project, a.alice.calendar);
    if (a.alice.hours > hpd) out.push({ id: a.id, message: `${a.name}: ${a.alice.hours} h continuous does not fit in one ${hpd} h working day` });
  }
  return out;
}

const edit = (project, id, fn) => ({ ...project, activities: project.activities.map(a => (a.id === id ? fn(a) : a)) });

export const setContinuity = (project, id, on) => edit(project, id, a => ({ ...a, intr: { ...(a.intr || {}), continuous: !!on }, alice: { ...a.alice, continuous: !!on } }));

/** -> a copy with the operation on that workweek (duration re-cut from its hours), or null for an unknown workweek. */
export function setOperationCalendar(project, id, cal) {
  if (!Object.hasOwn(WORKWEEKS, cal)) return null;
  return edit(project, id, a => {
    const hours = a.alice && a.alice.hours;
    return { ...a, dur: Number.isFinite(hours) ? hoursToDays(hours, hpdOf(project, cal)) : a.dur, alice: { ...a.alice, calendar: cal === 'Default Calendar' ? undefined : cal } };
  });
}

export function overtimeFor(project, resId) {
  let p = project, premiumHours = 0;
  const changed = [], base = hpdOf(project, null), ot = WORKWEEKS['Overtime Calendar'];
  for (const a of project.activities) {
    if (!(a.req && a.req[resId]) || !a.alice || !Number.isFinite(a.alice.hours)) continue;
    p = setOperationCalendar(p, a.id, 'Overtime Calendar');
    const days = hoursToDays(a.alice.hours, ot);
    premiumHours += Math.max(0, a.alice.hours - days * base) * a.req[resId];
    changed.push(a.id);
  }
  return { project: p, changed, premiumHours };
}
