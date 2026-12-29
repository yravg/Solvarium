import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';

const appRoot = fileURLToPath(new URL('../', import.meta.url));
const fixture = fileURLToPath(new URL('./fixtures/mpp-split-progress.mpp', import.meta.url));
const server = await preview({ root: appRoot, preview: { host: '127.0.0.1', port: 43753, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ executablePath: homedir() + '/Applications/Aside.app/Contents/MacOS/Aside' });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const phone = width === 390;
    const page = await browser.newPage({ viewport: { width, height } });
    const by = (id) => page.getByTestId(id);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.setDefaultTimeout(12000);
    await page.addInitScript(() => {
      localStorage['solv.plannerOnboarding.v1'] = JSON.stringify({ welcomeDismissed: true, checklistOpen: false });
    });
    const tab = async (name) => {
      await page.evaluate((tab) => (location.hash = 'tab=' + tab), name);
      if (name === 'data') await by('data-preset-p6').waitFor();
    };
    const datesAndGeometry = async () => {
      await tab('gantt');
      const row = by(phone ? 'phone-gantt-card-T1' : 'gt-row-T1');
      await row.waitFor();
      assert.match(await row.innerText(), /Split foundation/);
      const dates = phone
        ? await row.locator('.ph-gantt-dates span').allTextContents()
        : await Promise.all(['sd', 'fd'].map((key) => row.getByTestId('gt-cell-' + key).textContent()));
      assert.deepEqual(dates.slice(0, 2), phone
        ? ['Start 09-Feb-26', 'Finish 19-Feb-26']
        : ['09-Feb-26', '19-Feb-26']);
      const geometry = await row.evaluate((element, mobile) => {
        const boxes = [...element.querySelectorAll(mobile ? '.ph-gantt-dates span' : '[data-testid^="gt-cell-"]')]
          .map((cell) => cell.getBoundingClientRect()).filter((rect) => rect.width > 0);
        const overlap = boxes.some((a, i) => boxes.slice(i + 1).some((b) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5));
        return { count: boxes.length, overlap, overflow: document.documentElement.scrollWidth - innerWidth };
      }, phone);
      assert.ok(geometry.count >= 2);
      assert.equal(geometry.overlap, false);
      assert.equal(geometry.overflow, 0);
      if (!phone) {
        const bar = by('gt-bar-T1');
        await bar.waitFor();
        assert.equal(await bar.getAttribute('data-split-segments'), '3');
        const gaps = await Promise.all([0, 1].map((index) => by('gt-split-gap-T1-' + index).boundingBox()));
        assert.ok(gaps.every((gap) => gap && gap.width > 0 && gap.height > 0));
        assert.ok(gaps[0].x + gaps[0].width <= gaps[1].x);
      }
    };
    try {
      await page.goto('http://127.0.0.1:43753/demo?r=16', { waitUntil: 'networkidle' });
      await by('ws-win-F16').locator('input[type=file]').first().setInputFiles(fixture);
      await by('f16-kind').waitFor();
      assert.match(await by('f16-kind').innerText(), /Microsoft Project/);
      assert.match(await by('f16-detect').innerText(), /2026-02-12/);
      await by('f16-to-dry').click();
      await by('f16-import').click();
      await by('f16-open-gantt').click();
      if (await by('ws-close-F16').isVisible()) await by('ws-close-F16').click();

      for (const mode of ['recorded', 'recalculated']) {
        if (phone) await tab('data');
        await by('calc-mode-' + mode).click();
        await page.locator('[data-testid="calc-mode-' + mode + '"][aria-pressed=true]').waitFor();
        await datesAndGeometry();
      }
      if (phone) await tab('data');
      await page.keyboard.press('F9');
      await by('f10-run').waitFor();
      assert.equal(await by('f10-noschedule').count(), 0);
      if (!phone) assert.match(await page.locator('body').innerText(), /finish 19 Feb 2026/i);
      await by('ws-close-F10').click();
      await datesAndGeometry();

      await tab('data');
      await by('data-preset-p6').click();
      const expected = { as: '2026-02-09', pct: '40', rem: '3' };
      for (const [field, value] of Object.entries(expected)) {
        const cell = by('p6-' + field + '-T1');
        await cell.waitFor();
        assert.equal((await cell.evaluate((element) => element.value ?? element.textContent)).replace('%', ''), value);
      }
      if (phone) {
        await page.keyboard.press('Control+Shift+M');
        await by('smw-tab-plus').waitFor();
        if (!(await by('smw-gantt-tab').isVisible())) {
          await by('smw-tab-plus').click();
          await by('smw-open-tab-gantt').click();
        }
        const split = by('smw-grow-T1');
        await split.waitFor();
        assert.equal(await split.getAttribute('data-split-segments'), '3');
        const parts = await Promise.all([0, 1, 2].map((index) => by('smw-split-seg-T1-' + index).boundingBox()));
        assert.ok(parts.every((part) => part && part.width > 0 && part.height > 0));
        assert.ok(parts.slice(1).every((part, i) => parts[i].x + parts[i].width < part.x));
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
      assert.deepEqual(errors, []);
      console.log('PASS', width, height, 'recorded and F9 dates, status date, actual start, 40% complete, 3d remaining, three split parts, zero errors/overlap/overflow');
    } catch (error) {
      console.error('Aside diagnostics', width, height, errors, page.url(), (await page.locator('body').innerText({ timeout: 3000 }).catch(() => '')).slice(-900));
      throw error;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
