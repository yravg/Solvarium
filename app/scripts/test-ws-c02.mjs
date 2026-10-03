// Cluster c02 (calendars, activity types, links, structure, switches, interruptions): the pure logic behind the F03 F04 F15 F21 F61 F69
// windows. Synthetic Spider JSON (scripts/spider-synth.mjs: 2024-01-01 is a Monday; CAL = Mon-Fri 08-12 + 13-17, RC = Mon-Fri 08-16,
// C24 = round the clock) and the Riverside demo; every moment below is hand-computed in the comment next to it and checked against
// the Spider minute CPM the app runs (analysis/parity/api.js spiderAnalysis) or the day-grid engine. No client data.
//
// Usage: npm run test:ws-c02
import * as E from '../src/engine/engine.js';
import * as SP from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { syncSpiderSource } from '../src/io/spiderEdit.js';
import { serializeProject, reviveProject } from '../src/projects/store.js';
import { build, act, link, sd, iso } from './spider-synth.mjs';
import * as CB from '../src/workspace/logic/calendarBook.js';
import * as CC from '../src/workspace/logic/c02common.js';
import * as AT from '../src/workspace/logic/activityTypes.js';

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

console.log(`\ntest-ws-c02: ${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
