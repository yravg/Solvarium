import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';

const BASE = process.env.UI_URL || 'http://127.0.0.1:4173';
const SHOT_DIR = process.env.SHOT_DIR || '';
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

const cleanXlsx = Buffer.from(writeXlsx([{
  name: 'Schedule',
  rows: [
    ['Activity ID', 'Activity Name', 'Original Duration', 'Start', 'Finish', 'Predecessors', 'WBS', '% Complete'],
    ['A10', 'Site Mobilisation', 5, '05-Jan-26', '09-Jan-26', '', '1.1', 100],
    ['A20', 'Foundation Works', 6, '12-Jan-26', '19-Jan-26', 'A10', '1.2', 50],
    ['A30', 'Structural Frame', 8, '20-Jan-26', '29-Jan-26', 'A20SS+2', '1.3', 0],
  ],
}]));

const brokenCsv = Buffer.from([
  'Activity ID,Activity Name,Duration,Start,Finish,Predecessors,WBS,% Complete,Vendor Tag',
  'A10,Mobilise,5,2026-01-05,2026-01-09,,1.1,100%,North',
  ',Missing ID Task,3,2026-01-12,2026-01-14,A10,1.1,0%,North',
  'A10,Duplicate ID Task,4,2026-01-12,2026-01-15,A10,1.1,0%,North',
  'A20,Excavate,5,32-Jan-26,2026-01-16,A10;UNKNOWN_99,1.2,50%,South',
  'A30,Pour,4,2026-01-19,2026-01-22,A20;A40,1.2,25%,South',
  'A40,Cure,2,2026-01-23,2026-01-26,A30,1.2,0%,South',
].join('\n'), 'utf8');

const customHeadersXlsx = Buffer.from(writeXlsx([{
  name: 'CustomPlan',
  rows: [
    ['CodeCol', 'TaskTitle', 'LenDays', 'DepsCol'],
    ['X1', 'Site Prep', 3, ''],
    ['X2', 'Piling', 6, 'X1'],
    ['X3', 'Pile Caps', 4, 'X2FS+1'],
  ],
}]));

const corruptXlsx = Buffer.from('PK\x03\x04this-is-corrupt-zip-data', 'utf8');
const emptyCsv = Buffer.alloc(0);

async function shot(page, name) {
  if (!SHOT_DIR) return;
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOT_DIR, name), fullPage: false });
}

async function dismissModals(page) {
  for (const sel of [
    '[data-testid="welcome-modal"] button[aria-label="Close"]',
    '[data-testid="planner-welcome"] button[aria-label="Close"]',
    '[data-testid="welcome-skip"]',
    '[data-testid="welcome-close"]',
    'button:has-text("Skip")',
    'button:has-text("Maybe later")',
    '[role="dialog"]:has-text("Welcome to Solvarium") button:has-text("×")',
  ]) {
    const el = page.locator(sel).first();
    if (await el.isVisible({ timeout: 400 }).catch(() => false)) {
      await el.click().catch(() => {});
      await page.waitForTimeout(150);
    }
  }
}

async function ensureClassicOrReady(page) {
  const startPath = (process.env.DESK_EMAIL && process.env.DESK_PASSWORD) ? '/#tab=projects' : '/demo#tab=projects';
  await page.goto(BASE + startPath, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="login-page"], [data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 20000 });
  if (page.url().includes('/login') || await page.locator('[data-testid="login-page"]').isVisible().catch(() => false)) {
    const email = process.env.DESK_EMAIL || '';
    const pass = process.env.DESK_PASSWORD || '';
    if (!email || !pass) throw new Error('Login required; set DESK_EMAIL and DESK_PASSWORD');
    await page.fill('[data-testid="signin-email"], input[type="email"]', email);
    await page.fill('[data-testid="signin-password"], input[type="password"]', pass);
    await page.click('[data-testid="login-submit"], button[type="submit"]');
    await page.waitForSelector('[data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 20000 });
    await page.goto(BASE + startPath, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('[data-testid="import-input"], [data-testid="smw-import-input"]', { state: 'attached', timeout: 20000 });
  }
  await page.waitForTimeout(500);
  await dismissModals(page);
}

async function checkNoOverflow(page, label) {
  const geom = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  if (geom.sw > geom.iw + 2) {
    throw new Error(`${label}: horizontal overflow scrollWidth=${geom.sw} > innerWidth=${geom.iw}`);
  }
}

async function runDesktop(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });

  await ensureClassicOrReady(page);
  const input = page.locator('[data-testid="import-input"], [data-testid="smw-import-input"]').first();
  await input.waitFor({ state: 'attached', timeout: 10000 });

  // 1. Clean Excel .xlsx: column mapping preview -> confirm -> summary panel + log
  await input.setInputFiles({ name: 'clean-schedule.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: cleanXlsx });
  const preview = page.locator('[data-testid="import-preview"]');
  await preview.waitFor({ state: 'visible', timeout: 8000 });
  await page.locator('[data-testid="import-col-map"]').waitFor({ state: 'visible', timeout: 5000 });
  const idVal = await page.locator('[data-testid="import-map-id"]').inputValue();
  const pctVal = await page.locator('[data-testid="import-map-pct"]').inputValue();
  if (idVal !== '0' || pctVal !== '7') throw new Error(`Expected auto-mapped id=0, pct=7; got id=${idVal}, pct=${pctVal}`);
  const dateFmt = await page.locator('[data-testid="import-preview-date-format"]').textContent();
  if (!/DD-MMM-YY/.test(dateFmt || '')) throw new Error(`Expected DD-MMM-YY date format, got: ${dateFmt}`);
  await checkNoOverflow(page, 'desktop clean-xlsx preview');
  await shot(page, 'excel-clean-preview.png');

  await page.locator('[data-testid="import-preview-confirm"]').click();
  const panel = page.locator('[data-testid="import-panel"]');
  await panel.waitFor({ state: 'visible', timeout: 8000 });
  await panel.locator('[data-testid="import-no-warnings"]').waitFor({ state: 'visible', timeout: 5000 });
  await panel.locator('[data-testid="import-view-log"]').click();
  const logTxt = await panel.locator('[data-testid="import-log-text"]').textContent();
  if (!logTxt.includes('Activities: 3') || !logTxt.includes('DD-MMM-YY')) throw new Error('Unexpected clean xlsx log: ' + logTxt);
  await checkNoOverflow(page, 'desktop clean-xlsx summary');
  await shot(page, 'excel-clean-summary.png');
  await panel.locator('[data-testid="import-panel-close"]').click();
  console.log('PASS  desktop clean .xlsx preview + summary + log');

  // 2. Broken CSV: unknown column, unparseable date with detected format, missing/duplicate ID, bad pred, circular link
  await input.setInputFiles({ name: 'broken-schedule.csv', mimeType: 'text/csv', buffer: brokenCsv });
  await preview.waitFor({ state: 'visible', timeout: 8000 });
  const prevWarnText = await page.locator('[data-testid="import-preview-warnings"]').textContent();
  for (const needle of ['unmapped column', '32-Jan-26', 'YYYY-MM-DD', 'missing Activity ID', 'duplicate Activity ID', 'UNKNOWN_99', 'circular link', 'Suggested fix:']) {
    if (!prevWarnText.includes(needle)) throw new Error(`Broken CSV preview missing "${needle}"`);
  }
  await checkNoOverflow(page, 'desktop broken-csv preview');
  await shot(page, 'csv-broken-preview.png');

  await page.locator('[data-testid="import-preview-confirm"]').click();
  await panel.waitFor({ state: 'visible', timeout: 8000 });
  const changesText = await panel.locator('[data-testid="import-changes"]').textContent();
  if (!/unparseable date/i.test(changesText) || !/circular link/i.test(changesText)) {
    throw new Error('Broken CSV summary missing expected changes: ' + changesText);
  }
  await checkNoOverflow(page, 'desktop broken-csv summary');
  await shot(page, 'csv-broken-summary.png');
  await panel.locator('[data-testid="import-panel-close"]').click();
  console.log('PASS  desktop broken .csv preview + warnings + summary');

  // 3. Custom-header .xlsx: opens in mapping mode (Import disabled) -> planner maps columns -> Import enabled -> imports!
  await input.setInputFiles({ name: 'custom-headers.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: customHeadersXlsx });
  await preview.waitFor({ state: 'visible', timeout: 8000 });
  await page.locator('[data-testid="import-preview-needs-mapping"]').waitFor({ state: 'visible', timeout: 5000 });
  const confirmBtn = page.locator('[data-testid="import-preview-confirm"]');
  if (!(await confirmBtn.isDisabled())) throw new Error('Expected Import button disabled before mapping custom headers');
  await page.locator('[data-testid="import-map-id"]').selectOption('0');
  await page.locator('[data-testid="import-map-name"]').selectOption('1');
  await page.locator('[data-testid="import-map-dur"]').selectOption('2');
  await page.locator('[data-testid="import-map-preds"]').selectOption('3');
  await page.locator('[data-testid="import-preview-counts"]').waitFor({ state: 'visible', timeout: 5000 });
  if (await confirmBtn.isDisabled()) throw new Error('Expected Import button enabled after mapping custom headers');
  await shot(page, 'excel-custom-remapped.png');

  await confirmBtn.click();
  await panel.waitFor({ state: 'visible', timeout: 8000 });
  const countsText = await panel.locator('[data-testid="import-summary-counts"]').textContent();
  if (!/Activities3/.test(countsText.replace(/\s+/g, ''))) throw new Error('Expected 3 imported activities after custom remap, got: ' + countsText);
  await panel.locator('[data-testid="import-panel-close"]').click();
  console.log('PASS  desktop custom-header .xlsx manual column remap + import');

  // 4. Corrupt .xlsx & Empty .csv -> persistent error card
  await input.setInputFiles({ name: 'corrupt.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: corruptXlsx });
  await panel.waitFor({ state: 'visible', timeout: 8000 });
  const errHead = await panel.locator('[data-testid="import-error-headline"]').textContent();
  if (!/Excel workbook|not match|format/i.test(errHead || '')) throw new Error('Unexpected corrupt.xlsx error headline: ' + errHead);
  await shot(page, 'excel-corrupt-error.png');
  await panel.locator('[data-testid="import-panel-close"]').click();

  await input.setInputFiles({ name: 'empty.csv', mimeType: 'text/csv', buffer: emptyCsv });
  await panel.waitFor({ state: 'visible', timeout: 8000 });
  const emptyHead = await panel.locator('[data-testid="import-error-headline"]').textContent();
  if (!/empty/i.test(emptyHead || '')) throw new Error('Unexpected empty.csv error headline: ' + emptyHead);
  await panel.locator('[data-testid="import-panel-close"]').click();
  console.log('PASS  desktop corrupt .xlsx and empty .csv error cards');

  await ctx.close();
  if (errors.length) throw new Error('Desktop console/page errors:\n' + errors.join('\n'));
}

async function runMobile(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });

  await ensureClassicOrReady(page);
  const input = page.locator('[data-testid="import-input"], [data-testid="smw-import-input"]').first();
  await input.waitFor({ state: 'attached', timeout: 10000 });

  await input.setInputFiles({ name: 'broken-schedule.csv', mimeType: 'text/csv', buffer: brokenCsv });
  const preview = page.locator('[data-testid="import-preview"]');
  await preview.waitFor({ state: 'visible', timeout: 8000 });
  await checkNoOverflow(page, 'mobile broken-csv preview');
  await shot(page, 'mobile-csv-preview.png');

  await page.locator('[data-testid="import-preview-confirm"]').click();
  const panel = page.locator('[data-testid="import-panel"]');
  await panel.waitFor({ state: 'visible', timeout: 8000 });
  await checkNoOverflow(page, 'mobile broken-csv summary');
  await shot(page, 'mobile-csv-summary.png');
  await panel.locator('[data-testid="import-panel-close"]').click();
  console.log('PASS  mobile 390x844 broken .csv preview + summary (0 overflow)');

  await ctx.close();
  if (errors.length) throw new Error('Mobile console/page errors:\n' + errors.join('\n'));
}

const browser = await chromium.launch({ headless: true });
try {
  await runDesktop(browser);
  await runMobile(browser);
  console.log('\nAll Excel/CSV import UI tests passed (1440x900 & 390x844, 0 errors, 0 overflow).');
} finally {
  await browser.close();
}
