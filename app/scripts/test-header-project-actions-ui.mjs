import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.UI_URL || 'http://localhost:33057';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 2040, height: 939 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true, checklistDismissed: true }));
    localStorage.removeItem('airl.hdrRightCollapsed');
  });
  await page.goto(new URL('/demo#tab=gantt&mode=p6', base).href);
  const id = key => page.getByTestId(key);
  await id('p6-bar').waitFor();
  await id('switcher').click();
  await id('switch-row-DEMO-RIV').getByRole('menuitem').click();
  await id('version-picker-btn').waitFor();
  await page.locator('[data-screen="F07"] [role="row"] [data-gt-table][data-aid]').first().waitFor();
  const toggle = id('hdr-right-toggle');
  const tools = id('hdr-right-extras');
  const grouped = ['hdr-whatsnew-btn', 'hdr-screen-fid', 'help-link'];
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  for (const key of grouped) await tools.getByTestId(key).waitFor();
  assert.equal(await toggle.getAttribute('aria-controls'), 'hdr-right-extras');
  await toggle.click();
  for (const key of grouped) await id(key).waitFor({ state: 'hidden' });
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await id('project-header-actions').waitFor();
  await toggle.click();
  for (const key of grouped) await id(key).waitFor();
  await id('help-link').click();
  await id('hdr-help-menu').getByRole('menuitem', { name: /How-to Center/ }).waitFor();
  await page.keyboard.press('Escape');
  await id('hdr-help-menu').waitFor({ state: 'hidden' });
  await id('hdr-screen-fid').click();
  await id('ws-win-F220').waitFor();
  await id('ws-close-F220').click();
  await id('hdr-whatsnew-btn').click();
  await id('ws-win-F102').waitFor();
  await id('ws-close-F102').click();

  const actions = async () => {
    const group = id('project-header-actions');
    for (const name of ['Project properties', 'Save current version', 'Export to P6']) {
      const button = group.getByRole('button', { name, exact: true });
      await button.waitFor();
      const hit = await button.evaluate(el => {
        const r = el.getBoundingClientRect();
        const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { ok: r.left >= 0 && r.right <= innerWidth && el.contains(target), x: r.x, y: r.y, target: target?.outerHTML.slice(0, 400) };
      });
      assert.equal(hit.ok, true, `${name} should be on-screen and reachable: ${JSON.stringify(hit)}`);
    }
    await id('project-header-props').click();
    const properties = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Version properties' }) });
    await properties.getByRole('button', { name: 'Cancel' }).click();
    await properties.waitFor({ state: 'hidden' });
    await id('project-header-export').click();
    await id('xer-export-version').waitFor();
    assert.match(await id('xer-export-version').locator('option:checked').textContent(), /Update 1/);
    await id('xer-export-cancel').click();
    await id('xer-export-dialog').waitFor({ state: 'hidden' });
  };

  await actions();
  if (new URL(base).hostname === '127.0.0.1') {
    const changed = await page.evaluate(() => {
      const app = window.__wsApp, { cutoff, project } = app.projActive();
      const copy = structuredClone(app.project);
      const activity = copy.activities.find(row => row.dur > 0);
      activity.dur += 1;
      app.wsCommit(copy, 'Header save test');
      return { id: cutoff.id, row: activity.id, duration: activity.dur, versions: project.cutoffs.length };
    });
    await id('project-header-save').click();
    await page.waitForFunction(() => !window.__wsApp.wsDirty());
    const saved = await page.evaluate(async expected => {
      const app = window.__wsApp, { cutoff, project } = app.projActive();
      const version = await app.projApi.loadVersion(cutoff.id);
      return { id: cutoff.id, row: expected.row, duration: version.project.activities.find(row => row.id === expected.row).dur, versions: project.cutoffs.length };
    }, changed);
    assert.deepEqual(saved, changed, 'Save updates the active version without creating a new version');
  }
  if (process.env.MENU_PROOF) await page.locator('.gt-row').screenshot({ path: process.env.MENU_PROOF });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('group', { name: 'Chrome / Ribbon Style' }).getByRole('button', { name: 'Modern' }).click();
  await actions();
  for (const key of grouped) {
    const reachable = await id(key).evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    assert.equal(reachable, true, key + ' remains reachable at 1440px');
  }
  await toggle.click();
  for (const key of grouped) await id(key).waitFor({ state: 'hidden' });
  for (const mode of ['spider', 'solvarium']) {
    await page.getByRole('button', { name: /^Mode:/ }).click();
    await id('mode-' + mode).click();
    await page.locator(`html[data-ws-mode="${mode}"]`).waitFor({ state: 'attached' });
    await actions();
  }
  await id('simple-switch-simple').click();
  await id('simple-real').waitFor();
  await actions();
  assert.deepEqual(errors, []);
  console.log('PASS: toolbar group hides and restores updates, screen guide and help; project actions reachable and dialogs verified in Classic, Modern, Spider, Solvarium and Simple.');
} finally {
  await browser.close();
}
