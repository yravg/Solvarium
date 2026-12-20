// Browser E2E for the view-tab docking contract: a view opened from the .wq-vtabs strip or by a direct
// #r= URL link must dock in center (never float), and the explicit title-bar menu stays the only way to pop one out.
// Covers the owner rule "any tab opened from here should not be floating window" plus wsOpen('dock-center') modes.
// Self-contained: boots a temporary vite dev server when UI_URL is unset, like test-design-points-130-ui.mjs.
// Run from app/: node scripts/test-viewtabs-dock-ui.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';

let passed = 0, failed = 0;
const ok = (c, m) => { if (c) { passed++; console.log('  PASS ' + m); } else { failed++; console.log('  FAIL ' + m); } };

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', reject);
  });
}

async function waitReady(url, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return; } catch {}
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error('Server did not respond at ' + url);
}

let srv = null;
let BASE = process.env.UI_URL || '';
if (!BASE) {
  const port = await freePort();
  BASE = `http://127.0.0.1:${port}`;
  srv = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    env: { ...process.env, SOLV_API_URL: 'http://127.0.0.1:1' },
    stdio: 'ignore',
  });
  await waitReady(BASE);
}

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // Neither onboarding welcome may ever intercept the strip clicks below
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
    } catch { /* ignore */ }
  });
  const pageErrs = [];
  const pg = await ctx.newPage();
  pg.on('pageerror', e => pageErrs.push(e.message));
  const winMeta = () => pg.evaluate(() => {
    const els = [...document.querySelectorAll('[data-testid^="ws-win-"]')];
    return els.map(el => ({ id: el.getAttribute('data-testid').slice(7), mode: el.getAttribute('data-mode'), zone: el.getAttribute('data-zone') || '', role: el.getAttribute('role') }));
  });

  await pg.goto(BASE + '/');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
  // The 1-project strip renders only with a project open: clone the library template like test-design-points-130-ui.mjs
  await pg.evaluate(async () => {
    const A = window.__wsApp;
    const rows = await A.projApi.list ? await A.projApi.list() : null;
    void rows;
    const p = await A.projApi.createProject({ from_template: 'demo-riv' });
    await A.projLoad();
    await A.projOpen(p);
    A.setState({ tab: 'gantt' });
  });
  await pg.waitForSelector('[data-testid="wq-viewtabs"]', { timeout: 15000 });

  console.log('VD1: a kind=win view picked from the strip docks in center, never floats');
  {
    await pg.click('[data-testid="wq-vtab-add"]');
    await pg.waitForSelector('[data-testid="wq-vtab-picker"]', { timeout: 5000 });
    await pg.click('[data-testid="wq-vtab-cat-ai"]');
    await pg.click('[data-testid="wq-vtab-pick-F217"]');
    await pg.waitForSelector('[data-testid="ws-win-F217"]', { timeout: 15000 });
    const wins = await winMeta();
    const f217 = wins.find(w => w.id === 'F217');
    ok(f217 && f217.mode === 'dock', 'strip click opens F217 with data-mode="dock" (got ' + (f217 && f217.mode) + ')');
    ok(f217 && f217.zone === 'center', 'strip click docks F217 in the center zone (got ' + (f217 && f217.zone) + ')');
    ok(f217 && f217.role === 'region', 'a docked window renders as a region, not a floating dialog');
  }

  console.log('VD2: switching back to a plain tab minimizes the dock group instead of leaving it floating');
  {
    await pg.click('[data-testid="wq-vtab-gantt"]').catch(() => {});
    await pg.waitForTimeout(400);
    const wins = await winMeta();
    ok(!wins.some(w => w.mode === 'float'), 'returning to GNT never leaves a floated window behind');
    const f217 = wins.find(w => w.id === 'F217');
    ok(!f217 || f217.mode === 'dock', 'the F-window group minimizes with its dock instead of re-floating (absent or dock, got ' + (f217 ? f217.mode : 'gone') + ')');
  }

  console.log('VD3: the explicit title-bar menu is the only route to a float, and it works');
  {
    const dockBtn = pg.locator('[data-testid="ws-dock-F217"]');
    if (!(await dockBtn.isVisible().catch(() => false))) {
      await pg.click('[data-testid="wq-vtab-F217"]').catch(() => {});
      await pg.waitForTimeout(300);
    }
    await dockBtn.click({ timeout: 5000 });
    await pg.waitForSelector('.ws-dockmenu', { timeout: 5000 });
    await pg.click('[data-testid="ws-dockto-F217-float"]', { timeout: 5000 });
    await pg.waitForTimeout(400);
    let wins = await winMeta();
    let f217 = wins.find(w => w.id === 'F217');
    ok(f217 && f217.mode === 'float', 'the dock menu pops F217 out with data-mode="float" (got ' + (f217 && f217.mode) + ')');
    ok(f217 && f217.role === 'dialog', 'a floated window renders as a dialog');
    // and back: an explicit re-dock through the same menu restores center docking
    await pg.click('[data-testid="ws-dock-F217"]', { timeout: 5000 });
    await pg.waitForSelector('.ws-dockmenu', { timeout: 5000 });
    const centerBtn = pg.locator('[data-testid="ws-dockto-F217-center"]');
    if (await centerBtn.isVisible().catch(() => false)) {
      await centerBtn.click({ timeout: 5000 });
      await pg.waitForTimeout(400);
      wins = await winMeta();
      f217 = wins.find(w => w.id === 'F217');
      ok(f217 && f217.mode === 'dock' && f217.zone === 'center', 'the dock menu re-docks F217 in center');
    } else {
      ok(false, 'dock menu offers the center zone to re-dock');
    }
  }

  console.log('VD4: a direct URL boot with #r= also docks in center, never floats');
  {
    await pg.goto(BASE + '/#r=F217&tab=gantt');
    await pg.waitForFunction(() => !!document.querySelector('[data-testid="ws-win-F217"]'), null, { timeout: 15000 });
    const wins = await winMeta();
    const f217 = wins.find(w => w.id === 'F217');
    ok(f217 && f217.mode === 'dock', '#r= boot opens F217 with data-mode="dock" (got ' + (f217 && f217.mode) + ')');
    ok(f217 && f217.zone === 'center', '#r= boot docks F217 in the center zone (got ' + (f217 && f217.zone) + ')');
  }

  console.log('VD5: zero page errors across the whole docking flow');
  ok(pageErrs.length === 0, '0 page errors (' + pageErrs.join('; ') + ')');

  await ctx.close();
} finally {
  await browser.close();
  if (srv) { try { process.kill(-srv.pid, 'SIGTERM'); } catch {} }
}

console.log(failed ? `FAILED (${failed} failures, ${passed} passed)` : `ALL PASSED (${passed} checks)`);
process.exit(failed ? 1 : 0);