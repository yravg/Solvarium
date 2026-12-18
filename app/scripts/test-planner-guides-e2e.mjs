import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { PLANNER_GUIDES } from '../src/help/plannerGuidesMap.js';

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:4189').replace(/\/$/, '');
const DEMO_URL = process.env.DEMO_URL || `${BASE_URL}/demo`;
const SHOT_DIR = process.env.SHOT_DIR || '';
if (SHOT_DIR) mkdirSync(SHOT_DIR, { recursive: true });

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('PASS ', msg); }
  else { fail++; console.error('FAIL ', msg); }
};

async function runViewport(browser, vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const txt = m.text();
      if (!txt.includes('favicon') && !txt.includes('401') && !txt.includes('ERR_CONNECTION_REFUSED')) {
        consoleErrors.push(txt);
      }
    }
  });

  const tag = `[${vp.w}x${vp.h}]`;
  await page.goto(`${DEMO_URL}?r=220`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.locator('[data-testid="f220"]').waitFor({ state: 'visible', timeout: 15000 });

  const titleText = await page.locator('.ws-win .ws-title:has-text("F220")').first().innerText().catch(() => '');
  ok(titleText.includes('F220') && titleText.includes('How-to Center'), `${tag} F220 opens via ?r=220 with permanent title "${titleText.trim().replace(/\s+/g, ' ')}"`);

  const countText = await page.locator('[data-testid="f220-count"]').innerText();
  ok(countText.includes(`${PLANNER_GUIDES.length} of ${PLANNER_GUIDES.length} guides`), `${tag} lists all ${PLANNER_GUIDES.length} guides (${countText.trim()})`);

  const imgLoaded = await page.locator('.f220-fig img').evaluate((img) => img.complete && img.naturalWidth > 100);
  ok(imgLoaded, `${tag} live clean-room screenshot rendered in F220`);

  if (SHOT_DIR) {
    await page.screenshot({ path: path.join(SHOT_DIR, `f220-howto-${vp.w}x${vp.h}.png`), fullPage: false });
  }

  // Search by F-number
  await page.locator('[data-testid="f220-search"]').fill('F218');
  await page.waitForTimeout(200);
  const f218Vis = await page.locator('[data-testid="f220-guide-weekly-progress-lookahead"]').isVisible();
  ok(f218Vis, `${tag} searching "F218" finds Weekly Progress Update guide`);

  // Clear and search by P6/MSP glossary term
  await page.locator('[data-testid="f220-clear"]').click();
  await page.locator('[data-testid="f220-search"]').fill('Total Slack');
  await page.waitForTimeout(200);
  const glossBtn = page.locator('[data-testid="f220-guide-planner-glossary"]');
  ok(await glossBtn.isVisible(), `${tag} searching "Total Slack" finds Planner Glossary`);
  await glossBtn.click();
  await page.waitForTimeout(200);
  const tableRows = await page.locator('.f220-table tbody tr').count();
  ok(tableRows >= 20, `${tag} Planner Glossary table renders ${tableRows} rows`);

  if (SHOT_DIR) {
    await page.screenshot({ path: path.join(SHOT_DIR, `f220-glossary-${vp.w}x${vp.h}.png`), fullPage: false });
  }

  // Check overflow on F220
  const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  ok(ov.sw <= ov.iw + 2, `${tag} 0 horizontal overflow (${ov.sw} <= ${ov.iw + 2})`);

  // Desktop-only: click a screen chip to open F209 and verify Help menu item
  if (vp.w >= 1200) {
    await page.locator('[data-testid="f220-clear"]').click();
    await page.locator('[data-testid="f220-guide-baselines-and-compare"]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid="f220-screen-F209"]').click();
    await page.locator('.ws-win .ws-title:has-text("F209")').first().waitFor({ state: 'visible', timeout: 8000 });
    ok(true, `${tag} clicking F209 chip in F220 opens F209 Baselines Manager`);
  }

  ok(pageErrors.length === 0, `${tag} 0 pageerror (${pageErrors.length})`);
  ok(consoleErrors.length === 0, `${tag} 0 console errors (${consoleErrors.length})`);
  await ctx.close();
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    await runViewport(browser, { w: 1440, h: 900 });
    await runViewport(browser, { w: 390, h: 844 });
  } finally {
    await browser.close();
  }
  console.log(`\nplanner-guides-e2e: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
