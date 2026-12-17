import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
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
    const hasDist = existsSync(join(appDir, 'dist', 'index.html'));
    const viteArgs = hasDist
      ? ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort']
      : ['vite', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'];
    serverProc = spawn('npx', viteArgs, {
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

  // 2. Check zero horizontal overflow before running
  const geomBefore = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  ok(geomBefore.scrollW <= geomBefore.innerW + 2, `0 horizontal overflow before run (${geomBefore.scrollW} <= ${geomBefore.innerW + 2})`);

  // 3. Verify all 6 suite cards, scale panel, and all 17 benchmark rows exist before running
  for (const sid of ['cpm', 'levelling', 'xer', 'slv-scale', 'slv-codec', 'slv-formats']) {
    ok(await page.locator(`[data-testid="bench-suite-${sid}"]`).isVisible(), `suite card ${sid} visible`);
  }
  ok(await page.locator('[data-testid="bench-slv-scale-panel"]').isVisible(), 'SLV 1k/10k/35k scale panel visible');
  const initialRows = await page.locator('[data-testid="bench-results-table"] tbody tr').count();
  ok(initialRows === 17, `results table lists all 17 cases (got ${initialRows})`);

  // 4. Select 1 run and click Run all suites
  await page.selectOption('[data-testid="bench-runs-select"]', '1');
  await page.click('[data-testid="bench-run-all"]');
  await page.waitForFunction(
    () => (document.querySelector('[data-testid="bench-kpi-cases"]')?.textContent || '').trim() === '17 / 17',
    null,
    { timeout: 45000 },
  );
  ok(true, 'Run all suites completed 17 / 17 cases');

  // 5. Verify numeric medians and status badges across all 17 cases
  const ids = [
    'cpm-100', 'cpm-500', 'cpm-2000',
    'level-60', 'level-200',
    'xer-100', 'xer-500',
    'slv-scale-1k', 'slv-scale-10k', 'slv-scale-35k',
    'slv-codec-10d',
    'fmt-slv', 'fmt-sprj', 'fmt-xer', 'fmt-p6xml', 'fmt-mspdi', 'fmt-json',
  ];
  for (const id of ids) {
    const medText = (await page.locator(`[data-testid="bench-median-${id}"]`).textContent() || '').trim();
    const statText = (await page.locator(`[data-testid="bench-status-${id}"]`).textContent() || '').trim();
    ok(/^\d+\.\d{3}$/.test(medText), `${id} median rendered (${medText} ms)`);
    ok(['PASS', 'WARN', 'FAIL'].includes(statText), `${id} status badge rendered (${statText})`);
  }

  // 6. Verify 1k/10k/35k WASM CPM timings within budget and PASS checksum parity badges
  for (const [id, maxMs] of [['slv-scale-1k', 100], ['slv-scale-10k', 150], ['slv-scale-35k', 600]]) {
    const wasmText = (await page.locator(`[data-testid="bench-scale-wasm-${id}"]`).textContent() || '').trim();
    const parityText = (await page.locator(`[data-testid="bench-parity-${id}"]`).textContent() || '').trim();
    const val = Number(wasmText);
    ok(Number.isFinite(val) && val > 0 && val < maxMs, `${id} WASM CPM ${val} ms < ${maxMs} ms budget`);
    ok(parityText === 'PASS', `${id} checksum parity badge is PASS (got ${parityText})`);
  }
  const kpiParity = (await page.locator('[data-testid="bench-kpi-parity"]').textContent() || '').trim();
  ok(kpiParity.startsWith('PASS'), `parity KPI shows PASS (got ${kpiParity})`);

  // 7. Check zero horizontal overflow after results populate
  const geomAfter = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  ok(geomAfter.scrollW <= geomAfter.innerW + 2, `0 horizontal overflow after run (${geomAfter.scrollW} <= ${geomAfter.innerW + 2})`);

  // 8. Test suite filter toggles (6 Formats and CPM)
  await page.click('[data-testid="bench-filter-slv-formats"]');
  const fmtRows = await page.locator('[data-testid="bench-results-table"] tbody tr').count();
  ok(fmtRows === 6, `slv-formats filter narrows table to 6 rows (got ${fmtRows})`);
  await page.click('[data-testid="bench-filter-slv-formats"]');
  const restored1 = await page.locator('[data-testid="bench-results-table"] tbody tr').count();
  ok(restored1 === 17, `Clearing slv-formats filter restores 17 rows (got ${restored1})`);

  await page.click('[data-testid="bench-filter-cpm"]');
  const cpmRows = await page.locator('[data-testid="bench-results-table"] tbody tr').count();
  ok(cpmRows === 3, `CPM filter narrows table to 3 rows (got ${cpmRows})`);
  await page.click('[data-testid="bench-filter-cpm"]');
  const restored2 = await page.locator('[data-testid="bench-results-table"] tbody tr').count();
  ok(restored2 === 17, `Clearing CPM filter restores 17 rows (got ${restored2})`);

  // 9. Open F212 as a floating workspace window via #tab=gantt&r=F212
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
