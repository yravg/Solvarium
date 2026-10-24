// XLG-233 Sync and Workbook pane cores, hand-computed: ripple preview (F114), write-back diff and name map (F146 / F148), formula trace and
// dependents (F150), revision compare (F151), the F147 layout detection, and the shared save on the synthetic vessel book (xlg-synth.mjs:
// HLV row PFAA JKT C9:L9, TS O9:T9, Hook Up U9:X9; CSV row paint Z12:AD12; date row 2 from 2027-01-09 = serial 46396 in column C).
// Synthetic only. Usage: node scripts/test-xlg-book.mjs
import * as E from '../src/engine/engine.js';
import { ripplePreview, writebackDiff, revisionCompare } from '../src/analysis/xlg/xlgBook.js';
import { traceNtp, ntpDependents, evalNtp } from '../src/io/xlsxNtp.js';
import { writeBook, bookFacts, writebackOf, rowsOf, rippleOf, detectBook, readersOf } from '../src/workspace/logic/xlgBook.js';
import { pushBar, linkAfter } from '../src/workspace/logic/xlgSync.js';
import { readGanttWorkbook, ganttToProject } from '../src/io/xlsxGantt.js';
import { synthBook } from './xlg-synth.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `\n      got ${JSON.stringify(a)}\n      want ${JSON.stringify(b)}`));
const throws = (f, re, m) => { try { f(); ok(false, m + ' (no throw)'); } catch (e) { ok(re.test(e.message), m); } };

console.log('— ripplePreview —');
{
  const before = [{ id: 'a', label: 'A', vessel: 'V1', start: 0, end: 4 }, { id: 'b', label: 'B', vessel: 'V1', start: 4, end: 6 }, { id: 'c', label: 'C', vessel: 'V2', start: 2, end: 9 }, { id: 'd', label: 'D', vessel: 'V2', start: 9, end: 10 }];
  const after = [{ id: 'a', label: 'A', vessel: 'V1', start: 3, end: 7 }, { id: 'b', label: 'B', vessel: 'V1', start: 7, end: 9 }, { id: 'c', label: 'C', vessel: 'V2', start: 2, end: 9 }, { id: 'd', label: 'D', vessel: 'V2', start: 9, end: 12 }];
  eq(ripplePreview({ before, after }), {
    moved: [{ id: 'a', label: 'A', vessel: 'V1', start: 3, end: 7, from: 0, delta: 3 }, { id: 'b', label: 'B', vessel: 'V1', start: 7, end: 9, from: 4, delta: 3 }, { id: 'd', label: 'D', vessel: 'V2', start: 9, end: 12, from: 9, delta: 0 }],
    vessels: [{ vessel: 'V1', moved: 2, finish: 9, was: 6, delta: 3 }, { vessel: 'V2', moved: 1, finish: 12, was: 10, delta: 2 }], count: 3,
  }, 'A +3 pushes B on V1 (finish 6 -> 9); D longer on V2 (start same, delta 0, finish 10 -> 12); C untouched');
  eq(ripplePreview({ before, after: before }).count, 0, 'nothing changed: no bar moved');
  throws(() => ripplePreview({ before: [{ id: 'a', label: 'A', vessel: 'V', start: 0.5, end: 1 }], after: [] }), /bad bar/, 'a fractional day is refused');
}

console.log('— writebackDiff (unit) —');
{
  const r = writebackDiff({
    sheet: 'G',
    before: { merges: [{ ref: 'C8:E8', label: 'X' }, { ref: 'H8:I8', label: 'X' }, { ref: 'C9:D9', label: 'Y' }, { ref: 'F9:F9', label: 'Z' }], names: [{ name: 'NX1', ref: "'G'!$D$8" }, { name: 'NX2', ref: 'G!$H$8' }, { name: 'NY', ref: "'G'!$C$9" }, { name: 'NZ', ref: "'G'!$F$9" }, { name: 'K', ref: '"txt"' }, { name: 'O', ref: "'Other'!$C$8" }] },
    after: { merges: [{ ref: 'J8:K8', label: 'X' }, { ref: 'D8:F8', label: 'X' }, { ref: 'C9:D9', label: 'Y' }, { ref: 'M9:N9', label: 'W' }], names: [{ name: 'NX1', ref: "'G'!$D$8" }, { name: 'NX2', ref: 'G!$J$8' }, { name: 'NY', ref: "'G'!$C$9" }, { name: 'NZ', ref: "'G'!$F$9" }, { name: 'K', ref: '"txt"' }, { name: 'O', ref: "'Other'!$C$8" }] },
    ntp: [{ sheet: 'NTP', ref: 'B2', f: 'GetFirstColumnOfMerge(NX1)+nx2', before: 1, after: 2 }, { sheet: 'NTP', ref: 'B3', f: 'B2', before: { err: '#REF!' }, after: { err: '#REF!' } }, { sheet: 'NTP', ref: 'B4', f: '"NY"&1', before: 'a', after: 'b' }],
  });
  eq(r.rows.map(x => [x.kind, x.cell, x.before, x.after, x.why]), [
    ['merge', 'R8', 'C8:E8', 'D8:F8', 'X'], ['merge', 'R8', 'H8:I8', 'J8:K8', 'X'], ['merge', 'R9', 'F9:F9', null, 'Z'], ['merge', 'R9', null, 'M9:N9', 'W'],
    ['name', 'NX2', 'G!$H$8', 'G!$J$8', 'X'], ['orphan', 'NZ', "'G'!$F$9", "'G'!$F$9", 'Z'],
    ['ntp', 'B2', 1, 2, 'NX1, NX2'], ['ntp', 'B4', 'a', 'b', ''],
  ], 'two X bars pair in column order; Z gone (orphan NZ), W new; NX1 still inside D8:F8 (kept), NX2 follows; equal errors are no change; a name inside a string is not read');
  eq(r.names.map(n => [n.name, n.status, n.bar]), [['NX1', 'kept', 'X'], ['NX2', 'follows', 'X'], ['NY', 'kept', 'Y'], ['NZ', 'orphan', 'Z'], ['K', 'outside', null], ['O', 'outside', null]], 'name map statuses');
  eq(r.counts, { all: 8, merges: 4, names: 1, orphans: 1, ntp: 2, kept: 2, outside: 2 }, 'counts');
}

console.log('— revisionCompare (unit) —');
{
  const base = { bars: [{ label: 'J1', vessel: 'H', start: 100, end: 109 }, { label: 'S', vessel: 'H', start: 110, end: 115 }, { label: 'S', vessel: 'H', start: 120, end: 121 }, { label: 'Call', vessel: 'H', start: 130, end: 130 }],
    ntp: [{ sheet: 'NTP', ref: 'D9', label: 'J1', value: 100 }, { sheet: 'NTP', ref: 'D10', label: 'x', value: 'TBA' }, { sheet: 'NTP', ref: 'D11', label: 'y', value: 7 }] };
  const compare = { bars: [{ label: 'J1', vessel: 'H', start: 105, end: 114 }, { label: 'S', vessel: 'H', start: 115, end: 115 }, { label: 'S', vessel: 'H', start: 125, end: 126 }, { label: 'Tow', vessel: 'A', start: 140, end: 142 }],
    ntp: [{ sheet: 'NTP', ref: 'D9', label: 'J1', value: 105 }, { sheet: 'NTP', ref: 'D10', label: 'x', value: 'TBC' }, { sheet: 'NTP', ref: 'D11', label: 'y', value: 7 }, { sheet: 'NTP', ref: 'D12', label: 'new', value: 1 }] };
  eq(revisionCompare({ base, compare }), {
    moved: [{ label: 'J1', vessel: 'H', start: 105, end: 114, delta: 5 }, { label: 'S', vessel: 'H', start: 115, end: 115, delta: 5 }, { label: 'S', vessel: 'H', start: 125, end: 126, delta: 5 }],
    duration: [{ label: 'S', vessel: 'H', start: 115, end: 115, days: 1, was: 6, delta: -5 }],
    added: [{ label: 'Tow', vessel: 'A', start: 140, end: 142, days: 3 }], removed: [{ label: 'Call', vessel: 'H', start: 130, end: 130, days: 1 }],
    ntp: [{ sheet: 'NTP', ref: 'D9', label: 'J1', base: 100, compare: 105, delta: 5 }, { sheet: 'NTP', ref: 'D10', label: 'x', base: 'TBA', compare: 'TBC', delta: null }],
    vessels: [{ vessel: 'H', moved: 3 }], counts: { moved: 3, duration: 1, added: 1, removed: 1, ntp: 2, changes: 6 },
  }, 'J1 +5; the first S +5 and 6 d -> 1 d; the second S +5; Tow added on A; Call removed; NTP D9 +5, text D10 changed (no delta), D12 only in compare');
}

console.log('— the synthetic book: push PFAA JKT +5, the shared save, write-back diff, trace, compare —');
{
  const { book } = synthBook();
  const { project, meta } = ganttToProject(readGanttWorkbook(book));
  const cpm = E.solveCPM(project), jkt = project.activities.find(a => a.name === 'PFAA JKT').id;
  eq(rowsOf(project, cpm, meta).map(b => [b.label, b.vessel, b.start, b.end]), [['PFAA JKT', 'HLV', 0, 10], ['PFAA TS', 'HLV', 12, 18], ['PFAA Hook Up', 'HLV', 18, 22], ['Touch Up Paint PFAA', 'CSV', 23, 28]], 'rowsOf: the four bars, engine days');
  const pushed = pushBar(project, jkt, 5).project;
  const rip = rippleOf(E, project, cpm, pushed, meta);
  eq([rip.count, rip.moved.map(m => [m.label, m.from, m.start, m.delta]), rip.vessels], [3, [['PFAA JKT', 0, 5, 5], ['PFAA TS', 12, 17, 5], ['PFAA Hook Up', 18, 23, 5]], [{ vessel: 'HLV', moved: 3, finish: 27, was: 22, delta: 5 }]],
    'ripple of +5 before Push: the three HLV bars +5, HLV finish 22 -> 27, the CSV paint stays');
  const cpm5 = E.solveCPM(pushed), paint = project.activities.find(a => a.name === 'Touch Up Paint PFAA').id, hkp = project.activities.find(a => a.name === 'PFAA Hook Up').id;
  const res = rippleOf(E, pushed, cpm5, linkAfter(pushed, hkp, paint).project, meta);
  eq([res.moved.map(m => [m.label, m.from, m.start]), res.vessels], [[['Touch Up Paint PFAA', 23, 27]], [{ vessel: 'CSV', moved: 1, finish: 32, was: 28, delta: 4 }]], 'resolve preview, link after: paint 23 -> 27, CSV finish +4');

  const w = writeBook({ project: pushed, res: cpm5, meta, raw: book, base: 'synthetic' });
  eq([w.name, w.report.names.moved, w.report.names.kept, w.report.ntp[0].changed.length], ['synthetic-solvarium.xlsm', 2, 2, 5], 'writeBook: the F114 save (2 names moved, 5 NTP cells changed)');
  const d = writebackOf(book, w.bytes);
  eq(d.rows.map(x => [x.kind, x.sheet, x.cell, x.before, x.after, x.why]), [
    ['merge', 'REV', 'R9', 'C9:L9', 'H9:Q9', 'PFAA JKT'], ['merge', 'REV', 'R9', 'O9:T9', 'T9:Y9', 'PFAA TS'], ['merge', 'REV', 'R9', 'U9:X9', 'Z9:AC9', 'PFAA Hook Up'],
    ['name', 'Names', 'JKT_PFAA', "'REV'!$C$9", "'REV'!$H$9", 'PFAA JKT'], ['name', 'Names', 'HKP_PFAA', "'REV'!$U$9", "'REV'!$Z$9", 'PFAA Hook Up'],
    ['ntp', 'NTP', 'B2', 46396, 46401, 'JKT_PFAA, sheet_name'], ['ntp', 'NTP', 'C2', 46417, 46422, 'HKP_PFAA, sheet_name'], ['ntp', 'NTP', 'E2', 2, -3, ''], ['ntp', 'NTP', 'B3', 46426, 46431, ''], ['ntp', 'NTP', 'C3', 46447, 46452, ''],
  ], 'write-back diff: three HLV merges 5 columns right, two names follow, five NTP cells (+5, +5, float 2 -> -3, the +30 row)');
  eq([d.counts, d.names.map(n => [n.name, n.status])], [{ all: 10, merges: 3, names: 2, orphans: 0, ntp: 5, kept: 1, outside: 1 }, [['JKT_PFAA', 'follows'], ['HKP_PFAA', 'follows'], ['PAINT_PFAA', 'kept'], ['sheet_name', 'outside']]], 'name map: 2 follow, the paint name kept, sheet_name outside the Gantt');

  const f = bookFacts(w.bytes), input = f.inputs[0];
  eq([f.sheet, f.bodyStart, f.inputs.map(i => i.sheet), f.ntp.length], ['REV', 7, ['NTP'], 6], 'bookFacts: Gantt sheet REV, body from row 7, one milestone sheet with 6 formulas');
  eq([readersOf(f.ntp, 'jkt_pfaa').map(c => c.ref), readersOf(f.ntp, 'sheet_name').map(c => c.ref), readersOf([{ ref: 'X1', f: '"JKT_PFAA"&1' }], 'JKT_PFAA')], [['B2'], ['B2', 'C2', 'D2'], []],
    'readersOf: JKT_PFAA is read by B2 (any case), sheet_name by the three merge formulas, a name inside a string is not read');
  const tr = traceNtp({ ...input, ref: 'B2' });
  eq([tr.value, tr.how, tr.steps.map(s => [s.k, s.ref, s.f, s.value])], [46401, 'computed', [['name', "'REV'!$H$9", 'JKT_PFAA', null], ['merge', 'H9', 'H9:Q9', 8], ['name', "'REV'!$A$6", 'sheet_name', null], ['gantt', 'A6', null, 'REV'], ['indirect', "'REV'!$H$2", null, null], ['gantt', 'H2', null, 46401]]],
    'trace B2: name JKT_PFAA -> merge H9:Q9 first column 8 (H) -> sheet_name A6 -> address REV!$H$2 -> date serial 46401 (column C = 46396, +5)');
  const e2 = traceNtp({ ...input, ref: 'E2' });
  eq([e2.value, e2.steps.filter(s => s.k === 'cell').map(s => [s.ref, s.depth, s.value])], [-3, [['D2', 0, 46419], ['C2', 0, 46422]]], 'trace E2 = D2 - C2: reads D2 then C2 (their own steps one level deeper), -3');
  eq([traceNtp({ ...input, ref: 'Z99' }).how, traceNtp({ ...input, ref: 'B2' }).steps.every(s => s.depth === 1) === false], ['blank', true], 'a blank ref: how blank; the B2 steps sit at depth 0');
  eq(ntpDependents({ ...input, ref: 'C2' }).dependents.map(x => [x.ref, x.how, x.through, x.value]), [['E2', 'direct', null, -3], ['C3', 'direct', null, 46452]], 'dependents of C2: E2 (float) and C3 (+30) directly');
  const bar = ntpDependents({ ...input, bar: { r1: 9, c1: 8, r2: 9, c2: 17 } });
  eq([bar.names, bar.dependents.map(x => [x.ref, x.how, x.through])], [['JKT_PFAA'], [['B2', 'direct', 'JKT_PFAA'], ['B3', 'via', 'B2']]], 'dependents of the JKT bar H9:Q9: name JKT_PFAA -> B2 -> B3');
  eq(evalNtp(input).cells.map(c => c.how), ['computed', 'computed', 'computed', 'computed', 'computed', 'computed'], 'evalNtp unchanged by the step log');

  const a = bookFacts(book), cmp = revisionCompare({ base: { bars: a.bars, ntp: a.ntp.map(c => ({ sheet: c.sheet, ref: c.ref, label: c.label, value: c.v })) }, compare: { bars: f.bars, ntp: f.ntp.map(c => ({ sheet: c.sheet, ref: c.ref, label: c.label, value: c.v })) } });
  eq([cmp.moved.map(m => [m.label, m.delta]), cmp.counts, cmp.ntp.map(n => [n.ref, n.delta])], [[['PFAA JKT', 5], ['PFAA TS', 5], ['PFAA Hook Up', 5]], { moved: 3, duration: 0, added: 0, removed: 0, ntp: 5, changes: 3 }, [['B2', 5], ['C2', 5], ['E2', -5], ['B3', 5], ['C3', 5]]],
    'revision compare linked vs written: three HLV bars +5, NTP +5 (float -5)');

  const det = detectBook(book);
  eq([det.sheets, det.sheet, det.dateRow, det.startDate, det.dayCol, det.bodyStart, det.lastRow, det.bars, det.vessels, det.names, det.barNames, det.unnamed, det.ntp, det.vba, det.coords],
    [['REV', 'NTP'], 'REV', 2, '2027-01-09', 'C', 7, 12, 4, 2, 4, 3, [{ label: 'PFAA TS', row: 9 }], [{ sheet: 'NTP', formulas: 6, merge: 3 }], false, 0],
    'detectBook: REV, date row 2 from 2027-01-09 in C, body 7-12, 4 bars on 2 vessels, 4 names (3 on bars), PFAA TS has no name, NTP 6 formulas (3 GetFirst/Last), no VBA, no coordinates');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
