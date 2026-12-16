import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.UI_URL || 'http://localhost:34173';
const SHOT_DIR = process.env.SHOT_DIR || join(homedir(), 'Documents', 'AsideReviews', 'solvarium-p6-wave4');
mkdirSync(SHOT_DIR, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS  ' : 'FAIL  ') + m); if (c) pass++; else fail++; };
const sel = (id) => '[data-testid="' + id + '"]';

function rectsOverlap(a, b) {
  return !(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1);
}

const browser = await chromium.launch();
const pageErrors = [];
const consoleErrors = [];

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch {}
  });
  const pg = await ctx.newPage();
  await pg.route(/\/api\/(?!mcp(\/|$)).*/, route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, offline: true, items: [], orgs: [], policy: {} }) }),
  );
  pg.on('pageerror', e => pageErrors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await pg.goto(BASE, { waitUntil: 'domcontentloaded' });
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 120000 });
  if (await pg.locator(sel('login-gate')).count()) await pg.locator(sel('login-cancel')).evaluate(el => el.click());

  await pg.evaluate(() => window.__wsApp.wsOpen('F173', { dock: 'center' }));
  await pg.waitForSelector(sel('f173'), { timeout: 30000 });

  const screenAttr = await pg.locator(sel('f173')).getAttribute('data-screen');
  ok(screenAttr === 'F173', 'F173 root carries data-screen="F173"');

  const features = await pg.evaluate(() => [...new Set([...document.querySelectorAll('[data-screen="F173"] [data-feature]')].map(el => el.getAttribute('data-feature')))]);
  const expectedMainFeatures = ['PXO64', 'PXO65', 'PXO66', 'PXO67', 'PXO68', 'PXO01', 'PXO04', 'PXO08'];
  ok(expectedMainFeatures.every(f => features.includes(f)), 'main view exposes data-feature attributes: ' + expectedMainFeatures.join(', '));

  const overflow1 = await pg.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth }));
  ok(overflow1.doc <= overflow1.win + 2, '0 horizontal overflow on main view (' + overflow1.doc + ' <= ' + overflow1.win + ')');

  const rects = await pg.evaluate(() => {
    const get = (id) => { const el = document.querySelector('[data-testid="' + id + '"]'); return el ? el.getBoundingClientRect().toJSON() : null; };
    return { connect: get('f173-connect-panel'), interchange: get('f173-interchange-panel'), batch: get('f173-batch-panel') };
  });
  ok(rects.connect && rects.interchange && rects.batch && rects.connect.width > 200 && rects.batch.height > 100, 'Connect, Interchange, and Batch panels render with real bounding rects');
  ok(rects.connect && rects.interchange && !rectsOverlap(rects.connect, rects.interchange), 'Connect panel and Interchange panel do not overlap');
  ok(rects.connect && rects.batch && !rectsOverlap(rects.connect, rects.batch), 'Connect panel and Batch panel do not overlap');

  await pg.click(sel('f173-preview-claude-code'));
  await pg.waitForSelector(sel('f173-client-preview'), { timeout: 5000 });
  const previewText = await pg.innerText(sel('f173-client-preview'));
  ok(previewText.includes('solvarium') && previewText.includes('solv.mjs'), 'Claude Code config preview displays solvarium MCP snippet');

  await pg.click(sel('f173-connect-claude-code'));
  await pg.waitForFunction(() => {
    const el = document.querySelector('[data-testid="f173-connect-claude-code"]');
    return el && el.textContent && el.textContent.includes('Connected');
  }, null, { timeout: 5000 });
  ok(true, 'one-click Connect transitions Claude Code to Connected');

  await pg.click(sel('f173-btn-dryrun'));
  await pg.waitForSelector(sel('f173-batch-status'), { timeout: 5000 });
  const dryText = await pg.innerText(sel('f173-batch-status'));
  ok(dryText.includes('Dry-run passed') && dryText.includes('4 operations'), 'Dry-Run Batch validates 4 operations atomically');

  await pg.click(sel('f173-toggle-recalc'));
  const recalcPressed = await pg.locator(sel('f173-toggle-recalc')).getAttribute('aria-pressed');
  ok(recalcPressed === 'false', 'Recalculate toggle switches to raw mode (aria-pressed="false")');

  await pg.click(sel('f173-btn-apply'));
  const applyText = await pg.innerText(sel('f173-batch-status'));
  ok(applyText.includes('Committed 4 operations') && applyText.includes('--recalculate false'), 'Apply Batch commits in raw mode with provenance');

  const shot1 = join(SHOT_DIR, 'f173-changeset-connect.png');
  await pg.screenshot({ path: shot1, fullPage: false });
  ok(true, 'saved screenshot ' + shot1);

  await pg.click(sel('f173-btn-playbooks'));
  await pg.waitForSelector(sel('f173-playbooks-panel'), { timeout: 5000 });
  const pbCount = await pg.locator('[data-testid^="f173-pb-"]:not([data-testid^="f173-pb-detail-"])').count();
  ok(pbCount === 11, 'Playbooks view renders all 11 scheduling playbooks (' + pbCount + ')');

  await pg.click(sel('f173-btn-coverage'));
  await pg.waitForSelector(sel('f173-coverage-verified'), { timeout: 5000 });
  const covText = await pg.innerText(sel('f173-coverage-verified'));
  ok(covText.includes('21') && covText.includes('strict JSON schemas'), 'Verify Coverage Gate confirms 21/21 mapped tools');

  const overflow2 = await pg.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth }));
  ok(overflow2.doc <= overflow2.win + 2, '0 horizontal overflow on Playbooks view (' + overflow2.doc + ' <= ' + overflow2.win + ')');

  const shot2 = join(SHOT_DIR, 'f173-playbooks-coverage.png');
  await pg.screenshot({ path: shot2, fullPage: false });
  ok(true, 'saved screenshot ' + shot2);

  ok(pageErrors.length === 0, '0 pageerrors (' + pageErrors.join(' | ') + ')');
  ok(consoleErrors.length === 0, '0 console errors (' + consoleErrors.join(' | ') + ')');
} finally {
  await browser.close();
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
