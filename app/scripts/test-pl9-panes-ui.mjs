// Browser proof of UI-003: the split view in the Gantt tab, the F88 chooser, and each pane closing and reopening.
// Usage: npx vite --port 33180 & UI_URL=http://localhost:33180 node scripts/test-pl9-panes-ui.mjs   (one browser script at a time: .checkpoints/locks/browser)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33180';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
await ctx.routeWebSocket(/.*/, () => {});
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
await pg.goto(BASE + '/ws-harness.html?f=none');
await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; window.__wsApp.setState({ tab: 'gantt' }); window.__wsApp.wsOpen('F88'); });
const T = (id) => pg.locator('[data-testid=' + id + ']');
const front = () => pg.evaluate(() => { const a = window.__wsApp, ws = a.state.ws; return Object.values(ws.wins).map(w => w.id).sort(); });
await T('f88-view-timeloc').waitFor({ timeout: 20000 });

console.log('UI-003 right pane chooser');
ok(await pg.locator('[data-testid^=f88-view-]').count() === 6, 'the chooser lists the six views that open a window (FEAT-26: unbuilt POAP is hidden; combined and map are F72 views)');
const dis = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^=f88-view-]')].filter(b => b.disabled).map(b => b.dataset.testid.slice(9)));
ok(dis.length === 0, 'no disabled (unbuilt) view is listed, POAP is hidden: ' + dis);
await T('f88-view-timeloc').click(); await pg.waitForTimeout(800);
ok((await front()).join() === 'F72,F88', 'the time-location chart opens in the right pane: ' + await front());
ok(/r=F72/.test(await pg.evaluate(() => location.hash)), 'the right view is in the URL');
await T('f88-view-progress').click(); await pg.waitForTimeout(800);
ok((await front()).join() === 'F34,F88', 'another pick replaces the right view: ' + await front());
await T('f88-pane-right').uncheck(); await pg.waitForTimeout(400);
ok((await front()).join() === 'F88', 'closing the right pane closes the view');
await T('f88-pane-right').check(); await pg.waitForTimeout(800);
ok((await front()).includes('F72') || (await front()).includes('F34'), 'the right pane reopens');

console.log('UI-003 left and agent panes');
ok(await T('pane-close-left').count() === 1 && await T('pane-close-agent').count() === 1, 'both panes have a close button');
await T('pane-close-left').click();
ok(await T('pane-open-left').count() === 1 && await pg.locator('[data-testid=gantt-scroll]').count() === 0, 'closing the left pane removes grid + Gantt and shows a reopen strip');
await T('pane-open-left').click(); await pg.waitForTimeout(400);
ok(await pg.locator('[data-testid=gantt-scroll]').count() === 1, 'the left pane reopens');
await T('f88-pane-agent').uncheck(); await pg.waitForTimeout(300);
ok(await T('pane-open-agent').count() === 1 && await T('pane-close-agent').count() === 0, 'the agent pane closes from the chooser');
await T('pane-open-agent').click(); await pg.waitForTimeout(300);
ok(await T('pane-close-agent').count() === 1, 'the agent pane reopens from its strip');
ok(errors.length === 0, 'no page errors ' + errors.slice(0, 2).join(' | '));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'test-pl9-panes-ui: all passed');
process.exit(fails ? 1 : 0);
