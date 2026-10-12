// Spider TSV export fidelity (PRD 14.2 / EXP-001, W-33): the table set Solvarium writes is the set Spider's CREATEPROJFILE() reads.
// Doc statements checked (PRD 14.2, Spider-Scheduling-Options "Import and export"): one file per table `<prefix><table>.txt`, header row of field codes,
// tab-delimited, cp1252 + CRLF, dates in the date-order setting, PROJFILEEXPORT names files `<code>_<table>.txt`, an unknown table file stops CREATEPROJFILE.
// Facts taken from a real Spider 26 export (gate below, SKIPs without it): no BOM, an empty prefix, CR and LF inside a cell become one space each,
// day times are written ' 8:00', the header order of every table. Hand-built tables otherwise; nothing from a real file is copied into the repo.
// ASSUMED: with no Spider source to follow, the file is written in cp1252 (documented for 23.08; Spider itself writes the system code page) unless that would turn text into '?', then UTF-8; the D-M-Y / M-D-Y choice stays the planner's.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { build, act, link } from './spider-synth.mjs';
import { spiderToProject } from '../src/io/spider.js';
import { safeUnzip } from '../src/io/safeZip.js';
import { spiderJsonToTables, readTsvSet, projectToTsv, encodeTsvText, tsvEffective } from '../src/workspace/logic/spiderTsv.js';
import { buildExport, exportRoundTrip } from '../src/workspace/logic/exportFormats.js';
import { spiderFixture, SPIDER_TSV_KEYS } from './fixtures.mjs';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const eq = (a, b, m) => check(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const clone = (o) => JSON.parse(JSON.stringify(o));
const synth = () => build({ acts: [act('A', 16, { Name: 'Café' }), act('B', 8, { Name: 'Beta' }), act('C', 8, { Name: 'Gamma' })], links: [link('A', 'C'), link('B', 'C')],
  over: { resources: [{ Code: 'R1', Name: 'Crew', Number: '2', Calen: 'CAL' }], assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100' }] } });
// the files of a table set as a Spider export writes them: encoding, EOL and prefix chosen by the caller
const filesOf = (tables, { prefix = '', enc = 'cp1252', eol = '\r\n', bom = false } = {}) => Object.entries(tables).map(([n, tb]) => ({
  name: prefix + n + '.txt', bytes: encodeTsvText([tb.fields.join('\t'), ...tb.rows.map(r => r.join('\t'))].join(eol) + eol, enc, { bom }).bytes }));
const sameFiles = (a, b) => a.length === b.length && a.every(f => { const o = b.find(x => x.name === f.name); return o && Buffer.from(o.bytes).equals(Buffer.from(f.bytes)); });
const fieldsOf = (r, t) => r.tables[t].fields;

console.log('— a set read from Spider comes back as it was read (carry) —');
{
  const dmy = spiderJsonToTables(clone(synth()), 'DMY');
  const variants = [
    ['cp1252, no prefix, D-M-Y', filesOf(dmy)],
    ['UTF-8 with BOM, prefix p_', filesOf(dmy, { prefix: 'p_', enc: 'utf-8', bom: true })],
    ['UTF-8 without BOM, LF', filesOf(dmy, { prefix: 'p_', enc: 'utf-8', bom: false, eol: '\n' })],
    ['UTF-16LE', filesOf(dmy, { prefix: 'u_', enc: 'utf-16le' })],
  ];
  for (const [label, files] of variants) {
    const r = readTsvSet(files, { dateOrder: 'DMY' });
    if (!r.ok) { check(false, label + ': import (' + r.error + ')'); continue; }
    const out = projectToTsv(r.project, {});
    check(sameFiles(files, out.files.map(f => ({ name: f.name, bytes: f.bytes }))), label + ': every file written back byte for byte, same names (' + files.length + ' files)');
  }
  const r = readTsvSet(variants[0][1], { dateOrder: 'DMY' });
  const e = tsvEffective(r.project, {});
  eq([e.encoding, e.bom, e.eol, e.dateOrder, e.delimiter, e.prefix], ['cp1252', false, 'CRLF', 'DMY', '\t', ''], 'tsvEffective follows the carry (what the export windows show)');
  eq(tsvEffective(r.project, { encoding: 'utf-8', dateOrder: 'MDY' }).dateOrder, 'MDY', 'an explicit choice still wins');
}

{ // two links between the same pair of activities (Start-Start with a lag, Finish-Start) are two rows of the carried set, not one
  const j = build({ acts: [act('A', 16), act('B', 8), act('C', 8)], links: [link('A', 'C'), link('A', 'C', 'SS', 1, 'Day'), link('B', 'C')] });
  const files = filesOf(spiderJsonToTables(clone(j), 'MDY'), { prefix: 'dl_' }), r = readTsvSet(files, { dateOrder: 'MDY' });
  const out = projectToTsv(r.project, {}), was = files.find(f => /link/.test(f.name)), now = out.files.find(f => f.table === 'link');
  check(r.ok && Buffer.from(now.bytes).equals(Buffer.from(was.bytes)), 'duplicate-pair links: written back byte for byte (' + (out.report.patched ? out.report.patched.cells : '-') + ' cells patched)');
}

console.log('— the window path: buildExport with no option typed —');
{
  const files = filesOf(spiderJsonToTables(clone(synth()), 'DMY'), { prefix: 'p_' });
  const r = readTsvSet(files, { dateOrder: 'DMY' });
  const ctx = { E, project: r.project, cpm: E.solveCPM(r.project), res: E.solveCPM(r.project), startISO: r.project.startDate, base: 'syn', stamp: '', custom: null, hoursPerDay: 8, resourceLinks: [] };
  const b = buildExport(ctx, 'tsv', {});
  const z = safeUnzip(b.bytes);
  check(b.ok && sameFiles(files, Object.entries(z).map(([name, bytes]) => ({ name, bytes }))), 'default export options: the zip holds the files as read (D-M-Y kept, cp1252 kept)');
  const rt = exportRoundTrip(ctx, 'tsv', {}, b);
  check(rt.ok === true, 'the round-trip check reads a D-M-Y set back (' + rt.text + ')');
}

console.log('— a project that did not come from a table set —');
{
  const day = E.datasets.construction();
  const out = projectToTsv(day, {});
  eq(out.report.source, 'day-grid', 'day-grid source');
  check(out.files.every(f => f.name.startsWith('construction_') && f.name.endsWith('.txt')), 'files are <project code>_<table>.txt (PROJFILEEXPORT)');
  const oper = out.files.find(f => f.table === 'oper');
  eq([oper.bytes[0], oper.bytes[1], oper.bytes[2]], [0x43, 0x6F, 0x64], 'no byte order mark: the first byte is the C of Code');
  check(out.files.every(f => f.text.endsWith('\r\n') && !/[^\r]\n/.test(f.text)), 'CRLF after every row, the last one too');
  const proj = out.files.find(f => f.table === 'proj');
  check(proj.bytes.includes(0x97) && !out.report.lossy.length, 'cp1252 by default: the em dash of the project name is the single byte 0x97');
  const back = readTsvSet(out.files.map(f => ({ name: f.name, bytes: f.bytes })), { dateOrder: 'MDY' });
  eq([back.ok, back.summary && back.summary.activities, back.summary && back.summary.links], [true, day.activities.length, day.activities.reduce((n, a) => n + a.preds.length, 0)], 'export -> import: activities and links equal');
  eq(E.solveCPM(back.project).makespan, E.solveCPM(day).makespan, 'export -> import: same CPM finish');
  const tm = out.tables.day.rows.map(r => r[2] + '|' + r[3]);
  check(tm.length > 0 && tm.every(v => /^( \d|\d\d):\d\d\|( \d|\d\d):\d\d$/.test(v)), 'day times are hour padded to two characters like Spider (" 8:00")');
  eq(projectToTsv(day, { prefix: 'x_' }).files[0].name.slice(0, 2), 'x_', 'an explicit prefix wins');
}

{ // ASSUMED default is cp1252, but never at the price of the text: a name cp1252 cannot hold switches the default to UTF-8 (no BOM) and says so
  const thai = E.datasets.construction(); thai.activities[0].name = 'งานฐานราก Фундамент';
  const o = projectToTsv(thai, {}), oper = o.files.find(f => f.table === 'oper');
  check(!o.report.lossy.length && new TextDecoder().decode(oper.bytes).includes('งานฐานราก Фундамент') && oper.bytes[0] === 0x43, 'a name cp1252 cannot hold keeps its text: UTF-8 without BOM by default');
  check(o.report.warnings.some(w => /UTF-8/.test(w)), 'and the report says the default became UTF-8');
  const back = readTsvSet(o.files.map(f => ({ name: f.name, bytes: f.bytes })), { dateOrder: 'MDY' });
  check(back.ok && back.project.activities.some(x => x.name === 'งานฐานราก Фундамент'), 'export -> import returns the same name');
  const c = projectToTsv(thai, { encoding: 'cp1252' });
  check(c.report.lossy.length > 0 && c.files.find(f => f.table === 'oper').bytes.includes(0x3F), 'an explicit cp1252 choice is honoured and warns about the lost characters');
}

console.log('— a project that came from a Spider file (spider-source) —');
{
  const j = build({ acts: [act('A', 16, { Name: 'Café' }), act('B', 8, { Name: 'L1\r\nL2\nL3' }), act('C', 8)], links: [link('A', 'C'), link('B', 'C')],
    over: { resources: [{ Code: 'R1', Name: 'Crew', Number: '2', Calen: 'CAL' }], assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100' }] } });
  const p = spiderToProject(j).project;
  const out = projectToTsv(p, {});
  eq(out.report.source, 'spider-source', 'spider-source');
  eq(out.files.find(f => f.table === 'oper').text.split('\r\n').map(l => l.split('\t')[1]).find(n => /^L1/.test(n)), 'L1  L2 L3', 'CR and LF inside a cell are one space each (Spider: CRLF -> two spaces)');
  const pick = (t, list) => fieldsOf(out, t).filter(f => list.includes(f));
  const inOrder = (t, list, min = 5) => { const got = pick(t, list), want = list.filter(f => got.includes(f)); return JSON.stringify(got) === JSON.stringify(want) && got.length >= min; };
  check(inOrder('oper', ['Code', 'Name', 'Calen', 'Type', 'DPH', 'Prior', 'Alap', 'Split', 'Number', 'Start', 'Fin', 'DurPlanD', 'DurPlan', 'VolPlan', 'AsapStart', 'AsapFin', 'AlapStart', 'AlapFin']), 'oper columns in Spider header order');
  check(inOrder('link', ['PredCode', 'SuccCode', 'TypeSF', 'LagType', 'Lag', 'LagUnit', 'Calen', 'Main', 'f_UseInSched', 'Severity']), 'link columns in Spider header order');
  check(inOrder('proj', ['Code', 'Name', 'ProjVer', 'Storage', 'CurTime', 'DirTime', 'Notes'], 3), 'proj columns in Spider header order (Name before ProjVer)');
  check(inOrder('calen', ['Code', 'Name', 'MeanWorkDay', 'WorkDays', 'WorkHours', 'Main', 'WeekCode', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']), 'calen columns in Spider header order');
  check(inOrder('assign', ['OperCode', 'ResCode', 'Number', 'NumPlan', 'Load', 'Start', 'Fin'], 4), 'assign columns in Spider header order');
  const back = readTsvSet(out.files.map(f => ({ name: f.name, bytes: f.bytes })), { dateOrder: 'MDY' });
  check(back.ok, 'export -> import (' + (back.error || '') + ')');
  if (back.ok) {
    const again = projectToTsv(back.project, {});
    check(sameFiles(out.files, again.files) && out.files.length === again.files.length, 'export -> import -> export: ' + out.files.length + ' files identical byte for byte');
    eq([E.solveCPM(back.project).makespan, back.summary.activities, back.summary.links], [E.solveCPM(p).makespan, 3, 2], 'same CPM finish, 3 activities, 2 links');
  }
}

console.log('— a file Spider does not know stops CREATEPROJFILE: say so —');
{
  const files = [...filesOf(spiderJsonToTables(clone(synth()), 'MDY'), { prefix: 'syn_' }), { name: 'syn_summary.txt', bytes: new TextEncoder().encode('Code\tName\r\nx\tNotes\r\n') }];
  const r = readTsvSet(files, { dateOrder: 'MDY' });
  const out = projectToTsv(r.project, {});
  eq(out.report.unknownTables, ['summary'], 'the table not in Spider\'s list is reported');
  check(out.report.warnings.some(w => /summary/.test(w) && /CREATEPROJFILE/.test(w)), 'and warned about by name');
  eq(projectToTsv(readTsvSet(filesOf(spiderJsonToTables(clone(synth()), 'MDY'), { prefix: 'syn_' }), { dateOrder: 'MDY' }).project, {}).report.unknownTables, [], 'a clean set reports none');
}

console.log('— real Spider export (gate) —');
{
  let ran = 0;
  for (const key of SPIDER_TSV_KEYS) {
    const dir = spiderFixture(key);
    if (!existsSync(dir)) { console.log(`SKIP  ${key}: no export folder (AIRL_SPIDER_DIR + fixtures.local.json)`); continue; }
    ran++;
    const files = readdirSync(dir).filter(n => /\.txt$/i.test(n)).map(name => ({ name, bytes: new Uint8Array(readFileSync(dir + '/' + name)) }));
    const r = readTsvSet(files, {});
    if (!r.ok) { check(false, `${key}: import (${r.error})`); continue; }
    const out = projectToTsv(r.project, {});
    const bad = files.filter(f => { const o = out.files.find(x => x.name === f.name); return !o || !Buffer.from(o.bytes).equals(Buffer.from(f.bytes)); }).map(f => f.name);
    check(files.length > 20 && !bad.length && out.files.length === files.length, `${key}: ${files.length} files written back byte for byte${bad.length ? ' — differ: ' + bad.slice(0, 5) : ''}`);
    // the same project without its carry (a Spider-source export; cost tables are not modelled, so only the carry keeps them): every column is a real field code, in the real order, with the real cell
    const { F13, ...ext } = r.project.ext; const src = projectToTsv({ ...r.project, ext }, {});
    eq(src.report.source, 'spider-source', `${key}: written from the Spider source`);
    const real = Object.fromEntries(Object.entries(r.carry ? r.carry.tables : {}));
    const probs = [];
    for (const t of ['proj', 'oper', 'link', 'calen', 'week', 'day', 'res', 'assign', 'wbs', 'wbs_cont', 'wbs_obj']) {
      const m = src.tables[t], g = real[t]; if (!m || !g) continue;
      const unknown = m.fields.filter(f => !g.fields.includes(f)), idx = m.fields.map(f => g.fields.indexOf(f));
      if (unknown.length) probs.push(`${t}: unknown ${unknown.slice(0, 3)}`);
      if (idx.some((v, i) => i && v < idx[i - 1])) probs.push(`${t}: order`);
      if (m.rows.length !== g.rows.length) probs.push(`${t}: ${m.rows.length} rows, real ${g.rows.length}`);
    }
    check(!probs.length, `${key}: Spider-source columns are real field codes in header order, row counts equal${probs.length ? ' — ' + probs.slice(0, 4).join(' | ') : ''}`);
  }
  if (!ran) console.log('SKIP  no real table export found: the byte-for-byte gate did not run');
}

console.log('— probe pack (gate: every raw export set written back byte for byte) —');
{
  const root = (process.env.AIRL_SPRJ_DIR || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack') + '/exports';
  if (!existsSync(root)) console.log('SKIP  no probe pack at ' + root + ' (AIRL_SPRJ_DIR)');
  else {
    let n = 0; const bad = [];
    for (const a of readdirSync(root)) for (const b of readdirSync(root + '/' + a)) {
      const dir = root + '/' + a + '/' + b + '/raw'; if (!existsSync(dir)) continue; n++;
      const files = readdirSync(dir).filter(x => x.toLowerCase().endsWith('.txt')).map(name => ({ name, bytes: new Uint8Array(readFileSync(dir + '/' + name)) }));
      const r = readTsvSet(files, {}), out = r.ok && projectToTsv(r.project, {});
      if (!r.ok || out.files.length !== files.length || files.some(f => { const o = out.files.find(x => x.name === f.name); return !o || !Buffer.from(o.bytes).equals(Buffer.from(f.bytes)); })) bad.push(a + '/' + b);
    }
    check(n > 0 && !bad.length, n + ' probe-pack sets written back byte for byte' + (bad.length ? ' — differ: ' + bad.slice(0, 5) : ''));
  }
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
