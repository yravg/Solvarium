// UI walk of the Settings floating window (AHR30-AHR34 + floating-window revamp + round-1 audit fixes):
// verifies floating frame geometry/elevation, aria-modal + focus open/restore, 9 consolidated pages across 2 groups, aria-current nav,
// Ctrl + F search + clear button + results counter + layered Esc (clear then close even from search input),
// Back to app & close affordances restoring workspace panes, #tab=models & solv:settings-open legacy routes, localStorage page memory,
// Billing sheets, document-level zero horizontal overflow at 390/700/781/782, drawer geometry, mobile overlay isolation, and desktop update pop-up.
// Needs a dev server: UI_URL (default http://127.0.0.1:33033), started with SOLV_API_URL pointing nowhere so no sign-in page shows.
// SKIPS when nothing answers.
//   node scripts/test-settings-ui.mjs
import { chromium } from 'playwright';

const BASE = (process.env.UI_URL || 'http://127.0.0.1:33033').replace(/\/$/, '');
let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
try { await fetch(BASE + '/'); } catch { console.log('SKIP: no dev server at ' + BASE); process.exit(0); }

const PAGES = ['models', 'capabilities', 'memory', 'permissions', 'developers', 'quality', 'general', 'team', 'updates'];
const LEGACY = { models: 'models-tab-conn', quality: 'models-tab-bench' };
const navId = (p) => LEGACY[p] || 'settings-nav-' + p;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false }));
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({
      role: 'p6',
      welcomeDismissed: true,
      checklistOpen: false,
      checklistMinimized: true,
      done: {},
      toursDone: {},
      updatedAt: new Date().toISOString(),
    }));
  } catch { /* none */ }
});
const page = await ctx.newPage(), errors = [];
page.on('pageerror', e => errors.push(e.message));
const tid = (id) => '[data-testid="' + id + '"]';
const dismissWelcome = async () => {
  const btn = await page.$(tid('planner-welcome-dismiss'));
  if (btn) await btn.click().catch(() => {});
};
const open = async (p) => { await page.click(tid(navId(p))); await page.waitForSelector(tid('settings-p-' + p), { timeout: 10000 }); };
try {
  console.log('floating-window shell, dialog semantics, nav and all 9 consolidated pages');
  await page.goto(BASE + '/#tab=settings');
  await page.waitForSelector(tid('settings-page'), { timeout: 90000 });
  await page.waitForSelector(tid('settings-window'), { timeout: 10000 });
  await dismissWelcome();
  await page.waitForTimeout(800);
  const frameBox = await page.evaluate(() => {
    const stage = document.querySelector('[data-testid="settings-page"]');
    const win = document.querySelector('[data-testid="settings-window"]');
    if (!stage || !win) return null;
    const sr = stage.getBoundingClientRect(), wr = win.getBoundingClientRect(), cs = getComputedStyle(win), scs = getComputedStyle(stage);
    return {
      role: win.getAttribute('role'),
      ariaModal: win.getAttribute('aria-modal'),
      tabIndex: win.getAttribute('tabindex'),
      focusInside: win.contains(document.activeElement),
      stagePos: scs.position,
      stageZ: parseInt(scs.zIndex, 10) || 0,
      radius: parseFloat(cs.borderRadius) || 0,
      shadow: cs.boxShadow,
      floating: wr.width < sr.width && wr.left > sr.left,
    };
  });
  ok(!!frameBox && frameBox.role === 'dialog' && frameBox.ariaModal === 'true' && frameBox.tabIndex === '-1' && frameBox.radius >= 12 && frameBox.shadow !== 'none' && frameBox.floating,
    'Settings renders as a centered rounded modal floating window (aria-modal=true, tabindex=-1)');
  ok(!!frameBox && frameBox.focusInside, 'initial focus moves inside the floating settings frame on open');
  ok(!!frameBox && frameBox.stagePos === 'fixed' && frameBox.stageZ >= 900, 'Settings stage is fixed above workspace sheets (z=' + (frameBox && frameBox.stageZ) + ')');
  ok(await page.isVisible(tid('settings-titlebar')) && await page.isVisible(tid('settings-close')), 'titlebar and close button are visible');

  const groups = await page.$$eval('.s-nav .s-ng', x => x.map(e => e.textContent.trim()));
  ok(groups.join('|') === 'AI & Agents (F215)|Quality & Workspace', 'nav groups: ' + groups.join(' | '));
  ok((await page.$$('.s-nav .s-ni')).length === 9, 'nine consolidated nav items');
  ok(await page.getAttribute(tid('settings-nav-general'), 'aria-current') === 'page', '#tab=settings opens General (aria-current=page)');
  const scopeBox = await page.evaluate(() => {
    const col = document.querySelector('.s-col');
    const sc = document.querySelector('[data-testid="settings-scope"]');
    const hd = document.querySelector('.s-col .s-h');
    if (!col || !sc || !hd) return null;
    const sr = sc.getBoundingClientRect(), hr = hd.getBoundingClientRect();
    return { inCol: col.contains(sc), text: sc.textContent || '', height: Math.round(sr.height), aboveTitle: sr.bottom <= hr.top + 4 };
  });
  ok(!!scopeBox && scopeBox.inCol && scopeBox.aboveTitle && scopeBox.height <= 36 && /Personal/.test(scopeBox.text), 'D4: compact inline scope row renders inside .s-col directly above page title (' + (scopeBox && scopeBox.height) + 'px)');
  for (const p of PAGES) {
    await open(p);
    const h = await page.textContent('.s-col .s-h');
    ok(!!h && await page.getAttribute(tid(navId(p)), 'aria-current') === 'page', 'page ' + p + ' renders: ' + h);
  }

  console.log('D1/D2: Memory & External Agents card headings and aligned MCP list');
  await open('memory');
  const memCheck = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="settings-memory-card"]');
    const h2 = card && card.querySelector('.s-ch h2');
    const rowLabels = card ? [...card.querySelectorAll('.s-rt b')].map(e => e.textContent.trim()) : [];
    const title = h2 ? h2.textContent.trim() : '';
    const rows = [...document.querySelectorAll('[data-testid="hub-ext-agents"] .s-mcp-row')];
    const tiles = rows.filter(r => r.querySelector('.s-mcp-tile')).length;
    const paths = rows.filter(r => r.querySelector('.s-mcp-path')).length;
    const warnPills = document.querySelectorAll('[data-testid="hub-ext-agents"] .s-pl.warn').length;
    const infoPills = document.querySelectorAll('[data-testid="hub-ext-agents"] .s-pl.info').length;
    const priBtns = document.querySelectorAll('[data-testid="hub-ext-agents"] .s-bt.pri').length;
    const quietBtns = document.querySelectorAll('[data-testid="hub-ext-agents"] .s-bt.quiet').length;
    return { title, repeated: !!title && rowLabels.includes(title), rowCount: rows.length, tiles, paths, warnPills, infoPills, priBtns, quietBtns };
  });
  ok(!!memCheck.title && !memCheck.repeated, 'D1: Memory card heading "' + memCheck.title + '" is not repeated as a row label');
  ok(memCheck.rowCount >= 7 && memCheck.tiles === memCheck.rowCount && memCheck.paths === memCheck.rowCount && memCheck.warnPills === 0 && memCheck.infoPills >= 1 && memCheck.priBtns >= 1 && memCheck.quietBtns >= memCheck.rowCount * 2,
    'D2: MCP list renders aligned glyph/path rows with neutral info badges (0 warn), primary Connect, and quiet Test/Copy buttons');

  console.log('search (Ctrl + F, clear button, results counter, Esc layering, row highlight)');
  await page.click('.s-h');
  await page.keyboard.press('Control+f');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'settings-search', 'Ctrl + F focuses the search box');
  await page.keyboard.type('key');
  await page.waitForSelector(tid('settings-results'));
  ok(await page.isVisible(tid('settings-search-clear')), 'visible clear (x) button appears inside search field');
  const cntText = (await page.textContent(tid('settings-search-count')) || '').trim();
  ok(/\d+\s+results?/.test(cntText), 'search results counter shows "' + cntText + '" under the search field');
  ok(await page.isVisible(tid('settings-hits-models')) && await page.isVisible(tid('settings-hits-team')), '"key" lists Models and Team & access');
  ok(!(await page.$(tid('settings-nav-general'))), 'the nav hides pages with no match');
  ok((await page.$$(tid('settings-results') + ' mark')).length > 0, 'the match is marked in the result rows');
  await page.click(tid('settings-search-clear'));
  ok(await page.inputValue(tid('settings-search')) === '' && !(await page.$(tid('settings-search-clear'))) && !(await page.$(tid('settings-search-count'))) && (await page.$$('.s-nav .s-ni')).length === 9,
    'clicking clear (x) empties search, hides counter, and restores all 9 nav items');
  await page.fill(tid('settings-search'), 'mod');
  ok((await page.$$eval('.s-nav mark', x => x.map(e => e.textContent.toLowerCase()))).includes('mod'), 'the match is marked in the nav item');
  await page.fill(tid('settings-search'), 'zzqqxx');
  ok(await page.isVisible(tid('settings-nomatch')), '"No matching settings." for a word nothing has');
  await page.press(tid('settings-search'), 'Escape');
  ok(await page.inputValue(tid('settings-search')) === '' && (await page.$$('.s-nav .s-ni')).length === 9 && await page.isVisible(tid('settings-window')),
    '1st Esc with non-empty query clears search, restores all 9 nav items, and keeps the window open');
  await page.fill(tid('settings-search'), 'undo');
  await page.click(tid('settings-hit-ge_undo'));
  await page.waitForSelector(tid('settings-p-general'));
  ok(await page.$eval('[data-srow="ge_undo"]', e => e.classList.contains('s-hl')), 'a picked row opens its page with the row highlighted');

  console.log('Esc closes window even when focus is in search input (empty query) + focus restore');
  await page.evaluate(() => { window.location.hash = '#tab=gantt'; });
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const b = document.querySelector('header button, [data-testid="hdr-settings"], button');
    if (b) { b.setAttribute('data-settings-invoker', '1'); b.focus(); }
  });
  await page.evaluate(() => { window.location.hash = '#tab=settings'; });
  await page.waitForSelector(tid('settings-window'));
  await page.focus(tid('settings-search'));
  await page.fill(tid('settings-search'), 'key');
  await page.keyboard.press('Escape');
  ok(await page.inputValue(tid('settings-search')) === '' && await page.isVisible(tid('settings-window')), '1st Esc from focused search input clears non-empty query without closing');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  ok(!(await page.$(tid('settings-page'))) && /tab=gantt/.test(await page.evaluate(() => location.hash)), '2nd Esc from focused empty search input closes Settings window');
  ok(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-settings-invoker') === '1'), 'closing Settings restores focus to the invoker');

  console.log('localStorage persistent page memory across sessions');
  await page.evaluate(() => { window.location.hash = '#tab=settings'; });
  await page.waitForSelector(tid('settings-window'));
  await open('updates');
  ok(await page.evaluate(() => localStorage.getItem('airl.settings.page')) === 'updates', 'navigating mirrors last page into localStorage["airl.settings.page"]');
  await page.evaluate(() => { sessionStorage.removeItem('airl.settings.page'); });
  await page.reload();
  await page.waitForSelector(tid('settings-window'), { timeout: 90000 });
  ok(await page.getAttribute(tid('settings-nav-updates'), 'aria-current') === 'page', 'clearing sessionStorage and reloading still reopens remembered localStorage page (updates)');

  console.log('Back to app, close button, and workspace pane restoration');
  await page.evaluate(() => { window.location.hash = '#tab=gantt'; });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.location.hash = '#tab=settings'; });
  await page.waitForSelector(tid('settings-page'));
  await page.click(tid('settings-back'));
  await page.waitForTimeout(800);
  ok(!(await page.$(tid('settings-page'))) && /tab=gantt/.test(await page.evaluate(() => location.hash)), 'Back to app returns to the tab you came from (gantt)');

  const PANES = ['nav-body', 'bp-panel', 'insp-panel', 'agent-fab'];
  const panes = () => page.evaluate((ids) => ids.filter(i => document.querySelector('[data-testid="' + i + '"]')), PANES);
  await page.evaluate(() => { window.location.hash = '#tab=dash'; });
  await page.waitForTimeout(2000);
  ok((await page.evaluate(() => !!(window.__wsApp && window.__wsApp.project && window.__wsApp.project.activities.length))), 'a project is open (the demo)');
  if (!(await panes()).includes('nav-body')) await page.click(tid('ws-rail-nav'));
  await page.waitForSelector(tid('nav-body'));
  const before = await panes();
  ok(before.length === PANES.length, 'Dashboard shows Navigator, bottom panel, right panel and Skedy button (' + before.join(', ') + ')');
  await page.evaluate(() => { window.location.hash = '#tab=settings'; });
  await page.waitForSelector(tid('settings-window'));
  await page.waitForTimeout(500);
  const during = await panes();
  ok(!during.length, 'Settings steps workspace panes aside while open' + (during.length ? ' (still: ' + during.join(', ') + ')' : ''));
  await page.click(tid('settings-close'));
  await page.waitForTimeout(1200);
  ok(!(await page.$(tid('settings-page'))) && (await panes()).join() === before.join(), 'Close button returns to app and restores the workspace panes');

  console.log('#tab=models and solv:settings-open legacy route preservation');
  await page.goto(BASE + '/#tab=models');
  await page.waitForSelector(tid('settings-window'), { timeout: 90000 });
  await page.waitForTimeout(1000);
  ok(await page.getAttribute(tid('models-tab-conn'), 'aria-current') === 'page' && await page.isVisible(tid('hub-panel-models')),
    '#tab=models opens the floating window on Models (F215)');
  ok(await page.isVisible(tid('hub-providers-list')) && await page.isVisible(tid('aic-fallback')), 'Models shows providers list and fallback order');
  const specialist = 'schedule-analyst';
  await page.getByTestId('agent-mention-' + specialist).click();
  await page.getByTestId('settings-back').click();
  const drawer = page.getByTestId('agent-drawer');
  const chat = drawer.getByTestId('chat-input');
  await chat.waitFor();
  await page.waitForFunction((id) => document.querySelector('[data-testid="agent-drawer"] [data-testid="chat-input"]')?.value === '@' + id + ' ', specialist);
  ok(await chat.inputValue() === '@' + specialist + ' ', 'Models Mention reaches the visible Schedule Chat composer after leaving Settings');
  await drawer.getByRole('button', { name: 'Close Skedy', exact: true }).click();

  await page.goto(BASE + '/#tab=home');
  await page.reload();
  await page.waitForSelector(tid('ws-status'), { timeout: 30000 });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('solv:settings-open', { detail: { page: 'lab' } })));
  await page.waitForSelector(tid('skilllab-page'), { timeout: 15000 }).catch(() => null);
  ok(await page.isVisible(tid('skilllab-page')) && await page.getAttribute(tid('settings-nav-capabilities'), 'aria-current') === 'page',
    'solv:settings-open(lab) opens Settings on Capabilities / Skill Lab');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('solv:settings-open', { detail: { page: 'ready' } })));
  await page.waitForSelector(tid('hub-panel-developers'), { timeout: 10000 }).catch(() => null);
  ok(await page.isVisible(tid('hub-panel-developers')), 'solv:settings-open(ready) switches to Developers / CLI & MCP');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('solv:settings-open', { detail: { page: 'solvers' } })));
  await page.waitForSelector(tid('revamp-quality-clean'), { timeout: 10000 }).catch(() => null);
  ok(await page.isVisible(tid('revamp-quality-clean')) && await page.isVisible(tid('quality-solvers')), 'solv:settings-open(solvers) switches to Accuracy & Solvers');

  console.log('Billing sheets on Team & access page');
  await open('team');
  await page.click(tid('settings-bi-wallet'));
  await page.getByTestId('cbill-wallet').filter({ hasText: /Sign in/ }).waitFor({ timeout: 10000 });
  ok(/Sign in/.test(await page.textContent(tid('cbill-wallet')).catch(() => '')), 'signed out: the wallet sheet says to sign in');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  ok(!(await page.$(tid('cbill-wallet'))) && await page.isVisible(tid('settings-window')), 'Esc closes the wallet sheet without closing Settings');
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
  await page.waitForTimeout(600);
  ok(/Free/.test(await page.textContent('[role=dialog]:not([data-testid="settings-window"])').catch(() => '')), 'Compare plans opens the plans sheet');
  await page.keyboard.press('Escape');
  await ctx.unroute('**/api/ai/shell/me'); await ctx.unroute('**/api/ai/shell/wallet**');

  console.log('document-level zero horizontal overflow (390/700/781/782/983/1440), adaptive width, drawer geometry & mobile overlay isolation');
  for (const [w, h] of [[1440, 900], [983, 900], [782, 900], [781, 900], [700, 900], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(250);
    const geom = await page.evaluate(() => {
      const win = document.querySelector('[data-testid="settings-window"]');
      const nav = document.querySelector('.s-nav');
      const scr = document.querySelector('#s-main');
      return {
        docScroll: document.documentElement.scrollWidth,
        winInner: window.innerWidth,
        frameW: win ? Math.round(win.getBoundingClientRect().width) : 0,
        frameOverflow: win ? win.scrollWidth - win.clientWidth : 0,
        scrollOverflow: scr ? scr.scrollWidth - scr.clientWidth : 0,
        navPos: nav ? getComputedStyle(nav).position : '',
      };
    });
    ok(geom.docScroll === geom.winInner && geom.frameW <= geom.winInner && geom.frameOverflow <= 1 && geom.scrollOverflow <= 1,
      `viewport ${w}x${h}: document.scrollWidth(${geom.docScroll}) === innerWidth(${geom.winInner}), frame=${geom.frameW}px, nav=${geom.navPos}`);
    if (w <= 780) ok(geom.navPos === 'absolute', `viewport ${w}x${h}: .s-nav is out of flow (position: absolute)`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const mobileIsolation = await page.evaluate(() => {
    const blocked = [...document.querySelectorAll('.wq-find, .ph-btn, .ph-tabs, .ws-layer')];
    return blocked.every(el => getComputedStyle(el).display === 'none');
  });
  ok(mobileIsolation, '390x844: underlying phone bars and workspace sheets are hidden/inert while Settings is open');

  await page.setViewportSize({ width: 700, height: 900 });
  await page.waitForTimeout(250);
  ok(await page.isVisible(tid('settings-nav-toggle')), 'narrow viewport shows the sidebar toggle button');
  await page.click(tid('settings-nav-toggle'));
  await page.waitForTimeout(250);
  ok(await page.$eval('.s-nav', e => e.classList.contains('open')) && await page.isVisible(tid('settings-nav-scrim')),
    'clicking nav toggle opens the slide-over sidebar with scrim behind');
  await page.click(tid('settings-nav-general'));
  await page.waitForSelector(tid('settings-p-general'));
  ok(await page.$eval('.s-nav', e => !e.classList.contains('open')), 'selecting a section closes the mobile drawer');
  await page.setViewportSize({ width: 1600, height: 1000 });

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
  await page.reload();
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
    await page.waitForTimeout(2000);
    ok(!(await page.$(tid('update-popup'))), 'Later holds for 1.3.0 after a reload');
    await page.evaluate(() => { window.location.hash = '#tab=settings'; });
    await page.waitForSelector(tid('settings-update-dot'), { timeout: 10000 }).catch(() => null);
    ok(await page.isVisible(tid('settings-update-dot')), 'the dot on Updates & licences stays');
    await open('updates');
    ok(/1\.3\.0/.test(await page.textContent(tid('settings-upd-ready'))), 'Updates page: "Version 1.3.0 is ready" with Restart now');
  }
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} finally {
  await browser.close();
}
console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
