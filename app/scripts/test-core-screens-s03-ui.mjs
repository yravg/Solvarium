// Playwright UI verification for PR4: S03 Activity Inspector (5 named sections + unified Resources + counted Advanced disclosure)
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
  const port = 4470 + Math.floor(Math.random() * 200);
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

    // Click first actual activity row in Gantt (not a WBS group row)
    const firstRow = page.locator('[role="row"][aria-selected]').first();
    await firstRow.waitFor({ state: 'visible', timeout: 8000 });
    await firstRow.click();
    await page.waitForTimeout(300);

    // Open docked Inspector Properties pane if not already open
    const propsBtn = page.locator('[data-testid="insp-tab-props"]');
    await propsBtn.waitFor({ state: 'visible', timeout: 8000 });
    if ((await propsBtn.getAttribute('aria-pressed')) !== 'true') {
      await propsBtn.click();
      await page.waitForTimeout(400);
    }

    // Old UI: insp-props-new must NOT be rendered
    assert.equal(await page.locator('[data-testid="insp-props-new"]').count(), 0, 'New UI Inspector hidden in Old UI');
    await page.screenshot({ path: path.join(SHOTS, 'pr4-s03-old-1440.png') });

    // Switch to New UI via Settings menu
    if (await page.locator('[data-testid="hdr-right-toggle"].is-collapsed').count()) {
      await page.click('[data-testid="hdr-right-toggle"]');
    }
    await page.click('[data-testid="settings-toggle"]');
    await page.click('[data-testid="ui-mode-new"]');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);

    // Ensure Inspector is open and activity selected
    if (!(await page.locator('[data-testid="insp-props-new"]').isVisible().catch(() => false))) {
      if (await firstRow.isVisible().catch(() => false)) await firstRow.click();
      await page.waitForTimeout(300);
    }
    await page.waitForSelector('[data-testid="insp-props-new"]', { timeout: 8000 });

    // Verify all 5 named sections + counted Advanced disclosure
    for (const tid of ['insp-sec-overview', 'insp-sec-dates', 'insp-sec-relationships', 'insp-sec-resources', 'insp-sec-progress', 'insp-sec-advanced']) {
      assert.equal(await page.locator(`[data-testid="${tid}"]`).isVisible(), true, `${tid} visible in New UI`);
    }
    assert.equal(await page.locator('[data-testid="insp-card-res-edit"]').count(), 0, 'No duplicate Resources card in New UI');

    // Expand counted Advanced disclosure
    assert.equal(await page.locator('[data-testid="insp-adv-body"]').count(), 0, 'Advanced collapsed by default');
    await page.click('[data-testid="insp-adv-toggle"]');
    await page.waitForSelector('[data-testid="insp-adv-body"]', { timeout: 3000 });
    assert.equal(await page.getAttribute('[data-testid="insp-adv-toggle"]', 'aria-expanded'), 'true');

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    assert.equal(overflow, false, '0 overflow at 1440x900');
    await page.screenshot({ path: path.join(SHOTS, 'pr4-s03-new-1440.png') });
    assert.equal(errors.length, 0, '0 errors: ' + errors.join('; '));
    await ctx.close();

    console.log('PASS  PR4 S03 Activity Inspector Playwright verified (1440x900, 5 sections + counted Advanced, 0 duplicate Resources, 0 errors)');
  } finally {
    await browser.close();
    srv.close();
  }
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});
