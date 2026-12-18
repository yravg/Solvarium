import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.SOLV_URL || 'https://solvarium.tail314bf8.ts.net';
const SHOT_DIR = process.env.SHOT_DIR || '';

async function runDesktop(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(BASE + '/demo#tab=gantt', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(800);
  if (await page.locator('[data-testid="planner-role-p6"]').isVisible().catch(() => false)) {
    await page.click('[data-testid="planner-role-p6"]');
    await page.waitForTimeout(300);
  }
  const minBtn = page.locator('[data-testid="planner-checklist"] button').filter({ hasText: /–|Hide|×/ }).first();
  if (await minBtn.isVisible().catch(() => false)) await minBtn.click();

  // PEF-05: Simple / Full buttons have descriptive tooltips
  const simpleTip = await page.getAttribute('[data-testid="simple-switch-simple"]', 'title');
  const fullTip = await page.getAttribute('[data-testid="simple-switch-full"]', 'title');
  assert.ok(simpleTip && simpleTip.includes('Ctrl+Shift+M'), `expected Simple tooltip, got: ${simpleTip}`);
  assert.ok(fullTip && fullTip.includes('Ctrl+Shift+M'), `expected Full tooltip, got: ${fullTip}`);

  // PEF-01: Switching to Primavera P6 closes mode popover & backdrop immediately
  await page.click('[data-testid="hdr-mode"]');
  await page.waitForSelector('[data-testid="mode-p6"]', { timeout: 5000 });
  await page.click('[data-testid="mode-p6"]');
  await page.waitForTimeout(400);
  const popVisible = await page.locator('[data-testid="mode-pop"]').isVisible().catch(() => false);
  const bdVisible = await page.locator('.menu-backdrop').isVisible().catch(() => false);
  assert.equal(popVisible, false, 'mode-pop must close after clicking Primavera P6');
  assert.equal(bdVisible, false, 'menu-backdrop must not remain stuck after mode switch');

  // PEF-03: Data Date is visible at 1440x900 and clicking it opens F218
  const ddBtn = page.locator('[data-testid="ws-sb-date"]');
  assert.equal(await ddBtn.isVisible(), true, 'ws-sb-date must be visible at 1440x900');
  const ddText = (await ddBtn.textContent() || '').trim();
  assert.match(ddText, /data date/i, `expected Data date text, got: ${ddText}`);
  await ddBtn.click();
  await page.waitForSelector('[data-testid="ws-win-F218"]', { timeout: 8000 });
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/01-datadate-f218-desktop.png` });
  await page.click('[data-testid="ws-close-F218"]');
  await page.waitForTimeout(250);

  // PEF-04: Open F209 Baselines Manager -> Add auto-assigns Project Baseline; Delete requires confirmation
  await page.click('[data-testid="p6-menu-btn-project"]');
  await page.waitForTimeout(200);
  await page.locator('[role="menu"] [role="menuitem"]:has-text("Maintain Baselines")').first().click();
  await page.waitForSelector('[data-testid="ws-win-F209"]', { timeout: 8000 });
  await page.click('[data-testid="f209-add"]');
  await page.waitForTimeout(400);
  const banner = await page.textContent('[data-testid="f209-banner"]');
  assert.match(banner || '', /assigned as Project Baseline/i, `expected auto-assign banner, got: ${banner}`);

  // Clicking Delete opens confirmation bar and does not delete yet
  await page.click('[data-testid="f209-delete"]');
  await page.waitForSelector('[data-testid="f209-confirm"]', { timeout: 5000 });
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/02-f209-confirm-desktop.png` });
  await page.click('[data-testid="f209-confirm-cancel"]');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('[data-testid="f209-confirm"]').isVisible().catch(() => false), false, 'confirm bar must hide on Cancel');
  const textAfterCancel = await page.textContent('[data-testid="ws-win-F209"]');
  assert.match(textAfterCancel || '', /1 Stored/, 'baseline must survive Cancel');

  // PEF-02: With F209 floating window STILL OPEN, P6 top menu Tools -> Update Progress... must be clickable!
  await page.click('[data-testid="p6-menu-btn-tools"]');
  await page.waitForTimeout(200);
  const updItem = page.locator('[role="menu"] [role="menuitem"]:has-text("Update Progress")').first();
  assert.equal(await updItem.isVisible(), true, 'Tools -> Update Progress must be visible');
  await updItem.click({ timeout: 5000 });
  await page.waitForTimeout(400);
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/03-p6-menu-over-window-desktop.png` });

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflow, true, 'desktop horizontal overflow detected');
  assert.equal(pageErrors.length, 0, `desktop pageErrors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `desktop consoleErrors: ${consoleErrors.join('; ')}`);
  await ctx.close();
  console.log('PASS  desktop 1440x900 (PEF-01..PEF-05, 0 errors, 0 overflow)');
}

async function runMobile(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(BASE + '/demo#tab=home', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(800);
  if (await page.locator('[data-testid="planner-role-new"]').isVisible().catch(() => false)) {
    await page.click('[data-testid="planner-role-new"]');
    await page.waitForTimeout(300);
  }
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/04-mobile-390x844.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflow, true, 'mobile 390x844 horizontal overflow detected');
  assert.equal(pageErrors.length, 0, `mobile pageErrors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `mobile consoleErrors: ${consoleErrors.join('; ')}`);
  await ctx.close();
  console.log('PASS  mobile 390x844 (0 errors, 0 overflow)');
}

const browser = await chromium.launch();
try {
  await runDesktop(browser);
  await runMobile(browser);
} finally {
  await browser.close();
}
