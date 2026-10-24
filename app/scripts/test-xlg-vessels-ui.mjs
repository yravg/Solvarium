// XLG-234 / XLG-232 scenario and vessel panes UI smoke in the workspace harness (dev server, UI_URL): F152-F158 on the synthetic sample
// campaign (no linked workbook), F117 props.cmd 'map' / 'linear', then a synthetic field (PF-01..PF-04 on the demo project) for the
// weather Apply -> a scenario -> Compare -> the scenario book, and the transit Apply. Each window at pane width (420 px). No page errors.
// Synthetic data only. Usage: node node_modules/vite/bin/vite.js --port 3357 --strictPort &  UI_URL=http://localhost:3357 node scripts/test-xlg-vessels-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:3357';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];
const FIELD = [{ code: 'PF-01', lat: 7.70, lon: 104.10 }, { code: 'PF-02', lat: 7.95, lon: 104.30 }, { code: 'PF-03', lat: 8.40, lon: 104.05 }, { code: 'PF-04', lat: 8.10, lon: 104.60 }];

try {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('dialog', d => d.accept()); // a committed edit asks before leaving the page; the default dismiss would cancel the next goto
  const open = async (f, props) => {
    await pg.goto(BASE + '/ws-harness.html?f=' + f + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
    await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 90000 });
    await pg.waitForSelector(T(f.toLowerCase()), { timeout: 20000 });
  };
  // the harness header is wider than 420 px on every window, so the check is the window's own box: nothing in it overflows sideways
  const noScroll = async (what) => ok(await pg.evaluate((id) => { const r = document.querySelector('[data-testid="' + id + '"]'); return r.scrollWidth <= r.clientWidth + 1; }, what.toLowerCase()), what + ': nothing overflows the window sideways');

  await open('F156', { cmd: 'util', inHost: true });
  ok(await pg.locator(T('f156-sample')).count() === 1, 'F156: the sample notice without a linked workbook');
  ok(await pg.locator(T('f156-row')).count() === 3, 'F156: one row per sample vessel (3)');
  ok(/,|\d/.test(await pg.innerText(T('f156-cost') + ' b')), 'F156: total vessel cost KPI');
  await pg.selectOption(T('f156-period'), '1');
  ok(await pg.locator(T('f156-heat') + ' thead th').count() > 20, 'F156: day columns after picking Day');
  await noScroll('F156');

  await open('F157', { cmd: 'simops', inHost: true });
  const nWin = await pg.locator(T('f157-row')).count();
  ok(nWin > 0 && await pg.innerText(T('f157-windows') + ' b') === String(nWin), 'F157: SIMOPS windows listed and counted', nWin);
  ok(await pg.locator(T('f157-rule')).count() === 1 && await pg.locator(T('f157-check-oim')).count() === 1, 'F157: zone rule and checklist on the picked window');
  await pg.click(T('f157-request'));
  ok(/requested/i.test(await pg.innerText(T('f157-pick'))), 'F157: Request permit sets the status');
  await pg.click(T('f157-check-matrix'));
  ok(await pg.locator(T('f157-check-matrix')).isChecked(), 'F157: a checklist tick sticks');
  await noScroll('F157');

  await open('F158', { cmd: 'transit', inHost: true });
  ok(/\d+\.\d\d h/.test(await pg.innerText(T('f158-hours'))) && /h/.test(await pg.innerText(T('f158-total'))), 'F158: sailing time and with weather');
  ok(await pg.locator(T('f158-apply')).isDisabled(), 'F158: no Apply on the sample');
  await pg.fill(T('f158-speed'), '30');
  ok(/25 kn/.test(await pg.innerText(T('f158-errors'))), 'F158: speed over 25 kn listed');
  await pg.click(T('f158-reset'));
  await pg.locator(T('f158-cell-2-3')).dispatchEvent('click');
  ok(await pg.inputValue(T('f158-a')) === '2' && await pg.inputValue(T('f158-b')) === '3', 'F158: a table cell picks the leg');
  await pg.click(T('f158-swap'));
  ok(await pg.inputValue(T('f158-a')) === '3', 'F158: swap');
  await noScroll('F158');

  await open('F155', { cmd: 'weather', inHost: true });
  ok(await pg.locator(T('f155-vrow')).count() === 3, 'F155: preview row per vessel');
  await pg.locator(T('f155-share-HLV')).fill('50');
  ok(+(await pg.innerText(T('f155-lost') + ' b')) > 0, 'F155: a 50 % share loses days');
  await pg.click(T('f155-model-sea'));
  ok(await pg.locator(T('f155-limits')).count() === 1 && /demo/.test(await pg.innerText(T('f155-series-note'))), 'F155: sea-state model with the demo series');
  await pg.fill(T('f155-to'), '1'); await pg.fill(T('f155-from'), '5');
  ok(await pg.locator(T('f155-badwin')).count() === 1, 'F155: a reversed window is refused with an alert');
  await noScroll('F155');

  await open('F153', { cmd: 'compare', inHost: true });
  ok(await pg.locator(T('f153-empty')).count() === 1 && await pg.locator(T('f153-card')).count() === 1, 'F153: no scenarios: the open schedule only and the empty note');
  await open('F154', { cmd: 'book', inHost: true });
  await pg.waitForSelector(T('f154-none'), { timeout: 15000 });
  ok(true, 'F154: without scenarios it says how to make one');
  await open('F152', { cmd: 'chat', inHost: true });
  ok(await pg.locator(T('f152-hint')).count() === 1, 'F152: the hint before the first message');
  await pg.fill(T('f152-input'), 'hello there');
  await pg.press(T('f152-input'), 'Enter'); // the harness lays the window wider than 420 px, so Send sits off screen; Enter sends too
  await pg.waitForSelector(T('f152-reply'), { timeout: 15000 });
  ok(await pg.locator(T('f152-me')).count() === 1, 'F152: the message and a reply in the thread');

  // F117 views
  await open('F117', { cmd: 'map', inHost: true });
  ok(await pg.locator(T('f117-empty')).count() === 1, 'F117: the empty state without coordinates');
  await pg.evaluate((field) => {
    const p = window.__wsApi.project(), codes = field.map(f => f.code);
    let k = 0;
    window.__wsApi.commit({ ...p, activities: p.activities.map(a => (Object.keys(a.req || {}).length === 1 ? { ...a, name: codes[k++ % 4] + ' ' + a.name } : a)), fieldCoords: field }, 'synthetic field');
  }, FIELD);
  await pg.waitForSelector(T('f117-map'), { timeout: 10000 });
  ok(await pg.locator(T('f117-chart')).count() === 0, "F117 cmd 'map': the map without the chart");

  // the add-in host keeps the committed field across commands: weather Apply -> a scenario -> Compare -> the book; transit Apply; F117 views
  await pg.setViewportSize({ width: 1500, height: 950 });
  await open('F144');
  await pg.evaluate((field) => {
    const p = window.__wsApi.project(), codes = field.map(f => f.code);
    let k = 0;
    window.__wsApi.commit({ ...p, activities: p.activities.map(a => (Object.keys(a.req || {}).length === 1 ? { ...a, name: codes[k++ % 4] + ' ' + a.name } : a)), fieldCoords: field }, 'synthetic field');
  }, FIELD);
  const cmd = async (id, box) => { await pg.click(T('f144-tab-sol')); await pg.click(T('f144-cmd-sol-' + id)); await pg.waitForSelector(T(box), { timeout: 20000 }); };
  await cmd('timeloc', 'f117-chart');
  ok(await pg.locator(T('f117-map')).count() === 0 && await pg.locator(T('f117-windows')).count() === 1, "F117 cmd 'linear': the chart and its SIMOPS windows, no map");
  await cmd('weather', 'f155');
  ok(await pg.locator(T('f155-sample')).count() === 0, 'F155: the linked field, not the sample');
  await pg.fill(T('f155-from'), '0'); await pg.fill(T('f155-to'), '60'); // the window is a saved pref: the reversed one from above is still there
  await pg.locator(T('f155-share-' + await pg.evaluate(() => window.__wsApi.project().resources[0].id))).fill('60');
  await pg.click(T('f155-apply'));
  await pg.waitForFunction(() => (window.__wsApp.scenarios || []).length === 1, null, { timeout: 15000 });
  ok(true, 'F155: Apply and compare lodges one scenario');
  await cmd('compare', 'f153');
  const H = (id) => T('f144') + ' ' + T(id); // F155's Apply also opened a Compare window beside the host: read the host pane
  ok(await pg.locator(H('f153-card')).count() === 2 && await pg.locator(H('f153-platforms')).count() === 1, 'F153: open schedule + the weather scenario, finish per platform');
  await pg.click(H('f153-pin-1'));
  ok(/baseline/.test(await pg.innerText(H('f153-cards'))), 'F153: pin the scenario as baseline');
  await cmd('sbook', 'f154');
  await pg.waitForSelector(H('f154-sheet'), { timeout: 30000 });
  ok(await pg.locator(H('f154-row')).count() === 2 && await pg.locator(H('f154-download')).count() === 1, 'F154: the book lists the open schedule and the scenario, Download');
  await pg.keyboard.press('Escape');
  await cmd('transit', 'f158');
  const before = await pg.evaluate(() => window.__wsApi.project().activities.length);
  await pg.fill(H('f158-day'), '40');
  await pg.click(H('f158-apply'));
  await pg.waitForSelector(H('f158-done'));
  ok(await pg.evaluate(() => window.__wsApi.project().activities.length) === before + 1, 'F158: Apply adds the transit bar', await pg.innerText(H('f158-done')));
} catch (e) {
  fails++; console.log('  FAIL ' + (e && e.stack || e));
} finally {
  ok(!errors.length, 'no page errors', errors);
  await browser.close();
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
