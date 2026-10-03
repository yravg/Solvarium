// The critical threshold of F06 as a pure function, kept apart from floatReview.js so the core app can use it without pulling the
// review window's logic (Spider minute net, drag) into the main chunk.
import * as E from '../../engine/engine.js';

const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
export const BASES = ['start', 'finish'];
export const DRAG_CALS = ['activity', 'project', '24h'];
const hoursPerDay = (cal) => (cal && cal.hoursPerDay) || 8;

/** The saved settings of the F06 screen (project.ext.F06), clamped. */
export function reviewSettings(ext) {
  const e = ext && typeof ext === 'object' ? ext : {};
  return {
    thresholdH: Math.max(0, Math.min(10000, num(e.thresholdH, 0))),
    basis: BASES.includes(e.basis) ? e.basis : 'start',
    unit: e.unit === 'd' ? 'd' : 'h',
    dragCal: DRAG_CALS.includes(e.dragCal) ? e.dragCal : 'activity',
    floats: e.floats === false ? false : true,
  };
}

/**
 * The day-grid critical set under the saved threshold, or null when none is saved (the engine's own set, TF <= 0, stays in charge).
 * threshold in hours of the activity's own calendar; basis 'finish' reads LF - EF in working days of that calendar.
 */
export function thresholdCritical(project, cpm) {
  const e = project && project.ext && project.ext.F06;
  if (!e || !(num(e.thresholdH, 0) > 0 || e.basis === 'finish') || !cpm || !cpm.TF) return null;
  const s = reviewSettings(e), out = new Set();
  for (const a of project.activities) {
    const cal = project.calendars && (project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal]);
    const hpd = hoursPerDay(cal);
    let wd = cpm.TF[a.id];
    if (s.basis === 'finish' && cpm.LF && cpm.EF && cpm.LF[a.id] !== undefined && cal) wd = E.wdBetween(cal, cpm.EF[a.id], cpm.LF[a.id]);
    if (wd !== undefined && wd * hpd <= s.thresholdH + 1e-9) out.add(a.id);
  }
  return out;
}
