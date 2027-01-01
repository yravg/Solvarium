import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = await createServer({ root, server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1680, height: 960 } });
  const byId = id => page.getByTestId(id);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })));
  await page.goto(server.resolvedUrls.local[0] + 'demo');
  await byId('simple-switch-simple').waitFor();
  await page.evaluate(async () => {
    const { getPanels } = await import('/src/workspace/logic/panels.js');
    window.panels = getPanels();
    window.panels.patch('header', { ganttTheme: 'sand', p6Skin: 'modern' });
    window.__wsApp.setState({ gantt: {} });
  });
  await byId('simple-switch-simple').click();
  await byId('smw-project-btn').click();
  await byId('smw-demo-epci-ti').click();
  await byId('smw-tab-gantt').click();
  const split = page.locator('.smw-gantt-split');
  const state = () => split.evaluate(el => [el.dataset.ganttTheme, el.dataset.skin]);
  assert.deepEqual(await state(), ['sand', 'modern']);
  const project = () => page.evaluate(() => JSON.stringify(window.__wsApp.project));
  const original = await project();
  await page.locator('[data-testid^="smw-row-"]').first().click();
  await byId('smw-style-btn').click();
  const style = byId('smw-style-bar');
  const colors = new Set();
  for (const skin of ['classic', 'modern']) {
    await style.getByRole('button', { name: new RegExp('^' + skin + '$', 'i') }).click();
    for (const theme of ['p6-default', 'print-hc', 'ocean', 'sand', 'dark-slate']) {
      await style.locator(`[data-gantt-theme="${theme}"]`).click();
      assert.deepEqual(await state(), [theme, skin]);
      if (process.env.SHOTS_DIR && skin === "classic" && theme === "ocean") await byId("smw-gantt-tab").screenshot({path: process.env.SHOTS_DIR + "/classic-ocean.png"});
      const result = await split.evaluate(el => {
        const css = sel => getComputedStyle(el.querySelector(sel));
        const bg = sel => css(sel).backgroundColor;
        const box = sel => el.querySelector(sel).getBoundingClientRect();
        return {
          table: bg('table'), chart: bg('.smw-gantt-chart'), ink: css('.sel td').color,
          clipped: [...el.querySelectorAll('tr.sel td:is(:first-child,:nth-child(4),:nth-child(6))')].some(cell => cell.scrollWidth > cell.clientWidth),
          header: bg('th'), ticks: bg('.smw-g-head'), group: bg('.wbs td'), band: bg('.smw-g-row.wbs'),
          row: bg('.sel td'), selection: bg('.smw-g-row.sel'), grid: css('.sel td').borderBottomColor,
          line: css('.smw-g-row.sel').borderBottomColor, normal: bg('.smw-g-bar:not(.crit)'), critical: bg('.smw-g-bar.crit'),
          progress: bg('.smw-g-act'), radius: css('.smw-g-bar').borderRadius,
          height: box('.sel td').height, offset: box('.sel td').top - box('.smw-g-row.sel').top,
        };
      });
      assert.equal(result.table, result.chart);
      assert.equal(result.header, result.ticks);
      assert.equal(result.group, result.band);
      assert.equal(result.row, result.selection);
      assert.equal(result.grid, result.line);
      assert.equal(result.offset, 0);
      assert.equal(result.clipped, false);
      assert.equal(result.height, skin === 'classic' ? 26 : 32);
      assert.equal(result.radius, skin === 'classic' ? '0px' : '7px');
      assert.equal(new Set([result.table, result.group, result.row, result.normal, result.critical, result.progress]).size, 6);
      if (theme === 'dark-slate') assert.equal(result.ink, 'rgb(226, 232, 240)');
      colors.add(result.normal);
      console.log('PASS', skin, theme, result.normal);
    }
  }
  assert.equal(colors.size, 5);
  if (process.env.SHOT) await byId('smw-gantt-tab').screenshot({ path: process.env.SHOT });
  await byId('smw-gantt-canvas').click({ button: 'right' });
  await byId('smw-gantt-ctx').getByRole('button', { name: /Switch.*Classic/ }).click();
  assert.deepEqual(await state(), ['dark-slate', 'classic']);
  assert.deepEqual(await page.evaluate(() => [window.__wsApp.state.gantt, window.panels.get('header')].map(s => [s.ganttTheme, s.p6Skin, s.p6Chrome])), Array(2).fill(['dark-slate', 'classic', 'classic']));
  assert.equal(await project(), original);
  await byId('simple-switch-full').click();
  await split.waitFor({ state: 'detached' });
  await page.evaluate(() => window.__wsApp.setState(s => ({ gantt: { ...s.gantt, ganttTheme: 'ocean', p6Skin: 'modern' } })));
  await byId('simple-switch-simple').click();
  await byId('smw-tab-gantt').click();
  assert.deepEqual(await state(), ['ocean', 'modern']);
  const [id, first, second] = await page.evaluate(() => {
    const app = window.__wsApp;
    const project = structuredClone(app.project);
    const [first, second] = project.activities;
    const linked = project.activities.at(-1);
    linked.preds = [{ id: first.id, type: 'SS', lag: 2 }, { id: second.id, type: 'FF', lag: -1 }];
    app.project = project;
    app.setState(s => ({ editRev: s.editRev + 1 }));
    return [linked.id, first.id, second.id];
  });
  const pred = byId('smw-row-' + id).locator('td').last();
  const expected = first + ':SS+2, ' + second + ':FF-1';
  await page.waitForFunction(({ id, text }) => {
    const row = document.querySelector('[data-testid="smw-row-' + CSS.escape(id) + '"]');
    return row?.lastElementChild?.textContent === text;
  }, { id, text: expected });
  assert.equal(await pred.textContent(), expected);
  assert.equal(await pred.getAttribute('title'), expected);
  await pred.dblclick();
  assert.equal(await byId('smw-edit-' + id + '-preds').inputValue(), expected);
  await page.keyboard.press('Escape');
  assert.deepEqual(errors, []);
  console.log('PASS header fallback, context menu sync, unchanged project and Full mode inheritance');
} finally {
  await browser?.close();
  await server.close();
}
