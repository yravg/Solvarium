// Minute-resolution calendar model and scheduling-options schema (T-18-04), kept in the Projects store
// as a carried record of each version, so every later version and screen reads the calendars and
// options without re-parsing the XER. Plain JSON:
//
//   { v: 1, resolution: 'minute', source: 'xer',
//     calendars: [{ id, name, hoursPerDay,
//                   week: { 1..7 (P6 numbering, 1 = Sunday): [[startMin, endMin], ...] },   // minutes after 00:00
//                   exceptions: { 'YYYY-MM-DD': [[startMin, endMin], ...] } }],             // [] = holiday
//     options: { progressLogic, lagCalendar, floatDefinition, criticalDefinition: { type, hours },
//                openEndsCritical, externalLinks, useProjectEnd, multiPath, lagEarlyStart, useExpectEnd } }
import { parseXER } from '../io/xer.js';
import { parseShifts, readSchedOptions, pickProject } from '../analysis/parity/network.js';
import { WorkCalendar } from '../analysis/parity/timeCpm.js';

export const P6_SCHEDULE_KIND = 'p6-schedule';
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

export function scheduleModelFromXer(text) {
  const px = parseXER(text);
  const { opts } = readSchedOptions(px);
  const proj = pickProject(px);
  const used = new Set(((px.tables.TASK || {}).rows || []).filter(t => t.proj_id === proj.proj_id).map(t => t.clndr_id));
  if (proj.clndr_id) used.add(proj.clndr_id);
  const calendars = ((px.tables.CALENDAR || {}).rows || []).filter(c => used.has(c.clndr_id)).map(c => {
    const { week, exc } = parseShifts(c.clndr_data);
    const perDay = Object.values(week).map(sh => sh.reduce((a, [s, e]) => a + ((e || 1440) - s), 0)).filter(Boolean);
    return {
      id: c.clndr_id, name: c.clndr_name || c.clndr_id,
      hoursPerDay: num(c.day_hr_cnt) > 0 ? num(c.day_hr_cnt) : (perDay.length ? Math.max(...perDay) / 60 : 8),
      week, exceptions: Object.fromEntries(Object.entries(exc).map(([d, sh]) => [iso(+d), sh])),
    };
  });
  return {
    v: 1, resolution: 'minute', source: 'xer', calendars,
    options: {
      progressLogic: opts.progress, lagCalendar: opts.lagCal, floatDefinition: opts.floatType,
      criticalDefinition: { type: opts.criticalType, hours: opts.criticalHours },
      openEndsCritical: opts.openCritical, externalLinks: opts.outer, useProjectEnd: opts.useProjectEnd,
      multiPath: opts.multiPath, lagEarlyStart: opts.lagEarlyStart, useExpectEnd: opts.useExpectEnd,
    },
  };
}

// -> [] when the model is well formed, else one message per problem
export function validateScheduleModel(m) {
  const err = [];
  const shiftsOk = (sh) => Array.isArray(sh) && sh.every(x => Array.isArray(x) && x.length === 2 && x[0] >= 0 && x[1] <= 1440 && (x[1] > x[0] || x[1] === 0));
  if (!m || m.v !== 1) return ['unknown model version'];
  if (!['minute', 'second', 'hour'].includes(m.resolution)) err.push('resolution must be minute, second or hour');
  (m.calendars || []).forEach(c => {
    if (!c.id) err.push('calendar without id');
    for (let d = 1; d <= 7; d++) if (!shiftsOk((c.week || {})[d])) err.push('calendar ' + c.id + ': day ' + d + ' shifts');
    Object.entries(c.exceptions || {}).forEach(([d, sh]) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !shiftsOk(sh)) err.push('calendar ' + c.id + ': exception ' + d); });
  });
  const o = m.options || {};
  for (const k of ['progressLogic', 'lagCalendar', 'floatDefinition', 'criticalDefinition', 'openEndsCritical', 'externalLinks']) if (o[k] === undefined) err.push('option ' + k + ' missing');
  return err;
}

// A stored calendar back to the minute CPM calendar, with no XER needed.
export function calendarFromModel(cal, from, to, unit = 60000) {
  const exc = cal.exceptions || {};
  return new WorkCalendar((d) => exc[iso(d)] || cal.week[new Date(d).getUTCDay() + 1] || [], Math.floor(from / DAY) * DAY, to, unit);
}

// store = createStore(...) API; one model row per version, carried into the next version.
export function saveScheduleModel(store, cid, xerText) {
  const m = scheduleModelFromXer(xerText);
  return store.saveRecord(cid, P6_SCHEDULE_KIND, { id: 'model', ...m }, { carry: true });
}
export const loadScheduleModel = (store, cid) => store.loadRecords(cid, P6_SCHEDULE_KIND).find(r => r.id === 'model') || null;
