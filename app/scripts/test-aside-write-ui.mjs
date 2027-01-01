// Browser half of the aside write fixes (13 Dec 2026, docs/handoff/aside-write-defects.md), signed in on the organisation's storage:
// LD milestone + Exposure and Setup save (P1-a), Data grid on a #p= project change (P1-b), rename and Save-as name across a reload (P1-c),
// Forensic Compare lists every saved version with the baseline as Base (P2-c), the levelled-plan notice after an edit (P2-b),
// one save status after a stored rename (P2-d).
// Starts the built app (dist/) plus the API on a throwaway in-memory database (scripts/aside-server.mjs); needs `npm run build`.
// Usage: node --no-warnings scripts/test-aside-write-ui.mjs   (SHOTS=<dir> also saves one screenshot per check)
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';
import { startSignedIn } from './aside-server.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
if (!existsSync(join(DIST, 'index.html'))) { console.log('SKIP: no build in dist/ (npm run build)'); process.exit(0); }
const SHOTS = process.env.SHOTS || '';
const srv = await startSignedIn(Number(process.env.PORT) || 0);
const browser = await chromium.launch();
const errors = [];
const page = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'sm_session', value: srv.session, url: srv.base }]);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('dialog', d => { errors.push('dialog: ' + d.type()); d.accept(); });
  await seedReturningPlanner(pg);
  await pg.goto(srv.base); await pg.waitForSelector('.gtop');
  await pg.waitForFunction(() => document.documentElement.dataset.store === 'remote', null, { timeout: 15000 });
  await pg.locator('button:text-is("Skip onboarding")').click({ timeout: 3000 }).catch(() => {});
  return pg;
};
const shot = (pg, name) => (SHOTS ? pg.screenshot({ path: join(SHOTS, name + '.png') }) : null);
const openCopy = async (pg, key) => {
  await openTab(pg, 'Projects');
  if (!(await pg.locator('[data-testid="catalog-card-' + key + '"]').count())) await pg.click('[data-testid="sub-home"]').catch(() => {}); // the Projects area may sit on its Setup sub-tab
  await pg.waitForSelector('[data-testid="catalog-card-' + key + '"]', { timeout: 30000 });
  await pg.click('[data-testid="catalog-card-' + key + '"]');
  await pg.locator('button:text-is("Discard")').click({ timeout: 2500 }).catch(() => {}); // edits of the open copy (kept across a reload by live co-editing) are not part of the check
  await pg.click('button:text-is("Just open")');
  await pg.waitForSelector('[data-testid="version-picker"]');
  return pg.evaluate(() => location.hash);
};
const reload = async (pg) => {
  await pg.reload(); await pg.waitForSelector('.gtop');
  await pg.waitForFunction(() => document.documentElement.dataset.store === 'remote'); await pg.waitForTimeout(3000);
};
const projectMenu = async (pg, item) => { await pg.click('[data-testid="rb-m-project"]'); await pg.click('text=' + item); };

try {
  const pg = await page();

  console.log('P1-a LD milestone, Exposure and Setup save on an organisation project');
  await openCopy(pg, 'DEMO-RIV');
  await openTab(pg, 'contract'); await pg.click('[role=tab]:has-text("Milestones + LD")');
  await pg.click('[data-testid="ct-ms-add"]');
  await pg.fill('[data-testid="ct-ms-id"]', 'M1'); await pg.fill('[data-testid="ct-ms-name"]', 'Completion');
  await pg.fill('[data-testid="ct-ms-contract"]', '2024-10-01');
  await pg.selectOption('[data-testid="ct-ms-activity"]', 'A30');
  await pg.fill('[data-testid="ct-ms-rate"]', '5000'); await pg.fill('[data-testid="ct-ms-cap"]', '100000');
  await pg.fill('[data-testid="ct-ms-exhibit"]', 'Exhibit C'); await pg.fill('[data-testid="ct-ms-clause"]', '12.1'); await pg.fill('[data-testid="ct-ms-page"]', '4');
  await pg.click('[data-testid="ct-ms-save"]'); await pg.waitForTimeout(800);
  const msErr = (await pg.locator('[data-testid="ct-ms-error"]').allInnerTexts()).join(' ');
  const m1 = (await pg.locator('[data-testid="ct-ms-row-M1"]').allInnerTexts()).join(' ');
  ok(!msErr && /5,000/.test(m1) && /100,000/.test(m1) && /cl\. 12\.1/.test(m1), 'Save milestone stores M1 (5,000 / day, cap 100,000, Exhibit C cl. 12.1 p. 4): ' + (msErr || m1.replace(/\s+/g, ' ')));
  await pg.click('[role=tab]:has-text("Exposure")'); await pg.waitForTimeout(800);
  const exp = (await pg.locator('tr:has-text("M1")').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(/\b36\b/.test(exp) && /100,000/.test(exp), 'Exposure = days late x rate, capped: 36 d x 5,000 = 180,000 -> 100,000: ' + exp);
  await shot(pg, 'P1a-exposure');
  await reload(pg); await openTab(pg, 'contract'); await pg.click('[role=tab]:has-text("Milestones + LD")');
  const kept = await pg.waitForFunction(() => /5,000/.test((document.querySelector('[data-testid="ct-ms-row-M1"]') || {}).innerText || ''), null, { timeout: 15000 }).then(() => true, () => false);
  ok(kept, 'the LD rate and cap (Project setup) are still there after a reload; the row dates wait for Save version like every schedule edit');
  await openTab(pg, 'timecost'); await pg.click('[data-testid="set-in-setup"] >> nth=0');
  await pg.waitForSelector('[data-testid="tc-ld-rates"]');
  const ld = pg.locator('[data-testid="tc-ld-rates"] input').first();
  await ld.fill('6000'); await ld.blur(); await pg.click('[data-testid="tc-save"]'); await pg.waitForTimeout(700);
  const toasts = (await pg.locator('.toast, [role=status]').allInnerTexts()).join(' | ');
  ok(/Setup saved/.test(toasts) && !/Version not found/.test(toasts), 'Plan > Setup > LD rate > Save is stored (no "Version not found"): ' + toasts.split('\n')[0]);
  await shot(pg, 'P1a-setup-save');

  console.log('P1-b the Data grid follows a #p= project change');
  const fields = () => pg.locator('.dta-fields input').evaluateAll(es => es.map(e => e.value).join('/'));
  const hA = await openCopy(pg, 'DEMO-J30');
  await openTab(pg, 'Data'); await pg.waitForSelector('[data-testid^="dur-"]');
  const aFields = await fields();
  await openCopy(pg, 'DEMO-RIV');
  await openTab(pg, 'Data'); await pg.waitForSelector('[data-testid^="dur-"]');
  const bFields = await fields();
  await pg.evaluate((h) => { location.hash = h; }, hA.replace(/tab=[^&]*/, 'tab=data')); await pg.waitForTimeout(2500);
  const back = await fields(), n = await pg.locator('[data-testid^="dur-"]').count();
  ok(aFields !== bFields && back === aFields && n === 32, 'back on J30 through the link, the grid shows J30 (' + back + ', ' + n + ' rows), not Riverside (' + bFields + ')');
  await shot(pg, 'P1b-grid-after-hash');

  console.log('P1-c rename and Save-as name survive a reload');
  await openCopy(pg, 'DEMO-J30');
  await openTab(pg, 'Data'); await projectMenu(pg, 'Project properties'); await pg.waitForSelector('[data-testid="f23-name"]');
  await pg.fill('[data-testid="f23-name"]', 'Renamed project X');
  const nv = pg.locator('[data-testid="f23-newver-check"] input, [data-testid="f23-newver-check"]').first(); if (await nv.count()) await nv.click();
  await pg.click('[data-testid="f23-save"]'); await pg.waitForTimeout(1200);
  const status = (await pg.locator('body').innerText()).match(/\d+ unsaved edits?/);
  ok(!status, 'a stored rename leaves no "unsaved edit" behind' + (status ? ': ' + status[0] : ''));
  const dialogs = errors.filter(e => e.startsWith('dialog')).length;
  await reload(pg);
  ok(/Renamed project X/.test(await pg.title()) && errors.filter(e => e.startsWith('dialog')).length === dialogs, 'after a reload the name is kept, with no leave-page prompt: ' + await pg.title());
  await shot(pg, 'P1c-rename-reload');
  await openTab(pg, 'Data'); await projectMenu(pg, 'Storage, Save as and versions');
  await pg.getByTestId('f05').getByTestId('tab-saveas').click();
  await pg.fill('[data-testid="f05-sa-code"]', 'SAVEASX'); await pg.fill('[data-testid="f05-sa-name"]', 'Save as name kept');
  await pg.click('[data-testid="f05-sa-save"]'); await pg.waitForTimeout(2000);
  await reload(pg);
  ok(/SAVEASX/.test(await pg.title()) && /Save as name kept/.test(await pg.title()), 'Save as with a new code and Name opens under that Name after a reload: ' + await pg.title());

  console.log('P2-c Forensic Compare lists every saved version, Base = the baseline');
  await openCopy(pg, 'DEMO-J30');
  for (const label of ['Update 2', 'Update 3']) {
    await pg.getByTestId('version-picker-btn').click();
    await pg.getByTestId('picker-new-update').click();
    await pg.getByTestId('new-update-label').fill(label);
    await pg.getByTestId('new-update-submit').click();
    await pg.getByTestId('version-picker-btn').getByText(label, { exact: true }).waitFor();
  }
  await openTab(pg, 'Data'); await projectMenu(pg, 'Storage, Save as and versions');
  await pg.getByTestId('f05').getByTestId('tab-versions').click();
  await pg.getByTestId('f05-ver-1').getByTestId('f05-setbl-1').click();
  await pg.getByTestId('f05-bl-1').waitFor();
  await pg.keyboard.press('Escape');
  await openTab(pg, 'forensics'); await pg.locator('[role=tab]:has-text("Compare")').first().click().catch(() => {}); await pg.waitForTimeout(2500);
  const pick = (l) => pg.locator(`select[aria-label="${l}"]`).first().evaluate(e => ({ all: [...e.options].map(o => o.text.split(' · ')[0]), sel: e.options[e.selectedIndex].text.split(' · ')[0] }));
  const base = await pick('Base'), cmp = await pick('Compare');
  ok(base.all.join() === 'Update 1,Update 2,Update 3' && base.sel === 'Update 1' && cmp.sel === 'Update 3', 'Base and Compare list Update 1-3; Base = baseline Update 1, Compare = Update 3: ' + base.all.join(', ') + ' / ' + base.sel + ' vs ' + cmp.sel);
  await shot(pg, 'P2c-forensic-compare');

  console.log('P2-b / P2-d / P3 levelled-plan notice, one save status, finish milestone date');
  await openCopy(pg, 'DEMO-RIV');
  const saveSt = () => pg.locator('[data-testid="wq-save-status"]').first().innerText().catch(() => '');
  const st0 = await saveSt();
  ok(/Saved/.test(st0) && !/Not saved yet/.test(st0), 'a stored version just opened says it is saved: ' + st0);
  await openTab(pg, 'Data'); await pg.waitForSelector('[data-testid^="dur-"]');
  const dates = await pg.locator('tr:has([data-testid="dur-A30"]), tr:has(input[value="A30"])').first().innerText().catch(() => '');
  const ds = dates.match(/\d{2}[-/ ][A-Za-z0-9]{2,3}[-/ ]\d{2,4}/g) || [];
  ok(ds.length >= 2 && ds[ds.length - 2] === ds[ds.length - 1], 'the finish milestone A30 shows start = finish in the Data grid: ' + ds.join(' / '));
  const over = () => pg.locator('body').innerText().then(t => ((t.match(/OVERLOAD\s*(\d+)/) || [])[1]));
  const over0 = await over();
  await pg.keyboard.press('Control+F9'); // Level now
  await pg.waitForFunction(() => /OVERLOAD\s*0\b/.test(document.body.innerText), null, { timeout: 30000 }).catch(() => {});
  const over1 = await over();
  ok(Number(over0) > 0 && over1 === '0', 'Level now clears the overloads: ' + over0 + ' -> ' + over1);
  const d1 = pg.locator('[data-testid^="dur-"]').nth(3);
  await d1.fill(String(Number(await d1.inputValue()) + 5)); await d1.blur(); await pg.click('[data-testid="data-apply"]'); await pg.waitForTimeout(1200);
  const t2 = (await pg.locator('.toast, [role=status]').allInnerTexts()).join(' | ');
  ok(/levelled plan cleared, run Level now again/.test(t2) && Number(await over()) > 0, 'an edit after Level now says the levelled plan is cleared: ' + (t2.match(/[^|]*levelled[^|]*/) || [t2.slice(0, 120)])[0].trim());
  const banner = await pg.locator('[data-testid="unsaved-banner"]').innerText().catch(() => ''), st1 = await saveSt();
  const nOf = (t) => (t.match(/(\d+) unsaved edits?/) || [])[1];
  ok(/kept as an autosave/.test(banner) && !/lost on refresh/.test(banner) && nOf(banner) && nOf(banner) === nOf(st1), 'banner and status agree: ' + banner.replace(/\s+/g, ' ') + ' | ' + st1);
  await shot(pg, 'P2bd-level-notice-status');

  ok(!errors.filter(e => !e.startsWith('dialog')).length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (err) { console.error(err); fails++; if (SHOTS) await browser.contexts()[0]?.pages()[0]?.screenshot({ path: join(SHOTS, 'error.png') }).catch(() => {}); }
await browser.close(); srv.srv.closeAllConnections(); srv.srv.close();
console.log(fails ? `\n${fails} checks FAILED` : '\naside write browser: all passed');
process.exit(fails ? 1 : 0);
