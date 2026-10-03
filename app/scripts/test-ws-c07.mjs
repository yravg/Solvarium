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

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
