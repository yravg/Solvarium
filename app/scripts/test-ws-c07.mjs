// Cluster c07 (import, export, interchange): the pure logic behind F12 F13 F16 F45 F65 F70.
// Hand-computed expectations on small synthetic projects (scripts/spider-synth.mjs, 2024-01-01 is a Monday) and round trips through the
// importers / writers that already exist. No client data.
//
// Usage: npm run test:ws-c07
import * as E from '../src/engine/engine.js';
import { build, act, link } from './spider-synth.mjs';
import { spiderToProject } from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.ts';
import { syncSpiderSource } from '../src/io/spiderEdit.ts';
import { SPIDER_TABLES, TABLE_JSON, MAPPED, MINIMAL_SET, IGNORED, tableStatus } from '../src/workspace/logic/spiderSchema.ts';
import { decodeTsvBytes, encodeTsvText, parseDelimited, splitTableFiles, scanDateOrder, spiderJsonToTables, readTsvSet, projectToTsv, diffTables, tsvZip, tsvBytesOf } from '../src/workspace/logic/spiderTsv.ts';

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
  eq([st.oper, st.link, st.oper_cost, st.printpat, st.cost], ['mapped', 'mapped', 'parked', 'ignored', 'parked'], 'status per table: mapped / parked / ignored (print layouts)');
  eq([r.report.counts.ignored, tableStatus('config'), tableStatus('oper_cost'), [...IGNORED].length], [1, 'ignored', 'parked', 6], 'ignored tables are counted: config, printpat, report, report_field, report_par, standfield (6)');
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
const { FORMATS, DEFAULT_OPTIONS, cutCodes, exportReport, buildExport, spiderFacts, exportRoundTrip, exportPreCheck, conversionPreview, customName } = await import('../src/workspace/logic/exportFormats.ts');
const { resourceIcs, resourceIntervals, icsResources, icsPreview, icsSched } = await import('../src/workspace/logic/ics.ts');
const { tableToCsv, tableToJson, tableToHtml, tableToXlsx, columnKeys, projectTables } = await import('../src/workspace/logic/tableExport.ts');
const { mspxmlToProject } = await import('../src/io/mspxml.ts');
const { xerToProject, parseXER } = await import('../src/io/xer.js');
const { p6xmlToProject } = await import('../src/io/p6xml.ts');
const { writeMSPXML } = await import('../src/io/mspxml.ts');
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
  eq(FORMATS.map(f => f.id), ['yrm', 'msp', 'xer', 'p6xml', 'xlsx', 'csv', 'json', 'tsv', 'html', 'svg', 'png', 'jpeg', 'pdf', 'ics'], 'format tabs');
  ok(DEFAULT_OPTIONS.msp.durFormat === 7 && DEFAULT_OPTIONS.xer.codeLen === 40, 'defaults: MSP durations in days, XER codes 40');
});

// ================================================================ F16 import wizard
const IW = await import('../src/workspace/logic/importWizard.ts');
const { writeXER, projectToXER } = await import('../src/io/xer.js');
const { writeXlsx } = await import('../src/analysis/quality/xlsx.ts');
const { saveLearned, loadLearned } = await import('../src/io/xlsxAiMap.ts');
const { loadKit } = await import('./agent-harness.mjs');
const f8 = (name, text) => ({ name, bytes: enc(text) });
const riversideXer = () => { const p = riverside(), cpm = E.solveCPM(p); return projectToXER(p, cpm, { cpm, start: new Date('2024-07-15T00:00:00Z') }); };

await t('F16 guard: size, extension, renamed executables (SP-14-11)', () => {
  ok(/executable/.test(IW.guardFile(new Uint8Array([0x4D, 0x5A, 0x90, 0, 3, 0]), 'plan.xer') || ''), 'a renamed .exe (MZ header) with a schedule extension is refused');
  ok(/executable/.test(IW.guardFile(new Uint8Array([0x7F, 0x45, 0x4C, 0x46, 2, 1]), 'plan.xml') || ''), 'an ELF binary named .xml is refused');
  ok(/50|too big|large/i.test(IW.guardFile(new Uint8Array(51 * 1024 * 1024), 'big.xer') || ''), 'over 50 MB is refused');
  ok(/\.exe/.test(IW.guardFile(enc('hello'), 'setup.exe') || ''), 'an unknown extension is refused: ' + (IW.guardFile(enc('hello'), 'setup.exe') || '').slice(0, 50));
  eq(IW.guardFile(enc('ERMHDR\t8.4'), 'ok.xer'), null, 'a real XER header passes');
  const a = IW.analyze({ files: [{ name: 'plan.xer', bytes: new Uint8Array([0x4D, 0x5A, 0, 0, 0, 0]) }] });
  ok(!a.ok && a.guard, 'analyze stops at the guard and names the reason');
});

await t('review F116: a plain CSV / TXT task table goes to the spreadsheet readers, not the Spider table set', () => {
  const rows = [['Task', 'Start', 'End'], ['Dig', '2026-01-05', '2026-01-09'], ['Pour', '2026-01-12', '2026-01-16']];
  for (const [name, sep] of [['review-import-test.csv', ','], ['plan-semi.csv', ';'], ['review-import-test2.txt', '\t']]) {
    const A = IW.analyze({ files: [f8(name, rows.map(r => r.join(sep)).join('\r\n'))] });
    const names = A.ok ? A.project.activities.map(a => a.name) : [];
    ok(A.ok && A.kind === 'XLSX' && names.includes('Dig') && names.includes('Pour'), name + ': read as a task table with Dig and Pour (' + (A.error || A.layout) + ')');
  }
  const odd = IW.analyze({ files: [f8('notes.csv', 'Item,Qty\nBolts,4\n')] });
  ok(!odd.ok && odd.needsMapping && !/oper table/.test(odd.error), 'a CSV of no known layout asks for a column mapping: ' + odd.error);
  const sp = IW.analyze({ files: [f8('export.txt', 'Code\tName\tDPH\tDurPlan\nA\tA\tDuration\t8\n')] });
  eq(sp.kind, 'TSV', 'a single tab file with a Spider oper header still goes to the Spider table set');
});
await t('F16 file checks before parsing (SP-14-11)', () => {
  const fc = (bytes, name) => IW.fileChecks(bytes, name).map(c => c.id + ':' + (c.ok ? 'ok' : 'no')).join();
  const xer = enc(riversideXer());
  eq(fc(xer, 'site.xer'), 'size:ok,ext:ok,sig:ok', 'a good XER passes all three checks');
  ok(IW.fileChecks(xer, 'site.xer')[2].value === 'ERMHDR matches .xer' && /KB · limit 50 MB/.test(IW.fileChecks(xer, 'site.xer')[0].value), 'the rows say what was checked: size against the limit, the ERMHDR signature');
  const exe = IW.fileChecks(new Uint8Array([0x4D, 0x5A, 0x90, 0, 3, 0]), 'site-plan.xer');
  ok(!exe[2].ok && /executable/.test(exe[2].value) && exe[0].ok, 'a renamed .exe fails the signature check');
  const dat = IW.fileChecks(enc('hello'), 'notes.dat');
  ok(!dat[1].ok && /not a known extension/.test(dat[1].value), 'an unknown extension fails the extension check');
  ok(!IW.fileChecks(new Uint8Array(51 * 1024 * 1024), 'big.xer')[0].ok, 'over 50 MB fails the size check');
});

await t('F16 XER: detection card, dry-run per table, validator (SP-14-05, SP-14-03, SP-14-11)', () => {
  const text = riversideXer();
  const A = IW.analyze({ files: [f8('riverside.xer', text)] });
  ok(A.ok, 'reads (' + A.error + ')'); if (!A.ok) return;
  eq([A.kind, A.counts.activities, A.counts.links, A.encoding], ['XER', 30, riverside().activities.reduce((n, a) => n + a.preds.length, 0), 'UTF-8'], 'format XER, 30 activities, links, encoding UTF-8');
  const row = (n) => A.tables.find(x => x.table === n);
  eq([row('TASK').read, row('TASK').created, row('TASK').dropped], [30, 30, 0], 'TASK: 30 read, 30 created, 0 dropped');
  eq(A.findings.length, 0, 'a clean file has no finding');
  // the same file with five planted faults
  const px = parseXER(text), T = px.tables.TASK.rows;
  T[1].task_code = T[0].task_code; T[2].task_code = ''; T[3].target_start_date = '31-31-2024 00:00'; T[4].task_type = 'TT_Foo'; px.tables.TASKPRED.rows[0].pred_type = 'PR_XX';
  const B = IW.analyze({ files: [f8('bad.xer', writeXER(px))] });
  ok(B.ok, 'a file with faults still reads'); const by = (c) => B.findings.filter(f => f.code === c);
  eq([by('dup-code').length, by('dup-code')[0].items[0].where], [1, 'TASK row 2 column task_code'], 'duplicate code: row 2');
  eq(by('blank-code')[0].items[0].where, 'TASK row 3 column task_code', 'blank code: row 3');
  eq([by('bad-date')[0].items[0].where, by('bad-date')[0].items[0].text, by('bad-date')[0].level], ['TASK row 4 column target_start_date', '31-31-2024 00:00', 'error'], 'unparsable date with its source row');
  eq(by('unknown-enum')[0].items[0].text, 'TT_Foo', 'unknown enumeration string');
  eq(by('link-type')[0].items[0].text, 'PR_XX', 'unsupported link type');
  ok(B.project.activities.some(a => /~2$/.test(a.id)), 'the importer made the duplicate unique (~2)');
  eq(IW.errorCount(B), 1, 'one blocking-level finding (the date)');
});

await t('F16 XER specifics: task types, UDF and activity codes into user fields (SP-14-03)', () => {
  const px = parseXER(riversideXer()), T = px.tables.TASK.rows;
  T[5].task_type = 'TT_LOE';
  const tid = (i) => T[i].task_id;
  px.tables.UDFTYPE = { fields: ['udf_type_id', 'table_name', 'udf_type_name', 'udf_type_label', 'logical_data_type'], rows: [{ udf_type_id: '9', table_name: 'TASK', udf_type_name: 'zone', udf_type_label: 'Zone', logical_data_type: 'FT_TEXT' }] };
  px.tables.UDFVALUE = { fields: ['udf_type_id', 'fk_id', 'proj_id', 'udf_text'], rows: [{ udf_type_id: '9', fk_id: tid(2), proj_id: T[2].proj_id, udf_text: 'North' }, { udf_type_id: '9', fk_id: tid(3), proj_id: T[3].proj_id, udf_text: 'South' }] };
  px.tables.ACTVTYPE = { fields: ['actv_code_type_id', 'actv_code_type'], rows: [{ actv_code_type_id: '5', actv_code_type: 'Phase' }] };
  px.tables.ACTVCODE = { fields: ['actv_code_id', 'actv_code_type_id', 'actv_code_name', 'short_name'], rows: [{ actv_code_id: '7', actv_code_type_id: '5', actv_code_name: 'Foundations', short_name: 'FND' }] };
  px.tables.TASKACTV = { fields: ['task_id', 'actv_code_type_id', 'actv_code_id', 'proj_id'], rows: [{ task_id: tid(2), actv_code_type_id: '5', actv_code_id: '7', proj_id: T[2].proj_id }] };
  px.tables.OBSX = { fields: ['a'], rows: [{ a: '1' }] };
  const A = IW.analyze({ files: [f8('udf.xer', writeXER(px))] });
  ok(A.ok, 'reads (' + A.error + ')'); if (!A.ok) return;
  const ud = A.project.ext.F16, id2 = A.project.activities[2].id, id3 = A.project.activities[3].id;
  eq([ud.values[id2].Zone, ud.values[id3].Zone, ud.codes[id2].Phase], ['North', 'South', 'FND'], 'UDF values and the activity code kept per activity');
  eq(ud.userFields.map(u => u.label), ['Zone'], 'user field list');
  ok(A.carried.some(c => /UDFVALUE \(2 rows\)/.test(c.text)) && A.carried.some(c => /TASKACTV/.test(c.text)), 'carried, not scheduled');
  ok(A.lost.some(l => /OBSX \(1 rows\): not read/.test(l.text)), 'a table SchedMate does not read is listed as lost');
  eq(A.project.activities[5].kind, 'LOE', 'TT_LOE imported as level of effort');
  eq(A.specifics.taskTypes.TT_LOE, 1, 'task types counted');
});

await t('F16 multi-project XER: the project to open (SP-14-05)', () => {
  const text = riversideXer(), px = parseXER(text), P = px.tables.PROJECT.rows[0];
  const first = parseXER(text); // two copies of the project with their own tasks
  const mk = (id, name) => ({ ...P, proj_id: id, proj_short_name: name });
  px.tables.PROJECT.rows = [mk(P.proj_id, 'ONE'), mk('9999', 'TWO')];
  const moreT = first.tables.TASK.rows.slice(0, 5).map((r, i) => ({ ...r, task_id: '9' + i, proj_id: '9999', task_code: 'T' + i, wbs_id: r.wbs_id }));
  px.tables.TASK.rows = [...px.tables.TASK.rows, ...moreT];
  const A = IW.analyze({ files: [f8('multi.xer', writeXER(px))] });
  ok(A.ok, 'reads (' + A.error + ')');
  eq(A.projects.map(x => x.name + ':' + x.tasks), ['ONE:30', 'TWO:5'], 'both projects offered with their task counts');
  const B = IW.analyze({ files: [f8('multi.xer', writeXER(px))] }, { projId: '9999' });
  eq(B.counts.activities, 5, 'choosing TWO imports its 5 activities');
});

await t('F16 MS Project XML: UID kept, custom fields, lag in working days (SP-14-02)', () => {
  const p = riverside(), c = ctxOf(p);
  let xml = buildExport(c, 'msp', {}).text;
  xml = xml.replace('<Calendars>', '<ExtendedAttributes><ExtendedAttribute><FieldID>188743731</FieldID><FieldName>Text1</FieldName><Alias>Zone</Alias></ExtendedAttribute></ExtendedAttributes><Calendars>');
  xml = xml.replace(/(<Task><UID>\d+<\/UID><ID>\d+<\/ID><Name>[^<]*<\/Name><Type>0<\/Type><IsNull>0<\/IsNull><WBS>A2<\/WBS>[\s\S]*?)<PhysicalPercentComplete>/, '$1<ExtendedAttribute><FieldID>188743731</FieldID><Value>North</Value></ExtendedAttribute><PhysicalPercentComplete>');
  const A = IW.analyze({ files: [f8('plan.xml', xml)] });
  ok(A.ok, 'reads (' + A.error + ')'); if (!A.ok) return;
  eq([A.kind, A.counts.activities], ['MSPXML', 30], 'MS Project XML, 30 activities');
  const ud = A.project.ext.F16;
  eq([ud.source, Object.keys(ud.uids).length, ud.values.A2 && ud.values.A2.Zone], ['MSP', 30, 'North'], 'UIDs kept for 30 activities; custom field Zone = North on A2');
  eq(A.project.activities.find(a => a.id === 'A6').preds.find(x => x.id === 'A4').lag, 3, 'SS+3 lag: tenths of a minute back to 3 working days');
  eq(A.specifics.uids, 30, 'the card says how many UIDs');
});

await t('F16 Spider JSON, tables as arrays, validator (SP-14-04, SP-14-11)', () => {
  const sp = synth(); sp.activities.push({ Code: 'A', Name: 'Dup', Calen: 'CAL', DPH: 'Foo', DurPlan: '8', Start: '13/45/24  08:00:00' });
  const A = IW.analyze({ files: [f8('syn.json', JSON.stringify(sp))] });
  ok(A.ok, 'reads (' + A.error + ')'); if (!A.ok) return;
  eq(A.kind, 'SPJ', 'Spider JSON');
  const codes = A.findings.map(f => f.code).sort(); eq(codes, ['bad-date', 'dup-code', 'unknown-enum'], 'findings: date, duplicate code, unknown DPH');
  eq(A.findings.find(f => f.code === 'bad-date').items[0].where, 'oper row 4 column Start', 'the source row is named');
  ok(A.carried.some(c => /Spider source kept/.test(c.text)), 'the Spider source is carried');
  const t2 = { oper: synth().activities, link: synth().links, calen: synth().calendars, week: synth().weeks, day: synth().days, res: synth().resources, proj: [{ Code: 'P', Name: 'Tables', CurTime: '1704096000' }] };
  const B = IW.analyze({ files: [f8('tables.json', JSON.stringify(t2))] });
  ok(B.ok, 'tables as arrays reads (' + B.error + ')'); if (!B.ok) return;
  eq([B.kind, B.counts.activities, B.counts.links], ['JSONT', 3, 2], 'JSON with the TSV tables as arrays: 3 activities, 2 links');
  eq(E.solveCPM(B.project).makespan, 3, 'and the same CPM, 3 working days');
});

await t('F16 table files: detection, date order, encoding (SP-02-14, SP-20-32)', () => {
  const files = setFiles(baseTables());
  const A = IW.analyze({ files });
  ok(!A.ok && A.needsDateOrder, 'ambiguous dates: the wizard asks (no guess)');
  eq(A.kind, 'TSV', 'detected as Spider tables');
  const B = IW.analyze({ files }, { dateOrder: 'DMY' });
  ok(B.ok && B.counts.activities === 3, 'D-M-Y chosen: 3 activities'); if (!B.ok) return;
  eq([B.encoding, B.eol], ['UTF-8', 'CRLF'], 'encoding UTF-8 and CRLF shown');
  ok(B.tables.some(x => x.table === 'oper' && x.status === 'mapped'), 'per-table rows with status');
  const u16 = files.map(f => { const s = new TextDecoder().decode(f.bytes); return { name: f.name, bytes: new Uint8Array([0xFF, 0xFE, ...[...s].flatMap(ch => [ch.charCodeAt(0) & 255, ch.charCodeAt(0) >> 8])]) }; });
  const C = IW.analyze({ files: u16 }, { dateOrder: 'MDY' });
  ok(C.ok && C.encoding === 'UTF-16LE', 'UTF-16 tables read, encoding shown');
  const sm = IW.analyze({ files: [f8('j.sm', '************************************************************************\nfile with basedata            : j\njobs (incl. supersource/sink ):  3\n')] }, { E });
  ok(!sm.ok || sm.kind === 'SM', 'a PSPLIB file is routed to the .sm reader');
});

await t('F16 Excel: sheets, column mapping, learned template (SP-17-23, SP-14-05)', () => {
  const rows = [['Ref', 'Description', 'Begin', 'End'], ['T1', 'Dig', 45488, 45492], ['T2', 'Pour', 45493, 45497], ['T3', 'Cure', 45498, 45502]];
  const wb = writeXlsx([{ name: 'Plan', rows }, { name: 'Notes', rows: [['x']] }]);
  const A = IW.analyze({ files: [{ name: 'free.xlsx', bytes: new Uint8Array(wb) }] });
  ok(!A.ok && A.needsMapping, 'an unknown layout asks for the column mapping');
  eq(A.sheets.map(s => s.name), ['Plan', 'Notes'], 'sheet picker lists the sheets');
  eq(A.mapping.headers, ['Ref', 'Description', 'Begin', 'End'], 'the grid shows the header row');
  eq(IW.guessMapping({ rows: [['Activity ID', 'Activity Name', 'Duration', 'Start Date', 'Finish Date', 'Total Float', '% Complete']] }), { id: 'Activity ID', name: 'Activity Name', duration: 'Duration', start: 'Start Date', finish: 'Finish Date', float: 'Total Float', progress: '% Complete' }, 'header names guess the mapping');
  const B = IW.analyze({ files: [{ name: 'free.xlsx', bytes: new Uint8Array(wb) }] }, { sheet: 'Plan', mapping: { id: 'Ref', name: 'Description', start: 'Begin', finish: 'End' } });
  ok(B.ok, 'with the mapping it reads (' + B.error + ')'); if (!B.ok) return;
  eq([B.counts.activities, B.layout], [4, 'your column mapping'], '3 tasks + the project-start milestone the task importer adds');
  const bad = IW.analyze({ files: [{ name: 'free.xlsx', bytes: new Uint8Array(wb) }] }, { sheet: 'Plan', mapping: { id: 'Nope', start: 'Begin', finish: 'End' } });
  ok(!bad.ok && /not a column/.test(bad.error), 'a header that is not in the sheet is refused: ' + bad.error);
  const mem = (() => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }; })();
  saveLearned(B.mapping.template, { file: 'free.xlsx', rows: 3 }, mem);
  eq(loadLearned(mem).length, 1, 'Save as template stores the mapping');
  const C = IW.analyze({ files: [{ name: 'again.xlsx', bytes: new Uint8Array(wb) }] }, { sheet: 'Plan', learned: loadLearned(mem) });
  ok(C.ok && C.layout.startsWith('import template'), 'the learned template reads the next file without asking');
});

// ---- canvas alignment: F16 source-to-target mapping grid
await t('F16 mapping grid: XER, Excel, Spider tables with auto / learned / manual tags (SP-14-03, SP-14-05)', async () => {
  const { readerGrid, excelGrid, learnedMapping, setHeaderTarget } = await import('../src/workspace/logic/importMapping.ts');
  const A = IW.analyze({ files: [f8('riverside.xer', riversideXer())] });
  const g = A.grid, by = (src) => g.rows.find(r => r.source === src);
  ok(g && by('TASK.task_code').target === 'id' && by('TASK.task_code').tag === 'auto' && by('TASK.task_code').sample === 'A1', 'XER: TASK.task_code -> Activity ID, auto, sample A1');
  ok(by('TASK.target_drtn_hr_cnt').target === 'duration' && by('TASKPRED.pred_type').target === 'link_type' && by('TASKPRED.lag_hr_cnt').target === 'lag', 'XER: duration, link type and lag have a target');
  ok(g.total === g.mapped + g.unmapped && g.unmapped >= 0 && g.rows.filter(r => r.tag === 'unmapped').every(r => !r.target), 'unmapped source fields are listed, with no target, never dropped silently');
  // Excel: auto from the header names, learned from a saved template, manual when the planner chose it
  const headers = ['Ref', 'Description', 'Begin', 'End', 'Remarks'], sample = [headers, ['T1', 'Dig', 45488, 45492, 'x']];
  const guess = { name: 'Description' };
  const tpl = { columns: { id: ['^ref$'], start: ['^begin$'], finish: ['^end$'] }, required: ['id', 'start', 'finish'], fingerprint: null };
  const learned = learnedMapping([tpl], headers);
  eq(learned, { id: 'Ref', start: 'Begin', finish: 'End' }, 'a saved template maps its columns by header on the next sheet');
  eq(learnedMapping([{ columns: { id: ['^zzz$'] }, required: ['id'] }], headers), {}, 'a template that does not fit maps nothing');
  const mapping = { ...guess, ...learned, float: 'Remarks' };
  const eg = excelGrid({ headers, sample, guess, learned, mapping });
  eq(eg.rows.map(r => r.source + ':' + (r.target || '-') + ':' + r.tag), ['Ref:id:learned', 'Description:name:auto', 'Begin:start:learned', 'End:finish:learned', 'Remarks:float:manual'], 'tags per header: learned, auto, manual');
  eq([eg.rows[0].sample, eg.mapped, eg.unmapped], ['T1', 5, 0], 'sample from the first data row, counters');
  eq(excelGrid({ headers, sample, guess, learned: {}, mapping: {} }).rows.map(r => r.tag).join(), 'unmapped,unmapped,unmapped,unmapped,unmapped', 'nothing mapped: every column is listed as unmapped');
  eq(setHeaderTarget({ id: 'Ref', name: 'Description' }, 'Remarks', 'id'), { name: 'Description', id: 'Remarks' }, 'one header per field: the field takes the new header');
  eq(setHeaderTarget({ id: 'Ref' }, 'Ref', ''), {}, 'a header set to nothing leaves the mapping');
  eq(setHeaderTarget({ id: 'Ref' }, 'Ref', 'name'), { name: 'Ref' }, 'a header feeds one field');
  // the wizard carries learned mapping on a real sheet
  const wb = writeXlsx([{ name: 'Plan', rows: [['Ref', 'Description', 'Begin', 'End'], ['T1', 'Dig', 45488, 45492], ['T2', 'Pour', 45493, 45497]] }]);
  const B = IW.analyze({ files: [{ name: 'x.xlsx', bytes: new Uint8Array(wb) }] }, { sheet: 'Plan', learned: [tpl] });
  eq(B.mapping.learned, { id: 'Ref', start: 'Begin', finish: 'End' }, 'analyze reports the learned mapping for the sheet');
  // Spider tables: the same grid from the Spider JSON the tables become
  const tabs = spiderJsonToTables(synth()), r = readTsvSet(setFiles(tabs), { dateOrder: 'MDY' });
  const sg = IW.analyze({ files: setFiles(tabs) }, { dateOrder: 'MDY' }).grid;
  ok(r.ok && sg.rows.some(x => x.source === 'activities.Code' && x.target === 'id' && x.sample === 'A') && sg.rows.some(x => x.source === 'links.PredCode' && x.target === 'pred'), 'Spider tables: activities.Code -> Activity ID, links.PredCode -> Predecessor');
});

await t('F16 inline logic repair: open ends tied to the milestones (SP-14-05, SP-17-23)', async () => {
  const { tieOpenEnds, repairProject } = await import('../src/workspace/logic/importRepair.ts');
  const { openCounts } = await import('../src/analysis/logic/generate.ts');
  const p = riverside(), clean = tieOpenEnds(p);
  eq([clean.links.length, clean.openStarts, clean.openEnds], [0, 0, 0], 'a project with its logic needs no repair');
  const broken = { ...p, activities: p.activities.map(a => (a.id === 'A3' ? { ...a, preds: [] } : a.id === 'A30' ? { ...a, preds: a.preds.filter(x => x.id !== 'A29') } : a)) };
  const r = tieOpenEnds(broken);
  eq([r.openStarts, r.openEnds, r.startId, r.finishId], [1, 2, 'A1', 'A30'], 'one open start, two open ends (A2 lost its successor with A3), tied to the start and finish milestones');
  eq(r.notes, ['A3 gets predecessor A1', 'A2 gets successor A30', 'A29 gets successor A30'], 'the change list names each link');
  const fixed = repairProject(broken, r.links), c = openCounts(fixed);
  eq([c.openStarts, c.openEnds, E.solveCPM(fixed).ok], [0, 0, true], 'after the repair no open end is left and the network solves');
  eq(broken.activities.find(a => a.id === 'A3').preds.length, 0, 'the project given is not changed');
});

await t('F16 Undo import restores the previous state (SP-14-05)', async () => {
  const kit = await loadKit();
  const app = kit.makeApp(riverside());
  app.stopLoop = () => {}; app.calcRestore = () => {};
  const before = IW.captureAppState(app); app._undo = { label: 'earlier edit', project: app.project };
  const snap = IW.captureAppState(app);
  const prior = app.project;
  app.project = { ...app.project, name: 'IMPORTED', activities: app.project.activities.slice(0, 3) }; app._undo = null; app.state.customName = 'x.xer';
  IW.restoreAppState(app, snap);
  ok(app.project === prior, 'the previous project object is back');
  eq(app._undo && app._undo.label, 'earlier edit', 'its undo step is back too');
  eq(app.state.customName, before.st.customName, 'the dataset name is restored');
});

// ================================================================ F45 fidelity, Spider-only carry
const FD = await import('../src/workspace/logic/fidelity.js');
const { buildSpiderCarry, spiderFromSource, carriedAttributes, CARRY_MAX_CHARS } = await import('../src/io/spiderCarry.ts');
const { stripCarry, pickCarry } = await import('../src/workspace/logic/carry.ts');
const { readFileSync } = await import('node:fs');
// canonical form for comparing two exports: sorted keys, empty arrays and empty strings dropped (the export omits them)
const canonJ = (v) => (Array.isArray(v) ? v.map(canonJ) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => !(Array.isArray(v[k]) && !v[k].length) && v[k] !== '').map(k => [k, canonJ(v[k])])) : v);

const rich = () => {
  const sp = synth();
  sp.project = { ...sp.project, Notes: 'kept note', Version: '3' };
  sp.activities = sp.activities.map((a, i) => ({ ...a, Unit: 'm3', Prod: String(10 + i), Notes: 'n' + i, VolPlan: String(100 + i), ...(i === 0 ? { StartDir: '01/01/24  08:00:00' } : {}) }));
  sp.activities.push({ Code: 'H', Name: 'Hammock', Calen: 'CAL', DPH: 'Hammock' }, { Code: 'W', Name: 'Switch', Calen: 'CAL', DPH: 'Switch' });
  sp.links = sp.links.map(l => ({ ...l, Severity: 'Not earlier than' })); sp.links.push({ ...link('A', 'B'), f_UseInSched: 'No', f_ResourLink: 'Yes' });
  sp.costs = [{ Code: 'k', Name: 'Labour', Cost: '1' }]; sp.resourcesCosts = [{ ResCode: 'R1', CostCode: 'k', Hour: '12.5' }]; sp.printpat = [{ Code: 'P', Name: 'Layout' }];
  sp.resources = sp.resources.map(r => ({ ...r, Notes: 'crew' }));
  sp.kind = 'spider'; sp.name = 'Road'; sp.performanceInputSettings = { Mode: 'Fast' }; // the non-table top-level keys of a real export (QA w4: the repair step used to drop them)
  return sp;
};

await t('F45 Spider-only attributes carried and written back (SP-AD-03)', () => {
  const sp = rich(), r = spiderToProject(sp), c = r.project.ext && r.project.ext.F13j;
  ok(c && !c.dropped, 'the import keeps a carry (' + (c && c.chars) + ' chars)');
  ok(c.counts.extraColumns.includes('activities.Notes') && c.counts.extraColumns.includes('activities.Prod') && c.counts.tables.includes('resourcesCosts') && c.counts.tables.includes('costs'), 'columns Notes and Prod, tables resourcesCosts and costs are carried');
  const back = spiderFromSource(r.project.spiderSource, c);
  eq(canonJ(back), canonJ(sp), 'written back: the same Spider file (every table, every column)');
  const edited = syncSpiderSource({ ...r.project, activities: r.project.activities.map(a => (a.id === 'B' ? { ...a, dur: 2 } : a)) }).project;
  const b2 = spiderFromSource(edited.spiderSource, edited.ext.F13j);
  const rowB = b2.activities.find(x => x.Code === 'B');
  eq([rowB.DurPlan, rowB.Unit, rowB.Prod], ['16', 'm3', '11'], 'an edit lands in the file; the carried Unit and Prod of that row stay');
  eq(b2.links.filter(l => l.Severity === 'Not earlier than').length, 2, 'link columns stay on their links');
  const gone = syncSpiderSource({ ...r.project, activities: r.project.activities.filter(a => a.id !== 'B').map(a => ({ ...a, preds: a.preds.filter(p => p.id !== 'B') })) }).project;
  eq(spiderFromSource(gone.spiderSource, gone.ext.F13j).activities.map(x => x.Code), ['A', 'C', 'H', 'W'], 'a deleted activity is gone from the file');
  eq(spiderFromSource(gone.spiderSource, gone.ext.F13j).printpat.length, 1, 'carried tables stay');
  const exp = buildExport(ctxOf(r.project), 'json', {});
  ok(exp.report.notes.some(n => /every carried column/.test(n)) && JSON.parse(exp.text).costs.length === 1, 'the Export dialog JSON writes the kept Spider file with its carry');
  ok(buildExport(ctxOf(r.project), 'json', { scope: 'day-grid' }).report.lost.some(x => x.code === 'spider-only'), 'the day-grid JSON names what it leaves out');
  const att = carriedAttributes(r.project.spiderSource, c);
  eq(att.find(a => /Hammock/.test(a.label)).count + '/' + att.find(a => /Switch/.test(a.label)).count + '/' + att.find(a => /not used/.test(a.label)).count, '1/1/1', 'attribute counts: 1 hammock, 1 switch, 1 link not used in scheduling');
  eq(att.find(a => /Imposed start/.test(a.label)).count, 1, 'StartDir counted');
  const big = { ...sp, huge: [{ x: 'y'.repeat(CARRY_MAX_CHARS) }] };
  const d = spiderToProject(big).project.ext.F13j; ok(d.dropped && d.chars > CARRY_MAX_CHARS && d.counts.tables.includes('huge'), 'over the size limit: only the counts are kept, and they say so');
  eq(Object.keys(stripCarry({ F13: 1, F13j: 2, F10: 3 })), ['F10'], 'a stored scenario does not keep the carry');
  eq(Object.keys(pickCarry({ F13: 1, F10: 3 })), ['F13'], 'and a restored scenario gets it back from the open project');
});

await t('F45 matrix and live round trips (SP-01-03, SP-02-13, SP-19-11)', () => {
  const m = FD.matrix();
  eq(m.map(f => f.id), ['spj', 'tsv', 'xer', 'p6xml', 'msp', 'xlsx', 'csv'], 'formats');
  ok(m.every(f => FD.ENTITIES.every(e => ['S', 'C', 'L'].includes(f.cells[e].in) && ['S', 'C', 'L'].includes(f.cells[e].out))), 'every cell is Scheduled, Carried or Lost both ways');
  eq([m.find(f => f.id === 'msp').cells.hammocks.out, m.find(f => f.id === 'tsv').cells.costs.out, m.find(f => f.id === 'xlsx').cells.links.in], ['L', 'C', 'L'], 'spot checks: MSP hammock lost, TSV costs carried, Excel links lost');
  const rt = FD.roundTrips({ E, project: riverside(), startISO: '2024-07-15' });
  for (const id of ['spj', 'tsv', 'xer', 'p6xml', 'msp']) { const r = rt.find(x => x.id === id); ok(r.ok && r.mismatches === 0 && r.cpm[0] === r.cpm[1], r.label + ': 0 mismatches in activities, links, durations, lags; CPM ' + r.cpm[0] + ' -> ' + r.cpm[1]); }
  ok(rt.find(x => x.id === 'xlsx').lossy && /not carried/.test(rt.find(x => x.id === 'xlsx').detail), 'Excel states that links are not carried');
  eq(rt.find(x => x.id === 'spj').cpm, [129, 129], 'Riverside through Spider JSON: 129 -> 129');
  const j30 = FD.roundTrips({ E, project: E.datasets.j30(), startISO: '2024-07-15' }, ['spj']);
  eq(j30[0].cpm, [38, 38], 'j30 through Spider JSON: 38 -> 38');
  const pk = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts;
  ok(FD.CI_SUITES.every(x => pk[x.script]), 'every CI tile names a script in package.json');
  const sp = FD.nativeFileMessage('Building.001.sprj', enc('SPIDER v26.10 project'));
  ok(sp && sp.version === '26.10' && /export the project as JSON/.test(sp.text) && sp.routes.length === 2, '.sprj message names the supported routes and the Spider version in the header');
  eq(FD.nativeFileMessage('plan.xer', enc('x')), null, 'other files get no .sprj message');
  const nf = FD.nativeFileMessage('Meu.sprj', enc('SPIDER 23.08 project format 10')), of = FD.nativeFileMessage('Old.sprj', enc('SPIDER 23.08 project format 9'));
  eq([nf.formatNo, nf.newer, of.newer, of.formatNo, FD.nativeFileMessage('x.sprj', enc('SPIDER')).newer], [10, true, false, 9, false], 'a format above the documented one is flagged newer (documented 9)');
  const dp = { name: 'x', ext: {} };
  eq([FD.decisionOf(dp).decision, FD.decisionOf(FD.withDecision(dp, 'pursue') && { ext: FD.withDecision(dp, 'pursue') }).decision], ['rely', 'pursue'], 'the Q3 decision defaults to rely on TSV / JSON and can be edited to pursue');
  ok(FD.withDecision({ ext: { F1: 1 } }, 'rely').F1 === 1, 'editing the decision keeps the rest of the project data');
  let threw = false; try { FD.withDecision(dp, 'maybe'); } catch { threw = true; } ok(threw, 'an unknown decision is refused');
  ok(FD.DECISION_SPRJ.reason.length > 100 && FD.IFC.state === 'gated', 'decision record and the gated IFC card carry a reason');
});

// ================================================================ F65 publish
const PB = await import('../src/workspace/logic/publish.ts');
const http = await import('node:http');

await t('F65 viewer page and offline package (SP-16-09, SP-16-08)', () => {
  const p = riverside(), c = ctxOf(p, { versionLabel: 'Update 3', user: 'Site planner' });
  const pack = PB.viewerHtml(c, { scope: 'pack', pageSize: '' });
  ok(/<nav role="tablist">/.test(pack) && ['gantt', 'table', 'dash', 'notes', 'progress'].every(id => pack.includes('data-t="' + id + '"')), 'pack: Gantt, Table, Dashboard, Notes, Progress tabs');
  ok(!/\ssrc=|<link|@import|https?:\/\/(?!www\.w3\.org)/.test(pack), 'self-contained: no external script, stylesheet or link');
  ok(/no scheduling engine inside/.test(pack) && /Read-only/.test(pack) && /Update 3/.test(pack), 'offline statement, read-only, version label');
  ok(/Published by Site planner/.test(pack) && !/Published by/.test(PB.viewerHtml(ctxOf(p), { scope: 'pack' })), 'the page header names who published it (when the app knows)');
  eq((pack.match(/<tr><td>A\d+<\/td>/g) || []).length, 30, 'table tab: 30 activity rows');
  const finish = new Date(Date.parse('2024-07-15T00:00:00Z') + (c.cpm.makespan - 1) * 86400000).toISOString().slice(0, 10);
  ok(pack.includes('<b>' + finish + '</b><span>Finish</span>') && pack.includes('<b>30</b><span>Activities</span>'), 'dashboard tiles: 30 activities, finish ' + finish);
  const data = JSON.parse(/<script type="application\/json" id="d">([\s\S]*?)<\/script>/.exec(pack)[1]); eq([data.project, data.version], [p.name, 'Update 3'], 'embedded data block');
  const g = PB.viewerHtml(c, { scope: 'gantt' }); ok(!/data-t="table"/.test(g) && /<svg/.test(g), 'Gantt-only page: no table or form, one SVG');
  const a1 = PB.viewerHtml(c, { scope: 'gantt', pageSize: 'A1' }), a3 = PB.viewerHtml(c, { scope: 'gantt', pageSize: 'A3' });
  ok((a3.match(/<svg/g) || []).length >= (a1.match(/<svg/g) || []).length, 'A3 gives at least as many pages as A1');
  const z = PB.publishZip(c, { scope: 'pack' }); eq(z.files, ['index.html', 'data/schedule.csv', 'data/notes.json', 'README.txt'], 'zip: index.html + data + README');
  const f = unzipSync(z.bytes); ok(strFromU8(f['index.html']).startsWith('<!doctype html>') && /A4/.test(strFromU8(f['data/schedule.csv'])) && /no network/.test(strFromU8(f['README.txt'])), 'zip contents');
  const dd = PB.viewerHtml(c, { scope: 'gantt', dataDay: 14 }); ok(/Data date 2024-07-29/.test(dd), 'data date line drawn at day 14 = 2024-07-29');
});

await t('F65 layout (plan shown) and the owner / editor / viewer matrix (SP-16-09, SP-AA-04)', () => {
  const p = riverside(), cpm = E.solveCPM(p), a4 = cpm.ES.A4;
  const lev = { S: { ...cpm.ES, A4: a4 + 3 }, F: { ...cpm.EF, A4: cpm.EF.A4 + 3 }, makespan: cpm.makespan + 3 };
  const lc = ctxOf(p, { res: lev }), row = (h) => (/<tr><td>A4<\/td>.*?<\/tr>/.exec(h) || [''])[0];
  const auto = PB.viewerHtml(lc, { scope: 'pack' }), cp = PB.viewerHtml(lc, { scope: 'pack', plan: 'cpm' }), lv = PB.viewerHtml(lc, { scope: 'pack', plan: 'levelled' });
  ok(row(auto) === row(lv) && row(cp) !== row(lv), 'layout: auto and levelled follow the levelled plan, cpm keeps the early dates');
  ok(/Layout: Planner \(CPM\)/.test(cp) && /Layout: Levelled plan/.test(lv) && /Layout: Planner \(CPM\)/.test(PB.viewerHtml(ctxOf(p), { scope: 'gantt' })), 'the page header names the layout; with no levelled plan it is the CPM one');
  ok(PB.publishZip(lc, { plan: 'cpm' }).files.includes('index.html'), 'the offline package takes the layout too');
  eq(PB.PUBLISH_ACTIONS.map(a => a.id + ':' + a.roles.map(x => (x ? 'y' : 'n')).join('')), ['upload:yyn', 'notes:yyn', 'delete:yyn', 'open:yyy'], 'matrix: owner / editor / viewer per action');
  eq([PB.canPublish('admin', 'upload'), PB.canPublish('planner', 'delete'), PB.canPublish('viewer', 'upload'), PB.canPublish('viewer', 'open'), PB.canPublish('viewer', 'nothing')], [true, true, false, true, false], 'roles: admin = owner, planner = editor, viewer only opens');
});

await t('F65 notes come back keyed by activity id (SP-AA-04)', () => {
  const p = riverside();
  const file = JSON.stringify({ kind: 'schedmate-notes', project: 'x', notes: [{ activity: 'A14', text: 'Crane booked late', by: 'Site manager', at: '2024-10-02' }, { activity: 'A16', text: 'Weather hold', by: 'Site manager', at: '2024-10-03' }, { activity: 'ZZ', text: 'who?' }, { activity: 'A1', text: ' ' }] });
  const r = PB.parseNotes(file, p);
  eq([r.ok, r.notes.length, r.unknown], [true, 3, ['ZZ']], '3 notes read (the empty one dropped), unknown id ZZ reported');
  const a = PB.acceptNotes({ other: 1 }, r.notes);
  eq([a.added, Object.keys(a.ext.notes), a.ext.other], [2, ['A14', 'A16'], 1], 'accepted into activity notes: 2 (the unknown id is not), other ext data untouched');
  eq(PB.acceptNotes(a.ext, r.notes).added, 0, 'accepting the same file twice adds nothing');
  ok(!PB.parseNotes('{"kind":"other"}', p).ok && !PB.parseNotes('not json', p).ok, 'a wrong file is refused with a reason');
});

await t('F65 progress proposals are staged, then applied (SP-16-08)', () => {
  const p = riverside();
  const file = { kind: 'schedmate-progress', by: 'Foreman', proposals: [{ activity: 'A2', actualStart: '2024-07-15', actualFinish: '2024-07-24', percent: 100 }, { activity: 'A3', actualStart: '2024-13-01' }, { activity: 'NOPE', percent: 10 }, { activity: 'A4', percent: 150 }] };
  const r = PB.parseProposals(file, p);
  eq(r.proposals.map(x => x.problems.length), [0, 1, 1, 1], 'staged: A2 clean; an impossible date (month 13), an unknown activity and 150 % are flagged');
  const base = E.solveCPM(p);
  eq([base.ES.A2, base.ES.A3, base.EF.A3], [0, 5, 15], 'before: A2 days 0-4, A3 released on day 5 (Saturday), runs Mon 22 Jul to Mon 29 Jul = finish index 15');
  const ap = PB.applyProposals(p, '2024-07-15', r.proposals);
  eq([ap.applied, ap.project.activities.find(a => a.id === 'A2').status, ap.project.activities.find(a => a.id === 'A2').actFinish, ap.dataDate], [['A2'], 'Complete', 10, 10], 'A2 complete, actual finish Wed 24 Jul = day 9 (exclusive 10), data date day 10');
  const after = E.solveCPM(ap.project);
  ok(after.ok, 'the schedule solves'); eq([after.ES.A3, after.EF.A3], [10, 18], 'A3 now released Thu 25 Jul (day 10): 6 working days end on Thu 1 Aug = finish index 18 (+3 days)');
  ok(after.makespan >= base.makespan + 3, 'the finish moves by at least those 3 days: ' + base.makespan + ' -> ' + after.makespan);
});

await t('F65 hosting target: upload, notes, delete, 404 (SP-AA-04)', async () => {
  const store = new Map();
  const srv = http.createServer((req, res) => {
    let body = ''; req.on('data', d => { body += d; }); req.on('end', () => {
      if (req.headers.authorization !== 'Bearer tok') { res.statusCode = 401; return res.end(); }
      if (req.method === 'PUT') { store.set(req.url, body); res.statusCode = 201; return res.end(); }
      if (req.method === 'DELETE') { for (const k of [...store.keys()]) if (k.startsWith(req.url)) store.delete(k); res.statusCode = 204; return res.end(); }
      const v = store.get(req.url); if (v == null) { res.statusCode = 404; return res.end(); } res.end(v);
    });
  });
  await new Promise(r => srv.listen(0, r));
  try {
    const base = 'http://127.0.0.1:' + srv.address().port + '/plans', w = PB.webStore(base, 'riverside', { token: 'tok' });
    eq((await w.upload('<html>x</html>')).ok, true, 'upload (PUT) ok');
    eq((await w.check()).status, 200, 'the link opens');
    store.set('/plans/riverside/notes.json', JSON.stringify({ kind: 'schedmate-notes', notes: [{ activity: 'A14', text: 'hi' }] }));
    const n = await w.downloadNotes(); ok(n.ok && PB.parseNotes(n.text, riverside()).notes.length === 1, 'notes downloaded from the target and parsed');
    eq((await w.remove()).ok, true, 'delete ok');
    eq((await w.check()).status, 404, 'the link shows 404 after delete');
    eq((await PB.webStore(base, 'riverside', { token: 'wrong' }).upload('x')).status, 401, 'a wrong token is refused by the target');
  } finally { srv.close(); }
});

// ================================================================ F70 command reference
const CR = await import('../src/workspace/logic/cmdRef.ts');
const PH = await import('../src/workspace/logic/phaseOps.ts');
const DSH = await import('../src/workspace/logic/docSheets.ts');
const RB = await import('../src/workspace/logic/refBooks.ts');
const { CATALOG } = await import('../src/workspace/catalog.js');
const rsCtx = (extra = {}) => ctxOf(riverside(), { state: null, ...extra });
const GW = 'Groundworks & foundations';

await t('F70 reference data: seven families, signatures, status (SP-AB-10, SP-AB-11, SP-AB-12, SP-AB-14)', () => {
  eq(CR.counts(), { phase: 12, structure: 12, compare: 19, export: 14, view: 18, docs: 53, ref: 9 }, 'commands per family from Appendix B (364 in all)');
  eq(CR.CATALOGUE_SIZE, 364, 'the catalogue size is stated');
  const c = CR.commandByName('PROJCOPYPHASEASPROJ');
  eq([CR.signature(c), c.status, c.ui.feature], ['PROJCOPYPHASEASPROJ(phasecode, strcode)', 'implemented', 'F70'], 'signature card of PROJCOPYPHASEASPROJ');
  eq(CR.commandByName('projmspxmlexport').status, 'implemented', 'lookup is case-insensitive; PROJMSPXMLEXPORT is implemented (Export > MS Project XML)');
  const ids = new Set(CATALOG.map(x => x.id)), tabs = new Set(['gantt', 'data', 'dash']);
  const all = CR.commands();
  ok(all.every(x => ids.has(x.ui.feature) || tabs.has(x.ui.feature)), 'every command points at a screen of the catalogue or a tab');
  ok(all.filter(x => x.runnable).every(x => x.status !== 'unsupported'), 'a command with a script binding is never unsupported');
  const sc = CR.statusCounts(); ok(sc.implemented > 20 && sc.stub > 5 && sc.unsupported > 40 && sc.implemented + sc.stub + sc.unsupported === 137, 'status counts add up: ' + JSON.stringify(sc));
  const bad = CR.executeCommand('PROJFOLDGROUP', ['1', 'WBS', 'Y', 'GROUP'], rsCtx());
  ok(!bad.ok && bad.unsupported && /F21/.test(bad.error) && /WBS/.test(bad.error), 'unsupported: the error names the screen: ' + bad.error);
  const so = CR.executeCommand('PROJCOMPAREBASEPROJ', [], rsCtx()); ok(!so.ok && so.screenOnly && /Gantt/.test(so.error), 'implemented in a screen, no script binding yet: says where');
  ok(!CR.executeCommand('NOPE', [], rsCtx()).ok, 'an unknown command is an error');
});

await t('F70 export commands run (SP-AB-12)', () => {
  const c = rsCtx(), m = CR.executeCommand('PROJMSPXMLEXPORT', ['plan.xml'], c);
  ok(m.ok && m.files[0].name === 'plan.xml' && mspxmlToProject(new TextDecoder().decode(m.files[0].bytes)).project.activities.length === 30, 'PROJMSPXMLEXPORT(plan.xml): 30 activities in the file');
  const f = CR.executeCommand('PROJFILEEXPORT', ['rv_'], c); ok(f.ok && /\.zip$/.test(f.files[0].name), 'PROJFILEEXPORT(rv_): a zip of the table set');
  ok(Object.keys(unzipSync(f.files[0].bytes)).every(n => n.startsWith('rv_')), 'with the prefix rv_');
  ok(CR.executeCommand('PROJJSONEXPORT', [], c).ok, 'PROJJSONEXPORT');
  const x = CR.executeCommand('PROJTABEXCELEXPORT', ['links'], c); ok(x.ok && unzipSync(x.files[0].bytes)['xl/worksheets/sheet1.xml'], 'PROJTABEXCELEXPORT(links): a workbook');
  ok(/<table>/.test(new TextDecoder().decode(CR.executeCommand('PROJTABHTMLEXPORT', ['resources'], c).files[0].bytes)), 'PROJTABHTMLEXPORT(resources)');
  eq(JSON.parse(new TextDecoder().decode(CR.executeCommand('PROJTABJSONEXPORT', ['activities'], c).files[0].bytes)).rows.length, 30, 'PROJTABJSONEXPORT(activities): 30 rows');
  ok(!CR.executeCommand('PROJTABEXCELEXPORT', ['nope'], c).ok, 'an unknown table is an error');
  const bytes = CR.executeCommand('PROJMSPXMLEXPORT', [], c).files[0].bytes;
  const r = CR.executeCommand('CREATEPROJMSPXML', ['plan.xml'], { ...c, readFile: () => bytes }); eq([r.ok, r.project && r.project.activities.length], [true, 30], 'CREATEPROJMSPXML(plan.xml): reads it back, 30 activities');
  const tsv = CR.executeCommand('SETFILEEXPIMP', ['TEXT: tables', 'DATEORDER: MDY'], c); eq(tsv.options.dateOrder, 'MDY', 'SETFILEEXPIMP(TEXT: dir) sets the directory and date order');
  const set = unzipSync(f.files[0].bytes), files = Object.entries(set).map(([name, bytes]) => ({ name, bytes }));
  const cp = CR.executeCommand('CREATEPROJFILE', [], { ...c, files }); eq([cp.ok, cp.summary && cp.summary.activities], [true, 30], 'CREATEPROJFILE(): the table set of the export reads back, 30 activities');
});

await t('F70 phase round trip: copy out, update back (SP-AB-09)', () => {
  const p = riverside(), c = rsCtx(), ph = PH.phases(p); ok(ph.some(x => x.path === GW && x.count === 10), 'phases offered with their activity counts');
  const cp = CR.executeCommand('PROJCOPYPHASEASPROJ', [GW, 'WBS'], c);
  eq([cp.ok, cp.activities, cp.droppedLinks], [true, 10, 2], 'PROJCOPYPHASEASPROJ: 10 activities, the 2 links from A3 into A4 and A5 are not copied');
  const inner = p.activities.filter(a => a.wbs === GW).reduce((n, a) => n + a.preds.length, 0) - 2;
  eq(cp.project.activities.reduce((n, a) => n + a.preds.length, 0), inner, 'links inside the phase: ' + inner);
  const back = CR.executeCommand('PROJUPDATEPHASEBYPROJ', [GW, 'WBS'], c);
  eq([back.changed, back.added, back.removed], [[], [], []], 'update back with no edits: 0 changed, 0 added, 0 removed');
  eq(JSON.stringify(back.project.activities), JSON.stringify(p.activities), 'the project is unchanged, activity for activity');
  eq(E.solveCPM(back.project).makespan, E.solveCPM(p).makespan, 'and the finish is identical: ' + E.solveCPM(p).makespan);
  // edits in the copy: A12 8 d (was 6), A10 removed, X1 added after A13
  const sub = c.state.copy.project;
  c.state.copy.project = { ...sub, activities: [...sub.activities.filter(a => a.id !== 'A10').map(a => (a.id === 'A12' ? { ...a, dur: 8 } : a)), { id: 'X1', name: 'Extra', dur: 2, preds: [{ id: 'A13', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' }] };
  const up = CR.executeCommand('PROJUPDATEPHASEBYPROJ', [GW], c);
  eq([up.changed, up.added, up.removed], [['A12'], ['X1'], ['A10']], 'edited copy: A12 changed, X1 added, A10 removed');
  const A = (id) => up.project.activities.find(a => a.id === id);
  eq([A('A12').dur, A('X1').wbs, A('A4').preds.map(x => x.id)], [8, GW, ['A3']], 'A12 now 8 d, X1 in the phase, A4 keeps its link from A3 outside the phase');
  ok(A('A13').preds.some(x => x.id === 'A8'), 'the link through the removed A10 is bridged: A8 now precedes A13');
  ok(E.solveCPM(up.project).ok, 'the updated project solves');
  // insert as a phase with a multiplier and a prefix
  const o = CR.executeCommand('SETCOPYPROJ', ['CMULT: 2', 'CPREF: N_'], c); eq(o.options, { mult: 2, prefix: 'N_', suffix: undefined }, 'SETCOPYPROJ: multiplier 2, prefix N_');
  const c2 = rsCtx(); CR.executeCommand('PROJCOPYPHASEASPROJ', [GW], c2); c2.state.copyOptions = { mult: 2, prefix: 'N_' };
  const ins = CR.executeCommand('PROJINSPROJASPHASE', ['Slab copy'], c2);
  eq([ins.ok, ins.project.activities.length, ins.project.activities.find(a => a.id === 'N_A4').dur], [true, 40, 16], 'PROJINSPROJASPHASE: 10 more activities, N_A4 = 2 x 8 d');
  ok(E.solveCPM(ins.project).ok, 'the project with the inserted phase solves');
  const clash = PH.insertProjectAsPhase(p, c2.state.copy.project, {}); ok(clash.error && /already in the project/.test(clash.error), 'inserting without a prefix is refused (ids clash)');
});

await t('F70 document sheet: fields, filter, formula, apply (SP-AB-15)', () => {
  const c = rsCtx(), run = (n, a) => CR.executeCommand(n, a, c);
  const d0 = run('PROJTABDOCCOPY', ['activities']); eq([d0.ok, d0.doc.rows.length, d0.doc.key], [true, 30, 'ID'], 'PROJTABDOCCOPY: the activity table as a document, key ID');
  eq(d0.doc.fields.map(f => f.code + ':' + f.type), ['ID:TEXT', 'NAME:TEXT', 'WBS:TEXT', 'DUR:NUM', 'START:TIME'], 'typed columns TEXT / NUM / TIME');
  eq(run('DOCAPPLYFILTERVALUES', ['WBS', 'contains', 'Groundworks']).ok, true, 'filter WBS contains Groundworks');
  eq(DSH.visibleRows(c.state.docs.ACTIVITIES).length, 10, '10 of 30 rows visible');
  const fm = run('DOCRUNFORMULA', ['NEWDUR = ROUND(DUR * 1.10)']);
  ok(fm.ok && fm.changed === 10, 'DOCRUNFORMULA: NEWDUR = ROUND(DUR * 1.10) on the 10 visible rows');
  const docA = c.state.docs.ACTIVITIES, row = (id) => docA.rows.find(r => r.ID === id);
  eq([row('A4').NEWDUR, row('A5').NEWDUR, row('A6').NEWDUR, row('A11').NEWDUR, row('A1').NEWDUR], [9, 8, 7, 6, ''], '8 -> 9, 7 -> 8, 6 -> 7, 5 -> 6 (5.5 rounds up); rows outside the filter untouched');
  const before = E.solveCPM(c.project).makespan;
  const ap = run('DOCAPPLYCURRPROJTAB', ['ACTIVITIES']);
  eq([ap.ok, ap.applied], [true, 10], 'apply to the activity table: 10 duration changes, the 20 rows outside the filter stay');
  eq([ap.project.activities.find(a => a.id === 'A4').dur, ap.project.activities.find(a => a.id === 'A1').dur], [9, 0], 'A4 = 9 d, the A1 milestone untouched');
  ok(E.solveCPM(ap.project).makespan > before, 'the schedule moves: ' + before + ' -> ' + E.solveCPM(ap.project).makespan);
  const bad = DSH.runFormula(docA, 'NEWDUR = DUR / 0'); ok(bad.errors.length === 10 && /division by zero/.test(bad.errors[0].message), 'a division by zero is reported per row, not computed');
  ok(throwsC(() => DSH.compileFormula('X = DUR +')), 'a broken formula is an error'); ok(throwsC(() => DSH.compileFormula('X = FOO(1)')), 'an unknown function is an error');
  eq(DSH.compileFormula('Y = 2 + 3 * (4 - 1)').eval({}), 11, 'precedence and parentheses: 2 + 3 * (4 - 1) = 11');
  eq(DSH.compileFormula('Y = -ABS(0 - 3) + MAX(1, 5, 2)').eval({}), 2, 'unary minus and functions');
  // compare and merge
  const a = { ...DSH.newDoc('A'), fields: [{ code: 'ID', name: 'ID', type: 'TEXT' }, { code: 'DUR', name: 'Dur', type: 'NUM' }], rows: [{ ID: 'x', DUR: 1 }, { ID: 'y', DUR: 2 }], key: 'ID' };
  const b = { ...DSH.newDoc('B'), fields: [{ code: 'ID', name: 'ID', type: 'TEXT' }, { code: 'DUR', name: 'Dur', type: 'NUM' }, { code: 'NOTE', name: 'Note', type: 'TEXT' }], rows: [{ ID: 'x', DUR: 5, NOTE: 'n' }, { ID: 'z', DUR: 3, NOTE: '' }], key: 'ID' };
  eq(DSH.compareDocs(a, b), { changed: [{ key: 'x', field: 'DUR', a: 1, b: 5 }], added: ['z'], removed: ['y'], rows: 1 }, 'compare: 1 changed, z added, y removed');
  const mg = DSH.mergeDocs(a, b); eq([mg.doc.rows.map(r => r.ID + ':' + r.DUR), mg.doc.fields.length, mg.added], [['x:5', 'y:2', 'z:3'], 3, { rows: 1, cols: 1, cells: 2 }], 'merge: z added, column NOTE added, x overwritten');
  eq(DSH.mergeDocs(a, b, { newRow: false, newCol: false, existRowExistCol: false }).doc.rows.map(r => r.DUR), [1, 2], 'merge options off: nothing changes');
  const hid = DSH.hideColumns(a, ['dur']); eq(DSH.docTable(hid).cols, ['ID'], 'hidden columns leave an export');
  const inv = DSH.invertFilter(DSH.applyFilter(a, 'ID', '=', 'x')); eq(DSH.visibleRows(inv), [1], 'invert filter');
  eq(DSH.fromTable({ cols: ['ID', 'Dur', 'Date'], rows: [['a', '1', '2024-01-02'], ['b', '2.5', '2024-01-03']] }).fields.map(f => f.type), ['TEXT', 'NUM', 'TIME'], 'a table becomes a document with inferred types (Copy as new document)');
  ok(DSH.exportDoc(DSH.applyFilter(a, 'ID', '=', 'x'), 'csv').includes('x,1') && !DSH.exportDoc(DSH.applyFilter(a, 'ID', '=', 'x'), 'csv').includes('y,2'), 'document export respects the filter');
  const nd = run('CREATEDOCNEW', ['DUR-REVIEW', '1']); const af = run('DOCADDFIELD', ['NEWDUR', 'New duration', 'NUM']); eq([nd.ok, af.doc.fields[0].type], [true, 'NUM'], 'CREATEDOCNEW + DOCADDFIELD');
});
function throwsC(f) { try { f(); return false; } catch { return true; } }

await t('F70 update a reference book version, insert a command into a script (SP-AB-16, SP-AB-10)', async () => {
  const RB = await import('../src/workspace/logic/refBooks.ts');
  const v3 = { code: 'RIV-NORMS', version: '3', name: 'Norms', rules: [{ wbs: 'Groundworks', field: 'dur', op: 'mul', value: 1.1, label: 'excavator norm' }] };
  const first = RB.updateBookVersion([], v3);
  ok(first.ok && first.from === null && first.to === '3' && first.books.length === 1, 'the first version of a code is stored as given');
  const edited = { ...v3, rules: [{ ...v3.rules[0], value: 1.2 }, { wbs: 'Envelope', field: 'dur', op: 'add', value: 1 }] };
  const up = RB.updateBookVersion(first.books, edited);
  eq([up.from, up.to, up.books.length, up.diff.added.length, up.diff.changed.length, up.diff.removed.length], ['3', '4', 1, 1, 1, 0], 'same version number: raised to 4; one rule added, one changed');
  eq(RB.updateBookVersion(up.books, { ...edited, version: '9' }).to, '9', 'a higher version number is kept');
  ok(!RB.updateBookVersion(first.books, { ...v3, rules: [] }).ok, 'the plan gate still refuses a book without rules');
  eq([RB.nextVersion('3'), RB.nextVersion('A'), RB.nextVersion('')], ['4', 'A.1', '2'], 'version labels count up');
  // a reference command as a script line
  const sn = CR.scriptSnippet(CR.commands().find(c => c.name === 'PROJCOPYPHASEASPROJ'));
  ok(/^\/\/ .+\nPROJCOPYPHASEASPROJ \(phasecode, strcode\);\n$/.test(sn.text) && sn.name === 'Reference: PROJCOPYPHASEASPROJ', 'insert into script: description as a comment, the signature as a statement');
});

await t('F70 reference book: audited, reversible, with a diff (SP-AB-16)', () => {
  const p = riverside(), book = { code: 'RIV-NORMS', version: '3', name: 'Riverside norms', rules: [{ wbs: 'Groundworks', field: 'dur', op: 'mul', value: 1.1, label: 'excavator and piling norm' }] };
  const r = RB.applyBook(p, book);
  eq([r.problems, r.changes.length, r.changes[0]], [[], 10, { id: 'A4', field: 'dur', before: 8, after: 9, rule: 'excavator and piling norm' }], '10 activities changed, A4 8 -> 9');
  ok(r.hash[0] !== r.hash[1] && /^[0-9a-f]{8}$/.test(r.hash[0]), 'the result hash changes: ' + r.hash.join(' -> '));
  eq(RB.applyBook(r.project, { ...book, rules: [{ ...book.rules[0], value: 1 }] }).changes.length, 0, 'a factor of 1 changes nothing');
  eq(r.project.activities.find(a => a.id === 'A1').dur, 0, 'milestones are not touched');
  const b2 = RB.applyBook(p, { code: 'X', rules: [{ id: '^A1$', field: 'dur', op: 'set', value: 5 }, { id: '^A4$', field: 'dur', op: 'add', value: 2 }, { id: '^A4$', field: 'dur', op: 'mul', value: 2 }] });
  eq(b2.changes.map(x => x.id + ':' + x.after), ['A4:20'], 'rules apply in order on what the previous left: (8 + 2) x 2 = 20; a set on a milestone is skipped');
  const gate = RB.applyBook(p, { code: 'BAD', rules: [{ field: 'dur', op: 'mul', value: 2 }, { id: '(', field: 'cost', op: 'x', value: 'a' }] });
  ok(gate.changes.length === 0 && gate.problems.length >= 4 && gate.project === p, 'the plan gate refuses a bad book and applies nothing: ' + gate.problems.length + ' problems');
  const c = rsCtx(); c.state = { docs: {}, books: { 'RIV-NORMS': book } };
  const ex = CR.executeCommand('PROJAPPLYREF', ['RIV-NORMS'], c); eq([ex.ok, ex.changes.length], [true, 10], 'PROJAPPLYREF(RIV-NORMS) runs the book');
  ok(!CR.executeCommand('PROJAPPLYREF', ['NOPE'], c).ok, 'an unknown book is an error');
  const rec = RB.auditRecord([{ id: 416 }], { command: 'PROJAPPLYREF RIV-NORMS', book, changes: r.changes, hash: r.hash, before: 129, after: E.solveCPM(r.project).makespan });
  eq([rec.id, rec.book, rec.gate, rec.changes], [417, 'RIV-NORMS v3', 'passed', 10], 'audit record: next id, book and version, gate, change count');
});

// ================================================================ strings, round trip of the dialog, descriptors
await t('Strings: every key the windows use exists in English and Indonesian with the same placeholders', async () => {
  const { default: c07 } = await import('../src/i18n/ws/c07.json', { with: { type: 'json' } });
  const { readdirSync } = await import('node:fs');
  const dir = new URL('../src/workspace/windows/', import.meta.url), used = new Set();
  for (const f of readdirSync(dir).filter(x => /^F(12|13|16|45|65|70)Window\.(jsx|tsx)$/.test(x))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/\bt\('([a-z0-9_]+)'/g)) used.add(m[1]);
  }
  for (const e of ['activities', 'links', 'calendars', 'resources', 'assignments', 'costs', 'volumes', 'hammocks']) used.add('f45_e_' + e);
  for (const f of ['id', 'name', 'duration', 'start', 'finish', 'float', 'progress']) used.add('f16_f_' + f);
  for (const f of ['phase', 'structure', 'compare', 'export', 'view', 'docs', 'ref']) used.add('f70_fam_' + f);
  for (const s of ['implemented', 'stub', 'unsupported']) used.add('f70_st_' + s);
  for (const g of ['OPEN', 'SCHED', 'CALC', 'RISK', 'MON', 'STRUCT', 'EXPORT', 'REPORT', 'COMPARE', 'VIEW', 'REF', 'DOC', 'EXT', 'OTHER']) used.add('f70_g_' + g);
  for (const r of ['viewer', 'planner', 'admin']) used.add('f70_role_' + r);
  for (const r of ['nobinding', 'screen', 'other']) used.add('f70_why_' + r);
  for (const r of ['read', 'write']) used.add('f70_eff_' + r);
  for (const s of ['carry', 'spider', 'day']) used.add('f13_source_' + s);
  for (const k of ['duration', 'lag', 'deadline']) used.add('f12_conv_' + k);
  for (const k of ['auto', 'learned', 'manual', 'unmapped']) used.add('f16_tag_' + k);
  for (const k of ['size', 'ext', 'sig']) used.add('f16_chk_' + k);
  for (const k of ['owner', 'editor', 'viewer']) used.add('f65_role_' + k);
  for (const k of ['upload', 'notes', 'delete', 'open']) used.add('f65_act_' + k);
  { const { XER_MAP, SPIDER_MAP } = await import('../src/workspace/logic/importMapping.ts'); for (const [, , tg] of [...XER_MAP, ...SPIDER_MAP]) used.add('f16_tg_' + tg); used.add('f16_tg_user_field'); used.add('f16_tg_activity_code'); }
  for (const k of ['activities', 'links', 'durations', 'lags']) used.add('f12_pre_' + k);
  used.add('f70_sa_exists'); // t('f70_sa_' + r.error) in F70Window saveAsNow
  const bare = [...used].filter(k => /_$/.test(k)); // 'f13_source_' + x style prefixes are covered above
  const missing = [...used].filter(k => !/_$/.test(k) && !(('ws.c7.' + k) in c07.en));
  eq(missing, [], 'no missing key (' + used.size + ' keys used)'); void bare;
  eq(Object.keys(c07.en).sort(), Object.keys(c07.id).sort(), 'English and Indonesian carry the same keys (' + Object.keys(c07.en).length + ')');
  const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join();
  const drift = Object.keys(c07.en).filter(k => ph(c07.en[k]) !== ph(c07.id[k]));
  eq(drift, [], 'the same placeholders in both languages');
  const unusedKeys = Object.keys(c07.en).filter(k => !used.has(k.slice(6)));
  eq(unusedKeys, [], 'no string without a use');
});

await t('F12 round trip of what was written (SP-14-07, SP-19-11)', () => {
  const c = ctxOf(riverside());
  for (const fmt of ['msp', 'xer', 'p6xml', 'json', 'tsv']) { const b = buildExport(c, fmt, {}), r = exportRoundTrip(c, fmt, {}, b); ok(r.ok && r.mismatches === 0 && r.cpm[0] === r.cpm[1], fmt + ': ' + r.text); }
  eq(exportRoundTrip(c, 'svg', {}, buildExport(c, 'svg', {})).ok, null, 'a format with no reader says so');
  const noLinks = buildExport(c, 'msp', { links: false }), r = exportRoundTrip(c, 'msp', { links: false }, noLinks);
  ok(r.ok === false && r.counts.links === 41, 'MSP without links: the round trip reports the 41 links that are not in the file');
});

// ---- canvas alignment: F12 additions (ICS preview and date source, editable name, conversion preview, check before the file is written)
await t('F12 ICS preview and CPM / levelled dates (SP-14-10, SP-AA-01)', () => {
  const p = riverside(), c = ctxOf(p), pv = icsPreview(c, 'EXC', { from: '2024-07-15', to: '2024-07-21', sched: c.cpm });
  eq([pv.length, pv.map(x => x.event).join()], [7, 'true,true,true,true,true,false,false'], 'one preview row per day, Saturday and Sunday are "non-working, no event"');
  eq(pv[0].intervals, ['08:00-16:00'], 'the interval as the VEVENT will carry it');
  const a4 = c.cpm.ES.A4, day = new Date(Date.parse('2024-07-15T00:00:00Z') + a4 * 86400000).toISOString().slice(0, 10);
  ok(icsPreview(c, 'EXC', { from: day, to: day, sched: c.cpm })[0].summary.startsWith('A4'), 'the summary names the activity booked that day');
  // a levelled plan that moves A4 three days later: "cpm" keeps the early dates, "levelled" follows the plan
  const lev = { S: { ...c.cpm.ES, A4: a4 + 3 }, F: { ...c.cpm.EF, A4: c.cpm.EF.A4 + 3 }, makespan: c.cpm.makespan + 3 };
  const lc = ctxOf(p, { res: lev }), d3 = new Date(Date.parse('2024-07-15T00:00:00Z') + (a4 + 3) * 86400000).toISOString().slice(0, 10);
  eq([icsSched(lc, 'cpm').S.A4, icsSched(lc, 'levelled').S.A4, icsSched(lc, 'auto').S.A4, icsSched(c, 'levelled').S.A4], [a4, a4 + 3, a4 + 3, a4], 'date source: cpm / levelled / auto, no levelled plan falls back to CPM');
  const txt = (o) => buildExport(lc, 'ics', { resources: ['EXC'], from: day, to: d3, zip: false, ...o }).text;
  const ev = (o) => (txt(o).split('BEGIN:VEVENT').find(e => e.includes('DTSTART:' + day.replace(/-/g, '') + 'T080000')) || '');
  ok(/SUMMARY:A4/.test(ev({ dates: 'cpm' })), 'dates from CPM: A4 on its early day');
  ok(!/SUMMARY:A4/.test(ev({ dates: 'levelled' })), 'dates from the levelled plan: A4 not on its early day');
});

// activity calendar (scope activities) and the interactive HTML page: both opt-in, the defaults are the old files
await t('F12 activity iCalendar and interactive HTML page: opt-in, deterministic, defaults unchanged', () => {
  const p = riverside(), c = ctxOf(p), day0 = Date.parse('2024-07-15T00:00:00Z');
  const a = buildExport(c, 'ics', { scope: 'activities' }), b = buildExport(c, 'ics', { scope: 'activities' });
  eq([a.name, a.mime, a.text.startsWith('BEGIN:VCALENDAR')].join(' '), 'Riverside-activities.ics text/calendar true', 'one .ics file named -activities');
  eq(a.events, c.cpm ? p.activities.filter(x => c.cpm.ES[x.id] != null).length : -1, 'one VEVENT per activity that has a date');
  eq(a.text, b.text, 'the same project gives byte-identical files (fixed DTSTAMP)');
  ok(/PRODID:-\/\/Solvarium\/\/Activity schedule\/\/EN/.test(a.text) && /PRODID:-\/\/(SDPM Layout|Spider Project)\/\/iCalendar\/\/EN/.test(buildExport(c, 'ics', { scope: 'activities', prodid: 'spider' }).text), 'PRODID: Solvarium by default, SDPM Layout on request');
  const a4 = p.activities.find(x => x.id === 'A4'), ev = a.text.split('BEGIN:VEVENT').find(e => e.includes('SUMMARY:A4 '));
  const d = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 13) + '00';
  ok(ev && ev.includes('DTSTART:' + d(day0 + c.cpm.ES.A4 * 86400000)) && ev.includes('DTEND:' + d(day0 + c.cpm.EF.A4 * 86400000)), 'A4 starts and ends on its CPM days');
  const win = buildExport(c, 'ics', { scope: 'activities', from: '2024-07-15', to: '2024-07-15' });
  ok(win.events < a.events && win.events > 0, 'from / to keep only the activities that touch the window');
  eq(buildExport(c, 'ics', { resources: ['EXC'], from: '2024-07-15', to: '2024-07-19', zip: false }).text.includes('PRODID:-//Solvarium//Resource working periods//EN'), true, 'scope resources (default) is the old file');
  ok(exportReport(c, 'ics', { scope: 'activities' }).ok, 'the report accepts the activity scope without resources');
  // Spider source: the minute dates of the Spider view
  const spj = build({ acts: [act('A', 8)], over: { resources: [{ Code: 'R2', Name: 'Crew 2', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'A', ResCode: 'R2', Number: '1', Load: '100' }] } });
  const sp = spiderToProject(spj).project, sc = ctxOf(sp, { startISO: '2024-01-01' }), sa = spiderAnalysis(sp), row = sa.byCode.get('A');
  const se = buildExport(sc, 'ics', { scope: 'activities' }).text;
  ok(se.includes('DTSTART:' + d(row.ES)) && se.includes('DTEND:' + d(row.EF)) && row.EF > row.ES, 'Spider project: the events carry the Spider minute dates');
  const html = buildExport(c, 'html', { scope: 'gantt' }).text, hi = buildExport(c, 'html', { scope: 'gantt', interactive: true }).text;
  ok(!/<script/.test(html) && /<svg/.test(html), 'the default HTML page is the plain page (no script)');
  ok(/<script>/.test(hi) && /window\.print/.test(hi) && /<svg/.test(hi) && !/https?:/.test(hi.replace('http://www.w3.org/2000/svg', '')), 'interactive: zoom and print on the page, still self-contained');
});

await t('F12 editable file name and lag format (SP-14-07)', () => {
  const c = ctxOf(riverside());
  eq([customName('my plan', 'Riverside-msp.xml'), customName('a/b\\c.xml', 'x.xml'), customName('  ', 'x.xer'), customName('plan.XER', 'x.xer')], ['my_plan.xml', 'a_b_c.xml', 'x.xer', 'plan.xer'], 'stem sanitised, the format extension kept, blank = automatic');
  eq([exportReport(c, 'msp', { name: 'Update 7' }).name, buildExport(c, 'xer', { name: 'upd7' }).name, buildExport(c, 'ics', { name: 'cal', zip: true }).name], ['Update_7.xml', 'upd7.xer', 'cal.zip'], 'the typed name is the written name');
  const M = (o) => buildExport(c, 'msp', o).text;
  ok(/<LagFormat>5<\/LagFormat>/.test(M({})) && /<LagFormat>7<\/LagFormat>/.test(M({ lagFormat: 'auto' })) && /<LagFormat>5<\/LagFormat>/.test(M({ lagFormat: 'auto', durFormat: 5 })), 'link format "according to settings" follows the duration format');
});

await t('F12 MS Project: a cost centre as the total cost of each task (SP-14-07)', () => {
  const p = riverside(), cen = [{ id: 'G1', code: 'CIVIL', name: 'Civil works' }];
  const c = ctxOf(p, { costCentres: () => cen, costByAct: (id) => (id === 'G1' ? new Map([['A4', { bac: 20000, actual: 0 }], ['A5', { bac: 12500.5, actual: 0 }], ['ZZ', { bac: 99, actual: 0 }]]) : null) });
  const x = buildExport(c, 'msp', { costCentre: 'G1' }).text, task = (id) => (new RegExp('<Task>(?:(?!</Task>).)*<WBS>' + id + '</WBS>.*?</Task>').exec(x) || [''])[0];
  ok(/<Cost>2000000<\/Cost>/.test(task('A4')) && /<Cost>1250050<\/Cost>/.test(task('A5')) && !/<Cost>/.test(task('A6')), 'A4 20,000 -> Cost 2000000 (hundredths), A5 12,500.50 -> 1250050, a task with no cost in the centre has none');
  const r = exportReport(c, 'msp', { costCentre: 'G1' });
  ok(r.ok && r.notes.some(n => /2 tasks carry the total cost of centre CIVIL/.test(n)) && !r.lost.some(l => l.code === 'msp-cost'), 'the report counts the tasks that carry cost (the unknown id ZZ is not counted) and drops the "not available" line');
  ok(!exportReport(c, 'msp', { costCentre: 'NOPE' }).ok && exportReport(c, 'msp', { costCentre: 'NOPE' }).errors.some(e => e.code === 'msp-cost-centre'), 'a cost centre that is not defined blocks the export');
  ok(exportReport(c, 'msp', {}).lost.some(l => l.code === 'msp-cost'), 'no centre chosen: the line says so');
  eq(buildExport(c, 'msp', {}).text, writeMSPXML(parseXER(buildExport(c, 'xer', {}).text), { report: { warnings: [] } }), 'no centre: byte for byte the same file as before');
  ok(mspxmlToProject(x).project.activities.length === 30, 'the file with costs still reads back');
});

await t('F12 conversion preview and the check before writing (SP-14-07, SP-19-11)', () => {
  const p = riverside(); p.activities = p.activities.map(a => (a.id === 'A5' ? { ...a, cstr: { type: 'FNLT', day: 40 } } : a));
  const c = ctxOf(p), rows = conversionPreview(c, 'msp', { deadline: true });
  const dur = rows.find(r => r.kind === 'duration');
  ok(dur && dur.schedmate.endsWith('wd') && /\(\d+ h\)/.test(dur.written), 'duration row: working days in SchedMate, hours in the file (' + (dur && dur.schedmate + ' -> ' + dur.written) + ')');
  ok(rows.some(r => r.kind === 'lag' && /LinkLag/.test(r.written)) && rows.some(r => r.kind === 'deadline' && /Deadline/.test(r.written)), 'link lag and deadline rows');
  eq(conversionPreview(c, 'xer', {}), [], 'only the MS Project writer has a conversion');
  const pre = exportPreCheck(c, 'msp', {});
  ok(pre.ok && pre.counts.activities === 0 && pre.counts.links === 0 && pre.counts.durations === 0 && pre.counts.lags === 0, 'check before export: 0 mismatches in activities, links, durations, lags');
  const bad = exportPreCheck(c, 'msp', { links: false });
  ok(bad.ok === false && bad.counts.links === 41, 'a file without links shows the 41 missing links before anything is written');
  eq(exportPreCheck(c, 'xer', { cutCodes: true, codeLen: 1, codeMode: 'refuse' }).blocked, true, 'a blocked report has nothing to check');
});

await t('Descriptors (the workspace contract)', async () => {
  const { loadFeatures } = await import('./lib-workspace.mjs');
  const all = (await loadFeatures()).map(x => x.d), mine = all.filter(d => ['F12', 'F13', 'F16', 'F45', 'F65', 'F70'].includes(d.id));
  eq(mine.map(d => d.id + ':' + d.category), ['F12:exchange', 'F13:exchange', 'F16:exchange', 'F45:exchange', 'F65:exchange', 'F70:automation'], 'six descriptors, categories from the catalogue');
  ok(mine.every(d => d.stories.length >= 3 && typeof d.load === 'function'), 'each names its stories and lazy-loads its window');
  const keys = mine.map(d => d.hotkey).filter(Boolean); eq(new Set(keys).size, keys.length, 'no hotkey clash within the cluster');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
