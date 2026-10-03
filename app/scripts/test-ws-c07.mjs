// Cluster c07 (import, export, interchange): the pure logic behind F12 F13 F16 F45 F65 F70.
// Hand-computed expectations on small synthetic projects (scripts/spider-synth.mjs, 2024-01-01 is a Monday) and round trips through the
// importers / writers that already exist. No client data.
//
// Usage: npm run test:ws-c07
import * as E from '../src/engine/engine.js';
import { build, act, link } from './spider-synth.mjs';
import { spiderToProject } from '../src/io/spider.js';
import { syncSpiderSource } from '../src/io/spiderEdit.js';
import { SPIDER_TABLES, TABLE_JSON, MAPPED, MINIMAL_SET } from '../src/workspace/logic/spiderSchema.js';
import { decodeTsvBytes, encodeTsvText, parseDelimited, splitTableFiles, scanDateOrder, spiderJsonToTables, readTsvSet, projectToTsv, diffTables, tsvZip, tsvBytesOf } from '../src/workspace/logic/spiderTsv.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const enc = (s) => new TextEncoder().encode(s);
const clone = (o) => JSON.parse(JSON.stringify(o));

// A 16 h and B 8 h from Monday 08:00, both finish-start into C 8 h: A Mon-Tue, B Mon, C Wed -> 3 working days
const synth = () => build({ acts: [act('A', 16, { Name: 'Alpha' }), act('B', 8, { Name: 'Beta' }), act('C', 8, { Name: 'Gamma' })], links: [link('A', 'C'), link('B', 'C')],
  over: { resources: [{ Code: 'R1', Name: 'Crew', Number: '2', Calen: 'CAL' }], assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100' }] } });
const setFiles = (tables, prefix = 'syn_') => Object.entries(tables).map(([n, tb]) => ({ name: prefix + n + '.txt', bytes: enc([tb.fields.join('\t'), ...tb.rows.map(r => r.join('\t'))].join('\r\n') + '\r\n') }));

await t('F13 schema registry (SP-05-66)', () => {
  eq(SPIDER_TABLES.length, 77, 'Appendix C lists 77 tables');
  const g = (n) => SPIDER_TABLES.find(x => x.table === n);
  eq([g('access').columns, g('area_par').columns, g('assign').columns, g('oper').columns, g('week').columns], [9, 4, 78, 183, 19], 'column counts access 9, area_par 4, assign 78, oper 183, week 19');
  eq(g('area_par').first, ['AreaCode', 'Code', 'f_Cond', 'f_Bound'], 'area_par columns');
  ok(MINIMAL_SET.every(n => g(n)), 'the minimal set names real tables');
  ok([...MAPPED].every(n => g(n) || n === 'except' || n === 'calen_except'), 'every mapped table is a known table');
  eq(TABLE_JSON.oper + '/' + TABLE_JSON.wbs_obj, 'activities/wbsObjects', 'JSON keys of oper and wbs_obj');
});

await t('F13 bytes: encodings and delimiters (SP-02-14)', () => {
  const s = 'Code\tName\r\nA\tCafé\r\n';
  const u16 = new Uint8Array([0xFF, 0xFE, ...[...s].flatMap(c => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
  eq(decodeTsvBytes(u16).encoding + decodeTsvBytes(u16).text.includes('Café'), 'UTF-16LEtrue', 'UTF-16LE with BOM');
  eq(decodeTsvBytes(new Uint8Array([0xEF, 0xBB, 0xBF, ...enc(s)])).encoding, 'UTF-8 BOM', 'UTF-8 with BOM');
  eq(decodeTsvBytes(enc(s)).encoding, 'UTF-8', 'UTF-8 without BOM');
  const cp = new Uint8Array([...enc('Code\tName\r\nA\tCaf'), 0xE9, 0x0D, 0x0A]);
  const d = decodeTsvBytes(cp); eq([d.encoding, d.eol, d.text.includes('Café')], ['cp1252', 'CRLF', true], 'cp1252 (invalid UTF-8) with CRLF decodes e-acute');
  eq(decodeTsvBytes(enc('a\nb\n')).eol, 'LF', 'LF detected');
  const w = encodeTsvText('Café € 中', 'cp1252'); eq([w.bytes[3], w.bytes[5], w.bytes[7], w.lossy], [0xE9, 0x80, 0x3F, ['中']], 'cp1252 writer: e-acute, euro sign, unmappable character written as ?');
  const p = parseDelimited('a;b\n"x;1";"he said ""hi"""\n', ';'); eq(p.rows[0], ['x;1', 'he said "hi"'], 'semicolon files honour quotes');
  eq(parseDelimited('a\tb\tc\r\n1\t2\r\n').rows[0], ['1', '2', ''], 'short rows are padded to the header');
});

await t('F13 file names -> tables', () => {
  const r = splitTableFiles(['1x_oper.txt', '1x_assign_cost.txt', '1x_cost.txt', '1x_week.txt', 'notes.txt']);
  eq(r.prefix, '1x_', 'prefix 1x_');
  eq(r.files.map(f => f.table), ['oper', 'assign_cost', 'cost', 'week'], 'assign_cost is one table, not cost');
  eq(r.rest, ['notes.txt'], 'a file that does not match the prefix is left out');
});

await t('F13 date order: evidence, ambiguity, conflict (SP-20-32)', () => {
  const T = (v) => ({ oper: { fields: ['Code', 'Start'], rows: v.map((x, i) => ['A' + i, x]) } });
  eq(scanDateOrder(T(['25/12/24  08:00:00'])).order, 'DMY', 'first field 25 -> D-M-Y');
  eq(scanDateOrder(T(['12/25/24  08:00:00'])).order, 'MDY', 'second field 25 -> M-D-Y');
  eq(scanDateOrder(T(['01/02/24  08:00:00'])).order, 'ambiguous', '01/02 is valid both ways');
  eq(scanDateOrder(T(['25/12/24', '12/25/24'])).order, 'conflict', 'both -> conflict');
  eq(scanDateOrder({ oper: { fields: ['Code'], rows: [['A']] } }).order, 'none', 'no date cells');
  const d = scanDateOrder(T(['01/02/24  08:00:00', '25/12/24  08:00:00'])).dmyAt; eq([d.table, d.row, d.column], ['oper', 2, 'Start'], 'the offending cell is named (table, row, column)');
});

const baseTables = () => spiderJsonToTables(clone(synth()), 'MDY');

await t('F13 import of a table set (SP-14-01, SP-02-10, SP-05-65, SP-05-67, SP-20-29)', () => {
  const tabs = { ...baseTables(), oper_cost: { fields: ['OperCode', 'CostCode', 'Plan'], rows: [['A', 'k', '5'], ['ZZ', 'k', '7']] }, printpat: { fields: ['Code', 'Name', 'Title'], rows: [['P1', 'Layout', 'Plan']] }, cost: { fields: ['Code', 'Name'], rows: [['k', 'Labour']] } };
  const r = readTsvSet(setFiles(tabs), { dateOrder: 'MDY' });
  ok(r.ok, 'the set imports (' + (r.error || '') + ')'); if (!r.ok) return;
  eq([r.summary.activities, r.summary.links, r.summary.resources, r.summary.assignments], [3, 2, 1, 1], '3 activities, 2 links, 1 resource, 1 assignment');
  eq(E.solveCPM(r.project).makespan, 3, 'CPM 3 working days (A Mon-Tue, C Wed)');
  ok(r.project.spiderSource && r.project.spiderSource.activities.length === 3, 'the Spider source is kept (the minute engine reads it)');
  const st = Object.fromEntries(r.report.rows.map(x => [x.table, x.status]));
  eq([st.oper, st.link, st.oper_cost, st.printpat, st.cost], ['mapped', 'mapped', 'parked', 'parked', 'parked'], 'status per table: mapped / parked');
  eq(r.report.refs.rows.map(x => x.table + ':' + x.code), ['oper_cost:ZZ'], 'a parked row naming a missing activity code is reported');
  ok(r.meta.warnings.some(w => /reference a code missing/.test(w)), 'and warned on the import');
  ok(r.carry && r.carry.tables.printpat.rows.length === 1, 'the parked table is carried raw');
  eq(r.report.missingTables.length, SPIDER_TABLES.filter(x => !tabs[x.table]).length, 'tables of the registry not in the set are listed');
  eq(r.prefix, 'syn_', 'prefix detected');
});

await t('F13 date order on import: D-M-Y and M-D-Y files give identical ISO dates (SP-20-32)', () => {
  // the synthetic start 01/01/24 is ambiguous in both orders; start on 15 Jan so the two files differ
  const j = synth(); j.activities[0].Start = '01/15/24  08:00:00';
  const asked = (o) => readTsvSet(setFiles(spiderJsonToTables(clone(j), o)));
  const m = asked('MDY'), d = asked('DMY');
  eq([m.dateOrder, d.dateOrder], ['MDY', 'DMY'], 'the files decide when one date proves the order (15 > 12)');
  eq([m.project.startDate, d.project.startDate], ['2024-01-15', '2024-01-15'], 'both files give day 0 = 2024-01-15 (ISO)');
  eq(E.solveCPM(m.project).makespan, E.solveCPM(d.project).makespan, 'same schedule');
  const amb = readTsvSet(setFiles(baseTables()));
  ok(!amb.ok && amb.needsDateOrder, 'every date valid both ways: asks, does not guess');
  const dm = readTsvSet(setFiles(baseTables()), { dateOrder: 'DMY' });
  ok(dm.ok && dm.dateOrder === 'DMY', 'the planner chooses D-M-Y');
  const bad = readTsvSet(setFiles(spiderJsonToTables(clone(j), 'DMY')), { dateOrder: 'MDY' });
  ok(!bad.ok && /first field of oper row 1 column Start/.test(bad.error), 'M-D-Y chosen on a file with a day above 12: refused with table, row, column: ' + (bad.error || '').slice(0, 70));
});

await t('F13 lossless carry and export (SP-14-06, SP-05-68, SP-20-28)', () => {
  const tabs = { ...baseTables(), oper_cost: { fields: ['OperCode', 'CostCode', 'Plan'], rows: [['A', 'k', '5']] } };
  const files = setFiles(tabs);
  const r = readTsvSet(files, { dateOrder: 'MDY' });
  ok(r.ok, 'imports (' + (r.error || '') + ')'); if (!r.ok) return;
  const only = (tb, keys) => Object.fromEntries(Object.entries(tb).filter(([k]) => keys.includes(k)));
  const carried = Object.keys(r.carry.tables);
  const out = projectToTsv(r.project, {});
  eq(out.report.source, 'carry', 'a table-set project exports from its carry');
  eq(diffTables(r.carry.tables, only(out.tables, carried)).cells, 0, 'export of the untouched project: 0 differing cells on ' + carried.length + ' tables');
  const dec = (u8) => new TextDecoder().decode(u8).replace(/^﻿/, '');
  const same = files.every(f => { const o = out.files.find(x => x.name === f.name); return o && dec(o.bytes) === dec(f.bytes); });
  ok(same, 'every file written back text for text (' + files.length + ' files)');
  const back = readTsvSet(out.files.map(f => ({ name: f.name, bytes: f.bytes })), { dateOrder: 'MDY' });
  eq([back.summary.activities, back.summary.links, E.solveCPM(back.project).makespan], [3, 2, 3], 'export -> import: 3 activities, 2 links, makespan 3');
  eq(diffTables(r.carry.tables, only(back.carry.tables, carried)).cells, 0, 'export -> import -> tables: 0 differing cells');
  // edit: B takes 16 h (2 d). The Spider source follows (spiderEdit), the export patches the DurPlan cell, nothing else
  const edited = { ...r.project, activities: r.project.activities.map(a => (a.id === 'B' ? { ...a, dur: 2 } : a)) };
  const synced = syncSpiderSource(edited).project;
  const o2 = projectToTsv(synced, {});
  const dd = diffTables(r.carry.tables, only(o2.tables, carried));
  ok(o2.report.patched && o2.report.patched.cells >= 1, 'an edit is patched into the carried table (' + (o2.report.patched && o2.report.patched.cells) + ' cells)');
  const rowB = o2.tables.oper.rows.find(x => x[0] === 'B'), iDur = o2.tables.oper.fields.indexOf('DurPlan');
  eq(rowB[iDur], '16', 'B DurPlan 8 -> 16 h');
  ok(dd.rows.length > 0 && dd.rows.every(x => x.table === 'oper' && x.row === 2), 'only the edited activity row changed: ' + JSON.stringify(dd.rows.map(x => x.table + ':' + x.column)));
  const gone = syncSpiderSource({ ...r.project, activities: r.project.activities.filter(a => a.id !== 'B').map(a => ({ ...a, preds: a.preds.filter(p => p.id !== 'B') })) }).project;
  const o3 = projectToTsv(gone, {});
  eq(o3.tables.oper.rows.map(x => x[0]), ['A', 'C'], 'a deleted activity leaves the oper table');
  eq(o3.tables.link.rows.length, 1, 'and its link');
  eq(o3.tables.oper_cost.rows.length, 1, 'parked tables stay as they were');
});

await t('F13 export options (SP-14-06)', () => {
  const r = readTsvSet(setFiles(baseTables()), { dateOrder: 'MDY' });
  const csv = projectToTsv(r.project, { delimiter: ',', encoding: 'cp1252', eol: 'LF', prefix: 'x_', minimal: true });
  eq(csv.files.map(f => f.table), MINIMAL_SET, 'minimal set, in write order');
  ok(csv.files.every(f => /^x_.+\.csv$/.test(f.name)), 'prefix and extension follow the delimiter');
  ok(!csv.files[1].text.includes('\r'), 'LF line ends');
  ok(csv.report.empty.includes('oper_cost') && csv.files.find(f => f.table === 'oper_cost').text.split('\n')[0].startsWith('OperCode'), 'empty tables are written header-only');
  const z = tsvZip(tsvBytesOf(csv.files)); ok(z[0] === 0x50 && z[1] === 0x4B, 'zip of the set');
  const asDmy = projectToTsv(r.project, { dateOrder: 'DMY' });
  const back = readTsvSet(asDmy.files.map(f => ({ name: f.name, bytes: f.bytes })), { dateOrder: 'DMY' });
  eq(back.project.startDate, r.project.startDate, 'written D-M-Y and read D-M-Y: same day 0');
});

await t('F13 a project that never saw a table set (day grid -> tables, SP-18-34)', () => {
  const p = E.datasets.construction();
  const out = projectToTsv(p, {});
  eq(out.report.source, 'day-grid', 'day-grid source');
  const r = readTsvSet(out.files.map(f => ({ name: f.name, bytes: f.bytes })), { dateOrder: 'MDY' });
  ok(r.ok, 'the written set reads back (' + (r.error || '') + ')'); if (!r.ok) return;
  eq([r.summary.activities, r.summary.links], [p.activities.length, p.activities.reduce((n, a) => n + a.preds.length, 0)], 'Riverside: activities and links equal');
  eq(E.solveCPM(r.project).makespan, E.solveCPM(p).makespan, 'Riverside: CPM ' + E.solveCPM(p).makespan + ' -> ' + E.solveCPM(r.project).makespan);
});

// ================================================================ F12 export
const { FORMATS, DEFAULT_OPTIONS, cutCodes, exportReport, buildExport, spiderFacts } = await import('../src/workspace/logic/exportFormats.js');
const { resourceIcs, resourceIntervals, icsResources } = await import('../src/workspace/logic/ics.js');
const { tableToCsv, tableToJson, tableToHtml, tableToXlsx, columnKeys, projectTables } = await import('../src/workspace/logic/tableExport.js');
const { mspxmlToProject } = await import('../src/io/mspxml.js');
const { xerToProject, parseXER } = await import('../src/io/xer.js');
const { p6xmlToProject } = await import('../src/io/p6xml.js');
const { writeMSPXML } = await import('../src/io/mspxml.js');
const { unzipSync, strFromU8 } = await import('fflate');

const riverside = () => E.datasets.construction();
const ctxOf = (project, extra = {}) => { const cpm = E.solveCPM(project); return { E, project, cpm, res: cpm, startISO: '2024-07-15', base: 'Riverside', stamp: 'day grid', custom: null, hoursPerDay: 8, resourceLinks: [], ...extra }; };

await t('F12 code cutting (SP-14-08, SP-20-31)', () => {
  const mk = (ids) => ({ activities: ids.map((id, i) => ({ id, name: id, dur: 1, preds: i ? [{ id: ids[0], type: 'FS', lag: 0 }] : [] })) });
  const r = cutCodes(mk(['ABCDEFG1', 'ABCDEFG2', 'AB']), 5, 'rename');
  eq(r.project.activities.map(a => a.id), ['ABCDE', 'ABC~2', 'AB'], 'cut to 5 characters, the colliding code renamed inside the limit');
  eq(r.project.activities[1].preds[0].id, 'ABCDE', 'links follow the rename');
  eq(r.collisions, ['ABCDEFG2'], 'the collision is reported');
  const ref = cutCodes(mk(['ABCDEFG1', 'ABCDEFG2']), 5, 'refuse');
  eq([ref.collisions, ref.project.activities[0].id], [['ABCDEFG2'], 'ABCDEFG1'], 'refuse mode: nothing is cut, the collision is named');
  eq(cutCodes(mk(['AB', 'CD']), 40).renames.length, 0, 'short codes untouched');
  const long = riverside(); const pre = 'X'.repeat(44);
  const lp = { ...long, activities: long.activities.map(a => ({ ...a, id: pre + a.id, preds: a.preds.map(p => ({ ...p, id: pre + p.id })) })) };
  const rep = exportReport(ctxOf(lp), 'xer', { cutCodes: true, codeLen: 40 });
  ok(rep.ok && rep.notes.some(n => /30 codes cut to 40 characters/.test(n)), 'report: 30 codes cut to 40 characters');
  const out = buildExport(ctxOf(lp), 'xer', { cutCodes: true, codeLen: 40, codeMode: 'rename' });
  const tasks = parseXER(out.text).tables.TASK.rows;
  eq([tasks.length, Math.max(...tasks.map(x => x.task_code.length))], [30, 40], 'XER: 30 tasks, every code at most 40 characters');
  const collide = { ...lp, activities: lp.activities.map((a, i) => (i < 2 ? { ...a, id: 'Y'.repeat(41) + i, preds: [] } : a)) };
  const bad = exportReport(ctxOf(collide), 'xer', { cutCodes: true, codeLen: 40, codeMode: 'refuse' });
  ok(!bad.ok && bad.errors.some(e => e.code === 'code-collision'), 'refuse mode with a collision blocks the export');
});

await t('F12 MS Project XML and XER of Riverside (SP-14-07, SP-02-12, SP-20-30, SP-20-31)', () => {
  const p = riverside(), c = ctxOf(p), nLinks = p.activities.reduce((n, a) => n + a.preds.length, 0);
  const x = buildExport(c, 'xer', {});
  const back = xerToProject(x.text).project;
  eq([back.activities.length, back.activities.reduce((n, a) => n + a.preds.length, 0)], [p.activities.length, nLinks], 'XER: ' + p.activities.length + ' activities, ' + nLinks + ' links');
  eq(E.solveCPM(back).makespan, E.solveCPM(p).makespan, 'XER round trip keeps the CPM finish');
  const m = buildExport(c, 'msp', {});
  const mb = mspxmlToProject(m.text).project;
  eq([mb.activities.length, mb.activities.reduce((n, a) => n + a.preds.length, 0)], [p.activities.length, nLinks], 'MSP XML: same activities and links');
  ok(m.report.carries.activities === 30 && m.report.carries.links === nLinks, 'the report states what the file carries: 30 activities, ' + nLinks + ' links');
  eq(mb.activities.find(a => a.id === 'A4').dur, 8, 'A4 bulk excavation keeps 8 wd');
  eq(mb.activities.find(a => a.id === 'A1').dur, 0, 'A1 milestone stays a milestone');
  const px = parseXER(buildExport(c, 'xer', {}).text);
  eq(m.text, writeMSPXML(px, { report: { warnings: [] } }), 'default options: byte for byte the writer the app already used');
  const p6 = buildExport(c, 'p6xml', {});
  eq(p6xmlToProject(p6.text).project.activities.length, 30, 'P6 XML reads back 30 activities');
  ok(/^<\?xml/.test(m.text) && m.name === 'Riverside-msp.xml' && x.name === 'Riverside.xer', 'file names');
});

await t('F12 MS Project options (SP-14-07)', () => {
  const p = riverside(); p.activities = p.activities.map(a => (a.id === 'A5' ? { ...a, cstr: { type: 'FNLT', day: 40 } } : a));
  const c = ctxOf(p), M = (o) => buildExport(c, 'msp', o).text;
  const d = M({});
  ok(/<DurationFormat>7<\/DurationFormat>/.test(d) && /<LagFormat>5<\/LagFormat>/.test(d) && /<MinutesPerDay>480<\/MinutesPerDay><MinutesPerWeek>2400<\/MinutesPerWeek><DaysPerMonth>20<\/DaysPerMonth>/.test(d), 'defaults: days, lag in hours, 480 / 2400 / 20');
  ok(/<DurationFormat>5<\/DurationFormat>/.test(M({ durFormat: 5 })), 'duration format hours');
  ok(/<LagFormat>7<\/LagFormat>/.test(M({ lagFormat: 7 })), 'link (lag) format days');
  ok(/<MinutesPerDay>600<\/MinutesPerDay><MinutesPerWeek>3000<\/MinutesPerWeek><DaysPerMonth>22<\/DaysPerMonth>/.test(M({ minutesPerDay: 600, minutesPerWeek: 3000, daysPerMonth: 22 })), 'conversion values 600 / 3000 / 22 are written');
  ok(!/<PredecessorLink>/.test(M({ links: false })) && /<PredecessorLink>/.test(d), 'links off / on');
  ok(!/<Resources>|<Assignment>/.test(M({ resources: false })) && /<Resources>/.test(d), 'resources off / on');
  ok(/<Manual>1<\/Manual>/.test(M({ manual: true })) && !/<Manual>/.test(d), 'manually scheduled');
  ok(/<ConstraintType>7<\/ConstraintType>/.test(d) && !/<Deadline>/.test(d), 'Finish No Later Than as the constraint by default');
  const dl = M({ deadline: true });
  ok(/<Deadline>/.test(dl) && !/<ConstraintType>7<\/ConstraintType>/.test(dl), 'Finish No Later Than as the task Deadline');
  const bad = exportReport(c, 'msp', { minutesPerDay: 5000 });
  ok(!bad.ok && bad.errors.some(e => e.code === 'msp-conversion'), 'a minutes-per-day outside 60..1440 blocks the export');
  ok(exportReport(c, 'msp', {}).lost.some(x => x.code === 'msp-cost'), 'cost centres as total cost: stated as not available (no cost centres in the day grid)');
});

await t('F12 fidelity report names what the target cannot hold (SP-14-07, SP-14-08)', () => {
  const sp = build({ acts: [act('A', 8), act('H', 0, { DPH: 'Hammock' }), act('S', 0, { DPH: 'Switch' }), act('B', 8)], links: [link('A', 'B')] });
  const pr = spiderToProject(sp).project;
  eq([spiderFacts(pr).hammocks, spiderFacts(pr).switchTrigger], [['H'], ['S']], 'hammock and switch found in the Spider source');
  const r = exportReport(ctxOf(pr), 'xer', {});
  const h = r.lost.find(x => x.code === 'hammock');
  ok(h && h.ids.join() === 'H', 'XER: hammock H listed as left out, with its id');
  ok(r.lost.some(x => x.code === 'spider-only'), 'Spider-only attributes are named');
  const loe = riverside(); loe.activities = loe.activities.map(a => (a.id === 'A30' ? { ...a, kind: 'LOE' } : a));
  ok(exportReport(ctxOf(loe), 'msp', {}).lost.some(x => x.code === 'msp-loe' && x.ids.join() === 'A30'), 'MSP: level-of-effort A30 written as a plain task (named)');
  ok(exportReport(ctxOf(loe), 'xer', {}).notes.some(n => /TT_LOE/.test(n)), 'XER: level-of-effort kept as TT_LOE');
  const dup = riverside(); dup.activities = [...dup.activities, { ...dup.activities[1] }];
  const e = exportReport(ctxOf(dup), 'xer', {});
  ok(!e.ok && e.errors.some(x => x.code === 'duplicate-id' && x.ids.includes('A2')), 'errors block: duplicate id A2');
  eq(buildExport(ctxOf(dup), 'xer', {}).ok, false, 'a blocked export writes nothing');
  const unused = build({ acts: [act('A', 8), act('B', 8)], links: [link('A', 'B'), { ...link('A', 'B', 'SS'), f_UseInSched: 'No' }] });
  const up = spiderToProject(unused).project;
  const ur = exportReport(ctxOf(up), 'xer', { unusedLinks: true });
  ok(ur.warnings.some(w => w.code === 'unused-links-drive'), 'links not used in scheduling: written as ordinary links, the warning says they now drive');
});

await t('F12 resource links as links (SP-14-08)', () => {
  const p = riverside(), c = ctxOf(p, { resourceLinks: [{ from: 'A4', to: 'A5' }] });
  const before = p.activities.reduce((n, a) => n + a.preds.length, 0);
  const x = buildExport(c, 'xer', { resourceLinks: true });
  eq(xerToProject(x.text).project.activities.reduce((n, a) => n + a.preds.length, 0), before + 1, 'one more link in the file');
  ok(exportReport(ctxOf(p), 'xer', { resourceLinks: true }).warnings.some(w => w.code === 'no-resource-links'), 'without a levelling run: a warning, not a silent no-op');
});

await t('F12 ICS resource working periods (SP-14-10, SP-AA-01, SP-05-64)', () => {
  const p = riverside(), c = ctxOf(p);
  const r = resourceIcs(c, 'EXC', { from: '2024-07-15', to: '2024-07-21', sched: c.cpm });
  eq(r.events, 5, 'day grid: Mon-Fri 15-19 July = 5 events, none on Saturday / Sunday');
  ok(/DTSTART:20240715T080000\r\nDTEND:20240715T160000/.test(r.text), 'the first interval 08:00-16:00');
  ok(!/DTSTART:2024072[01]/.test(r.text), 'no event on the weekend');
  ok(/BEGIN:VCALENDAR\r\nVERSION:2.0/.test(r.text) && /floating local times/.test(r.text), 'iCalendar header; time zone stated (floating local time)');
  eq(resourceIcs(c, 'EXC', { from: '2024-07-15', to: '2024-07-16', tz: 'Asia/Jakarta' }).text.includes('X-WR-TIMEZONE:Asia/Jakarta'), true, 'an explicit zone is written');
  // A3 bulk excavation (A4) books the excavators from day 11 (after A1 0, A2 5 wd, A3 6 wd): summary names the activity
  const a4 = c.cpm.ES.A4, day = new Date(Date.parse('2024-07-15T00:00:00Z') + a4 * 86400000).toISOString().slice(0, 10);
  const r2 = resourceIcs(c, 'EXC', { from: day, to: day, sched: c.cpm });
  ok(/SUMMARY:A4 Bulk excavation/.test(r2.text), 'summary = activity id and name (' + day + ': A4)');
  // Spider: R1 works RC 08-16, R2 works CAL 08-12 + 13-17; a holiday on Wed 3 Jan removes the day for CAL
  const spj = build({ acts: [act('A', 8)], over: { excepts: [{ Code: 'X', Start: '01/03/24  00:00:00', Fin: '01/04/24  00:00:00', WeekCode: '0' }], calendarsExcepts: [{ Except: 'X', Calen: 'CAL' }],
    resources: [{ Code: 'R1', Name: 'Crew 1', Number: '1', Calen: 'RC' }, { Code: 'R2', Name: 'Crew 2', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100' }] } });
  const sp = spiderToProject(spj).project, sc = ctxOf(sp, { startISO: '2024-01-01' });
  eq(resourceIntervals(sc, 'R1', { from: '2024-01-01', to: '2024-01-05' }).map(x => new Date(x.start).toISOString().slice(11, 16) + '-' + new Date(x.end).toISOString().slice(11, 16)), ['08:00-16:00', '08:00-16:00', '08:00-16:00', '08:00-16:00', '08:00-16:00'], 'Spider R1 (calendar 08-16): 5 intervals');
  const r2i = resourceIntervals(sc, 'R2', { from: '2024-01-01', to: '2024-01-05' });
  eq([r2i.length, r2i.some(x => x.day === '2024-01-03')], [8, false], 'Spider R2 (08-12 + 13-17): 2 intervals a day, none on the 3 Jan exception');
  eq(icsResources(sp).map(r => r.cal), ['RC', 'CAL'], 'resource calendars from the Spider source');
  const z = buildExport(c, 'ics', { resources: ['EXC', 'PIL'], from: '2024-07-15', to: '2024-07-19' });
  const files = unzipSync(z.bytes); eq(Object.keys(files).length, 2, 'zip with one calendar per resource');
  const one = buildExport(c, 'ics', { resources: ['EXC'], from: '2024-07-15', to: '2024-07-19', zip: false });
  ok(/\.ics$/.test(one.name) && one.text.startsWith('BEGIN:VCALENDAR'), 'a single resource as one .ics file');
});

await t('F12 any table to CSV, JSON, HTML, XLSX (SP-11-19, SP-AA-05, SP-14-10)', () => {
  const tb = { title: 'Visible rows', cols: ['ID', 'Name', 'Name', 'Dur'], rows: [['A1', 'Dig, "deep"', 'x', '5'], ['A2', 'Line\nbreak', 'y', '0']] };
  const csv = tableToCsv(tb, { stamp: 'S1' });
  ok(csv.startsWith('﻿# S1\r\nID,Name,Name,Dur\r\nA1,"Dig, ""deep""",x,5'), 'CSV: UTF-8 BOM, stamp, quoted cells');
  eq(columnKeys(tb.cols), ['ID', 'Name', 'Name_2', 'Dur'], 'JSON keys stay unique');
  const j = JSON.parse(tableToJson(tb, {})); eq([j.rows.length, j.rows[0].Dur, j.rows[0].Name_2], [2, 5, 'x'], 'JSON: rows as objects, numbers as numbers');
  const h = tableToHtml(tb, { stamp: 'S1' }); ok(/<table>/.test(h) && !/src=|href=|http/.test(h) && /Dig, &quot;deep&quot;/.test(h), 'HTML: one file, no external reference, escaped');
  const x = unzipSync(tableToXlsx(tb, {})); ok(x['xl/worksheets/sheet1.xml'] && /Visible rows/.test(strFromU8(x['xl/workbook.xml'])), 'XLSX workbook with the sheet name');
  const pt = projectTables(riverside(), E.solveCPM(riverside()));
  eq([pt.activities.rows.length, pt.links.rows.length, pt.resources.rows.length > 0], [30, riverside().activities.reduce((n, a) => n + a.preds.length, 0), true], 'project tables: 30 activities and every link');
  const c = ctxOf(riverside(), { table: tb });
  eq(JSON.parse(buildExport(c, 'json', { scope: 'table' }).text).rows.length, 2, 'a screen table passed in the context is what is exported');
});

await t('F12 Gantt SVG / HTML and Spider tables from the dialog (SP-14-10, SP-14-06)', () => {
  const c = ctxOf(riverside());
  const s = buildExport(c, 'svg', {});
  ok(s.ok && s.text.startsWith('<svg') && /A4/.test(s.text) && /Critical/.test(s.text), 'SVG of the Gantt with the legend');
  const a3 = buildExport(c, 'svg', { page: 'A3' });
  ok(a3.ok && (a3.files ? a3.files.length >= 1 : true), 'A3 pages');
  const h = buildExport(c, 'html', { scope: 'gantt' }); ok(/<svg/.test(h.text) && !/https?:/.test(h.text.replace('http://www.w3.org/2000/svg', '')), 'self-contained HTML Gantt');
  const t = buildExport(c, 'tsv', { delimiter: '\t' });
  const tf = unzipSync(t.bytes); ok(Object.keys(tf).some(n => /oper\.txt$/.test(n)) && t.report.notes.length === 1, 'Spider tables zip with an oper table; the source is stated');
  const csv = buildExport(c, 'csv', {}); ok(csv.text.startsWith('﻿# ') && /id,name,duration/.test(csv.text), 'CSV: schedule export with BOM');
  const xl = buildExport(c, 'xlsx', {}); ok(xl.bytes && xl.bytes[0] === 0x50, 'Excel Gantt workbook (zip)');
  const js = buildExport(c, 'json', {}); ok(JSON.parse(js.text.replace(/^﻿/, '')).activities.length === 30, 'JSON: 30 activities');
  eq(FORMATS.map(f => f.id), ['msp', 'xer', 'p6xml', 'xlsx', 'csv', 'json', 'tsv', 'html', 'svg', 'ics'], 'format tabs');
  ok(DEFAULT_OPTIONS.msp.durFormat === 7 && DEFAULT_OPTIONS.xer.codeLen === 40, 'defaults: MSP durations in days, XER codes 40');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
