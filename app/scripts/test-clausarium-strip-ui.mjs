// Item 149 Playwright E2E: Clausarium-style 1-project ViewTabs strip, top-left Real/Demo Switcher,
// Version Dropdown & Right-Click Menu, and 2-Browser-Tab Isolation (Modern + Classic/P6).
// Usage: UI_URL=http://127.0.0.1:4173 node scripts/test-clausarium-strip-ui.mjs
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { chromium } from 'playwright';

const BASE = (process.env.UI_URL || 'http://127.0.0.1:4173/demo').replace(/\/$/, '');
let fails = 0;
const ok = (cond, msg) => {
  console.log((cond ? '  PASS ' : '  FAIL ') + msg);
  if (!cond) fails++;
};

const browser = await chromium.launch();

try {
  const ctx = await browser.newContext({ viewport: { width: 1790, height: 1000 } });
  const pageErrors = [];
  const trackErrors = (p, label) => {
    p.on('pageerror', e => pageErrors.push(label + ': ' + e.message));
  };

  // --- 1. Boot Tab 1 and create 2 real projects (PRJ-A with 2 versions, PRJ-B) via Projects UI ---
  const tab1 = await ctx.newPage();
  trackErrors(tab1, 'tab1');
  await seedReturningPlanner(ctx);
  await tab1.goto(BASE + '#tab=projects');
  await tab1.waitForSelector('.gtop', { timeout: 20000 });
  await tab1.waitForTimeout(800);
  if (!(await tab1.locator('[data-testid="projects-start-blank"]').isVisible().catch(() => false))) {
    await tab1.click('[data-testid="switcher"]');
    await tab1.waitForSelector('[data-testid="switch-home"]', { timeout: 5000 });
    await tab1.click('[data-testid="switch-home"]');
    await tab1.waitForSelector('[data-testid="projects-start-blank"]', { timeout: 10000 });
  }

  // Create Project A (Blank project) and create Update 2 so it has 2 versions
  await tab1.click('[data-testid="projects-start-blank"]');
  await tab1.waitForSelector('[data-testid="version-picker-btn"]', { timeout: 15000 });
  await tab1.waitForTimeout(600);
  const projACode = await tab1.evaluate(() => {
    const raw = localStorage.getItem('airl.projects.v1');
    const data = raw ? JSON.parse(raw) : null;
    return data && data.projects && data.projects[0] ? data.projects[0].code : null;
  });
  ok(!!projACode, 'Project A created in localStorage (' + projACode + ')');

  // Open Version dropdown and create Update 2
  await tab1.click('[data-testid="version-picker-btn"]');
  await tab1.waitForSelector('[data-testid="version-menu"]', { timeout: 5000 });
  const verCountBefore = await tab1.locator('[data-testid^="ver-row-"]').count();
  ok(verCountBefore === 1, 'Version dropdown initially lists 1 version for active project');
  await tab1.getByTestId('picker-new-update').click();
  await tab1.getByTestId('new-update-label').fill('Update 2');
  await tab1.getByTestId('new-update-submit').click();

  // Verify Version dropdown now lists 2 versions (Update 1 and Update 2) and Compare with Baseline (U08)
  await tab1.click('[data-testid="version-picker-btn"]');
  await tab1.waitForSelector('[data-testid="version-menu"]', { timeout: 5000 });
  const verCountAfter = await tab1.locator('[data-testid^="ver-row-"]').count();
  ok(verCountAfter === 2, 'Version dropdown lists 2 versions after New update');
  ok(await tab1.locator('[data-testid="ver-compare-u08"]').isVisible(), 'Version dropdown offers Compare with Baseline (U08)');
  const verNewTabBtns = await tab1.locator('[data-testid^="ver-newtab-"]').count();
  ok(verNewTabBtns === 2, 'Every version row offers Open version in new browser tab');
  await tab1.keyboard.press('Escape');

  // Verify right-click context menu on top-left switcher pill
  await tab1.click('[data-testid="switcher"]', { button: 'right' });
  await tab1.waitForSelector('[data-testid="switcher-context"]', { timeout: 5000 });
  ok(await tab1.locator('[data-testid="pill-switch-version"]').isVisible(), 'Context menu offers Switch version…');
  ok(await tab1.locator('[data-testid="pill-open-ver-newtab"]').isVisible(), 'Context menu offers Open version in new browser tab');
  ok(await tab1.locator('[data-testid="pill-compare-u08"]').isVisible(), 'Context menu offers Compare with Baseline (U08)');
  await tab1.keyboard.press('Escape');

  // --- 2. Verify Top-Left Real/Demo Switcher separation ---
  await tab1.click('[data-testid="switcher"]');
  await tab1.waitForSelector('[data-testid="switch-menu"]', { timeout: 5000 });
  ok(await tab1.locator('[data-testid="switch-group-real"]').isVisible(), 'Switcher shows Real Projects group');
  ok(await tab1.locator('[data-testid="switch-group-demo"]').isVisible(), 'Switcher shows Demo Projects group');
  ok(await tab1.locator('[data-testid="switch-newtab-DEMO-RIV"]').isVisible(), 'Demo row has explicit Open in new browser tab button');
  ok(await tab1.locator('[data-testid="switch-home"]').isVisible(), 'Switcher footer has View all projects');
  ok(await tab1.locator('[data-testid="switch-home-newtab"]').isVisible(), 'Switcher footer has Open projects in new browser tab');

  // --- 3. Verify 1-Project Multi-Tab View Strip (zero cross-project switching) ---
  await tab1.keyboard.press('Escape');
  await tab1.waitForSelector('[data-testid="wq-viewtabs"]', { timeout: 5000 });
  ok(await tab1.locator('[data-testid="wq-doctabs"]').count() === 0, 'Old cross-project DocTabs is gone');
  ok(await tab1.locator('[data-testid="wq-bc-project"]').count() === 0, 'Old sub-menubar wq-bc-project switcher is gone');

  // Add multiple views via + picker (Risk Analysis + F217 Schedule Chat)
  await tab1.click('[data-testid="wq-vtab-add"]');
  await tab1.waitForSelector('[data-testid="wq-vtab-picker"]', { timeout: 5000 });
  await tab1.fill('[data-testid="wq-vtab-search"]', 'Risk');
  await tab1.click('[data-testid="wq-vtab-pick-risk"]');
  await tab1.waitForSelector('[data-testid="wq-vtab-risk"]', { timeout: 5000 });

  await tab1.click('[data-testid="wq-vtab-add"]');
  await tab1.click('[data-testid="wq-vtab-cat-ai"]');
  await tab1.click('[data-testid="wq-vtab-pick-F217"]');
  await tab1.waitForSelector('[data-testid="wq-vtab-F217"]', { timeout: 5000 });

  const tabCount1 = await tab1.locator('[data-testid^="wq-vtab-"][role="tab"]').count();
  ok(tabCount1 >= 3, 'Opening Risk + F217 adds tabs to 1-project ViewTabs strip (count=' + tabCount1 + ')');

  // Dedupe: picking Risk again does not duplicate
  await tab1.click('[data-testid="wq-vtab-add"]');
  await tab1.click('[data-testid="wq-vtab-pick-risk"]');
  const tabCountAfterDedupe = await tab1.locator('[data-testid^="wq-vtab-"][role="tab"]').count();
  ok(tabCountAfterDedupe === tabCount1, 'Picking an already-open view dedupes instead of duplicating');

  // Middle-click closes F217 tab
  await tab1.click('[data-testid="wq-vtab-F217"]', { button: 'middle' });
  await tab1.waitForTimeout(200);
  ok(await tab1.locator('[data-testid="wq-vtab-F217"]').count() === 0, 'Middle-click closes view tab');

  // --- 4. Real 2-Browser-Tab Isolation (Pop out DEMO-RIV into Tab 2, reload BOTH tabs) ---
  await tab1.click('[data-testid="switcher"]');
  await tab1.waitForSelector('[data-testid="switch-newtab-DEMO-RIV"]', { timeout: 5000 });
  const [tab2] = await Promise.all([
    ctx.waitForEvent('page'),
    tab1.click('[data-testid="switch-newtab-DEMO-RIV"]'),
  ]);
  trackErrors(tab2, 'tab2');
  await tab2.waitForLoadState('domcontentloaded');
  await tab2.waitForSelector('[data-testid="switcher"]', { timeout: 20000 });
  await tab2.waitForTimeout(1500);

  const tab2Kind = await tab2.getAttribute('[data-testid="switcher"]', 'data-project-kind');
  const tab2Name = await tab2.locator('[data-testid="switcher-name"]').innerText();
  ok(tab2Kind === 'demo', 'Tab 2 opened Demo project with data-project-kind="demo" (got ' + tab2Kind + ')');
  ok(/DEMO-RIV/i.test(tab2Name), 'Tab 2 active project is DEMO-RIV (got ' + tab2Name + ')');

  // Open Resources & Cost (timecost) in Tab 2 so Tab 2 has distinct open view tabs from Tab 1
  await tab2.click('[data-testid="wq-vtab-add"]');
  await tab2.click('[data-testid="wq-vtab-pick-timecost"]');
  await tab2.waitForSelector('[data-testid="wq-vtab-timecost"]', { timeout: 5000 });

  // Reload BOTH Tab 1 and Tab 2 and verify ZERO clobbering!
  await tab1.reload();
  await tab1.waitForSelector('[data-testid="switcher-name"]', { timeout: 20000 });
  await tab1.waitForTimeout(1200);
  const tab1AfterReload = await tab1.locator('[data-testid="switcher-name"]').innerText();
  const tab1HasRisk = await tab1.locator('[data-testid="wq-vtab-risk"]').count() === 1;
  const tab1NoTimecost = await tab1.locator('[data-testid="wq-vtab-timecost"]').count() === 0;
  ok(tab1AfterReload.includes(projACode), 'Reloading Tab 1 restores Project A (' + tab1AfterReload + '), NOT clobbered by Tab 2');
  ok(tab1HasRisk && tab1NoTimecost, 'Reloading Tab 1 restores Tab 1 exact view tabs (risk=yes, timecost=no)');

  await tab2.reload();
  await tab2.waitForSelector('[data-testid="switcher-name"]', { timeout: 20000 });
  await tab2.waitForTimeout(1200);
  const tab2AfterReload = await tab2.locator('[data-testid="switcher-name"]').innerText();
  const tab2HasTimecost = await tab2.locator('[data-testid="wq-vtab-timecost"]').count() === 1;
  const tab2NoRisk = await tab2.locator('[data-testid="wq-vtab-risk"]').count() === 0;
  ok(/DEMO-RIV/i.test(tab2AfterReload), 'Reloading Tab 2 restores DEMO-RIV (' + tab2AfterReload + ')');
  ok(tab2HasTimecost && tab2NoRisk, 'Reloading Tab 2 restores Tab 2 exact view tabs (timecost=yes, risk=no)');

  // --- 5. Viewport overflow & Classic/P6 mode checks (1790x1000 and 1280x800) ---
  for (const [w, h] of [[1790, 1000], [1280, 800]]) {
    await tab1.setViewportSize({ width: w, height: h });
    await tab1.waitForTimeout(250);
    const ovModern = await tab1.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    ok(ovModern.sw <= ovModern.iw + 2, `Modern ${w}x${h}: 0 horizontal overflow (sw=${ovModern.sw} <= iw=${ovModern.iw})`);
  }

  // Switch to Classic/P6 mode via URL #mode=p6 and verify switcher + ViewTabs + 0 overflow
  await tab1.goto(BASE + '#p=' + encodeURIComponent(projACode) + '&tab=gantt&mode=p6');
  await tab1.waitForSelector('[data-testid="p6-bar"]', { timeout: 15000 });
  await tab1.waitForSelector('[data-testid="wq-viewtabs"]', { timeout: 10000 });
  ok(await tab1.locator('[data-testid="switcher"]').isVisible(), 'Classic/P6 mode renders top-left Real/Demo Switcher');
  ok(await tab1.locator('[data-testid="wq-viewtabs"]').isVisible(), 'Classic/P6 mode renders 1-project ViewTabs strip');
  for (const [w, h] of [[1790, 1000], [1280, 800]]) {
    await tab1.setViewportSize({ width: w, height: h });
    await tab1.waitForTimeout(250);
    const ovP6 = await tab1.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    ok(ovP6.sw <= ovP6.iw + 2, `Classic/P6 ${w}x${h}: 0 horizontal overflow (sw=${ovP6.sw} <= iw=${ovP6.iw})`);
  }

  ok(pageErrors.length === 0, '0 page errors across both browser tabs (' + pageErrors.join('; ') + ')');
  await ctx.close();
} finally {
  await browser.close();
}

console.log(fails ? `FAILED (${fails} failures)` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
