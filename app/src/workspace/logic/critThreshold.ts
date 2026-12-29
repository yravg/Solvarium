// The critical threshold of F06 as a pure function, kept apart from floatReview.js so the core app can use it without pulling the
// review window's logic (Spider minute net, drag) into the main chunk.
import * as E from '../../engine/engine.js';

const num = (v: any, d: number): number => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
export const BASES = ['start', 'finish'];
export const DEFAULT_BASIS = 'finish'; // the one default: the F23 dialog (board) and the F06 review read it from here
export const DRAG_CALS = ['activity', 'project', '24h'];
const hoursPerDay = (cal: any): number => (cal && cal.hoursPerDay) || 8;

/** The saved settings of the F06 screen (project.ext.F06), clamped. */
export function reviewSettings(ext: any) {
  const e = ext && typeof ext === 'object' ? ext : {};
  return {
    thresholdH: Math.max(0, Math.min(10000, num(e.thresholdH, 0))),
    basis: BASES.includes(e.basis) ? e.basis : DEFAULT_BASIS,
    unit: e.unit === 'd' ? 'd' : 'h',
    dragCal: DRAG_CALS.includes(e.dragCal) ? e.dragCal : 'activity',
    floats: e.floats === false ? false : true,
  };
}

/**
 * The ONE critical threshold in force: project.ext.F23.critical (the project properties dialog) when it carries a value, else the
 * F06 review record, else null (no threshold saved: the engine's own critical set, TF <= 0, stays in charge).
 * -> { thresholdH, basis, source: 'F23' | 'F06' } | null
 */
export function criticalSettings(project: any) {
  const ext = project && project.ext;
  const c = ext && ext.F23 && ext.F23.critical;
  if (c && typeof c === 'object' && c.hours !== undefined) {
    return { thresholdH: Math.max(0, Math.min(10000, num(c.hours, 0))), basis: BASES.includes(c.basis) ? c.basis : DEFAULT_BASIS, source: 'F23' };
  }
  const e = ext && ext.F06;
  if (!e || !(num(e.thresholdH, 0) > 0 || e.basis === 'finish')) return null;
  const s = reviewSettings(e);
  return { thresholdH: s.thresholdH, basis: s.basis, source: 'F06' };
}

/** The F06 review settings of a project with the threshold and basis of the one threshold in force (F23 first) laid over them. */
export function effectiveReview(project: any) {
  const s = reviewSettings(project && project.ext && project.ext.F06), c = criticalSettings(project);
  return c ? { ...s, thresholdH: c.thresholdH, basis: c.basis } : s;
}

/** The project with a change of the review settings applied: the F06 record, and the threshold / basis written to the project properties record (ext.F23.critical) in the same edit. */
export function applyReview(project: any, patch: any) {
  const f06 = { ...effectiveReview(project), ...patch }, ext = { ...(project.ext || {}), F06: f06 };
  if (patch.thresholdH !== undefined || patch.basis !== undefined) ext.F23 = { ...(ext.F23 || {}), critical: { hours: f06.thresholdH, basis: f06.basis } };
  return { ...project, ext };
}

/**
 * The day-grid critical set under the saved threshold (criticalSettings), or null when none is saved (the engine's own set, TF <= 0, stays in charge).
 * threshold in hours of the activity's own calendar; basis 'finish' reads LF - EF in working days of that calendar.
 */
export function thresholdCritical(project: any, cpm: any) {
  const s = criticalSettings(project), out = new Set<string>();
  if (!s || !cpm || !cpm.TF) return null;
  for (const a of project.activities) {
    const cal = project.calendars && (project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal]);
    const hpd = hoursPerDay(cal);
    let wd = cpm.TF[a.id];
    if (s.basis === 'finish' && cpm.LF && cpm.EF && cpm.LF[a.id] !== undefined && cal) wd = E.wdBetween(cal, cpm.EF[a.id], cpm.LF[a.id]);
    if (wd !== undefined && wd * hpd <= s.thresholdH + 1e-9) out.add(a.id);
  }
  return out;
}
