// OCR-01 browser walk (local, not CI: needs Chromium and the built app/public/ocr): the real tesseract.js engine, loaded from this origin
// only, reads a synthetic scan. Starts its own Vite server. Run: node scripts/ocr-assets.mjs && node scripts/test-ocr-ui.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 33977, URL0 = 'http://127.0.0.1:' + PORT + '/';
const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-vite.pid); } catch { /* already gone */ } };
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
try {
  for (let i = 0; ; i++) { try { if ((await fetch(URL0)).ok) break; } catch { /* not up yet */ } if (i > 120) throw new Error('vite did not start'); await new Promise(r => setTimeout(r, 500)); }
  const browser = await chromium.launch(), page = await browser.newPage(), hosts = new Set();
  page.on('request', r => { const u = new URL(r.url()); if (u.protocol.startsWith('http')) hosts.add(u.host); });
  await page.goto(URL0 + 'ocr/ocr.build.json');
  const r = await page.evaluate(async () => {
    const m = await import('/src/io/fieldPdf.js');
    const render = async () => ['Notice of delay dated 3 February 2025', 'Reply within 14 days of this letter'].map((line) => {
      const c = document.createElement('canvas'); c.width = 1200; c.height = 300;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 300); x.fillStyle = '#000'; x.font = '44px serif'; x.fillText(line, 40, 160);
      return { width: 1200, height: 300, rgba: x.getImageData(0, 0, 1200, 300).data, image: c };
    });
    return m.ocrText(new TextEncoder().encode('%PDF-1.4 synthetic'), { render });
  });
  ok(/\[page 1\] Notice of delay dated 3 February 2025/.test(r.text) && /\[page 2\] Reply within 14 days of this letter/.test(r.text), 'the real engine reads both pages: ' + r.text);
  ok(r.ocr.confidence >= 80 && r.ocr.lowPages.length === 0, 'clean print is read at ' + r.ocr.confidence + ' % with no weak page');
  ok(hosts.size === 1 && hosts.has('127.0.0.1:' + PORT), 'worker, core and language data came from this origin only: ' + [...hosts].join(', '));
  await browser.close();
  console.log('ocr ui: ' + n + ' checks ok');
} finally { stop(); }
