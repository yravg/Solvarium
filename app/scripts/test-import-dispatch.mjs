// CODE-07: one import dispatcher. io/readSchedule.js detectFormat is the one sniffer and READERS the one reader table; the Excel readers
// throw a typed ImportError (io/importError.js) for "not my layout" and every importer branches on its code, never on the message.
import { readFileSync } from 'node:fs';
import { readSchedule, readWorkbook, detectFormat } from '../src/io/readSchedule.js';
import { ImportError, IMPORT_CODES, isImportError } from '../src/io/importError.js';
import { buildImportTemplate } from '../src/io/importTemplates.js';
import { isYrmBytes, isYrmObject, projectToYrm, yrmToProject } from '../src/io/yrmFormat.js';
import { solveCPM } from '../src/engine/engine.js';
import * as N from '../src/workspace/logic/dnd.js';
import { sniff } from '../src/workspace/logic/importWizard.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) fails++; console.log((c ? '  ok   ' : '  FAIL ') + m); };
const enc = (s) => new TextEncoder().encode(s);
const ab = (u) => (u instanceof ArrayBuffer ? u : u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength));
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

console.log('detectFormat: the one sniffer');
{
  const k = (name, s) => detectFormat(typeof s === 'string' ? enc(s) : s, name).kind;
  ok(k('a.xer', 'ERMHDR\t8') === 'XER' && k('plan', 'ERMHDR') === 'XER', 'XER by header or extension');
  ok(k('a.xlsx', new Uint8Array([0x50, 0x4B, 3, 4])) === 'XLSX' && k('b.xlsm', 'x') === 'XLSX' && k('noext', new Uint8Array([0x50, 0x4B])) === 'XLSX', 'Excel by zip signature or extension');
  ok(k('t.csv', 'a,b') === 'CSV', 'CSV by extension');
  ok(k('p.xml', '<?xml?><Project xmlns="http://schemas.microsoft.com/project">') === 'MSPXML' && k('p.xml', '<APIBusinessObjects>') === 'P6XML' && k('p.p6xml', '<x>') === 'P6XML', 'MS Project XML vs P6 XML (and .p6xml)');
  ok(k('s.json', '{"a":1}') === 'SPJ' && k('x', '[1]') === 'SPJ', 'Spider JSON');
  const yrmText = JSON.stringify({ id: 'p1', name: 'Jetty', today: '2026-01-05', lanes: [{ id: 'l1', name: 'Civil' }], items: [{ id: 'i1', lane: 'l1', name: 'Dig', start: '2026-01-05', end: '2026-01-09' }] });
  ok(k('m.yrm', yrmText) === 'YRM' && k('m.json', yrmText) === 'YRM' && isYrmBytes(enc(yrmText), 'm.json') && isYrmObject(JSON.parse(yrmText)), 'Milestonium .yrm (or .json with lanes + items) detected before Spider JSON');
  ok(k('j.sm', '*****') === 'SM', 'anything else is PSPLIB text');
  ok(k('bom.xer', new Uint8Array([0xEF, 0xBB, 0xBF, ...enc('ERMHDR')])) === 'XER', 'a UTF-8 BOM before the header');
  ok(N.detectFormat('a.xer', enc('ERMHDR')).label === 'Classic Layout XER' && N.detectFormat('t.csv', enc('a,b')).kind === 'CSV' && N.detectFormat('m.yrm', enc(yrmText)).kind === 'YRM', 'the drop toast reads the same sniffer (labels kept)');
  ok(sniff(enc('<x>'), 'p.xml') === 'XML' && sniff(enc('{'), 'a.json') === 'JSON' && sniff(enc(yrmText), 'm.yrm') === 'JSON' && sniff(enc('jobs'), 'j.sm') === 'TEXT' && sniff(enc('a,b'), 't.csv') === 'TEXT', 'the import wizard reads the same sniffer in its coarser kinds');
}
console.log('ImportError: typed "not my layout"');
{
  const e = new ImportError(IMPORT_CODES.NO_TASK_TABLE, 'x');
  ok(e instanceof Error && e.code === 'NO_TASK_TABLE' && isImportError(e, 'NO_TASK_TABLE') && !isImportError(new Error('No task table'), 'NO_TASK_TABLE'), 'an Error with a code; a plain Error with the same words does not match');
  let err = null; try { readSchedule(ab(enc('a,b\n1,2\n')), 'notes.csv'); } catch (x) { err = x; }
  ok(isImportError(err, IMPORT_CODES.NO_TASK_TABLE) && err.detail && err.detail.buf.byteLength > 0 && /No task table/.test(err.message), 'a table that is no schedule: NO_TASK_TABLE with the workbook for the column mapper; the message unchanged');
}
console.log('readSchedule: every format through the reader table');
{
  const tpl = readSchedule(ab(buildImportTemplate('schedule')), 'schedmate-template-schedule.xlsx');
  ok(tpl.kind === 'XLSX' && tpl.project.activities.length > 0 && Array.isArray(tpl.meta.sheetNames) && tpl.buf && tpl.layout, 'the Excel template reads (sheet names, buf, layout)');
  const csv = readSchedule(ab(enc('\uFEFFActivity ID,Activity Name,Original Duration,Start,Finish\r\nA10,Dig,5,01-Jul-25,05-Jul-25\r\nA20,Pour,3,06-Jul-25,08-Jul-25\r\n')), 'x.csv');
  ok(csv.kind === 'XLSX' && csv.project.activities.length >= 2 && csv.buf.byteLength > 0, 'a CSV is converted and read by the Excel readers; buf is the converted workbook');
  let e1 = null; try { readSchedule(ab(enc('{"activities":[]}')), 's.json'); } catch (x) { e1 = x; }
  ok(e1 && !isImportError(e1, IMPORT_CODES.NO_TASK_TABLE) && e1.message.length > 5, 'a Spider JSON with no activities is refused with the no-activities message');
  ok(readSchedule(ab(enc('jobs (incl. supersource/sink ):  32')), 'j.sm').kind === 'SM', 'PSPLIB text comes back for the caller');

  // Bidirectional Milestonium .yrm import & export round-trip
  const sampleYrm = JSON.stringify({
    id: 'p-hookup', name: 'Jetty Upgrade', today: '2026-01-12', statusDate: '2026-01-12',
    calendar: { workDays: [1, 2, 3, 4, 5], holidays: ['2026-01-01'], worked: ['2026-01-10'] },
    lanes: [{ id: 'l1', name: 'Engineering', color: '#212C5F' }, { id: 'l2', name: 'Construction', color: '#39A9EA' }],
    items: [
      { id: 'A10', type: 'task', lane: 'l1', name: 'Design', start: '2026-01-05', end: '2026-01-09', color: '#212C5F', progress: 100, assignees: ['Lead Eng'], budget: 10000 },
      { id: 'A20', type: 'task', lane: 'l2', name: 'Piling', start: '2026-01-12', end: '2026-01-16', color: '#39A9EA', progress: 0, deps: [{ id: 'A10', type: 'FS', lag: 1 }] },
      { id: 'M30', type: 'milestone', lane: 'l2', name: 'Handover', start: '2026-01-19', end: '2026-01-19', color: '#FFC91B', deps: [{ id: 'A20', type: 'FS', lag: 0 }] },
    ],
  });
  const yr = readSchedule(ab(enc(sampleYrm)), 'jetty.yrm');
  const cpm1 = solveCPM(yr.project);
  const backYrmText = projectToYrm(yr.project, null, { cpm: cpm1, startISO: yr.project.startDate });
  const backProj = yrmToProject(backYrmText).project;
  const cpm2 = solveCPM(backProj);
  ok(yr.kind === 'YRM' && yr.project.activities.length === 3 && cpm1.ok && cpm2.ok && cpm1.makespan === cpm2.makespan, 'a Milestonium .yrm imports, solves CPM, and round-trips through projectToYrm -> yrmToProject');
}
console.log('no importer branches on message text');
{
  for (const f of ['io/readSchedule.js', 'state/io.js', 'workspace/logic/importWizard.js']) ok(!/No daily date header|No task table/.test(src(f)), f + ': no regex on a reader message');
  ok(/readSchedule\(buf, name,/.test(src('state/io.js')) && /readWorkbook\(buf,/.test(src('workspace/logic/importWizard.js')), 'the header import and the wizard read through the dispatcher');
  ok(!/startsWith\('ERMHDR'\)/.test(src('state/io.js') + src('workspace/logic/dnd.js') + src('workspace/logic/importWizard.js')), 'no second sniffer in the importers');
}
console.log(fails ? `\n${fails} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(fails ? 1 : 0);
