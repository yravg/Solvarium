import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { progressed } from './test-parity-msp-progress.mjs';

const server = await preview({ preview: { host: '127.0.0.1', port: 43751, strictPort: true } });
const browser = await chromium.launch({ executablePath: homedir() + '/Applications/Aside.app/Contents/MacOS/Aside' });
const errors = [];
const expected = [
  ['1.1', '02-Feb-26', '06-Feb-26'],
  ['1.2', '09-Feb-26', '18-Feb-26'],
];
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const p = await browser.newPage({ viewport: { width, height } });
    p.setDefaultTimeout(9000);
    const by = (id) => p.getByTestId(id);
    p.on('pageerror', (e) => errors.push(e.stack));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await p.addInitScript(
      () =>
        (localStorage['solv.plannerOnboarding.v1'] = JSON.stringify({ welcomeDismissed: true, checklistOpen: false })),
    );
    try {
      await p.goto('http://127.0.0.1:43751/demo?r=16', { waitUntil: 'networkidle' });
      await by('ws-win-F16')
        .locator('input[type=file]')
        .first()
        .setInputFiles({ name: 'progress.xml', mimeType: 'application/xml', buffer: Buffer.from(progressed) });
      await by('mm-import').click();
      await by('f16-open-gantt').click();
      await by('gt-row-1.2').waitFor({ state: 'attached' });
      if (await by('ws-close-F16').isVisible()) await by('ws-close-F16').click();
      for (const mode of ['recorded', 'recalculated']) {
        const button = by('calc-mode-' + mode);
        await button.click();
        await p.locator('[data-testid="calc-mode-' + mode + '"][aria-pressed=true]').waitFor();
        for (const [id, s, f] of expected) {
          const grid = by('gt-row-' + id);
          assert.equal(await grid.getByTestId('gt-cell-sd').textContent(), s);
          assert.equal(await grid.getByTestId('gt-cell-fd').textContent(), f);
        }
      }
      assert.match(await by('calc-recorded-delta').innerText(), /Matches/i);
      await p.keyboard.press('F9');
      for (const [id, s, f] of expected) {
        const row = by('f10-dg-row-' + id);
        await row.waitFor();
        assert.deepEqual((await row.locator('td').allTextContents()).slice(3, 5), [s, f]);
        await row.locator('td').last().scrollIntoViewIfNeeded();
        assert.ok(
          await row.evaluate((tr) => {
            const cells = Array.from(tr.cells, (c) => c.getBoundingClientRect());
            return (
              cells.every((r, i) => r.width > 0 && (!i || cells[i - 1].right <= r.left + 0.5)) &&
              cells.at(-1).right <= innerWidth + 1 &&
              document.documentElement.scrollWidth <= innerWidth
            );
          }),
        );
      }
      const bounds = await p
        .locator('[data-testid^="f10-dg-row-"]')
        .evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().toJSON()));
      assert.equal(bounds.length, 2);
      assert.ok(bounds[0].bottom <= bounds[1].top + 0.5);
      await p.keyboard.press('Escape');
      await p.evaluate(() => (location.hash = 'tab=data'));
      await by('data-preset-p6').click();
      for (const [key, value] of [
        ['as-1.1', '2026-02-02'],
        ['af-1.1', '2026-02-06'],
        ['as-1.2', '2026-02-09'],
        ['pct-1.2', '50'],
        ['rem-1.2', '4'],
      ]) {
        const cell = by('p6-' + key);
        await cell.waitFor();
        assert.equal((await cell.evaluate((e) => e.value ?? e.textContent)).replace('%', ''), value);
      }
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      console.log(
        'PASS',
        width,
        height,
        '4/4 dates, actuals and remaining, no errors, report overlap or page overflow',
      );
    } catch (e) {
      console.error(
        errors,
        await p.url(),
        (await p.locator('body').innerText()).slice(-800),
        await p
          .locator('[data-testid^="gt-row-"],[data-testid^="calc-mode"],[data-testid^="p6-as"]')
          .evaluateAll((rows) => rows.slice(0, 10).map((r) => r.dataset.testid)),
      );
      throw e;
    } finally {
      await p.close();
    }
  }
} finally {
  await browser.close();
  server.httpServer.close();
}
