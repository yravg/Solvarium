// Playwright E2E verification for Item 179 (app-owned Cancel/Delete & Prompt dialogs).
// Self-contained: serves the built app (app/dist) on a free local port via vite preview,
// and drives real user click flows at desktop (1440x900) and mobile (390x844) viewports.
// Usage: node scripts/test-app-dialog-ui.mjs
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const APP_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('  ok   ' + msg); }
  else { fail++; console.log('  FAIL ' + msg); }
};

async function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitReady(url, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Preview server did not start in time: ' + url);
}

const port = await freePort();
const BASE = `http://127.0.0.1:${port}`;
const preview = spawn(process.execPath, [path.join(APP_DIR, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: APP_DIR,
  stdio: ['ignore', 'pipe', 'pipe'],
});

const browser = await chromium.launch();
const pageErrors = [];
const consoleErrors = [];
let nativeDialogs = 0;

try {
  await waitReady(BASE);

  async function verifyGeometry(pg, label) {
    const geom = await pg.evaluate(() => {
      const dlg = document.querySelector('[data-testid="app-dialog"]');
      const cancel = document.querySelector('[data-testid="app-dialog-cancel"]');
      const confirm = document.querySelector('[data-testid="app-dialog-confirm"]');
      if (!dlg || !cancel || !confirm) return { missing: true };
      const dr = dlg.getBoundingClientRect();
      const cr = cancel.getBoundingClientRect();
      const kr = confirm.getBoundingClientRect();
      const overlap = !(cr.right <= kr.left + 1 || kr.right <= cr.left + 1 || cr.bottom <= kr.top + 1 || kr.bottom <= cr.top + 1);
      return {
        missing: false,
        insideViewport: dr.left >= 0 && dr.top >= 0 && dr.right <= window.innerWidth + 1 && dr.bottom <= window.innerHeight + 1,
        overlap,
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 2,
        role: dlg.getAttribute('role'),
        ariaModal: dlg.getAttribute('aria-modal'),
        activeTestId: document.activeElement?.getAttribute('data-testid') || '',
        dlgRect: { w: Math.round(dr.width), h: Math.round(dr.height), x: Math.round(dr.left), y: Math.round(dr.top) },
      };
    });
    ok(!geom.missing, `${label}: modal and Cancel/Confirm buttons are rendered`);
    ok(geom.insideViewport, `${label}: modal bounds sit inside viewport (${JSON.stringify(geom.dlgRect)})`);
    ok(!geom.overlap, `${label}: Cancel and Confirm buttons have 0 overlap`);
    ok(!geom.overflowX, `${label}: 0 horizontal overflow`);
    return geom;
  }

  for (const vp of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true }));
      } catch { /* ignore */ }
    });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => pageErrors.push(`${vp.name}: ${e.message}`));
    pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) consoleErrors.push(`${vp.name}: ${m.text()}`); });
    pg.on('dialog', async (d) => { nativeDialogs++; await d.dismiss(); });
    await pg.route('**/api/**', (r) => r.abort());

    // 1. Settings -> General & Onboarding -> Restart onboarding (real UI click flow)
    await pg.goto(BASE + '/#tab=settings', { waitUntil: 'domcontentloaded' });
    await pg.waitForSelector('[data-testid="settings-window"]', { timeout: 40000 });
    await pg.getByTestId('settings-ob-hide').click();
    await pg.waitForSelector('[data-testid="settings-ob-restart"]', { timeout: 15000 });
    await pg.locator('[data-testid="settings-ob-restart"]').scrollIntoViewIfNeeded();

    // Keyboard focus + Enter opens modal -> verify alertdialog, geometry, initial focus on Cancel, Tab trap, and focus restore
    await pg.focus('[data-testid="settings-ob-restart"]');
    await pg.keyboard.press('Enter');
    await pg.waitForSelector('[data-testid="app-dialog"][data-dialog-id="settings-ob-restart"]');
    const geom = await verifyGeometry(pg, `${vp.name} settings-ob-restart`);
    ok(geom.role === 'alertdialog' && geom.ariaModal === 'true', `${vp.name} settings-ob-restart: role=alertdialog and aria-modal=true`);
    ok(geom.activeTestId === 'app-dialog-cancel', `${vp.name} settings-ob-restart: Cancel button receives initial focus`);
    await pg.keyboard.press('Tab');
    const tabbed1 = await pg.evaluate(() => document.activeElement?.getAttribute('data-testid') || '');
    await pg.keyboard.press('Tab');
    const tabbed2 = await pg.evaluate(() => document.activeElement?.getAttribute('data-testid') || '');
    ok(tabbed1 === 'app-dialog-confirm' && tabbed2 === 'app-dialog-cancel', `${vp.name} settings-ob-restart: Tab traps focus inside modal (${tabbed1} -> ${tabbed2})`);

    // Cancel aborts & restores focus to trigger button
    await pg.click('[data-testid="app-dialog-cancel"]');
    await pg.waitForSelector('[data-testid="app-dialog"]', { state: 'detached' });
    ok((await pg.locator('[data-testid="settings-ob-restart"]').count()) === 1, `${vp.name} settings-ob-restart: Cancel aborts action`);
    const restored = await pg.evaluate(() => document.activeElement?.getAttribute('data-testid') || '');
    ok(restored === 'settings-ob-restart', `${vp.name} settings-ob-restart: focus restored to trigger (${restored})`);

    // Escape key aborts
    await pg.click('[data-testid="settings-ob-restart"]');
    await pg.waitForSelector('[data-testid="app-dialog"]');
    await pg.keyboard.press('Escape');
    await pg.waitForSelector('[data-testid="app-dialog"]', { state: 'detached' });
    ok((await pg.locator('[data-testid="settings-ob-restart"]').count()) === 1, `${vp.name} settings-ob-restart: Escape aborts action`);

    // Backdrop scrim click aborts
    await pg.click('[data-testid="settings-ob-restart"]');
    await pg.waitForSelector('[data-testid="app-dialog"]');
    await pg.mouse.click(4, 4);
    await pg.waitForSelector('[data-testid="app-dialog"]', { state: 'detached' });
    ok((await pg.locator('[data-testid="settings-ob-restart"]').count()) === 1, `${vp.name} settings-ob-restart: backdrop click aborts action`);

    // Confirm executes
    await pg.click('[data-testid="settings-ob-restart"]');
    await pg.waitForSelector('[data-testid="app-dialog-confirm"]');
    await pg.click('[data-testid="app-dialog-confirm"]');
    await pg.waitForSelector('[data-testid="app-dialog"]', { state: 'detached' });
    await pg.waitForSelector('[data-testid="settings-ob-hide"]', { timeout: 10000 });
    ok(true, `${vp.name} settings-ob-restart: Confirm restarts onboarding`);

    // 2. F20 SelectorBar -> Layout menu -> Save as new prompt flow (desktop real UI click flow)
    if (vp.name === 'desktop') {
      await pg.goto(BASE + '/?r=F20', { waitUntil: 'domcontentloaded' });
      await pg.waitForSelector('[data-testid="f20-layout-menu"]', { timeout: 30000 });
      const beforeOpts = await pg.locator('[data-testid="f20-layout"] option').allInnerTexts();
      await pg.click('[data-testid="f20-layout-menu"]');
      await pg.waitForSelector('[data-testid="f20-save-new"]', { timeout: 10000 });
      await pg.click('[data-testid="f20-save-new"]');
      await pg.waitForSelector('[data-testid="app-dialog-input"]');
      const pGeom = await verifyGeometry(pg, 'desktop f20-layout-prompt');
      ok(pGeom.role === 'dialog' && pGeom.activeTestId === 'app-dialog-input', 'desktop f20-layout-prompt: role=dialog and input focused');
      await pg.click('[data-testid="app-dialog-cancel"]');
      await pg.waitForSelector('[data-testid="app-dialog"]', { state: 'detached' });
      const afterCancelOpts = await pg.locator('[data-testid="f20-layout"] option').allInnerTexts();
      ok(afterCancelOpts.length === beforeOpts.length, 'desktop f20-layout-prompt: Cancel does not save layout');

      await pg.click('[data-testid="f20-layout-menu"]');
      await pg.waitForSelector('[data-testid="f20-save-new"]', { timeout: 10000 });
      await pg.click('[data-testid="f20-save-new"]');
      await pg.waitForSelector('[data-testid="app-dialog-input"]');
      await pg.fill('[data-testid="app-dialog-input"]', 'AppDialog E2E Layout');
      await pg.keyboard.press('Enter');
      await pg.waitForSelector('[data-testid="app-dialog"]', { state: 'detached' });
      const afterSaveOpts = await pg.locator('[data-testid="f20-layout"] option').allInnerTexts();
      ok(afterSaveOpts.some((t) => /AppDialog E2E Layout/.test(t)), 'desktop f20-layout-prompt: Enter saves new layout');
    }

    // 3. Standalone What-If Lab (?whatif=1) mounts AppDialogHost and handles confirmDialog cleanly
    if (vp.name === 'desktop') {
      await pg.goto(BASE + '/?whatif=1', { waitUntil: 'domcontentloaded' });
      await pg.waitForSelector('[data-testid="wi-lab"]', { timeout: 20000 });
      const resCancel = pg.evaluate(() => window.__solvDialog.confirm({ title: 'Delete item', message: 'Remove test item?', confirmLabel: 'Delete', tone: 'danger', testid: 'whatif-check' }));
      await pg.waitForSelector('[data-testid="app-dialog"][data-dialog-id="whatif-check"]');
      await verifyGeometry(pg, 'desktop whatif-dialog');
      await pg.click('[data-testid="app-dialog-cancel"]');
      ok((await resCancel) === false, 'desktop whatif-dialog: Cancel returns false on standalone WhatIfLab route');
      const resOk = pg.evaluate(() => window.__solvDialog.confirm({ title: 'Delete item', message: 'Remove test item?', confirmLabel: 'Delete', tone: 'danger', testid: 'whatif-check-2' }));
      await pg.waitForSelector('[data-testid="app-dialog"][data-dialog-id="whatif-check-2"]');
      await pg.click('[data-testid="app-dialog-confirm"]');
      ok((await resOk) === true, 'desktop whatif-dialog: Delete returns true on standalone WhatIfLab route');
    }

    await ctx.close();
  }

  ok(nativeDialogs === 0, `0 native browser dialogs fired (got ${nativeDialogs})`);
  ok(pageErrors.length === 0, `0 pageerror events (${pageErrors.join(' | ')})`);
  ok(consoleErrors.length === 0, `0 console.error events (${consoleErrors.join(' | ')})`);
} finally {
  await browser.close();
  preview.kill('SIGTERM');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
