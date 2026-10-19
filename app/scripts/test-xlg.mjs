// Excel Gantt Studio cores (docs/plans/excel-gantt-studio.prd.md): XLG-2 sequence check (analysis/xlg/sequence.js), XLG-3 names follow
// bars (io/xlsxNames.js), XLG-4 the milestone sheet worked out by Solvarium (io/xlsxNtp.js), and the three together on a synthetic
// vessel workbook with a Name Manager and an NTP sheet: push the first bar 5 days, write back, read the names and the NTP values.
// Hand-computed values, synthetic only. Usage: node scripts/test-xlg.mjs
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import * as E from '../src/engine/engine.js';
import { phaseOf, platformOf, sequenceCheck } from '../src/analysis/xlg/sequence.js';
import { remapNames, parseDefinedNames, patchWorkbookXml } from '../src/io/xlsxNames.js';
import { evalNtp, ntpSheetCells, writeCachedValues } from '../src/io/xlsxNtp.js';
import { readGanttWorkbook, ganttToProject, projectToGanttWorkbook, addDays, isoToSerial } from '../src/io/xlsxGantt.js';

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
      { platform: 'PFAA', before: { id: 'r1', phase: 'REMOVE', end: 5 }, after: { id: 'j1', phase: 'JKT', start: 4 }, overlap: 1 },
      { platform: 'PFAA', before: { id: 't1', phase: 'TS', end: 13 }, after: { id: 'h1', phase: 'HKP', start: 12 }, overlap: 1 },
    ], checked: { acts: 7, skipped: 2 },
  }, 'two violations on PFAA (removal 1 d into the jacket, hookup 1 d before the topside ends), PFAB in order, 2 skipped');
  const two = [{ id: 'a', label: 'PFAB TS', start: 0, end: 4 }, { id: 'b', label: 'PFAB TS', start: 6, end: 9 }, { id: 'c', label: 'PFAB Hook Up', start: 7, end: 8 }, { id: 'd', label: 'PFAB Hook Up', start: 2, end: 3 }];
  eq(sequenceCheck({ acts: two, platforms }).violations, [{ platform: 'PFAB', before: { id: 'b', phase: 'TS', end: 9 }, after: { id: 'd', phase: 'HKP', start: 2 }, overlap: 7 }], 'two of a phase: the last-ending before against the first-starting after');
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
  const DAY0 = '2027-01-04', H = 200;
  const A = (id, name, dur, preds, res) => ({ id, name, dur, preds, req: { [res]: 1 }, cal: 'all7', crash: null, wbs: res });
  const src = { key: 'custom', name: 'Synthetic campaign', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: E.makeCalendar('all7', 'Continuous', [1, 1, 1, 1, 1, 1, 1], 0, H) },
    resources: [{ id: 'HLV', name: 'HLV', cap: 1, rate: 0, color: '#4472C4' }, { id: 'CSV', name: 'CSV', cap: 1, rate: 0, color: '#70AD47' }],
    activities: [{ id: 'START', name: 'Project start (day 0)', dur: 0, preds: [], req: {}, cal: 'all7', crash: null, wbs: 'Milestones' },
      A('H1', 'PFAA JKT', 10, [{ id: 'START', type: 'FS', lag: 5 }], 'HLV'), A('H2', 'PFAA TS', 6, [{ id: 'H1', type: 'FS', lag: 2 }], 'HLV'), A('H3', 'PFAA Hook Up', 4, [{ id: 'H2', type: 'FS', lag: 0 }], 'HLV'),
      A('C1', 'Touch Up Paint PFAA', 5, [{ id: 'H3', type: 'FS', lag: 1 }], 'CSV')], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD' };
  const plain = projectToGanttWorkbook(src, E.solveCPM(src), { day0: DAY0, title: src.name, dateEnd: addDays(DAY0, 60) });
  // day 0 = 2027-01-04 = serial 46391; H1 days 5-14, H2 17-22, H3 23-26, C1 28-32
  ok(isoToSerial(DAY0) === 46391, 'serial of day 0 is 46391');
  const g0 = readGanttWorkbook(plain), startCol = g0.dateHeader.startCol, start0 = isoToSerial(g0.dateHeader.startDate);
  const cellOf = (label) => { const row = g0.rows.find(r => r.spans.some(s => s.label === label)); const s = row.spans.find(x => x.label === label); return '$' + colName(startCol + isoToSerial(s.start) - start0) + '$' + row.row; };
  const names = [['JKT_PFAA', cellOf('PFAA JKT')], ['HKP_PFAA', cellOf('PFAA Hook Up')], ['PAINT_PFAA', cellOf('Touch Up Paint PFAA')], ['sheet_name', '$A$6']];
  const fx = (f, v) => `<f t="array" aca="1" ca="1">${f}</f><v>${v}</v>`;
  const ntpXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="2">'
    + `<c r="B2">${fx('INDIRECT(ADDRESS(2,GetFirstColumnOfMerge(JKT_PFAA),,,sheet_name))', 46396)}</c><c r="C2">${fx('INDIRECT(ADDRESS(2,GetLastColumnOfMerge(HKP_PFAA),,,sheet_name))', 46417)}</c>`
    + `<c r="D2">${fx('INDIRECT(ADDRESS(2,GetFirstColumnOfMerge(PAINT_PFAA),,,sheet_name))', 46419)}</c><c r="E2"><f>D2-C2</f><v>2</v></c></row>`
    + '<row r="3"><c r="B3"><f t="shared" ref="B3:C3" si="0">B2+30</f><v>46426</v></c><c r="C3"><f t="shared" si="0"/><v>46447</v></c></row></sheetData></worksheet>';
  const book = withNtp(plain, 'REV', ntpXml, names);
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
  ok(/<f t="array" aca="1" ca="1">INDIRECT\(ADDRESS\(2,GetFirstColumnOfMerge\(JKT_PFAA\),,,sheet_name\)\)<\/f><v>46401<\/v>/.test(sheetOf(out, 2)), 'the formulas are written back unchanged, only the cached value moved');
  const back = readGanttWorkbook(out).rows.flatMap(r => r.spans.map(s => s.label + ' ' + s.start)).sort();
  eq(back, ['PFAA Hook Up 2027-02-01', 'PFAA JKT 2027-01-14', 'PFAA TS 2027-01-26', 'Touch Up Paint PFAA 2027-02-01'], 'the Gantt sheet reads back with the HLV row 5 days later');
  const acts = project.activities.filter(a => a.id !== 'START').map(a => ({ id: a.id, label: a.name, start: res.S[a.id], end: res.F[a.id] }));
  const v = sequenceCheck({ acts, platforms: [{ code: 'PFAA', donor: null }] }).violations;
  eq(v.map(x => [x.platform, x.before.phase, x.after.phase, x.overlap]), [['PFAA', 'HKP', 'PAINT', 4]], 'sequence: after the push the paint starts 4 d before the hookup ends (a note, the paint bar did not move)');
}

function colIdx(s) { return [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0); }
function colName(n) { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; }
function mergesOf(sx) { return [...sx.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g)].map(m => ({ r1: +m[2], c1: colIdx(m[1]), r2: +m[4], c2: colIdx(m[3]) })); }
// the plain export plus an 'NTP' sheet (sheet2.xml) and defined names on the Gantt sheet: the layout of the owner's macro workbooks
function withNtp(buf, gantt, sheetXml, names) {
  const p = unzipSync(new Uint8Array(buf)), s = (k) => strFromU8(p[k]);
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  p['xl/worksheets/sheet2.xml'] = strToU8(sheetXml);
  p['[Content_Types].xml'] = strToU8(s('[Content_Types].xml').replace('</Types>', '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'));
  p['xl/_rels/workbook.xml.rels'] = strToU8(s('xl/_rels/workbook.xml.rels').replace('</Relationships>', `<Relationship Id="rId90" Type="${REL}/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`));
  const dn = names.map(([n, ref]) => `<definedName name="${n}">'${gantt}'!${ref}</definedName>`).join('');
  p['xl/workbook.xml'] = strToU8(s('xl/workbook.xml').replace('</sheets>', `<sheet name="NTP" sheetId="90" r:id="rId90"/></sheets><definedNames>${dn}</definedNames><calcPr calcId="191028"/>`));
  return zipSync(p).buffer;
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
