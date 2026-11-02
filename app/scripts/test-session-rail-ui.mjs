// Session rail on Home in the browser (docs/requirements/home-hub.prd.md SES-001 to SES-008; canvas board HM17): the rail sits at the far
// right of Home after the work pane, its list icon toggles it and the state is remembered, the Environment matches the status bar, offline
// Context and Connectors read the rule engine and 0 connected, a proposal from the Home composer shows in Changes and Accept applies it
// (the proposal path, one undo step), Compact folds older turns into a summary turn, an optimize shows as a background task with Stop, and
// resuming an earlier session brings back its thread and its pane tabs. 1024 px starts closed and opens as an overlay that Esc closes.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-session-rail-ui.mjs
// SHOTS=<dir> also writes rail-session.png, rail-pane.png and rail-nomodel.png there.
import { chromium } from 'playwright';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033', SHOTS = process.env.SHOTS || '';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch();
const fresh = async (width, height, keep) => {
  const ctx = keep || await b.newContext({ viewport: { width, height } });
  if (!keep) await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.route('**/api/auth/me', r => r.fulfill({ status: 404, body: '' }));
  await pg.goto(BASE + '/'); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  return { ctx, pg, errs };
};
const demo = async (pg) => {
  await pg.waitForSelector('[data-testid=home-demo-demo-riv]', { timeout: 20000 }).catch(() => {});
  await pg.locator('[data-testid=home-demo-demo-riv]').click();
  await pg.waitForFunction(() => window.__wsApp.projActive(), null, { timeout: 30000 }).catch(() => {});
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForTimeout(800);
};
const count = (pg, sel) => pg.locator(sel).count();
const text = (pg, sel) => pg.locator(sel).first().innerText().catch(() => '');
const wait = (pg, sel, timeout = 15000) => pg.waitForSelector(sel, { timeout }).catch(() => null);
const send = async (pg, q) => {
  const from = await pg.evaluate(() => window.__wsApp.state.agent.msgs.length);
  await pg.locator('[data-testid=home-cmp-text]').fill(q); await pg.locator('[data-testid=home-cmp-send]').click();
  await pg.waitForFunction((f) => { const a = window.__wsApp.state.agent; return !a.busy && a.msgs.length >= f + 2; }, from, { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(400);
};

// ---- wide window, offline, a schedule open
{
  const { ctx, pg, errs } = await fresh(1600, 1000);
  await demo(pg);
  await wait(pg, '[data-testid=srail]');
  ok(await pg.locator('[data-testid=srail]').getAttribute('data-open') === '1', 'SES-001: the rail is open on a wide window');
  ok(await pg.evaluate(() => { const r = document.querySelector('[data-testid=srail]'); return !!r.closest('.ws-edge-slot[data-edge="right"]'); }), 'it sits in the shell column at the far right');
  const info = await pg.evaluate(() => window.__wsApp.wsShellInfo());
  const env = await text(pg, '[data-testid=srail-sec-env]');
  ok(env.includes(info.name) && (!info.version || env.includes(info.version)) && (!info.dataDate || env.includes(info.dataDate)), 'SES-002: Environment reads the schedule, version and data date of the status bar (' + info.name + ' / ' + info.version + ' / ' + info.dataDate + ')');
  ok(/day grid/.test(env), 'and the engine mode');
  ok(/rule engine/.test(await text(pg, '[data-testid=srail-n-ctx]')), 'SES-003: no model, Context reads the rule engine');
  ok(/KB/.test(await text(pg, '[data-testid=srail-ctx-facts]')), 'with the schedule facts size in KB');
  ok(/^0 connected/.test(await text(pg, '[data-testid=srail-n-conn]')), 'SES-004: no model reads 0 connected');
  await pg.locator('[data-testid=srail-fold-conn]').click(); await pg.waitForTimeout(200);
  ok(await count(pg, '[data-testid=srail-connect]') === 1, 'and offers Connect a model');
  if (SHOTS) await pg.locator('[data-testid=srail]').screenshot({ path: SHOTS + '/rail-nomodel.png' }).catch(() => {});
  await pg.locator('[data-testid=srail-connect]').click(); await pg.waitForTimeout(400);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'models', 'Connect a model opens Models');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await wait(pg, '[data-testid=srail-sec-chg]');

  // SES-006: a proposal from the Home composer shows in Changes; Accept from the rail applies it
  await send(pg, 'Delay #Superstructure by 10 days');
  const sid = await pg.evaluate(() => window.__wsApp.state.agent.sessionId);
  ok(!!sid, 'the question starts a session');
  const pend = await pg.locator('[data-testid^=srail-chg-][data-state=pending]').count();
  ok(pend === 1, 'SES-006: the pending proposal shows in Changes');
  ok(await count(pg, '[data-testid^=srail-accept-]') === 1 && await count(pg, '[data-testid^=srail-review-]') === 1, 'with Review and Accept');
  ok(/edits?/.test(await text(pg, '[data-testid^=srail-chg-]')), 'and its number of edits');
  const rev0 = await pg.evaluate(() => window.__wsApp.state.editRev);
  await pg.locator('[data-testid^=srail-accept-]').click(); await pg.waitForTimeout(1500);
  ok(await pg.evaluate(() => window.__wsApp.state.editRev) === rev0 + 1, 'Accept applies it once (one edit step)');
  ok(await pg.evaluate(() => window.__wsApp.state.agent.msgs.some(m => m.proposal && m.proposal.status === 'accepted')), 'through the proposal path: the proposal reads accepted');
  ok(await pg.locator('[data-testid^=srail-chg-][data-state=accepted]').count() === 1, 'the row turns to Applied');
  ok(await count(pg, '[data-testid^=srail-undo-]') === 1, 'with Undo while the undo step is its own');

  // SES-005: outputs open in the work pane; SES-008 pane tabs saved on the session
  await pg.evaluate(() => { window.__wsApp.wsOpen('F102'); window.__wsApp.wsOpen('F85'); }); await wait(pg, '[data-testid=ws-dock-home]'); await pg.waitForTimeout(1000);
  const order = await pg.evaluate(() => { const r = document.querySelector('[data-testid=srail]').getBoundingClientRect(), p = document.querySelector('[data-testid=ws-dock-home]').getBoundingClientRect(); return r.left >= p.right - 1; });
  ok(order, 'SES-001: with the work pane open the rail is to its right');
  ok(await pg.evaluate((id) => (window.__wsApp.sessions.get(id).paneTabs || []).map(t => t.id).join(), sid) === 'F102,F85', 'the session record keeps its 2 pane tabs');
  if (SHOTS) await pg.screenshot({ path: SHOTS + '/rail-pane.png' }).catch(() => {});

  // SES-003 Compact
  await send(pg, 'Show schedule summary');
  await send(pg, 'What is the critical path?');
  const before = await pg.evaluate(() => window.__wsApp.state.agent.msgs.length);
  await pg.locator('[data-testid=srail-compact]').click(); await pg.waitForTimeout(500);
  const after = await pg.evaluate(() => window.__wsApp.state.agent.msgs);
  const sum = after.find(m => m.compact);
  ok(after.length < before && sum && /Summary of/.test(sum.text) && after[0].role === 'user', 'SES-003: Compact folds the older turns into one summary turn after the first question (' + before + ' -> ' + after.length + ')');
  ok(await pg.locator('[data-testid^=srail-chg-][data-state=accepted]').count() === 1, 'the folded accepted change stays in Changes');
  ok(await pg.evaluate((id) => /Superstructure/.test(window.__wsApp.sessions.get(id).title), sid), 'the session keeps its title');
  if (SHOTS) await pg.locator('[data-testid=srail]').screenshot({ path: SHOTS + '/rail-session.png' }).catch(() => {});

  // SES-007: an optimize runs as a background task with its age and Stop
  await pg.evaluate(() => window.__wsApp.runOptimize()); await pg.waitForTimeout(600);
  const running = await count(pg, '[data-testid=srail-task-opt]');
  ok(running === 1 && /\d+ s/.test(await text(pg, '[data-testid=srail-task-opt]')), 'SES-007: Optimize shows a running row with its age');
  if (running) {
    await pg.locator('[data-testid=srail-stop-opt]').click(); await pg.waitForTimeout(1500);
    ok(await count(pg, '[data-testid=srail-task-opt]') === 0, 'Stop ends it');
    ok(/1 finished|[1-9]\d* finished/.test(await text(pg, '[data-testid=srail-n-tasks]')), 'and the finished count goes up');
  }

  // SES-008: a new session, then resume the first one: its thread and its 2 pane tabs come back
  await pg.locator('[data-testid=srail-new]').click(); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => window.__wsApp.state.agent.msgs.length) === 0, 'New session starts an empty thread');
  await send(pg, 'How many activities are critical?');
  await pg.evaluate(() => { const a = window.__wsApp, ws = a.state.ws, g = ws.groups.find(x => x.zone === 'home'); [...g.keys].forEach(k => a.wsClose(k)); a.wsOpen('F76'); }); await pg.waitForTimeout(800);
  await pg.locator('[data-testid=srail-switch]').click(); await wait(pg, '[data-testid=srail-dd]');
  ok(await count(pg, '[data-testid=srail-dd] [role=option]') >= 2, 'SES-008: the switcher lists the sessions of this schedule');
  await pg.locator('[data-testid="srail-s-' + sid + '"]').click(); await pg.waitForTimeout(1200);
  ok(await pg.evaluate(() => window.__wsApp.state.agent.sessionId) === sid && await pg.evaluate(() => window.__wsApp.state.agent.msgs.some(m => m.compact)), 'resuming loads its thread');
  ok(await pg.evaluate(() => { const ws = window.__wsApp.state.ws, g = ws.groups.find(x => x.zone === 'home'); return g ? g.keys.map(k => ws.wins[k].id).sort().join() : ''; }) === 'F102,F85', 'and its 2 pane tabs');

  // remembered per user
  await pg.locator('[data-testid=srail-toggle]').click(); await pg.waitForTimeout(200);
  ok(await pg.locator('[data-testid=srail]').getAttribute('data-open') === '0' && await pg.locator('[data-testid=srail-toggle]').getAttribute('aria-expanded') === 'false', 'the list icon closes the rail (aria-expanded false)');
  await pg.close();
  const again = await fresh(1600, 1000, ctx); await wait(again.pg, '[data-testid=srail]');
  ok(await again.pg.locator('[data-testid=srail]').getAttribute('data-open') === '0', 'closed is remembered after a reload');
  await again.pg.locator('[data-testid=srail-toggle]').click(); await again.pg.waitForTimeout(200);
  ok(await again.pg.locator('[data-testid=srail]').getAttribute('data-open') === '1', 'and the icon opens it again');
  ok(!errs.length && !again.errs.length, 'no page errors' + (errs.length || again.errs.length ? ': ' + [...errs, ...again.errs].slice(0, 2).join(' | ') : ''));
  await ctx.close();
}

// ---- 1024 px: starts closed, opens as an overlay, Esc closes it
{
  const { ctx, pg, errs } = await fresh(1024, 768);
  await demo(pg); await wait(pg, '[data-testid=srail]');
  ok(await pg.locator('[data-testid=srail]').getAttribute('data-open') === '0', 'SES-001: at 1024 px the rail starts closed');
  await pg.locator('[data-testid=srail-toggle]').click(); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid=srail]').getAttribute('data-overlay') === '1', 'and opens as an overlay');
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid=srail]').getAttribute('data-open') === '0', 'Esc closes it');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'srail-toggle', 'and the focus returns to the list icon');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

await b.close();
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
