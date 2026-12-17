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
  await page.waitForTimeout(400);

  await page.evaluate(() => { window.location.hash = '#tab=gantt&r=F213&mode=p6'; });
  await page.waitForSelector('[data-testid="f213"]', { timeout: 15000 });

  await page.locator('[data-testid="f213-tabs"] button', { hasText: 'Shared' }).click();
  await page.waitForSelector('[data-testid="f213-tab-shared"]');
  ok(await page.locator('[data-testid="f213-shared-schema"]').isVisible(), 'F213 Shared Dictionaries tab shows schema v3 KPI');

  await page.click('[data-testid="f213-migrate-btn"]');
  ok(await page.locator('[data-testid="f213-restore-backup-btn"]').isVisible(), 'F213 Migrate to Shared saves backup snapshot');

  const firstUsedDel = page.locator('[data-testid^="f213-shared-del-"]').first();
  if (await firstUsedDel.count()) {
    const firstWhere = page.locator('[data-testid^="f213-where-used-"]').first();
    await firstWhere.click();
    ok(await page.locator('[data-testid^="f213-where-used-detail-"]').first().isVisible(), 'F213 Where-Used inspector expands project reference details');
    const whereText = (await firstWhere.textContent()) || '';
    if (!whereText.startsWith('0 refs')) {
      await firstUsedDel.click();
      ok(await page.locator('[data-testid="f213-safe-delete-guard"]').isVisible(), 'F213 Safe-delete guard blocks deleting in-use shared item');
    }
  }

  await page.fill('[data-testid="f213-shared-id"]', 'CAL-WAVEC');
  await page.fill('[data-testid="f213-shared-name"]', 'Wave C 7-Day');
  await page.click('[data-testid="f213-shared-add"]');
  ok(await page.locator('[data-testid="f213-shared-row-CAL-WAVEC"]').isVisible(), 'F213 adds new shared dictionary entry');
  await page.click('[data-testid="f213-shared-del-CAL-WAVEC"]');
  ok((await page.locator('[data-testid="f213-shared-row-CAL-WAVEC"]').count()) === 0, 'F213 deletes unreferenced shared dictionary entry');

  const overflowF213 = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  ok(overflowF213, 'F213 Shared tab has 0 horizontal overflow at 1440x900');

  await page.evaluate(() => { window.location.hash = '#tab=gantt&r=F214&mode=p6'; });
  await page.waitForSelector('[data-testid="f214"]', { timeout: 15000 });
  ok(await page.locator('[data-testid="f214"]').isVisible(), 'F214 EPS & Multi-Project Workspace opens via #r=F214');

  await page.fill('[data-testid="f214-eps-code"]', 'OFF-01');
  await page.fill('[data-testid="f214-eps-name"]', 'Offshore Division');
  await page.fill('[data-testid="f214-eps-mgr"]', 'Marine Director');
  await page.click('[data-testid="f214-eps-add"]');
  ok(await page.locator('[data-testid="f214-eps-row-EPS-2"]').isVisible(), 'F214 creates EPS node with OBS manager');

  await page.click('[data-testid="f214-eps-del-EPS-ROOT"]');
  ok(await page.locator('[data-testid="f214-guard-callout"]').isVisible(), 'F214 safe-delete EPS guard blocks deleting non-empty node');

  await page.locator('[data-testid="f214-tabs"] button', { hasText: 'Multi-Project' }).click();
  await page.waitForSelector('[data-testid="f214-tab-multi"]');
  ok(await page.locator('[data-testid="f214-band-PRJ-XER-02"]').isVisible(), 'F214 Multi-Project opens heterogeneous .xer companion alongside active project');

  await page.fill('[data-testid="f214-edit-dur-PRJ-XER-02-T100"]', '15');
  await page.click('[data-testid="f214-run-f9"]');
  ok((await page.locator('[data-testid="f214-banner"]').textContent() || '').includes('Multi-project F9 complete'), 'F214 runs combined Multi-Project F9 schedule');

  const overflowMulti = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  ok(overflowMulti, 'F214 Multi-Project view has 0 horizontal overflow at 1440x900');

  await page.locator('[data-testid="f214-tabs"] button', { hasText: 'External Links' }).click();
  await page.waitForSelector('[data-testid="f214-tab-links"]');
  await page.fill('[data-testid="f214-link-lag"]', '2');
  await page.click('[data-testid="f214-link-add"]');
  ok(await page.locator('[data-testid="f214-link-row-EXT-1"]').isVisible(), 'F214 creates Cross-Project External Link');
  await page.click('[data-testid="f214-links-recalc"]');
  ok((await page.locator('[data-testid="f214-link-row-EXT-1"]').textContent() || '').includes('Day '), 'F214 computes external-date & driving impact on recalculation');

  const overflowLinks = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  ok(overflowLinks, 'F214 External Links view has 0 horizontal overflow at 1440x900');

  ok(pageErrors.length === 0, `0 pageerrors (got ${pageErrors.length}: ${pageErrors.join('; ')})`);
  ok(consoleErrors.length === 0, `0 console errors (got ${consoleErrors.length}: ${consoleErrors.join('; ')})`);

  console.log(`\nPASS: Wave C Playwright E2E (${checks} checks, 0 pageerrors, 0 console errors, 0 overflow)`);
} finally {
  await browser.close();
  server.close();
}
