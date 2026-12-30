// Wave 4 gap audit, second half: the rows whose status was stale or whose missing part was small and documented. Each block names its audit row.
//   IMP-002  MS Project XML: link lags, resources and assignments, baseline, outline WBS, the MSP UID kept as the alternate key (F16.uids)
//   REF-001  reference books also hold scripts, filters, formulas and report templates as typed (text) tables (PRD 13.1: stored, not applied)
//   GRP-004  comments / chat on a phase (server target phase:<code>), next to schedule, activity and thread
// Synthetic hand-built files only; nothing here is claimed as "same as Spider" (REF-001 and GRP-004 follow the PRD sentence, the book kinds are ASSUMED as text tables).
// Usage: node scripts/test-audit2-rows.mjs   (npm run test:audit2-rows)
import { createServer } from 'node:http';
import '../src/i18n/ws/register.ts';
import { mspxmlToProject } from '../src/io/mspxml.ts';
import * as NB from '../src/workspace/logic/normBooks.ts';
import { targetOf } from '../src/workspace/logic/collab.ts';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

console.log('IMP-002 MS Project XML');
{
  const wd = (d, on) => '<WeekDay><DayType>' + d + '</DayType><DayWorking>' + on + '</DayWorking>' + (on ? '<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>' : '') + '</WeekDay>';
  const task = (uid, name, hours, extra = '') => '<Task><UID>' + uid + '</UID><ID>' + uid + '</ID><Name>' + name + '</Name><Type>0</Type><IsNull>0</IsNull><WBS>' + uid + '</WBS><OutlineNumber>1.' + uid + '</OutlineNumber><OutlineLevel>2</OutlineLevel><Summary>0</Summary><Duration>PT' + hours + 'H0M0S</Duration>' + extra + '</Task>';
  const X = '<?xml version="1.0" encoding="UTF-8"?><Project xmlns="http://schemas.microsoft.com/project"><SaveVersion>14</SaveVersion><Name>P</Name><StartDate>2026-01-05T08:00:00</StartDate><CalendarUID>1</CalendarUID><MinutesPerDay>480</MinutesPerDay>'
    + '<Calendars><Calendar><UID>1</UID><Name>Std</Name><IsBaseCalendar>1</IsBaseCalendar><WeekDays>' + wd(1, 0) + [2, 3, 4, 5, 6].map(d => wd(d, 1)).join('') + wd(7, 0) + '</WeekDays></Calendar></Calendars>'
    + '<Tasks><Task><UID>0</UID><ID>0</ID><Name>P</Name><OutlineLevel>0</OutlineLevel><Summary>1</Summary></Task><Task><UID>1</UID><ID>1</ID><Name>Phase</Name><WBS>1</WBS><OutlineNumber>1</OutlineNumber><OutlineLevel>1</OutlineLevel><Summary>1</Summary></Task>'
    + task(10, 'A', 16) + task(11, 'B', 8, '<PredecessorLink><PredecessorUID>10</PredecessorUID><Type>1</Type><LinkLag>4800</LinkLag><LagFormat>7</LagFormat></PredecessorLink><Baseline><Number>0</Number><Start>2026-01-12T08:00:00</Start><Finish>2026-01-12T17:00:00</Finish></Baseline>')
    + '</Tasks><Resources><Resource><UID>7</UID><ID>1</ID><Name>Crane</Name><Type>1</Type><Initials>CR</Initials><MaxUnits>2</MaxUnits></Resource></Resources><Assignments><Assignment><UID>1</UID><TaskUID>10</TaskUID><ResourceUID>7</ResourceUID><Units>1</Units></Assignment></Assignments></Project>';
  const { project: p } = mspxmlToProject(X), A = Object.fromEntries(p.activities.map(a => [a.id, a]));
  eq([A['10'].dur, A['11'].dur], [2, 1], 'durations in working days (16 h, 8 h on an 8 h day)');
  eq(A['11'].preds, [{ id: '10', type: 'FS', lag: 1 }], 'a link keeps its type and its lag (4800 tenths of a minute = 8 h = 1 day)');
  eq([A['10'].req, p.resources.map(r => [r.id, r.cap, r.p6Id])], [{ CR: 1 }, [['CR', 2, '7']]], 'resource with its MaxUnits and the assignment units on the activity; the resource UID is kept');
  eq([A['11'].tgtStart, A['11'].tgtFinish], [7, 8], 'baseline 0 start / finish become the target dates');
  eq([A['10'].wbs, A['11'].wbs], ['1', '1'], 'the summary task is the WBS phase of its leaves');
  const IW = await import('../src/workspace/logic/importWizard.ts');
  const w = IW.analyze({ files: [{ name: 'p.xml', bytes: new TextEncoder().encode(X) }] });
  eq(w.ok && w.project.ext.F16.uids, { 10: '10', 11: '11' }, 'the MSP UID of every activity is kept as the alternate key (F16.uids)');
}

console.log('REF-001 reference books of text');
{
  eq(NB.TEXT_KINDS, ['script', 'filter', 'formula', 'report'], 'four text kinds beside the six numeric ones');
  eq(NB.RULEBOOK_KINDS, ['credit', 'risk'], 'Rule Book adds credit and risk');
  ok([...NB.TEXT_KINDS, ...NB.RULEBOOK_KINDS].every(k => NB.KINDS.includes(k)) && NB.KINDS.length === 43 && new Set(NB.KINDS).size === 43, 'all 43 book kinds are registered exactly once');
  const b = NB.newBook({ code: 'MY-FLT', kind: 'filter', rows: [{ key: 'Late starters', value: 'Start > 2026-03-01 and Critical = Yes' }] });
  eq(NB.validateBook(b), [], 'a filter book with named text rows passes the gate');
  eq(NB.validateBook({ ...b, rows: [{ key: 'X', value: '' }] }).map(p => p.code), ['row_value'], 'a text row needs text');
  eq(NB.validateBook({ ...b, rows: [{ key: 'x', value: 'a' }, { key: 'X', value: 'b' }] }).map(p => p.code), ['row_dup'], 'names are unique ignoring case');
  const back = NB.parseBooks(NB.booksToJson([b]));
  eq([back.problems, back.books[0].rows[0].value], [[], 'Start > 2026-03-01 and Critical = Yes'], 'JSON round trip keeps the text value');
  const sheet = NB.booksToSheets([b])[0].rows[1];
  eq(sheet.slice(0, 6), ['MY-FLT', 'filter', 1, '', 'Late starters', 'Start > 2026-03-01 and Critical = Yes'], 'the Norms sheet writes the text');
  const std = NB.standardBooks({ calendars: {}, resources: [] });
  eq(std.map(x => x.kind), NB.KINDS, 'one starter book per kind');
  ok(std.every(x => NB.validateBook(x).length === 0), 'every starter passes the gate');
  eq(NB.applyNorms({ activities: [] }, b).problems.map(p => p.code), ['not_applicable'], 'a text book is stored, not applied (ASSUMED: the PRD gives no application rule)');
  eq([{ books: [{ code: 'a', kind: 'filter', rows: [null] }] }, { books: [{ code: 'a', kind: 'filter', rows: 'x' }] }].map(o => NB.parseBooks(o).problems.map(p => p.code).join()), ['row_key,row_value', 'no_rows'], 'a malformed import (null row, rows not a list) is reported, not thrown');
  eq(NB.validateBook(NB.newBook({ code: 'P', kind: 'productivity', rows: [{ key: 'ZEM_EX', value: 'text' }] })).map(p => p.code), ['row_value'], 'a numeric book still needs a number above 0');
}

console.log('GRP-004 comments on a phase');
{
  eq(targetOf('phase', '1.2'), 'phase:1.2', 'client target of a phase');
  const mailer = memoryMailer(), db = await openTestDb(), srv = createServer(createApp({ db, mailer }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const call = async (method, path, body, session) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
  };
  await call('POST', '/api/auth/link', { email: 'ana@x.test' });
  const m = [...mailer.outbox].reverse().find(x => x.to === 'ana@x.test');
  const ana = (/sm_session=([^;]+)/.exec((await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: 'ana' })).cookie) || [])[1];
  const org = (await call('POST', '/api/orgs', { name: 'Org' }, ana)).body.id, url = `/api/orgs/${org}/comments`;
  eq((await call('POST', url, { project: 'RIV', target: 'phase:1.2', body: 'ground floor slab' }, ana)).status, 200, 'a comment on phase 1.2 is accepted');
  const list = await call('GET', url + '?project=RIV&target=' + encodeURIComponent('phase:1.2'), null, ana);
  eq(list.body.comments.map(c => [c.target, c.body]), [['phase:1.2', 'ground floor slab']], 'and listed under that phase only');
  eq((await call('GET', url + '?project=RIV&target=activity%3AA1', null, ana)).body.comments.length, 0, 'not under an activity');
  eq((await call('POST', url, { project: 'RIV', target: 'phase:a b', body: 'x' }, ana)).status, 400, 'a malformed phase target is refused');
  srv.closeAllConnections(); srv.close();
}

console.log(`audit2-rows: ${n - fails} of ${n} checks passed`);
process.exitCode = fails ? 1 : 0;
