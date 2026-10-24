// XLG-233 Sync and Workbook pane cores, hand-computed: ripple preview (F114), write-back diff and name map (F146 / F148), formula trace and
// dependents (F150), revision compare (F151) and its report sections, the F147 layout detection, the bar-only push, cross-vessel link edits
// (F145), Add to report (F116 added sections), cell number formats, and the shared save on the synthetic vessel book (xlg-synth.mjs:
// HLV row PFAA JKT C9:L9, TS O9:T9, Hook Up U9:X9; CSV row paint Z12:AD12; date row 2 from 2027-01-09 = serial 46396 in column C).
// Synthetic only. Usage: node scripts/test-xlg-book.mjs
import * as E from '../src/engine/engine.js';
import { ripplePreview, writebackDiff, revisionCompare } from '../src/analysis/xlg/xlgBook.js';
import { traceNtp, ntpDependents, evalNtp } from '../src/io/xlsxNtp.js';
import { writeBook, bookFacts, writebackOf, rowsOf, rippleOf, detectBook, readersOf, numberKinds, shownValue, stepKind, compareSections } from '../src/workspace/logic/xlgBook.js';
import { pushBar, linkAfter, setLink, setCrossRule, crossPairs } from '../src/workspace/logic/xlgSync.js';
import { addSections, withAdded } from '../src/workspace/logic/xlgReport.js';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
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


console.log('— round 3: bar only on working calendars —');
{
  // START -> A (3 d) -> B (2 d), FS 0; A pushed bar only. Day 0 = Monday unless named.
  const H = 60, w5 = E.makeCalendar('w5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, H), all7 = E.makeCalendar('all7', '7d', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const sat = E.makeCalendar('sat', '5d from a Saturday', [1, 1, 1, 1, 1, 0, 0], 5, H);
  const net = (def, bar) => ({ key: 'r3', horizon: H, defaultCal: def, calendars: { w5, all7, sat }, resources: [], activities: [
    { id: 'START', name: 'S', dur: 0, preds: [], req: {}, cal: def }, { id: 'A', name: 'A', dur: 3, preds: [{ id: 'START', type: 'FS', lag: 0 }], req: {}, cal: bar },
    { id: 'B', name: 'B', dur: 2, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {}, cal: bar }] });
  const run = (def, bar, d) => { const p = net(def, bar), q = pushBar(p, 'A', d, true).project, c = E.solveCPM(q); return [c.ES.A, c.EF.A, c.ES.B, q.activities[2].preds[0].lag]; };
  eq(run('w5', 'all7', 6), [8, 11, 3, -8], 'START on Mon-Fri, bars on 7 days: +6 working days puts A at day 8 (over the weekend), A finish moves 3 -> 11 = 8 days of its own calendar, B lag -8 keeps B at 3');
  eq(run('all7', 'w5', 6), [6, 10, 3, -5], 'START on 7 days, bars on Mon-Fri: A starts Sunday 6 and finishes 10, its finish moves over 5 working days (3, 4, 7, 8, 9), B lag -5 keeps B at 3');
  eq(run('sat', 'sat', 2), [4, 7, 5, -2], 'Mon-Fri from a Saturday (weekend first): A 0-5 -> 4-7, finish moves over days 5, 6, B lag -2 keeps B at 5');
  const loop = net('w5', 'w5'); loop.activities[1].preds.push({ id: 'B', type: 'FS', lag: 0 });
  eq([pushBar(loop, 'A', 2, true).error, !!pushBar(loop, 'A', 2).project], ['unsolved', true], 'bar only on a schedule that does not solve (a loop A -> B -> A) is refused as unsolved; the row push still hands the edit to CPM');
}

console.log('— round 3: cross-vessel rules (F145 board 3) —');
{
  // HLV jackets 0-5, 5-10; PLB pipelay 0-3, 3-6; DSV tie-ins 0-2, 2-4 (each row chained FS 0, 7-day calendar, platforms PFAA and PFBB)
  const H = 60, all7 = E.makeCalendar('all7', '7d', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const row = (v, a, b, dur) => [{ id: v + '1', name: a, dur, preds: [{ id: 'START', type: 'FS', lag: 0 }], req: { [v]: 1 } }, { id: v + '2', name: b, dur, preds: [{ id: v + '1', type: 'FS', lag: 0 }], req: { [v]: 1 } }];
  const project = { key: 'r3x', horizon: H, defaultCal: 'all7', calendars: { all7 }, resources: ['HLV', 'PLB', 'DSV'].map(id => ({ id, name: id, cap: 1 })),
    activities: [{ id: 'START', name: 'Start', dur: 0, preds: [], req: {} }, ...row('HLV', 'PFAA JKT', 'PFBB JKT', 5), ...row('PLB', 'Pipelay PFAA', 'Pipelay PFBB', 3), ...row('DSV', 'Tie-in PFAA', 'Tie-in PFBB', 2)] };
  const meta = { platforms: [{ code: 'PFAA', donor: null }, { code: 'PFBB', donor: null }] };
  const r1 = { id: 'x1', before: { vessel: 'PLB', step: 'PIPELAY' }, after: { vessel: 'DSV', step: 'TIEIN' }, type: 'FS', lag: 0, applies: 'all' };
  const step = (p, rule, id) => { const r = setCrossRule(p, E.solveCPM(p), meta, rule, id); return r.error ? r : { ...r, cpm: E.solveCPM(r.project) }; };
  eq(crossPairs(project, E.solveCPM(project), meta, r1), [{ platform: 'PFAA', before: 'PLB1', after: 'DSV1' }, { platform: 'PFBB', before: 'PLB2', after: 'DSV2' }], 'a rule covers one bar pair per platform: pipelay -> tie-in on PFAA and on PFBB');
  const a = step(project, r1);
  eq([a.pairs.length, a.cpm.ES.DSV1, a.cpm.ES.DSV2, a.project.ext.F145.cross], [2, 3, 6, [r1]], 'add the rule: 2 links, tie-in PFAA 3 (pipelay ends 3), tie-in PFBB max(5, 6) = 6, the rule kept in ext F145.cross');
  const r2 = { id: 'x2', before: { vessel: 'HLV', step: 'JKT' }, after: { vessel: 'DSV', step: 'TIEIN' }, type: 'FS', lag: 1, applies: ['PFBB'] };
  const b = step(a.project, r2);
  eq([b.pairs, b.cpm.ES.DSV2], [[{ platform: 'PFBB', before: 'HLV2', after: 'DSV2' }], 11], 'a rule applied to PFBB only: jacket PFBB ends 10, FS 1 -> tie-in PFBB 11');
  const c = step(b.project, { ...r1, lag: 2, applies: ['PFAA'] });
  eq([c.cpm.ES.DSV1, c.cpm.ES.DSV2, c.project.activities.find(x => x.id === 'DSV2').preds.map(p => p.id), c.project.ext.F145.cross.map(r => r.applies)],
    [5, 11, ['DSV1', 'HLV2'], [['PFAA'], ['PFBB']]], 'edit the rule to PFAA, lag 2: tie-in PFAA 3 + 2 = 5, the PFBB pipelay link goes, tie-in PFBB stays at 11 (the jacket rule)');
  const d = step(c.project, null, 'x2');
  eq([d.cpm.ES.DSV2, d.project.ext.F145.cross.map(r => r.id)], [7, ['x1']], 'remove the jacket rule: its link goes, tie-in PFBB follows tie-in PFAA (5 + 2 = 7)');
  const any = crossPairs(project, E.solveCPM(project), meta, { ...r2, before: { vessel: 'HLV', step: '*' } });
  eq(any, [{ platform: 'PFBB', before: 'HLV2', after: 'DSV2' }], "step '*' takes every bar of the vessel on the platform");
  eq([step(project, { ...r1, after: { vessel: 'PLB', step: 'PIPELAY' } }).error, step(project, { ...r1, before: { vessel: 'PLB', step: 'HKP' } }).error, step(project, { ...r1, lag: 1.5 }).error,
    step(project, { ...r1, type: 'XX' }).error, step(project, null, 'x9').error], ['same', 'none', 'lag', 'type', 'missing'], 'refusals: one vessel, no bar pair, a lag that is not whole, an unknown type, no rule to remove');
}

console.log('— round 2: bar-only push, cross-vessel link edits, Add to report, number formats —');
{
  const { book } = synthBook();
  const { project, meta } = ganttToProject(readGanttWorkbook(book));
  const cpm = E.solveCPM(project), id = (n) => project.activities.find(a => a.name === n).id;
  const jkt = id('PFAA JKT'), ts = id('PFAA TS'), hkp = id('PFAA Hook Up'), paint = id('Touch Up Paint PFAA');
  const alone = pushBar(project, jkt, 5, true).project;
  eq([alone.activities.find(a => a.id === ts).preds.map(p => [p.id === jkt, p.lag]), pushBar(project, jkt, 5).project.activities.find(a => a.id === ts).preds.map(p => p.lag)], [[[true, -3]], [2]],
    'pushBar alone: the successor link of JKT takes the push back (TS lag 2 -> -3); the row push leaves it at 2');
  const rip = rippleOf(E, project, cpm, alone, meta);
  eq([rip.count, rip.moved.map(m => [m.label, m.from, m.start, m.delta]), rip.vessels], [1, [['PFAA JKT', 0, 5, 5]], [{ vessel: 'HLV', moved: 1, finish: 22, was: 22, delta: 0 }]],
    'JKT +5 bar only: JKT 0 -> 5, TS stays at 12, Hook Up stays at 18, HLV finish 22 unchanged');
  const pull = rippleOf(E, project, cpm, pushBar(project, ts, -2, true).project, meta);
  eq([pull.moved.map(m => [m.label, m.from, m.start]), pull.vessels.map(v => v.finish)], [[['PFAA TS', 12, 10]], [22]], 'TS -2 bar only: TS 12 -> 10, Hook Up stays at 18 (its lag 0 -> 2)');
  eq([pushBar(project, ts, -3, true).error, pushBar(project, jkt, 0, true).error], ['pull', 'days'], 'bar only keeps the refusals: a pull below lag 0, a 0-day push');

  const ss = linkAfter(project, hkp, paint, 6, 'SS').project;
  eq([ss.activities.find(a => a.id === paint).preds.filter(p => p.id === hkp), E.solveCPM(ss).ES[paint]], [[{ id: hkp, type: 'SS', lag: 6 }], 24], 'linkAfter with a type: Hook Up SS 6 -> paint, paint starts 18 + 6 = 24');
  const fs2 = setLink(ss, hkp, paint, { type: 'FS', lag: 2 }).project;
  eq([fs2.activities.find(a => a.id === paint).preds.filter(p => p.id === hkp), E.solveCPM(fs2).ES[paint]], [[{ id: hkp, type: 'FS', lag: 2 }], 24], 'setLink: SS 6 -> FS 2, paint starts at Hook Up finish 22 + 2 = 24');
  const lag9 = setLink(fs2, hkp, paint, { lag: 9 }).project;
  eq([lag9.activities.find(a => a.id === paint).preds.filter(p => p.id === hkp).map(p => [p.type, p.lag]), E.solveCPM(lag9).ES[paint]], [[['FS', 9]], 31], 'setLink: only the lag, the type stays FS; paint 22 + 9 = 31');
  const gone = setLink(fs2, hkp, paint, null).project;
  eq([gone.activities.find(a => a.id === paint).preds.some(p => p.id === hkp), E.solveCPM(gone).ES[paint]], [false, 23], 'setLink null removes the link; paint back to 23');
  eq([setLink(project, hkp, paint, { lag: 1 }).error, setLink(ss, hkp, paint, { lag: 1.5 }).error, setLink(ss, hkp, paint, { type: 'XX' }).error, setLink(ss, 'nope', paint, null).error], ['missing', 'lag', 'type', 'missing'],
    'setLink refuses: no such link, a fractional lag, an unknown type, an unknown bar');

  const s1 = { heading: 'A', rows: [[1]] }, s2 = { heading: 'B', rows: [[2]] };
  const e1 = addSections(undefined, 'F151', [s1]), e2 = addSections({ ...e1, other: 1 }, 'F151', [s2]), e3 = addSections(e2, 'F151', []);
  eq([e1, e2, e3], [{ added: [{ key: 'F151', section: s1 }] }, { added: [{ key: 'F151', section: s2 }], other: 1 }, { added: [], other: 1 }], 'addSections: adds, replaces the earlier F151 entries, an empty list removes them, other keys stay');
  const m = { title: 'T', sections: [{ heading: 'X' }] };
  eq([withAdded(m, { ext: { F116: e2 } }).sections.map(s => s.heading), withAdded(m, { ext: {} }) === m, withAdded(null, { ext: { F116: e2 } })], [['X', 'B'], true, null], 'withAdded: the added sections after the model, none added = the same model');

  const pushed = pushBar(project, jkt, 5).project, f0 = bookFacts(book), f1 = bookFacts(writeBook({ project: pushed, res: E.solveCPM(pushed), meta, raw: book, base: 'synthetic' }).bytes);
  const side = (f) => ({ bars: f.bars, ntp: f.ntp.map(c => ({ sheet: c.sheet, ref: c.ref, label: c.label, value: c.v })) });
  const secs = compareSections(revisionCompare({ base: side(f0), compare: side(f1) }), f1.fmt);
  eq(secs.map(s => [s.heading, (s.kpis || []).map(k => k.value), s.cols, s.rows.slice(0, 2)]), [
    ['Revision compare', [3, 0, 0, 0, 5], ['Change', 'Bar', 'Vessel', 'Dates', 'Delta (d)'], [['Moved', 'PFAA JKT', 'HLV', '2027-01-14 - 2027-01-23', '+5'], ['Moved', 'PFAA TS', 'HLV', '2027-01-26 - 2027-01-31', '+5']]],
    ['Milestone deltas', [], ['Cell', 'Label', 'Before', 'Now', 'Delta (d)'], [['NTP!B2', '', '2027-01-09', '2027-01-14', '+5'], ['NTP!C2', '', '2027-01-30', '2027-02-04', '+5']]],
  ], 'compareSections: counts, the moved bars with dates and delta, the NTP deltas as dates');

  eq([...numberKinds('<cellXfs count="4"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="2"/><xf numFmtId="49"/></cellXfs>')], [[1, 'date'], [2, 'number']], 'numberKinds: General and Text left out, 14 a date, 2 a number');
  eq([shownValue(46396, 'date'), shownValue(46396, 'number'), shownValue(46396), shownValue(46396.5), shownValue(-3, 'number'), shownValue({ err: '#REF!' }), shownValue(null, 'date')],
    ['2027-01-09', '46396', '2027-01-09', '46396.5', '-3', '#REF!', ''], 'shownValue: the format wins; General keeps the serial guess');
  // the synthetic book with B2 styled as a date (the export's own last xf, numFmtId 15) and E2 as number format 1 (a new xf)
  const p = unzipSync(new Uint8Array(book)), st = strFromU8(p['xl/styles.xml']), nX = +st.match(/<cellXfs count="(\d+)"/)[1];
  p['xl/styles.xml'] = strToU8(st.replace(/<cellXfs count="\d+">/, `<cellXfs count="${nX + 1}">`).replace('</cellXfs>', '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'));
  p['xl/worksheets/sheet2.xml'] = strToU8(strFromU8(p['xl/worksheets/sheet2.xml']).replace('<c r="B2">', `<c r="B2" s="${nX - 1}">`).replace('<c r="E2">', `<c r="E2" s="${nX}">`));
  const styled = bookFacts(zipSync(p));
  eq([styled.fmt.get('NTP!B2'), styled.fmt.get('NTP!E2'), styled.fmt.get('NTP!C2'), shownValue(46396, styled.fmt.get('NTP!E2'))], ['date', 'number', undefined, '46396'], 'bookFacts fmt: B2 a date, E2 a number, C2 General');
  eq([stepKind(styled, 'NTP', { k: 'cell', ref: 'E2' }), stepKind(styled, 'NTP', { k: 'merge', ref: 'H9' }), stepKind(styled, 'NTP', { k: 'name', ref: "'REV'!$H$9" })], ['number', 'number', undefined],
    'stepKind: a cell step reads the input sheet format, a merge step is a column number, a name step has none');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
