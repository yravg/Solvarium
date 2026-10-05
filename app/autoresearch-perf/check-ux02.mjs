// UX-02 live check: header Level now is instant, KPIs final; Replay from the toast keeps the KPIs final and Skip ends it.
import { launch, openPage, grabApp } from './perf-lib.mjs';
import { spawn } from 'node:child_process';
// argv[2] = a built dist folder (served here with vite preview on :33131) or a URL
const arg = process.argv[2] || 'E:/orca/tmp/perf/dist-chk';
let srv = null, URL0 = arg;
if (!/^https?:/.test(arg)) {
  srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', arg, '--port', '33131', '--strictPort'], { stdio: 'ignore' });
  URL0 = 'http://localhost:33131/';
  for (let i = 0; i < 80; i++) { try { if ((await fetch(URL0)).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 250)); }
}
const b = await launch();
const { page } = await openPage(b, { width: 1440 });
await page.goto(URL0); await grabApp(page);
await page.click('[data-testid="catalog-card-DEMO-RIV"]');
await page.locator('button:text-is("Just open")').click({ timeout: 5000 }).catch(() => {});
await page.waitForSelector('[data-testid="kpi-dur"]');
const kpi = () => page.innerText('[data-testid="kpi-dur"]');
const before = await kpi();
const t0 = Date.now();
await page.click('[data-testid="level-airl"]');
await page.waitForFunction(() => /Leveled/.test(document.querySelector('[data-testid="stages"] .on')?.innerText || ''), null, { timeout: 10000 });
const ms = Date.now() - t0, after = await kpi(), phase = await page.evaluate(() => window.__app.state.anim.phase);
console.log('level:', ms, 'ms; phase', phase, '| KPI', before.replace(/\s+/g, ' '), '->', after.replace(/\s+/g, ' '));
const replay = page.locator('[data-testid="toast-replay"]');
console.log('toast replay button:', await replay.count());
await replay.click();
await page.waitForTimeout(800);
const mid = await kpi(), ph2 = await page.evaluate(() => [window.__app.state.anim.phase, window.__app.state.anim.cursor]);
console.log('during replay:', ph2, '| KPI', mid.replace(/\s+/g, ' '), '| skip button', await page.locator('[data-testid="hdr-skip-replay"]').count());
await page.click('[data-testid="hdr-skip-replay"]');
await page.waitForTimeout(300);
console.log('after skip:', await page.evaluate(() => window.__app.state.anim.phase), '| KPI', (await kpi()).replace(/\s+/g, ' '));
console.log('errors', (page.__errors || []).length);
await page.screenshot({ path: 'E:/orca/tmp/perf/ux02.png' });
await b.close();
if (srv) srv.kill();
