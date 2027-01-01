// Home chat in the browser (chat-shell CH01-CH03, CHS-001..013, 020..030, 040..045). Offline (no /api/ai/shell server, the normal case):
// the chip reads Auto, the picker opens above the chip with today's model setup, Compare explains it needs credits or a key, the Skill menu
// sends its preset through the Assist path, the side-menu chats group, search, rename, pin, delete with Undo, New chat stays on Home and
// Places / Add-ins / Alerts are folded. Online: /api/ai/shell/* is mocked with page.route (a fake event stream), so the picker's locked row,
// Compare 2 of 2, the compare columns, a failing column with Retry and a one-model reply with its cost are checked without a server.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-home-chat-ui.mjs
import { chromium } from 'playwright';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch();
const fresh = async (setup) => {
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.route('**/api/agents/cli', r => r.fulfill({ status: 404, body: '' })); // hosted desk: the local desk auto-opens the Files pane on a chat (HOD), which test-home-od-ui covers
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
  if (setup) await setup(pg);
  await pg.goto(BASE + '/'); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForSelector('[data-testid=home-composer]', { timeout: 20000 }).catch(() => {});
  if (!(await pg.locator('[data-testid=home-side]').count())) await pg.locator('[data-testid=home-side-toggle]').click();
  return { ctx, pg, errs };
};
const count = (pg, sel) => pg.locator(sel).count();
const focused = (pg) => pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid);
const box = (pg, sel) => pg.locator(sel).first().boundingBox();

// ---- offline: composer, picker, skill, compare explained
{
  const { ctx, pg, errs } = await fresh();
  ok(/Auto/.test(await pg.locator('[data-testid=home-cmp-model]').innerText()), 'CHS-006: the model chip reads Auto');
  ok(/Skill/.test(await pg.locator('[data-testid=home-cmp-skill]').innerText()), 'CHS-007: the Skill chip');
  ok(await pg.locator('[data-testid=home-cmp-web]').getAttribute('aria-disabled') === 'true', 'CHS-008: web search is off offline, with the reason in its tip');
  const hint = await pg.locator('[data-testid=home-cmp-hint]').innerText();
  ok(/AI can make mistakes - check important info · Enter to send · Shift\+Enter for new line/.test(hint) && await count(pg, '[data-testid=home-cmp-hint] kbd') === 2, 'CHS-011: the hint under the card, two keys');
  ok(await count(pg, '[data-testid=home-composer] [data-testid=home-cmp-hint]') === 0, 'the hint sits outside the card');
  ok(await count(pg, '[data-testid=home-cmp-bill]') === 1, 'CHS-009 / 010: the billing row is in the card');
  // picker
  await pg.locator('[data-testid=home-cmp-model]').click();
  const pk = await box(pg, '[data-testid=hc-picker]'), chip = await box(pg, '[data-testid=home-cmp-model]');
  ok(pk && chip && pk.y + pk.height <= chip.y + 1, 'CHS-020 / Decision 7: the picker opens above the chip');
  ok(await focused(pg) === 'hc-pk-search', 'CHS-022: search has the focus');
  ok(await count(pg, '[data-testid=hc-pk-auto]') === 1 && await count(pg, '[data-testid=hc-pk-local\\:rules]') === 1, 'CHS-023: Auto first, then today\'s model setup (Rules)');
  ok(await pg.locator('[data-testid=hc-pk-auto]').getAttribute('aria-selected') === 'true', 'Auto is selected by default');
  ok(await count(pg, '[data-testid=hc-pk-setup]') === 1, 'offline: a Model setup link to the Models tab');
  await pg.keyboard.press('ArrowDown');
  ok(await pg.locator('#hc-pk-o1').getAttribute('class').then(c => /act/.test(c)), 'Down moves the highlight');
  await pg.keyboard.type('zzzz');
  ok(await count(pg, '[data-testid=hc-pk-none]') === 1 && /No models match/.test(await pg.locator('[data-testid=hc-pk-none]').innerText()), 'CHS-022: No models match');
  await pg.keyboard.press('Escape');
  ok(await count(pg, '[data-testid=hc-picker]') === 0 && await focused(pg) === 'home-cmp-model', 'Esc closes, focus back on the chip');
  await pg.locator('[data-testid=home-cmp-model]').click();
  await pg.locator('.home-ws').click();
  ok(await count(pg, '[data-testid=hc-picker]') === 0, 'an outside click closes the picker');
  // compare offline
  await pg.locator('[data-testid=home-cmp-model]').click();
  await pg.locator('[data-testid=hc-pk-compare]').click();
  ok(await count(pg, '[data-testid=hc-pk-offline]') === 1, 'offline Compare explains it needs Solvarium credits or a key');
  ok(await count(pg, '[data-testid=home-cmp-skill]') === 0 && await count(pg, '[data-testid=home-cmp-web]') === 0, 'CHS-007 / 008: Skill and web search hide in Compare');
  await pg.keyboard.press('Escape');
  await pg.locator('[data-testid=home-cmp-text]').fill('Show critical path');
  ok(await pg.locator('[data-testid=home-cmp-send]').isDisabled() && await count(pg, '[data-testid=home-cmp-cmp-offline]') === 1, 'offline Compare: Send is off and the note says why (nothing spins)');
  await pg.locator('[data-testid=home-cmp-model]').click(); await pg.locator('[data-testid=hc-pk-compare]').click(); await pg.keyboard.press('Escape');
  ok(/Auto/.test(await pg.locator('[data-testid=home-cmp-model]').innerText()) && await count(pg, '[data-testid=home-cmp-skill]') === 1, 'CHS-026: Compare off brings Auto, Skill and web search back');
  await pg.locator('[data-testid=home-cmp-text]').fill('');
  // skill
  await pg.locator('[data-testid=home-cmp-skill]').click();
  ok(await count(pg, '[data-testid=hc-skills] [role=menuitemradio]') === 7 && await count(pg, '[data-testid=hc-sk-all]') === 1, 'CHS-030: Auto, No skill, five skills, All skills…');
  const sk = await box(pg, '[data-testid=hc-skills]'), skc = await box(pg, '[data-testid=home-cmp-skill]');
  ok(sk && skc && sk.y + sk.height <= skc.y + 1, 'the skill menu opens above its chip');
  await pg.locator('[data-testid=hc-sk-all]').click();
  ok(await count(pg, '[data-testid=hc-skills] [role=menuitemradio]') === 14, 'All skills… lists the 14 presets');
  await pg.locator('[data-testid=hc-sk-back]').click();
  await pg.locator('[data-testid=hc-sk-dcma]').click();
  ok(/Schedule health \(DCMA\)/.test(await pg.locator('[data-testid=home-cmp-skill]').innerText()), 'the chip names the chosen skill');
  ok(await pg.locator('[data-testid=home-cmp-text]').inputValue() === '', 'the skill is never text in the box');
  ok(!(await pg.locator('[data-testid=home-cmp-send]').isDisabled()), 'a chosen skill makes Send live');
  const n0 = await pg.evaluate(() => window.__wsApp.state.agent.msgs.length);
  await pg.locator('[data-testid=home-cmp-send]').click();
  await pg.waitForSelector('[data-testid=home-thread]', { timeout: 10000 }).catch(() => {});
  const users = await pg.evaluate((k) => window.__wsApp.state.agent.msgs.slice(k).filter(m => m.role === 'user').map(m => m.text), n0);
  ok(users.length === 1 && users[0] === 'Run DCMA checks', 'offline: the skill sends its preset through the Assist path (' + JSON.stringify(users) + ')');
  await pg.waitForFunction(() => !window.__wsApp.state.agent.busy, null, { timeout: 30000 }).catch(() => {});
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'home', 'the user stays on Home');
  ok(errs.length === 0, 'no page errors offline' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- side menu: chats, groups, search, rename, pin, delete with Undo, New chat, folded groups
{
  const { ctx, pg, errs } = await fresh(async page => {
    // Keep the history flow inside the first hour, when subtracting 25 hours can skip Yesterday.
    const midnightPlus30 = await page.evaluate(() => +new Date(2026, 11, 31, 0, 30));
    await page.clock.setFixedTime(midnightPlus30);
  });
  await pg.evaluate(() => {
    const NOW = Date.now(), DAY = 86400000;
    const yesterday = new Date(NOW);
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(12, 0, 0, 0);
    const mk = (id, title, ago, extra = {}) => ({ id, title, project: '', version: '', preset: null, created: NOW - ago, updated: NOW - ago, turns: [{ role: 'user', text: title, t: 1 }, { role: 'agent', text: 'ok', t: 2 }], ...extra });
    const list = [mk('c1', 'Delay Groundworks scenarios', 60000), mk('c2', 'Weekly look-ahead', 120000, { pinned: true }), mk('c3', 'Holiday calendar check', NOW - yesterday.getTime()), mk('c4', 'Import the P6 XER', 3 * DAY, { pinned: true }), mk('c5', 'Level resources for Crew B', 2 * DAY), mk('c6', 'Old one', 40 * DAY)];
    const app = window.__wsApp; list.forEach(s => app.sessions.remove(s.id));
    localStorage.setItem('airl.agent.sessions.v1', JSON.stringify([...list, ...JSON.parse(localStorage.getItem('airl.agent.sessions.v1') || '[]')]));
    app.setState(s => ({ agent: { ...s.agent, sessRev: s.agent.sessRev + 1 } }));
  });
  const history = pg.getByTestId('home-history-pane');
  if (!await history.isVisible()) await pg.getByTestId('home-hist-toggle').click();
  await history.getByTestId('home-chat-c1').waitFor();
  const heads = await pg.locator('[data-testid=home-chats] .hc-gl').allInnerTexts();
  ok(JSON.stringify(heads) === JSON.stringify(['Today', 'Yesterday', 'Last 7 days', 'Older']), 'CHS-001: Today, Yesterday, Last 7 days, Older (' + heads.join(', ') + ')');
  const ids = await pg.locator('[data-testid=home-chats] .hc-row').evaluateAll(els => els.map(e => e.dataset.testid.replace('home-chat-', '')));
  ok(ids.indexOf('c2') < ids.indexOf('c1') && ids.indexOf('c4') < ids.indexOf('c5'), 'CHS-001: a pinned chat sorts to the top of its own group');
  ok(await count(pg, '[data-testid=home-chat-c2] .hc-pin') === 1 && await count(pg, '[data-testid=home-chat-c1] .hc-pin') === 0, 'Decision 2: a pin icon, no Pinned header');
  // search
  await pg.locator('[data-testid=home-chat-search]').fill('delay');
  ok(await count(pg, '[data-testid=home-chats] .hc-row') === 1 && await count(pg, '[data-testid=home-chat-c1] mark') === 1, 'CH01 search: one result list, the match marked');
  await pg.locator('[data-testid=home-chat-search]').press('Escape');
  ok(await pg.locator('[data-testid=home-chat-search]').inputValue() === '' && await history.isVisible(), 'Esc clears the search and keeps History open');
  // open a chat: thread in place on Home
  await pg.locator('[data-testid=home-chat-c3] .home-sr').click();
  await pg.waitForSelector('[data-testid=home-thread]', { timeout: 5000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-thread]') === 1 && await pg.evaluate(() => window.__wsApp.state.tab) === 'home', 'clicking a chat opens its thread on Home');
  ok(await count(pg, '[data-testid=home-side]') === 0, 'HOD-005: a chat with messages hides the side menu automatically (home-opendesign-cores.md#homesidejs)');
  await pg.locator('[data-testid=home-side-toggle]').click();
  await pg.waitForSelector('[data-testid=home-chat-c3]', { timeout: 5000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-side]') === 1 && await count(pg, '[data-testid=home-thread]') === 1, 'HOD-005: Show opens the side menu again during the chat, the thread stays');
  ok(await pg.locator('[data-testid=home-chat-c3]').getAttribute('class').then(c => /\bon\b/.test(c)), 'the open chat is highlighted');
  // rename
  await pg.locator('[data-testid=home-chat-more-c5]').click();
  ok(await count(pg, '[data-testid=home-chat-menu] [role=menuitem]') === 4, 'CHS-003: Rename, Pin, Archive, Delete');
  await pg.locator('[data-testid=home-chat-m-rename]').click();
  await pg.locator('[data-testid=home-chat-rename]').fill('Crew B levelling');
  await pg.keyboard.press('Enter');
  ok(/Crew B levelling/.test(await pg.locator('[data-testid=home-chat-c5]').innerText()), 'Rename sets the title');
  ok(await pg.evaluate(() => window.__wsApp.sessions.get('c5').title) === 'Crew B levelling', 'the new title is in the session store');
  // pin
  await pg.locator('[data-testid=home-chat-more-c1]').click(); await pg.locator('[data-testid=home-chat-m-pin]').click();
  ok(await count(pg, '[data-testid=home-chat-c1] .hc-pin') === 1, 'Pin puts the pin icon on the row');
  // archive then restore
  await pg.locator('[data-testid=home-chat-more-c6]').click(); await pg.locator('[data-testid=home-chat-m-archive]').click();
  ok(await pg.evaluate(() => window.__wsApp.sessions.get('c6').archived) === true, 'Archive keeps the chat in the store');
  ok(await count(pg, '[data-testid=home-side-fold-archived]') === 1, 'an Archived group appears');
  ok(await count(pg, '[data-testid=home-chat-c6]') === 0, 'the Archived group starts closed');
  await pg.locator('[data-testid=home-side-fold-archived]').click();
  ok(await count(pg, '[data-testid=home-chat-c6]') === 1, 'open Archived to see the chat');
  await pg.locator('[data-testid=home-chat-more-c6]').click();
  ok(await count(pg, '[data-testid=home-chat-m-restore]') === 1, 'the row menu offers Restore');
  await pg.locator('[data-testid=home-chat-m-restore]').click();
  ok(await pg.evaluate(() => window.__wsApp.sessions.get('c6').archived) === false && await count(pg, '[data-testid=home-chat-c6]') === 1, 'Restore puts it back in the date groups');
  // delete with Undo
  await pg.locator('[data-testid=home-chat-more-c4]').click(); await pg.locator('[data-testid=home-chat-m-delete]').click();
  ok(await count(pg, '[data-testid=home-chat-c4]') === 1, 'Delete needs a second click');
  await pg.locator('[data-testid=home-chat-m-delete]').click();
  ok(await count(pg, '[data-testid=home-chat-c4]') === 0 && await count(pg, '[data-testid=home-chat-undo-toast]') === 1, 'the chat leaves the list and a toast offers Undo');
  await pg.locator('[data-testid=home-chat-undo]').click();
  ok(await count(pg, '[data-testid=home-chat-c4]') === 1 && await pg.evaluate(() => !!window.__wsApp.sessions.get('c4')), 'Undo brings it back');
  await pg.locator('[data-testid=home-chat-more-c4]').click(); await pg.locator('[data-testid=home-chat-m-delete]').click(); await pg.locator('[data-testid=home-chat-m-delete]').click();
  await pg.waitForTimeout(8600);
  ok(await pg.evaluate(() => !window.__wsApp.sessions.get('c4')) && await count(pg, '[data-testid=home-chat-undo-toast]') === 0, 'after 8 s the session is removed from the store');
  // New chat stays on Home
  if (!(await count(pg, '[data-testid=home-history-pane]'))) { await pg.locator('[data-testid=home-hist-toggle]').click(); await pg.waitForTimeout(200); } // the chat list lives in the History pane (a Files pane hides it below 1440 px); its header holds New chat
  await pg.locator('[data-testid=home-hist-new]').click(); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'home' && await count(pg, '[data-testid=home-thread]') === 0 && await count(pg, '[data-testid=home-greeting]') === 1, 'CHS-002: New chat starts fresh and stays on Home');
  // folded groups: Schedules, Today, Places
  ok(await pg.locator('[data-testid=home-side-fold-schedules]').getAttribute('aria-expanded') === 'true', 'Schedules starts open');
  await pg.locator('[data-testid=home-side-fold-schedules]').click();
  ok(await pg.locator('[data-testid=home-side-fold-schedules]').getAttribute('aria-expanded') === 'false', 'Schedules collapses on click');
  await pg.locator('[data-testid=home-side-fold-schedules]').click();
  ok(await pg.locator('[data-testid=home-side-fold-schedules]').getAttribute('aria-expanded') === 'true', 'Schedules expands on click');

  ok(await pg.locator('[data-testid=home-side-fold-today]').getAttribute('aria-expanded') === 'true', 'Today starts open');
  await pg.locator('[data-testid=home-side-fold-today]').click();
  ok(await pg.locator('[data-testid=home-side-fold-today]').getAttribute('aria-expanded') === 'false', 'Today collapses on click');
  await pg.locator('[data-testid=home-side-fold-today]').click();
  ok(await pg.locator('[data-testid=home-side-fold-today]').getAttribute('aria-expanded') === 'true', 'Today expands on click');

  ok(await count(pg, '[data-testid=home-side-projects]') === 0 && await pg.locator('[data-testid=home-side-fold-places]').getAttribute('aria-expanded') === 'false', 'Decision 1: Places starts folded');
  await pg.locator('[data-testid=home-side-fold-places]').click();
  ok(await count(pg, '[data-testid=home-side-projects]') === 1, 'a click opens the group, its items unchanged');
  ok(errs.length === 0, 'no page errors in the side menu' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- online (mocked /api/ai/shell/*): locked row, Compare 2 of 2, columns, one fails and retries, a one-model reply with its cost
{
  const ME = { plan: 'free', mode: 'credits', wallet: 'personal', balance: { personal: { balance: 240, starter: 40, monthly: 0, purchased: 200, starterExpiresAt: null }, org: null },
    limits: { dailyCreditMessages: 20, usedToday: 0, compareMax: 2, compareRunsPerDay: 3, compareRunsUsed: 0, models: 'standard', fairUse: null }, byok: { status: 'unset', provider: null, hint: null, models: [] } };
  const MODELS = [{ id: 'claude-sonnet', name: 'Claude Sonnet 5.5', vendor: 'Anthropic', tier: 'standard', vision: true, cost: 2, locked: false },
    { id: 'claude-opus', name: 'Claude Opus 5.5', vendor: 'Anthropic', tier: 'premium', vision: true, cost: 3, locked: true },
    { id: 'gpt', name: 'GPT-5.5', vendor: 'OpenAI', tier: 'standard', vision: true, cost: 2, locked: false },
    { id: 'gemini-flash', name: 'Gemini 3.8 Flash', vendor: 'Google', tier: 'standard', vision: true, cost: 1, locked: false }];
  const sse = (frames) => frames.map(([e, d]) => 'event: ' + e + '\ndata: ' + JSON.stringify(d) + '\n\n').join('');
  let turns = 0;
  const { ctx, pg, errs } = await fresh(async (p) => {
    await p.route('**/api/ai/shell/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ME) }));
    await p.route('**/api/ai/shell/models*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MODELS) }));
    await p.route('**/api/ai/shell/turn', r => {
      const body = JSON.parse(r.request().postData() || '{}'); turns++;
      if (body.models.length === 2) return r.fulfill({ status: 200, contentType: 'text/event-stream', body: sse([['start', { turnId: body.turnId, columns: body.models.map((m, i) => ({ col: i, model: m, name: MODELS.find(x => x.id === m).name })), hold: 4 }],
        ['delta', { col: 0, text: 'Groundworks is critical.' }], ['done', { col: 0, usage: { inTok: 100, outTok: 200, credits: 2 } }],
        ['error', { col: 1, code: 'upstream_error', message: 'the provider timed out.', cta: null }], ['end', { turnId: body.turnId, balance: ME.balance.personal }]]) });
      return r.fulfill({ status: 200, contentType: 'text/event-stream', body: sse([['start', { turnId: body.turnId, columns: [{ col: 0, model: body.models[0], name: 'GPT-5.5' }], hold: 2 }],
        ['delta', { col: 0, text: 'Retried answer.' }], ['done', { col: 0, usage: { inTok: 10, outTok: 20, credits: 1 } }], ['end', { turnId: body.turnId, balance: null }]]) });
    });
  });
  await pg.waitForTimeout(500);
  await pg.locator('[data-testid=home-cmp-model]').click();
  ok(await count(pg, '[data-testid=hc-pk-claude-opus] .hc-pre') === 1 && await count(pg, '[data-testid=hc-pk-claude-sonnet] .hc-bar') === 1, 'CHS-024: Premium badge and the cost bars in credits mode');
  await pg.locator('[data-testid=hc-pk-claude-opus]').click();
  ok(await count(pg, '[data-testid=hc-pk-lock]') === 1 && /Auto/.test(await pg.locator('[data-testid=home-cmp-model]').innerText()), 'CHS-027: a locked row opens Upgrade to unlock and never selects');
  await pg.locator('[data-testid=hc-pk-compare]').click();
  ok(await pg.locator('[data-testid=hc-pk-count]').innerText() === '2/2', 'CHS-025 / 044: Free compares 2, counter 2/2, first two preselected');
  await pg.locator('[data-testid=hc-pk-gemini-flash]').click();
  ok(await pg.locator('[data-testid=hc-pk-max]').getAttribute('class').then(c => /warn/.test(c)) && await pg.locator('[data-testid=hc-pk-count]').innerText() === '2/2', 'a 3rd model is blocked with Up to 2 models');
  await pg.keyboard.press('Escape');
  ok(/2 models selected/.test(await pg.locator('[data-testid=home-cmp-model]').innerText()), 'the chip reads 2 models selected');
  ok(/≈ 4 credits/.test(await pg.locator('[data-testid=home-cmp-est]').innerText()), 'the cost hint adds the two models up');
  await pg.locator('[data-testid=home-cmp-text]').fill('Which activities push the finish out?');
  await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-testid=hc-compare]', { timeout: 10000 }).catch(() => {});
  ok(await count(pg, '[data-testid=hc-compare] .hc-cl') === 2, 'CHS-040: two columns in the thread');
  ok(await pg.locator('[data-testid=hc-col-status-0]').innerText() === 'Done' && await pg.locator('[data-testid=hc-col-status-1]').innerText() === 'Error', 'CHS-041 / 043: one column done, one failed');
  ok(/≈ 2 credits/.test(await pg.locator('[data-testid=hc-col-0] .hc-clf').innerText()) && /Not charged/.test(await pg.locator('[data-testid=hc-col-1] .hc-clf').innerText()), 'CHS-042: the cost of each column, the failed one not charged');
  ok(/Total ≈ 2 credits/.test(await pg.locator('[data-testid=hc-total]').innerText()), 'the Total line');
  await pg.locator('[data-testid=hc-col-retry-1]').click();
  await pg.waitForFunction(() => /Retried answer/.test((document.querySelector('[data-testid=hc-col-1]') || {}).innerText || ''), null, { timeout: 5000 }).catch(() => {});
  ok(/Retried answer/.test(await pg.locator('[data-testid=hc-col-1]').innerText()) && /Groundworks is critical/.test(await pg.locator('[data-testid=hc-col-0]').innerText()), 'Retry restarts only that column');
  ok(/Total ≈ 3 credits/.test(await pg.locator('[data-testid=hc-total]').innerText()), 'the total updates after the retry');
  await pg.locator('[data-testid=hc-col-menu-0]').click(); await pg.locator('[data-testid=hc-col-continue-0]').click();
  ok(await count(pg, '[data-testid=hc-folded]') === 1 && await count(pg, '[data-testid=hc-compare] .hc-cl') === 1, 'Continue with this model folds the others into one line');
  ok(/Claude Sonnet 5\.5/.test(await pg.locator('[data-testid=home-cmp-model]').innerText()), 'and the chip goes on with that model alone');
  const saved = await pg.evaluate(() => { const m = window.__wsApp.state.agent.msgs.find(x => x.compare && x.compare.cols.length === 2); return m && m.compare.chosen; });
  ok(saved === 0, 'the settled run and the choice are saved in the chat message');
  await pg.locator('[data-testid=home-cmp-text]').fill('One more question');
  await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-testid=hc-one]', { timeout: 5000 }).catch(() => {});
  ok(/≈ 1 credit/.test(await pg.locator('[data-testid=hc-one]').innerText()), 'CHS-013: a one-model reply shows its cost under it');
  ok(turns === 3 && errs.length === 0, 'three turns reached the server, no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}
// ---- gate before the stream: the draft stays, nothing is pushed, nothing spins
{
  const ME = { plan: 'free', mode: 'credits', wallet: 'personal', balance: { personal: { balance: 240, starter: 0, monthly: 0, purchased: 240, starterExpiresAt: null }, org: null }, limits: { compareMax: 2 }, byok: { status: 'unset', models: [] } };
  const { ctx, pg, errs } = await fresh(async (p) => {
    await p.route('**/api/ai/shell/me', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ME) }));
    await p.route('**/api/ai/shell/models*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 'gpt', name: 'GPT-5.5', vendor: 'OpenAI', tier: 'standard', cost: 2 }, { id: 'gem', name: 'Gemini', vendor: 'Google', tier: 'standard', cost: 1 }]) }));
    await p.route('**/api/ai/shell/turn', r => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ code: 'compare_limit', message: 'The Free plan includes 3 compare runs a day.', cta: { label: 'Use my API key', action: 'byok' } }) }));
  });
  await pg.waitForTimeout(500);
  await pg.locator('[data-testid=home-cmp-model]').click(); await pg.locator('[data-testid=hc-pk-compare]').click(); await pg.keyboard.press('Escape');
  const n0 = await pg.evaluate(() => window.__wsApp.state.agent.msgs.length);
  await pg.locator('[data-testid=home-cmp-text]').fill('Same question again'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(600);
  ok(await pg.locator('[data-testid=home-cmp-text]').inputValue() === 'Same question again', 'CHS-044: a compare_limit gate keeps the draft');
  ok(await pg.evaluate((k) => window.__wsApp.state.agent.msgs.length === k, n0), 'nothing is pushed to the chat');
  ok(await count(pg, '[data-testid=home-cmp-send]') === 1, 'Send is back, no spinner');
  ok(errs.length === 0, 'no page errors on a gate' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}
await b.close();
console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
