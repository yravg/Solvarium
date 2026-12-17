import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const DIST = path.resolve(process.cwd(), 'dist');
assert.ok(fs.existsSync(path.join(DIST, 'index.html')), 'dist/index.html must exist (run npm run build first)');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || '/').split('?')[0];
  let filePath = path.join(DIST, cleanUrl === '/' ? 'index.html' : cleanUrl);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const BASE = `http://127.0.0.1:${port}`;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addInitScript(() => {
  try {
    localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
  } catch { /* ignore */ }
});
const page = await context.newPage();
const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

let checks = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  checks++;
  console.log(`  ok  ${msg}`);
};

try {
  await page.goto(`${BASE}/#tab=gantt&mode=p6`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="gt-split-view-btn"]', { timeout: 15000 });
  await page.waitForTimeout(500);

  await page.evaluate(() => { window.location.hash = '#tab=gantt&r=F213&mode=p6'; });
  await page.waitForSelector('[data-testid="f213"]', { timeout: 15000 });
  ok(await page.locator('[data-testid="f213"]').isVisible(), 'F213 Enterprise Dictionaries opens via #r=F213');

  await page.fill('[data-testid="f213-tpl-name"]', 'Concrete Pour QA');
  await page.click('[data-testid="f213-tpl-add"]');
  ok(await page.locator('[data-testid="f213-tpl-row-ST-01"]').isVisible(), 'F213 creates Step Template');
  await page.click('[data-testid="f213-bulk-assign-steps"]');
  ok((await page.locator('[data-testid="f213-banner"]').textContent() || '').includes('Assigned'), 'F213 bulk Assign > Steps succeeds');

  await page.locator('[data-testid="f213-tabs"] button', { hasText: '5-Tier Rates' }).click();
  await page.waitForSelector('[data-testid="f213-tab-rates"]');
  await page.click('[data-testid="f213-rate-save"]');
  ok(await page.locator('[data-testid="f213-rate-row-RR-1"]').isVisible(), 'F213 saves 5-tier effective-dated rate');

  await page.locator('[data-testid="f213-tabs"] button', { hasText: 'Cost Accounts' }).click();
  await page.waitForSelector('[data-testid="f213-tab-accounts"]');
  await page.fill('[data-testid="f213-acct-code"]', 'CA.100');
  await page.fill('[data-testid="f213-acct-name"]', 'Marine Spread');
  await page.click('[data-testid="f213-acct-add"]');
  ok(await page.locator('[data-testid="f213-acct-row-CA-01"]').isVisible(), 'F213 creates Cost Account');
  await page.fill('[data-testid="f213-exp-name"]', 'Crane Mob');
  await page.click('[data-testid="f213-exp-add"]');
  ok(await page.locator('[data-testid="f213-exp-row-EXP-001"]').isVisible(), 'F213 creates Project Expense');

  await page.locator('[data-testid="f213-tabs"] button', { hasText: 'Shared' }).click();
  await page.waitForSelector('[data-testid="f213-tab-shared"]');
  ok(await page.locator('[data-testid="f213-shared-sec"]').isVisible(), 'F213 Shared Dictionaries tab renders');

  const overflowF213 = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  ok(overflowF213, 'F213 has 0 horizontal overflow at 1440x900');

  await page.evaluate(() => { window.location.hash = '#tab=gantt&r=F16&mode=p6'; });
  await page.waitForSelector('[data-testid="f16"]', { timeout: 15000 });
  await page.click('[data-testid="f16-mode-merge_update"]');
  ok(await page.locator('[data-testid="f16-dict-policies"]').isVisible(), 'F16 Conflict Policy panel displays per-dictionary selectors');
  const acceptAttr = await page.locator('[data-testid="f16-drop"] input[type="file"]').getAttribute('accept');
  ok((acceptAttr || '').includes('.slv'), 'F16 DropZone accepts .slv files');

  await page.evaluate(() => { window.location.hash = '#tab=gantt&r=F12&mode=p6'; });
  await page.waitForSelector('[data-testid="f12"]', { timeout: 15000 });
  await page.click('[data-testid="f12-fmt-slv"]');
  ok(await page.locator('[data-testid="f12-slv-opts"]').isVisible(), 'F12 shows Solvarium (.slv) format & options');
  await page.click('[data-testid="f12-fmt-xlsx"]');
  const hasUniversalOpt = await page.locator('[data-testid="f12-scope"] option[value="universal"]').count();
  ok(hasUniversalOpt === 1, 'F12 XLSX includes Universal Multi-Sheet scope option');

  await page.evaluate(() => { window.location.hash = '#tab=gantt&r=F209&mode=p6'; });
  await page.waitForSelector('[data-testid="f209-export-slv"]', { timeout: 15000 });
  ok(await page.locator('[data-testid="f209-export-xer"]').isVisible(), 'F209 shows Multi-Baseline export buttons');

  await page.evaluate(() => { window.location.hash = '#tab=gantt&mode=p6'; });
  await page.click('[data-testid="gt-split-view-btn"]');
  await page.waitForSelector('[data-testid="gantt-split-secondary"]', { timeout: 5000 });
  ok(await page.locator('[data-testid="p6bp-table-pane"]').first().isVisible(), 'Gantt Split View opens 2nd editable Activities view');
  const overflowSplit = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  ok(overflowSplit, 'Split View has 0 horizontal overflow at 1440x900');

  await page.keyboard.press('Control+j');
  const dockTable = page.locator('[data-testid="p6bp-mode-table"]');
  if (await dockTable.count()) {
    await dockTable.click();
    ok(await page.locator('[data-testid="p6bp-table-pane"]').last().isVisible(), 'P6BP bottom dock switches to Activity Table');
    await page.click('[data-testid="p6bp-mode-gantt"]');
    ok(await page.locator('[data-testid="p6bp-gantt-pane"]').isVisible(), 'P6BP bottom dock switches to Gantt Chart');
  }

  ok(pageErrors.length === 0, `0 pageerrors (got ${pageErrors.length}: ${pageErrors.join('; ')})`);
  ok(consoleErrors.length === 0, `0 console errors (got ${consoleErrors.length}: ${consoleErrors.join('; ')})`);
  console.log(`test-slv-wave-b-ui: ${checks} checks passed`);
} finally {
  await browser.close();
  server.close();
}
