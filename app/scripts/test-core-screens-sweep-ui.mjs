// Item 183 Playwright UI & runtime bug sweep across core Solvarium screens
// (Projects, Gantt, Data Table, Activity Inspector, Report, Benchmark, Workflows Blueprint, Chat)
// at desktop (1440x900) and mobile (390x844).
// Usage: node scripts/test-core-screens-sweep-ui.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(here, '../dist');
assert.ok(fs.existsSync(path.join(DIST, 'index.html')), 'app/dist/index.html must exist (run npm run build first)');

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

const findings = [];
let pass = 0, fail = 0;
function check(cond, label, detail = '') {
  if (cond) {
    pass++;
    console.log(`  PASS  ${label}${detail ? ' — ' + detail : ''}`);
  } else {
    fail++;
    findings.push({ label, detail });
    console.log(`  FAIL  ${label}${detail ? ' — ' + detail : ''}`);
  }
}

async function auditLayout(page, screenName, vpLabel) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const docOverflow = document.documentElement.scrollWidth - vw;
    const vis = (el) => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    };
    const containers = [...document.querySelectorAll('.gtop .gt-row, .gtop .gt-tabs, .smw-top, .pw-bar, [role="toolbar"]')].filter(vis);
    const overlaps = [];
    const clipped = [];
    for (const c of containers) {
      const cRect = c.getBoundingClientRect();
      const hasScrollAncestor = (node) => {
        for (let cur = node; cur && cur !== document.body; cur = cur.parentElement) {
          const cs = getComputedStyle(cur);
          if (['auto', 'scroll'].includes(cs.overflowX) && cur.scrollWidth > cur.clientWidth + 2) return true;
        }
        return false;
      };
      const scrollable = hasScrollAncestor(c);
      const items = [...c.querySelectorAll('button, a, input, select, [role="tab"]')].filter(el => {
        if (!vis(el)) return false;
        if (el.closest('.pop, .export-menu, .wq-cm, .cps-drop, .hdr-layout-pop, .smw-choices')) return false;
        const p = el.parentElement?.closest('button, a, [role="tab"]');
        return !p || !c.contains(p);
      });
      const rects = items.map(el => ({
        id: el.getAttribute('data-testid') || el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 24) || el.tagName,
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
            overlaps.push({ a: a.id, b: b.id, ox: Math.round(ox), oy: Math.round(oy), container: c.className.slice(0, 32) });
          }
        }
      }
      if (!scrollable && cRect.right > vw + 2) {
        clipped.push({ id: 'container:' + c.className.slice(0, 28), left: Math.round(cRect.left), right: Math.round(cRect.right), vw });
      }
    }
    return { vw, scrollWidth: document.documentElement.scrollWidth, docOverflow, overlaps, clipped };
  }).then((m) => {
    check(m.docOverflow <= 2, `[${vpLabel}] ${screenName}: horizontal overflow <= 2px`, `scrollWidth=${m.scrollWidth}/${m.vw}`);
    check(m.overlaps.length === 0, `[${vpLabel}] ${screenName}: 0 overlapping toolbar/header controls`, m.overlaps.length ? JSON.stringify(m.overlaps.slice(0, 4)) : '0 overlaps');
    check(m.clipped.length === 0, `[${vpLabel}] ${screenName}: 0 clipped header/toolbar controls`, m.clipped.length ? JSON.stringify(m.clipped.slice(0, 4)) : '0 clipped');
    return m;
  });
}

const browser = await chromium.launch();
try {
  for (const vp of [{ width: 1440, height: 900, label: 'desktop-1440x900' }, { width: 390, height: 844, label: 'mobile-390x844' }]) {
    console.log(`\n=== Sweep ${vp.label} ===`);
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, role: 'p6', steps: {} }));
      } catch { /* ignore */ }
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    // 1. Projects
    await page.goto(`${BASE}/demo#tab=projects`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="home-search"], .pj-a1', { timeout: 12000 });
    await page.waitForTimeout(500);
    const demosShelf = page.locator('[data-testid="home-shelf-demos"]').first();
    if (await demosShelf.isVisible().catch(() => false)) {
      await demosShelf.click();
      await page.waitForTimeout(300);
    }
    const projRows = await page.locator('.pj-main [role="listitem"], .pj-main button, .pj-main tbody tr, [data-testid="home-demos"] > *').count();
    check(projRows >= 3, `[${vp.label}] Projects: renders project/demo entries`, `count=${projRows}`);
    await auditLayout(page, 'Projects', vp.label);

    // 2. Gantt + Layout Popover
    await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=gantt`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.gt-body, .gantt-wrap, [data-testid="gantt-root"], svg rect', { timeout: 12000 });
    await page.waitForTimeout(600);
    const ganttInfo = await page.evaluate(() => ({
      bars: document.querySelectorAll('.gt-bar, .g-bar, svg rect[data-id], [data-testid^="gantt-row-"], .gt-row-item, tr[data-id]').length,
      svgRects: document.querySelectorAll('svg rect').length,
      textLen: (document.body.innerText || '').trim().length,
    }));
    check(ganttInfo.svgRects > 5 && ganttInfo.textLen > 100, `[${vp.label}] Gantt: renders schedule bars & rows`, JSON.stringify(ganttInfo));
    await auditLayout(page, 'Gantt', vp.label);

    if (vp.width >= 1000) {
      const layoutBtn = page.locator('[data-testid="hdr-layout-btn"]').first();
      if (await layoutBtn.isVisible().catch(() => false)) {
        await layoutBtn.click();
        await page.waitForSelector('[data-testid="hdr-layout-pop"]', { timeout: 4000 });
        const popBox = await page.locator('[data-testid="hdr-layout-pop"]').boundingBox();
        check(!!popBox && popBox.right <= vp.width + 2 && popBox.bottom <= vp.height + 2, `[${vp.label}] Gantt: Layout popover opens inside viewport`, popBox ? `${Math.round(popBox.x)},${Math.round(popBox.y)} ${Math.round(popBox.width)}x${Math.round(popBox.height)}` : 'null');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
      }
    }

    // 3. Data Table
    await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=data`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('input[data-testid^="dur-"], .data-table, table', { timeout: 12000 });
    await page.waitForTimeout(500);
    const dataRows = await page.locator('input[data-testid^="dur-"]').count();
    check(dataRows >= 10, `[${vp.label}] Data Table: renders activity duration rows`, `rows=${dataRows}`);
    await auditLayout(page, 'Data Table', vp.label);

    // 4. Activity Inspector (select an activity on Gantt and open the docked inspector rail)
    await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=gantt`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('svg rect', { timeout: 12000 });
    await page.waitForTimeout(500);
    const actRow = page.locator('[data-testid^="gantt-row-"], .gt-row-item, .g-row, .gt-tbl tr').first();
    if (await actRow.isVisible().catch(() => false)) {
      await actRow.click();
      await page.waitForTimeout(300);
    }
    if (vp.width >= 600) {
      const inspRailBtn = page.locator('.ws-insp-icons button').first();
      if (await inspRailBtn.isVisible().catch(() => false)) {
        await inspRailBtn.click();
        await page.waitForTimeout(350);
      }
    }
    const insState = await page.evaluate(() => {
      const el = document.querySelector('.ws-insp, [data-testid="ws-inspector"]');
      const r = el ? el.getBoundingClientRect() : null;
      return { present: !!el && !!r && r.width >= 180 && r.height > 100, width: r ? Math.round(r.width) : 0, textLen: el ? (el.textContent || '').trim().length : 0 };
    });
    check(insState.present || vp.width < 600, `[${vp.label}] Activity Inspector: docked inspector opens with activity details`, JSON.stringify(insState));
    await auditLayout(page, 'Activity Inspector', vp.label);

    // 5. Report
    await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=reports`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="pack-generate"], [data-testid="pack-build"], .rp-pack', { timeout: 12000 });
    await page.waitForTimeout(500);
    const repBtns = await page.locator('[data-testid="pack-generate"], [data-testid="pack-build"], [data-testid^="pack-tick-"]').count();
    check(repBtns >= 3, `[${vp.label}] Report: renders report pack & export actions`, `controls=${repBtns}`);
    await auditLayout(page, 'Report', vp.label);

    // 6. Benchmark (F212)
    await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=benchmark`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="f212-root"], [data-testid="bench-suite-cards"]', { timeout: 12000 });
    await page.waitForTimeout(500);
    const benchCards = await page.locator('[data-testid^="bench-suite-"]').count();
    check(benchCards >= 3, `[${vp.label}] Benchmark (F212): renders suite cards`, `cards=${benchCards}`);
    await auditLayout(page, 'Benchmark', vp.label);

    // 7. Workflows Blueprint (Simple Mode -> PlannerDesk Workflows tab)
    await page.goto(`${BASE}/demo#p=DEMO-RIV&mode=simple`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="simple-real"], .smw-top', { timeout: 12000 });
    await page.waitForTimeout(600);
    const wfTabBtn = page.locator('[data-testid="desk-tab-workflows"], [data-testid="desk-rail-workflows"]').first();
    const hasWfTab = await wfTabBtn.isVisible().catch(() => false);
    if (hasWfTab) {
      await wfTabBtn.click();
      if (vp.width > 720) {
        await page.waitForSelector('[data-testid="wf-canvas-viewport"]', { timeout: 8000 });
        await page.waitForTimeout(400);
        const wfNodes = await page.locator('[data-testid^="wf-node-"]').count();
        check(wfNodes >= 3, `[${vp.label}] Workflows Blueprint: renders stage nodes`, `nodes=${wfNodes}`);
        await page.locator('[data-testid^="wf-node-"]').first().click();
        await page.waitForTimeout(250);
        const yamlBtn = page.locator('[data-testid="wf-yaml-toggle"]');
        if (await yamlBtn.isVisible().catch(() => false)) {
          await yamlBtn.click();
          await page.waitForTimeout(200);
          const yamlVis = await page.locator('[data-testid="wf-yaml-pane"]').isVisible().catch(() => false);
          check(yamlVis, `[${vp.label}] Workflows Blueprint: YAML drawer toggles open`, `visible=${yamlVis}`);
          await yamlBtn.click();
        }
      } else {
        await page.waitForSelector('[data-testid="wf-rpanel"]', { timeout: 8000 });
        await page.waitForTimeout(400);
        const treeItems = await page.locator('[data-testid="wf-rpanel"] .pw-tree-item').count();
        check(treeItems >= 3, `[${vp.label}] Workflows Blueprint (mobile): renders stage overview list`, `items=${treeItems}`);
      }
      await auditLayout(page, 'Workflows Blueprint', vp.label);
    } else {
      check(false, `[${vp.label}] Workflows Blueprint: desk-tab-workflows button visible`, 'not found');
    }

    // 8a. Simple Mode Chat pane
    const deskChatBtn = page.locator('[data-testid="desk-chat"]').first();
    if (await deskChatBtn.isVisible().catch(() => false)) {
      const pressed = await deskChatBtn.getAttribute('aria-pressed');
      if (pressed !== 'true') {
        await deskChatBtn.click();
        await page.waitForTimeout(300);
      }
      const smwInput = page.locator('.smw-chat textarea, .smw-chat input').first();
      const smwVis = await smwInput.isVisible().catch(() => false);
      check(smwVis, `[${vp.label}] Simple Chat: composer visible`, `visible=${smwVis}`);
      await auditLayout(page, 'Simple Chat', vp.label);
    }

    // 8b. Full Mode Chat (Agent tab)
    await page.goto(`${BASE}/demo#p=DEMO-RIV&tab=agent`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);
    const chatInput = page.locator('textarea, input[type="text"], [data-testid="ag-input"], [data-testid="home-cmp-text"]').first();
    const chatVis = await chatInput.isVisible().catch(() => false);
    check(chatVis, `[${vp.label}] Chat: composer input visible`, `visible=${chatVis}`);
    if (chatVis) {
      await chatInput.fill('What is the critical path?');
      await chatInput.press('Enter');
      await page.waitForTimeout(700);
    }
    await auditLayout(page, 'Chat', vp.label);

    check(pageErrors.length === 0, `[${vp.label}] 0 pageerror exceptions`, pageErrors.length ? pageErrors.join(' | ') : '0 errors');
    check(consoleErrors.length === 0, `[${vp.label}] 0 console.error messages`, consoleErrors.length ? consoleErrors.join(' | ') : '0 errors');
    await ctx.close();
  }
} finally {
  await browser.close();
  srv.close();
}

console.log(`\nCore screens sweep: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
