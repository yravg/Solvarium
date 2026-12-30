import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const { chromium } = createRequire(path.join(APP_DIR, 'package.json'))('playwright');

const PORT = 33172;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME_BIN = process.env.CHROME || undefined;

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
  throw new Error('Vite preview did not start in time');
}

async function assertCleanLayout(pg, sel, label) {
  const m = await pg.evaluate((s) => {
    const el = document.querySelector(s);
    const r = el ? el.getBoundingClientRect() : null;
    const text = el ? el.textContent || '' : '';
    const hasNan = /\bNaN\b|\bInfinity\b/.test(text);
    const buttons = el ? [...el.querySelectorAll('button:not([disabled])')].filter((b) => {
      const br = b.getBoundingClientRect();
      return br.width > 0 && br.height > 0;
    }) : [];
    let overlapPairs = 0;
    for (let i = 0; i < Math.min(buttons.length, 40); i++) {
      const a = buttons[i].getBoundingClientRect();
      for (let j = i + 1; j < Math.min(buttons.length, 40); j++) {
        const b = buttons[j].getBoundingClientRect();
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 4 && oy > 4) overlapPairs++;
      }
    }
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      innerW: window.innerWidth,
      hasNan,
      overlapPairs,
      rect: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null,
    };
  }, sel);
  assert.ok(m.overflow <= 2, `${label}: horizontal overflow ${m.overflow}px (innerW=${m.innerW})`);
  assert.ok(!m.hasNan, `${label}: rendered NaN or Infinity`);
  assert.equal(m.overlapPairs, 0, `${label}: ${m.overlapPairs} overlapping buttons`);
  assert.ok(m.rect && m.rect.w > 180 && m.rect.h > 100, `${label}: invalid rect ${JSON.stringify(m.rect)}`);
  return m;
}

async function dismissOnboarding(pg) {
  await pg.waitForTimeout(350);
  const welcomeDismiss = pg.locator('[data-testid="planner-welcome-dismiss"]');
  if (await welcomeDismiss.count()) {
    await welcomeDismiss.first().click().catch(() => {});
    await pg.waitForTimeout(200);
  }
  const checklistMin = pg.locator('[data-testid="planner-checklist-min"]');
  if (await checklistMin.count()) {
    await checklistMin.first().click().catch(() => {});
    await pg.waitForTimeout(200);
  }
  for (const label of ['Skip onboarding', 'Skip tour', 'Got it', 'Close']) {
    const btn = pg.locator(`button:text-is("${label}")`);
    if (await btn.count()) await btn.first().click().catch(() => {});
  }
}

async function openWindowViaSearch(pg, query, waitSel) {
  await pg.click('[data-testid="hdr-search"]');
  await pg.waitForTimeout(200);
  await pg.keyboard.press('ControlOrMeta+A');
  await pg.keyboard.type(query);
  await pg.waitForTimeout(250);
  await pg.keyboard.press('Enter');
  await pg.waitForSelector(waitSel, { timeout: 15000 });
  await pg.waitForTimeout(250);
}

try {
  await waitReady();
  const browser = await chromium.launch(CHROME_BIN ? { executablePath: CHROME_BIN } : {});
  const pageErrors = [];
  const consoleErrors = [];

  // ============ DESKTOP 1440x900 FULL E2E FLOW ============
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => pageErrors.push(`desktop: ${e.message}`));
  pg.on('console', (m) => {
    if (m.type() === 'error' && !/404|401|api\/auth|Failed to fetch/.test(m.text())) consoleErrors.push(`desktop: ${m.text()}`);
  });
  await pg.route('**/api/auth/me', (r) => r.fulfill({ status: 404, body: '' }));
  await pg.route('**/api/**', (r) => {
    if (r.request().url().includes('/api/auth/me')) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  // Start on Gantt, save the open schedule via the real Save button, and reload so the stored local project is active
  await pg.goto(`${BASE}/#tab=gantt`, { waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('[data-testid="wq-save"]', { timeout: 30000 });
  await dismissOnboarding(pg);
  await pg.waitForTimeout(300);
  await pg.click('[data-testid="wq-save"]');
  await pg.waitForFunction(() => {
    try {
      const db = JSON.parse(localStorage.getItem('airl.projects.v1') || 'null');
      return !!(db && Array.isArray(db.projects) && db.projects.length > 0);
    } catch { return false; }
  }, null, { timeout: 15000 });
  await pg.reload({ waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('[data-testid="wq-save"]', { timeout: 30000 });
  await dismissOnboarding(pg);
  await pg.waitForTimeout(400);

  // ---- 1. Baselines BL1-BL3 in F209 ----
  await openWindowViaSearch(pg, 'F209', '[data-testid="f209"]');
  const f209Desktop = await assertCleanLayout(pg, '[data-testid="f209"]', 'Desktop F209 Maintain');
  assert.ok(pg.url().includes('r=F209'), `URL must include r=F209, got ${pg.url()}`);

  await pg.fill('[data-testid="f209-name-input"]', 'Contract BL1');
  await pg.click('[data-testid="f209-add"]');
  await pg.waitForSelector('[data-testid="f209-row-BL-00"]');

  await pg.fill('[data-testid="f209-name-input"]', 'Mid-Project BL2');
  await pg.click('[data-testid="f209-convert"]');
  await pg.waitForSelector('[data-testid="f209-row-BL-01"]');

  await pg.fill('[data-testid="f209-name-input"]', 'Weekly BL3');
  await pg.click('[data-testid="f209-add"]');
  await pg.waitForSelector('[data-testid="f209-row-BL-02"]');

  await pg.selectOption('[data-testid="f209-slot-primary"]', 'BL-00');
  await pg.selectOption('[data-testid="f209-slot-secondary"]', 'BL-01');
  await pg.selectOption('[data-testid="f209-slot-tertiary"]', 'BL-02');
  await pg.selectOption('[data-testid="f209-evm-slot"]', 'primary');

  // Verify Compare & EVM tab with variance table and S-Curve
  await pg.click('[data-testid="f209-tab-compare"]');
  await pg.waitForSelector('[data-testid="f209-compare-panel"]');
  await assertCleanLayout(pg, '[data-testid="f209-compare-panel"]', 'Desktop F209 Compare & EVM');
  const varRowCount = await pg.locator('[data-testid^="f209-var-row-"]').count();
  assert.ok(varRowCount >= 5, `Expected >=5 baseline variance rows, got ${varRowCount}`);
  await pg.click('[data-testid="f209-curve-mode-cum"]');
  await pg.click('[data-testid="f209-curve-mode-per"]');
  await pg.click('[data-testid="f209-curve-mode-both"]');
  assert.ok((await pg.locator('[data-testid="f209-scurve-svg"]').count()) === 1, 'F209 S-Curve SVG rendered');

  // Return to Maintain, test export + delete BL-02 cleanly
  await pg.click('[data-testid="f209-tab-maintain"]');
  await pg.click('[data-testid="f209-export-json"]');
  const exportMsg = await pg.locator('[data-testid="f209-banner"]').textContent();
  assert.ok(/3 baseline/.test(exportMsg || ''), `Expected 3 baseline export banner, got ${exportMsg}`);

  await pg.click('[data-testid="f209-row-BL-02"]');
  await pg.click('[data-testid="f209-delete"]');
  await pg.waitForSelector('[data-testid="f209-confirm-yes"]');
  await pg.click('[data-testid="f209-confirm-yes"]');
  await pg.waitForTimeout(250);
  assert.equal(await pg.locator('[data-testid="f209-row-BL-02"]').count(), 0, 'BL-02 deleted cleanly');
  assert.equal(await pg.locator('[data-testid="f209-slot-tertiary"]').inputValue(), '', 'Tertiary slot cleared after delete');

  // ---- 2. Advance Data Date, Progress Entry (% Complete Types, Actuals, Remaining Duration), Retained Logic vs Progress Override in F218 ----
  await openWindowViaSearch(pg, 'F218', '[data-testid="f218-progress-root"]');
  const f218Desktop = await assertCleanLayout(pg, '[data-testid="f218-progress-root"]', 'Desktop F218 Progress');

  const ddBefore = (await pg.locator('[data-testid="smw-dd-current"]').textContent()) || '';
  await pg.click('[data-testid="smw-dd-plus14"]');
  await pg.click('[data-testid="smw-dd-plus14"]');
  await pg.waitForTimeout(250);
  const ddAfter = (await pg.locator('[data-testid="smw-dd-current"]').textContent()) || '';
  assert.notEqual(ddAfter, ddBefore, `Data Date must advance (${ddBefore} -> ${ddAfter})`);

  // Test % Complete Type switching (Duration -> Physical -> Units -> Duration)
  await pg.selectOption('[data-testid="smw-pct-type"]', 'CP_Phys');
  await pg.selectOption('[data-testid="smw-pct-type"]', 'CP_Units');
  await pg.selectOption('[data-testid="smw-pct-type"]', 'CP_Drtn');

  // Inspect queue rows and enter real progress including an out-of-sequence pair!
  const rowIds = await pg.locator('[data-testid^="smw-prog-row-"]').evaluateAll((els) =>
    els.map((el) => (el.getAttribute('data-testid') || '').replace('smw-prog-row-', '')),
  );
  assert.ok(rowIds.length >= 2, `Expected >=2 due activities after +28d DD advance, got ${rowIds.length}`);

  // Keep first activity active (40% complete, actual cost 4000) and start downstream activities out-of-sequence (50%, actual cost 6000)
  const firstId = rowIds[0];
  await pg.fill(`[data-testid="smw-pct-${firstId}"]`, '40');
  await pg.fill(`[data-testid="smw-ac-${firstId}"]`, '4000');

  for (const rid of rowIds.slice(1, Math.min(rowIds.length, 5))) {
    await pg.fill(`[data-testid="smw-pct-${rid}"]`, '50');
    await pg.fill(`[data-testid="smw-ac-${rid}"]`, '6000');
  }
  await pg.waitForTimeout(300);

  // Verify Out-of-Sequence alert & Retained Logic vs Progress Override live toggle
  const oosAlertVisible = (await pg.locator('[data-testid="smw-oos-alert"]').count()) > 0;
  assert.ok(oosAlertVisible, 'Expected Out-of-Sequence progress alert when downstream tasks start before predecessor finishes');
  const oosDeltaText = (await pg.locator('[data-testid="smw-oos-delta"]').textContent()) || '';
  const finishRetained = ((await pg.locator('[data-testid="smw-prog-finish"]').textContent()) || '').trim();
  await pg.selectOption('[data-testid="smw-oos-mode"]', 'Progress override');
  await pg.waitForTimeout(250);
  const finishOverride = ((await pg.locator('[data-testid="smw-prog-finish"]').textContent()) || '').trim();
  assert.notEqual(finishRetained, finishOverride, `Retained Logic (${finishRetained}) vs Progress Override (${finishOverride}) must produce distinct forecast finish dates`);
  await pg.selectOption('[data-testid="smw-oos-mode"]', 'Retained logic');
  await pg.waitForTimeout(200);

  // Mark one activity 100% complete with actual cost to verify completed lock
  const completeId = rowIds[rowIds.length - 1];
  await pg.fill(`[data-testid="smw-pct-${completeId}"]`, '100');
  await pg.fill(`[data-testid="smw-ac-${completeId}"]`, '8500');
  await pg.waitForTimeout(200);

  // Apply progress updates to commit to schedule + F9 CPM
  await pg.click('[data-testid="smw-progress-apply"]');
  await pg.waitForTimeout(400);

  // Toggle Show Completed and verify completed activity shows locked badge
  await pg.check('[data-testid="smw-show-completed"]');
  await pg.waitForTimeout(200);
  const compRowText = await pg.locator(`[data-testid="smw-prog-row-${completeId}"]`).textContent();
  assert.ok(/Complete/.test(compRowText || ''), `Completed row ${completeId} should show Complete (Locked), got ${compRowText}`);

  // ---- 3. EVM & S-Curves in F46 ----
  await openWindowViaSearch(pg, 'F46', '[data-testid="f46"]');
  const f46Desktop = await assertCleanLayout(pg, '[data-testid="f46"]', 'Desktop F46 EVM Indicators');
  const f46BaseText = (await pg.locator('[data-testid="f46-base"]').textContent()) || '';
  assert.ok(f46BaseText.includes('BL-00'), `F46 must use F209 BL-00 baseline, got "${f46BaseText}"`);

  if (process.env.SHOT_DIR) await pg.screenshot({ path: process.env.SHOT_DIR + "/earned.png" });
  const kpiTexts = {};
  for (const k of ['spi', 'cpi', 'bac', 'bcws', 'bcwp', 'acwp', 'eac', 'etc', 'vac']) {
    kpiTexts[k] = ((await pg.locator(`[data-testid="f46-${k}"]`).textContent()) || '').trim();
    assert.ok(!/NaN|Infinity/.test(kpiTexts[k]), `F46 KPI ${k} must not contain NaN/Infinity: ${kpiTexts[k]}`);
  }
  assert.ok(!/^—$/.test(kpiTexts.bcwp), `F46 BCWP must be populated after progress update, got ${kpiTexts.bcwp}`);
  assert.ok(!/^—$/.test(kpiTexts.acwp), `F46 ACWP must be populated after actual cost entry, got ${kpiTexts.acwp}`);
  assert.ok(!/^—$/.test(kpiTexts.eac), `F46 EAC must be populated, got ${kpiTexts.eac}`);
  assert.ok(!/^—$/.test(kpiTexts.etc), `F46 ETC must be populated, got ${kpiTexts.etc}`);

  // Switch to F46 S-Curve pane and verify cumulative + periodic modes
  await pg.locator('[data-testid="f46"] [role="tab"]').nth(1).click();
  await pg.waitForSelector('[data-testid="f46-svg"]');
  await assertCleanLayout(pg, '[data-testid="f46-pane"]', 'Desktop F46 S-Curve');
  assert.equal(await pg.locator('[data-testid="f46-bcws-line"]').count(), 1, 'F46 BCWS line present');
  assert.equal(await pg.locator('[data-testid="f46-bcwp-line"]').count(), 1, 'F46 BCWP line present');
  assert.equal(await pg.locator('[data-testid="f46-acwp-line"]').count(), 1, 'F46 ACWP line present');
  assert.ok((await pg.locator('[data-testid^="f46-per-pv-"]').count()) >= 6, 'F46 periodic PV bars present');
  await pg.click('[data-testid="f46-scurve-mode-cum"]');
  await pg.click('[data-testid="f46-scurve-mode-per"]');
  await pg.click('[data-testid="f46-scurve-mode-both"]');

  // ---- 4. Verify live F209 Compare & EVM reflects progress update + Undo/Redo ----
  await openWindowViaSearch(pg, 'F209', '[data-testid="f209"]');
  await pg.getByTestId('f209-tab-maintain').click();
  const maintained = await pg.getByTestId('f209-evm').locator('.p6w2-kpi b').allTextContents();
  assert.match(maintained[3], /^[+-]?[0-9]+d$/);
  assert.deepEqual(maintained.slice(0, 3), ['bcws','bcwp','acwp'].map(key => kpiTexts[key].slice(key.length)));
  await pg.click('[data-testid="f209-tab-compare"]');
  await pg.waitForSelector('[data-testid="f209-kpi-ev"]');
  for (const [key, value] of Object.entries({bac:'bac', bcws:'pv', bcwp:'ev', acwp:'ac', eac:'eac'})) {
    const amount = await pg.getByTestId('f209-kpi-' + value).innerText();
    assert.equal(amount, kpiTexts[key].slice(key.length), key + ' must match across the same baseline and data date');
  }
  if (process.env.SHOT_DIR) await pg.screenshot({ path: process.env.SHOT_DIR + "/compare.png" });
  assert.equal(kpiTexts.bcwp, 'BCWP£25,110.00');
  assert.equal(kpiTexts.acwp, 'ACWP£36,500.00');
  const f209EvAfter = ((await pg.locator('[data-testid="f209-kpi-ev"]').textContent()) || '').trim();
  const f209AcAfter = ((await pg.locator('[data-testid="f209-kpi-ac"]').textContent()) || '').trim();
  assert.ok(f209EvAfter !== '$0' && f209EvAfter !== '—', `F209 EV must update live after progress (got ${f209EvAfter})`);
  assert.ok(f209AcAfter !== '$0' && f209AcAfter !== '—', `F209 AC must update live after progress (got ${f209AcAfter})`);

  // Test real UI Undo + Redo + Save buttons (close floating windows first so header dropdowns are unobstructed)
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(200);
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(200);
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(200);
  await pg.click('[data-testid="wq-undo"]');
  await pg.waitForTimeout(350);
  await pg.click('[data-testid="wq-undo-caret"]');
  await pg.waitForSelector('[data-testid="wq-undo-redo"]');
  await pg.click('[data-testid="wq-undo-redo"]');
  await pg.waitForTimeout(350);

  // Test Save + Page Reload persistence via real Save button
  await pg.click('[data-testid="wq-save"]');
  await pg.waitForFunction(() => !document.querySelector('[data-testid="wq-save-dot"]'), null, { timeout: 15000 });
  const savedToStore = true;

  // Reopen F209, confirm Redo restored EV, then reload browser and prove BL-00/BL-01 & slots persist!
  await openWindowViaSearch(pg, 'F209', '[data-testid="f209"]');
  await pg.click('[data-testid="f209-tab-compare"]');
  await pg.waitForSelector('[data-testid="f209-kpi-ev"]');
  const f209EvAfterRedo = ((await pg.locator('[data-testid="f209-kpi-ev"]').textContent()) || '').trim();
  assert.equal(f209EvAfterRedo, f209EvAfter, `Redo must restore EV (${f209EvAfter} vs ${f209EvAfterRedo})`);

  await pg.reload({ waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('[data-testid="hdr-search"]', { timeout: 30000 });
  await dismissOnboarding(pg);
  await pg.waitForTimeout(600);
  const reloadedHasF209 = (await pg.locator('[data-testid="f209"]').count()) > 0;
  assert.ok(reloadedHasF209, 'F209 window must reopen via URL r=F209 after reload');
  const persistedBl00 = (await pg.locator('[data-testid="f209-row-BL-00"]').count()) === 1;
  const persistedBl01 = (await pg.locator('[data-testid="f209-row-BL-01"]').count()) === 1;
  const persistedPrimarySlot = await pg.locator('[data-testid="f209-slot-primary"]').inputValue();
  const persistedSecondarySlot = await pg.locator('[data-testid="f209-slot-secondary"]').inputValue();
  assert.ok(persistedBl00 && persistedBl01, 'BL-00 and BL-01 must persist across page reload on stored project');
  assert.equal(persistedPrimarySlot, 'BL-00', 'Primary baseline slot BL-00 must persist across reload');
  assert.equal(persistedSecondarySlot, 'BL-01', 'Secondary baseline slot BL-01 must persist across reload');

  await ctx.close();

  // ============ MOBILE 390x844 LAYOUT & ZERO-OVERFLOW CHECK ============
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: 'light' });
  const mpg = await mCtx.newPage();
  mpg.on('pageerror', (e) => pageErrors.push(`mobile: ${e.message}`));
  mpg.on('console', (m) => {
    if (m.type() === 'error' && !/404|401|api\/auth|Failed to fetch/.test(m.text())) consoleErrors.push(`mobile: ${m.text()}`);
  });
  await mpg.route('**/api/**', (r) => {
    if (r.request().url().includes('/api/auth/me')) return r.fulfill({ status: 404, body: '' });
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await mpg.goto(`${BASE}/?r=F209`, { waitUntil: 'domcontentloaded' });
  await mpg.waitForSelector('[data-testid="f209"]', { timeout: 30000 });
  await dismissOnboarding(mpg);
  await mpg.waitForTimeout(300);
  const f209Mobile = await assertCleanLayout(mpg, '[data-testid="f209"]', 'Mobile F209');

  await mpg.goto(`${BASE}/?r=F218`, { waitUntil: 'domcontentloaded' });
  await mpg.waitForSelector('[data-testid="f218-progress-root"]', { timeout: 30000 });
  await dismissOnboarding(mpg);
  await mpg.waitForTimeout(300);
  const f218Mobile = await assertCleanLayout(mpg, '[data-testid="f218-progress-root"]', 'Mobile F218');

  await mpg.goto(`${BASE}/?r=F46`, { waitUntil: 'domcontentloaded' });
  await mpg.waitForSelector('[data-testid="f46"]', { timeout: 30000 });
  await dismissOnboarding(mpg);
  await mpg.waitForTimeout(300);
  const f46Mobile = await assertCleanLayout(mpg, '[data-testid="f46"]', 'Mobile F46');

  await mCtx.close();
  await browser.close();

  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(' | ')}`);

  console.log(JSON.stringify({
    ok: true,
    pageErrors: 0,
    consoleErrors: 0,
    desktop: {
      f209: f209Desktop.rect,
      f218: f218Desktop.rect,
      f46: f46Desktop.rect,
      varRowCount,
      ddBefore,
      ddAfter,
      oosAlertVisible,
      oosDeltaText,
      finishRetained,
      finishOverride,
      f46Kpis: kpiTexts,
      f209EvAfter,
      f209AcAfter,
      savedToStore,
      reloadedHasF209,
      persistedBl00,
      persistedPrimarySlot,
    },
    mobile: {
      f209: { overflow: f209Mobile.overflow, rect: f209Mobile.rect },
      f218: { overflow: f218Mobile.overflow, rect: f218Mobile.rect },
      f46: { overflow: f46Mobile.overflow, rect: f46Mobile.rect },
    },
  }, null, 2));
} finally {
  vite.kill('SIGTERM');
}
