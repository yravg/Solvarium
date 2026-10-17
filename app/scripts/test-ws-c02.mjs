// Cluster c02 (calendars, activity types, links, structure, switches, interruptions): the pure logic behind the F03 F04 F15 F21 F61 F69
// windows. Synthetic Spider JSON (scripts/spider-synth.mjs: 2024-01-01 is a Monday; CAL = Mon-Fri 08-12 + 13-17, RC = Mon-Fri 08-16,
// C24 = round the clock) and the Riverside demo; every moment below is hand-computed in the comment next to it and checked against
// the Spider minute CPM the app runs (analysis/parity/api.js spiderAnalysis) or the day-grid engine. No client data.
//
// Usage: npm run test:ws-c02
import * as E from '../src/engine/engine.js';
import * as GB from '../src/workspace/logic/ganttBranch.js';
import * as SP from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { syncSpiderSource } from '../src/io/spiderEdit.js';
import { serializeProject, reviveProject } from '../src/projects/store.js';
import { build, act, link, sd, iso } from './spider-synth.mjs';
import * as CB from '../src/workspace/logic/calendarBook.js';
import * as CC from '../src/workspace/logic/c02common.js';
import * as AT from '../src/workspace/logic/activityTypes.js';
import * as LK from '../src/workspace/logic/links.js';
import * as ST from '../src/workspace/logic/structures.js';
import * as SW from '../src/workspace/logic/switches.js';
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import * as IN from '../src/workspace/logic/interruptions.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const spider = (spj) => SP.spiderToProject(spj).project;
const finOf = (p, code) => { const a = spiderAnalysis(p); if (!a || !a.ok) return a ? a.error : 'no source'; return iso(code ? a.byCode.get(code).EF : a.finish); };
const must = (r) => { if (r.error) throw new Error(r.error); return r.book; };
const write = (p, book) => { const r = CB.writeBook(p, book, { E }); if (r.error) throw new Error(r.error); return r.project; };
// the app's commit path: the edited project passes through the Spider sync (state/workspace.js wsCommit -> spiderSyncEdit)
const commit = (p) => (p.spiderSource ? syncSpiderSource(p).project : p);

// ================================================================ F03 Calendars
const calFile = (acts = [act('A', 48)], links = [], over = {}) => build({ acts, links, over });

t('F03 book from a Spider source: weeks with intervals, calendars on a week, main calendar, resources', () => {
  const p = spider(calFile());
  const b = CB.readBook(p);
  eq(b.source, 'spider', 'read from project.spiderSource');
  const cal = b.calendars.find(c => c.code === 'CAL');
  ok(cal && cal.main && cal.weekCode === 'W5', 'CAL is the main calendar on week W5');
  eq(JSON.stringify(b.weeks.find(w => w.code === 'W5').days[0]), '[[480,720],[780,1020]]', 'W5 Monday = 08:00-12:00 + 13:00-17:00');
  eq(CB.meanWorkDay(b.weeks.find(w => w.code === 'W5')), 8, 'mean work day 8 h');
  eq(JSON.stringify(b.weeks.find(w => w.code === 'W24').days[6]), '[[0,1440]]', 'W24 Sunday = 00:00-24:00');
  eq(b.resources.map(r => r.code + ':' + r.cal).join(' '), 'R1:RC R2:CAL R3:', 'resource calendars (R3 has none)');
  const rows = CB.calendarRows(p, b);
  const r = rows.find(x => x.code === 'CAL');
  eq(r.hours.join(' '), '8 8 8 8 8 0 0', 'table row: hours Mon..Sun');
  eq(r.used.activities + '/' + r.used.resources, '1/1', 'CAL used by activity A and resource R2');
});

t('F03 holiday exception moves the work past the date (minute CPM and day grid agree)', () => {
  const p = spider(calFile());
  eq(finOf(p, 'A'), '2024-01-08 17:00', 'A 48 h from Mon 1 Jan 08:00: Mon-Fri 40 h, Mon 8 Jan 8 h -> 17:00');
  const b = must(CB.addException(CB.readBook(p), 'CAL', { name: 'Holiday', from: '2024-01-03', weekCode: '0' }));
  const q = commit(write(p, b));
  eq(finOf(q, 'A'), '2024-01-09 17:00', 'holiday Wed 3 Jan: Mon, Tue, Thu, Fri 32 h + Mon 8 + Tue 8 -> Tue 9 Jan 17:00');
  eq(q.calendars.CAL.isWork[2], 0, 'the day grid knows the holiday (day 2 = 3 Jan)');
  eq(q.calendars.CAL.isWork[3], 1, 'Thursday works');
  ok(!spiderAnalysis(q).stale, 'the Spider view stays live (no stale notice for a calendar edit)');
  const ex = q.spiderSource.excepts.find(e => e.Name === 'Holiday');
  eq(ex.Start + ' | ' + ex.Fin + ' | ' + ex.WeekCode, '01/03/24  00:00:00 | 01/04/24  00:00:00 | 0', 'Spider exception row: Start, exclusive Fin, blank week');
  ok(q.spiderSource.calendarsExcepts.some(r => r.Except === ex.Code && r.Calen === 'CAL'), 'linked to CAL in calendarsExcepts');
  eq(p.spiderSource.excepts.length, 0, 'the input project is not mutated');
  const back = CB.readBook(q).calendars.find(c => c.code === 'CAL').exceptions;
  eq(back.map(e => e.from + '..' + e.to + ' ' + e.weekCode).join(), '2024-01-03..2024-01-03 0', 'reads back as the same one-day exception');
});

t('F03 yearly recurrence, working exception with its own hours, week edits', () => {
  const p = spider(calFile());
  const yearly = commit(write(p, must(CB.addException(CB.readBook(p), 'CAL', { from: '2023-01-03', weekCode: '0', repeat: { n: 1, unit: 'Year' } }))));
  eq(finOf(yearly, 'A'), '2024-01-09 17:00', 'a holiday on 3 Jan 2023 repeating yearly removes 3 Jan 2024 too');
  const wk = CB.weekForHours(CB.readBook(p), CB.parseIntervals('08:00-12:00'));
  const sat = commit(write(p, must(CB.addException(wk.book, 'CAL', { name: 'Catch-up Saturday', from: '2024-01-06', weekCode: wk.weekCode }))));
  eq(finOf(sat, 'A'), '2024-01-08 12:00', 'Saturday 6 Jan worked 08-12: Mon-Fri 40 + Sat 4 + Mon 4 -> Mon 8 Jan 12:00');
  eq(sat.calendars.CAL.isWork[5], 1, 'the day grid works that Saturday (a working exception)');
  const sat2 = commit(write(p, must(CB.setWeekDay(CB.readBook(p), 'W5', 5, CB.parseIntervals('8:00-12:00')))));
  eq(finOf(sat2, 'A'), '2024-01-08 12:00', 'the same through the week: every Saturday 08-12');
  eq(sat2.spiderSource.weeks.find(w => w.Code === 'W5').Sat, '4', 'week row: Saturday 4 h');
  ok(sat2.spiderSource.days.some(d => d.WeekCode === 'W5' && d.DayNumber === '7' && d.Start === '8:00' && d.Fin === '12:00'), 'days row: DayNumber 7 (Saturday) 8:00-12:00');
});

t('F03 a longer day changes the mean work day: hours stay, day-grid durations follow (Spider DurPlan is hours)', () => {
  const p = spider(calFile());
  eq(p.activities.find(a => a.id === 'A').dur, 6, 'A 48 h = 6 days of 8 h');
  const b = must(CB.applyPreset(CB.readBook(p), 'W5', 'monsat10'));
  const q = commit(write(p, b));
  eq(finOf(q, 'A'), '2024-01-05 17:00', 'Mon-Thu 40 h (10 h days), Fri 08-12 + 13-17 = 8 h -> Fri 5 Jan 17:00');
  eq(q.spiderSource.calendars.find(c => c.Code === 'CAL').MeanWorkDay, '10', 'calendar row MeanWorkDay 10');
  eq(q.activities.find(a => a.id === 'A').dur, 5, 'day grid: 48 h / 10 h = 4.8 -> 5 days (the importer rounding)');
  ok(!spiderAnalysis(q).stale, 'still live');
  eq(syncSpiderSource(q).changed, false, 'a later sync finds nothing to carry over (the source describes the day grid)');
});

t('F03 24-hour and odd patterns to the minute', () => {
  const spj = calFile([act('A', 48), act('B', 30, { Calen: 'C24' }), act('T', 30, { Calen: 'TF' })]);
  spj.weeks.push({ Code: 'WT', Name: 'TF week', Mon: '8', Tue: '8', Wed: '8', Thu: '8', Fri: '8', MeanWorkDay: '8' });
  spj.days.push(...[2, 3, 4, 5, 6].flatMap(n => [{ WeekCode: 'WT', DayNumber: String(n), Start: '8:00', Fin: '12:00' }, { WeekCode: 'WT', DayNumber: String(n), Start: '13:00', Fin: '17:00' }]));
  spj.calendars.push({ Code: 'TF', Name: 'Late shift', WeekCode: 'WT', MeanWorkDay: '8', Mon: '8', Tue: '8', Wed: '8', Thu: '8', Fri: '8' });
  const p = spider(spj);
  eq(finOf(p, 'B'), '2024-01-02 14:00', 'B 30 h round the clock from Mon 08:00 -> Tue 14:00');
  eq(finOf(p, 'T'), '2024-01-04 15:00', 'T 30 h on 8 h days: Mon-Wed 24 h, Thu 08-12 + 13-15 -> Thu 15:00');
  const late = commit(write(p, must(CB.applyPreset(CB.readBook(p), 'WT', 'tuefri10'))));
  // 30 h on Tue-Fri 10:00-24:00 from Mon 08:00: Tue 14 h, Wed 14 h = 28 h, Thu 10:00 + 2 h -> Thu 4 Jan 12:00 (the hours are kept, only the pattern moved)
  eq(finOf(late, 'T'), '2024-01-04 12:00', 'Tue-Fri 10:00-24:00: Tue 14 + Wed 14 + Thu 2 -> Thu 12:00');
  eq(late.spiderSource.activities.find(r => r.Code === 'T').DurPlan, '30', 'DurPlan stays 30 h (fractional hours are never rounded by a calendar edit)');
  eq(late.activities.find(a => a.id === 'T').dur, 2, 'day grid: 30 h / 14 h = 2.1 -> 2 days');
  const fri = commit(write(late, must(CB.applyPreset(CB.readBook(late), 'WT', 'friday'))));
  // 30 h on Friday 08-12 + 13-17 only: Fri 5 Jan 8, 12 Jan 8, 19 Jan 8 = 24 h, Fri 26 Jan 08-12 4 h + 13-15 2 h -> 15:00
  eq(finOf(fri, 'T'), '2024-01-26 15:00', 'Friday only: 8 h a week -> Fri 26 Jan 15:00');
});

t('F03 resource calendars: the team works when the activity AND its resources work; incompatible pair is reported', () => {
  const p = spider(calFile([act('A', 16)], [], { assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100' }] }));
  // CAL (8-12, 13-17) AND RC (8-16) = 8-12 + 13-16 = 7 h a day: Mon 7, Tue 7, Wed 08-10 -> Wed 3 Jan 10:00
  eq(finOf(p, 'A'), '2024-01-03 10:00', 'effective calendar 7 h a day');
  const b = must(CB.setResourceCalendar(CB.readBook(p), 'R1', 'C24'));
  const q = commit(write(p, b));
  eq(q.spiderSource.resources.find(r => r.Code === 'R1').Calen, 'C24', 'resource row Calen written');
  eq(finOf(q, 'A'), '2024-01-02 17:00', 'R1 round the clock: CAL alone limits, 16 h -> Tue 17:00');
  let b2 = must(CB.addCalendar(CB.readBook(p), { code: 'SAT', name: 'Saturday only', preset: 'blank' }));
  b2 = must(CB.setWeekDay(b2, b2.calendars.find(c => c.code === 'SAT').weekCode, 5, [[480, 960]]));
  b2 = must(CB.setResourceCalendar(b2, 'R1', 'SAT'));
  const probs = CB.overlapProblems(p, b2, { startIso: '2024-01-01' });
  eq(probs.map(x => x.activity + '/' + x.resource + ' ' + x.actCal + '&' + x.resCal).join(), 'A/R1 CAL&SAT', 'A (CAL, weekdays) and R1 (Saturday only) never overlap: reported');
  eq(CB.overlapProblems(p, must(CB.setOverlap(b2, 'activity')), { startIso: '2024-01-01' }).length, 0, 'overlap rule "activity": the activity calendar alone, nothing to report');
  // the overlap rule reaches the Spider minute CPM (network.js networkFromSpider reads source.schedmate.overlap)
  const act1 = commit(write(p, must(CB.setOverlap(CB.readBook(p), 'activity'))));
  eq(act1.spiderSource.schedmate && act1.spiderSource.schedmate.overlap, 'activity', 'the rule is kept on the source');
  eq(finOf(act1, 'A'), '2024-01-02 17:00', 'overlap "activity": A on CAL alone (R1 on RC ignored) -> Tue 17:00');
  const def = commit(write(act1, must(CB.setOverlap(CB.readBook(act1), 'default'))));
  eq(finOf(def, 'A'), '2024-01-03 10:00', 'back to "default" (intersection): Wed 10:00 again');
  ok(!def.spiderSource.schedmate, 'the default leaves no trace in the source');
  // third rule "by code" (SP-05-61): only the resource calendars whose CODE is listed join the intersection
  const byRc = commit(write(p, must(CB.setOverlap(CB.readBook(p), 'code', ['RC']))));
  eq(finOf(byRc, 'A'), '2024-01-03 10:00', 'by code, RC listed: intersection as in the default -> Wed 10:00');
  const byOther = commit(write(p, must(CB.setOverlap(CB.readBook(p), 'code', ['C24']))));
  eq(byOther.spiderSource.schedmate.overlapCodes.join(), 'C24', 'the listed codes are kept on the source');
  eq(finOf(byOther, 'A'), '2024-01-02 17:00', 'by code, RC not listed: R1 ignored -> Tue 17:00');
  eq(CB.readBook(byOther).overlapCodes.join(), 'C24', 'the book reads the codes back');
  eq(CB.overlapProblems(p, must(CB.setOverlap(b2, 'code', ['RC'])), { startIso: '2024-01-01' }).length, 0, 'by code: SAT not listed, no abort');
  eq(CB.overlapProblems(p, must(CB.setOverlap(b2, 'code', ['SAT'])), { startIso: '2024-01-01' }).length, 1, 'by code: SAT listed, aborts as the default does');
  ok(CB.setOverlap(b2, 'code', ['NOPE']).error, 'unknown calendar code refused');
});

t('F03 main calendar, where used, delete refused while used, duplicate', () => {
  const p = spider(calFile([act('A', 8)], [], { links: [] }));
  const b = CB.readBook(p);
  ok(/main calendar/.test(CB.deleteCalendar(b, 'CAL', p).error || ''), 'the main calendar cannot be deleted');
  ok(/used by 1 resources/.test(CB.deleteCalendar(b, 'RC', p).error || ''), 'RC is used by resource R1: refused');
  const u = CB.whereUsed(p, b, 'CAL');
  eq(u.activities.join() + ' / ' + u.resources.join(), 'A / R2', 'where used CAL: activity A, resource R2');
  const d = must(CB.deleteCalendar(b, 'C24', p));
  ok(!d.calendars.some(c => c.code === 'C24') && !d.weeks.some(w => w.code === 'W24'), 'an unused calendar goes, with its week');
  const m = commit(write(p, must(CB.setMain(b, 'C24'))));
  eq(m.defaultCal + ' ' + m.spiderSource.obsCont[0].Calen, 'C24 C24', 'main calendar = day-grid default = project calendar of the source');
  eq(m.spiderSource.calendars.filter(c => c.Main === 'Main').map(c => c.Code).join(), 'C24', 'one Main row');
  const dup = must(CB.duplicateCalendar(b, 'CAL'));
  const copy = dup.calendars.find(c => c.code === 'CAL_1');
  ok(copy && copy.weekCode !== 'W5' && JSON.stringify(dup.weeks.find(w => w.code === copy.weekCode).days) === JSON.stringify(b.weeks.find(w => w.code === 'W5').days), 'duplicate: own week with the same intervals');
  ok(/used by CAL/.test(CB.deleteWeek(b, 'W5').error || ''), 'a used week cannot be deleted');
  eq(CB.parseIntervals('8-12, 13:00-17:00').map(CB.fmtInterval).join(' '), '08:00-12:00 13:00-17:00', 'interval parser');
  eq(CB.parseIntervals('8-12, 11-17'), null, 'overlapping intervals refused');
});

t('F03 day-grid project (Riverside): holiday from the editor, kept as feature data, survives a saved version', () => {
  const p0 = E.buildConstruction();
  const b = CB.readBook(p0, { startIso: '2024-07-15' });
  eq(b.source, 'grid', 'no Spider source: read from the day grid');
  eq(b.calendars.map(c => c.code + (c.main ? '*' : '')).join(' '), 'wd5* all7', 'wd5 main, all7');
  eq(CB.weekHours(b.weeks.find(w => w.code === '~wd5')).join(' '), '8 8 8 8 8 0 0', 'wd5 = 40-hour work week');
  eq(CB.weekHours(b.weeks.find(w => w.code === '~all7')).join(' '), '24 24 24 24 24 24 24', 'all7 = 24 h x 7');
  const before = E.solveCPM(p0);
  // 2024-08-26 is a Monday, day 42 from Mon 15 Jul (6 weeks)
  const p1 = write(p0, must(CB.addException(b, 'wd5', { name: 'Bank holiday', from: '2024-08-26', weekCode: '0' })));
  eq(p1.calendars.wd5.isWork[42], 0, 'day 42 (Mon 26 Aug) is non-working on wd5');
  const after = E.solveCPM(p1);
  const cal0 = p0.calendars.wd5, cal1 = p1.calendars.wd5;
  ok(after.ok && after.F.A30 > before.F.A30, 'the handover moves later: ' + before.F.A30 + ' -> ' + after.F.A30);
  eq(E.wdBefore(cal1, after.F.A30), E.wdBefore(cal0, before.F.A30), 'by exactly the holiday: the same number of working days before the handover');
  const crossing = p0.activities.filter(a => a.cal === 'wd5' && a.dur > 0 && before.S[a.id] <= 42 && before.F[a.id] > 42).map(a => a.id);
  ok(crossing.length > 0 && crossing.every(id => after.F[id] > before.F[id]), 'every activity working over 26 Aug finishes later: ' + crossing.join(' '));
  ok(p0.activities.every(a => a.cal !== 'wd5' || a.dur === 0 || !(after.S[a.id] <= 42 && after.F[a.id] > 42) || E.wdBefore(cal1, after.F[a.id]) - E.wdBefore(cal1, after.S[a.id]) === a.dur), 'nobody works on the holiday (durations count working days only)');
  eq(p1.ext.F03.book.calendars.find(c => c.code === 'wd5').exceptions[0].from, '2024-08-26', 'the book is kept as feature data (project.ext.F03)');
  const again = CB.readBook(p1, { startIso: '2024-07-15' });
  eq(again.source + ' ' + again.calendars.find(c => c.code === 'wd5').exceptions.length, 'ext 1', 'read back from the feature data');
  const rev = reviveProject(E, serializeProject(p1));
  eq(rev.calendars.wd5.isWork[42] + ' ' + rev.ext.F03.book.calendars.find(c => c.code === 'wd5').exceptions[0].name, '0 Bank holiday', 'a saved version keeps the holiday and the book');
  // intervals change hours only: the day grid keeps whole days, so the dates stay (the minute CPM uses the hours)
  const p2 = write(p0, must(CB.applyPreset(b, '~wd5', 'monsat10')));
  eq(p2.calendars.wd5.week.join(''), 'truetruetruetruetruetruefalse', 'Mon-Sat 10 h: the day grid works Saturdays');
  ok(E.solveCPM(p2).makespan < before.makespan, 'a six-day week finishes earlier on the day grid');
});

t('F03 a day-grid project gets a Spider model carrying its calendar book (minute results for the Spider profile)', () => {
  const p0 = E.buildConstruction();
  const b = must(CB.addException(CB.readBook(p0, { startIso: '2024-07-15' }), 'wd5', { name: 'Bank holiday', from: '2024-08-26', weekCode: '0' }));
  const p1 = write(p0, b);
  const r = CB.buildSpiderModel(p1, CB.readBook(p1, { startIso: '2024-07-15' }), { startIso: '2024-07-15' });
  ok(!r.error && r.project.spiderSource, 'a source is built');
  const q = r.project;
  eq(SP.spiderFingerprint(SP.spiderToProject(q.spiderSource).project), SP.spiderFingerprint(q), 'the source describes exactly this day grid (durations, lags, calendars)');
  const a = spiderAnalysis(q);
  ok(a && a.ok && !a.stale, 'the Spider minute CPM runs on it');
  const day = E.solveCPM(q);
  const dayFinish = new Date(Date.UTC(2024, 6, 15) + (day.F.A30 - 1) * 86400000).toISOString().slice(0, 10);
  eq(iso(a.byCode.get('A30').EF).slice(0, 10), dayFinish, 'whole-day durations on 8 h days: the Spider finish falls on the day-grid finish day (' + dayFinish + ')');
  eq(iso(a.byCode.get('A29').EF).slice(11), '17:00', 'at the end of the 13:00-17:00 shift');
  ok(a.byCode.get('A9') && iso(a.byCode.get('A9').EF) > '2024-08-26', 'the holiday is in the Spider calendar too (A9 works past 26 Aug)');
  ok(q.spiderSource.excepts.some(e => e.Start.startsWith('08/26/24')), 'exception row written');
});

t('F03 / SP-18-09 NET and NLT constraints with a holiday (U4 set-up without a file)', () => {
  const p0 = spider(calFile([act('A', 48), act('B', 8)], [link('A', 'B')]));
  const hol = commit(write(p0, must(CB.addException(CB.readBook(p0), 'CAL', { from: '2024-01-03', weekCode: '0' }))));
  // A 48 h with the Wed 3 Jan holiday: Tue 9 Jan 17:00; B 8 h: Wed 10 Jan 17:00
  eq(finOf(hol, 'B'), '2024-01-10 17:00', 'B follows A past the holiday: Wed 10 Jan 17:00');
  const nlt = commit(CC.setDateConstraint(hol, 'B', 'FNLT', '2024-01-09', { startIso: '2024-01-01' }));
  eq(JSON.stringify(nlt.activities.find(a => a.id === 'B').cstr), '{"type":"FNLT","day":9}', 'NLT 9 Jan = day-grid FNLT on the exclusive day 9 (finish by the end of 9 Jan)');
  eq(nlt.spiderSource.activities.find(r => r.Code === 'B').FinDir, '01/10/24  00:00:00', 'Spider FinDir: midnight after 9 Jan (the sync carries FNLT)');
  const rowB = spiderAnalysis(nlt).byCode.get('B');
  eq(finOf(nlt, 'B'), '2024-01-10 17:00', 'NLT does not move the early dates (soft ceiling)');
  eq(rowB.tfH, -8, 'B total float -8 h: it must finish by Tue 9 Jan 17:00 and finishes Wed 17:00');
  eq(E.solveCPM(nlt).TF.B, -1, 'the day grid agrees: total float -1 working day');
  const net = commit(CC.setDateConstraint(hol, 'A', 'SNET', '2024-01-04', { startIso: '2024-01-01' }));
  // A from Thu 4 Jan 08:00: Thu 8 Fri 8 Mon 8 Tue 8 Wed 8 Thu 8 = 48 h -> Thu 11 Jan 17:00
  eq(finOf(net, 'A'), '2024-01-11 17:00', 'NET Thu 4 Jan: A runs Thu 4 -> Thu 11 Jan 17:00');
  eq(net.spiderSource.activities.find(r => r.Code === 'A').StartDir, '01/04/24  00:00:00', 'Spider StartDir written');
  const off = commit(CC.setDateConstraint(net, 'A', 'SNET', null, { startIso: '2024-01-01' }));
  eq(finOf(off, 'A'), '2024-01-09 17:00', 'removing the NET restores the dates');
  ok(!off.activities.find(a => a.id === 'A').cstr, 'no constraint left');
  eq(CC.dateConstraints(net, { startIso: '2024-01-01' }).map(c => c.id + ' ' + c.type + ' ' + c.date).join(), 'A SNET 2024-01-04', 'the constraint list for the window');
});

t('F03 / SP-20-11 a Friday-only hammock spans Fridays only', () => {
  // A 8 h Mon 1 Jan; B 56 h Mon 1 -> Tue 9 Jan 17:00; H hammock on a Friday-only calendar, SS from A, FF from B
  const spj = build({ acts: [act('A', 8), act('B', 56), act('H', 0, { DPH: 'Hammock', Calen: 'FRI' })], links: [link('A', 'H', 'SS'), link('B', 'H', 'FF')] });
  spj.weeks.push({ Code: 'WF', Name: 'Friday only', Fri: '8', MeanWorkDay: '8' });
  spj.days.push({ WeekCode: 'WF', DayNumber: '6', Start: '8:00', Fin: '12:00' }, { WeekCode: 'WF', DayNumber: '6', Start: '13:00', Fin: '17:00' });
  spj.calendars.push({ Code: 'FRI', Name: 'Friday only', WeekCode: 'WF', MeanWorkDay: '8', Fri: '8' });
  const h = spiderAnalysis(spider(spj)).byCode.get('H');
  eq(iso(h.ES) + ' -> ' + iso(h.EF), '2024-01-05 08:00 -> 2024-01-05 17:00', 'H: from A start (Mon) rolled to Fri 5 Jan 08:00, to B finish (Tue 9 Jan) back to the last Friday shift end, Fri 5 Jan 17:00');
  ok(new Date(h.ES).getUTCDay() === 5 && new Date(h.EF).getUTCDay() === 5, 'both ends on a Friday');
});

// ================================================================ F04 Activity types
const R = (p) => { if (p.error) throw new Error(p.error); return p.project; };
t('F04 types on the Riverside demo: Productivity from volume, abort without productivity, recompute on volume change', () => {
  const p0 = E.buildConstruction();
  eq(AT.dphOf(p0.activities.find(a => a.id === 'A1')) + ' ' + AT.dphOf(p0.activities.find(a => a.id === 'A28')), 'Milestone Duration', 'derived types: A1 milestone, A28 duration');
  ok(/no assignment has a productivity/.test(AT.setType(p0, 'A28', 'Productivity').error || ''), 'Productivity without a productivity aborts with a message naming the activity');
  let p = R(AT.setVolume(p0, 'A28', { plan: 1800, unit: 'm2' }));
  p = R(AT.setProductivity(p, 'A28', 'LAB', 7.5));
  p = R(AT.setType(p, 'A28', 'Productivity'));
  const a = p.activities.find(x => x.id === 'A28');
  // 1,800 m2 / (7.5 m2/h x 4 LAB x 100 %) = 60 h; 60 h / 8 h = 7.5 days -> 8 wd on the day grid (exact hours kept)
  eq(a.durH + ' h ' + a.dur + ' d', '60 h 8 d', 'A28: 1,800 / (7.5 x 4) = 60 h -> 8 wd, 60 h kept');
  const d = AT.productivityDuration(p, a);
  eq(d.total + ' ' + d.dayExact, '30 7.5', 'formula panel: set rate 30 m2/h, 7.5 d unrounded');
  const p2 = R(AT.setVolume(p, 'A28', { plan: 2400 }));
  eq(p2.activities.find(x => x.id === 'A28').dur, 10, 'volume 2,400: 80 h -> 10 wd (recomputed on the edit)');
  const p3 = R(AT.setQuantity(p2, 'A28', 'LAB', 2));
  eq(p3.activities.find(x => x.id === 'A28').durH, 160, 'quantity 2: 2,400 / 15 = 160 h');
  { const c0 = E.solveCPM(p0), c3 = E.solveCPM(p3); eq(E.wdBetween(p3.calendars.wd5, c3.S.A28, c3.F.A28) + ' wd, TF ' + c3.TF.A28, '20 wd, TF ' + (c0.TF.A28 - 11), 'the day grid schedules A28 for 20 wd (160 h / 8 h); its float shrinks by the 11 extra days'); }
  const p4 = R(AT.setVolume(p3, 'A28', { done: 600 }));
  eq(p4.activities.find(x => x.id === 'A28').durH, 120, 'volume done 600: remaining 1,800 / 15 = 120 h (Volume[Rem])');
  const ms = R(AT.setType(p0, 'A30', 'Milestone'));
  const mc = R(AT.setFlags(ms, 'A30', { fixedCost: 50000 }));
  eq(mc.activities.find(x => x.id === 'A30').fixedCost + ' ' + mc.activities.find(x => x.id === 'A30').dur, '50000 0', 'a milestone carries a fixed cost, duration 0');
  const rev = reviveProject(E, serializeProject(p4));
  const ra = rev.activities.find(x => x.id === 'A28');
  eq(ra.dph + ' ' + ra.vol.plan + ' ' + ra.vol.done + ' ' + ra.vol.unit + ' ' + ra.prod.LAB, 'Productivity 2400 600 m2 7.5', 'type, volume, unit and productivity survive a saved version');
});

t('F04 workload back-calculation with the 100 % warning (A10 example)', () => {
  const p0 = E.buildConstruction();
  // A10 example: 300 m2 in 5 d (40 h) with 2 crew units: needed 7.5 m2/h for the set, 3.75 each
  let p = R(AT.setVolume(p0, 'A10', { plan: 300, unit: 'm2' }));
  p = R(AT.setQuantity(p, 'A10', 'LAB', 2)); p = R(AT.setQuantity(p, 'A10', 'CRP', 0));
  p = { ...p, activities: p.activities.map(a => (a.id === 'A10' ? { ...a, dur: 5 } : a)) };
  let w = AT.workloadOf(p, p.activities.find(a => a.id === 'A10'));
  eq(w.hours + ' ' + w.setRate + ' ' + w.each, '40 7.5 3.75', '300 m2 / 40 h = 7.5 m2/h for the set, 3.75 each');
  p = R(AT.setProductivity(p, 'A10', 'LAB', 5)); // 2 x 5 = 10 m2/h at the entered rates
  w = AT.workloadOf(p, p.activities.find(a => a.id === 'A10'));
  eq(w.workload + ' ' + w.over, '75 false', 'at 10 m2/h for the set: 300 / (40 x 10) = 75 %');
  p = R(AT.setProductivity(p, 'A10', 'LAB', 3)); // 2 x 3 = 6 m2/h
  w = AT.workloadOf(p, p.activities.find(a => a.id === 'A10'));
  eq(Math.round(w.workload) + ' ' + w.over, '125 true', 'at 6 m2/h: 125 % -> the warning (the schedule is still produced)');
});

t('F04 Spider project: Productivity hours to the second, hammock from its links, DPH written back, import keeps hammocks', () => {
  // 1 km road style: drl 5,000 m2 with one scraper at 105 m2/h -> 47.619 h; snb 10,000 m3 with 165 + 140 m3/h -> 32.787 h
  const spj = build({
    acts: [act('drl', 40, { Name: 'Drilling' }), act('snb', 40, { Name: 'Sand base' }), act('H', 0, { Name: 'Supervision', DPH: 'Hammock' })],
    links: [link('drl', 'snb'), link('drl', 'H', 'SS'), link('snb', 'H', 'FF')],
    over: { assigns: [{ OperCode: 'drl', ResCode: 'R2', Number: '1', Load: '100' }, { OperCode: 'snb', ResCode: 'R2', Number: '1', Load: '100' }, { OperCode: 'snb', ResCode: 'R3', Number: '1', Load: '100' }] },
  });
  const p0 = spider(spj);
  const h0 = p0.activities.find(a => a.id === 'H');
  ok(h0 && h0.kind === 'LOE' && h0.dph === 'Hammock', 'the import keeps the hammock as a level-of-effort activity (no longer skipped)');
  eq(h0.preds.map(x => x.id + x.type).join(' '), 'drlSS snbFF', 'with its links');
  let p = R(AT.setVolume(p0, 'drl', { plan: 5000, unit: 'm2' }));
  p = R(AT.setProductivity(p, 'drl', 'R2', 105));
  p = commit(R(AT.setType(p, 'drl', 'Productivity')));
  const row = p.spiderSource.activities.find(r => r.Code === 'drl');
  eq(row.DPH + ' ' + row.DurPlan + ' ' + row.VolPlan + ' ' + row.Unit, 'Productivity 47.619048 5000 m2', 'Spider row: DPH, exact DurPlan, VolPlan, Unit');
  eq(p.spiderSource.assigns.find(r => r.OperCode === 'drl').Prod, '105', 'assigns.Prod written');
  eq(p.activities.find(a => a.id === 'drl').dur, 6, 'day grid: 47.62 h / 8 h -> 6 days');
  // 47.619 h = 47 h 37 min 09 s from Mon 08:00 on 08-12 + 13-17: 40 h by Fri 17:00, Mon 8 Jan 08-12 (4 h) + 13:00 + 3:37:09 -> 16:37
  eq(finOf(p, 'drl'), '2024-01-08 16:37', 'minute CPM: drl finishes Mon 8 Jan 16:37 (fractional hours kept)');
  ok(!spiderAnalysis(p).stale, 'the Spider view stays live');
  eq(syncSpiderSource(p).changed, false, 'a later sync finds nothing to carry over');
  let q = R(AT.setVolume(p, 'snb', { plan: 10000, unit: 'm3' }));
  q = R(AT.setProductivity(q, 'snb', 'R2', 165)); q = R(AT.setProductivity(q, 'snb', 'R3', 140));
  q = commit(R(AT.setType(q, 'snb', 'Productivity')));
  eq(q.spiderSource.activities.find(r => r.Code === 'snb').DurPlan, '32.786885', 'snb: 10,000 / (165 + 140) = 32.786885 h');
  const ha = spiderAnalysis(q).byCode.get('H');
  eq(iso(ha.ES) + ' -> ' + iso(ha.EF), iso(spiderAnalysis(q).byCode.get('drl').ES) + ' -> ' + iso(spiderAnalysis(q).byCode.get('snb').EF), 'the hammock spans drl start (SS) to snb finish (FF)');
  const noFin = R(AT.setType(p0, 'drl', 'Duration'));
  ok(/no finish condition/.test(AT.setType({ ...noFin, activities: noFin.activities.map(a => (a.id === 'H' ? { ...a, preds: a.preds.filter(x => x.type !== 'FF') } : a)) }, 'H', 'Hammock').error || ''), 'a hammock without a finish condition aborts');
  const ms = commit(R(AT.setType(p0, 'snb', 'Milestone')));
  eq(ms.spiderSource.activities.find(r => r.Code === 'snb').DPH + ' ' + ms.activities.find(a => a.id === 'snb').dur, 'Milestone 0', 'Milestone: DPH and zero duration');
  const json = JSON.parse(SP.projectToSpiderJSON(q, null, { bom: false }));
  eq(json.activities.find(r => r.Code === 'H').DPH + ' ' + json.activities.find(r => r.Code === 'drl').DPH + ' ' + json.activities.find(r => r.Code === 'drl').Unit, 'Hammock Productivity m2', 'the Spider export writes DPH and Unit back');
});

// ================================================================ F15 Links
t('F15 Spider engine: a double link is ONE constraint on the pair, successor start = predecessor + lag 1 - lag 2 (probe CPM27_double_lag)', () => {
  // P 40 h, S 40 h on CAL from Mon 08:00. SS 25 % of volume (reference = predecessor: 10 h) -> S starts Tue 10:00
  const base = (extra) => build({ acts: [act('P', 40), act('S', 40)], links: [{ ...link('P', 'S', 'SS', 25, '% of volume'), LagType: 'Volume', ...extra }] });
  eq(finOf(spider(base({})), 'S'), '2024-01-09 10:00', 'single link: S Tue 10:00 + 40 h (Tue 6, Wed-Fri 24, Mon 8, Tue 2) -> Tue 9 Jan 10:00');
  eq(iso(spiderAnalysis(spider(base({}))).byCode.get('S').ES), '2024-01-02 10:00', 'single SS 25 %: S starts Tue 2 Jan 10:00');
  // second relationship 16 h: P start + 10 h - 16 h = 6 h before P start, the data date (Mon 08:00) holds
  const d1 = spider(base({ f_Double: 'Yes', f_LagType2: 'Time', f_Lag2: '16', f_LagUnit2: 'Hour', f_Calen2: 'CAL' }));
  eq(iso(spiderAnalysis(d1).byCode.get('S').ES), '2024-01-01 08:00', 'double link, 16 h: S starts at the data date, Mon 1 Jan 08:00');
  // second relationship 50 % of the SUCCESSOR volume (40 h -> 20 h): P start + 10 h - 20 h is before the data date
  const d2 = spider(base({ f_Double: 'Yes', f_LagType2: 'Volume', f_Lag2: '50', f_LagUnit2: '% of volume' }));
  eq(iso(spiderAnalysis(d2).byCode.get('S').ES), '2024-01-01 08:00', 'double link, 50 % of the successor: S starts at the data date');
  const d0 = spider(base({ f_Double: 'Yes', f_LagType2: 'Time', f_Lag2: '4', f_LagUnit2: 'Hour' }));
  eq(iso(spiderAnalysis(d0).byCode.get('S').ES), '2024-01-01 15:00', 'a second lag of 4 h pulls the 10 h lag back to 6 h: S starts Mon 15:00 (not the larger of the two)');
  eq(iso(spiderAnalysis(spider(base({ f_Double: 'No', f_Lag2: '16', f_LagUnit2: 'Hour' }))).byCode.get('S').ES), '2024-01-02 10:00', 'f_Double = No ignores the second lag');
});

t('F15 links table on the Riverside demo: attributes, driving, cycles with the path, use in scheduling, lag units', () => {
  const p0 = E.buildConstruction();
  const rows = LK.linkList(p0);
  eq(rows.length, p0.activities.reduce((s, a) => s + a.preds.length, 0), 'one row per link');
  const r46 = rows.find(r => r.key === 'A4>A6:SS');
  eq([r46.type, r46.lagVal, r46.lagUnit, r46.lagType, r46.lagCal, r46.kind, r46.use].join(' '), 'SS 3 Day Time wd5 Mandatory true', 'A4 -> A6 SS +3 d on wd5, mandatory, scheduled');
  const solved = CC.solve(p0, { E });
  const drv = LK.drivingKeys(p0, solved, E);
  ok(drv.has('A4>A6:SS'), 'A4 -> A6 drives A6 (its only predecessor)');
  const c = solved.cpm, a12 = p0.activities.find(a => a.id === 'A12');
  for (const p of a12.preds) eq(drv.has(LK.keyOf(p.id, 'A12', p.type)), c.EF[p.id] === c.ES.A12, 'A12 driving flag of ' + p.id + ' = its finish equals A12 start (' + c.EF[p.id] + ' vs ' + c.ES.A12 + ')');
  eq(LK.addLink(p0, { pred: 'A7', succ: 'A3' }).error, 'Link refused: it closes a cycle A7 -> A3 -> A4 -> A7.', 'a cycle is refused with its path');
  ok(/Self link refused/.test(LK.addLink(p0, { pred: 'A4', succ: 'A4' }).error), 'a self link is refused');
  ok(/already has a FS link/.test(LK.addLink(p0, { pred: 'A3', succ: 'A4' }).error), 'a duplicate link of the same type is refused');
  const add = R(LK.addLink(p0, { pred: 'A9', succ: 'A10', type: 'SS', lagVal: 1, lagUnit: 'Day' }));
  ok(add.activities.find(a => a.id === 'A10').preds.some(p => p.id === 'A9' && p.type === 'SS' && p.lag === 1), 'A9 -> A10 SS +1 d added');
  // 12 h on the 8 h wd5 calendar = 1.5 d -> 2 d on the day grid
  const hr = R(LK.updateLink(p0, 'A23>A25:SS', { lagVal: 12, lagUnit: 'Hour' }));
  const p2325 = hr.activities.find(a => a.id === 'A25').preds.find(p => p.id === 'A23');
  eq(p2325.lag + ' ' + p2325.lagVal + ' ' + p2325.lagUnit, '2 12 Hour', 'SS 12 h -> 2 working days on the day grid (1.5 rounded), 12 h kept');
  const off = R(LK.updateLink(p0, 'A24>A27:FS', { use: false }));
  ok(!off.activities.find(a => a.id === 'A27').preds.length && off.activities.find(a => a.id === 'A27').predsOff.length === 1, 'use in scheduling = No: the link is kept on A27 (predsOff), not dropped');
  eq(E.solveCPM(off).ES.A27, 0, 'and the CPM skips it: A27 has no scheduling predecessor left');
  { // F15 CSV and Columns chooser (the board's "Columns | Table | CSV")
    const lr = LK.linkList(p0).map((l, i) => ({ ...l, n: i + 1, driving: i === 0, start: null }));
    const tb = LK.linkTable(lr, ['n', 'pred', 'succ', 'type', 'lag', 'drv'], (k) => k.toUpperCase());
    eq(tb.cols.join(), 'N,PRED,SUCC,TYPE,LAG,DRV', 'CSV header = the chosen columns in table order');
    eq(tb.rows.length, lr.length, 'one CSV row per link');
    eq(tb.rows[0].slice(1, 4).join(), lr[0].pred + ',' + lr[0].succ + ',' + lr[0].type, 'pred, succ, type of the first link');
    eq(tb.rows[0][5], 'Yes', 'driving prints Yes / No');
    eq(LK.linkTable(lr, ['nope'], (k) => k).cols.length, 0, 'an unknown column is left out');
    eq(LK.LINK_COLS.length, 26, 'the chooser knows every column of the table');
  }
  eq(LK.linkList(off).find(r => r.key === 'A24>A27:FS').use, false, 'the table lists it as not used');
  const back = R(LK.updateLink(off, 'A24>A27:FS', { use: true }));
  eq(E.solveCPM(back).ES.A27, E.solveCPM(p0).ES.A27, 'switched on again: the original dates');
  const kind = R(LK.updateLink(p0, 'A4>A6:SS', { kind: 'Discretionary', strict: true }));
  const rv = reviveProject(E, serializeProject(kind)).activities.find(a => a.id === 'A6').preds[0];
  eq(rv.kind + ' ' + rv.strict + ' ' + rv.lag, 'Discretionary true 3', 'kind and strict are stored on the link and survive a saved version');
  const ty = R(LK.updateLink(p0, 'A4>A6:SS', { type: 'FS' }));
  ok(ty.activities.find(a => a.id === 'A6').preds.some(p => p.id === 'A4' && p.type === 'FS' && p.lag === 3), 'type changed SS -> FS, lag kept');
});

t('F15 Spider links: volume lags with the reference rule, % import kept in hours, lag calendar, double link, driving', () => {
  // P 80 h (10 d) -> S: SS 25 % of volume = 20 h (AT-023): Mon 8 + Tue 8 + Wed 4 = Wed 12:00, the start rolls to 13:00; the day grid holds 3 d (2.5 rounded)
  const spj = build({ acts: [act('P', 80, { VolPlan: '100' }), act('S', 40), act('Q', 8)], links: [{ ...link('P', 'S', 'SS', 25, '% of volume'), LagType: 'Volume' }, link('P', 'Q')] });
  const p0 = spider(spj);
  const r = LK.linkList(p0).find(x => x.key === 'P>S:SS');
  eq(r.lagType + ' ' + r.lagVal + ' ' + r.lagUnit + ' ' + r.hours + ' h, day grid ' + r.lag + ' d', 'Volume 25 % of volume 20 h, day grid 3 d', '25 % of an 80 h predecessor = 20 h, not rounded to 3 d in the minute CPM');
  eq(iso(spiderAnalysis(p0).byCode.get('S').ES), '2024-01-03 13:00', 'S starts Wed 3 Jan 13:00 (20 h after P starts)');
  // 10 units of volume on P (100 units over 80 h -> 1.25 u/h): 8 h -> S starts Mon 17:00, rolls to Tue 08:00
  const u = commit(R(LK.updateLink(p0, 'P>S:SS', { lagVal: 10, lagUnit: 'Unit of volume' })));
  eq(u.spiderSource.links.find(l => l.PredCode === 'P' && l.SuccCode === 'S').LagUnit + ' ' + LK.linkList(u).find(x => x.key === 'P>S:SS').hours, 'Unit of volume 8', '10 units / (100 / 80 h) = 8 h');
  eq(iso(spiderAnalysis(u).byCode.get('S').ES), '2024-01-02 08:00', 'S starts after one working day: Tue 2 Jan 08:00');
  ok(!spiderAnalysis(u).stale && !syncSpiderSource(u).changed, 'the source and the day grid stay in step');
  // the volume lag follows its reference: P doubled to 160 h -> 25 % = 40 h
  const longer = commit({ ...p0, activities: p0.activities.map(a => (a.id === 'P' ? { ...a, dur: 20 } : a)) });
  eq(longer.spiderSource.links.find(l => l.PredCode === 'P' && l.SuccCode === 'S').LagType, 'Volume', 'a duration edit of the reference keeps the volume lag a volume lag');
  eq(iso(spiderAnalysis(longer).byCode.get('S').ES), '2024-01-08 08:00', 'P 160 h: 25 % = 40 h -> S starts a week after P (Mon 8 Jan 08:00)');
  eq(LK.refreshVolumeLags(longer).activities.find(a => a.id === 'S').preds.find(p => p.id === 'P').lag, 5, 'refreshVolumeLags: the day-grid lag follows (40 h = 5 d)');
  // double link: one constraint, 20 h - 24 h = 4 h before P start, the data date holds (the day grid keeps its own max rule)
  const dbl = commit(R(LK.updateLink(p0, 'P>S:SS', { double: { lagVal: 24, lagUnit: 'Hour' } })));
  const row = dbl.spiderSource.links.find(l => l.PredCode === 'P' && l.SuccCode === 'S');
  eq([row.f_Double, row.f_LagType2, row.f_Lag2, row.f_LagUnit2].join(' '), 'Yes Time 24 Hour', 'double link written: f_Double, f_LagType2, f_Lag2, f_LagUnit2');
  eq(iso(spiderAnalysis(dbl).byCode.get('S').ES), '2024-01-01 08:00', 'second lag 24 h > 20 h: S starts at the data date, Mon 1 Jan 08:00');
  eq(dbl.activities.find(a => a.id === 'S').preds.find(p => p.id === 'P').lag, 3, 'day grid: max(20 h, 24 h) / 8 h = 3 d');
  const drv = LK.drivingKeys(dbl, CC.solve(dbl, { E, spider: true }), E);
  ok(!drv.has('P>S:SS') && drv.has('P>Q:FS'), 'driving flags from the Spider CPM: P -> Q drives, P -> S does not (the data date holds S)');
  const off = commit(R(LK.updateLink(p0, 'P>Q:FS', { use: false })));
  eq(off.spiderSource.links.find(l => l.PredCode === 'P' && l.SuccCode === 'Q').f_UseInSched, 'No', 'use in scheduling = No written to the source');
  eq(iso(spiderAnalysis(off).byCode.get('Q').ES), '2024-01-01 08:00', 'the minute CPM skips it: Q starts at the data date');
  const re = spider(SP.parseSpiderJSON(JSON.stringify({ ...spj, links: [...spj.links.slice(0, 1), { ...link('P', 'Q'), f_UseInSched: 'No' }] })));
  ok(re.activities.find(a => a.id === 'Q').predsOff.some(p => p.id === 'P'), 'import keeps a f_UseInSched = No link on the activity (not dropped)');
});

t('F15 lag calendar to the minute: painting on a 24 h calendar with FS + 4 h gaps (AT-020)', () => {
  // five coats of 1, 2, 1, 2, 1 h on the round-the-clock calendar, FS + 4 h on C24: 7 h of work + 16 h of gaps from 12/09/2011 08:00 -> 13/09/2011 07:00
  const coats = [1, 2, 1, 2, 1].map((h, i) => act('C' + (i + 1), h, { Calen: 'C24' }));
  const links = [1, 2, 3, 4].map(i => link('C' + i, 'C' + (i + 1), 'FS', 4, 'Hour', 'C24'));
  const p = spider(build({ start: sd(2011, 9, 12, 8), acts: coats, links }));
  const a = spiderAnalysis(p);
  eq(iso(a.byCode.get('C1').ES) + ' -> ' + iso(a.byCode.get('C5').EF), '2011-09-12 08:00 -> 2011-09-13 07:00', 'the chain runs 12/09/2011 08:00 -> 13/09/2011 07:00');
  const gaps = [1, 2, 3, 4].map(i => (a.byCode.get('C' + (i + 1)).ES - a.byCode.get('C' + i).EF) / 3600000);
  eq(gaps.join(' '), '4 4 4 4', 'every gap is exactly 4 h');
  // the same lag counted on CAL (Mon-Fri 08-12, 13-17): C1 ends 09:00, 4 working hours of CAL -> 14:00
  const q = commit(R(LK.updateLink(p, 'C1>C2:FS', { lagCal: 'CAL' })));
  eq(iso(spiderAnalysis(q).byCode.get('C2').ES), '2011-09-12 14:00', 'lag calendar CAL: 09:00 + 4 h of 08-12/13-17 -> C2 starts 14:00');
});

t('F15 broken dependencies of progressed work and the restore option', () => {
  const p0 = E.buildConstruction();
  const prog = { ...p0, dataDate: 20, activities: p0.activities.map(a => (a.id === 'A2' ? { ...a, status: 'Complete', actStart: 0, actFinish: 5 } : a.id === 'A3' ? { ...a, status: 'Active', actStart: 3, remain: 4 } : a)) };
  eq(LK.brokenState(prog, { pred: 'A2', succ: 'A3', type: 'FS' }), 'broken', 'A3 started on day 3 before A2 finished on day 5: broken');
  const both = { ...prog, activities: prog.activities.map(a => (a.id === 'A3' ? { ...a, status: 'Complete', actFinish: 9 } : a)) };
  eq(LK.brokenState(both, { pred: 'A2', succ: 'A3', type: 'FS' }), 'was_broken', 'both finished: was broken');
  eq(LK.brokenState(p0, { pred: 'A2', succ: 'A3', type: 'FS' }), 'intact', 'no progress: intact');
  eq(LK.RESTORE.all + ' ' + LK.RESTORE.none + ' ' + LK.RESTORE.except_active + ' ' + LK.RESTORE.active_only, 'retained progressOverride progressOverride retained', 'options map onto the two out-of-sequence rules the engine schedules');
});

// ================================================================ F21 Structures
t('F21 main WBS: stable codes, roll-ups (cost, resource-hours, key volume), phase priority', () => {
  const p0 = E.buildConstruction();
  const t0 = ST.mainTree(p0);
  eq(t0.nodes.map(x => x.code + ' ' + x.name).join(' | '), '1 Set-up & enabling | 2 Groundworks & foundations | 3 Superstructure | 4 Envelope | 5 Internals & MEP | 6 Externals & handover', 'six phases with outline codes');
  const g = t0.nodes.find(x => x.code === '2');
  eq(g.all.length, 10, 'Groundworks holds 10 activities');
  // cost: demand x day rate x days over A4..A13 = 103,720 (A4 (2x600 + 3x220) x 8 = 14,880 ... A13 1,400 x 6 = 8,400); resource-hours 2,472
  const solved = CC.solve(p0, { E });
  let r = ST.rollup(p0, g.all, { solved });
  eq(r.actCost + ' ' + r.resHours, '103720 2472', 'Groundworks: activity cost 103,720 and 2,472 resource-hours');
  const pa = R(ST.setPhaseAttrs(p0, ST.MAIN, '2', { priority: 80, manager: 'J. Okafor', costs: [{ name: 'Temp. works', plan: 18000, fact: 6200, total: 18000 }, { name: 'Concrete', plan: 42500, total: 42500 }] }));
  const at = pa.ext.F21.attrs[ST.MAIN];
  r = ST.rollup(pa, g.all, { solved, nodeCodes: ['2'], attrsOf: (c) => at[c] });
  eq(r.phaseCost + ' ' + r.cost, '60500 164220', 'phase-level 60,500 added once: rolled-up 164,220');
  eq(JSON.stringify(ST.effectivePriority(pa, pa.activities.find(a => a.id === 'A4'))), '{"value":80,"from":"2"}', 'A4 has no priority of its own: it inherits 80 from phase 2');
  // key volume: A4 700, A5 540, A12 190, A13 190 flagged, A6 220 not -> 1,620 m3
  let pv = p0;
  for (const [id, v, key] of [['A4', 700, true], ['A5', 540, true], ['A12', 190, true], ['A13', 190, true], ['A6', 220, false]]) { pv = R(AT.setVolume(pv, id, { plan: v, unit: 'm3' })); if (key) pv = R(AT.setFlags(pv, id, { keyVol: true })); }
  r = ST.rollup(pv, g.all, { solved });
  eq(r.volume + ' ' + r.volUnit + ' ' + r.keyRule, '1620 m3 true', 'volume of the phase sums only key-volume activities: 1,620 m3 (A6 220 not counted)');
  const nokey = ST.rollup(R(AT.setVolume(p0, 'A6', { plan: 220, unit: 'm3' })), g.all, { solved });
  eq(nokey.volume, 220, 'with no key volume in the phase every volume counts');
  eq(ST.workingDays(p0, solved, g.all), 30, 'Groundworks spans 30 working days (Gantt summary figure)');
});

t('F21 sw001-shaped tree (synthetic): 29 items, Producao 185 d = 76 + 37 + 72, three deliveries under it', () => {
  // the board's sw001 v1 card rebuilt without the owner's file: 2 administrative items, then 27 production items in three
  // contractual deliveries of 9 items each that run one after the other (76, 37 and 72 days on a 7-day calendar)
  const base = E.buildConstruction(), mk = (id, name, dur, wbs, pred) => ({ id, name, dur, preds: pred ? [{ id: pred, type: 'FS', lag: 0 }] : [], req: {}, cal: 'all7', crash: null, wbs });
  const acts = []; let prev = null;
  const push = (name, dur, wbs) => { const id = 'T' + (acts.length + 1); acts.push(mk(id, name, dur, wbs, prev)); prev = id; };
  push('Kick-off', 1, 'Administrativo'); push('Mobilisation', 1, 'Administrativo');
  const parts = [['Entrega contratual 1', 76], ['Entrega contratual 2', 37], ['Entrega contratual 3', 72]];
  for (const [name, total] of parts) { const w = 'Producao / ' + name; for (let k = 0; k < 9; k++) push(name + ' item ' + (k + 1), k < 8 ? Math.floor(total / 9) : total - 8 * Math.floor(total / 9), w); }
  const p = { ...base, activities: acts, defaultCal: 'all7', startDate: base.startDate };
  const tree = ST.mainTree(p), top = tree.nodes.find(x => x.name === 'Producao');
  eq(acts.length, 29, 'the tree holds 29 items');
  eq(tree.nodes.filter(x => x.parent === top.code).map(x => x.name).join(' | '), 'Entrega contratual 1 | Entrega contratual 2 | Entrega contratual 3', 'three deliveries under Producao');
  eq(top.all.length, 27, 'Producao holds 27 items');
  const solved = CC.solve(p, { E });
  const dl = tree.nodes.filter(x => x.parent === top.code).map(x => ST.rollup(p, x.all, { solved }).days);
  eq(dl.join(' + '), '76 + 37 + 72', 'deliveries span 76, 37 and 72 days');
  eq(ST.rollup(p, top.all, { solved }).days, 185, 'Producao spans 185 d = 76 + 37 + 72');
});
t('F21 phase operations: new phase, rename keeps the code, move, enclose, add level by field, delete empty', () => {
  const p0 = E.buildConstruction();
  const below = R(ST.newPhase(p0, { at: 'Groundworks & foundations', below: true, name: 'Piling works' }));
  const n21 = ST.mainTree(below).nodes.find(x => x.name === 'Piling works');
  eq(n21.code + ' ' + n21.path + ' ' + n21.all.length, '2.1 Groundworks & foundations / Piling works 0', 'new phase one level below: code 2.1, empty');
  const same = R(ST.newPhase(p0, { at: 'Envelope', name: 'Landscaping' }));
  eq(ST.mainTree(same).nodes.find(x => x.name === 'Landscaping').code, '7', 'new phase at the same level: code 7');
  const moved = R(ST.moveActivities(below, ['A7', 'A8'], 'Groundworks & foundations / Piling works'));
  eq(moved.activities.find(a => a.id === 'A7').wbs, 'Groundworks & foundations / Piling works', 'A7 moves (one membership: its WBS path)');
  eq(ST.mainTree(moved).nodes.find(x => x.code === '2.1').all.join(), 'A7,A8', 'phase 2.1 holds A7, A8');
  const ren = R(ST.renamePhase(moved, 'Groundworks & foundations', 'Groundworks'));
  const t2 = ST.mainTree(ren);
  eq(t2.nodes.find(x => x.code === '2').name + ' / ' + t2.nodes.find(x => x.code === '2.1').path, 'Groundworks / Groundworks / Piling works', 'rename: codes 2 and 2.1 stay, every path follows');
  eq(ren.activities.find(a => a.id === 'A4').wbs, 'Groundworks', 'activities follow the renamed phase (the Gantt regroups on a.wbs)');
  const enc = R(ST.enclose(p0, { paths: ['Superstructure', 'Envelope'], name: 'Building' }));
  const t3 = ST.mainTree(enc);
  eq(t3.nodes.filter(x => x.level === 1).map(x => x.code + ' ' + x.name).join(' | '), '1 Set-up & enabling | 2 Groundworks & foundations | 7 Building | 5 Internals & MEP | 6 Externals & handover', 'enclose: a new top phase 7 in the place of the phases it wraps');
  eq(t3.nodes.find(x => x.name === 'Superstructure').code + ' ' + t3.nodes.find(x => x.name === 'Superstructure').parent, '3 7', 'the enclosed phases keep their codes under it');
  eq(enc.activities.find(a => a.id === 'A14').wbs, 'Building / Superstructure', 'their activities follow');
  const lvl = R(ST.addLevelByField(p0, 'Groundworks & foundations', 'discipline'));
  eq(['A4', 'A6', 'A7', 'A9'].map(id => lvl.activities.find(a => a.id === id).wbs.split(' / ')[1]).join(' '), 'excavation drainage piling concrete', 'add level by field values: one sub-phase per discipline');
  ok(/still holds 10 activities/.test(ST.deletePhase(p0, 'Groundworks & foundations').error), 'a phase with activities cannot be deleted');
  ok(!ST.mainTree(R(ST.deletePhase(below, 'Groundworks & foundations / Piling works'))).nodes.some(x => x.name === 'Piling works'), 'an empty phase can');
  ok(E.solveCPM(lvl).ok && E.solveCPM(lvl).makespan === E.solveCPM(p0).makespan, 'structure edits never change the dates');
});

t('F21 additional structures: one WBS and one RBS by default, OBS by hand, structure by fields with Other, WBS-OBS cross view', () => {
  const p0 = E.buildConstruction();
  eq(ST.structureList(p0).map(ST.structLabel).join(' | '), 'WBS 1 (Code: struct_main) | RBS 1 (Code: struct_rbs)', 'a project starts with one WBS and one RBS');
  const rbs = ST.treeOf(p0, ST.structureList(p0)[1]);
  eq(rbs.nodes.find(x => x.code === 'LAB').acts.length + ' ' + (rbs.nodes.find(x => x.code === '~none') || { acts: [] }).acts.join(), '18 A1,A30', 'RBS by main resource (largest demand, ties by code): LAB leads 18 activities, the milestones are Unassigned');
  let { project: p1, code } = ST.addStructure(p0, { name: 'OBS 1 by crew', type: 'OBS' });
  p1 = ST.addNode(p1, code, { name: 'Civil crew' }).project;
  p1 = ST.addNode(p1, code, { name: 'Building crew' }).project;
  p1 = R(ST.assignMember(p1, code, 'A4', 'OBS1'));
  p1 = R(ST.assignMember(p1, code, 'A14', 'OBS2'));
  p1 = R(ST.assignMember(p1, code, 'A4', 'OBS2'));
  const obs = ST.treeOf(p1, ST.structureList(p1).find(s => s.code === code));
  eq(obs.nodes.map(x => x.name + ':' + x.acts.join('+')).join(' '), 'Civil crew: Building crew:A4+A14', 'an activity sits in at most one node of a structure (A4 moved)');
  eq(JSON.stringify(ST.membership(p1, p1.activities.find(a => a.id === 'A4'))[code]), '{"code":"OBS2","name":"Building crew","path":"OBS2"}', 'WBS-OBS cross view: A4 -> Building crew');
  const { project: p2, code: fc } = ST.addStructure(p1, { name: 'Discipline > Phase', type: 'WBS', kind: 'fields', byFields: { fields: ['discipline', 'phase'], delimiter: ' > ', sort: 'asc', includeNew: true } });
  const ft = ST.treeOf(p2, ST.structureList(p2).find(s => s.code === fc));
  eq(ft.nodes.filter(x => x.level === 1).map(x => x.name).join(','), 'clearing,concrete,drainage,envelope,excavation,piling,steel,Other', 'level 1 by discipline, sorted, missing values under Other last');
  eq(ft.nodes.find(x => x.path === 'piling > Groundworks & foundations').acts.join(), 'A7,A8', 'two levels joined by the delimiter');
  const p3 = { ...p2, activities: [...p2.activities, { id: 'A31', name: 'Extra piles', dur: 2, preds: [{ id: 'A8', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', codes: ['piling', 'PIL'], wbs: 'Groundworks & foundations' }] };
  ok(ST.treeOf(p3, ST.structureList(p3).find(s => s.code === fc)).nodes.find(x => x.path === 'piling > Groundworks & foundations').acts.includes('A31'), 'include new objects automatically: A31 joins on the next build');
  const { project: p4, code: frozen } = ST.addStructure(p1, { name: 'Frozen', type: 'WBS', kind: 'fields', byFields: { fields: ['discipline'], includeNew: false } });
  const p5 = { ...p4, activities: [...p4.activities, { id: 'A31', name: 'Extra piles', dur: 2, preds: [], req: {}, cal: 'wd5', codes: ['piling', 'PIL'] }] };
  ok(!ST.treeOf(p5, ST.structureList(p5).find(s => s.code === frozen)).nodes.some(x => x.acts.includes('A31')), 'include new objects off: A31 stays out');
  const hid = R(ST.updateStructure(p1, code, { hidden: true }));
  ok(ST.structureList(hid).find(s => s.code === code).hidden, 'exclude a structure from the working view (and include it again)');
  const rev = reviveProject(E, serializeProject(p2));
  eq(ST.structureList(rev).length + ' ' + rev.activities.find(a => a.id === 'A4').struct[code], '4 OBS2', 'structures and memberships survive a saved version');
});

t('F21 copy a phase as a project, insert a project as a phase, update it; the Spider source carries the WBS', () => {
  const p0 = E.buildConstruction();
  const cp = ST.phaseAsProject(p0, 'Groundworks & foundations');
  eq(cp.count + ' ' + cp.project.activities.find(a => a.id === 'A4').preds.length + ' ' + cp.project.activities.find(a => a.id === 'A6').preds.map(p => p.id).join(), '10 0 A4', 'copy: 10 activities, internal links only (A4 loses A3, A6 keeps A4)');
  ok(E.solveCPM(cp.project).ok, 'the copy schedules on its own');
  const ins = R(ST.insertProjectAsPhase(p0, cp.project, { name: 'Annex', prefix: 'X.' }));
  ok(ins.activities.length === 40 && ins.activities.find(a => a.id === 'X.A6').preds[0].id === 'X.A4', 'insert as phase: 10 activities prefixed X., links kept');
  eq(ST.mainTree(ins).nodes.find(x => x.name === 'Annex').code, '7', 'under a new phase 7');
  const changed = { ...cp.project, activities: cp.project.activities.map(a => (a.id === 'A4' ? { ...a, dur: 12 } : a)) };
  const up = R(ST.updatePhaseFromProject(ins, 'Annex', changed));
  eq(up.activities.find(a => a.id === 'X.A4').dur + ' ' + up.activities.length, '12 40', 'update phase from project: X.A4 now 12 d, nothing duplicated');
  // Spider project: the WBS tree is written to wbsCont / wbsObjects and re-imports to the same paths
  const spj = build({ acts: [act('A', 8), act('B', 8)], links: [link('A', 'B')], over: { wbs: [{ Code: 'W' }], wbsCont: [{ StructCode: 'W', Code: 'P1', Name: 'Phase one', Level: '1' }], wbsObjects: [{ StructCode: 'W', ObjCode: 'A', ParentCode: 'P1' }, { StructCode: 'W', ObjCode: 'B', ParentCode: 'P1' }] } });
  const sp0 = spider(spj);
  eq(sp0.activities.find(a => a.id === 'A').wbs, 'Phase one', 'import: A in Phase one');
  const sp1 = commit(R(ST.renamePhase(R(ST.newPhase(sp0, { at: 'Phase one', below: true, name: 'Sub' })), 'Phase one', 'Phase 1')));
  const sp2 = commit(R(ST.moveActivities(sp1, ['B'], 'Phase 1 / Sub')));
  ok(sp2.spiderSource.wbsCont.some(r => r.Name === 'Phase 1' && r.Level === '1') && sp2.spiderSource.wbsCont.some(r => r.Name === 'Sub' && r.Level === '2'), 'wbsCont written: Phase 1 (level 1), Sub (level 2)');
  eq(spider(sp2.spiderSource).activities.find(a => a.id === 'B').wbs, 'Phase 1 / Sub', 're-import of the source gives B the same path');
  ok(!spiderAnalysis(sp2).stale, 'the Spider view stays live');
});

// ================================================================ F61 Switch & Trigger
// S (milestone, data date) -> SW switch -> Y 16 h (link Yes) / N 40 h (link No) -> J 8 h (join, Always links from Y and N)
const swFile = (state, extra = {}) => build({
  acts: [act('S', 0), act('SW', 0, { DPH: 'Switch', f_SwitchState: state }), act('Y', 16), act('N', 40), act('J', 8)],
  links: [link('S', 'SW'), { ...link('SW', 'Y'), f_LinkCondition: 'Yes' }, { ...link('SW', 'N'), f_LinkCondition: 'No' }, link('Y', 'J'), link('N', 'J')],
  ...extra,
});
t('F61 Spider engine: a Switch is a milestone, links not matching its state are inactive, the branch not taken is cancelled', () => {
  const yes = spiderAnalysis(spider(swFile('Yes')));
  ok(yes.ok && yes.byCode.get('SW'), 'the switch is scheduled (no longer left out with its links)');
  // Yes: Y Mon-Tue (16 h) -> J Wed 08-17; N cancelled (zero duration, no logic)
  eq(iso(yes.byCode.get('J').EF), '2024-01-03 17:00', 'state Yes: J follows Y -> Wed 3 Jan 17:00');
  eq(iso(yes.byCode.get('N').EF) + ' ' + iso(yes.byCode.get('N').ES), '2024-01-01 08:00 2024-01-01 08:00', 'N is cancelled: zero duration at the data date');
  const no = spiderAnalysis(spider(swFile('No')));
  // No: N Mon-Fri (40 h) -> J Mon 8 Jan
  eq(iso(no.byCode.get('J').EF), '2024-01-08 17:00', 'state No: J follows N -> Mon 8 Jan 17:00');
  eq(iso(no.byCode.get('Y').EF), '2024-01-01 08:00', 'Y is cancelled');
  eq(iso(no.finish), '2024-01-08 17:00', 'the cancelled branch does not hold the finish');
  // a trigger (risk event, 30 %) does not occur in the deterministic schedule: its branch R (24 h rework) is cancelled
  const trg = (prob, ml) => build({ acts: [act('A', 8), act('T', 0, { DPH: 'Trigger', f_TriggerProb: String(prob) }), act('R', 24), act('B', 8)],
    links: [link('A', 'T'), link('T', 'R'), link('A', 'B'), link('R', 'B')], ...(ml ? { over: {} } : {}) });
  eq(iso(spiderAnalysis(spider(trg(30))).byCode.get('B').EF), '2024-01-02 17:00', 'trigger 30 %: not occurring, B right after A (Tue 17:00)');
  eq(iso(spiderAnalysis(spider(trg(100))).byCode.get('B').EF), '2024-01-05 17:00', 'trigger 100 %: R 24 h runs, B Fri 17:00');
  const ml = trg(60); ml.schedmate = { mostLikely: { on: true, rule: 'most_likely' } };
  eq(iso(spiderAnalysis(spider(ml)).byCode.get('B').EF), '2024-01-05 17:00', 'most likely schedule: a 60 % trigger occurs');
});

// Riverside variant: "Piling method switch" SW1 after A4 chooses A7 Piling (Yes, 9 wd) or A7X Screw piling (No, 12 wd); A9 joins both
const pilingSwitch = () => {
  const p0 = E.buildConstruction();
  const acts = p0.activities.map(a => (a.id === 'A7' ? { ...a, preds: [{ id: 'SW1', type: 'FS', lag: 0, cond: 'Yes' }] } : a.id === 'A9' ? { ...a, preds: [{ id: 'A7', type: 'FS', lag: 0 }, { id: 'A7X', type: 'FS', lag: 0 }] } : a));
  acts.splice(6, 0, { id: 'SW1', name: 'Piling method switch', dur: 0, preds: [{ id: 'A4', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', crash: null, wbs: 'Groundworks & foundations', dph: 'Switch', sw: { state: 'Yes', mode: 'manual', formula: '' } },
    { id: 'A7X', name: 'Screw piling (alt.)', dur: 12, preds: [{ id: 'SW1', type: 'FS', lag: 0, cond: 'No' }], req: { PIL: 1, LAB: 2 }, cal: 'wd5', crash: null, wbs: 'Groundworks & foundations' });
  return { ...p0, activities: acts };
};
t('F61 switch on the Riverside demo: branch taken, cancelled branch out of schedule, cost and resources, join, flip back, formula', () => {
  const p0 = E.buildConstruction(), c0 = E.solveCPM(p0);
  eq(c0.TF.A7, 0, 'A7 Piling is critical in the demo (TF 0), so its branch drives the finish');
  const yes = SW.applyBranches(pilingSwitch());
  eq(yes.cancelled.join(), 'A7X', 'state Yes: A7X (No branch) is cancelled');
  const ax = yes.project.activities.find(a => a.id === 'A7X');
  eq(ax.dur + ' ' + JSON.stringify(ax.req) + ' ' + ax.cx.dur, '0 {} 12', 'cancelled: zero duration, no demand (its 12 wd kept aside)');
  eq(yes.project.activities.find(a => a.id === 'A9').preds.map(p => p.id).join() + ' | ' + yes.project.activities.find(a => a.id === 'A9').predsOff.map(p => p.id + (p.cx ? '*' : '')).join(), 'A7 | A7X*', 'the join A9 keeps A7; the link from the cancelled A7X is kept, not scheduled');
  { // SP-20-07: the Gantt keeps a dashed bar of the cancelled branch and says '31 scheduled · 1 cancelled'
    const cc = E.solveCPM(yes.project), ax2 = yes.project.activities.find(a => a.id === 'A7X');
    const cb = GB.cancelledBar(yes.project, ax2, cc.S.A7X, E), cal = yes.project.calendars.wd5;
    ok(cb && cb.x0 === cc.S.A7X && E.wdBetween(cal, cb.x0, cb.x1) === 12, 'cancelled A7X: a bar of its own 12 wd from where the branch would start');
    eq(GB.cancelledBar(yes.project, yes.project.activities.find(a => a.id === 'A7'), cc.S.A7, E), null, 'a scheduled activity has no cancelled bar');
    eq(GB.cancelledBar(yes.project, ax2, undefined, E), null, 'not placed, no bar');
    const nT = (k, v) => ({ 'ws.switch.counts': '{s} scheduled · {c} cancelled' })[k].replace('{s}', v.s).replace('{c}', v.c);
    eq(GB.branchCaption(yes.project, nT), ' · ' + (yes.project.activities.length - 1) + ' scheduled · 1 cancelled', 'caption counts scheduled and cancelled');
    eq(GB.branchCaption(p0, nT), '', 'no cancelled activity, no caption');
  }
  const cy = E.solveCPM(yes.project);
  eq(cy.makespan, c0.makespan, 'Yes: the same finish as the demo (' + c0.makespan + ')');
  const no = R(SW.setSwitch(yes.project, 'SW1', { state: 'No' }));
  eq(SW.applyBranches(no).cancelled.join(), 'A7', 'state No: A7 is cancelled');
  const cn = E.solveCPM(no);
  const wd = (c) => E.wdBefore(no.calendars.wd5, c.makespan);
  eq(wd(cn) - wd(cy), 3, 'No: screw piling 12 wd instead of 9 wd on the critical path: +3 working days');
  const rigDays = (c) => [...c.usage.PIL].reduce((x, y) => x + y, 0);
  eq(rigDays(cy) + ' -> ' + rigDays(cn), '17 -> 20', 'piling rig days: Yes A7 9 + A8 8 = 17, No A7X 12 + A8 8 = 20 (the cancelled A7 books nothing)');
  const back = R(SW.setSwitch(no, 'SW1', { state: 'Yes' }));
  eq(JSON.stringify(back.activities), JSON.stringify(yes.project.activities.map(a => a)), 'flipping back restores exactly the Yes schedule (Cancelled -> Not started)');
  eq(SW.evalFormula('DurSum[Code,A7] > 8', yes.project).value, true, 'DurSum[Code,A7] > 8: 9 > 8 true');
  eq(SW.evalFormula('Dur[A7] + Dur[A8] > 20', yes.project).value, false, 'Dur[A7] + Dur[A8] > 20: 17 false');
  eq(SW.evalFormula('Count[Res,PIL] >= 2 and DurSum[WBS,Envelope] = 23', yes.project).value, true, 'Count[Res,PIL] = 3 (A7, A8, A7X), Envelope 9 + 8 + 6 = 23');
  ok(/unknown function/.test(SW.evalFormula('Foo[A1] > 2', yes.project).error), 'an unknown function is reported');
  const f = R(SW.setSwitch(yes.project, 'SW1', { mode: 'formula', formula: 'Dur[A7] + Dur[A8] > 20' }));
  eq(f.activities.find(a => a.id === 'SW1').sw.state + ' ' + SW.applyBranches(f).cancelled.join(), 'No A7', 'formula mode: false -> state No, A7 cancelled');
  const pv = SW.previewFlip(yes.project, 'SW1', E);
  eq(pv.current.state + ' ' + pv.current.makespan + ' -> ' + pv.other.state + ' ' + pv.other.makespan + ' ' + pv.other.cancelled.join(), 'Yes ' + cy.makespan + ' -> No ' + cn.makespan + ' A7', 'flip preview compares both states before applying');
  const rev = reviveProject(E, serializeProject(no));
  eq(rev.activities.find(a => a.id === 'SW1').sw.state + ' ' + rev.activities.find(a => a.id === 'A7').cancelled + ' ' + rev.activities.find(a => a.id === 'A7').cx.dur, 'No true 9', 'switch state and the cancelled branch survive a saved version');
});

t('F61 trigger: deterministic not occurring, most likely schedule, Monte Carlo draws', () => {
  // T1 (30 %) after A7: rework A7R (4 wd) before A9
  const base = pilingSwitch();
  const acts = base.activities.flatMap(a => (a.id === 'A9' ? [{ id: 'T1', name: 'Pile re-drive risk', dur: 0, preds: [{ id: 'A7', type: 'FS', lag: 0 }], req: {}, cal: 'wd5', dph: 'Trigger', trig: { prob: 30, mc: true, desc: 'Obstructions in zone A' } },
    { id: 'A7R', name: 'Re-drive piles', dur: 4, preds: [{ id: 'T1', type: 'FS', lag: 0 }], req: { PIL: 1 }, cal: 'wd5' }, { ...a, preds: [...a.preds, { id: 'A7R', type: 'FS', lag: 0 }] }] : [a]));
  const p = SW.applyBranches({ ...base, activities: acts }).project;
  eq(SW.applyBranches(p).cancelled.join(), 'A7X,A7R', 'deterministic: the 30 % trigger does not occur, A7R is cancelled');
  const ml = R(SW.setMostLikely(p, { on: true, rule: 'threshold', threshold: 25 }));
  ok(!ml.activities.find(a => a.id === 'A7R').cancelled && ml.activities.find(a => a.id === 'A7R').dur === 4, 'most likely schedule, threshold 25 %: the trigger occurs, A7R runs 4 wd');
  eq(E.wdBefore(ml.calendars.wd5, E.solveCPM(ml).makespan) - E.wdBefore(p.calendars.wd5, E.solveCPM(p).makespan), 4, 'and the finish moves 4 wd (A7R is on the critical path)');
  const ml2 = R(SW.setMostLikely(p, { on: true, rule: 'most_likely' }));
  ok(ml2.activities.find(a => a.id === 'A7R').cancelled, 'most likely branch: 30 % < 50 %, the trigger does not occur');
  const mc = SW.triggerMonteCarlo(p, { E, iterations: 1000, seed: 7 });
  ok(mc.fired.T1 > 250 && mc.fired.T1 < 350, 'Monte Carlo: T1 fires in about 30 % of 1,000 iterations (' + mc.fired.T1 + ')');
  eq(mc.mostLikely.key + ' ' + (+mc.mostLikely.prob.toFixed(2)), '0 0.7', 'select most likely schedule: "T1 does not fire" (70 %)');
  eq(mc.finishes[mc.picked], E.solveCPM(p).makespan, 'the picked iteration is a T1-not-fired schedule: the deterministic finish');
  eq(JSON.stringify(SW.triggerMonteCarlo(p, { E, iterations: 1000, seed: 7 }).fired), JSON.stringify(mc.fired), 'same seed, same draws');
});

t('F61 Spider project: import keeps switches and conditions, the editor flips through the source', () => {
  const p0 = spider(swFile('Yes'));
  const swa = p0.activities.find(a => a.id === 'SW'), na = p0.activities.find(a => a.id === 'N');
  eq(swa.dph + ' ' + swa.sw.state + ' ' + na.cancelled + ' ' + na.dur, 'Switch Yes true 0', 'import: SW is a Switch (state Yes), N is cancelled at zero duration');
  eq(p0.activities.find(a => a.id === 'Y').preds.map(p => p.id + ':' + p.cond).join(), 'SW:Yes', 'the link condition is kept');
  eq(p0.activities.find(a => a.id === 'J').predsOff.map(p => p.id + (p.cx ? '*' : '')).join(), 'N*', 'the join keeps the cancelled branch link, not scheduled');
  const q = commit(R(SW.setSwitch(p0, 'SW', { state: 'No' })));
  eq(q.spiderSource.activities.find(r => r.Code === 'SW').f_SwitchState, 'No', 'f_SwitchState written to the source');
  eq(finOf(q, 'J'), '2024-01-08 17:00', 'the minute CPM follows: J after N, Mon 8 Jan 17:00');
  eq(q.activities.find(a => a.id === 'N').dur + ' ' + q.activities.find(a => a.id === 'Y').cancelled, '5 true', 'day grid: N back at 5 d (40 h from the source), Y cancelled');
  ok(!spiderAnalysis(q).stale && !syncSpiderSource(q).changed, 'the source and the day grid agree');
  const lc = commit(R(SW.setLinkCond(q, 'SW', 'Y', 'FS', 'Always')));
  eq(lc.spiderSource.links.find(l => l.PredCode === 'SW' && l.SuccCode === 'Y').f_LinkCondition + ' ' + !!lc.activities.find(a => a.id === 'Y').cancelled, 'Always false', 'an Always link: Y runs whatever the state');
  ok(!spiderAnalysis(lc).stale, 'still live');
});

// ================================================================ F69 Interruptions
t('F69 Spider engine: continuous work keeps an activity inside one working interval (forward and backward)', () => {
  // A 2 h Mon 08-10 -> P 3 h. Plain: 10-12 + 13-14 -> 14:00. Continuous: 10-12 is too short, P runs 13-16
  const f = (cont) => build({ acts: [act('A', 2), act('P', 3, cont ? { f_ContinuousWork: 'Yes' } : {}), act('Z', 16)], links: [link('A', 'P')] });
  eq(finOf(spider(f(false)), 'P'), '2024-01-01 14:00', 'plain: P straddles lunch, Mon 14:00');
  const a = spiderAnalysis(spider(f(true)));
  eq(iso(a.byCode.get('P').ES) + ' -> ' + iso(a.byCode.get('P').EF), '2024-01-01 13:00 -> 2024-01-01 16:00', 'continuous: P Mon 13:00-16:00');
  // backward: the project ends Tue 17:00 (Z 16 h); P's latest continuous window is Tue 13:00-16:00? no: 14:00-17:00
  eq(iso(a.byCode.get('P').LS) + ' -> ' + iso(a.byCode.get('P').LF), '2024-01-02 14:00 -> 2024-01-02 17:00', 'continuous late dates: Tue 14:00-17:00');
  eq(a.byCode.get('P').tfH, 9, 'total float 9 h (Mon 13:00 -> Tue 14:00 in working hours)');
});

// RSC: R1 capacity 1. X 16 h on R1 is interruptible (Split = Yes); Y 8 h on R1 is fixed on Tuesday (StartDir Tue 08:00) and levelled first
const rscFile = (x = {}, sched = null) => build({
  acts: [act('X', 16, { Split: 'Yes', ...x }), act('Y', 8, { StartDir: sd(2024, 1, 2, 8) })],
  over: { resources: [{ Code: 'R1', Name: 'Crane', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'X', ResCode: 'R1', Number: '1', Load: '100' }, { OperCode: 'Y', ResCode: 'R1', Number: '1', Load: '100' }], ...(sched ? { schedmate: { interruptions: sched } } : {}) },
});
const levelX = (spj) => { const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj); const yi = net.tasks.findIndex(t => t.code === 'Y'); return { net, r: RSC.solveSpiderRsc(net, model, { priorityValues: net.tasks.map((_, i) => (i === yi ? 0 : 1)) }) }; };
t('F69 Spider RSC: a Split activity is interrupted by a shortage, minimum chunk and restrict limit respected; off by default', () => {
  const off = levelX(rscFile());
  const xi = off.net.tasks.findIndex(t => t.code === 'X');
  eq(iso(off.r.S[xi]) + ' -> ' + iso(off.r.F[xi]), '2024-01-03 08:00 -> 2024-01-04 17:00', 'interruptions off (default): X waits for Y (its start rolls to Wed 08:00) and runs Wed-Thu');
  const on = levelX(rscFile({}, { mode: 'allow' }));
  eq(iso(on.r.S[xi]) + ' -> ' + iso(on.r.F[xi]), '2024-01-01 08:00 -> 2024-01-03 17:00', 'allowed: X works Mon, pauses Tue for Y, resumes Wed -> Wed 17:00');
  eq(on.r.pieces[xi].map(([a, b]) => iso(a).slice(5) + '-' + iso(b).slice(11)).join(' | '), '01-01 08:00-12:00 | 01-01 13:00-17:00 | 01-03 08:00-12:00 | 01-03 13:00-17:00', 'working intervals of the split bar');
  eq(JSON.stringify(on.r.interruptions[xi].map(p => [iso(p.from), iso(p.to), p.by])), '[["2024-01-01 17:00","2024-01-03 08:00",["Y"]]]', 'one interruption Mon 17:00 -> Wed 08:00 by Y');
  const chunk = levelX(rscFile({ f_InterruptNotLong: 'Yes', f_InterruptNotLongDur: '10', f_InterruptNotLongUnit: 'Hour' }, { mode: 'allow' }));
  eq(iso(chunk.r.F[xi]), '2024-01-04 17:00', 'continuous performance not less than 10 h: the 8 h Monday window is skipped, X runs Wed-Thu');
  eq(iso(levelX(rscFile({}, { mode: 'restrict', restrictH: 4 })).r.F[xi]), '2024-01-04 17:00', 'restrict interruptions to 4 h: the 8 h pause is too long, X runs Wed-Thu');
  eq(iso(levelX(rscFile({}, { mode: 'restrict', restrictH: 8 })).r.F[xi]), '2024-01-03 17:00', 'restrict to 8 h: the pause fits, Wed 17:00');
  eq(iso(levelX(rscFile({ Split: 'No' }, { mode: 'allow' })).r.F[xi]), '2024-01-04 17:00', 'a non-interruptible activity keeps contiguous placement');
  const yi = on.net.tasks.findIndex(t => t.code === 'Y');
  eq(iso(on.r.S[yi]) + ' -> ' + iso(on.r.F[yi]), '2024-01-02 08:00 -> 2024-01-02 17:00', 'Y keeps Tuesday');
});

t('F69 stages on the day grid: the duration includes the lags, the split bar shows the gaps; j301_1 stays 43', () => {
  const p0 = E.buildConstruction();
  ok(/add up to 90 %/.test(IN.setStages(p0, 'A12', [{ pct: 50, lag: 2 }, { pct: 40, lag: 0 }]).error), 'stage volumes must add up to 100 %');
  // A12 Ground slab A 6 wd in two stages of 50 % with 2 wd before the second: 3 + 2 + 3 = 8 wd
  const p1 = R(IN.setStages(p0, 'A12', [{ pct: 50, lag: 2 }, { pct: 50, lag: 0 }]));
  const a = p1.activities.find(x => x.id === 'A12');
  eq(a.dur + ' ' + a.intr.workDur, '8 6', 'duration = 6 wd of work + 2 wd lag = 8 wd');
  const c = E.solveCPM(p1), pcs = IN.stagePiecesDays(p1, a, c.S.A12, E), cal = p1.calendars.wd5;
  eq(pcs.map(x => E.wdBetween(cal, x.s, x.f)).join(' + '), '3 + 3', 'two pieces of 3 wd');
  eq(E.wdBetween(cal, pcs[0].f, pcs[1].s) + ' ' + pcs[1].f + '=' + c.F.A12, '2 ' + c.F.A12 + '=' + c.F.A12, 'a 2 wd gap, and the last piece ends where the CPM ends A12');
  { // SP-06-25: the Gantt draws the pauses between stage pieces (same pieces as the F69 bar)
    const gp = IN.stageGapsDays(p1, a, c.S.A12, E);
    eq(gp.length, 1, 'one pause between two stages');
    eq(gp[0].x0 + ' ' + gp[0].x1, pcs[0].f + ' ' + pcs[1].s, 'the pause runs from the end of piece 1 to the start of piece 2');
    eq(IN.stageGapsDays(p0, p0.activities.find(x => x.id === 'A12'), c.S.A12, E).length, 0, 'no stages, no pause');
  }
  { // SP-06-24 (SCH-011): adding a link between an interruptible activity and the one that interrupts it is refused
    const run = { net: { tasks: [{ code: 'A12' }, { code: 'A13' }, { code: 'A14' }] }, res: { interruptions: [[{ by: ['A14'] }], null, null] } };
    const stub = { activities: [{ id: 'A12', preds: [] }, { id: 'A13', preds: [] }, { id: 'A14', preds: [] }] };
    const lk = (pred, succ) => LK.addLink(stub, { pred, succ });
    ok(/SCH-011/.test(IN.interrupterLinkError(stub, lk('A14', 'A12').project, run)), 'A14 -> A12 refused: A14 interrupts A12');
    ok(/SCH-011/.test(IN.interrupterLinkError(stub, lk('A12', 'A14').project, run)), 'A12 -> A14 refused too (either direction)');
    eq(IN.interrupterLinkError(stub, lk('A13', 'A12').project, run), null, 'a link to an activity that does not interrupt is fine');
    eq(IN.interrupterLinkError(stub, lk('A14', 'A12').project, null), null, 'without a levelled run there is nothing to check');
    eq(LK.addLink(stub, { pred: 'A14', succ: 'A12', run }).error.slice(0, 7), 'SCH-011', 'addLink takes the run and refuses');
  }
  eq(IN.stageRows(p1, a).map(r => r.stage + ':' + r.pct + '%/' + r.workH + 'h+' + r.lag).join(' '), '1:50%/24h+2 2:50%/24h+0', 'stage table: volume share, hours, lag');
  eq(R(IN.setStages(p1, 'A12', null)).activities.find(x => x.id === 'A12').dur, 6, 'removing the stages gives the 6 wd back');
  const j = E.buildJ30();
  eq(E.createOptimizer ? E.solveCPM(j).makespan : 0, 38, 'j301_1 CPM 38 (engine untouched)');
});

t('F69 Spider project: Split / continuous / minimum chunk and the option travel through the source; levelling interrupts; the rule check', () => {
  const p0 = spider(rscFile({ Split: 'No' }));
  let p = R(IN.setInterruptible(p0, 'X', { split: true, minChunk: 2, minChunkUnit: 'Hour' }));
  p = commit(R(IN.setOptions(p, { mode: 'allow' })));
  const row = p.spiderSource.activities.find(r => r.Code === 'X');
  eq(row.Split + ' ' + row.f_InterruptNotLong + ' ' + row.f_InterruptNotLongDur + ' ' + row.f_InterruptNotLongUnit + ' ' + JSON.stringify(p.spiderSource.schedmate.interruptions), 'Yes Yes 2 Hour {"mode":"allow","restrictH":0}', 'source: Split, f_InterruptNotLong Yes + f_InterruptNotLongDur, option');
  const re = spider(p.spiderSource);
  eq(JSON.stringify(re.activities.find(a => a.id === 'X').intr), '{"split":true,"continuous":false,"minChunk":2,"minChunkUnit":"Hour"}', 're-import reads them back');
  const net = NW.networkFromSpider(p.spiderSource), model = RSC.readSpiderResourceModel(p.spiderSource), yi = net.tasks.findIndex(t => t.code === 'Y'), xi = net.tasks.findIndex(t => t.code === 'X');
  const r = RSC.solveSpiderRsc(net, model, { priorityValues: net.tasks.map((_, i) => (i === yi ? 0 : 1)) });
  eq(iso(r.F[xi]) + ' ' + r.interruptions[xi].length, '2024-01-03 17:00 1', 'levelled from the project source: X interrupted once by Y, Wed 17:00');
  const q = commit(R(IN.setStages(p, 'X', [{ pct: 50, lag: 1 }, { pct: 50, lag: 0 }])));
  eq(q.activities.find(a => a.id === 'X').dur + ' ' + q.spiderSource.activities.find(rw => rw.Code === 'X').DurPlan + ' ' + q.spiderSource.workInterruptions.length, '3 24 2', 'stages: 2 d work + 1 d lag = 3 d = 24 h in the source, two stage rows');
  eq(JSON.stringify(spider(q.spiderSource).activities.find(a => a.id === 'X').intr.stages), '[{"pct":50,"lag":1},{"pct":50,"lag":0}]', 'the stages round-trip through the source');
  ok(!spiderAnalysis(q).stale, 'the Spider view stays live');
  const fake = { net: { tasks: [{ code: 'X' }, { code: 'Y' }] }, res: { interruptions: [[{ by: ['Y'] }], null] } };
  const linkedP = { ...q, activities: q.activities.map(a => (a.id === 'X' ? { ...a, preds: [{ id: 'Y', type: 'SS', lag: 0 }] } : a)) };
  eq(JSON.stringify(IN.linkedInterrupters(linkedP, fake)), '[{"activity":"X","by":"Y"}]', 'rule: an interruptible activity linked to the activity that interrupts it is reported');
  eq(IN.linkedInterrupters(q, fake).length, 0, 'no link, no warning');
});

console.log(`\ntest-ws-c02: ${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
