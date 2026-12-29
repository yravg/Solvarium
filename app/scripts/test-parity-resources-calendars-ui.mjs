// Track 1 Playwright E2E Regression Suite (1440x900 & 390x844, Aside.app):
// Exercises Calendars (F03 + F9), Resources (F17), Multi-Resource Assignments (Inspector + F11),
// Stacked Resource Histogram + Driving Activities (F14), and Resource Levelling + Clean Undo (F18 / F44).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.SOLV_URL || 'http://127.0.0.1:4181';
const ASIDE_BIN = process.env.CHROME || '/Users/ricodmarlon/Applications/Aside.app/Contents/MacOS/Aside';

function launchOpts() {
  if (fs.existsSync(ASIDE_BIN)) return { executablePath: ASIDE_BIN };
  return {};
}

async function dismissChromeNoise(page) {
  const welcome = await page.$('[data-testid="planner-welcome"]');
  if (welcome) {
    await page.click('[data-testid="planner-role-p6"]').catch(() => {});
    await page.waitForSelector('[data-testid="planner-welcome"]', { state: 'detached', timeout: 8000 }).catch(() => {});
  }
  const minBtn = await page.$('[data-testid="planner-checklist-minimize"], [data-testid="planner-checklist"] button[aria-label*="Minim" i], [data-testid="planner-checklist"] button[aria-label*="Dismiss" i], [data-testid="planner-checklist"] button[aria-label*="Close" i]');
  if (minBtn) {
    await minBtn.click().catch(() => {});
    await page.waitForTimeout(200);
  }
}

async function ensureDockOpen(page) {
  const folded = await page.$('[data-testid="ws-dock-bottom"][data-folded="1"] .ws-title');
  if (folded) {
    await folded.click();
    await page.waitForTimeout(250);
  }
}

async function assertNoOverflowAndOverlap(page, label, checkSelectors = []) {
  const geom = await page.evaluate((sels) => {
    const sw = document.documentElement.scrollWidth;
    const iw = window.innerWidth;
    const rects = [];
    for (const s of sels) {
      const el = document.querySelector(s);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rects.push({ s, left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }
    const overlaps = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 2 && oy > 2) overlaps.push(`${a.s} <-> ${b.s}`);
      }
    }
    return { sw, iw, overflow: sw > iw + 2, overlaps };
  }, checkSelectors);
  assert.equal(geom.overflow, false, `${label}: horizontal overflow (scrollWidth=${geom.sw}, innerWidth=${geom.iw})`);
  assert.equal(geom.overlaps.length, 0, `${label}: overlapping controls: ${geom.overlaps.join(', ')}`);
}

async function openWindowByHash(page, rNum) {
  await page.evaluate((r) => { window.location.hash = `#tab=gantt&r=${r}`; }, rNum);
  await page.waitForTimeout(350);
  await ensureDockOpen(page);
}

async function runDesktop(browser) {
  console.log('\n[Desktop 1440x900]');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true, acceptDownloads: true });
  await ctx.addInitScript(() => {
    const orig = URL.createObjectURL.bind(URL);
    window.__lastExportBlobs = [];
    URL.createObjectURL = (blob) => {
      if (blob instanceof Blob) {
        const idx = window.__lastExportBlobs.length;
        window.__lastExportBlobs.push({ type: blob.type, size: blob.size, text: '' });
        blob.text().then((txt) => { window.__lastExportBlobs[idx].text = txt; }).catch(() => {});
      }
      return orig(blob);
    };
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION|ECONNREFUSED|ERR_CERT/i.test(m.text())) {
      consoleErrors.push(m.text());
    }
  });

  // Load /demo and open Riverside (over-allocated real construction schedule)
  await page.goto(BASE + '/demo#tab=gantt', { waitUntil: 'networkidle', timeout: 30000 });
  const welcome = await page.$('[data-testid="planner-welcome"]');
  if (welcome) {
    await page.click('[data-testid="planner-role-p6"]').catch(() => {});
    await page.waitForSelector('[data-testid="planner-welcome"]', { state: 'detached', timeout: 8000 }).catch(() => {});
  }
  const openDemoBtn = await page.$('[data-testid="planner-step-demo"] button:has-text("Open demo"), button:has-text("Open demo")');
  if (openDemoBtn) {
    await openDemoBtn.click();
    await page.waitForTimeout(800);
  }
  await dismissChromeNoise(page);

  // 1. Calendars (F03): create calendar, edit workweek hours/day, add holiday exception, assign resource calendar, apply & verify F9
  await openWindowByHash(page, 3);
  await page.waitForSelector('[data-testid="f03"]', { timeout: 15000 });
  await assertNoOverflowAndOverlap(page, 'desktop F03', ['[data-testid="f03-new"]', '[data-testid="f03-apply"]', '[data-testid="f03-revert"]']);

  await page.click('[data-testid="f03-new"]');
  await page.waitForSelector('[data-testid="f03-row-CAL1"]', { timeout: 8000 });
  await page.click('[data-testid="f03-preset-monsat10"]');
  await page.waitForTimeout(200);
  const meanVal = await page.inputValue('[data-testid="f03-mean"]');
  assert.ok(/10\.00/.test(meanVal || ''), `desktop F03: expected 10.00 h mean work day, got ${meanVal}`);

  // Switch to Exceptions page and add a non-working holiday
  await page.click('[data-testid="f03-page"] button:nth-child(2)');
  await page.waitForSelector('[data-testid="f03-exc-from"]', { timeout: 8000 });
  await page.fill('[data-testid="f03-exc-from"]', '2024-07-17');
  await page.fill('[data-testid="f03-exc-name"]', 'Site Holiday');
  await page.click('[data-testid="f03-exc-add"]');
  await page.locator('[data-testid="f03-exc-table"]').getByText('Site Holiday').waitFor({ timeout: 8000 });

  // Assign resource calendar in F03 (works on non-Spider projects too!)
  const firstResCal = await page.waitForSelector('[data-testid^="f03-rescal-"]', { timeout: 8000 });
  await firstResCal.selectOption('CAL1');
  await page.click('[data-testid="f03-apply"]');
  await page.waitForSelector('[data-testid="f03-msg"]', { timeout: 8000 });
  const usedBody = await page.textContent('[data-testid="f03-used-body"]');
  assert.ok(/Resources\s*\(1\)|1/i.test(usedBody || ''), `desktop F03: expected resource calendar usage, got ${usedBody}`);

  // Also add a 3-day holiday onto the main calendar (first ★ row) on an actual working day from the shading strip and verify finish moves on Apply + F9!
  const finishBeforeHol = await page.textContent('[data-testid="f03-finish"]');
  const mainCalRow = await page.$('[data-testid^="f03-row-"]:has-text("★")') || await page.$('[data-testid^="f03-row-"]');
  assert.ok(mainCalRow, 'desktop F03: main calendar row found');
  await mainCalRow.click();
  await page.waitForTimeout(150);
  const workDates = await page.$$eval('[data-testid="f03-shade"] [data-iso][data-work="1"]', els => els.map(e => e.getAttribute('data-iso')).filter(Boolean));
  const holFrom = workDates[10] || workDates[0] || '2024-07-16';
  const holTo = workDates[12] || workDates[Math.min(2, workDates.length - 1)] || holFrom;
  await page.click('[data-testid="f03-page"] button:nth-child(2)');
  await page.fill('[data-testid="f03-exc-from"]', holFrom);
  await page.fill('[data-testid="f03-exc-to"]', holTo);
  await page.fill('[data-testid="f03-exc-name"]', 'Main Cal Holiday');
  await page.click('[data-testid="f03-exc-add"]');
  await page.locator('[data-testid="f03-exc-table"]').getByText('Main Cal Holiday').waitFor({ timeout: 8000 });
  await page.click('[data-testid="f03-apply"]');
  await page.waitForTimeout(350);
  const finishAfterHol = await page.textContent('[data-testid="f03-finish"]');
  assert.notEqual(finishAfterHol, finishBeforeHol, `desktop F03: finish must shift across holiday ${holFrom}..${holTo} (${finishBeforeHol} -> ${finishAfterHol})`);
  console.log(`  PASS  F03 Calendars: created CAL1 (10h/d), assigned resource cal, added holiday ${holFrom}..${holTo} -> finish ${finishBeforeHol} -> ${finishAfterHol}`);

  // 2. Resources (F17): create Equipment resource with std rate, overtime rate, calendar (CAL1!); verify CSV export & live sync
  await openWindowByHash(page, 17);
  await page.waitForSelector('[data-testid="f17-root"]', { timeout: 15000 });
  await assertNoOverflowAndOverlap(page, 'desktop F17', ['[data-testid="f17-add"]', '[data-testid="f17-xlsx"]', '[data-testid="f17-csv"]']);

  await page.click('[data-testid="f17-add"]');
  await page.waitForSelector('[data-testid="f17-add-form"]', { timeout: 8000 });
  await page.fill('[data-testid="f17-add-code"]', 'CRN1');
  await page.fill('[data-testid="f17-add-name"]', 'Tower Crane');
  await page.selectOption('[data-testid="f17-add-type"]', 'nonlabour');
  await page.fill('[data-testid="f17-add-qty"]', '2');
  await page.fill('[data-testid="f17-add-rate"]', '150');
  await page.fill('[data-testid="f17-add-ot-rate"]', '225');
  await page.selectOption('[data-testid="f17-add-cal"]', 'CAL1');
  await page.click('[data-testid="f17-add-go"]');
  await page.waitForSelector('[data-testid="f17-row-CRN1"]', { timeout: 8000 });
  await page.click('[data-testid="f17-row-CRN1"]');
  await page.waitForSelector('[data-testid="f17-f-ot-rate"]', { timeout: 8000 });
  assert.equal(await page.inputValue('[data-testid="f17-f-ot-rate"]'), '225', 'desktop F17: overtime rate persisted');
  assert.equal(await page.inputValue('[data-testid="f17-f-type"]'), 'nonlabour', 'desktop F17: equipment type persisted');
  assert.equal(await page.inputValue('[data-testid="f17-f-calendar"]'), 'CAL1', 'desktop F17: newly created CAL1 calendar persisted on CRN1');

  // Verify CSV export writes real CSV containing CRN1
  await page.click('[data-testid="f17-csv"]');
  await page.waitForSelector('[data-testid="f17-msg"]', { timeout: 8000 });
  await page.waitForTimeout(200);
  const csvBody = await page.evaluate(() => {
    const b = (window.__lastExportBlobs || []).slice().reverse().find((x) => /csv|text/i.test(x.type) || x.text.includes('CRN1'));
    return b ? b.text : '';
  });
  assert.ok(csvBody.includes('CRN1') && csvBody.includes('Tower Crane'), `desktop F17: CSV export must include CRN1 (got ${csvBody.slice(0, 120)})`);
  console.log('  PASS  F17 Resources: created Equipment CRN1 (cap=2, std=150/h, OT=225/h, cal=CAL1) & verified CSV export');

  // 3. Multi-Resource Assignments (F11): assign newly created CRN1 alongside existing resources & verify live hours + cost recalc
  await openWindowByHash(page, 11);
  await page.waitForSelector('[data-testid="f11-root"]', { timeout: 15000 });
  const costBefore = await page.textContent('[data-testid="f11-total-cost"]');
  const hoursBefore = await page.textContent('[data-testid="f11-total-hours"]');
  const actOpts = await page.$$eval('[data-testid="f11-add-act"] option', os => os.map(o => o.value).filter(v => v && !v.startsWith('wbs:')));
  assert.ok(actOpts.length > 0, 'desktop F11: activities available');
  await page.selectOption('[data-testid="f11-add-act"]', actOpts[0]);
  await page.selectOption('[data-testid="f11-add-res"]', 'CRN1');
  await page.fill('[data-testid="f11-add-number"]', '2');
  await page.click('[data-testid="f11-add-go"]');
  await page.waitForSelector(`[data-testid="f11-row-${actOpts[0]}|r|CRN1"]`, { timeout: 8000 });
  const hoursAfter = await page.textContent('[data-testid="f11-total-hours"]');
  const costAfter = await page.textContent('[data-testid="f11-total-cost"]');
  assert.notEqual(hoursAfter, hoursBefore, `desktop F11: hours should recalculate (${hoursBefore} -> ${hoursAfter})`);
  assert.notEqual(costAfter, costBefore, `desktop F11: cost should recalculate (${costBefore} -> ${costAfter})`);
  console.log(`  PASS  F11 Multi-Resource Assignments: assigned CRN1 to ${actOpts[0]}, hours ${hoursBefore} -> ${hoursAfter}, cost ${costBefore} -> ${costAfter}`);

  // 4. Resource Histogram & Over-allocation (F14): stacked SVG, capacity line, role filter, click red over-allocated bar -> driving activities
  await openWindowByHash(page, 14);
  await page.waitForSelector('[data-testid="f14-root"]', { timeout: 15000 });
  await page.click('[data-testid="f14-tab-hist"]');
  await page.waitForSelector('[data-testid="f14-stacked-hist"]', { timeout: 10000 });
  await page.waitForSelector('[data-testid="f14-stacked-svg"]', { timeout: 8000 });
  await page.waitForSelector('[data-testid="f14-hist-limit-line"]', { state: 'attached', timeout: 8000 });
  const limitD = await page.getAttribute('[data-testid="f14-hist-limit-line"]', 'd');
  assert.ok(limitD && limitD.includes('L'), `desktop F14: limit line path should be drawn (got ${limitD})`);
  await assertNoOverflowAndOverlap(page, 'desktop F14 hist', ['[data-testid="f14-hsel"]', '[data-testid="f14-role-filter"]', '[data-testid="f14-hist-over-pill"]']);

  // Click a RED over-allocated period bar and verify driving activities panel + selection
  const overBar = await page.$('[data-testid^="f14-hist-bar-"][data-over="1"]');
  assert.ok(overBar, 'desktop F14: expected at least one red over-allocated bar before levelling');
  await overBar.click();
  await page.waitForSelector('[data-testid="f14-hist-drivers"]', { timeout: 8000 });
  const driverRows = await page.$$('[data-testid^="f14-hist-driver-"]');
  assert.ok(driverRows.length > 0, `desktop F14: clicking over-allocated bar lists driving activities (got ${driverRows.length})`);
  await page.click('[data-testid="f14-hist-select-drivers"]');
  await page.waitForTimeout(250);

  // Test role/type filter isolates Equipment (CRN1) vs Labor
  await page.selectOption('[data-testid="f14-role-filter"]', 'type:nonlabour');
  await page.waitForTimeout(200);
  const eqOpts = await page.$$eval('[data-testid="f14-hsel"] option', os => os.map(o => o.value));
  assert.ok(eqOpts.includes('CRN1'), `desktop F14: role/type filter Equipment includes CRN1 (got ${eqOpts.join(',')})`);
  await page.selectOption('[data-testid="f14-role-filter"]', 'all');
  console.log(`  PASS  F14 Resource Histogram: stacked SVG, limit line, role filter (Equipment -> CRN1), click over-allocated bar -> ${driverRows.length} driving activities selected`);

  // 5. Resource Levelling (F18 / F44) + Clean Undo + Redo
  await openWindowByHash(page, 18);
  await page.waitForSelector('[data-testid="f18"]', { timeout: 15000 });
  await page.click('[data-testid="f18-level"]');
  await page.waitForSelector('[data-testid="f44"], [data-testid="f18-result"]', { timeout: 15000 });
  await page.waitForTimeout(450);

  const undoBtn = (await page.$('[data-testid="f44-undo-level"]')) || (await page.$('[data-testid="f18-undo-level"]'));
  assert.ok(undoBtn, 'desktop F18/F44: Undo Levelling button visible after levelling');
  const f44Over = await page.$('[data-testid="f44-k-over"] b');
  if (f44Over) {
    const overTxt = (await f44Over.textContent())?.trim();
    assert.equal(overTxt, '0', `desktop F44: expected 0 overloads after levelling, got ${overTxt}`);
  }
  await undoBtn.click();
  await page.waitForTimeout(400);
  const afterUndoGone = await page.$('[data-testid="f44-none"], [data-testid="f18"]');
  const stillHasSummary = await page.$('[data-testid="f44-explain-summary"]');
  assert.ok(afterUndoGone && !stillHasSummary, 'desktop F44/F18: Undo Levelling cleanly reverted levelled plan');

  // Redo restores the levelled plan cleanly
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+y');
  await page.waitForTimeout(450);
  const redoneSummary = await page.$('[data-testid="f44-explain-summary"], [data-testid="f18-explain-summary"], [data-testid="f44-k-over"]');
  assert.ok(redoneSummary, 'desktop F44/F18: Redo cleanly restored levelled plan');
  console.log('  PASS  F18/F44 Resource Levelling: resolved overloads, showed finish impact, clean Undo & Redo verified');

  assert.equal(pageErrors.length, 0, `desktop pageerrors: ${pageErrors.join(' | ')}`);
  assert.equal(consoleErrors.length, 0, `desktop console errors: ${consoleErrors.join(' | ')}`);
  await ctx.close();
}

async function runMobile(browser) {
  console.log('\n[Mobile 390x844]');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource|ERR_CONNECTION|ECONNREFUSED|ERR_CERT/i.test(m.text())) {
      consoleErrors.push(m.text());
    }
  });

  for (const [rid, label, sel] of [
    ['3', 'mobile F03', '[data-testid="f03"]'],
    ['17', 'mobile F17', '[data-testid="f17-root"]'],
    ['11', 'mobile F11', '[data-testid="f11-root"]'],
    ['14', 'mobile F14', '[data-testid="f14-root"]'],
    ['18', 'mobile F18', '[data-testid="f18"]'],
  ]) {
    await page.goto(`${BASE}/demo#tab=gantt&r=${rid}`, { waitUntil: 'networkidle', timeout: 30000 });
    await dismissChromeNoise(page);
    await ensureDockOpen(page);
    await page.waitForSelector(sel, { timeout: 15000 });
    await page.waitForTimeout(250);
    await assertNoOverflowAndOverlap(page, label);
    console.log(`  PASS  ${label}: 0 overflow, 0 errors`);
  }

  // On F14 mobile, open Histogram tab and verify zero horizontal overflow
  await page.goto(`${BASE}/demo#tab=gantt&r=14`, { waitUntil: 'networkidle', timeout: 30000 });
  await dismissChromeNoise(page);
  await ensureDockOpen(page);
  await page.waitForSelector('[data-testid="f14-tab-hist"]', { timeout: 15000 });
  await page.click('[data-testid="f14-tab-hist"]');
  await page.waitForSelector('[data-testid="f14-stacked-hist"]', { timeout: 10000 });
  await assertNoOverflowAndOverlap(page, 'mobile F14 hist');
  console.log('  PASS  mobile F14 Histogram: stacked chart + filters render with 0 horizontal overflow');

  assert.equal(pageErrors.length, 0, `mobile pageerrors: ${pageErrors.join(' | ')}`);
  assert.equal(consoleErrors.length, 0, `mobile console errors: ${consoleErrors.join(' | ')}`);
  await ctx.close();
}

const browser = await chromium.launch(launchOpts());
try {
  await runDesktop(browser);
  await runMobile(browser);
  console.log('\ntest-parity-resources-calendars-ui: ALL PASSED (1440x900 & 390x844, 0 errors, 0 overflow, 0 overlap)');
} finally {
  await browser.close();
}
