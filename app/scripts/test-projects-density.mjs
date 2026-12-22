import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1520, height: 939 }, reducedMotion: 'reduce' });
  await page.route('**/api/**', route => route.fulfill({ status: 404, body: '' }));
  await page.goto(`${process.env.UI_URL || 'http://localhost:33033'}/#tab=projects&mode=p6`);
  const by = id => page.getByTestId('home-' + id);
  await by('search').waitFor();
  await page.getByTestId('planner-welcome-dismiss').click();
  await page.getByTestId('planner-checklist-min').click();
  for (const width of [1520, 1024, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 939 });
    for (const [shelf, view] of [['all', 'list'], ['demos', 'grid']]) {
      await by('shelf-' + shelf).click({ timeout: 3000 });
      await by('view-' + view).click();
      await page.locator('.pj-a1').evaluate(el => { for(let n=el;n;n=n.parentElement)n.scrollTop=0; });
      await page.locator('.pj-a1').evaluate(el => Promise.all(el.getAnimations({ subtree: true }).filter(a => Number.isFinite(a.effect.getTiming().iterations)).map(a => a.finished.catch(() => {}))));
      const metrics = await page.locator('.pj-a1').evaluate(el => {
        const box = sel => el.querySelector(sel).getBoundingClientRect();
        return { overflow: el.scrollWidth - el.clientWidth, height: Math.round(box('.yr-files').height),
          inset: Math.round(box('.yr-app-shell__field').left - box('.pj-main').left),
          folder: Math.round(box('.yr-files__dir').height), first: Math.round(box('.yr-files__dir').top),
          search: Math.round(box('.yr-app-shell__field').top), width: Math.round(box('.pj-main').width) };
      });
      assert.equal(metrics.overflow, 0);
      assert.equal(metrics.inset, 0);
      assert.ok(metrics.folder <= 52 && metrics.width > width / 2);
      assert.equal(await by('view-' + view).getAttribute('aria-pressed'), 'true');
      if (view === 'list') {
        const rows = await page.locator('.pj-main tbody tr').evaluateAll(nodes => nodes.map(n => n.offsetHeight));
        console.log('rows', rows.length, Math.max(...rows));
        assert.ok(rows.length > 0 && Math.max(...rows) < (width === 390 ? 280 : 52));
      }
      console.log(width, shelf, JSON.stringify(metrics));
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${width}-${view}.png` });
    }
  }
  await by('search').fill('zzzz-no-such-library-project');
  await page.locator('.pj-main .yr-files__none').first().waitFor({ timeout: 3000 });
  await by('search').fill('');
  await page.locator('.pj-main .yr-files__dir').first().click();
  await page.locator('[data-testid^="demo-file-"]').first().waitFor({ timeout: 3000 });
} finally { await browser.close(); }
