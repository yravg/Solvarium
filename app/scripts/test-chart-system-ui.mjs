import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const vite = await createServer({ server: { host: '127.0.0.1', port: Number(process.env.CHART_SYSTEM_PORT || 38519), strictPort: true }, logLevel: 'error' });
await vite.listen();
const browser = await chromium.launch();
try {
  const pg = await browser.newPage({ viewport: {width: 1440, height: 900}, reducedMotion: 'reduce' });
  const errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  pg.setDefaultTimeout(5000);
  for (const mode of ['light', 'dark']) {
    await pg.goto(vite.resolvedUrls.local[0] + 'scripts/dash-forms/harness.html?style=classic&mode=' + mode);
    for (const form of ['scurve', 'flow', 'availability', 'probtrend', 'trigger']) {
      const tile = pg.getByTestId('tile-' + form), plot = tile.locator('svg[data-form]'), hit = plot.locator('.dshb-hit[tabindex]');
      await plot.waitFor();
      assert.equal(await plot.getAttribute('role'), 'group', form);
      const tip = tile.getByRole('tooltip');
      await hit.focus(); await hit.press('Home'); await tip.waitFor();
      const first = await tip.innerText();
      assert.ok(first.length > 6 && /\d/.test(first));
      await hit.press('End');
      assert.notEqual(await tip.innerText(), first);
      const box = await plot.boundingBox(), b = await tip.boundingBox();
      assert.ok(b.x >= box.x - 1 && b.x+b.width <= box.x+box.width+1 && b.y+b.height <= box.y+box.height+1, form);
      assert.ok(await plot.locator('.dshb-guide circle').count() > 0);
      await hit.press('Escape'); await tip.waitFor({state:'hidden'});
      await hit.locator('rect').hover(); await tip.waitFor();
      assert.equal(await hit.evaluate(el => getComputedStyle(el).transitionDuration), '0s');
      if (process.env.SHOT_DIR) await tile.screenshot({path: process.env.SHOT_DIR + '/' + form + '-' + mode + '.png'});
      await pg.mouse.move(0,0); await tip.waitFor({state:'hidden'});
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS 5 schedule forms x 2 modes, focus, navigation, pointer, guides, tooltip bounds, Escape and reduced motion');
} finally { await browser.close(); await vite.close(); }
