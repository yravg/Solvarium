import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { CATALOG } from '../src/projects/store.ts';
import layouts from '../src/projects/demoLayouts.json' with { type: 'json' };
const base = new URL(process.env.UI_URL);
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch(), errors = [];
const demos = CATALOG.filter(e => e.shelf === 'demos');
async function run(entries, width) {
  const page = await browser.newPage({ viewport: { width, height: width === 1280 ? 800 : width === 1920 ? 1080 : 900 } });
  try {
    await page.route('**/api/**', r => r.abort());
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(new URL('/demo', base).href);
    await page.waitForFunction(() => window.__wsApp?.projApi);
    await page.getByTestId('planner-welcome-dismiss').click({ timeout: 8000 });
    await page.getByTestId('planner-checklist').waitFor({ state: 'hidden', timeout: 5000 });
    for (const {key} of entries) {
      await page.evaluate(async k => {
        const app = window.__wsApp, row = await app.projApi.createProject({ from_template: k });
        await app.projLoad();
        if (!await app.projOpen(row)) throw Error('Could not open ' + k);
        app.setState({ tab: 'gantt', menu: null, tour: -1 });
      }, key);
      const select = page.getByTestId('gantt-pane-mode');
      await select.waitFor({ timeout: 8000 });
      const modes = await page.evaluate(() => window.__wsApp.project.ext.SPMODES.modes.map(m => [m.name, m.code]));
      for (const layout of layouts) {
        const code = modes.find(([name]) => name === layout.name)?.[1];
        assert.ok(code, key + ' ' + layout.name);
        await select.selectOption('m:' + code, {timeout: 3500});
        await page.waitForFunction(([c,n]) => window.__wsApp.state.gantt.layoutId === 'm:' + c && document.querySelectorAll('[data-testid^="gantt-panel-d:"]').length === n, [code, layout.panes.length], {timeout: 4000});
        const result = await page.evaluate(() => ({
          rows: document.querySelectorAll('[data-gt-table][data-aid]').length,
          bars: document.querySelectorAll('[data-gt-chart][data-aid] .gt-bar, [data-gt-chart][data-aid] [data-bar]').length,
          empty: document.querySelectorAll('[data-testid="gantt-empty"]').length,
          overflow: document.documentElement.scrollWidth - innerWidth,
        }));
        assert.ok(result.rows && result.bars && !result.empty && result.overflow <= 2, key + ' ' + code + JSON.stringify(result));
        if (process.env.SHOTS && code === '035') await page.screenshot({path: process.env.SHOTS + '/' + key + '.png'});
      }
      console.log('PASS', key, width, layouts.length);
    }
  } finally { await page.close(); }
}
try {
  const queue = [...demos];
  await Promise.all([1440,1280,1920].map(async width => {
    while (queue.length) {
      const batch = queue.splice(0, 3);
      try { await run(batch, width); } catch (e) { errors.push(batch.map(e => e.key).join(',') + ': ' + e.message); }
    }
  }));
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
