// F199 PdfCraft window, browser half of scripts/test-pdfcraft.mjs (local, not CI: needs Chromium and app/public/pdfcraft): a missing build
// says so; the frame starts and says ready; a PDF opens as V-000; a save in the editor reaches the window; nothing is
// fetched from another origin. Starts its own Vite server. Run: node scripts/build-pdfcraft.mjs && node scripts/test-pdfcraft-ui.mjs [shots dir]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { OUT } from './build-pdfcraft.mjs';

const PORT = 33980, BASE = 'http://127.0.0.1:' + PORT, SHOTS = process.argv[2] || '';
const T = (id) => '[data-testid="' + id + '"]';
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ok  ' + m); };
function makePdf(line) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>'];
  const stream = `BT /F1 18 Tf 60 720 Td (${line}) Tj ET`;
  objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let out = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
try {
  for (let i = 0; ; i++) { try { if ((await fetch(BASE + '/')).ok) break; } catch { /* not up yet */ } if (i > 120) throw new Error('vite did not start'); await new Promise(r => setTimeout(r, 500)); }
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage(), errors = [], hosts = new Set();
  pg.on('pageerror', (e) => errors.push(e.message));
  pg.on('request', r => { const u = new URL(r.url()); if (u.protocol.startsWith('http')) hosts.add(u.host); });
  const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: join(SHOTS, name + '.png') }); };

  await pg.route('**/pdfcraft/pdfcraft.build.json', (r) => r.fulfill({ status: 404, body: 'no' }));
  await pg.goto(BASE + '/ws-harness.html?f=F199');
  await pg.waitForSelector(T('f199-missing'), { timeout: 90000 });
  ok(/build-pdfcraft/.test(await pg.innerText(T('f199-missing'))) && await pg.locator(T('f199-frame')).count() === 0, 'missing build: the message names the command, and there is no frame');
  await pg.unroute('**/pdfcraft/pdfcraft.build.json');

  if (!existsSync(join(OUT, 'index.html'))) console.log('  SKIP  no PdfCraft output in app/public/pdfcraft: frame checks not run');
  else {
    await pg.goto(BASE + '/ws-harness.html?f=F199');
    await pg.evaluate(() => { window.__msgs = []; window.addEventListener('message', (e) => { const d = e.data; window.__msgs.push(d && typeof d === 'object' ? Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v && typeof v === 'object' ? Object.prototype.toString.call(v) + ':' + (v.byteLength ?? v.size ?? '') : String(v).slice(0, 60)])) : String(d).slice(0, 60)); }); });
    await pg.waitForSelector(T('f199-frame') + '[data-ready="1"]', { timeout: 180000 });
    ok(true, 'the frame loads PdfCraft and says ready');
    ok(await pg.locator(T('f199-none')).count() === 1 && await pg.locator(T('f199-ask')).isDisabled(), 'no document yet: the versions panel says what will happen, Ask is off');
    await pg.locator(T('f199-open-input')).setInputFiles({ name: 'not.pdf', mimeType: 'application/pdf', buffer: Buffer.from('PK zip') });
    ok(/not a PDF/.test(await pg.innerText(T('f199-error'))), 'a file that is not a PDF is refused with the reason');
    await pg.locator(T('f199-open-input')).setInputFiles({ name: 'notice.pdf', mimeType: 'application/pdf', buffer: makePdf('Notice of delay dated 3 February 2025') });
    await pg.waitForSelector(T('f199-v-V-000'), { timeout: 15000 });
    ok(/notice\.pdf · V-000/.test(await pg.innerText(T('f199-doc'))) && await pg.locator(T('f199-show-V-000')).isDisabled(), 'the PDF opens as V-000, the shown version');
    await pg.waitForTimeout(4000); await shot('f199-open');
    // a save in the editor (Ctrl+S inside the frame) reaches this window; the document is unchanged, so no version is added
    const fr = pg.frameLocator(T('f199-frame'));
    await fr.locator('canvas').click({ position: { x: 650, y: 380 } });
    await pg.keyboard.press('Control+s');
    await pg.waitForFunction(() => window.__msgs.some(m => m.type === 'pdfcraft:save'), null, { timeout: 20000 });
    const save = (await pg.evaluate(() => window.__msgs)).find(m => m.type === 'pdfcraft:save');
    ok(save.name === 'notice.pdf' && /ArrayBuffer/.test(save.bytes), 'Save in the editor posts pdfcraft:save { name, bytes } to this window');
    ok(await pg.locator(T('f199-v-V-001')).count() === 0 && /V-000/.test(await pg.innerText(T('f199-doc'))), 'a save with no change adds no version (an edited save is V-001: test-pdfcraft.mjs)');
    await shot('f199-end');
  }
  ok(hosts.size === 1 && hosts.has('127.0.0.1:' + PORT), 'everything came from this origin: ' + [...hosts].join(', '));
  ok(errors.length === 0, 'no page error: ' + errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log('pdfcraft ui: ' + n + ' checks ok');
} finally { try { process.kill(-vite.pid); } catch { /* already gone */ } }
