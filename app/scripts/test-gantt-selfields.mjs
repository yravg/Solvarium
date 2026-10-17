// test:gantt-selfields — the Gantt "Select fields" window (Columns... in the table menu, Spider parity, help idh_dlgganttfields / idh_operganttcolumns):
// the Spider field list (groups, names, codes), the value binding to SchedMate's catalog (same units only), comparison columns, the Spider-file fallback,
// the gantt.fieldCols setting, find / sort. Optional gate: with Spider installed, every code and name is checked against sp.exe's own strings.
import { existsSync, readFileSync } from 'node:fs';
import { SPIDER_FIELDS, STANDARD, TREE, selectFieldRows, listFor, fieldValue, fieldSource, fieldColumns, hasCmp } from '../src/workspace/logic/spiderFieldList.js';
import { catalog } from '../src/workspace/logic/tableEngine.js';
import { normalizeSettings } from '../src/analysis/gantt/settings.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const proj = () => ({ name: 'T', startDate: '2024-07-15', defaultCal: 'C', calendars: {}, resources: [{ id: 'R', name: 'Crew', cap: 2, rate: 10 }],
  activities: [{ id: 'A', name: 'Dig', dur: 3, preds: [], req: { R: 1 } }, { id: 'B', name: 'Pour', dur: 2, preds: [{ id: 'A', type: 'FS', lag: 0 }] }] });

// 1. the list: Spider's eight groups under All standard, unique codes, the help's fields
const codes = SPIDER_FIELDS.map(f => f.code);
ok(new Set(codes).size === codes.length, 'every Spider code is listed once (' + codes.length + ' fields)');
ok(STANDARD.every(g => SPIDER_FIELDS.some(f => f.group === g)) && SPIDER_FIELDS.every(f => STANDARD.includes(f.group)), 'every field sits in one of the eight standard groups, none is empty');
ok(TREE[0] === 'all' && ['costs', 'centres', 'materials_obj', 'matsets', 'matcentres', 'user'].every(g => TREE.includes(g)), 'the tree has All standard, then Cost components, Cost centers, Materials, Material sets, Material centers, User defined');
const has = (code, name, group) => SPIDER_FIELDS.some(f => f.code === code && f.name === name && (!group || f.group === group));
ok(has('f_DRAGD', 'DRAG, Days', 'reserves') && has('ReservSuperH', 'Float super, Hours', 'reserves') && has('f_ReservNegFinD', 'Float negative, Finish, Days', 'reserves'), 'Reserves: DRAG, super and negative floats');
ok(has('Load', 'Workload', 'assign') && has('UnitPercent', 'Percent of volume [for teams]', 'assign'), 'Resource assignments: Workload ... Percent of volume [for teams]');
ok(has('f_fix_Consum', 'Consumption [Fixed]', 'materials') && has('PayBackMoment', 'Payback period', 'investment') && has('f_SPI', 'SPI(t)', 'eva'), 'Materials consumption, Investment analysis, Earned value analysis');
ok(has('DurProbD_MCPRB', 'Duration, Days [Probability Monte Carlo]', 'risk') && has('f_CritIndex', 'Criticality index', 'risk'), 'Risk analysis: Monte Carlo probability, criticality index');
// the screenshot of Spider's window (All standard, sorted by name): these rows in this order
const shot = [['ACWP', 'ACWP'], ['Adjustable duration', 'f_Adjusted'], ['Aggregated', 'f_Aggregated'], ['ASAP / ALAP', 'Alap'], ['Assigned resources', 'f_Resources'], ['BAC', 'f_BAC'],
  ['Background color', 'f_RowColor'], ['BCWP', 'BCWP'], ['BCWS', 'BCWS'], ['Calculate variance trends', 'CalcDif'], ['Calendar', 'Calen'], ['Canceled by switch or trigger', 'f_Canceled'],
  ['Code', 'Code'], ['Code WBS', 'BSC'], ['Comparison status [Baseline]', 'f_CompStatus'], ['Comparison status [Compared]', 'f_CompStatusCompared']];
const rows = selectFieldRows(catalog('activities', proj(), {}));
const all = listFor(rows, { node: 'all', by: 'name' }).map(r => [r.name, r.code]);
const pos = shot.map(([n, c]) => all.findIndex(([n2, c2]) => n2 === n && c2 === c));
ok(pos.every(i => i >= 0) && pos.every((i, k) => !k || i > pos[k - 1]), 'All standard sorted by name lists the rows of Spider\'s window in Spider\'s order');
ok(all.slice(0, 5).map(x => x[0]).join('|') === 'ACWP|Adjustable duration|Aggregated|ASAP / ALAP|Assigned resources', 'the list starts as Spider\'s does');
ok(rows.filter(r => r.own).every(r => !STANDARD.includes(r.group)), 'SchedMate-only fields stay out of All standard (own groups / SchedMate fields)');
ok(rows.some(r => r.own && r.group === 'extra' && r.field.key === 'dur' && r.code === 'sm.dur'), 'a SchedMate field whose alt name is a Spider code gets its own code (no clash)');

// 2. binding: same units only
const by = new Map(rows.map(r => [r.code, r]));
ok(by.get('DurPlanD').field && by.get('DurPlanD').field.key === 'remain', 'Duration, Days [Remaining] reads the remaining working days');
ok(!by.get('DurPlan').field && !by.get('Reserv').field && !by.get('f_FreeReservH').field, 'the Hours twins never read the day-valued catalog columns');
ok(by.get('ReservD').field.key === 'tf' && by.get('f_FreeReservD').field.key === 'ff', 'Float total / free, Days read the CPM floats');
ok(by.get('f_DRAGH').field && by.get('f_DRAGH').field.alt === 'f_DRAGH', 'a catalog field named with the Spider code binds by code');
ok(fieldSource(by.get('Name'), proj()) === 'calc' && fieldSource(by.get('f_PSc'), proj()) === 'none', 'value source: computed, or none (blank cells, marked in the list)');

// 3. columns on a project: values, comparison, the Spider file, unknown codes dropped
const p = proj();
p.spiderSource = { activities: [{ Code: 'A', f_PSc: '42', LocStart: '' }] };
ok(fieldSource(by.get('f_PSc'), p) === 'file' && fieldSource(by.get('LocStart'), p) === 'none', 'a column present in the imported Spider file is the value source; a blank column is not');
const fc = fieldColumns(p, ['Name', 'DurPlanD', 'f_PSc', 'Start|baseline', 'Name|baseline', 'Nope', 'Start|bogus'], { cpm: { S: { A: 0, B: 3 }, F: { A: 3, B: 5 } }, fmtDay: (d) => 'day' + d });
ok(fc.cols.map(c => c.id).join(',') === 'Name,DurPlanD,f_PSc,Start|baseline', 'unknown codes and comparison on a field without one are dropped');
const a = p.activities[0];
ok(fc.text(fc.cols[0], a) === 'Dig' && fc.text(fc.cols[1], a) === '3' && fc.text(fc.cols[2], a) === '42' && fc.text(fc.cols[2], p.activities[1]) === '', 'cells: computed values and the Spider file cell (blank where the row has none)');
ok(fc.cols[3].name === 'Start [Baseline]' && hasCmp(fc.cols[3]) && fc.cols[2].fromFile, 'a comparison column is named [Baseline]; a file column says so');
ok(fieldValue(by.get('Name'), a, null) === 'Dig' && fieldValue(by.get('f_PSc'), a, { f_PSc: '' }) === null, 'fieldValue: computed first, a blank file cell is null');

// 4. find / sort
const drag = listFor(rows, { find: 'drag' });
ok(drag.length >= 2 && drag.every(r => /drag/i.test(r.code + r.name)), 'find matches the code or the name');
const byCode = listFor(rows, { node: 'eva', by: 'code' }).map(r => r.code);
ok(byCode.join() === [...byCode].sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' })).join() && byCode.length === SPIDER_FIELDS.filter(f => f.group === 'eva').length, 'a group sorted by code lists only that group');
ok(listFor(rows, { node: 'matsets' }).length === 0, 'a group the project has nothing for is empty (the window says so)');

// 5. the setting
const s = normalizeSettings({ fieldCols: ['Name', 'Name', 7, '', 'has space', 'Start|baseline', ...Array.from({ length: 300 }, (_, i) => 'X' + i)] });
ok(s.fieldCols[0] === 'Name' && s.fieldCols[1] === 'Start|baseline' && s.fieldCols.length === 200, 'gantt.fieldCols: strings without blanks, no duplicates, at most 200');
ok(Array.isArray(normalizeSettings({}).fieldCols) && !normalizeSettings({}).fieldCols.length, 'no field columns by default');

// 6. optional gate: the installed Spider's own strings
const EXE = process.env.SPIDER_EXE || 'C:/Program Files (x86)/English Spider/Desktop/sp.exe';
if (existsSync(EXE)) {
  const strs = new Set(readFileSync(EXE).toString('latin1').split('\0'));
  const missCode = codes.filter(c => !strs.has(c)), missName = SPIDER_FIELDS.filter(f => !strs.has(f.name)).map(f => f.code);
  ok(!missCode.length, 'sp.exe: every code is a Spider field code' + (missCode.length ? ' (missing ' + missCode.join(', ') + ')' : ''));
  ok(missName.join() === 'f_Materials,FixPercent', 'sp.exe: every name is Spider\'s own string except the two the help alone names (Layer, Fixed volume)' + (missName.length ? ' [' + missName.join(', ') + ']' : ''));
} else console.log('  - SKIP sp.exe gate (Spider not installed; SPIDER_EXE)');

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
