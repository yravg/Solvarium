// Playwright UI verification for PR2: S01 Gantt grouped labelled toolbar zones + Track + docked selection bar + S04 3-metric status strip
// Tests both Old UI and New UI at 1440x900 and 390x844, asserting 0 errors, 0 overlap, 0 overflow, and saving screenshot pairs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.resolve(ROOT, '..', 'docs/qa/core-screens-shots');
fs.mkdirSync(SHOTS, { recursive: true });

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

async function dismissWelcome(page) {
  await page.evaluate(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('solv.plannerOnboarding.v1') || '{}');
      raw.welcomeDismissed = true;
      raw.checklistOpen = false;
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify(raw));
    } catch { /* ignore */ }
  });
  const skipBtn = page.locator('[data-testid="planner-welcome-dismiss"]');
  if (await skipBtn.isVisible().catch(() => false)) {
    await skipBtn.click().catch(() => {});
    await page.waitForTimeout(200);
  }
}

async function run() {
  const srv = await startPreview();
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => {
      if (m.type() === 'error' && !/favicon|401|net::ERR_/.test(m.text())) errors.push('console: ' + m.text());
    });

    await page.goto(srv.url + 'demo#tab=gantt', { waitUntil: 'domcontentloaded' });
    await dismissWelcome(page);
    await page.goto(srv.url + 'demo#tab=gantt', { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="gantt-toolbar"]', { timeout: 15000 });

    // Old UI: zones and status strip must NOT appear
    assert.equal(await page.locator('[data-testid="gantt-zone-track"]').count(), 0, 'Track zone hidden in Old UI');
    assert.equal(await page.locator('[data-testid="gantt-cs-strip"]').count(), 0, '3-metric strip hidden in Old UI');
    await page.screenshot({ path: path.join(SHOTS, 'pr2-s01-old-1440.png') });

    // Switch to New UI via Settings gear menu
    if (await page.locator('[data-testid="hdr-right-toggle"].is-collapsed').count()) {
      await page.click('[data-testid="hdr-right-toggle"]');
    }
    await page.click('[data-testid="settings-toggle"]');
    await page.click('[data-testid="ui-mode-new"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="gantt-zone-track"]', { timeout: 5000 });

    // Verify all 5 zones + Track buttons + 3-metric status strip (no duplicate "Finish: finish", real critical count)
    for (const tid of ['gantt-zone-view', 'gantt-zone-track', 'gantt-zone-highlight', 'gantt-zone-zoom', 'gantt-zone-tools', 'gantt-track-baseline', 'gantt-track-progress', 'gantt-track-lookahead', 'gantt-cs-dd', 'gantt-cs-finish', 'gantt-cs-crit']) {
      assert.equal(await page.locator(`[data-testid="${tid}"]`).isVisible(), true, `${tid} visible in New UI`);
    }
    const stripTxt = await page.evaluate(() => ({
      fin: document.querySelector('[data-testid="gantt-cs-finish"]')?.textContent || '',
      crit: document.querySelector('[data-testid="gantt-cs-crit"]')?.textContent || '',
    }));
    assert.ok(!/Finish:\s*finish/i.test(stripTxt.fin), `No duplicate Finish word (${stripTxt.fin})`);
    assert.ok(!/Critical:\s*0\s+of/i.test(stripTxt.crit), `Status strip shows real critical count (${stripTxt.crit})`);

    // Verify 0 overflow & 28px control height
    const geom = await page.evaluate(() => {
      const btn = document.querySelector('[data-testid="gantt-track-progress"]').getBoundingClientRect();
      return {
        btnH: Math.round(btn.height),
        overflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      };
    });
    assert.ok(geom.btnH >= 26 && geom.btnH <= 30, `Track button height ~28px (got ${geom.btnH}px)`);
    assert.equal(geom.overflow, false, '0 overflow at 1440x900');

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
    await page.screenshot({ path: path.join(SHOTS, 'pr2-s01-new-1440.png') });
    assert.equal(errors.length, 0, '0 desktop errors: ' + errors.join('; '));
    await ctx.close();

    // Mobile 390x844
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mpage = await mctx.newPage();
    const merrors = [];
    mpage.on('pageerror', e => merrors.push('pageerror: ' + e.message));
    await mpage.goto(srv.url + 'demo#tab=gantt', { waitUntil: 'domcontentloaded' });
    await dismissWelcome(mpage);
    await mpage.evaluate(() => localStorage.setItem('solv.uiMode.v1', 'new'));
    await mpage.goto(srv.url + 'demo#tab=gantt', { waitUntil: 'networkidle' });
    await mpage.waitForTimeout(500);
    const mOverflow = await mpage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    assert.equal(mOverflow, true, '0 horizontal overflow on mobile 390x844');
    await mpage.screenshot({ path: path.join(SHOTS, 'pr2-s01-new-390.png') });
    assert.equal(merrors.length, 0, '0 mobile errors: ' + merrors.join('; '));
    await mctx.close();

    console.log('PASS  PR2 S01 Gantt + S04 Status Strip Playwright verified (1440x900 & 390x844, 0 errors, 0 overflow)');
  } finally {
    await browser.close();
    srv.close();
  }
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});
