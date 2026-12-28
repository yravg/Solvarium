import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import path from 'node:path';

let BASE_URL = (process.env.BASE_URL || '').replace(/\/$/, '');
let pass = 0;
let fail = 0;

const ok = (cond, msg, detail) => {
  if (cond) {
    pass++;
    console.log('PASS ', msg);
  } else {
    fail++;
    console.error('FAIL ', msg, detail !== undefined ? JSON.stringify(detail) : '');
  }
};

async function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function startPreviewServer() {
  const distDir = path.resolve(process.cwd(), 'dist');
  if (!existsSync(distDir)) {
    throw new Error('app/dist missing — run npm run build first');
  }
  const port = await findFreePort();
  const proc = spawn(
    process.execPath,
    ['./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    {
      cwd: process.cwd(),
      env: { ...process.env, SOLV_API_URL: 'http://127.0.0.1:9' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return { proc, url };
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  proc.kill();
  throw new Error('Timed out waiting for vite preview');
}

async function enterSimpleMode(page) {
  const simpleRoot = page.locator('[data-testid="simple-real"]');
  if (await simpleRoot.isVisible().catch(() => false)) return;
  const sw = page.locator('[data-testid="simple-switch-simple"], button:has-text("Simple")').first();
  if (await sw.isVisible().catch(() => false)) {
    await sw.click();
  } else {
    await page.keyboard.press('Control+Shift+M');
  }
  await simpleRoot.waitFor({ state: 'visible', timeout: 20000 });
}

async function openWhatIfTab(page) {
  const existing = page.locator('[data-testid="f219-whatif-root"]');
  if (await existing.isVisible().catch(() => false)) return;
  const wfTab = page.locator('[data-testid="smw-tab-whatif"]');
  if (await wfTab.isVisible().catch(() => false)) {
    await wfTab.click();
  } else {
    await page.locator('[data-testid="smw-workflows-menu"]').click();
    await page.locator('[data-testid="smw-wf-jump-wf-whatif"]').click();
  }
  await existing.waitFor({ state: 'visible', timeout: 15000 });
}

async function assertNoOverlapAndOverflow(page, label) {
  const geom = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const iw = window.innerWidth;
    const cards = [...document.querySelectorAll('[data-testid="scn-matrix-root"] .swb-card')].map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height };
    });
    let overlap = false;
    for (let i = 1; i < cards.length; i++) {
      if (cards[i].top < cards[i - 1].bottom - 1) overlap = true;
    }
    return { sw, iw, overlap, cardCount: cards.length };
  });
  ok(geom.sw <= geom.iw + 2, `${label}: 0 horizontal overflow (${geom.sw} <= ${geom.iw + 2})`, geom);
  ok(!geom.overlap, `${label}: 0 card overlap across ${geom.cardCount} cards`, geom);
}

let preview = null;
let browser = null;
try {
  if (!BASE_URL) {
    preview = await startPreviewServer();
    BASE_URL = preview.url;
  }
  const demoUrl = `${BASE_URL}/demo`;
  browser = await chromium.launch();

  for (const vp of [{ w: 1440, h: 900 }, { w: 1280, h: 800 }]) {
    const tag = `[${vp.w}x${vp.h}]`;
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, ignoreHTTPSErrors: true });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true }));
      } catch {
        void 0;
      }
    });
    const page = await ctx.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') {
        const txt = m.text();
        if (!/favicon\.ico|401|502|Failed to load resource/.test(txt)) consoleErrors.push(txt);
      }
    });

    await page.goto(demoUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1200);
    await enterSimpleMode(page);
    await openWhatIfTab(page);

    const beforeFinish = await page.locator('[data-testid="smw-rec-before"]').innerText();
    await page.locator('[data-testid="smw-lever-crash"]').click();
    await page.waitForTimeout(200);
    await page.locator('[data-testid="smw-recovery-save-scenario"]').click();
    await page.waitForTimeout(250);

    await page.locator('[data-testid="smw-tab-tia"]').click();
    await page.locator('[data-testid="smw-tia-save-scenario"]').click();
    await page.waitForTimeout(250);

    await page.locator('[data-testid="smw-tab-scenarios"]').click();
    await page.locator('[data-testid="scn-workbench"]').waitFor({ state: 'visible', timeout: 10000 });

    const rowsBeforeReload = await page.locator('[data-testid^="scn-row-"]').count();
    ok(rowsBeforeReload >= 2, `${tag} saved 2 scenarios directly in Simple mode (count=${rowsBeforeReload})`);

    await page.locator('[data-testid="scn-new-name"]').fill('Manual Baseline Snapshot');
    await page.locator('[data-testid="scn-create-btn"]').click();
    await page.waitForTimeout(200);
    const rowsAfterManual = await page.locator('[data-testid^="scn-row-"]').count();
    ok(rowsAfterManual === rowsBeforeReload + 1, `${tag} created manual scenario in workbench (${rowsAfterManual})`);

    const firstId = await page.locator('[data-testid^="scn-row-"]').first().getAttribute('data-testid');
    const scId = firstId.replace('scn-row-', '');
    await page.locator(`[data-testid="scn-rename-${scId}"]`).click();
    await page.locator(`[data-testid="scn-rename-input-${scId}"]`).fill('Winning Crash Plan');
    await page.locator(`[data-testid="scn-rename-save-${scId}"]`).click();
    await page.waitForTimeout(150);
    const renamedTxt = await page.locator(`[data-testid="scn-name-${scId}"]`).innerText();
    ok(renamedTxt === 'Winning Crash Plan', `${tag} inline rename updates scenario name`, renamedTxt);

    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(1200);
    await enterSimpleMode(page);
    await openWhatIfTab(page);
    await page.locator('[data-testid="smw-tab-scenarios"]').click();
    await page.locator('[data-testid="scn-workbench"]').waitFor({ state: 'visible', timeout: 10000 });

    const rowsAfterReload = await page.locator('[data-testid^="scn-row-"]').count();
    const persistedName = await page.locator(`[data-testid="scn-name-${scId}"]`).innerText().catch(() => '');
    ok(
      rowsAfterReload >= 3 && persistedName === 'Winning Crash Plan',
      `${tag} scenarios persist cleanly across full page reload (${rowsAfterReload} rows, name="${persistedName}")`,
    );

    await page.locator('[data-testid="scn-open-matrix-btn"]').click();
    await page.locator('[data-testid="scn-matrix-root"]').waitFor({ state: 'visible', timeout: 10000 });
    const kpiRows = await page.locator('[data-testid^="scn-kpi-row-"]').count();
    const ganttRows = await page.locator('[data-testid^="scn-gantt-row-"]').count();
    const tornadoRows = await page.locator('[data-testid^="scn-tornado-row-"]').count();
    ok(kpiRows >= 3, `${tag} matrix renders Live + 2+ saved scenarios in KPI table (${kpiRows} rows)`);
    ok(ganttRows >= 3, `${tag} overlaid Gantt delta view renders activity rows (${ganttRows} rows)`);
    ok(tornadoRows >= 1, `${tag} sensitivity tornado driver view renders ranked drivers (${tornadoRows} rows)`);
    await assertNoOverlapAndOverflow(page, `${tag} ScenarioMatrix`);

    await page.locator(`[data-testid="scn-matrix-promote-${scId}"]`).click();
    await page.locator('[data-testid="scn-promote-modal"]').waitFor({ state: 'visible', timeout: 10000 });
    const diffItems = await page.locator('[data-testid^="scn-diff-item-"]').count();
    ok(diffItems >= 1, `${tag} Review Diff modal displays exact activity edits (${diffItems} items)`);

    await page.locator('[data-testid="scn-lock-baseline-btn"]').click();
    await page.waitForTimeout(250);
    const blToast = await page.locator('[data-testid="smw-whatif-toast"]').innerText().catch(() => '');
    const blActiveBtn = await page.locator('[data-testid="smw-baseline-btn"]').innerText().catch(() => '');
    ok(
      /BL1/i.test(blToast) || /Active/i.test(blActiveBtn),
      `${tag} Lock as BL1 confirms active baseline`,
      { blToast, blActiveBtn },
    );

    await page.locator(`[data-testid="scn-matrix-promote-${scId}"]`).click();
    await page.locator('[data-testid="scn-promote-modal"]').waitFor({ state: 'visible', timeout: 10000 });
    const afterIsoInModal = await page.locator('[data-testid="scn-diff-after"]').innerText();
    await page.locator('[data-testid="scn-promote-live-btn"]').click();
    await page.waitForTimeout(300);

    await page.locator('[data-testid="smw-tab-recovery"]').click();
    const liveAfterPromote = await page.locator('[data-testid="smw-rec-before"]').innerText();
    ok(
      liveAfterPromote === afterIsoInModal && liveAfterPromote !== beforeFinish,
      `${tag} Promote to Live updates live schedule finish (${beforeFinish} -> ${liveAfterPromote})`,
    );

    ok(pageErrors.length === 0, `${tag} 0 page errors`, pageErrors);
    ok(consoleErrors.length === 0, `${tag} 0 console errors`, consoleErrors);
    await ctx.close();
  }
} finally {
  if (browser) await browser.close();
  if (preview) preview.proc.kill();
}

console.log(`\ntest-unified-scenarios-ui: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
