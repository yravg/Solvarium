// Home as hub phase 1 in the browser (docs/requirements/home-hub.prd.md HUB-001 to 010, HUB-024; canvas board HM16): features opened on Home
// land in the work pane as tabs, keys and Pop out work, Calendars is too wide and floats with a note, the pane stays on Home only and comes
// back after a reload, an empty schedule says so, a failed load stays in its tab, 1024 px slides the pane over the page, and an Open chip
// of Skedy's reply opens in the pane.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-home-pane-ui.mjs
import { chromium } from 'playwright';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch();
const fresh = async (width, height, { demo = true, ctx: keep } = {}) => {
  const ctx = keep || await b.newContext({ viewport: { width, height } });
  if (!keep) await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.route('**/api/auth/me', r => r.fulfill({ status: 404, body: '' }));
  await pg.goto(BASE + '/'); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  if (demo) {
    await pg.waitForSelector('[data-testid=home-demo-demo-riv]', { timeout: 20000 }).catch(() => {});
    await pg.locator('[data-testid=home-demo-demo-riv]').click();
    await pg.waitForFunction(() => window.__wsApp.projActive(), null, { timeout: 30000 }).catch(() => {});
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForTimeout(800);
  }
  return { ctx, pg, errs };
};
const count = (pg, sel) => pg.locator(sel).count();
const inPane = (pg, id) => pg.locator('[data-testid=ws-dock-home] [data-testid="ws-win-' + id + '"], [data-testid=ws-dock-home] [data-testid="ws-pane-' + id + '"]').count();
const paneTabs = pg => pg.getByTestId('ws-dock-home').locator('[role="tab"][data-testid^="ws-tab-"]');
const paneTabIds = pg => paneTabs(pg).evaluateAll(tabs => tabs.map(tab => tab.dataset.testid));
const openHomeMenu = async (pg, id) => {
  const tab = pg.getByTestId('home-mt-' + id);
  if (!(await tab.isVisible())) await pg.getByTestId('home-mt-more').click();
  await tab.click();
  await pg.getByTestId('home-panel-' + id).waitFor();
};
const wait = (pg, sel) => pg.waitForSelector(sel, { timeout: 15000 }).catch(() => null);

// ---- wide window, a schedule open
{
  const { ctx, pg, errs } = await fresh(1600, 1000);
  ok(await count(pg, '[data-testid=ws-dock-home]') === 0, 'no pane until a feature is opened');
  if (!(await pg.getByTestId('home-side').isVisible())) await pg.getByTestId('home-side-toggle').click();
  await pg.locator('[data-testid=home-side-fold-alerts]').click(); // chat-shell CH01 Decision 1: Alerts and what is new is a folded group
  await pg.locator('[data-testid=home-side-whats-new]').click(); await wait(pg, '[data-testid=ws-dock-home]');
  ok(await inPane(pg, 'F102') > 0, 'HUB-002: the side menu What is new opens in the pane');
  ok(await count(pg, '[data-testid=home-composer]') === 1, 'Home keeps its composer beside the pane');
  await pg.locator('[data-testid=home-side-alerts]').click(); await pg.waitForTimeout(600);
  await pg.evaluate(() => window.__wsApp.wsOpen('F85')); await wait(pg, '[data-testid=ws-dock-home] [data-testid="ws-pane-F85"]');
  ok(await paneTabs(pg).count() === 3, 'HUB-003: three features, three pane tabs');
  ok(await count(pg, '.ws-layer [data-testid^="ws-win-"]') === 0, 'nothing floats over Home');
  await pg.waitForTimeout(1500);
  ok(await count(pg, '[data-testid=ws-dock-home] [data-testid=ws-failed-F85]') === 0 && await pg.locator('[data-testid="ws-pane-F85"]').innerText().then(t => t.length > 20), 'SolvaHealth renders inside the pane');
  // keys (HUB-005)
  await pg.locator('[data-testid="ws-tab-F85"]').focus(); await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => { const g = window.__wsApp.state.ws.groups.find(x => x.zone === 'home'); return g.active; }) === 'F102', 'Right on the last tab wraps to the first');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'ws-tab-F102', 'and the focus moves with it');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'home-cmp-text', 'Esc hands the focus back to the composer');
  await pg.getByTestId('ws-tab-F76').click();
  await pg.keyboard.press('ArrowRight');
  await pg.waitForFunction(() => document.activeElement?.matches('[data-testid="ws-tab-F85"][aria-selected="true"]'));
  await pg.keyboard.press('Delete');
  await pg.getByTestId('ws-tab-F85').waitFor({ state: 'detached' });
  ok(JSON.stringify(await paneTabIds(pg)) === JSON.stringify(['ws-tab-F102', 'ws-tab-F76']), 'Delete closes the active pane tab');
  // Try it here (HUB-010)
  await pg.locator('[data-testid="ws-tab-F102"]').click(); await pg.waitForTimeout(500);
  const tryBtn = pg.locator('[data-testid^="wn-try-"]').first();
  const tid = await tryBtn.getAttribute('data-testid').catch(() => null);
  ok(!!tid, 'HUB-010: the tour has Try it here on an update that opens a window');
  if (tid) {
    const want = await pg.evaluate((id) => { /* the entry's window */ return id; }, tid.slice(7));
    await tryBtn.click(); await pg.waitForTimeout(800);
    const active = await pg.evaluate(() => { const ws = window.__wsApp.state.ws, g = ws.groups.find(x => x.zone === 'home'); return ws.wins[g.active].id; });
    ok(active !== 'F102', 'Try it here opens that feature as the active pane tab (' + want + ' -> ' + active + ')');
  }
  // Q6: a window whose minW is wider than the pane opens as a float with a note (Calendars fits the pane since the pane-fit pass)
  const wideId = await pg.evaluate(() => { const a = window.__wsApp, w = a.state.ws.dock.home || 560; const f = a.wsFeatures().find(x => typeof x.load === 'function' && x.state !== 'gated' && x.minW > w); return f ? f.id : null; });
  if (wideId) {
    await pg.evaluate((id) => window.__wsApp.wsOpen(id), wideId); await pg.waitForTimeout(800);
    ok(await inPane(pg, wideId) === 0 && await count(pg, '.ws-layer [data-testid="ws-win-' + wideId + '"]') === 1, 'Q6: ' + wideId + ' (minW wider than the pane) opens as a window, not in the pane');
    ok(/more room/i.test(await pg.locator('body').innerText()), 'with a note that says why');
    await pg.evaluate((id) => window.__wsApp.wsClose(id), wideId);
  } else console.log('  skip Q6 float note: no window has a minW wider than the pane');
  await pg.evaluate(() => window.__wsApp.wsOpen('F03')); await pg.waitForTimeout(800);
  ok(await inPane(pg, 'F03') >= 1, 'Calendars fits and opens in the pane');
  await pg.evaluate(() => window.__wsApp.wsClose('F03'));
  // Pop out (HUB-003)
  const key = await pg.evaluate(() => { const g = window.__wsApp.state.ws.groups.find(x => x.zone === 'home'); return g.active; });
  await pg.locator('[data-testid="ws-float-' + key + '"]').click(); await pg.waitForTimeout(400);
  ok(await count(pg, '.ws-layer [data-testid="ws-win-' + key + '"]') === 1, 'Pop out moves the active tab to a float');
  await pg.evaluate((k) => window.__wsApp.wsClose(k), key);
  // Ctrl+\ (HUB-005), Home only (Q2), remembered (HUB-004)
  await pg.locator('[data-testid=home-cmp-text]').focus(); await pg.keyboard.press('Control+\\'); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid=ws-dock-home]').getAttribute('data-shut') === '1', 'Ctrl+\\ collapses the pane to its show button');
  await pg.keyboard.press('Control+\\'); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid=ws-dock-home]').getAttribute('data-shut') !== '1', 'and opens it again');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' })); await pg.waitForTimeout(800);
  ok(await count(pg, '[data-testid=ws-dock-home]') === 0, 'Q2: the pane is not on other tabs');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForTimeout(600);
  ok(await count(pg, '[data-testid=ws-dock-home]') === 1, 'and comes back on Home');
  const tabsBefore = await paneTabIds(pg);
  const activeBefore = await paneTabs(pg).evaluateAll(tabs => tabs.find(tab => tab.getAttribute('aria-selected') === 'true')?.dataset.testid);
  const projectBefore = await pg.evaluate(() => window.__wsApp.wsProjectKey());
  await pg.reload();
  await pg.waitForFunction(key => window.__wsApp?.state.ready && window.__wsApp.wsProjectKey() === key, projectBefore);
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' }));
  await pg.getByTestId('ws-dock-home').waitFor();
  ok(tabsBefore.length > 0 && JSON.stringify(await paneTabIds(pg)) === JSON.stringify(tabsBefore)
    && !!activeBefore && await pg.getByTestId(activeBefore).getAttribute('aria-selected') === 'true', 'HUB-004: after a reload the same pane tabs and active feature are back');
  // HUB-008: a window that fails to load stays in its tab
  await pg.evaluate(() => { const a = window.__wsApp; a.wsRegister({ id: 'F998', name: 'Broken test window', category: 'help', keywords: [], state: 'available', minRole: 'viewer', singleton: true, size: { w: 600, h: 400 }, load: () => Promise.reject(new Error('chunk failed (test)')) }); a.wsOpen('F998'); });
  await wait(pg, '[data-testid=ws-failed-F998]');
  ok(await count(pg, '[data-testid=ws-dock-home] [data-testid=ws-failed-F998]') === 1, 'HUB-008: a failed load shows its error in its pane tab');
  const composer = pg.getByTestId('home-cmp-text');
  await composer.waitFor();
  ok(await composer.count() === 1 && await composer.isEditable(), 'and Home keeps working');
  await pg.evaluate(() => window.__wsApp.wsClose('F998'));
  // HUB-024: the Open chip of Skedy's reply
  await pg.evaluate(() => window.__wsApp.wsClose('F85'));
  await pg.locator('[data-testid=home-cmp-text]').fill('What is SolvaHealth?'); await pg.keyboard.press('Enter');
  await wait(pg, '[data-testid="home-open-F85"]');
  ok(await count(pg, '[data-testid="home-open-F85"]') === 1, 'HUB-024: the reply names SolvaHealth, so an Open chip shows on Home');
  await pg.locator('[data-testid="home-open-F85"]').click(); await pg.waitForTimeout(800);
  ok(await inPane(pg, 'F85') > 0, 'the chip opens it in the pane');
  const real = errs.filter(e => !/chunk failed \(test\)/.test(e)); // React also reports the chunk the HUB-008 check breaks on purpose
  ok(real.length === 0, 'no page errors' + (real.length ? ': ' + real[0] : ''));
  await ctx.close();
}

// ---- phase 4: Skedy knows the pane tab (HUB-009), drives a feature to one proposal (HUB-025), Open chips in Assist (HUB-024). The real chat, no model.
{
  const { ctx, pg, errs } = await fresh(1600, 1000);
  const lastAgent = () => pg.evaluate(() => { const m = window.__wsApp.state.agent.msgs.filter(x => x.role === 'agent').pop(); return m ? { text: m.text, t: m.t, opens: m.opens || [], proposal: m.proposal ? m.proposal.status : null } : null; });
  const say = async (q) => { await pg.evaluate((t) => window.__wsApp.agentSend(t), q); await pg.waitForFunction(() => !window.__wsApp.state.agent.busy, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(300); };
  await pg.evaluate(() => window.__wsApp.wsOpen('F85')); await wait(pg, '[data-testid=ws-dock-home] [data-testid="ws-pane-F85"]');
  await say('What does this screen do?');
  const name85 = await pg.evaluate(() => window.__wsApp.wsFeatureName('F85'));
  const r1 = await lastAgent();
  ok(r1 && r1.text.startsWith(name85.split(': ')[0] + ' (F85)'), 'HUB-009: "What does this screen do?" with SolvaHealth in the pane answers about it' + (r1 ? ' (' + r1.text.slice(0, 50) + ')' : ''));
  const before = await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities.map(a => a.dur)));
  const act = await pg.evaluate(() => window.__wsApp.project.activities.find(a => a.dur > 1).id);
  await say('Open Activity properties and set the duration of #' + act + ' to 1 day');
  const r2 = await lastAgent();
  ok(await pg.evaluate(() => Object.values(window.__wsApp.state.ws.wins).some(w => w.id === 'F01')), 'HUB-025: Skedy opens Activity properties');
  ok(r2 && r2.proposal === 'pending' && await pg.evaluate(() => window.__wsApp.state.agent.msgs.filter(m => m.proposal && m.proposal.status === 'pending').length) === 1, 'and fills exactly one proposal card');
  ok(before === await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities.map(a => a.dur))), 'the schedule is unchanged until Accept');
  await pg.evaluate((t) => window.__wsApp.agentDecide(t, false), r2.t); // Reject: the test leaves the demo as it was
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'agent' })); await pg.waitForTimeout(800);
  await say('Where do I set public holidays?');
  await wait(pg, '[data-testid="agent-open-F03"]');
  ok(await count(pg, '[data-testid="agent-open-F03"]') >= 1, 'HUB-024 in Assist: the reply shows an Open Calendars chip');
  await pg.locator('[data-testid="agent-open-F03"]').last().click(); await pg.waitForTimeout(1000);
  ok(await count(pg, '.ws-layer [data-testid="ws-win-F03"]') === 1, 'the chip opens Calendars as a float there');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- the Home menu bar folds on the room Home gets, not on the window width (pane and side menu open at 1280 px)
{
  const { ctx, pg, errs } = await fresh(1280, 900);
  await pg.getByTestId('home-density').click();
  if (!(await pg.getByTestId('home-side').isVisible())) await pg.getByTestId('home-side-toggle').click();
  await pg.getByTestId('home-side').waitFor();
  await openHomeMenu(pg, 'file');
  await pg.evaluate(() => window.__wsApp.wsOpen('F85')); await wait(pg, '[data-testid=ws-dock-home]'); await pg.waitForTimeout(800);
  const over = await pg.evaluate(() => { const el = document.querySelector('[data-testid=home-menubar] [role=tabpanel]'); return el ? el.scrollWidth - el.clientWidth : -1; });
  ok(over >= 0 && over <= 1, 'with the pane and the side menu open, the menu bar groups fit (overflow ' + over + ' px)');
  ok(await count(pg, '[data-testid=home-mt-more]') === 1 || await pg.locator('[data-testid=ws-dock-home]').getAttribute('data-overlay') === '1', 'and the later tabs fold into More, or the pane slides over a page too narrow for it');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- docked pane and Session rail at 1600 px: Home is about 715 px wide; no menu group overlaps the next one, whatever the tab
{
  const { ctx, pg, errs } = await fresh(1600, 1000);
  await pg.getByTestId('home-density').click();
  await pg.evaluate(() => window.__wsApp.wsOpen('F85')); await wait(pg, '[data-testid=ws-dock-home]'); await pg.waitForTimeout(800);
  if (await count(pg, '[data-testid=srail-toggle][aria-expanded=false]')) await pg.locator('[data-testid=srail-toggle]').click();
  await pg.waitForTimeout(500);
  const bad = [];
  for (const t of ['file', 'conn', 'skedy', 'view']) {
    await openHomeMenu(pg, t);
    const lap = await pg.evaluate(() => { const g = [...document.querySelectorAll('[data-testid=home-menubar] [role=tabpanel] > *')], r = g.map(e => e.getBoundingClientRect()); return g.some((e, i) => { const it = e.querySelector('.home-items'); return (it && it.scrollWidth > it.clientWidth + 1) || (i && r[i].left < r[i - 1].right - 1); }); }); // items wider than their group spill onto the next one
    if (lap) bad.push(t);
  }
  ok(bad.length === 0, 'menu groups never overlap beside the docked pane and rail' + (bad.length ? ' (' + bad.join(', ') + ')' : ''));
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- no schedule open (HUB-007)
{
  const { ctx, pg, errs } = await fresh(1600, 1000, { demo: false });
  await pg.evaluate(() => window.__wsApp.wsOpen('F85')); await wait(pg, '[data-testid=ws-dock-home]'); await pg.waitForTimeout(800);
  ok(await count(pg, '[data-testid=ws-needs-F85]') === 0, 'HOME-WORKAREA-RULES 1: the built-in sample counts as the open schedule');
  await pg.evaluate(() => { const a = window.__wsApp; a.wsClose('F85'); let kept = a.project; Object.defineProperty(a, 'project', { configurable: true, get: () => ({ ...kept, activities: [] }), set: (x) => { kept = x; } }); a.setState({}); }); // no schedule open: no activities
  await pg.evaluate(() => window.__wsApp.wsOpen('F85')); await wait(pg, '[data-testid=ws-needs-F85]');
  ok(await count(pg, '[data-testid=ws-dock-home] [data-testid=ws-needs-F85]') === 1, 'HUB-007: with no schedule open, SolvaHealth says it needs one');
  ok(await count(pg, '[data-testid=ws-needs-open-F85]') === 1, 'with Open a schedule');
  await pg.evaluate(() => window.__wsApp.wsOpen('F102')); await pg.waitForTimeout(800);
  ok(await count(pg, '[data-testid=ws-needs-F102]') === 0, 'the What is new tour does not need one');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- 1024 px (HUB-006)
{
  const { ctx, pg, errs } = await fresh(1024, 768);
  await pg.evaluate(() => window.__wsApp.wsOpen('F85')); await wait(pg, '[data-testid=ws-dock-home]'); await pg.waitForTimeout(600);
  ok(await pg.locator('[data-testid=ws-dock-home]').getAttribute('data-overlay') === '1', 'below 1100 px the pane slides over the page');
  const w = await pg.locator('[data-testid=ws-dock-home]').evaluate(el => el.getBoundingClientRect().width);
  ok(w <= 1024 * 0.9 + 1, 'at most 90 % of the page (' + Math.round(w) + ' px)');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll');
  await pg.locator('[data-testid="ws-tab-F85"], [data-testid=ws-dock-home] .ws-win').first().focus().catch(() => {});
  await pg.locator('[data-testid=ws-dock-home] .ws-win').first().focus(); await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid=ws-dock-home]').getAttribute('data-shut') === '1', 'Esc collapses it');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'home-cmp-text', 'and the focus returns to the composer');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

await b.close();
console.log(`\n${n - bad}/${n} checks pass`);
process.exit(bad ? 1 : 0);
