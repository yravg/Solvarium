// Weekly working shifts of a calendar, minutes since midnight, Monday first: [7 x [[start, end], ...]]. The Spider file's calendars carry the real shifts
// (8-12 + 13-17); the day grid's calendars carry only their working weekdays, which are taken as one 8-hour shift from 08:00. Used by the overtime tiers.
import { readSpiderCalendarModel } from '../../io/spider.js';

const cache = new WeakMap();
export function weekShifts(project, calId) {
  const src = project && project.spiderSource;
  if (src) {
    let m = cache.get(src);
    if (!m) { try { m = readSpiderCalendarModel(src, []); } catch { m = null; } cache.set(src, m || false); }
    if (m) {
      const c = (calId != null && m.calendars[String(calId)]) || m.calendars[m.defaultCal];
      const wk = c && m.weeks[c.weekCode];
      if (wk) return wk.days.map(d => d.map(x => [x[0], x[1]]));
    }
  }
  const cal = project && project.calendars && project.calendars[calId == null ? project.defaultCal : calId];
  const week = cal && cal.week ? cal.week : [1, 1, 1, 1, 1, 0, 0];
  return week.map(w => (w ? [[480, 960]] : []));
}
