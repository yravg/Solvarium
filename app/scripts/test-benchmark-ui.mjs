import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.BENCH_UI_PORT) || 34131;
const BASE_URL = (process.env.UI_URL || `http://127.0.0.1:${PORT}`).replace(/\/$/, '');

async function isUp(url) {
  try {
    const r = await fetch(url);
    return r.ok;
  } catch {
    return false;
  }
}

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isUp(url)) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

let serverProc = null;
let browser = null;
let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed++; };

try {
  if (!(await isUp(BASE_URL))) {
    serverProc = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
      cwd: appDir,
      stdio: 'ignore',
      env: { ...process.env, SOLV_ACCOUNTS_TAILNET: '1' },
    });
    const ready = await waitForServer(BASE_URL, 30000);
    if (!ready) throw new Error('Timed out waiting for Vite server at ' + BASE_URL);
  }

  browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* ignore */ }
  });
  await ctx.route('**/api/auth/me', (r) => r.fulfill({ status: 404, body: '' }));
  const page = await ctx.newPage();

  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(msg.text())) {
      consoleErrors.push(msg.text());
    }
  });

  // 1. Open dedicated Benchmark tab directly via #tab=benchmark
  await page.goto(`${BASE_URL}/#tab=benchmark`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="f212-root"]', { timeout: 25000 });
  ok(await page.locator('[data-testid="f212-root"]').isVisible(), 'F212 Benchmark tab renders');

  // 2. Check zero horizontal overflow
  const geom = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  ok(geom.scrollW <= geom.innerW + 2, `0 horizontal overflow (${geom.scrollW} <= ${geom.innerW + 2})`);

  // 3. Verify all 3 suite cards and all 7 benchmark rows exist before running
  for (const sid of ['cpm', 'levelling', 'xer']) {
    ok(await page.locator(`[data-testid="bench-suite-${sid}"]`).isVisible(), `suite card ${sid} visible`);
  }
  const initialRows = await page.locator('[data-testid="bench-results-table"] tbody tr').count();
  ok(initialRows === 7, `results table lists all 7 cases (got ${initialRows})`);

  // 4. Select 1 run and click Run all suites
  await page.selectOption('[data-testid="bench-runs-select"]', '1');
  await page.click('[data-testid="bench-run-all"]');
  await page.waitForFunction(
    () => (document.querySelector('[data-testid="bench-kpi-cases"]')?.textContent || '').trim() === '7 / 7',
    null,
    { timeout: 25000 },
  );
  ok(true, 'Run all suites completed 7 / 7 cases');

  // 5. Verify numeric medians and status badges across all 7 cases
  const ids = ['cpm-100', 'cpm-500', 'cpm-2000', 'level-60', 'level-200', 'xer-100', 'xer-500'];
  for (const id of ids) {
    const medText = (await page.locator(`[data-testid="bench-median-${id}"]`).textContent() || '').trim();
    const statText = (await page.locator(`[data-testid="bench-status-${id}"]`).textContent() || '').trim();
    ok(/^\d+\.\d{3}$/.test(medText), `${id} median rendered (${medText} ms)`);
    ok(['PASS', 'WARN', 'FAIL'].includes(statText), `${id} status badge rendered (${statText})`);
  }

  // 6. Test suite filter toggle
  await page.click('[data-testid="bench-filter-cpm"]');
  const cpmRows = await page.locator('[data-testid="bench-results-table"] tbody tr').count();
  ok(cpmRows === 3, `CPM filter narrows table to 3 rows (got ${cpmRows})`);
  await page.click('[data-testid="bench-filter-cpm"]');
  const resetRows = await page.locator('[data-testid="bench-results-table"] tbody tr').count();
  ok(resetRows === 7, `Clearing CPM filter restores 7 rows (got ${resetRows})`);

  // 7. Open F212 as a floating workspace window via #tab=gantt&r=F212
  await page.goto(`${BASE_URL}/#tab=gantt&r=F212`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="f212-root"]', { timeout: 25000 });
  ok(await page.locator('[data-testid="f212-root"]').isVisible(), '#tab=gantt&r=F212 opens floating Benchmark window');

  ok(pageErrors.length === 0, `0 page errors (got ${pageErrors.length}: ${pageErrors.join('; ')})`);
  ok(consoleErrors.length === 0, `0 console errors (got ${consoleErrors.length}: ${consoleErrors.join('; ')})`);

  console.log(`test-benchmark-ui: ${passed} checks passed`);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (serverProc) serverProc.kill('SIGTERM');
}
