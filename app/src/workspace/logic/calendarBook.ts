// F03 Calendars: the calendar book of the open project (weeks with intervals per weekday, calendars on a week plus exceptions with
// recurrence, one main calendar, resource calendars) and the edits the Calendars window makes. Pure: no React, no app state.
//
//   readBook(project, { startIso })           -> book (from project.spiderSource when the project carries one, else project.ext.F03, else the day grid)
//   writeBook(project, book, { E, startIso }) -> edited project: day-grid calendars rebuilt (weekdays + non-working / working exception days),
//                                                the main calendar = project.defaultCal, the Spider source tables written (weeks, days,
//                                                calendars, excepts, calendarsExcepts, resources.Calen, obsCont.Calen) and the day-grid
//                                                durations / lags re-derived from the source hours when a mean work day changed;
//                                                without a source the book is kept as feature data (project.ext.F03)
//   whereUsed(project, book, code)            -> { activities, resources, links, exceptions } that name a calendar (or a week)
//   calendarRows(book)                        -> the Calendars table (code, name, mean day, week, hours Mon..Sun, used by)
//   overlapProblems(project, book)            -> activities whose calendar and assigned resources' calendars never work at the same time
//   ops: addWeek, setWeekDay, applyPreset, renameWeek, deleteWeek, addCalendar, duplicateCalendar, renameCalendar, setCalendarWeek,
//        setMain, deleteCalendar, addException, updateException, removeException, setResourceCalendar   (book -> { book } | { error })
//
// Book: { source, weeks: [{ code, name, days: 7 x [[startMin, endMin]] (Mon first) }], calendars: [{ code, name, weekCode, main,
//         exceptions: [{ code, name, from, to (ISO dates, inclusive), weekCode ('0' = non-working, else the week whose day pattern applies),
//         repeat: null | { n, unit: 'Year' | 'Month' | 'Week' | 'Day' } }] }], resources: [{ code, name, cal }], overlap }
// The working time of a day is evaluated exactly as the Spider minute CPM does (io/spider.js spiderShiftsFn: an exception replaces the day by
// the same weekday of its own week, whole days, repeats by Spider's period rule), so the day grid, the Gantt shading and the minute CPM agree.
import { readSpiderCalendarModel, spiderShiftsFn, intersectShifts, spiderToProject, spiderFingerprint, spiderResourceFingerprint, projectToSpiderJSON, reduceSpiderSource } from '../../io/spider.js';

const DAY = 86400000;
export const DAY_KEYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const iso = (ms?: any) => new Date(ms).toISOString().slice(0, 10);
const msOf = (isoDate?: any) => Date.parse(isoDate + 'T00:00:00Z');
const p2 = (n?: any) => String(n).padStart(2, '0');
const spDate = (ms?: any) => { const d = new Date(ms); return `${p2(d.getUTCMonth() + 1)}/${p2(d.getUTCDate())}/${p2(d.getUTCFullYear() % 100)}  ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:00`; };
const hm = (min?: any) => Math.floor(min / 60) + ':' + p2(min % 60);
const clone = (x?: any) => JSON.parse(JSON.stringify(x));
const num = (v?: any) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const fmtH = (h?: any) => String(+h.toFixed(4));

// ---------------------------------------------------------------- patterns
const I8 = [[480, 720], [780, 1020]];
export const PRESETS = {
  blank: { name: 'Blank', days: [[], [], [], [], [], [], []] },
  h40: { name: '40-hour work week', days: [I8, I8, I8, I8, I8, [], []] },
  h24: { name: '24 h x 7', days: Array.from({ length: 7 }, () => [[0, 1440]]) },
  monsat10: { name: 'Mon-Sat 10 h', days: [0, 1, 2, 3, 4, 5].map(() => [[480, 720], [780, 1140]]).concat([[]]) },
  friday: { name: 'Friday only', days: [[], [], [], [], I8, [], []] },
  tuefri10: { name: 'Tue-Fri 10:00-24:00', days: [[], [[600, 1440]], [[600, 1440]], [[600, 1440]], [[600, 1440]], [], []] },
};
export const dayHours = (ivals?: any) => (ivals || []).reduce((s: any, [a, b]: any) => s + Math.max(0, b - a), 0) / 60;
export const weekHours = (w?: any) => (w ? w.days.map(dayHours) : [0, 0, 0, 0, 0, 0, 0]);
export function meanWorkDay(w?: any) { const h = weekHours(w).filter((x?: any) => x > 0); return h.length ? h.reduce((a?: any, b?: any) => a + b, 0) / h.length : 0; }
export const fmtInterval = ([s, e]: any) => hm(s).padStart(5, '0') + '-' + (e === 1440 ? '24:00' : hm(e).padStart(5, '0'));
// "08:00-12:00, 13:00-17:00" -> [[480, 720], [780, 1020]]; null when unreadable or overlapping
export function parseIntervals(text?: any) {
  const out: any[] = [];
  for (const part of String(text || '').split(/[,;]+/).map((s?: any) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d{1,2})(?::(\d{2}))?\s*-\s*(\d{1,2})(?::(\d{2}))?$/);
    if (!m) return null;
    const s = +m[1] * 60 + +(m[2] || 0), e = +m[3] * 60 + +(m[4] || 0);
    if (s < 0 || e > 1440 || e <= s || +(m[2] || 0) > 59 || +(m[4] || 0) > 59) return null;
    out.push([s, e]);
  }
  out.sort((a?: any, b?: any) => a[0] - b[0]);
  for (let i = 1; i < out.length; i++) if (out[i][0] < out[i - 1][1]) return null;
  return out;
}

// ---------------------------------------------------------------- read
// the day grid only knows working weekdays: 24 h for a calendar that works every day round the clock (the built-in all7), 8 h with lunch otherwise
function gridWeek(c?: any) {
  const hpd = Number(c.hoursPerDay);
  const allDay = (c.id === 'all7' || /24/.test(c.name || '') || hpd >= 24) && c.week.every(Boolean);
  const dayIvals = () => {
    if (allDay) return [[0, 1440]];
    if (Number.isFinite(hpd) && hpd > 0 && Math.abs(hpd - 8) > 1e-6) {
      const mins = Math.min(1440, Math.round(hpd * 60));
      if (mins <= 240) return [[480, 480 + mins]];
      if (480 + mins + 60 <= 1440) return [[480, 720], [780, 780 + (mins - 240)]];
      return [[480, Math.min(1440, 480 + mins)]];
    }
    return I8.map((x?: any) => x.slice());
  };
  return c.week.map((w?: any) => (w ? dayIvals() : []));
}
function exceptionsFromGrid(c?: any, startIso?: any) {
  const out: any[] = [], d0 = msOf(startIso);
  const runs = (days?: any, weekCode?: any, label?: any) => {
    const list = [...(days || [])].sort((a?: any, b?: any) => a - b);
    for (let i = 0; i < list.length;) {
      let j = i; while (j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
      out.push({ code: label + (out.length + 1), name: weekCode === '0' ? 'Non-working' : 'Working', from: iso(d0 + list[i] * DAY), to: iso(d0 + list[j] * DAY), weekCode, repeat: null });
      i = j + 1;
    }
  };
  runs(c.exceptions, '0', 'X');
  runs(c.workExceptions, '~' + c.id, 'W');
  return out;
}
function gridResources(project?: any) {
  const x17 = (project && project.ext && project.ext.F17 && project.ext.F17.res) || {};
  return (project.resources || []).map((r?: any) => ({
    code: String(r.id),
    name: String(r.name || r.id),
    cal: String(r.cal || (x17[r.id] && x17[r.id].calendar) || ''),
  }));
}
function bookFromGrid(project?: any, startIso?: any) {
  const weeks = [{ code: '0', name: 'Blank week', days: PRESETS.blank.days.map((d?: any) => d.slice()) }], calendars: any[] = [];
  for (const [id, c] of (Object.entries(project.calendars || {}) as [string, any][])) {
    weeks.push({ code: '~' + id, name: c.name || id, days: gridWeek({ ...c, id }) });
    calendars.push({ code: id, name: c.name || id, weekCode: '~' + id, main: id === project.defaultCal, exceptions: exceptionsFromGrid({ ...c, id }, startIso) });
  }
  return { source: 'grid', weeks, calendars, resources: gridResources(project), overlap: 'default' };
}
function bookFromSpider(src?: any) {
  const m = readSpiderCalendarModel(src);
  const weeks = (Object.values(m.weeks) as any[]).map((w?: any) => ({ code: w.code, name: w.name, days: w.days.map((d?: any) => d.map((x?: any) => x.slice())) }));
  const rowOf = new Map((src.calendars || []).map((r?: any) => [String(r.Code), r]));
  const calendars = (Object.values(m.calendars) as any[]).map((c?: any) => ({
    code: c.code, name: c.name, weekCode: c.weekCode, main: c.code === m.defaultCal,
    folder: String(((rowOf.get(c.code) || {}) as any).Folder || ''), notes: String(((rowOf.get(c.code) || {}) as any).Notes || ''), // calen.txt Folder / Notes
    exceptions: c.exceptions.map((e?: any) => {
      const fin = new Date(e.fin), midnight = fin.getUTCHours() + fin.getUTCMinutes() + fin.getUTCSeconds() === 0;
      return { code: e.code, name: e.name, from: iso(e.start), to: iso(midnight && e.fin > e.start ? e.fin - DAY : e.fin), weekCode: e.weekCode, repeat: e.repeat ? { n: e.repeat.n, unit: e.repeat.unit } : null };
    }),
  }));
  const names = new Map((src.resources || []).map((r?: any) => [String(r.Code), String(r.Name || r.Code)]));
  const resources = (src.resources || []).map((r?: any) => ({ code: String(r.Code), name: names.get(String(r.Code)), cal: r.Calen ? String(r.Calen) : '' }));
  const overlap = (src.schedmate && src.schedmate.overlap) || 'default';
  const overlapCodes = (src.schedmate && Array.isArray(src.schedmate.overlapCodes)) ? src.schedmate.overlapCodes.map(String) : [...new Set(resources.map((r?: any) => r.cal).filter(Boolean))];
  return { source: 'spider', weeks, calendars, resources, overlap, overlapCodes };
}
export function readBook(project?: any, { startIso }: any = {}) {
  const start = startIso || project.startDate || '2024-07-15';
  if (project.spiderSource) return bookFromSpider(project.spiderSource);
  const ext = project.ext && project.ext.F03 && project.ext.F03.book;
  if (ext) {
    const book = { ...clone(ext), source: 'ext' };
    // a calendar the day grid gained since (the Data tab adds wd5 / all7 on demand) joins the book as the grid knows it
    const grid = bookFromGrid(project, start);
    for (const c of grid.calendars) if (!book.calendars.some((x?: any) => x.code === c.code)) { book.calendars.push(c); book.weeks.push(grid.weeks.find((w?: any) => w.code === c.weekCode)); }
    book.calendars.forEach((c?: any) => { c.main = c.code === project.defaultCal; });
    book.resources = gridResources(project);
    return book;
  }
  return bookFromGrid(project, start);
}

// ---------------------------------------------------------------- evaluate: the working intervals of one day, as the minute CPM sees it
function toModel(book?: any) {
  const weeks = { '0': { code: '0', name: 'Blank week', days: PRESETS.blank.days } };
  for (const w of book.weeks) (weeks as Record<string, any>)[w.code] = { code: w.code, name: w.name, days: w.days };
  const calendars: Record<string, any> = {};
  for (const c of book.calendars) calendars[c.code] = {
    code: c.code, name: c.name, weekCode: c.weekCode,
    exceptions: c.exceptions.map((e?: any) => ({ code: e.code, name: e.name, start: msOf(e.from), fin: msOf(e.to) + DAY, weekCode: e.weekCode || '0', repeat: e.repeat && e.repeat.n > 0 ? e.repeat : null })),
  };
  return { weeks, calendars };
}
// shiftsFor(book, code, fromMs, toMs) -> (dayMs) -> [[s, e]]
export function shiftsFor(book?: any, code?: any, fromMs?: any, toMs?: any) { return spiderShiftsFn(toModel(book), code, fromMs, toMs); }
// working minutes of `code` on each of `days` days from `fromIso` (for the editor preview and the Gantt shading strip)
export function dayStrip(book?: any, code?: any, fromIso?: any, days?: any) {
  const f = msOf(fromIso), fn = shiftsFor(book, code, f, f + days * DAY);
  return Array.from({ length: days }, (_?: any, i?: any) => { const d = f + i * DAY, s = fn(d); return { iso: iso(d), wd: (new Date(d).getUTCDay() + 6) % 7, minutes: s.reduce((a: any, [x, y]: any) => a + y - x, 0), shifts: s }; });
}

// ---------------------------------------------------------------- rows, where used, checks
export function whereUsed(project?: any, book?: any, code?: any) {
  const src = project.spiderSource;
  const isWeek = book.weeks.some((w?: any) => w.code === code) && !book.calendars.some((c?: any) => c.code === code);
  if (isWeek) {
    return { activities: [], resources: [], links: [],
      calendars: book.calendars.filter((c?: any) => c.weekCode === code).map((c?: any) => c.code),
      exceptions: book.calendars.flatMap((c?: any) => c.exceptions.filter((e?: any) => e.weekCode === code).map((e?: any) => c.code + ':' + e.code)) };
  }
  const main = book.calendars.find((c?: any) => c.main);
  const activities = src
    ? (src.activities || []).filter((r?: any) => (String(r.Calen || '') || (main && main.code)) === code).map((r?: any) => String(r.Code))
    : (project.activities || []).filter((a?: any) => (a.cal || project.defaultCal) === code).map((a?: any) => a.id);
  const resources = book.resources.filter((r?: any) => r.cal === code).map((r?: any) => r.code);
  const links = src ? (src.links || []).filter((l?: any) => String(l.Calen || '') === code).map((l?: any) => l.PredCode + '>' + l.SuccCode) : [];
  return { activities, resources, links, calendars: [], exceptions: [] };
}
export function calendarRows(project?: any, book?: any) {
  return book.calendars.map((c?: any) => {
    const w = book.weeks.find((x?: any) => x.code === c.weekCode);
    const u = whereUsed(project, book, c.code);
    return { code: c.code, name: c.name, main: !!c.main, mean: meanWorkDay(w), weekCode: c.weekCode, weekName: w ? w.name : '?', hours: weekHours(w), exceptions: c.exceptions.length,
      used: { activities: u.activities.length, resources: u.resources.length, links: u.links.length } };
  });
}
// SP-05-61: a team activity works when its calendar AND every assigned resource's calendar are open; a pair that never overlaps aborts
export function overlapProblems(project?: any, book?: any, { startIso, weeks = 8 }: any = {}) {
  const src = project.spiderSource;
  if (!src || book.overlap === 'activity') return [];
  const listed = book.overlap === 'code' ? new Set(book.overlapCodes || []) : null; // 'by code': only listed resource calendars join the intersection
  const start = msOf(startIso || project.startDate || '2024-01-01'), end = start + weeks * 7 * DAY;
  const main = (book.calendars.find((c?: any) => c.main) || {}).code;
  const resCal = new Map(book.resources.filter((r?: any) => r.cal).map((r?: any) => [r.code, r.cal]));
  const fns = new Map<any, any>(), fn = (c?: any) => { if (!fns.has(c)) fns.set(c, shiftsFor(book, c, start, end)); return fns.get(c); };
  const known = new Set(book.calendars.map((c?: any) => c.code));
  const byAct = new Map<any, any>();
  for (const a of src.assigns || []) { const l = byAct.get(String(a.OperCode)) || []; l.push(String(a.ResCode)); byAct.set(String(a.OperCode), l); }
  const out: any[] = [];
  for (const r of src.activities || []) {
    const ac = known.has(String(r.Calen || '')) ? String(r.Calen) : main;
    for (const rc of [...new Set(byAct.get(String(r.Code)) || [])]) {
      const cc = resCal.get(rc); if (!cc || cc === ac || !known.has(cc) || (listed && !listed.has(cc))) continue;
      let common = 0;
      for (let d = start; d < end && !common; d += DAY) common = intersectShifts(fn(ac)(d), fn(cc)(d)).length;
      if (!common) out.push({ activity: String(r.Code), name: String(r.Name || r.Code), resource: rc, actCal: ac, resCal: cc });
    }
  }
  return out;
}

// ---------------------------------------------------------------- edit operations (book -> { book } | { error })
const nextCode = (taken?: any, prefix?: any) => { let i = 1; while (taken.has(prefix + i)) i++; return prefix + i; };
const W = (b?: any, code?: any) => b.weeks.find((w?: any) => w.code === code);
const C = (b?: any, code?: any) => b.calendars.find((c?: any) => c.code === code);
const edit = (book?: any, fn?: any) => { const b = clone(book); const err = fn(b); return err ? { error: err } : { book: b }; };

export const addWeek = (book?: any, { name, preset = 'h40', code }: any = {}) => edit(book, (b?: any) => {
  const c = code || nextCode(new Set(b.weeks.map((w?: any) => w.code)), 'WK');
  if (W(b, c)) return 'week ' + c + ' exists';
  b.weeks.push({ code: c, name: name || (PRESETS as Record<string, any>)[preset].name, days: clone((PRESETS as Record<string, any>)[preset].days) });
});
export const setWeekDay = (book?: any, code?: any, wd?: any, intervals?: any) => edit(book, (b?: any) => {
  const w = W(b, code); if (!w) return 'no week ' + code;
  if (code === '0') return 'the blank week cannot be edited';
  if (!Array.isArray(intervals)) return 'unreadable intervals';
  w.days[wd] = intervals.map((x?: any) => x.slice());
});
export const applyPreset = (book?: any, code?: any, preset?: any) => edit(book, (b?: any) => {
  const w = W(b, code); if (!w) return 'no week ' + code;
  if (code === '0') return 'the blank week cannot be edited';
  if (!(PRESETS as Record<string, any>)[preset]) return 'no preset ' + preset;
  w.days = clone((PRESETS as Record<string, any>)[preset].days);
});
export const renameWeek = (book?: any, code?: any, name?: any) => edit(book, (b?: any) => { const w = W(b, code); if (!w) return 'no week ' + code; w.name = String(name || '').trim() || w.name; });
export const deleteWeek = (book?: any, code?: any) => edit(book, (b?: any) => {
  if (code === '0') return 'the blank week cannot be deleted';
  const users = b.calendars.filter((c?: any) => c.weekCode === code || c.exceptions.some((e?: any) => e.weekCode === code)).map((c?: any) => c.code);
  if (users.length) return 'week ' + code + ' is used by ' + users.join(', ');
  b.weeks = b.weeks.filter((w?: any) => w.code !== code);
});
export const addCalendar = (book?: any, { code, name, preset = 'h40' }: any = {}) => edit(book, (b?: any) => {
  const taken = new Set(b.calendars.map((c?: any) => c.code));
  const c = String(code || '').trim() || nextCode(taken, 'CAL');
  if (taken.has(c)) return 'calendar ' + c + ' exists';
  if (!/^[\w.~-]{1,24}$/.test(c)) return 'a code is 1-24 letters, digits, . _ - ~';
  const wc = nextCode(new Set(b.weeks.map((w?: any) => w.code)), 'WK');
  b.weeks.push({ code: wc, name: (name || c) + ' week', days: clone((PRESETS as Record<string, any>)[preset].days) });
  b.calendars.push({ code: c, name: name || c, weekCode: wc, main: false, exceptions: [] });
});
export const duplicateCalendar = (book?: any, code?: any) => edit(book, (b?: any) => {
  const src = C(b, code); if (!src) return 'no calendar ' + code;
  const c = nextCode(new Set(b.calendars.map((x?: any) => x.code)), code + '_');
  const w = W(b, src.weekCode), wc = nextCode(new Set(b.weeks.map((x?: any) => x.code)), 'WK');
  b.weeks.push({ code: wc, name: (w ? w.name : src.name) + ' (copy)', days: clone(w ? w.days : PRESETS.blank.days) });
  b.calendars.push({ ...clone(src), code: c, name: src.name + ' (copy)', weekCode: wc, main: false });
});
export const renameCalendar = (book?: any, code?: any, name?: any) => edit(book, (b?: any) => { const c = C(b, code); if (!c) return 'no calendar ' + code; c.name = String(name || '').trim() || c.name; });
/** folder (a group name, up to 120 characters) and notes (free text) of a calendar: Spider's Folder / Notes columns */
export const setCalendarMeta = (book: any, code: any, { folder, notes }: any) => edit(book, (b?: any) => {
  const c = C(b, code); if (!c) return 'no calendar ' + code;
  if (folder !== undefined) { const f = String(folder).trim(); if (f.length > 120) return 'a folder name is up to 120 characters'; c.folder = f; }
  if (notes !== undefined) c.notes = String(notes);
});
export const setCalendarWeek = (book?: any, code?: any, weekCode?: any) => edit(book, (b?: any) => { const c = C(b, code); if (!c) return 'no calendar ' + code; if (!W(b, weekCode) && weekCode !== '0') return 'no week ' + weekCode; c.weekCode = weekCode; });
export const setMain = (book?: any, code?: any) => edit(book, (b?: any) => { if (!C(b, code)) return 'no calendar ' + code; b.calendars.forEach((c?: any) => { c.main = c.code === code; }); });
// rule 'code' (by calendar code): `codes` = the calendar codes whose resources join the intersection (default: every resource calendar in use)
export const setOverlap = (book?: any, rule?: any, codes?: any) => edit(book, (b?: any) => {
  if (!['default', 'activity', 'code'].includes(rule)) return 'overlap rule: default | activity | code';
  if (codes) { const bad = codes.find((c?: any) => !b.calendars.some((x?: any) => x.code === c)); if (bad) return 'no calendar ' + bad; b.overlapCodes = [...codes]; }
  b.overlap = rule;
});
export const deleteCalendar = (book?: any, code?: any, project?: any) => edit(book, (b?: any) => {
  const c = C(b, code); if (!c) return 'no calendar ' + code;
  if (c.main) return 'the main calendar cannot be deleted';
  const u = whereUsed(project, book, code), n = u.activities.length + u.resources.length + u.links.length;
  if (n) return 'calendar ' + code + ' is used by ' + [u.activities.length && u.activities.length + ' activities', u.resources.length && u.resources.length + ' resources', u.links.length && u.links.length + ' links'].filter(Boolean).join(', ');
  b.calendars = b.calendars.filter((x?: any) => x.code !== code);
  // its own week goes with it when nothing else uses it
  if (c.weekCode !== '0' && !b.calendars.some((x?: any) => x.weekCode === c.weekCode || x.exceptions.some((e?: any) => e.weekCode === c.weekCode))) b.weeks = b.weeks.filter((w?: any) => w.code !== c.weekCode);
});
const validIso = (s?: any) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(msOf(s));
const checkExc = (b?: any, e?: any) => {
  if (!validIso(e.from) || !validIso(e.to)) return 'dates are YYYY-MM-DD';
  if (msOf(e.to) < msOf(e.from)) return 'the last day is before the first';
  if (e.weekCode !== '0' && !W(b, e.weekCode)) return 'no week ' + e.weekCode;
  if (e.repeat && !(['Year', 'Month', 'Week', 'Day'].includes(e.repeat.unit) && e.repeat.n >= 1)) return 'repeat: every n Year | Month | Week | Day';
  return null;
};
// a working exception with its own hours gets a week holding those intervals on every day (Spider: an exception points at a week)
export function weekForHours(book?: any, intervals?: any) {
  const same = book.weeks.find((w?: any) => w.code !== '0' && w.days.every((d?: any) => JSON.stringify(d) === JSON.stringify(intervals)));
  if (same) return { book, weekCode: same.code };
  const b = clone(book), code = nextCode(new Set(b.weeks.map((w?: any) => w.code)), 'EXW');
  b.weeks.push({ code, name: 'Exception ' + intervals.map(fmtInterval).join(' '), days: Array.from({ length: 7 }, () => intervals.map((x?: any) => x.slice())) });
  return { book: b, weekCode: code };
}
export const addException = (book?: any, calCode?: any, e?: any) => edit(book, (b?: any) => {
  const c = C(b, calCode); if (!c) return 'no calendar ' + calCode;
  const x = { code: e.code || nextCode(new Set(b.calendars.flatMap((k?: any) => k.exceptions.map((y?: any) => y.code))), 'X'), name: String(e.name || (e.weekCode === '0' ? 'Holiday' : 'Working day')), from: e.from, to: e.to || e.from, weekCode: e.weekCode || '0', repeat: e.repeat || null };
  const err = checkExc(b, x); if (err) return err;
  c.exceptions.push(x);
  c.exceptions.sort((p?: any, q?: any) => (p.from < q.from ? -1 : p.from > q.from ? 1 : 0));
});
export const updateException = (book?: any, calCode?: any, excCode?: any, patch?: any) => edit(book, (b?: any) => {
  const c = C(b, calCode); if (!c) return 'no calendar ' + calCode;
  const i = c.exceptions.findIndex((e?: any) => e.code === excCode); if (i < 0) return 'no exception ' + excCode;
  const x = { ...c.exceptions[i], ...patch };
  const err = checkExc(b, x); if (err) return err;
  c.exceptions[i] = x;
});
export const removeException = (book?: any, calCode?: any, excCode?: any) => edit(book, (b?: any) => {
  const c = C(b, calCode); if (!c) return 'no calendar ' + calCode;
  if (!c.exceptions.some((e?: any) => e.code === excCode)) return 'no exception ' + excCode;
  c.exceptions = c.exceptions.filter((e?: any) => e.code !== excCode);
});
export const setResourceCalendar = (book?: any, resCode?: any, calCode?: any) => edit(book, (b?: any) => {
  const r = b.resources.find((x?: any) => x.code === resCode); if (!r) return 'no resource ' + resCode;
  if (calCode && !C(b, calCode)) return 'no calendar ' + calCode;
  r.cal = calCode || '';
});

// ---------------------------------------------------------------- write
// the day-grid calendar of `code`: weekdays from its week, every day of the horizon evaluated like the minute CPM
export function gridCalendar(E: any, book: any, code: any, { startIso, horizon }: any) {
  const c = C(book, code), w = c && (W(book, c.weekCode) || PRESETS.blank);
  const week = (w ? w.days : PRESETS.blank.days).map((d?: any) => dayHours(d) > 0);
  const d0 = msOf(startIso), day0 = (new Date(d0).getUTCDay() + 6) % 7;
  const fn = shiftsFor(book, code, d0 - DAY, d0 + (horizon + 2) * DAY);
  const nonWorkDays: any[] = [], workDays: any[] = [];
  for (let t = 0; t <= horizon + 1; t++) {
    const works = fn(d0 + t * DAY).length > 0, base = week[(day0 + t) % 7];
    if (base && !works) nonWorkDays.push(t); else if (!base && works) workDays.push(t);
  }
  const cal = E.makeCalendar(code, c ? c.name : code, week, day0, horizon, { nonWorkDays, workDays });
  const hpd = meanWorkDay(w);
  if (hpd > 0) cal.hoursPerDay = Math.round(hpd * 10000) / 10000;
  return cal;
}
function spiderTables(book?: any, src?: any) {
  const out = clone(src);
  const oldWeek = new Map((src.weeks || []).map((w?: any) => [String(w.Code), w])), oldCal = new Map((src.calendars || []).map((c?: any) => [String(c.Code), c]));
  const hoursCols = (w?: any) => { const o: Record<string, any> = {}; weekHours(w).forEach((h?: any, i?: any) => { o[DAY_KEYS[i]] = h > 0 ? fmtH(h) : ''; }); return o; };
  const counts = (w?: any) => { const h = weekHours(w), wd = h.filter((x?: any) => x > 0).length, tot = h.reduce((a?: any, x?: any) => a + x, 0); return { MeanWorkDay: fmtH(meanWorkDay(w)), WorkDays: String(wd), WorkHours: fmtH(tot) }; };
  out.weeks = book.weeks.map((w?: any) => ({ ...(oldWeek.get(w.code) || {}), Code: w.code, Name: w.name, ...hoursCols(w), ...counts(w) }));
  out.days = book.weeks.flatMap((w?: any) => w.days.flatMap((ivals?: any, i?: any) => ivals.map(([s, e]: any) => ({ WeekCode: w.code, DayNumber: String(i === 6 ? 1 : i + 2), Start: hm(s), Fin: e === 1440 ? '24:00' : hm(e) }))));
  out.calendars = book.calendars.map((c?: any) => {
    const w = W(book, c.weekCode) || PRESETS.blank, row = { ...(oldCal.get(c.code) || {}) };
    delete (row as any).ContentCodes; // the relation is written once, in calendarsExcepts
    const meta: Record<string, any> = {}; for (const [k, v] of [['Folder', c.folder], ['Notes', c.notes]]) if (v || k in row) meta[k] = v || ''; // written when set, or to clear one the file had
    return { ...row, Code: c.code, Name: c.name, WeekCode: c.weekCode, WeekName: w.name || '', ...hoursCols(w), ...counts(w), ...meta, Main: c.main ? 'Main' : 'No' };
  });
  const risk = (src.excepts || []).filter((e?: any) => String(e.f_IsRisk || '').toLowerCase() === 'yes'); // risk exceptions are not working time: kept as they were
  out.excepts = [...risk, ...book.calendars.flatMap((c?: any) => c.exceptions.map((e?: any) => ({
    Code: e.code, Name: e.name, Start: spDate(msOf(e.from)), Fin: spDate(msOf(e.to) + DAY), WeekCode: e.weekCode || '0',
    ...(e.repeat ? { f_ExPeriod: String(e.repeat.n), f_ExPeriodUnit: e.repeat.unit } : {}),
  })))];
  const riskRel = (src.calendarsExcepts || []).filter((r?: any) => risk.some((e?: any) => String(e.Code) === String(r.Except)));
  out.calendarsExcepts = [...riskRel, ...book.calendars.flatMap((c?: any) => c.exceptions.map((e?: any) => ({ Except: e.code, Calen: c.code })))];
  const resCal = new Map(book.resources.map((r?: any) => [r.code, r.cal]));
  out.resources = (src.resources || []).map((r?: any) => { const cal = resCal.get(String(r.Code)); const o = { ...r }; if (cal) o.Calen = cal; else delete o.Calen; return o; });
  const main = book.calendars.find((c?: any) => c.main);
  if (main) { if (Array.isArray(out.obsCont) && out.obsCont[0]) out.obsCont = [{ ...out.obsCont[0], Calen: main.code }, ...out.obsCont.slice(1)]; else out.obsCont = [{ Calen: main.code }]; }
  if (book.overlap && book.overlap !== 'default') out.schedmate = { ...(out.schedmate || {}), overlap: book.overlap, ...(book.overlap === 'code' ? { overlapCodes: [...(book.overlapCodes || [])] } : {}) }; else if (out.schedmate) { delete out.schedmate.overlap; delete out.schedmate.overlapCodes; if (!Object.keys(out.schedmate).length) delete out.schedmate; }
  return out;
}
const linkKey = (p?: any) => p.id + '|' + (p.type || 'FS');
export function writeBook(project?: any, book?: any, { E, startIso }: any = {}) {
  const start = startIso || project.startDate || '2024-07-15';
  const main = book.calendars.find((c?: any) => c.main) || book.calendars[0];
  if (!main) return { error: 'a project needs one calendar' };
  const horizon = project.horizon || 400;
  const calendars: Record<string, any> = {};
  for (const c of book.calendars) calendars[c.code] = gridCalendar(E, book, c.code, { startIso: start, horizon });
  let out = { ...project, calendars, defaultCal: main.code };
  // an activity on a calendar that no longer exists falls back to the main calendar (deleteCalendar refuses a used one; this is the guard)
  out.activities = project.activities.map((a?: any) => (a.cal && !calendars[a.cal] ? { ...a, cal: main.code } : a));
  if (project.spiderSource) {
    const src = spiderTables(book, project.spiderSource);
    // durations and lags are hours in Spider: a changed mean work day changes the day-grid durations the source describes (spiderToProject rule)
    const base = spiderToProject(src).project, byId = new Map(base.activities.map((a?: any) => [a.id, a]));
    out.activities = out.activities.map((a?: any) => {
      const b = byId.get(a.id); if (!b) return a;
      const preds = (a.preds || []).map((p?: any) => { const q = (b.preds || []).find((x?: any) => linkKey(x) === linkKey(p)); return q && q.lag !== (p.lag || 0) ? { ...p, lag: q.lag } : p; });
      return b.dur !== a.dur || preds.some((p?: any, i?: any) => p !== a.preds[i]) ? { ...a, dur: b.dur, preds } : a;
    });
    out.spiderSource = src;
    // what the source describes is exactly this day grid again: the fingerprints follow (no stale notice for a calendar edit)
    const wasLive = project.spiderFp === spiderFingerprint(project);
    if (wasLive) out.spiderFp = spiderFingerprint(out);
    if (project.spiderFpR === spiderResourceFingerprint(project)) out.spiderFpR = spiderResourceFingerprint(out);
  } else {
    const resCal = new Map((book.resources || []).map((r?: any) => [r.code, r.cal && calendars[r.cal] ? r.cal : '']));
    out.resources = (project.resources || []).map((r?: any) => {
      const cal = resCal.has(r.id) ? resCal.get(r.id) : (r.cal && calendars[r.cal] ? r.cal : '');
      const nr = { ...r };
      if (cal) nr.cal = cal; else delete nr.cal;
      return nr;
    });
    const x17 = clone((project.ext && project.ext.F17) || { v: 1 });
    const x17Res = { ...(x17.res || {}) };
    for (const [rid, cal] of resCal) {
      const e = { ...(x17Res[(rid as any)] || {}) };
      if (cal) e.calendar = cal; else delete e.calendar;
      if (Object.keys(e).length) x17Res[(rid as any)] = e; else delete x17Res[(rid as any)];
    }
    if (Object.keys(x17Res).length) x17.res = x17Res; else delete x17.res;
    const keep = { weeks: book.weeks, calendars: book.calendars, resources: book.resources || [], overlap: 'default' };
    out.ext = { ...(project.ext || {}), F03: { ...((project.ext || {}).F03 || {}), book: clone(keep) }, F17: x17 };
  }
  return { project: out };
}

// A day-grid project gets a Spider source that carries its calendar book (weeks with intervals, exceptions), so the minute CPM can run on
// it (the Spider calculation profile). Durations and lags become hours of the activity / link calendar's mean work day, which is what the
// importer turns back into the same days: spiderToProject(source) describes this exact day grid (the fingerprints are stamped).
export function buildSpiderModel(project?: any, book?: any, { startIso }: any = {}) {
  const start = startIso || project.startDate || '2024-07-15';
  const sp = JSON.parse(projectToSpiderJSON(project, null, { day0: start, hoursPerDay: 8, bom: false }).replace(/^﻿/, ''));
  const tables = spiderTables(book, { ...sp, resources: sp.resources || [] });
  Object.assign(sp, { weeks: tables.weeks, days: tables.days, calendars: tables.calendars, excepts: tables.excepts, calendarsExcepts: tables.calendarsExcepts });
  const hpd = new Map(book.calendars.map((c?: any) => [c.code, meanWorkDay(W(book, c.weekCode)) || 8]));
  const main = (book.calendars.find((c?: any) => c.main) || book.calendars[0]).code;
  const calOf = new Map(project.activities.map((a?: any) => [a.id, a.cal || main]));
  for (const r of sp.activities) {
    const a = project.activities.find((x?: any) => x.id === r.Code); if (!a) continue;
    const h = Number(hpd.get(calOf.get(a.id))) || 8;
    if (a.dur > 0) { r.DurPlan = fmtH(a.dur * h); r.DurPlanD = String(a.dur); r.VolPlan = r.DurPlan; }
    for (const k of ['Start', 'Fin', 'AsapStart', 'AsapFin', 'AlapStart', 'AlapFin', 'Reserv', 'ReservD']) delete r[k]; // the day grid's own dates are not Spider's
  }
  for (const l of sp.links) { const p = project.activities.find((x?: any) => x.id === l.SuccCode).preds.find((q?: any) => q.id === l.PredCode && (q.type || 'FS') === (({ 'Finish-Start': 'FS', 'Start-Start': 'SS', 'Finish-Finish': 'FF', 'Start-Finish': 'SF' }) as Record<string, any>)[l.TypeSF]); l.Calen = calOf.get(l.PredCode); if (p && p.lag) l.Lag = fmtH(p.lag * (Number(hpd.get(l.Calen)) || 8)); }
  for (const r of sp.resources || []) delete r.Calen; // the day grid has no resource calendars
  for (const a of sp.assigns || []) for (const k of ['Start', 'Fin']) delete a[k];
  sp.obsCont = [{ Code: 'P', Name: project.name || 'Project', Calen: main, AsapStart: spDate(msOf(start)) }];
  const src = reduceSpiderSource(sp);
  if (!src) return { error: 'the project is too large to carry a Spider source' };
  const out = { ...project, spiderSource: src };
  out.spiderFp = spiderFingerprint(out); out.spiderFpR = spiderResourceFingerprint(out);
  return { project: out };
}

// "what changed" for the commit label
export function bookDiff(a?: any, b?: any) {
  const out: any[] = [];
  const ka = new Map(a.calendars.map((c?: any) => [c.code, JSON.stringify(c)])), kb = new Map(b.calendars.map((c?: any) => [c.code, JSON.stringify(c)]));
  for (const k of kb.keys()) if (!ka.has(k)) out.push('+' + k); else if (ka.get(k) !== kb.get(k)) out.push(k);
  for (const k of ka.keys()) if (!kb.has(k)) out.push('-' + k);
  const wa = new Map(a.weeks.map((w?: any) => [w.code, JSON.stringify(w)]));
  for (const w of b.weeks) if (wa.has(w.code) && wa.get(w.code) !== JSON.stringify(w)) out.push('week ' + w.code);
  if (JSON.stringify(a.resources) !== JSON.stringify(b.resources)) out.push('resource calendars');
  if (a.overlap !== b.overlap) out.push('overlap ' + b.overlap);
  else if (b.overlap === 'code' && JSON.stringify(a.overlapCodes) !== JSON.stringify(b.overlapCodes)) out.push('overlap codes');
  return out;
}
export { iso as isoOf, msOf };
