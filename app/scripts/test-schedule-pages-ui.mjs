// UI guards for the Schedule group pages rebuilt on the shared pieces (docs/handoff/main-pages/schedule.md), on the built-in project.
// Usage: node scripts/test-schedule-pages-ui.mjs    (npm run dev first; UI_URL for another port)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const open = async (width, height, stored = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript((s) => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); for (const k in s) localStorage.setItem(k, s[k]); } catch { /* none */ } }, stored);
  const pg = await ctx.newPage();
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  return pg;
};
const tab = async (pg, id) => { await pg.evaluate((t) => window.__wsApp.setState({ tab: t }), id); await pg.waitForTimeout(500); };
// nothing in the box may end past its right edge: the page must not need a sideways scroll
const pageScrolls = (pg, sel) => pg.evaluate((s) => { const e = document.querySelector(s); return !e ? 'no ' + s : e.scrollWidth > e.clientWidth + 1 ? e.scrollWidth + ' > ' + e.clientWidth : ''; }, sel);

console.log('SolvaDrag');
for (const [w, h, folded] of [[1600, 900, false], [1024, 640, true]]) {
  const pg = await open(w, h);
  await tab(pg, 'drag'); await pg.waitForSelector(T('rail-drag-left'));
  ok((await pg.getAttribute(T('rail-drag-left'), 'data-collapsed') === '1') === folded, `${w} wide: the rail is ${folded ? 'folded' : 'open'} by default`);
  ok(!await pageScrolls(pg, '.dl-page'), `${w} wide: the page does not scroll sideways`);
  for (const k of ['fig1', 'reverse', 'calendar', 'dataset']) {
    await pg.click(T('draglab-sample-' + k)); await pg.waitForTimeout(150);
    const cols = await pg.evaluate(() => { const t = document.querySelector('[data-testid=draglab-table] table'), b = t && t.closest('.ui-table-wrap'); return t ? [...t.querySelectorAll('th')].filter(c => c.getBoundingClientRect().right > b.getBoundingClientRect().right + 1).map(c => c.textContent) : ['no table']; });
    ok(!cols.length, `${w} wide, ${k}: every column shows` + (cols.length ? ': ' + cols.join(', ') : ''));
  }
  await pg.context().close();
}
{
  const pg = await open(1024, 640, { 'airl.rail.drag-left': '0' });
  await tab(pg, 'drag'); await pg.waitForSelector(T('rail-drag-left'));
  ok(await pg.getAttribute(T('rail-drag-left'), 'data-collapsed') !== '1', 'a stored open rail stays open below 1440');
  await pg.context().close();
}
{
  const pg = await open(1600, 900, { 'airl.rail.drag-left': '1' });
  await tab(pg, 'drag'); await pg.waitForSelector(T('rail-drag-left'));
  ok(await pg.getAttribute(T('rail-drag-left'), 'data-collapsed') === '1', 'a stored folded rail stays folded at 1600');
  await pg.click(T('rail-drag-left')); await pg.waitForTimeout(150);
  await pg.click(T('draglab-sample-fig1')); await pg.getByRole('button', { name: 'Run all' }).click(); await pg.waitForTimeout(150);
  ok((await pg.locator('[data-testid=draglab-table] tbody tr').first().textContent()).includes('+3d'), 'Run all fills the drag column');
  await pg.locator('[data-testid=draglab-table] tbody tr button').first().click(); await pg.waitForTimeout(150);
  ok((await pg.locator('[data-testid=draglab-table] tbody tr button').first().textContent()).includes('restore'), 'a row zeroes and offers the restore');
  await pg.getByRole('button', { name: 'Reset durations' }).click(); await pg.waitForTimeout(150);
  ok((await pg.locator('[data-testid=draglab-table] tbody tr').first().textContent()).includes('run to calc'), 'Reset durations clears the results');
  await pg.click(T('draglab-sample-dataset')); await pg.click(T('draglab-mode-airl')); await pg.waitForTimeout(400);
  ok((await pg.textContent('.dl-page')).includes('resource-constrained (AIRL)'), 'the mode switch reaches the table');
  ok(await pg.locator('.dl-net').count() === 1, 'the what-if shows Net payoff');
  await pg.context().close();
}

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
