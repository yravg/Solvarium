import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { host: '127.0.0.1', port: Number(process.env.UI_PORT || 38513), strictPort: true } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch();
  const page = await browser.newPage({ reducedMotion: 'reduce', viewport: { width: 1100, height: 1200 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  for (const [style, mode, width] of [['A1', 'light', 460], ['B6', 'dark', 280], ['classic', 'light', 190]]) {
    await page.goto(`${server.resolvedUrls.local[0]}scripts/dash-forms/harness.html?group=F13&style=${style}&mode=${mode}`);
    await page.addStyleTag({ content: `.dshb-chart:has(.dfs-spt,.dfs-kspark) {width:${width}px}` });
    await page.waitForSelector('.dfs-kspark .kp b');
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    for (const form of ['sparktable', 'kpispark']) {
      const chart = page.locator(`[data-testid="tile-${form}"] .dshb-chart`);
      if (process.env.SHOT_DIR) await chart.screenshot({ path: `${process.env.SHOT_DIR}/${style}-${form}.png` });
      const metrics = await chart.evaluate(el => {
        const all = selector => [...el.querySelectorAll(selector)];
        const clipped = all('svg circle.mk').filter(c => {
          const b = c.getBoundingClientRect(), a = c.ownerSVGElement.getBoundingClientRect();
          return b.left < a.left - .1 || b.right > a.right + .1 || b.top < a.top - .1 || b.bottom > a.bottom + .1;
        }).length;
        const bounds = el.getBoundingClientRect();
        const numeric = all('tbody .num, .kp b, .kp small');
        const hidden = numeric.filter(e => {
          const b = e.getBoundingClientRect();
          return e.scrollWidth > e.clientWidth + 1 || b.left < bounds.left - 1 || b.right > bounds.right + 1 || b.bottom > bounds.bottom + 1;
        }).map(e => e.innerText);
        const aligned = numeric.every(e => getComputedStyle(e).fontVariantNumeric.includes('tabular-nums'));
        const deltas = all('.kp small').map(e => e.innerText);
        const labelled = all('svg').every(e => e.getAttribute('role') === 'img' && /\d/.test(e.getAttribute('aria-label')));
        return { hidden, aligned, deltas, labelled, overflow: [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight], clipped,
          numbers: all('tbody .num, .kp b').map(e => e.innerText), trends: all('svg circle.mk').length };
      });
      assert.deepEqual(metrics.hidden, []);
      assert.deepEqual(metrics.overflow, [0, 0]);
      assert.equal(metrics.clipped, 0);
      assert.ok(metrics.aligned && metrics.labelled);
      if (form === 'sparktable') {
        assert.deepEqual(metrics.numbers.slice(0, 3), ['101 £k', '22.5', '13.5']);
        assert.equal(metrics.trends * 3, metrics.numbers.length);
        assert.equal(await chart.getByRole('columnheader').count(), 5);
        await chart.getByRole('button', { name: 'Set-up & enabling' }).click();
      } else {
        assert.deepEqual(metrics.numbers, width === 190 ? ['0.94'] : ['0.94', '1.02']);
        assert.deepEqual(metrics.deltas, width === 190 ? ['▼ −0.01'] : ['▼ −0.01', '▲ +0.01']);
        assert.equal(metrics.trends, metrics.numbers.length);
      }
      console.log(style, form, width, metrics.trends, 'trends, values and endpoints visible');
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
