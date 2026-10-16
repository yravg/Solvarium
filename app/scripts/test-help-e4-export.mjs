// Help wave E4 / export (Spider help: Export/import window "Full values", "Replace blank values with zeros", "Export hidden columns"; MS Project export "Spider_Code").
// Hand-computed. Usage: node scripts/test-help-e4-export.mjs   (npm run test:help-e4-export)
import * as E from '../src/engine/engine.js';
import * as TX from '../src/workspace/logic/tableExport.js';
import { buildExport, DEFAULT_OPTIONS } from '../src/workspace/logic/exportFormats.js';
import { mspxmlToTables } from '../src/io/mspxml.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

console.log('Full values: decimals and time to seconds');
const t = { title: 'T', cols: ['ID', 'Cost', 'Start', 'Note'], rows: [['A1', 12.34567, '2024-07-15 08:30:45', ''], ['A2', 7, '2024-07-16T09:00:00', null]] };
eq(TX.shapeTable(t, {}).rows, t.rows, 'defaults (Full values on) change nothing');
eq(TX.shapeTable(t, { fullValues: false, decimals: 2 }).rows, [['A1', 12.35, '2024-07-15 08:30', ''], ['A2', 7, '2024-07-16T09:00', null]], 'Full values off: 2 decimals, time to minutes, integers kept');
eq(TX.shapeTable(t, { fullValues: false, decimals: 0 }).rows[0][1], 12, 'decimals from the workspace options (0)');
eq(TX.shapeTable(t, { fullValues: false, decimals: 4 }).rows[0][1], 12.3457, 'decimals 4');
console.log('Replace blank values with zeros');
eq(TX.shapeTable(t, { zeroBlank: true }).rows, [['A1', 12.34567, '2024-07-15 08:30:45', 0], ['A2', 7, '2024-07-16T09:00:00', 0]], 'blank and null cells become 0');
eq(t.rows[0][3], '', 'the source table is not changed');
console.log('Export hidden columns');
const screen = { title: 'Gantt', cols: ['ID', 'Name'], rows: [['A2', 'Two'], ['A1', 'One']] };
const full = { title: 'Activities', cols: ['ID', 'Name', 'WBS', 'Total float'], rows: [['A1', 'One', 'W1', 3], ['A2', 'Two', 'W2', 0], ['A3', 'Three', 'W3', 9]] };
const h = TX.addHiddenColumns(screen, full);
eq(h.cols, ['ID', 'Name', 'WBS', 'Total float'], 'columns missing on screen come after the shown ones');
eq(h.rows, [['A2', 'Two', 'W2', 0], ['A1', 'One', 'W1', 3]], 'rows keep the screen order, filter and values by ID');
eq(TX.addHiddenColumns({ cols: ['Name'], rows: [['x']] }, full).cols, ['Name'], 'no ID column on screen: nothing is added');
eq(TX.addHiddenColumns({ cols: ['ID', 'Foo'], rows: [['Q9', 'f']] }, full).rows, [['Q9', 'f', '', '', '']], 'an ID the plan does not know gets blanks');

console.log('options reach the export');
eq([DEFAULT_OPTIONS.csv.fullValues, DEFAULT_OPTIONS.csv.zeroBlank, DEFAULT_OPTIONS.csv.hiddenCols, DEFAULT_OPTIONS.msp.spiderCode], [true, false, false, false], 'defaults keep every export as it was');
const p = E.buildDragFig1(), cpm = E.solveCPM(p);
const ctx = { E, project: p, cpm, res: cpm, startISO: '2024-07-15', stamp: 'day grid', custom: null, hoursPerDay: 8, resourceLinks: [], costCentres: () => [], costByAct: () => null };
const plain = buildExport(ctx, 'csv', { scope: 'table', table: 'resources' });
const zero = buildExport(ctx, 'csv', { scope: 'table', table: 'assignments', zeroBlank: true });
ok(plain.ok && zero.ok, 'csv builds');

console.log('MS Project: Spider_Code');
const noCode = buildExport(ctx, 'msp', {});
ok(noCode.ok && !/Spider_Code/.test(noCode.text), 'off: no Spider_Code field (file as before)');
const withCode = buildExport(ctx, 'msp', { spiderCode: true });
ok(withCode.ok && /<Alias>Spider_Code<\/Alias>/.test(withCode.text), 'on: the user field Spider_Code is defined');
const px = mspxmlToTables(withCode.text).px;
const ids = p.activities.map(a => a.id);
const back = (px.tables.UDFVALUE ? px.tables.UDFVALUE.rows : []).filter(v => v.udf_text && ids.includes(v.udf_text)).map(v => v.udf_text);
eq(back.sort(), [...ids].sort(), 'every activity code comes back in the Spider_Code field on re-import');
ok(!/<Value>[^<]*<\/Value><\/ExtendedAttribute><ExtendedAttribute><FieldID>188743731/.test(withCode.text), 'one Spider_Code value per task');

console.log(fails ? 'FAIL ' + fails : 'all green');
process.exit(fails ? 1 : 0);
