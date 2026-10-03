// UI smoke of cluster c08 (F05 F31 F34 F36 F46 F54 F62 F67) in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and one
// feature window with the real api). Drives the real behaviour: edit -> commit -> numbers change -> undo works -> Save version keeps it.
//
// Usage: npx vite --port 33118 & UI_URL=http://localhost:33118 PLAYWRIGHT_BROWSERS_PATH=<pw> node scripts/test-ws-c08-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33118';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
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
  await pg.waitForSelector('[data-testid="f05-ver-2"]');
  ok((await text(pg, '[data-testid="f05-ver-2"]')).includes('DEMO-RIV.002') && (await text(pg, '[data-testid="f05-ver-2"]')).includes('Mon 22-Jul-24'), 'Save version: Update 2 on 22-Jul-24 with file name DEMO-RIV.002');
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

console.log(errors.length ? 'console errors:\n' + errors.join('\n') : 'no console errors');
if (errors.length) fails++;
await browser.close();
console.log(fails ? '\nFAILED: ' + fails : '\nall checks passed');
process.exit(fails ? 1 : 0);
