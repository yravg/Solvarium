import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.UI_URL || 'http://127.0.0.1:33057';
const browser = await chromium.launch();
const url = new URL('/demo#tab=gantt&mode=p6', base).href;
const parts = ['ws-fav-star-tab', 'rb-menus-btn', 'rb-menus-hide', 'nav-mode', 'hdr-layouts-open', 'ws-layout-chip', 'rb-controls'];
try {
  const old = await browser.newPage();
  await old.goto(url);
  await old.getByTestId('p6-bar').waitFor();
  assert.equal(await old.getByTestId('workspace-controls').count(), 0, 'Old UI Classic menubar remains unchanged');
  await old.close();
  const page = await browser.newPage({ viewport: { width: 2040, height: 939 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('solv.uiMode.v1', 'new');
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true, checklistDismissed: true }));
  });
  await page.goto(url);
  const id = key => page.getByTestId(key);
  const deck = id('workspace-controls');
  const expectFit = async key => {
    const el = id(key);
    await el.waitFor();
    const hit = await el.evaluate(node => {
      const r = node.getBoundingClientRect();
      const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { ok: r.left >= 0 && r.right <= innerWidth && node.contains(target), x: r.x, y: r.y, right: r.right, target: target?.outerHTML.slice(0, 240) };
    });
    assert.equal(hit.ok, true, key + ' is visible and reachable: ' + JSON.stringify(hit));
  };
  await id('p6-bar').waitFor();
  await deck.waitFor();
  await page.locator('[data-screen="F07"] [role="row"] [data-gt-table][data-aid]').first().waitFor();
  for (const key of parts) await expectFit(key);
  const controls = id('ws-deck-toggle');
  await controls.click();
  assert.equal(await controls.getAttribute('aria-expanded'), 'false');
  for (const key of parts) await id(key).waitFor({ state: 'hidden' });
  await page.reload();
  await controls.waitFor();
  assert.equal(await controls.getAttribute('aria-expanded'), 'false', 'collapsed state persists');
  await controls.click();
  await id('rb-menus-hide').click();
  await id('rb-menus-btn').waitFor({ state: 'hidden' });
  await id('rb-menus-show').click();
  await id('rb-menus-btn').click();
  await id('rb-menus-menu').getByRole('menuitem').first().waitFor();
  await page.keyboard.press('Escape');
  await id('rb-menus-menu').waitFor({ state: 'hidden' });
  assert.equal(await id('rb-menus-btn').evaluate(el => el === document.activeElement), true);

  const star = id('ws-fav-star-tab');
  const wasStarred = await star.getAttribute('aria-pressed');
  await star.click();
  assert.notEqual(await star.getAttribute('aria-pressed'), wasStarred);
  await star.click();
  assert.equal(await star.getAttribute('aria-pressed'), wasStarred);

  const picker = id('hdr-layouts-open');
  assert.equal(await id('hdr-layout-word').count(), 0);
  assert.equal(await id('hdr-layouts-next').count(), 0);
  assert.equal(await id('ws-layout-chip').textContent(), '');
  await picker.focus();
  await page.keyboard.press('ArrowDown');
  const menu = id('hdr-layouts-menu');
  await menu.waitFor();
  const selected = menu.getByRole('menuitemradio', { checked: true });
  assert.equal(await selected.count(), 1);
  assert.equal(await selected.evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('ArrowDown');
  assert.equal(await id('hdr-preset-planner').evaluate(el => el === document.activeElement), true);
  await page.keyboard.press('Enter');
  await menu.waitFor({ state: 'hidden' });
  assert.match(await picker.textContent(), /Planner/);
  await id('ws-layout-chip').click();
  await id('ws-layout-sync-status').waitFor();
  assert.match(await id('ws-layout-sync-status').textContent(), /browser/i);
  await page.keyboard.press('Escape');
  await id('ws-layout-menu').waitFor({ state: 'hidden' });

  await page.setViewportSize({ width: 1440, height: 900 });
  for (const key of parts) await expectFit(key);
  await picker.click();
  await menu.waitFor();
  await menu.evaluate(async el => { await Promise.all(el.getAnimations().map(animation => animation.finished)); });
  assert.equal(await menu.evaluate(el => getComputedStyle(el).backgroundColor), await menu.evaluate(el => {
    const swatch = document.createElement('span');
    swatch.style.backgroundColor = 'var(--panel)';
    el.append(swatch);
    const color = getComputedStyle(swatch).backgroundColor;
    swatch.remove();
    return color;
  }));
  const box = await menu.boundingBox();
  assert.ok(box.x >= 8 && box.x + box.width <= 1432);
  if (process.env.DECK_PROOF) await page.screenshot({ path: process.env.DECK_PROOF, clip: { x: Math.max(0, box.x - 185), y: 0, width: Math.min(620, 1440 - Math.max(0, box.x - 140)), height: Math.min(860, box.y + box.height + 8) } });
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await picker.evaluate(el => el === document.activeElement), true);
  const spider = new URL(url);
  spider.hash = 'tab=gantt&mode=spider';
  await page.goto(spider.href);
  await page.locator('html[data-ws-mode="spider"]').waitFor({ state: 'attached' });
  await deck.waitFor();
  for (const key of parts) await expectFit(key);
  assert.deepEqual(errors, []);
  console.log('PASS: New UI restores Classic and Spider controls; collapse persists, menu hide/show, keyboard layouts, favourites, browser sync status, and 1440px reachability; Old UI unchanged.');
} finally {
  await browser.close();
}
