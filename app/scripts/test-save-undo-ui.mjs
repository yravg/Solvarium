// UI smoke for UI-SAVE-UNDO: the always-visible Undo and Save buttons of the top strip, the Save menu with Recent saves, the autosave ring and the
// Settings section "Undo and saving" (live, no reload). Usage: node scripts/test-save-undo-ui.mjs   (dev server on :33033, or UI_URL=...)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1560, height: 900 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* no storage */ } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(BASE);
await page.waitForFunction(() => window.__wsApp && window.__wsApp.project, null, { timeout: 30000 });
await page.evaluate(() => window.__wsApp.setState({ tab: 'gantt' })); // the right rail, where these buttons live, is off on the Projects page
await page.waitForSelector('[data-testid="wq-undo"]', { state: 'visible', timeout: 30000 });
const T = (id) => '[data-testid="' + id + '"]';
const app = (fn, arg) => page.evaluate(fn, arg);
// one edit through the same door as a manual edit (wsCommit = a Data/Gantt edit with its Undo step)
const edit = (n) => app((k) => { const a = window.__wsApp, p = a.project, i = p.activities.findIndex(x => x.dur > 0); a.wsCommit({ ...p, activities: p.activities.map((x, j) => (j === i ? { ...x, dur: x.dur + k } : x)) }, 'Duration edit ' + k); }, n);
const info = () => app(() => { const a = window.__wsApp; return { h: a.histInfo(), s: a.histSaveInfo(), recent: a.histRecent(50) }; });
const autoTick = async () => { await app(() => window.__wsApp.histAutosave()); await page.waitForTimeout(250); await app(() => window.__wsApp.histAutosave()); }; // the first tick may only load the versions module
const setting = async (id, v) => { await page.fill(T(id), String(v)); };

// 1. the buttons are there from the first paint
ok(await page.isVisible(T('wq-undo')) && await page.isDisabled(T('wq-undo')), 'Undo button visible on the right rail, disabled with nothing to undo');
ok(await page.isVisible(T('wq-save')) && await page.isVisible(T('wq-save-caret')), 'Save split button visible on the right rail');
ok((await page.innerText(T('wq-save-status'))).length > 0, 'status text under Save');

// 2. an unstored schedule: Save stores it as a project, then open the stored version (the stored path of every test below)
await page.click(T('wq-save'));
await page.waitForFunction(() => (window.__wsApp.state.projRows || []).length > 0, null, { timeout: 15000 });
ok(true, 'Save on an unstored schedule stores it as a My project');
await app(async () => { const a = window.__wsApp; a.projUiSet({ tourFor: null }); const row = (await a.projLoad())[0]; await a.projOpen(row); });
await page.waitForFunction(() => !!window.__wsApp.projActive());
ok(await app(() => !!window.__wsApp.projActive()), 'a stored version is open');

// 3. edit -> Undo enabled, unsaved dot and text -> undo -> redo
await edit(1);
await page.waitForSelector(T('wq-save-dot'), { timeout: 5000 });
ok(await page.isEnabled(T('wq-undo')), 'Undo enabled after an edit');
ok(/1 unsaved edit/.test(await page.innerText(T('wq-save-status'))), 'status says "1 unsaved edit"');
const dur1 = await app(() => window.__wsApp.project.activities.find(x => x.dur > 0).dur);
await page.click(T('wq-undo'));
await page.waitForFunction((d) => window.__wsApp.project.activities.find(x => x.dur > 0).dur === d - 1, dur1);
ok(true, 'Undo walks the edit back');
await page.click(T('wq-undo-caret'));
ok(await page.isEnabled(T('wq-undo-redo')), 'the Undo menu has an enabled Redo row');
await page.click(T('wq-undo-redo'));
await page.waitForFunction((d) => window.__wsApp.project.activities.find(x => x.dur > 0).dur === d, dur1);
ok(true, 'Redo brings it back');

// 4. Save: a new version, the dot goes, the menu lists it as a recent save
const before = await app(() => window.__wsApp.projActive().project.cutoffs.length);
await page.click(T('wq-save'));
await page.waitForFunction((n) => window.__wsApp.projActive() && window.__wsApp.projActive().project.cutoffs.length > n, before, { timeout: 15000 });
await page.waitForFunction(() => !document.querySelector('[data-testid="wq-save-dot"]'));
ok(/^Saved/.test(await page.innerText(T('wq-save-status'))), 'status reads "Saved hh:mm" after Save');
await page.click(T('wq-save-caret'));
await page.waitForSelector(T('wq-cm'));
const menu = await page.innerText(T('wq-cm'));
ok(/Save now/.test(menu) && /Save as new version/.test(menu) && /Recent saves/i.test(menu) && /Autosave/.test(menu) && /Open Storage/.test(menu), 'Save menu: Save now, Save as new version, Recent saves, Autosave, Open Storage');
ok(/\d\d:\d\d · Saved/.test(menu), 'Recent saves lists the save just made');
await page.keyboard.press('Escape');
if (await page.isVisible(T('wq-cm'))) await page.mouse.click(5, 5);

// 5. autosave ring: capped by the Max setting, manual saves untouched
await page.click(T('settings-toggle'));
await page.waitForSelector(T('settings-save'));
ok(await page.isVisible(T('settings-save-undoSteps')) && await page.isVisible(T('settings-save-autoSave')) && await page.isVisible(T('settings-save-autoMax')) && await page.isVisible(T('settings-save-autoSec')), 'Settings has Undo steps, Autosave, Max automatic saves, Autosave every');
ok(await page.inputValue(T('settings-save-autoMax')) === '10', 'Max automatic saves defaults to 10');
await setting('settings-save-autoMax', 2);
const manual0 = (await info()).recent.filter(r => r.kind === 'save').length;
for (let i = 2; i <= 5; i++) { await edit(i); await autoTick(); }
const r1 = await info();
ok(r1.recent.filter(r => r.kind === 'auto').length === 2, 'the ring keeps exactly Max automatic saves (2), the oldest go first');
ok(r1.recent.filter(r => r.kind === 'save').length === manual0, 'manual saves are never pruned by autosave');
ok(/autosaved/.test(await page.innerText(T('wq-save-status'))), 'status shows the autosave time');

// 6. Undo steps setting is live: the timeline is cut at once, a new edit respects it
await setting('settings-save-undoSteps', 3);
for (let i = 6; i <= 9; i++) await edit(i);
ok((await info()).h.count <= 3, 'Undo steps = 3 caps the timeline (live, no reload)');

// 7. Autosave off: nothing new is written
await page.uncheck(T('settings-save-autoSave'));
const autoBefore = (await info()).recent.map(r => r.id).join();
await edit(10); await autoTick();
const r2 = await info();
ok(r2.recent.map(r => r.id).join() === autoBefore && !r2.s.autoOn, 'Autosave off writes nothing');
ok(/autosave off/.test(await page.innerText(T('wq-save-status'))), 'status says "autosave off"');

// put the preferences back for the owner's browser profile (this context is throwaway, but keep the test honest)
await page.check(T('settings-save-autoSave'));
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'all save/undo UI checks passed');
process.exit(fails ? 1 : 0);
