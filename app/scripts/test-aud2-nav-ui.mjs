// Audit v2 acceptance tests T-A1, T-A2, T-A3 (+ A6, D6) in the browser, each on a clean profile. Pure half: scripts/test-aud2-nav.mjs.
//   T-A1  Riverside -> Risk -> Gantt: the header still shows Riverside's finish 20-Nov-24 and BAC £223k (no tab switches the project).
//   T-A2  #p=SP-ROAD-5&v=Update+1&tab=gantt on a fresh browser and after a reload: SP-ROAD-5 Update 1 stays loaded.
//   T-A3  #tab=portfolio opens the real Portfolio screen; #tab=xyz (and two more unknown names) shows one 404 screen and no banner.
//   A6    the Monte Carlo window opened on Risk is gone after going to the Gantt.  D6  #tab=weather opens Risk on Weather windows.
// Usage: dev server running, then  UI_URL=http://localhost:33101 node scripts/test-aud2-nav-ui.mjs
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const fresh = async () => {
  const pg = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await seedReturningPlanner(pg);
  pg._errors = []; pg.on('pageerror', e => pg._errors.push(e.message)); pg.on('dialog', d => d.dismiss().catch(() => {})); return pg;
};
const kpi = (pg) => pg.evaluate(() => ({ finish: ((document.querySelector('[data-testid="kpi-finish"]') || {}).innerText || '').replace(/\s+/g, ' '), cost: ((document.querySelector('[data-testid="kpi-cost"]') || {}).innerText || '').replace(/\s+/g, ' '), hash: location.hash }));
const login = async (pg) => { const g = pg.locator('[data-testid="login-submit"]'); if (await g.count()) await g.click().catch(() => {}); };
const roadOpen = (pg, ms = 120000) => pg.waitForFunction(() => document.body.innerText.includes('SP-ROAD-5 [Update 1]') && !document.querySelector('[data-testid="demo-loading"]'), null, { timeout: ms }).then(() => true, () => false);

console.log('T-A1 Riverside -> Risk -> Gantt keeps Riverside');
{
  const pg = await fresh();
  await pg.goto(BASE + '/#tab=gantt'); await pg.waitForSelector('[data-testid="kpi-finish"]', { timeout: 60000 }); await pg.waitForTimeout(1500);
  const before = await kpi(pg);
  // AUD2-B5: the cost chip is the budget at completion (Riverside: the crews' units x rate x duration = £222,870), no longer the schedule cost £1.12m
  ok(/20-Nov-24/.test(before.finish) && /£223k/.test(before.cost), 'cold start is Riverside: ' + before.finish + ' · ' + before.cost);
  await openTab(pg, 'Risk'); await pg.waitForTimeout(6000);
  ok(!/SP-ROAD-5/.test((await kpi(pg)).hash) && !(await pg.locator('[data-testid="demo-loading"]').count()), 'Risk does not open 1km road #5 (' + (await kpi(pg)).hash + ')');
  ok(await pg.locator('[data-testid="an-open-demo"]').count() === 1, 'Risk offers an explicit Open demo button instead');
  await pg.getByTestId('rb-f-F66').click();
  const mc = pg.getByTestId('ws-win-F66');
  await mc.waitFor();
  const mcOpen = await mc.isVisible();
  await openTab(pg, 'Gantt'); await pg.waitForTimeout(2000);
  const after = await kpi(pg);
  ok(after.finish === before.finish && after.cost === before.cost, 'back on the Gantt the header still shows ' + before.finish + ' · ' + before.cost + ' (got ' + after.finish + ' · ' + after.cost + ')');
  ok(mcOpen && !await mc.isVisible(), 'A6: the Monte Carlo window opened on Risk is closed on the Gantt (open on Risk: ' + mcOpen + ')');
  ok(pg._errors.length === 0, 'no page errors ' + pg._errors.slice(0, 2).join(' | '));
  await pg.context().close();
}

console.log('T-A2 a project link survives a fresh browser and a reload');
{
  const pg = await fresh();
  await pg.goto(BASE + '/#p=SP-ROAD-5&v=Update+1&tab=gantt');
  await login(pg);
  const first = await roadOpen(pg); await login(pg);
  const before = await kpi(pg);
  ok(first && /p=SP-ROAD-5&v=Update\+1/.test(before.hash) && /FINISH \d{2}\/\d{2}\/\d{2} \d{2}:\d{2}/.test(before.finish), 'the link opens SP-ROAD-5 Update 1 with a Spider finish on a fresh browser (' + before.finish + ')');
  // the same link loaded again and reloaded: it stays on that version
  await pg.goto(BASE + '/#p=SP-ROAD-5&v=Update+1&tab=gantt'); await pg.reload(); await login(pg);
  const again = await roadOpen(pg, 60000);
  const after = await kpi(pg);
  ok(again && /p=SP-ROAD-5&v=Update\+1/.test(after.hash) && after.finish === before.finish, 'after a reload SP-ROAD-5 Update 1 keeps the same finish (' + after.finish + ')');
  await pg.context().close();
}

console.log('T-A3 real screen or one 404, never stacked banners');
{
  const pg = await fresh();
  await pg.goto(BASE + '/#tab=portfolio'); await pg.waitForSelector('.gtop', { timeout: 60000 }); await pg.waitForTimeout(1500);
  ok(await pg.locator('[data-testid="sub-portfolio"].on').count() === 1 && !(await pg.locator('[data-testid="screen-404"]').count()), '#tab=portfolio opens Projects > Portfolio');
  for (const t of ['xyz', 'nope', 'zzz']) { await pg.evaluate(t => { location.hash = 'tab=' + t; }, t); await pg.waitForTimeout(800); }
  ok(await pg.locator('[data-testid="screen-404"]').count() === 1, 'an unknown name shows the 404 screen');
  ok(/zzz/.test(await pg.locator('[data-testid="screen-404"]').innerText()) && await pg.locator('[data-testid="screen-404"] button').count() >= 10, 'it names what was asked and lists the screens');
  ok(!(await pg.locator('[data-testid="toast"]', { hasText: 'No screen' }).count()) && (await pg.getByText('No screen called').count()) === 1, 'one "No screen called" line (the 404 title), no toast banner, so nothing stacks');
  await pg.locator('[data-testid="screen-404"] button', { hasText: 'Gantt' }).first().click(); await pg.waitForTimeout(800);
  ok(!(await pg.locator('[data-testid="screen-404"]').count()) && /tab=gantt/.test((await kpi(pg)).hash), 'a screen button on the 404 opens it');
  console.log('D6 Weather route');
  await pg.evaluate(() => { location.hash = 'tab=weather'; }); await pg.waitForTimeout(1500);
  ok(await pg.locator('[data-testid="sub-weather"].on').count() === 1, '#tab=weather opens Risk > Weather windows');
  ok(pg._errors.length === 0, 'no page errors ' + pg._errors.slice(0, 2).join(' | '));
  await pg.context().close();
}

await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nOK');
process.exit(fails ? 1 : 0);
