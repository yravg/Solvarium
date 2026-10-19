// The synthetic vessel workbook of test-xlg.mjs and test-xlg-ui.mjs: two vessels (HLV: PFAA jacket, topside, hookup; CSV: paint), an 'NTP' sheet
// that reads the bars through Name Manager entries and GetFirst- / GetLastColumnOfMerge, the layout of the owner's macro workbooks. Synthetic codes only.
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import * as E from '../src/engine/engine.js';
import { readGanttWorkbook, projectToGanttWorkbook, addDays, isoToSerial } from '../src/io/xlsxGantt.js';

export function synthBook() {
  const DAY0 = '2027-01-04', H = 200;
  const A = (id, name, dur, preds, res) => ({ id, name, dur, preds, req: { [res]: 1 }, cal: 'all7', crash: null, wbs: res });
  const src = { key: 'custom', name: 'Synthetic campaign', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: E.makeCalendar('all7', 'Continuous', [1, 1, 1, 1, 1, 1, 1], 0, H) },
    resources: [{ id: 'HLV', name: 'HLV', cap: 1, rate: 0, color: '#4472C4' }, { id: 'CSV', name: 'CSV', cap: 1, rate: 0, color: '#70AD47' }],
    activities: [{ id: 'START', name: 'Project start (day 0)', dur: 0, preds: [], req: {}, cal: 'all7', crash: null, wbs: 'Milestones' },
      A('H1', 'PFAA JKT', 10, [{ id: 'START', type: 'FS', lag: 5 }], 'HLV'), A('H2', 'PFAA TS', 6, [{ id: 'H1', type: 'FS', lag: 2 }], 'HLV'), A('H3', 'PFAA Hook Up', 4, [{ id: 'H2', type: 'FS', lag: 0 }], 'HLV'),
      A('C1', 'Touch Up Paint PFAA', 5, [{ id: 'H3', type: 'FS', lag: 1 }], 'CSV')], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD' };
  const plain = projectToGanttWorkbook(src, E.solveCPM(src), { day0: DAY0, title: src.name, dateEnd: addDays(DAY0, 60) });
  // day 0 = 2027-01-04 = serial 46391; H1 days 5-14, H2 17-22, H3 23-26, C1 28-32
  const g0 = readGanttWorkbook(plain), startCol = g0.dateHeader.startCol, start0 = isoToSerial(g0.dateHeader.startDate);
  const cellOf = (label) => { const row = g0.rows.find(r => r.spans.some(s => s.label === label)); const s = row.spans.find(x => x.label === label); return '$' + colName(startCol + isoToSerial(s.start) - start0) + '$' + row.row; };
  const names = [['JKT_PFAA', cellOf('PFAA JKT')], ['HKP_PFAA', cellOf('PFAA Hook Up')], ['PAINT_PFAA', cellOf('Touch Up Paint PFAA')], ['sheet_name', '$A$6']];
  const fx = (f, v) => `<f t="array" aca="1" ca="1">${f}</f><v>${v}</v>`;
  const ntpXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="2">'
    + `<c r="B2">${fx('INDIRECT(ADDRESS(2,GetFirstColumnOfMerge(JKT_PFAA),,,sheet_name))', 46396)}</c><c r="C2">${fx('INDIRECT(ADDRESS(2,GetLastColumnOfMerge(HKP_PFAA),,,sheet_name))', 46417)}</c>`
    + `<c r="D2">${fx('INDIRECT(ADDRESS(2,GetFirstColumnOfMerge(PAINT_PFAA),,,sheet_name))', 46419)}</c><c r="E2"><f>D2-C2</f><v>2</v></c></row>`
    + '<row r="3"><c r="B3"><f t="shared" ref="B3:C3" si="0">B2+30</f><v>46426</v></c><c r="C3"><f t="shared" si="0"/><v>46447</v></c></row></sheetData></worksheet>';
  const book = withNtp(plain, 'REV', ntpXml, names);
  return { DAY0, names, book };
}

export function colIdx(s) { return [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0); }
export function colName(n) { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; }
export function mergesOf(sx) { return [...sx.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g)].map(m => ({ r1: +m[2], c1: colIdx(m[1]), r2: +m[4], c2: colIdx(m[3]) })); }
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

