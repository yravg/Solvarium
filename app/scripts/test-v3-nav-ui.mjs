// UI check for the v3 Navigator: the Scope row and the Saved filters chips against the Riverside demo on the staging server.
// Usage: node scripts/test-v3-nav-ui.mjs   (UI_URL default http://localhost:33044; SHOT=path keeps a screenshot)
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openTab } from './nav-lib.mjs';
const { chromium } = createRequire(new URL('../package.json', import.meta.url))('playwright');
const BASE = process.env.UI_URL || 'http://localhost:33044';
const SHOT = process.env.SHOT || join(tmpdir(), 'v3-nav.png');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };

const browser = await chromium.launch();
const pg = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const T = (id) => '[data-testid="' + id + '"]';
const txt = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const rows = () => pg.locator('[data-testid^="gt-row-"]').count();
const settle = () => pg.waitForTimeout(250);

async function openRiverside() {
  await seedReturningPlanner(pg);
  await pg.goto(BASE); await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.click(T('switcher')); await pg.getByTestId('switch-row-DEMO-RIV').getByRole('menuitem').click(); await pg.waitForTimeout(500);
  const skip = pg.locator('button:text-is("Skip onboarding")');
  if (await skip.count()) await skip.first().click().catch(() => {});
  await openTab(pg, 'Gantt');
}
async function openNav() {
  if (!(await pg.locator(T('nav-panel')).count())) await pg.click(T('ws-rail-nav'));
  await pg.waitForSelector(T('nav-tree'));
  if ((await pg.getAttribute(T('nav-panel'), 'data-pinned')) !== '1') await pg.click(T('nav-pin'));
}

// the open-end and saved chips sit behind the "More filters" chip (collapsed by default, so Saved filters equals the mock's box)
async function openMore() {
  if ((await pg.getAttribute(T('nav-filters-more'), 'aria-expanded')) !== 'true') await pg.click(T('nav-filters-more'));
  await pg.waitForSelector(T('nav-filters-extra'));
}

try {
  await openRiverside();
  await pg.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('airl.navfilters.v1:')) localStorage.removeItem(k); });
  await openNav();
  const acts = await pg.evaluate(() => window.__wsApp.project.activities.map(a => ({ id: a.id, wbs: a.wbs, preds: (a.preds || []).length, req: a.req || {} })));
  const total = acts.length;
  ok(total === 30 && (await rows()) === total, 'Gantt starts with all ' + total + ' activities');

  // scope row
  const structOpts = await pg.$$eval(T('nav-structure') + ' option', o => o.map(x => x.textContent));
  ok(structOpts.slice(0, 3).join('|') === 'WBS 1 (Code: struct_main)|OBS|Resource' && structOpts.length > 3, 'Structure options start with the mock labels, the other structures follow: ' + structOpts.join(' / '));
  ok((await pg.getAttribute(T('nav-scope'), 'role')) === 'group' && /Scope/.test(await pg.getAttribute(T('nav-scope'), 'aria-label')), 'scope row is a labelled group');
  ok((await txt(T('nav-scope-chip'))) === 'Whole project' && !(await pg.locator(T('nav-scope-clear')).count()), 'no scope: "Whole project", no clear button');
  const phase = 'Groundworks & foundations', inPhase = acts.filter(a => a.wbs === phase || (a.wbs || '').startsWith(phase + ' / ')).length;
  await pg.click(T('nav-group-' + phase)); await settle();
  ok((await txt(T('nav-scope-chip'))) === phase, 'scope chip names the phase');
  ok(inPhase === 10 && (await rows()) === inPhase, 'Gantt shows only the ' + inPhase + ' activities of the phase');
  ok((await pg.locator(T('gantt-focus-chip')).count()) === 1, 'the Gantt own filter chip reads the same scope');
  await pg.click(T('nav-scope-clear')); await settle();
  ok((await txt(T('nav-scope-chip'))) === 'Whole project' && (await rows()) === total, 'clear scope brings back all ' + total + ' rows');
  ok((await pg.locator(T('gantt-focus-chip')).count()) === 0, 'the Gantt filter chip is gone too');

  // built-in chip. Riverside has one start and one end (both left out of the open-end counts, like the DCMA check), so cut one mid-network
  // link set first: that activity becomes the single open start.
  const cut = acts.find((a, i) => i > 10 && a.preds > 0).id;
  await pg.evaluate((id) => { const api = window.__wsApp.wsApi(), p = window.__wsApp.project; api.commit({ ...p, activities: p.activities.map(a => (a.id === id ? { ...a, preds: [] } : a)) }, 'test cut'); }, cut);
  await settle();
  const noPred = acts.filter(a => a.preds === 0 || a.id === cut).length - 1; // without a predecessor now, minus the project start
  const c1 = T('nav-filter-nopred');
  ok((await pg.locator(c1).count()) === 0 && (await pg.getAttribute(T('nav-filters-more'), 'aria-expanded')) === 'false', 'open-end and saved chips are behind the collapsed More filters chip');
  await openMore();
  ok((await pg.getAttribute(c1, 'aria-pressed')) === 'false', 'built-in chip starts off (aria-pressed false)');
  await pg.click(c1); await settle();
  ok((await pg.getAttribute(c1, 'aria-pressed')) === 'true', 'click turns the chip on');
  const openStarts = await rows();
  ok(openStarts === 1 && noPred === 1 && (await pg.locator(T('gt-row-' + cut)).count()) === 1, 'Gantt rows follow the filter: only ' + cut + ', the one open start');
  ok((await pg.evaluate(() => window.__wsApp.state.gantt.openFilter)) === 'noPred', 'it set the Gantt openFilter setting');
  await pg.click(c1); await settle();
  ok((await pg.getAttribute(c1, 'aria-pressed')) === 'false' && (await rows()) === total, 'second click clears it, all rows back');
  ok((await pg.evaluate(() => 'openFilter' in window.__wsApp.state.gantt)) === false, 'clear drops the key');

  // save a custom chip from the active Gantt filter
  ok(await pg.locator(T('nav-filter-save')).isDisabled(), 'Save is disabled while no filter is on');
  const res = await pg.evaluate(() => { const a = window.__wsApp.project.activities; const r = (window.__wsApp.project.resources || [])[0]; return r.id; });
  const withRes = acts.filter(a => (a.req[res] || 0) > 0).length;
  await pg.evaluate((r) => window.__wsApp.setState(s => ({ gantt: { ...(s.gantt || {}), filterRes: r } })), res); await settle();
  ok((await rows()) === withRes && withRes > 0 && withRes < total, 'resource filter ' + res + ' leaves ' + withRes + ' rows');
  await pg.click(T('nav-filter-save'));
  await pg.fill(T('nav-filter-name'), 'My crew'); await pg.press(T('nav-filter-name'), 'Enter'); await settle();
  const c2 = T('nav-filter-u1');
  ok((await txt(c2)) === 'My crew' && (await pg.getAttribute(c2, 'aria-pressed')) === 'true', 'custom chip saved and shown active');
  await pg.click(c2); await settle();
  ok((await rows()) === total && (await pg.getAttribute(c2, 'aria-pressed')) === 'false', 'click again clears the filter');
  await pg.click(c2); await settle();
  ok((await rows()) === withRes, 'click applies it again (' + withRes + ' rows)');

  // persistence per project, then remove
  await openRiverside(); await openNav(); await openMore();
  ok((await txt(T('nav-filter-u1'))) === 'My crew', 'chip survives a reload');
  const stored = await pg.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('airl.navfilters.v1:')).map(([k, v]) => [k, JSON.parse(v)]));
  ok(stored.length === 1 && stored[0][1][0].set.filterRes === res && stored[0][1][0].name === 'My crew', 'stored under airl.navfilters.v1:<project> (' + (stored[0] && stored[0][0]) + ')');
  await pg.screenshot({ path: SHOT });
  await pg.click(T('nav-filter-rm-u1')); await settle();
  ok((await pg.locator(T('nav-filter-u1')).count()) === 0, 'remove deletes the chip');
  ok((await pg.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('airl.navfilters.v1:')))).length)) === 0, 'and the stored list');

  // malformed storage does not break the panel
  await pg.evaluate(() => { const k = Object.keys(localStorage).find(x => x.startsWith('airl.navfilters.v1:')); localStorage.setItem(k, '{broken'); });
  await openRiverside(); await openNav(); await openMore();
  ok((await pg.locator(T('nav-filters')).count()) === 1 && (await pg.locator(T('nav-filter-nopred')).count()) === 1, 'malformed storage: built-in chips still render');

  // collapsible section
  await pg.click(T('nav-filters-toggle'));
  ok((await pg.locator(T('nav-filters-more')).count()) === 0 && (await pg.locator(T('nav-filter-nopred')).count()) === 0 && (await pg.getAttribute(T('nav-filters-toggle'), 'aria-expanded')) === 'false', 'section collapses');
  await pg.click(T('nav-filters-toggle'));
} catch (e) {
  console.log('  FAIL threw: ' + (e && e.stack || e)); fails++;
}
ok(errors.length === 0, '0 page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
