// XLG-105..108 PDFcraft extract (src/io/fieldPdf.js), board 47. Synthetic PDFs built here (scripts/xlg-field-synth.mjs pdf): the Kestrel
// DPR-052 page 1 as positional words, DPR-073 signed three times without "_Signed" in its name, DPR-001_Comment with 6 client comments,
// image-only scans. The signatures are real byte ranges with a SHA-256 messageDigest, so a changed byte breaks them.
import { probeLayer, readSignatures, readPdf, anchorMap, crossCheck, grade, ocrPlan } from '../src/io/fieldPdf.js';
import { pdf } from './xlg-field-synth.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };

// --- DPR-052 page 1
const W = [];
const at = (s, x, y) => W.push([s, x, y]);
at('DAILY PROGRESS REPORT - PIPELAY', 200, 820); at('OPERATOR B', 30, 820); at('CONTRACTOR A', 500, 820);
[['FILE NO.', 'OPB-CA-PFBB-PL-DPR-052'], ['DATE', '23-Nov-2025'], ['VESSEL', 'PLB KESTREL'], ['MODE', 'PIPELAY (S-LAY)'], ['CLIENT', 'OPERATOR B'], ['LOCATION', 'PFBB · SL-02, PB-02 TO PB-04'], ['WATER DEPTH', '64 M']]
  .forEach(([l, v], i) => { at(l, 30, 790 - i * 12); at(v, 130, 790 - i * 12); });
at('01. POSITION AND WEATHER REPORTS:', 30, 690);
const WX = { LATITUDE: ['07°41.22N', '07°41.30N', '07°41.37N', '07°41.46N'], LONGITUDE: ['102°18.64E', '102°18.70E', '102°18.77E', '102°18.85E'], WIND: ['NE/ 14-18KNOT', 'NE/ 16KNOT', 'ENE/ 15-20KNOT', 'NE/ 14KNOT'],
  SEA: ['MODERATE /1.2m', 'MODERATE /1.3m', 'MODERATE /1.4m', 'SLIGHT /0.9m'], WEATHER: ['FINE', 'FINE', 'CLOUDY', 'FINE'], VISIBILITY: ['8 NM', '8 NM', '6 NM', '8 NM'] };
const HX = [150, 240, 330, 420];
['0600HRS', '1200HRS', '1800HRS', '2400HRS'].forEach((h, i) => at(h, HX[i], 676));
Object.entries(WX).forEach(([l, vs], r) => { at(l, 30, 664 - r * 12); vs.forEach((v, i) => at(v, HX[i] + (i === 2 ? 6 : -3), 664 - r * 12)); });
at('2.1. HSE STATISTICS:', 30, 580); at('DESCRIPTION', 30, 568); ['TODAY', 'PREVIOUS', 'ACCUMULATIVE'].forEach((h, i) => at(h, 150 + i * 90, 568));
[['LTI', 0, 0, 0], ['RWDC', 0, 0, 0], ['MTC', 0, 0, 0], ['FAC', 0, 1, 1], ['NMI', 0, 3, 3], ['HRC', 1, 12, 13], ['DAYS WITHOUT LTI', '', '', 52]].forEach(([l, ...v], r) => { at(l, 30, 556 - r * 12); v.forEach((x, i) => x !== '' && at(String(x), 150 + i * 90, 556 - r * 12)); });
at('03. PROGRESS NARRATIVE', 30, 460); at('FROM', 30, 448); at('TO', 70, 448); at('D/T', 520, 448);
[['00:00', '05:00', 'Continued S-lay on SL-02, joints #955 to #968 laid', ''], ['05:00', '07:30', 'Welding repair on joint #969 at station 1', '2.5'], ['07:30', '12:00', 'Resumed lay, joints #969 to #982 laid', ''],
  ['12:00', '12:30', 'AHT Tern ran anchor No.6 to new position', ''], ['12:30', '24:00', 'Continued S-lay, joints #983 to #1012 laid', '']].forEach(([a, b, t, d], r) => { at(a, 30, 436 - r * 12); at(b, 70, 436 - r * 12); at(t, 110, 436 - r * 12); if (d) at(d, 520, 436 - r * 12); });
at('03.1 PIPELAY PRODUCTION TABLE', 30, 360); ['NIGHT', 'DAY', 'TOTAL', 'TO DATE', 'PROJECT TO LAY'].forEach((h, i) => at(h, 150 + i * 80, 348));
[['JOINTS', '27', '31', '58', '1,012', '1,070'], ['LENGTH (M)', '329.4', '378.2', '707.6', '12,346.4', '13,054'], ['REPAIRS', '0', '1', '1', '19'], ['PROD. HOURS', '', '', '21.5', '421.0']]
  .forEach(([l, ...v], r) => { at(l, 30, 336 - r * 12); v.forEach((x, i) => x && at(x, 150 + i * 80, 336 - r * 12)); });
at('REMARKS', 30, 270);
const PROFILE = {
  anchors: ['DAILY PROGRESS REPORT - PIPELAY', 'OPERATOR B', 'FILE NO.', 'DATE', 'VESSEL', 'MODE', 'CLIENT', 'LOCATION', 'WATER DEPTH', '01. POSITION AND WEATHER REPORTS:', '0600HRS', '1200HRS', '1800HRS', '2400HRS',
    ...Object.keys(WX), '2.1. HSE STATISTICS:', 'DESCRIPTION', 'TODAY', 'PREVIOUS', 'ACCUMULATIVE', 'LTI', 'RWDC', 'MTC', 'FAC', 'NMI', 'HRC', 'DAYS WITHOUT LTI', '03. PROGRESS NARRATIVE', 'FROM', 'TO', 'D/T',
    '03.1 PIPELAY PRODUCTION TABLE', 'NIGHT', 'DAY', 'TOTAL', 'TO DATE', 'PROJECT TO LAY', 'JOINTS', 'LENGTH (M)', 'REPAIRS', 'PROD. HOURS'],
  right: { no: 'FILE NO.', date: 'DATE', vessel: 'VESSEL', mode: 'MODE', depth: 'WATER DEPTH' },
  table: { headers: ['0600HRS', '1200HRS', '1800HRS', '2400HRS'], rows: Object.keys(WX) },
  timelog: '03. PROGRESS NARRATIVE',
};
const dpr052 = await pdf({ pages: [{ words: W }], signatures: [{ name: 'Planner, Contractor A', when: '2025-11-24T10:05+06:30' }] });
const R = await readPdf(dpr052), words = R.pages[0].words;
const A = anchorMap(words, PROFILE);
ok(A.anchors.length === 46 && A.missing.length === 0, `DPR-052 page 1 shows ${A.anchors.length} anchors, ${A.missing.length} missing`);
ok(Object.values(A.columns).join(',') === HX.join(',') && A.values.WIND.join('|') === WX.WIND.join('|') && A.values.SEA[3] === 'SLIGHT /0.9m', 'the 4 weather columns read by x (a value set off by 6 pt still lands in its column)');
ok(A.values.no === 'OPB-CA-PFBB-PL-DPR-052' && A.values.depth === '64 M' && A.values.timelog.length === 5 && A.values.timelog[1].from === '05:00' && A.values.timelog[4].to === '24:00', 'header values to the right of their labels, the time log by its hh:mm pairs');
ok(anchorMap(words, { anchors: ['FILE NO.', 'SIGNATURE BLOCK'] }).missing.join() === 'SIGNATURE BLOCK', 'a missing anchor is listed');

// --- XLG-106 confidence and cross-check
const twin = {}, fromPdf = {};
for (let i = 0; i < 412; i++) { twin['v' + i] = String(i * 1.5); fromPdf['v' + i] = String(i * 1.5); }
twin.lengthToday = '707.56'; fromPdf.lengthToday = '707.6'; twin.seaHs = '1.35'; fromPdf.seaHs = '1.4';
const X = crossCheck(fromPdf, twin);
ok(X.total === 414 && X.equal === 412 && X.rounding === 2 && X.differ === 0, `${X.equal} of ${X.total} values equal to the workbook, ${X.rounding} differ by rounding`);
const FIELDS = [['Report no.'], ['Report day'], ['Vessel'], ['Mode'], ['Water depth'], ['Weather x 4', { drift: true }], ['HSE 2.1'], ['Time log'], ['Joints today'], ['Length today', { rounding: true }], ['Repairs to date'], ['Sign-off']]
  .map(([f, o = {}]) => ({ field: f, grade: grade({ source: 'twin', ...o }) }));
ok(FIELDS.length === 12 && FIELDS.filter(f => f.grade === 'B').map(f => f.field).join(', ') === 'Weather x 4, Length today', '12 fields, 2 amber (B): weather format drift and length rounding');
ok(grade({ source: 'ocr' }) === 'C' && grade({ source: 'file name' }) === 'B', 'OCR is C, a file-name value is B');

// --- XLG-107 signatures and comments
const dpr073 = await pdf({ pages: [{ words: [['DAILY PROGRESS REPORT', 50, 800]] }], signatures: [
  { name: 'Zed Quorra', when: '2025-12-15T10:05+06:30' }, { name: 'Yvo Pell', when: '2025-12-15T13:22+08:00' }, { name: 'Uma Rask', when: '2025-12-16T09:41+07:00' }] });
const S = await readSignatures(dpr073);
ok(S.signatures.length === 3 && S.signatures.every(s => s.intact) && S.unchangedSinceLast, 'DPR-073 (no suffix) shows 3 valid signatures, unchanged since the last');
ok(S.signatures.map(s => s.field + ' ' + s.when).join('; ') === 'Signature1 2025-12-15T10:05+06:30; Signature2 2025-12-15T13:22+08:00; Signature3 2025-12-16T09:41+07:00', 'signing time with the UTC offset as signed');
ok(!/Zed Quorra|Yvo Pell|Uma Rask/.test(JSON.stringify(S)), 'the signer name (a person) is never read');
const bad = new Uint8Array(dpr073); bad[40] ^= 1;
const S2 = await readSignatures(bad);
ok(S2.signatures.every(s => !s.intact), 'a changed byte inside the signed ranges breaks every signature');
const S3 = await readSignatures(new Uint8Array([...dpr073, ...new TextEncoder().encode('\n% added later\n')]));
ok(S3.signatures.every(s => s.intact) && !S3.unchangedSinceLast, 'bytes added after the last signature: still intact, not unchanged since the last');
const dpr001 = await pdf({ pages: [{ words: [['DAILY PROGRESS REPORT', 50, 800]], annots: Array.from({ length: 4 }, (_, i) => ({ author: 'Zed Quorra', text: 'Comment ' + (i + 1) })) }, { words: [['page 2', 50, 800]], annots: [{ author: 'Yvo Pell', text: 'Hs at 1800 reads 1.4 m' }, { author: 'Uma Rask', text: 'Check joint count' }] }] });
const C = (await readPdf(dpr001)).comments;
ok(C.length === 6 && C[4].page === 2 && C[4].text === 'Hs at 1800 reads 1.4 m' && !/Zed Quorra|Yvo Pell|Uma Rask/.test(JSON.stringify(C)), 'DPR-001_Comment shows 6 comments with page; the author name is never read');

// --- XLG-108 layers and OCR plan
const scan = await pdf({ pages: [{ image: true }] }), mixed = await pdf({ pages: [{ image: true, words: [['RFI', 50, 800]] }] });
ok(probeLayer(dpr052) === 'text' && probeLayer(scan) === 'image' && probeLayer(mixed) === 'mixed', 'text / image / mixed layer from the file');
const sm = ocrPlan({ name: 'KES-SM-004 SL-03 initiation checklist.pdf', pages: [{ ink: 0.06, sigBoxes: 1 }, { ink: 0.05, sigBoxes: 1 }, { ink: 0.0004 }], zones: ['SL-03', 'KP start', 'KP end', 'Initiation time', 'Water depth', 'Checked by role', 'Date'].map(f => ({ field: f, page: 2 })) });
ok(sm.mode === 'ocr' && sm.review.length === 7 && sm.review.every(r => r.needsConfirmation && r.value === null) && sm.dropped === 1 && sm.signatures === 2, 'KES-SM-004 sends 7 flagged values, 1 blank page dropped, 2 wet signatures boxed only');
const coa = ocrPlan({ name: 'CoA-SV-0417-C2974 SL-03 pipeline initiation.pdf', pages: [{ ink: 0.05, sigBoxes: 1 }] });
ok(coa.review.length === 1 && coa.review[0].value === 'C2974' && coa.review[0].source === 'file name', 'C2974 sends 1 value read from its file name');
ok(ocrPlan({ name: '250612 OPB-CA-PFCC-PL-DPR-0060.PDF', twin: true, zones: ['x'] }).mode === 'twin', 'a scan with a native twin is never OCRed');
let refused = 0;
for (const b of [new Uint8Array([1, 2, 3, 4]), { length: 60 * 1048576, 0: 0x25 }]) { try { probeLayer(b); } catch { refused++; } }
ok(refused === 2, 'a file that is not a PDF or is too large is refused');

console.log(`\nfield pdf: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
