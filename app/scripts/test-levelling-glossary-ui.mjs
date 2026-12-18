import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.SOLV_URL || 'http://127.0.0.1:4173';
const SHOT_DIR = process.env.SHOT_DIR || '';
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

async function dismissWelcome(page, loadDemo = false) {
  const welcome = await page.$('[data-testid="planner-welcome"]');
  if (welcome) {
    await page.click('[data-testid="planner-role-p6"]');
    await page.waitForSelector('[data-testid="planner-welcome"]', { state: 'detached', timeout: 10000 });
  }
  if (loadDemo) {
    const openDemoBtn = await page.$('[data-testid="planner-step-demo"] button:has-text("Open demo"), button:has-text("Open demo")');
    if (openDemoBtn) {
      await openDemoBtn.click();
      await page.waitForTimeout(800);
    }
  }
  const minBtn = await page.$('[data-testid="planner-checklist-minimize"], [data-testid="planner-checklist"] button[aria-label*="Minim" i]');
  if (minBtn) {
    await minBtn.click();
    await page.waitForTimeout(200);
  }
}

async function runDesktop(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(BASE + '/demo#tab=gantt', { waitUntil: 'networkidle', timeout: 30000 });
  await dismissWelcome(page, true);
  await page.waitForSelector('[data-testid="gt-head-tf"]', { timeout: 15000 });
  await page.waitForTimeout(400);

  const overflowStart = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflowStart, true, 'desktop: horizontal overflow on Gantt');

  await page.click('[data-testid="gt-gl-tf"]');
  await page.waitForSelector('[data-testid="glossary-drawer"]', { timeout: 8000 });
  const searchVal = await page.inputValue('[data-testid="glossary-search"]');
  assert.equal(searchVal, 'Total Float', 'desktop: glossary search should pre-fill Total Float');
  const f06Btn = await page.waitForSelector('[data-testid="glossary-open-F06"]', { timeout: 8000 });
  assert.ok(f06Btn, 'desktop: F06 link button should appear in glossary');
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/01-glossary-from-column-desktop.png` });

  await f06Btn.click();
  await page.waitForSelector('[data-testid="glossary-drawer"]', { state: 'detached', timeout: 8000 });
  await page.waitForSelector('[data-testid="f06-window"]', { timeout: 10000 });

  await page.click('[data-testid="f06-gl-drag"]');
  await page.waitForSelector('[data-testid="glossary-drawer"]', { timeout: 8000 });
  assert.equal(await page.inputValue('[data-testid="glossary-search"]'), 'Critical Path Drag');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[data-testid="glossary-drawer"]', { state: 'detached', timeout: 8000 });

  await page.keyboard.press('Control+k');
  await page.waitForSelector('[data-testid="cmd-palette"], [data-testid="palette-input"], input[placeholder*="command" i], input[placeholder*="search" i]', { timeout: 8000 }).catch(() => {});
  await page.keyboard.type('glossary');
  await page.waitForTimeout(300);
  const palHit = await page.$('text=Planner Glossary');
  if (palHit) {
    await palHit.click();
    await page.waitForSelector('[data-testid="glossary-drawer"]', { timeout: 8000 });
    await page.click('[data-testid="glossary-tool-p6"]');
    await page.fill('[data-testid="glossary-search"]', 'Maintain');
    await page.waitForSelector('[data-testid="glossary-open-F209"]', { timeout: 5000 });
    await page.click('[data-testid="glossary-close"]');
    await page.waitForSelector('[data-testid="glossary-drawer"]', { state: 'detached', timeout: 8000 });
  }

  await page.goto(BASE + '/demo#tab=gantt&r=18', { waitUntil: 'networkidle', timeout: 30000 });
  await dismissWelcome(page);
  await page.waitForSelector('[data-testid="f18"]', { timeout: 15000 });
  const folded = await page.$('[data-testid="ws-dock-bottom"][data-folded="1"] .ws-title');
  if (folded) {
    await folded.click();
    await page.waitForTimeout(300);
  }
  await page.click('[data-testid="f18-level"]');
  await page.waitForSelector('[data-testid="f18-explain-summary"], [data-testid="f44-explain-summary"]', { timeout: 15000 });
  await page.waitForTimeout(400);

  const hasF44 = await page.$('[data-testid="f44-explain-summary"]');
  const sumPrefix = hasF44 ? 'f44-explain-summary' : 'f18-explain-summary';
  const headline = await page.textContent(`[data-testid="${sumPrefix}-headline"]`);
  const fix = await page.textContent(`[data-testid="${sumPrefix}-fix"]`);
  assert.ok(headline && /Levelling moved/i.test(headline), `desktop: unexpected levelling headline: ${headline}`);
  assert.ok(fix && /Suggested fix:/i.test(fix), `desktop: missing suggested fix: ${fix}`);
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/02-levelling-summary-desktop.png` });

  const f18SummaryVisible = await page.$('[data-testid="f18-explain-summary"]');
  if (!f18SummaryVisible) {
    await page.click('[data-testid="f44"] button:has-text("F18")').catch(() => {});
    await page.waitForSelector('[data-testid="f18-explain-summary"]', { timeout: 8000 });
  }
  const f18Head = await page.textContent('[data-testid="f18-explain-summary-headline"]');
  assert.ok(f18Head && /Levelling moved/i.test(f18Head), `desktop: missing F18 headline: ${f18Head}`);
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/03-f18-levelling-summary-desktop.png` });

  const overflowEnd = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflowEnd, true, 'desktop: horizontal overflow after levelling');
  assert.deepEqual(pageErrors, [], `desktop pageErrors: ${pageErrors.join(' | ')}`);
  assert.deepEqual(consoleErrors, [], `desktop consoleErrors: ${consoleErrors.join(' | ')}`);

  await ctx.close();
  console.log(`PASS desktop (1440x900): headline="${headline.trim()}"`);
}

async function runMobile(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(BASE + '/demo#tab=gantt', { waitUntil: 'networkidle', timeout: 30000 });
  await dismissWelcome(page);
  await page.waitForTimeout(500);

  const overflowBefore = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflowBefore, true, 'mobile: horizontal overflow on load');

  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('solv:glossary-drawer', { detail: { open: true, query: 'Total Float' } }));
  });
  await page.waitForSelector('[data-testid="glossary-drawer"]', { timeout: 8000 });
  const rect = await page.$eval('[data-testid="glossary-drawer"]', el => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, width: r.width };
  });
  assert.ok(rect.width <= 391 && rect.left >= -1 && rect.right <= 391, `mobile: drawer bounds out of viewport: ${JSON.stringify(rect)}`);
  const overflowDrawer = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflowDrawer, true, 'mobile: horizontal overflow with glossary drawer open');
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/04-glossary-mobile.png` });

  await page.click('[data-testid="glossary-close"]');
  await page.waitForSelector('[data-testid="glossary-drawer"]', { state: 'detached', timeout: 8000 });
  assert.deepEqual(pageErrors, [], `mobile pageErrors: ${pageErrors.join(' | ')}`);
  assert.deepEqual(consoleErrors, [], `mobile consoleErrors: ${consoleErrors.join(' | ')}`);

  await ctx.close();
  console.log(`PASS mobile (390x844): drawer width=${Math.round(rect.width)}px, 0 overflow`);
}

const browser = await chromium.launch({ headless: true });
try {
  await runDesktop(browser);
  await runMobile(browser);
  console.log('ALL PLAYWRIGHT CHECKS PASSED (1440x900 + 390x844)');
} finally {
  await browser.close();
}
