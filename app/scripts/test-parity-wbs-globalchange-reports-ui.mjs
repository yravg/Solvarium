import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const { chromium } = createRequire(path.join(APP_DIR, 'package.json'))('playwright');

const PORT = 33194;
const BASE = `http://127.0.0.1:${PORT}`;
const ASIDE_BIN = '/Users/ricodmarlon/Applications/Aside.app/Contents/MacOS/Aside';

function resolveExecutable() {
  if (process.env.CHROME) return process.env.CHROME;
  if (process.env.PW_EXE) return process.env.PW_EXE;
  if (fs.existsSync(ASIDE_BIN)) return ASIDE_BIN;
  return undefined;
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

async function assertNoOverflowAndNoOverlap(page, label, buttonSelectors = []) {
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
    return { over, innerW: window.innerWidth, overlaps };
  }, buttonSelectors);
  assert.ok(metrics.over <= 2, `${label}: horizontal overflow ${metrics.over}px (innerW=${metrics.innerW})`);
  assert.equal(metrics.overlaps.length, 0, `${label}: overlaps detected: ${metrics.overlaps.join('; ')}`);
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

async function selectWbsDemoProject(page) {
  const sw = page.locator('[data-testid="switcher"]');
  if (!(await sw.count())) return;
  const curName = (await page.textContent('[data-testid="switcher-name"]').catch(() => '')) || '';
  if (/riverside|construction|meupredio|industrial|epci/i.test(curName)) return;
  await sw.click();
  await page.waitForTimeout(250);
  const pick = page.locator('[data-testid^="switch-demo"], button:has-text("Riverside"), button:has-text("Construction"), button:has-text("Building")').first();
  if (await pick.count()) {
    await pick.click();
    await page.waitForTimeout(700);
  } else {
    await page.keyboard.press('Escape');
  }
}

async function openFullWorkspace(page, tab = 'data', wantDemoWbs = false) {
  await page.goto(`${BASE}/demo#tab=${tab}`, { waitUntil: 'domcontentloaded' });
  await dismissWelcome(page);
  await page.goto(`${BASE}/demo#tab=${tab}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const fullBtn = page.locator('button:has-text("Full")').first();
  if ((await fullBtn.count()) && !(await page.locator('[data-testid="ws-status"], [data-testid="data-scroll"], [data-testid="reports"]').count())) {
    await fullBtn.click().catch(() => {});
  }
  const tabSel = tab === 'reports' ? '[data-testid="reports"]' : '[data-testid="data-scroll"]';
  await page.waitForSelector(tabSel, { timeout: 25000 });
  await dismissWelcome(page);
  if (wantDemoWbs) {
    await selectWbsDemoProject(page);
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(250);
}

let browser;
const metrics = { desktopChecks: 0, mobileChecks: 0, pageErrors: [], consoleErrors: [] };

try {
  await waitReady();
  const exe = resolveExecutable();
  console.log(`Launching Playwright browser (${exe ? path.basename(exe) : 'default chromium'})...`);
  browser = await chromium.launch(exe ? { executablePath: exe } : {});

  // ================= DESKTOP 1440x900 =================
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => { console.error('PAGEERROR:', e.message); metrics.pageErrors.push(e.message); });
  pg.on('console', (m) => {
    if (m.type() === 'error' && !/404|401|api\/auth|ERR_CONNECTION_REFUSED/.test(m.text())) {
      console.error('CONSOLE:', m.text());
      metrics.consoleErrors.push(m.text());
    }
  });
  await pg.route('**/api/auth/me', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ signedIn: false }) }));

  // --- 1. WBS Rollups + Expand/Collapse Persistence in DataTab ---
  await openFullWorkspace(pg, 'data', true);
  await pg.waitForSelector('[data-testid="data-scroll"]', { timeout: 15000 });
  await pg.waitForSelector('[data-testid="data-org-bar"]', { timeout: 10000 });
  await assertNoOverflowAndNoOverlap(pg, 'Desktop DataTab', [
    '[data-testid="data-group-select"]',
    '[data-testid="data-filter-preset"]',
    '[data-testid="data-sort-key"]',
    '[data-testid="data-layout-select"]',
    '[data-testid="data-open-codes"]',
  ]);

  // Switch to P6 Progress preset to inspect Dur, Weighted %, Min TF, Start, Finish, Cost
  await pg.click('[data-testid="data-preset-p6"]');
  await pg.waitForTimeout(200);

  const bands = pg.locator('tr.dta-wbs-band');
  const bandCount = await bands.count();
  assert.ok(bandCount >= 1, `Expected WBS summary bands in DataTab, got ${bandCount}`);
  const firstBand = bands.first();
  const firstBandPath = await firstBand.getAttribute('data-band-path');
  const safeId = firstBandPath.replace(/[^a-zA-Z0-9_-]+/g, '_');

  const durBefore = await pg.textContent(`[data-testid="data-band-dur-${safeId}"]`);
  const startBefore = await pg.textContent(`[data-testid="data-band-start-${safeId}"]`);
  const finBefore = await pg.textContent(`[data-testid="data-band-finish-${safeId}"]`);
  const pctBefore = await pg.textContent(`[data-testid="data-band-pct-${safeId}"]`);
  const tfBefore = await pg.textContent(`[data-testid="data-band-tf-${safeId}"]`);
  const costBefore = await pg.textContent(`[data-testid="data-band-cost-${safeId}"]`);
  assert.ok(/\d+d/.test(durBefore || ''), `WBS summary duration rendered: ${durBefore}`);
  assert.ok(/\d{4}-\d{2}-\d{2}/.test(startBefore || ''), `WBS earliest start rendered: ${startBefore}`);
  assert.ok(/\d{4}-\d{2}-\d{2}/.test(finBefore || ''), `WBS latest finish rendered: ${finBefore}`);
  assert.ok(/%/.test(pctBefore || ''), `WBS weighted % rendered: ${pctBefore}`);
  assert.ok(/d/.test(tfBefore || ''), `WBS min TF rendered: ${tfBefore}`);
  assert.ok(/\$/.test(costBefore || ''), `WBS total cost rendered: ${costBefore}`);
  metrics.desktopChecks += 6;
  console.log(`PASS  WBS Rollup rendered (${firstBandPath}): dur=${durBefore}, start=${startBefore}, finish=${finBefore}, pct=${pctBefore}, tf=${tfBefore}, cost=${costBefore}`);

  // Edit non-milestone child activity A2 (dur=5d of 11d total in Set-up & enabling) % Complete to 100% -> 45.5%
  const targetPctCell = pg.locator('[data-testid="p6-pct-A2"]');
  const pctCellToEdit = (await targetPctCell.count()) ? targetPctCell : pg.locator('[data-testid^="p6-pct-"]').nth(1);
  await pctCellToEdit.dblclick();
  await pg.waitForTimeout(150);
  await pg.keyboard.press('ControlOrMeta+a');
  await pg.keyboard.type('100');
  await pg.keyboard.press('Enter');
  await pg.waitForTimeout(450);
  const pctAfter = await pg.textContent(`[data-testid="data-band-pct-${safeId}"]`);
  assert.notEqual(pctAfter, pctBefore, `WBS weighted % should update immediately after child edit (${pctBefore} -> ${pctAfter})`);
  if (await targetPctCell.count()) {
    assert.equal(pctAfter, '45.5%', `Expected exact duration-weighted rollup 5/11 = 45.5%, got ${pctAfter}`);
  }
  metrics.desktopChecks += 1;
  console.log(`PASS  WBS Rollup live update (${pctBefore} -> ${pctAfter})`);

  // Collapse WBS band and verify expand/collapse persists across reload
  const visibleRowsBefore = await pg.locator('[data-testid="data-scroll"] tbody tr:not(.dta-wbs-band)').count();
  await pg.click(`[data-testid="data-band-tog-${safeId}"]`);
  await pg.waitForTimeout(200);
  const visibleRowsAfterCollapse = await pg.locator('[data-testid="data-scroll"] tbody tr:not(.dta-wbs-band)').count();
  assert.ok(visibleRowsAfterCollapse < visibleRowsBefore, `Collapsing WBS band hides children (${visibleRowsBefore} -> ${visibleRowsAfterCollapse})`);

  await pg.reload({ waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('[data-testid="data-scroll"]', { timeout: 20000 });
  const skip2 = pg.locator('button:text-is("Skip onboarding")');
  if (await skip2.count()) await skip2.first().click().catch(() => {});
  await pg.waitForTimeout(400);
  const expandedAfterReload = await pg.getAttribute(`[data-testid="data-band-${safeId}"]`, 'data-expanded');
  assert.equal(expandedAfterReload, 'false', 'WBS collapse state must persist across reload');
  await pg.click('[data-testid="data-expand-all"]');
  await pg.waitForTimeout(200);
  metrics.desktopChecks += 2;
  console.log('PASS  WBS expand/collapse persists across reload');

  // --- 2. Activity Codes CRUD + Grouping + Filtering + Saved Layouts ---
  await pg.click('[data-testid="data-open-codes"]');
  await pg.waitForSelector('[data-testid="activity-codes-modal"]', { timeout: 10000 });
  await pg.fill('[data-testid="acm-new-type-name"]', 'Discipline');
  await pg.click('[data-testid="acm-create-type"]');
  await pg.waitForSelector('[data-testid="acm-type-Discipline"]');

  await pg.fill('[data-testid="acm-new-val"]', 'MEP');
  await pg.fill('[data-testid="acm-new-val-desc"]', 'Mechanical Electrical Plumbing');
  await pg.click('[data-testid="acm-add-val"]');
  await pg.waitForSelector('[data-testid="acm-val-MEP"]');

  await pg.selectOption('[data-testid="acm-assign-val"]', 'MEP');
  await pg.click('[data-testid="acm-assign-btn"]');
  await pg.waitForTimeout(250);
  await pg.click('[data-testid="acm-close"]');
  await pg.waitForTimeout(200);

  // Group by Activity Code: Discipline
  await pg.selectOption('[data-testid="data-group-select"]', 'code:Discipline');
  await pg.waitForTimeout(200);
  assert.ok((await pg.locator('[data-testid="data-band-MEP"]').count()) >= 1, 'Grouping by Code: Discipline renders MEP band');

  // Filter by Activity Code + Near-Critical configurable float
  await pg.selectOption('[data-testid="data-filter-code-type"]', 'Discipline');
  await pg.selectOption('[data-testid="data-filter-code-val"]', 'MEP');
  await pg.waitForTimeout(150);
  const mepRows = await pg.locator('[data-testid="data-scroll"] tbody tr:not(.dta-wbs-band)').count();
  assert.equal(mepRows, 1, `Filtering by Discipline=MEP shows 1 activity (got ${mepRows})`);
  await pg.click('[data-testid="data-filter-clear"]');

  await pg.selectOption('[data-testid="data-filter-preset"]', 'near-critical');
  await pg.waitForSelector('[data-testid="data-near-crit-days"]');
  await pg.fill('[data-testid="data-near-crit-days"]', '5');
  await pg.selectOption('[data-testid="data-sort-key"]', 'tf');
  await pg.waitForTimeout(200);

  // Save named Layout, reload, switch back, verify persistence, then delete
  await pg.click('[data-testid="data-layout-save"]');
  await pg.fill('[data-testid="data-layout-name"]', 'Track4 NearCrit');
  await pg.click('[data-testid="data-layout-save-confirm"]');
  await pg.waitForTimeout(250);

  await pg.reload({ waitUntil: 'domcontentloaded' });
  await pg.waitForSelector('[data-testid="data-org-bar"]', { timeout: 20000 });
  const skip3 = pg.locator('button:text-is("Skip onboarding")');
  if (await skip3.count()) await skip3.first().click().catch(() => {});
  await pg.waitForTimeout(400);

  const restoredPreset = await pg.inputValue('[data-testid="data-filter-preset"]');
  const restoredNear = await pg.inputValue('[data-testid="data-near-crit-days"]');
  const restoredSort = await pg.inputValue('[data-testid="data-sort-key"]');
  assert.equal(restoredPreset, 'near-critical', 'Saved Layout filter preset persisted across reload');
  assert.equal(restoredNear, '5', 'Saved Layout near-critical threshold persisted across reload');
  assert.equal(restoredSort, 'tf', 'Saved Layout sort key persisted across reload');

  await pg.click('[data-testid="data-layout-delete"]');
  await pg.click('[data-testid="data-filter-clear"]');
  await pg.selectOption('[data-testid="data-group-select"]', 'wbs');
  metrics.desktopChecks += 6;
  console.log('PASS  Activity Codes CRUD, grouping, filtering & Saved Layouts verified across reload');

  // Create a live Activity Code Type ("Zone") on the current session before opening F211
  await pg.click('[data-testid="data-open-codes"]');
  await pg.waitForSelector('[data-testid="activity-codes-modal"]', { timeout: 10000 });
  await pg.fill('[data-testid="acm-new-type-name"]', 'Zone');
  await pg.click('[data-testid="acm-create-type"]');
  await pg.waitForSelector('[data-testid="acm-type-Zone"]');
  await pg.fill('[data-testid="acm-new-val"]', 'North');
  await pg.click('[data-testid="acm-add-val"]');
  await pg.waitForSelector('[data-testid="acm-val-North"]');
  await pg.click('[data-testid="acm-close"]');
  await pg.waitForTimeout(200);

  // --- 3. Global Change (F211) Preview + Apply + Single-Checkpoint Undo ---
  await pg.click('[data-testid="data-open-global-change"]');
  await pg.waitForSelector('[data-testid="f211-root"]', { timeout: 15000 });
  await assertNoOverflowAndNoOverlap(pg, 'Desktop F211 Global Change', [
    '[data-testid="f211-new-rule"]',
    '[data-testid="f211-io"]',
    '[data-testid="f211-preview"]',
  ]);

  await pg.selectOption('[data-testid="f211-rule-select"]', 'gc-dur-buffer');
  await pg.click('[data-testid="f211-preview"]');
  await pg.waitForSelector('[data-testid="f211-diff-panel"]', { timeout: 10000 });
  const diffRows = await pg.locator('[data-testid="f211-diff-table"] tbody tr[data-status="ok"]').count();
  assert.ok(diffRows >= 1, `Expected >=1 ok diff rows in F211 preview, got ${diffRows}`);

  const firstDiffActId = (await pg.locator('[data-testid="f211-diff-table"] tbody tr[data-status="ok"] td').first().textContent()).trim();
  const firstDiffOld = (await pg.locator('[data-testid="f211-diff-table"] tbody tr[data-status="ok"] td').nth(2).textContent()).trim();
  const firstDiffNew = (await pg.locator('[data-testid="f211-diff-table"] tbody tr[data-status="ok"] td').nth(3).textContent()).trim();

  const readDurCell = async (id) => {
    const loc = pg.locator(`[data-testid="dur-${id}"]`);
    const tag = await loc.evaluate((el) => el.tagName.toLowerCase());
    return tag === 'input' ? await loc.inputValue() : (await loc.textContent()) || '';
  };
  await pg.click('[data-testid="f211-commit"]');
  await pg.waitForSelector('[data-testid="f211-undo"]', { timeout: 10000 });
  await pg.waitForTimeout(300);
  const durAfterGc = await readDurCell(firstDiffActId);
  assert.equal(Math.round(Number(durAfterGc)), Math.round(Number(firstDiffNew)), `Global Change applied duration (${firstDiffOld} -> ${durAfterGc})`);

  // Single-checkpoint Undo
  await pg.click('[data-testid="f211-undo"]');
  await pg.waitForTimeout(400);
  const durAfterUndo = await readDurCell(firstDiffActId);
  assert.equal(Math.round(Number(durAfterUndo)), Math.round(Number(firstDiffOld)), `Single-checkpoint Undo restored duration (${durAfterGc} -> ${durAfterUndo})`);

  // Create a custom Global Change rule targeting dynamic Activity Code (code:Zone) + Calendar
  await pg.click('[data-testid="f211-new-rule"]');
  await pg.waitForTimeout(200);
  const thenFieldSel = pg.locator('[data-testid="f211-then-table"] tbody tr select').first();
  const hasDynamicCode = await thenFieldSel.locator('option[value="code:Zone"]').count();
  assert.equal(hasDynamicCode, 1, 'F211 dynamically exposes project Activity Code Type "code:Zone"');
  await thenFieldSel.selectOption('code:Zone');
  await pg.locator('[data-testid="f211-then-table"] tbody tr input').first().fill('North');
  await pg.click('[data-testid="f211-add-then"]');
  await pg.locator('[data-testid="f211-then-table"] tbody tr').nth(1).locator('select').first().selectOption('calendar');
  await pg.locator('[data-testid="f211-then-table"] tbody tr').nth(1).locator('input').first().fill('all7');
  await pg.click('[data-testid="f211-preview"]');
  await pg.waitForSelector('[data-testid="f211-diff-panel"]', { timeout: 10000 });
  const customDiffs = await pg.locator('[data-testid="f211-diff-table"] tbody tr[data-status="ok"]').count();
  assert.ok(customDiffs >= 2, `Custom Global Change previewed code + calendar diffs (${customDiffs})`);
  await pg.click('[data-testid="f211-commit"]');
  await pg.waitForSelector('[data-testid="f211-undo"]', { timeout: 10000 });
  await pg.click('[data-testid="f211-undo"]');
  await pg.waitForTimeout(300);

  const closeF211 = pg.locator('.ws-win button[aria-label*="Close"], .ws-win button[title*="Close"]').first();
  if (await closeF211.count()) await closeF211.click().catch(() => {});
  metrics.desktopChecks += 7;
  console.log(`PASS  Global Change Preview (${diffRows} + ${customDiffs} custom code/calendar diffs) + Apply + Single Undo`);

  // --- 3b. Verify F21 WBS Structure window rollups (% Complete + Min TF) & F09 Group Rollup Cells ---
  await pg.click('[data-testid="hdr-search"]');
  await pg.waitForTimeout(200);
  await pg.keyboard.type('F21');
  await pg.waitForTimeout(250);
  await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-testid="f21"]', { timeout: 15000 });
  const f21Text = (await pg.textContent('[data-testid="f21-tree"]')) || '';
  assert.ok(f21Text.includes('%') && f21Text.includes('Min TF'), 'F21 WBS window renders % Complete and Min TF rollup columns');
  const closeF21 = pg.locator('.ws-win button[aria-label*="Close"], .ws-win button[title*="Close"]').first();
  if (await closeF21.count()) await closeF21.click().catch(() => {});

  await pg.click('[data-testid="hdr-search"]');
  await pg.waitForTimeout(200);
  await pg.keyboard.type('F09');
  await pg.waitForTimeout(250);
  await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-testid="f09-grid"]', { timeout: 15000 });
  const f09Rollups = await pg.locator('[data-testid="f09-grid"] tr.grp td[data-rollup-col="dur"]').count();
  assert.ok(f09Rollups >= 1, `F09 Activities table renders aligned WBS rollup cells (${f09Rollups} bands)`);
  const closeF09 = pg.locator('.ws-win button[aria-label*="Close"], .ws-win button[title*="Close"]').first();
  if (await closeF09.count()) await closeF09.click().catch(() => {});
  metrics.desktopChecks += 2;
  console.log(`PASS  F21 WBS Structure (% + Min TF) & F09 aligned group rollup cells (${f09Rollups} bands) verified`);

  // --- 4. Report Pack Parity & A4-A1 Live Report Preview ---
  await openFullWorkspace(pg, 'reports');
  await pg.waitForSelector('[data-testid="reports"]', { timeout: 15000 });
  await pg.waitForSelector('[data-testid="rpt-live-preview-root"]', { timeout: 15000 });

  const coreReports = ['lookahead', 'milestones', 'variance', 'critical', 'progress', 'dcma', 'wbs-summary'];
  for (const key of coreReports) {
    const radio = pg.locator(`[data-testid="pack-${key}"]`);
    await radio.scrollIntoViewIfNeeded();
    await radio.click();
    await pg.waitForTimeout(250);
    const iframe = pg.locator('[data-testid="rpt-live-preview-iframe"]');
    assert.ok(await iframe.isVisible(), `Live preview iframe visible for report "${key}"`);
    const srcdoc = await iframe.getAttribute('srcdoc');
    assert.ok(srcdoc && srcdoc.includes('<table') && srcdoc.length > 500, `Live preview rendered live table HTML for "${key}"`);
    metrics.desktopChecks += 1;
  }
  console.log(`PASS  All 7 core reports rendered live data in Live Report Preview`);

  // Verify A4, A3, A2, A1 paper sizes + Portrait/Landscape
  for (const sz of ['A4', 'A3', 'A2', 'A1']) {
    await pg.click(`[data-testid="rpt-live-preview-paper-${sz}"]`);
    await pg.waitForTimeout(100);
    assert.equal(await pg.getAttribute('[data-testid="rpt-live-preview-root"]', 'data-paper'), sz, `Paper size switched to ${sz}`);
    const css = await pg.getAttribute('[data-testid="rpt-live-preview-root"]', 'data-page-css');
    assert.ok(css && css.includes(`size: ${sz}`), `Page CSS updated for ${sz}`);
  }
  await pg.click('[data-testid="rpt-live-preview-orient-portrait"]');
  assert.equal(await pg.getAttribute('[data-testid="rpt-live-preview-root"]', 'data-orientation'), 'portrait', 'Orientation switched to portrait');
  await pg.click('[data-testid="rpt-live-preview-orient-landscape"]');
  await assertNoOverflowAndNoOverlap(pg, 'Desktop Reports + Live Preview', [
    '[data-testid="rpt-live-preview-paper-A4"]',
    '[data-testid="rpt-live-preview-paper-A1"]',
    '[data-testid="rpt-live-preview-print"]',
    '[data-testid="pack-generate"]',
  ]);
  metrics.desktopChecks += 5;
  console.log('PASS  A4–A1 Live Report Preview verified with 0 overflow & 0 overlap');

  await ctx.close();

  // ================= MOBILE 390x844 =================
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: 'light' });
  const mpg = await mctx.newPage();
  mpg.on('pageerror', (e) => { console.error('MOB PAGEERROR:', e.message); metrics.pageErrors.push(e.message); });
  mpg.on('console', (m) => {
    if (m.type() === 'error' && !/404|401|api\/auth|ERR_CONNECTION_REFUSED/.test(m.text())) {
      console.error('MOB CONSOLE:', m.text());
      metrics.consoleErrors.push(m.text());
    }
  });
  await mpg.route('**/api/auth/me', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ signedIn: false }) }));

  await openFullWorkspace(mpg, 'data');
  await mpg.waitForSelector('[data-testid="data-org-bar"]', { timeout: 15000 });
  await assertNoOverflowAndNoOverlap(mpg, 'Mobile 390x844 DataTab', [
    '[data-testid="data-group-select"]',
    '[data-testid="data-filter-preset"]',
    '[data-testid="data-open-codes"]',
  ]);
  await mpg.click('[data-testid="data-open-codes"]');
  await mpg.waitForSelector('[data-testid="activity-codes-modal"]', { timeout: 10000 });
  await assertNoOverflowAndNoOverlap(mpg, 'Mobile 390x844 ActivityCodesModal', [
    '[data-testid="acm-new-type-name"]',
    '[data-testid="acm-create-type"]',
    '[data-testid="acm-close"]',
  ]);
  await mpg.click('[data-testid="acm-close"]');
  metrics.mobileChecks += 2;

  await openFullWorkspace(mpg, 'reports');
  await mpg.waitForSelector('[data-testid="rpt-live-preview-root"]', { timeout: 15000 });
  await assertNoOverflowAndNoOverlap(mpg, 'Mobile 390x844 Reports', [
    '[data-testid="rpt-live-preview-paper-A4"]',
    '[data-testid="rpt-live-preview-paper-A3"]',
    '[data-testid="rpt-live-preview-print"]',
  ]);
  metrics.mobileChecks += 1;
  console.log('PASS  Mobile 390x844 DataTab & Reports verified with 0 overflow & 0 overlap');

  await mctx.close();

  assert.equal(metrics.pageErrors.length, 0, `Page errors: ${metrics.pageErrors.join(' | ')}`);
  assert.equal(metrics.consoleErrors.length, 0, `Console errors: ${metrics.consoleErrors.join(' | ')}`);
  console.log(`\nALL E2E CHECKS PASSED (desktop=${metrics.desktopChecks}, mobile=${metrics.mobileChecks}, pageErrors=0, consoleErrors=0)`);
} finally {
  if (browser) await browser.close().catch(() => {});
  vite.kill('SIGTERM');
}
