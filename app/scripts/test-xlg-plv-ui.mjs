// XLG row 9 PLV book (F124) and PLV registers (F125) UI smoke in the workspace harness (dev server, UI_URL): the empty state, Load sample
// book, the tiles, a KP edit that relabels the phase, the KP refusals, a zero-joint shift refused without a standby code then posted, the
// stock-out warning, heat search, cargo balance, crossings NCR, the head proposal and the handover certificate. No page errors. Synthetic only.
// Usage: node node_modules/vite/bin/vite.js --port 33042 --strictPort &  UI_URL=http://localhost:33042 node scripts/test-xlg-plv-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33042';
const SHOTS = process.env.SHOTS || '';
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
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png', fullPage: true }); };

try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await open(ctx, 'F124');
  const tab = (p, f, v) => p.click(T(f) + ' ' + T('tab-' + v));
  ok(await pg.locator(T('f124-empty')).count() === 1, 'F124: empty state before the book is loaded');
  await pg.click(T('f124-load'));
  await pg.waitForSelector(T('f124-cutoff'), { timeout: 10000 });
  ok(await pg.evaluate(() => !!window.__wsApi.ext('F124')?.loaded), 'F124: the book is kept on the project');
  await shot(pg, 'f124-kp');
  const kpTo = pg.locator('input[aria-label^="KP to of"]').first();
  await kpTo.fill('-1'); await kpTo.blur();
  ok(/0 or more/.test(await pg.innerText(T('f124-msg'))), 'F124: a negative KP is refused', await pg.innerText(T('f124-msg')));
  await kpTo.fill('3.65'); await kpTo.blur();
  await pg.waitForFunction(() => Object.keys(window.__wsApi.ext('F124').kp || {}).length === 1, null, { timeout: 5000 });
  ok(await pg.locator('text=Lay KP 0.000 to 3.650').count() > 0, 'F124: the KP edit relabels the phase');
  await tab(pg, 'f124', 'laylog');
  await shot(pg, 'f124-laylog');
  const post = pg.locator('[data-testid^="f124-post-"]').first();
  if (await post.count()) {
    await post.click();
    ok(/standby code/.test(await pg.innerText(T('f124-msg'))), 'F124: a zero-joint shift without a code is refused', await pg.innerText(T('f124-msg')));
    const sel = pg.locator('[data-testid^="f124-code-"]').first();
    await sel.selectOption({ index: 1 });
    await post.click();
    ok(/posted with/.test(await pg.innerText(T('f124-msg'))), 'F124: the shift posts with a standby code', await pg.innerText(T('f124-msg')));
    ok(await pg.evaluate(() => Object.keys(window.__wsApi.ext('F124').standby || {}).length === 1), 'F124: the standby code is kept on the book');
  } else ok(false, 'F124: a zero-joint post button');
  await tab(pg, 'f124', 'dash');
  const tiles = await pg.innerText(T('f124-tiles'));
  for (const v of ['31.74 km', '43 j/d', '1.79 j/h', '0.53 km/d', '1.8 %', '18.2 %']) ok(tiles.includes(v), 'F124 tile ' + v, tiles);
  await shot(pg, 'f124-dash');

  const p5 = await open(ctx, 'F125');
  ok(await p5.locator(T('f125-empty')).count() === 1, 'F125: a fresh project has no PLV book');
  await p5.click(T('f125-load'));
  await p5.waitForSelector(T('f125-mom'), { timeout: 10000 });
  ok(/stock-out/.test(await p5.innerText(T('f125-warning'))), 'F125: pipe-on-board warning');
  ok(/H-41825: \d+ pipes/.test(await p5.innerText(T('f125-heat-result'))), 'F125: heat search finds H-41825', await p5.innerText(T('f125-heat-result')));
  await p5.fill(T('f125-heat-input'), 'H-00000');
  ok(/No pipe of heat H-00000/.test(await p5.innerText(T('f125-heat-result'))), 'F125: unknown heat says so');
  ok(await p5.locator(T('f125-tally-tbl') + ' tbody tr').count() === 18, 'F125: 18 tally rows from joint 837');
  await shot(p5, 'f125-tally');
  await tab(p5, 'f125', 'cargo');
  ok(await p5.locator(T('f125-cargo') + ' tbody tr').count() > 0, 'F125: shipments listed');
  await shot(p5, 'f125-cargo');
  await tab(p5, 'f125', 'cross');
  ok(await p5.locator('[data-testid^="f125-ncr-"]').count() > 0, 'F125: a crossing NCR shown');
  ok(/S-03B metrology/.test(await p5.innerText(T('f125-heads'))), 'F125: the head proposes the S-03B metrology job');
  await p5.click(T('f125-propose'));
  ok(/Proposal sent/.test(await p5.innerText(T('f125-heads'))), 'F125: proposal sent, the DSV book is not edited');
  ok(await p5.evaluate(() => (window.__wsApi.ext('F124').proposals || []).length === 1), 'F125: the proposal is kept on the PLV book');
  await shot(p5, 'f125-cross');
  await tab(p5, 'f125', 'handover');
  ok(/Handover certificate effective/.test(await p5.innerText(T('f125-cert'))), 'F125: handover certificate carries the open items');
  await shot(p5, 'f125-handover');
} catch (e) {
  fails++; console.log('  FAIL ' + e.message);
} finally {
  await browser.close();
}
ok(errors.length === 0, 'no page errors', errors);
console.log(fails ? `\nxlg-plv-ui: ${fails} failed` : '\nxlg-plv-ui: all passed');
process.exit(fails ? 1 : 0);
