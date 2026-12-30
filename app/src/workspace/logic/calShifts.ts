// Weekly working shifts of a calendar, minutes since midnight, Monday first: [7 x [[start, end], ...]]. The Spider file's calendars carry the real shifts
// (8-12 + 13-17); the day grid's calendars carry only their working weekdays, which are taken as one 8-hour shift from 08:00. Used by the overtime tiers.
import { readSpiderCalendarModel } from '../../io/spider.js';

export type ShiftInterval = [number, number];
export interface CalShiftsProjectLike {
  spiderSource?: object | null;
  calendars?: Record<string, { week?: number[] }>;
  defaultCal?: string | number;
}

interface SpiderCalendarModelLike {
  calendars: Record<string, { weekCode: string }>;
  defaultCal: string;
  weeks: Record<string, { days: Array<Array<[number, number]>> }>;
}

const cache = new WeakMap<object, SpiderCalendarModelLike | false>();
export function weekShifts(project: CalShiftsProjectLike | null | undefined, calId?: string | number | null): ShiftInterval[][] {
  const src = project && project.spiderSource;
  if (src) {
    let m = cache.get(src);
    if (!m) {
      let parsed: SpiderCalendarModelLike | null = null;
      try { parsed = readSpiderCalendarModel(src, []) as unknown as SpiderCalendarModelLike; } catch { parsed = null; }
      m = parsed || false;
      cache.set(src, m);
    }
    if (m) {
      const c = (calId != null && m.calendars[String(calId)]) || m.calendars[m.defaultCal];
      const wk = c && m.weeks[c.weekCode];
      if (wk) return wk.days.map(d => d.map((x): ShiftInterval => [x[0], x[1]]));
    }
  }
  const key = calId == null ? project?.defaultCal : calId;
  const cal = project && project.calendars && key != null ? project.calendars[String(key)] : undefined;
  const week = cal && cal.week ? cal.week : [1, 1, 1, 1, 1, 0, 0];
  return week.map(w => (w ? [[480, 960]] : []));
}
