// W8 UI smoke: the organisation login prompt asks only where a login requirement is declared. Dev server on UI_URL.
// A: Spider demo 1km road #5 (catalog SP-ROAD-5, its Spider export lists one user, no requirement) opens with no prompt.
// B: workspace harness, synthetic organisation: a bare user list opens straight; the F74 switch "Ask who is opening this project" makes the gate ask; a grant always asks.
// Usage: UI_URL=http://127.0.0.1:33100 node scripts/test-login-req-ui.mjs
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://127.0.0.1:33100';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const sel = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];
const init = () => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } };
try {
  console.log('A: SP-ROAD-5 opens straight');
  const ctx = await browser.newContext({ viewport: { width: 1700, height: 1000 } });
  await ctx.addInitScript(init);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(BASE); await pg.waitForSelector('.gtop', { timeout: 60000 });
  await openTab(pg, 'Projects');
  await pg.click(sel('catalog-card-SP-ROAD-5'));
  await pg.click('button:text-is("Just open")');
  await pg.waitForTimeout(3000);
  ok(await pg.locator(sel('login-gate')).count() === 0, 'no login prompt on 1km road #5');
  await openTab(pg, 'Gantt'); await pg.waitForTimeout(800);
  ok(await pg.locator(sel('login-gate')).count() === 0 && await pg.locator(sel('gantt-modes')).count() > 0, 'still no prompt on the Gantt; the project is usable');
  await pg.screenshot({ path: process.env.SHOT || 'login-req-sp-road-5.png' });
  await ctx.close();

  console.log('B: harness, synthetic organisation');
  const c2 = await browser.newContext({ viewport: { width: 1560, height: 1000 } });
  await c2.addInitScript(init);
  const p2 = await c2.newPage();
  p2.on('pageerror', e => errors.push(e.message));
  await p2.goto(BASE + '/ws-harness.html?f=F74');
  await p2.waitForSelector('[data-ws-harness] .c11', { timeout: 30000 });
  const setOrg = (org) => p2.evaluate((o) => { const a = window.__wsApp; a.wsSetExt('F74', { ...(a.project.ext.F74 || {}), org: o }, 'test'); a.setState({ tab: 'projects' }); }, org);
  const open = async () => { await p2.evaluate(() => window.__wsApp.setState({ tab: 'dash' })); await p2.waitForTimeout(500); };
  const bare = { name: 'Syn', users: [{ id: 'a', name: 'Ann', role: 'admin' }, { id: 'b', name: 'Bo', role: 'planner' }], grants: [], invites: [], mail: [], audit: [], chat: { enabled: false, threads: [] }, security: { allowedDomains: [], tokenDays: 30, minAdmins: 1 } };
  await p2.click(sel('f74-demo')); await p2.waitForSelector(sel('f74-user-u1'));
  const req = p2.locator(sel('f74-login-req'));
  ok(await req.count() === 1 && await req.isChecked() && await req.isDisabled(), 'F74 shows the switch; the demo organisation has grants, so it is on and locked: ' + await req.isDisabled());
  await p2.evaluate(() => { const w = document.querySelector('[data-ws-harness]'); if (w) w.style.display = 'none'; });
  await setOrg(bare); await open();
  ok(await p2.locator(sel('login-gate')).count() === 0, 'users only, no requirement: no prompt');
  await setOrg({ ...bare, security: { ...bare.security, loginRequired: true } }); await open();
  ok(await p2.locator(sel('login-gate')).count() === 1, 'requirement declared: the prompt asks');
  await p2.click(sel('login-submit')); await p2.waitForTimeout(500);
  ok(await p2.locator(sel('login-gate')).count() === 0 && await p2.locator(sel('login-row')).count() === 1, 'sign in works as before: summary row');
  await p2.click(sel('login-out')); await p2.waitForTimeout(300);
  await setOrg({ ...bare, grants: [{ user: 'b', node: '*', group: 'cost', level: 'none' }] });
  await p2.evaluate(() => window.__wsApp.setState({ tab: 'projects' })); await p2.waitForTimeout(300); await open();
  ok(await p2.locator(sel('login-gate')).count() === 1, 'an access grant always asks');
} finally { await browser.close(); }
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
