import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE = process.env.SOLV_URL || 'http://127.0.0.1:4173';
const SHOT_DIR = process.env.SHOT_DIR || '';

async function runViewport(browser, name, viewport) {
  const ctx = await browser.newContext({ viewport, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(BASE + '/demo#tab=home', { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('[data-testid="planner-welcome"]', { timeout: 15000 });

  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/01-welcome-${name}.png` });

  const overflowWelcome = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflowWelcome, true, `${name}: horizontal overflow on welcome`);

  await page.click('[data-testid="planner-role-p6"]');
  await page.waitForSelector('[data-testid="planner-checklist"]', { timeout: 10000 });
  const roleBadgeText = (await page.getByTestId('planner-role-badge').innerText()).trim();
  assert.match(roleBadgeText, /^(Classic Layout|Primavera P6)$/);
  const initProg = await page.textContent('[data-testid="planner-checklist-progress"]');
  assert.ok(initProg.includes('0 of 6 done'), `${name}: expected 0 of 6 done, got ${initProg}`);

  await page.click('[data-testid="planner-step-check-demo"]');
  await page.click('[data-testid="planner-step-check-baseline"]');
  const midProg = await page.textContent('[data-testid="planner-checklist-progress"]');
  assert.ok(midProg.includes('2 of 6 done'), `${name}: expected 2 of 6 done, got ${midProg}`);

  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/02-checklist-${name}.png` });

  await page.reload({ waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('[data-testid="planner-checklist"]', { timeout: 15000 });
  const afterReloadProg = await page.textContent('[data-testid="planner-checklist-progress"]');
  assert.ok(afterReloadProg.includes('2 of 6 done'), `${name}: checklist did not persist after reload: ${afterReloadProg}`);
  const roleBadge = await page.textContent('[data-testid="planner-role-badge"]');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('solv.plannerOnboarding.v1')).role), 'p6');
  assert.equal(roleBadge.trim(), roleBadgeText, `${name}: role did not persist: ${roleBadge}`);

  // UX-005: opening a project yields the dock - it minimizes to the pill the moment a project loads,
  // and the pill brings the checklist straight back.
  await page.click('[data-testid="planner-step-go-demo"]');
  await page.waitForSelector('[data-testid="planner-checklist-pill"]', { timeout: 10000 });
  assert.equal(await page.locator('[data-testid="planner-checklist"]').count(), 0, `${name}: opening a project must minimize the Start-here dock`);
  const yielded = await page.evaluate(() => JSON.parse(localStorage.getItem('solv.plannerOnboarding.v1')));
  assert.equal(yielded.checklistOpen, false, `${name}: yielding a project open must persist checklistOpen=false`);
  assert.equal(yielded.pillHidden, false, `${name}: yielding a project open must not hide the pill`);
  await page.click('[data-testid="planner-checklist-pill"]');
  await page.waitForSelector('[data-testid="planner-checklist"]', { timeout: 10000 });
  const reopened = await page.evaluate(() => JSON.parse(localStorage.getItem('solv.plannerOnboarding.v1')));
  assert.equal(reopened.checklistOpen, true, `${name}: reopening from the pill must persist checklistOpen=true`);

  if (viewport.width >= 1024) {
    await page.click('[data-testid="planner-checklist-hide"]');
    await page.waitForSelector('[data-testid="planner-checklist"]', { state: 'detached', timeout: 5000 });
    assert.equal(await page.locator('[data-testid="planner-checklist-pill"]').count(), 0, `${name}: hiding the checklist must not leave the pill`);
    await page.click('[data-testid="help-link"]');
    await page.click('[data-testid="hdr-help-checklist"]');
    await page.waitForSelector('[data-testid="planner-checklist"]', { timeout: 10000 });
  }

  await page.click('[data-testid="planner-tour-launch-gantt"]');
  await page.waitForSelector('[data-testid="guided-tour-card"]', { timeout: 10000 });
  const step1 = await page.textContent('[data-testid="guided-tour-step-title"]');
  assert.ok(step1.includes('Activity table'), `${name}: unexpected tour step 1: ${step1}`);
  const note1 = await page.textContent('[data-testid="guided-tour-note"]');
  assert.ok(note1.includes('P6 equivalent:'), `${name}: expected P6 note, got ${note1}`);

  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/03-tour-${name}.png` });

  await page.click('[data-testid="guided-tour-next"]');
  await page.click('[data-testid="guided-tour-next"]');
  await page.click('[data-testid="guided-tour-finish"]');
  await page.waitForSelector('[data-testid="guided-tour-card"]', { state: 'detached', timeout: 5000 });

  await page.click('[data-testid="planner-checklist-min"]');
  await page.waitForSelector('[data-testid="planner-checklist-pill"]', { timeout: 5000 });
  assert.equal(await page.locator('[data-testid="planner-checklist"]').count(), 0, `${name}: minimizing should leave only the pill`);
  await page.click('[data-testid="planner-checklist-pill-hide"]');
  await page.waitForSelector('[data-testid="planner-checklist-pill"]', { state: 'detached', timeout: 5000 });
  assert.equal(await page.locator('[data-testid="planner-checklist-pill-hide"]').count(), 0, `${name}: hide button should go with the pill`);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('solv.plannerOnboarding.v1')).pillHidden), true, `${name}: pillHidden should persist`);
  await page.reload({ waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.app-root', { timeout: 15000 });
  assert.equal(await page.locator('[data-testid="planner-checklist-pill"]').count(), 0, `${name}: hidden pill must stay hidden after reload`);
  assert.equal(await page.locator('[data-testid="planner-checklist"]').count(), 0, `${name}: hidden checklist must stay hidden after reload`);
  if (viewport.width >= 1024) {
    await page.click('[data-testid="help-link"]');
    await page.waitForSelector('[data-testid="hdr-help-checklist"]', { timeout: 5000 });
    await page.click('[data-testid="hdr-help-checklist"]');
    await page.waitForSelector('[data-testid="planner-checklist"]', { timeout: 10000 });
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('solv.plannerOnboarding.v1')).pillHidden), false, `${name}: reopening from Help must clear pillHidden`);
  }

  if (viewport.width >= 1024) {
    const favTooltips = await page.evaluate(() => {
      const favs = [...document.querySelectorAll('button.ws-fav')];
      return {
        total: favs.length,
        withTitle: favs.filter(b => (b.getAttribute('title') || '').length > 0).length,
        withP6: favs.filter(b => (b.getAttribute('title') || '').includes('P6:')).length,
        withAria: favs.filter(b => (b.getAttribute('aria-label') || '').length > 0).length,
      };
    });
    assert.ok(favTooltips.total > 0, `${name}: expected fav buttons`);
    assert.equal(favTooltips.withTitle, favTooltips.total, `${name}: every ws-fav button must have title`);
    assert.equal(favTooltips.withAria, favTooltips.total, `${name}: every ws-fav button must have aria-label`);
    assert.ok(favTooltips.withP6 >= 10, `${name}: expected >=10 P6 tooltips on fav rail, got ${favTooltips.withP6}`);

    await page.click('[data-testid="planner-step-go-baseline"]');
    const helpBtn = page.locator('[data-testid^="ws-help-"]').first();
    await helpBtn.waitFor({ state: 'visible', timeout: 10000 });
    await helpBtn.click();
    const helpPop = page.locator('[data-testid^="ws-help-pop-"]').first();
    await helpPop.waitFor({ state: 'visible', timeout: 5000 });
    const helpText = await helpPop.textContent();
    assert.ok(helpText.includes('3 main actions'), `${name}: window help missing 3 main actions`);
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/04-window-help-${name}.png` });
  }

  const overflowEnd = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflowEnd, true, `${name}: horizontal overflow at end`);
  assert.equal(pageErrors.length, 0, `${name}: pageErrors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `${name}: consoleErrors: ${consoleErrors.join('; ')}`);
  await ctx.close();
  console.log(`  ✓ ${name} (${viewport.width}x${viewport.height}) passed: 0 pageerror, 0 console error, 0 overflow`);
}

const browser = await chromium.launch({ headless: true });
try {
  console.log(`planner onboarding UI tests against ${BASE}`);
  await runViewport(browser, 'desktop', { width: 1440, height: 900 });
  await runViewport(browser, 'mobile', { width: 390, height: 844 });
  console.log('✓ planner onboarding UI suite passed');
} finally {
  await browser.close();
}
