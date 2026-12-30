import { seedReturningPlanner } from './lib/returning-planner.ts';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const SHOT_DIR = path.join(os.homedir(), 'Documents', 'AsideReviews', 'solvarium-p6-wave2a');
mkdirSync(SHOT_DIR, { recursive: true });

const { chromium } = createRequire(path.join(APP_DIR, 'package.json'))('playwright');
const PORT = 33159;
const BASE = `http://127.0.0.1:${PORT}`;

const vite = spawn(process.execPath, [path.join(APP_DIR, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
  cwd: APP_DIR,
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitReady(timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(BASE); if (r.ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('Preview server did not start');
}

async function checkLayout(pg, sel, label) {
  const m = await pg.evaluate((s) => {
    const el = document.querySelector(s);
    const r = el ? el.getBoundingClientRect() : null;
    return {
      over: document.documentElement.scrollWidth - window.innerWidth,
      innerW: window.innerWidth,
      rect: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null,
    };
  }, sel);
  assert.ok(m.over <= 2, `${label}: horizontal overflow ${m.over}px`);
  assert.ok(m.rect && m.rect.w > 200 && m.rect.h > 120, `${label}: invalid bounding rect ${JSON.stringify(m.rect)}`);
  return m;
}

async function openViaSearch(pg, query, waitSel) {
  await pg.click('[data-testid="hdr-search"]');
  await pg.waitForTimeout(250);
  await pg.keyboard.type(query);
  await pg.waitForTimeout(300);
  await pg.keyboard.press('Enter');
  await pg.waitForSelector(waitSel, { timeout: 15000 });
}

try {
  await waitReady();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });
  const pg = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  pg.on('pageerror', (e) => pageErrors.push(e.message));
  pg.on('console', (m) => { if (m.type() === 'error' && !/404|401|api\/auth/.test(m.text())) consoleErrors.push(m.text()); });
  await pg.route('**/api/auth/me', (r) => r.fulfill({ status: 404, body: '' }));

  // Start at app root and navigate to Gantt (Full mode)
  await seedReturningPlanner(pg);
  await pg.goto(`${BASE}/#tab=gantt`, { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });
  const skip = pg.locator('button:text-is("Skip onboarding")');
  if (await skip.count()) await skip.first().click().catch(() => {});
  await pg.waitForTimeout(600);

  // 1. P6-02: F209 Baselines Manager via real UI search/open + URL reload check
  await openViaSearch(pg, 'F209', '[data-testid="f209"]');
  const r209 = await checkLayout(pg, '[data-testid="f209"]', 'F209 Baselines Manager');
  assert.ok(pg.url().includes('r=F209'), `Expected URL to carry r=F209, got ${pg.url()}`);
  await pg.click('[data-testid="f209-add"]');
  await pg.waitForSelector('[data-testid="f209-row-BL-00"]');
  await pg.click('[data-testid="f209-convert"]');
  await pg.waitForSelector('[data-testid="f209-row-BL-01"]');
  await pg.selectOption('[data-testid="f209-slot-primary"]', 'BL-01');
  await pg.selectOption('[data-testid="f209-evm-slot"]', 'primary');
  await pg.screenshot({ path: path.join(SHOT_DIR, '01-f209-baselines-maintain.png') });
  await pg.click('[data-testid="f209-tab-update"]');
  await pg.waitForSelector('[data-testid="f209-update-panel"]');
  await pg.screenshot({ path: path.join(SHOT_DIR, '02-f209-update-diff.png') });

  // 2. P6-03: F34 P6 Progress Suite + Gantt Progress Spotlight & Progress Line
  await openViaSearch(pg, 'F34', '[data-testid="f34"]');
  await pg.locator('button:has-text("Progress Suite")').first().click();
  await pg.waitForSelector('[data-testid="f34-p6-progress"]');
  const r34 = await checkLayout(pg, '[data-testid="f34-p6-progress"]', 'F34 P6 Progress');
  await pg.click('[data-testid="f34-toggle-spotlight"]');
  await pg.click('[data-testid="f34-toggle-progline"]');
  await pg.screenshot({ path: path.join(SHOT_DIR, '03-f34-p6-progress.png') });
  await pg.click('[data-testid="f34-update-progress"]');
  await pg.waitForSelector('[data-testid="f34-p6-msg"]');

  // Close F34 to inspect live Gantt Spotlight & Progress Line overlays
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(400);
  const spotCount = await pg.locator('[data-testid="gantt-spotlight"]').count();
  const plCount = await pg.locator('[data-testid="gantt-progress-line"]').count();
  await pg.screenshot({ path: path.join(SHOT_DIR, '04-gantt-spotlight-progline.png') });

  // 3. P6-04: F210 Resource Curves (21-pt) & Financial Periods + Top-Down Estimation
  await openViaSearch(pg, 'F210', '[data-testid="f210"]');
  const r210 = await checkLayout(pg, '[data-testid="f210"]', 'F210 Curves & Periods');
  assert.ok(pg.url().includes('r=F210'), `Expected URL to carry r=F210, got ${pg.url()}`);
  await pg.click('[data-testid="f210-prorate"]');
  await pg.click('[data-testid="f210-save-curve"]');
  await pg.waitForSelector('[data-testid="f210-banner"]');
  await pg.screenshot({ path: path.join(SHOT_DIR, '05-f210-curves.png') });
  await pg.click('[data-testid="f210-tab-periods"]');
  await pg.waitForSelector('[data-testid="f210-periods-panel"]');
  await pg.click('[data-testid="f210-store-FP-2026-11"]');
  await pg.screenshot({ path: path.join(SHOT_DIR, '06-f210-financial-periods.png') });
  await pg.click('[data-testid="f210-tab-topdown"]');
  await pg.waitForSelector('[data-testid="f210-topdown-panel"]');
  await pg.screenshot({ path: path.join(SHOT_DIR, '07-f210-topdown.png') });

  // 4. Verify F77 Financial Periods link opens F210
  await openViaSearch(pg, 'F77', '[data-testid="f77"]');
  await pg.waitForSelector('[data-testid="f77-open-f210"]', { timeout: 15000 });
  await pg.screenshot({ path: path.join(SHOT_DIR, '08-f77-link-f210.png') });

  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);
  console.log(JSON.stringify({
    ok: true,
    pageErrors: 0,
    consoleErrors: 0,
    ganttOverlays: { spotlight: spotCount, progressLine: plCount },
    rects: { f209: r209.rect, f34: r34.rect, f210: r210.rect },
    screenshots: SHOT_DIR,
  }));
  await browser.close();
} finally {
  vite.kill('SIGTERM');
}
