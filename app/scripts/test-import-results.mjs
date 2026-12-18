import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readSchedule } from '../src/io/readSchedule.js';
import { sizeProblem } from '../src/io/uploadGuard.js';
import { decodeXERBytesWithInfo } from '../src/io/xer.js';
import {
  normalizeWarnings,
  buildSkippedAndChanged,
  buildImportLogText,
  buildImportErrorSummary,
} from '../src/io/importSummary.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('PASS ', name);
}

const sampleXerPath = path.resolve(import.meta.dirname, '../public/uploads/alice-examples/sample-resource-by-code.xer');
const sampleXerBuf = fs.readFileSync(sampleXerPath);

test('clean-room demo XER imports with counts and log', () => {
  const r = readSchedule(sampleXerBuf.buffer.slice(sampleXerBuf.byteOffset, sampleXerBuf.byteOffset + sampleXerBuf.byteLength), 'sample-resource-by-code.xer');
  assert.equal(r.kind, 'XER');
  assert.ok(r.project.activities.length > 0);
  const warningItems = normalizeWarnings(r.meta.warnings, r.meta.diagnostics);
  const changes = buildSkippedAndChanged(r.kind, r.project, r.meta);
  const logText = buildImportLogText({
    status: 'ok',
    kind: r.kind,
    name: 'sample-resource-by-code.xer',
    rows: [
      ['Projects', '1'],
      ['WBS nodes', String(new Set(r.project.activities.map(a => a.wbs).filter(Boolean)).size)],
      ['Activities', String(r.project.activities.length)],
      ['Relationships', String(r.project.activities.reduce((n, a) => n + (a.preds || []).length, 0))],
      ['Resources', String((r.project.resources || []).length)],
      ['Calendars', String(Object.keys(r.project.calendars || {}).length)],
    ],
    changes,
    warningItems,
  });
  assert.ok(logText.includes('Solvarium Import Log'));
  assert.ok(logText.includes('Activities:'));
});

test('truncated XER surfaces missing %E and truncated row diagnostics with suggested fix', () => {
  const truncated = [
    'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date',
    '%R\t1\tTRUNC\tY\t2026-01-05 08:00',
    '%T\tCALENDAR',
    '%F\tclndr_id\tclndr_name\tday_hr_cnt',
    '%R\t10\tStd 5x8\t8',
    '%T\tTASK',
    '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt',
    '%R\t100\t1\tA100\tMobilize\t10\t16',
    '%R\t101\t1\tA101\tCutOffRow',
  ].join('\n');
  const buf = new TextEncoder().encode(truncated).buffer;
  const r = readSchedule(buf, 'truncated.xer');
  const codes = (r.meta.diagnostics || []).map(d => d.code);
  assert.ok(codes.includes('XER_MISSING_END_MARKER'), 'expected XER_MISSING_END_MARKER');
  assert.ok(codes.includes('XER_TRUNCATED_ROW'), 'expected XER_TRUNCATED_ROW');
  const wItems = normalizeWarnings(r.meta.warnings, r.meta.diagnostics);
  assert.ok(wItems.some(w => /%E|truncated/i.test(w.message) && /Re-export/i.test(w.fix)));
  const changes = buildSkippedAndChanged('XER', r.project, r.meta);
  assert.ok(changes.some(c => /truncated/i.test(c.what)));
});

test('wrong encoding XER falls back to windows-1252 and warns planner', () => {
  const ascii = [
    'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date',
    '%R\t1\tENC\tY\t2026-01-05 08:00',
    '%T\tCALENDAR',
    '%F\tclndr_id\tclndr_name\tday_hr_cnt',
    '%R\t10\tStd\t8',
    '%T\tTASK',
    '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt',
    '%R\t100\t1\tA100\tCafX_Activity\t10\t16',
    '%E',
  ].join('\n');
  const bytes = new Uint8Array(Buffer.from(ascii, 'latin1'));
  const xPos = ascii.indexOf('CafX');
  bytes[xPos + 3] = 0xE9; // Windows-1252 'é' (invalid standalone UTF-8 byte)
  const info = decodeXERBytesWithInfo(bytes);
  assert.equal(info.fallback, true);
  assert.equal(info.encoding, 'windows-1252');
  const r = readSchedule(bytes.buffer, 'latin1-enc.xer');
  assert.equal(r.meta.encoding.fallback, true);
  const wItems = normalizeWarnings(r.meta.warnings, r.meta.diagnostics);
  assert.ok(wItems.some(w => /not valid UTF-8/i.test(w.message) && /UTF-8/i.test(w.fix)));
  const changes = buildSkippedAndChanged('XER', r.project, r.meta);
  assert.ok(changes.some(c => /windows-1252/i.test(c.what)));
});

test('missing calendars in XER warns and suggests Calendars (F05)', () => {
  const noCal = [
    'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date',
    '%R\t1\tNOCAL\tY\t2026-01-05 08:00',
    '%T\tTASK',
    '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt',
    '%R\t100\t1\tA100\tFoundation\t999\t24',
    '%E',
  ].join('\n');
  const r = readSchedule(new TextEncoder().encode(noCal).buffer, 'missing-cal.xer');
  const wItems = normalizeWarnings(r.meta.warnings, r.meta.diagnostics);
  assert.ok(wItems.some(w => /calendar/i.test(w.message) && /F05/.test(w.fix)));
  const changes = buildSkippedAndChanged('XER', r.project, r.meta);
  assert.ok(changes.some(c => /calendar/i.test(c.what)));
});

test('unknown XER tables and columns are preserved and reported clearly', () => {
  const unk = [
    'ERMHDR\t20.12\t2026-12-18\tProject\tadmin\tadmin\tdb\tPM\tUSD',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\texport_flag\tplan_start_date\tcustom_proj_tag',
    '%R\t1\tUNK\tY\t2026-01-05 08:00\tTAG-A',
    '%T\tCALENDAR',
    '%F\tclndr_id\tclndr_name\tday_hr_cnt',
    '%R\t10\tStd\t8',
    '%T\tTASK',
    '%F\ttask_id\tproj_id\ttask_code\ttask_name\tclndr_id\ttarget_drtn_hr_cnt\tcustom_zone',
    '%R\t100\t1\tA100\tInstall\t10\t16\tNORTH',
    '%T\tVENDOR_EXTRA',
    '%F\tid\tnote',
    '%R\t1\thello',
    '%E',
  ].join('\n');
  const r = readSchedule(new TextEncoder().encode(unk).buffer, 'unknown-fields.xer');
  const codes = (r.meta.diagnostics || []).map(d => d.code);
  assert.ok(codes.includes('XER_UNKNOWN_TABLE_PRESERVED'));
  assert.ok(codes.includes('XER_UNKNOWN_COLUMN_PRESERVED'));
  const changes = buildSkippedAndChanged('XER', r.project, r.meta);
  assert.ok(changes.some(c => /Preserved/i.test(c.what)));
});

test('unsupported MS Project XML features report clear unmapped changes and fixes', () => {
  const msp = `<?xml version="1.0" encoding="UTF-8"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <Name>MSP Unsupported Features</Name>
  <StartDate>2026-01-05T08:00:00</StartDate>
  <MinutesPerDay>480</MinutesPerDay>
  <CalendarUID>1</CalendarUID>
  <Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar></Calendar></Calendars>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Root</Name><Summary>1</Summary><OutlineLevel>0</OutlineLevel></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Phase 1</Name><Summary>1</Summary><OutlineLevel>1</OutlineLevel></Task>
    <Task>
      <UID>2</UID><ID>2</ID><Name>Manual Recurring Split</Name><Summary>0</Summary><OutlineLevel>2</OutlineLevel>
      <Duration>PT16H0M0S</Duration><Start>2026-01-05T08:00:00</Start><Finish>2026-01-06T17:00:00</Finish>
      <Manual>1</Manual><Recurring>1</Recurring><SplitParts><SplitPart><Start>2026-01-05T08:00:00</Start></SplitPart></SplitParts>
      <ConstraintType>9</ConstraintType>
      <Baseline><Number>2</Number><Start>2026-01-05T08:00:00</Start><Finish>2026-01-06T17:00:00</Finish></Baseline>
      <PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type><LinkLag>50</LinkLag><LagFormat>19</LagFormat></PredecessorLink>
    </Task>
  </Tasks>
</Project>`;
  const r = readSchedule(new TextEncoder().encode(msp).buffer, 'msp-unsupported.xml');
  assert.equal(r.kind, 'MSPXML');
  const unmapped = r.meta.unmapped || [];
  assert.ok(unmapped.some(u => /manually scheduled/i.test(u)));
  assert.ok(unmapped.some(u => /recurring task/i.test(u)));
  assert.ok(unmapped.some(u => /split task/i.test(u)));
  assert.ok(unmapped.some(u => /percent lag/i.test(u)));
  assert.ok(unmapped.some(u => /summary tasks/i.test(u)));
  assert.ok(unmapped.some(u => /baselines 1-10/i.test(u)));
  const wItems = normalizeWarnings(r.meta.warnings);
  assert.ok(wItems.every(w => w.fix && w.fix.length > 10));
});

test('empty file, wrong file type, and very large file produce actionable error summaries', () => {
  // Empty file
  let errEmpty = '';
  try { readSchedule(new Uint8Array(0).buffer, 'empty.xer'); } catch (e) { errEmpty = e.message; }
  assert.ok(errEmpty);
  const sumEmpty = buildImportErrorSummary('empty.xer', errEmpty);
  assert.equal(sumEmpty.status, 'error');
  assert.match(sumEmpty.headline, /empty/i);
  assert.ok(sumEmpty.whatToDo.length >= 2);

  // Wrong file type (.exe)
  let errExe = '';
  try { readSchedule(new Uint8Array([0x4D, 0x5A, 0x90, 0x00]).buffer, 'setup.exe'); } catch (e) { errExe = e.message; }
  assert.ok(errExe);
  const sumExe = buildImportErrorSummary('setup.exe', errExe);
  assert.match(sumExe.headline, /Unsupported file type/i);
  assert.ok(sumExe.logText.includes('Status: FAILED'));

  // Fake .xer (wrong signature)
  let errFake = '';
  try { readSchedule(new TextEncoder().encode('hello not an xer').buffer, 'fake.xer'); } catch (e) { errFake = e.message; }
  assert.ok(errFake);
  const sumFake = buildImportErrorSummary('fake.xer', errFake);
  assert.match(sumFake.headline, /does not match/i);

  // Very large file (> 50 MB)
  const bigMsg = sizeProblem(55 * 1024 * 1024);
  assert.ok(bigMsg);
  const sumBig = buildImportErrorSummary('huge-schedule.xer', bigMsg, { size: 55 * 1024 * 1024 });
  assert.match(sumBig.headline, /too large/i);
  assert.ok(sumBig.whatToDo.some(s => /50 MB/i.test(s)));
});

console.log(`\ntest-import-results: ${passed} passed, 0 failed`);
