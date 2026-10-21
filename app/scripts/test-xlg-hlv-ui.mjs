// XLG rows 8 HLV book (F122) and HLV registers (F123) UI smoke in the workspace harness (dev server, UI_URL): the empty state, Load sample
// book, the tiles, the hourly Gantt, close period once, the reissue refusal, the DAF refusal, the barge release refusal, a hook-up tick and
// the edits kept on the project. No page errors. Synthetic data only.
// Usage: node node_modules/vite/bin/vite.js --port 33042 --strictPort &  UI_URL=http://localhost:33042 node scripts/test-xlg-hlv-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33042';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];
const open = async (ctx, f) => {
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(f + ': ' + e.message));
  await pg.goto(BASE + '/ws-harness.html?f=' + f);
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T(f.toLowerCase()), { timeout: 20000 });
  return pg;
};

try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await open(ctx, 'F122');
  ok(await pg.locator(T('f122-empty')).count() === 1, 'F122: empty state before the book is loaded');
  await pg.click(T('f122-load'));
  await pg.waitForSelector(T('f122-gantt'), { timeout: 10000 });
  ok(/Cut-off/.test(await pg.innerText(T('f122-cutoff'))), 'F122: cut-off chip');
  ok(await pg.locator(T('f122-gantt') + ' svg').count() > 0, 'F122: hourly Gantt layers drawn');
  ok(await pg.evaluate(() => !!window.__wsApi.ext('F122')?.loaded), 'F122: the book is kept on the project');
  await pg.click(T('f122-print'));
  ok(/pages/.test(await pg.innerText(T('f122-print-plan'))), 'F122: print plan shown');
  await pg.click(T('f122-close'));
  ok(/DPR-111 closed/.test(await pg.innerText(T('f122-msg'))), 'F122: close period writes DPR-111', await pg.innerText(T('f122-msg')));
  await pg.click(T('f122-close'));
  ok(!/DPR-111 closed/.test(await pg.innerText(T('f122-msg'))), 'F122: a second close is refused', await pg.innerText(T('f122-msg')));
  await pg.click(T('f122') + ' '+T('tab-dash'));
  const tiles = await pg.innerText(T('f122-tiles'));
  for (const v of ['4 / 4', '98.4 %', '+1 d', '61 %', '3 · 10.4 t', '7 open', '64.3 %']) ok(tiles.includes(v), 'F122 tile ' + v, tiles);
  await pg.click(T('f122') + ' '+T('tab-log'));
  await pg.click(T('f122-reissue-same'));
  ok(/^Refused/.test(await pg.innerText(T('f122-msg'))), 'F122: reissue with no change is refused', await pg.innerText(T('f122-msg')));
  await pg.click(T('f122-reissue-change'));
  ok(/reason needed/.test(await pg.innerText(T('f122-msg'))), 'F122: a changed reissue without a reason is refused', await pg.innerText(T('f122-msg')));
  await pg.fill(T('f122-reason'), 'Item 29 added');
  await pg.click(T('f122-reissue-change'));
  ok(/^Issued/.test(await pg.innerText(T('f122-msg'))), 'F122: reissue with a change is issued', await pg.innerText(T('f122-msg')));

  const p3 = await open(ctx, 'F123');
  await p3.evaluate(() => window.__wsApi.ext('F122') || window.__wsApi.setExt('F122', { loaded: true }, 'load'));
  await p3.waitForSelector(T('f123-lifted'), { timeout: 10000 });
  const daf = p3.locator('input[aria-label^="DAF of"]').first();
  await daf.fill('0.9'); await daf.blur();
  ok(/1/.test(await p3.innerText(T('f123-msg'))), 'F123: DAF below 1 is refused', await p3.innerText(T('f123-msg')));
  await p3.click(T('f123') + ' '+T('tab-barges'));
  const rel = p3.locator('[data-testid^="f123-release-"]').first();
  if (await rel.count()) { await rel.click(); ok((await p3.innerText(T('f123-msg'))).length > 0, 'F123: release answers with a message', await p3.innerText(T('f123-msg'))); }
  else ok(false, 'F123: a release button');
  ok(await p3.locator(T('f123-bunker')).count() === 1, 'F123: bunker note');
  ok(await p3.locator(T('f123-pool')).count() === 1, 'F123: vessel pool');
  await p3.click(T('f123') + ' '+T('tab-hookup'));
  const tick = p3.locator('[data-testid^="f123-tick-"]').first();
  if (await tick.count()) { await tick.click(); ok(/done on/.test(await p3.innerText(T('f123-msg'))), 'F123: hook-up tick', await p3.innerText(T('f123-msg'))); }
  else ok(false, 'F123: a hook-up tick button');
  ok(await p3.evaluate(() => (window.__wsApi.ext('F122').ticks || []).length === 1), 'F123: the tick is kept on the book');
} catch (e) {
  fails++; console.log('  FAIL ' + e.message);
} finally {
  await browser.close();
}
ok(errors.length === 0, 'no page errors', errors);
console.log(fails ? `\nxlg-hlv-ui: ${fails} failed` : '\nxlg-hlv-ui: all passed');
process.exit(fails ? 1 : 0);
