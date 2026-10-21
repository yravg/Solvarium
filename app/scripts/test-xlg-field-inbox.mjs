// XLG-100..104 field report inbox (src/analysis/xlg/fieldInbox.js), board 46. Six synthetic watched folders built here from file names
// only (9,032 files: Petrel 2,140, Aurora 1,580, Kestrel 352, Condor 1,260, Heron 2,940, Shearwater 760) plus the board's named files.
import { classify, inbox, records, lifecycle, scans, missingDays, dayIn } from '../src/analysis/xlg/fieldInbox.js';
import { addDays } from '../src/analysis/xlg/fieldUtil.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };

// --- XLG-101 names as the vessels write them
const C = (p) => classify(p);
ok(C('OPB-CA-PFBB-PL-DPR-052_23 NOV 25.xlsx').type === 'DPR' && C('OPB-CA-PFBB-PL-DPR-052_23 NOV 25.xlsx').day === '2025-11-23' && C('OPB-CA-PFBB-PL-DPR-052_23 NOV 25.xlsx').no === '052', 'DPR-052 of 23 Nov 25');
ok(C('OPB-CA-PFBB-HLV-DPR-051 10-Dec-25 R3.xlsm').rev === 'R3' && C('OPB-CA-PFBB-HLV-DPR-051 10-Dec-25 R3_KT.pdf').rev === 'R3' && C('OPB-CA-PFBB-PL-DPR-073-14 DEC 25.pdf').rev === 'R0', 'revisions R3 (also before a suffix), R0 when none');
ok(['OPB-CA-PFBB-DSV-DPR-047_10_DEC-2025_signed.pdf', 'OPB-CA-PFBB-DSV-DPR-047_10 DEC-2025.xlsx'].every(n => C(n).day === '2025-12-10') && dayIn('vsubcon/ROV daily log (2025-12-10).pdf') === '2025-12-10', 'three date styles read as one day');
ok(C('250612 OPB-CA-PFCC-PL-DPR-0060.PDF').day === '2025-06-12' && C('C-0002-PFCC-HRN-DPR-060-250612.xlsx').day === '2025-06-12', 'yymmdd before and after the name');
ok(['_Signed.pdf', '_signed.pdf', '-signed.PDF', ' signed.pdf', '_SIGNED.pdf'].every(s => C('OPB-CA-PFBB-PL-DPR-052_23 NOV 25' + s).signedName), '5 suffix spellings of signed read as one');
ok(C('vsubcon/ROV daily log (2025-12-10).pdf').cls === 'Subcon / inputs' && C('11 Video/2025-12-10/Dive #31 PB-04 spool 2 metrology.mp4').type === 'Video' && C('11 Video/2025-12-10/Dive #31 PB-04 spool 2 metrology.mp4').day === '2025-12-10', 'subcon input and video (day from its folder)');
ok(C('KES-SM-004 SL-03 initiation checklist 21 NOV 25.pdf').type === 'Site memo' && C('CoA-SV-0417-C2974 SL-03 pipeline initiation 20 NOV 25.pdf').type === 'MWS CoA' && C('RFI SL-03 Ready For Installation 21 NOV 25.pdf').type === 'RFI'
  && C('PC-03 Handover Certificate_CSR signed 28 JUL 25.pdf').type === 'Handover' && C('Route Condor anchorage to PC-03_Approved 29 JUN 25.pdf').type === 'Passage plan' && C('PC-03 Punch List As Left 28 JUL 25.pdf').type === 'Punch list', 'site memo, CoA, RFI, handover, passage plan, punch list');
ok(C('03 POB/crew passport scans 08 NOV 25.pdf').excluded && C('PET-Medical cert P-2001.pdf').excluded, 'personal-data files are excluded, never classified');

// --- the six folders
const ALLOC = { // DPR, MOM, POB, SM, RFI, CoA, HO, PP, Punch, Video, Subcon, Unknown
  'DSV Petrel': ['P1', 228, 83, 80, 100, 10, 20, 60, 10, 20, 500, 1027, 2],
  'HLV Aurora': ['P1', 312, 104, 50, 60, 10, 20, 40, 20, 10, 200, 750, 4],
  'PLB Kestrel': ['P1', 202, 6, 20, 40, 20, 30, 0, 0, 10, 0, 20, 4],
  'HLV Condor': ['P3', 300, 300, 30, 80, 10, 85, 100, 20, 20, 100, 213, 2],
  'PLB Heron': ['P3', 300, 400, 42, 80, 6, 13, 79, 10, 13, 200, 1795, 2],
  'DSV Shearwater': ['P3', 300, 215, 14, 52, 5, 10, 30, 4, 10, 120, 0, 0],
};
const START = { 'DSV Petrel': '2025-10-30', 'HLV Aurora': '2025-11-05', 'PLB Kestrel': '2025-10-03', 'HLV Condor': '2025-04-01', 'PLB Heron': '2025-04-01', 'DSV Shearwater': '2025-03-01' };
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const W = (iso) => `${iso.slice(8)} ${MON[+iso.slice(5, 7) - 1]} ${iso.slice(2, 4)}`, pad = (n) => String(n).padStart(3, '0');
const names = {
  DPR: (v, i) => { const d = addDays(START[v], i >> 1); return `01 DPR/OPB-CA-${v.split(' ')[1].slice(0, 3).toUpperCase()}-DPR-${pad((i >> 1) + 1)}_${W(d)}.${i % 2 ? 'pdf' : 'xlsx'}`; },
  MOM: (v, i) => `02 MOM/MOM-${v.split(' ')[1].slice(0, 3).toUpperCase()}-${pad(i + 1)}-${W(addDays(START[v], i + (v === 'DSV Petrel' && i >= 63 ? 31 : 0)))}_R0.docx`,
  POB: (v, i) => `03 POB/${v.split(' ')[1].slice(0, 3).toUpperCase()}-POB-${addDays(START[v], i)}.xlsx`,
  SM: (v, i) => `04 Site Memo/SM-${pad(i + 1)} memo ${W(addDays(START[v], i))}.pdf`,
  RFI: (v, i) => `05 RFI/RFI ${pad(i + 1)} ${W(addDays(START[v], i))}.pdf`,
  CoA: (v, i) => `06 MWS/COA-PF-${pad(i + 1)} certificate ${W(addDays(START[v], i))}.pdf`,
  HO: (v, i) => `07 Handover/PC-${pad(i + 1)} Handover Certificate ${W(addDays(START[v], i))}.pdf`,
  PP: (v, i) => `08 Passage/Passage plan ${pad(i + 1)} ${W(addDays(START[v], i))}.pdf`,
  Punch: (v, i) => `09 Punch/Punch list ${pad(i + 1)} ${W(addDays(START[v], i))}.pdf`,
  Video: (v, i) => `11 Video/${addDays(START[v], i % 100)}/Dive ${i}.mp4`,
  Subcon: (v, i) => `vsubcon/ROV daily log ${i} (${addDays(START[v], i % 200)}).pdf`,
  Unknown: (v, i) => `misc/scan_${i}.pdf`,
};
const KINDS = Object.keys(names);
const folders = Object.entries(ALLOC).map(([vessel, [pkg, ...n]]) => ({ vessel, pkg, files: KINDS.flatMap((k, j) => Array.from({ length: n[j] }, (_, i) => vessel + '/' + names[k](vessel, i))) }));
folders.find(f => f.vessel === 'DSV Petrel').files.push('DSV Petrel/03 POB/crew passport scans 08 NOV 25.pdf');
// probes: image-only scans per vessel (on DPR PDFs where a native twin exists, or on memos where none does) and DPR signatures
const probes = {};
const scanOn = (v, n, kind) => { const f = folders.find(x => x.vessel === v).files.filter(p => kind === 'DPR' ? /DPR.*\.pdf$/.test(p) : /04 Site Memo/.test(p)); for (let i = 0; i < n; i++) probes[f[i]] = { layer: 'image' }; };
scanOn('PLB Heron', 150, 'DPR'); scanOn('PLB Kestrel', 26, 'SM'); scanOn('DSV Petrel', 17, 'DPR'); scanOn('HLV Aurora', 34, 'SM'); scanOn('HLV Aurora', 4, 'DPR');
scanOn('HLV Condor', 124, 'DPR'); scanOn('DSV Shearwater', 52, 'SM');
for (const p of folders.find(f => f.vessel === 'PLB Heron').files.filter(q => /Site Memo|RFI|MWS|Handover|Passage|Punch/.test(q)).slice(0, 140)) probes[p] = { layer: 'image' };

// --- XLG-100 / 101
const I = inbox(folders, { probes });
ok(I.files.length === 9032 && I.vessels.map(v => v.files).join(' ') === '2140 1580 352 1260 2940 760', `6 folders list ${I.files.length} files read in place`);
ok(I.excluded.length === 1 && !I.files.some(f => /passport/.test(f.path)), 'the passport scan file is listed as excluded');
ok(I.typed === 9018 && I.unknown.length === 14, `${I.typed} of ${I.files.length} files get a type and a report day, ${I.unknown.length} for a person`);
const want = { DPR: 1642, MOM: 1108, POB: 236, 'Site memo': 412, RFI: 61, 'MWS CoA': 178, Handover: 309, 'Passage plan': 64, 'Punch list': 83, Video: 1120, 'Subcon / inputs': 3805, Unknown: 14 };
ok(Object.entries(want).every(([c, n]) => I.classes[c] === n), 'classified: ' + Object.entries(I.classes).map(([c, n]) => c + ' ' + n).join(', '));

// --- XLG-102 / 103 lifecycle and twins
const kes = [
  { vessel: 'PLB Kestrel', pkg: 'P1', files: ['OPB-CA-PFBB-PL-DPR-052_23 NOV 25.xlsx', 'OPB-CA-PFBB-PL-DPR-052_23 NOV 25_Signed.pdf', 'OPB-CA-PFBB-PL-DPR-073-14 DEC 25.pdf', 'OPB-CA-PFBB-PL-DPR-073-14 DEC 25.xlsx'] },
  { vessel: 'HLV Aurora', pkg: 'P1', files: ['OPB-CA-PFBB-HLV-DPR-051 10-Dec-25 R0.xlsm', 'OPB-CA-PFBB-HLV-DPR-051 10-Dec-25 R1.xlsm', 'OPB-CA-PFBB-HLV-DPR-051 10-Dec-25 R3.xlsm', 'OPB-CA-PFBB-HLV-DPR-051 10-Dec-25 R3_KT.pdf'] },
  { vessel: 'PLB Heron', pkg: 'P3', files: ['250612 OPB-CA-PFCC-PL-DPR-0060.PDF', '250612 OPB-CA-PFCC-PL-DPR-0060.xlsx', 'C-0002-PFCC-HRN-DPR-060-250612.xlsx'] },
];
const sig = (name, when) => ({ name, when });
const P2 = { 'OPB-CA-PFBB-PL-DPR-052_23 NOV 25_Signed.pdf': { layer: 'text', signatures: [sig('Planner', '2025-11-24T10:05+06:30'), sig('OCM', '2025-11-24T13:22+08:00'), sig('CSR (Op. B)', '2025-11-25T09:41+07:00')] },
  'OPB-CA-PFBB-PL-DPR-073-14 DEC 25.pdf': { layer: 'text', signatures: [sig('Planner'), sig('OCM'), sig('CSR (Op. B)')] }, '250612 OPB-CA-PFCC-PL-DPR-0060.PDF': { layer: 'image' } };
const K = inbox(kes, { probes: P2 }), RK = records(K.files);
const rec = (v, no) => RK.find(r => r.vessel === v && +r.no === no);
const r52 = rec('PLB Kestrel', 52), r73 = rec('PLB Kestrel', 73), r51 = rec('HLV Aurora', 51), r60 = RK.filter(r => r.vessel === 'PLB Heron');
ok(r52.files.length === 2 && r52.native.ext === 'xlsx', 'DPR-052 xlsx + pdf show as one record, native first');
const L52 = lifecycle(r52), L73 = lifecycle(r73), L51 = lifecycle(r51);
ok(L73.states['OPB-CA-PFBB-PL-DPR-073-14 DEC 25.pdf'] === 'Signed', 'Kestrel DPR-073 shows Signed without the suffix');
ok(L52.events.map(e => e.state).join(',') === 'R0,Signed 1/3,Signed 2/3,Signed 3/3,Final' && L52.events[1].at === '2025-11-24T10:05+06:30', 'DPR-052 lifecycle R0, 3 signatures with their UTC offsets, Final');
ok(L51.states['OPB-CA-PFBB-HLV-DPR-051 10-Dec-25 R0.xlsm'] === 'Superseded' && L51.states['OPB-CA-PFBB-HLV-DPR-051 10-Dec-25 R1.xlsm'] === 'Superseded' && L51.states['OPB-CA-PFBB-HLV-DPR-051 10-Dec-25 R3.xlsm'] === 'Native source', 'Aurora DPR-051 R0 / R1 superseded by R3');
ok(r60.length === 1 && r60[0].files.length === 3 && r60[0].twins === 2, 'Heron 12 Jun is one day (0060 = 060), with 2 native twins for review');

// --- XLG-104 scans and gaps
const S = scans(I.files, records(I.files));
ok(S['PLB Heron'].scans === 290 && S['HLV Condor'].scans === 124 && S['PLB Kestrel'].scans === 26 && S['DSV Shearwater'].scans === 52 && S['HLV Aurora'].scans === 38 && S['DSV Petrel'].scans === 17, 'scan table: Heron 290, Condor 124, Kestrel 26, Aurora 38, Petrel 17, Shearwater 52');
ok(S['PLB Heron'].ocr === 140 && S['PLB Heron'].twin === 150 && S['PLB Kestrel'].ocr === 26 && S['DSV Petrel'].ocr === 0, 'scans with a native twin need no OCR; Kestrel 26 need it');
const gap = missingDays(records(I.files), 'DSV Petrel', 'MOM', '2026-01-01', '2026-01-31');
ok(gap.length === 31, `Petrel January MOMs show as ${gap.length} days missing`);

console.log(`\nfield inbox: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
