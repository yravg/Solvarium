// UI smoke of the import / export / print boards (mock solvarium-ui-mock-import-export-print) through the workspace dev harness. Synthetic data only (the harness demo project).
// I-01 Transfer to results statistics (F47 dialog), I-02 Data distribution (F66 results).
// Usage: UI_URL=http://localhost:33185 node scripts/test-imex-ui.mjs      (npx vite --port 33185 first)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33185';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => '[data-testid="' + sel + '"]';
const text = async (sel) => (await pg.innerText(T(sel))).replace(/\s+/g, ' ').trim();
const openWin = async (fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T(fid.toLowerCase()), { timeout: 30000 });
};

try {
  console.log('I-01 Transfer to results statistics');
  await openWin('F47', { tab: 'stats', transfer: true });
  await pg.waitForSelector(T('f47-transfer'), { timeout: 20000 });
  ok(await pg.getAttribute(T('f47-transfer'), 'aria-modal') === 'true', 'the dialog is modal');
  const label0 = await pg.inputValue(T('tr-label'));
  ok(/CPM/.test(label0), 'the default label names the source', label0);
  ok(!(await pg.isDisabled(T('tr-go'))), 'Transfer is enabled with a CPM calculation');
  await pg.fill(T('tr-label'), '');
  ok(await pg.isDisabled(T('tr-go')) && await pg.isVisible(T('tr-label-msg')), 'an empty label is refused with a message and Transfer is off');
  await pg.fill(T('tr-label'), 'Baseline CPM');
  await pg.click(T('tr-go'));
  await pg.waitForSelector(T('f47-transfer'), { state: 'detached', timeout: 10000 });
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F47.stats.map(r => r.label).join()) === 'Baseline CPM', 'the row is kept in the project extension');
  ok(await pg.isVisible(T('f47-stats-store')) && /Baseline CPM/.test(await text('f47-stats-store')), 'the results statistics table shows the row');
  await pg.click(T('f47-transfer-open'));
  await pg.waitForSelector(T('f47-transfer'));
  await pg.fill(T('tr-label'), ' baseline cpm ');
  ok(await pg.isVisible(T('tr-replace')) && await pg.isDisabled(T('tr-go')), 'a duplicate label offers Replace row and blocks a second row');
  await pg.click(T('tr-replace'));
  await pg.waitForSelector(T('f47-transfer'), { state: 'detached', timeout: 10000 });
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F47.stats.length) === 1, 'Replace row keeps one row');
  await pg.click(T('f47-transfer-open'));
  await pg.waitForSelector(T('f47-transfer'));
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('f47-transfer')).count() === 0, 'Esc closes the dialog');

  console.log('I-02 Data distribution');
  await openWin('F66', { tab: 'risks' });
  const act = await pg.evaluate(() => { const c = window.__wsApi.cpm(); return window.__wsApp.project.activities.find(a => a.dur > 0 && c.TF[a.id] === 0).id; });
  const set = async (id, v) => { await pg.fill(T(id), String(v)); await pg.press(T(id), 'Enter'); };
  await set('f66-ev-id', 'R1'); await set('f66-ev-type', 'Supply'); await set('f66-ev-acts', act); await set('f66-ev-prob', 60);
  await pg.click(T('f66-ev-add'));
  await pg.waitForSelector(T('f66-ev-R1'));
  await pg.click(T('f66-run'));
  await pg.waitForSelector(T('f66-dist'), { timeout: 90000 });
  ok(await pg.locator(T('f66-dist-chart') + ' svg').count() === 1 && await pg.locator(T('f66-dist-chart') + ' rect').count() > 3, 'the histogram is drawn');
  ok(await pg.locator(T('f66-dist-chart') + ' polyline').count() === 1 && /P50/.test(await text('f66-dist-chart')), 'the cumulative line and the labelled percentile markers are drawn');
  for (const p of [10, 50, 80, 90]) ok(await pg.isVisible(T('f66-dist-p' + p)), 'row P' + p + ' is shown');
  await pg.uncheck(T('f66-dist-cum'), { force: true });
  ok(await pg.locator(T('f66-dist-chart') + ' polyline').count() === 0, 'the cumulative line switches off');
  await pg.check(T('f66-dist-cum'), { force: true });
  await pg.selectOption(T('f66-dist-bins'), '10');
  ok(await pg.locator(T('f66-dist-chart') + ' rect').count() <= 12, 'fewer bins draw fewer bars');
  await pg.selectOption(T('f66-dist-q'), 'cost').catch(() => {});
  const q = await pg.inputValue(T('f66-dist-q'));
  ok(q === 'cost' || q === 'finish', 'the quantity selector answers (cost is offered only when the run kept costs)', q);
  const dl = pg.waitForEvent('download', { timeout: 15000 });
  await pg.click(T('f66-dist-png'));
  const file = await dl.catch(() => null);
  ok(!!file && /^mc-distribution-.*\.png$/.test(file.suggestedFilename()), 'Export PNG downloads a picture', file && file.suggestedFilename());

  console.log('I-07 Sample datasets');
  await openWin('F42');
  await pg.click(T('tab-gallery'));
  await pg.waitForSelector(T('f42-gallery'));
  for (const [id, n, name] of [['ctl', 4, /^sample-ctl-m1.json$/], ['sdpm', 1, /^sample-sdpm.json$/], ['finmat', 1, /^sample-finmat.json$/]]) {
    ok(await pg.isVisible(T('f42-sample-dl-' + id)), 'the ' + id + ' card has a Download sample button');
    const names = []; const on = (d) => names.push(d.suggestedFilename()); pg.on('download', on);
    await pg.click(T('f42-sample-dl-' + id)); await pg.waitForTimeout(600); pg.off('download', on);
    ok(names.length === n && name.test(names[0]), id + ': ' + n + ' file(s) downloaded', names.join());
  }
  ok(/stand-in|Stand-in/.test(await text('f42-sample-finmat')), 'the FinMat card says it is a stand-in', await text('f42-sample-finmat'));
} catch (e) {
  console.log('  ✗ ' + (e && e.message ? e.message.split('\n')[0] : e)); fails++;
}
ok(errors.length === 0, 'no page errors', errors.join(' | '));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
