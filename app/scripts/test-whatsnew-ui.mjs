// UI smoke of the What's new tour (F102 + onboarding/UpdatesTour.jsx) on the 1km road #5 demo (Spider). Dev server up: UI_URL=http://127.0.0.1:<port>.
//   VERIFY=1 also plays every recorded update alone and lists steps whose control or window is missing (a wrong page / tab / testid in logic/whatsNew.js).
// Usage: node node_modules/vite/bin/vite.js --port 33150 --host 127.0.0.1 & UI_URL=http://127.0.0.1:33150 node scripts/test-whatsnew-ui.mjs
import fs from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || 'E:/orca/tmp/w7-tour';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const sel = (id) => '[data-testid="' + id + '"]';
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); localStorage.removeItem('airl.whatsnew.seen.v1'); } catch { /* none */ } });
await ctx.route('**/api/auth/me', r => r.fulfill({ status: 404, body: '' })); // no account server here: past the sign-in page
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const text = async (id) => (await pg.innerText(sel(id))).replace(/\s+/g, ' ').trim();
const has = async (id) => (await pg.locator(sel(id)).count()) > 0;
const unseen = async () => { const n = await pg.evaluate(() => { const e = document.querySelector('[data-testid="wn-unseen"]'); return e ? e.textContent : ''; }); return Number((n.match(/\d+/) || [0])[0]); };
const openLearnRibbon = async () => {
  const menu = pg.getByTestId('oe-menu-help');
  await (await menu.isVisible() ? menu : pg.getByTestId('hdr-group-learn')).click();
  await pg.getByTestId('rb-new-tree').waitFor();
};

// the demo project lists users (F74 organisation), so the app's own login gate may appear over it: cancel it like a user would
const dismissGate = async () => { if (await has('login-gate')) await pg.locator(sel('login-cancel')).evaluate(el => el.click()); };

await pg.goto(BASE);
await pg.waitForSelector('.gtop', { timeout: 60000 });

console.log('open from the View menu');
await pg.click(sel('ws-view-toggle'));
ok(await has('whatsnew-tour'), 'the View menu has the What is new tour row');
ok(/\d/.test((await pg.getAttribute(sel('whatsnew-tour'), 'aria-label')) || ''), 'the row says how many updates are not seen yet');
ok(await has('whatsnew-dot'), 'and shows the unseen counter dot');
await pg.screenshot({ path: SHOTS + '/after-view-menu.png' });
await pg.click(sel('whatsnew-tour'));
await pg.waitForSelector(sel('wn-heading'), { timeout: 20000 });
const n0 = await unseen();
ok(n0 > 20, 'the window opens with an unseen counter: ' + n0);
const listed = await pg.locator('[data-testid^="wn-e-"]').count();
ok(listed > 60, 'it lists the recorded updates: ' + listed);
ok((await has('wn-chip-W7-TOUR')) && (await has('wn-chip-SOON-MAIL')), 'New and Soon chips are there');
await pg.screenshot({ path: SHOTS + '/after-window.png' });

console.log('filter and search');
await pg.click(sel('wn-f-soon'));
const soonN = await pg.locator('[data-testid^="wn-e-"]').count();
ok(soonN >= 10 && soonN < 20, 'Soon filter keeps only Soon updates: ' + soonN);
await pg.click(sel('wn-f-all'));
await pg.fill(sel('wn-q'), 'zzzz-no-such');
ok(await has('wn-none'), 'a search with no match says so');
await pg.fill(sel('wn-q'), 'L-07');
ok((await pg.locator('[data-testid^="wn-e-"]').count()) === 1, 'search by code finds one update');
await pg.fill(sel('wn-q'), '');

console.log('seen mark');
await pg.click(sel('wn-seen-W7-TOUR'));
ok((await unseen()) === n0 - 1, 'Mark as seen drops the counter by one: ' + (await unseen()));
const stored = await pg.evaluate(() => localStorage.getItem('airl.whatsnew.seen.v1'));
ok(/W7-TOUR/.test(stored || ''), 'the mark is kept in localStorage');

console.log('tour on the demo');
await pg.click(sel('wn-start'));
await pg.waitForSelector(sel('wn-card'), { timeout: 10000 });
ok(/Step 1 of/.test(await text('wn-step')), 'step 1 of n: ' + (await text('wn-step')));
await pg.waitForFunction(() => /1km road #5 demo is open/.test((document.querySelector('[data-testid="wn-text"]') || {}).textContent || ''), null, { timeout: 60000 });
const demoOpen = await pg.evaluate(() => { const a = window.__wsApp; return { code: (a.project && a.project.code) || '', spider: !!(a.project && a.project.spiderSource) }; });
ok(demoOpen.spider, 'step 1 opened the 1km road #5 demo (Spider source), code ' + demoOpen.code);
const walked = [];
for (let i = 0; i < 5; i++) {
  await pg.click(sel('wn-next'));
  await pg.waitForFunction((k) => document.querySelector('[data-testid="wn-card"]').getAttribute('data-step') === String(k), i + 1, { timeout: 10000 });
  await pg.waitForTimeout(500);
  walked.push(await pg.getAttribute(sel('wn-card'), 'data-entry'));
}
ok(walked.length === 5, 'Next walked 5 stops: ' + walked.join(', '));
ok(/Step 6 of/.test(await text('wn-step')), 'counter reads ' + (await text('wn-step')));
ok((await pg.getAttribute(sel('wn-text'), 'aria-live')) !== null || (await pg.getAttribute(sel('wn-text'), 'role')) === 'status', 'the step text is a live region');
await pg.screenshot({ path: SHOTS + '/after-tour-step.png' });
await pg.click(sel('wn-prev'));
ok((await pg.getAttribute(sel('wn-card'), 'data-step')) === '4', 'Back goes one step');
await dismissGate();
await pg.waitForFunction(() => document.activeElement && document.activeElement.getAttribute('data-testid') === 'wn-next', null, { timeout: 8000 }).catch(() => {}); // the step's window takes the focus while it loads
await pg.keyboard.press('ArrowRight');
await pg.waitForTimeout(300);
ok((await pg.getAttribute(sel('wn-card'), 'data-step')) === '5', 'the Right arrow goes next, at ' + (await pg.getAttribute(sel('wn-card'), 'data-step')));
await pg.keyboard.press('Escape');
await pg.waitForTimeout(300);
ok(!(await has('wn-card')), 'Esc closes the tour');
ok((await unseen()) < n0 - 1, 'the unseen counter dropped after the walk: ' + n0 + ' -> ' + (await unseen()));

console.log('Play one update, then Skip');
await pg.screenshot({ path: SHOTS + '/after-walk-end.png' });
await pg.evaluate(() => window.__wsApp.wsOpen('F102', { days: null, view: 'list' }));
await pg.waitForSelector(sel('wn-heading'));
await pg.check(sel('wn-f-all'));
await pg.fill(sel('wn-q'), 'L-07');
await pg.click(sel('wn-play-L-07'));
await pg.waitForSelector(sel('wn-card'));
await pg.waitForFunction(() => /1km road #5 demo is open/.test(document.querySelector('[data-testid="wn-text"]')?.textContent || ''));
await dismissGate();
await pg.click(sel('wn-next'));
ok(await pg.getAttribute(sel('wn-card'), 'data-entry') === 'L-07', 'Play starts the selected L-07 update');
await pg.click(sel('wn-skip'));
ok(!(await has('wn-card')), 'Skip tour closes the card');

if (process.env.VERIFY) {
  await pg.evaluate(() => window.__wsApp.wsOpen('F102', { days: null, view: 'list' }));
  await pg.fill(sel('wn-q'), '');
  console.log('VERIFY: every update played alone');
  let checked = 0;
  const bad = [], card = []; // card: steps with no control to point at (a screen only), by design
  const ids = await pg.$$eval('[data-testid^="wn-e-"]', els => els.map(e => [e.getAttribute("data-testid").slice(5)]));
  const steps = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-testid^="wn-e-"]')].map(e => [e.getAttribute('data-testid').slice(5), Number((e.textContent.match(/(\d+) steps?/) || [0, 1])[1] || 1)])));
  for (const [id] of ids) {
    const n = steps[id] || 1;
    await pg.evaluate(() => window.__wsApp.wsOpen('F102')); // a step may have put another window over the list
    await pg.waitForSelector(sel('wn-q'));
    await pg.fill(sel('wn-q'), id);
    await pg.locator(sel('wn-play-' + id)).evaluate(el => el.click()); // other windows may float over the list
    await pg.waitForSelector(sel('wn-card'));
    await pg.waitForFunction(() => /demo is open|could not be opened/.test((document.querySelector('[data-testid="wn-text"]') || {}).textContent || ''), null, { timeout: 60000 });
    for (let s = 0; s < n; s++) {
      await pg.click(sel('wn-next'));
      await pg.waitForTimeout(250);
      await pg.waitForFunction(() => document.querySelector('[data-testid="wn-missing"],[data-testid="wn-refused"],[data-testid="wn-spot"]'), null, { timeout: 4500 }).catch(() => {});
      await pg.waitForTimeout(150);
      await dismissGate(); checked++;
      const miss = await has('wn-missing'), ref = await has('wn-refused'), spot = await has('wn-spot');
      if (miss || ref) bad.push(id + ' step ' + (s + 1) + (ref ? ' REFUSED ' + (await text('wn-refused')) : ' target missing'));
      else if (!spot) card.push(id + ' step ' + (s + 1));
    }
    await pg.keyboard.press('Escape');
    await pg.waitForTimeout(100);
  }
  console.log(bad.length ? bad.join('\n') : 'all steps found their control');
  console.log('steps checked: ' + checked + ', with a ring: ' + (checked - card.length - bad.length) + ', card only: ' + card.join(', '));
  fs.writeFileSync(SHOTS + '/verify.txt', bad.join('\n'));
}

// the New tab: a period opens the window filtered, ticked updates tour on their own
await pg.goto(new URL('/demo#p=DEMO-RIV&tab=gantt', BASE).href);
await pg.getByTestId('gt-row-A2').waitFor();
await pg.clock.setFixedTime(new Date('2026-11-03T12:00:00Z')); // SMP-HV and NEW-TAB both shipped on 2 Nov
await pg.keyboard.press('Escape');
await pg.evaluate(() => window.__wsApp.wsCloseAll()); // the tour above leaves its windows open
await openLearnRibbon();
await pg.waitForSelector(sel('rb-new-7'));
await pg.locator(sel('rb-new-tree')).click();
await pg.waitForSelector(sel('wn-tree'));
ok(await pg.locator(sel('ws-win-F102')).count() === 1, 'Learn > Feature tree opens the What\'s new feature tree');
await pg.screenshot({ path: SHOTS + '/new-tab.png' });
ok(await has('rb-new-1') && await has('rb-new-3') && await has('rb-new-5') && await has('rb-new-all'), 'New: 1, 3, 5, 7 days and All');
await pg.locator(sel('rb-new-7')).click();
await pg.waitForSelector(sel('wn-days'));
ok(await pg.locator(sel('wn-d-7')).isChecked(), 'New: the window opens on the period that was clicked');
await pg.waitForTimeout(300);
await pg.screenshot({ path: SHOTS + '/new-tree.png' });
await pg.locator(sel('wn-go-SMP-HV-0')).click();
await pg.waitForFunction(() => window.__wsApp.state.tab === 'projects');
ok(true, 'New: a page of the tree opens that tab directly');
await pg.evaluate(() => window.__wsApp.wsOpen('F102', { days: 7, view: 'tree' }));
await pg.getByTestId('wn-v-list').waitFor();
await pg.locator(sel('wn-v-list')).check();
ok(await has('wn-e-NEW-TAB'), 'New: the list view still lists today\'s update');
await pg.locator(sel('wn-pick-NEW-TAB')).check();
ok((await text('wn-tour-sel')).includes('(1)'), 'New: ticking an update offers a tour of just that one');
await pg.locator(sel('wn-d-all')).check();
ok((await text('wn-count')) !== '', 'New: All brings every release back');
await pg.screenshot({ path: SHOTS + '/new-window.png' });
await pg.goto(new URL('/demo#p=DEMO-RIV&tab=gantt', BASE).href);
await pg.getByTestId('gt-row-A2').waitFor();
await openLearnRibbon();
await pg.locator(sel('rb-new-newest')).click();
await pg.locator('[data-testid^="bar-item-wn:"]').first().click();
await pg.waitForSelector('[data-testid^="wn-card"], [data-testid^="tour"]', { timeout: 8000 }).catch(() => {});
await pg.screenshot({ path: SHOTS + '/new-play.png' });
ok(await pg.getByRole('button', { name: 'Skip tour' }).count() > 0, 'New: a row of the Newest menu plays that update');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'whatsnew-ui: all ok');
process.exit(fails ? 1 : 0);
