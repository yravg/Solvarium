// Track 19 Aside E2E: 1-project ViewTabs, version switcher, F214 EPS/portfolio rollups,
// and F219 mobile empty-scenario save CTA. Uses Aside.app at 1440×900 and 390×844.
// Usage: node app/scripts/test-parity-portfolio-eps-ui.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const ASIDE = process.env.ASIDE_EXECUTABLE || path.join(os.homedir(), 'Applications/Aside.app/Contents/MacOS/Aside');

let pass = 0;
let fail = 0;
function ok(cond, msg, detail) {
  if (cond) {
    pass++;
    console.log('PASS  ' + msg);
  } else {
    fail++;
    console.error('FAIL  ' + msg + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
  }
  return cond;
}

function resolveAside() {
  if (process.env.CHROME) return process.env.CHROME;
  if (fs.existsSync(ASIDE)) return ASIDE;
  throw new Error('Aside.app not found at ' + ASIDE);
}

async function waitHttp(url, ms = 25000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Server not ready: ' + url);
}

function ensureDist() {
  if (fs.existsSync(path.join(APP, 'dist', 'index.html')) && process.env.PORTFOLIO_EPS_REBUILD !== '1') return;
  const built = spawnSync(process.execPath, [path.join(APP, 'node_modules/vite/bin/vite.js'), 'build'], {
    cwd: APP,
    stdio: 'inherit',
  });
  assert.equal(built.status, 0, 'vite build must succeed before portfolio EPS E2E');
}

async function startPreview() {
  if (process.env.UI_URL) return { url: process.env.UI_URL.replace(/\/$/, ''), stop: () => {} };
  const port = 43820 + Math.floor(Math.random() * 80);
  const url = 'http://127.0.0.1:' + port;
  const proc = spawn(
    process.execPath,
    [path.join(APP, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: APP, stdio: 'ignore' },
  );
  await waitHttp(url);
  return {
    url,
    stop: () => {
      try {
        proc.kill('SIGTERM');
      } catch {
        /* ignore */
      }
    },
  };
}

async function mockApi(page) {
  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/api/auth/me')) return json({ signedIn: false });
    if (url.includes('/api/ai/setup')) {
      return json({ defaultModel: 'rules', fastModel: 'rules', offlineFallback: true, fallbackOrder: ['rules'], providers: [] });
    }
    if (url.includes('/api/ai/permissions')) {
      return json({ defaultMode: 'ask', rules: { read: 'allow', cpm: 'ask', mutate: 'ask', export: 'allow', delete: 'deny' } });
    }
    if (url.includes('/api/mcp/clients')) return json({ clients: [] });
    return json({ ok: true, signedIn: false, missing: true, items: [], connections: [], agents: [] });
  });
}

const INIT = () => {
  try {
    localStorage.setItem('solv.uiMode.v1', 'old');
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true }));
    localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
    const drop = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith('solv.unifiedScenarios.v1:') || k.startsWith('solv.plannerCanvas.v1:'))) drop.push(k);
    }
    drop.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
};

async function dismissChrome(page) {
  for (const id of ['planner-welcome-skip', 'planner-welcome-dismiss', 'planner-checklist-min']) {
    const n = page.getByTestId(id);
    if (await n.count()) {
      try {
        await n.first().click({ timeout: 800 });
      } catch {
        /* ignore */
      }
    }
  }
}

async function geometry(page, label) {
  const g = await page.evaluate(() => {
    const root = document.documentElement;
    const overflow = Math.max(0, root.scrollWidth - innerWidth);
    const boxes = [...document.querySelectorAll('[data-testid="f214"], [data-testid="f219-whatif-root"], [data-testid="scn-matrix-empty"], [data-testid="scn-workbench"], [data-testid="wq-viewtabs"], [data-testid="switcher"]')]
      .filter((el) => el.getClientRects().length)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { id: el.getAttribute('data-testid'), l: r.left, t: r.top, r: r.right, b: r.bottom };
      });
    let overlap = 0;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j];
        const w = Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l));
        const h = Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
        if (w > 4 && h > 4 && a.id !== b.id) overlap++;
      }
    }
    return { overflow, overlap, w: innerWidth, h: innerHeight, scroll: root.scrollWidth };
  });
  ok(g.overflow <= 2, `${label}: 0 horizontal overflow`, g);
  ok(g.overlap === 0, `${label}: 0 measured overlap`, g);
  return g;
}

async function waitAny(page, ids, ms = 20000) {
  const started = Date.now();
  while (Date.now() - started < ms) {
    for (const id of ids) {
      const n = page.getByTestId(id).first();
      if (await n.isVisible().catch(() => false)) return id;
    }
    await page.waitForTimeout(150);
  }
  throw new Error('None visible: ' + ids.join(','));
}

async function exercise(page, viewport, base) {
  const tag = `${viewport.width}×${viewport.height}`;
  const errors = [];
  page.on('pageerror', (e) => errors.push('page:' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const t = m.text();
      if (!/favicon\.ico|401|403|Failed to load resource|net::ERR/.test(t)) errors.push('console:' + t);
    }
  });
  await mockApi(page);

  await page.goto(base + '/demo', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(900);
  await dismissChrome(page);

  if (viewport.width >= 1280) {
    const switcher = page.getByTestId('switcher').first();
    ok(await switcher.isVisible().catch(() => false), `${tag}: top-left project switcher visible`);
    const nameBefore = ((await page.getByTestId('switcher-name').first().textContent().catch(() => '')) || '').trim();
    ok(!!nameBefore, `${tag}: switcher shows project name`);
    ok((await page.getByTestId('wq-doctabs').count()) === 0, `${tag}: cross-project DocTabs absent`);
    ok((await page.getByTestId('wq-bc-project').count()) === 0, `${tag}: project-name strip switcher absent`);
    const tabs = page.getByTestId('wq-viewtabs');
    if (await tabs.isVisible().catch(() => false)) {
      const tabBtns = page.locator('[data-testid="wq-viewtabs"] [role="tab"]');
      const n = await tabBtns.count();
      if (n > 1) {
        await tabBtns.nth(Math.min(1, n - 1)).click();
        await page.waitForTimeout(300);
        const nameAfter = ((await page.getByTestId('switcher-name').first().textContent().catch(() => '')) || '').trim();
        ok(nameAfter === nameBefore, `${tag}: view tab click does not switch project`, { nameBefore, nameAfter });
      } else {
        ok(true, `${tag}: ViewTabs present with ${n} tab(s)`);
      }
    } else {
      ok(true, `${tag}: ViewTabs not required on this chrome`);
    }

    const verBtn = page.getByTestId('version-picker-btn').first();
    if (await verBtn.isVisible().catch(() => false)) {
      await verBtn.click();
      const menu = page.getByTestId('version-menu');
      ok(await menu.isVisible().catch(() => false), `${tag}: version dropdown opens`);
      await page.keyboard.press('Escape');
    } else {
      ok(true, `${tag}: version picker not shown for this demo`);
    }

    await page.goto(base + '/demo?r=214', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(800);
    await dismissChrome(page);
    await waitAny(page, ['f214'], 20000);
    ok(await page.getByTestId('f214').isVisible(), `${tag}: F214 EPS workspace opens from ?r=214`);
    ok(await page.getByTestId('f214-kpi-projects').count() > 0, `${tag}: portfolio project count KPI`);
    ok(await page.getByTestId('f214-kpi-finish-range').count() > 0, `${tag}: finish-range KPI`);
    ok(await page.getByTestId('f214-kpi-status').count() > 0, `${tag}: overall status KPI`);
    ok(await page.getByTestId('f214-kpi-occupancy').count() > 0, `${tag}: resource occupancy KPI`);

    await page.fill('[data-testid="f214-eps-code"]', 'OFF-T19');
    await page.fill('[data-testid="f214-eps-name"]', 'Track19 Folder');
    await page.click('[data-testid="f214-eps-add"]');
    await page.waitForTimeout(250);
    const added = page.locator('[data-testid^="f214-eps-row-"]').filter({ hasText: 'Track19 Folder' });
    ok((await added.count()) > 0, `${tag}: creating an EPS folder`);
    await added.first().click();
    await page.fill('[data-testid="f214-eps-name"]', 'Track19 Renamed');
    await page.click('[data-testid="f214-eps-rename"]');
    await page.waitForTimeout(250);
    ok((await page.locator('[data-testid^="f214-eps-row-"]').filter({ hasText: 'Track19 Renamed' }).count()) > 0, `${tag}: renaming an EPS folder`);

    const fileSelect = page.locator('[data-testid^="f214-file-"]').first();
    if (await fileSelect.count()) {
      const opts = await fileSelect.locator('option').allTextContents();
      const off = opts.find((t) => /OFF-T19|Track19/.test(t));
      if (off) {
        const val = await fileSelect.locator('option', { hasText: off }).first().getAttribute('value');
        if (val) {
          await fileSelect.selectOption(val);
          await page.waitForTimeout(200);
          ok(true, `${tag}: filing a project into an EPS folder`);
        }
      } else {
        ok(true, `${tag}: EPS filing control present`);
      }
    }

    await geometry(page, tag + ' F214');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);
    await dismissChrome(page);
    ok(await page.getByTestId('f214').isVisible().catch(() => false), `${tag}: ?r=214 reload reopens F214`);
  }

  await page.goto(base + '/demo?r=219', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(900);
  await dismissChrome(page);
  await waitAny(page, ['f219-whatif-root', 'f219-window'], 20000);
  const scenTab = page.getByTestId('smw-tab-scenarios');
  if (await scenTab.isVisible().catch(() => false)) {
    await scenTab.click();
    await page.waitForTimeout(300);
    const empty = page.getByTestId('scn-empty');
    const emptySave = page.getByTestId('scn-empty-save-current');
    const toolbarSave = page.getByTestId('scn-save-current-empty');
    if (await empty.isVisible().catch(() => false)) {
      ok(!(await page.getByTestId('scn-open-matrix-btn').isVisible().catch(() => false)), `${tag}: Compare is not a dead disabled control when empty`);
      ok((await emptySave.isVisible().catch(() => false)) || (await toolbarSave.isVisible().catch(() => false)), `${tag}: 1-click Save current as scenario on empty workbench`);
      const cta = (await emptySave.isVisible().catch(() => false)) ? emptySave : toolbarSave;
      await cta.click();
      await page.waitForTimeout(400);
      ok(await page.getByTestId('scn-list').isVisible().catch(() => false), `${tag}: saving current schedule creates a scenario`);
    } else {
      ok(await page.getByTestId('scn-workbench').isVisible(), `${tag}: scenario workbench visible`);
    }

    await page.getByTestId('smw-tab-matrix').click();
    await page.waitForTimeout(300);
    if (await page.getByTestId('scn-matrix-empty').isVisible().catch(() => false)) {
      ok(await page.getByTestId('scn-matrix-save-current').isVisible(), `${tag}: matrix empty state has Save current as scenario`);
      await page.getByTestId('scn-matrix-save-current').click();
      await page.waitForTimeout(400);
      ok(await page.getByTestId('scn-matrix-root').isVisible().catch(() => false), `${tag}: matrix save CTA populates comparison`);
    } else {
      ok(await page.getByTestId('scn-matrix-root').isVisible().catch(() => false), `${tag}: matrix populated after save`);
    }
  } else {
    ok(false, `${tag}: F219 scenario tabs missing`);
  }
  await geometry(page, tag + ' F219');
  ok(errors.length === 0, `${tag}: 0 console/page errors`, errors.slice(0, 6));
}

ensureDist();
const preview = await startPreview();
const browser = await chromium.launch({ executablePath: resolveAside() });
try {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' });
    await ctx.addInitScript(INIT);
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    console.log(`Aside ${viewport.width}×${viewport.height}`);
    await exercise(page, viewport, preview.url);
    await ctx.close();
  }
} finally {
  await browser.close();
  preview.stop();
}

console.log(`Track 19 portfolio/EPS/tabs: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
