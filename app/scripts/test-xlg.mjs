// Excel Gantt Studio cores (docs/plans/excel-gantt-studio.prd.md): XLG-2 sequence check (analysis/xlg/sequence.js), XLG-3 names follow
// bars (io/xlsxNames.js), XLG-4 the milestone sheet worked out by Solvarium (io/xlsxNtp.js), and the three together on a synthetic
// vessel workbook with a Name Manager and an NTP sheet: push the first bar 5 days, write back, read the names and the NTP values.
// Hand-computed values, synthetic only. Usage: node scripts/test-xlg.mjs
import { unzipSync, strFromU8 } from 'fflate';
import * as E from '../src/engine/engine.js';
import { phaseOf, platformOf, sequenceCheck } from '../src/analysis/xlg/sequence.js';
import { remapNames, parseDefinedNames, patchWorkbookXml } from '../src/io/xlsxNames.js';
import { evalNtp, ntpSheetCells, writeCachedValues } from '../src/io/xlsxNtp.js';
import { vesselRows, pushBar, sequenceOf, linkAfter } from '../src/workspace/logic/xlgSync.js';
import { readBook, changedCells, dateStyles, cellText } from '../src/workspace/logic/xlgView.js';
import { synthBook, colIdx, colName, mergesOf } from './xlg-synth.mjs';
import { readGanttWorkbook, ganttToProject, projectToGanttWorkbook, scenariosToGanttWorkbook, isoToSerial } from '../src/io/xlsxGantt.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `\n      got ${JSON.stringify(a)}\n      want ${JSON.stringify(b)}`));
const throws = (f, re, m) => { try { f(); ok(false, m + ' (no throw)'); } catch (e) { ok(re.test(e.message), m); } };

console.log('— XLG-2 phase and platform from a label —');
{
  const cases = [['Remove TS & JKT (DNAA)', 'REMOVE'], ['PFAAJKT', 'JKT'], ['PFAA TS', 'TS'], ['TSR Prep Work for PFAA campaign', null], ['PFAA Hook Up', 'HKP'],
    ['PFAA HKP', 'HKP'], ['Touch Up Paint PFAA', 'PAINT'], ['Tie-in @ PFAA', 'TIEIN'], ['PFAA Hydrotest', 'HYDRO'], ['Pipelay PFAA', 'PIPELAY'], ['Transit', null], ['PFAA topside lift', 'TS']];
  eq(cases.map(([l]) => phaseOf(l)), cases.map(([, p]) => p), 'phaseOf: removal first, glued JKT, TS only as a word, hook up / paint / tie-in / hydrotest / pipelay');
  const pfs = [{ code: 'PFA', donor: null }, { code: 'PFAA', donor: 'DNAA' }, { code: 'PFAB', donor: null }];
  const labels = ['Remove TS (DNAA)', 'PFAB TS', 'PFAAx JKT', 'XPFAA JKT', 'PFAA JKT', 'PFAAJKT', 'PFA TS', 'none here'];
  eq(labels.map(l => platformOf(l, pfs)), ['PFAA', 'PFAB', 'PFA', null, 'PFAA', 'PFAA', 'PFA', null], 'platformOf: donor maps to its platform, token bounds (PFAAx: PFAA has a lowercase after it, PFA an uppercase), longest code first');
}

console.log('— XLG-2 sequence check —');
{
  const platforms = [{ code: 'PFAA', donor: 'DNAA' }, { code: 'PFAB', donor: null }];
  const acts = [
    { id: 'r1', label: 'Remove TS & JKT (DNAA)', start: 0, end: 5 }, { id: 'j1', label: 'PFAA JKT', start: 4, end: 10 },
    { id: 't1', label: 'PFAA TS', start: 10, end: 13 }, { id: 'h1', label: 'PFAA Hook Up', start: 12, end: 15 },
    { id: 'p1', label: 'Touch Up Paint PFAA', start: 15, end: 17 }, { id: 'j2', label: 'PFAB JKT', start: 20, end: 25 },
    { id: 't2', label: 'PFAB TS', start: 25, end: 28 }, { id: 'x1', label: 'Transit', start: 28, end: 30 }, { id: 'x2', label: 'PFAB Prep', start: 0, end: 2 },
  ];
  eq(sequenceCheck({ acts, platforms }), {
    violations: [
      { platform: 'PFAA', before: { id: 'r1', phase: 'REMOVE', end: 5 }, after: { id: 'j1', phase: 'JKT', start: 4 }, overlap: 1, gap: 0 },
      { platform: 'PFAA', before: { id: 't1', phase: 'TS', end: 13 }, after: { id: 'h1', phase: 'HKP', start: 12 }, overlap: 1, gap: 0 },
    ], checked: { acts: 7, skipped: 2 },
  }, 'two violations on PFAA (removal 1 d into the jacket, hookup 1 d before the topside ends), PFAB in order, 2 skipped');
  const two = [{ id: 'a', label: 'PFAB TS', start: 0, end: 4 }, { id: 'b', label: 'PFAB TS', start: 6, end: 9 }, { id: 'c', label: 'PFAB Hook Up', start: 7, end: 8 }, { id: 'd', label: 'PFAB Hook Up', start: 2, end: 3 }];
  eq(sequenceCheck({ acts: two, platforms }).violations, [{ platform: 'PFAB', before: { id: 'b', phase: 'TS', end: 9 }, after: { id: 'd', phase: 'HKP', start: 2 }, overlap: 7, gap: 0 }], 'two of a phase: the last-ending before against the first-starting after');
  // F145 gaps and exceptions: hookup ends 15, paint starts 15 (in order at gap 0); gap 2 -> overlap 0 + 2 = 2; PFAB jacket ends 25, topside starts 25
  const gapRules = [{ before: 'HKP', after: 'PAINT', gap: 2 }, { before: 'JKT', after: 'TS', gap: 1 }];
  eq(sequenceCheck({ acts, platforms, rules: gapRules }).violations.map(v => [v.platform, v.before.phase, v.overlap, v.gap]), [['PFAA', 'HKP', 2, 2], ['PFAA', 'JKT', 1, 1], ['PFAB', 'JKT', 1, 1]],
    'gap 2 after hook-up: paint at 15 is 2 d early; gap 1 jacket -> topside: 1 d early on PFAA (10 vs 10) and PFAB (25 vs 25)');
  eq(sequenceCheck({ acts, platforms, rules: gapRules, exceptions: [{ platform: 'PFAA', before: 'HKP', after: 'PAINT', skip: true }, { platform: 'PFAB', before: 'JKT', after: 'TS', gap: 0, reason: 'x' }] }).violations.map(v => [v.platform, v.before.phase, v.overlap]),
    [['PFAA', 'JKT', 1]], 'exceptions: PFAA paint step skipped, PFAB jacket -> topside back to gap 0');
  throws(() => sequenceCheck({ acts, platforms, rules: [{ before: 'JKT', after: 'TS', gap: -1 }] }), /bad gap/, 'a negative gap is refused');
  eq(sequenceCheck({ acts: [{ id: 'a', label: 'PFAA Hook Up', start: 0, end: 2 }], platforms }).violations, [], 'a platform with no topside yet is not judged');
  throws(() => sequenceCheck({ acts, platforms, rules: [{ before: 'JKT', after: 'NOPE' }] }), /unknown phase/, 'a rule with an unknown phase is refused');
  throws(() => sequenceCheck({ acts: [{ id: 'a', label: 'x', start: 0.5, end: 2 }], platforms }), /bad act/, 'a fractional day is refused');
}

console.log('— XLG-3 names follow bars —');
{
  const names = [{ name: 'A', ref: "'REV 1'!$D$8" }, { name: 'B', ref: "'rev 1'!E8" }, { name: 'C', ref: 'Other!$D$8' }, { name: 'D', ref: "'REV 1'!$A$6" }, { name: 'E', ref: "'REV 1'!$J$9" }, { name: 'F', ref: "'REV 1'!$D$8:$E$8" }];
  const r = remapNames({ names, sheet: 'REV 1', oldSpans: [{ key: 'x', row: 8, col: 4, colEnd: 6 }, { key: 'y', row: 9, col: 10, colEnd: 12 }], newSpans: [{ key: 'x', row: 8, col: 9, colEnd: 11 }] });
  eq(r, { names: [{ name: 'A', ref: "'REV 1'!$I$8" }, { name: 'B', ref: "'rev 1'!I8" }, { name: 'C', ref: 'Other!$D$8' }, { name: 'D', ref: "'REV 1'!$A$6" }, { name: 'E', ref: "'REV 1'!$J$9" }, { name: 'F', ref: "'REV 1'!$D$8:$E$8" }],
    moved: 2, kept: 3, orphans: [{ name: 'E', ref: "'REV 1'!$J$9", reason: 'bar not written' }] }, 'cells inside a moved merge go to its new top-left ($ kept as written), other sheets / ranges / non-bar cells stay, a bar not written is an orphan');
  const wb = `<workbook><sheets><sheet name="REV 1" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="A">'REV 1'!$D$8</definedName><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'REV 1'!$B$3:$C$9</definedName><definedName name="Q">"a&amp;b"</definedName></definedNames><calcPr calcId="191028"/></workbook>`;
  eq(parseDefinedNames(wb), [{ name: 'A', ref: "'REV 1'!$D$8", localSheetId: null }, { name: '_xlnm._FilterDatabase', ref: "'REV 1'!$B$3:$C$9", localSheetId: 0 }, { name: 'Q', ref: '"a&b"', localSheetId: null }], 'parseDefinedNames: order, scope, entities');
  eq(patchWorkbookXml(wb, ["'REV 1'!$I$8", null, '"a&b"']), `<workbook><sheets><sheet name="REV 1" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="A">'REV 1'!$I$8</definedName><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'REV 1'!$B$3:$C$9</definedName><definedName name="Q">"a&amp;b"</definedName></definedNames><calcPr calcId="191028" fullCalcOnLoad="1"/></workbook>`, 'patchWorkbookXml: new refs, escaped, fullCalcOnLoad on calcPr');
  eq(patchWorkbookXml('<workbook><sheets/></workbook>'.replace('<sheets/>', '<sheets></sheets>'), []), '<workbook><sheets></sheets><calcPr fullCalcOnLoad="1"/></workbook>', 'no calcPr: one is added after the sheets');
}

console.log('— XLG-4 NTP evaluator —');
{
  const gantt = { sheet: 'REV 1', cells: [{ ref: 'A6', v: 'REV 1' }, { ref: 'D2', v: 46000 }, { ref: 'E2', v: 46001 }, { ref: 'F2', v: 46002 }, { ref: 'H2', v: 46004 }], merges: [{ r1: 8, c1: 4, r2: 8, c2: 6 }] };
  const names = [{ name: 'BAR', ref: "'REV 1'!$D$8" }, { name: 'BAR_B', ref: "'REV 1'!$H$8" }, { name: 'sheet_name', ref: "'REV 1'!$A$6" }];
  const F = (ref, f, v = null) => ({ ref, f, v });
  const cells = [
    F('A1', 'INDIRECT(ADDRESS(2,GetFirstColumnOfMerge(BAR),,,sheet_name))', 1), F('A2', 'INDIRECT(ADDRESS(2,GetLastColumnOfMerge(BAR),,,sheet_name))', 46002),
    F('A3', 'MAX(A1:A2)+2'), F('A4', 'A3-A1'), F('A5', 'IF(A4>3,"late","ok")'), F('A6', 'IFERROR(1/0,-1)'), F('A7', '"x"&A4'), F('A8', 'FOO(1)', 7),
    F('A9', 'INDIRECT("Other!A1")', 'kept'), F('A10', 'A10+1', 5), F('A12', 'SUM(A1,2,"3")'), F('A13', 'MIN(B1:B3)'), F('A14', '-A4*2/4'), F('A15', '1/0'),
    F('A16', 'GetFirstColumnOfMerge(NOPE)'), F('A17', 'A1=46000'), F('A18', '"abc"<"ABD"'), F('A19', "GetFirstColumnOfMerge('REV 1'!E8)"), F('A20', 'GetLastColumnOfMerge(BAR_B)'),
    F('A21', 'IFNA(B9,0)'), F('A22', 'B3'), F('B1', null, 5), F('B2', null, 't'), F('B9', null, { err: '#N/A' }),
  ];
  const r = evalNtp({ sheet: 'NTP', cells, names, gantt });
  const got = Object.fromEntries(r.cells.map(c => [c.ref, c.how === 'kept' ? ['kept', c.value] : c.value]));
  eq(got, { A1: 46000, A2: 46002, A3: 46004, A4: 4, A5: 'late', A6: -1, A7: 'x4', A8: ['kept', 7], A9: ['kept', 'kept'], A10: ['kept', 5], A12: 46005, A13: 5, A14: -2,
    A15: { err: '#DIV/0!' }, A16: { err: '#NAME?' }, A17: true, A18: true, A19: 4, A20: 8, A21: 0, A22: 0 }, 'every covered form, unknown function / other sheet / cycle keep the cached value, blank result = 0');
  eq([r.recomputed, r.kept, r.cells.filter(c => c.changed).map(c => c.ref)], [18, 3, ['A1', 'A3', 'A4', 'A5', 'A6', 'A7', 'A12', 'A13', 'A14', 'A15', 'A16', 'A17', 'A18', 'A19', 'A20', 'A21', 'A22']], 'counts and changed cells (A2 equals its cached value)');

  const sx = '<sheetData><row r="5"><c r="C5" s="1"><f t="shared" ref="C5:C7" si="0">D5+$D$5+Other!E5&amp;"A1"&amp;\'X A1\'!B5</f><v>1</v></c></row><row r="6"><c r="C6" s="1"><f t="shared" si="0"/><v>2</v></c></row>'
    + '<row r="7"><c r="C7" t="str"><f t="shared" si="0"/><v>old</v></c><c r="D7" t="inlineStr"><is><t>hi</t></is></c><c r="E7" t="e"><v>#N/A</v></c></row></sheetData>';
  const cs = ntpSheetCells(sx, []);
  eq(cs.map(c => [c.ref, c.f, c.v]), [['C5', 'D5+$D$5+Other!E5&"A1"&\'X A1\'!B5', 1], ['C6', 'D6+$D$5+Other!E6&"A1"&\'X A1\'!B6', 2], ['C7', 'D7+$D$5+Other!E7&"A1"&\'X A1\'!B7', 'old'], ['D7', null, 'hi'], ['E7', null, { err: '#N/A' }]],
    'shared formulas expanded (relative parts shift, $ and string literals stay), typed values');
  const out = writeCachedValues(sx, [{ ref: 'C5', value: 9, how: 'computed' }, { ref: 'C6', value: 'a<b', how: 'computed' }, { ref: 'C7', value: { err: '#REF!' }, how: 'computed' }, { ref: 'D7', value: 3, how: 'kept' }]);
  ok(out.includes('<c r="C5" s="1"><f t="shared" ref="C5:C7" si="0">') && out.includes('</f><v>9</v></c>') && out.includes('<c r="C6" s="1" t="str"><f t="shared" si="0"/><v>a&lt;b</v></c>')
    && out.includes('<c r="C7" t="e"><f t="shared" si="0"/><v>#REF!</v></c>') && out.includes('<c r="D7" t="inlineStr"><is><t>hi</t></is></c>'), 'writeCachedValues: number / text / error typed, formulas kept, kept cells untouched');
}

console.log('— a synthetic vessel workbook: push the first bar 5 days, write back —');
{
  const { DAY0, names, book } = synthBook();
  ok(isoToSerial(DAY0) === 46391, 'serial of day 0 is 46391');
  const { project, meta } = ganttToProject(readGanttWorkbook(book));
  const first = project.activities.find(a => a.name === 'PFAA JKT');
  const sheetOf = (buf, i) => strFromU8(unzipSync(new Uint8Array(buf))[`xl/worksheets/sheet${i}.xml`]);
  const same = evalNtp({ sheet: 'NTP', cells: ntpSheetCells(sheetOf(book, 2), []), names: parseDefinedNames(strFromU8(unzipSync(new Uint8Array(book))['xl/workbook.xml'])),
    gantt: { sheet: 'REV', cells: ntpSheetCells(sheetOf(book, 1), []).filter(c => +c.ref.match(/\d+/)[0] < 8), merges: mergesOf(sheetOf(book, 1)) } });
  eq([same.recomputed, same.kept, same.cells.filter(c => c.changed).length], [6, 0, 0], 'before any change: every NTP formula recomputed and equal to the values written by hand');

  first.preds[0].lag += 5;
  const res = E.solveCPM(project), report = {};
  const out = projectToGanttWorkbook(project, res, { day0: meta.day0, meta, template: book, strictTemplate: true, report });
  const wb = strFromU8(unzipSync(new Uint8Array(out))['xl/workbook.xml']);
  const after = Object.fromEntries(parseDefinedNames(wb).map(n => [n.name, n.ref]));
  const shift = (ref, d) => ref.replace(/\$([A-Z]+)\$/, (_, c) => '$' + colName(colIdx(c) + d) + '$');
  eq([after.JKT_PFAA, after.HKP_PFAA, after.PAINT_PFAA, after.sheet_name], ["'REV'!" + shift(names[0][1], 5), "'REV'!" + shift(names[1][1], 5), "'REV'!" + names[2][1], "'REV'!$A$6"], 'the HLV names moved 5 columns with their bars, the CSV bar and sheet_name stayed');
  eq([report.names.moved, report.names.kept, report.names.orphans.length], [2, 2, 0], 'report: 2 names moved, 2 kept, no orphan');
  ok(/<calcPr calcId="191028" fullCalcOnLoad="1"\/>/.test(wb), 'workbook.xml asks Excel to recalculate on open');
  const ntp = Object.fromEntries(ntpSheetCells(sheetOf(out, 2), []).map(c => [c.ref, c.v]));
  eq([ntp.B2, ntp.C2, ntp.D2, ntp.E2, ntp.B3, ntp.C3], [46401, 46422, 46419, -3, 46431, 46452], 'NTP cached values: jacket +5, hookup +5, paint unchanged, float -3, the shared +30 row follows');
  eq(report.ntp.map(n => [n.sheet, n.recomputed, n.kept, n.changed.length]), [['NTP', 6, 0, 5]], 'report: NTP 6 recomputed, 5 changed');
  eq(report.ntp[0].computed, ['B2', 'C2', 'D2', 'E2', 'B3', 'C3'], 'report: the refs Solvarium computed (the viewer marks them)');
  // XLG-5 viewer logic: the workbook as sheets of typed cells, the cells changed against the original
  const v0 = readBook(book), v1 = readBook(out);
  eq(v0.map(x => [x.name, x.hidden]), [['REV', false], ['NTP', false]], 'readBook: every sheet in tab order');
  eq(v0[1].cells.filter(c => c.ref === 'B2').map(c => [c.f, c.v]), [['INDIRECT(ADDRESS(2,GetFirstColumnOfMerge(JKT_PFAA),,,sheet_name))', 46396]], 'readBook: formula and cached value of a cell');
  eq([...changedCells(v0, v1).get('NTP')], ['B2', 'C2', 'E2', 'B3', 'C3'], 'changedCells: the five NTP cells the push changed (D2, the paint, did not)');
  ok(changedCells(v0, v1).get('REV').size > 0 && !changedCells(v0, v0).get('REV').size, 'changedCells: the Gantt sheet changed; a book against itself has no change');
  ok(/<f t="array" aca="1" ca="1">INDIRECT\(ADDRESS\(2,GetFirstColumnOfMerge\(JKT_PFAA\),,,sheet_name\)\)<\/f><v>46401<\/v>/.test(sheetOf(out, 2)), 'the formulas are written back unchanged, only the cached value moved');
  const back = readGanttWorkbook(out).rows.flatMap(r => r.spans.map(s => s.label + ' ' + s.start)).sort();
  eq(back, ['PFAA Hook Up 2027-02-01', 'PFAA JKT 2027-01-14', 'PFAA TS 2027-01-26', 'Touch Up Paint PFAA 2027-02-01'], 'the Gantt sheet reads back with the HLV row 5 days later');
  const acts = project.activities.filter(a => a.id !== 'START').map(a => ({ id: a.id, label: a.name, start: res.S[a.id], end: res.F[a.id] }));
  const v = sequenceCheck({ acts, platforms: [{ code: 'PFAA', donor: null }] }).violations;
  eq(v.map(x => [x.platform, x.before.phase, x.after.phase, x.overlap]), [['PFAA', 'HKP', 'PAINT', 4]], 'sequence: after the push the paint starts 4 d before the hookup ends (a note, the paint bar did not move)');
  console.log('— XLG-5 viewer cell text and date styles —');
eq([...dateStyles('<numFmts count="2"><numFmt numFmtId="164" formatCode="dd\-mmm\-yy"/><numFmt numFmtId="165" formatCode="[Red]0.0&quot;d&quot;"/></numFmts><cellXfs count="5"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="22"/></cellXfs>')], [1, 2, 4],
  'dateStyles: built-in date ids 14-22 and a custom d/m/y code; colour sections and quoted text do not count');
eq([cellText({ v: 46396, date: true }), cellText({ v: { err: '#REF!' } }), cellText({ v: true }), cellText({ v: 0.1 + 0.2 }), cellText({ v: null }), cellText({ v: 'x' }), cellText({ v: 46396.5, date: true })],
  ['2027-01-09', '#REF!', 'TRUE', '0.3', '', 'x', '2027-01-09'], 'cellText: date serials as dates, errors, booleans, numbers to 12 digits, blanks');

console.log('— XLG-1 Excel sync: rows, push, sequence from the window logic —');
  {
    const { project: p0, meta: m0 } = ganttToProject(readGanttWorkbook(book));
    const c0 = E.solveCPM(p0);
    const rows0 = vesselRows(p0, c0, m0);
    eq(rows0.map(r => [r.name, r.bars.map(b => [b.label, b.start, b.end, b.moved])]), [['HLV', [['PFAA JKT', 0, 10, false], ['PFAA TS', 12, 18, false], ['PFAA Hook Up', 18, 22, false]]], ['CSV', [['Touch Up Paint PFAA', 23, 28, false]]]],
      'vesselRows: one row per vessel, bars in day order with ES / EF (end exclusive), nothing moved after import');
    const jkt = rows0[0].bars[0].id;
    const r5 = pushBar(p0, jkt, 5);
    ok(!r5.error && r5.project !== p0 && p0.activities.find(a => a.id === jkt).preds[0].lag === 0, 'pushBar returns a copy; the open project is untouched');
    eq(r5.project.activities.find(a => a.id === jkt).preds[0], { id: 'START', type: 'FS', lag: 5 }, 'pushBar +5: the incoming lag of the bar grows by 5');
    const c5 = E.solveCPM(r5.project), rows5 = vesselRows(r5.project, c5, m0);
    eq(rows5.map(r => r.bars.map(b => [b.start, b.moved])), [[[5, true], [17, true], [23, true]], [[23, false]]], 'push +5: the rest of the HLV row follows, the CSV bar stays (not linked)');
    eq(sequenceOf(r5.project, c5, m0).violations.map(x => [x.platform, x.before.phase, x.after.phase, x.overlap]), [['PFAA', 'HKP', 'PAINT', 4]], 'sequenceOf: the hookup-before-paint note after the push');
    eq(sequenceOf(p0, c0, m0).violations, [], 'sequenceOf: no note before the push');
    eq(pushBar(r5.project, jkt, -5).project.activities.find(a => a.id === jkt).preds[0].lag, 0, 'push -5 pulls the bar back (undo by hand)');
    eq(pushBar(p0, rows0[0].bars[1].id, -3).error, 'pull', 'a pull past the previous bar (lag 2 - 3 < 0) is refused');
    eq([pushBar(p0, 'nope', 1).error, pushBar(p0, jkt, 1.5).error, pushBar(p0, jkt, 0).error], ['missing', 'days', 'days'], 'unknown bar, a fraction and 0 days are refused');
    const paint = rows5[1].bars[0].id, hkp = rows5[0].bars[2].id, linked = linkAfter(r5.project, hkp, paint);
    eq(linked.project.activities.find(a => a.id === paint).preds.slice(-1), [{ id: hkp, type: 'FS', lag: 0 }], 'linkAfter: the after bar gets an FS link from the before bar');
    const c6 = E.solveCPM(linked.project);
    eq([c6.ES[paint], sequenceOf(linked.project, c6, m0).violations.length], [27, 0], 'linkAfter: paint moves to day 27 (hookup end), the note is gone');
    eq([linkAfter(linked.project, hkp, paint).error, linkAfter(p0, 'nope', paint).error], ['linked', 'missing'], 'linkAfter: an existing link and an unknown bar are refused');

    console.log('— XLG-7 scenario book: each scenario gets its own milestone sheet —');
    const rep = {}, sb = scenariosToGanttWorkbook([{ name: 'Base', project: p0, res: c0 }, { name: 'JKT late', project: r5.project, res: c5 }], { day0: m0.day0, meta: m0, template: book, strictTemplate: true, report: rep });
    const vb = readBook(sb.buf), cell = (sh, ref) => (vb.find(x => x.name === sh).cells.find(c => c.ref === ref) || {}).v;
    eq(vb.map(x => x.name), ['REV', 'NTP', 'Base', 'NTP Base', 'JKT late', 'NTP JKT late'], 'scenario book: the source sheets, then each scenario Gantt sheet followed by its milestone sheet');
    eq([cell('NTP', 'B2'), cell('NTP Base', 'B2'), cell('NTP JKT late', 'B2'), cell('NTP JKT late', 'E2')], [46396, 46396, 46401, -3], 'each milestone copy is computed on its own scenario: the late jacket +5, float -3');
    const local = parseDefinedNames(strFromU8(unzipSync(new Uint8Array(sb.buf))['xl/workbook.xml'])).filter(n => n.localSheetId === 5).map(n => [n.name, n.ref.split('!')[0]]);
    ok(local.length === 4 && local.every(([, s]) => s === "'JKT late'"), 'the names the copy reads are local to it (localSheetId 5) and point at its scenario sheet: ' + JSON.stringify(local));
    eq(rep.scenarios.map(s => [s.sheet, s.from, s.ntp.map(n => [n.sheet, n.from, n.computed.length])]), [['Base', 'REV', [['NTP Base', 'NTP', 6]]], ['JKT late', 'REV', [['NTP JKT late', 'NTP', 6]]]], 'report: per scenario its milestone copy and the computed cells');
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
