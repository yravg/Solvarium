// Home tab step 2 in the browser (docs/roadmap/home-tab.md; PRD HOM-001, 002, 003, 008, 009; board HM15): the app opens on Home, Home is the
// first group, the page has its menu bar and side menu and no ribbon, document row or Navigator, a menu item runs its command, leaving Home
// brings the ribbon back, 1024 px folds Help and Quick access into More with no sideways scroll, and a deep link still lands on its screen.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-home-tab-ui.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch();
const fresh = async (width, height, hash = '') => {
  const ctx = await b.newContext({ viewport: { width, height } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '/' + hash); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  return { ctx, pg, errs };
};
const count = (pg, sel) => pg.locator(sel).count();

// ---- wide window, fresh start
{
  const { ctx, pg, errs } = await fresh(1600, 1000);
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'home', 'HOM-003: a fresh start opens Home');
  await pg.waitForTimeout(600);
  ok(/tab=home/.test(await pg.evaluate(() => location.hash)), 'the address says #tab=home');
  const first = await pg.locator('[data-testid^="hdr-group-"]').first().getAttribute('data-testid').catch(() => null);
  ok(first === 'hdr-group-home', 'HOM-001: Home is the first group of the tab row (' + first + ')');
  ok((await pg.locator('[data-testid=home-greeting]').innerText()).trim().length > 3, 'the greeting shows');
  ok(await count(pg, '[data-testid=ribbon]') === 0 && await count(pg, '[data-testid=wq-toprow]') === 0, 'HOM-002: no ribbon and no document row on Home');
  ok(await count(pg, '[data-testid=home-menubar]') === 1, 'the Home menu bar takes the ribbon place');
  ok(await pg.locator('[data-testid=home-mt-file]').getAttribute('aria-selected') === 'true', 'File is the open menu tab');
  await pg.locator('[data-testid=home-mt-file]').focus(); await pg.keyboard.press('ArrowRight');
  ok(await pg.locator('[data-testid=home-mt-conn]').getAttribute('aria-selected') === 'true', 'HOM-009: ArrowRight moves to Connections');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'home-mt-conn', 'and the focus moves with it');
  const side = pg.getByTestId('home-side');
  ok(!await side.isVisible(), 'HOM-008: Simple Home starts with the side menu closed');
  await pg.getByTestId('home-density').click();
  await side.waitFor();
  ok(await side.isVisible(), 'HOM-008: Desk Home opens the side menu at desktop width');
  await side.getByTestId('home-side-new-chat-btn').focus();
  await pg.keyboard.press('Escape');
  await side.waitFor({ state: 'hidden' });
  ok(await count(pg, '[data-testid=home-side]') === 0, 'HOM-009: Esc closes the side menu');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.dataset.testid) === 'home-side-toggle', 'and the focus returns to its toggle');
  await pg.locator('[data-testid=home-side-toggle]').click();
  ok(await count(pg, '[data-testid=home-side]') === 1, 'the toggle opens it again');
  await pg.locator('[data-testid=home-mt-file]').click();
  const save = pg.locator('[data-testid=home-mi-file-save_version]');
  ok(await save.getAttribute('aria-disabled') !== 'true', 'HOM-041 (HOME-WORKAREA-RULES 1): the built-in sample open in the header switcher counts as the open schedule, so Save version is live');
  await pg.locator('[data-testid=home-mt-conn]').click(); await pg.locator('[data-testid=home-mi-conn-models]').click(); await pg.waitForTimeout(800);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'models', 'HOM-007: Connections > Models runs its command and opens Models');
  ok(await count(pg, '[data-testid=ribbon]') === 0, 'CHS-200: Models is a full Settings page, no ribbon on it');
  const settings = pg.getByTestId('settings-window');
  await settings.getByTestId('settings-back').click();
  await settings.waitFor({ state: 'hidden' });
  await pg.getByTestId('hdr-group-plan').click();
  ok(!['home', 'models', 'settings'].includes(await pg.evaluate(() => window.__wsApp.state.tab)), 'the Plan group opens a schedule screen');
  ok(await count(pg, '[data-testid=ribbon]') + await count(pg, '.rb-row') > 0, 'HOM-002: leaving Home brings the ribbon row back');
  await pg.locator('[data-testid=hdr-group-home]').click(); await pg.waitForTimeout(600);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'home', 'the Home tab opens Home again');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- composer (step 3; HOM-010 to 012, HOM-014): typed text, Shift+Enter, Enter sends through the Assist path, the status chip opens Models
{
  const { ctx, pg, errs } = await fresh(1600, 1000);
  await pg.waitForSelector('[data-testid=home-composer]', { timeout: 20000 }).catch(() => {});
  const box = pg.locator('[data-testid=home-cmp-text]'), sendBtn = pg.locator('[data-testid=home-cmp-send]');
  const localDesk = await pg.evaluate(() => fetch('/api/agents/cli', { headers: { accept: 'application/json' } }).then(r => r.ok, () => false)); // HOD-012 / 014: the local desk adds the Folders and MCP chips
  await pg.waitForTimeout(300);
  ok(await count(pg, '[data-testid=home-composer] .home-cmp-f > button, [data-testid=home-composer] .home-cmp-f > span > button') === (localDesk ? 8 : 6) && await count(pg, '[data-testid=home-cmp-folders]') === (localDesk ? 1 : 0) && await count(pg, '[data-testid=home-cmp-mcp]') === (localDesk ? 1 : 0) && await count(pg, '[data-testid=home-cmp-text]') === 1, 'HOM-010 / CH01: a text box; Attach, schedule, model, Skill, web search, Send');
  ok(/Shift\+Enter/.test(await pg.locator('[data-testid=home-cmp-hint]').innerText()), 'the hint names Enter and Shift+Enter (CHS-011: under the card)');
  ok(await sendBtn.isDisabled(), 'empty text keeps Send disabled');
  ok(/Auto/.test(await pg.locator('[data-testid=home-cmp-model]').innerText()), 'CHS-006 (was HOM-012): the model chip reads Auto');
  await box.click(); await pg.keyboard.type('Show critical');
  await pg.keyboard.press('Shift+Enter'); await pg.keyboard.type('path');
  ok(await box.inputValue() === 'Show critical\npath', 'Shift+Enter makes a new line, nothing is sent');
  ok(!(await sendBtn.isDisabled()), 'typed text makes Send live');
  await box.fill('Show critical path');
  const n0 = await pg.evaluate(() => window.__wsApp.state.agent.msgs.length);
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
  const users = await pg.evaluate((n) => window.__wsApp.state.agent.msgs.slice(n).filter(m => m.role === 'user').map(m => m.text), n0);
  ok(users.length === 1 && users[0] === 'Show critical path', 'HOM-011: Enter sends the text to the shared Assist chat (' + JSON.stringify(users) + ')');
  ok(await box.inputValue() === '', 'the box clears once the question reached the thread');
  await pg.waitForFunction(() => !window.__wsApp.state.agent.busy, null, { timeout: 20000 }).catch(() => {});
  const replies = await pg.evaluate((n) => window.__wsApp.state.agent.msgs.slice(n).filter(m => m.role === 'agent').length, n0);
  ok(replies >= 1, 'the turn ended with a reply on the same thread (rule engine, no model here)');
  await pg.locator('[data-testid=home-cmp-open-assist]').click(); await pg.waitForTimeout(1200);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'agent', 'Open in Assist opens Assist');
  ok((await pg.locator('body').innerText()).includes('Show critical path'), 'the Assist thread shows the question sent on Home');
  await pg.locator('[data-testid=hdr-group-home]').click(); await pg.waitForSelector('[data-testid=home-cmp-model]', { timeout: 10000 }).catch(() => {});
  await pg.locator('[data-testid=home-cmp-schedule]').click();
  ok(await count(pg, '[data-testid=home-cmp-sched-all]') === 1, 'HOM-013: the schedule chip lists All projects last');
  ok(await count(pg, '[data-testid=home-cmp-sched-blank]') === 1, 'the schedule chip offers Blank schedule (start empty, drop files, ask)');
  await pg.keyboard.press('Escape');
  ok(await count(pg, '[data-testid=home-cmp-sched-all]') === 0, 'Esc closes the schedule list');
  await pg.locator('[data-testid=home-cmp-model]').click(); await pg.locator('[data-testid=hc-pk-setup]').click(); await pg.waitForTimeout(800);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'models', 'CHS-006: offline the model picker\'s Model setup opens Models');
  ok(errs.length === 0, 'no page errors with the composer' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- first send before the chat turns chunk has loaded (cold start): the question is still accepted
{
  const ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  await ctx.route(/agentChatTurns/, async (r) => { await new Promise(d => setTimeout(d, 4000)); await r.continue(); });
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '/'); await pg.waitForSelector('[data-testid=home-cmp-text]', { timeout: 40000 });
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 });
  await pg.locator('[data-testid=home-cmp-text]').fill('Show critical path'); await pg.keyboard.press('Enter'); await pg.locator('[data-testid=home-cmp-text]').press('Enter');
  await pg.waitForFunction(() => window.__wsApp.state.agent.msgs.some(m => m.role === 'agent') && !window.__wsApp.state.agent.busy, null, { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(500);
  ok(await pg.locator('[data-testid=home-cmp-text]').inputValue() === '', 'HOM-011 cold start: the box clears once the question reached the thread');
  ok(!/could not take/i.test(await pg.locator('[data-testid=home-cmp-note]').innerText()), 'HOM-062 cold start: an accepted question is not reported as refused');
  ok(await pg.evaluate(() => window.__wsApp.state.agent.msgs.filter(m => m.role === 'user').length) === 1, 'Enter pressed twice while loading still sends once');
  ok(errs.length === 0, 'no page errors on a cold send' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- 1024 px
{
  const { ctx, pg, errs } = await fresh(1024, 768);
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-mt-more]') === 1 && await count(pg, '[data-testid=home-mt-help]') === 0, 'HOM-009: at 1024 px Help and Quick access sit in More');
  ok(await count(pg, '[data-testid=home-side]') === 0, 'the side menu starts closed at 1024 px');
  await pg.locator('[data-testid=home-mt-file]').click(); // the menu panel starts folded (Home parity pass); a tab opens it
  ok(await count(pg, 'button[data-testid=home-mi-file-close_project]') === 1 && await count(pg, 'button[data-testid=home-mi-file-print]') === 1, 'groups past the third fold under More and stay real buttons (no control removed)');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll at 1024 px');
  await pg.locator('[data-testid=home-mt-more]').click();
  ok(await count(pg, '[data-testid=home-mt-help]') === 1, 'More lists Help');
  ok(errs.length === 0, 'no page errors at 1024 px' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- step 4: Start from and Recent schedules (HOM-030, 031, 041, 043, 080; boards HM01, HM06)
{
  const { ctx, pg, errs } = await fresh(1600, 1000);
  await pg.waitForSelector('[data-testid=home-starts]', { timeout: 20000 }).catch(() => {});
  ok(await count(pg, '[data-testid^=home-start-]') === 7, 'HOM-030: seven starts show (with New schedule)');
  const off = async (id) => pg.locator('[data-testid=home-start-' + id + ']').getAttribute('aria-disabled');
  ok((await off('health')) === null && (await off('critical')) === null && (await off('summary')) === null, 'aside 2026-12-13: the start plan the chip names (New project) is a schedule: health, critical path and summary are live');
  await pg.evaluate(() => { const a = window.__wsApp, p = { ...a.project, activities: [] }; a.setCustom('PRJ', p.name, p, {}); a.initDataset('custom', false); });
  await pg.waitForFunction(() => document.querySelector('[data-testid=home-start-health][aria-disabled=true]'), null, { timeout: 10000 }).catch(() => {});
  ok((await off('health')) === 'true' && (await off('critical')) === 'true' && (await off('summary')) === 'true', 'HOM-041: with no activities open, health, critical path and summary are disabled');
  ok(/needs a schedule/i.test(await pg.locator('[data-testid=home-start-health]').innerText()) && /needs a schedule/i.test(await pg.locator('[data-testid=home-start-health]').getAttribute('title') || ''), 'the reason shows as text and in the title');
  ok(/open a demo/i.test(await pg.locator('[data-testid=home-starts-demo]').innerText()), 'and offers Open a demo as a link');
  ok((await off('import')) === null && (await off('new')) === null && (await off('build')) === null, 'import, new project and build stay live');
  await pg.waitForSelector('[data-testid=home-recent]', { timeout: 10000 }).catch(() => {});
  const empty = await count(pg, '[data-testid=home-recent-empty]') === 1;
  ok(empty, 'HOM-043: an empty store shows No schedules yet with Open a demo');
  await pg.locator('[data-testid=home-start-build]').click();
  ok(!!(await pg.waitForSelector('[data-testid=schedule-builder]', { timeout: 10000 }).catch(() => null)), 'Build with Skedy opens the ScheduleBuilder');
  await pg.locator('[data-testid=builder-close]').click();
  const [chooser] = await Promise.all([pg.waitForEvent('filechooser', { timeout: 3000 }).catch(() => null), pg.locator('[data-testid=home-start-import]').click()]);
  ok(!!chooser, 'Import a schedule opens the file picker');
  if (empty) { await pg.locator('[data-testid=home-recent-empty] button').first().click(); await pg.waitForFunction(() => window.__wsApp.projActive(), null, { timeout: 30000 }).catch(() => {}); }
  ok(await pg.evaluate(() => !!window.__wsApp.projActive()), 'Open a demo opens a project');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForSelector('[data-testid=home-recent-grid]', { timeout: 10000 }).catch(() => {});
  ok((await off('health')) === null, 'with a project open, Schedule health is live');
  const rowsN = await pg.evaluate(() => (window.__wsApp.state.projRows || []).length);
  const cards = await count(pg, '[data-testid^=home-card-]');
  ok(cards === Math.min(rowsN, 5) + 1, 'HOM-031: one card per stored schedule (up to 5) plus New from a template (' + cards + ')');
  const want = await pg.evaluate(() => { const p = [...window.__wsApp.state.projRows].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))[0]; const c = p.cutoffs.reduce((a, b) => (!a || b.cutoff_date > a.cutoff_date ? b : a), null); return { id: p.id, name: p.name, code: p.code, n: c.activity_count }; });
  const card = await pg.locator('[data-testid=home-card-' + want.id + ']').innerText();
  ok(card.includes(want.name) && card.includes(want.code) && card.includes(String(want.n)), 'the card shows the Projects name, code and activity count');
  await pg.waitForSelector('[data-testid=home-card-' + want.id + '] [data-thumb=bars], [data-testid=home-card-' + want.id + '] [data-thumb=wbs]', { timeout: 10000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-card-' + want.id + '] [data-thumb=bars] rect') > 0 || await count(pg, '[data-testid=home-card-' + want.id + '] [data-thumb=wbs]') > 0, 'the thumbnail is drawn from the schedule');
  await pg.locator('[data-testid=home-recent-table]').click();
  ok(await count(pg, '[data-testid=home-recent-tablebox]') === 1 && await count(pg, '[data-testid=home-recent-grid]') === 0, 'the Table switch shows the table');
  ok(await pg.locator('[data-testid=home-recent-tablebox] th').count() === 5, 'wide table: name, code, activities, data date, edited');
  await pg.reload(); await pg.waitForSelector('[data-testid=home-recent]', { timeout: 20000 }).catch(() => {});
  await pg.waitForSelector('[data-testid=home-recent-tablebox]', { timeout: 10000 }).catch(() => {});
  ok(await pg.locator('[data-testid=home-recent-table]').getAttribute('aria-pressed') === 'true', 'the switch is remembered after a reload');
  await pg.locator('[data-testid=home-recent-cards]').click();
  ok(await count(pg, '[data-testid=home-recent-grid]') === 1, 'the Cards switch shows the cards again');
  await pg.locator('[data-testid=home-go-plan]').click(); await pg.waitForTimeout(500);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'projects', 'Go to Plan opens Projects');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForSelector('[data-testid=home-starts]', { timeout: 10000 }).catch(() => {});
  if (await pg.evaluate(() => !window.__wsApp.projActive())) { await pg.locator('[data-testid=home-card-' + want.id + ']').click(); await pg.waitForFunction(() => window.__wsApp.projActive(), null, { timeout: 30000 }).catch(() => {}); await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); }
  await pg.locator('[data-testid=home-start-health]').click();
  await pg.waitForFunction(() => (window.__wsApp.state.agent.msgs || []).some(m => m.role === 'user'), null, { timeout: 15000 }).catch(() => {});
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'agent', 'Schedule health opens Assist');
  ok(await pg.evaluate(() => (window.__wsApp.state.agent.msgs || []).some(m => m.role === 'user' && /DCMA/i.test(m.text))), 'and sends the dcma preset in a new chat');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForSelector('[data-testid=home-more-assist]', { timeout: 10000 }).catch(() => {});
  await pg.locator('[data-testid=home-more-assist]').click(); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'agent', 'More in Assist opens Assist');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForSelector('[data-testid^=home-card-]', { timeout: 10000 }).catch(() => {});
  await pg.locator('[data-testid=home-card-' + want.id + ']').click(); await pg.waitForTimeout(1500);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'dash', 'a card opens its schedule');
  ok(errs.length === 0, 'no page errors in Start from and Recent' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- step 4 at 1024 px: two start columns, three card slots, Edited drops first (HOM-080)
{
  const { ctx, pg } = await fresh(1024, 768);
  await pg.waitForSelector('[data-testid=home-recent]', { timeout: 20000 }).catch(() => {});
  if (await count(pg, '[data-testid=home-recent-empty]')) { await pg.locator('[data-testid=home-recent-empty] button').first().click(); await pg.waitForFunction(() => window.__wsApp.projActive(), null, { timeout: 30000 }).catch(() => {}); await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); }
  await pg.waitForSelector('[data-testid=home-recent-grid]', { timeout: 10000 }).catch(() => {});
  ok(await count(pg, '[data-testid^=home-card-]') <= 3, '1024 px: at most three card slots');
  const cols = await pg.evaluate(() => getComputedStyle(document.querySelector('.home-starts')).gridTemplateColumns.split(' ').length);
  ok(cols === 2, '1024 px: starts in two columns (' + cols + ')');
  await pg.locator('[data-testid=home-recent-table]').click();
  ok(await pg.locator('[data-testid=home-recent-tablebox] th').count() === 4, '1024 px: Edited is dropped from the table');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll at 1024 px with starts and recent');
  await ctx.close();
}

// ---- step 5, drop and import (HOM-020 to 027, HOM-080; boards HM02, HM03). Synthetic files only.
const SM = readFileSync(fileURLToPath(new URL('../public/uploads/j12051_2.sm', import.meta.url))); // repo demo file
const JSON_FILE = Buffer.from(JSON.stringify({ name: 'Synthetic', activities: [{ id: 'A', name: 'A', dur: 2 }, { id: 'B', name: 'B', dur: 3, preds: ['A'] }] }));
const snap = (pg) => pg.evaluate(() => JSON.stringify(window.__wsApp.project));
{
  const { ctx, pg, errs } = await fresh(1528, 900);
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  ok(await pg.locator('[data-testid=home-drop] .ui-dzc__area').isVisible().catch(() => false), 'HOM-027: the B1 Dropzone shows at 1528 px');
  const pickerFormats = (await pg.locator('[data-testid=home-drop] input[type=file]').getAttribute('accept')).split(',').sort();
  const expectedFormats = '.slv,.yrm,.ifc,.xer,.xlsx,.xlsm,.json,.xml,.p6xml,.sprj,.mpp,.sm,.txt,.csv,.pdf,.docx,.eml,.jpg,.jpeg,.png'.split(',').sort();
  ok(pickerFormats.join(',') === expectedFormats.join(','), 'HOM-021: the picker accepts exactly the supported schedules and context files (WF-T02)');
  await pg.evaluate(() => window.__wsApp.setState({ dropOver: true })); await pg.waitForTimeout(150);
  ok(await count(pg, '.drop-overlay') === 0 && await count(pg, '[data-testid=home-drop][data-over]') === 1, 'HOM-020: with dropOver on Home the Dropzone is the target and the global overlay is absent');
  await pg.evaluate(() => window.__wsApp.setState({ dropOver: false }));
  const before = await snap(pg);
  await pg.locator('[data-testid=home-drop] input[type=file]').setInputFiles({ name: 'demo.sm', mimeType: 'text/plain', buffer: SM });
  await pg.waitForSelector('[data-testid=home-imp-check]', { timeout: 15000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-imp-check]') === 1, 'HOM-021: a .sm set on the Dropzone opens the import check (HOM-023)');
  ok(await count(pg, '[data-testid=home-drop] .ui-dzc__row') === 1, 'HOM-027: the file has one Dropzone row');
  await pg.locator('[data-testid=home-imp-cancel]').click(); await pg.waitForTimeout(300);
  ok(await count(pg, '[data-testid=home-imp-check]') === 0 && await snap(pg) === before, 'HOM-023: Cancel leaves the open project unchanged, byte for byte');
  await pg.locator('[data-testid=home-drop] input[type=file]').setInputFiles([
    { name: 'one.json', mimeType: 'application/json', buffer: JSON_FILE }, { name: 'two.sm', mimeType: 'text/plain', buffer: SM }, { name: 'three.sm', mimeType: 'text/plain', buffer: SM }]);
  await pg.waitForSelector('[data-testid=home-imp-check]', { timeout: 15000 }).catch(() => {});
  ok(/1 other file was not imported/.test(await pg.locator('[data-testid=home-drop-note]').innerText().catch(() => '')) && await count(pg, '[data-testid=home-cmp-att-compare]') === 1, 'HOM-025 / WF-T01: three schedules, the second is the compare chip and the note says 1 was left out');
  ok(await count(pg, '[data-testid=home-imp-check]') === 1, 'the first file (a .json) opens the import check (HOM-023)');
  await pg.locator('[data-testid=home-imp-cancel]').click(); await pg.waitForTimeout(300);
  ok(await snap(pg) === before, 'and Cancel again leaves the project unchanged');
  const calls = await pg.evaluate(async (text) => { // HOM-020: a drop on the greeting, outside the Dropzone, counts and imports once
    const a = window.__wsApp, orig = a.importFile; let n = 0; a.importFile = function (...x) { n++; return orig.apply(this, x); };
    const dt = new DataTransfer(); dt.items.add(new File([text], 'page.sm'));
    document.querySelector('[data-testid=home-greeting]').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    await new Promise(r => setTimeout(r, 1500)); a.importFile = orig; return n;
  }, SM.toString('latin1'));
  ok(calls === 1 && await count(pg, '[data-testid=home-imp-check]') === 1, 'HOM-020: a drop anywhere on Home imports once and opens the check (' + calls + ' call)');
  await pg.locator('[data-testid=home-imp-cancel]').click(); await pg.waitForTimeout(300);
  ok(await snap(pg) === before, 'Cancel after a page drop leaves the project unchanged');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt', dropOver: true })); await pg.waitForTimeout(400);
  ok(await count(pg, '.drop-overlay') === 1, 'HOM-020: other tabs keep the global drop overlay');
  await pg.evaluate(() => window.__wsApp.setState({ dropOver: false }));
  ok(errs.length === 0, 'no page errors on drop and import' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}
{
  const { ctx, pg, errs } = await fresh(1024, 768);
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  ok(!(await pg.locator('[data-testid=home-drop] .ui-dzc__area').isVisible().catch(() => false)), 'HOM-080: no Dropzone at 1024 px');
  await pg.locator('[data-testid=home-drop] input[type=file]').setInputFiles({ name: 'demo.sm', mimeType: 'text/plain', buffer: SM });
  await pg.waitForSelector('[data-testid=home-imp-check]', { timeout: 15000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-imp-check]') === 1, 'HOM-080: a file still imports at 1024 px');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll at 1024 px with the drop area');
  ok(errs.length === 0, 'no page errors at 1024 px on import' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- a deep link keeps working (HOM-003)
{
  const { ctx, pg } = await fresh(1600, 1000, '#tab=models');
  await pg.waitForTimeout(1500);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'models', '#tab=models lands on Models, not Home');
  await ctx.close();
}

// ---- open items of steps 3 and 4: Stop (HOM-014), Retry on a failed turn (HOM-062), demos fill Recent tagged Demo (HOM-031).
// No model here: a slow or failing turn is stubbed at the app level (window.__wsApp.agentKnowledge), never in production defaults.
{
  const { ctx, pg, errs } = await fresh(1600, 1000);
  await pg.waitForSelector('[data-testid=home-recent]', { timeout: 20000 }).catch(() => {});
  await pg.waitForSelector('[data-testid^=home-demo-]', { timeout: 10000 }).catch(() => {});
  const demos = await pg.locator('[data-testid^=home-demo-]').allInnerTexts();
  ok(await pg.evaluate(() => (window.__wsApp.state.projRows || []).length) === 0 && demos.length === 5, 'HOM-031: an empty store, five card slots filled by demos (' + demos.length + ')');
  ok(demos.length > 0 && demos.every(t => /Demo/.test(t)), 'every demo card is tagged Demo');
  ok(await count(pg, '[data-testid=home-demo-demo-spider-5]') === 1 && await count(pg, '[data-testid=home-recent-empty]') === 1, 'the chosen demo fills first, and No schedules yet still shows (HOM-043)');
  const box = pg.locator('[data-testid=home-cmp-text]'), Q = 'Tell me about the roof sequence';
  await pg.evaluate(() => { const a = window.__wsApp; a.__kb = a.agentKnowledge; a.agentKnowledge = () => new Promise(() => {}); }); // a turn that never ends
  await box.fill(Q); await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-testid=home-cmp-stop]', { timeout: 5000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-cmp-stop]') === 1 && await count(pg, '[data-testid=home-cmp-send]') === 0, 'HOM-014: while Skedy works, Send is Stop');
  ok(/working/i.test(await pg.locator('[data-testid=home-cmp-note]').innerText()), 'and the line says Skedy is working');
  const n0 = await pg.evaluate(() => window.__wsApp.state.agent.msgs.length);
  await pg.evaluate(() => document.querySelectorAll('[data-testid=ol-rec]').forEach(e => e.remove())); // the onboarding toast floats over Stop
  await pg.locator('[data-testid=home-cmp-stop]').click();
  await pg.waitForSelector('[data-testid=home-cmp-send]', { timeout: 5000 }).catch(() => {});
  ok(await pg.evaluate(() => !window.__wsApp.state.agent.busy) && await count(pg, '[data-testid=home-cmp-send]') === 1, 'Stop returns Skedy to idle and Stop to Send');
  ok(await box.inputValue() === Q, 'the typed text is back in the box (' + JSON.stringify(await box.inputValue()) + ')');
  ok(/Stopped/.test(await pg.locator('[data-testid=home-cmp-note]').innerText()), 'the line says Stopped');
  const added = await pg.evaluate((n) => window.__wsApp.state.agent.msgs.slice(n).map(m => [m.role, !!m.stopped, !!m.proposal]), n0);
  ok(added.length === 1 && added[0][1] && !added[0][2], 'the thread gets one Stop note and no reply or proposal (' + JSON.stringify(added) + ')');
  await pg.evaluate(() => { window.__wsApp.agentKnowledge = () => Promise.reject(new Error('network down')); }); // a turn with no answer at all
  await pg.locator('[data-testid=home-cmp-send]').click();
  await pg.waitForSelector('[data-testid=home-cmp-retry]', { timeout: 8000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-cmp-retry]') === 1, 'HOM-062: a turn with no answer offers Retry');
  ok(await box.inputValue() === Q && /did not answer/i.test(await pg.locator('[data-testid=home-cmp-note]').innerText()), 'the text is kept and the line says Skedy did not answer');
  await pg.evaluate(() => { const a = window.__wsApp; a.agentKnowledge = a.__kb; });
  const n1 = await pg.evaluate(() => window.__wsApp.state.agent.msgs.length);
  await pg.locator('[data-testid=home-cmp-retry]').click();
  await pg.waitForFunction(() => !window.__wsApp.state.agent.busy, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(300);
  const again = await pg.evaluate((n) => window.__wsApp.state.agent.msgs.slice(n).map(m => [m.role, m.role === 'user' ? m.text : '']), n1);
  ok(again.length >= 2 && again[0][1] === Q && again.slice(1).some(m => m[0] === 'agent'), 'Retry sends the same text again and Skedy answers (' + again.length + ' messages)');
  ok(await box.inputValue() === '' && await count(pg, '[data-testid=home-cmp-retry]') === 0, 'after an answer the box is clear and Retry is gone');
  await pg.evaluate(() => { const a = window.__wsApp; a.agentKnowledge = () => new Promise(() => {}); a.setState({ tab: 'agent' }); });
  await pg.waitForTimeout(800);
  await pg.evaluate((q) => { window.__wsApp.agentSend(q); }, Q);
  await pg.waitForSelector('[data-testid=ag-stop]', { timeout: 5000 }).catch(() => {});
  ok(await count(pg, '[data-testid=ag-stop]') === 1, 'HOM-014: Assist shows Stop while Skedy works');
  await pg.locator('[data-testid=ag-stop]').first().click(); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => !window.__wsApp.state.agent.busy) && await count(pg, '[data-testid=ag-stop]') === 0, 'Stop on Assist ends the turn with the same call');
  await pg.evaluate(() => { const a = window.__wsApp; a.agentKnowledge = a.__kb; a.setState({ tab: 'home' }); });
  await pg.waitForSelector('[data-testid=home-demo-demo-spider-5]', { timeout: 10000 }).catch(() => {});
  await pg.locator('[data-testid=home-demo-demo-spider-5]').click();
  await pg.waitForFunction(() => window.__wsApp.projActive(), null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(500);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'dash' && /SP-ROAD-5/.test(await pg.evaluate(() => (window.__wsApp.projActive() || {}).project.code)), 'a demo card opens that demo as the Projects demo gallery does');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForSelector('[data-testid=home-recent-grid]', { timeout: 10000 }).catch(() => {});
  const copy = await pg.evaluate(() => window.__wsApp.state.projRows[0].id);
  ok(/Demo/.test(await pg.locator('[data-testid=home-card-' + copy + ']').innerText()) && await count(pg, '[data-testid=home-demo-demo-spider-5]') === 0, 'its copy in the store is tagged Demo and the demo does not fill a second slot');
  ok(await count(pg, '[data-testid^=home-demo-]') === 4, 'the other four slots stay filled by demos');
  ok(errs.length === 0, 'no page errors with Stop, Retry and the demo fill' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- step 6 (HOM-022, 023, 060, 061, 080; boards HM03, HM04, HM07): a failure and the check inside the composer, the narrow drop highlight
{
  const { ctx, pg, errs } = await fresh(1528, 900);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  await pg.evaluate(() => { const a = window.__wsApp; a.__toasts = 0; const t = a.toastError; a.toastError = function (...x) { a.__toasts++; return t.apply(this, x); }; });
  const before = await snap(pg);
  await pg.locator('[data-testid=home-drop] input[type=file]').setInputFiles({ name: 'broken.xer', mimeType: 'text/plain', buffer: Buffer.from('hello, this is not a schedule') });
  await pg.waitForSelector('[data-testid=home-imp-fail]', { timeout: 15000 }).catch(() => {});
  const panel = pg.locator('[data-testid=home-composer] [data-testid=home-imp-fail]');
  ok(await panel.count() === 1 && await panel.getAttribute('role') === 'alert', 'HOM-060: a damaged .xer shows the panel inside the composer, role="alert"');
  ok(await pg.locator('[data-testid=home-imp-fail-title]').innerText() === 'broken.xer was not opened', 'its title names the file');
  ok(await pg.locator('[data-testid=home-imp-fail-msg]').innerText() === 'This file is named .xer but its content is not a .xer schedule (it may be renamed or damaged). It was not opened.', 'HOM-060: the reader message, unchanged');
  ok(/Your open project was not changed\./.test(await panel.innerText()), 'and says the open project was not changed');
  ok(await pg.evaluate(() => window.__wsApp.__toasts) === 0, 'HOM-060: no toast on Home');
  ok(!(await pg.locator('[data-testid=home-drop]').isVisible()), 'HOM-060: the Dropzone folds away while the panel shows');
  ok(await snap(pg) === before, 'the open project is unchanged');
  await pg.locator('[data-testid=home-imp-copy]').click(); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => navigator.clipboard.readText()).catch(() => '') === 'broken.xer\nThis file is named .xer but its content is not a .xer schedule (it may be renamed or damaged). It was not opened.', 'Copy details copies the file name and the message');
  const chooser = pg.waitForEvent('filechooser', { timeout: 3000 }).then(() => true, () => false);
  await pg.locator('[data-testid=home-imp-try]').click();
  ok(await chooser, 'Try another file opens the picker');
  const retried = await pg.evaluate(async () => { const a = window.__wsApp, o = a.importFile; let n = 0; a.importFile = function (...x) { n++; return o.apply(this, x); };
    document.querySelector('[data-testid=home-imp-retry]').click(); await new Promise(r => setTimeout(r, 800)); a.importFile = o; return n; });
  ok(retried === 1 && await panel.count() === 1, 'Retry reads the same file again and the panel shows its message again');
  await pg.waitForTimeout(500);
  ok(await pg.evaluate(() => window.__wsApp.__toasts) === 0, 'still no toast after Retry');
  await pg.locator('[data-testid=home-imp-dismiss]').click(); await pg.waitForTimeout(200);
  ok(await panel.count() === 0 && await pg.locator('[data-testid=home-drop]').isVisible(), 'the panel stays until dismissed; then the Dropzone is back');
  await pg.locator('[data-testid=home-drop] input[type=file]').setInputFiles({ name: 'plan.mpp', mimeType: 'application/octet-stream', buffer: Buffer.from('MPP x') });
  await pg.waitForSelector('[data-testid=home-imp-fail]', { timeout: 5000 }).catch(() => {});
  ok(/named \.mpp but its content is not a \.mpp schedule/.test(await pg.locator('[data-testid=home-imp-fail-msg]').innerText().catch(() => '')), 'HOM-061: a damaged .mpp shows its own guard message (IMP-004 reads .mpp)');
  await pg.locator('[data-testid=home-imp-dismiss]').click(); await pg.waitForTimeout(200);
  await pg.locator('[data-testid=home-drop] input[type=file]').setInputFiles({ name: 'plan.zip', mimeType: 'application/zip', buffer: Buffer.from('PK x') });
  await pg.waitForSelector('[data-testid=home-imp-fail]', { timeout: 5000 }).catch(() => {});
  ok(/cannot open \.zip files/.test(await pg.locator('[data-testid=home-imp-fail-msg]').innerText().catch(() => '')), 'HOM-061: a type the Dropzone refuses shows the guard message in the panel too');
  await pg.locator('[data-testid=home-imp-dismiss]').click();
  // HOM-022: Recent folds away while a file is read
  await pg.evaluate(() => window.__wsApp.setState({ homeImport: { phase: 'reading', name: 'x.sm', size: 2048 } })); await pg.waitForTimeout(150);
  ok(await count(pg, '[data-testid=home-recent]') === 0, 'HOM-022: Recent folds away while a file is read');
  await pg.evaluate(() => window.__wsApp.setState({ homeImport: null })); await pg.waitForTimeout(150);
  ok(await count(pg, '[data-testid=home-recent]') > 0, 'and comes back');
  // HOM-023: the check sits in the composer; Cancel keeps the project, Import opens the file
  await pg.locator('[data-testid=home-cmp-file]').setInputFiles({ name: 'demo.sm', mimeType: 'text/plain', buffer: SM });
  await pg.waitForSelector('[data-testid=home-imp-check]', { timeout: 15000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-composer] [data-testid=home-imp-check]') === 1 && await count(pg, '[data-testid=import-preview]') === 0, 'HOM-023: Attach shows the check inside the composer, no modal');
  const chk = await pg.locator('[data-testid=home-imp-check]').innerText();
  ok(/PSPLIB \.sm/.test(chk) && /demo\.sm/.test(chk) && /Activities/.test(chk) && /Links/.test(chk) && /Data date/.test(chk) && /Warnings/.test(chk), 'the check shows the kind, the name, Activities, Links, Data date and Warnings');
  ok(/The open project stays as it is until you press Import\./.test(chk), 'and the sentence that nothing opens before Import');
  await pg.locator('[data-testid=home-imp-cancel]').click(); await pg.waitForTimeout(300);
  ok(await count(pg, '[data-testid=home-imp-check]') === 0 && await snap(pg) === before, 'Cancel leaves the open project unchanged, byte for byte');
  await pg.locator('[data-testid=home-cmp-file]').setInputFiles({ name: 'demo.sm', mimeType: 'text/plain', buffer: SM });
  await pg.waitForSelector('[data-testid=home-imp-check]', { timeout: 15000 }).catch(() => {});
  await pg.locator('[data-testid=home-imp-confirm]').click(); await pg.waitForTimeout(1200);
  ok(await pg.evaluate(() => window.__wsApp.state.customName) === 'demo.sm' && await snap(pg) !== before, 'Import opens the file');
  // other tabs keep the toast for a failed import
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' })); await pg.waitForTimeout(400);
  await pg.evaluate(() => window.__wsApp.importFile(new File(['hello'], 'broken.xer'), { preview: true }));
  ok(await pg.evaluate(() => window.__wsApp.__toasts) === 1, 'HOM-060: off Home a failed import still raises the toast');
  ok(errs.length === 0, 'no page errors in step 6' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}
{
  const { ctx, pg, errs } = await fresh(1024, 768);
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  await pg.locator('[data-testid=home-cmp-text]').fill('kept text');
  await pg.evaluate(() => window.__wsApp.setState({ dropOver: true })); await pg.waitForTimeout(200);
  const hl = pg.locator('[data-testid=home-composer] [data-testid=home-imp-drop]');
  ok(await hl.isVisible().catch(() => false), 'HOM-080: at 1024 px a dragged file highlights the composer');
  ok(/Drop to import into Solvarium/.test(await hl.innerText().catch(() => '')) && /\.sprj/.test(await hl.innerText().catch(() => '')), 'with the HM07 text and the format list');
  ok(await pg.locator('[data-testid=home-composer]').evaluate(e => getComputedStyle(e).outlineStyle) === 'dashed', 'the composer has the dashed outline');
  await pg.evaluate(() => window.__wsApp.setState({ dropOver: false })); await pg.waitForTimeout(200);
  ok(await hl.count() === 0 && await pg.locator('[data-testid=home-cmp-text]').inputValue() === 'kept text', 'after the drag the composer is back with its text');
  await pg.locator('[data-testid=home-drop] input[type=file]').setInputFiles({ name: 'broken.xer', mimeType: 'text/plain', buffer: Buffer.from('not a schedule') });
  await pg.waitForSelector('[data-testid=home-imp-fail]', { timeout: 15000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-imp-fail]') === 1 && await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the error panel shows at 1024 px with no sideways scroll');
  ok(errs.length === 0, 'no page errors at 1024 px in step 6' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- owner decisions 2026-11-02: the Retry rule on Home and Assist (homeComposer.retryPrompt), a recommended demo (homeStarts.recommendDemo).
// No model here: a connected model whose call fails is stubbed at the app level (window.__wsApp state and modelStore.chat), never in production defaults.
{
  const { ctx, pg, errs } = await fresh(1600, 1000);
  await pg.waitForSelector('[data-testid=home-composer]', { timeout: 20000 }).catch(() => {});
  const box = pg.locator('[data-testid=home-cmp-text]'), Q = 'Tell me about the roof sequence', note = pg.locator('[data-testid=home-cmp-note]');
  await pg.evaluate(() => {
    const a = window.__wsApp; a.__rt = { chat: a.modelStore.chat, model: a.state.agent.model, kb: a.agentKnowledge, calls: 0 };
    a.modelStore.chat = () => { a.__rt.calls++; return Promise.reject(new Error('Failed to fetch')); };
    a.setState(s => ({ agent: { ...s.agent, model: { on: true, providerId: 'ollama', providers: { ollama: { connected: true, model: 'test-model' } } } } }));
  });
  await box.fill(Q); await pg.keyboard.press('Enter');
  await pg.waitForSelector('[data-testid=home-cmp-retry-model]', { timeout: 15000 }).catch(() => {});
  const line = await note.innerText().catch(() => '');
  ok(/The model did not answer \(Ollama: offline\)\. The rule-based answer is shown\./.test(line), 'model failed, rules answered: one line with the reason (' + JSON.stringify(line.split('\n')[0]) + ')');
  ok(await count(pg, '[data-testid=home-cmp-retry-model]') === 1 && await count(pg, '[data-testid=home-cmp-retry]') === 0 && /Retry with the model/.test(line), 'the button is Retry with the model, not the plain Retry');
  ok(await box.inputValue() === '' && await pg.evaluate(() => window.__wsApp.__rt.calls) === 1, 'the rules answer is kept and the box is clear; the model was asked once');
  await pg.locator('[data-testid=home-cmp-retry-model]').click();
  await pg.waitForFunction(() => window.__wsApp.__rt.calls === 2 && !window.__wsApp.state.agent.busy, null, { timeout: 15000 }).catch(() => {});
  ok(await pg.evaluate(() => window.__wsApp.__rt.calls) === 2, 'Retry with the model sends the same question to the model again');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'agent' }));
  await pg.waitForSelector('[data-testid=ag-retry]', { timeout: 10000 }).catch(() => {});
  const aLine = await pg.locator('[data-testid=ag-retry-line]').first().innerText().catch(() => '');
  ok(/The model did not answer \(Ollama: offline\)\. The rule-based answer is shown\./.test(aLine) && /Retry with the model/.test(aLine), 'Assist shows the same line and button under the reply (ag-retry)');
  await pg.locator('[data-testid=ag-retry]').first().click();
  await pg.waitForFunction(() => window.__wsApp.__rt.calls === 3 && !window.__wsApp.state.agent.busy, null, { timeout: 15000 }).catch(() => {});
  ok(await pg.evaluate(() => window.__wsApp.__rt.calls) === 3, 'ag-retry on Assist asks the model again');
  await pg.evaluate(() => { window.__wsApp.agentKnowledge = () => Promise.reject(new Error('network down')); }); // nothing answers at all
  const ed = pg.locator('[data-testid=agent-composer] [contenteditable]').first();
  await ed.click(); await pg.keyboard.type('Why is the roof late');
  await pg.locator('[data-testid=ag-send-pill], [data-testid=ag-send]').first().click();
  await pg.waitForFunction(() => /did not answer/.test((document.querySelector('[data-testid=ag-retry-line]') || {}).innerText || '') && /^Retry$/.test(((document.querySelector('[data-testid=ag-retry]') || {}).innerText || '').trim()), null, { timeout: 10000 }).catch(() => {});
  const fLine = await pg.locator('[data-testid=ag-retry-line]').first().innerText().catch(() => '');
  ok(/Skedy did not answer\. Your text is kept\./.test(fLine) && (await pg.locator('[data-testid=ag-retry]').first().innerText()).trim() === 'Retry', 'Assist, nothing answered: "Skedy did not answer. Your text is kept." with Retry');
  ok(/Why is the roof late/.test(await ed.innerText().catch(() => '')), 'and the text is back in the Assist box');
  await pg.evaluate(() => { const a = window.__wsApp; a.modelStore.chat = a.__rt.chat; a.agentKnowledge = a.__rt.kb; a.setState(s => ({ tab: 'home', agent: { ...s.agent, model: a.__rt.model } })); });
  await pg.waitForSelector('[data-testid^=home-demo-]', { timeout: 10000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-recent-empty]') === 1 && await count(pg, '[data-testid=home-rec]') === 1, 'empty store: No schedules yet and exactly one card Recommended for you');
  const recCard = pg.locator('[data-testid^=home-demo-]:has([data-testid=home-rec])');
  const recId = await recCard.getAttribute('data-testid').catch(() => ''), recText = await recCard.innerText().catch(() => '');
  ok(/Recommended for you/.test(recText) && recText.split('\n').length >= 3, 'the card says Recommended for you with a reason line (' + recId + ')');
  await pg.locator('[data-testid=home-recent-empty] button').first().click();
  await pg.waitForFunction(() => window.__wsApp.projActive(), null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(500);
  const code = await pg.evaluate(() => ((window.__wsApp.projActive() || {}).project || {}).code || '');
  ok(!!code && recText.includes(code.replace(/-\d+$/, '')), 'Open a demo opens the recommended demo (' + code + ')');
  ok(errs.length === 0, 'no page errors with the Retry rule and the recommended demo' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// ---- Skedy's first look (agent/firstLook.js): on by default; opening a schedule shows the rule answers on Home and posts them in Assist;
// the Skedy menu toggle turns it off and a re-open shows nothing. No model here, so the offline answer (from the rules) is what shows.
{
  const { ctx, pg, errs } = await fresh(1600, 1000);
  await pg.waitForSelector('[data-testid=home-page]', { timeout: 20000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-first-look]') === 0, 'first look: no open schedule, nothing on Home');
  await pg.locator('[data-testid=home-mt-skedy]').click();
  const item = pg.locator('[data-testid=home-mi-skedy-first_look]');
  ok(await item.getAttribute('aria-pressed') === 'true' && /First look on open/.test(await item.innerText()), 'the Skedy menu has "First look on open", pressed by default');
  ok(/offline/.test(await item.getAttribute('title') || '') && /model/.test(await item.getAttribute('title') || ''), 'its tooltip explains offline and online');
  await pg.waitForSelector('[data-testid=home-demo-demo-spider-5]', { timeout: 10000 }).catch(() => {});
  await pg.locator('[data-testid=home-demo-demo-spider-5]').click();
  await pg.waitForFunction(() => window.__wsApp.projActive(), null, { timeout: 30000 }).catch(() => {});
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' }));
  await pg.waitForSelector('[data-testid=home-first-look][data-source=rules]', { timeout: 40000 }).catch(() => {});
  ok(await count(pg, '[data-testid=home-first-look]') === 1, 'opening a demo shows Skedy\'s first look under the composer');
  ok(/From the rules/.test(await pg.locator('[data-testid=home-first-look-source]').innerText().catch(() => '')), 'marked "From the rules" (no model connected)');
  ok(await count(pg, '[data-testid=home-first-look-lines] li') >= 3, 'with a few answer lines (' + await count(pg, '[data-testid=home-first-look-lines] li') + ')');
  const posted = await pg.evaluate(() => window.__wsApp.state.agent.msgs.filter(m => m.generated === 'insights').map(m => [m.firstLook, !!m.proposal]));
  ok(posted.length === 1 && posted[0][0] === 'rules' && !posted[0][1], 'Assist has the same first look as one posted message, no proposal (' + JSON.stringify(posted) + ')');
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no sideways scroll with the panel');
  await pg.locator('[data-testid=home-first-look-open]').click(); await pg.waitForTimeout(600);
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'agent', 'Open in Assist goes to Assist');
  await pg.waitForSelector('[data-testid=agent-first-look-toggle]', { timeout: 10000 }).catch(() => {});
  ok(await pg.locator('[data-testid=agent-first-look-toggle]').getAttribute('aria-pressed') === 'true', 'the Assist header has the same toggle, pressed');
  ok(await count(pg, '[data-testid=agent-generated]') >= 1, 'and the thread shows the generated first look');
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' }));
  await pg.locator('[data-testid=home-mt-skedy]').click();
  await pg.locator('[data-testid=home-mi-skedy-first_look]').click(); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid=home-mi-skedy-first_look]').getAttribute('aria-pressed') === 'false' && await count(pg, '[data-testid=home-first-look]') === 0, 'the Skedy menu toggle turns it off and the panel goes');
  ok(await pg.evaluate(() => localStorage.getItem('airl.agent.insights.v1')) === '{"on":false}', 'the choice is remembered (one shared setting)');
  await pg.waitForSelector('[data-testid^=home-demo-]', { timeout: 10000 }).catch(() => {});
  await pg.locator('[data-testid^=home-demo-]').first().click();
  await pg.waitForFunction(() => window.__wsApp.projActive() && !/SP-ROAD-5/.test(window.__wsApp.projActive().project.code), null, { timeout: 30000 }).catch(() => {});
  await pg.evaluate(() => window.__wsApp.setState({ tab: 'home' })); await pg.waitForTimeout(2500);
  ok(await count(pg, '[data-testid=home-first-look]') === 0, 'a re-open with it off shows nothing on Home');
  ok(await pg.evaluate(() => window.__wsApp.state.agent.msgs.filter(m => m.generated === 'insights').length) === 0, 'and posts nothing in Assist');
  ok(errs.length === 0, 'no page errors with the first look' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

await b.close();
console.log(`test-home-tab-ui: ${n - bad}/${n} passed`); process.exit(bad ? 1 : 0);
