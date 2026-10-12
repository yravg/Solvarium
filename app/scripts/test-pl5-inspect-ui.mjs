// Browser proof of the inspector's detail strip (PlanLab GNT-013, pl5-inspect): the arrow keys move focus and selection along the eleven tabs, a code
// picked on the Codes tab changes the project and the tab stays open, Undo restores it, a viewer cannot edit. Demo data only.
import { chromium } from 'playwright';
// Usage: npx vite --port 33153 & UI_URL=http://localhost:33153 node scripts/test-pl5-inspect-ui.mjs   (one browser script at a time: .checkpoints/locks/browser)
const BASE = process.env.UI_URL || 'http://localhost:33153';
let fails = 0; const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const browser = await chromium.launch(), errors = [];
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
await ctx.routeWebSocket(/.*/, () => {});
const pg = await ctx.newPage();
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (id) => '[data-testid=' + id + ']';
await pg.goto(BASE + '/ws-harness.html?f=F05');
await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
await pg.waitForSelector('[data-ws-harness]', { state: 'attached' }); await pg.waitForFunction(() => window.__wsApi);
const { id, code } = await pg.evaluate(() => { const p = window.__wsApp.project, a = p.activities.find(x => (x.codes || []).length && x.preds.length); return { id: a.id, code: a.codes[1] }; });
await pg.evaluate((id) => { document.querySelector('[data-ws-harness]').style.display = 'none'; window.__wsApp.setState({ tab: 'gantt', selection: id }); }, id);
// the docked Properties pane shows the mock's cards; the eleven-tab strip lives in the floating U04 window (the dock opens by default: close it first)
if (await pg.locator('[data-testid^=insp-pane-]').count()) await pg.keyboard.press('Alt+i');
await pg.evaluate(() => window.__wsApp.wsOpen('U04'));
await pg.waitForSelector(T('insp-props'));
ok((await pg.locator('[role=tablist][aria-label="Activity details"] [role=tab]').count()) === 11, 'eleven tabs in the strip');
await pg.focus(T('insp-d-general'));
await pg.keyboard.press('ArrowRight');
ok(await pg.evaluate(() => document.activeElement.dataset.testid === 'insp-d-status' && document.activeElement.getAttribute('aria-selected') === 'true'), 'ArrowRight selects and focuses Status');
await pg.waitForSelector(T('insp-status'));
await pg.keyboard.press('End');
ok(await pg.evaluate(() => document.activeElement.dataset.testid === 'insp-d-expect'), 'End focuses Expectations'); await pg.waitForSelector(T('insp-expect'));
await pg.keyboard.press('ArrowRight');
ok(await pg.evaluate(() => document.activeElement.dataset.testid === 'insp-d-general'), 'the row wraps'); await pg.waitForSelector(T('insp-props'));
for (const [k, t] of [['resources', 'insp-res'], ['preds', 'insp-preds'], ['succs', 'insp-succs'], ['trace', 'insp-why'], ['notes', 'insp-notes'], ['udfs', 'insp-udfs'], ['tags', 'insp-d-tags'], ['codes', 'insp-codes']]) { await pg.click(T('insp-d-' + k)); await pg.waitForSelector(T(t)); }
ok(true, 'every tab opens by click');
const sel = pg.locator('[data-testid="insp-code-"]');
ok((await sel.inputValue()) === code, 'Codes shows the activity code ' + code);
const other = await sel.evaluate((el, code) => [...el.options].map(o => o.value).find(v => v && v !== code), code);
await sel.selectOption(other);
await pg.waitForFunction(([id, v]) => (window.__wsApp.project.activities.find(a => a.id === id).codes || [])[1] === v, [id, other]);
ok(true, 'picking ' + other + ' changes the project');
await pg.waitForSelector(T('insp-codes'));
ok((await pg.locator('[data-testid="insp-code-"]').inputValue()) === other && (await pg.getAttribute(T('insp-d-codes'), 'aria-selected')) === 'true', 'the Codes tab stays open on the same activity with the new value');
await pg.evaluate(() => window.__wsApp.undoOnce());
await pg.waitForFunction(([id, v]) => (window.__wsApp.project.activities.find(a => a.id === id).codes || [])[1] === v, [id, code]);
ok(true, 'Undo restores ' + code);
await pg.click(T('insp-tab-why')); await pg.waitForSelector(T('insp-why'));
ok(await pg.locator(T('insp-pane-why') + ' ' + T('insp-why')).count() === 1, 'the rail tab Why? opens the Why pane in the dock, its body shown directly (no detail strip there)');
await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' }));
await pg.click(T('insp-d-codes'));
ok(await pg.locator('[data-testid="insp-code-"]').isDisabled(), 'viewer: the picker is disabled');
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
process.exit(fails ? 1 : 0);
