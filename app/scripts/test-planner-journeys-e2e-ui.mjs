// Track 8: five real planner journeys in Simple + Full at 1440x900 and 390x844.
// Uses Aside.app Chromium. Builds vite preview if dist is missing.
// Usage: node scripts/test-planner-journeys-e2e-ui.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createServer, request } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const REPO = path.resolve(APP_DIR, '..');
const SERVER_BIN = path.join(REPO, 'engine-rs/target/release/solvarium-server');
const { chromium } = createRequire(path.join(APP_DIR, 'package.json'))('playwright');

const nativeGantt = process.argv.includes('--native-gantt');
const PORT = nativeGantt ? 33217 : 33211;
const BASE = `http://127.0.0.1:${PORT}`;
const ASIDE_BIN = '/Users/ricodmarlon/Applications/Aside.app/Contents/MacOS/Aside';
const XER_PATH = path.join(APP_DIR, 'public/uploads/demo-files/solvarium-p6/solvarium-hospital-fitout.xer');
const VIEWPORTS = [
  { w: 1440, h: 900, primary: true, tag: '1440x900' },
  { w: 390, h: 844, primary: false, tag: '390x844' },
];

const MSP_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Project xmlns="http://schemas.microsoft.com/project">
  <SaveVersion>14</SaveVersion>
  <Name>Clean-room MSP demo</Name>
  <StartDate>2026-06-15T08:00:00</StartDate>
  <MinutesPerDay>480</MinutesPerDay>
  <CalendarUID>1</CalendarUID>
  <Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar></Calendar></Calendars>
  <Tasks>
    <Task><UID>0</UID><ID>0</ID><Name>Root</Name><Summary>1</Summary><OutlineLevel>0</OutlineLevel></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Foundations</Name><Duration>PT40H0M0S</Duration><OutlineLevel>1</OutlineLevel><WBS>1</WBS></Task>
    <Task><UID>2</UID><ID>2</ID><Name>Structure</Name><Duration>PT80H0M0S</Duration><OutlineLevel>1</OutlineLevel><WBS>2</WBS>
      <PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag></PredecessorLink>
    </Task>
    <Task><UID>3</UID><ID>3</ID><Name>Handover MS</Name><Milestone>1</Milestone><Duration>PT0H0M0S</Duration><OutlineLevel>1</OutlineLevel><WBS>3</WBS>
      <PredecessorLink><PredecessorUID>2</PredecessorUID><Type>0</Type><LinkLag>960</LinkLag></PredecessorLink>
    </Task>
  </Tasks>
</Project>`;

function resolveExecutable() {
  if (process.env.CHROME) return process.env.CHROME;
  if (process.env.PW_EXE) return process.env.PW_EXE;
  if (fs.existsSync(ASIDE_BIN)) return ASIDE_BIN;
  return undefined;
}

{
  const built = spawnSync(process.execPath, [path.join(APP_DIR, 'node_modules/vite/bin/vite.js'), 'build'], {
    cwd: APP_DIR,
    stdio: 'inherit',
  });
  assert.equal(built.status, 0, 'vite build must succeed before preview E2E');
}

const vite = spawn(
  process.execPath,
  [path.join(APP_DIR, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
  { cwd: APP_DIR, stdio: ['ignore', 'pipe', 'pipe'] },
);

async function waitReady(timeoutMs = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Vite preview server did not start');
}

async function assertNoOverflowAndNoOverlap(page, label, selectors = []) {
  const metrics = await page.evaluate((sels) => {
    const over = document.documentElement.scrollWidth - window.innerWidth;
    const rk = document.querySelector('.rk, [data-testid="simple-real"]');
    const rkOver = rk ? rk.scrollWidth - rk.clientWidth : 0;
    const rects = [];
    for (const sel of sels) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) rects.push({ sel, x: r.x, y: r.y, w: r.width, h: r.height });
    }
    const overlaps = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 2 && oy > 2) overlaps.push(`${a.sel} overlaps ${b.sel} (${Math.round(ox)}x${Math.round(oy)})`);
      }
    }
    return { over, rkOver, innerW: window.innerWidth, overlaps };
  }, selectors);
  assert.ok(metrics.over <= 2, `${label}: horizontal document overflow ${metrics.over}px (innerW=${metrics.innerW})`);
  assert.ok(metrics.rkOver <= 2, `${label}: shell overflow ${metrics.rkOver}px (innerW=${metrics.innerW})`);
  assert.equal(metrics.overlaps.length, 0, `${label}: overlaps: ${metrics.overlaps.join('; ')}`);
}

async function dismissOverlays(page) {
  await clickIf(page, '[data-testid="planner-welcome-dismiss"]', 1500);
  await clickIf(page, '[data-testid="planner-checklist-min"]', 1500);
  await page.evaluate(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('solv.plannerOnboarding.v1') || '{}');
      raw.welcomeDismissed = true;
      raw.checklistOpen = false;
      raw.checklistMinimized = true;
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify(raw));
    } catch {}
  });
}

async function enterSimple(page) {
  const root = page.locator('[data-testid="simple-real"]');
  if (await root.isVisible().catch(() => false)) return;
  const sw = page.locator('[data-testid="simple-switch-simple"], button:has-text("Simple")').first();
  if (await sw.isVisible().catch(() => false)) await sw.click();
  else await page.keyboard.press('Control+Shift+M');
  await root.waitFor({ state: 'visible', timeout: 20000 });
}

async function waitF23Fields(page, tag, { code, name }) {
  await page.waitForFunction((want) => {
    const nameEl = document.querySelector('[data-testid="f23-name"]');
    const codeEl = document.querySelector('[data-testid="f23-code"]');
    return !!(nameEl && 'value' in nameEl && String(nameEl.value).includes(want.name)
      && codeEl && 'value' in codeEl && String(codeEl.value) === want.code);
  }, { name, code }, { timeout: 25000 });
  assert.equal(await page.locator('[data-testid="f23-code"]').inputValue(), code, `${tag} F23 saved code`);
}

async function exerciseF23Create(page, tag, { code, name, label = 'v1', store, waitStore = !!store } = {}) {
  if (waitStore && store) {
    await page.waitForFunction((mode) => document.documentElement.dataset.store === mode, store, { timeout: 20000 });
  }
  await dismissOverlays(page);
  await page.locator('[data-testid="f23"]').waitFor({ state: 'visible', timeout: 25000 });
  const newTab = page.locator('[data-testid="tab-new"]');
  if (await newTab.isVisible().catch(() => false)) await newTab.click();
  await page.locator('[data-testid="f23-new-code"]').waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('[data-testid="f23-new-code"]').fill(code);
  const nameField = page.locator('[data-testid="f23-new-name"]');
  if (await nameField.isVisible().catch(() => false)) await nameField.fill(name);
  const labelField = page.locator('[data-testid="f23-new-label"]');
  if (await labelField.isVisible().catch(() => false)) await labelField.fill(label);
  await page.locator('[data-testid="f23-new-next"]').click();
  const createBtn = page.locator('[data-testid="f23-create"]');
  await createBtn.waitFor({ state: 'visible', timeout: 8000 });
  assert.equal(await createBtn.isDisabled(), false, `${tag} f23-create enabled`);
  await createBtn.click();
  await waitF23Fields(page, `${tag} after create`, { code, name });
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
  if (store) {
    await page.waitForFunction((mode) => document.documentElement.dataset.store === mode, store, { timeout: 20000 });
  }
  await dismissOverlays(page);
  await page.locator('[data-testid="f23"]').waitFor({ state: 'visible', timeout: 25000 });
  await waitF23Fields(page, `${tag} reload`, { code, name });
  await assertNoOverflowAndNoOverlap(page, `${tag} F23`, [
    '[data-testid="f23-name"]',
    '[data-testid="f23-code"]',
  ]);
}

async function clickIf(page, sel, timeout = 4000) {
  const loc = page.locator(sel).first();
  if (await loc.isVisible({ timeout }).catch(() => false)) {
    await loc.click();
    return true;
  }
  return false;
}

async function liveActs(page) {
  return page.evaluate(() => {
    const app = window.__wsApp;
    const fromApp = (app && app.project && app.project.activities) || [];
    if (fromApp.length) {
      return fromApp.map((a) => ({
        id: a.id,
        name: a.name,
        dur: a.dur,
        milestone: !!a.milestone,
        wbs: a.wbs,
        preds: (a.preds || []).map((p) => ({ id: p.id, type: p.type || 'FS', lag: p.lag || 0 })),
      }));
    }
    return [...document.querySelectorAll('[data-testid^="smw-row-"]')].map((tr) => {
      const id = (tr.getAttribute('data-testid') || '').replace('smw-row-', '');
      const tds = [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim());
      return {
        id,
        name: tds[1] || '',
        dur: Number(tds[2]) || 0,
        milestone: (Number(tds[2]) || 0) === 0,
        wbs: '',
        preds: [],
      };
    });
  });
}

async function setPreds(page, actId, text) {
  const row = page.locator(`[data-testid="smw-row-${actId}"]`);
  if (!(await row.isVisible().catch(() => false))) return;
  await row.locator('td').nth(7).dblclick().catch(() => {});
  await page.waitForTimeout(200);
  const inp = page.locator(`[data-testid="smw-edit-${actId}-preds"]`);
  if (await inp.isVisible().catch(() => false)) {
    await inp.fill(text);
    await inp.press('Enter');
    await page.waitForTimeout(200);
  }
}

async function runViewport(browser, vp, report) {
  const tag = `[${vp.tag}]`;
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => report.pageErrors.push(`${tag} ${e}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const txt = m.text();
    if (!txt.includes('favicon.ico') && !txt.includes('401') && !txt.includes('Failed to load resource')) {
      report.consoleErrors.push(`${tag} ${txt}`);
    }
  });

  // Journey 1 — first run + new project from scratch
  await page.goto(`${BASE}/demo`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(800);
  const welcome = page.locator('[data-testid="planner-welcome"]');
  if (await welcome.isVisible().catch(() => false)) {
    await page.locator('[data-testid="planner-role-new"]').click();
    await page.waitForTimeout(400);
  }
  await dismissOverlays(page);
  await enterSimple(page);
  if (nativeGantt && !(await page.getByTestId('smw-new-btn').isVisible())) {
    await page.getByRole('button', { name: /Project tools/ }).click();
  }
  await assertNoOverflowAndNoOverlap(page, `${tag} J1 welcome/simple`, [
    '[data-testid="smw-new-btn"]',
    '[data-testid="smw-f9-btn"], [data-testid="smw-import-btn"]',
  ]);

  await page.locator('[data-testid="smw-new-btn"]').click();
  await page.locator('[data-testid="smw-plan-wizard"]').waitFor({ state: 'visible', timeout: 10000 });
  const wizName = page.locator('[data-testid="smw-wiz-name"]');
  if (await wizName.isVisible().catch(() => false)) await wizName.fill('Journey Scratch ' + vp.tag);
  const cal = page.locator('[data-testid="smw-cal-picker"]').first();
  if (await cal.isVisible().catch(() => false)) await cal.selectOption('wd5');
  await dismissOverlays(page);
  await page.locator('[data-testid="smw-wizard-lock-bl"]').click({ force: true });
  await page.waitForTimeout(800);
  if (nativeGantt) {
    const id = key => page.getByTestId(key);
    const row = id('gt-row-A1010');
    await row.waitFor();
    await id('gt-ms-M1000').waitFor();
    assert.match(await id('smw-baseline-btn').innerText(), /Active/);
    const finish = row.getByTestId('gt-cell-fd');
    const duration = row.getByTestId('gt-cell-dur');
    const before = await finish.innerText();
    const beforeLabel = await id('gt-bar-A1010').getAttribute('aria-label');
    assert.match(beforeLabel, /ES\/EF/);
    assert.equal(await duration.innerText(), '5wd');
    await duration.dblclick();
    await id('f01-dur').fill('8');
    await id('f01-ok').click();
    await duration.filter({ hasText: '8wd' }).waitFor();
    await finish.filter({ hasNotText: before }).waitFor();
    const after = await finish.innerText();
    assert.ok(after && (await id('gt-bar-A1010').getAttribute('aria-label')).includes(after));
    await id('smw-undo-btn').click();
    await finish.filter({ hasText: before }).waitFor();
    assert.equal(await id('gt-bar-A1010').getAttribute('aria-label'), beforeLabel);
    await id('calc-profile-f9').click();
    await id('smw-health-crit').filter({ hasText: /[1-9]/ }).waitFor();
    assert.equal(await finish.innerText(), before);
    console.log(tag, 'baseline, activity edit, Undo and F9', before, after, await finish.innerText());
    report.checks++;
    await ctx.close();
    return;
  }
  const row0 = page.locator('[data-testid^="smw-row-"]').first();
  if (!(await row0.isVisible({ timeout: 8000 }).catch(() => false))) {
    await page.locator('[data-testid="smw-tab-home"]').click();
    await page.waitForTimeout(250);
    if (await page.locator('[data-testid="smw-bp-open-epci-ti"]').isVisible().catch(() => false)) {
      await page.locator('[data-testid="smw-bp-open-epci-ti"]').click();
      await page.waitForTimeout(500);
    }
  }
  await page.locator('[data-testid="smw-add-act"]').waitFor({ state: 'visible', timeout: 12000 });

  await page.locator('[data-testid="smw-add-wbs"]').click({ force: true });
  await page.waitForTimeout(120);
  await page.locator('[data-testid="smw-add-mile"]').click({ force: true });
  await page.waitForTimeout(120);
  for (let i = 0; i < 20; i++) {
    await page.locator('[data-testid="smw-add-act"]').click({ force: true });
    if (i % 5 === 4) await page.waitForTimeout(80);
  }
  await page.waitForTimeout(400);
  let acts = await liveActs(page);
  assert.ok(acts.length >= 20, `${tag} J1 expected >=20 activities, got ${acts.length}`);
  assert.ok(acts.some((a) => a.dur === 0 || a.milestone), `${tag} J1 milestone present`);
  const wbsRows = await page.locator('tr.wbs').count();
  const wbsFromActs = new Set(acts.map((a) => a.wbs).filter(Boolean)).size;
  assert.ok(wbsRows >= 1 || wbsFromActs >= 2, `${tag} J1 WBS sections (rows=${wbsRows} fields=${wbsFromActs})`);

  const last = acts[acts.length - 1];
  const prev = acts[acts.length - 2];
  const prev3 = acts[acts.length - 4] || acts[0];
  if (last && prev && prev3) {
    const editSel = `[data-testid="smw-edit-${last.id}-preds"]`;
    const row = page.locator(`[data-testid="smw-row-${last.id}"]`);
    if (await row.isVisible().catch(() => false)) {
      await row.locator('td').nth(7).dblclick().catch(() => {});
      await page.waitForTimeout(200);
      const inp = page.locator(editSel);
      if (await inp.isVisible().catch(() => false)) {
        await inp.fill(`${prev.id}:SS+2, ${prev3.id}FF-1`);
        await inp.press('Enter');
        await page.waitForTimeout(250);
      } else {
        await setPreds(page, last.id, `${prev.id}:SS+2, ${prev3.id}:FF-1`);
      }
    }
  }
  await page.locator('[data-testid="smw-f9-btn"]').click();
  await page.waitForTimeout(500);
  const crit = Number((await page.locator('[data-testid="smw-health-crit"]').innerText().catch(() => '0')).replace(/[^\d]/g, '')) || 0;
  assert.ok(crit >= 1, `${tag} J1 critical path count visible (${crit})`);
  await page.locator('[data-testid="smw-snapshot-btn"]').click();
  await page.waitForTimeout(250);
  const nBefore = acts.length;
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(900);
  await enterSimple(page);
  await page.locator('[data-testid="smw-tab-home"]').click().catch(() => {});
  const restore = page.locator('[data-testid^="smw-snapshot-restore"]').first();
  if (await restore.isVisible().catch(() => false)) {
    await restore.click();
    await page.waitForTimeout(400);
  }
  acts = await liveActs(page);
  assert.ok(acts.length >= Math.min(20, nBefore), `${tag} J1 reload kept activities (${acts.length})`);
  report.checks++;

  // Journey 2 — import XER + MSP XML, DCMA, fix logic, F9, export
  const xerBuf = fs.readFileSync(XER_PATH);
  await page.locator('[data-testid="smw-import-input"]').setInputFiles({
    name: 'solvarium-hospital-fitout.xer',
    mimeType: 'text/plain',
    buffer: xerBuf,
  });
  await page.waitForTimeout(1500);
  const afterXer = await liveActs(page);
  assert.ok(afterXer.length >= 5, `${tag} J2 XER import loaded activities (${afterXer.length})`);
  const panel = page.locator('[data-testid="import-panel"], [data-testid="import-summary-counts"]');
  if (await panel.first().isVisible().catch(() => false)) {
    const txt = await panel.first().innerText();
    assert.ok(/activit|task|imported|count/i.test(txt), `${tag} J2 import summary readable`);
  }
  await page.locator('[data-testid="smw-import-input"]').setInputFiles({
    name: 'clean-room-msp.xml',
    mimeType: 'text/xml',
    buffer: Buffer.from(MSP_XML, 'utf8'),
  });
  await page.waitForTimeout(1500);
  await clickIf(page, '[data-testid="smw-tab-plus"]');
  await clickIf(page, '[data-testid="smw-open-tab-checks"]');
  await page.waitForTimeout(400);
  const dcma = page.locator('[data-testid="smw-checks-tab"], [data-testid^="smw-dcma-row-"]');
  assert.ok(await dcma.first().isVisible().catch(() => false), `${tag} J2 DCMA/checks visible`);
  const j2acts = await liveActs(page);
  if (j2acts.length >= 3) {
    await setPreds(page, j2acts[j2acts.length - 1].id, `${j2acts[0].id}:FS+0`);
  }
  await clickIf(page, '[data-testid="smw-f9-btn"]');
  await page.waitForTimeout(400);
  await clickIf(page, '[data-testid="smw-tab-plus"]');
  await clickIf(page, '[data-testid="smw-open-tab-reports"]');
  await page.waitForTimeout(300);
  const exportOk = await clickIf(page, '[data-testid="smw-export-xer"]') || await clickIf(page, '[data-testid="smw-export-xml"]');
  assert.ok(exportOk, `${tag} J2 export control present`);
  await assertNoOverflowAndNoOverlap(page, `${tag} J2 import/health`, [
    '[data-testid="smw-import-btn"]',
    '[data-testid="smw-health-crit"]',
  ]);
  report.checks++;

  // Journey 3 — weekly update
  await page.locator('[data-testid="smw-tab-home"]').click();
  await page.waitForTimeout(200);
  if (await page.locator('[data-testid="smw-bp-open-epci-ti"]').isVisible().catch(() => false)) {
    await page.locator('[data-testid="smw-bp-open-epci-ti"]').click();
    await page.waitForTimeout(400);
  }
  await page.locator('[data-testid="smw-workflows-menu"]').click();
  await page.locator('[data-testid="smw-wf-jump-wf-prog"]').click();
  await page.locator('[data-testid="smw-dd-plus7"]').waitFor({ state: 'visible', timeout: 12000 });
  await page.locator('[data-testid="smw-set-bl-btn"]').click().catch(() => {});
  await clickIf(page, '[data-testid="smw-baseline-btn"]');
  await clickIf(page, '[data-testid="smw-set-bl-btn"]');
  const ddBefore = await page.locator('[data-testid="smw-dd-current"]').innerText().catch(() => '');
  await page.locator('[data-testid="smw-dd-plus7"]').click();
  await page.waitForTimeout(250);
  const ddAfter = await page.locator('[data-testid="smw-dd-current"]').innerText().catch(() => '');
  assert.ok(ddBefore !== ddAfter, `${tag} J3 data date +7d`);
  await clickIf(page, '[data-testid="smw-mark-ontrack"]');
  const pctInputs = page.locator('[data-testid="smw-progress-table"] input[type="number"]');
  const nPct = await pctInputs.count();
  for (let i = 0; i < Math.min(5, nPct); i++) {
    await pctInputs.nth(i).fill('40');
  }
  await page.locator('[data-testid="smw-progress-apply"]').click();
  await page.waitForTimeout(300);
  await clickIf(page, '[data-testid="smw-f9-btn"]');
  await page.locator('[data-testid="smw-tab-lookahead"]').click();
  await page.locator('[data-testid="smw-la-3w"]').click();
  await page.waitForTimeout(150);
  await clickIf(page, '[data-testid="smw-lookahead-print"]');
  await clickIf(page, '[data-testid="smw-lookahead-copy"]');
  await assertNoOverflowAndNoOverlap(page, `${tag} J3 weekly`, [
    '[data-testid="smw-dd-plus7"]',
    '[data-testid="smw-progress-apply"]',
  ]);
  report.checks++;

  // Journey 4 — what-if / recovery
  await page.locator('[data-testid="smw-workflows-menu"]').click();
  await page.locator('[data-testid="smw-wf-jump-wf-whatif"]').click();
  await page.locator('[data-testid="smw-whatif-lab"]').waitFor({ state: 'visible', timeout: 12000 });
  await clickIf(page, '[data-testid="smw-lever-crash"]');
  await page.waitForTimeout(200);
  await page.locator('[data-testid="smw-tab-scenarios"]').click();
  await page.locator('[data-testid="scn-create-btn"]').waitFor({ state: 'visible', timeout: 8000 });
  await page.locator('[data-testid="scn-new-name"]').fill('Delay recovery ' + vp.tag);
  await page.locator('[data-testid="scn-create-btn"]').click();
  await page.waitForTimeout(300);
  await page.locator('[data-testid="smw-tab-tia"]').click();
  await page.waitForTimeout(250);
  await clickIf(page, '[data-testid="smw-tia-keep"]');
  await page.locator('[data-testid="smw-tab-matrix"]').click().catch(() => {});
  await page.waitForTimeout(200);
  await page.locator('[data-testid="smw-tab-scenarios"]').click();
  const promote = page.locator('[data-testid^="scn-promote-"]').first();
  if (await promote.isVisible().catch(() => false)) {
    await promote.click();
    await page.waitForTimeout(250);
    await clickIf(page, '[data-testid="scn-promote-live-btn"]');
    await page.waitForTimeout(250);
  }
  await clickIf(page, '[data-testid="smw-undo-btn"]');
  await assertNoOverflowAndNoOverlap(page, `${tag} J4 what-if`, [
    '[data-testid="smw-tab-scenarios"]',
    '[data-testid="scn-create-btn"]',
  ]);
  report.checks++;

  // Journey 5 — AI playbook apply + rollback that block
  await dismissOverlays(page);
  const chatPane = page.locator('[data-testid="smw-chat-pane"]');
  if (!(await chatPane.isVisible().catch(() => false))) {
    const deskChat = page.locator('[data-testid="desk-chat"]');
    if ((await deskChat.getAttribute('aria-pressed').catch(() => '')) !== 'true') {
      await deskChat.click({ force: true }).catch(() => {});
    }
    await clickIf(page, '[data-testid="smw-chat-expand"]');
  }
  await chatPane.waitFor({ state: 'visible', timeout: 12000 });
  const pbLogic = page.locator('[data-testid="smw-pb-logic"]');
  if (!(await pbLogic.isVisible().catch(() => false))) {
    await page.locator('[data-testid="smw-playbooks"]').scrollIntoViewIfNeeded().catch(() => {});
    await pbLogic.scrollIntoViewIfNeeded().catch(() => {});
  }
  if (!(await pbLogic.isVisible().catch(() => false))) {
    const toolsBtn = page.locator('[data-testid="smw-chat-pane"] .smw-tools button').first();
    await toolsBtn.click().catch(() => {});
    await page.waitForTimeout(200);
    await clickIf(page, '[data-testid="smw-tools-pb-logic"]');
  } else {
    await pbLogic.click();
  }
  await page.waitForTimeout(800);
  const applyBtn = page.locator('[data-testid="smw-prop-apply"]').first();
  if (await applyBtn.isVisible({ timeout: 8000 }).catch(() => false)) {
    await applyBtn.click();
    await page.waitForTimeout(400);
    const undoBtn = page.locator('[data-testid="smw-prop-undo"]').first();
    assert.ok(await undoBtn.isVisible().catch(() => false), `${tag} J5 undo of that block visible`);
    await undoBtn.click();
    await page.waitForTimeout(300);
  } else {
    const send = page.locator('[data-testid="smw-chat-send"]');
    const box = page.locator('[data-testid="smw-chat-input"], [data-testid="smw-chat-pane"] textarea, [data-testid="smw-chat-pane"] [contenteditable="true"]').first();
    if (await box.isVisible().catch(() => false)) {
      await box.fill('Find the critical path and propose a logic fix');
      if (await send.isVisible().catch(() => false)) await send.click();
      await page.waitForTimeout(800);
    }
  }
  assert.ok(await pbLogic.isVisible().catch(() => false), `${tag} J5 Check & Fix Logic playbook visible`);
  await assertNoOverflowAndNoOverlap(page, `${tag} J5 chat`, [
    '[data-testid="smw-pb-logic"]',
  ]);
  report.checks++;

  if (vp.primary) {
    await page.locator('[data-testid="simple-switch-full"]').click();
    await page.waitForTimeout(700);
    await clickIf(page, '[data-testid="planner-welcome-dismiss"]');
    const addAct = page.locator('[data-testid="data-add-act"]');
    if (await addAct.isVisible({ timeout: 6000 }).catch(() => false)) {
      await addAct.click();
      await page.waitForTimeout(200);
    } else {
      await page.evaluate(() => {
        try { window.__wsApp && window.__wsApp.setState({ tab: 'data' }); } catch {}
      });
      await page.waitForTimeout(500);
      await clickIf(page, '[data-testid="data-add-act"]');
    }
    await clickIf(page, '[data-testid="data-apply"]');
    await clickIf(page, '[data-testid="calc-profile-f9"]');
    await assertNoOverflowAndNoOverlap(page, `${tag} Full mode`, [
      '[data-testid="data-apply"]',
      '[data-testid="calc-profile-f9"]',
    ]);
    report.checks++;
  }

  await page.goto(`${BASE}/demo?r=23`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(800);
  await exerciseF23Create(page, `${tag} preview`, {
    code: vp.primary ? 'JRNY1' : 'JRNY390',
    name: 'Journey F23 ' + vp.tag,
    label: 'Initial review',
  });
  report.checks++;

  await ctx.close();
}

async function startSolv(args, env, children) {
  const slot = createServer();
  await new Promise((resolve) => slot.listen(0, '127.0.0.1', resolve));
  const port = slot.address().port;
  await new Promise((resolve) => slot.close(resolve));
  const child = spawn(SERVER_BIN, args, {
    cwd: REPO,
    env: { PATH: process.env.PATH, PORT: String(port), HOST: '127.0.0.1', SCHEDMATE_SIGNUP: 'open', ...env },
    stdio: 'ignore',
  });
  children.push(child);
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error('Local server stopped');
    if (await fetch('http://127.0.0.1:' + port + '/healthz').then(() => true, () => false)) {
      return { port, pid: child.pid };
    }
    await pause(50);
  }
  throw new Error('Local server unavailable');
}

async function runF23WithLocalApi(browser, report) {
  assert.ok(fs.existsSync(SERVER_BIN), 'solvarium-server release binary must exist for F23 API proof');
  const children = [];
  const dir = await mkdtemp(path.join(tmpdir(), 'solv-f23-'));
  const database = path.join(dir, 'accounts.sqlite');
  let api;
  let front;
  const srv = createServer((req, res) => {
    const urlPath = new URL(req.url, 'http://localhost').pathname;
    const local = /^\/api\/(desktop\/|storage-targets)/.test(urlPath);
    const port = !local && (urlPath.startsWith('/api/') || urlPath.startsWith('/r/')) ? api.port : front.port;
    const upstream = request(
      { hostname: '127.0.0.1', port, path: req.url, headers: req.headers, method: req.method },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    upstream.on('error', () => res.destroy());
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const baseURL = 'http://127.0.0.1:' + srv.address().port;
  try {
    api = await startSolv([database], { APP_URL: baseURL }, children);
    front = await startSolv(['--dist', path.join(APP_DIR, 'dist')], { SCHEDMATE_DATA_DIR: dir, SCHEDMATE_FRONT_AUTH: 'accounts' }, children);
    for (const vp of VIEWPORTS) {
      const tag = `[${vp.tag} api]`;
      const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, baseURL, ignoreHTTPSErrors: true });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => report.pageErrors.push(`${tag} ${e}`));
      page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const txt = m.text();
        if (!txt.includes('favicon.ico') && !txt.includes('401') && !txt.includes('Failed to load resource')) {
          report.consoleErrors.push(`${tag} ${txt}`);
        }
      });
      await page.goto('/demo?r=23', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForTimeout(800);
      await exerciseF23Create(page, `${tag} API-less /demo`, {
        code: vp.primary ? 'APIDEMO' : 'APID390',
        name: 'API-less F23 ' + vp.tag,
        label: 'Initial review',
      });
      report.checks++;

      const email = `planner-${vp.tag.replace('x', '')}-${randomUUID().slice(0, 8)}@example.test`;
      const signup = await ctx.request.fetch('/api/auth/signup', {
        method: 'POST',
        data: { email, password: randomUUID() + 'Aa1', name: 'Planner', orgName: 'F23 Org ' + vp.tag },
      });
      assert.equal(signup.status(), 200, `${tag} signup ${signup.status()}`);
      const me = await ctx.request.fetch('/api/auth/me');
      assert.equal(me.status(), 200, `${tag} auth/me ${me.status()}`);
      const meBody = await me.json();
      const orgId = meBody && meBody.orgs && meBody.orgs[0] && meBody.orgs[0].id;
      assert.ok(orgId, `${tag} signup org`);
      await page.addInitScript((id) => { try { localStorage.setItem('airl.org.v1', String(id)); } catch {} }, orgId);
      await page.route('**/api/auth/me', async (route) => {
        await pause(4000);
        await route.continue();
      });
      await page.goto('/?r=23', { waitUntil: 'domcontentloaded', timeout: 30000 });
      const signedCode = vp.primary ? 'APIJ1' : 'API390';
      await exerciseF23Create(page, `${tag} signed-in API`, {
        code: signedCode,
        name: 'API F23 ' + vp.tag,
        label: 'Initial review',
        store: 'remote',
        waitStore: false,
      });
      const localHas = await page.evaluate((want) => {
        const raw = localStorage.getItem('airl.projects.v1');
        if (!raw) return false;
        try {
          return (JSON.parse(raw).projects || []).some((p) => p && p.code === want);
        } catch {
          return raw.includes(want);
        }
      }, signedCode);
      assert.equal(localHas, false, `${tag} no silent local fallback for ${signedCode}`);
      const idxRes = await ctx.request.fetch(`/api/orgs/${encodeURIComponent(orgId)}/records/project/index`);
      assert.equal(idxRes.status(), 200, `${tag} remote project index ${idxRes.status()}`);
      const idxBody = await idxRes.json();
      const idxData = typeof idxBody.data === 'string' ? JSON.parse(idxBody.data) : idxBody;
      const remoteHits = (idxData.projects || []).filter((p) => p && p.code === signedCode);
      assert.equal(remoteHits.length, 1, `${tag} one remote ${signedCode}, got ${remoteHits.length}`);
      report.checks++;
      await ctx.close();
    }
  } finally {
    srv.close();
    for (const child of children) {
      try { child.kill(); } catch {}
    }
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

let browser;
try {
  await waitReady();
  const exe = resolveExecutable();
  browser = await chromium.launch({
    headless: true,
    executablePath: exe,
  });
  const report = { checks: 0, pageErrors: [], consoleErrors: [] };
  for (const vp of VIEWPORTS) {
    await runViewport(browser, vp, report);
  }
  await runF23WithLocalApi(browser, report);
  assert.equal(report.pageErrors.length, 0, `page errors: ${report.pageErrors.join(' | ')}`);
  assert.equal(report.consoleErrors.length, 0, `console errors: ${report.consoleErrors.join(' | ')}`);
  if (nativeGantt) assert.equal(report.checks, 6, 'two native Gantt and four F23 checks');
  else assert.ok(report.checks >= 14, `expected journey + F23 checks at both viewports, got ${report.checks}`);
  console.log(`PASS test-planner-journeys-e2e-ui: ${nativeGantt ? 'native Gantt and F23' : 'standard'} checks=${report.checks} (1440x900 + 390x844 preview+API), 0 page errors, 0 console errors, 0 overlap, 0 overflow`);
} finally {
  if (browser) await browser.close();
  vite.kill();
}
