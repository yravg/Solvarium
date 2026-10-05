// The slowness UI test (T-08-11, review UX-25 coverage): drives the app in Chromium and times every heavy interaction.
// Usage: node autoresearch-perf/journey.mjs [--url http://localhost:33130] [--widths 1440,1280,1024] [--full-width 1440]
//        [--xer path/to/2000.xer] [--windows all|none|F01,F02] [--out results.json] [--throttle 1]
// Load metrics are measured cold (fresh context) and warm (reload, HTTP cache filled) at every width; the full journey
// (demo, 2,000-activity XER import, Level, agent what-if, Models, every F/U window, Monte Carlo, Dashboard) runs at --full-width.
import { writeFileSync } from 'node:fs';
import { launch, openPage, mark, since, settle, loadMetrics, grabApp } from './perf-lib.mjs';
import { openTab } from '../scripts/nav-lib.mjs';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const URL0 = arg('--url', arg('--serve', '') ? 'http://localhost:' + arg('--port', '33132') + '/' : 'http://localhost:33130');
const WIDTHS = arg('--widths', '1440,1280,1024').split(',').map(Number);
const FULL = Number(arg('--full-width', '1440'));
const XER = arg('--xer', '');
const WINDOWS = arg('--windows', 'all');
const OUT = arg('--out', '');
const THROTTLE = Number(arg('--throttle', '1'));
// --serve <dist dir>: start vite preview on --port (default 33132) for the run (no separate server process)
let srv = null;
if (arg('--serve', '')) {
  const { spawn } = await import('node:child_process');
  srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', arg('--serve', ''), '--port', arg('--port', '33132'), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(URL0)).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 250)); }
}
const out = { url: URL0, at: new Date().toISOString(), throttle: THROTTLE, loads: [], steps: [], windows: [] };
const log = (...a) => console.log(...a);

async function timed(page, name, fn, extra = {}) {
  const t0 = await mark(page); const w0 = Date.now(); let err = null;
  try { await fn(); } catch (e) { err = String(e.message || e).split('\n')[0].slice(0, 160); }
  const wall = Date.now() - w0;
  await settle(page, 300, 30000);
  const s = await since(page, t0);
  const row = { name, wall, ...s, ...extra, ...(err ? { err } : {}) };
  out.steps.push(row);
  log(`${name.padEnd(34)} wall ${String(wall).padStart(6)} ms  longTasks ${s.longTasks} max ${s.maxLongTask} TBT ${s.tbt} INP ${s.inp}${err ? '  ERR ' + err : ''}`);
  return row;
}

const browser = await launch();
// ---- load: cold + warm per width
for (const width of WIDTHS) {
  const { ctx, page, cdp, net } = await openPage(browser, { width, height: 900, throttle: THROTTLE });
  for (const kind of ['cold', 'warm']) {
    net.js = 0; net.all = 0;
    const w0 = Date.now();
    if (kind === 'cold') await page.goto(URL0); else await page.reload();
    await page.waitForSelector('.gtop', { timeout: 60000 });
    await grabApp(page);
    const tReady = Date.now() - w0;
    await settle(page, 500, 30000);
    const m = await loadMetrics(page, cdp, net);
    const row = { width, kind, readyMs: tReady, ...m };
    out.loads.push(row);
    log(`load ${kind} ${width}: TTFB ${m.ttfb} FCP ${m.fcp} LCP ${m.lcp} TBT ${m.tbt} ready ${tReady} JS ${m.jsKB} KB heap ${m.heapMB} MB`);
  }
  if (width !== FULL) { await ctx.close(); continue; }

  // ---- full journey at FULL width (warm page)
  // demo: Riverside construction from the catalog
  await timed(page, 'open demo (Riverside)', async () => {
    await page.click('[data-testid="catalog-card-DEMO-RIV"]');
    const just = page.locator('button:text-is("Just open")');
    if (await just.count().catch(() => 0) || await just.waitFor({ timeout: 3000 }).then(() => true, () => false)) await just.click();
    await page.waitForSelector('[data-testid="kpi-dur"]', { timeout: 30000 }).catch(async () => { await openTab(page, 'Gantt'); await page.waitForSelector('[data-testid="kpi-dur"]', { timeout: 30000 }); });
  });
  await timed(page, 'Gantt (demo)', async () => { await openTab(page, 'Gantt'); await page.waitForSelector('[data-testid="gt-cell-dur"]', { timeout: 30000 }); });
  await timed(page, 'Level now header (demo)', async () => {
    await page.click('[data-testid="level-airl"]');
    await page.waitForFunction(() => /Leveled/.test(document.querySelector('[data-testid="stages"] .on')?.innerText || ''), null, { timeout: 120000 });
  });
  await timed(page, 'Dashboard (demo)', async () => { await openTab(page, 'Dashboard'); await page.waitForSelector('[data-testid="dashboard"]', { timeout: 30000 }); });

  if (XER) {
    await timed(page, 'import XER 2,000 (to panel)', async () => {
      await page.setInputFiles('[data-testid="import-input"]', XER);
      await page.click('[data-testid="import-preview-confirm"]', { timeout: 60000 });
      await page.waitForSelector('[data-testid="import-panel"]', { timeout: 120000 });
    });
    await page.locator('[data-testid="import-panel"] button[title="Close"]').click().catch(() => {});
    await timed(page, 'time-to-interactive Gantt (2,000)', async () => {
      await openTab(page, 'Gantt');
      await page.waitForSelector('[data-testid="gt-cell-dur"]', { timeout: 60000 });
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))); // first input after paint
    });
    await timed(page, 'Gantt scroll (2,000)', async () => {
      for (let i = 0; i < 10; i++) { await page.mouse.move(500, 500); await page.mouse.wheel(0, 800); await page.waitForTimeout(50); }
    });
    await timed(page, 'Level ribbon (2,000)', async () => {
      await page.evaluate(() => window.__app.runLevel(false));
      await page.waitForFunction(() => window.__app.leveled && window.__app.state.anim.phase === 'idle', null, { timeout: 120000 });
    });
    await page.evaluate(() => window.__app.undo && window.__app.undo());
    await page.waitForTimeout(500);
    await timed(page, 'Level now header (2,000)', async () => {
      await page.click('[data-testid="level-airl"]');
      await page.waitForFunction(() => window.__app.leveled && window.__app.state.anim.phase === 'idle', null, { timeout: 180000 });
    });
    await timed(page, 'agent what-if (2,000)', async () => {
      await page.evaluate(() => window.__app.agentSend('what if we add another Crew A'));
      await page.waitForFunction(() => !window.__app.state.agent.busy, null, { timeout: 120000 });
    });
  }
  await timed(page, 'Models tab', async () => { await page.evaluate(() => { location.hash = '#tab=models'; }); await page.waitForSelector('[data-testid="models-bench"]', { timeout: 30000 }); });
  await timed(page, 'Dashboard', async () => { await openTab(page, 'Dashboard'); await page.waitForSelector('[data-testid="dashboard"]', { timeout: 60000 }); });
  await timed(page, 'Monte Carlo (Risk, run)', async () => {
    await openTab(page, 'Risk');
    await page.click('[data-testid="sub-results"]', { timeout: 30000 });
    await page.waitForSelector('[data-testid="risk-run"]', { timeout: 30000 });
    await page.click('[data-testid="risk-run"]');
    await page.waitForSelector('[data-testid="risk-cancel"]', { timeout: 10000 }).catch(() => {});
    await page.waitForSelector('[data-testid="risk-cancel"]', { state: 'detached', timeout: 180000 });
  });
  await openTab(page, 'Gantt');

  // ---- every workspace window: open, wait until its lazy chunk rendered, close
  if (WINDOWS !== 'none') {
    const ids = WINDOWS === 'all' ? await page.evaluate(() => window.__app.wsFeatures().map(f => f.id).filter(id => /^[FU]\d\d$/.test(id)).sort()) : WINDOWS.split(',');
    for (const id of ids) {
      const t0 = await mark(page); const w0 = Date.now(); let state = 'ok';
      const r = await page.evaluate((id) => window.__app.wsOpen(id), id).catch(e => ({ ok: false, error: e.message }));
      if (!r || !r.ok) state = 'refused';
      else {
        const done = await page.waitForFunction(() => !document.querySelector('.ws-loading'), null, { timeout: 20000 }).then(() => true, () => false);
        if (!done) state = 'timeout';
        else if (await page.locator('[data-testid^="ws-failed-"]').count()) state = 'failed';
      }
      const wall = Date.now() - w0;
      await settle(page, 200, 15000);
      const s = await since(page, t0);
      out.windows.push({ id, state, wall, ...s });
      log(`${id} ${state.padEnd(7)} wall ${String(wall).padStart(5)} longTasks ${s.longTasks} max ${s.maxLongTask} TBT ${s.tbt}`);
      await page.evaluate((id) => window.__app.wsClose(id), id).catch(() => {});
      await page.waitForTimeout(50);
    }
  }
  const pm = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  out.heapEndMB = Math.round(pm.JSHeapUsedSize / 1048576);
  out.errors = page.__errors || [];
  await ctx.close();
}
await browser.close();
if (srv) srv.kill();
if (OUT) writeFileSync(OUT, JSON.stringify(out, null, 1));
log('done; page errors:', (out.errors || []).length);
