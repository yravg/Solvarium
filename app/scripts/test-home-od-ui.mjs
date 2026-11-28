// HOD P2 in the browser (board HM19, HOD-005): the four-tab lower strip (keyboard, panels, counts), a demo opened from Demos & templates, its
// milestones and the health link, a rule-engine proposal accepted from Pending proposals through the chat's own Accept, the side menu
// auto-hide on a chat and back, and at 1528 px and 1024 px: 0 page errors, 0 console errors, no sideways scroll, tabs inside the page.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-home-od-ui.mjs
import { chromium } from 'playwright';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch();
const fresh = async (width, height) => {
  const ctx = await b.newContext({ viewport: { width, height } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage(), errs = [], cons = [];
  pg.on('pageerror', e => errs.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|ERR_CONNECTION_REFUSED|net::/.test(m.text())) cons.push(m.text()); });
  await pg.goto(BASE + '/#tab=home'); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForSelector('[data-testid=home-strip]', { timeout: 20000 }).catch(() => {});
  return { ctx, pg, errs, cons };
};
const sel = (pg, t) => pg.locator('[data-testid=home-strip-tab-' + t + ']').getAttribute('aria-selected');
const layout = (pg) => pg.evaluate(() => {
  const tabs = [...document.querySelectorAll('[data-testid^=home-strip-tab-]')].map(e => e.getBoundingClientRect());
  return { sw: document.documentElement.scrollWidth, iw: innerWidth, tabsIn: tabs.every(r => r.left >= 0 && r.right <= innerWidth + 1 && r.width > 0), n: tabs.length };
});

for (const [W, H] of [[1528, 900], [1024, 768]]) {
  console.log(`-- ${W} x ${H}`);
  const { ctx, pg, errs, cons } = await fresh(W, H);
  const L = await layout(pg);
  ok(L.n === 4 && L.tabsIn, `four strip tabs, all inside the page (${L.n})`);
  ok(L.sw <= L.iw + 2, `no sideways scroll (scrollWidth ${L.sw} <= ${L.iw} + 2)`);
  ok(await sel(pg, 'recent') === 'true' && await pg.locator('[data-testid=home-recent]').count() === 1, 'Recent schedules is the default tab and shows the existing Recent list');
  if (await pg.locator('[data-testid=home-recent-cards]').count()) ok(await pg.locator('[data-testid=home-go-plan]').count() === 1, 'Cards | Table and Go to Plan are kept (zero controls removed)');
  await pg.locator('[data-testid=home-strip-tab-recent]').focus(); await pg.keyboard.press('ArrowRight');
  ok(await sel(pg, 'ms') === 'true' && await pg.evaluate(() => document.activeElement.dataset.testid) === 'home-strip-tab-ms', 'ArrowRight selects Milestones & KPIs and moves focus');
  await pg.keyboard.press('End');
  ok(await sel(pg, 'demos') === 'true', 'End selects Demos & templates');
  await pg.keyboard.press('ArrowRight');
  ok(await sel(pg, 'recent') === 'true', 'ArrowRight wraps to Recent schedules');
  await pg.locator('[data-testid=home-strip-tab-props]').click();
  ok(await pg.locator('[data-testid=home-props-none]').count() === 1, 'Pending proposals says none are waiting');
  await pg.locator('[data-testid=home-strip-tab-demos]').click();
  const rows = await pg.locator('[data-testid^=home-demo-row-]').count();
  ok(rows > 0 && Number(await pg.locator('[data-testid=home-strip-n-demos]').innerText()) > 0, `Demos & templates lists the catalogue (${rows} rows) with a count`);
  ok(await pg.evaluate(() => localStorage.getItem('solvarium.home.strip.v1:' + (window.__wsApp.wsUser ? window.__wsApp.wsUser() : 'local'))) === 'demos', 'the chosen tab is remembered per user');

  if (W === 1528) {
    const side0 = await pg.locator('[data-testid=home-side]').count();
    ok(side0 === 1, 'the side menu is open at this width');
    await pg.locator('[data-testid^=home-demo-row-]').first().click();
    await pg.waitForFunction(() => window.__wsApp.state.tab === 'dash', null, { timeout: 40000 }).catch(() => {});
    ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'dash', 'a demo row opens the demo on the dashboard');
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'home', menu: null }));
    await pg.waitForSelector('[data-testid=home-strip]');
    await pg.locator('[data-testid=home-strip-tab-ms]').click();
    const ms = await pg.locator('[data-testid^=home-ms-]:not([data-testid=home-ms-health]):not([data-testid=home-ms-health-run])').count();
    const want = await pg.evaluate(() => { const a = window.__wsApp; return a.project.activities.filter(x => x.dur === 0 && a.baseline && a.baseline.ES[x.id] != null).length; });
    ok(ms === Math.min(5, want), `Milestones lists the open schedule's milestones (${ms} of ${want}, at most 5)`);
    ok(await pg.locator('[data-testid=home-ms-health]').count() === 1, 'the health row is there (run link or DCMA counts)');

    // a proposal from the rule engine, accepted from the strip through the chat's own Accept
    const act = await pg.evaluate(() => { const a = window.__wsApp.project.activities.find(x => x.dur > 0); return a ? a.id : ''; });
    await pg.locator('.home-cmp-tx').fill(`set duration of ${act} to 7 days`); await pg.keyboard.press('Enter');
    await pg.waitForSelector('[data-testid=home-thread]', { timeout: 20000 }).catch(() => {});
    ok(await pg.locator('[data-testid=home-side]').count() === 0, 'HOD-005: the side menu hides itself while the chat is in use');
    await pg.waitForFunction(() => (window.__wsApp.state.agent.msgs || []).some(m => m.proposal && m.proposal.status === 'pending'), null, { timeout: 30000 }).catch(() => {});
    const pend = await pg.evaluate(() => (window.__wsApp.state.agent.msgs || []).filter(m => m.proposal && m.proposal.status === 'pending').length);
    ok(pend > 0, `the rule engine made a pending proposal (${pend})`);
    await pg.locator('[data-testid=home-thread-back]').click();
    await pg.waitForSelector('[data-testid=home-strip]');
    await pg.waitForSelector('[data-testid=home-side]', { timeout: 3000 }).catch(() => {});
    ok(await pg.locator('[data-testid=home-side]').count() === 1, 'back on the hub the automatic hide is undone');
    await pg.locator('[data-testid=home-strip-tab-props]').click();
    ok(Number(await pg.locator('[data-testid=home-strip-n-props]').innerText().catch(() => '0')) === pend, 'the Pending proposals badge counts them');
    const acc = pg.locator('[data-testid^=home-prop-accept-]').first();
    const durBefore = await pg.evaluate((id) => window.__wsApp.project.activities.find(x => x.id === id).dur, act);
    await acc.click();
    await pg.waitForFunction(() => !(window.__wsApp.state.agent.msgs || []).some(m => m.proposal && m.proposal.status === 'pending'), null, { timeout: 20000 }).catch(() => {});
    const after = await pg.evaluate((id) => ({ dur: window.__wsApp.project.activities.find(x => x.id === id).dur, acc: (window.__wsApp.state.agent.msgs || []).some(m => m.proposal && m.proposal.status === 'accepted') }), act);
    ok(after.acc && after.dur === 7 && durBefore !== 7, `Accept in the strip applies the edit (duration ${durBefore} -> ${after.dur}) and marks the proposal accepted`);
    ok(await pg.locator('[data-testid=home-props-none]').count() === 1, 'and the list is empty again');
    await pg.locator('[data-testid=home-side-toggle]').click();
    ok(await pg.locator('[data-testid=home-side]').count() === 0 && await pg.evaluate(() => localStorage.getItem('solvarium.home.side.v1:' + (window.__wsApp.wsUser ? window.__wsApp.wsUser() : 'local'))) === '0', 'a manual Hide closes the menu and is remembered');
  }
  await pg.waitForTimeout(300);
  ok(errs.length === 0, '0 page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  ok(cons.length === 0, '0 console errors' + (cons.length ? ': ' + cons.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
await b.close();
console.log(`${n - bad}/${n} ok`);
process.exit(bad ? 1 : 0);
