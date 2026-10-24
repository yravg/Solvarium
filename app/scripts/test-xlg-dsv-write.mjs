// XLG-33 / 39 / 44 / 49 / 57 / 58: io/xlsxPatch.js writes the planned changes INTO the book, part by part. Synthetic only: a hand-built
// book for each write kind (hand-computed expectations), then the DSV sample book (dsvSample dsvBook through bookToXlsx) with the writes
// the F119 / F120 / F121 windows offer, read back through io/xlsxDsvBook.js readDsvBook and the cores.
// Usage: node scripts/test-xlg-dsv-write.mjs
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { patchXlsx, bookToXlsx, logRowsOp } from '../src/io/xlsxPatch.js';
import { readDsvBook } from '../src/io/xlsxDsvBook.js';
import { readTemplate, bookHealth } from '../src/analysis/xlg/bookHealth.js';
import { dayCheck } from '../src/analysis/xlg/dsvLog.js';
import * as M from '../src/workspace/logic/dsvStore.js';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const throws = (f, re, m) => { try { f(); ok(false, m, 'no error'); } catch (e) { ok(re.test(e.message), m, e.message); } };
const sheet = (b, n) => b.sheets.find((s) => s.name === n);
const part = (bytes, p) => strFromU8(unzipSync(bytes)[p]);

// ---- 1. every write kind on a small hand-built book
const tiny = {
  sheets: [
    { name: 'Dash', rows: [['Title'], [null, 5, { v: 10, f: '=B2*2' }, { v: 3, f: "='S-Curve'!B1" }], ['x']], cf: [{ range: 'A1:A3', formula: '=A1>1' }, { range: 'B1:B3', formula: '=#REF!>0' }] },
    { name: 'S-Curve', rows: [['old', 3]] },
    { name: 'Log', rows: [['Date'], ['r2'], ['r3'], ['r4'], ['Last Row'], ['below']] },
    { name: 'Old', rows: [['keep me']] },
  ],
  names: [{ name: 'Keep', ref: '=Dash!$A$1' }, { name: 'Gone', ref: '=#REF!' }],
};
const t0 = bookToXlsx(tiny), b0 = readDsvBook(t0);
ok(sheet(b0, 'Dash').rows[1][2].f === '=B2*2' && sheet(b0, 'Dash').cf.length === 2 && b0.names.length === 2, 'bookToXlsx: formulas, CF and names round-trip through readDsvBook');
const { bytes: t1, report: r1 } = patchXlsx(t0, [
  { op: 'set', ref: 'B2', v: 7 }, { op: 'set', ref: 'C2', v: 99 }, { op: 'set', ref: 'E5', v: 'new' }, { op: 'formula', ref: 'F2', f: '=B2+1' },
  { op: 'note', ref: 'B2', note: 'typed 5; computed 7' },
  { op: 'rename', from: 'S-Curve', to: 'S-Curve (typed)' }, { op: 'hide', sheet: 'S-Curve (typed)' },
  { op: 'sheet', name: 'S-Curve', values: [['S'], ['Period', 'Jan', 'Feb'], ['Planned period %', 40, 60], ['Planned cum. %', 40, 100]] },
  { op: 'chart', sheet: 'S-Curve', range: 'A2:C4', kind: 'bar+line', anchor: 'A6:F20', title: 'S-Curve' },
  { op: 'deleteName', name: 'Gone' }, { op: 'validation', sheet: 'Log', range: 'B2:B9', list: '=Types!$A$1:$A$5' },
  { op: 'deleteCf', sheet: 'Dash', range: 'B1:B3', formula: '=#REF!>0' },
  { op: 'rows', sheet: 'Log', from: 2, to: 5, rows: [['n2'], ['n3'], ['n4'], ['n5'], ['Last Row']] },
  { op: 'append', sheet: 'Log', before: 'Last Row', rows: [['added']] },
  { op: 'hide', sheet: 'Old' },
], { sheet: 'Dash' });
const b1 = readDsvBook(t1), D = sheet(b1, 'Dash');
ok(D.rows[1][1] === 7 && D.rows[4][4] === 'new', 'set: a value cell and a new cell are written');
ok(D.rows[1][2].f === '=B2*2' && r1.kept.join() === 'C2' && r1.cells === 2 + 10, 'set never overwrites a formula cell (C2 kept and reported)', r1);
ok(D.rows[1][5].f === '=B2+1' && r1.formulas === 1, 'formula: written');
ok(D.rows[1][3].f === "='S-Curve (typed)'!B1", 'rename: a formula that read the old tab follows it', D.rows[1][3]);
ok(sheet(b1, 'S-Curve (typed)').hidden && sheet(b1, 'S-Curve (typed)').rows[0][1] === 3, 'rename + hide: the typed sheet is kept, hidden, with its cells');
ok(sheet(b1, 'S-Curve').rows[3][2] === 100 && r1.sheets.includes('S-Curve'), 'sheet: a new values-only sheet');
ok(b1.charts.length === 1 && b1.charts[0].sheet === 'S-Curve' && b1.charts[0].title === 'S-Curve', 'chart: a native chart on the sheet', b1.charts);
const chartXml = part(t1, 'xl/charts/chart1.xml');
ok(/<c:barChart>[\s\S]*Planned period[\s\S]*<\/c:barChart>/.test(chartXml.replace(/\$A\$3/, 'Planned period')) && /<c:lineChart>[\s\S]*\$A\$4[\s\S]*<\/c:lineChart>/.test(chartXml) && /\$B\$2:\$C\$2/.test(chartXml), 'chart: period row as bars, the cumulative row as a line, categories B2:C2');
ok(b1.names.map((n) => n.name).join() === 'Keep' && r1.names === 1, 'deleteName: only the broken name goes');
ok(sheet(b1, 'Log').validations.some((v) => v.range === 'B2:B9' && v.list === 'Types!$A$1:$A$5'), 'validation: a list on the range');
ok(D.cf.length === 1 && D.cf[0].range === 'A1:A3' && r1.cf === 1, 'deleteCf: only the broken rule goes');
const L = sheet(b1, 'Log').rows.map((r) => r[0]);
ok(L.join('|') === 'Date|n2|n3|n4|n5|added|Last Row|below', 'rows + append: block replaced, one row inserted before Last Row, the row below moved down', L);
ok(sheet(b1, 'Old').hidden && sheet(b1, 'Old').rows[0][0] === 'keep me', 'hide: hidden, nothing deleted');
ok(sheet(b1, 'Solvarium notes').rows[1].join() === 'B2,typed 5; computed 7', 'note: listed on the Solvarium notes sheet');
ok(/fullCalcOnLoad="1"/.test(part(t1, 'xl/workbook.xml')), 'Excel recalculates on open');
const withWb = (edit) => { const p = unzipSync(t0); p['xl/workbook.xml'] = strToU8(edit(strFromU8(p['xl/workbook.xml']).replace(/<calcPr\b[^>]*\/>/, ''))); return zipSync(p); };
const wbAfter = (edit) => part(patchXlsx(withWb(edit), [{ op: 'set', ref: 'A1', v: 1 }], { sheet: 'Dash' }).bytes, 'xl/workbook.xml');
const excelWb = wbAfter((x) => x.replace('</workbook>', '<calcPr calcId="191029" fullCalcOnLoad="0"/></workbook>'));
ok(/<calcPr calcId="191029" fullCalcOnLoad="1"\/>/.test(excelWb) && excelWb.match(/fullCalcOnLoad/g).length === 1, 'an Excel calcPr keeps its attributes and gets one fullCalcOnLoad', excelWb.match(/<calcPr[^>]*>/));
const extWb = wbAfter((x) => x.replace('</workbook>', '<extLst><ext uri="{X}"/></extLst></workbook>'));
ok(/<calcPr fullCalcOnLoad="1"\/><extLst>/.test(extWb), 'a missing calcPr goes before extLst (schema order)', extWb.slice(-120));
throws(() => patchXlsx(t0, [{ op: 'set', sheet: 'Nope', ref: 'A1', v: 1 }]), /no sheet 'Nope'/, 'an unknown sheet is refused');
throws(() => patchXlsx(t0, [{ op: 'rename', from: 'Dash', to: 'Log' }]), /already holds 'Log'/, 'a rename onto an existing tab is refused');
throws(() => patchXlsx(t0, [{ op: 'explode' }]), /unknown write/, 'an unknown write is refused');
throws(() => patchXlsx(new Uint8Array([1, 2, 3]), []), /not an Excel workbook/, 'not a workbook: refused before unzip');

// break link: a formula on [1] keeps its value, a formula on [2] becomes [1]
{
  const z = unzipSync(t0), add = (p, x) => { z[p] = strToU8(x); };
  const ext = (k) => `<?xml version="1.0"?><externalLink xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><externalBook r:id="rId1" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/></externalLink>`;
  for (const k of [1, 2]) {
    add(`xl/externalLinks/externalLink${k}.xml`, ext(k));
    add(`xl/externalLinks/_rels/externalLink${k}.xml.rels`, `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" Target="Linked ${k}.xlsx" TargetMode="External"/></Relationships>`);
  }
  let rels = strFromU8(z['xl/_rels/workbook.xml.rels']);
  rels = rels.replace('</Relationships>', '<Relationship Id="rId90" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink" Target="externalLinks/externalLink1.xml"/><Relationship Id="rId91" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink" Target="externalLinks/externalLink2.xml"/></Relationships>');
  add('xl/_rels/workbook.xml.rels', rels);
  add('xl/workbook.xml', strFromU8(z['xl/workbook.xml']).replace('</sheets>', '</sheets><externalReferences><externalReference r:id="rId90"/><externalReference r:id="rId91"/></externalReferences>'));
  add('xl/worksheets/sheet4.xml', strFromU8(z['xl/worksheets/sheet4.xml']).replace('</sheetData>', '<row r="2"><c r="A2"><f>[1]Rates!A1</f><v>42</v></c><c r="B2"><f>[2]Rates!A1*2</f><v>8</v></c></row></sheetData>'));
  const linked = zipSync(z), before = readDsvBook(linked);
  const { bytes, report } = patchXlsx(linked, [{ op: 'breakLink', target: 'Linked 1.xlsx' }]), after = readDsvBook(bytes), O = sheet(after, 'Old');
  ok(before.links.length === 2 && after.links.length === 1 && after.links[0].target === 'Linked 2.xlsx' && report.links === 1, 'breakLink: the link goes, the other stays', after.links);
  ok(O.rows[1][0] === 42 && O.rows[1][1].f === '=[1]Rates!A1*2', 'breakLink: its formula keeps the last value, the later link is renumbered', O.rows[1]);
}

// ---- 2. the DSV sample book (the windows' writes)
const sampleBytes = bookToXlsx(M.sampleBook()), S0 = readDsvBook(sampleBytes), R0 = readTemplate(S0);
ok(S0.sheets.length === 12 && R0.log && R0.log.rows.length === 1880, 'the sample book as bytes reads back: 12 sheets, 1,880 Logbook rows', R0.log && R0.log.rows.length);

// XLG-33: Fix adds 8 splits and repairs 1 End formula, every day reads 24.0 h
{
  const lm = M.logModel({});
  ok(lm.dayCheck.flagged.length === 17 && lm.fix.splits === 8 && lm.fix.endFixed === 1, 'XLG-33: 17 days flagged, the fix plans 8 splits and 1 End repair');
  const { bytes, report } = patchXlsx(sampleBytes, [logRowsOp(S0, R0, lm.fix.rows, R0.log.end)]);
  const B = readDsvBook(bytes), R = readTemplate(B), dc = dayCheck(R.log.rows, { end: R.log.end });
  ok(R.log.rows.length === 1888 && report.rows === 1889, 'XLG-33: the Logbook in the book now has 1,888 rows (+8 splits) and the Last Row sentinel', R.log.rows.length);
  ok(dc.flagged.length === 0, 'XLG-33: written into the book, every day reads 24.0 h', dc.flagged.length);
  ok(R0.log.rows.filter((r) => r.endRef !== 1).length === 4 && R.log.rows.filter((r) => r.endRef !== 1).length === 3, 'XLG-33: the 1 End formula that read a wrong row now reads the next Start (3 that skip a zero-length row give the same time and stay)');
  ok(part(bytes, 'xl/worksheets/sheet1.xml') === part(sampleBytes, 'xl/worksheets/sheet1.xml'), 'XLG-33: no other sheet changes');
}
// XLG-39: Write charter sheet rewrites the Charter summary in place with values only; the Logbook is unchanged
{
  const lm = M.logModel({}), op = { op: 'sheet', name: 'Charter summary', values: lm.sheet() };
  const once = patchXlsx(sampleBytes, [op]).bytes, twice = patchXlsx(once, [op]).bytes, B = readDsvBook(twice), C = sheet(B, 'Charter summary');
  const claim = C.rows.find((r) => r[0] === 'Claim hours'), usd = C.rows.find((r) => r[0] === 'Claim USD');
  ok(B.sheets.filter((s) => s.name === 'Charter summary').length === 1, 'XLG-39: written twice, still one Charter summary sheet (in place)');
  ok(claim && claim[claim.length - 1] === 548 && usd && usd[usd.length - 1] === 962800, 'XLG-39: claim 548 h, USD 962,800', [claim && claim.slice(-1), usd && usd.slice(-1)]);
  ok(C.rows.flat().every((x) => !(x && typeof x === 'object')), 'XLG-39: values only, no formula');
  ok(part(twice, 'xl/worksheets/sheet4.xml') === part(sampleBytes, 'xl/worksheets/sheet4.xml'), 'XLG-39: the Logbook part is byte for byte unchanged');
}
// XLG-44: Write changes 64 cells, keeps CF and columns
{
  const d = M.dashModel({}), { bytes, report } = patchXlsx(sampleBytes, d.ops, { sheet: 'Dashboard' }), B = readDsvBook(bytes);
  ok(d.ops.length === 64 && report.cells === 64 && report.kept.length === 0, 'XLG-44: 64 cells written on the Dashboard', report.cells);
  ok(sheet(B, 'Dashboard').rows[7][17] === 100, 'XLG-44: R8 reads 100');
  ok(JSON.stringify(sheet(B, 'Spools').cf) === JSON.stringify(sheet(S0, 'Spools').cf), 'XLG-44: conditional formats kept');
}
// XLG-49: the S-Curve sheet: data table + native chart, the typed sheet kept hidden
{
  const d = M.dashModel({}), { bytes } = patchXlsx(sampleBytes, d.write), B = readDsvBook(bytes), V = sheet(B, 'S-Curve');
  ok(sheet(B, 'S-Curve (typed)') && sheet(B, 'S-Curve (typed)').hidden, 'XLG-49: S-Curve (typed) still exists, hidden');
  ok(V && V.rows[1][0] === 'Period end' && V.rows[9][5] === 36, 'XLG-49: the data table on S-Curve (A2:F10)');
  ok(B.charts.some((c) => c.sheet === 'S-Curve') && /\$B\$2:\$F\$2/.test(part(bytes, 'xl/charts/chart1.xml')), 'XLG-49: a native Excel chart over A2:F10');
}
// XLG-57: Archive hides the sheet without deleting it
{
  const book = M.sampleBook(), shown = { ...book, sheets: book.sheets.map((s) => (s.name === 'Final Deliverables' ? { ...s, hidden: false } : s)) };
  const { bytes } = patchXlsx(bookToXlsx(shown), M.regModel({}).archive), F = sheet(readDsvBook(bytes), 'Final Deliverables');
  ok(F.hidden && F.rows.length === 64, 'XLG-57: Final Deliverables hidden with its 64 rows', F.rows.length);
}
// XLG-58: Fix selected changes only the 5 ticked findings
{
  const h0 = M.healthModel({}), fix = h0.F.filter((f) => f.action === 'fix').map((f) => f.id);
  ok(h0.F.length === 12 && fix.join() === 'names,links,dropdown,end,cf', 'XLG-58: 12 findings, 5 can be fixed', fix);
  const h = M.healthModel({ health: Object.fromEntries(fix.map((id) => [id, { fixed: true }])) });
  const { bytes } = patchXlsx(sampleBytes, h.ops), B = readDsvBook(bytes), F = bookHealth(B, readTemplate(B), { spools: [] });
  const left = new Set(F.map((f) => f.id)), before = new Set(bookHealth(S0, R0, { spools: [] }).map((f) => f.id));
  ok(fix.every((id) => before.has(id)), 'XLG-58: the sample book as bytes shows the 5 findings before the write', [...before]);
  // a file on disk is not checked from bytes, so the live link (found in the sample) stays as an unchecked link
  const live = M.sampleBook().links.filter((l) => l.found !== false).map((l) => l.target);
  ok(fix.every((id) => id === 'links' || !left.has(id)) && B.links.map((l) => l.target).join() === live.join(), 'XLG-58: after the write the 5 fixed findings are gone, only the live link is kept', [...left, B.links]);
  const one = M.healthModel({ health: { cf: { fixed: true } } }), B1 = readDsvBook(patchXlsx(sampleBytes, one.ops).bytes);
  ok(B1.names.length === S0.names.length && B1.links.length === S0.links.length && sheet(B1, 'Spools').cf.length === 1, 'XLG-58: ticking only CF changes only the CF');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
