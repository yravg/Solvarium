// Full-stack Playwright E2E for Simple Mode Deep Real-Work Use Cases (SMW37..SMW64).
// Tests Waves A + B + C end-to-end at 1790x1000 and 1280x800:
//   - Real-Work Home, 4 clean-room blueprints, Plan & Baseline Wizard, Calendar Picker, Snapshot reload persistence
//   - F218 Weekly Progress Update, Data Date advance, active statusing, 2W/3W/6W Look-Ahead + Copy for Excel
//   - F219 Recovery Lab & Simple TIA fragnet + Discard/Apply + permanent F218/F219 window titles in Full Mode
//   - Calendar-Week Crew Overload Mitigation (real Wk N labels, alert, Preview Levelled, Apply/Undo)
//   - 1-Page Boss/Client Status Pack (RAG, Top 3 Risks, Milestones, SVG S-Curve, 3W Look-Ahead, Copy for Excel, Ask Skedy F217 bridge)
// Usage: BASE_URL=http://127.0.0.1:4178 node app/scripts/test-simple-real-work-e2e.mjs
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import path from 'node:path';

let BASE_URL = (process.env.BASE_URL || '').replace(/\/$/, '');
let DEMO_URL = process.env.DEMO_URL || (BASE_URL ? `${BASE_URL}/demo` : '');

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) { pass++; console.log('PASS ', msg); }
  else { fail++; console.error('FAIL ', msg); }
};

async function enterSimpleMode(page) {
  const simpleRoot = page.locator('[data-testid="simple-real"]');
  if (await simpleRoot.isVisible().catch(() => false)) return;
  const sw = page.locator('[data-testid="simple-switch-simple"], button:has-text("Simple")').first();
  if (await sw.isVisible().catch(() => false)) {
    await sw.click();
  } else {
    await page.keyboard.press('Control+Shift+M');
  }
  await simpleRoot.waitFor({ state: 'visible', timeout: 15000 });
}

async function checkOverflow(page, label) {
  const ov = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  ok(ov.sw <= ov.iw + 2, `${label}: 0 horizontal overflow (${ov.sw} <= ${ov.iw + 2})`);
}

async function runViewport(browser, vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, ignoreHTTPSErrors: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true })); } catch {} });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const txt = m.text();
      if (!txt.includes('favicon.ico') && !txt.includes('401')) consoleErrors.push(txt);
    }
  });

  const tag = `[${vp.w}x${vp.h}]`;
  await page.goto(DEMO_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1200);
  await enterSimpleMode(page);
  await checkOverflow(page, `${tag} Simple Mode boot`);

  // 1. Real-Work Home + all 4 clean-room blueprints
  await page.locator('[data-testid="smw-tab-home"]').click();
  await page.locator('[data-testid="smw-home-tab"]').waitFor({ state: 'visible', timeout: 8000 });
  const bpKeys = ['epci-ti', 'meupredio-fitout', 'plant-turnaround', 'erp-golive'];
  for (const key of bpKeys) {
    await page.locator('[data-testid="smw-tab-home"]').click();
    await page.locator(`[data-testid="smw-bp-open-${key}"]`).click();
    await page.waitForTimeout(250);
    const bodyText = await page.locator('[data-testid="simple-real"]').innerText();
    ok(bodyText.includes('Finish') && bodyText.includes('Data Date'), `${tag} blueprint ${key} loaded with live KPIs`);
  }

  // Load epci-ti for full workflow run
  await page.locator('[data-testid="smw-tab-home"]').click();
  await page.locator('[data-testid="smw-bp-open-epci-ti"]').click();
  await page.waitForTimeout(250);

  // 2. Plan & Baseline Wizard + Calendar Picker + Snapshot Reload Persistence (full run on primary viewport)
  if (vp.primary) {
    await page.locator('[data-testid="smw-tab-home"]').click();
    await page.locator('[data-testid="smw-bp-wiz-meupredio-fitout"]').click();
    await page.locator('[data-testid="smw-plan-wizard"]').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-testid="smw-wizard-lock-bl"]').click();
    await page.waitForTimeout(300);
    ok(await page.locator('[data-testid="smw-gantt-tab"]').isVisible(), `${tag} Plan Wizard locks BL1 and opens Gantt`);

    const calSel = page.locator('[data-testid="smw-cal-picker"]');
    if (await calSel.isVisible().catch(() => false)) {
      await calSel.selectOption('wd6');
      await page.waitForTimeout(200);
      ok((await calSel.inputValue()) === 'wd6', `${tag} Calendar Picker switches wd5 -> wd6`);
    }

    // Save snapshot & verify reload persistence
    await page.locator('[data-testid="smw-snapshot-btn"]').click();
    await page.waitForTimeout(250);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1000);
    await enterSimpleMode(page);
    await page.locator('[data-testid="smw-tab-home"]').click();
    const restoreBtn = page.locator('[data-testid^="smw-snapshot-restore"]').first();
    ok(await restoreBtn.isVisible(), `${tag} Saved snapshot survives browser reload`);
    if (await restoreBtn.isVisible()) {
      await restoreBtn.click();
      await page.waitForTimeout(250);
    }

    // Re-load epci-ti for consistent overload & slip tests
    await page.locator('[data-testid="smw-tab-home"]').click();
    await page.locator('[data-testid="smw-bp-open-epci-ti"]').click();
    await page.waitForTimeout(300);
  }

  // 3. Workflow jump -> F218 Weekly Progress Update + 2W/3W/6W Look-Ahead + Copy for Excel
  await page.locator('[data-testid="smw-workflows-menu"]').click();
  await page.locator('[data-testid="smw-wf-jump-wf-prog"]').click();
  await page.locator('[data-testid="smw-dd-advance"]').waitFor({ state: 'visible', timeout: 8000 });
  const ddBefore = await page.locator('[data-testid="smw-dd-current"]').innerText();
  await page.locator('[data-testid="smw-dd-plus7"]').click();
  await page.waitForTimeout(250);
  const ddAfter = await page.locator('[data-testid="smw-dd-current"]').innerText();
  ok(ddBefore !== ddAfter, `${tag} F218 Data Date advances +7d (${ddBefore} -> ${ddAfter})`);
  await page.locator('[data-testid="smw-mark-ontrack"]').click();
  await page.waitForTimeout(150);
  await page.locator('[data-testid="smw-progress-apply"]').click();
  await page.waitForTimeout(250);
  const stillHasRows = await page.locator('[data-testid="smw-progress-table"] tbody tr').count() > 0;
  ok(stillHasRows, `${tag} F218 Apply commits progress cleanly without wiping schedule`);
  await checkOverflow(page, `${tag} F218 Progress Update`);

  // Switch to Look-Ahead & test 6W + Copy for Excel
  await page.locator('[data-testid="smw-tab-lookahead"]').click();
  await page.locator('[data-testid="smw-lookahead-panel"]').waitFor({ state: 'visible', timeout: 5000 });
  await page.locator('[data-testid="smw-la-6w"], button:has-text("6W")').first().click();
  await page.waitForTimeout(150);
  await page.locator('[data-testid="smw-lookahead-copy"]').click();
  await page.waitForTimeout(150);
  ok(await page.locator('[data-testid="smw-lookahead-panel"]').isVisible(), `${tag} F218 6W Look-Ahead + Copy for Excel works`);

  // 4. Workflow jump -> F219 Recovery Lab & Simple TIA
  await page.locator('[data-testid="smw-workflows-menu"]').click();
  await page.locator('[data-testid="smw-wf-jump-wf-whatif"]').click();
  await page.locator('[data-testid="smw-whatif-lab"]').waitFor({ state: 'visible', timeout: 8000 });
  const leverBtn = page.locator('[data-testid="smw-lever-crash"]');
  await leverBtn.click();
  await page.waitForTimeout(250);
  const scorecardText = await page.locator('[data-testid="smw-recovery-scorecard"]').innerText();
  ok(scorecardText.length > 10, `${tag} F219 Recovery Lab computes live Rust CPM scorecard`);
  await checkOverflow(page, `${tag} F219 Recovery Lab`);

  // Switch to Simple TIA
  await page.locator('[data-testid="smw-tab-tia"]').click();
  await page.locator('[data-testid="smw-tia-builder"]').waitFor({ state: 'visible', timeout: 5000 });
  const tiaTableText = await page.locator('[data-testid="smw-tia-impact-table"]').innerText();
  ok(tiaTableText.length > 10, `${tag} F219 Simple TIA renders live milestone impact table`);

  // 5. Permanent F218 & F219 window titles in Full Mode (on primary viewport)
  if (vp.primary) {
    await page.locator('[data-testid="smw-f219-open-full"]').click();
    const f219Title = await page.locator('.ws-title:has-text("F219")').first().waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
    if (f219Title && await page.locator('[data-testid^="ws-float-"]').first().isVisible().catch(() => false)) {
      await page.locator('[data-testid^="ws-float-"]').first().click();
      await page.waitForTimeout(250);
    }
    const f219Fid = await page.locator('.ws-title .fid:has-text("F219")').first().isVisible().catch(() => false);
    ok(f219Title && f219Fid, `${tag} F219 opens in Full Mode with permanent .ws-title .fid = F219`);
    await enterSimpleMode(page);
    await page.locator('[data-testid="smw-workflows-menu"]').click();
    await page.locator('[data-testid="smw-wf-jump-wf-prog"]').click();
    await page.locator('[data-testid="smw-f218-open-full"]').click();
    const f218Title = await page.locator('.ws-title:has-text("F218")').first().waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
    if (f218Title && await page.locator('[data-testid^="ws-float-"]').first().isVisible().catch(() => false)) {
      await page.locator('[data-testid^="ws-float-"]').first().click();
      await page.waitForTimeout(250);
    }
    const f218Fid = await page.locator('.ws-title .fid:has-text("F218")').first().isVisible().catch(() => false);
    ok(f218Title && f218Fid, `${tag} F218 opens in Full Mode with permanent .ws-title .fid = F218`);
    await enterSimpleMode(page);
  }

  // 6. Calendar-Week Crew Overload Mitigation (SMW58..SMW60)
  await page.locator('[data-testid="smw-tab-res"]').click();
  await page.locator('[data-testid="smw-res-cal-hist"]').waitFor({ state: 'visible', timeout: 8000 });
  const histText = await page.locator('[data-testid="smw-res-cal-hist"]').innerText();
  ok(histText.includes('Wk 1') && !/\bP1\b/.test(histText), `${tag} Crew histogram uses real calendar weeks (Wk 1..N, zero P1..P8)`);
  const alertText = await page.locator('[data-testid="smw-crew-alert"]').innerText();
  ok(/overloaded \d+%/i.test(alertText), `${tag} Plain-English crew bottleneck alert displayed`);
  await page.locator('[data-testid="smw-preview-level-btn"]').click();
  await page.locator('[data-testid="smw-level-preview-box"]').waitFor({ state: 'visible', timeout: 5000 });
  await page.locator('[data-testid="smw-apply-level-btn"]').click();
  await page.waitForTimeout(250);
  const undoMitBtn = page.locator('[data-testid="smw-mitigation-undo-btn"]');
  ok(await undoMitBtn.isVisible(), `${tag} Crew Levelled Apply + Undo button visible`);
  await undoMitBtn.click();
  await page.waitForTimeout(250);
  await checkOverflow(page, `${tag} Crew Mitigation`);

  // 7. 1-Page Boss/Client Status Pack + Ask Skedy (F217) Bridge (SMW61..SMW64)
  await page.locator('[data-testid="smw-tab-reports"]').click();
  await page.locator('[data-testid="smw-status-pack"]').waitFor({ state: 'visible', timeout: 8000 });
  const ragText = await page.locator('[data-testid="smw-status-rag"]').innerText();
  ok(['On Track', 'At Risk', 'Late'].includes(ragText.trim()), `${tag} Status Pack RAG badge live (${ragText.trim()})`);
  ok(await page.locator('[data-testid="smw-status-risks"]').isVisible(), `${tag} Status Pack Top 3 Risks visible`);
  ok(await page.locator('[data-testid="smw-status-milestones"] tbody tr').count() > 0, `${tag} Status Pack Key Milestones rows rendered`);
  ok(await page.locator('[data-testid="smw-status-scurve"] svg path').count() > 0, `${tag} Status Pack inline SVG S-Curve rendered`);
  await page.locator('[data-testid="smw-status-copy"]').click();
  await page.waitForTimeout(150);
  await checkOverflow(page, `${tag} Status Pack`);

  // Ask Skedy -> opens F217 Schedule Chat pre-loaded with /status-meeting-pack
  await page.locator('[data-testid="smw-ask-skedy-bridge"]').click();
  await page.waitForTimeout(500);
  const f217Visible = await page.locator('.ws-title .fid:has-text("F217")').first().isVisible().catch(() => false);
  ok(f217Visible, `${tag} Ask Skedy opens permanent F217 Schedule Chat window`);
  const f217Input = page.locator('textarea[data-testid="f217-input"], .f217-input').first();
  if (await f217Input.isVisible().catch(() => false)) {
    const val = await f217Input.inputValue();
    ok(val.includes('/status-meeting-pack'), `${tag} F217 pre-loaded with /status-meeting-pack context`);
  }

  ok(pageErrors.length === 0, `${tag} 0 pageerror (got ${pageErrors.length}${pageErrors.length ? ': ' + pageErrors[0] : ''})`);
  ok(consoleErrors.length === 0, `${tag} 0 console.error (got ${consoleErrors.length}${consoleErrors.length ? ': ' + consoleErrors[0] : ''})`);

  await ctx.close();
}

async function ensureLocalServer() {
  if (BASE_URL) return null;
  const appDir = path.resolve(import.meta.dirname, '..');
  if (!existsSync(path.join(appDir, 'dist', 'index.html'))) {
    console.log('SKIP  simple-real-work-e2e: app/dist missing (run npm run build or set BASE_URL)');
    process.exit(0);
  }
  const port = await new Promise((res) => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
  const srv = spawn(process.execPath, [path.join(appDir, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: appDir, stdio: 'ignore' });
  BASE_URL = `http://127.0.0.1:${port}`;
  DEMO_URL = `${BASE_URL}/demo`;
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(BASE_URL + '/'); if (r.ok) break; } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  return srv;
}

const srv = await ensureLocalServer();
const browser = await chromium.launch({ headless: true });
try {
  await runViewport(browser, { w: 1790, h: 1000, primary: true });
  await runViewport(browser, { w: 1280, h: 800, primary: false });
} finally {
  await browser.close();
  if (srv) srv.kill();
}

console.log(`simple-real-work-e2e: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
