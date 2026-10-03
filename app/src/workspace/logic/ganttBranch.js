// Cancelled branches on the Gantt (F61, SP-20-07): the day grid holds a cancelled activity at zero duration with its own values kept in a.cx
// (logic/switches.js), so the Gantt would show a diamond. These two helpers give the row what it needs: a dashed bar of the activity's own
// duration, and the count in the caption.
const EN = '{s} scheduled \u00B7 {c} cancelled';

/** { x0, x1 } in day indices of the dashed bar of a cancelled activity (its own duration from `startDay`, on its calendar); null otherwise. */
export function cancelledBar(project, a, startDay, E) {
  if (!a || !a.cancelled || !a.cx || !(a.cx.dur > 0) || startDay == null || !E) return null;
  const cal = project.calendars && (project.calendars[a.cal || project.defaultCal] || project.calendars[project.defaultCal]);
  return cal ? { x0: startDay, x1: E.addWork(cal, startDay, a.cx.dur) } : null;
}
/** ' · 31 scheduled · 1 cancelled' for the Gantt caption, '' when no branch is cancelled. `t` is the i18n function (English when the strings are not loaded yet). */
export function branchCaption(project, t) {
  const c = project.activities.filter(a => a.cancelled).length;
  if (!c) return '';
  const vals = { s: project.activities.length - c, c };
  const txt = t('ws.switch.counts', vals);
  return ' \u00B7 ' + (!txt || txt === 'ws.switch.counts' ? EN.replace('{s}', vals.s).replace('{c}', vals.c) : txt);
}
