// Browser smoke of the diagram strip under the Activity Gantt on the bundled bridge demo with synthetic probability trend rows.
// The three Spider panes show the file values by default. The toolbar "Diagrams" menu
// (checkbox per kind, Add all Spider panes, Hide all, the switch "Show diagrams under the Gantt"); keyboard; the pane height; a non-Spider project
// shows none until ticked and then offers "Run Monte Carlo". Dev server on UI_URL; needs PLAYWRIGHT_BROWSERS_PATH on this machine.
// Usage: UI_URL=http://127.0.0.1:33142 node scripts/test-gantt-diagrams-ui.mjs   (OUT=<path prefix> also saves a screenshot)
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';
import { PANELS } from '../src/analysis/gantt/settings.js';

const BASE = process.env.UI_URL || 'http://localhost:33033', T = (id) => '[data-testid="' + id + '"]';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const open = async (card) => {
  const ctx = await browser.newContext({ viewport: { width: 2000, height: 1080 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  if (card === 'SP-ROAD-5') {
    await pg.route('**/uploads/solvarium-demo/corridor_5.json', async route => {
      const response = await route.fetch();
      const source = await response.json();
      source.trendsProbability = [['3 scenarios', 71.58], ['monte carlo', 72.62]].flatMap(([method, expenses]) =>
        [['DurSumD', 'OP', 83.5], ['E', 'CC', expenses]].flatMap(([code, type, end]) =>
          ['01/02/20 08:00', '01/03/20 08:00'].map((date, index) => ({
            SpentObjCode: code, SpentObjType: type, Date: date, ProbTerm: index ? end : 38.5, f_Method: method,
          })),
        ),
      );
      await route.fulfill({ response, json: source });
    });
  }
  await pg.addLocatorHandler(pg.locator(T('login-gate')), () => pg.click(T('login-submit')));
  pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE); await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await openTab(pg, 'Projects');
  await pg.click(T('catalog-card-' + card));
  await pg.waitForSelector('text=Just open', { timeout: 20000 }); await pg.click('text=Just open');
  await pg.waitForSelector(T('version-picker') + ', ' + T('calc-chip'), { timeout: 30000 }); await pg.waitForTimeout(800);
  await openTab(pg, 'Gantt'); await pg.waitForSelector(T('gantt-scroll'), { timeout: 30000 }); await pg.waitForTimeout(1200);
  return pg;
};
const KINDS = /^gantt-panel-(cost|scurve|eva|acwp|workload|overload|trend|trendscen|trendprob|trendmc|material|userfield|cashflow)$/;
const panes = (pg) => pg.$$eval('[data-testid^="gantt-panel-"]', (els, src) => els.map(e => e.getAttribute('data-testid')).filter(t => new RegExp(src).test(t)).map(t => t.slice(12)), KINDS.source);
const menu = async (pg) => { if (!(await pg.$(T('gantt-diagrams-menu')))) await pg.click(T('gantt-diagrams')); await pg.waitForSelector(T('gantt-diagrams-menu')); };
const pick = async (pg, id) => { await menu(pg); await pg.click(T(id)); await pg.waitForTimeout(500); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log('1km road #5 (Spider): the default');
{
  const pg = await open('SP-ROAD-5');
  // the demo opens on the app start date; the Spider file runs from 1 Jan 2020 (the day grid and the trends share day 0)
  await pg.evaluate(() => window.__wsApp.setState({ startDate: '2020-01-01' }));
  await pg.waitForTimeout(1200);
  ok(same(await panes(pg), ['eva', 'trendscen', 'trendmc']), 'a Spider project shows Earned value + the two Success Probability Trends by default');
  ok((await pg.textContent(T('gantt-diagrams'))).includes('3'), 'the Diagrams button counts them');
  ok(await pg.evaluate(() => document.querySelector('[data-testid="gantt-scroll"]').contains(document.querySelector('[data-testid="gantt-panel-eva"]'))), 'the panes live in the Gantt scroller (they scroll sideways with the rows)');
  const title = (k) => pg.textContent(T('gantt-panel-title-' + k));
  ok((await title('eva')).includes('Earned value analysis') && (await title('trendscen')).includes('Success Probability Trends Three Scenarios') && (await title('trendmc')).includes('Success Probability Trends Monte Carlo'), 'titles as in Spider');
  const leg = (k) => pg.$$eval(T('gantt-panel-legend-' + k) + ' ' + T('gantt-panel-legend-item-' + k), els => els.map(e => e.textContent));
  const eva = await leg('eva'), ts = await leg('trendscen'), tm = await leg('trendmc');
  ok(eva.length === 3 && /ACWP/.test(eva[0]) && /BCWP/.test(eva[1]) && /BCWS/.test(eva[2]) && eva.every(t => /\d[\d,]*\.\d\d$/.test(t)), 'Earned value: ACWP / BCWP / BCWS legend with end values');
  ok(ts.length === 2 && /Duration, Days/.test(ts[0]) && /Expenses/.test(ts[1]) && tm.length === 2, 'trends: Duration, Days + Expenses on both');
  ok(/71\.58$/.test(ts[1]) && /72\.62$/.test(tm[1]), 'the trend end values are the Spider file own (71.58 and 72.62)');
  const paths = (k) => pg.$$eval(T('gantt-panel-' + k) + ' svg path', els => els.filter(e => (e.getAttribute('d') || '').length > 10).length);
  ok((await paths('eva')) === 3 && (await paths('trendscen')) === 2 && (await paths('trendmc')) === 2, 'every line is drawn');
  const lab = await pg.$$eval(T('gantt-panel-axis-label-trendscen'), els => els.map(e => e.textContent));
  ok(lab.length >= 2 && lab.every(t => /^\d+\.\d\d$/.test(t)), 'axis labels with two decimals: ' + lab.join(' '));
  if (process.env.OUT) await pg.screenshot({ path: process.env.OUT + '-default.png' });

  console.log('the Diagrams menu');
  await pg.click(T('gantt-diagrams'));
  ok(await pg.getAttribute(T('gantt-diagrams-menu'), 'role') === 'menu', 'a menu');
  const kinds = await pg.$$eval('[data-testid^="gantt-diagrams-kind-"]', els => els.map(e => [e.getAttribute('role'), e.getAttribute('aria-checked')]));
  ok(kinds.length === PANELS.length && kinds.every(k => k[0] === 'menuitemcheckbox') && kinds.filter(k => k[1] === 'true').length === 3, 'a checkbox per kind (' + PANELS.length + '), three ticked');
  ok(await pg.getAttribute(T('gantt-diagrams-switch'), 'aria-checked') === 'true', 'the switch "Show diagrams under the Gantt" is on');
  const mt = await pg.textContent(T('gantt-diagrams-menu'));
  ok(mt.includes('Show diagrams under the Gantt') && mt.includes('Add all Spider panes') && mt.includes('Hide all'), 'labels: switch, Add all Spider panes, Hide all');
  if (process.env.OUT) await pg.screenshot({ path: process.env.OUT + '-menu.png' });
  await pg.click(T('gantt-diagrams-kind-trendmc')); await pg.waitForTimeout(400);
  ok(same(await panes(pg), ['eva', 'trendscen']), 'unticking one pane removes it');
  ok(same(await pg.evaluate(() => window.__wsApp.state.gantt.panels), ['eva', 'trendscen']), 'and it is stored in st.gantt.panels (saved with the layout)');
  await pick(pg, 'gantt-diagrams-kind-cost');
  ok((await panes(pg)).includes('cost'), 'ticking another kind adds it');
  await pick(pg, 'gantt-diagrams-hide');
  ok((await panes(pg)).length === 0 && await pg.getAttribute(T('gantt-diagrams-switch'), 'aria-checked') === 'false', 'Hide all: no pane, the switch off');
  await pick(pg, 'gantt-diagrams-spider');
  ok(same(await panes(pg), ['eva', 'trendscen', 'trendmc']), 'Add all Spider panes brings the three back');
  await pick(pg, 'gantt-diagrams-switch');
  ok((await panes(pg)).length === 0, 'the switch off: the old look, no strip');
  await pick(pg, 'gantt-diagrams-switch');
  ok((await panes(pg)).length === 3, 'the switch on: the strip is back');

  console.log('keyboard');
  await pg.keyboard.press('Escape');
  ok(!(await pg.$(T('gantt-diagrams-menu'))), 'Escape closes the menu');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid') === 'gantt-diagrams'), 'and gives the focus back to the button');
  await pg.keyboard.press('Enter'); await pg.waitForSelector(T('gantt-diagrams-menu'));
  const f0 = await pg.evaluate(() => document.activeElement.getAttribute('data-testid'));
  await pg.keyboard.press('ArrowDown');
  const f1 = await pg.evaluate(() => document.activeElement.getAttribute('data-testid'));
  ok(f0 === 'gantt-diagrams-switch' && f1 === 'gantt-diagrams-kind-cost', 'Enter opens on the first item, ArrowDown moves on: ' + f0 + ' > ' + f1);
  await pg.keyboard.press('Escape');

  console.log('pane height');
  const h = () => pg.$eval(T('gantt-panel-eva'), e => e.getBoundingClientRect().height);
  const h0 = await h();
  await pg.focus(T('gantt-panel-resize-eva')); await pg.keyboard.press('ArrowUp'); await pg.waitForTimeout(500);
  ok(Math.abs((await h()) - h0 - 8) < 1.5, 'ArrowUp on the handle makes the pane 8 px taller (' + h0 + ' > ' + (await h()) + ')');
  ok((await pg.evaluate(() => (window.__wsApp.state.gantt.panelHs || {}).eva)) > 0, 'the height is stored (panelHs)');
  await pg.close();
}

console.log('a non-Spider project (DEMO-J30)');
{
  const pg = await open('DEMO-J30');
  ok((await panes(pg)).length === 0, 'no pane by default: today output');
  ok(!!(await pg.$(T('gantt-diagrams'))), 'the Diagrams button is there');
  await pick(pg, 'gantt-diagrams-kind-trendmc');
  ok(same(await panes(pg), ['trendmc']), 'a ticked kind shows');
  ok(!!(await pg.$(T('gantt-panel-note'))), 'no Monte Carlo run: the pane says so, it draws no number');
  ok((await pg.$$(T('gantt-panel-trendmc') + ' svg path')).length === 0, 'and no line');
  ok(/Run Monte Carlo/.test(await pg.textContent(T('gantt-panel-note-open'))), 'with a "Run Monte Carlo" button');
  await pg.click(T('gantt-panel-note-open'));
  ok(!!(await pg.waitForSelector(T('ws-win-F66'), { timeout: 8000 }).catch(() => null)), 'which opens the risk window');
  await pg.close();
}
ok(errors.length === 0, 'no page error' + (errors.length ? ': ' + errors[0] : ''));
await browser.close();
console.log(fails ? 'test-gantt-diagrams-ui: ' + fails + ' FAILED' : 'test-gantt-diagrams-ui: all passed');
process.exit(fails ? 1 : 0);
