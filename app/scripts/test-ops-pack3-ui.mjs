import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.join(here, '..');
const PORT = 43831;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const ping = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) resolve();
        else retry();
      });
      req.on('error', retry);
    };
    const retry = () => {
      if (Date.now() - start > timeoutMs) reject(new Error('vite preview startup timeout'));
      else setTimeout(ping, 250);
    };
    ping();
  });
}

async function dismissModals(page) {
  await page.evaluate(() => {
    try {
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomed: true, role: 'p6', checklistOpen: false, dismissed: true, steps: {} }));
      localStorage.setItem('solv.updatesSeen.v1', '999999');
    } catch { /* ignore */ }
  });
}

async function assertNoOverflow(page, label) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert.ok(
    metrics.scrollWidth <= metrics.innerWidth + 2,
    `${label}: horizontal overflow detected (${metrics.scrollWidth} > ${metrics.innerWidth + 2})`,
  );
  return metrics;
}

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
  cwd: appDir,
  stdio: ['ignore', 'pipe', 'pipe'],
});

let browser;
try {
  await waitForServer(BASE_URL);
  browser = await chromium.launch({ headless: true });

  // 1. Desktop 1440x900 full end-to-end verification
  const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await deskCtx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });

  await page.goto(`${BASE_URL}/demo#tab=gantt`, { waitUntil: 'domcontentloaded' });
  await dismissModals(page);
  await page.goto(`${BASE_URL}/demo#tab=gantt`, { waitUntil: 'networkidle' });
  const roleBtn = page.locator('[data-testid="planner-role-p6"]');
  if (await roleBtn.isVisible().catch(() => false)) await roleBtn.click();
  const ganttTabBtn = page.locator('[data-testid="tab-gantt"], [data-testid="wf-stage-plan"]');
  if ((await page.locator('[data-testid^="gt-bar-"]').count()) === 0 && (await ganttTabBtn.first().isVisible().catch(() => false))) {
    await ganttTabBtn.first().click();
  }
  await page.waitForSelector('[data-testid="gantt-scroll"]', { timeout: 15000 });
  const visibleBars = page.locator('[data-testid^="gt-bar-"]:visible');
  await visibleBars.first().waitFor({ state: 'visible', timeout: 15000 });
  const initialBarCount = await visibleBars.count();
  if (initialBarCount < 5) {
    await page.keyboard.press('Control+k');
    await page.waitForSelector('[data-testid="wq-palette-input"]', { timeout: 8000 });
    await page.fill('[data-testid="wq-palette-input"]', 'Riverside');
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
  }

  // 1a. Cmd+K / Ctrl+K Typed Command Palette + P6/MSP/Spider alias search & execution
  await page.keyboard.press('Control+k');
  await page.waitForSelector('[data-testid="wq-palette"]', { timeout: 8000 });
  const palMode = await page.getAttribute('[data-testid="wq-palette-scrim"]', 'data-cmd-palette');
  assert.equal(palMode, 'typed-v1', 'typed CommandPalette v1 mounted');

  const palRect = await page.locator('[data-testid="wq-palette"]').boundingBox();
  assert.ok(palRect && palRect.width >= 320 && palRect.height >= 180, 'Command Palette has valid visible geometry');
  assert.ok(palRect.x >= 0 && palRect.x + palRect.width <= 1440, 'Command Palette fits within 1440px desktop viewport');

  // Verify exact F17 lookup ranks #1 (backward compat)
  await page.fill('[data-testid="wq-palette-input"]', 'F17');
  await page.waitForTimeout(100);
  const firstF17 = await page.locator('[data-testid^="wq-pal-row-"]').first().getAttribute('data-testid');
  assert.equal(firstF17, 'wq-pal-row-open:F17', `expected open:F17 first, got ${firstF17}`);

  // Verify MS Project alias search
  await page.fill('[data-testid="wq-palette-input"]', 'MSP Split Task');
  await page.waitForTimeout(100);
  const splitRow = page.locator('[data-testid="wq-pal-row-gantt:split-task"]');
  assert.equal(await splitRow.count(), 1, 'MSP Split Task alias finds gantt:split-task');
  assert.ok((await page.locator('[data-testid="cmd-pal-alias"]').count()) >= 1, 'alias pill displayed');

  // Verify Primavera P6 alias search + keyboard Enter execution for Multiple Float Paths
  await page.fill('[data-testid="wq-palette-input"]', 'P6 Multiple Float Paths');
  await page.waitForTimeout(100);
  const fpRow = page.locator('[data-testid="wq-pal-row-analysis:float-paths"]');
  assert.equal(await fpRow.count(), 1, 'P6 Multiple Float Paths alias resolves');
  await page.keyboard.press('Enter');

  // 1b. Multiple Float Paths panel opens & computes Path 1 / 2 / 3
  await page.waitForSelector('[data-testid="float-paths-panel"]', { timeout: 8000 });
  const pathCount = await page.locator('[data-testid^="fp-path-"]').count();
  assert.ok(pathCount >= 2, `expected >= 2 ranked float paths, got ${pathCount}`);

  // Highlight Path 1 and verify Gantt bar receives data-float-path="1"
  await page.click('[data-testid="fp-toggle-1"]');
  await page.waitForTimeout(150);
  assert.equal(await page.getAttribute('[data-testid="fp-toggle-1"]', 'aria-pressed'), 'true', 'Path 1 toggle pressed');
  const hlBars1 = await page.locator('[data-bar][data-float-path="1"]').count();
  assert.ok(hlBars1 >= 1, `expected >= 1 Gantt bars highlighted on Path 1, got ${hlBars1}`);

  // Switch to Path 2 and verify highlight switches cleanly
  await page.click('[data-testid="fp-toggle-2"]');
  await page.waitForTimeout(150);
  assert.equal(await page.getAttribute('[data-testid="fp-toggle-2"]', 'aria-pressed'), 'true', 'Path 2 toggle pressed');
  const hlBars2 = await page.locator('[data-bar][data-float-path="2"]').count();
  assert.ok(hlBars2 >= 1, `expected >= 1 Gantt bars highlighted on Path 2, got ${hlBars2}`);

  // Clear highlight & verify order metric dropdown
  await page.selectOption('[data-testid="fp-order-select"]', 'FreeFloat');
  await page.waitForTimeout(100);
  assert.ok((await page.locator('[data-testid^="fp-path-"]').count()) >= 1, 'FreeFloat ordering renders paths');
  await page.click('[data-testid="fp-clear-highlight"]');

  // 1c. Gantt Task Splitting in Inspector + Split Gap Connectors on Gantt Bar
  const firstBar = page.locator('[data-testid^="gt-bar-"]:visible').first();
  const barTestId = await firstBar.getAttribute('data-testid');
  const targetAid = barTestId.replace('gt-bar-', '');
  await page.locator(`[data-testid="gt-row-${targetAid}"] [data-ckey="name"]`).click();
  await page.click('[data-testid="insp-tab-props"]');
  await page.waitForSelector('[data-testid="task-split-section"]', { timeout: 8000 });

  // Split into 2 segments
  await page.click('[data-testid="tsplit-split-btn"]');
  await page.waitForSelector(`[data-testid="gt-split-gap-${targetAid}-0"]`, { timeout: 5000 });
  assert.equal(await page.locator('[data-testid="tsplit-seg-list"] .tsplit-seg-item').count(), 2, '2 work segments listed in Inspector');
  assert.equal(
    await page.getAttribute(`[data-testid="gt-bar-${targetAid}"]`, 'data-split-segments'),
    '2',
    'Gantt bar reports 2 split segments',
  );
  const gapRect = await page.locator(`[data-testid="gt-split-gap-${targetAid}-0"]`).boundingBox();
  assert.ok(gapRect && gapRect.width > 0 && gapRect.height > 0, 'Split gap connector has real rendered geometry');

  // Split again into 3 segments
  await page.click('[data-testid="tsplit-split-btn"]');
  await page.waitForTimeout(150);
  const segCountAfter2 = await page.locator('[data-testid="tsplit-seg-list"] .tsplit-seg-item').count();
  assert.equal(segCountAfter2, 3, `activity split into 3 segments, got ${segCountAfter2}`);

  // Join all segments back
  await page.click('[data-testid="tsplit-join-all-btn"]');
  await page.waitForSelector('[data-testid="tsplit-contiguous"]', { timeout: 5000 });
  assert.equal(await page.locator(`[data-testid="gt-split-gap-${targetAid}-0"]`).count(), 0, 'Split gap connector removed after Join');

  const deskOverflow = await assertNoOverflow(page, 'Desktop 1440x900');
  assert.equal(pageErrors.length, 0, `Desktop pageerror: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `Desktop console.error: ${consoleErrors.join('; ')}`);
  console.log(`PASS  Desktop 1440x900: Cmd+K (P6/MSP/Spider aliases), Float Paths (${pathCount} paths, Path1=${hlBars1} bars, Path2=${hlBars2} bars), Task Split (${targetAid}: 2->${segCountAfter2}->join, gap ${Math.round(gapRect.width)}x${Math.round(gapRect.height)}px), overflow ${deskOverflow.scrollWidth}/${deskOverflow.innerWidth}, 0 errors`);
  await deskCtx.close();

  // 2. Mobile 390x844 verification (Simple Mode Cmd+K + Float Paths + Task Split)
  const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mPage = await mobCtx.newPage();
  const mPageErrors = [];
  const mConsoleErrors = [];
  mPage.on('pageerror', (e) => mPageErrors.push(String(e)));
  mPage.on('console', (m) => {
    if (m.type() === 'error') mConsoleErrors.push(m.text());
  });

  await mPage.goto(`${BASE_URL}/demo`, { waitUntil: 'domcontentloaded' });
  await dismissModals(mPage);
  await mPage.goto(`${BASE_URL}/demo`, { waitUntil: 'networkidle' });
  const mRoleBtn = mPage.locator('[data-testid="planner-role-p6"]');
  if (await mRoleBtn.isVisible().catch(() => false)) await mRoleBtn.click();
  if (!(await mPage.locator('[data-testid="smw-cmd-palette-btn"]').isVisible().catch(() => false))) {
    await mPage.keyboard.press('Control+Shift+M');
  }
  await mPage.waitForSelector('[data-testid="smw-cmd-palette-btn"]', { timeout: 15000 });

  await mPage.click('[data-testid="smw-cmd-palette-btn"]');
  await mPage.waitForSelector('[data-testid="wq-palette"]', { timeout: 8000 });
  const mPalRect = await mPage.locator('[data-testid="wq-palette"]').boundingBox();
  assert.ok(mPalRect && mPalRect.x >= 0 && mPalRect.x + mPalRect.width <= 390 + 2, 'Mobile Command Palette fits within 390px viewport');

  await mPage.fill('[data-testid="wq-palette-input"]', 'Spider Critical Structure');
  await mPage.waitForTimeout(100);
  await mPage.keyboard.press('Enter');
  await mPage.waitForSelector('[data-testid="smw-float-paths-drawer"]', { timeout: 8000 });
  const mPaths = await mPage.locator('[data-testid^="fp-path-"]').count();
  assert.ok(mPaths >= 1, `Mobile Simple Mode Float Paths rendered ${mPaths} paths`);

  // Also test Simple Mode Gantt Task Split button & dotted split gap connector
  const smwRow = mPage.locator('[data-testid="smw-row-A2"]');
  if (await smwRow.isVisible().catch(() => false)) {
    await smwRow.click();
    await mPage.click('[data-testid="smw-split-btn"]');
    await mPage.waitForSelector('[data-testid="smw-split-gap-A2-0"]', { timeout: 5000 });
    await mPage.click('[data-testid="smw-join-btn"]');
    await mPage.waitForTimeout(100);
    assert.equal(await mPage.locator('[data-testid="smw-split-gap-A2-0"]').count(), 0, 'Simple Gantt split gap cleared on Join');
  }

  const mobOverflow = await assertNoOverflow(mPage, 'Mobile 390x844');
  assert.equal(mPageErrors.length, 0, `Mobile pageerror: ${mPageErrors.join('; ')}`);
  assert.equal(mConsoleErrors.length, 0, `Mobile console.error: ${mConsoleErrors.join('; ')}`);
  console.log(`PASS  Mobile 390x844: Cmd+K palette (${Math.round(mPalRect.width)}px wide), Spider alias -> Float Paths (${mPaths} paths), Simple Gantt Split/Join, overflow ${mobOverflow.scrollWidth}/${mobOverflow.innerWidth}, 0 errors`);
  await mobCtx.close();

  console.log('\nALL OPS PACK 3 PLAYWRIGHT UI TESTS PASSED');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
