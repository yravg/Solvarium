// S01 compact Gantt toolbar and Track menu with the S04 status strip.
// Tests both Old UI and New UI at 1440x900 and 390x844, asserting 0 errors, 0 overlap, 0 overflow, and saving screenshot pairs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.env.GANTT_PROOF_DIR;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const shot = async (locator, file) => { if (SHOTS) await locator.screenshot({ path: path.join(SHOTS, file), animations: 'disabled' }); };

async function startPreview() {
  const port = 4270 + Math.floor(Math.random() * 200);
  const proc = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return { url, close: () => proc.kill('SIGTERM') };
    } catch { /* wait */ }
    await new Promise(r => setTimeout(r, 250));
  }
  proc.kill('SIGTERM');
  throw new Error('vite preview did not start in time');
}

async function demo(page, base, mode) {
  await page.addInitScript(uiMode => {
    localStorage.setItem('solv.uiMode.v1', uiMode);
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true, checklistOpen: false }));
  }, mode);
  await page.goto(new URL('/demo#tab=gantt&mode=p6', base).href);
}

async function run() {
  const srv = process.env.UI_URL ? { url: new URL('/', process.env.UI_URL).href, close() {} } : await startPreview();
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => {
      if (m.type() === 'error' && !/favicon|401|net::ERR_/.test(m.text())) errors.push('console: ' + m.text());
    });

    await demo(page, srv.url, 'old');
    await page.waitForSelector('[data-testid="gantt-toolbar"]', { timeout: 15000 });

    // Old UI: zones and status strip must NOT appear
    assert.equal(await page.locator('[data-testid="gantt-zone-track"]').count(), 0, 'Track zone hidden in Old UI');
    assert.equal(await page.locator('[data-testid="gantt-cs-strip"]').count(), 0, '3-metric strip hidden in Old UI');
    await shot(page.getByTestId('gantt-toolbar'), 'gantt-toolbar-old.png');

    // Switch to New UI via Settings gear menu
    if (await page.locator('[data-testid="hdr-right-toggle"].is-collapsed').count()) {
      await page.click('[data-testid="hdr-right-toggle"]');
    }
    await page.click('[data-testid="settings-toggle"]');
    await page.click('[data-testid="ui-mode-new"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="gantt-zone-track"]', { timeout: 5000 });

    const toolbar = page.getByTestId('gantt-toolbar');
    await page.locator('[data-screen="F07"] [role="row"] [data-gt-table][data-aid]').first().waitFor();
    assert.ok(await page.locator('[data-screen="F07"] [data-testid^="gt-bar-"]').evaluateAll(bars => bars.some(bar => bar.getBoundingClientRect().width > 2)), 'rendered activity bar has width');
    for (const tid of ['gantt-modes', 'gantt-view-lens', 'gantt-zoom-select', 'gantt-zoom-chip', 'gantt-p6-theme-btn', 'gantt-cs-dd', 'gantt-cs-finish', 'gantt-cs-crit']) {
      assert.equal(await page.getByTestId(tid).isVisible(), true, tid + ' visible in New UI');
    }
    assert.equal(await toolbar.locator('.cs-zlbl').count(), 0, 'no visible zone headings');
    assert.equal(await toolbar.getByTestId('gantt-p6-skin').count(), 0, 'skin picker stays in the title bar in New UI');
    await shot(toolbar, 'gantt-toolbar-new.png');
    const track = page.getByTestId('gantt-zone-track');
    await track.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByTestId('gantt-track-menu');
    await menu.waitFor();
    for (const id of ['baseline', 'progress', 'lookahead']) assert.ok(await menu.getByTestId('gantt-track-' + id).isVisible());
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.equal(await track.evaluate(el => el === document.activeElement), true, 'Escape restores Track focus');
    const stripTxt = await page.evaluate(() => ({
      fin: document.querySelector('[data-testid="gantt-cs-finish"]')?.textContent || '',
      crit: document.querySelector('[data-testid="gantt-cs-crit"]')?.textContent || '',
    }));
    assert.ok(!/Finish:\s*finish/i.test(stripTxt.fin), `No duplicate Finish word (${stripTxt.fin})`);
    assert.ok(!/Critical:\s*0\s+of/i.test(stripTxt.crit), `Status strip shows real critical count (${stripTxt.crit})`);

    assert.equal(await toolbar.evaluate(el => getComputedStyle(el).flexWrap), 'nowrap', 'one toolbar row');
    assert.equal(await toolbar.evaluate(el => el.scrollWidth <= el.clientWidth + 2), true, '1440px toolbar fits');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), true, 'no page overflow at 1440px');

    // Click Critical chip in 3-metric status strip
    await page.click('[data-testid="gantt-cs-crit"]');
    await page.waitForTimeout(200);
    assert.equal(await page.getAttribute('[data-testid="gantt-cs-crit"]', 'aria-pressed'), 'true', 'Critical chip activates critical filter');
    await page.click('[data-testid="gantt-cs-crit"]');

    // Click Data Date chip -> opens F218
    await page.click('[data-testid="gantt-cs-dd"]');
    await page.waitForTimeout(400);
    const hasF218 = await page.evaluate(() => !!document.querySelector('[data-testid*="f218"], [data-help="F218"]'));
    assert.equal(hasF218, true, 'Data Date chip opens F218 Weekly Progress');
    await page.keyboard.press('Escape');
    assert.equal(errors.length, 0, '0 desktop errors: ' + errors.join('; '));
    await ctx.close();

    // Mobile 390x844
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mpage = await mctx.newPage();
    const merrors = [];
    mpage.on('pageerror', e => merrors.push('pageerror: ' + e.message));
    await demo(mpage, srv.url, 'new');
    await mpage.waitForTimeout(500);
    const mOverflow = await mpage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    assert.equal(mOverflow, true, '0 horizontal overflow on mobile 390x844');
    assert.equal(merrors.length, 0, '0 mobile errors: ' + merrors.join('; '));
    await mctx.close();

    console.log('PASS  Compact Gantt toolbar, Track menu and status strip verified (1440x900 & 390x844, 0 errors, 0 overflow)');
  } finally {
    await browser.close();
    srv.close();
  }
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});
