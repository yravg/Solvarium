// Wave 2 deep functional & UI bug-hunt Playwright suite (desktop 1440x900 & mobile 390x844):
// (a) File import/export round-trips (.xer, .sprj, .slv, MS Project XML, .xlsx, .csv)
// (b) F9 CPM scheduling, resource levelling, and optimization
// (c) Risk / Monte Carlo, Baselines/Compare (F209), WBS (F02), Resources (F06), Calendars (F03), Benchmark (F212), Settings
// (d) Old UI <-> New UI toggle switching without errors, lost state, or overlaps
// (e) App-owned Cancel/Delete dialogs (0 native browser dialogs)
// Usage: node scripts/test-wave2-bughunt-ui.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

import * as E from '../src/engine/engine.js';
import { parseXER, projectToXER } from '../src/io/xer.js';
import { encodeSlvDocument } from '../src/io/slvFormat.js';
import { writeMSPXML } from '../src/io/mspxml.js';
import { buildImportTemplate } from '../src/io/importTemplates.js';
import { readSchedule } from '../src/io/readSchedule.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(here, '../dist');
assert.ok(fs.existsSync(path.join(DIST, 'index.html')), 'app/dist/index.html must exist (run npm run build first)');

let pass = 0, fail = 0;
const failures = [];
function check(cond, label, detail = '') {
  if (cond) {
    pass++;
    console.log(`  PASS  ${label}${detail ? ' — ' + detail : ''}`);
  } else {
    fail++;
    failures.push({ label, detail });
    console.log(`  FAIL  ${label}${detail ? ' — ' + detail : ''}`);
  }
}

// ---------- (a) Generate real fixture files and verify programmatic round-trips ----------
console.log('\n=== (a) Format Export & Round-Trip Verification ===');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'solv-wave2-'));
const baseProj = E.buildConstruction();
const baseCpm = E.solveCPM(baseProj);
const fixtures = {};

// 1. XER
const xerText = projectToXER(baseProj, baseCpm, { startISO: '2026-01-05' });
{
  const fp = path.join(tmpDir, 'riverside.xer');
  fs.writeFileSync(fp, xerText, 'utf8');
  fixtures.xer = fp;
  const buf = fs.readFileSync(fp);
  const parsed = readSchedule(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'riverside.xer');
  const cpm2 = E.solveCPM(parsed.project);
  check(parsed.project.activities.length === baseProj.activities.length && cpm2.ok, 'Round-trip .xer preserves activities & CPM', `acts=${parsed.project.activities.length}, makespan=${cpm2.makespan}`);
}

// 2. SLV
{
  const slvRes = encodeSlvDocument(baseProj, { startISO: '2026-01-05' });
  const fp = path.join(tmpDir, 'riverside.slv');
  fs.writeFileSync(fp, slvRes.bytes);
  fixtures.slv = fp;
  const buf = fs.readFileSync(fp);
  const parsed = readSchedule(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'riverside.slv');
  const cpm2 = E.solveCPM(parsed.project);
  check(parsed.project.activities.length === baseProj.activities.length && cpm2.ok && cpm2.makespan === baseCpm.makespan, 'Round-trip .slv preserves activities & exact CPM', `acts=${parsed.project.activities.length}, makespan=${cpm2.makespan}`);
}

// 3. MS Project XML
{
  const xmlText = writeMSPXML(parseXER(xerText));
  const fp = path.join(tmpDir, 'riverside.xml');
  fs.writeFileSync(fp, xmlText, 'utf8');
  fixtures.mspxml = fp;
  const buf = fs.readFileSync(fp);
  const parsed = readSchedule(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'riverside.xml');
  const cpm2 = E.solveCPM(parsed.project);
  check(parsed.project.activities.length === baseProj.activities.length && cpm2.ok, 'Round-trip MS Project .xml preserves activities & CPM', `acts=${parsed.project.activities.length}, makespan=${cpm2.makespan}`);
}

// 4. Excel (.xlsx)
{
  const xlsxBytes = buildImportTemplate('schedule');
  const fp = path.join(tmpDir, 'schedule-template.xlsx');
  fs.writeFileSync(fp, xlsxBytes);
  fixtures.xlsx = fp;
  const buf = fs.readFileSync(fp);
  const parsed = readSchedule(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'schedule-template.xlsx');
  check(parsed.project.activities.length >= 3 && E.solveCPM(parsed.project).ok, 'Round-trip .xlsx template parses & solves CPM', `acts=${parsed.project.activities.length}`);
}

// 5. CSV
{
  const csvText = 'Activity ID,Activity Name,Duration,Predecessors,WBS\nT1,Site Mobilization,5,,Mobilization\nT2,Foundation Pour,10,T1,Civil\nT3,Steel Erection,8,T2,Structural\nT4,Handover,0,T3,Closeout\n';
  const fp = path.join(tmpDir, 'mini-schedule.csv');
  fs.writeFileSync(fp, csvText, 'utf8');
  fixtures.csv = fp;
  const buf = fs.readFileSync(fp);
  const parsed = readSchedule(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'mini-schedule.csv');
  const cpm2 = E.solveCPM(parsed.project);
  check(parsed.project.activities.length === 4 && cpm2.ok && cpm2.makespanWd === 23, 'Round-trip .csv parses 4 tasks & makespanWd=23', `acts=${parsed.project.activities.length}, makespanWd=${cpm2.makespanWd}, makespan=${cpm2.makespan}`);
}

// 6. Spider .sprj (real clean-room MeuPredio .sprj)
{
  const sprjSrc = path.resolve(here, '../public/uploads/solvarium-demo/meupredio/MeuPredio2022-07.1000.sprj');
  const buf = fs.readFileSync(sprjSrc);
  fixtures.sprj = sprjSrc;
  const parsed = readSchedule(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'MeuPredio2022-07.1000.sprj');
  const cpm2 = E.solveCPM(parsed.project);
  check(parsed.project.activities.length >= 10 && cpm2.ok, 'Round-trip Spider .sprj reads & solves CPM cleanly', `acts=${parsed.project.activities.length}, makespan=${cpm2.makespan}`);
}

// ---------- Serve built app/dist on 127.0.0.1:0 ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.wasm': 'application/wasm',
};

const srv = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath.startsWith('/api/')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (urlPath === '/api/auth/me') return res.end(JSON.stringify({ signedIn: false }));
    return res.end(JSON.stringify({ ok: true }));
  }
  const rel = urlPath === '/' || urlPath === '/demo' ? '/index.html' : urlPath;
  let full = path.join(DIST, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) full = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}`;

async function auditLayout(page, label, vpLabel) {
  const m = await page.evaluate(() => {
    const vw = window.innerWidth;
    const docOverflow = document.documentElement.scrollWidth - vw;
    const vis = (el) => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    };
    const hasScrollAncestor = (node) => {
      for (let cur = node; cur && cur !== document.body; cur = cur.parentElement) {
        const cs = getComputedStyle(cur);
        if (['auto', 'scroll'].includes(cs.overflowX) && cur.scrollWidth > cur.clientWidth + 2) return true;
      }
      return false;
    };
    const containers = [...document.querySelectorAll('.gtop .gt-row, .gtop .gt-tabs, .wf-bar-nav, .cs-status-strip, .gt-toolbar, .s-titlebar, .ws-win .ws-head, .p6w2-bar, [role="toolbar"]')].filter(vis);
    const overlaps = [];
    const clipped = [];
    for (const c of containers) {
      const scrollable = hasScrollAncestor(c);
      const items = [...c.querySelectorAll('button, a, input, select, [role="tab"]')].filter(el => {
        if (!vis(el)) return false;
        if (el.closest('.pop, .export-menu, .wq-cm, .cps-drop, .hdr-layout-pop, .smw-choices')) return false;
        const p = el.parentElement?.closest('button, a, [role="tab"]');
        return !p || !c.contains(p);
      });
      const rects = items.map(el => ({
        id: el.getAttribute('data-testid') || el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 22) || el.tagName,
        r: el.getBoundingClientRect(),
        el,
      }));
      for (let i = 0; i < rects.length; i++) {
        const a = rects[i];
        if (!scrollable && a.r.right > vw + 2) {
          clipped.push({ id: a.id, left: Math.round(a.r.left), right: Math.round(a.r.right), vw });
        }
        for (let j = i + 1; j < rects.length; j++) {
          const b = rects[j];
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
          const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
          const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
          if (ox > 2 && oy > 2 && ox * oy > 12) {
            overlaps.push({ a: a.id, b: b.id, ox: Math.round(ox), oy: Math.round(oy), c: c.className.slice(0, 28) });
          }
        }
      }
    }
    return { vw, scrollWidth: document.documentElement.scrollWidth, docOverflow, overlaps, clipped };
  });
  check(m.docOverflow <= 2, `[${vpLabel}] ${label}: overflow <= 2px`, `scrollWidth=${m.scrollWidth}/${m.vw}`);
  check(m.overlaps.length === 0, `[${vpLabel}] ${label}: 0 overlapping controls`, m.overlaps.length ? JSON.stringify(m.overlaps.slice(0, 4)) : '0 overlaps');
  check(m.clipped.length === 0, `[${vpLabel}] ${label}: 0 clipped controls`, m.clipped.length ? JSON.stringify(m.clipped.slice(0, 4)) : '0 clipped');
  return m;
}

const browser = await chromium.launch();
try {
  for (const vp of [{ width: 1440, height: 900, label: 'desktop-1440x900' }, { width: 390, height: 844, label: 'mobile-390x844' }]) {
    console.log(`\n=== Wave 2 Deep Bug Hunt: ${vp.label} ===`);
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, reducedMotion: 'reduce', acceptDownloads: true });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, role: 'p6', steps: {} }));
      } catch { /* ignore */ }
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    const pageErrors = [], consoleErrors = [];
    let nativeDialogs = 0;
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('dialog', async (d) => { nativeDialogs++; await d.dismiss(); });

    // (a) Browser file import round-trip on desktop via project-import-input
    if (vp.width >= 1000) {
      await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=gantt`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('svg rect', { timeout: 12000 });
      await page.waitForTimeout(400);
      for (const fmt of ['xer', 'slv', 'mspxml', 'csv', 'xlsx', 'sprj'].filter(k => fixtures[k])) {
        await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=gantt`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('[data-testid="project-import-input"]', { state: 'attached', timeout: 12000 });
        await page.waitForTimeout(300);
        if (fmt === 'xer') {
          const acc = await page.locator('[data-testid="project-import-input"]').getAttribute('accept') || '';
          const missing = ['.slv', '.yrm', '.sprj', '.xer', '.xml', '.xlsx', '.csv'].filter(ext => !acc.toLowerCase().includes(ext));
          check(missing.length === 0, `[${vp.label}] project-import-input accept includes all schedule formats`, missing.length ? `missing=${missing.join(',')}` : 'all 7 formats');
        }
        const input = page.locator('[data-testid="project-import-input"]');
        await input.setInputFiles(fixtures[fmt]);
        await page.waitForTimeout(700);
        // Handle ParentPrompt or unsaved prompt if any
        const parentNew = page.locator('[data-testid="parent-new"], .ydcs .overlay button:has-text("Discard"), .ydcs .overlay button:has-text("Continue")').first();
        if (await parentNew.isVisible().catch(() => false)) {
          await parentNew.click();
          await page.waitForTimeout(450);
        }
        // Handle either import preview confirm or import summary
        const confirmBtn = page.locator('[data-testid="import-preview-apply"], [data-testid="imp-apply"], button:has-text("Import schedule")').first();
        if (await confirmBtn.isVisible().catch(() => false)) {
          await confirmBtn.click();
          await page.waitForTimeout(500);
        }
        const impErr = await page.locator('[data-testid="import-error"], .imp-err').first().innerText().catch(() => '');
        const openGanttBtn = page.locator('[data-testid="import-open-gantt"], button:has-text("Open in Gantt")').first();
        if (await openGanttBtn.isVisible().catch(() => false)) {
          await openGanttBtn.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(300);
        }
        const sheetPickOk = page.locator('[data-testid="sheet-pick"] button.primary, [data-testid="sheet-pick"] button:has-text("Import"), [data-testid="sheet-pick"] button:has-text("Cancel")').first();
        if (await sheetPickOk.isVisible().catch(() => false)) {
          await sheetPickOk.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(350);
        }
        const sprjOkBtn = page.locator('[data-testid="sprj-login"] button.primary, [data-testid="sprj-login"] button[type="submit"], [data-testid="sprj-login"] button:has-text("OK"), [data-testid="sprj-login"] button:has-text("Cancel")').first();
        if (await sprjOkBtn.isVisible().catch(() => false)) {
          await sprjOkBtn.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(250);
        }
        const closeBtn = page.locator('[data-testid="import-close"], .import-panel button[aria-label*="Close" i]').first();
        if (await closeBtn.isVisible().catch(() => false)) {
          await closeBtn.click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(200);
        }
        const rects = await page.locator('svg rect').count();
        check(!impErr && rects > 0, `[${vp.label}] Browser import .${fmt} succeeds without error`, impErr ? `error=${impErr.slice(0, 120)}` : `svgRects=${rects}`);
      }
      // Check Export dialog opens and downloads .xer cleanly on DEMO-RIV Gantt
      await page.goto('about:blank');
      await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=gantt`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('svg rect', { timeout: 12000 });
      await page.waitForTimeout(300);
      const expBtn = page.locator('[data-testid="project-header-export"]').first();
      if (await expBtn.isVisible().catch(() => false)) {
        await expBtn.click();
        await page.waitForTimeout(350);
        const dlg = page.locator('[role="dialog"], .export-menu, [data-testid="export-menu"]').first();
        const menuVis = await dlg.isVisible().catch(() => false);
        let dlName = '';
        if (menuVis) {
          const dlPromise = page.waitForEvent('download', { timeout: 3500 }).catch(() => null);
          const dlBtn = dlg.locator('button.primary, button:has-text("Export"), button:has-text("Download")').first();
          if (await dlBtn.isVisible().catch(() => false)) await dlBtn.click();
          const dl = await dlPromise;
          if (dl) dlName = dl.suggestedFilename();
        }
        check(menuVis, `[${vp.label}] Export dialog opens & triggers export`, dlName ? `download=${dlName}` : `dialog=${menuVis}`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(150);
      }
      await page.goto('about:blank');
    }

    // (b) F9 CPM scheduling, Level now, Optimize + (d) Old UI <-> New UI state preservation
    await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=data`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[data-testid^="dur-"]', { timeout: 12000 });
    await page.waitForTimeout(400);
    const durInput = page.locator('input[data-testid^="dur-"]').first();
    const origDur = await durInput.inputValue();
    const nextDur = String((parseInt(origDur, 10) || 5) + 3);
    await durInput.fill(nextDur);
    await durInput.blur();
    const applyBtn = page.locator('[data-testid="data-apply"]').first();
    if (await applyBtn.isVisible().catch(() => false)) {
      await applyBtn.click();
      await page.waitForTimeout(300);
    }
    await page.keyboard.press('F9');
    await page.waitForTimeout(400);
    const afterF9Dur = await page.locator('input[data-testid^="dur-"]').first().inputValue();
    check(afterF9Dur === nextDur, `[${vp.label}] Data edit + F9 CPM recalculation preserves edited duration`, `${origDur} -> ${afterF9Dur}`);

    // Level now & Optimize buttons
    const levelBtn = page.locator('[data-testid="hdr-level"], button:has-text("Level now")').first();
    if (await levelBtn.isVisible().catch(() => false)) {
      await levelBtn.click();
      await page.waitForTimeout(600);
      await auditLayout(page, 'After Level now', vp.label);
    }
    const optBtn = page.locator('[data-testid="hdr-optimize"], button:has-text("Optimize")').first();
    if (await optBtn.isVisible().catch(() => false)) {
      await optBtn.click();
      await page.waitForTimeout(700);
      await auditLayout(page, 'After Optimize', vp.label);
    }

    // (d) Old UI <-> New UI toggle switching & state preservation (via Settings menu toggle or header toggle)
    await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=gantt`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('svg rect', { timeout: 12000 });
    await page.waitForTimeout(400);
    const setUiMode = async (target) => {
      const direct = page.locator(`[data-testid="ui-mode-${target}"]`).first();
      if (!(await direct.isVisible().catch(() => false))) {
        const stBtn = page.locator('[data-testid="settings-toggle"]').first();
        if (await stBtn.isVisible().catch(() => false)) {
          await stBtn.click();
          await page.waitForTimeout(250);
        }
      }
      const btn = page.locator(`[data-testid="ui-mode-${target}"]`).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        await page.waitForTimeout(350);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(150);
        return true;
      }
      return false;
    };
    if (await setUiMode('new')) {
      const mode1 = await page.evaluate(() => document.documentElement.getAttribute('data-ui-mode'));
      const hasWfBar = await page.locator('.wf-bar-nav, [data-testid="wf-bar"]').first().isVisible().catch(() => false);
      check(mode1 === 'new' && hasWfBar, `[${vp.label}] Old -> New UI toggle activates New UI + WorkflowBar`, `mode=${mode1}, wfBar=${hasWfBar}`);
      await auditLayout(page, 'New UI Gantt', vp.label);

      // Check New UI on Data Table (also verify edited duration survived toggle!)
      await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=data`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('input[data-testid^="dur-"]', { timeout: 12000 });
      await page.waitForTimeout(350);
      const durInNew = await page.locator('input[data-testid^="dur-"]').first().inputValue();
      check(durInNew === nextDur, `[${vp.label}] Edited duration survives Old -> New UI switch`, `dur=${durInNew}`);
      await auditLayout(page, 'New UI Data Table', vp.label);

      await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=reports`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="pack-generate"], [data-testid="pack-build"]', { timeout: 12000 });
      await page.waitForTimeout(350);
      await auditLayout(page, 'New UI Report', vp.label);

      // Switch back to Old UI
      const switchedBack = await setUiMode('old');
      const mode2 = await page.evaluate(() => document.documentElement.getAttribute('data-ui-mode'));
      check(switchedBack && (mode2 === 'old' || !mode2), `[${vp.label}] New -> Old UI toggle restores Old UI cleanly`, `mode=${mode2}`);
      await auditLayout(page, 'Back to Old UI', vp.label);
    } else {
      check(false, `[${vp.label}] UI Mode toggle reachable`, 'ui-mode-new not found');
    }

    // (c) Risk / Monte Carlo
    await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=risk`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);
    const runMcBtn = page.locator('[data-testid="risk-run"], button:has-text("Run simulation"), button:has-text("Run Monte Carlo")').first();
    if (await runMcBtn.isVisible().catch(() => false)) {
      await runMcBtn.click();
      await page.waitForTimeout(1200);
    }
    const riskVis = await page.locator('[data-testid="risk-results"], [data-testid="risk-confidence"], .rk-page').first().isVisible().catch(() => false);
    check(riskVis, `[${vp.label}] Risk / Monte Carlo renders results screen`, `visible=${riskVis}`);
    await auditLayout(page, 'Risk / Monte Carlo', vp.label);

    // (c) Baselines/Compare (F209), WBS (F02), Resources (F06), Calendars (F03)
    for (const [rNum, name] of [[209, 'F209 Baselines'], [2, 'F02 WBS'], [6, 'F06 Resources'], [3, 'F03 Calendars']]) {
      await page.goto(`${BASE}/demo?r=${rNum}#p=DEMO-RIV&tab=gantt`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(600);
      const winVis = await page.locator(`.ws-win, [data-screen="F${String(rNum).padStart(2, '0')}"], [data-testid="f${rNum}"]`).first().isVisible().catch(() => false);
      check(winVis, `[${vp.label}] ${name} opens via ?r=${rNum}`, `visible=${winVis}`);
      if (rNum === 209) {
        const addBl = page.locator('[data-testid="f209-add"]').first();
        if (await addBl.isVisible().catch(() => false) && await addBl.isEnabled().catch(() => false)) {
          await addBl.click();
          await page.waitForTimeout(300);
          const delBl = page.locator('[data-testid="f209-delete"]').first();
          if (await delBl.isEnabled().catch(() => false)) {
            await delBl.click();
            await page.waitForTimeout(200);
            const cancelDel = page.locator('[data-testid="f209-confirm-cancel"]').first();
            if (await cancelDel.isVisible().catch(() => false)) {
              await cancelDel.click();
              await page.waitForTimeout(150);
            }
          }
        }
      }
      await auditLayout(page, name, vp.label);
    }

    // (c) Benchmark (F212) — run quick scale benchmark
    await page.goto('about:blank');
    await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=benchmark`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="f212-root"]', { timeout: 12000 });
    await page.waitForTimeout(400);
    const quickScaleBtn = page.locator('[data-testid="bench-run-slv-scale-quick"]').first();
    if (await quickScaleBtn.isVisible().catch(() => false)) {
      await quickScaleBtn.click();
      await page.waitForTimeout(1200);
    }
    await auditLayout(page, 'Benchmark F212', vp.label);

    // (c) Settings — iterate sidebar pages & (e) test app-owned Cancel dialog
    await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=models`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="settings-window"]', { timeout: 12000 });
    await page.waitForTimeout(400);
    if (vp.width < 800) {
      const navToggle = page.locator('[data-testid="settings-nav-toggle"]').first();
      if (await navToggle.isVisible().catch(() => false)) {
        await navToggle.click();
        await page.waitForTimeout(250);
      }
    }
    const navButtons = page.locator('[data-testid="aic-nav"] button');
    const navCount = await navButtons.count();
    check(navCount >= 5, `[${vp.label}] Settings sidebar renders pages`, `pages=${navCount}`);
    const limit = vp.width >= 1000 ? navCount : Math.min(navCount, 4);
    for (let i = 0; i < limit; i++) {
      if (vp.width < 800) {
        const navToggle = page.locator('[data-testid="settings-nav-toggle"]').first();
        if (await navToggle.isVisible().catch(() => false) && (await navToggle.getAttribute('aria-expanded')) !== 'true') {
          await navToggle.click();
          await page.waitForTimeout(200);
        }
      }
      const btn = navButtons.nth(i);
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        await page.waitForTimeout(200);
      }
    }
    await auditLayout(page, 'Settings', vp.label);

    // Trigger app-owned onboarding restart confirm dialog & cancel
    if (vp.width < 800) {
      const navToggle = page.locator('[data-testid="settings-nav-toggle"]').first();
      if (await navToggle.isVisible().catch(() => false) && (await navToggle.getAttribute('aria-expanded')) !== 'true') {
        await navToggle.click();
        await page.waitForTimeout(200);
      }
    }
    const genNav = page.locator('[data-testid="settings-nav-general"], [data-testid="aic-nav"] button:has-text("General")').first();
    if (await genNav.isVisible().catch(() => false)) {
      await genNav.click();
      await page.waitForTimeout(250);
    }
    const obRestart = page.locator('[data-testid="settings-ob-restart"]').first();
    if (await obRestart.isVisible().catch(() => false)) {
      await obRestart.click();
      await page.waitForSelector('[data-testid="app-dialog"]', { timeout: 4000 });
      const dlgBox = await page.locator('[data-testid="app-dialog"]').boundingBox();
      check(!!dlgBox && dlgBox.right <= vp.width + 2 && dlgBox.bottom <= vp.height + 2, `[${vp.label}] App-owned confirm dialog fits viewport`, dlgBox ? `${Math.round(dlgBox.width)}x${Math.round(dlgBox.height)}` : 'null');
      await page.locator('[data-testid="app-dialog-cancel"]').click();
      await page.waitForTimeout(200);
    }

    check(nativeDialogs === 0, `[${vp.label}] 0 native browser confirm/prompt dialogs fired`, `count=${nativeDialogs}`);
    check(pageErrors.length === 0, `[${vp.label}] 0 pageerror exceptions`, pageErrors.length ? pageErrors.join(' | ') : '0 errors');
    check(consoleErrors.length === 0, `[${vp.label}] 0 console.error messages`, consoleErrors.length ? consoleErrors.join(' | ') : '0 errors');
    await ctx.close();
  }
} finally {
  await browser.close();
  srv.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`\nWave 2 deep bug hunt: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
