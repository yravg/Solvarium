// Model tab browser smoke (boards IS21-IS28 in docs/design/is-canvas), light and dark, on the demo: the tab shows the seven-step strip, the step's views
// and the sub-tab strip; a step opens its first built view; ALICE views open F185, the F90 ones open F90 on their row, 4D opens F12; a view not built yet is
// disabled with "Coming in S<n>"; Assure still draws its five steps; no page or console errors.
// Usage: UI_URL=http://localhost:33033 [SHOT_DIR=<folder>] node scripts/test-model-ui.mjs   (browser only: on NOT_IN_CI in scripts/ci-suites.mjs)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033', SHOT = process.env.SHOT_DIR;
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const browser = await chromium.launch();
for (const scheme of ['light', 'dark']) {
  console.log(scheme);
  const ctx = await browser.newContext({ viewport: { width: 1528, height: 960 }, colorScheme: scheme });
  // the app keeps its own theme (F56): dark is set there, not only as the browser scheme
  await ctx.addInitScript((d) => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); if (d) localStorage.setItem('airl.ws.F56.theme', JSON.stringify('dark')); } catch { /* storage off */ } }, scheme === 'dark');
  // no account server in the smoke: /api/auth/me answers 404, so the app opens as on a static host (state 'none') instead of the sign-in page
  await ctx.route('**/api/auth/me', r => r.fulfill({ status: 404, body: '' }));
  const pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const vis = (tid) => pg.locator(`[data-testid="${tid}"]`).first().isVisible({ timeout: 8000 }).catch(() => false);
  const seen = (tid) => pg.waitForSelector(`[data-testid="${tid}"]`, { timeout: 15000 }).then(() => true, () => false);
  const click = (tid) => pg.click(`[data-testid="${tid}"]`);
  try {
    await pg.goto(BASE + '#p=SP-ROAD-5&v=Update+1&tab=gantt');
    await pg.waitForSelector('.gtop', { timeout: 90000 }); await pg.waitForTimeout(3000);
    // ADR 0009 / NAV-005: the Model tab became the Generate toggle of Schedule
    await click('hdr-group-schedule');
    ok((await pg.getAttribute('[data-testid="rb-generate"]', 'title')) === 'Model-based scheduling: ALICE and Intelligent Scheduling', 'Schedule > Generate with its tooltip');
    await click('rb-generate');
    ok(await seen('model-strip'), 'Model strip shows');
    // dark is the app's html filter (logic/a11y.js DARK), so the computed colours stay light: check the filter instead
    const filt = await pg.evaluate(() => getComputedStyle(document.documentElement).filter);
    ok(scheme === 'dark' ? /invert/.test(filt) : filt === 'none', scheme + ' theme is on (html filter: ' + filt.slice(0, 40) + ')');
    ok((await pg.locator('[data-testid="model-strip"] .as-step').count()) === 7, 'seven steps');
    ok(await vis('model-subs') && (await pg.locator('[data-testid="model-subs"] .pill').count()) === 8, 'sub-tab strip with the eight Scope views (Model viewer added by BIM-100)');
    ok((await pg.locator('[data-testid="model-strip"] .p6i').count()) > 7, 'views carry coloured icons');
    await click('model-s-scope'); ok(await seen('f186'), 'step 1 Scope opens BoQ to zones (F186)');
    await click('model-v-matrix'); ok(await seen('f185'), 'Open Recipe Matrix opens Recipes (F185)');
    ok((await pg.getAttribute('[data-testid="model-sub-matrix"]', 'aria-current')) === 'page', 'the opened view is underlined in the sub-tab strip');
    await click('model-s-zones');
    ok(await pg.isDisabled('[data-testid="model-v-zoneeditor"]') && (await pg.getAttribute('[data-testid="model-v-zoneeditor"]', 'title')) === 'Coming in S3', 'Zone editor (not built) is disabled: Coming in S3');
    await click('model-s-methods'); await click('model-v-continuity');
    ok(await seen('f90-detail-alice-continuity'), 'Continuity check opens PlanLab parity (F90) on its row');
    await click('model-s-fourd'); ok(await seen('f12'), 'step 7 opens 4D in the IFC window (F12)');
    // BIM entries (IFC / BIM 3D board BM11, BIM-100): appended to steps 1, 2 and 7, nothing moved
    await click('model-v-bim4d'); ok(await seen('f187') && (await pg.getAttribute('[data-testid="bim-view-schedule-viewer"]', 'aria-selected')) === 'true' && (await pg.getAttribute('[data-testid="bim-dock-schedule-animation"]', 'aria-selected')) === 'true', 'Model viewer: 4D opens the BIM window on the Schedule Viewer with Schedule Animation');
    await click('model-s-fourd'); await click('model-v-bimlink'); ok((await pg.getAttribute('[data-testid="bim-dock-schedule-editor"]', 'aria-selected')) === 'true', 'Link schedule to elements opens the Schedule Editor dock');
    await click('bim-tab-schedule'); await click('bim-cmd-zone-editor');
    ok(await seen('f185') && /Zone Editor opens in Recipes/.test(await pg.textContent('[data-testid="bim-msg"]')), 'the BIM Schedule tab Zone Editor opens the ALICE zones (BIM-181)');
    await click('model-s-zones');
    ok(await pg.isDisabled('[data-testid="model-v-bimzones"]') && (await pg.getAttribute('[data-testid="model-v-bimzones"]', 'title')) === 'Coming in B2', 'Zones from levels (not built) is disabled with its stage');
    await click('model-s-compare'); await click('model-v-whatif'); ok(await seen('f185'), 'What If opens Recipes again');
    await click('model-s-fourd'); await click('model-v-fourd'); ok(await seen('f12'), 'a second click on the same view reopens its window (token taken at click time)');
    await click('model-s-scope'); await pg.waitForTimeout(800);
    if (SHOT) await pg.screenshot({ path: SHOT + '/model-' + scheme + '.png' });
    await click('hdr-group-analyse'); await click('rb-guided');
    ok(await seen('fuse-strip') && (await pg.locator('[data-testid="fuse-strip"] .as-step').count()) === 4 && !(await vis('model-subs')), 'Guided review draws its four steps (NAV-004); the Model sub-tabs leave');
    if (SHOT) await pg.screenshot({ path: SHOT + '/assure-' + scheme + '.png', clip: { x: 0, y: 0, width: 1528, height: 200 } });
  } catch (e) { ok(false, 'run: ' + e.message.split('\n')[0]); }
  ok(!errors.length, 'no page or console errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
