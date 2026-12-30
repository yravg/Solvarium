import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_SUITE_IDS, ALL_SUITE_META } from '../src/analysis/benchmark/engineBench.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const { chromium } = createRequire(path.join(APP_DIR, 'package.json'))('playwright');

const PORT = Number(process.env.OPT_BENCH_UI_PORT) || 33214;
const BASE = `http://127.0.0.1:${PORT}`;
const ASIDE_BIN = '/Users/ricodmarlon/Applications/Aside.app/Contents/MacOS/Aside';
const expectedCaseIds = ALL_SUITE_IDS.flatMap(id => ALL_SUITE_META[id].cases.map(entry => entry.id)).sort();

function resolveExecutable() {
  if (process.env.CHROME) return process.env.CHROME;
  if (process.env.PW_EXE) return process.env.PW_EXE;
  if (fs.existsSync(ASIDE_BIN)) return ASIDE_BIN;
  return undefined;
}

const wasmJs = path.join(APP_DIR, 'src', 'engine', 'wasm', 'pkg', 'solvarium_wasm.js');
const wasmBin = path.join(APP_DIR, 'src', 'engine', 'wasm', 'pkg', 'solvarium_wasm_bg.wasm');
if (!fs.existsSync(wasmJs) || !fs.existsSync(wasmBin)) {
  const wasmBuild = spawnSync(process.execPath, [path.join(APP_DIR, 'scripts', 'build-engine-wasm.mjs')], {
    cwd: APP_DIR,
    stdio: 'inherit',
  });
  assert.equal(wasmBuild.status, 0, 'wasm package must be built for F212 parity E2E');
}
if (!fs.existsSync(path.join(APP_DIR, 'dist', 'index.html')) || process.env.OPT_BENCH_REBUILD === '1') {
  const built = spawnSync(process.execPath, [path.join(APP_DIR, 'node_modules/vite/bin/vite.js'), 'build'], {
    cwd: APP_DIR,
    stdio: 'inherit',
  });
  assert.equal(built.status, 0, 'vite build must succeed before preview E2E');
}

const vite = spawn(
  process.execPath,
  [path.join(APP_DIR, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
  { cwd: APP_DIR, stdio: ['ignore', 'pipe', 'pipe'] },
);

async function waitReady(timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Vite preview server did not start');
}

async function dismissWelcome(page) {
  await page.evaluate(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('solv.plannerOnboarding.v1') || '{}');
      raw.welcomeDismissed = true;
      raw.checklistOpen = false;
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify(raw));
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
    } catch { /* ignore */ }
  });
  const skipBtn = page.locator('[data-testid="planner-welcome-dismiss"], button:text-is("Skip onboarding")');
  if (await skipBtn.first().isVisible().catch(() => false)) {
    await skipBtn.first().click().catch(() => {});
  }
}

async function assertNoOverflowAndNoOverlap(page, label, selectors = []) {
  const metrics = await page.evaluate((sels) => {
    const over = document.documentElement.scrollWidth - window.innerWidth;
    const rects = [];
    for (const sel of sels) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rects.push({ sel, x: r.x, y: r.y, w: r.width, h: r.height });
    }
    const overlaps = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 2 && oy > 2) overlaps.push(`${a.sel} overlaps ${b.sel} (${Math.round(ox)}x${Math.round(oy)})`);
      }
    }
    const nanHits = [...document.querySelectorAll('[data-testid="f192"], [data-testid="f212-root"], [data-testid="f19"]')]
      .map((el) => el.textContent || '')
      .filter((t) => /\bNaN\b/.test(t));
    return { over, innerW: window.innerWidth, overlaps, nanHits };
  }, selectors);
  assert.ok(metrics.over <= 2, `${label}: horizontal overflow ${metrics.over}px (innerW=${metrics.innerW})`);
  assert.equal(metrics.overlaps.length, 0, `${label}: overlaps: ${metrics.overlaps.join('; ')}`);
  assert.equal(metrics.nanHits.length, 0, `${label}: NaN on screen`);
}

async function openDemo(page) {
  await page.goto(`${BASE}/demo#tab=gantt`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await dismissWelcome(page);
  const openDemoBtn = page.locator('[data-testid="planner-step-demo"] button:has-text("Open demo"), button:has-text("Open demo")');
  if (await openDemoBtn.first().isVisible().catch(() => false)) {
    await openDemoBtn.first().click().catch(() => {});
    await page.waitForTimeout(500);
  }
  await dismissWelcome(page);
}

async function openWindow(page, r) {
  await page.evaluate((n) => { window.location.hash = `#tab=gantt&r=${n}`; }, r);
  await page.waitForTimeout(400);
}

function attachErrors(page, bucket) {
  page.on('pageerror', (e) => bucket.pageErrors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/Failed to load resource|net::ERR_|Download the React DevTools|favicon|ResizeObserver|401/i.test(t)) return;
    bucket.consoleErrors.push(t);
  });
}

const report = { pageErrors: [], consoleErrors: [] };

let browser;
try {
  await waitReady();
  const exe = resolveExecutable();
  assert.ok(exe && fs.existsSync(exe), `Aside.app executable must exist (got ${exe})`);
  browser = await chromium.launch({ headless: true, executablePath: exe });

  for (const [label, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
      } catch { /* ignore */ }
      const orig = URL.createObjectURL.bind(URL);
      window.__lastDl = null;
      URL.createObjectURL = function (blob) {
        const url = orig(blob);
        if (blob && typeof blob.text === 'function') blob.text().then((t) => { window.__lastDl = t; }).catch(() => {});
        return url;
      };
    });
    const page = await ctx.newPage();
    attachErrors(page, report);

    await openDemo(page);

    await openWindow(page, 19);
    await page.waitForSelector('[data-testid="f19"]', { timeout: 25000 });
    assert.ok(await page.locator('[data-testid="f19-apply"]').isVisible(), `${label} F19 Apply visible`);
    await page.click('[data-testid="tab-rcs"]');
    await page.waitForSelector('[data-testid="f19-rcs"]', { timeout: 10000 });
    assert.ok(await page.locator('[data-testid="f19-rule"]').isVisible(), `${label} F19 RCS rule radios`);
    await page.click('[data-testid="f19-apply"]');
    await assertNoOverflowAndNoOverlap(page, `${label} F19`, ['[data-testid="f19-apply"]', '[data-testid="f19-reset"]', '[data-testid="f19-cancel"]']);

    await openWindow(page, 192);
    await page.waitForSelector('[data-testid="f192"]', { timeout: 25000 });
    if (await page.locator('[data-testid="f192-empty-res"]').isVisible().catch(() => false)) {
      throw new Error(`${label} F192: demo has no resource demand; cannot run optimizer`);
    }
    await page.click('[data-testid="f192-run"]');
    await page.waitForSelector('[data-testid="f192-scatter"]', { timeout: 120000 });
    const dots = await page.locator('[data-testid^="f192-dot-"]').count();
    assert.ok(dots >= 2, `${label} F192: Pareto scatter has ${dots} dots`);
    const chip = (await page.locator('[data-testid="f192-pareto-chip"]').textContent() || '').trim();
    assert.ok(/[1-9]/.test(chip), `${label} F192 Pareto chip: ${chip}`);
    await page.click('[data-testid="f192-mode-solutions"]');
    const rows = await page.locator('[data-testid="f192-table"] tbody tr').count();
    assert.ok(rows >= 2, `${label} F192 table rows ${rows}`);
    const tableText = await page.locator('[data-testid="f192-table"]').innerText();
    assert.ok(!/\bNaN\b/.test(tableText), `${label} F192 table has no NaN`);

    await page.locator('[data-testid="f192-table"] tbody tr td button').first().click();
    await page.waitForSelector('[data-testid="f192-pop"]', { timeout: 10000 });
    await page.click('[data-testid="f192-pop-tab-analyze"]');
    await page.waitForSelector('[data-testid="f192-analyze"]', { timeout: 10000 });
    const before = Number((await page.locator('[data-testid="f192-makespan"]').textContent() || '').trim());
    assert.ok(Number.isFinite(before) && before > 0, `${label} live makespan before apply (${before})`);
    await page.click('[data-testid="f192-apply"]');
    await page.waitForSelector('[data-testid="f192-undo"]', { timeout: 15000 });
    const after = Number((await page.locator('[data-testid="f192-makespan"]').textContent() || '').trim());
    assert.ok(Number.isFinite(after) && after > 0, `${label} applied makespan finite (${after})`);
    await page.click('[data-testid="f192-undo"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="f192-undo"]'), null, { timeout: 10000 });
    const undone = Number((await page.locator('[data-testid="f192-makespan"]').textContent() || '').trim());
    assert.equal(undone, before, `${label} undo restores CPM makespan ${before} (got ${undone}, applied ${after})`);
    await assertNoOverflowAndNoOverlap(page, `${label} F192`, ['[data-testid="f192-run"]', '[data-testid="f192-new"]']);

    await page.goto(`${BASE}/demo#tab=benchmark`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await dismissWelcome(page);
    await page.waitForSelector('[data-testid="f212-root"]', { timeout: 25000 });
    await page.selectOption('[data-testid="bench-runs-select"]', '1');
    await page.click('[data-testid="bench-run-all"]');
    await page.waitForSelector('[data-testid="bench-copy-md"]:enabled, [data-testid="bench-banner"]', { timeout: 120000 });
    const cases = (await page.getByTestId('bench-kpi-cases').textContent()).trim();
    const count = expectedCaseIds.length;
    const banner = await page.getByTestId('bench-banner').allTextContents();
    assert.equal(cases, `${count} / ${count}`, `${label} F212 completed every registered case ${banner.join(' ')}`);
    const parity = (await page.locator('[data-testid="bench-kpi-parity"]').textContent() || '').trim();
    assert.ok(parity.startsWith('PASS'), `${label} F212 parity KPI ${parity}`);
    for (const id of ['slv-scale-1k', 'slv-scale-10k', 'slv-scale-35k']) {
      const wasm = Number((await page.locator(`[data-testid="bench-scale-wasm-${id}"]`).textContent() || '').trim());
      const badge = (await page.locator(`[data-testid="bench-parity-${id}"]`).textContent() || '').trim();
      assert.ok(Number.isFinite(wasm) && wasm > 0, `${label} ${id} wasm ${wasm}`);
      assert.equal(badge, 'PASS', `${label} ${id} parity ${badge}`);
    }
    await page.click('[data-testid="bench-copy-md"]');
    await page.waitForSelector('[data-testid="bench-banner"]', { timeout: 8000 });
    await page.evaluate(() => { window.__lastDl = null; });
    await page.click('[data-testid="bench-export-json"]');
    await page.waitForFunction(() => typeof window.__lastDl === 'string' && window.__lastDl.includes('"report"'), null, { timeout: 8000 });
    const exported = await page.evaluate(() => window.__lastDl);
    const exportedIds = JSON.parse(exported).report.cases.map(entry => entry.id).sort();
    assert.deepEqual(exportedIds, expectedCaseIds, `${label} export JSON has every registered case`);

    assert.ok(await page.locator('[data-testid="f212-solver-plugins"]').isVisible(), `${label} solver plugin panel`);
    assert.ok(await page.locator('[data-testid="solver-plugin-no-external"]').isVisible(), `${label} no-external plugin status`);
    assert.ok(await page.locator('[data-testid="solver-plugin-valid"]').isVisible(), `${label} request validation ok`);
    await page.click('[data-testid="solver-plugin-json-wrap"] summary');
    const preview = await page.locator('[data-testid="solver-plugin-json"]').innerText();
    assert.ok(preview.includes('solvarium.solver.v1') && preview.includes('A1'), `${label} JSON preview`);
    await page.click('[data-testid="solver-plugin-run"]');
    await page.waitForSelector('[data-testid="solver-plugin-result"]', { timeout: 30000 });
    const mk = (await page.locator('[data-testid="solver-plugin-makespan"]').textContent() || '').trim();
    assert.ok(!/\bNaN\b/.test(mk) && /\d/.test(mk), `${label} plugin makespan ${mk}`);
    await assertNoOverflowAndNoOverlap(page, `${label} F212`, ['[data-testid="bench-run-all"]', '[data-testid="bench-copy-md"]', '[data-testid="bench-export-json"]']);

    await ctx.close();
  }

  assert.equal(report.pageErrors.length, 0, `page errors: ${report.pageErrors.join(' | ')}`);
  assert.equal(report.consoleErrors.length, 0, `console errors: ${report.consoleErrors.join(' | ')}`);
  console.log('test-parity-opt-bench-ui: PASS (1440×900 & 390×844, 0 page/console errors, 0 overflow, 0 overlap)');
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill('SIGTERM');
}
