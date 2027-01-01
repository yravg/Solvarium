// W7 project tree + main window on the Kestrel River Crossing demo: title "Project <code> [<version>] - <name>",
// the 14 launcher groups, one icon per launcher, no word of another product, a launcher click opens its window.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-tree-window-ui.mjs
import { chromium } from 'playwright';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.navmode', 'tree'); localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch {} });
const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto(BASE + '/'); await pg.waitForTimeout(2000);
await pg.evaluate(() => window.__wsApp.setState({ tab: 'projects' })); await pg.waitForTimeout(800);
const card = pg.locator('[data-testid=catalog-card-SP-ROAD-5]');
await card.scrollIntoViewIfNeeded(); await card.dispatchEvent('click');
await pg.getByRole('button', { name: 'Just open' }).click({ timeout: 8000 }).catch(() => {});
await pg.waitForFunction(() => window.__wsApp.projActive() && window.__wsApp.state.tab !== 'projects', null, { timeout: 40000 }).catch(() => {});
await pg.getByRole('button', { name: 'Sign in' }).click({ timeout: 3000 }).catch(() => {});
await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' })); await pg.evaluate(() => window.__wsApp.wsOpen('U13')); await pg.waitForSelector('[data-testid=navtree]', { timeout: 20000 });
const heading = await pg.innerText('[data-testid=nt-title]');
ok(heading === 'Project Kestrel_Bridge [5] - Kestrel River Crossing', 'the pane shows the demo project code, version and name: ' + heading);
ok((await pg.$$eval('[data-testid^="nt-grp-"]', e => e.length)) === 14, 'fourteen launcher groups');
const ic = await pg.$$eval('.nt-l:not(.locked) svg.ti', e => e.map(x => x.innerHTML));
ok(ic.length >= 55 && new Set(ic).size === ic.length, 'one picture per launcher (' + ic.length + ')');
ok(!/spider/i.test(await pg.innerText('.nt-pane') + await pg.innerText('[data-testid=nav-mode]')), 'no word of another product in the pane or the switch (the demo project keeps its own name)');
ok((await pg.evaluate(() => getComputedStyle(document.querySelector('.nt-ls')).gridTemplateColumns)).split(' ').length >= 5, 'five or more columns in the tree window');
await pg.click('[data-testid=nt-win-F51-crews]'); await pg.waitForSelector('[data-testid=ws-win-F51]', { timeout: 15000 }).catch(() => {});
ok(await pg.locator('[data-testid=ws-win-F51]').count() === 1, 'a launcher opens its window');
ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
await b.close();
console.log(`test-tree-window-ui: ${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
