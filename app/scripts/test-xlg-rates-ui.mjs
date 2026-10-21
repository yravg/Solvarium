// F140-F143 vessel profile windows UI smoke in the workspace harness (dev server, UI_URL). Demo library only (synthetic vessels): library,
// trace and close-out import in F140, the dashboard numbers of the boards in F141, rate to duration and the feed in F142, forecast, tender
// and questions in F143. Usage: node node_modules/vite/bin/vite.js --port 33047 --strictPort &  UI_URL=http://localhost:33047 node scripts/test-xlg-rates-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33047';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];

async function open(pg, id) {
  await pg.goto(BASE + '/ws-harness.html?f=' + id);
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T(id.toLowerCase()), { timeout: 20000 });
}
const text = (pg, id) => pg.innerText(T(id));

try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));

  // F140 library, trace, import, checks
  await open(pg, 'F140');
  ok(/6/.test(await text(pg, 'f140-k-vessels')) && /41/.test(await text(pg, 'f140-k-curves')), 'F140: 6 vessels, 41 curves', await text(pg, 'f140-kpis'));
  await pg.locator(T('f140-curves-row')).first().click();
  ok(await pg.locator(T('f140-trace-row')).count() > 0, 'F140: a curve traces to its DPR rows', await pg.locator(T('f140-trace-row')).count());
  await pg.click(T('f140-import'));
  await pg.waitForSelector(T('f140-msg') + ', ' + T('f140-error'), { timeout: 5000 });
  ok(await pg.locator(T('f140-error')).innerText().then(s => !s.trim()).catch(() => true), 'F140: close-out import raises no error');
  await pg.locator(T('f140-library-row')).nth(2).click();
  ok(await pg.locator(T('f140-import')).isDisabled(), 'F140: no import for a vessel without demo report days');
  await pg.click(T('f140-tab-import'));
  ok(/157/.test(await text(pg, 'f140-oneday-sum')) && /31/.test(await text(pg, 'f140-oneday-sum')) && /23/.test(await text(pg, 'f140-oneday-sum')), 'F140 import: 157 days, 31 old, 23 duplicates', await text(pg, 'f140-oneday-sum'));
  ok(/1 read/.test(await text(pg, 'f140-ocr-sum')) && /378/.test(await text(pg, 'f140-ocr-sum')), 'F140 import: 1 PDF read, 378 queued', await text(pg, 'f140-ocr-sum'));
  ok(/5\.103/.test(await text(pg, 'f140-km')) && /17 m/.test(await text(pg, 'f140-km')), 'F140 import: 5.103 km, difference 17 m', await text(pg, 'f140-km'));
  ok(/R-A05, R-A06/.test(await text(pg, 'f140-checks-sum')), 'F140 import: R-A05 and R-A06 held', await text(pg, 'f140-checks-sum'));
  await pg.click(T('f140-rem-add'));
  ok(await pg.locator(T('f140-import-error')).count() === 1, 'F140: an empty remark is refused with a visible error');

  // F141 dashboard (opens full screen)
  await open(pg, 'F141');
  ok(/42/.test(await text(pg, 'f141-k-p50')) && /68\.3/.test(await text(pg, 'f141-k-p50')), 'F141: P50 42, P90 68.3 all days', await text(pg, 'f141-k-p50'));
  await pg.click(T('f141-full'));
  ok(/46/.test(await text(pg, 'f141-k-p50')) && /22 flagged/i.test(await text(pg, 'f141-k-p50')), 'F141: full days P50 46, 22 flagged', await text(pg, 'f141-k-p50'));
  ok(/×1\.9/.test(await text(pg, 'f141-k-learn')), 'F141: learning ×1.9', await text(pg, 'f141-k-learn'));
  ok(/1\.61/.test(await text(pg, 'f141-fit')) && /0\.33/.test(await text(pg, 'f141-fit')), 'F141: fit 1.61 x^0.33', await text(pg, 'f141-fit'));
  ok(/0\.18/.test(await text(pg, 'f141-r')) && /0\.97/.test(await text(pg, 'f141-r')), 'F141: r 0.18 length, 0.97 order', await text(pg, 'f141-r'));
  await pg.click(T('f141-tab-petrel'));
  ok((await text(pg, 'f141-hist-sum')).trim() === '531 / 313 / 355 / 207 / 57 / 12', 'F141 Petrel: histogram', await text(pg, 'f141-hist-sum'));
  ok(/1,451\.6/.test(await text(pg, 'f141-pareto')), 'F141 Petrel: Pareto 1,451.6 h', await text(pg, 'f141-pareto'));
  await pg.click(T('f141-tab-albatross'));
  ok(/1,023/.test(await text(pg, 'f141-matrix-tbl')), 'F141 Albatross: hook-up total 1,023 h');

  // F142 rate to duration, template, feed
  await open(pg, 'F142');
  ok(/agrees/.test(await text(pg, 'f142-cross')), 'F142: cross-check agrees', await text(pg, 'f142-cross'));
  ok(/27\.7/.test(await text(pg, 'f142-total')), 'F142: template 27.7 days', await text(pg, 'f142-total'));
  await pg.click(T('f142-weather'));
  ok(/23\.8/.test(await text(pg, 'f142-risk-sum')), 'F142: weather as event, most likely 23.8', await text(pg, 'f142-risk-sum'));
  await pg.click(T('f142-send'));
  await pg.waitForSelector(T('f142-sent'), { timeout: 5000 });
  ok(await pg.evaluate(() => !!(window.__wsApi.ext('F142') || {}).p6), 'F142: feed kept on the project');
  await pg.fill(T('f142-target'), '');
  await pg.press(T('f142-target'), 'Enter');
  ok(await pg.locator(T('f142-p6-error')).count() === 1, 'F142: a blank target is refused with a visible error');

  // F143 forecast and benchmark
  await open(pg, 'F143');
  ok(/74/.test(await text(pg, 'f143-earned-sum')) && /34\.9/.test(await text(pg, 'f143-earned-sum')), 'F143: earned 74 %, 34.9 % complete', await text(pg, 'f143-earned-sum'));
  ok(/2026-09-27/.test(await text(pg, 'f143-band')) && /2026-10-09/.test(await text(pg, 'f143-band')), 'F143: finish band 27 Sep to 09 Oct', await text(pg, 'f143-band'));
  await pg.click(T('f143-tab-benchmark'));
  ok(/3,253/.test(await text(pg, 'f143-tender-sum')) && /77\.1/.test(await text(pg, 'f143-tender-sum')) && /12\.7/.test(await text(pg, 'f143-tender-sum')), 'F143: tender 3,253 joints, 77.1 d, USD 12.7 M', await text(pg, 'f143-tender-sum'));
  await pg.click(T('f143-ask_q3'));
  ok(/blocked/.test(await text(pg, 'f143-answer')), 'F143: Albatross against Condor stays blocked', await text(pg, 'f143-answer'));
  await pg.fill(T('f143-ask-box'), 'how long is a metrology spool?');
  await pg.press(T('f143-ask-box'), 'Enter');
  ok(/per spool/.test(await text(pg, 'f143-answer')), 'F143: a typed question is answered from the profile', await text(pg, 'f143-answer'));
  await pg.click(T('f143-ask_q2'));
  ok(/2026-10-03/.test(await text(pg, 'f143-answer')), 'F143: L3-14 finish at rolling 7 on 03 Oct', await text(pg, 'f143-answer'));
} catch (e) {
  ok(false, 'run: ' + e.message);
} finally {
  await browser.close();
}
ok(!errors.length, 'no page errors', errors);
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
