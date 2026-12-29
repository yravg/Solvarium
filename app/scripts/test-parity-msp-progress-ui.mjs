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
      const phone = width === 390;
      const tab = async (name) => {
        await p.evaluate((t) => (location.hash = 'tab=' + t), name);
        await by(name === 'data' ? 'data-preset-p6' : 'phone-gantt').waitFor();
      };
      async function verifyDates() {
        if (phone) await tab('gantt');
        const boxes = [];
        for (const [id, s, f] of expected) {
          const row = by((phone ? 'phone-gantt-card-' : 'gt-row-') + id);
          await row.waitFor();
          if (phone) {
            const dates = await row.locator('.ph-gantt-dates span').allTextContents();
            assert.deepEqual(dates.slice(0, 2), ['Start ' + s, 'Finish ' + f]);
          } else {
            assert.equal(await row.getByTestId('gt-cell-sd').textContent(), s);
            assert.equal(await row.getByTestId('gt-cell-fd').textContent(), f);
          }
          assert.ok(
            await row.evaluate((el, phone) => {
              const cells = [...el.querySelectorAll(phone ? '.ph-gantt-dates span' : '[data-testid^="gt-cell-"]')]
                .map((c) => c.getBoundingClientRect())
                .filter((r) => r.width > 0);
              return (
                cells.length >= 2 &&
                cells.every((r, i) =>
                  cells
                    .slice(0, i)
                    .every(
                      (b) =>
                        b.right <= r.left + 0.5 ||
                        r.right <= b.left + 0.5 ||
                        r.top >= b.bottom - 0.5 ||
                        b.top >= r.bottom - 0.5,
                    ),
                ) &&
                document.documentElement.scrollWidth <= innerWidth
              );
            }, phone),
          );
          boxes.push(await row.boundingBox());
        }
        assert.ok(boxes[0].y + boxes[0].height <= boxes[1].y + 0.5);
        if (phone) await tab('data');
      }
      if (phone) await tab('data');
      for (const mode of ['recorded', 'recalculated']) {
        await by('calc-mode-' + mode).click();
        await p.locator('[data-testid="calc-mode-' + mode + '"][aria-pressed=true]').waitFor();
        await verifyDates();
      }
      assert.match(await by('calc-recorded-delta').innerText(), /Matches/i);
      await p.keyboard.press('F9');
      await by('f10-run').waitFor();
      if (!phone) assert.match(await p.locator('body').innerText(), /finish 18 Feb 2026/i);
      assert.equal(await by('f10-noschedule').count(), 0);
      await by('ws-close-F10').click();
      assert.match(await by('calc-recorded-delta').innerText(), /Matches/i);
      await verifyDates();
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
      console.log('PASS', width, height, '4/4 dates, actuals and remaining, no errors, grid overlap or page overflow');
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
