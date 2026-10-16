// Wave D step 7 (Spider help: Reference properties / References, Search/replace window, Export/import from text files "First Lines", Export to Primavera XER
// "Use cost center as total cost", Export to Excel "Assignment Level", Message window with an image). Hand-computed. Usage: node scripts/test-hwd-step7.mjs   (npm run test:hwd-step7)
import * as E from '../src/engine/engine.js';
import * as RP from '../src/workspace/logic/refPaths.js';
import * as S from '../src/workspace/logic/selectionOps.js';
import * as TX from '../src/workspace/logic/tableExport.js';
import { buildExport } from '../src/workspace/logic/exportFormats.js';
import * as AC from '../src/workspace/logic/access.js';
import { parseXER } from '../src/io/xer.js';
import { linkOf } from '../src/workspace/logic/userFields.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

console.log('References: relative path, full path, storage name');
{
  eq(RP.toFull('docs/a.pdf', 'C:/Proj/Plan'), 'C:/Proj/Plan/docs/a.pdf', 'a relative path is joined to the base folder');
  eq(RP.toFull('..\\x.xlsx', 'C:\\Proj\\Plan'), 'C:\\Proj\\x.xlsx', '.. climbs one folder and the base style (backslash) is kept');
  eq(RP.toFull('D:/z/q.doc', 'C:/Proj'), 'D:/z/q.doc', 'a full path stays as it is');
  eq(RP.toRelative('C:\\Proj\\Plan\\docs\\a.pdf', 'C:\\Proj\\Plan'), 'docs\\a.pdf', 'full path under the base folder -> relative');
  eq(RP.toRelative('C:/Proj/x.xlsx', 'C:/Proj/Plan'), '../x.xlsx', 'a sibling folder needs ..');
  eq(RP.toRelative('c:/proj/Plan/a.pdf', 'C:/Proj/Plan'), 'a.pdf', 'drive letter and folders compare without case (Windows)');
  eq(RP.toRelative('D:/x', 'C:/Proj'), 'D:/x', 'another drive cannot be made relative');
  eq(RP.toRelative('https://site.org/a', 'C:/Proj'), 'https://site.org/a', 'a URL is left alone');
  eq(RP.toFull('https://site.org/a', 'C:/Proj'), 'https://site.org/a', 'a URL is left alone (full)');
  const st = [{ name: 'Main', path: 'C:/Proj' }, { name: 'Plans', path: 'C:/Proj/Plan' }];
  eq(RP.toStorageName('C:/Proj/Plan/a.pdf', st), '[Plans]/a.pdf', 'the longest matching storage names the file');
  eq(RP.toStorageName('C:/Proj/x.pdf', st), '[Main]/x.pdf', 'the shorter storage when only it matches');
  eq(RP.toStorageName('C:/Projects/x.pdf', st), 'C:/Projects/x.pdf', 'C:/Projects is not under C:/Proj (whole folders only)');
  eq(RP.fromStorageName('[Plans]/a.pdf', st), 'C:/Proj/Plan/a.pdf', 'a storage name goes back to the full path');
  eq(RP.fromStorageName('[Nope]/a.pdf', st), '[Nope]/a.pdf', 'an unknown storage is left alone');
  eq(['C:\\Proj\\a.pdf', 'c:/x/y', '\\\\srv\\share\\a', '[Main]/a.pdf', 'javascript:alert(1)', 'https://a.org'].map(x => linkOf(x).kind), ['path', 'path', 'path', 'path', 'unsafe', 'link'], 'a file path or a storage name is a reference (not a web link, not unsafe); other schemes stay unsafe');
  eq(RP.parseStorages('Main=C:/Proj\nbad line\nPlans = C:/Proj/Plan '), [{ name: 'Main', path: 'C:/Proj' }, { name: 'Plans', path: 'C:/Proj/Plan' }], 'storages are typed as name=path lines');
}

console.log('Search/replace: restrictions and case');
{
  const P = { activities: ['Pour Slab', 'Slab pour', 'Slabs', 'pour', 'slab'].map((name, i) => ({ id: 'A' + (i + 1), name })) };
  const ids = (o, q = 'slab', sc = 'both') => S.findMatches(P, q, sc, o);
  eq(ids(), ['A1', 'A2', 'A3', 'A5'], 'no restriction: the text anywhere in the cell');
  eq(ids({ restrict: 'begin' }), ['A2', 'A3', 'A5'], 'Cell beginning only');
  eq(ids({ restrict: 'word' }), ['A1', 'A2', 'A5'], 'Whole word only: Slabs is not the word slab');
  eq(ids({ caseSensitive: true }, 'Slab'), ['A1', 'A2', 'A3'], 'Case sensible');
  eq(ids({ restrict: 'word', caseSensitive: true }, 'Slab'), ['A1', 'A2'], 'word and case together');
  eq(ids({}, 'a2', 'ids'), ['A2'], 'column scope: the ID column only');
  eq(ids({ restrict: 'begin' }, 'a2', 'ids'), ['A2'], 'the restriction works on the ID column too');
  eq(ids({ restrict: 'begin' }, 'ab', 'names'), [], 'nothing begins with ab');
  const names = (r) => r.project.activities.map(a => a.name);
  eq(names(S.replaceNames(P, 'slab', 'Deck', null, { restrict: 'word' })), ['Pour Deck', 'Deck pour', 'Slabs', 'pour', 'Deck'], 'replace in whole words only');
  eq(names(S.replaceNames(P, 'slab', 'Deck', null, { restrict: 'begin' })), ['Pour Slab', 'Deck pour', 'Decks', 'pour', 'Deck'], 'replace at the cell beginning only');
  eq(names(S.replaceNames(P, 'Slab', 'Deck', null, { caseSensitive: true })), ['Pour Deck', 'Deck pour', 'Decks', 'pour', 'slab'], 'replace with case');
  eq(names(S.replaceNames(P, 'slab', 'Deck', ['A1'])), ['Pour Deck', 'Slab pour', 'Slabs', 'pour', 'slab'], 'old call without options is unchanged (case-free, anywhere)');
}

console.log('Text export: First Lines (Codes, Names)');
{
  const t = { title: 'T', cols: ['ID', 'Early start', 'Early start'], rows: [['A', 1, 2]] };
  eq(TX.columnCodes(t.cols), ['id', 'early_start', 'early_start_2'], 'codes: unique, lower case, underscores');
  const lines = (o) => TX.tableToCsv(t, o).replace(/^﻿/, '').trim().split('\r\n');
  eq(lines({}), ['ID,Early start,Early start', 'A,1,2'], 'default: the Names line only (as before)');
  eq(lines({ names: true, codes: true }), ['id,early_start,early_start_2', 'ID,Early start,Early start', 'A,1,2'], 'both: Codes first, Names second');
  eq(lines({ names: false, codes: true }), ['id,early_start,early_start_2', 'A,1,2'], 'Codes only');
  eq(lines({ names: false, codes: false }), ['A,1,2'], 'neither: the data lines only');
}

console.log('Excel / text: Assignment Level');
{
  const t = { title: 'Assignments', cols: ['Activity', 'Resource', 'Units'], rows: [['A', 'R1', 2], ['B', 'R2', 1]] };
  eq(TX.withAssignmentLevel(t).rows.map(r => r[3]), ['A', 'A'], 'every assignment row gets the letter A');
  eq(TX.withAssignmentLevel(t).cols, ['Activity', 'Resource', 'Units', 'Level'], 'in a new Level column');
  const t2 = { title: 'x', cols: ['Activity', 'Level'], rows: [['A', ''], ['B', 'P']] };
  eq(TX.withAssignmentLevel(t2).rows.map(r => r[1]), ['A', 'P'], 'an existing Level column: blanks become A, other values stay');
  const p = E.datasets.construction(), cpm = E.solveCPM(p), ctx = { E, project: p, cpm, res: cpm, startISO: '2024-07-15', stamp: 'day grid', custom: null, hoursPerDay: 8, resourceLinks: [] };
  const csv = buildExport(ctx, 'csv', { scope: 'table', table: 'assignments', assignmentLevel: true }).text.replace(/^﻿/, '').split('\r\n');
  ok(csv.includes('Activity,Resource,Units,Level') && /,A$/.test(csv[csv.indexOf('Activity,Resource,Units,Level') + 1]), 'the CSV export carries the option: a Level column with A');
}

console.log('XER: Use cost center as total cost');
{
  const p = E.buildDragFig1(), cpm = E.solveCPM(p);
  const first = p.activities[0].id, second = p.activities[1].id;
  const ctx = { E, project: p, cpm, res: cpm, startISO: '2024-07-15', stamp: 'day grid', custom: null, hoursPerDay: 8, resourceLinks: [],
    costCentres: () => [{ id: 'cc1', code: 'CC1', name: 'Labour' }], costByAct: (id) => (id === 'cc1' ? new Map([[first, { bac: 1500 }], [second, { bac: 250.5 }]]) : null) };
  const plain = parseXER(buildExport(ctx, 'xer', {}).text);
  ok(!plain.tables.PROJCOST, 'no cost centre chosen: the file is as before (no PROJCOST table)');
  const r = buildExport(ctx, 'xer', { costCentre: 'cc1' });
  ok(r.ok, 'the export with a cost centre is ok');
  const px = parseXER(r.text), taskCode = Object.fromEntries(px.tables.TASK.rows.map(t => [t.task_id, t.task_code]));
  const got = Object.fromEntries(px.tables.PROJCOST.rows.map(x => [taskCode[x.task_id], +x.target_cost]));
  eq(got, { [first]: 1500, [second]: 250.5 }, 'each activity carries the cost of the centre as its cost (target_cost)');
  ok(r.report.notes.some(n => /CC1/.test(n)), 'the report says which centre was used');
  const bad = buildExport(ctx, 'xer', { costCentre: 'zz' });
  ok(!bad.ok, 'an undefined cost centre is an error');
}

console.log('Chat: an image goes with a text message');
{
  const hp = { activities: [{ id: 'X', name: 'Dig', dur: 3, wbs: 'N1' }] };
  const org = { ...AC.newOrg('H'), users: [{ id: 'a', name: 'A', email: 'a@h.example', role: 'admin' }], chat: { enabled: true, threads: [] } };
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  ok(AC.imageOk(png) && AC.imageOk('data:image/jpeg;base64,/9j/4AAQ') && AC.imageOk('data:image/webp;base64,UklGRg==') && AC.imageOk('data:image/gif;base64,R0lGODlh'), 'png, jpeg, gif and webp are accepted');
  ok(!AC.imageOk('data:image/svg+xml;base64,PHN2Zz4=') && !AC.imageOk('http://x/y.png') && !AC.imageOk('data:text/html;base64,PGI+') && !AC.imageOk('data:image/png;base64,!!!') && !AC.imageOk(''), 'svg, a URL, html, bad base64 and empty are refused');
  ok(!AC.imageOk('data:image/png;base64,' + 'A'.repeat(300000)), 'over 200 KB of picture is refused');
  const r = AC.postMessage(org, { user: 'a', activityId: 'X', text: 'see this', image: png }, hp, 1);
  eq([r.ok, r.org.chat.threads[0].messages[0].image], [true, png], 'the message keeps its image');
  eq(AC.postMessage(org, { user: 'a', activityId: 'X', text: '', image: png }, hp, 1).status, 400, 'an image only goes with a text message');
  eq(AC.postMessage(org, { user: 'a', activityId: 'X', text: 'x', image: 'data:image/svg+xml;base64,PHN2Zz4=' }, hp, 1).status, 400, 'a bad image is refused');
  ok(!('image' in AC.postMessage(org, { user: 'a', activityId: 'X', text: 'plain' }, hp, 1).org.chat.threads[0].messages[0]), 'a message without an image is stored as before');
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
