// XLG-108 OCR of image-only scans (src/io/fieldPdf.js ocrScan / inkOf, fieldView readField): synthetic RGBA pages and a stand-in
// reader, so no OCR engine runs here. Values go to Review flagged, blank pages are dropped, signature zones are measured for ink only,
// the CoA number comes from the file name, a native twin skips OCR, and an engine that cannot load gives a visible warning.
import { ocrScan, inkOf, rectOf, zonesFor, BLANK_INK, SIG_INK, OcrUnavailable } from '../src/io/fieldPdf.js';
import { readField, twinsOf } from '../src/workspace/logic/fieldView.js';
import { pdf } from './xlg-field-synth.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };

// a 100 x 100 white page with dark boxes [x, y, w, h] in pixels
const page = (boxes = []) => {
  const w = 100, h = 100, rgba = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x0, y0, bw, bh] of boxes) for (let y = y0; y < y0 + bh; y++) for (let x = x0; x < x0 + bw; x++) rgba.set([20, 20, 20, 255], (y * w + x) * 4);
  return { width: w, height: h, rgba, image: 'img' };
};

// --- inkOf / rectOf / zonesFor, hand-computed
const p1 = page([[0, 0, 10, 10]]);
ok(inkOf(p1.rgba, 100, 100) === 0.01, 'a 10 x 10 dark box on a 100 x 100 page is 1 % ink');
ok(inkOf(p1.rgba, 100, 100, { left: 0, top: 0, width: 20, height: 20 }) === 0.25 && inkOf(p1.rgba, 100, 100, { left: 50, top: 50, width: 10, height: 10 }) === 0, 'ink inside a rect: 100 of 400 pixels, none in an empty corner');
ok(inkOf(p1.rgba, 100, 100, { left: 95, top: 95, width: 20, height: 20 }) === 0, 'a rect past the page edge is clipped');
const r = rectOf([0.5, 0.25, 0.2, 0.1], 200, 400);
ok(r.left === 100 && r.top === 100 && r.width === 40 && r.height === 40, 'a zone box in page fractions becomes pixels');
ok(zonesFor(2).length === 2 && zonesFor(2)[1].page === 2 && zonesFor(1, [{ field: 'x', page: 1 }])[0].field === 'x', 'no zone map: one text zone per page; a map is used as given');
ok(BLANK_INK === 0.002 && SIG_INK === 0.01, 'blank under 0.2 % ink, a signature from 1 % ink in its box');

// --- ocrScan with a stand-in render and reader
const calls = [];
let closed = 0;
const reader = async () => ({ read: async (img, rect) => { calls.push(rect); return { text: ' KP  12.345 \n', confidence: 71.6 }; }, close: () => { closed++; } });
const shots = [page([[10, 10, 30, 5]]), page(), page([[60, 80, 20, 10]])];
const zones = [
  { field: 'KP start', page: 1, box: [0, 0, 0.5, 0.5] },
  { field: 'Checked by', page: 3, box: [0.5, 0.7, 0.5, 0.3], kind: 'signature' },
  { field: 'Witness', page: 3, box: [0, 0, 0.3, 0.3], kind: 'signature' },
  { field: 'Remarks', page: 2, box: [0, 0, 1, 1] },
];
const S = await ocrScan(await pdf({ pages: [{ image: true }] }), { name: 'Checklist 0007 initiation.pdf', zones, render: async () => shots, reader });
ok(S.mode === 'ocr' && S.pages === 3 && S.dropped === 1, '3 pages read, the blank second page dropped');
ok(S.review.length === 1 && S.review[0].field === 'KP start' && S.review[0].value === 'KP 12.345' && S.review[0].confidence === 72 && S.review[0].needsConfirmation && S.review[0].source === 'ocr', 'the text zone is read, cleaned and sent to Review flagged with its confidence');
ok(calls.length === 1 && calls[0].width === 50 && calls[0].height === 50, 'only the text zone on an inked page goes to the reader, with its pixel rect');
ok(S.signatures === 1 && !S.review.some(x => /Checked|Witness/.test(x.field)), 'the inked signature box counts (200 of 1,500 px), the empty one does not; neither is read');
ok(closed === 1, 'the reader is closed after the scan');

const C = await ocrScan(new Uint8Array(await pdf({ pages: [{ image: true }] })), { name: 'CoA-77 C12345 pipeline.pdf', render: async () => [page([[0, 0, 50, 50]])], reader });
ok(C.review.length === 2 && C.review[1].field === 'CoA number' && C.review[1].value === 'C12345' && C.review[1].source === 'file name', 'the CoA number comes from the file name, next to the page text');
const B = await ocrScan(await pdf({ pages: [{ image: true }] }), { name: 'blank.pdf', render: async () => [page()], reader: async () => { throw new Error('must not load'); } });
ok(B.dropped === 1 && B.review.length === 0, 'an all-blank scan never loads the reader');
let shut = 0, threw = false;
try { await ocrScan(await pdf({ pages: [{ image: true }] }), { name: 'x.pdf', render: async () => [page([[0, 0, 50, 50]])], reader: async () => ({ read: async () => { throw new Error('boom'); }, close: () => { shut++; } }) }); } catch { threw = true; }
ok(threw && shut === 1, 'a reader that fails mid-scan is still closed');

// --- readField: twin, OCR values to Review, a visible warning when OCR cannot run
const scan = await pdf({ pages: [{ image: true }] });
const ocr = { render: async () => [page([[0, 0, 50, 50]])], reader };
const R = await readField('250612 DPR-0060.pdf', scan, { vessel: 'PLB Test', ocr });
ok(R.warnings.length === 0 && R.findings.length === 1 && R.findings[0].queue === 'OCR values' && R.findings[0].a.value === 'KP 12.345' && R.findings[0].a.ocr, 'readField puts the OCR value in the OCR values queue');
ok(R.summary.some(([k, v]) => k === 'Read' && /OCR/.test(v)), 'the summary says the values were read by OCR');
const T = await readField('250612 DPR-0060.pdf', scan, { twin: '250612 DPR-0060.xlsx', ocr: { render: async () => { throw new Error('must not render'); } } });
ok(T.warnings.length === 0 && T.findings.length === 0 && T.summary.some(([k, v]) => k === 'Read' && v.includes('250612 DPR-0060.xlsx')), 'a scan with a native twin is not OCRed; the summary names the twin');
const U = await readField('250612 DPR-0060.pdf', scan, { ocr: { render: async () => [page([[0, 0, 50, 50]])], reader: async () => { throw new OcrUnavailable('language data could not load'); } } });
ok(U.warnings.length === 1 && /OCR could not run: language data could not load/.test(U.warnings[0]) && U.findings.length === 1 && U.findings[0].a.value === null, 'OCR that cannot load: a visible warning, the import goes on with an empty value for Review');
const N = await readField('250612 DPR-0060.pdf', scan);
ok(N.warnings.length === 1 && /browser only/.test(N.warnings[0]), 'outside the browser OCR does not run and says so');

const tw = twinsOf(['a/Report 01.pdf', 'a/Report 01.xlsx', 'b.pdf', 'c.docx', 'C.PDF']);
ok(tw.size === 2 && tw.get('a/Report 01.pdf') === 'a/Report 01.xlsx' && tw.get('C.PDF') === 'c.docx' && !tw.has('b.pdf'), 'twins by file stem in the same batch, any case');

console.log(`\nfield ocr: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
