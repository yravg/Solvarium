import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { openGeneralSettings, openQuickSettings } from './settings-ui-mode.mjs';

const browser = await chromium.launch({ executablePath: process.env.HOME + '/Applications/Aside.app/Contents/MacOS/Aside' });
try {
  const page = await browser.newPage({ viewport: { width: 2040, height: 939 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('solv.uiMode.v1', 'new');
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true }));
  });
  await page.goto(new URL('/demo#tab=gantt&mode=p6', process.env.UI_URL).href);
  await page.getByTestId('p6-bar').waitFor();
  await page.getByTestId('optimize').waitFor();
  await page.locator('html[data-ws-mode="p6"]').waitFor();
  await page.getByTestId('switcher').click();
  await page.getByTestId('switch-row-DEMO-RIV').getByRole('menuitem').click();
  await page.getByTestId('version-picker-btn').waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [2040, 1920, 1700, 1900, 2000, 2199, 2200]) {
    await page.setViewportSize({ width, height: 939 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const metrics = await page.locator('.gtop .gt-row').first().evaluate(row => {
      const center = id => {
        const rect = row.querySelector('[data-testid="' + id + '"]').getBoundingClientRect();
        return rect.top + rect.height / 2;
      };
      return { delta: Math.abs(center('level-airl') - center('optimize')), overflow: row.scrollWidth - row.clientWidth };
    });
    console.log(width, metrics);
    assert.ok(metrics.delta < 2 && metrics.overflow <= 1);
    if (width === 1920) {
      const quick = await openQuickSettings(page);
      assert.equal(await quick.getByTestId('settings-ui-mode-row').count(), 0);
      const full = await openGeneralSettings(page);
      assert.equal(await full.getByTestId('ui-mode-new').getAttribute('aria-pressed'), 'true');
      await full.getByTestId('settings-back').click();
      await page.getByTestId('p6-bar').waitFor();
    }
    if (width === 2040) {
      await page.getByTestId('optimize').click();
      await page.getByTestId('hdr-menu-optimize-run').waitFor();
      await page.keyboard.press('Escape');
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
