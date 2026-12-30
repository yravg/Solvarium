// P6-style toolbars smoke (dev server, UI_URL): All toolbars shows the 20 bars first, in order, buttons act, a disabled one says why, Add or remove buttons and the
// right-click checklist work, on light and dark. SHOTS=<folder> saves a screenshot per theme. Needs a browser (PW_CHANNEL=chrome where the bundled one is missing).
import fs from 'node:fs';
import { chromium } from 'playwright';
import { signInContexts } from './lib/demo-login.mjs';
import { seedReturningPlanner } from './lib/returning-planner.ts';
const URL = process.env.UI_URL || 'http://localhost:33033/', SHOTS = process.env.SHOTS;
const fix = JSON.parse(fs.readFileSync(new globalThis.URL('./fixtures/p6-toolbars.json', import.meta.url), 'utf8'));
const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
await signInContexts(browser, URL.replace(/\/$/, '')); // API on: a signed-out visitor goes to /login
let fail = 0; const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fail++; };
const T = (id) => '[data-testid="' + id + '"]';
for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1707, height: 960 }, colorScheme: scheme });
  await seedReturningPlanner(ctx);
  await ctx.addInitScript(s => localStorage.setItem('airl.ws.F56.theme', JSON.stringify(s)), scheme);
    const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await pg.goto(new globalThis.URL('/demo#tab=gantt', URL).href);
  await pg.waitForSelector(T('ribbon'), { timeout: 30000 });
  await pg.getByTestId('rb-style').click();
  await pg.getByTestId('rb-style-menu').getByTestId('bar-item-icons').click();
  await pg.waitForSelector('.ribbon.icons', { timeout: 30000 });
  console.log(scheme);
  const bars = await pg.$$eval('[data-testid="ribbon"] > .tbx', els => els.map(e => ({ id: e.dataset.tb, cap: (e.querySelector('.grip') || {}).title, n: e.querySelectorAll('.rb-items > *').length })));
  ok(bars.slice(0, 20).every(b => b.id.startsWith('p6.')) && !bars.slice(20).some(b => b.id.startsWith('p6.')), 'the 20 bars come first: ' + bars.length + ' bars in all');
  fix.toolbars.forEach((t, i) => { const want = t.commands.filter(c => c.default_visible).length; if (bars[i].n !== want) ok(false, t.toolbar + ': ' + bars[i].n + ' buttons, want ' + want); });
  ok(bars.slice(0, 20).reduce((a, b) => a + b.n, 0) === 130, '130 buttons on by default');
  ok(await pg.$$eval('.ribbon .rb-cmd:disabled', els => els.length > 0 && els.every(e => e.title)), 'every disabled button has a tooltip');
  ok((await pg.getAttribute(T('rb-p6-tools-progress-line'), 'title')) === 'Not available yet' && await pg.isDisabled(T('rb-p6-tools-progress-line')), 'Progress Line: disabled, not available yet');
  ok(await pg.$$eval('.ribbon svg.p6i', els => els.length >= 130), 'colour icons draw');
  if (SHOTS) await pg.screenshot({ path: SHOTS + '/p6-toolbars-' + scheme + '.png', clip: { x: 0, y: 0, width: 1707, height: 330 } });

  const zoom = () => pg.evaluate(() => { const s = (document.querySelector('[data-testid="gantt-zoom-select"]') || {}).textContent; return s; });
  await pg.click(T('rb-p6-toplayout-gantt-chart')); await pg.waitForSelector(T('gantt-zoom-select'));
  const z0 = await zoom(); await pg.click(T('rb-p6-display-zoom-out')); await pg.waitForTimeout(300); const z1 = await zoom();
  ok(z0 !== z1, 'Zoom Out moves the timescale: ' + z0 + ' -> ' + z1);
  await pg.click(T('rb-p6-display-zoom-in')); await pg.waitForTimeout(300); ok((await zoom()) === z0, 'Zoom In moves it back');
  await pg.click(T('rb-p6-project-projects')); await pg.waitForTimeout(400);
  ok(await pg.$(T('hdr-home') + ', ' + T('projects-page') + ', [data-testid^="proj"]') !== null, 'Projects opens the Projects screen');
  await pg.click(T('rb-p6-toplayout-gantt-chart')); await pg.waitForSelector(T('gantt-zoom-select'));
  await pg.click(T('rb-p6-find-find')); await pg.waitForTimeout(300);
  ok(await pg.$('[data-testid^="wq-find"]') !== null, 'Find opens the find bar'); await pg.keyboard.press('Escape');
  await pg.click(T('rb-p6-reports-checker')); await pg.waitForSelector(T('ws-win-F85'), { timeout: 8000 }).catch(() => {});
  ok(await pg.$(T('ws-win-F85')) !== null, 'Project Checker opens the health checks');

  // Add or remove buttons: a default-off button comes on and goes off again
  await pg.click(T('rb-tb-menu-p6-project')); await pg.waitForSelector(T('rb-tb-pop'));
  const row = await pg.locator(T('rb-tb-pop') + ' [role="menuitemcheckbox"]', { hasText: 'Thresholds' });
  ok((await row.getAttribute('aria-checked')) === 'false', 'Thresholds is off by default');
  await row.click(); await pg.waitForSelector(T('rb-p6-action-thresholds')); ok(true, 'Add or remove buttons: Thresholds shows');
  await pg.click(T('rb-tb-reset')); await pg.waitForTimeout(200);
  ok(await pg.$(T('rb-p6-action-thresholds')) === null, 'Reset: it goes off again');

  // the right-click checklist lists the same 20
  await pg.locator(T('ribbon')).click({ button: 'right', position: { x: 1690, y: 4 } }); await pg.waitForSelector(T('rb-toolbars'));
  const list = await pg.$$eval(T('rb-toolbars') + ' [data-testid^="rb-tb-item-p6-"]', els => els.map(e => e.querySelector('span:nth-of-type(2)').textContent));
  ok(JSON.stringify(list) === JSON.stringify(fix.toolbars.map(t => t.toolbar)), 'checklist: the 20 in order');
  await pg.keyboard.press('Escape');
  ok(!errs.length, 'no console error' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ').slice(0, 300) : ''));
  await ctx.close();
}
await browser.close();
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
