import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { PLANNER_GUIDES, TASK_GUIDES, SECONDARY_SCREEN_GUIDES } from '../src/help/plannerGuidesMap.js';

const BASE = (process.env.SOLV_URL || 'https://solvarium.tail314bf8.ts.net').replace(/\/$/, '');
const SHOT_DIR = process.env.SHOT_DIR || '';
if (SHOT_DIR) mkdirSync(SHOT_DIR, { recursive: true });

async function runViewport(browser, name, viewport) {
  const ctx = await browser.newContext({ viewport, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const t = m.text();
      if (!t.includes('favicon') && !t.includes('401') && !t.includes('ERR_CONNECTION_REFUSED')) {
        consoleErrors.push(t);
      }
    }
  });

  // 1. Verify built /docs/ secondary screen guide pages return HTTP 200 and render with 0 overflow
  for (const slug of [
    'screen-f19-scheduling-options.html',
    'screen-f46-earned-value.html',
    'screen-f43-analyze-risks.html',
    'screen-f72-time-location.html',
    'screen-f117-vessel-movement.html',
    'screen-f157-simops-board.html',
    'screen-f187-bim-workspace.html',
    'screen-f189-contract.html',
    'screen-f216-check-setup.html',
  ]) {
    const res = await page.request.get(`${BASE}/docs/${slug}`);
    assert.equal(res.status(), 200, `${name}: /docs/${slug} returned ${res.status()}`);
  }
  await page.goto(`${BASE}/docs/screen-f46-earned-value.html`, { waitUntil: 'domcontentloaded', timeout: 25000 });
  const docsH1 = await page.locator('main h1').innerText();
  assert.ok(docsH1.includes('F46') && docsH1.includes('Earned Value'), `${name}: /docs/screen-f46 H1="${docsH1}"`);
  const docsOv = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  assert.ok(docsOv.sw <= docsOv.iw + 2, `${name}: /docs/screen-f46 overflow ${docsOv.sw} > ${docsOv.iw}`);
  if (SHOT_DIR) await page.screenshot({ path: path.join(SHOT_DIR, `01-docs-f46-${name}.png`) });

  // 2. Open F46 in /demo?r=46, dismiss welcome, click window ? Help -> Open guide -> lands directly on screen-f46-earned-value
  await page.goto(`${BASE}/demo?r=46`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="planner-welcome"], [data-testid="planner-checklist"], [data-testid="ws-win-F46"]', { timeout: 15000 });
  const roleBtn = page.locator('[data-testid="planner-role-p6"]');
  if (await roleBtn.isVisible().catch(() => false)) {
    await roleBtn.click();
    await page.waitForTimeout(250);
  }
  const minBtn = page.locator('[data-testid="planner-checklist-min"]');
  if (await minBtn.isVisible().catch(() => false)) {
    await minBtn.click();
    await page.waitForTimeout(200);
  }

  if (viewport.width >= 1024) {
    const f46Win = page.locator('[data-testid="ws-win-F46"]');
    await f46Win.waitFor({ state: 'visible', timeout: 15000 });
    await f46Win.locator('[data-testid^="ws-help-"]').first().click();
    const guideBtn = page.locator('[data-testid^="ws-help-guide-"]').first();
    await guideBtn.waitFor({ state: 'visible', timeout: 8000 });
    await guideBtn.click();
    await page.waitForSelector('[data-testid="f220-open-screen-f46-earned-value"]', { timeout: 10000 });
    const f220Title = await page.locator('[data-testid="f220-title"]').innerText();
    assert.ok(f220Title.includes('F46'), `${name}: expected F46 guide title, got "${f220Title}"`);
    if (SHOT_DIR) await page.screenshot({ path: path.join(SHOT_DIR, `02-f46-to-f220-${name}.png`) });
  } else {
    // Mobile: open F220 directly and verify filter pills + search
    await page.goto(`${BASE}/demo?r=220`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('[data-testid="f220"]', { timeout: 15000 });
  }

  // 3. Test F220 filter pills (All / Tasks / Screens) and search by F-number
  await page.locator('[data-testid="f220-filter-screen"]').click();
  const screenCount = await page.locator('[data-testid="f220-count"]').innerText();
  assert.ok(screenCount.includes(`${SECONDARY_SCREEN_GUIDES.length} of ${PLANNER_GUIDES.length}`), `${name}: screen filter count "${screenCount}"`);

  await page.locator('[data-testid="f220-filter-task"]').click();
  const taskCount = await page.locator('[data-testid="f220-count"]').innerText();
  assert.ok(taskCount.includes(`${TASK_GUIDES.length} of ${PLANNER_GUIDES.length}`), `${name}: task filter count "${taskCount}"`);

  await page.locator('[data-testid="f220-filter-all"]').click();
  await page.locator('[data-testid="f220-search"]').fill('F157');
  await page.waitForTimeout(200);
  await page.locator('[data-testid="f220-guide-screen-f157-simops-board"]').click();
  await page.waitForSelector('[data-testid="f220-open-screen-f157-simops-board"]', { timeout: 8000 });
  if (SHOT_DIR) await page.screenshot({ path: path.join(SHOT_DIR, `03-f220-f157-${name}.png`) });

  const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  assert.ok(ov.sw <= ov.iw + 2, `${name}: horizontal overflow ${ov.sw} > ${ov.iw}`);
  assert.equal(pageErrors.length, 0, `${name}: pageErrors=${JSON.stringify(pageErrors)}`);
  assert.equal(consoleErrors.length, 0, `${name}: consoleErrors=${JSON.stringify(consoleErrors)}`);
  console.log(`  ✓ ${name} (${viewport.width}x${viewport.height}) passed: 0 pageErrors, 0 consoleErrors, overflow=${ov.sw}/${ov.iw}`);
  await ctx.close();
}

const browser = await chromium.launch({ headless: true });
try {
  await runViewport(browser, 'desktop', { width: 1440, height: 900 });
  await runViewport(browser, 'mobile', { width: 390, height: 844 });
} finally {
  await browser.close();
}
console.log('✓ secondary-screen-guides UI suite passed');
