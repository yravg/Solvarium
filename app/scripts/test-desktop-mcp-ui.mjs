// Playwright E2E test for OPS Pack 2 Desktop MCP Safety Switches UI (`McpSafetyPanel.tsx`) inside F215 & Settings.
// Self-contained: spawns local `vite preview` against `app/dist` unless `UI_URL` is provided.
// Verifies 1440x900 and 390x844: rendering, 3-mode safety toggle + reload persistence, copyable client JSON config,
// tool policy matrix, audit log recording, 0 console/page errors, 0 mode-card overlap, and 0 horizontal overflow.
//   node scripts/test-desktop-mcp-ui.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const tid = (id) => `[data-testid="${id}"]`;

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) pass++;
  else fail++;
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg);
};

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

async function waitForHttp(url, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return true;
    } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

async function ensurePreview() {
  if (process.env.UI_URL) {
    return { baseUrl: process.env.UI_URL.replace(/\/$/, ''), stop: () => {} };
  }
  if (!fs.existsSync(path.join(APP, 'dist', 'index.html'))) {
    throw new Error('app/dist/index.html missing — run `npm run build` in app/ first');
  }
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(APP, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    cwd: APP,
    stdio: 'ignore',
  });
  const ready = await waitForHttp(baseUrl + '/');
  if (!ready) {
    child.kill();
    throw new Error('vite preview failed to start on ' + baseUrl);
  }
  return {
    baseUrl,
    stop: () => {
      try { child.kill(); } catch { /* ignore */ }
    },
  };
}

async function mockApi(page) {
  await page.route('**/api/**', async (route) => {
    const url = route.request().url();
    const okJson = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/api/auth/me')) return okJson({ signedIn: false });
    if (url.includes('/api/ai/setup')) {
      return okJson({ defaultModel: 'ollama:qwen4-35b-a3b', fastModel: 'rules', offlineFallback: true, fallbackOrder: ['ollama'], providers: [] });
    }
    if (url.includes('/api/ai/permissions')) {
      return okJson({ defaultMode: 'ask', rules: { read: 'allow', cpm: 'ask', mutate: 'ask', export: 'allow', delete: 'deny' } });
    }
    if (url.includes('/api/ai/memory')) {
      return okJson({ enabled: true, retentionDays: 90, chunkCount: 0, lastRebuiltAt: '' });
    }
    if (url.includes('/api/mcp/clients')) {
      return okJson({ clients: [] });
    }
    return okJson({ ok: true, connections: [], accounts: [], agents: [], items: [] });
  });
}

function rectsOverlap(a, b) {
  return a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
}

const preview = await ensurePreview();
const browser = await chromium.launch();
try {
  for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const label = `${vp.width}x${vp.height}`;
    console.log(`\nViewport ${label}`);
    const ctx = await browser.newContext({ viewport: vp, permissions: ['clipboard-read', 'clipboard-write'] }).catch(() => browser.newContext({ viewport: vp }));
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({
          role: 'p6',
          welcomeDismissed: true,
          checklistOpen: false,
          checklistMinimized: true,
          done: {},
          toursDone: {},
          updatedAt: new Date().toISOString(),
        }));
      } catch { /* ignore */ }
    });
    const page = await ctx.newPage();
    await mockApi(page);

    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    await page.goto(preview.baseUrl + '/demo#p=DEMO-RIV&tab=gantt', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.location.hash.includes('DEMO-RIV') && document.body.innerText.length > 80, { timeout: 30000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => { window.location.hash = '#tab=gantt&r=F215'; });
    await page.waitForSelector(tid('f215'), { timeout: 15000 });
    await page.click(tid('hub-tab-developers'));
    await page.waitForSelector(tid('desktop-mcp-panel'), { timeout: 10000 });

    const roChecked = await page.getAttribute(tid('desktop-mcp-mode-read-only'), 'aria-checked');
    ok(roChecked === 'true', `[${label}] initial safety mode defaults to read-only`);

    const applyPolicyBefore = (await page.textContent(tid('desktop-mcp-policy-apply_schedule_edit')) || '').trim();
    ok(applyPolicyBefore === 'Blocked', `[${label}] apply_schedule_edit is Blocked in read-only mode`);

    // Test policy audit check in read-only mode
    const auditBefore = await page.locator(tid('desktop-mcp-audit-row')).count();
    await page.click(tid('desktop-mcp-test-apply_schedule_edit'));
    const auditAfterBlock = await page.locator(tid('desktop-mcp-audit-row')).count();
    ok(auditAfterBlock === auditBefore + 1, `[${label}] checking apply_schedule_edit logs a new audit entry (${auditBefore} -> ${auditAfterBlock})`);

    // Switch to propose-only and verify tool policy updates + JSON config reflects --mode propose-only
    await page.click(tid('desktop-mcp-mode-propose-only'));
    const poChecked = await page.getAttribute(tid('desktop-mcp-mode-propose-only'), 'aria-checked');
    const propPolicy = (await page.textContent(tid('desktop-mcp-policy-propose_schedule_edit')) || '').trim();
    const applyPolicyInPo = (await page.textContent(tid('desktop-mcp-policy-apply_schedule_edit')) || '').trim();
    const cfgPo = (await page.textContent(tid('desktop-mcp-config-json')) || '').trim();
    ok(poChecked === 'true' && propPolicy === 'Allowed' && applyPolicyInPo === 'Blocked', `[${label}] propose-only allows propose_schedule_edit and blocks apply_schedule_edit`);
    ok(cfgPo.includes('"propose-only"'), `[${label}] config JSON updates dynamically to propose-only`);

    // Switch client tab to Codex & copy config cleanly
    await page.click(tid('desktop-mcp-client-codex'));
    const cfgCodex = (await page.textContent(tid('desktop-mcp-config-json')) || '').trim();
    const parsedCodex = JSON.parse(cfgCodex);
    ok(parsedCodex.mcpServers?.['solvarium-desktop']?.transport === 'stdio', `[${label}] Codex JSON snippet parses with stdio transport`);
    await page.click(tid('desktop-mcp-copy-config'));
    await page.waitForFunction(
      () => (document.querySelector('[data-testid="desktop-mcp-copy-config"]')?.textContent || '').trim() === 'Copied',
      { timeout: 3000 },
    ).catch(() => {});
    const copyLabel = (await page.textContent(tid('desktop-mcp-copy-config')) || '').trim();
    const clipText = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
    ok(copyLabel === 'Copied' && clipText.includes('solvarium-desktop'), `[${label}] Copy Client JSON button confirms Copied and writes valid config to clipboard`);

    // Switch to apply, verify persistence across full page reload
    await page.click(tid('desktop-mcp-mode-apply'));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.innerText.length > 80, { timeout: 30000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => { window.location.hash = '#tab=gantt&r=F215'; });
    await page.waitForSelector(tid('f215'), { timeout: 15000 });
    await page.click(tid('hub-tab-developers'));
    await page.waitForSelector(tid('desktop-mcp-panel'), { timeout: 10000 });
    const persistedApply = await page.getAttribute(tid('desktop-mcp-mode-apply'), 'aria-checked');
    const persistedCodex = await page.getAttribute(tid('desktop-mcp-client-codex'), 'aria-selected');
    ok(persistedApply === 'true' && persistedCodex === 'true', `[${label}] safety mode (apply) and client tab (codex) persist across reload`);

    // Also verify wired inside Settings > Developers / CLI & MCP
    await page.evaluate(() => { window.location.hash = '#tab=settings'; });
    await page.waitForSelector(tid('settings-page'), { timeout: 20000 });
    if (vp.width <= 780) {
      await page.click(tid('settings-nav-toggle'));
      await page.waitForTimeout(200);
    }
    await page.click(tid('settings-nav-developers'));
    await page.waitForSelector(tid('desktop-mcp-panel'), { timeout: 10000 });
    const settingsModeApply = await page.getAttribute(tid('desktop-mcp-mode-apply'), 'aria-checked');
    ok(settingsModeApply === 'true', `[${label}] Settings > Developers renders synced McpSafetyPanel in apply mode`);

    // Measure exact geometry: 0 horizontal overflow & 0 overlap among the 3 mode buttons
    const geom = await page.evaluate(() => {
      const overflow = document.documentElement.scrollWidth - window.innerWidth;
      const btns = ['read-only', 'propose-only', 'apply'].map((m) => {
        const el = document.querySelector(`[data-testid="desktop-mcp-mode-${m}"]`);
        const r = el ? el.getBoundingClientRect() : null;
        return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } : null;
      });
      const panel = document.querySelector('[data-testid="desktop-mcp-panel"]');
      const pr = panel ? panel.getBoundingClientRect() : null;
      return { overflow, btns, panelRight: pr ? pr.right : 0, innerWidth: window.innerWidth };
    });

    let overlaps = 0;
    for (let i = 0; i < geom.btns.length; i++) {
      for (let j = i + 1; j < geom.btns.length; j++) {
        if (geom.btns[i] && geom.btns[j] && rectsOverlap(geom.btns[i], geom.btns[j])) overlaps++;
      }
    }
    ok(overlaps === 0 && geom.btns.every((b) => b && b.width > 80 && b.height > 40), `[${label}] 0 overlap among 3 safety mode buttons (overlaps=${overlaps})`);
    ok(geom.overflow <= 2, `[${label}] 0 horizontal overflow (scrollWidth - innerWidth = ${geom.overflow}px)`);
    ok(pageErrors.length === 0, `[${label}] 0 page errors${pageErrors.length ? ': ' + pageErrors.join('; ') : ''}`);
    ok(consoleErrors.length === 0, `[${label}] 0 console errors${consoleErrors.length ? ': ' + consoleErrors.join('; ') : ''}`);

    await ctx.close();
  }
} finally {
  await browser.close();
  preview.stop();
}

console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
