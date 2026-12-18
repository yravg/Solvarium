import assert from 'node:assert/strict';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import {
  extractTabularSource,
  analyzeTabularGrid,
  buildTabularProject,
} from '../src/io/tabularImport.js';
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

test('clean-room P6/MSP CSV auto-matches all 8 columns and imports cleanly', () => {
  const csv = [
    'Activity ID,Activity Name,Original Duration,Start,Finish,Predecessors,WBS,% Complete',
    'A10,Site Mobilisation,5,2026-01-05,2026-01-09,,1.1,100%',
    'A20,Excavation,4,2026-01-12,2026-01-15,A10,1.2,50%',
    'A30,Concrete Pour,3,2026-01-16,2026-01-20,A20SS+2,1.2,0%',
  ].join('\n');
  const bytes = new TextEncoder().encode(csv);
  const src = extractTabularSource(bytes, bytes.buffer, 'clean-p6.csv');
  const res = analyzeTabularGrid(src.grid, { today: '2026-01-05', name: 'clean-p6.csv' });
  assert.equal(res.ok, true);
  assert.equal(res.mapping.id, 0);
  assert.equal(res.mapping.name, 1);
  assert.equal(res.mapping.dur, 2);
  assert.equal(res.mapping.start, 3);
  assert.equal(res.mapping.finish, 4);
  assert.equal(res.mapping.preds, 5);
  assert.equal(res.mapping.wbs, 6);
  assert.equal(res.mapping.pct, 7);
  assert.equal(res.detectedDateFormat, 'YYYY-MM-DD');
  assert.equal(res.warnings.length, 0);
  const built = buildTabularProject(res, { today: '2026-01-05', sheetName: src.sheetName, sheetNames: src.sheetNames });
  assert.equal(built.project.activities.length, 3);
  assert.equal(built.project.activities[0].pct, 100);
  assert.equal(built.project.activities[2].preds[0].type, 'SS');
  assert.equal(built.project.activities[2].preds[0].lag, 2);
  assert.equal(built.meta.detectedDateFormat, 'YYYY-MM-DD');
});

test('clean-room Excel .xlsx auto-matches P6 headers and DD-MMM-YY dates', () => {
  const xlsxBuf = writeXlsx([{
    name: 'Schedule',
    rows: [
      ['Activity ID', 'Task Name', 'Duration', 'Start', 'Finish', 'Predecessors', 'WBS', '% Complete'],
      ['B10', 'Design Review', 5, '05-Jan-26', '09-Jan-26', '', 'Eng', 100],
      ['B20', 'Procurement', 10, '12-Jan-26', '23-Jan-26', 'B10', 'Proc', 25],
      ['B30', 'Installation', 6, '26-Jan-26', '02-Feb-26', 'B20', 'Const', 0],
    ],
  }]);
  const src = extractTabularSource(xlsxBuf, xlsxBuf.buffer, 'clean-schedule.xlsx');
  assert.equal(src.kind, 'XLSX');
  assert.equal(src.sheetName, 'Schedule');
  const res = analyzeTabularGrid(src.grid, { today: '2026-01-05', name: 'clean-schedule.xlsx', sheetName: src.sheetName });
  assert.equal(res.ok, true);
  assert.equal(res.detectedDateFormat, 'DD-MMM-YY');
  assert.equal(res.activities.length, 3);
  assert.equal(res.warnings.length, 0);
});

test('broken CSV surfaces unknown columns, unparseable dates, missing/duplicate IDs, bad preds, circular links', () => {
  const csv = [
    'Activity ID,Activity Name,Duration,Start,Finish,Predecessors,WBS,% Complete,Vendor Tag',
    'A10,Mobilise,5,2026-01-05,2026-01-09,,1.1,100%,North',
    ',Missing ID Task,3,2026-01-12,2026-01-14,A10,1.1,0%,North',
    'A10,Duplicate ID Task,4,2026-01-12,2026-01-15,A10,1.1,0%,North',
    'A20,Excavate,5,32-Jan-26,2026-01-16,A10;NO_SUCH_ID;A20,1.2,50%,South',
    'A30,Pour,4,2026-01-19,2026-01-22,A20;A40,1.2,25%,South',
    'A40,Cure,2,2026-01-23,2026-01-26,A30,1.2,0%,South',
  ].join('\n');
  const bytes = new TextEncoder().encode(csv);
  const src = extractTabularSource(bytes, bytes.buffer, 'broken.csv');
  const res = analyzeTabularGrid(src.grid, { today: '2026-01-05', name: 'broken.csv' });
  assert.equal(res.ok, true);
  assert.equal(res.detectedDateFormat, 'YYYY-MM-DD');
  assert.deepEqual(res.unknownColumns, ['Vendor Tag']);
  const codes = new Set(res.diagnostics.map(d => d.code));
  for (const want of [
    'TABULAR_UNKNOWN_COLUMNS',
    'TABULAR_MISSING_ID',
    'TABULAR_DUPLICATE_ID',
    'TABULAR_UNPARSEABLE_DATE',
    'TABULAR_BAD_PREDECESSOR',
    'TABULAR_CIRCULAR_LINK',
  ]) {
    assert.ok(codes.has(want), `expected diagnostic code ${want}`);
  }
  const built = buildTabularProject(res, { today: '2026-01-05', sheetName: 'CSV', sheetNames: ['CSV'] });
  const warningItems = normalizeWarnings(built.meta.warnings, built.meta.diagnostics);
  assert.ok(warningItems.length >= 6);
  assert.ok(warningItems.every(w => w.fix && w.fix.length > 10));
  const changes = buildSkippedAndChanged('CSV', built.project, built.meta);
  assert.ok(changes.some(c => /unmapped column/i.test(c.what)));
  assert.ok(changes.some(c => /unparseable date/i.test(c.what)));
  assert.ok(changes.some(c => /missing ID.*duplicate ID/i.test(c.what)));
  assert.ok(changes.some(c => /bad predecessor/i.test(c.what)));
  assert.ok(changes.some(c => /circular link/i.test(c.what)));
  const log = buildImportLogText({
    status: 'ok', kind: 'CSV', name: 'broken.csv',
    rows: [['Activities', String(built.project.activities.length)], ['Date format', 'YYYY-MM-DD']],
    changes, warningItems,
  });
  assert.ok(log.includes('Suggested fix:'));
  assert.ok(log.includes('YYYY-MM-DD'));
});

test('custom headers trigger needsMapping and succeed after planner remaps columns', () => {
  const xlsxBuf = writeXlsx([{
    name: 'Plan',
    rows: [
      ['CodeCol', 'TaskTitle', 'LenDays', 'DepsCol'],
      ['X1', 'Site Prep', 3, ''],
      ['X2', 'Piling', 6, 'X1'],
      ['X3', 'Pile Caps', 4, 'X2FS+1'],
    ],
  }]);
  const src = extractTabularSource(xlsxBuf, xlsxBuf.buffer, 'custom-headers.xlsx');
  const first = analyzeTabularGrid(src.grid, { today: '2026-01-05', name: 'custom-headers.xlsx' });
  assert.equal(first.ok, false);
  assert.equal(first.needsMapping, true);
  assert.deepEqual(first.headers, ['CodeCol', 'TaskTitle', 'LenDays', 'DepsCol']);

  const remapped = analyzeTabularGrid(src.grid, {
    today: '2026-01-05',
    name: 'custom-headers.xlsx',
    mapping: { id: 0, name: 1, dur: 2, preds: 3, start: -1, finish: -1, wbs: -1, pct: -1, cal: -1 },
  });
  assert.equal(remapped.ok, true);
  assert.equal(remapped.activities.length, 3);
  assert.equal(remapped.activities[2].preds[0].id, 'X2');
  assert.equal(remapped.activities[2].preds[0].lag, 1);
});

test('Start + Finish without Duration derives working days and flags Finish < Start', () => {
  const xlsxBuf = writeXlsx([{
    name: 'DatesOnly',
    rows: [
      ['Activity ID', 'Name', 'Start', 'Finish'],
      ['D1', 'Week 1', '2026-01-05', '2026-01-09'],
      ['D2', 'Reversed', '2026-01-16', '2026-01-12'],
    ],
  }]);
  const src = extractTabularSource(xlsxBuf, xlsxBuf.buffer, 'dates-only.xlsx');
  const res = analyzeTabularGrid(src.grid, { today: '2026-01-05', name: 'dates-only.xlsx' });
  assert.equal(res.ok, true);
  assert.equal(res.activities.length, 1);
  assert.equal(res.activities[0].dur, 5);
  assert.equal(res.skippedRows.length, 1);
  assert.ok(res.diagnostics.some(d => d.code === 'TABULAR_UNPARSEABLE_DATE'));
});

test('non-UTF-8 CSV falls back to windows-1252 with encoding diagnostic', () => {
  const ascii = 'Activity ID,Activity Name,Duration\nA1,CafX Fitout,5\n';
  const bytes = new Uint8Array(Buffer.from(ascii, 'latin1'));
  bytes[ascii.indexOf('CafX') + 3] = 0xE9;
  const src = extractTabularSource(bytes, bytes.buffer, 'latin1.csv');
  assert.equal(src.encoding && src.encoding.fallback, true);
  const res = analyzeTabularGrid(src.grid, { today: '2026-01-05', name: 'latin1.csv' });
  const built = buildTabularProject(res, { today: '2026-01-05', sheetName: 'CSV', sheetNames: ['CSV'], encoding: src.encoding });
  assert.ok(built.meta.diagnostics.some(d => d.code === 'TABULAR_NON_UTF8_ENCODING'));
  assert.ok(built.meta.warnings.some(w => /not valid UTF-8/i.test(w)));
});

test('corrupt .xlsx, empty .csv, and headerless spreadsheet produce actionable error cards', () => {
  const corrupt = buildImportErrorSummary('corrupt.xlsx', 'corrupt.xlsx: not an .xlsx workbook (invalid zip)');
  assert.equal(corrupt.status, 'error');
  assert.match(corrupt.headline, /Excel workbook could not be opened/i);
  assert.ok(corrupt.whatToDo.length >= 2);

  const empty = buildImportErrorSummary('empty.csv', 'empty.csv: File is empty');
  assert.equal(empty.status, 'error');
  assert.match(empty.headline, /empty/i);

  const noTable = buildImportErrorSummary('notes.xlsx', 'notes.xlsx: No readable header row found in this spreadsheet.');
  assert.equal(noTable.status, 'error');
  assert.match(noTable.headline, /schedule table/i);
  assert.ok(noTable.whatToDo.length >= 2);
});

console.log(`\nAll ${passed} Excel/CSV import results tests passed.`);
