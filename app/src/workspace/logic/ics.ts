// Resource working periods as iCalendar (F12, SP-AA-01 / SP-05-64): one calendar per resource, one VEVENT per working interval, no event on a
// non-working day (a calendar exception). Times are floating local times (the site clock): no conversion, the zone the planner states is written
// as X-WR-TIMEZONE and in the calendar description. Pure.
//   Spider source: the resource's own calendar (readSpiderCalendarModel + spiderShiftsFn: weeks, intra-day shifts, exceptions with repeat).
//   Day grid: the default calendar's working days, one block of `hoursPerDay` from 08:00 (the grid has no intra-day shifts).
import { readSpiderCalendarModel, spiderShiftsFn } from '../../io/spider.js';

const DAY = 86400000;
const p2 = (n?: any) => String(n).padStart(2, '0');
const stamp = (ms?: any) => { const d = new Date(ms); return d.getUTCFullYear() + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate()) + 'T' + p2(d.getUTCHours()) + p2(d.getUTCMinutes()) + '00'; };
const esc = (s?: any) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
// RFC 5545: lines folded at 75 octets (here: characters, names are short), CRLF between lines
const fold = (l?: any) => { if (l.length <= 74) return l; const out = [l.slice(0, 74)]; for (let i = 74; i < l.length; i += 73) out.push(' ' + l.slice(i, i + 73)); return out.join('\r\n'); };

/** the resources of a project and the calendar each works to: [{ id, name, cal }] */
export function icsResources(project?: any) {
  const src = project.spiderSource;
  const rows = src && Array.isArray(src.resources) ? new Map(src.resources.map((r?: any) => [String(r.Code), r])) : null;
  return (project.resources || []).map((r?: any) => ({ id: r.id, name: r.name || r.id, cal: rows && rows.get(r.id) && (rows as any).get(r.id).Calen ? String((rows as any).get(r.id).Calen) : null }));
}

/**
 * Working intervals of one resource between two ISO dates (inclusive): [{ start: ms, end: ms, day: iso }].
 * ctx = { project, startISO } ; opts = { from, to }
 */
export function resourceIntervals(ctx?: any, resId?: any, { from, to }: any = {}) {
  const { project } = ctx;
  const f = Date.parse((from || ctx.startISO) + 'T00:00:00Z'), t = Date.parse((to || from || ctx.startISO) + 'T00:00:00Z');
  const out: any[] = [];
  const src = project.spiderSource;
  if (src && Array.isArray(src.calendars) && src.calendars.length) {
    const model = readSpiderCalendarModel(src), res = icsResources(project).find((r?: any) => r.id === resId);
    const main = (src.calendars.find((c?: any) => String(c.Main) === 'Main') || src.calendars[0]).Code;
    const code = res && res.cal && (model.calendars as Record<string, any>)[res.cal] ? res.cal : String(main);
    const shifts = spiderShiftsFn(model, code, f, t + DAY);
    for (let d = f; d <= t; d += DAY) for (const [s, e] of shifts(d) || []) out.push({ start: d + s * 60000, end: d + e * 60000, day: new Date(d).toISOString().slice(0, 10) });
    return out;
  }
  const cal = project.calendars && project.calendars[project.defaultCal];
  const day0 = Date.parse(ctx.startISO + 'T00:00:00Z'), hpd = (ctx.hoursPerDay || 8) * 60;
  for (let d = f; d <= t; d += DAY) {
    const i = Math.round((d - day0) / DAY);
    const work = cal && cal.isWork && i >= 0 && i < cal.isWork.length ? !!cal.isWork[i] : cal ? !!cal.week[(new Date(d).getUTCDay() + 6) % 7] : true;
    if (work) out.push({ start: d + 480 * 60000, end: d + (480 + hpd) * 60000, day: new Date(d).toISOString().slice(0, 10) });
  }
  return out;
}

/** the activities a resource is booked on, per ISO day: Map day -> [{ id, name, n }] (day-grid placement `sched.S` / `sched.F`, F exclusive) */
export function bookedByDay(ctx?: any, resId?: any, sched?: any) {
  const m = new Map<any, any>(), day0 = Date.parse(ctx.startISO + 'T00:00:00Z');
  if (!sched || !sched.S) return m;
  for (const a of ctx.project.activities) {
    const n = (a.req || {})[resId]; if (!(n > 0) || sched.S[a.id] == null) continue;
    const s = sched.S[a.id], e = Math.max(sched.F[a.id], s + (a.dur > 0 ? 1 : 0));
    for (let d = s; d < e; d++) { const k = new Date(day0 + d * DAY).toISOString().slice(0, 10); (m.get(k) || m.set(k, []).get(k)).push({ id: a.id, name: a.name, n }); }
  }
  return m;
}

/** one VCALENDAR for one resource -> { text, events, name } */
export function resourceIcs(ctx?: any, resId?: any, { from, to, tz = '', sched = null }: any = {}) {
  const res = icsResources(ctx.project).find((r?: any) => r.id === resId); if (!res) throw new Error('unknown resource ' + resId);
  const ivs = resourceIntervals(ctx, resId, { from, to }), booked = bookedByDay(ctx, resId, sched);
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Solvarium//Resource working periods//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + esc(res.name + ' working periods'),
    'X-WR-CALDESC:' + esc('Working periods of ' + res.name + (tz ? ', times in ' + tz : ', floating local times (no time zone conversion)') + '. Source: ' + (ctx.project.spiderSource ? 'Spider calendar ' + (res.cal || 'main') : 'project calendar')) ];
  if (tz) L.push('X-WR-TIMEZONE:' + esc(tz));
  ivs.forEach((iv?: any, i?: any) => {
    const b = booked.get(iv.day) || [];
    const summary = b.length ? b.map((x?: any) => x.id + ' ' + x.name).join(' / ') : res.name + ' available';
    L.push('BEGIN:VEVENT', 'UID:' + esc(resId) + '-' + stamp(iv.start) + '-' + i + '@schedmate', 'DTSTAMP:' + stamp(Date.parse((from || ctx.startISO) + 'T00:00:00Z')) + 'Z', 'DTSTART:' + stamp(iv.start), 'DTEND:' + stamp(iv.end),
      'SUMMARY:' + esc(summary), 'DESCRIPTION:' + esc(b.length ? b.map((x?: any) => x.id + ' ' + x.name + ' (' + x.n + ' ' + res.name + ')').join('\n') : 'Working interval'), 'TRANSP:OPAQUE', 'END:VEVENT');
  });
  L.push('END:VCALENDAR');
  return { text: L.map(fold).join('\r\n') + '\r\n', events: ivs.length, name: res.name };
}

/** which plan the calendar names its activities from: 'cpm' (early dates), 'levelled' (the resource-levelled plan) or 'auto' (levelled when there is one) */
export function icsSched(ctx?: any, dates = 'auto') {
  const lev = ctx.res && ctx.res.S && ctx.res !== ctx.cpm ? ctx.res : null;
  if (dates === 'levelled' && lev) return lev;
  if (dates === 'cpm' || !lev) return ctx.cpm && ctx.cpm.ES ? { S: ctx.cpm.ES, F: ctx.cpm.EF } : lev;
  return lev;
}

/** the first days of one resource's calendar as the file will have them (F12 preview): [{ day, intervals: ['08:00-16:00'], summary, event }]; a day without an interval is "non-working, no event" */
export function icsPreview(ctx?: any, resId?: any, { from, to, sched = null, days = 14 }: any = {}) {
  const f = from || ctx.startISO, last = Date.parse(f + 'T00:00:00Z') + (days - 1) * DAY, end = to ? Math.min(Date.parse(to + 'T00:00:00Z'), last) : last;
  const ivs = resourceIntervals(ctx, resId, { from: f, to: new Date(end).toISOString().slice(0, 10) }), booked = bookedByDay(ctx, resId, sched);
  const res = icsResources(ctx.project).find((r?: any) => r.id === resId), out: any[] = [];
  const hm = (ms?: any) => { const d = new Date(ms); return p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()); };
  for (let d = Date.parse(f + 'T00:00:00Z'); d <= end; d += DAY) {
    const day = new Date(d).toISOString().slice(0, 10), mine = ivs.filter((x?: any) => x.day === day), b = booked.get(day) || [];
    out.push({ day, intervals: mine.map((x?: any) => hm(x.start) + '-' + hm(x.end)), event: mine.length > 0, summary: mine.length ? (b.length ? b.map((x?: any) => x.id + ' ' + x.name).join(' / ') : (res ? res.name : resId) + ' available') : '' });
  }
  return out;
}

/**
 * Activity-based iCalendar export: one VCALENDAR with one VEVENT per activity (start → finish as a calendar event).
 * This is the counterpart of SDPM Layout's iCalendar export (PRODID:-//SDPM Layout//iCalendar//EN).
 *
 * ctx = { project, startISO, cpm?, res?, spiderAnalysis? }
 * opts = { from, to, tz, sched, prodid }
 *   prodid: 'spider' for Spider-compatible PRODID, 'solvarium' (default) for Solvarium branding, or a custom string
 *   sched: 'cpm' (early dates), 'levelled' (the resource-levelled plan), or 'auto' (levelled when there is one)
 *
 * Returns { text, events, name }.
 */
export function activityIcs(ctx?: any, { from, to, tz = '', sched = null, prodid = 'solvarium' }: any = {}) {
  const { project } = ctx;
  const s = icsSched(ctx, sched) || {};
  const day0 = Date.parse(ctx.startISO + 'T00:00:00Z');
  const f = from ? Date.parse(from + 'T00:00:00Z') : -Infinity;
  const t = to ? Date.parse(to + 'T00:00:00Z') + DAY : Infinity;
  const sa = project.spiderSource && ctx.spiderAnalysis && ctx.spiderAnalysis.ok && !ctx.spiderAnalysis.stale && ctx.spiderAnalysis.byCode ? ctx.spiderAnalysis : null; // a stale or failed Spider view falls back to the day grid
  const pid = prodid === 'spider' ? '-//SDPM Layout//iCalendar//EN'
    : prodid === 'solvarium' || !prodid ? '-//Solvarium//Activity schedule//EN'
    : String(prodid);
  const calName = project.name || 'Project schedule';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:' + pid, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:' + esc(calName),
    'X-WR-CALDESC:' + esc('Activity schedule' + (tz ? ', times in ' + tz : ', floating local times') + '. Source: ' + (project.spiderSource ? 'SDPM Layout' : 'Solvarium'))];
  if (tz) L.push('X-WR-TIMEZONE:' + esc(tz));
  let n = 0;
  for (const a of project.activities || []) {
    // day-grid: S/F are day indices; Spider: the analysis has UTC ms dates
    let startMs: any, endMs: any;
    if (sa) {
      // Spider minute dates: the analysis rows carry ES/EF in UTC ms
      const row = sa.byCode.get(a.id);
      if (!row) continue;
      startMs = row.ES; endMs = row.EF;
    } else {
      // day-grid: S/F are day indices from day0
      const si = s.S ? s.S[a.id] : null, fi = s.F ? s.F[a.id] : null;
      if (si == null) continue;
      startMs = day0 + si * DAY;
      endMs = day0 + (fi != null ? fi : si + (a.dur > 0 ? a.dur : 1)) * DAY;
    }
    if (endMs < f || startMs >= t) continue;
    const desc = [a.id + ' ' + a.name, a.wbs ? 'WBS: ' + a.wbs : '', (Object.entries(a.req || {}) as [string, any][]).filter(([, v]: any) => v > 0).map(([k, v]: any) => v + ' ' + k).join(', ')].filter(Boolean).join('\n');
    L.push('BEGIN:VEVENT',
      'UID:' + esc(a.id) + '-' + stamp(startMs) + '-' + (n + 1) + '@solvarium',
      'DTSTAMP:' + stamp(day0) + 'Z', // fixed, like the resource calendars: the same project gives the same file
      'DTSTART:' + stamp(startMs),
      'DTEND:' + stamp(endMs),
      'SUMMARY:' + esc(a.id + ' ' + a.name),
      'DESCRIPTION:' + esc(desc),
      'TRANSP:OPAQUE',
      'END:VEVENT');
    n++;
  }
  L.push('END:VCALENDAR');
  return { text: L.map(fold).join('\r\n') + '\r\n', events: n, name: calName };
}
