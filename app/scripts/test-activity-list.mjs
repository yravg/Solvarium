// WF-T09: an Excel / CSV activity list (ID, name, duration, predecessors; no dates) becomes a schedule, offline.
// Hand-computed cases on synthetic lists only. Usage (from app/): node scripts/test-activity-list.mjs
import { readFileSync } from 'node:fs';
import { mapListHeader, readActivityList, listAsk, listReply } from '../src/io/activityList.js';
import { readSchedule, readWorkbook } from '../src/io/readSchedule.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { IMPORT_CODES, isImportError } from '../src/io/importError.js';
import { checkModel } from '../src/workspace/logic/homeImport.js';
import { fileRole } from '../src/agent/fileRole.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const enc = (s) => new TextEncoder().encode(s);
const sample = (f) => readFileSync(new URL('../public/samples/' + f, import.meta.url));
const ab = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);

console.log('header mapping');
{
  const m = mapListHeader(['Activity ID', 'Activity Name', 'Duration (days)', 'Predecessors', 'WBS']);
  ok(m && m.cols.id === 0 && m.cols.name === 1 && m.cols.dur === 2 && m.cols.preds === 3 && m.cols.wbs === 4 && m.unit === 'd', 'P6-style header: id, name, duration (days), predecessors, WBS');
  const w = mapListHeader(['Code', 'Description', 'Dur (wks)', 'Pred', 'Start', 'Calendar']);
  ok(w && w.cols.id === 0 && w.cols.name === 1 && w.cols.dur === 2 && w.unit === 'w' && w.cols.start === 4 && w.cols.cal === 5, 'code / description / dur (wks) / start / calendar');
  const a = mapListHeader(['Activity', 'Description', 'Days', 'Depends on']);
  ok(a && a.cols.id === 0 && a.cols.name === 1 && a.cols.preds === 3, '"Activity" beside a description column is the id');
  const n = mapListHeader(['Task Name', 'Duration', 'Predecessors']);
  ok(n && n.cols.id === -1 && n.cols.name === 0, 'no id column: the name column alone (ids are row numbers)');
  ok(mapListHeader(['Item', 'Cost', 'Supplier']) === null, 'a cost table is not an activity list');
  ok(mapListHeader(['Activity ID', 'Activity Name', 'Predecessors']) === null, 'no duration column: not a list the engine can schedule');
}

console.log('a list with lags (public/samples/activity-list-lags.csv), start given');
{
  const r = readSchedule(ab(sample('activity-list-lags.csv')), 'activity-list-lags.csv', { listStart: '2027-03-01' });
  const L = r.meta.list, by = Object.fromEntries(r.project.activities.map(a => [a.id, a]));
  ok(r.kind === 'XLSX' && r.layout === 'list', 'read as an activity list (layout "list")');
  ok(r.project.activities.length === 6 && L.links === 6 && L.refused.length === 0, '6 activities, 6 links, nothing refused');
  ok(JSON.stringify(by.A30.preds) === JSON.stringify([{ id: 'A20', type: 'FS', lag: 2 }]), 'A20FS+2 -> FS lag 2');
  ok(JSON.stringify(by.A40.preds) === JSON.stringify([{ id: 'A10', type: 'SS', lag: 3 }]), 'A10 SS +3 -> SS lag 3');
  ok(JSON.stringify(by.A50.preds) === JSON.stringify([{ id: 'A30', type: 'FS', lag: 0 }, { id: 'A40', type: 'FF', lag: 1 }]), '"A30, A40FF+1d" -> two links, FF lag 1 (the d unit read)');
  ok(by.A10.wbs === 'Site' && by.A60.dur === 0, 'WBS kept; a 0 duration is a milestone');
  ok(r.meta.day0 === '2027-03-01' && r.meta.dataDate === '2027-03-01' && L.start === '2027-03-01' && L.startFrom === 'given', 'day 0 = data date = the start given (the first version is dated by it, WF-T04)');
  // hand CPM on the 5-day week from Mon 1 Mar 2027: A10 d0-4 (EF 5); A20 Mon 8 .. Fri 19 (EF 19); A30 after 2 wd lag: Wed 24 .. Mon 29 (EF 29);
  // A40 SS+3: Thu 4 .. Wed 24 (EF 24); A50 Tue 30 .. Thu 8 Apr (EF 39), FF+1 (25) does not bind; A60 milestone at 39. Finish = day 38 = 2027-04-08
  ok(L.makespan === 39 && L.finish === '2027-04-08', 'engine finish 2027-04-08 (makespan 39 calendar days), as computed by hand');
  ok(L.mapping.map(x => x.field + '=' + x.header).join(',') === 'id=Activity ID,name=Activity Name,dur=Duration (days),preds=Predecessors,wbs=WBS', 'the mapping says which header fed which field');
}

console.log('a list with bad rows (public/samples/activity-list-bad-rows.csv), start from the clock');
{
  const r = readSchedule(ab(sample('activity-list-bad-rows.csv')), 'activity-list-bad-rows.csv', { today: '2027-01-04' });
  const L = r.meta.list, ids = r.project.activities.map(a => a.id), by = Object.fromEntries(r.project.activities.map(a => [a.id, a]));
  ok(ids.join() === '1,2,5,8', 'rows 1, 2, 5, 8 kept: ' + ids.join());
  const why = Object.fromEntries(L.refused.map(x => [x.row, x.reason]));
  ok(/whole number/.test(why[4]) && /repeats/.test(why[5]) && /no name/.test(why[7]) && /whole number/.test(why[8]), 'refused rows 4 (abc), 5 (repeated ID), 7 (no name), 8 (2.5 days), with the reason: ' + JSON.stringify(why));
  ok(L.refused.length === 4 && r.meta.warnings.length >= 4, 'every refused row is a warning line of the import check');
  ok(by[5].dur === 10 && by[8].dur === 2 && by[2].dur === 10, '"10 days" = 10, "2w" = 10, "16h" = 2 working days');
  ok(JSON.stringify(by[5].preds) === '[{"id":"2","type":"FS","lag":0}]' && JSON.stringify(by[8].preds) === '[{"id":"5","type":"FS","lag":0}]', 'links to unknown or refused rows are left out');
  ok(L.droppedLinks.length === 2 && L.droppedLinks.every(d => /not in the list|refused/.test(d.reason)), 'the two links left out are listed: ' + JSON.stringify(L.droppedLinks));
  ok(L.start === '2027-01-04' && L.startFrom === 'today', 'no start in the file or the message: today');
  // 1 (0) -> 2 (10 wd, Mon 4 .. Fri 15 Jan, EF 12) -> 5 (10 wd, Mon 18 .. Fri 29, EF 26) -> 8 (2 wd, Mon 1 .. Tue 2 Feb, EF 30): finish day 29 = 2027-02-02
  ok(L.finish === '2027-02-02', 'engine finish 2027-02-02: ' + L.finish);
}

console.log('an .xlsx list (no id column, weeks, start column, calendar column)');
{
  const buf = writeXlsx([{ name: 'Programme', rows: [
    ['Subcontract programme'], [],
    ['Task Name', 'Duration (weeks)', 'Predecessors', 'Start', 'Calendar'],
    ['Set out', 1, '', '2027-03-01', '5 day'],
    ['Pile', 2, '1', '', '6 day'],
    ['Cure', 1, '2', '', '7 day'],
    ['Cap', 1, '3SS+2', '2027-03-29', ''],
  ] }]);
  const r = readWorkbook(buf, { today: '2027-01-04' }), L = r.project && r.meta.list, by = Object.fromEntries(r.project.activities.map(a => [a.id, a]));
  ok(r.layout === 'list' && r.project.activities.map(a => a.id).join() === '1,2,3,4', 'header found below a title row; ids are row numbers 1..4');
  ok(by[1].dur === 5 && by[2].dur === 12 && by[3].dur === 7 && by[4].dur === 5, 'weeks x working days of the row calendar: 5, 12 (6-day), 7 (7-day), 5');
  ok(by[2].cal === 'wd6' && by[3].cal === 'all7' && by[1].cal === 'wd5' && r.project.calendars.wd6, 'calendar column: 5 day, 6 day, 7 day');
  ok(L.start === '2027-03-01' && L.startFrom === 'file', 'the earliest start in the file is day 0');
  ok(by[4].cstr && by[4].cstr.type === 'SNET' && by[4].cstr.day === 28 && !by[1].cstr, 'a later start is a start-no-earlier-than (day 28)');
}

console.log('a cycle is broken and reported');
{
  const r = readActivityList([['ID', 'Name', 'Duration', 'Predecessors'], ['A', 'One', 1, 'C'], ['B', 'Two', 1, 'A'], ['C', 'Three', 1, 'B']], { start: '2027-03-01' });
  ok(r.ok && r.value.meta.list.droppedLinks.length === 1 && /loop/.test(r.value.meta.list.droppedLinks[0].reason), 'one link of the loop A -> B -> C -> A is left out and named');
  ok(r.ok && r.value.meta.list.finish === '2027-03-03', 'the rest schedules: 3 one-day activities in series, finish Wed 3 Mar');
}

console.log('refusals');
{
  const none = readActivityList([['ID', 'Name', 'Duration'], ['A', '', 'x']], { start: '2027-03-01' });
  ok(!none.ok && none.code === 'NO_ROWS' && /no name/.test(none.error), 'no row readable: a typed refusal naming the reasons');
  ok(!readActivityList([['Item', 'Cost']], {}).ok && readActivityList([['Item', 'Cost']], {}).code === 'NO_HEADER', 'no header: NO_HEADER');
  let code = null;
  try { readSchedule(ab(enc('Item,Cost,Supplier\nCement,100,ACME\nSand,40,ACME\n')), 'costs.csv', {}); } catch (e) { code = isImportError(e, IMPORT_CODES.NO_TASK_TABLE) ? 'NO_TASK_TABLE' : e.message; }
  ok(code === 'NO_TASK_TABLE', 'a workbook that is not a list still ends as NO_TASK_TABLE (WF-T02 reads it as context)');
  ok(fileRole('costs.csv', { bytes: enc('Item,Cost,Supplier\nCement,100,ACME\nSand,40,ACME\n') }) === 'table-context', 'fileRole: the cost table stays table-context');
  ok(fileRole('activity-list-lags.csv', { bytes: sample('activity-list-lags.csv') }) === 'schedule', 'fileRole: the list is a schedule');
}

console.log('the import check and the chat');
{
  const r = readSchedule(ab(sample('activity-list-bad-rows.csv')), 'activity-list-bad-rows.csv', { listStart: '2027-01-04' });
  const c = checkModel({ kind: r.kind, name: 'activity-list-bad-rows.csv', project: r.project, meta: r.meta });
  ok(c.list && c.list.finish === '2027-02-02' && c.list.refused === 4 && c.list.start === '2027-01-04', 'checkModel carries start, engine finish and the refused count');
  ok(/ID ← ID/.test(c.list.mapping) && /Duration ← Dur/.test(c.list.mapping), 'checkModel names the mapping: ' + c.list.mapping);
  ok(listAsk('build a schedule from this', '2026-11-09') && listAsk('make this a schedule starting 1 March', '2026-11-09').start === '2027-03-01', '"build a schedule from this"; "starting 1 March" is the next 1 March');
  ok(listAsk('make this a schedule starting 2027-05-03', '2026-11-09').start === '2027-05-03' && listAsk('turn it into a programme', '2026-11-09'), 'ISO start; "turn it into a programme"');
  ok(!listAsk('what is the critical path?', '2026-11-09') && !listAsk('new schedule for a 12 km pipeline', '2026-11-09'), 'other questions and the New schedule wizard sentence are not list asks');
  const t = listReply(r.meta, 'activity-list-bad-rows.csv');
  ok(/4 activities/.test(t) && /4 rows? refused/.test(t) && /Row 4/.test(t) && /02\/02\/2027/.test(t) && /\*\*Import\*\*/.test(t), 'the chat preview: counts, refused rows with reasons, engine finish, how to accept');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
