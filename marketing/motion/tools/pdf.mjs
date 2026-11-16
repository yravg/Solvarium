// Slide PNGs -> one PDF (a LinkedIn document carousel), each page exactly the image's size.
// usage: node tools/pdf.mjs out.pdf slide1.png slide2.png ...
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // the machine's Playwright (preinstalled in cloud sessions)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const [out, ...pngs] = process.argv.slice(2);
if (!out || !pngs.length) { console.error('usage: node tools/pdf.mjs out.pdf a.png b.png ...'); process.exit(1); }
const size = (buf) => ({ w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }); // PNG IHDR
const imgs = pngs.map((p) => { const b = readFileSync(resolve(p)); return { src: 'data:image/png;base64,' + b.toString('base64'), ...size(b) }; });
const { w, h } = imgs[0];
if (imgs.some((i) => i.w !== w || i.h !== h)) { console.error('all slides must share one size'); process.exit(1); }
const html = `<style>@page{size:${w}px ${h}px;margin:0}html,body{margin:0}img{display:block;width:${w}px;height:${h}px;break-after:page}</style>` + imgs.map((i) => `<img src="${i.src}">`).join('');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
await page.pdf({ path: resolve(out), width: `${w}px`, height: `${h}px`, printBackground: true, pageRanges: '' });
await browser.close();
console.log(`${out}: ${imgs.length} pages, ${w}x${h}`);
