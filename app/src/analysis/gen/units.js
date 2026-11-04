// Intelligent Scheduling (docs/roadmap/intelligent-scheduling.md), PRD rev B 8.4a: the generator works in working hours and converts once on write.
// Spider keeps minutes exact; engine.js, AIRL and Skedy take whole working days: round up, at least 1 day, a zero lag stays 0, a lead keeps its sign.
// (io/xer.js rounds to the nearest day on purpose: that is P6 import parity, not this rule.)
const up = (x) => Math.ceil(x - 1e-9); // 2.0000000001 days is 2, not 3

/** Working hours -> Spider minutes, exact (rounded to a microminute only to drop float noise). */
export const toMinutes = (h) => Math.round(h * 60 * 1e6) / 1e6;
/** A % DUR lag in hours: from the predecessor's duration in hours, never from its rounded days. */
export const pctLagHours = (pct, predHours) => (pct / 100) * predHours;
/** A duration in working hours -> whole working days on the day grid (0 stays a milestone). */
export const toDays = (h, hpd = 8) => (h > 0 ? Math.max(1, up(h / hpd)) : 0);
/** A lag in working hours -> whole working days; the size rounds up, the sign stays. */
export const lagToDays = (h, hpd = 8) => (h === 0 ? 0 : Math.sign(h) * Math.max(1, up(Math.abs(h) / hpd)));
