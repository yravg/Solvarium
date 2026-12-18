import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.SOLV_URL || 'https://solvarium.tail314bf8.ts.net';
const SHOT_DIR = process.env.SHOT_DIR || '';

async function runViewport(browser, name, viewport) {
  const ctx = await browser.newContext({ viewport, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  // 1. Check /docs/ and a guide page return HTTP 200 (GWF-03)
  const docsRes = await page.request.get(BASE + '/docs/');
  assert.equal(docsRes.status(), 200, `${name}: /docs/ returned ${docsRes.status()}`);
  const guideRes = await page.request.get(BASE + '/docs/15-baselines-and-compare.html');
  assert.equal(guideRes.status(), 200, `${name}: /docs/15-baselines-and-compare.html returned ${guideRes.status()}`);

  // 2. Open /demo?r=3 (GWF-02: single-digit deep link opens F03 Calendars)
  await page.goto(BASE + '/demo?r=3', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('[data-testid="planner-welcome"], [data-testid="planner-checklist"]', { timeout: 15000 });
  if (viewport.width >= 1024) {
    await page.waitForSelector('[data-testid="ws-win-F03"]', { timeout: 15000 });
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/01-deeplink-r3-${name}.png` });
  }

  // Dismiss welcome -> select P6 role so checklist is visible
  const roleBtn = page.locator('[data-testid="planner-role-p6"]');
  if (await roleBtn.isVisible()) await roleBtn.click();
  await page.waitForSelector('[data-testid="planner-checklist"]', { timeout: 10000 });

  // 3. Click a Start here checklist step "Guide" link -> opens F220 to exact guide
  await page.click('[data-testid="planner-step-guide-baseline"]');
  await page.waitForSelector('[data-testid="f220-open-baselines-and-compare"]', { timeout: 10000 });
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/02-checklist-guide-${name}.png` });

  // 4. Launch a guided tour, step to last step, click "Open guide" -> opens F220 to tour's guide
  await page.click('[data-testid="planner-tour-launch-baselines"]');
  await page.waitForSelector('[data-testid="guided-tour-card"]', { timeout: 10000 });
  await page.click('[data-testid="guided-tour-next"]');
  await page.waitForSelector('[data-testid="guided-tour-guide"]', { timeout: 5000 });
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/03-tour-last-step-${name}.png` });
  await page.click('[data-testid="guided-tour-guide"]');
  await page.waitForSelector('[data-testid="f220-open-baselines-and-compare"]', { timeout: 10000 });

  // 5. Desktop checks: Window "?" help popover -> Open guide (mapped + index fallback) & GWF-01 Ctrl+K F17
  if (viewport.width >= 1024) {
    // Open F218 via checklist, click its "?" popover -> "Open guide" -> F220 weekly-progress-lookahead
    await page.click('[data-testid="planner-step-go-progress"]');
    const f218Win = page.locator('[data-testid="ws-win-F218"]');
    await f218Win.waitFor({ state: 'visible', timeout: 10000 });
    const helpBtn = f218Win.locator('[data-testid^="ws-help-"]').first();
    await helpBtn.click();
    const guideBtn = page.locator('[data-testid^="ws-help-guide-"]').first();
    await guideBtn.waitFor({ state: 'visible', timeout: 5000 });
    await guideBtn.click();
    await page.waitForSelector('[data-testid="f220-open-weekly-progress-lookahead"]', { timeout: 10000 });
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/04-window-help-guide-${name}.png` });

    // GWF-01: Ctrl+K -> type F17 -> top row must be open:F17 (not F174)
    await page.keyboard.press('Control+k');
    await page.waitForSelector('[data-testid="wq-palette-input"]', { timeout: 5000 });
    await page.fill('[data-testid="wq-palette-input"]', 'F17');
    const firstRowId = await page.locator('[data-testid^="wq-pal-row-"]').first().getAttribute('data-testid');
    assert.equal(firstRowId, 'wq-pal-row-open:F17', `${name}: expected F17 first in Ctrl+K, got ${firstRowId}`);
    await page.keyboard.press('Escape');
  }

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflow, true, `${name}: horizontal overflow detected`);
  assert.equal(pageErrors.length, 0, `${name}: pageErrors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `${name}: consoleErrors: ${consoleErrors.join('; ')}`);
  await ctx.close();
  console.log(`  ✓ ${name} (${viewport.width}x${viewport.height}) passed: /docs 200, ?r=3 -> F03, checklist/tour/window guides -> F220, Ctrl+K F17 #1, 0 pageerror, 0 console error, 0 overflow`);
}

const browser = await chromium.launch({ headless: true });
try {
  console.log(`help-guide-links UI verification against ${BASE}`);
  await runViewport(browser, 'desktop', { width: 1440, height: 900 });
  await runViewport(browser, 'mobile', { width: 390, height: 844 });
  console.log('✓ help-guide-links UI suite passed');
} finally {
  await browser.close();
}
