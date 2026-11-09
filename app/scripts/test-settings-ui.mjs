// UI walk of the Settings page (chat-shell CH07-CH14): every page renders, the nav and its badges, Ctrl + F search with a row pick and Esc,
// Back to app, #tab=models lands on AI Provider Accounts with every control of the old Models tab present and working the same (a pick swaps
// the open form, typed text survives, Save writes the provider, Custom id, the Agent apply select, the benchmark Run), and the update pop-up
// (desktop sidecar mocked: Update now posts download, Restart now once ready, Later hides it for that version, the nav dot stays).
// Puts the setup back as it found it. Needs a dev server: UI_URL (default http://127.0.0.1:33033), started with SOLV_API_URL pointing nowhere
// so no sign-in page shows. SKIPS when nothing answers.
//   node scripts/test-settings-ui.mjs
import { chromium } from 'playwright';

const BASE = (process.env.UI_URL || 'http://127.0.0.1:33033').replace(/\/$/, '');
let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
try { await fetch(BASE + '/'); } catch { console.log('SKIP: no dev server at ' + BASE); process.exit(0); }

const PAGES = ['chat', 'agents', 'lab', 'accounts', 'orch', 'bench', 'solvers', 'ready', 'general', 'onboard', 'integ', 'team', 'billing', 'updates'];
const LEGACY = { agents: 'models-tab-agents', accounts: 'models-tab-conn', orch: 'models-tab-orch', bench: 'models-tab-bench', solvers: 'models-tab-solvers' };
const navId = (p) => LEGACY[p] || 'settings-nav-' + p;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const page = await ctx.newPage(), errors = [];
page.on('pageerror', e => errors.push(e.message));
const tid = (id) => '[data-testid="' + id + '"]';
const open = async (p) => { await page.click(tid(navId(p))); await page.waitForSelector(tid('settings-p-' + p), { timeout: 10000 }); };
let restore = null;
try {
  console.log('shell, nav and every page (CHS-200, CHS-202)');
  await page.goto(BASE + '/#tab=settings');
  await page.waitForSelector(tid('settings-page'), { timeout: 90000 });
  await page.waitForTimeout(1200);
  const groups = await page.$$eval('.s-nav .s-ng', x => x.map(e => e.textContent.trim()));
  ok(groups.join('|') === 'AI capabilities|Quality|Set up|Account', 'nav groups: ' + groups.join(' | '));
  ok((await page.$$('.s-nav .s-ni')).length === 14, 'fourteen nav items');
  ok(await page.getAttribute(tid('settings-nav-general'), 'aria-current') === 'page', '#tab=settings opens General (aria-current=page)');
  ok(/optional/i.test(await page.textContent(tid('models-tab-conn'))) && /beta/i.test(await page.textContent(tid('settings-nav-integ'))), 'OPTIONAL on AI Provider Accounts, BETA on Integrations');
  ok(await page.isVisible(tid('settings-scope')) && /Personal/.test(await page.textContent(tid('settings-scope'))), 'scope bar shows Personal with the page hint');
  for (const p of PAGES) {
    await open(p);
    const h = await page.textContent(tid('settings-p-' + p) + ' h1, .s-col:not([hidden]) .s-h');
    ok(!!h && await page.getAttribute(tid(navId(p)), 'aria-current') === 'page', 'page ' + p + ' renders: ' + h);
  }

  console.log('search (CHS-201)');
  await page.click('.s-h'); // focus off any field
  await page.keyboard.press('Control+f');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'settings-search', 'Ctrl + F focuses the search box (Find does not take it)');
  await page.keyboard.type('key');
  await page.waitForSelector(tid('settings-results'));
  ok(await page.isVisible(tid('settings-hits-accounts')) && await page.isVisible(tid('settings-hits-billing')), '"key" lists AI Provider Accounts and Billing & credits');
  ok(!(await page.$(tid('settings-nav-general'))), 'the nav hides pages with no match');
  ok((await page.$$(tid('settings-results') + ' mark')).length > 0, 'the match is marked in the result rows');
  await page.fill(tid('settings-search'), 'orch');
  ok((await page.$$eval('.s-nav mark', x => x.map(e => e.textContent))).includes('Orch'), 'the match is marked in the nav item');
  await page.fill(tid('settings-search'), 'zzqqxx');
  ok(await page.isVisible(tid('settings-nomatch')), '"No matching settings." for a word nothing has');
  await page.press(tid('settings-search'), 'Escape');
  ok(await page.inputValue(tid('settings-search')) === '' && (await page.$$('.s-nav .s-ni')).length === 14, 'Esc clears the box and the full nav returns');
  await page.fill(tid('settings-search'), 'undo');
  await page.click(tid('settings-hit-ge_undo'));
  await page.waitForSelector(tid('settings-p-general'));
  ok(await page.$eval('[data-srow="ge_undo"]', e => e.classList.contains('s-hl')), 'a picked row opens its page with the row highlighted');

  console.log('Back to app');
  await page.evaluate(() => { window.location.hash = '#tab=gantt'; });
  await page.waitForTimeout(2000);
  await page.evaluate(() => { window.location.hash = '#tab=settings'; });
  await page.waitForSelector(tid('settings-page'));
  await page.click(tid('settings-back'));
  await page.waitForTimeout(800);
  ok(!(await page.$(tid('settings-page'))) && /tab=gantt/.test(await page.evaluate(() => location.hash)), 'Back to app returns to the tab you came from (gantt)');

  console.log('full page (CHS-200): the workspace panes step aside on Settings and come back after Back to app');
  const PANES = ['nav-body', 'bp-panel', 'insp-panel', 'agent-fab']; // Navigator, bottom panel, right panel, Skedy button
  const panes = () => page.evaluate((ids) => ids.filter(i => document.querySelector('[data-testid="' + i + '"]')), PANES);
  await page.evaluate(() => { window.location.hash = '#tab=dash'; });
  await page.waitForTimeout(2500);
  ok((await page.evaluate(() => !!(window.__wsApp && window.__wsApp.project && window.__wsApp.project.activities.length))) , 'a project is open (the demo)');
  const before = await panes();
  ok(before.length === PANES.length, 'Dashboard shows the Navigator, bottom panel, right panel and Skedy button (' + before.join(', ') + ')');
  await page.evaluate(() => { window.location.hash = '#tab=settings'; });
  await page.waitForSelector(tid('settings-page'));
  await page.waitForTimeout(500);
  const during = await panes();
  ok(!during.length, 'Settings is a full page: none of them around it' + (during.length ? ' (still: ' + during.join(', ') + ')' : ''));
  await page.click(tid('settings-back'));
  await page.waitForTimeout(1500);
  ok((await panes()).join() === before.join(), 'Back to app: the same panes are back, as they were');

  console.log('#tab=models: the old Models tab, every control (no control lost)');
  await page.goto(BASE + '/#tab=models');
  await page.waitForSelector(tid('models-tab'), { timeout: 90000 });
  await page.waitForTimeout(1500); // the saved setup arrives from the server
  ok(await page.getAttribute(tid('models-tab-conn'), 'aria-current') === 'page' && await page.isVisible(tid('aic-accounts')), '#tab=models opens Settings on AI Provider Accounts');
  const local = !!(await page.$(tid('aic-hosts')));
  const groups2 = await page.$$eval('[data-testid^=settings-pv-group-]', x => x.map(e => e.dataset.testid.replace('settings-pv-group-', '')));
  ok(groups2.join() === 'popular,more,local,login' || groups2.join() === 'popular,more,local', 'one column in the board order: ' + groups2.join(', '));
  const rows = await page.$$eval('[data-testid^=model-row-]', x => x.map(e => e.dataset.testid.replace('model-row-', '')));
  ok(!rows.includes('andalai'), 'andalai.com is not offered (D9; it stays reachable only once set up)');
  const pills = await page.$$('[data-testid=models-health] [role=img][data-on]');
  ok(pills.length === rows.length && rows.length >= 10, 'every provider has a row with its status (' + rows.length + ')');
  for (const id of rows) {
    const has = await page.evaluate((i) => ['model-card-', 'model-pick-', 'model-connect-'].every(p => document.querySelector('[data-testid="' + p + i + '"]')), id);
    if (!has) ok(false, 'provider ' + id + ': card, model pick and connect');
  }
  ok(true, 'every provider has its card, Model select and Save & test / Connect');
  ok((await page.$$eval('form[data-testid^=model-card-]:not([hidden])', f => f.length)) <= 1, 'at most one provider form open');
  await page.click(tid('model-row-custom'));
  const url = page.locator(tid('model-card-custom') + ' input[name=baseUrl]'), was = await url.inputValue();
  restore = was;
  await url.fill('https://unsaved.example/v1');
  await page.click(tid('model-row-ollama'));
  ok(!(await page.isVisible(tid('model-card-custom'))) && await page.isVisible(tid('model-card-ollama')), 'opening another row swaps the open form');
  await open('solvers');
  ok(await page.isVisible(tid('models-solver-cpm')) && (await page.$$('[data-testid^=models-solver-]')).length === 5, 'Solvers lists the five solvers');
  await open('accounts');
  await page.click(tid('model-row-custom'));
  ok((await url.inputValue()) === 'https://unsaved.example/v1', 'unsaved text survives a row pick and a page change');
  await url.fill('https://saved.example/v1');
  await page.click(tid('model-save-custom'));
  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForSelector(tid('models-tab'), { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.click(tid('model-row-custom'));
  ok((await page.locator(tid('model-card-custom') + ' input[name=baseUrl]').inputValue()) === 'https://saved.example/v1', 'Save stores the base URL (same save call as the Models tab)');
  await page.locator(tid('model-card-custom') + ' input[name=baseUrl]').fill(was);
  await page.click(tid('model-save-custom'));
  await page.waitForTimeout(800);
  restore = null;
  await page.selectOption(tid('model-pick-custom'), '__custom__');
  ok(await page.isVisible(tid('model-custom-custom')), 'Model: "Custom id…" opens the free field');
  await page.keyboard.press('Escape');
  await open('agents');
  ok(await page.isVisible(tid('aic-agent-skedy') + ' ' + tid('models-default')) && await page.isVisible(tid('models-apply-mode')), 'Agents: Skedy carries Answer with, Model and Agent apply');
  const apply = await page.inputValue(tid('models-apply-mode')), other = apply === 'auto' ? 'accept' : 'auto';
  await page.selectOption(tid('models-apply-mode'), other);
  await page.waitForTimeout(300);
  ok(await page.inputValue(tid('models-apply-mode')) === other, 'Agent apply changes (' + apply + ' → ' + other + ')');
  await page.selectOption(tid('models-apply-mode'), apply);
  await page.waitForSelector(tid('agent-memory-plan-schedule-bot'));
  await page.click(tid('agent-memory-plan-schedule-bot'));
  ok(await page.isVisible(tid('agent-memory-body-plan-schedule-bot')) && await page.isVisible(tid('agent-mention-plan-schedule-bot')), "Skedy's team: Memory opens inline, Mention is there");
  if (local) ok(await page.isVisible(tid('aic-refresh')) && await page.isVisible(tid('aic-detected')) && await page.isVisible(tid('aic-agent-on-claude-code')), 'Agents (local server): N detected, Refresh, the Claude Code switch');
  else ok(await page.isVisible(tid('aic-local-only')), 'Agents (no local server): says where detection works');
  await open('orch');
  ok(await page.isVisible(tid('aic-task-chat')) && await page.isVisible(tid('aic-task-decide')) && await page.isVisible(tid('aic-task-risk')), 'Orchestration: the three tasks');
  ok(local ? await page.isVisible(tid('aic-fallback')) : await page.isVisible(tid('aic-local-only')), 'Orchestration: the fallback order (or where it works)');
  await open('ready');
  ok(await page.isVisible(tid('models-readiness')) && (await page.$$(tid('models-readiness') + ' [data-ok]')).length > 0, 'Readiness: the checks with a glyph each');
  await open('bench');
  ok(/Not run yet/.test(await page.innerText(tid('models-bench'))), 'Accuracy benchmark: not run yet');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.waitForFunction(() => /\d+\/\d+/.test(document.querySelector('[data-testid=models-bench]').innerText), null, { timeout: 60000 }).catch(() => null);
  ok(/\d+\/\d+/.test(await page.innerText(tid('models-bench'))), 'Run fills the results table (same ms.onBench)');

  console.log('Skill Lab and Quality seams, solv:settings-open');
  await page.goto(BASE + '/#tab=home');
  await page.reload();
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('solv:settings-open', { detail: { page: 'lab' } }))); // what openSkillLab() sends (Home "All skills…")
  await page.waitForSelector(tid('skilllab-page'), { timeout: 15000 }).catch(() => null);
  ok(await page.isVisible(tid('skilllab-page')) && await page.getAttribute(tid('settings-nav-lab'), 'aria-current') === 'page', 'the event from Home opens Settings on Skill Lab');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('solv:settings-open', { detail: { page: 'ready' } })));
  await page.waitForSelector(tid('quality-ready'), { timeout: 10000 }).catch(() => null);
  ok(await page.isVisible(tid('quality-ready')) && await page.isVisible(tid('models-readiness')), 'with Settings open the event switches the page: Readiness (CH24) above the old readiness list');
  await open('bench');
  ok(await page.isVisible(tid('quality-bench')) && await page.isVisible(tid('models-bench')), 'Accuracy benchmark: the CH22 page and the old panel with its Run');
  await open('solvers');
  ok(await page.isVisible(tid('quality-solvers')) && await page.isVisible(tid('models-solvers')), 'Solvers: the CH23 page and the old solver table');

  console.log('Billing: the chat shell sheets, signed out and with GET /api/ai/shell/me mocked');
  await open('billing');
  await page.click(tid('settings-bi-wallet'));
  await page.waitForSelector(tid('cbill-wallet'), { timeout: 10000 }).catch(() => null);
  ok(/Sign in/.test(await page.textContent(tid('cbill-wallet')).catch(() => '')), 'signed out: the wallet sheet says to sign in, no numbers');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  ok(!(await page.$(tid('cbill-wallet'))), 'Esc closes the sheet');
  const me = { plan: 'free', mode: 'credits', wallet: 'personal', balance: { personal: { balance: 240, starter: 50, monthly: 0, purchased: 190, starterExpiresAt: null }, org: null },
    limits: { dailyCreditMessages: 20, usedToday: 3, compareMax: 2, compareRunsPerDay: 3, compareRunsUsed: 0, models: 'standard', fairUse: null }, byok: { status: 'unset', provider: null, hint: null, models: [] } };
  await ctx.route('**/api/ai/shell/me', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(me) }));
  await ctx.route('**/api/ai/shell/wallet**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...me.balance.personal, rows: [] }) }));
  await page.reload();
  await page.waitForSelector(tid('settings-bi-wallet'), { timeout: 90000 });
  await page.click(tid('settings-bi-wallet'));
  await page.waitForSelector(tid('cbill-bal'), { timeout: 10000 }).catch(() => null);
  ok(/240/.test(await page.textContent(tid('cbill-bal')).catch(() => '')), 'signed in (mocked): the wallet sheet shows 240 credits');
  await page.keyboard.press('Escape');
  await page.click(tid('settings-bi-plans'));
  await page.waitForTimeout(800);
  ok(/Free/.test(await page.textContent('[role=dialog]').catch(() => '')), 'Compare plans opens the plans sheet');
  await page.keyboard.press('Escape');
  await ctx.unroute('**/api/ai/shell/me'); await ctx.unroute('**/api/ai/shell/wallet**');

  console.log('update pop-up (CHS-290) with the desktop sidecar mocked');
  const posts = [];
  let state = 'available';
  await ctx.route('**/api/desktop/update**', (route) => {
    const r = route.request(), m = /\/update\/(\w+)$/.exec(r.url());
    if (r.method() === 'POST' && m) { posts.push(m[1]); if (m[1] === 'download') state = 'ready'; }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ enabled: true, state, current: '1.2.0', latest: { version: '1.3.0' } }) });
  });
  await page.evaluate(() => { try { localStorage.removeItem('airl.update.later'); } catch { /* none */ } });
  await page.goto(BASE + '/#tab=home');
  await page.reload(); // a hash-only goto does not load the page again
  await page.waitForSelector(tid('update-popup'), { timeout: 90000 }).catch(() => null);
  const isDesk = new URL(BASE).hostname === '127.0.0.1';
  if (!isDesk) console.log('  SKIP desktop pop-up: UI_URL is not 127.0.0.1');
  else {
    ok(/1\.3\.0/.test(await page.textContent(tid('update-popup'))) && /1\.2\.0/.test(await page.textContent(tid('update-popup'))), 'pop-up: "Update available · 1.3.0", you have 1.2.0');
    await page.click(tid('update-now'));
    await page.waitForFunction(() => document.querySelector('[data-testid=update-popup]') && document.querySelector('[data-testid=update-popup]').dataset.state === 'ready', null, { timeout: 5000 }).catch(() => null);
    ok(posts.includes('download') && /Restart now/.test(await page.textContent(tid('update-popup'))), 'Update now posts download; once ready the button is Restart now');
    await page.click(tid('update-later'));
    ok(!(await page.$(tid('update-popup'))), 'Later closes it');
    await page.reload();
    await page.waitForTimeout(2500);
    ok(!(await page.$(tid('update-popup'))), 'Later holds for 1.3.0 after a reload');
    await page.evaluate(() => { window.location.hash = '#tab=settings'; });
    await page.waitForSelector(tid('settings-update-dot'), { timeout: 10000 }).catch(() => null);
    ok(await page.isVisible(tid('settings-update-dot')), 'the dot on Updates & licences stays');
    await open('updates');
    ok(/1\.3\.0/.test(await page.textContent(tid('settings-upd-ready'))), 'Updates page: "Version 1.3.0 is ready" with Restart now');
  }
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} finally {
  if (restore !== null) { // put the custom base URL back when a check failed half-way
    try { await page.goto(BASE + '/#tab=models'); await page.waitForSelector(tid('model-row-custom'), { timeout: 60000 }); await page.click(tid('model-row-custom')); await page.locator(tid('model-card-custom') + ' input[name=baseUrl]').fill(restore); await page.click(tid('model-save-custom')); await page.waitForTimeout(800); } catch { /* best effort */ }
  }
  await browser.close();
}
console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
