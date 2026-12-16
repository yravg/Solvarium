// Browser E2E test for Lane: Design Points Implementation (Item 130)
// Exercises all 4 design points in real Chromium at 1440x900:
//   1. Save stores current version in place; explicit New update opens dialog with editable data date
//   2. "Simulate" screen renamed to levelling wording in navigation and labels
//   3. Delete & Duplicate visible as normal buttons on project cards + one tab per project with in-tab version switcher
//   4. Contract sample matches active project start/finish dates and currency (e.g. £ -> GBP, 2024 dates)
// Self-contained: if UI_URL is not set, boots a temporary vite dev server (SOLV_API_URL=http://127.0.0.1:1) and cleans up on exit.
// Run from app/: node scripts/test-design-points-130-ui.mjs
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

async function waitReady(url, ms = 30000) {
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
const pageErrs = [], consoleErrs = [];

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
    } catch {}
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => pageErrs.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) consoleErrs.push(m.text()); });

  await pg.goto(BASE + '/');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });

  // Create a library project (Riverside, £ currency, 2024 schedule) and open it on Gantt
  const { pid, pcode } = await pg.evaluate(async () => {
    const A = window.__wsApp;
    const p = await A.projApi.createProject({ from_template: 'demo-riv' });
    await A.projLoad();
    await A.projOpen(p);
    A.setState({ tab: 'gantt' });
    return { pid: p.id, pcode: p.code };
  });
  await pg.waitForSelector('[data-testid="version-picker"]', { timeout: 20000 });

  console.log('DP1: Save in place + explicit New update with editable data date');
  {
    const before = await pg.evaluate(() => {
      const A = window.__wsApp, a = A.projActive();
      const act = A.project.activities.find(x => x.id === 'A14');
      return { cid: a.cutoff.id, verCount: a.project.cutoffs.length, dur: act.dur, dd: a.cutoff.cutoff_date };
    });
    // Edit duration and click Save (in place)
    await pg.evaluate(() => {
      const A = window.__wsApp, q = JSON.parse(JSON.stringify(A.project));
      q.activities.find(x => x.id === 'A14').dur += 2;
      A.wsCommit(q, 'A14 + 2');
    });
    await pg.click('[data-testid="version-picker-btn"]');
    await pg.click('[data-testid="picker-save-version"]');
    await pg.waitForFunction(() => !window.__wsApp.wsDirty(), null, { timeout: 15000 });
    const afterSave = await pg.evaluate(async () => {
      const A = window.__wsApp, a = A.projActive();
      const loaded = await A.projApi.loadVersion(a.cutoff.id);
      return { cid: a.cutoff.id, verCount: a.project.cutoffs.length, dur: loaded.project.activities.find(x => x.id === 'A14').dur, dd: a.cutoff.cutoff_date };
    });
    ok(afterSave.verCount === before.verCount && afterSave.cid === before.cid, 'Save stores in place without creating a new version');
    ok(afterSave.dur === before.dur + 2 && afterSave.dd === before.dd, 'Save persists edited duration and preserves data date');

    // Click New update and edit the data date
    await pg.click('[data-testid="version-picker-btn"]');
    await pg.click('[data-testid="picker-new-update"]');
    await pg.waitForSelector('[data-testid="new-update-dialog"]', { timeout: 10000 });
    const customDate = '2024-09-20';
    await pg.fill('[data-testid="new-update-date"]', customDate);
    await pg.fill('[data-testid="new-update-label"]', 'Update 2 Sep');
    await pg.click('[data-testid="new-update-submit"]');
    await pg.waitForFunction((c) => window.__wsApp.projActive() && window.__wsApp.projActive().cutoff.id !== c, before.cid, { timeout: 15000 });
    const afterNew = await pg.evaluate(() => {
      const a = window.__wsApp.projActive();
      return { verCount: a.project.cutoffs.length, label: a.cutoff.label, dd: a.cutoff.cutoff_date };
    });
    ok(afterNew.verCount === 2 && afterNew.dd === customDate && afterNew.label === 'Update 2 Sep', 'New update creates Update 2 with the user-edited data date');
  }

  console.log('DP2: Simulate screen renamed to Levelling');
  {
    const labels = await pg.evaluate(() => {
      const A = window.__wsApp;
      A.setState({ tab: 'gantt' });
      const texts = [...document.querySelectorAll('button, [role="tab"]')].map(el => (el.textContent || '').trim()).filter(Boolean);
      return { hasLevelling: texts.some(t => /Levelling/i.test(t)), hasSimulateTab: texts.some(t => /^Simulate$/i.test(t)) };
    });
    ok(labels.hasLevelling, 'Navigation shows Levelling wording');
    ok(!labels.hasSimulateTab, 'No standalone "Simulate" tab label remains');
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'sim' }));
    await pg.waitForSelector('.sim-page', { timeout: 15000 });
    ok(await pg.locator('.sim-page').count() === 1, 'Levelling screen renders cleanly');
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' }));
  }

  console.log('DP3: Delete & Duplicate on project cards + 1-project strip with version switcher');
  {
    // Verify 1-project ViewTabs strip + compact VersionDropdown switcher lists both versions
    await pg.waitForSelector('[data-testid="wq-viewtabs"]', { timeout: 10000 });
    await pg.click('[data-testid="version-picker-btn"]');
    await pg.waitForSelector('[data-testid="version-menu"]', { timeout: 10000 });
    const verRows = pg.locator('[data-testid^="ver-pick-"]');
    const optCount = await verRows.count();
    ok(optCount === 2, 'Version dropdown lists both versions (' + optCount + ')');
    // Switch back to Update 1 (oldest, last row in descending version dropdown)
    const targetBtn = verRows.last();
    const targetTestId = await targetBtn.getAttribute('data-testid');
    const targetCid = targetTestId.replace('ver-pick-', '');
    await targetBtn.click();
    await pg.waitForFunction((cid) => window.__wsApp.projActive() && String(window.__wsApp.projActive().cutoff.id) === String(cid), targetCid, { timeout: 10000 });
    ok(await pg.locator('[data-testid="wq-viewtabs"]').count() === 1, 'Switching versions keeps single 1-project ViewTabs strip');

    // Open Projects home and verify Delete & Duplicate are visible normal buttons on project cards/rows
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'projects' }));
    await pg.waitForSelector(`[data-testid="project-duplicate-${pcode}"]`, { timeout: 15000 });
    const dupBtn = pg.locator(`[data-testid="project-duplicate-${pcode}"]`).first();
    const delBtn = pg.locator(`[data-testid="project-delete-${pcode}"]`).first();
    const listVis = await pg.evaluate((code) => {
      const d = document.querySelector(`[data-testid="project-duplicate-${code}"]`);
      const x = document.querySelector(`[data-testid="project-delete-${code}"]`);
      const ds = d && getComputedStyle(d.closest('.links'));
      const dr = d && d.getBoundingClientRect();
      const xr = x && x.getBoundingClientRect();
      return { op: ds && ds.opacity, dw: dr && dr.width, xw: xr && xr.width };
    }, pcode);
    ok(listVis.op === '1' && listVis.dw > 20 && listVis.xw > 20, 'Duplicate and Delete buttons are visible without hover (opacity=' + listVis.op + ')');

    // Switch to Demos shelf + Grid (cards) view and verify card actions don't overlap card title
    const demosTab = pg.locator('[data-testid="home-shelf-demos"]');
    if (await demosTab.count()) await demosTab.click();
    const gridBtn = pg.locator('[data-testid="home-view-grid"]');
    if (await gridBtn.count()) {
      await gridBtn.click();
      await pg.waitForSelector(`.yr-folder__card[data-testid="project-card-${pcode}"]`, { timeout: 10000 });
      const cardGeo = await pg.evaluate((code) => {
        const card = document.querySelector(`.yr-folder__card[data-testid="project-card-${code}"]`);
        const name = card && card.querySelector('.yr-folder__name');
        const links = card && card.querySelector('.links');
        if (!name || !links) return null;
        const nr = name.getBoundingClientRect(), lr = links.getBoundingClientRect();
        return { op: getComputedStyle(links).opacity, overlap: !(lr.top >= nr.bottom - 1 || lr.bottom <= nr.top + 1), w: lr.width };
      }, pcode);
      ok(cardGeo && cardGeo.op === '1' && !cardGeo.overlap && cardGeo.w > 40, 'Grid card Duplicate/Delete visible with 0 overlap over card title');
    }

    // Click Duplicate button on the card/row and verify a duplicate project is created
    const beforeRows = await pg.evaluate(() => window.__wsApp.state.projRows.length);
    await dupBtn.click();
    await pg.waitForFunction((n) => window.__wsApp.state.projRows.length > n, beforeRows, { timeout: 15000 });
    const afterRows = await pg.evaluate(() => window.__wsApp.state.projRows.length);
    ok(afterRows === beforeRows + 1, 'Clicking Duplicate on project card creates a duplicate project');
    // Verify Delete button opens the confirmation dialog
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'projects' }));
    await pg.waitForSelector(`[data-testid="project-delete-${pcode}"]`, { timeout: 10000 });
    await delBtn.click();
    await pg.waitForSelector('input[aria-label="Project code"]', { timeout: 10000 });
    ok(await pg.locator('input[aria-label="Project code"]').count() === 1, 'Clicking Delete on project card opens delete confirmation dialog');
    await pg.keyboard.press('Escape');
  }

  console.log('DP4: Contract sample matches active project dates and currency');
  {
    const projInfo = await pg.evaluate(async (code) => {
      const A = window.__wsApp;
      const p = A.state.projRows.find(r => r.code === code);
      await A.projOpen(p);
      A.setState({ tab: 'contract' });
      const start = A.day0ISO();
      const span = A.baseline ? A.baseline.makespan : 0;
      const d = new Date(start + 'T00:00:00Z');
      d.setUTCDate(d.getUTCDate() + Math.max(0, Math.ceil(span) - 1));
      return { start, finish: d.toISOString().slice(0, 10), cur: A.project.currency };
    }, pcode);
    await pg.waitForSelector('[data-testid="ct-sample"]', { timeout: 20000 });
    await pg.click('[data-testid="ct-sample"]');
    await pg.waitForFunction(() => window.__wsApp.project && window.__wsApp.project.ext && window.__wsApp.project.ext.F189, null, { timeout: 15000 });
    const ct = await pg.evaluate(() => window.__wsApp.project.ext.F189);
    ok(ct.agreement.currency === 'GBP', 'Contract sample currency matches £ project (got ' + ct.agreement.currency + ')');
    ok(ct.agreement.commencementDate === projInfo.start, 'Contract sample commencementDate matches project start (' + ct.agreement.commencementDate + ')');
    ok(ct.milestones[0] && ct.milestones[0].contractDate === projInfo.finish, 'Contract sample completion milestone matches project finish (' + (ct.milestones[0] && ct.milestones[0].contractDate) + ' === ' + projInfo.finish + ')');
  }

  const geo = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  ok(geo.sw <= geo.iw + 2, 'No horizontal overflow (' + geo.sw + ' <= ' + geo.iw + ')');
  ok(pageErrs.length === 0, '0 page errors' + (pageErrs.length ? ': ' + pageErrs.join(' | ') : ''));
  ok(consoleErrs.length === 0, '0 console errors' + (consoleErrs.length ? ': ' + consoleErrs.join(' | ') : ''));

  await ctx.close();
} finally {
  await browser.close();
  if (srv) srv.kill('SIGTERM');
}

console.log(`\ntest-design-points-130-ui: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
