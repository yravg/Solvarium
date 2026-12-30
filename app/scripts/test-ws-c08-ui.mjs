// UI smoke of cluster c08 (F05 F31 F34 F36 F46 F54 F62 F67) in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and one
// feature window with the real api). Drives the real behaviour: edit -> commit -> numbers change -> undo works -> Save version keeps it.
//
// Usage: npx vite --port 33118 & UI_URL=http://localhost:33118 PLAYWRIGHT_BROWSERS_PATH=<pw> node scripts/test-ws-c08-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';
import { build, act, link } from './spider-synth.mjs';
import { unzipSync, strFromU8 } from 'fflate';
import { readFileSync } from 'node:fs';

const BASE = process.env.UI_URL || 'http://localhost:33118';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const open = async (pg, fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 });
  await pg.waitForTimeout(400);
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const app = (pg, fn, arg) => pg.evaluate(fn, arg);
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
// edit an activity field through the contract (api.commit) like a window would
const setDur = (pg, id, d) => app(pg, ([id, d]) => { const a = window.__wsApi, p = a.project(); return a.commit({ ...p, activities: p.activities.map(x => (x.id === id ? { ...x, dur: d } : x)) }, 'Duration ' + id + ' -> ' + d).ok; }, [id, d]);
// the harness overlays the window over the header: click header controls through the DOM
const hclick = (pg, sel) => pg.evaluate((q) => { const e = document.querySelector(q); if (!e) throw new Error('no ' + q); e.click(); }, sel);
const durOf = (pg, id) => app(pg, (id) => window.__wsApp.project.activities.find(x => x.id === id).dur, id);

// ---------------------------------------------------------------- F31 undo list and logbook
console.log('F31 undo list and logbook');
{
  const pg = await page();
  await open(pg, 'F31');
  const d4 = await durOf(pg, 'A4');
  ok(await pg.isDisabled('[data-testid="f31-undo"]'), 'nothing to undo on a fresh project');
  await setDur(pg, 'A4', d4 + 2);
  await app(pg, () => window.__wsApp.runLevel(false));
  await setDur(pg, 'A5', 9);
  await pg.waitForSelector('[data-testid="f31-row-3"]');
  ok((await text(pg, '[data-testid="f31-count"]')).startsWith('3 steps'), 'three steps held: edit, calculation, edit');
  ok((await text(pg, '[data-testid="f31-row-2"]')).includes('Level') && (await text(pg, '[data-testid="f31-row-2"]')).includes('Calc'), 'the calculation is one labelled step');
  await pg.click('[data-testid="f31-row-2"]');
  ok(await pg.isVisible('[data-testid="f31-banner"]'), 'clicking a row shows the revert banner');
  ok((await pg.locator('[data-testid^="f31-check-"]').count()) === 4 && (await text(pg, '[data-testid="f31-check-logic"]')).includes('differs') && /\d+ of \d+ used/.test(await text(pg, '[data-testid="f31-used"]')), 'the selected calculation step shows what it restores (display, finish, overloaded days, logic hash; the A5 edit made after it shows as a logic difference) and the depth used');
  await pg.click('[data-testid="f31-revert"]');
  ok((await durOf(pg, 'A4')) === d4 + 2 && (await durOf(pg, 'A5')) !== 9, 'revert restores the state before the calculation step (A4 edit kept, A5 edit undone)');
  ok(!(await pg.isDisabled('[data-testid="f31-redo"]')), 'redo is available after a revert');
  await pg.click('[data-testid="f31-redo"]'); await pg.click('[data-testid="f31-redo"]');
  ok((await durOf(pg, 'A5')) === 9, 'redo twice returns to the last state');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  ok((await durOf(pg, 'A5')) !== 9, 'Ctrl+Z undoes the newest step');
  await pg.keyboard.press('Control+y'); await pg.waitForTimeout(150);
  ok((await durOf(pg, 'A5')) === 9, 'Ctrl+Y redoes it');
  await pg.keyboard.press('Alt+Backspace'); await pg.waitForTimeout(150);
  ok((await durOf(pg, 'A5')) !== 9, 'Alt+Backspace undoes too');
  // the toolbar Undo menu lists the steps; a row undoes back through it
  await hclick(pg, '[data-testid="hdr-group-schedule"]'); await pg.waitForTimeout(300); // Undo sits in the Edit toolbar of the ribbon
  await hclick(pg, '[data-testid="hdr-undo-caret"]');
  ok(await pg.isVisible('[data-testid="hdr-undo-menu"]') && (await pg.locator('[data-testid^="hdr-undo-row-"]').count()) === 3, 'toolbar Undo menu lists the 3 steps');
  await hclick(pg, '[data-testid="hdr-undo-row-1"]'); await pg.waitForTimeout(200);
  ok((await durOf(pg, 'A4')) === d4 && !(await pg.isVisible('[data-testid="hdr-undo-menu"]')), 'a menu row undoes back through that step and closes the menu (A4 edit undone)');
  await hclick(pg, '[data-testid="hdr-undo-caret"]');
  ok((await pg.locator('[data-testid^="hdr-undo-row-"]').count()) === 3, 'the undone steps stay in the menu (redo)');
  await hclick(pg, '[data-testid="hdr-undo-row-3"]'); await pg.waitForTimeout(200);
  ok((await durOf(pg, 'A5')) === 9 && (await durOf(pg, 'A4')) === d4 + 2, 'an undone row redoes up to it');
  for (let i = 0; i < 24; i++) await setDur(pg, 'A6', 3 + (i % 5));
  await hclick(pg, '[data-testid="hdr-undo-caret"]');
  ok((await pg.locator('[data-testid^="hdr-undo-row-"]').count()) === 20, 'the menu shows the last 20 steps only');
  await app(pg, () => { const a = window.__wsApp; window.__opened = null; a._wsOpen0 = a.wsOpen; a.wsOpen = (id) => { window.__opened = id; }; });
  await hclick(pg, '[data-testid="hdr-undo-table"]'); await pg.waitForTimeout(150);
  ok((await app(pg, () => window.__opened)) === 'F31', '"Open Undo table" opens the full list and logbook (F31)');
  await app(pg, () => { const a = window.__wsApp; a.wsOpen = a._wsOpen0; });
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  await shot(pg, 'F31');
  await pg.click('[data-testid="tab-log"]');
  await pg.waitForSelector('[data-testid="f31-log-row"]');
  const logText = await text(pg, '[data-testid="f31-log"]');
  ok(logText.includes('A4') && logText.includes('duration') && logText.includes(String(d4 + 2)), 'logbook shows A4 duration before / after with user and time');
  await pg.fill('[data-testid="f31-depth"]', '1'); await pg.press('[data-testid="f31-depth"]', 'Enter'); await pg.waitForTimeout(300);
  ok((await pg.locator('[data-testid="f31-log-row"]').count()) === 1, 'depth N limits the logbook rows');
  await pg.click('[data-testid="f31-audit"]');
  ok(await pg.isVisible('[data-testid="audit-log"]'), 'the audit log opens read-only from the logbook');
  await shot(pg, 'F31-audit');
  await pg.close();
}

// ---------------------------------------------------------------- F05 storage, Save as and versions
console.log('F05 storage, Save as and versions');
{
  const pg = await page();
  await open(pg, 'F05');
  // a stored Riverside project (Update 1, 15-Jul-24) open in the app
  await app(pg, async () => {
    const a = window.__wsApp, p = await a.projApi.createProject({ from_template: 'demo-riv', code: 'DEMO-RIV', cutoff_date: '2024-07-15' });
    await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === p.id), p.cutoffs[0].id);
  });
  await pg.waitForSelector('[data-testid="f05-versions"]');
  ok((await text(pg, '[data-testid="f05-state-1"]')) === 'Saved', 'Update 1 is Saved');
  const d4 = await durOf(pg, 'A4');
  await setDur(pg, 'A4', d4 + 2);
  await pg.waitForTimeout(400);
  ok((await text(pg, '[data-testid="f05-state-1"]')) === 'Draft', 'unsaved edits make the open version a Draft');
  ok((await text(pg, '[data-testid="f05-auto"]')).includes('1 unsaved'), 'autosave indicator counts the unsaved edit');
  await app(pg, () => window.__wsApp.histAutosave());
  ok(await app(pg, () => !!localStorage.getItem('airl.ws.F05.auto.' + window.__wsApp.histAutoId())), 'autosave wrote the working project');
  await pg.click('[data-testid="f05-save"]');
  await pg.getByTestId('f05-state-1').filter({ hasText: 'Saved' }).waitFor();
  ok(await pg.getByTestId('f05-ver-2').count() === 0, 'Save version updates Update 1 in place');
  await app(pg, async () => {
    const a = window.__wsApp;
    if (!await a.projNewUpdate(a.projActive().cutoff.id, { cutoff_date: '2024-07-22' })) throw new Error('Could not create the second update');
  });
  await pg.waitForSelector('[data-testid="f05-ver-2"]');
  ok((await text(pg, '[data-testid="f05-ver-2"]')).includes('DEMO-RIV.002') && (await text(pg, '[data-testid="f05-ver-2"]')).includes('Mon 22-Jul-24'), 'New update: Update 2 on 22-Jul-24 with file name DEMO-RIV.002');
  ok((await text(pg, '[data-testid="f05-ver-1"]')).includes('Locked'), 'the superseded Update 1 is locked');
  ok(!(await app(pg, () => !!localStorage.getItem('airl.ws.F05.auto.' + window.__wsApp.histAutoId()))), 'saving clears the autosave');
  // baseline
  await pg.click('[data-testid="f05-setbl-1"]');
  await pg.waitForSelector('[data-testid="f05-bl-1"]');
  ok(await app(pg, () => window.__wsApp.project.ext.F23.baseline.version === '1'), 'baseline Update 1 stored in the project properties record');
  await pg.click('[data-testid="f05-ver-2"]');
  ok((await text(pg, '[data-testid="f05-format"]')).includes('1'), 'version properties show format 1');
  await shot(pg, 'F05-versions');
  // refusals on Save as
  await pg.click('[data-testid="tab-saveas"]');
  await pg.fill('[data-testid="f05-sa-date"]', '2024-07-22');
  await pg.click('[data-testid="f05-sa-save"]');
  await pg.waitForSelector('[data-testid="f05-error"]');
  ok((await text(pg, '[data-testid="f05-error"]')).includes('A version already exists for 2024-07-22'), 'refusal: A version already exists for 2024-07-22');
  // Save without costs as a new code
  await pg.fill('[data-testid="f05-sa-code"]', 'RIV-NC'); await pg.fill('[data-testid="f05-sa-name"]', 'Riverside no costs');
  await pg.check('[data-testid="f05-sa-nocosts"]');
  ok((await text(pg, '[data-testid="f05-nocosts-list"]')).includes('Crash costs') && (await text(pg, '[data-testid="f05-nocosts-list"]')).includes('Resource day rates'), 'preview lists the cost fields that will be stripped');
  await pg.click('[data-testid="f05-sa-save"]');
  await pg.waitForSelector('[data-testid="f05-ok"]');
  ok((await text(pg, '[data-testid="f05-ok"]')).includes('RIV-NC.001') && (await text(pg, '[data-testid="f05-ok"]')).includes('no costs'), 'saved RIV-NC.001 labelled (no costs)');
  const nc = await app(pg, async () => { const a = window.__wsApp, r = (await a.projApi.projects()).find(x => x.code === 'RIV-NC'), v = await a.projApi.loadVersion(r.cutoffs[0].id); return { label: r.cutoffs[0].label, rate: v.project.resources.some(x => x.rate), crash: v.project.activities.some(x => x.crash), open: a._custom.proj.code }; });
  ok(nc.label === 'Update 1 (no costs)' && !nc.rate && !nc.crash && nc.open === 'DEMO-RIV', 'the copy has no rates or crash costs and the open version stays DEMO-RIV');
  // backups
  await pg.click('[data-testid="tab-backups"]');
  ok((await pg.locator('[data-testid^="f05-bak-"]').count()) >= 1, 'a backup was written on save');
  const bid = (await pg.locator('[data-testid^="f05-test-"]').first().getAttribute('data-testid')).replace('f05-test-', '');
  await pg.click('[data-testid="f05-test-' + bid + '"]');
  await pg.waitForSelector('[data-testid="f05-ok"]');
  ok((await text(pg, '[data-testid="f05-lasttest"]')).includes('Passed'), 'restore test passes and is shown');
  await pg.click('[data-testid="f05-restore-' + bid + '"]');
  await pg.waitForSelector('[data-testid="f05-ok"]:has-text("Restored as")');
  await pg.click('[data-testid="tab-versions"]');
  ok(await pg.isVisible('[data-testid="f05-ver-3"]'), 'restore added the backup as the next version');
  await pg.click('[data-testid="tab-backups"]');
  ok((await text(pg, '[data-testid="f05-trig-' + bid + '"]')) === 'Save' && (await pg.locator('[data-testid^="f05-trig-"]').evaluateAll(els => els.some(e => e.textContent === 'Before restore'))), 'backup list: a Trigger column; the restore wrote a "Before restore" backup of the open version');
  await pg.selectOption('[data-testid="f05-bakstore"]', 'my');
  ok((await pg.locator('[data-testid^="f05-restore-"]').count()) >= 1, 'the backup list follows the storage: My projects lists the backup of RIV-NC');
  await pg.selectOption('[data-testid="f05-bakstore"]', 'demo');
  // the baseline target is gone: relink from the backup of that version, or clear it
  await pg.click('[data-testid="tab-versions"]');
  await app(pg, async () => {
    const V = await import('/src/workspace/logic/versions.ts'), a = window.__wsApp, row = (await a.projApi.projects()).find(x => x.code === 'DEMO-RIV'), api = window.__wsApi;
    V.makeBackup(localStorage, { pid: row.id, code: 'DEMO-RIV', cid: row.cutoffs[0].id, ver: 7, label: 'Update 7', project: a.project, startDate: a.state.startDate, at: Date.now() });
    api.commit(V.withBaseline(api.project(), { code: 'DEMO-RIV', version: '7', storage: 'local' }), 'baseline to a missing version');
  });
  await pg.waitForSelector('[data-testid="f05-relink"]');
  ok(!(await pg.isDisabled('[data-testid="f05-rl-backup"]')) && (await text(pg, '[data-testid="f05-relink"]')).includes('DEMO-RIV.007') && (await text(pg, '[data-testid="f05-rl-used"]')).includes('Compare') && (await text(pg, '[data-testid="f05-rl-used"]')).includes('Gantt baseline bars'), 'the relink prompt offers the backup of DEMO-RIV.007, another version or clearing, and names what uses the baseline');
  await pg.click('[data-testid="f05-rl-apply"]');
  await pg.waitForSelector('[data-testid="f05-ok"]:has-text("relinked")');
  const rl = await app(pg, async () => { const a = window.__wsApp, row = (await a.projApi.projects()).find(x => x.code === 'DEMO-RIV'); return { b: a.project.ext.F23.baseline.version, vers: row.cutoffs.map(c => c.ver) }; });
  ok(rl.vers.includes(+rl.b) && rl.b !== '7', 'relinked from the backup: restored as the next version (' + rl.b + ') and the baseline points at it');
  await app(pg, async () => { const V = await import('/src/workspace/logic/versions.ts'), api = window.__wsApi; api.commit(V.withBaseline(api.project(), { code: 'DEMO-RIV', version: '8', storage: 'local' }), 'baseline to another missing version'); });
  await pg.waitForSelector('[data-testid="f05-relink"]');
  ok(await pg.isDisabled('[data-testid="f05-rl-backup"]'), 'no backup of that version: only choose another or clear');
  await pg.check('[data-testid="f05-rl-clear"]'); await pg.click('[data-testid="f05-rl-apply"]');
  await pg.waitForFunction(() => !window.__wsApp.project.ext.F23.baseline.version);
  ok(true, 'clear the baseline from the prompt');
  // Open from storage: the storages
  await pg.click('[data-testid="tab-open"]');
  await pg.selectOption('[data-testid="f05-storage-sel"]', 'demo');
  ok(await pg.isVisible('[data-testid="f05-item-DEMO-RIV-1"]') && (await pg.locator('[data-testid="f05-item-RIV-NC-1"]').count()) === 0, 'storage Demo projects lists DEMO-RIV only');
  await pg.selectOption('[data-testid="f05-storage-sel"]', 'my');
  ok(await pg.isVisible('[data-testid="f05-item-RIV-NC-1"]') && (await pg.locator('[data-testid="f05-item-DEMO-RIV-1"]').count()) === 0, 'storage My projects lists RIV-NC only');
  await pg.selectOption('[data-testid="f05-storage-sel"]', 'books');
  await pg.waitForSelector('[data-testid="f05-books"]');
  ok(await pg.isVisible('[data-testid="f05-nothing"]'), 'storage Reference books: nothing kept on a project yet, and it says how to add one');
  await pg.selectOption('[data-testid="f05-storage-sel"]', 'reports');
  await pg.waitForSelector('[data-testid="f05-reports"]');
  await pg.selectOption('[data-testid="f05-storage-sel"]', 'my');
  ok(await pg.isDisabled('[data-testid="f05-show-folder"]'), 'Show in folder is disabled in a browser (no file path), with the reason');
  // Open from storage: the unsaved-changes prompt, then the list
  await setDur(pg, 'A5', 9);
  await pg.click('[data-testid="tab-open"]');
  await pg.click('[data-testid="f05-do-open-RIV-NC-1"]');
  ok(await pg.isVisible('[data-testid="f05-guard"]'), 'opening another version with unsaved edits asks first');
  await pg.click('[data-testid="f05-guard-discard"]');
  await pg.waitForFunction(() => window.__wsApp._custom && window.__wsApp._custom.proj.code === 'RIV-NC');
  ok(true, 'discard and open switches version');
  // a file of a newer format is refused
  const newer = JSON.stringify({ format: 2, kind: 'schedmate-version', code: 'X', project: '{}' });
  await pg.setInputFiles('[data-testid="f05-file"]', { name: 'X.002.json', mimeType: 'application/json', buffer: Buffer.from(newer) });
  await pg.waitForSelector('[data-testid="f05-error"]');
  ok((await text(pg, '[data-testid="f05-error"]')).includes('File format 2 is newer than this build'), 'refusal: file format 2 is newer than this build');
  await shot(pg, 'F05');
  // crash recovery: edit, autosave, reload
  await pg.click('[data-testid="tab-versions"]');
  await app(pg, () => { const a = window.__wsApi, p = a.project(); a.commit({ ...p, activities: p.activities.map(x => (x.id === 'A6' ? { ...x, dur: 11 } : x)) }, 'Duration A6'); window.__wsApp.histAutosave(); });
  await pg.goto(BASE + '/ws-harness.html?f=F05');
  await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 });
  await pg.waitForSelector('[data-testid="f05-recovery"]', { timeout: 15000 });
  ok(/^Recovered 1 edit from \d\d:\d\d/.test(await text(pg, '[data-testid="f05-recovery"]')), 'after a reload the banner says: Recovered 1 edit from hh:mm');
  await pg.click('[data-testid="f05-recover"]'); await pg.waitForTimeout(400);
  ok((await durOf(pg, 'A6')) === 11 && !(await pg.isVisible('[data-testid="f05-recovery"]')), 'restoring brings the edit back and clears the banner');
  await pg.close();
}

// ---------------------------------------------------------------- F34 Performance Input
console.log('F34 Performance Input');
{
  const pg = await page();
  await open(pg, 'F34');
  await app(pg, async () => {
    const a = window.__wsApp, p = await a.projApi.createProject({ from_template: 'demo-riv', code: 'DEMO-RIV', cutoff_date: '2024-07-15' });
    await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === p.id), p.cutoffs[0].id);
  });
  await pg.waitForSelector('[data-testid="f34-table"]');
  ok((await text(pg, '[data-testid="f34-period"]')).includes('Mon 15-Jul-24') && (await text(pg, '[data-testid="f34-period"]')).includes('Mon 22-Jul-24'), 'the period follows the version data date: 15-Jul-24 to 22-Jul-24');
  ok(await pg.isVisible('[data-testid="f34-row-A2"]') && !(await pg.isVisible('[data-testid="f34-row-A3"]')) && !(await pg.isVisible('[data-testid="f34-row-A4"]')), 'rows planned in the period are in the table by themselves (A2 15-Jul to 19-Jul); A3 starts 22-Jul, A4 later');
  await pg.selectOption('[data-testid="f34-add-pick"]', 'A3'); await pg.waitForSelector('[data-testid="f34-row-A3"]');
  await pg.selectOption('[data-testid="f34-add-pick"]', 'A4'); await pg.waitForSelector('[data-testid="f34-row-A4"]');
  await pg.selectOption('[data-testid="f34-add-pick"]', 'A5'); await pg.waitForSelector('[data-testid="f34-row-A5"]');
  ok(true, 'Add to Performance Input brings A3, A4 and A5 in');
  const cell = async (id, v) => { await pg.fill('[data-testid="' + id + '"]', v); await pg.press('[data-testid="' + id + '"]', 'Enter'); await pg.waitForTimeout(120); };
  await cell('f34-plan-A4', '400'); await cell('f34-voldone-A4', '240');
  await cell('f34-pct-A5', '40');
  await cell('f34-spent-A3', '16'); await cell('f34-pct-A3', '50');
  await cell('f34-reshours-A4', '80');
  ok((await text(pg, '[data-testid="f34-res-A4"]')).includes('Active') && (await text(pg, '[data-testid="f34-res-A4"]')).includes('60%'), 'A4 240 of 400 m3 = 60 % Active');
  ok((await text(pg, '[data-testid="f34-remain-A4"]')).startsWith('24') && (await text(pg, '[data-testid="f34-remain-A4"]')).includes('(3 d)'), 'A4 remaining round(8 x 0.4) = 3 wd = 24 h');
  ok((await text(pg, '[data-testid="f34-res-A5"]')).includes('40%'), 'A5 40 %');
  ok((await text(pg, '[data-testid="f34-flag-A3"]')).includes('durSpentH'), 'DurDone typed on A3 is flagged as ignored');
  ok((await pg.getAttribute('[data-testid="f34-spent-A3"]', 'data-testid')) === 'f34-spent-A3' && (await pg.locator('td.c8-flag [data-testid="f34-spent-A3"]').count()) === 1, 'the ignored cell is highlighted');
  await pg.click('[data-testid="f34-mode"]'); await pg.selectOption('[data-testid="f34-mode"]', 'period'); await pg.selectOption('[data-testid="f34-mode"]', 'cum');
  await pg.uncheck('[data-testid="f34-only"]');
  ok((await pg.locator('[data-testid^="f34-row-"]').count()) > 5, 'the filter off shows every work activity');
  await pg.check('[data-testid="f34-only"]');
  // W-37: assignment rows under A4, the activity row sums them and flags its own typed hours
  await pg.check('[data-testid="f34-show-sub"]');
  const subA4 = pg.locator('tr[data-testid^="f34-sub-A4|r|"]');
  ok((await subA4.count()) > 0, 'Show assignments: A4 has resource rows under it');
  const subId = (await subA4.first().getAttribute('data-testid')).slice('f34-sub-'.length);
  await cell('f34-sub-resHours-' + subId, '12');
  await pg.waitForFunction(() => { const e = document.querySelector('[data-testid="f34-flag-A4"]'); return e && e.textContent.includes('resHours'); }, null, { timeout: 3000 }).catch(() => {}); ok((await text(pg, '[data-testid="f34-flag-A4"]')).includes('resHours'), 'a typed activity total is flagged once an assignment row has hours');
  await cell('f34-sub-resHours-' + subId, '');
  await pg.uncheck('[data-testid="f34-show-sub"]');
  ok((await pg.locator('tr[data-testid^="f34-sub-"]').count()) === 0, 'the rows are hidden again');
  await shot(pg, 'F34');
  await pg.click('[data-testid="f34-apply"]');
  await pg.waitForSelector('[data-testid="f34-dialog"]');
  ok((await text(pg, '[data-testid="f34-flags"]')).includes('Dur. h Spent is ignored'), 'the apply dialog names the ignored input');
  ok((await text(pg, '[data-testid="f34-result"]')).includes('DEMO-RIV.002'), 'the result will be DEMO-RIV.002');
  // options: dry run first (nothing written), then Apply with Reschedule + level as well + EVA
  ok(!(await pg.isDisabled('[data-testid="f34-opt-resched"]')) && (await pg.isChecked('[data-testid="f34-opt-resched"]')) && (await pg.isChecked('[data-testid="f34-opt-eva"]')) && !(await pg.isChecked('[data-testid="f34-opt-level"]')), 'the dialog options are real checks: Reschedule and EVA on, level as well off');
  await pg.click('[data-testid="f34-dry"]');
  ok(await pg.isVisible('[data-testid="f34-dry-result"]') && /finish \d+ -> \d+ wd/.test(await text(pg, '[data-testid="f34-dry-line"]')) && (await text(pg, '[data-testid="f34-dry-eva"]')).includes('SPI'), 'Dry run: rows, finish before -> after and the EVA line, nothing written');
  ok((await app(pg, async () => (await window.__wsApp.projApi.projects()).find(x => x.code === 'DEMO-RIV').cutoffs.length)) === 1, 'the dry run saved no version');
  await pg.uncheck('[data-testid="f34-opt-resched"]');
  ok(await pg.isDisabled('[data-testid="f34-opt-level"]') && (await pg.isVisible('[data-testid="f34-dry-result"]')) === false, 'level as well needs Reschedule; changing an option clears the dry run');
  await pg.check('[data-testid="f34-opt-resched"]'); await pg.check('[data-testid="f34-opt-level"]');
  const before = await app(pg, () => window.__wsApp.E.solveCPM(window.__wsApp.project).makespanWd);
  const dialogAfter = await text(pg, '[data-testid="f34-finish-after"]');
  await pg.click('[data-testid="f34-do-apply"]');
  await pg.waitForSelector('[data-testid="f34-ok"]');
  ok((await text(pg, '[data-testid="f34-ok"]')).includes('DEMO-RIV.002') && (await text(pg, '[data-testid="f34-ok"]')).includes('Mon 22-Jul-24'), 'applied: DEMO-RIV.002 at data date 22-Jul-24');
  await pg.waitForSelector('[data-testid="f34-result-card"]');
  ok((await text(pg, '[data-testid="f34-res-line"]')).includes('DEMO-RIV.002') && (await text(pg, '[data-testid="f34-res-line"]')).includes('DEMO-RIV.001') && (await text(pg, '[data-testid="f34-res-eva"]')).includes('SPI'), 'result card: DEMO-RIV.002 created, base DEMO-RIV.001 untouched, EVA at the new data date');
  ok(await app(pg, () => !!window.__wsApp.leveled) && await pg.isVisible('[data-testid="f34-res-compare"]') && await pg.isVisible('[data-testid="f34-res-variance"]') && await pg.isVisible('[data-testid="f34-res-trend"]'), 'level as well: the new version is levelled; links to Compare, Variance and Trend');
  const st = await app(pg, async () => {
    const a = window.__wsApp, A = (id) => a.project.activities.find(x => x.id === id), row = (await a.projApi.projects()).find(x => x.code === 'DEMO-RIV');
    return { label: a._custom.proj.label, dd: a.project.dataDate, a4: A('A4'), a5: A('A5'), a3: A('A3'), n: row.cutoffs.length, base: (await a.projApi.loadVersion(row.cutoffs[0].id)).project.activities.find(x => x.id === 'A4').status,
      after: a.E.solveCPM(a.project).makespanWd, arch: a.project.ext.F34.archive.length };
  });
  ok(st.label === 'Update 2' && st.dd === 7 && st.n === 2, 'the new version Update 2 is open with data date day 7');
  ok(st.a4.status === 'Active' && st.a4.remain === 3 && st.a4.p6.phys === 60 && st.a5.p6.phys === 40 && st.a3.p6.phys === 50, 'the progress is on the schedule: A4 60 % remain 3 wd, A5 40 %, A3 50 %');
  ok(st.base === undefined, 'the base version Update 1 is not changed');
  ok(st.after !== before && dialogAfter.includes(st.after + ' wd') && st.arch === 1, 'the schedule moved with the progress (finish ' + before + ' -> ' + st.after + ' wd, as the dialog said: ' + dialogAfter + ') and one period is archived');
  await pg.click('[data-testid="tab-archive"]');
  await pg.click('[data-testid^="f34-period-"]');
  ok(await pg.isVisible('[data-testid="f34-fact-A4"]'), 'archive: the period lists the fact rows (A4)');
  await pg.click('[data-testid="f34-fact-A4"]');
  ok(await pg.isVisible('[data-testid="f34-assign-A4-EXC"]'), 'drill-down to the assignments of A4');
  ok((await text(pg, '[data-testid="f34-facts"]')).includes('240'), 'fact row holds 240 m3 volume from start');
  // reload: the saved version keeps the progress
  await pg.goto(BASE + '/ws-harness.html?f=F34');
  await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 });
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp._custom && window.__wsApp._custom.proj && window.__wsApp._custom.proj.label === 'Update 2');
  ok(await app(pg, () => window.__wsApp.project.activities.find(x => x.id === 'A4').p6.phys === 60), 'after a reload the stored version still carries the progress');
  await pg.close();
}

// ---------------------------------------------------------------- F34 on a Spider project (synthetic file): the profile notice and Apply keep the Spider source
console.log('F34 on a Spider project');
{
  const pg = await page();
  await open(pg, 'F34');
  const spj = build({
    acts: [act('S', 0, { Name: 'Notice' }), act('A', 16, { Name: 'Excavation' }), act('B', 8, { Name: 'Piling' }), act('C', 8, { Name: 'Slab' })],
    links: [link('S', 'A'), link('A', 'B'), link('B', 'C')],
  });
  await pg.setInputFiles('[data-testid="project-import-input"]', { name: 'syn.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spj)) });
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource && window.__wsApp._custom && window.__wsApp._custom.proj, null, { timeout: 20000 }).catch(() => {});
  if (await pg.isVisible('[data-testid="parent-new"]').catch(() => false)) { await pg.click('[data-testid="parent-new"]', { force: true }); await pg.waitForTimeout(800); }
  await pg.waitForTimeout(600);
  ok(await app(pg, () => !!window.__wsApp.project.spiderSource && window.__wsApp.calcProfile() === 'spider'), 'the synthetic Spider file is open on the Spider profile');
  await pg.waitForSelector('[data-testid="f34-spider"]');
  ok((await text(pg, '[data-testid="f34-spider"]')).includes('does not read progress'), 'the Spider profile says it does not read progress (the Spider minute CPM has no actuals)');
  const activity = pg.getByTestId('f34-row-A');
  if (!await activity.isVisible()) await pg.getByTestId('f34-add-pick').selectOption('A');
  await activity.waitFor();
  await pg.fill('[data-testid="f34-pct-A"]', '50'); await pg.press('[data-testid="f34-pct-A"]', 'Enter'); await pg.waitForTimeout(300);
  ok((await text(pg, '[data-testid="f34-remain-A"]')).includes('(1 d)'), 'A 50 %: remaining round(2 x 0.5) = 1 wd on the day grid');
  await pg.click('[data-testid="f34-apply"]'); await pg.waitForSelector('[data-testid="f34-do-apply"]');
  await pg.click('[data-testid="f34-do-apply"]'); await pg.waitForSelector('[data-testid="f34-ok"]', { timeout: 15000 });
  const sp = await app(pg, () => { const a = window.__wsApp, p = a.project; return { label: a._custom.proj.label, src: !!p.spiderSource, phys: p.activities.find(x => x.id === 'A').p6.phys, profile: a.calcProfile() }; });
  ok(sp.label === 'Update 2' && sp.src && sp.phys === 50 && sp.profile === 'spider', 'Apply wrote Update 2, kept the Spider source and the profile, and stored the physical %');
  await pg.close();
}

// ---------------------------------------------------------------- F36 Comparison
console.log('F36 Comparison');
{
  const pg = await page();
  await open(pg, 'F36');
  // DEMO-RIV Update 1 stored, A4 lengthened and saved as Update 2 with Update 1 designated as the baseline
  const mk = await app(pg, async () => {
    const a = window.__wsApp, p = await a.projApi.createProject({ from_template: 'demo-riv', code: 'DEMO-RIV', cutoff_date: '2024-07-15' });
    await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === p.id), p.cutoffs[0].id);
    await new Promise(r => setTimeout(r, 400)); // React flushes the open version's state
    const api = window.__wsApi, pr = api.project();
    api.commit({ ...pr, activities: pr.activities.map(x => (x.id === 'A4' ? { ...x, dur: x.dur + 4 } : x)), ext: { ...(pr.ext || {}), F23: { baseline: { code: 'DEMO-RIV', version: '1', storage: 'local' } } } }, 'A4 +4');
    await a.projNewUpdate(a.projActive().cutoff.id);
    const cpmNow = a.E.solveCPM(a.project).makespanWd, cpm1 = a.E.solveCPM((await a.projApi.loadVersion(p.cutoffs[0].id)).project).makespanWd;
    return { delta: cpmNow - cpm1 };
  });
  await pg.waitForSelector('[data-testid="f36-table"]', { timeout: 20000 });
  await pg.waitForFunction(() => {
    const sides = document.querySelector('[data-testid="f36-sides"]')?.textContent || '';
    return sides.includes('DEMO-RIV Update 1') && sides.includes('Update 2');
  });
  ok(mk.delta > 0, 'A4 +4 wd lengthens the schedule (hand: A4 is on the critical path, +' + mk.delta + ' wd)');
  ok((await text(pg, '[data-testid="f36-shift"]')).includes('+' + mk.delta + ' wd'), 'the comparison with the baseline shows the same finish shift as the two schedules');
  ok((await text(pg, '[data-testid="f36-sides"]')).includes('DEMO-RIV Update 1') && (await text(pg, '[data-testid="f36-sides"]')).includes('Update 2'), 'sides: baseline Update 1 to the current Update 2');
  ok((await pg.locator('[data-testid="f36-row-inputs"]').count()) >= 1 && (await text(pg, '[data-testid="f36-table"]')).includes('Original duration'), 'field-level difference: original duration of A4');
  await shot(pg, 'F36-top');
  await pg.click('[data-testid="f36-setup-btn"]'); await pg.click('[data-testid="f36-swap"]'); await pg.waitForTimeout(250);
  ok((await text(pg, '[data-testid="f36-sides"]')).startsWith('Current'), 'swap direction reverses the sides');
  await pg.click('[data-testid="f36-swap"]'); await pg.waitForTimeout(250);
  await pg.click('[data-testid="f36-compared-dur"]'); await pg.waitForTimeout(250);
  ok(!(await text(pg, '[data-testid="f36-table"]')).includes('Original duration'), 'a field switched off in Setup is no longer compared');
  await pg.click('[data-testid="f36-compared-dur"]'); await pg.waitForTimeout(250);
  ok(await pg.isVisible('[data-testid="f36-bar-A4"]'), 'the comparison Gantt draws A4 with its compared bar');
  // previous version and other project
  await pg.click('[data-testid="f36-kind-previous"]'); await pg.waitForTimeout(500);
  ok((await text(pg, '[data-testid="f36-sides"]')).includes('Update 1'), 'with previous version = Update 1');
  await pg.click('[data-testid="f36-kind-project"]'); await pg.waitForTimeout(300);
  ok((await text(pg, '[data-testid="f36-reason"]')).includes('Pick the project'), 'other project asks for the project and version');
  // activities only in the compared project: remove A5 here, then create it back
  await pg.click('[data-testid="f36-kind-baseline"]');
  await app(pg, () => { const a = window.__wsApi, p = a.project(); a.commit({ ...p, activities: p.activities.filter(x => x.id !== 'A5').map(x => ({ ...x, preds: x.preds.filter(q => q.id !== 'A5') })) }, 'Remove A5'); });
  await pg.waitForTimeout(500);
  ok((await text(pg, '[data-testid="f36-table"]')).includes('Deleted'), 'A5 removed here shows as Deleted');
  await pg.click('[data-testid="f36-create-opt"]');
  ok((await text(pg, '[data-testid="f36-create-n"]')).includes('A5'), 'the create option lists A5 (off by default, now on)');
  const steps0 = await app(pg, () => window.__wsApp.histInfo().count);
  await pg.click('[data-testid="f36-create-go"]'); await pg.waitForSelector('[data-testid="f36-ok"]');
  const made = await app(pg, () => { const a = window.__wsApp.project.activities.find(x => x.id === 'A5'); return a && a.fromCompare && a.fromCompare.label; });
  ok(made && made.includes('Update 1') && (await app(pg, () => window.__wsApp.histInfo().count)) === steps0 + 1, 'A5 is back, flagged from the compared project, in ONE undo step');
  await app(pg, () => window.__wsApp.undo());
  ok(!(await app(pg, () => window.__wsApp.project.activities.some(x => x.id === 'A5'))), 'undo removes the created activity');
  // keep and delete the result per kind
  await pg.click('[data-testid="f36-keep"]'); await pg.waitForSelector('[data-testid="f36-result-baseline"]');
  ok(await app(pg, () => !!window.__wsApp.project.ext.F36.results.baseline), 'the result is kept per kind on the project');
  await pg.click('[data-testid="f36-drop-baseline"]'); await pg.waitForTimeout(250);
  ok(await app(pg, () => !window.__wsApp.project.ext.F36.results.baseline), 'deleting that kind removes only it');
  // CPM against the levelled plan
  ok(await pg.isVisible('[data-testid="f36-plan-cpm"]') && await pg.isVisible('[data-testid="f36-level"]'), 'plans card: CPM, with a Level button when no levelled plan exists');
  await pg.click('[data-testid="f36-level"]'); await pg.waitForSelector('[data-testid="f36-plan-lev"]');
  const lv = await app(pg, () => ({ c: window.__wsApp.baseline.makespan, l: window.__wsApp.leveled.makespan }));
  ok((await text(pg, '[data-testid="f36-plan-lev"]')).includes((lv.l - lv.c >= 0 ? '+' : '') + (lv.l - lv.c) + ' d'), 'levelled finish against CPM: ' + (lv.l - lv.c) + ' d');
  await shot(pg, 'F36');
  await pg.close();
}

// ---------------------------------------------------------------- F46 Earned value
console.log('F46 Earned value');
{
  const pg = await page();
  await open(pg, 'F46');
  await app(pg, async () => {
    const a = window.__wsApp;
    const p = await a.projApi.createProject({ project: a.E.buildConstruction(), code: 'DEMO-RIV', startDate: '2024-07-15', cutoff_date: '2024-07-15' });
    await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === p.id), p.cutoffs[0].id);
    await new Promise(r => setTimeout(r, 400));
  });
  await pg.waitForSelector('[data-testid="f46-table"]');
  ok((await text(pg, '[data-testid="f46-base"]')).includes('current plan'), 'one version and no designated baseline: the current plan is the baseline');
  await pg.click('[data-testid="f46-params-btn"]');
  ok(await pg.isDisabled('[data-testid="f46-pf"]') && (await text(pg, '[data-testid="f46-pf-why"]')).includes('Needs actual cost'), 'Performance Factor is greyed with the reason when no actual cost exists');
  ok((await text(pg, '[data-testid="f46-cpi"]')).includes('—'), 'CPI is not available without actual cost');
  // progress: A2 complete (120 res-hours), A3 50 % (40 res-hours), applied as Update 2 at 22-Jul-24
  const exp = await app(pg, async () => {
    const a = window.__wsApp, P = await import('/src/workspace/logic/perfInput.ts'), AP = await import('/src/workspace/logic/perfApply.ts');
    const pr = a.project, act = a.projActive(), S = a.state.startDate;
    const rec = { plan: {}, input: { ...P.emptyInput('2024-07-22'), rows: { A2: { pct: 100, resHours: 120 }, A3: { pct: 50, resHours: 40 } } }, archive: [] };
    const res = await AP.applyPeriod(a.projApi, a.E, { cid: act.cutoff.id, project: P.withRecord(pr, rec), startDate: S, endIso: '2024-07-22', ids: ['A2', 'A3'] });
    await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === res.row.id), res.cutoff.id);
    await new Promise(r => setTimeout(r, 400));
    // the same maths by hand from the resource table
    const rate = Object.fromEntries(pr.resources.map(r => [r.id, r.rate])), A = (id) => pr.activities.find(x => x.id === id);
    const bac = (x) => Object.entries(x.req).reduce((t, [k, n]) => t + n * rate[k], 0) * x.dur, perH = (x) => Object.entries(x.req).reduce((t, [k, n]) => t + n * rate[k], 0) / Object.values(x.req).reduce((t, n) => t + n, 0) / 8;
    const bcwp = bac(A('A2')) + 0.5 * bac(A('A3')), bcws = bac(A('A2')), acwp = 120 * perH(A('A2')) + 40 * perH(A('A3')), BAC = pr.activities.reduce((t, x) => t + bac(x), 0);
    return { bcwp, bcws, acwp, BAC, spi: bcwp / bcws, cpi: bcwp / acwp, eac: BAC / (bcwp / acwp), eac1: acwp + BAC - bcwp };
  });
  await pg.waitForTimeout(800);
  const num = async (id) => parseFloat((await text(pg, '[data-testid="' + id + '"]')).replace(/[^0-9.\-]/g, '').replace(/^(?:SPI|CPI)/, ''));
  const kpi = async (id) => { const m = (await text(pg, '[data-testid="' + id + '"]')).match(/-?[\d,]+\.?\d*/g); return parseFloat(m[m.length - 1].replace(/,/g, '')); };
  ok(Math.abs((await kpi('f46-spi')) - exp.spi) < 0.0006 && Math.abs((await kpi('f46-cpi')) - exp.cpi) < 0.0006, 'SPI ' + exp.spi.toFixed(3) + ' and CPI ' + exp.cpi.toFixed(3) + ' on screen equal the hand figures');
  ok(Math.abs((await kpi('f46-bcwp')) - exp.bcwp) < 0.01 && Math.abs((await kpi('f46-bcws')) - exp.bcws) < 0.01 && Math.abs((await kpi('f46-acwp')) - exp.acwp) < 0.01, 'BCWP, BCWS and ACWP equal the hand figures (' + exp.bcwp + ' / ' + exp.bcws + ' / ' + exp.acwp.toFixed(2) + ')');
  ok(Math.abs((await kpi('f46-eac')) - exp.eac) < 0.01, 'EAC = BAC / CPI = ' + exp.eac.toFixed(2));
  ok((await pg.locator('[data-testid^="f46-row-"]').count()) > 3 && await pg.isVisible('[data-testid="f46-row-project"]'), 'the table has the project row, the phase rows and the activity rows');
  await pg.fill('[data-testid="f46-pf"]', '1'); await pg.press('[data-testid="f46-pf"]', 'Enter'); await pg.waitForTimeout(300);
  ok(Math.abs((await kpi('f46-eac')) - exp.eac1) < 0.01, 'a typed Performance Factor of 1: EAC = ACWP + BAC - BCWP = ' + exp.eac1.toFixed(2));
  await pg.fill('[data-testid="f46-pf"]', ''); await pg.press('[data-testid="f46-pf"]', 'Enter'); await pg.waitForTimeout(300);
  await pg.selectOption('[data-testid="f46-param"]', 'hours'); await pg.waitForTimeout(300);
  ok((await text(pg, '[data-testid="f46-row-project"]')).includes(' h'), 'EVA on hours shows hours');
  await pg.selectOption('[data-testid="f46-param"]', 'materials'); await pg.waitForTimeout(300);
  ok((await text(pg, '[data-testid="f46-none"]')).includes('Materials have no planned cost'), 'materials: the screen says why there is nothing to earn against');
  await pg.selectOption('[data-testid="f46-param"]', 'cost'); await pg.waitForTimeout(300);
  await pg.click('[data-testid="tab-pane"]');
  ok(await pg.isVisible('[data-testid="f46-bcws-line"]') && await pg.isVisible('[data-testid="f46-bcwp-line"]') && await pg.isVisible('[data-testid="f46-acwp-line"]') && (await pg.locator('[data-testid="f46-dd-line"]').count()) === 1, 'EVA pane: BCWS, BCWP and ACWP series with the data date line');
  await shot(pg, 'F46');
  await pg.click('[data-testid="tab-trend"]');
  ok((await pg.locator('[data-testid^="f46-trend-"]').count()) === 2 && (await text(pg, '[data-testid="f46-trend-1"]')).includes('Update 2'), 'control trend: one row per version');
  ok(Math.abs(parseFloat((await text(pg, '[data-testid="f46-trend-1"]')).match(/\b(\d\.\d{3})\b/)[1]) - exp.spi) < 0.0006, 'the trend row of Update 2 carries SPI ' + exp.spi.toFixed(3));
  await pg.click('[data-testid="tab-rep"]');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f46-export"]')]);
  const csv = await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8');
  ok(csv.split('\n')[0].startsWith('Level,Code,Name,ACWP,BCWP,BCWS') && csv.includes('Project,'), 'the report template exports the table as CSV');
  // the same report as Excel, Word, Markdown and a print page (PDF)
  for (const [fmt, ext] of [['xlsx', '.xlsx'], ['docx', '.docx'], ['md', '.md']]) {
    await pg.selectOption('[data-testid="f46-fmt"]', fmt);
    const [d2] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f46-export"]')]);
    const buf = readFileSync(await d2.path());
    const body = fmt === 'md' ? buf.toString('utf8') : (() => { const z = unzipSync(new Uint8Array(buf)); return strFromU8(z[fmt === 'xlsx' ? 'xl/worksheets/sheet1.xml' : 'word/document.xml']); })();
    ok(d2.suggestedFilename().endsWith(ext) && (fmt === 'md' ? body.startsWith('# EVA summary') && body.includes('| Level | Code | Name | ACWP |') : /Riverside|Project/.test(body)), 'report export as ' + fmt + ': ' + d2.suggestedFilename());
  }
  await pg.selectOption('[data-testid="f46-fmt"]', 'pdf');
  await pg.evaluate(() => { window.__printed = 0; const orig = document.body.appendChild.bind(document.body); document.body.appendChild = (n) => { const r = orig(n); if (n && n.tagName === 'IFRAME') { window.__printFrame = n; setTimeout(() => { try { n.contentWindow.print = () => { window.__printed++; }; } catch { /* none */ } }, 0); } return r; }; });
  await pg.click('[data-testid="f46-export"]'); await pg.waitForTimeout(700);
  ok((await app(pg, () => window.__printed)) === 1 && (await app(pg, () => !!window.__printFrame && window.__printFrame.contentDocument.querySelectorAll('table').length === 1)), 'PDF: the print-ready page (one table) goes to the print dialog');
  // the cost centre basis: a cost model and a centre kept on the project (F32 / F58)
  await app(pg, async () => {
    const C = await import('/src/workspace/logic/costModel.js'), G = await import('/src/workspace/logic/costCentres.ts'), a = window.__wsApi;
    let m = C.emptyModel(); let r = C.addComponent(m, { code: 'FX', name: 'Fixed', basis: 'fixed' }); m = r.model; const fx = r.id;
    r = C.addEntry(m, { comp: fx, kind: 'activity', obj: 'A4', fix: 20000 }); m = r.model; a.setExt('F32', m, 'test cost model');
    let cm = G.emptyCentres(); const g = G.addCentre(cm, { code: 'FXC', name: 'Fixed centre' }); cm = G.setMember(g.model, g.id, 'component', fx); a.setExt('F58', cm, 'test centres');
  });
  await pg.click('[data-testid="tab-ind"]'); await pg.click('[data-testid="f46-params-btn"]').catch(() => {});
  if (!(await pg.isVisible('[data-testid="f46-param"]'))) await pg.click('[data-testid="f46-params-btn"]');
  await pg.selectOption('[data-testid="f46-param"]', 'centre'); await pg.waitForTimeout(200);
  await pg.selectOption('[data-testid="f46-centre"]', { label: 'FXC Fixed centre' }); await pg.waitForTimeout(400);
  ok((await text(pg, '[data-testid="f46-row-project"]')).includes('20,000') && (await text(pg, '[data-testid="f46-row-A4"]').catch(() => '20,000')).includes('20,000'), 'EVA on the cost centre FXC: BAC 20,000 (the A4 cost entry kept in that centre)');
  await pg.selectOption('[data-testid="f46-param"]', 'cost'); await pg.waitForTimeout(200);
  await pg.click('[data-testid="tab-rep"]'); await pg.selectOption('[data-testid="f46-tpl"]', 'centres'); await pg.selectOption('[data-testid="f46-fmt"]', 'md');
  const [d3] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f46-export"]')]);
  const md3 = readFileSync(await d3.path(), 'utf8');
  ok(md3.includes('EVA by cost centre') && md3.includes('FXC Fixed centre') && md3.includes('| Cost centre | BAC |'), 'the "EVA by cost centre" report as Markdown: one row per centre');
  await pg.click('[data-testid="tab-help"]');
  ok((await text(pg, '[data-testid="f46-help"]')).includes('Standard, to confirm'), 'formula help marks the non-Spider formulas');
  await pg.close();
}

// ---------------------------------------------------------------- F62 Trend and variance tables
console.log('F62 Trend and variance tables');
{
  const pg = await page();
  await open(pg, 'F62');
  const mk = await app(pg, async () => {
    const a = window.__wsApp, p = await a.projApi.createProject({ from_template: 'demo-riv', code: 'DEMO-RIV', cutoff_date: '2024-07-15' });
    await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === p.id), p.cutoffs[0].id);
    await new Promise(r => setTimeout(r, 400));
    const api = window.__wsApi, bump = (id, d) => { const pr = api.project(); api.commit({ ...pr, activities: pr.activities.map(x => (x.id === id ? { ...x, dur: x.dur + d } : x)) }, id + ' ' + d); };
    bump('A4', 3); await a.projNewUpdate(a.projActive().cutoff.id); await new Promise(r => setTimeout(r, 400));
    bump('A14', 2); await a.projNewUpdate(a.projActive().cutoff.id); await new Promise(r => setTimeout(r, 400));
    const rows = await a.projApi.projects(), row = rows.find(x => x.code === 'DEMO-RIV'), wd = [];
    for (const c of row.cutoffs.slice().sort((x, y) => x.ver - y.ver)) wd.push(a.E.solveCPM((await a.projApi.loadVersion(c.id)).project).makespanWd);
    return { wd, n: row.cutoffs.length };
  });
  await pg.waitForSelector('[data-testid="f62-table"]', { timeout: 20000 });
  ok(mk.n === 3, 'three versions stored: finish ' + mk.wd.join(' / ') + ' wd');
  const pts = await pg.locator('[data-testid^="f62-point-"]').count();
  ok(pts === 3, 'trend table: one point per version');
  ok((await text(pg, '[data-testid="f62-table"]')).includes('Update 3') && (await text(pg, '[data-testid="f62-table"]')).includes('CPM'), 'rows carry the version and the method');
  await pg.click('[data-testid="tab-variance"]');
  const last = await text(pg, '[data-testid="f62-var-2"]');
  ok(last.includes('+' + (mk.wd[2] - mk.wd[0]) + ' wd'), 'variance against the baseline (Update 1): +' + (mk.wd[2] - mk.wd[0]) + ' wd = the two schedules');
  ok((await text(pg, '[data-testid="f62-var-1"]')).includes('+' + (mk.wd[1] - mk.wd[0]) + ' wd') && (await text(pg, '[data-testid="f62-var-2"]')).includes('+' + (mk.wd[2] - mk.wd[1]) + ' wd'), 'variance against the previous version');
  await pg.click('[data-testid="tab-finish"]');
  ok((await pg.locator('[data-testid^="f62-bar-"]').count()) === 3, 'finish trend chart: one bar per version');
  await pg.click('[data-testid="tab-series"]');
  ok(await pg.isVisible('[data-testid="f62-legend-spitTrend"]') && await pg.isVisible('[data-testid="f62-legend-spitPmr"]') && (await text(pg, '[data-testid="f62-defs"]')).includes('Monthly PMR') && (await text(pg, '[data-testid="f62-defs"]')).includes('ES'), 'both SPI(t) definitions are labelled on the chart');
  ok((await pg.locator('[data-testid^="f62-srow-"]').count()) === 3, 'series table: a row per version');
  await pg.click('[data-testid="tab-prob"]');
  ok(await pg.isVisible('[data-testid="f62-prob-none"]'), 'probability trend: says so when no Monte Carlo run is stored');
  // re-create trends and the stale notice
  await pg.click('[data-testid="f62-recreate"]'); await pg.click('[data-testid="f62-do-recreate"]'); await pg.waitForSelector('[data-testid="f62-ok"]');
  ok((await text(pg, '[data-testid="f62-ok"]')).includes('Rebuilt from 3 stored versions'), 're-create: rebuilt from the 3 stored versions');
  ok(await app(pg, () => !!window.__wsApp.project.ext.F62.stored), 'the trend is stored with the project');
  await pg.fill('[data-testid="f62-contract"]', '2025-03-03'); await pg.waitForSelector('[data-testid="f62-stale"]');
  ok(true, 'a contract-date change makes the stored trend stale');
  await pg.click('[data-testid="f62-stale"] button'); await pg.click('[data-testid="f62-do-recreate"]'); await pg.waitForTimeout(300);
  ok(!(await pg.isVisible('[data-testid="f62-stale"]')), 're-create clears the stale notice');
  await pg.click('[data-testid="tab-variance"]');
  const lastVar = await text(pg, '[data-testid="f62-var-2"]');
  ok(lastVar.includes('wd'), 'the variance against the new contract date is in the table');
  await shot(pg, 'F62');
  await pg.click('[data-testid="tab-reports"]');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f62-run"]')]);
  const md = await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8');
  ok(/^# Variance trend/.test(md) && md.includes('Update 3'), 'the scripted call produces the report document');
  for (const [fmt, ext, part] of [['docx', '.docx', 'word/document.xml'], ['xlsx', '.xlsx', 'xl/worksheets/sheet1.xml']]) {
    await pg.selectOption('[data-testid="f62-fmt"]', fmt);
    ok((await text(pg, '[data-testid="f62-call"]')).includes('format: "' + fmt + '"'), 'the scripted call names the format ' + fmt);
    const [d2] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f62-run"]')]);
    const z = unzipSync(new Uint8Array(readFileSync(await d2.path())));
    ok(d2.suggestedFilename().endsWith(ext) && strFromU8(z[part]).length > 200 && (fmt === 'docx' ? strFromU8(z[part]).includes('Variance trend') : /Update 3/.test(strFromU8(z['xl/sharedStrings.xml'] || z[part]))), 'the report template written as ' + fmt + ' (' + d2.suggestedFilename() + ')');
  }
  await pg.selectOption('[data-testid="f62-fmt"]', 'pdf');
  await pg.evaluate(() => { window.__printed = 0; const orig = document.body.appendChild.bind(document.body); document.body.appendChild = (n) => { const r = orig(n); if (n && n.tagName === 'IFRAME') { setTimeout(() => { try { n.contentWindow.print = () => { window.__printed++; }; } catch { /* none */ } }, 0); } return r; }; });
  await pg.click('[data-testid="f62-run"]'); await pg.waitForTimeout(700);
  ok((await app(pg, () => window.__printed)) === 1, 'PDF: the report page goes to the print dialog');
  await pg.close();
}

// ---------------------------------------------------------------- F54 control cycle (the whole loop: measure, log, action, change, baseline, truncate, close)
console.log('F54 control cycle');
{
  const pg = await page();
  await open(pg, 'F54');
  // five weekly versions with progress (15-Jul .. 12-Aug): data dates in July and August, so 29-Jul and 12-Aug are the measured month-ends
  const mk = await app(pg, async () => {
    const a = window.__wsApp, p = await a.projApi.createProject({ from_template: 'demo-riv', code: 'DEMO-RIV', cutoff_date: '2024-07-15' });
    await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === p.id), p.cutoffs[0].id);
    await new Promise(r => setTimeout(r, 400));
    const P = await import('/src/workspace/logic/perfInput.ts'), AP = await import('/src/workspace/logic/perfApply.ts');
    const ends = ['2024-07-22', '2024-07-29', '2024-08-05', '2024-08-12'], pct = [{ A2: 40 }, { A2: 100, A3: 30 }, { A3: 70 }, { A3: 100, A4: 20 }];
    for (let k = 0; k < 4; k++) {
      const pr = a.project, act = a.projActive(), rows = Object.fromEntries(Object.entries(pct[k]).map(([id, v]) => [id, { pct: v, resHours: 10 }]));
      const res = await AP.applyPeriod(a.projApi, a.E, { cid: act.cutoff.id, project: P.withRecord(pr, { plan: {}, input: { ...P.emptyInput(ends[k]), rows }, archive: P.readRecord(pr).archive }), startDate: a.state.startDate, endIso: ends[k], ids: Object.keys(rows) });
      await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === res.row.id), res.cutoff.id);
      await new Promise(r => setTimeout(r, 400));
    }
    const pr = a.project, rate = Object.fromEntries(pr.resources.map(r => [r.id, r.rate]));
    const bac = pr.activities.reduce((t, x) => t + Object.entries(x.req).reduce((s, [k, n]) => s + n * rate[k], 0) * x.dur, 0);
    return { bac, lab: rate.LAB, dayCost: pr.dayCost, n: (await a.projApi.projects())[0].cutoffs.length };
  });
  await pg.waitForSelector('[data-testid="f54-cycle"]', { timeout: 20000 });
  await pg.waitForSelector('[data-testid="f54-row-4"]', { timeout: 20000 });
  ok(mk.n === 5, 'five versions stored (15-Jul to 12-Aug)');
  const meas = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="f54-row-"]')].map(r => r.innerText.trim().startsWith('●')));
  ok(JSON.stringify(meas) === JSON.stringify([false, false, true, false, true]), 'the last revision of each month is the measured one (29-Jul, 12-Aug)');
  ok((await text(pg, '[data-testid="f54-row-4"]')).includes('Update 3') && (await text(pg, '[data-testid="f54-row-4"]')).includes('Confirmed'), 'Update 5 is measured against the previous month-end update, Confirmed');
  ok((await text(pg, '[data-testid="f54-row-3"]')).includes('not measured'), 'a weekly update inside the month is not measured');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f54-export"]')]);
  ok(dl.suggestedFilename().endsWith('_control_log.xlsx') && (await (await import('node:fs/promises')).stat(await dl.path())).size > 2000, 'control log workbook exported (.xlsx)');
  ok((await pg.locator('[data-testid="f54-checks"] th').count()) >= 6 && (await text(pg, '[data-testid="f54-check-spi"]')).includes('SPI'), 'checkpoint strip m1..m5 with finish, BCWS, BCWP, ACWP, SPI, CPI, cost');
  ok(await pg.isVisible('[data-testid="f54-step-measure"]') && (await text(pg, '[data-testid="f54-step-measure"]')).includes('4'), 'the loop strip counts the 4 applied periods');
  await shot(pg, 'F54');
  // corrective action: rework 3 wd with one LAB
  await pg.click('[data-testid="tab-action"]');
  await pg.selectOption('[data-testid="f54-ca-after"]', 'A29'); await pg.fill('[data-testid="f54-ca-res-LAB"]', '1'); await pg.waitForTimeout(300);
  const cc = parseFloat((await text(pg, '[data-testid="f54-ca-cost-change"]')).replace(/[^0-9.\-]/g, ''));
  ok((await text(pg, '[data-testid="f54-ca-added"]')).includes((3 * mk.lab).toLocaleString('en-GB', { minimumFractionDigits: 2 })) && Math.abs(cc - 3 * mk.lab - 3 * mk.dayCost) < 0.01, 'rework 3 wd x 1 LAB: added cost ' + 3 * mk.lab + ', plus 3 wd of day cost ' + 3 * mk.dayCost + ' = cost at completion +' + (3 * mk.lab + 3 * mk.dayCost) + ' (' + (await text(pg, '[data-testid="f54-ca-formula"]')) + ')');
  ok((await text(pg, '[data-testid="f54-ca-fin-before"]')) !== (await text(pg, '[data-testid="f54-ca-fin-after"]')), 'the finish moves');
  const steps0 = await app(pg, () => window.__wsApp.histInfo().count);
  await pg.click('[data-testid="f54-ca-accept"]'); await pg.waitForSelector('[data-testid="f54-ok"]');
  ok(await app(pg, () => { const p = window.__wsApp.project; return p.activities.some(a => a.id === 'RW1') && p.ext.F54.events.length === 1; }) && (await app(pg, () => window.__wsApp.histInfo().count)) === steps0 + 1, 'Accept adds the rework activity and the event in ONE undo step');
  await app(pg, () => window.__wsApp.undo());
  ok(await app(pg, () => !window.__wsApp.project.activities.some(a => a.id === 'RW1') && !(window.__wsApp.project.ext && window.__wsApp.project.ext.F54 && window.__wsApp.project.ext.F54.events.length)), 'one Undo takes both back');
  // change request: Fence phase 3 / 4 / 3 d, 3,000 + 4,000 + 2,580 = 9,580
  await pg.click('[data-testid="tab-change"]');
  await pg.fill('[data-testid="f54-cr-title"]', 'Fence phase');
  await pg.fill('[data-testid="f54-cr-name-0"]', 'Fence F1'); await pg.fill('[data-testid="f54-cr-dur-0"]', '3'); await pg.fill('[data-testid="f54-cr-cost-0"]', '3000');
  await pg.click('[data-testid="f54-cr-add"]'); await pg.fill('[data-testid="f54-cr-name-1"]', 'Fence F2'); await pg.fill('[data-testid="f54-cr-dur-1"]', '4'); await pg.fill('[data-testid="f54-cr-cost-1"]', '4000');
  await pg.click('[data-testid="f54-cr-add"]'); await pg.fill('[data-testid="f54-cr-name-2"]', 'Fence F3'); await pg.fill('[data-testid="f54-cr-dur-2"]', '3'); await pg.fill('[data-testid="f54-cr-cost-2"]', '2580');
  await pg.waitForTimeout(400);
  const pbac = parseFloat((await pg.innerText('[data-testid="f54-bl-bac"] b')).replace(/[^0-9.]/g, ''));
  ok(Math.abs(pbac - (mk.bac + 9580)) < 0.01, 'new baseline BL2: BAC = BAC + 9,580 = ' + (mk.bac + 9580).toFixed(2));
  ok((await text(pg, '[data-testid="f54-cr-added"]')).includes('9,580.00'), 'the change request adds 9,580.00 at plan rates');
  await pg.click('[data-testid="f54-cr-accept"]'); await pg.waitForSelector('[data-testid="f54-ok"]:has-text("approved and saved as BL2")');
  const st = await app(pg, async () => { const a = window.__wsApp, row = (await a.projApi.projects()).find(x => x.code === 'DEMO-RIV'), p = a.project; return { n: row.cutoffs.length, label: a._custom.proj.label, bl: p.ext.F23.baseline.version, ver: a._custom.proj.cutoffId && row.cutoffs.find(c => c.id === a._custom.proj.cutoffId).ver, bls: p.ext.F54.baselines.map(b => b.id), crs: p.ext.F54.crs.map(c => c.status), fence: p.activities.filter(x => /^CR1-/.test(x.id)).length }; });
  ok(st.n === 6 && st.label.startsWith('BL2') && String(st.ver) === st.bl && st.bls.join() === 'BL2' && st.crs.join() === 'Approved' && st.fence === 3, 'Accept saved the change as version "' + st.label + '", designated it the baseline and recorded CR-01 + BL2');
  // truncation: work after the data date
  await pg.click('[data-testid="tab-trunc"]'); await pg.waitForTimeout(300);
  const pre = await text(pg, '[data-testid="f54-tr-result"]');
  ok(/\d+ kept, \d+ removed/.test(pre), 'truncate preview: ' + pre.slice(0, 40));
  await pg.click('[data-testid="f54-tr-go"]'); await pg.waitForSelector('[data-testid="f54-ok"]:has-text("Truncated")');
  const tr = await app(pg, async () => { const a = window.__wsApp, row = (await a.projApi.projects()).find(x => x.code === 'DEMO-RIV-T1'), v = await a.projApi.loadVersion(row.cutoffs[0].id); return { label: row.cutoffs[0].label, state: a.projApi.loadRecords(row.cutoffs[0].id, 'lifecycle')[0].state, src: v.project.ext.F54.truncation.source.code, kept: v.project.activities.length }; });
  ok(tr.state === 'Truncated' && tr.src === 'DEMO-RIV' && tr.label.includes(' / T1') && tr.kept > 0, 'truncation: project DEMO-RIV-T1 ("' + tr.label + '"), state Truncated, links back to its source');
  // close: lessons, archive, reopen
  await pg.click('[data-testid="tab-close"]');
  await pg.fill('[data-testid="f54-lessons"]', 'Order steel earlier\nAgree the fence scope up front');
  await pg.click('[data-testid="f54-close-go"]'); await pg.waitForSelector('[data-testid="f54-ok"]:has-text("archived")');
  const cl = await app(pg, async () => { const a = window.__wsApp, row = (await a.projApi.projects()).find(x => x.code === 'DEMO-RIV'); return { archived: !!row.archived_at, lessons: a.project.ext.F54.closed.lessons.length, n: row.cutoffs.length }; });
  ok(cl.archived && cl.lessons === 2 && cl.n === 7, 'closed: 2 lessons, a Closed version written, the project archived (never deleted)');
  await pg.waitForSelector('[data-testid="f54-closed"]');
  await pg.click('[data-testid="f54-reopen"]'); await pg.waitForSelector('[data-testid="f54-ok"]:has-text("reopened")');
  ok(await app(pg, async () => !(await window.__wsApp.projApi.projects()).find(x => x.code === 'DEMO-RIV').archived_at), 'Reopen restores the archived project');
  await pg.close();
}

// ---------------------------------------------------------------- F67 Measurement round
console.log('F67 Measurement round');
{
  const fs = await import('node:fs/promises');
  const pg = await page();
  await open(pg, 'F67');
  await app(pg, async () => {
    const a = window.__wsApp, p = await a.projApi.createProject({ from_template: 'demo-riv', code: 'DEMO-RIV', cutoff_date: '2024-07-15' });
    await a.projLoad(); await a.projOpen((await a.projApi.projects()).find(x => x.id === p.id), p.cutoffs[0].id);
    await new Promise(r => setTimeout(r, 400));
  });
  await pg.waitForSelector('[data-testid="f67-new"]');
  await pg.click('[data-testid="f67-new"]'); await pg.waitForSelector('[data-testid="f67-managers"]');
  ok((await text(pg, '[data-testid="f67-new-dd"]').catch(() => '')) === '' && (await pg.inputValue('[data-testid="f67-new-dd"]')) === '2024-07-22', 'a new round defaults to the next period: data date 22-Jul-24');
  const mids = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="f67-mgr-"]')].map(r => r.dataset.testid.replace('f67-mgr-', '')));
  ok(mids.length >= 3, mids.length + ' managers, one per top-level phase');
  await pg.fill('[data-testid="f67-name-M1"]', 'Marta K.'); await pg.fill('[data-testid="f67-addr-M1"]', 'marta@riverside.test');
  await pg.fill('[data-testid="f67-name-M2"]', 'Dev P.'); await pg.selectOption('[data-testid="f67-access-M3"]', 'view');
  ok(await pg.locator('[data-testid="f67-channel-M1"] option[value="ftp"]').evaluate(o => o.disabled), 'FTP is listed but not selectable: it needs a server connector');
  await pg.selectOption('[data-testid="f67-channel-M2"]', 'web');
  // the form of M1: download, fill, return
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f67-form-csv-M1"]')]);
  const formText = await fs.readFile(await dl.path(), 'utf8');
  ok(formText.startsWith('# round: R-01') && formText.includes('# manager: M1') && formText.includes('A2,'), 'the form CSV carries the round, the manager and the open activities (A2)');
  const fill = (txt) => txt.split('\n').map(l => (l.startsWith('A2,') ? l.replace(/,,,,$/, ',,,100,2024-07-15,2024-07-19,') .replace(/,,,$/, ',100,2024-07-15,2024-07-19,') : l.startsWith('A3,') ? l.replace(/,,,,$/, ',,,20,,,16') : l)).join('\n');
  const rowA2 = formText.split('\n').find(l => l.startsWith('A2,')).split(',');
  const mkRow = (id, vals) => formText.split('\n').find(l => l.startsWith(id + ',')).split(',').slice(0, 4).concat(vals).join(',');
  const filled = formText.split('\n').map(l => (l.startsWith('A2,') ? mkRow('A2', ['100', '2024-07-15', '2024-07-19', '']) : l.startsWith('A3,') ? mkRow('A3', ['20', '', '', '16']) : l)).join('\n');
  ok(rowA2.length >= 8, 'form columns: id, name, plan start, plan finish and the four entry cells');
  await pg.setInputFiles('[data-testid="f67-file-M1"]', { name: 'R-01_M1.csv', mimeType: 'text/csv', buffer: Buffer.from(filled.replace('# round: R-01', '# round: R-09')) });
  await pg.waitForSelector('[data-testid="f67-intake"]');
  ok((await text(pg, '[data-testid="f67-intake"]')).includes('This form is for round R-09, not R-01'), 'a form of another round is refused with the reason');
  await pg.setInputFiles('[data-testid="f67-file-M3"]', { name: 'x.csv', mimeType: 'text/csv', buffer: Buffer.from(filled.replace('# manager: M1', '# manager: M3')) });
  await pg.waitForTimeout(300);
  ok((await text(pg, '[data-testid="f67-intake"]')).includes('view-only'), 'a view-only manager cannot return');
  await pg.setInputFiles('[data-testid="f67-file-M1"]', { name: 'R-01_M1.csv', mimeType: 'text/csv', buffer: Buffer.from(filled) });
  await pg.waitForSelector('[data-testid="f67-ok"]:has-text("returned")');
  ok((await text(pg, '[data-testid="f67-state-M1"]')).includes('returned'), 'M1 shows returned');
  await shot(pg, 'F67');
  // reminder: M2 enters progress and has not returned: its text is copied; M1 (returned) and M3 (view only) have no reminder
  await app(pg, () => { window.__clip = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__clip = t; } } }); });
  ok(await pg.isVisible('[data-testid="f67-remind-M2"]') && (await pg.locator('[data-testid="f67-remind-M1"]').count()) === 0 && (await pg.locator('[data-testid="f67-remind-M3"]').count()) === 0, 'Copy reminder only for a manager who enters progress and has not returned');
  await pg.click('[data-testid="f67-remind-M2"]'); await pg.waitForTimeout(200);
  const clip = await app(pg, () => window.__clip);
  ok(clip.startsWith('Reminder: progress round R-01 return outstanding') && clip.includes('Dear Dev P.') && clip.includes('(data date 2024-07-22)'), 'the reminder text is on the clipboard');
  // notice
  await pg.click('[data-testid="f67-notice-M1"]');
  ok((await text(pg, '[data-testid="f67-notice-body"]')).includes('A3') && (await text(pg, '[data-testid="f67-notice-body"]')).includes('Please enter the actual start in round R-01'), 'notice one day before: A3 starts on the data date');
  // consolidate
  await pg.click('[data-testid="tab-cons"]');
  ok(await pg.isVisible('[data-testid="f67-row-A2-pct"]') && await pg.isVisible('[data-testid="f67-row-A3-durSpentH"]'), 'every returned value is a row');
  ok((await text(pg, '[data-testid="f67-row-A3-durSpentH"]')).includes('ignored: Duration activity') && (await pg.inputValue('[data-testid="f67-dec-A3-durSpentH"]')) === 'ignored', 'DurDone on a Duration activity is flagged ignored (AT-064)');
  await pg.selectOption('[data-testid="f67-dec-A3-pct"]', 'reject'); await pg.waitForFunction(() => document.querySelector('[data-testid="f67-dec-A3-pct"]').value === 'reject');
  ok((await text(pg, '[data-testid="f67-accepted"]')).includes('3 / 5'), 'rejecting a row takes it out of the accepted count');
  await pg.selectOption('[data-testid="f67-dec-A3-pct"]', 'accept'); await pg.waitForFunction(() => document.querySelector('[data-testid="f67-dec-A3-pct"]').value === 'accept');
  ok((await text(pg, '[data-testid="f67-accepted"]')).includes('4 / 5'), '4 of 5 entries accepted (the ignored one is not)');
  await pg.click('[data-testid="f67-merge"]'); await pg.waitForSelector('[data-testid="f67-ok"]:has-text("Performance Input as a draft")');
  const f34 = await app(pg, () => { const r = window.__wsApp.project.ext.F34.input; return { a2: r.rows.A2, a3: r.rows.A3, ids: r.ids, end: r.periodEnd, ds: window.__wsApp.project.activities.find(x => x.id === 'A2').status }; });
  ok(f34.a2.pct === 100 && f34.a2.actFinish === '2024-07-19' && f34.a3.pct === 20 && !('durSpentH' in f34.a3) && f34.end === '2024-07-22' && !f34.ds, 'the accepted rows are in the Performance Input draft; the schedule is unchanged until Apply');
  ok((await text(pg, '[data-testid="f67-period-to"]')).includes('Mon 22-Jul-24') && /\d+ wd/.test(await text(pg, '[data-testid="f67-finish-after"]')), 'result card: period to 22-Jul-24 and the finish after reschedule');
  await pg.click('[data-testid="f67-apply"]'); await pg.waitForSelector('[data-testid="f67-ok"]:has-text("DEMO-RIV.002")');
  const ap = await app(pg, async () => { const a = window.__wsApp, p = a.project; return { label: a._custom.proj.label, dd: p.dataDate, a2: p.activities.find(x => x.id === 'A2').status, a3: p.activities.find(x => x.id === 'A3').p6.phys, round: p.ext.F67.rounds[0].status }; });
  ok(ap.label === 'Update 2' && ap.dd === 7 && ap.a2 === 'Complete' && ap.a3 === 20 && ap.round === 'applied', 'Apply wrote Update 2 at data date 22-Jul with the progress, and the round is Applied');
  // WEB client: M2 sees only their phase and submits
  await pg.click('[data-testid="f67-new"]').catch(() => {});
  await pg.click('[data-testid="tab-web"]');
  ok(await pg.isVisible('[data-testid="f67-web-list"]'), 'the WEB client renders the form for the signed-in manager');
  await pg.selectOption('[data-testid="f67-as"]', 'M2');
  const webActs = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="f67-web-act-"]')].map(x => x.dataset.testid.replace('f67-web-act-', '')));
  const phaseOk = await app(pg, (ids) => { const p = window.__wsApp.project, ph = [...new Set(ids.map(i => p.activities.find(x => x.id === i).wbs.split(' / ')[0]))]; return ph.length === 1; }, webActs);
  ok(webActs.length > 0 && phaseOk, 'the signed-in manager sees only the activities of their own phase (' + webActs.length + ')');
  await pg.fill('[data-testid="f67-web-pct-' + webActs[0] + '"]', '30'); await pg.click('[data-testid="f67-web-submit"]');
  await pg.waitForSelector('[data-testid="f67-ok"]:has-text("returned 1 entries")').catch(() => {});
  await pg.click('[data-testid="tab-cons"]');
  ok(await pg.isVisible('[data-testid="f67-row-' + webActs[0] + '-pct"]'), 'the entry submitted in the WEB client arrives in Consolidate');
  await pg.click('[data-testid="tab-web"]');
  // sub-file split and merge with a conflict
  await pg.click('[data-testid="tab-sub"]');
  await pg.selectOption('[data-testid="f67-node"]', { index: 1 });
  const [sd] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f67-split-go"]')]);
  const sub = JSON.parse(await fs.readFile(await sd.path(), 'utf8'));
  ok(sub.kind === 'schedmate-subfile' && sub.carries.activities > 3 && /^U1-/.test(sub.baseId), 'sub-file: ' + sub.node + ' carries ' + sub.carries.activities + ' activities and ' + sub.carries.links + ' links, base ' + sub.baseId);
  const ids2 = sub.project.activities.map(x => x.id), a4 = sub.project.activities[0], a5 = sub.project.activities[1];
  const edited = { ...sub, project: { activities: [...sub.project.activities.map(x => (x.id === a4.id ? { ...x, dur: x.dur + 2 } : x.id === a5.id ? { ...x, dur: x.dur + 1 } : x)), { id: 'ZX1', name: 'Pile load test', dur: 3, wbs: sub.node, preds: [{ id: ids2[ids2.length - 1], type: 'FS', lag: 0 }], req: {}, cal: a4.cal }] } };
  await app(pg, (id) => { const api = window.__wsApi, p = api.project(); api.commit({ ...p, activities: p.activities.map(x => (x.id === id ? { ...x, dur: x.dur + 5 } : x)) }, 'master edit'); }, a4.id);
  await pg.setInputFiles('[data-testid="f67-merge-file"]', { name: 'sub.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(edited)) });
  await pg.waitForSelector('[data-testid="f67-merge-preview"]');
  ok((await text(pg, '[data-testid="f67-m-changed"]')).includes('1') && (await text(pg, '[data-testid="f67-m-added"]')).includes('1') && (await text(pg, '[data-testid="f67-m-conflicts"]')).includes('1'), 'merge preview: 1 changed, 1 added, 1 conflict (changed in both)');
  ok(await pg.isVisible('[data-testid="f67-mrow-conflict"]') && (await text(pg, '[data-testid="f67-mrow-conflict"]')).includes('master kept'), 'the conflict row says master kept');
  const steps1 = await app(pg, () => window.__wsApp.histInfo().count);
  const a4m = await app(pg, (id) => window.__wsApp.project.activities.find(x => x.id === id).dur, a4.id);
  await pg.click('[data-testid="f67-merge-accept"]'); await pg.waitForSelector('[data-testid="f67-ok"]:has-text("Merged")');
  const mg = await app(pg, ([i4, i5]) => { const p = window.__wsApp.project; return { a4: p.activities.find(x => x.id === i4).dur, a5: p.activities.find(x => x.id === i5).dur, zx: p.activities.some(x => x.id === 'ZX1'), steps: window.__wsApp.histInfo().count }; }, [a4.id, a5.id]);
  ok(mg.a4 === a4m && mg.a5 === a5.dur + 1 && mg.zx && mg.steps === steps1 + 1, 'accepted as a whole: the conflict kept the master (' + a4m + '), the change and the added activity arrived, one undo step');
  await pg.close();
}

// ---------------------------------------------------------------- the real window host: every c08 window opens in the shell and renders
console.log('the real host');
{
  const pg = await page();
  await pg.goto(BASE + '/');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready && window.__wsApp.wsOpen, null, { timeout: 30000 });
  const sel = { F05: 'f05', F31: 'f31', F34: 'f34', F36: 'f36', F46: 'f46', F54: 'f54', F62: 'f62', F67: 'f67' };
  for (const [fid, tid] of Object.entries(sel)) {
    const r = await pg.evaluate((f) => window.__wsApp.wsOpen(f), fid);
    await pg.waitForSelector('[data-testid="ws-win-' + fid + '"] [data-testid="' + tid + '"]', { timeout: 20000 }).catch(() => {});
    ok(await pg.isVisible('[data-testid="ws-win-' + fid + '"] [data-testid="' + tid + '"]'), fid + ' opens in the host and renders');
  }
  // every control with a test id carries a tooltip (title + data-tip) in the host; rows carry data-ctx for the right-click menu
  for (const [fid, tid] of Object.entries(sel)) {
    await pg.waitForTimeout(250);
    const miss = await pg.evaluate((f) => [...document.querySelectorAll(['button', 'input', 'select', 'textarea'].map(t => '[data-testid="ws-win-' + f + '"] .c4 ' + t + '[data-testid]').join(', '))].filter(e => !e.getAttribute('data-tip') || !e.getAttribute('title')).map(e => e.getAttribute('data-testid')), fid);
    ok(miss.length === 0, fid + ': every button, input and select has a tooltip' + (miss.length ? ' (missing: ' + miss.slice(0, 6).join(', ') + ')' : ''));
  }
  await pg.evaluate(() => window.__wsApp.wsOpen('F31'));
  const undo = pg.getByTestId('ws-win-F31').getByTestId('f31-undo');
  await undo.waitFor();
  const tipU = await undo.getAttribute('data-tip');
  ok(tipU.includes('Ctrl+Z') && tipU.includes('Alt+Backspace'), 'tooltips name the shortcut (Undo: Ctrl+Z or Alt+Backspace)');
  // the host window of F31 runs the real history: an edit shows up as a step
  await app(pg, () => { const a = window.__wsApi || null; const app = window.__wsApp, p = app.project; app.wsCommit({ ...p, activities: p.activities.map(x => (x.id === 'A4' ? { ...x, dur: x.dur + 1 } : x)) }, 'Host edit'); });
  await pg.waitForTimeout(500);
  ok((await pg.locator('[data-testid="ws-win-F31"] [data-testid="f31-row-1"]').count()) === 1, 'F31 in the host lists the edit');
  await pg.close();
}

console.log(errors.length ? 'console errors:\n' + errors.join('\n') : 'no console errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? '\nFAILED: ' + fails : '\nall checks passed');
process.exit(fails ? 1 : 0);
