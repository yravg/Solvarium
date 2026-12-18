import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.SOLV_URL || 'http://127.0.0.1:4173';
const SHOT_DIR = process.env.SHOT_DIR || '';
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

const ALL_LOCALES = ['en', 'id', 'zh-CN', 'ja', 'hi', 'es', 'ar', 'fr', 'bn', 'pt', 'ru', 'ur'];
const RAW_KEY_RE = /\b(?:ws\.(?:ph|dc|bench|wm|calc|insp|sb|bar|simple)|learn)\.[a-z0-9_.]+\b/i;
const UNFILLED_SLOT_RE = /\{[a-zA-Z_]\w*\}/;

function assertCleanText(text, label) {
  const raw = String(text || '').match(RAW_KEY_RE);
  assert.equal(raw, null, `${label}: raw i18n key rendered (${raw && raw[0]})`);
  const slot = String(text || '').match(UNFILLED_SLOT_RE);
  assert.equal(slot, null, `${label}: unfilled slot rendered (${slot && slot[0]})`);
}

async function runLocaleDesktop(browser, code) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  await ctx.addInitScript((loc) => {
    try {
      localStorage.setItem('schedmate_locale', loc);
      if (!sessionStorage.getItem('__help_i18n_init')) {
        sessionStorage.setItem('__help_i18n_init', '1');
        localStorage.removeItem('solv.plannerOnboarding.v1');
      }
    } catch { /* ignore */ }
  }, code);
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(BASE + '/demo#tab=gantt', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="planner-welcome"]', { timeout: 15000 });
  await page.waitForTimeout(400);

  const dir = await page.evaluate(() => document.documentElement.dir);
  const expectedDir = (code === 'ar' || code === 'ur') ? 'rtl' : 'ltr';
  assert.equal(dir, expectedDir, `${code}: expected dir=${expectedDir}, got ${dir}`);

  const welcomeText = await page.textContent('[data-testid="planner-welcome"]');
  assertCleanText(welcomeText, `${code} welcome`);
  if (code !== 'en') {
    assert.ok(!welcomeText.includes('Welcome to Solvarium'), `${code}: welcome title should be translated`);
  }
  if (SHOT_DIR && ['id', 'zh-CN', 'ar', 'es'].includes(code)) {
    await page.screenshot({ path: `${SHOT_DIR}/desktop-${code}-01-welcome.png` });
  }

  // Pick P6 role -> Start here checklist -> launch Guided Tour
  await page.click('[data-testid="planner-role-p6"]');
  await page.waitForSelector('[data-testid="planner-checklist"]', { timeout: 8000 });
  const checklistText = await page.textContent('[data-testid="planner-checklist"]');
  assertCleanText(checklistText, `${code} checklist`);

  await page.click('[data-testid="planner-tour-launch-home"]');
  await page.waitForSelector('[data-testid="guided-tour-card"]', { timeout: 8000 });
  const tourText = await page.textContent('[data-testid="guided-tour-card"]');
  assertCleanText(tourText, `${code} tour`);
  if (SHOT_DIR && ['id', 'ar'].includes(code)) {
    await page.screenshot({ path: `${SHOT_DIR}/desktop-${code}-02-tour.png` });
  }
  await page.click('[data-testid="guided-tour-close"]');
  await page.waitForSelector('[data-testid="guided-tour-card"]', { state: 'detached', timeout: 5000 });

  await page.click('[data-testid="planner-checklist-min"]');
  await page.waitForSelector('[data-testid="planner-checklist"]', { state: 'detached', timeout: 5000 });

  // Open F220 How-to Center -> check UI -> open ? popover -> open Glossary drawer
  await page.goto(BASE + '/demo?r=220', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="f220"]', { timeout: 15000 });
  const f220SideText = await page.textContent('.f220-side');
  assertCleanText(f220SideText, `${code} f220-side`);

  await page.click('[data-testid="ws-help-F220"]');
  await page.waitForSelector('[data-testid="ws-help-pop-F220"]', { timeout: 8000 });
  const popText = await page.textContent('[data-testid="ws-help-pop-F220"]');
  assertCleanText(popText, `${code} whelp-pop`);
  if (SHOT_DIR && ['id', 'zh-CN', 'ar'].includes(code)) {
    await page.screenshot({ path: `${SHOT_DIR}/desktop-${code}-03-f220-whelp.png` });
  }

  await page.click('[data-testid="ws-help-glossary-F220"]');
  await page.waitForSelector('[data-testid="glossary-drawer"]', { timeout: 8000 });
  const glossHead = await page.textContent('.gl-head');
  const glossControls = await page.textContent('.gl-controls');
  const glossFoot = await page.textContent('.gl-foot');
  assertCleanText(`${glossHead} ${glossControls} ${glossFoot}`, `${code} glossary`);
  if (SHOT_DIR && ['id', 'ar'].includes(code)) {
    await page.screenshot({ path: `${SHOT_DIR}/desktop-${code}-04-glossary.png` });
  }
  await page.click('[data-testid="glossary-close"]');
  await page.waitForSelector('[data-testid="glossary-drawer"]', { state: 'detached', timeout: 5000 });

  // Open F221 Practice Lessons (Learn Mode) -> check translated learn.* strings
  await page.goto(BASE + '/demo?r=221', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="f221"]', { timeout: 15000 });
  const f221Text = await page.textContent('[data-testid="f221"]');
  assertCleanText(f221Text, `${code} f221`);
  if (code !== 'en') {
    assert.ok(!f221Text.includes('Practice Lessons'), `${code}: F221 title should be translated`);
  }
  if (SHOT_DIR && ['id', 'ar'].includes(code)) {
    await page.screenshot({ path: `${SHOT_DIR}/desktop-${code}-05-f221-learn.png` });
  }

  const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(noOverflow, true, `${code} desktop: horizontal overflow detected`);
  assert.deepEqual(pageErrors, [], `${code} desktop: pageerrors: ${pageErrors.join('; ')}`);
  assert.deepEqual(consoleErrors, [], `${code} desktop: console errors: ${consoleErrors.join('; ')}`);

  await ctx.close();
  console.log(`PASS  desktop ${code}: welcome, checklist, tour, F220, ? popover, glossary, F221 (dir=${dir}, 0 raw keys, 0 errors, 0 overflow)`);
}

async function runMobile(browser, code) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
  await ctx.addInitScript((loc) => {
    try {
      localStorage.setItem('schedmate_locale', loc);
      if (!sessionStorage.getItem('__help_i18n_init')) {
        sessionStorage.setItem('__help_i18n_init', '1');
        localStorage.removeItem('solv.plannerOnboarding.v1');
      }
    } catch { /* ignore */ }
  }, code);
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(BASE + '/demo#tab=gantt', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="planner-welcome"]', { timeout: 15000 });
  await page.waitForTimeout(300);

  const welcomeText = await page.textContent('[data-testid="planner-welcome"]');
  assertCleanText(welcomeText, `${code} mobile welcome`);
  const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(noOverflow, true, `${code} mobile: horizontal overflow detected`);
  if (SHOT_DIR) {
    await page.screenshot({ path: `${SHOT_DIR}/mobile-${code}-welcome.png` });
  }
  assert.deepEqual(pageErrors, [], `${code} mobile: pageerrors: ${pageErrors.join('; ')}`);
  assert.deepEqual(consoleErrors, [], `${code} mobile: console errors: ${consoleErrors.join('; ')}`);

  await ctx.close();
  console.log(`PASS  mobile ${code}: 390x844 welcome (0 raw keys, 0 errors, 0 overflow)`);
}

const browser = await chromium.launch({ headless: true });
try {
  for (const code of ALL_LOCALES) {
    await runLocaleDesktop(browser, code);
  }
  await runMobile(browser, 'id');
  await runMobile(browser, 'ar');
  console.log(`\nALL ${ALL_LOCALES.length} desktop locales + 2 mobile locales passed!`);
} finally {
  await browser.close();
}
