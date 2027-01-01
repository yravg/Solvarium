import { seedReturningPlanner } from './lib/returning-planner.ts';
import { existsSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import * as E from '../src/engine/engine.js';
import { planFor, applyPlan } from '../src/io/xerPlan.ts';
import { openTab } from './nav-lib.mjs';
import { startSignedIn } from './aside-server.mjs';
import { createProjectUpdate } from './lib/project-updates.ts';

let passed = 0;
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (c) passed++; else fails++; };

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
if (!existsSync(join(DIST, 'index.html'))) {
  console.error('FAIL: no build in dist/ (run npm run build first)');
  process.exit(1);
}

const tmpDir = mkdtempSync(join(tmpdir(), 'p3-129-'));
const xerPath = join(tmpDir, 'ASIDET1_Update-5_2024-08-12.xer');
{
  const cal = E.makeCalendar('wd5', '5-day', [false, true, true, true, true, true, false], [], 8);
  const src = {
    key: 'custom', name: 'ASIDE TEST T1 Warehouse build', unit: 'd', horizon: 120, defaultCal: 'wd5',
    calendars: { wd5: cal },
    resources: [{ id: 'R1', name: 'Crane', cap: 1, color: '#3E7CB1' }],
    dataDate: 0,
    activities: [
      { id: 'A1', name: 'Start', dur: 0, preds: [], req: {}, cal: 'wd5' },
      { id: 'A2', name: 'Excavate', dur: 5, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { R1: 1 }, cal: 'wd5' },
      { id: 'A3', name: 'Pour', dur: 5, preds: [{ id: 'A2', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' },
      { id: 'A4', name: 'Steel', dur: 4, preds: [{ id: 'A1', type: 'FS', lag: 0 }], req: { R1: 1 }, cal: 'wd5' },
      { id: 'A5', name: 'Finish', dur: 0, preds: [{ id: 'A3', type: 'FS', lag: 0 }, { id: 'A4', type: 'FS', lag: 0 }], req: {}, cal: 'wd5' },
    ],
  };
  const cpm = E.solveCPM(src);
  const raw = E.toXER(src, cpm, { cpm, start: new Date(Date.UTC(2024, 6, 15)) });
  const text = applyPlan(raw, src, planFor(src, { cpm, start: '2024-07-15' }), { code: 'ASIDET1' });
  writeFileSync(xerPath, text, 'utf8');
}

const srv = await startSignedIn(Number(process.env.PORT) || 0);
const browser = await chromium.launch();
const errors = [];

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'sm_session', value: srv.session, url: srv.base }]);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('dialog', d => { errors.push('dialog: ' + d.type()); d.accept(); });

  await seedReturningPlanner(pg);
  await pg.goto(srv.base);
  await pg.waitForSelector('.gtop');
  await pg.waitForFunction(() => document.documentElement.dataset.store === 'remote', null, { timeout: 15000 });
  await pg.locator('button:text-is("Skip onboarding")').click({ timeout: 3000 }).catch(() => {});

  const openCopy = async (key) => {
    await openTab(pg, 'Projects');
    if (!(await pg.locator('[data-testid="catalog-card-' + key + '"]').count())) await pg.click('[data-testid="sub-home"]').catch(() => {});
    await pg.waitForSelector('[data-testid="catalog-card-' + key + '"]', { timeout: 30000 });
    await pg.click('[data-testid="catalog-card-' + key + '"]');
    await pg.locator('button:text-is("Discard")').click({ timeout: 2500 }).catch(() => {});
    await pg.click('button:text-is("Just open")');
    await pg.waitForSelector('[data-testid="version-picker"]');
  };

  console.log('1. TF column vs bar colour after levelling');
  await openCopy('DEMO-RIV');
  await openTab(pg, 'Gantt');
  await pg.waitForSelector('[data-gt-table="1"][data-aid]');
  await pg.keyboard.press('Control+F9');
  await pg.waitForFunction(() => /OVERLOAD\s*0\b/.test(document.body.innerText), null, { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(800);
  const tfCheck = await pg.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-gt-table="1"][data-aid]')];
    let checked = 0;
    const mismatches = [];
    for (const row of rows) {
      const idEl = row.querySelector('[data-ckey="id"]');
      const tfEl = row.querySelector('[data-testid="gt-cell-tf"]');
      if (!idEl || !tfEl) continue;
      checked++;
      const idCol = getComputedStyle(idEl).color;
      const tfCol = getComputedStyle(tfEl).color;
      const isCritId = idCol.includes('194, 65, 12') || idCol.includes('180, 69, 31') || idCol.includes('220, 38, 38');
      const isCritTf = tfCol.includes('194, 65, 12') || tfCol.includes('180, 69, 31') || tfCol.includes('220, 38, 38');
      const tfText = tfEl.textContent.trim();
      if (!tfText.startsWith('-') && isCritId !== isCritTf) {
        mismatches.push({ aid: row.dataset.aid, tfText, idCol, tfCol });
      }
    }
    return { checked, mismatches };
  });
  ok(tfCheck.checked > 0 && tfCheck.mismatches.length === 0, `TF column colour matches bar/ID criticality across ${tfCheck.checked} rows (mismatches: ${JSON.stringify(tfCheck.mismatches)})`);

  console.log('2. Health counts consistent across Dashboard, SolvaHealth, Export dialog, and Narrative');
  await openTab(pg, 'Dashboard');
  await pg.waitForSelector('[data-testid="dash-health"]');
  const runBtn = pg.locator('[data-testid="dash-health"] button:has-text("Run checks"), button:has-text("Run checks")').first();
  if (await runBtn.count()) { await runBtn.click(); await pg.waitForTimeout(600); }
  const dashText = await pg.locator('[data-testid="dash-health"]').innerText();
  const dashCardText = await pg.locator('.dash-cards, [data-testid="dash-cards"], .kpi-grid').first().innerText().catch(() => '');
  const dashMatch = dashText.match(/(\d+)\/(\d+)\s+pass(?:\s*·\s*(\d+)\s*N\/A)?/i);

  await openTab(pg, 'assurance');
  await pg.locator('[role=tab]:has-text("Quality"), [role=tab]:has-text("DCMA"), [data-testid="sub-quality"]').first().click().catch(() => {});
  await pg.waitForSelector('[data-testid="dcma-ribbon"]', { timeout: 10000 });
  const qCounts = await pg.evaluate(() => ({
    pass: document.querySelectorAll('[data-testid="dcma-ribbon"] .anq-num.pass').length,
    fail: document.querySelectorAll('[data-testid="dcma-ribbon"] .anq-num.fail').length,
    na: document.querySelectorAll('[data-testid="dcma-ribbon"] .anq-num.nc').length,
  }));

  const openExportP6 = async () => {
    await openTab(pg, 'Gantt');
    await pg.waitForSelector('[data-testid="export-toggle"]', { timeout: 10000 });
    await pg.click('[data-testid="export-toggle"]');
    await pg.waitForSelector('[data-testid="export-xer"]', { timeout: 10000 });
    await pg.click('[data-testid="export-xer"]');
    await pg.waitForSelector('[data-testid="xer-export-dcma"]', { timeout: 15000 });
  };

  await openExportP6();
  const expDcma = await pg.locator('[data-testid="xer-export-dcma"]').innerText();
  const expMatch = expDcma.match(/(\d+)\s*\/\s*(\d+)/);
  await pg.click('[data-testid="xer-export-cancel"]');

  await openTab(pg, 'reports');
  await pg.getByTestId('rpt-tab-narrative').click();
  const narrative = pg.getByTestId('narrative');
  await narrative.getByText(/DCMA checks pass/i).waitFor();
  const narText = await narrative.innerText();
  const narMatch = narText.match(/(\d+)\s+of\s+(\d+)\s+DCMA\s+checks\s+pass/i);

  ok(!!dashMatch && !!expMatch && dashMatch[1] === expMatch[1] && dashMatch[2] === expMatch[2], `Dashboard (${dashMatch ? dashMatch[0] : dashText.slice(0, 60)}) matches Export P6 dialog (${expMatch ? expMatch[0] : expDcma})`);
  ok(!!expMatch && String(qCounts.pass) === expMatch[1], `SolvaHealth (${qCounts.pass} pass, ${qCounts.fail} fail, ${qCounts.na} N/A) matches Export P6 dialog (${expMatch ? expMatch[0] : 'n/a'})`);
  ok(!!narMatch && !!expMatch && narMatch[1] === expMatch[1] && narMatch[2] === expMatch[2], `Narrative (${narMatch ? narMatch[0] : 'not found'}) matches Export P6 dialog (${expMatch ? expMatch[0] : 'n/a'})`);

  console.log('4. P6 export dialog does not claim "no baseline dates" when a baseline is set');
  await createProjectUpdate(pg, 2);
  await openTab(pg, 'Data');
  await pg.click('[data-testid="rb-m-project"]');
  await pg.click('text=Storage, Save as and versions');
  const storage = pg.getByTestId('ws-win-F05');
  if (await storage.getAttribute('data-mode') !== 'max') await storage.getByTestId('ws-max-F05').click();
  const baseline = storage.getByTestId('f05-versions').getByTestId('f05-setbl-1');
  await baseline.click();
  await storage.getByTestId('f05-bl-1').waitFor();
  const activeVersion = storage.getByTestId('f05-state-2');
  await activeVersion.filter({ hasText: /^Draft$/ }).waitFor();
  await storage.getByTestId('f05-save').click();
  await activeVersion.filter({ hasText: /^Saved$/ }).waitFor();
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(300);

  await openExportP6();
  const expNaText = (await pg.locator('[data-testid="xer-export-dcma-na"]').allInnerTexts()).join(' ');
  ok(!/no baseline dates/i.test(expNaText), `P6 export dialog does not claim "no baseline dates" with baseline set (N/A text: ${expNaText || 'none'})`);
  await pg.click('[data-testid="xer-export-cancel"]');

  console.log('3 & 5. XER import uses actual project name and popup closes on navigation to Setup');
  const fileInput = pg.locator('[data-testid="import-input"]').first();
  await fileInput.setInputFiles(xerPath);
  await pg.waitForSelector('[data-testid="import-preview-confirm"]', { timeout: 15000 });
  await pg.click('[data-testid="import-preview-confirm"]');
  await pg.waitForSelector('[data-testid="import-panel"]', { timeout: 15000 });
  const headerText = await pg.locator('.gtop').first().innerText();
  const docTitle = await pg.title();
  const dashTitle = await (async () => {
    await pg.waitForTimeout(300);
    return pg.locator('[data-testid="switcher"], .gtop').first().innerText();
  })();
  ok(headerText.includes('ASIDE TEST T1 Warehouse build') || docTitle.includes('ASIDE TEST T1 Warehouse build') || dashTitle.includes('ASIDE TEST T1 Warehouse build'), `XER import shows actual project name, not code ASIDET1 (title: ${docTitle}, switcher: ${dashTitle.slice(0, 80).replace(/\s+/g, ' ')})`);

  await openTab(pg, 'timecost');
  await pg.waitForTimeout(400);
  const setInSetup = pg.locator('[data-testid="set-in-setup"]').first();
  if (await setInSetup.count()) { await setInSetup.click(); await pg.waitForSelector('[data-testid="tc-save"]'); }
  const panelCount = await pg.locator('[data-testid="import-panel"]').count();
  ok(panelCount === 0, `XER import panel closed after navigating to Setup (count: ${panelCount})`);

  const saveUnblocked = await pg.evaluate(() => {
    const btn = document.querySelector('[data-testid="tc-save"]');
    if (!btn) return { found: false };
    btn.scrollIntoView({ block: 'center' });
    const r = btn.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { found: true, hitOk: !!hit && (hit === btn || btn.contains(hit)), hitTag: hit ? hit.tagName + '.' + hit.className : null };
  });
  ok(!saveUnblocked.found || saveUnblocked.hitOk, `Setup Save button is not covered by any sticky popup (${JSON.stringify(saveUnblocked)})`);

  ok(errors.length === 0, `0 page errors (${errors.length ? errors.join('; ') : 'clean'})`);
} catch (err) {
  console.error(err);
  fails++;
} finally {
  await browser.close();
  srv.srv.closeAllConnections();
  srv.srv.close();
  rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`\nBrowser summary: ${passed} passed, ${fails} failed`);
if (fails > 0) process.exit(1);
