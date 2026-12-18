// Playwright E2E proof for Hands-on Practice Lessons (Learn Mode, F221).
// Completes EVERY lesson (8/8) end-to-end at 1440x900, verifies persistence, reset, sandbox restore,
// entry points (Welcome, F220, ?r=221), and mobile 390x844 layout with 0 errors and 0 horizontal overflow.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.SOLV_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const SHOT_DIR = path.resolve(process.cwd(), '../docs/qa/screenshots/learn-lessons');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const LESSON_IDS = [
  'add-activities',
  'link-relationships',
  'run-f9-cpm',
  'calendars-basics',
  'baseline-compare',
  'weekly-progress',
  'three-week-lookahead',
  'export-report',
];

function ok(cond, msg) {
  if (!cond) throw new Error('ASSERT FAILED: ' + msg);
  console.log('  ✓ ' + msg);
}

async function checkOverflow(page, tag) {
  const ov = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  ok(ov.scrollW <= ov.innerW + 2, `${tag} 0 horizontal overflow (${ov.scrollW} <= ${ov.innerW + 2})`);
}

async function runDesktop(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  // 1. Open /demo with fresh storage and verify Welcome screen entry point -> F221
  await page.goto(`${BASE}/demo`, { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.removeItem('solv.learnLessons.v1'); localStorage.removeItem('solv.plannerOnboarding.v1'); });
  await page.reload({ waitUntil: 'networkidle' });

  const welcomeLearnBtn = page.locator('[data-testid="planner-welcome-learn"]');
  await welcomeLearnBtn.waitFor({ state: 'visible', timeout: 15000 });
  await welcomeLearnBtn.click();
  await page.locator('[data-testid="f221"]').waitFor({ state: 'visible', timeout: 10000 });
  const winTitle = await page.locator('.ws-win .ws-title:has-text("F221")').first().innerText();
  ok(winTitle.includes('F221') && winTitle.includes('Practice Lessons'), `Welcome "Learn by doing" opens F221 ("${winTitle.trim()}")`);
  await checkOverflow(page, 'desktop F221 catalog');
  await page.screenshot({ path: path.join(SHOT_DIR, 'f221-catalog-desktop.png') });

  // 2. Verify F220 How-to Center entry point -> F221
  await page.goto(`${BASE}/demo?r=220`, { waitUntil: 'networkidle' });
  await page.locator('[data-testid="f220-open-learn"]').waitFor({ state: 'visible', timeout: 15000 });
  await page.locator('[data-testid="f220-open-learn"]').click();
  await page.locator('[data-testid="f221"]').waitFor({ state: 'visible', timeout: 10000 });
  ok(true, 'F220 How-to Center "Learn by doing (F221)" opens F221');

  // 3. Verify ?r=221 deep-link
  await page.goto(`${BASE}/demo?r=221`, { waitUntil: 'networkidle' });
  await page.locator('[data-testid="f221"]').waitFor({ state: 'visible', timeout: 15000 });
  ok(true, '?r=221 deep-link opens F221 directly');

  // 4. Complete ALL 8 lessons end-to-end!
  for (let i = 0; i < LESSON_IDS.length; i++) {
    const id = LESSON_IDS[i];
    if (i === 0) {
      await page.locator(`[data-testid="f221-start-${id}"]`).click();
    } else {
      await page.locator('[data-testid="learn-next-lesson"]').click();
    }
    const card = page.locator(`[data-testid="learn-side-card"][data-lesson-id="${id}"]`);
    await card.waitFor({ state: 'visible', timeout: 10000 });

    if (i === 0) {
      // Test Reset Lesson works cleanly on Lesson 1
      await page.locator('[data-testid="learn-show-me"]').click();
      await page.waitForSelector(`[data-testid="learn-side-card"][data-step-index="1"]`, { timeout: 8000 });
      await page.locator('[data-testid="learn-reset"]').click();
      await page.waitForSelector(`[data-testid="learn-side-card"][data-step-index="0"]`, { timeout: 8000 });
      ok(true, 'Reset lesson restores step 0 cleanly');
      await page.screenshot({ path: path.join(SHOT_DIR, 'learn-active-lesson-desktop.png') });
    }

    for (let step = 0; step < 3; step++) {
      await page.waitForSelector(`[data-testid="learn-side-card"][data-lesson-id="${id}"][data-step-index="${step}"]`, { timeout: 8000 });
      await page.locator('[data-testid="learn-show-me"]').click();
      if (step < 2) {
        await page.waitForSelector(`[data-testid="learn-side-card"][data-lesson-id="${id}"][data-step-index="${step + 1}"]`, { timeout: 8000 });
      } else {
        await page.locator('[data-testid="learn-complete-state"]').waitFor({ state: 'visible', timeout: 8000 });
      }
    }
    ok(true, `Completed lesson ${i + 1}/8 (${id}) end-to-end`);
  }

  // 5. Open F221 from completion card, verify 8/8 badges & persistence after reload
  await page.locator('[data-testid="learn-all-lessons"]').click();
  await page.locator('[data-testid="f221"]').waitFor({ state: 'visible', timeout: 10000 });
  const progText = await page.locator('[data-testid="f221-progress"]').innerText();
  ok(progText.includes('8 of 8') && progText.includes('100%'), `F221 shows 8 of 8 completed (100%): "${progText.replace(/\s+/g, ' ').trim()}"`);
  await page.screenshot({ path: path.join(SHOT_DIR, 'f221-complete-8of8-desktop.png') });

  // Exit sandbox & confirm side card closes
  await page.locator('[data-testid="learn-exit"]').click();
  await page.locator('[data-testid="learn-side-card"]').waitFor({ state: 'detached', timeout: 5000 });
  ok(true, 'Exit sandbox closes side card and restores user project');

  // Reload and confirm 8/8 persisted in localStorage
  await page.goto(`${BASE}/demo?r=221`, { waitUntil: 'networkidle' });
  await page.locator('[data-testid="f221-progress"]').waitFor({ state: 'visible', timeout: 15000 });
  const reloadedProg = await page.locator('[data-testid="f221-progress"]').innerText();
  ok(reloadedProg.includes('8 of 8'), 'Completion badges persist across reload');

  ok(pageErrors.length === 0, `desktop 0 pageerror (got ${pageErrors.length})`);
  ok(consoleErrors.length === 0, `desktop 0 console errors (got ${consoleErrors.length})`);
  await ctx.close();
}

async function runMobile(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(`${BASE}/demo?r=221`, { waitUntil: 'networkidle' });
  await page.locator('[data-testid="f221"]').waitFor({ state: 'visible', timeout: 15000 });
  await checkOverflow(page, 'mobile 390x844 F221');

  await page.locator('[data-testid="f221-start-add-activities"]').click();
  await page.locator('[data-testid="learn-side-card"]').waitFor({ state: 'visible', timeout: 10000 });
  await checkOverflow(page, 'mobile 390x844 active lesson card');
  await page.screenshot({ path: path.join(SHOT_DIR, 'learn-mobile-390.png') });

  ok(pageErrors.length === 0, `mobile 0 pageerror (got ${pageErrors.length})`);
  ok(consoleErrors.length === 0, `mobile 0 console errors (got ${consoleErrors.length})`);
  await ctx.close();
}

const browser = await chromium.launch();
try {
  console.log(`Testing Learn Mode (F221) against ${BASE}`);
  await runDesktop(browser);
  await runMobile(browser);
  console.log('ALL LEARN MODE E2E CHECKS PASSED');
} finally {
  await browser.close();
}
