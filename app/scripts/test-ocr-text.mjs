// OCR-01: a scanned PDF is read in the Home chat (io/fieldPdf.js ocrText behind io/pdfText.js pdfToText, agent/contextRead.js readDocument),
// the engine files are self-hosted from one pin (scripts/ocr.pin.json, scripts/ocr-assets.mjs) and the worker gets its own content policy.
// Stand-in render and reader only: no browser, no network. Run: node scripts/test-ocr-text.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ocrText, OcrUnavailable, ocrPaths, despeckle, inkOf } from '../src/io/fieldPdf.js';
import { pdfToText } from '../src/io/pdfText.js';
import { readDocument, readContextFile } from '../src/agent/contextRead.js';
import { refsNote, docsBlock } from '../src/agent/docsBlock.js';
import { contextTurn } from '../src/agent/contextAnswer.js';
import * as A from './ocr-assets.mjs';
import * as S from '../../deploy/serve.mjs';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

function makePdf(pages) { // one text line per page; '' = a page with no text layer
  const objs = [], kids = [];
  const add = (s) => { objs.push(s); return objs.length; };
  add(''); add('');
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (const line of pages) {
    const stream = line ? `BT /F1 12 Tf 50 750 Td (${line}) Tj ET` : '';
    const c = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${c} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`));
  }
  objs[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return new TextEncoder().encode(out);
}
const page = (dark) => { // 100 x 100 white page; dark = a 10 x 10 black box
  const rgba = new Uint8ClampedArray(100 * 100 * 4).fill(255);
  if (dark) for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) { const i = (y * 100 + x) * 4; rgba[i] = rgba[i + 1] = rgba[i + 2] = 0; }
  return { width: 100, height: 100, rgba, image: { dark } };
};
const scan = makePdf(['', '', '']);
const words = ['Notice of delay dated 3 February 2025.\nReply within 14 days.', 'Late access to  Area B.'], conf = [92.4, 61];
let closed = 0, reads = 0;
// a cleaned-up page (the despeckle retry of a weak page) arrives as { rgba }: here it reads no better, so the first reading stands
const reader = async () => ({ read: async (image) => (image.rgba ? { text: '', confidence: 0 } : { text: words[reads], confidence: conf[reads++] }), close: () => { closed++; } });
const render = async () => [page(true), page(false), page(true)];
const ocr = (b) => { reads = 0; return ocrText(b, { render, reader }); };

console.log('ocrText: page text with markers, blank pages skipped, confidence kept');
const T = await ocr(scan);
eq(T.text, '[page 1] Notice of delay dated 3 February 2025.\nReply within 14 days.\n[page 3] Late access to Area B.', 'one "[page N]" block per page with ink; printed lines stay lines, spaces inside a line are folded');
eq([T.pages, reads, closed, T.truncated], [3, 2, 1, false], '3 pages, the blank one never sent to the engine, the engine closed once');
eq(T.ocr, { confidence: 77, lowPages: [3] }, 'mean confidence 77 %, page 3 (61 %) is under the 70 % line');
reads = 0;
ok((await ocrText(scan, { render, reader, maxChars: 30 })).truncated, 'a long scan is cut at the character budget and says so');
let msg = ''; try { await ocrText(scan, { render: async () => [page(false)], reader }); } catch (e) { msg = e.message; }
ok(/no readable text/.test(msg), 'a blank scan is refused with the reason: ' + msg);
const faint = page(false); for (let i = 0; i < 400; i += 4) faint.rgba[i] = faint.rgba[i + 1] = faint.rgba[i + 2] = 138; // 100 grey pixels (1 %), lighter than mid-grey
reads = 0;
ok(/^\[page 1\] Notice/.test((await ocrText(scan, { render: async () => [faint], reader })).text), 'a faint grey page (a weak photocopy) is read, not dropped as blank');
console.log('a weak page is cleaned of speckle and read again');
const sp = page(true); for (const [x, y] of [[50, 50], [51, 50], [50, 51], [51, 51], [80, 20]]) { const i = (y * 100 + x) * 4; sp.rgba[i] = sp.rgba[i + 1] = sp.rgba[i + 2] = 0; } // a 2 x 2 speck and a single dot
const cleaned = despeckle(sp.rgba, 100, 100);
eq([Math.round(inkOf(sp.rgba, 100, 100) * 10000), Math.round(inkOf(cleaned, 100, 100) * 10000)], [105, 96], 'the speck and the dot go (105 -> 96 dark pixels: the 10 x 10 box keeps all but its 4 corners)');
ok(sp.rgba[(50 * 100 + 50) * 4] === 0 && cleaned.length === sp.rgba.length, 'the page itself is not changed; the cleaned copy has the same size');
let seen = [];
const twice = async () => ({ read: async (image) => { seen.push(image.rgba ? 'cleaned' : 'raw'); return image.rgba ? { text: 'Retention 5% released', confidence: 88 } : { text: 'Retenti0n 5% re1eased ;.', confidence: 52 }; }, close: () => {} });
const W = await ocrText(scan, { render: async () => [sp], reader: twice });
eq([seen, W.text, W.ocr], [['raw', 'cleaned'], '[page 1] Retention 5% released', { confidence: 88, lowPages: [] }], 'under 70 % the cleaned page is read too, and the more confident reading is kept');
seen = [];
await ocrText(scan, { render: async () => [sp], reader: async () => ({ read: async (image) => { seen.push(image.rgba ? 'cleaned' : 'raw'); return { text: 'ok', confidence: 91 }; }, close: () => {} }) });
eq(seen, ['raw'], 'a page that reads well is read once');
msg = null; try { await ocrText(scan, { render, reader: async () => { throw new OcrUnavailable('engine files missing'); } }); } catch (e) { msg = e; }
ok(msg instanceof OcrUnavailable, 'an engine that cannot load is OcrUnavailable');

console.log('pdfToText: the text layer first, OCR only for a scan');
const viaOcr = await pdfToText(scan, { ocr });
ok(viaOcr.pages === 3 && /^\[page 1\] Notice of delay/.test(viaOcr.text) && viaOcr.ocr.confidence === 77, 'a PDF with no text layer goes to OCR and says how sure it is');
const typed = await pdfToText(makePdf(['Typed letter']), { ocr: async () => { throw new Error('must not run'); } });
ok(/Typed letter/.test(typed.text) && !typed.ocr, 'a PDF with a text layer never reaches OCR');
msg = ''; try { await pdfToText(scan); } catch (e) { msg = e.message; }
ok(/no text layer/.test(msg) && /browser/.test(msg), 'outside a browser a scan is refused, and the reason says where OCR runs: ' + msg);
msg = ''; try { await pdfToText(scan, { ocr: async () => { throw new OcrUnavailable('engine files missing'); } }); } catch (e) { msg = e.message; }
ok(/no text layer/.test(msg) && /engine files missing/.test(msg), 'OCR that cannot load: the refusal carries its reason: ' + msg);

console.log('Home chat: the scan is a document reference that says it was read by OCR');
const D = await readDocument(scan, 'notice-scan.pdf', { ocr });
ok(D.ok && D.ocr.confidence === 77 && D.facts.dated.iso === '2025-02-03' && D.facts.periods.find(p => p.n === 14).due.iso === '2025-02-17', 'the rules read the letter date and the 14-day limit from OCR text');
const C = await readContextFile(scan, 'notice-scan.pdf', { ocr });
ok(C.ok && C.ref.kind === 'document' && C.ref.ocr.confidence === 77, 'the chat reference carries the OCR confidence');
eq(refsNote([C.ref]), 'Read as context with this question, not the open schedule: **notice-scan.pdf** (document, a scan read by OCR at about 77% confidence; check figures against the page). Ask about them by name.', 'the note under a rules answer says it is OCR');
ok(/a scan read by OCR at about 77% confidence; low on page 3/.test(docsBlock([C.ref])), 'the model is told the text is OCR and which page is weak');
ok(!/OCR/.test(refsNote([{ name: 'l.pdf', kind: 'document' }])) && !/OCR/.test(docsBlock([{ name: 'l.pdf', kind: 'document', text: 'x' }])), 'a typed document says nothing about OCR');
ok(/notice-scan\.pdf.* PDF, 3 pages, a scan read by OCR at about 77% confidence \(check figures against the page; low on page 3\)/.test(contextTurn({ msg: 'What does this letter ask of us and by when?', refs: [C.ref], project: { activities: [] }, events: [] }).reply.text), 'the answer about the letter says it is OCR, how sure, and the weak page');
const R = await readDocument(scan, 'notice-scan.pdf');
ok(!R.ok && /Copy its text into the chat instead/.test(R.reason), 'without OCR the refusal still names the way that works');

console.log('the engine files come from this origin, from one pin');
eq(ocrPaths('/'), { workerPath: '/ocr/worker.min.js', corePath: '/ocr/', langPath: '/ocr/', workerBlobURL: false, gzip: true }, 'worker, core and language data under /ocr/, no CDN, no blob worker');
eq(ocrPaths('/app/').langPath, '/app/ocr/', 'a sub-path deploy keeps its base');
const pin = A.readPin(), dep = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).dependencies;
eq([pin.engine.version, pin.licence], [dep['tesseract.js'], 'Apache-2.0'], 'the pin names the installed engine version and its licence');
ok(/^sha512-/.test(pin.lang.integrity) && /^\d+\.\d+\.\d+$/.test(pin.lang.version) && /eng\.traineddata\.gz$/.test(pin.lang.file), 'the language data is pinned by version and integrity hash');
for (const bad of [{}, { ...pin, lang: { ...pin.lang, integrity: 'x' } }, { ...pin, engine: { name: 'other', version: '1.0.0' } }, { ...pin, watch: undefined }]) { assert.throws(() => A.validatePin(bad)); n++; }
for (const f of ['worker.min.js', 'tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js', 'eng.traineddata.gz', 'LICENSE', 'ocr.build.json']) ok(A.allowedFile(f), f + ' is allowed');
for (const f of ['tesseract-core.wasm', 'deu.traineddata.gz', 'sub/worker.min.js', '../x.js']) ok(!A.allowedFile(f), f + ' is refused');
ok(!A.checkOutput('/nonexistent/ocr', pin).ok, 'a missing output is reported, not assumed');

console.log('deploy: the OCR worker has its own policy');
const pagePolicy = "default-src 'self'";
ok(S.cspFor('/ocr/worker.min.js', '.js', pagePolicy) === S.OCR_WORKER_CSP && /'wasm-unsafe-eval'/.test(S.OCR_WORKER_CSP) && !/https:/.test(S.OCR_WORKER_CSP), 'the worker may compile wasm and reach this origin only');
ok(S.cspFor('/ocr/tesseract-core-lstm.wasm.js', '.js', pagePolicy) === null && S.cspFor('/index.html', '.html', pagePolicy) === pagePolicy, 'the app page keeps its stricter policy');

console.log('ocr text: ' + n + ' checks ok');
