// Playwright UI verification for PR3: S02 Data Table (one-row toolbar, 28px/32px rows, role column presets, S04 3-metric status strip)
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
  const port = 4370 + Math.floor(Math.random() * 200);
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

    await page.goto(srv.url + 'demo#tab=data', { waitUntil: 'domcontentloaded' });
    await dismissWelcome(page);
    await page.goto(srv.url + 'demo#tab=data', { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="data-toolbar"]', { timeout: 15000 });

    // Old UI: separate .dta-tools exists, no 3-metric strip, no density toggle
    assert.equal(await page.locator('.dta-tools').count(), 1, 'Old UI keeps .dta-tools');
    assert.equal(await page.locator('[data-testid="data-cs-strip"]').count(), 0, 'Old UI hides 3-metric strip');
    await page.screenshot({ path: path.join(SHOTS, 'pr3-s02-old-1440.png') });

    // New UI: single-row toolbar, 0 .dta-tools, P6 Progress default, 28px/32px density toggle, 3-metric strip
    if (await page.locator('[data-testid="hdr-right-toggle"].is-collapsed').count()) {
      await page.click('[data-testid="hdr-right-toggle"]');
    }
    await page.click('[data-testid="settings-toggle"]');
    await page.click('[data-testid="ui-mode-new"]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="data-density-toggle"]', { timeout: 5000 });
    assert.equal(await page.locator('.dta-tools').count(), 0, 'New UI collapses .dta-tools into single bar');
    assert.equal(await page.getAttribute('[data-testid="data-preset-p6"]', 'aria-checked'), 'true', 'P6 Progress preset default in New UI');
    assert.equal(await page.locator('[data-testid="data-cs-dd"]').isVisible(), true);
    assert.equal(await page.locator('[data-testid="data-cs-finish"]').isVisible(), true);
    assert.equal(await page.locator('[data-testid="data-cs-crit"]').isVisible(), true);

    // Toggle density 28px -> 32px and back
    await page.click('[data-testid="data-density-toggle"]');
    const dAttr = await page.getAttribute('[data-testid="data-main"]', 'data-density');
    assert.equal(dAttr, 'comfortable', 'Density switches to comfortable (32px)');
    await page.click('[data-testid="data-density-toggle"]');
    assert.equal(await page.getAttribute('[data-testid="data-main"]', 'data-density'), 'compact', 'Density switches back to compact (28px)');

    // Toggle critical filter in status strip
    await page.click('[data-testid="data-cs-crit"]');
    assert.equal(await page.getAttribute('[data-testid="data-cs-crit"]', 'aria-pressed'), 'true');
    await page.click('[data-testid="data-cs-crit"]');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    assert.equal(overflow, false, '0 overflow at 1440x900');
    await page.screenshot({ path: path.join(SHOTS, 'pr3-s02-new-1440.png') });
    assert.equal(errors.length, 0, '0 desktop errors: ' + errors.join('; '));
    await ctx.close();

    // Mobile 390x844
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mpage = await mctx.newPage();
    const merrors = [];
    mpage.on('pageerror', e => merrors.push('pageerror: ' + e.message));
    await mpage.goto(srv.url + 'demo#tab=data', { waitUntil: 'domcontentloaded' });
    await dismissWelcome(mpage);
    await mpage.evaluate(() => localStorage.setItem('solv.uiMode.v1', 'new'));
    await mpage.goto(srv.url + 'demo#tab=data', { waitUntil: 'networkidle' });
    await mpage.waitForTimeout(500);
    const mOverflow = await mpage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    assert.equal(mOverflow, true, '0 horizontal overflow on mobile 390x844');
    await mpage.screenshot({ path: path.join(SHOTS, 'pr3-s02-new-390.png') });
    assert.equal(merrors.length, 0, '0 mobile errors: ' + merrors.join('; '));
    await mctx.close();

    console.log('PASS  PR3 S02 Data Table + S04 Status Strip Playwright verified (1440x900 & 390x844, 0 errors, 0 overflow)');
  } finally {
    await browser.close();
    srv.close();
  }
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});
