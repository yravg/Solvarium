// The three defects of the 13 Dec 2026 review of the live site (docs/handoff/aside-review-defects.md), driven as a user clicks at 1440x900:
// 1 Home Start-from tiles are live while the chip names a schedule, and a disabled tile offers Open a demo; 2 browser Back and the in-app Back
// step from Gantt to the screen before it (Home > Learn > SolvaCost > Gantt), and across two projects; 3 a greyed My activities chip says why.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). SHOTS=<folder> saves screenshots, LABEL names them (before / after).
// Run from app/: node scripts/test-aside-defects-ui.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033', SHOTS = process.env.SHOTS || '', LABEL = process.env.LABEL || 'after';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = (pg, name) => (SHOTS ? pg.screenshot({ path: SHOTS + '/' + LABEL + '-' + name + '.png' }) : null);
const b = await chromium.launch();
const errsAll = [], consoleErrs = [];
const open = async (path) => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errsAll.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) consoleErrs.push(m.text()); });
  await pg.goto(BASE + path);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 }).catch(() => {});
  return { ctx, pg };
};
const tabOf = (pg) => pg.evaluate(() => window.__wsApp.state.tab);
const off = (pg, id) => pg.locator('[data-testid=home-start-' + id + ']').getAttribute('aria-disabled');

console.log('1 Home Start-from tiles');
{
  const { ctx, pg } = await open('/');
  await pg.waitForSelector('[data-testid=home-starts]', { timeout: 20000 }).catch(() => {});
  await pg.waitForTimeout(800);
  const chip = await pg.evaluate(() => (window.__wsApp.project && window.__wsApp.project.activities || []).length);
  ok(chip > 0, 'the start plan is open (' + chip + ' activities)');
  ok((await off(pg, 'health')) === null && (await off(pg, 'critical')) === null && (await off(pg, 'summary')) === null, 'Schedule health, Critical path and Schedule summary are live');
  await shot(pg, '1-home-tiles');
  await pg.evaluate(() => { const a = window.__wsApp, p = { ...a.project, activities: [] }; a.setCustom('PRJ', p.name, p, {}); a.initDataset('custom', false); });
  await pg.waitForFunction(() => document.querySelector('[data-testid=home-start-health][aria-disabled=true]'), null, { timeout: 10000 }).catch(() => {});
  ok((await off(pg, 'health')) === 'true', 'with no activities the three tiles are disabled');
  const link = pg.locator('[data-testid=home-starts-demo]');
  ok(await link.count() === 1 && /open a demo/i.test(await link.innerText()), 'the disabled text offers Open a demo');
  await shot(pg, '1-home-no-schedule');
  if (await link.count()) {
    await link.click();
    await pg.waitForFunction(() => window.__wsApp.projActive(), null, { timeout: 40000 }).catch(() => {});
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' }));
    await pg.waitForTimeout(800);
    ok(await pg.evaluate(() => !!window.__wsApp.projActive()), 'Open a demo opens the demo project');
    ok((await off(pg, 'health')) === null, 'and the tiles are live again');
  }
  const geo = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  ok(geo.sw <= geo.iw + 2, 'no sideways scroll (' + geo.sw + ' <= ' + geo.iw + ')');
  await ctx.close();
}

console.log('2 Back after Home > Learn > SolvaCost > Gantt');
const toGantt = async (pg) => {
  await pg.waitForFunction(() => window.__wsApp.projActive && window.__wsApp.projActive(), null, { timeout: 60000 }).catch(() => {});
  await pg.waitForTimeout(1000);
  await pg.click('[data-testid=hdr-group-learn]'); await pg.waitForTimeout(600);
  await pg.click('[data-testid=hdr-group-schedule]'); await pg.waitForTimeout(300); // the group click lands on its first screen, then the user picks SolvaCost
  await pg.click('[data-testid=hdr-item-timecost]'); await pg.waitForTimeout(800);
  const cost = await tabOf(pg);
  await pg.click('[data-testid=hdr-item-gantt]'); await pg.waitForTimeout(800);
  return [cost, await tabOf(pg)];
};
{
  const { ctx, pg } = await open('/?demo');
  const [cost, gantt] = await toGantt(pg);
  ok(cost === 'timecost' && gantt === 'gantt', 'the clicks reach SolvaCost then Gantt (' + cost + ', ' + gantt + ')');
  await shot(pg, '2-gantt-before-back');
  await pg.goBack({ timeout: 5000 }).catch(() => {});
  await pg.waitForTimeout(1200);
  const after = await pg.evaluate(() => (window.__wsApp ? window.__wsApp.state.tab : 'left the app: ' + location.href));
  ok(after === 'timecost', 'browser Back lands on SolvaCost (' + after + ')');
  if (after === 'timecost') await shot(pg, '2-after-browser-back');
  await ctx.close();
}
{
  const { ctx, pg } = await open('/?demo');
  await toGantt(pg);
  await pg.locator('[data-testid=wq-nav-back]:visible').first().click();
  await pg.waitForTimeout(1200);
  const after = await tabOf(pg);
  ok(after === 'timecost', 'the in-app Back lands on SolvaCost too (' + after + ')');
  await ctx.close();
}

console.log('2b Back across two projects (write review 2026-12-13, shots 37 / 38)');
{
  const { ctx, pg } = await open('/?demo');
  await pg.waitForFunction(() => window.__wsApp.projActive && window.__wsApp.projActive(), null, { timeout: 60000 }).catch(() => {});
  await pg.waitForTimeout(1000);
  const where = () => pg.evaluate(() => { const a = window.__wsApp; if (!a) return 'left the app'; const c = a.projActive(); return (c ? c.project.code : '-') + ' ' + a.state.tab; });
  const seen = [await where()];
  await pg.click('[data-testid=hdr-group-schedule]'); await pg.waitForTimeout(300); // the group click's landing screen is a pass (history.js); the items are steps
  await pg.click('[data-testid=hdr-item-timecost]'); await pg.waitForTimeout(800); await pg.click('[data-testid=hdr-item-gantt]'); await pg.waitForTimeout(1500); seen.push(await where());
  await pg.click('[data-testid=hdr-group-home]'); await pg.waitForTimeout(1000); seen.push(await where());
  await pg.click('[data-testid=home-demo-demo-riv]'); // project B, from its Home card
  await pg.waitForFunction(a => window.__wsApp.projActive() && window.__wsApp.projActive().project.code !== a, seen[0].split(' ')[0], { timeout: 40000 }).catch(() => {});
  await pg.waitForTimeout(1500); seen.push(await where());
  await pg.click('[data-testid=hdr-group-schedule]'); await pg.waitForTimeout(1500);
  await pg.evaluate(() => window.__wsApp.wsOpen('F17')); await pg.waitForTimeout(1200); // the Resources window, as in the review
  const b = await where(); seen.push(b);
  ok(b.split(' ')[0] !== seen[0].split(' ')[0] && /r=F17/.test(await pg.evaluate(() => location.hash)), 'two projects opened in turn, the Resources window in front (' + seen.join(' > ') + ')');
  const back = [];
  for (let i = 0; i < 3; i++) { await pg.goBack({ timeout: 4000 }).catch(() => {}); await pg.waitForTimeout(3000); back.push(await where()); }
  ok(back[0].split(' ')[0] === b.split(' ')[0], 'the first Back stays in project B (' + back[0] + ')');
  ok(back.every(x => seen.includes(x)), 'every Back lands on a screen and project visited, in order (' + back.join(' < ') + ')');
  ok(back[1] === seen[2] && back[2] === seen[1], 'Back reaches project A, Home then the Gantt left there (' + seen[2] + ', ' + seen[1] + ')');
  await shot(pg, '2b-back-across-projects');
  await ctx.close();
}

console.log('3 My activities in the Navigator');
{
  const { ctx, pg } = await open('/?demo');
  await pg.waitForFunction(() => window.__wsApp.projActive?.(), null, { timeout: 60000 });
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' }));
  const navigator = pg.getByTestId('nav-panel'), rail = pg.getByTestId('ws-rail-nav');
  await rail.waitFor();
  if (!await navigator.isVisible()) {
    const strip = pg.getByTestId('nav-strip');
    await (await strip.isVisible() ? strip : rail).click();
  }
  await navigator.getByTestId('nav-filters').waitFor();
  const t = pg.locator('[data-testid=nav-filters-toggle]');
  if (await t.count() && (await t.getAttribute('aria-expanded')) !== 'true') await t.click();
  const mine = pg.locator('[data-testid=nav-quick-mine]');
  await mine.waitFor();
  ok(await mine.isDisabled(), 'My activities is greyed on the demo (no OBS node names the user)');
  const title = (await mine.getAttribute('title')) || '';
  ok(/sign in|OBS/i.test(title) && /Diagrams/.test(title), 'its tooltip says why and how to enable it: "' + title + '"');
  await mine.scrollIntoViewIfNeeded().catch(() => {});
  await shot(pg, '3-nav-my-activities');
  await pg.evaluate(() => window.__wsApp.teamSet({ me: { id: 't', name: 'Test Planner' } }));
  await pg.waitForTimeout(400);
  ok(/No OBS node names you/.test((await mine.getAttribute('title')) || ''), 'signed in with no OBS node: the tooltip asks to name you on an OBS node');
  await ctx.close();
}

ok(errsAll.length === 0, '0 page errors' + (errsAll.length ? ': ' + errsAll.slice(0, 3).join(' | ') : ''));
ok(consoleErrs.length === 0, '0 console errors' + (consoleErrs.length ? ': ' + consoleErrs.slice(0, 3).join(' | ') : ''));
await b.close();
console.log('test-aside-defects-ui: ' + (n - bad) + '/' + n + ' passed');
process.exit(bad ? 1 : 0);
