// F199 PdfCraft window, browser half of scripts/test-pdfcraft.mjs (local, not CI: needs Chromium and app/public/pdfcraft): a missing build
// says so; the frame starts and says ready; a PDF opens as V-000; an unchanged save adds nothing, an edited save lands as V-001, Show brings V-000 back; Ask about it on Home attaches it; nothing is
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
    ok(await pg.locator(T('f199-v-V-001')).count() === 0 && /V-000/.test(await pg.innerText(T('f199-doc'))), 'a save with no change adds no version');
    // a real edit through the editor's own command search (rotate the page), then Save: the edited PDF comes back as V-001
    await pg.keyboard.press('Control+k'); await pg.waitForTimeout(800);
    await pg.keyboard.type('rotate', { delay: 40 }); await pg.waitForTimeout(1200);
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(1500);
    await pg.keyboard.press('Control+s');
    await pg.waitForSelector(T('f199-v-V-001'), { timeout: 20000 });
    ok(/notice\.pdf · V-001/.test(await pg.innerText(T('f199-doc'))) && await pg.locator(T('f199-show-V-001')).isDisabled(), 'an edited save lands as V-001 and is the shown version');
    await pg.locator(T('f199-show-V-000')).click();
    ok(/V-000/.test(await pg.innerText(T('f199-doc'))) && await pg.locator(T('f199-v-V-001')).count() === 1 && await pg.locator(T('f199-show-V-001')).isEnabled(), 'Show brings V-000 back and V-001 stays');
    // the shown version goes to the Home chat as a reference
    await pg.locator(T('f199-ask')).click();
    await pg.waitForFunction(() => (window.__wsApp.state.homeRefs || []).some(r => r.name === 'notice.pdf'), null, { timeout: 30000 });
    const ref = await pg.evaluate(() => { const r = window.__wsApp.state.homeRefs.find(x => x.name === 'notice.pdf'); return { kind: r.kind, text: r.text, tab: window.__wsApp.state.tab }; });
    ok(ref.kind === 'document' && /Notice of delay dated 3 February 2025/.test(ref.text) && ref.tab === 'home', 'Ask about it on Home: the PDF is a document reference of the chat and Home is shown');
    await shot('f199-end');
  }
  // the built app behind deploy/serve.mjs: the frame starts under the real content policies (skipped without a build that holds PdfCraft)
  if (!existsSync(join(OUT, '..', '..', 'dist', 'pdfcraft', 'index.html'))) console.log('  SKIP  no dist/pdfcraft (npm run build after build-pdfcraft.mjs): deploy policy walk not run');
  else {
    const DP = PORT + 1, srv = spawn('node', [join(OUT, '..', '..', '..', 'deploy', 'serve.mjs')], { env: { ...process.env, PORT: String(DP), HOST: '127.0.0.1' }, stdio: 'ignore', detached: true });
    try {
      const D = 'http://127.0.0.1:' + DP;
      for (let i = 0; ; i++) { try { if ((await fetch(D + '/')).ok) break; } catch { /* not up yet */ } if (i > 60) throw new Error('deploy server did not start'); await new Promise(r => setTimeout(r, 300)); }
      const csp = (await fetch(D + '/pdfcraft/index.html')).headers.get('content-security-policy') || '';
      ok(/frame-ancestors 'self'/.test(csp) && /'wasm-unsafe-eval'/.test(csp), 'deploy: the frame page is served with the frame policy');
      const dp = await ctx.newPage(), blocked = [];
      dp.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text().slice(0, 200)); });
      await dp.goto(D + '/');
      const ready = await dp.evaluate(() => new Promise((res) => {
        window.addEventListener('message', (e) => { if (e.data && e.data.type === 'pdfcraft:ready') res(String(e.data.appVersion || 'ready')); });
        const f = document.createElement('iframe'); f.src = '/pdfcraft/index.html?host=parent'; f.style.cssText = 'position:fixed;inset:0;width:900px;height:600px'; document.body.appendChild(f);
        setTimeout(() => res(''), 150000);
      }));
      ok(ready !== '', 'deploy: framed by the app page, PdfCraft starts and says ready (' + ready + ')');
      ok(blocked.filter(b => /pdfcraft/i.test(b)).length === 0, 'deploy: the content policy blocks nothing of the editor: ' + blocked.filter(b => /pdfcraft/i.test(b)).slice(0, 2).join(' | '));
      await dp.close();
    } finally { try { process.kill(-srv.pid); } catch { /* already gone */ } }
  }
  ok([...hosts].every(h => h.startsWith('127.0.0.1:')), 'everything came from this origin: ' + [...hosts].join(', '));
  ok(errors.length === 0, 'no page error: ' + errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log('pdfcraft ui: ' + n + ' checks ok');
} finally { try { process.kill(-vite.pid); } catch { /* already gone */ } }
