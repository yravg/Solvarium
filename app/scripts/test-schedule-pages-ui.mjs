// UI guards for the Schedule group pages rebuilt on the shared pieces (docs/handoff/main-pages/schedule.md), on the built-in project.
// Usage: node scripts/test-schedule-pages-ui.mjs    (npm run dev first; UI_URL for another port)
import { chromium } from 'playwright';
import { openDemoFromSwitcher } from './lib/open-demo.ts';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const open = async (width, height, stored = {}) => {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript((s) => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); for (const k in s) localStorage.setItem(k, s[k]); } catch { /* none */ } }, stored);
  const pg = await ctx.newPage();
  await pg.goto(new URL('/demo#p=DEMO-RIV&tab=gantt', BASE).href);
  await pg.getByTestId('gt-row-A2').waitFor();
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

console.log('Time and cost');
for (const [w, h] of [[1600, 900], [1024, 640]]) {
  const pg = await open(w, h);
  // This sample has placeholder cost inputs and crash limits. Riverside Depot has no price book.
  await openDemoFromSwitcher(pg, 'SP-ROAD-5');
  await tab(pg, 'timecost'); await pg.waitForSelector(T('tc-crash'));
  ok(!await pageScrolls(pg, '.tc-page'), `${w} wide, Crash: no sideways scroll`);
  ok(await pg.locator(T('tc-curve')).count() === 1 && await pg.locator(T('tc-log-row')).count() > 0, `${w} wide: curve and step log draw`);
  ok(!await pg.locator(T('tc-compare')).isVisible(), 'Scenario comparison waits behind its tab');
  await pg.click(T('tc-low-compare')); await pg.waitForTimeout(150);
  ok(await pg.locator(T('tc-compare')).isVisible() && await pg.locator(T('tc-cmp-row-total')).isVisible(), 'its tab opens it, rows and all');
  await pg.click(T('tc-low-cut')); await pg.waitForTimeout(150);
  await pg.click(T('tc-step')); await pg.waitForTimeout(300);
  ok((await pg.textContent(T('tc-crash'))).includes('1 applied'), 'Crash one step applies');
  await pg.click(T('tc-undo')); await pg.waitForTimeout(300);
  await pg.click(T('tc-accel-open')); await pg.waitForSelector(T('tc-cut-editor'));
  ok(!await pageScrolls(pg, '.tc-cand'), `${w} wide, Candidates: no sideways scroll`);
  await pg.click(T('tc-side-log')); await pg.waitForTimeout(100);
  ok(await pg.locator(T('tc-changelog')).isVisible() && !await pg.locator(T('tc-seq')).isVisible(), 'the right column swaps to the change log');
  await pg.click(T('tc-side-export')); await pg.waitForTimeout(100);
  ok(await pg.locator(T('tc-accel-export')).isVisible(), 'and to Export');
  await pg.context().close();
}

console.log('Simulate');
for (const [w, h] of [[1600, 900], [1024, 640]]) {
  const pg = await open(w, h);
  await tab(pg, 'sim'); await pg.waitForSelector('.sim-page');
  ok(!await pageScrolls(pg, '.sim-page'), `${w} wide: no sideways scroll`);
  ok(await pg.locator(T('rail-sim-left')).count() === 1 && await pg.locator(T('rail-sim-right')).count() === 1, 'both rails stay');
  ok(await pg.evaluate(() => [...document.querySelectorAll('.sim-histo svg')].every(e => e.getAttribute('height') === '44')), 'the histogram keeps its 44 px rows');
  await pg.locator('.sim-page svg rect[style*="cursor"]').first().dispatchEvent('click'); await pg.waitForTimeout(250);
  ok((await pg.textContent('.sim-page')).includes('crews'), 'a bar click opens the activity box');
  await pg.locator('.sim-x').dispatchEvent('click'); await pg.waitForTimeout(150);
  ok(!(await pg.textContent('.sim-page')).includes('crews'), 'its close button shuts it');
  const dark = await pg.evaluate(() => { const c = getComputedStyle(document.querySelector('.gbot')).backgroundColor.match(/\d+/g).map(Number); return c[0] + c[1] + c[2] < 300; });
  ok(!dark, 'the bottom bar is light');
  await pg.locator('.gbot .seg .pill', { hasText: '16' }).dispatchEvent('click'); await pg.waitForTimeout(100);
  ok((await pg.getAttribute('.gbot .seg .pill:nth-child(3)', 'class')).includes('on'), 'the speed chips still switch');
  await pg.context().close();
}

console.log('How it works');
for (const [w, h] of [[1600, 900], [1024, 640]]) {
  const pg = await open(w, h);
  await tab(pg, 'how'); await pg.waitForSelector('.how-page');
  const steps = pg.locator('.how-steps button');
  ok(await steps.count() === 5 && await pg.locator(T('rail-how-left')).count() === 1, 'five steps in the rail');
  for (let i = 0; i < 5; i++) {
    await steps.nth(i).dispatchEvent('click'); await pg.waitForTimeout(250);
    ok(!await pageScrolls(pg, '.how-stage'), `${w} wide, step ${i + 1}: no sideways scroll`);
    ok(await steps.nth(i).getAttribute('aria-current') === 'step', 'it is the current step');
  }
  await steps.nth(2).dispatchEvent('click'); await pg.waitForTimeout(250);
  const info = () => pg.textContent('.how-right'), ctl = pg.locator('.how-right .btn');
  const a = await info();
  await ctl.nth(2).dispatchEvent('click'); await pg.waitForTimeout(200);
  ok(await info() !== a, 'Next places one more activity');
  await ctl.nth(3).dispatchEvent('click'); await pg.waitForTimeout(200);
  await ctl.nth(1).dispatchEvent('click'); await pg.waitForTimeout(200);
  await ctl.nth(0).dispatchEvent('click'); await pg.waitForTimeout(200);
  ok(/Nothing placed yet/.test(await info()), 'Place all, Prev and Reset run: back at the start');
  await pg.context().close();
}

console.log('Gantt bars and tabs');
for (const [w, h] of [[1600, 900], [1024, 640]]) {
  const pg = await open(w, h);
  await pg.evaluate(async () => {
    const { emptyMaterials } = await import('/src/workspace/logic/materials.js');
    window.__wsApp.wsSetExt('F59', emptyMaterials(), 'Gantt empty-materials fixture');
  });
  await tab(pg, 'gantt'); await pg.waitForSelector(T('gantt-foot'));
  const foot = pg.locator(T('gantt-foot'));
  await pg.waitForFunction(() => !/ws.f07/.test(document.querySelector('[data-testid="gantt-foot"]').innerText)); // the strings arrive in a lazy cluster
  ok((await foot.boundingBox()).height === 28, `${w} wide: one 28 px foot`);
  ok(await foot.locator(T('gantt-status')).count() === 1 && await foot.locator(T('gantt-mat-empty')).count() === 1 && await foot.locator(T('gantt-mat-open')).count() === 1, 'status, materials pill and Open Materials sit in the foot');
  ok(/none yet/.test(await foot.innerText()) && !/none yet/.test(await pg.locator(T('gantt-status')).innerText()), 'materials are said once');
  ok(await pg.locator('.gt-foot-legend').isVisible() === (w > 1100), 'the legend goes first when the window is short');
  ok(/critical/.test(await pg.locator(T('gantt-foot-info')).getAttribute('title')), 'the info tooltip keeps the caption and the legend');
  ok(await pg.locator(T('gantt-foot-info')).getAttribute('tabindex') === '0', 'the info tooltip takes focus');
  await pg.click(T('gantt-play-strip')); await pg.waitForSelector(T('gantt-playbar'));
  ok(await pg.locator(`${T('gantt-play-speed')}.ui-select`).count() === 1, 'playback speed is the library select');
  ok(await pg.locator(T('gantt-play')).evaluate(e => getComputedStyle(e).backgroundColor === getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)'), 'Play is filled');
  if (!(await pg.isVisible('[data-testid="rb-gtopts"]'))) await pg.click('[data-testid="rb-overflow"]');
  await pg.click('[data-testid="rb-gtopts"]'); await pg.waitForSelector(T('gantt-opts-pop'));
  const pop = await pg.locator(T('gantt-opts-pop')).boundingBox();
  ok(pop.x >= 0 && pop.x + pop.width <= w, 'the options popover stays in the window');
  await pg.click(T('gantt-settings-open')); await pg.waitForSelector(T('gantt-settings'));
  ok(await pg.locator(`${T('gantt-settings')} [role="tab"]`).count() >= 5 && await pg.locator(`${T('gantt-settings')} [role="tab"][aria-selected="true"]`).count() === 1, 'settings tabs are flat tabs, one selected');
  const a = pg.locator(T('gantt-layout-select')); await a.scrollIntoViewIfNeeded();
  ok(await a.isVisible() && await pg.locator(T('gantt-opt-progressField-phys')).count() === 1, 'settings and layout both stay reachable');
  ok(!await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth), 'no sideways scroll');
  await pg.context().close();
}

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
