// XLG-109..113 GridCraft DPR templates (src/io/fieldXlsx.js mapTemplate, profiles, coded tables, running totals, units), board 48.
// Synthetic workbooks built here: 100 Kestrel (PLV-1; 03.1 moves from row 171 to 208 as the time log grows), 104 Aurora (HLV-1, .xlsx to
// DPR-013 then .xlsm), 113 + 1 Petrel (DSV-1 and the first-day DSV-0), a Heron coded DPR with Table1..3, and the hidden KES-10.02 sheet.
import { strFromU8 } from 'fflate';
import { openWorkbook, mapTemplate, PROFILES, profileFor, readCoded, runningTotals, normUnits } from '../src/io/fieldXlsx.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { safeUnzip } from '../src/io/safeZip.js';
import { xlsx } from './xlg-field-synth.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const PLANT = ['Zed Quorra', 'X9912345']; // KES-10.02 embarkation values, never to be read

// downtime per day (hours of the 4 causes), so the running totals have a history; day 52 = 0 / 2.5 / 0 / 0
const causes = (d) => (d === 52 ? [0, 2.5, 0, 0] : d === 1 ? [6.5, 0, 0, 0] : [1.3, 1.5, 1.0, 0.5]); // 51 days add up to 221.5 h
const accumTo = (d) => { let s = 0; for (let k = 1; k <= d; k++) s += causes(k).reduce((a, b) => a + b, 0); return Math.round(s * 100) / 100; };
/** one DPR sheet; v = value column of the profile; the time log has 6 + day / 3 rows, so the later sections move down */
function dprSheet(day, v, { prevCol, nameNo }) {
  const c = {}, put = (r, col, x) => { c[col + r] = x; };
  const t = { F: ['F', 'G', 'H'], G: ['G', 'H', 'I'], H: ['H', 'I', 'J'] }[v];
  put(3, 'B', 'FILE NO.'); put(3, v, nameNo); put(4, 'B', 'DATE'); put(4, v, `${day}-Nov-2025`); put(5, 'B', 'VESSEL'); put(5, v, 'SYNTH VESSEL'); put(6, 'B', 'MODE'); put(6, v, 'PIPELAY (S-LAY)'); put(9, 'B', 'WATER DEPTH'); put(9, v, '64 M');
  put(14, 'B', '01. POSITION AND WEATHER REPORTS:'); ['0600HRS', '1200HRS', '1800HRS', '2400HRS'].forEach((h, i) => put(15, 'DEFG'[i], h));
  put(18, 'B', 'WIND'); ['NE/ 14-18KNOT', 'NE/ 16KNOT', 'ENE/ 15-20KNOT', 'NE/ 14KNOT'].forEach((x, i) => put(18, 'DEFG'[i], x));
  put(19, 'B', 'SEA'); ['MODERATE /1.2m', 'MODERATE /1.3m', 'MODERATE /1.4m', 'SLIGHT /0.9m'].forEach((x, i) => put(19, 'DEFG'[i], x));
  put(28, 'B', '2.1. HSE STATISTICS:'); put(32, 'B', 'FIRST AID CASE (FAC)'); put(32, 'F', 0); put(38, 'B', 'HAZARD REPORT (HRC)'); put(38, 'F', 1);
  const p = 171 + Math.max(0, Math.round((day - 12) * 37 / 40)); // 03.1 row: 171 on day 12, 208 on day 52
  put(p, 'B', '03.1 PIPELAY PRODUCTION TABLE: SL-02 (L2)'); put(p + 5, 'B', 'TOTAL'); put(p + 5, 'D', 58); put(p + 5, 'E', 707.6); put(p + 7, 'B', 'TO DATE'); put(p + 7, 'D', 1012);
  const q = p + 130; put(q, 'B', '06. DOWN-TIME / BREAK-DOWN:');
  ['WEATHER', 'WELDING REPAIR', 'EQUIPMENT', 'ANCHOR HANDLING'].forEach((k, i) => { put(q + 2 + i, 'C', k); put(q + 2 + i, t[0], causes(day)[i]); });
  const today = causes(day).reduce((a, b) => a + b, 0);
  put(q + 6, 'B', 'GRAND TOTAL'); put(q + 6, t[0], { f: `SUM(${t[0]}${q + 2}:${t[0]}${q + 5})`, v: day === 52 ? 2.0 : today });
  if (prevCol) put(q + 6, t[1], day === 52 ? 224.0 : accumTo(day - 1));
  put(q + 6, t[2], day === 52 ? 226.5 : accumTo(day));
  put(q + 64, 'B', 'GRAND-TOTAL POB'); put(q + 64, 'I', 236); put(q + 92, 'B', 'PREPARED BY'); put(q + 92, v, 'Zed Quorra'); // a synthetic person name: must never come out
  return { cells: c, sect: p };
}
const book = (day, v, opt) => { const s = dprSheet(day, v, opt); return { sect: s.sect, bytes: xlsx([{ name: 'DPR', cells: s.cells }, { name: 'KES-10.02', hidden: true, cells: { B2: PLANT[0], C2: PLANT[1] } }]) }; };
const pad = (n, w = 3) => String(n).padStart(w, '0');

// --- XLG-110 profiles per vessel
const kes = Array.from({ length: 100 }, (_, i) => ({ name: `OPB-CA-PFBB-PL-DPR-${pad(i + 1)}_${i + 1} NOV 25.xlsx`, day: i + 1, ...book(i + 1, 'F', { prevCol: true, nameNo: 'OPB-CA-PFBB-PL-DPR-' + pad(i + 1) }) }));
const aur = Array.from({ length: 104 }, (_, i) => ({ name: `OPB-CA-PFBB-HLV-DPR-${pad(i + 1)} ${i + 1}-Dec-25 R0.${i + 1 <= 13 ? 'xlsx' : 'xlsm'}`, ...book(i + 1, 'G', { prevCol: true, nameNo: 'HLV-' + pad(i + 1) }) }));
const pet = Array.from({ length: 114 }, (_, i) => ({ name: `OPB-CA-PFBB-DSV-DPR-${pad(i + 1)}_${i + 1} DEC-2025.xlsx`, ...book(i + 1, 'H', { prevCol: i > 0, nameNo: 'DSV-' + pad(i + 1) }) }));
const mapAll = (list) => list.map(f => ({ ...f, m: mapTemplate(openWorkbook(f.bytes), PROFILES[profileFor(f.name)]) }));
const K = mapAll(kes), A = mapAll(aur), P = mapAll(pet);
ok(K.every(f => f.m.profile === 'PLV-1' && !f.m.unmatched.length) && K.length === 100, 'all 100 Kestrel workbooks map on PLV-1 with no unmatched anchor');
ok(A.every(f => f.m.profile === 'HLV-1' && !f.m.unmatched.length) && A.filter(f => f.name.endsWith('.xlsm')).length === 91, 'all 104 Aurora workbooks map on HLV-1 (.xlsx to DPR-013, then .xlsm)');
ok(P[0].m.profile === 'DSV-0' && P.slice(1).every(f => f.m.profile === 'DSV-1') && P.every(f => !f.m.unmatched.length) && P[0].m.totals.prev === null, '113 + 1 Petrel workbooks map (DSV-0 for DPR-001: no Previous column)');

// --- XLG-109 anchors + offsets, cached values and formulas
const d12 = K[11], d52 = K[51];
ok(d12.sect === 171 && d52.sect === 208 && d12.m.fields.joints === 58 && d52.m.fields.joints === 58 && d12.m.fields.length === 707.6 && d52.m.fields.jointsToDate === 1012, 'DPR-012 and DPR-052 extract the same fields although 03.1 moved from row 171 to 208');
ok(JSON.stringify(Object.keys(d12.m.fields)) === JSON.stringify(Object.keys(d52.m.fields)) && d52.m.fields.no === 'OPB-CA-PFBB-PL-DPR-052' && d52.m.fields.pob === 236, 'same field set, header and POB by their anchors');
ok([...K, ...A, ...P].every(f => !JSON.stringify(f.m).includes('Zed Quorra')), 'the PREPARED BY name is never read from any of the 318 workbooks');
ok(d52.m.totals.today.f && d52.m.totals.today.value === 2 && d52.m.missingCache.length === 0, 'a formula cell keeps its formula and its cached value; 0 cells without a cache');
const nc = mapTemplate(openWorkbook(xlsx([{ name: 'DPR', cells: { B3: 'FILE NO.', F3: { f: 'A1', v: null } } }])), { id: 'x', anchorCols: ['B'], fields: [{ field: 'no', anchor: 'FILE NO.', col: 'F' }] });
ok(nc.missingCache.join() === 'F3' && nc.fields.no === null, 'a formula saved without its cached value is warned (F3)');

// --- XLG-111 coded tables
const heron = xlsx([{ name: 'DPR 060', cells: {
  B2: 'Field', C2: 'Value', B3: 'Day', C3: '060', B4: 'Vessel', C4: 'PLB HERON', B5: 'Report date', C5: '2025-06-12',
  E2: 'From', F2: 'To', G2: 'Code', H2: 'Hours', E3: '00:00', F3: '06:00', G3: 'L01', H3: 6, E4: '06:00', F4: '24:00', G4: 'L01', H4: 18,
  J2: 'Cause', K2: 'Hours', J3: 'WEATHER', K3: 0, J4: 'EQUIPMENT', K4: 1.5 },
  tables: [{ name: 'Table1', ref: 'B2:C5', header: ['Field', 'Value'] }, { name: 'Table2', ref: 'E2:H4', header: ['From', 'To', 'Code', 'Hours'] }, { name: 'Table3', ref: 'J2:K4', header: ['Cause', 'Hours'] }] }]);
const T = readCoded(openWorkbook(heron));
ok(profileFor('C-0002-PFCC-HRN-DPR-060-250612.xlsx') === 'coded' && Object.keys(T).join() === 'Table1,Table2,Table3', 'Heron C-0002 day 060 reads Table1, Table2 and Table3');
ok(T.Table1.rows[0].Value === '060' && T.Table2.rows.reduce((s, r) => s + r.Hours, 0) === 24 && T.Table3.rows[1].Cause === 'EQUIPMENT' && !/[A-Z]+\d+/.test(Object.keys(T.Table2.rows[0]).join('')), 'rows by header name, no cell address');

// --- XLG-112 running totals
const days = K.map(f => ({ day: f.day, totals: f.m.totals }));
const RT = runningTotals(days), mm = RT.mismatches.filter(x => x.day === 52);
ok(mm.map(x => x.ref).sort().join() === 'F344,G344,H344', 'DPR-052 lists ' + mm.map(x => `${x.ref} ${x.what} typed ${x.typed} vs ${x.computed}`).join(', '));
ok(mm.find(x => x.ref === 'G344').typed === 224 && mm.find(x => x.ref === 'G344').computed === 221.5 && mm.find(x => x.ref === 'H344').computed === 224 && mm.find(x => x.ref === 'F344').computed === 2.5, 'previous 224.0 vs 221.5, today 2.0 vs 2.5, accumulated 226.5 vs 224.0');
const changed = days.map(d => d.day === 52 ? { ...d, totals: { ...d.totals, causes: d.totals.causes.map((c, i) => i === 1 ? { ...c, today: 3.5 } : c) } } : d);
const RT2 = runningTotals(changed), moved = RT2.days.filter((d, i) => d.accum !== RT.days[i].accum).map(d => d.day);
ok(moved[0] === 52 && moved.length === 49 && moved[48] === 100 && RT2.days.find(d => d.day === 53).prev !== RT.days.find(d => d.day === 53).prev, 'a change to day 52 updates days 53 to the last day (100 here)');

// --- XLG-113 personal data and units
const wb = openWorkbook(kes[51].bytes);
ok(wb.excluded.join() === 'KES-10.02', 'the hidden KES-10.02 sheet is excluded');
const exportBytes = writeXlsx([{ name: 'Fields', rows: K.map(f => Object.values(f.m.fields)) }]);
const dump = JSON.stringify(K.map(f => f.m)) + Object.values(safeUnzip(exportBytes)).map(strFromU8).join('');
ok(PLANT.every(p => !dump.includes(p)), 'no export of any Kestrel DPR contains a value from KES-10.02');
ok(normUnits('NE/ 14-18KNOT') === 'NE 14-18 kn' && normUnits('MODERATE /1.2m') === 'Moderate 1.2 m' && normUnits('64 M') === '64 m' && normUnits('8 NM') === '8 NM' && normUnits(58) === 58, 'units and formats normalised on the way in');

console.log(`\nfield grid: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
