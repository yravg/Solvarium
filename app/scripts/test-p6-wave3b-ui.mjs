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
const SHOT_DIR = path.join(os.homedir(), 'Documents', 'AsideReviews', 'solvarium-p6-wave3b');
mkdirSync(SHOT_DIR, { recursive: true });

const { chromium } = createRequire(path.join(APP_DIR, 'package.json'))('playwright');
const PORT = 33163;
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

async function checkLayout(pg, sel, label, minW = 120) {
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
  assert.ok(m.rect && m.rect.w >= minW && m.rect.h > 60, `${label}: invalid rect ${JSON.stringify(m.rect)}`);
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
  pg.on('pageerror', (e) => { console.error('PAGEERROR:', e.message); pageErrors.push(e.message); });
  pg.on('console', (m) => { if (m.type() === 'error' && !/404|401|api\/auth/.test(m.text())) { console.error('CONSOLE:', m.text()); consoleErrors.push(m.text()); } });
  await pg.route('**/api/auth/me', (r) => r.fulfill({ status: 404, body: '' }));

  await seedReturningPlanner(pg);
  await pg.goto(`${BASE}/#tab=gantt`, { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(1500);
  const fullBtn = pg.locator('button:has-text("Full")').first();
  if (await fullBtn.count() && !(await pg.locator('[data-testid="ws-status"]').count())) await fullBtn.click().catch(() => {});
  await pg.waitForSelector('[data-testid="ws-status"], [data-testid="hdr-search"]', { timeout: 25000 });
  const skip = pg.locator('button:text-is("Skip onboarding")');
  if (await skip.count()) await skip.first().click().catch(() => {});
  await pg.waitForTimeout(600);

  await openViaSearch(pg, 'F211', '[data-testid="f211-root"]');
  const r211 = await checkLayout(pg, '[data-testid="f211-root"]', 'F211 Global Change');
  assert.ok(pg.url().includes('r=F211'), `Expected URL to carry r=F211, got ${pg.url()}`);
  await pg.screenshot({ path: path.join(SHOT_DIR, '01-f211-builder.png') });

  await pg.click('[data-testid="f211-add-if"]');
  await pg.selectOption('[data-testid="f211-rule-select"]', 'gc-dur-buffer');
  await pg.click('[data-testid="f211-preview"]');
  await pg.waitForSelector('[data-testid="f211-diff-panel"]');
  const diffRows = await pg.locator('[data-testid="f211-diff-table"] tbody tr').count();
  assert.ok(diffRows >= 1, 'Expected dry-run diff rows');
  await pg.screenshot({ path: path.join(SHOT_DIR, '02-f211-dryrun.png') });

  const commitBtn = pg.locator('[data-testid="f211-commit"]');
  if (await commitBtn.isEnabled()) {
    await commitBtn.click();
    await pg.waitForSelector('[data-testid="f211-banner"]');
  }

  const closeWin = pg.locator('.ws-win button[data-testid$="-close"], .ws-win button[aria-label*="Close"]').first();
  if (await closeWin.count()) await closeWin.click().catch(() => {});
  await pg.waitForTimeout(300);

  if (!(await pg.locator('[data-testid="bp-panel"]').count())) {
    const railBottom = pg.locator('[data-testid="ws-rail-bottom"]');
    if (await railBottom.count()) await railBottom.click();
    else await pg.keyboard.press('Control+j');
  }
  await pg.waitForSelector('[data-testid="bp-panel"]', { timeout: 10000 });
  const p6Switch = pg.locator('[data-testid="p6bp-dock-switcher"]');
  if (!(await p6Switch.count())) {
    const swBtn = pg.locator('[data-testid="bp-panel-p6"]');
    if (await swBtn.count()) await swBtn.click();
    await pg.waitForSelector('[data-testid="p6bp-dock-switcher"]', { timeout: 10000 });
  }

  await pg.click('[data-testid="p6bp-mode-trace"]');
  await pg.waitForSelector('[data-testid="p6bp-trace-pane"]');
  await checkLayout(pg, '[data-testid="p6bp-trace-pane"]', 'P6BP Trace Logic');
  await pg.screenshot({ path: path.join(SHOT_DIR, '03-p6bp-trace-logic.png') });

  await pg.click('[data-testid="p6bp-mode-profile"]');
  await pg.waitForSelector('[data-testid="p6bp-profile-svg"]');
  await checkLayout(pg, '[data-testid="p6bp-profile-pane"]', 'P6BP Usage Profile');
  await pg.screenshot({ path: path.join(SHOT_DIR, '04-p6bp-usage-profile.png') });

  await pg.click('[data-testid="p6bp-mode-sheet"]');
  await pg.waitForSelector('[data-testid="p6bp-sheet-table"]');
  await checkLayout(pg, '[data-testid="p6bp-sheet-pane"]', 'P6BP Usage Spreadsheet');
  const firstInput = pg.locator('[data-testid^="p6bp-cell-"]').first();
  if (await firstInput.count()) {
    await firstInput.fill('96');
    await firstInput.press('Enter');
    await pg.waitForTimeout(200);
  }
  await pg.screenshot({ path: path.join(SHOT_DIR, '05-p6bp-usage-sheet.png') });

  await pg.click('[data-testid="p6bp-mode-details"]');
  await pg.click('[data-testid="bp-close"]');
  await pg.waitForTimeout(200);

  const optsBtn = pg.locator('[data-testid="rb-gtopts"]');
  await optsBtn.click();
  await pg.waitForSelector('[data-testid="gantt-opts-pop"]', { timeout: 8000 });
  await pg.click('[data-testid="gt-curtain-add"]');
  await pg.click('[data-testid="wq-tg-sightlines"]');
  await pg.click('[data-testid="wq-tg-linenums"]');
  await pg.click('[data-testid="wq-tg-autosched"]');
  await pg.waitForTimeout(250);
  await optsBtn.click();
  await pg.waitForSelector('[data-testid="gantt-curtain"]', { timeout: 8000 });
  await pg.waitForSelector('[data-testid="gantt-sight-lines"]', { timeout: 8000 });
  await pg.waitForSelector('[data-testid="gantt-line-numbers"]', { timeout: 8000 });
  await checkLayout(pg, '[data-testid="gantt-curtain"]', 'Gantt Curtains & Sight Lines', 12);
  await pg.screenshot({ path: path.join(SHOT_DIR, '06-gantt-curtains-sightlines-linenums.png') });

  const grpBtn = pg.locator('[data-testid="gt-group-btn"], button:has-text("Group")').first();
  if (await grpBtn.count()) {
    await grpBtn.click();
    const dlg = pg.locator('[data-testid="gantt-group-dialog"]');
    if (await dlg.count()) {
      await pg.selectOption('[data-testid="gsd-interval"]', 'month');
      await pg.check('[data-testid="gsd-pagebreak"]');
      await pg.screenshot({ path: path.join(SHOT_DIR, '07-gantt-group-month-dialog.png') });
      await pg.click('[data-testid="gsd-ok"]');
      await pg.waitForTimeout(300);
    }
  }

  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  console.log(JSON.stringify({
    ok: true,
    viewport: '1440x900',
    f211Rect: r211.rect,
    diffRows,
    pageErrors: pageErrors.length,
    consoleErrors: consoleErrors.length,
    screenshots: SHOT_DIR,
  }));
  await browser.close();
} finally {
  vite.kill('SIGTERM');
}
