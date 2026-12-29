import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const { chromium } = createRequire(path.join(APP_DIR, 'package.json'))('playwright');

const PORT = 33199;
const BASE = `http://127.0.0.1:${PORT}`;
const ASIDE_BIN = '/Users/ricodmarlon/Applications/Aside.app/Contents/MacOS/Aside';

function resolveExecutable() {
  if (process.env.CHROME) return process.env.CHROME;
  if (process.env.PW_EXE) return process.env.PW_EXE;
  if (fs.existsSync(ASIDE_BIN)) return ASIDE_BIN;
  return undefined;
}

if (!fs.existsSync(path.join(APP_DIR, 'dist', 'index.html'))) {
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
    } catch {}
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
    } catch {}
  });
  const skipBtn = page.locator('[data-testid="planner-welcome-dismiss"], button:text-is("Skip onboarding")');
  if (await skipBtn.first().isVisible().catch(() => false)) {
    await skipBtn.first().click().catch(() => {});
    await page.waitForTimeout(200);
  }
}

async function assertNoOverflowAndNoOverlap(page, label, selectors = []) {
  const metrics = await page.evaluate((sels) => {
    const over = document.documentElement.scrollWidth - window.innerWidth;
    const rk = document.querySelector('.rk');
    const rkOver = rk ? rk.scrollWidth - rk.clientWidth : 0;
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
    return { over, rkOver, innerW: window.innerWidth, overlaps };
  }, selectors);
  assert.ok(metrics.over <= 2, `${label}: horizontal document overflow ${metrics.over}px (innerW=${metrics.innerW})`);
  assert.ok(metrics.rkOver <= 2, `${label}: .rk container overflow ${metrics.rkOver}px (innerW=${metrics.innerW})`);
  assert.equal(metrics.overlaps.length, 0, `${label}: overlaps detected: ${metrics.overlaps.join('; ')}`);
}

async function clickSubTab(page, subKey) {
  const clicked = await page.evaluate((key) => {
    const root = document.querySelector('[data-testid="area-subs"]') || document;
    const el = root.querySelector(`[data-testid="sub-${key}"]`);
    if (!(el instanceof HTMLElement)) return false;
    el.click();
    return true;
  }, subKey);
  assert.ok(clicked, `sub tab ${subKey} not found in area-subs`);
  await page.waitForTimeout(350);
}

async function openRiskFull(page) {
  await page.goto(`${BASE}/demo#tab=risk`, { waitUntil: 'domcontentloaded' });
  await dismissWelcome(page);
  await page.goto(`${BASE}/demo#tab=risk`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  const fullBtn = page.locator('button:has-text("Full")').first();
  if (await fullBtn.isVisible().catch(() => false)) {
    await fullBtn.click().catch(() => {});
    await page.waitForTimeout(600);
  }
  await dismissWelcome(page);
  await page.waitForSelector('.rk', { timeout: 20000 });
}

async function installDownloadCapture(page) {
  await page.evaluate(() => {
    const w = window;
    if (w.__riskDlHooked) return;
    w.__riskDlHooked = true;
    w.__lastDl = null;
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = function (blob) {
      const url = orig(blob);
      if (blob && typeof blob.text === 'function') {
        blob.text().then((t) => { w.__lastDl = t; }).catch(() => {});
      }
      return url;
    };
  });
}

async function captureDownload(page, clickLocator) {
  await page.evaluate(() => { window.__lastDl = null; });
  await clickLocator.click();
  await page.waitForFunction(() => typeof window.__lastDl === 'string' && window.__lastDl.length > 0, null, { timeout: 8000 });
  return page.evaluate(() => window.__lastDl);
}

let browser;
const report = { desktopChecks: 0, mobileChecks: 0, pageErrors: [], consoleErrors: [] };

try {
  await waitReady();
  const exe = resolveExecutable();
  assert.ok(exe && fs.existsSync(exe), `Aside.app executable must exist (got ${exe})`);
  browser = await chromium.launch({ headless: true, executablePath: exe });

  // =========================================================================
  // 1. DESKTOP 1440x900 END-TO-END FLOW
  // =========================================================================
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => report.pageErrors.push(`desktop: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const t = m.text();
      if (/Failed to load resource|net::ERR_|Download the React DevTools|favicon|ResizeObserver/i.test(t)) return;
      report.consoleErrors.push(`desktop: ${t}`);
    });

    await openRiskFull(page);
    await installDownloadCapture(page);

    // Step 1: Edit 3-point uncertainty (O/ML/P + PERT) and Save
    await clickSubTab(page, 'inputs');
    await page.waitForSelector('[data-testid="risk-input-grid"] tbody tr', { timeout: 10000 });
    const actIds = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="risk-input-grid"] tbody tr td:first-child b')]
        .map((el) => (el.textContent || '').trim())
        .filter(Boolean)
        .slice(0, 3),
    );
    assert.ok(actIds.length >= 1, 'at least 1 live activity in Inputs grid');
    const primaryAct = actIds[0];

    await page.locator(`input[aria-label="${primaryAct} O"]`).fill('4');
    await page.locator(`input[aria-label="${primaryAct} ML"]`).fill('6');
    await page.locator(`input[aria-label="${primaryAct} P"]`).fill('18');
    await page.locator(`select[aria-label="${primaryAct} distribution"]`).selectOption('pert');
    await page.waitForTimeout(150);
    await page.locator('[data-testid="risk-inputs-save"]').click();
    await page.waitForTimeout(300);
    await assertNoOverflowAndNoOverlap(page, 'desktop:inputs', ['[data-testid="risk-inputs-save"]', '[data-testid="risk-xlsx-template"]']);
    report.desktopChecks++;

    // Step 2: Add Threat & Opportunity Risk Events + Toggle Active
    await clickSubTab(page, 'register');
    await page.waitForSelector('[data-testid="risk-register"]', { timeout: 10000 });

    // Add Threat
    await page.locator('[data-testid="risk-add-btn"]').click();
    await page.waitForSelector('[data-testid="risk-editor"]');
    await page.locator('[data-testid="risk-editor-title"]').fill('Crane breakdown delay');
    await page.locator('[data-testid="risk-editor-acts"]').fill(primaryAct);
    await page.locator('[data-testid="risk-editor-prob"]').fill('75');
    await page.locator('[data-testid="risk-editor-postprob"]').fill('20');
    await page.locator('[data-testid="risk-editor-o"]').fill('3');
    await page.locator('[data-testid="risk-editor-ml"]').fill('6');
    await page.locator('[data-testid="risk-editor-p"]').fill('11');
    await page.locator('[data-testid="risk-editor-cost"]').fill('12');
    await page.locator('[data-testid="risk-editor-save"]').click();
    await page.waitForTimeout(250);

    // Add Opportunity
    await page.locator('[data-testid="risk-add-btn"]').click();
    await page.waitForSelector('[data-testid="risk-editor"]');
    await page.locator('[data-testid="risk-kind-opportunity"]').click();
    await page.locator('[data-testid="risk-editor-title"]').fill('Prefabrication fast-track');
    await page.locator('[data-testid="risk-editor-acts"]').fill(primaryAct);
    await page.locator('[data-testid="risk-editor-prob"]').fill('40');
    await page.locator('[data-testid="risk-editor-postprob"]').fill('40');
    await page.locator('[data-testid="risk-editor-o"]').fill('-3');
    await page.locator('[data-testid="risk-editor-ml"]').fill('-2');
    await page.locator('[data-testid="risk-editor-p"]').fill('-1');
    await page.locator('[data-testid="risk-editor-cost"]').fill('-4');
    await page.locator('[data-testid="risk-editor-save"]').click();
    await page.waitForTimeout(250);

    // Toggle Opportunity off and back on
    const oppRow = page.locator('[data-testid^="risk-row-"][data-kind="opportunity"]').first();
    assert.ok(await oppRow.isVisible(), 'opportunity row visible in register');
    const oppId = (await oppRow.getAttribute('data-testid')).replace('risk-row-', '');
    const toggle = page.locator(`[data-testid="risk-toggle-${oppId}"]`);
    await toggle.uncheck();
    await page.waitForTimeout(150);
    assert.equal(await oppRow.getAttribute('data-enabled'), '0', 'risk event disabled after toggle');
    await toggle.check();
    await page.waitForTimeout(150);
    assert.equal(await oppRow.getAttribute('data-enabled'), '1', 'risk event re-enabled after toggle');

    await assertNoOverflowAndNoOverlap(page, 'desktop:register', ['[data-testid="risk-add-btn"]', `[data-testid="risk-toggle-${oppId}"]`]);
    report.desktopChecks++;

    // Step 3: Run Monte Carlo (600 trials, seed 42) & verify P10/P50/P80/P90, Histogram/CDF, Tornado, CI %, Contingency
    await clickSubTab(page, 'results');
    await page.waitForSelector('[data-testid="risk-runbar"]', { timeout: 10000 });
    await page.locator('[data-testid="risk-runbar"] input').first().fill('600');
    await page.locator('[data-testid="risk-runbar"] input').nth(1).fill('42');
    const blocked = page.locator('[data-testid="risk-blocked"]');
    assert.equal(await blocked.isVisible().catch(() => false), false, 'Monte Carlo must not be blocked on the demo');
    await page.locator('[data-testid="risk-run"]').click();
    await page.waitForSelector('[data-testid="risk-stamp"]', { timeout: 90000 });
    await page.waitForSelector('[data-testid="risk-schedule-contingency"]', { timeout: 15000 });

    const runSummary = await page.evaluate(() => {
      const text = (sel) => (document.querySelector(sel)?.textContent || '').trim();
      const distRects = document.querySelectorAll('[data-testid="risk-distribution"] rect').length;
      const distPoly = document.querySelector('[data-testid="risk-distribution"] polyline')?.getAttribute('points') || '';
      const ssiCount = document.querySelectorAll('[data-testid="tornado-SSI"] .rk-tor-row').length;
      const evCount = document.querySelectorAll('[data-testid="tornado-cruciality"] .rk-tor-row').length;
      const ciCount = document.querySelectorAll('[data-testid^="risk-ci-row-"]').length;
      return {
        stamp: text('[data-testid="risk-stamp"]'),
        p10: text('[data-testid="conf-P10"]'),
        p50: text('[data-testid="conf-P50"]'),
        p80: text('[data-testid="conf-P80"]'),
        p90: text('[data-testid="conf-P90"]'),
        buffer: text('[data-testid="risk-contingency-buffer"]'),
        distRects,
        distPolyLen: distPoly.length,
        ssiCount,
        evCount,
        ciCount,
      };
    });
    assert.ok(runSummary.stamp.includes('600') && runSummary.stamp.includes('seed 42'), `unexpected stamp: ${runSummary.stamp}`);
    assert.ok(!/NaN|undefined/.test(runSummary.p50 + runSummary.p80 + runSummary.p90 + runSummary.buffer), 'no NaN in percentiles or contingency');
    assert.ok(runSummary.distRects > 0 && runSummary.distPolyLen > 10, `expected histogram & CDF (${runSummary.distRects} bars)`);
    assert.ok(runSummary.ssiCount >= 1 && runSummary.evCount >= 1, `expected tornado rows (SSI=${runSummary.ssiCount}, events=${runSummary.evCount})`);
    assert.ok(runSummary.ciCount >= 1, `expected activity CI rows (${runSummary.ciCount})`);
    assert.ok(/\+\d+\s*wd/.test(runSummary.buffer), `expected positive P80 contingency buffer, got "${runSummary.buffer}"`);

    // Switch Tornado to Correlation (r) and Swing (wd)
    await page.locator('[data-testid="tornado-switch"] button:has-text("Corr")').click();
    await page.waitForSelector('[data-testid="tornado-r"] .rk-tor-row', { timeout: 5000 });
    await page.locator('[data-testid="tornado-switch"] button:has-text("Swing")').click();
    await page.waitForSelector('[data-testid="tornado-wd"] .rk-tor-row', { timeout: 5000 });
    await page.locator('[data-testid="tornado-switch"] button:has-text("Time")').click();
    await page.waitForSelector('[data-testid="tornado-SSI"] .rk-tor-row', { timeout: 5000 });

    // Verify Markdown & SVG Export tie-out (no NaN, no empty SVG). Aside cancels
    // Playwright download events on blob:<a download>, so capture via createObjectURL.
    const mdText = await captureDownload(page, page.locator('[data-testid="risk-confidence-md"]'));
    assert.ok(mdText.includes('P80 contingency') && mdText.includes('600 iterations') && !/NaN|undefined/.test(mdText), 'clean Markdown confidence export');

    const svgText = await captureDownload(page, page.locator('[data-testid="tornado-SSI"] button:has-text("SVG")'));
    assert.ok(svgText.includes('<svg') && svgText.includes('<rect') && !/NaN|undefined/.test(svgText), 'clean Tornado SVG export');

    await assertNoOverflowAndNoOverlap(page, 'desktop:results', [
      '[data-testid="risk-run"]',
      '[data-testid="risk-apply-contingency"]',
      '[data-testid="risk-confidence-md"]',
    ]);
    report.desktopChecks++;

    // Check Paths and Cost risk tabs on desktop
    await clickSubTab(page, 'paths');
    await page.waitForSelector('[data-testid="risk-ci-gantt"]', { timeout: 10000 });
    await assertNoOverflowAndNoOverlap(page, 'desktop:paths', ['[data-testid="risk-run"]']);
    report.desktopChecks++;

    await clickSubTab(page, 'costrisk');
    await page.waitForSelector('[data-testid="risk-costrisk"]', { timeout: 10000 });
    await assertNoOverflowAndNoOverlap(page, 'desktop:costrisk', ['[data-testid="risk-run"]']);
    report.desktopChecks++;

    // Step 4: Reload & verify 3-point inputs AND Risk Register persistence
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);
    const fullBtnAfter = page.locator('button:has-text("Full")').first();
    if (await fullBtnAfter.isVisible().catch(() => false)) {
      await fullBtnAfter.click().catch(() => {});
      await page.waitForTimeout(600);
    }
    await dismissWelcome(page);
    await clickSubTab(page, 'inputs');
    await page.waitForSelector('[data-testid="risk-input-grid"]', { timeout: 10000 });
    assert.equal(await page.locator(`input[aria-label="${primaryAct} P"]`).inputValue(), '18', '3-point P persisted across reload');
    assert.equal(await page.locator(`select[aria-label="${primaryAct} distribution"]`).inputValue(), 'pert', 'PERT distribution persisted across reload');

    await clickSubTab(page, 'register');
    await page.waitForSelector('[data-testid="risk-register"]', { timeout: 10000 });
    const regTexts = await page.locator('[data-testid="risk-register"]').textContent();
    assert.ok(regTexts.includes('Crane breakdown delay') && regTexts.includes('Prefabrication fast-track'), 'Risk Register threat & opportunity persisted across reload');
    report.desktopChecks++;

    // Step 5: Re-run Monte Carlo -> Apply P80 Contingency -> Verify Schedule Update -> Undo
    await clickSubTab(page, 'results');
    await page.locator('[data-testid="risk-runbar"] input').first().fill('600');
    await page.locator('[data-testid="risk-runbar"] input').nth(1).fill('42');
    await page.locator('[data-testid="risk-run"]').click();
    await page.waitForSelector('[data-testid="risk-apply-contingency"]', { timeout: 90000 });
    await page.waitForTimeout(300);

    // Apply P80 contingency buffer
    await page.locator('[data-testid="risk-apply-contingency"]').click();
    await page.waitForSelector('[data-testid="risk-contingency-status"]', { timeout: 8000 });
    await page.waitForSelector('[data-testid="risk-contingency-undo"]', { timeout: 8000 });
    const statusText = await page.locator('[data-testid="risk-contingency-status"]').textContent();
    assert.ok(statusText && statusText.includes('P80'), `expected applied contingency status, got "${statusText}"`);

    // Verify CONT-BUF activity now exists in Inputs grid
    await clickSubTab(page, 'inputs');
    await page.waitForTimeout(250);
    const hasBufAfterApply = (await page.locator('[data-testid="risk-input-grid"]').textContent()).includes('CONT-BUF');
    assert.equal(hasBufAfterApply, true, 'CONT-BUF buffer activity added to project');

    // Undo contingency via Undo button on Results
    await clickSubTab(page, 'results');
    await page.waitForSelector('[data-testid="risk-contingency-undo"]', { timeout: 5000 });
    await page.locator('[data-testid="risk-contingency-undo"]').click();
    await page.waitForTimeout(350);

    await clickSubTab(page, 'inputs');
    await page.waitForTimeout(250);
    const hasBufAfterUndo = (await page.locator('[data-testid="risk-input-grid"]').textContent()).includes('CONT-BUF');
    assert.equal(hasBufAfterUndo, false, 'CONT-BUF buffer activity reverted cleanly by Undo');
    report.desktopChecks++;

    await ctx.close();
  }

  // =========================================================================
  // 2. MOBILE 390x844 LAYOUT & RESPONSIVE VERIFICATION
  // =========================================================================
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => report.pageErrors.push(`mobile: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const t = m.text();
      if (/Failed to load resource|net::ERR_|Download the React DevTools|favicon|ResizeObserver/i.test(t)) return;
      report.consoleErrors.push(`mobile: ${t}`);
    });

    await openRiskFull(page);

    for (const sub of ['inputs', 'register', 'results', 'paths', 'costrisk', 'scenarios']) {
      await clickSubTab(page, sub);
      await page.waitForTimeout(300);
      if (sub === 'register') {
        // Also open the Risk Editor on mobile to prove responsive fields have 0 overflow
        const addBtn = page.locator('[data-testid="risk-add-btn"]');
        if (await addBtn.isVisible().catch(() => false)) {
          await addBtn.click();
          await page.waitForTimeout(200);
        }
      }
      if (sub === 'results') {
        await page.locator('[data-testid="risk-runbar"] input').first().fill('400');
        await page.locator('[data-testid="risk-run"]').click();
        await page.waitForSelector('[data-testid="risk-stamp"]', { timeout: 90000 });
        await page.waitForTimeout(300);
      }
      await assertNoOverflowAndNoOverlap(page, `mobile:${sub}`, [
        '[data-testid="risk-run"]',
        '[data-testid="risk-apply-contingency"]',
        '[data-testid="risk-inputs-save"]',
      ]);
      report.mobileChecks++;
    }

    await ctx.close();
  }

  assert.equal(report.pageErrors.length, 0, `page errors: ${report.pageErrors.join(' | ')}`);
  assert.equal(report.consoleErrors.length, 0, `console errors: ${report.consoleErrors.join(' | ')}`);
  console.log(`PASS test-parity-risk-montecarlo-ui: desktop=${report.desktopChecks} checks, mobile=${report.mobileChecks} checks, 0 page errors, 0 console errors, 0 overlap, 0 overflow`);
} finally {
  if (browser) await browser.close();
  vite.kill();
}
