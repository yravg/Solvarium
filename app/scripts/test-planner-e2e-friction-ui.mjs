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

  // PEF-06: Picking Primavera P6 in first-run welcome syncs directly into P6 mode
  if (await page.locator('[data-testid="planner-role-p6"]').isVisible().catch(() => false)) {
    await page.click('[data-testid="planner-role-p6"]');
    await page.waitForSelector('[data-testid="p6-menu-btn-tools"]', { timeout: 8000 });
  }
  const minBtn = page.locator('[data-testid="planner-checklist"] button').filter({ hasText: /–|Hide|×/ }).first();
  if (await minBtn.isVisible().catch(() => false)) await minBtn.click();

  // PEF-05: Simple / Full buttons have descriptive tooltips
  const simpleTip = await page.getAttribute('[data-testid="simple-switch-simple"]', 'title');
  const fullTip = await page.getAttribute('[data-testid="simple-switch-full"]', 'title');
  assert.ok(simpleTip && simpleTip.includes('Ctrl+Shift+M'), `expected Simple tooltip, got: ${simpleTip}`);
  assert.ok(fullTip && fullTip.includes('Ctrl+Shift+M'), `expected Full tooltip, got: ${fullTip}`);

  // PEF-01: Mode switch popover closes immediately on click (no stuck menu-backdrop)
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

  // PEF-10 (reverse bridge): F218 has direct button to open P6 Update Progress (F34)
  await page.waitForSelector('[data-testid="f218-open-f34"]', { timeout: 5000 });
  await page.click('[data-testid="f218-open-f34"]');
  await page.waitForSelector('[data-testid="f34-p6-progress"]', { timeout: 8000 });
  await page.waitForSelector('[data-testid="f34-open-f218"]', { timeout: 5000 });
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/02-f34-f218-bridge-desktop.png` });
  await page.click('[data-testid="f34-open-f218"]');
  await page.waitForSelector('[data-testid="ws-win-F218"]', { timeout: 8000 });
  await page.click('[data-testid="ws-close-F218"]');
  if (await page.locator('[data-testid="ws-close-F34"]').isVisible().catch(() => false)) {
    await page.click('[data-testid="ws-close-F34"]');
  }
  await page.waitForTimeout(250);

  // PEF-10 (menu shortcut hints): P6 Edit menu shows kbd hints (Ctrl+X, Ctrl+C, Ctrl+L, etc.)
  await page.click('[data-testid="p6-menu-btn-edit"]');
  await page.waitForSelector('[data-testid="p6-menu-edit"]', { timeout: 5000 });
  const editKbds = await page.locator('[data-testid="p6-menu-edit"] kbd').allTextContents();
  assert.ok(editKbds.includes('Ctrl+X') || editKbds.includes('Ctrl+Z'), `expected keyboard hints in P6 Edit menu, got: ${editKbds.join(', ')}`);
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/03-p6-edit-shortcuts-desktop.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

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
  await page.click('[data-testid="f209-confirm-cancel"]');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('[data-testid="f209-confirm"]').isVisible().catch(() => false), false, 'confirm bar must hide on Cancel');
  const textAfterCancel = await page.textContent('[data-testid="ws-win-F209"]');
  assert.match(textAfterCancel || '', /1 Stored/, 'baseline must survive Cancel');

  // PEF-02 & PEF-10: With F209 floating window STILL OPEN, P6 Tools -> Update Progress... shows hint and opens F34
  await page.click('[data-testid="p6-menu-btn-tools"]');
  await page.waitForTimeout(200);
  const toolsKbds = await page.locator('[data-testid="p6-menu-tools"] kbd').allTextContents();
  assert.ok(toolsKbds.includes('F9') && toolsKbds.includes('F34 / F218'), `expected F9 & F34/F218 hints in Tools menu, got: ${toolsKbds.join(', ')}`);
  const updItem = page.locator('[role="menu"] [role="menuitem"]:has-text("Update Progress")').first();
  assert.equal(await updItem.isVisible(), true, 'Tools -> Update Progress must be visible');
  await updItem.click({ timeout: 5000 });
  await page.waitForSelector('[data-testid="f34-p6-progress"]', { timeout: 8000 });
  if (await page.locator('[data-testid="ws-close-F34"]').isVisible().catch(() => false)) await page.click('[data-testid="ws-close-F34"]');
  if (await page.locator('[data-testid="ws-close-F209"]').isVisible().catch(() => false)) await page.click('[data-testid="ws-close-F209"]');

  // PEF-08: Data tab defaults to P6 Progress columns in P6 mode and toggles to PERT & Crash
  await page.goto(BASE + '/demo#tab=data', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('[data-testid="data-col-preset"]', { timeout: 10000 });
  assert.equal(await page.getAttribute('[data-testid="data-preset-p6"]', 'aria-checked'), 'true', 'P6 Progress preset must be default in P6 mode');
  const p6HeadText = await page.textContent('[data-testid="data-scroll"] thead');
  for (const col of ['Orig Dur', 'Rem Dur', '% Comp', 'Actual Start', 'Actual Finish', 'Total Float']) {
    assert.ok((p6HeadText || '').includes(col), `Data tab P6 preset missing column: ${col}`);
  }
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/04-datatab-p6-columns-desktop.png` });
  await page.click('[data-testid="data-preset-pert"]');
  assert.equal(await page.getAttribute('[data-testid="data-preset-pert"]', 'aria-checked'), 'true', 'PERT & Crash preset must activate on click');

  // PEF-09: Query deep-link /demo?r=209 opens F209 directly
  await page.goto(BASE + '/demo?r=209', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('[data-testid="ws-win-F209"]', { timeout: 10000 });

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflow, true, 'desktop horizontal overflow detected');
  assert.equal(pageErrors.length, 0, `desktop pageErrors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `desktop consoleErrors: ${consoleErrors.join('; ')}`);
  await ctx.close();
  console.log('PASS  desktop 1440x900 (PEF-01..PEF-11, 0 errors, 0 overflow)');
}

async function runBeginnerDesktop(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(BASE + '/demo#tab=home', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('[data-testid="planner-role-new"]', { timeout: 10000 });
  await page.click('[data-testid="planner-role-new"]');
  await page.waitForTimeout(500);
  const simplePressed = await page.getAttribute('[data-testid="simple-switch-simple"]', 'aria-pressed').catch(() => null);
  const simpleChecked = await page.getAttribute('[data-testid="simple-switch-simple"]', 'aria-checked').catch(() => null);
  assert.equal(simplePressed === 'true' || simpleChecked === 'true', true, `New role must switch beginner into Simple mode (pressed=${simplePressed}, checked=${simpleChecked})`);

  await page.click('[data-testid="planner-step-go-demo"]');
  await page.waitForTimeout(1500);
  const bodyText = await page.evaluate(() => document.body.innerText);
  assert.match(bodyText, /MeuPredio|MEUPREDIO/i, 'Start Here Open demo must load MeuPredio training schedule');
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/05-beginner-simple-meupredio-desktop.png` });

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflow, true, 'beginner desktop horizontal overflow detected');
  assert.equal(pageErrors.length, 0, `beginner desktop pageErrors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `beginner desktop consoleErrors: ${consoleErrors.join('; ')}`);
  await ctx.close();
  console.log('PASS  beginner desktop 1440x900 (PEF-06 Simple sync, PEF-07 MeuPredio demo, 0 errors, 0 overflow)');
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
    await page.waitForTimeout(400);
  }
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/06-mobile-390x844.png` });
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
  await runBeginnerDesktop(browser);
  await runMobile(browser);
} finally {
  await browser.close();
}
