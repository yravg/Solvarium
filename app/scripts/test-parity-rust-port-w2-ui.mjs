// Aside.app Playwright E2E for Rust Engine Port Wave 2 (`F212` `analysis-w2` suite).
// Drives Aside.app exclusively against built `vite preview` at 1440x900 and 390x844, asserting:
//   - `analysis-w2` suite card renders and executes all 5 ported Rust/WASM modules live in-browser
//   - 100% EXACT parity status (`PASS`) for all 5 cases
//   - 0 console errors, 0 page errors
//   - 0 measured bounding-box overlaps
//   - 0 horizontal overflow (`scrollWidth <= innerWidth + 2`)
//
// Run directly: node app/scripts/test-parity-rust-port-w2-ui.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const { chromium } = createRequire(path.join(APP_DIR, 'package.json'))('playwright');

const PORT = Number(process.env.W2_UI_PORT) || 33222;
const BASE = `http://127.0.0.1:${PORT}`;
const ASIDE_BIN = '/Users/ricodmarlon/Applications/Aside.app/Contents/MacOS/Aside';

function resolveAside() {
  if (process.env.CHROME && /Aside\.app/i.test(process.env.CHROME)) return process.env.CHROME;
  if (fs.existsSync(ASIDE_BIN)) return ASIDE_BIN;
  throw new Error(`Aside.app executable not found at ${ASIDE_BIN}`);
}

assert.ok(fs.existsSync(path.join(APP_DIR, 'dist', 'index.html')), 'app/dist/index.html missing — run npm run build first');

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

async function assertLayoutClean(page, label) {
  const metrics = await page.evaluate(() => {
    const over = document.documentElement.scrollWidth - window.innerWidth;
    const selectors = [
      '[data-testid="bench-kpis"]',
      '[data-testid="bench-suite-cards"]',
      '[data-testid="bench-run-analysis-w2"]',
      '[data-testid="bench-filter-analysis-w2"]',
    ];
    const rects = [];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rects.push({ sel, x: r.x, y: r.y, w: r.width, h: r.height });
    }
    // Check sibling overlaps among KPI cards and suite cards (excluding ancestor/descendant pairs)
    const pairsToCheck = [
      ...document.querySelectorAll('[data-testid="bench-kpis"] > *'),
      ...document.querySelectorAll('[data-testid="bench-suite-cards"] > *'),
    ];
    const cardRects = pairsToCheck
      .map((el, idx) => {
        const r = el.getBoundingClientRect();
        return { sel: el.getAttribute('data-testid') || `card-${idx}`, x: r.x, y: r.y, w: r.width, h: r.height };
      })
      .filter((r) => r.w > 0 && r.h > 0);

    const overlaps = [];
    for (let i = 0; i < cardRects.length; i++) {
      for (let j = i + 1; j < cardRects.length; j++) {
        const a = cardRects[i], b = cardRects[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 2 && oy > 2) overlaps.push(`${a.sel} overlaps ${b.sel} (${Math.round(ox)}x${Math.round(oy)})`);
      }
    }
    const rootText = document.querySelector('[data-testid="f212-root"]')?.textContent || '';
    const hasNaN = /\bNaN\b/.test(rootText);
    return { over, innerW: window.innerWidth, scrollW: document.documentElement.scrollWidth, overlaps, hasNaN, cardCount: cardRects.length };
  });

  assert.ok(metrics.over <= 2, `${label}: horizontal overflow ${metrics.over}px (scrollW=${metrics.scrollW}, innerW=${metrics.innerW})`);
  assert.equal(metrics.overlaps.length, 0, `${label}: overlaps detected: ${metrics.overlaps.join('; ')}`);
  assert.equal(metrics.hasNaN, false, `${label}: NaN text rendered inside F212`);
  return metrics;
}

const report = { pageErrors: [], consoleErrors: [], viewports: {} };
let browser;

try {
  await waitReady();
  const exe = resolveAside();
  browser = await chromium.launch({ headless: true, executablePath: exe });

  for (const [label, viewport] of [['desktop-1440x900', { width: 1440, height: 900 }], ['mobile-390x844', { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
        localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
      } catch { /* ignore */ }
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => report.pageErrors.push(`${label}: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const t = m.text();
      if (/Failed to load resource|net::ERR_|Download the React DevTools|favicon|ResizeObserver|401/i.test(t)) return;
      report.consoleErrors.push(`${label}: ${t}`);
    });

    await page.goto(`${BASE}/demo#tab=gantt&r=212`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('[data-testid="f212-root"]', { timeout: 25000 });
    await page.waitForSelector('[data-testid="bench-suite-analysis-w2"]', { timeout: 15000 });

    // Run the Wave 2 Rust Analysis benchmark suite live inside Aside.app
    await page.locator('[data-testid="bench-run-analysis-w2"]').click();
    await page.waitForSelector('[data-testid="bench-suite-status-analysis-w2"]', { timeout: 30000 });

    const suiteStatus = (await page.locator('[data-testid="bench-suite-status-analysis-w2"]').textContent() || '').trim();
    const parityKpi = (await page.locator('[data-testid="bench-kpi-parity"]').textContent() || '').trim();
    assert.equal(suiteStatus, 'PASS', `${label}: expected analysis-w2 suite status PASS, got ${suiteStatus}`);
    assert.ok(parityKpi.startsWith('PASS'), `${label}: expected parity KPI PASS, got ${parityKpi}`);

    const layout = await assertLayoutClean(page, label);
    report.viewports[label] = { suiteStatus, parityKpi, ...layout };
    console.log(`PASS  ${label}: status=${suiteStatus}, parity=${parityKpi}, overflow=${layout.over}px, overlaps=${layout.overlaps.length}`);
    await ctx.close();
  }

  assert.equal(report.pageErrors.length, 0, `pageErrors: ${report.pageErrors.join(' | ')}`);
  assert.equal(report.consoleErrors.length, 0, `consoleErrors: ${report.consoleErrors.join(' | ')}`);
  console.log('PASS  Aside.app E2E (1440x900 & 390x844): 0 console errors, 0 page errors, 0 overlaps, 0 overflow.');
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill('SIGTERM');
}
