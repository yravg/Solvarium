import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = (process.env.UI_URL || 'http://127.0.0.1:33074/demo').replace(/\/$/, '');
const browser = await chromium.launch();
const stats = (pill) => pill.evaluate((button) => {
  const label = button.querySelector('[data-testid="switcher-name"]');
  const caret = button.querySelector(':scope > svg').getBoundingClientRect();
  const box = button.getBoundingClientRect();
  const measure = document.createElement('canvas').getContext('2d');
  measure.font = getComputedStyle(label).font;
  const prefixWidth = measure.measureText([...label.textContent].slice(0, 10).join('') + '…').width;
  return {
    width: box.width,
    label: label.textContent,
    labelWidth: label.clientWidth,
    prefixWidth,
    contentWidth: label.scrollWidth,
    ellipsis: getComputedStyle(label).textOverflow,
    caretVisible: caret.width >= 12 && caret.left >= box.left && caret.right <= box.right,
    title: button.title,
    accessibleName: button.getAttribute('aria-label'),
  };
});

try {
  for (const ui of ['old', 'new']) {
    const ctx = await browser.newContext({ viewport: { width: 1520, height: 939 } });
    await ctx.addInitScript((value) => {
      localStorage.setItem('solv.uiMode.v1', value);
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true }));
    }, ui);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const pill = page.getByTestId('switcher');
    const project = async (code) => {
      await page.getByTestId('switcher-name').filter({ hasText: code }).waitFor();
      await page.getByRole('row').first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      return stats(pill);
    };
    await page.goto(`${base}?r=0#p=SP-ROAD-5&v=Update+1&tab=gantt${process.env.DEMO_MODE === 'p6' ? '&mode=p6' : ''}`);
    const short = await project('SP-ROAD-5');
    await pill.click();
    await page.getByTestId('switch-row-DEMO-MEUPREDIO').getByRole('menuitem').click();
    const long = await project('DEMO-MEUPREDIO');
    assert.equal(short.width, 192);
    assert.equal(long.width, short.width);
    assert.equal(short.label, 'SP-ROAD-5');
    assert.ok(short.contentWidth <= short.labelWidth, JSON.stringify(short));
    assert.equal(long.label, 'DEMO-MEUPREDIO');
    assert.ok(long.contentWidth > long.labelWidth && long.ellipsis === 'ellipsis', JSON.stringify(long));
    assert.ok(long.labelWidth >= long.prefixWidth, JSON.stringify(long));
    assert.ok(long.caretVisible && short.caretVisible);
    assert.match(long.title, /DEMO-MEUPREDIO.*Update 1/);
    assert.equal(long.accessibleName, long.title);
    assert.equal(await page.getByTestId('version-picker-btn').isVisible(), true);
    await pill.click();
    await page.getByTestId('switch-menu').waitFor();
    await page.keyboard.press('Escape');
    await page.getByTestId('switch-menu').waitFor({ state: 'hidden' });
    assert.equal(await pill.getAttribute('aria-expanded'), 'false');
    assert.deepEqual(errors, []);
    if (process.env.SHOT_FILE && ui === 'new') {
      await page.locator('.cps-switcher-box').screenshot({ path: process.env.SHOT_FILE });
    }
    await page.setViewportSize({ width: 1024, height: 768 });
    const compact = await stats(pill);
    assert.ok(compact.width <= 192 && compact.labelWidth >= 20 && compact.caretVisible, JSON.stringify(compact));
    await pill.click();
    await page.getByTestId('switch-menu').waitFor();
    console.log(`PASS ${ui}: both projects use ${short.width}px; long label ellipsizes; menu and version picker available`);
    await ctx.close();
  }
} finally {
  await browser.close();
}
