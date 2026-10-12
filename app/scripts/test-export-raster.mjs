// P2 bitmap / JPEG / PDF export of the Gantt (F12): PNG and JPEG by rasterising the SVG export (scale, JPEG quality), and a PDF written in the browser
// (one JPEG sheet per page, sized by the F47 print setup: paper, orientation, fit to N pages). Hand-computed values; the browser part (canvas) runs in
// the Chromium that playwright brings and SKIPs without one.
//
// Usage: npm run test:export-raster
import { strict as assert } from 'node:assert';
import * as E from '../src/engine/engine.js';
import { FORMATS, DEFAULT_OPTIONS, exportReport, buildExport } from '../src/workspace/logic/exportFormats.js';
import { jpegInfo, pngSize, pdfFromJpegs, finishRaster, rasterizeSvg } from '../src/workspace/logic/exportRaster.js';
import { unzipSync } from 'fflate';
import { launchChromium } from '../../server/pdf.mjs'; // playwright's Chromium, or the one in SCHEDMATE_CHROMIUM / PLAYWRIGHT_BROWSERS_PATH

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const txt = (u8) => Buffer.from(u8).toString('latin1');

// the smallest JPEG header the reader needs: SOI, SOF0 (precision 8, height, width, components), EOI
const fakeJpeg = (w, h, comps = 3) => {
  const sof = [0xFF, 0xC0, 0, 8 + 3 * comps, 8, h >> 8, h & 255, w >> 8, w & 255, comps]; for (let i = 0; i < comps; i++) sof.push(i + 1, 0x11, 0);
  return new Uint8Array([0xFF, 0xD8, ...sof, 0xFF, 0xD9]);
};
const svgWH = (s) => { const m = /<svg[^>]*?\swidth="([\d.]+)"[^>]*?\sheight="([\d.]+)"/.exec(s); return [+m[1], +m[2]]; };
// a rasteriser that draws nothing: a JPEG of the right size (Math.ceil(svg size x scale)), and remembers what it was asked
const stub = () => { const calls = []; const f = async (svg, o) => { calls.push({ svg, ...o }); const [w, h] = svgWH(svg); return fakeJpeg(Math.ceil(w * o.scale), Math.ceil(h * o.scale)); }; f.calls = calls; return f; };

const ctxOf = (project) => { const cpm = E.solveCPM(project); return { E, project, cpm, res: cpm, startISO: '2024-07-15', base: 'Riverside', stamp: 'day grid', custom: null, hoursPerDay: 8, resourceLinks: [] }; };
const ctx = ctxOf(E.datasets.construction());

// ---------------------------------------------------------------- the readers
await t('JPEG and PNG size readers (hand-built headers)', () => {
  eq(jpegInfo(fakeJpeg(5, 7)), { w: 5, h: 7, comps: 3 }, 'JPEG: SOF0 width 5, height 7, 3 components');
  eq(jpegInfo(fakeJpeg(300, 260, 1)), { w: 300, h: 260, comps: 1 }, 'JPEG: two-byte sizes, grey');
  let err = ''; try { jpegInfo(new Uint8Array([1, 2, 3])); } catch (e) { err = e.message; } ok(/JPEG/.test(err), 'not a JPEG: refused with a message (' + err + ')');
  const png = new Uint8Array(33); png.set([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 1, 0x2C, 0, 0, 0, 0x64]);
  eq(pngSize(png), { w: 300, h: 100 }, 'PNG: IHDR width 300, height 100');
  err = ''; try { pngSize(new Uint8Array(40)); } catch (e) { err = e.message; } ok(/PNG/.test(err), 'not a PNG: refused (' + err + ')');
});

// ---------------------------------------------------------------- the PDF writer
await t('PDF writer: header, objects, xref, trailer', () => {
  const pdf = pdfFromJpegs([{ jpeg: fakeJpeg(40, 20), w: 400, h: 200 }, { jpeg: fakeJpeg(8, 8), w: 100.5, h: 50 }], { title: 'A (b) \\ é' });
  const s = txt(pdf);
  ok(s.startsWith('%PDF-1.4\n%') && pdf[10] > 127, 'header %PDF-1.4 and a binary comment line');
  ok(s.endsWith('%%EOF\n'), 'ends with %%EOF');
  const sx = +/startxref\n(\d+)\n%%EOF\n$/.exec(s)[1];
  ok(s.slice(sx, sx + 5) === 'xref\n', 'startxref points at the xref table');
  // 2 pages x (page, content, image) + catalog + pages + info = 9 objects, so the table has 10 entries
  const tr = /xref\n0 (\d+)\n((?:\d{10} \d{5} [nf] \n)+)trailer\n<< \/Size (\d+) \/Root 1 0 R \/Info 9 0 R >>/.exec(s);
  ok(tr && +tr[1] === 10 && +tr[3] === 10, 'xref has 10 entries, trailer Size 10, Root 1 0 R, Info 9 0 R');
  const rows = tr[2].match(/[\s\S]{20}/g);
  ok(rows.length === 10 && rows[0] === '0000000000 65535 f \n', 'entry 0 is the free list head');
  let good = true; rows.slice(1).forEach((r, i) => { const off = +r.slice(0, 10); if (s.slice(off, off + String(i + 1).length + 7) !== (i + 1) + ' 0 obj\n') good = false; });
  ok(good, 'every xref offset lands on its "N 0 obj"');
  ok(/\/Type \/Pages \/Kids \[3 0 R 6 0 R\] \/Count 2/.test(s), 'Pages: two kids, Count 2');
  ok(/\/MediaBox \[0 0 400 200\]/.test(s) && /\/MediaBox \[0 0 100.5 50\]/.test(s), 'MediaBox per page in points');
  ok(/\/Width 40 \/Height 20 \/ColorSpace \/DeviceRGB \/BitsPerComponent 8 \/Filter \/DCTDecode \/Length 23/.test(s), 'image 1: 40 x 20, DCTDecode, Length = the JPEG byte count (23)');
  ok(s.includes('q 400 0 0 200 0 0 cm /Im0 Do Q'), 'the image fills the page');
  ok(/\/Title \(A \\\(b\\\) \\\\ \?\)/.test(s), 'title: parentheses and backslash escaped, non-ASCII becomes ?');
  let err = ''; try { pdfFromJpegs([], {}); } catch (e) { err = e.message; } ok(/no page/i.test(err), 'no pages: refused');
});

await t('PDF opens in a real reader (pdf.js via unpdf)', async () => {
  const { getDocumentProxy } = await import('unpdf');
  const doc = await getDocumentProxy(pdfFromJpegs([{ jpeg: fakeJpeg(40, 20), w: 400, h: 200 }, { jpeg: fakeJpeg(8, 8), w: 100, h: 50 }], { title: 'T' }));
  eq(doc.numPages, 2, 'two pages');
  const p1 = await doc.getPage(1), p2 = await doc.getPage(2);
  eq([p1.view, p2.view], [[0, 0, 400, 200], [0, 0, 100, 50]], 'page boxes');
});

// ---------------------------------------------------------------- the formats in the export dialog
await t('formats are listed, with defaults and fidelity entries', () => {
  eq(FORMATS.map(f => f.id).filter(id => ['png', 'jpeg', 'pdf'].includes(id)), ['png', 'jpeg', 'pdf'], 'PNG, JPEG and PDF are export formats');
  eq(['png', 'jpeg', 'pdf'].map(id => FORMATS.find(f => f.id === id).ext), ['.png', '.jpg', '.pdf'], 'extensions');
  eq([DEFAULT_OPTIONS.png.scale, DEFAULT_OPTIONS.jpeg.quality, DEFAULT_OPTIONS.pdf.paper, DEFAULT_OPTIONS.pdf.orientation], [2, 0.9, 'A3', 'landscape'], 'defaults: scale 2, JPEG quality 0.9, PDF A3 landscape (the print template default)');
  for (const id of ['png', 'jpeg', 'pdf']) {
    const r = exportReport(ctx, id, {});
    ok(r.ok && r.lost.some(x => x.code === 'raster-text'), id + ': report is ok and states that the text is a picture');
  }
  ok(exportReport(ctx, 'jpeg', {}).lost.some(x => x.code === 'jpeg-lossy'), 'JPEG: lossy compression stated');
  ok(exportReport(ctx, 'pdf', { fitPages: 0 }).notes.some(n => /A3 landscape/.test(n) && /page/.test(n)), 'PDF: the page setup and the page count are in the notes');
  ok(exportReport(ctx, 'png', { scale: 0 }).errors.some(e => e.code === 'raster-scale'), 'scale 0 is an error');
  ok(exportReport(ctx, 'png', { scale: 9 }).errors.some(e => e.code === 'raster-scale'), 'scale 9 is an error (limit 4)');
  ok(exportReport(ctx, 'jpeg', { quality: 1.5 }).errors.some(e => e.code === 'raster-quality'), 'JPEG quality 1.5 is an error');
  ok(!exportReport(ctx, 'png', { quality: 1.5 }).errors.length, 'PNG ignores the quality');
  ok(!buildExport(ctx, 'jpeg', { quality: 0 }).ok, 'an error blocks the build');
  eq(exportReport(ctx, 'png', {}).name, 'Riverside-gantt.png', 'file name PNG');
  eq(exportReport(ctx, 'jpeg', { page: 'A3' }).name, 'Riverside-gantt-A3.jpg', 'file name JPEG');
  eq(exportReport(ctx, 'pdf', {}).name, 'Riverside-gantt.pdf', 'file name PDF');
});

await t('PNG and JPEG: scale, quality, one file or a zip per page', async () => {
  const svg = buildExport(ctx, 'svg', {}).text, [w, h] = svgWH(svg);
  const b = buildExport(ctx, 'png', { scale: 3 });
  ok(b.ok && b.bytes === null && b.raster && b.raster.pages.length === 1, 'build is synchronous and carries the SVG to draw');
  eq(svgWH(b.raster.pages[0].svg), [w, h], 'the picture is the SVG export');
  const r = stub(), done = await finishRaster(b, r);
  eq([r.calls[0].type, r.calls[0].scale], ['png', 3], 'PNG at scale 3');
  eq([jpegInfo(done.bytes).w, jpegInfo(done.bytes).h], [Math.ceil(w * 3), Math.ceil(h * 3)], 'size = SVG size x scale (' + w + ' x ' + h + ' x 3)');
  eq([done.name, done.mime], ['Riverside-gantt.png', 'image/png'], 'name and mime');
  const j = stub(); await finishRaster(buildExport(ctx, 'jpeg', { quality: 0.5, scale: 1 }), j);
  eq([j.calls[0].type, j.calls[0].quality, j.calls[0].scale], ['jpeg', 0.5, 1], 'JPEG at quality 0.5, scale 1');
  const longCtx = ctxOf((() => { const p = E.datasets.construction(); p.activities.forEach(a => { a.dur *= 3; }); return p; })()); // 3 x the length: the chart is wider than one A3 page
  const multi = buildExport(longCtx, 'jpeg', { page: 'A3' });
  const n = multi.raster.pages.length;
  ok(n > 1, 'A3 pages: more than one (' + n + ')');
  const mr = await finishRaster(multi, stub());
  eq([mr.name, mr.mime], ['Riverside-gantt-A3.zip', 'application/zip'], 'several pages: one zip');
  eq(Object.keys(unzipSync(mr.bytes)).slice(0, 2), ['Riverside-gantt-A3-p1.jpg', 'Riverside-gantt-A3-p2.jpg'], 'files in the zip');
});

await t('PDF header {date} is the local calendar day, like the F47 print preview', () => {
  // Pacific/Auckland is UTC+13 in October: 2026-10-12T20:00Z is 2026-10-13 09:00 there, so the UTC day (12th) would be wrong
  const RealDate = Date, tz = process.env.TZ; process.env.TZ = 'Pacific/Auckland';
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [RealDate.UTC(2026, 9, 12, 20, 0, 0)])); } };
  try { const svg = buildExport(ctx, 'pdf', {}).raster.pages[0].svg; ok(svg.includes('2026-10-13') && !svg.includes('2026-10-12'), 'header shows 2026-10-13'); }
  finally { globalThis.Date = RealDate; if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
});

await t('PDF: sheet size from the print setup, header and footer, fit to pages', async () => {
  // A3 landscape: floor(420 x 96 / 25.4) = 1587, floor(297 x 96 / 25.4) = 1122 px; at scale 2 the picture is 3174 x 2244 px; 1587 px = 1190.25 pt
  const b = buildExport(ctx, 'pdf', { scale: 2 }), n = b.raster.pages.length;
  ok(b.ok && n >= 1, 'PDF build: ' + n + ' sheet(s)');
  eq(svgWH(b.raster.pages[0].svg), [1587, 1122], 'sheet = A3 landscape at 96 dpi');
  ok(/Riverside|Construction/i.test(b.raster.pages[0].svg) || /<text[^>]*>[^<]+<\/text>/.test(b.raster.pages[0].svg), 'header text is drawn on the sheet');
  ok(b.raster.pages[0].svg.includes('Page 1 of ' + n), 'footer: "Page 1 of ' + n + '" (the F47 default footer)');
  const r = stub(), done = await finishRaster(b, r);
  const s = txt(done.bytes);
  ok(s.startsWith('%PDF-1.4') && done.mime === 'application/pdf' && done.name === 'Riverside-gantt.pdf', 'a PDF named .pdf');
  ok(s.includes('/MediaBox [0 0 1190.25 841.5]') && s.includes('/Width 3174 /Height 2244 '), 'MediaBox 1190.25 x 841.5 pt, picture 3174 x 2244 px');
  eq((s.match(/\/Type \/Page /g) || []).length, n, 'one PDF page per planned sheet');
  eq(r.calls.every(c => c.type === 'jpeg' && c.quality === 0.9), true, 'sheets are drawn as JPEG at quality 0.9');
  // portrait A4: floor(210 x 96 / 25.4) = 793, floor(297 x 96 / 25.4) = 1122 px -> 594.75 x 841.5 pt
  const p = buildExport(ctx, 'pdf', { paper: 'A4', orientation: 'portrait', scale: 1 });
  eq(svgWH(p.raster.pages[0].svg), [793, 1122], 'A4 portrait sheet');
  ok(txt((await finishRaster(p, stub())).bytes).includes('/MediaBox [0 0 594.75 841.5]'), 'A4 portrait MediaBox 594.75 x 841.5 pt');
  // fit to 1 page wide never makes more sheets than the actual size
  const actual = buildExport(ctx, 'pdf', { paper: 'A4', orientation: 'portrait', fitPages: 0 }).raster.pages.length;
  const fit = buildExport(ctx, 'pdf', { paper: 'A4', orientation: 'portrait', fitPages: 1 }).raster.pages.length;
  ok(fit <= actual && actual > 1, 'A4 portrait: ' + actual + ' sheets at actual size, ' + fit + ' fitted one page wide');
  let err = ''; try { await finishRaster(buildExport(ctx, 'png', { scale: 4, page: '' }), async () => { throw new Error('The browser could not draw the SVG.'); }); } catch (e) { err = e.message; }
  ok(/could not draw/.test(err), 'a rasteriser failure reaches the caller as a message');
});

await t('a picture over the size limit is refused with a message', async () => {
  const b = buildExport(ctx, 'png', { scale: 4 });
  b.raster.pages[0].svg = b.raster.pages[0].svg.replace(/width="[\d.]+" height="[\d.]+"/, 'width="9000" height="9000"');
  let err = ''; try { await finishRaster(b, stub()); } catch (e) { err = e.message; }
  ok(/too large/i.test(err), 'over 16384 px a side: ' + err);
});

// ---------------------------------------------------------------- a real canvas (Chromium from playwright), skipped without one
await t('real canvas: PNG / JPEG size of a known SVG, JPEG inside a PDF', async () => {
  let browser = null;
  try {
    try { browser = await launchChromium(); } catch (e) { console.log('  - SKIP no Chromium: ' + String(e.message).split('\n')[0]); return; }
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html><body></body></html>');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 100 50"><rect width="100" height="50" fill="#FBF7EE"/><rect x="10" y="10" width="30" height="10" fill="#D9482B"/><text x="10" y="40" font-size="10">Gantt</text></svg>';
    const draw = async (o) => Uint8Array.from(await page.evaluate(async ([src, s, opts]) => Array.from(await (0, eval)('(' + src + ')')(s, opts)), [rasterizeSvg.toString(), svg, o]));
    const png = await draw({ type: 'png', scale: 2 }), jpg = await draw({ type: 'jpeg', scale: 3, quality: 0.8 }), lo = await draw({ type: 'jpeg', scale: 3, quality: 0.1 });
    eq(pngSize(png), { w: 200, h: 100 }, 'PNG of the 100 x 50 SVG at scale 2 is 200 x 100');
    const ji = jpegInfo(jpg); eq([ji.w, ji.h, ji.comps], [300, 150, 3], 'JPEG at scale 3 is 300 x 150, 3 components');
    ok(lo.length < jpg.length, 'a lower quality gives a smaller JPEG (' + lo.length + ' < ' + jpg.length + ' bytes)');
    const { getDocumentProxy } = await import('unpdf');
    const doc = await getDocumentProxy(pdfFromJpegs([{ jpeg: jpg, w: 225, h: 112.5 }], { title: 'real' }));
    const pg = await doc.getPage(1); eq(pg.view, [0, 0, 225, 112.5], 'the PDF with the browser JPEG opens, 225 x 112.5 pt');
  } finally { if (browser) await browser.close(); }
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
