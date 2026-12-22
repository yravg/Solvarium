import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1790, height: 939 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', route => route.fulfill({ status: 404, body: '' }));
  await page.goto(`${process.env.UI_URL || 'http://localhost:33033'}/#tab=projects&mode=p6`);
  const by = id => page.getByTestId('home-' + id);
  await by('search').waitFor();
  await page.getByTestId('planner-welcome-dismiss').click();
  await page.getByTestId('planner-checklist-min').click();
  await by('view-list').click();
  const root = page.locator('.pj-a1');
  assert.ok(await root.locator('.pj-main tbody tr').count() > 10);
  for (const [width, height] of [[1790,939], [1280,600], [1024,768], [390,844]]) {
    await page.setViewportSize({ width, height });
    await root.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).filter(a => Number.isFinite(a.effect.getTiming().iterations)).map(a => a.finished.catch(() => {}))));
    const measure = offset => root.evaluate((el, y) => {
      el.scrollTop = y;
      const top = el.getBoundingClientRect().top;
      return ['.pj-main', '.pj-shelves', '.pj-side'].map(sel => {
        const pane = el.querySelector(sel);
        const rect = pane.getBoundingClientRect();
        return [Math.round(rect.top - top), Math.round(rect.bottom - top), el.clientHeight, getComputedStyle(pane).position, pane.scrollHeight - pane.clientHeight];
      });
    }, offset);
    const before = await measure(250);
    const after = await measure(450);
    if (width === 1280) {
      for (const pane of ['.pj-side', '.pj-shelves']) {
        assert.ok(await root.locator(pane).evaluate(el => { el.scrollTop = el.scrollHeight; return el.scrollTop > 0; }));
      }
      assert.equal(await root.evaluate(el => el.scrollTop), 450);
    }
    assert.ok(await root.evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth + 2));
    if (width > 760) assert.ok(after[0][0] < before[0][0]);
    for (const i of [1, 2]) {
      if (width > (i === 1 ? 760 : 1180)) {
        assert.equal(after[i][0], before[i][0]);
        assert.ok(after[i][0] >= 0 && after[i][1] <= after[i][2]);
      } else assert.notEqual(after[i][3], 'sticky');
    }
    if (width === 1790 && process.env.SHOT_DIR) await root.screenshot({ path: `${process.env.SHOT_DIR}/projects.png` });
  }
  assert.deepEqual(errors, []);
  console.log('Projects scroll checks passed');
} finally { await browser.close(); }
