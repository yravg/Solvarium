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
    for (const {key, rulebook} of entries) {
      await page.evaluate(async k => {
        const app = window.__wsApp, row = await app.projApi.createProject({ from_template: k });
        await app.projLoad();
        if (!await app.projOpen(row)) throw Error('Could not open ' + k);
        app.setState({ tab: 'gantt', menu: null, tour: -1 });
      }, key);
      if (rulebook) {
        const model = await page.evaluate(() => {
          const { activities, ext } = window.__wsApp.project;
          const { rulebookModel, elements, links } = ext.F187;
          const ids = new Set(activities.map(activity => activity.id));
          return {
            rulebookModel, elementCount: elements.length, linkCount: Object.keys(links).length,
            allLinked: elements.every(element => links[element.guid] === element.activityId && ids.has(element.activityId)),
            trainingVersion: ext.SPMODES?.trainingVersion ?? null,
            injectedModes: (ext.SPMODES?.report || []).some(mode => mode.result === 'MeuPredio training'),
          };
        });
        const authoredCounts = { 'rb-sphere-tanks': 25, 'rb-epcc-jetty': 17, 'rb-offshore-platforms': 10, 'rb-fpu-epcc-risk': 13, 'rb-separator-piping-deck': 11 };
        assert.deepEqual(model, {
          rulebookModel: rulebook, elementCount: authoredCounts[rulebook], linkCount: authoredCounts[rulebook],
          allLinked: true, trainingVersion: null, injectedModes: false,
        }, key);
        await page.getByTestId('gantt-scroll').waitFor();
        console.log('PASS', key, width, 'authored model', model.elementCount);
        continue;
      }
      const select = page.getByTestId('gantt-pane-mode');
      await select.waitFor({ timeout: 8000 });
      const modes = await page.evaluate(() => window.__wsApp.project.ext.SPMODES.modes.map(m => [m.name, m.code, m.gantt?.detail]));
      for (const layout of layouts) {
        const [, code, collapsedDepth] = modes.find(([name]) => name === layout.name) || [];
        assert.ok(code, key + ' ' + layout.name);
        await select.selectOption('m:' + code, {timeout: 3500});
        await page.waitForFunction(([c,n]) => window.__wsApp.state.gantt.layoutId === 'm:' + c && document.querySelectorAll('[data-testid^="gantt-panel-d:"]').length === n, [code, layout.panes.length], {timeout: 4000});
        if (collapsedDepth > 0 && await page.locator('[data-gt-table][data-aid]').count() === 0) {
          await page.getByTestId('gantt-group-row').first().waitFor();
          await select.blur();
          await page.keyboard.press('Control+Equal');
          await page.locator('[data-gt-table][data-aid]').first().waitFor({ timeout: 4000 });
        }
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
  const widths = [1440, 1280, 1920];
  for (const [index, demo] of demos.entries()) {
    const width = widths[Math.floor(index / 3) % widths.length];
    try { await run([demo], width); } catch (e) { errors.push(demo.key + ': ' + e.message); }
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
