#!/usr/bin/env node
// Playwright E2E verification for Item #137:
// - Unauthenticated GET / serves Solvarium public landing page (HTTP 200, 0 redirects, 5 WebP screenshots, 0 3p requests, 0 overflow)
// - GET /docs/ and all 6 guide chapters render cleanly with 0 broken images, 0 errors, 0 overflow
// - GET /demo opens React + Rust WASM clean-room sandbox, opens Riverside Depot, runs F9/CPM, 0 errors, 0 overflow
// - GET /login renders sign-in form (HTTP 200, 0 errors)
// - Unauthenticated private /api/* routes return 401
import http from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const ROOT = path.resolve(APP, '..');
const DIST = path.join(APP, 'dist');
const SITE = path.join(ROOT, 'site', 'public');
const DOCS = path.join(ROOT, 'site', 'docs-dist');
const BIN = path.join(ROOT, 'engine-rs', 'target', 'release', 'solvarium-server');

const fails = [];
const ok = (cond, msg, detail = '') => {
  if (cond) console.log(`  PASS  ${msg}${detail ? ' — ' + detail : ''}`);
  else { console.error(`  FAIL  ${msg}${detail ? ' — ' + detail : ''}`); fails.push(msg + (detail ? ': ' + detail : '')); }
};

async function freePort() {
  return new Promise((resolve, reject) => {
    const s = http.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', reject);
  });
}

async function waitHealth(url, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return true; } catch { /* wait */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('timeout waiting for ' + url);
}

// Local reverse proxy mirroring deploy/caddy/Caddyfile.accounts for unauthenticated visitors.
function startAccountsProxy(appPort) {
  const OPEN_EXACT = new Set(['/site', '/docs', '/demo', '/login', '/login/', '/changelog', '/changelog/', '/favicon.svg', '/healthz']);
  const OPEN_PREFIX = ['/site/', '/docs/', '/demo/', '/assets/', '/fonts/', '/uploads/solvarium-demo/', '/uploads/demo-files/solvarium-p6/', '/uploads/demo-files/model/', '/uploads/alice-examples/', '/samples/'];
  return http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const p = u.pathname;
    if (p === '/api/auth/config') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ google: false, mail: false }));
    }
    if (p.startsWith('/api/') || p === '/mcp') {
      res.writeHead(401, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: 'sign in required' }));
    }
    let targetPath = req.url;
    if (p === '/') {
      if (u.searchParams.has('signin')) {
        res.writeHead(302, { location: '/login' + u.search });
        return res.end();
      }
      targetPath = '/_landing';
    } else if (!OPEN_EXACT.has(p) && !OPEN_PREFIX.some((pre) => p.startsWith(pre))) {
      res.writeHead(302, { location: '/login' + u.search });
      return res.end();
    }
    const proxyReq = http.request({
      hostname: '127.0.0.1',
      port: appPort,
      path: targetPath,
      method: req.method,
      headers: { ...req.headers, host: `127.0.0.1:${appPort}` },
    }, (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    });
    proxyReq.on('error', (e) => { res.writeHead(502); res.end(e.message); });
    req.pipe(proxyReq);
  });
}

async function run() {
  const liveBase = (process.env.BASE_URL || '').replace(/\/$/, '');
  let dataDir = null, srv = null, proxy = null, base = liveBase;
  if (!liveBase) {
    if (!existsSync(path.join(DIST, 'index.html'))) throw new Error('missing app/dist/index.html — run npm run build first');
    if (!existsSync(path.join(DOCS, 'index.html'))) throw new Error('missing site/docs-dist/index.html — run node site/build-docs.mjs first');
    if (!existsSync(BIN)) throw new Error('missing solvarium-server release binary — run cargo build --release -p solvarium-server first');

    dataDir = mkdtempSync(path.join(tmpdir(), 'solv-e2e-'));
    const appPort = await freePort();
    const proxyPort = await freePort();
    base = `http://127.0.0.1:${proxyPort}`;

    srv = spawn(BIN, ['--dist', DIST], {
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: String(appPort),
        SCHEDMATE_DATA_DIR: dataDir,
        SCHEDMATE_SITE_DIR: SITE,
        SCHEDMATE_DOCS_DIR: DOCS,
        SCHEDMATE_DIRECT_PRIVATE: '1',
        SCHEDMATE_FRONT_AUTH: 'accounts',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    proxy = startAccountsProxy(appPort);
    await new Promise((r) => proxy.listen(proxyPort, '127.0.0.1', r));
    await waitHealth(`http://127.0.0.1:${appPort}/healthz`);
  }

  const browser = await chromium.launch();
  try {
    console.log('\n[1] Auth boundary checks (unauthenticated /api/* must stay 401)');
    const apiChecks = liveBase
      ? [['GET', '/api/library/folders'], ['GET', '/api/auth/me']]
      : [['GET', '/api/library/folders'], ['GET', '/api/orgs'], ['PUT', '/api/model-setup'], ['GET', '/api/admin/users']];
    for (const [method, ep] of apiChecks) {
      const r = await fetch(base + ep, { method, redirect: 'manual' });
      ok(r.status === 401, `${method} ${ep} returns 401`, `HTTP ${r.status}`);
    }
    const rootRaw = await fetch(base + '/', { redirect: 'manual' });
    ok(rootRaw.status === 200, 'unauthenticated GET / returns HTTP 200 (no 302 redirect to /login)', `HTTP ${rootRaw.status}`);
    const signinRedir = await fetch(base + '/?signin=tok123', { redirect: 'manual' });
    ok(signinRedir.status === 302 && signinRedir.headers.get('location') === '/login?signin=tok123', 'GET /?signin=tok123 still redirects to /login?signin=tok123', `HTTP ${signinRedir.status} -> ${signinRedir.headers.get('location')}`);

    for (const vp of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
      console.log(`\n[2] Landing page (/) @ ${vp.name} ${vp.width}x${vp.height}`);
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      const errors = [];
      const thirdParty = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
      page.on('request', (req) => {
        const u = req.url();
        if (/^https?:\/\//.test(u) && !u.startsWith(base)) thirdParty.push(u);
      });

      const res = await page.goto(base + '/', { waitUntil: 'networkidle' });
      ok(res && res.status() === 200, `GET / HTTP 200 (${vp.name})`, `status=${res && res.status()}`);
      ok(page.url() === base + '/', `stays on / without redirecting to /login (${vp.name})`, page.url());
      const info = await page.evaluate(() => {
        const imgs = [...document.querySelectorAll('#showcase img')];
        imgs.forEach((img) => { img.loading = 'eager'; });
        return {
          h1: document.querySelector('h1')?.textContent?.trim() || '',
          demoLink: !!document.querySelector('a[href="/demo"]'),
          docsLink: !!document.querySelector('a[href="/docs/"]'),
          loginLink: !!document.querySelector('a[href="/login"]'),
          winLink: !!document.querySelector('a[href*="Solvarium-Setup.exe"]'),
          macLink: !!document.querySelector('a[href*="Solvarium-Mac.dmg"]'),
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          shotCount: imgs.length,
        };
      });
      await page.waitForFunction(() => [...document.querySelectorAll('#showcase img')].every((i) => i.complete && i.naturalWidth > 0), { timeout: 10000 });
      const loadedShots = await page.evaluate(() => [...document.querySelectorAll('#showcase img')].filter((i) => i.naturalWidth > 0).length);
      ok(info.demoLink && info.docsLink && info.loginLink && info.winLink && info.macLink, `hero/nav CTAs present (${vp.name})`, `h1="${info.h1}"`);
      ok(loadedShots === 5 && info.shotCount === 5, `all 5 clean-room WebP screenshots loaded (${vp.name})`, `${loadedShots}/${info.shotCount}`);
      ok(info.overflow <= 2, `zero horizontal overflow (${vp.name})`, `overflow=${info.overflow}px`);
      ok(thirdParty.length === 0, `zero third-party network requests (${vp.name})`, thirdParty.join(', '));
      ok(errors.length === 0, `zero console/page errors (${vp.name})`, errors.join('; '));
      await ctx.close();
    }

    console.log('\n[3] Documentation portal (/docs/ + all 6 chapters)');
    const docsChapters = [
      '/docs/',
      '/docs/01-install-and-start.html',
      '/docs/02-first-project-and-modes.html',
      '/docs/03-formats-slv-p6-spider-msp.html',
      '/docs/04-scheduling-leveling-analysis.html',
      '/docs/05-benchmarks-and-cli.html',
      '/docs/06-faq.html',
    ];
    for (const vp of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true })); } catch {} });
      const page = await ctx.newPage();
      const errors = [];
      const thirdParty = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
      page.on('request', (req) => {
        const u = req.url();
        if (/^https?:\/\//.test(u) && !u.startsWith(base)) thirdParty.push(u);
      });
      for (const ch of docsChapters) {
        const res = await page.goto(base + ch, { waitUntil: 'networkidle' });
        const stats = await page.evaluate(async () => {
          const imgs = [...document.querySelectorAll('img')];
          imgs.forEach((i) => { i.loading = 'eager'; });
          await Promise.all(imgs.map((i) => (i.complete ? Promise.resolve() : new Promise((r) => { i.onload = r; i.onerror = r; }))));
          return {
            brokenImgs: imgs.filter((i) => i.naturalWidth === 0).map((i) => i.src),
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            h1: document.querySelector('h1')?.textContent?.trim() || '',
          };
        });
        ok(res && res.status() === 200 && stats.brokenImgs.length === 0 && stats.overflow <= 2, `${ch} (${vp.name})`, `HTTP ${res && res.status()}, overflow=${stats.overflow}px, broken=${stats.brokenImgs.length}`);
      }
      ok(thirdParty.length === 0, `/docs/* zero third-party requests (${vp.name})`, thirdParty.join(', '));
      ok(errors.length === 0, `/docs/* zero console/page errors (${vp.name})`, errors.join('; '));
      await ctx.close();
    }

    console.log('\n[4] Zero-install browser sandbox (/demo) + all 4 Aside fixes (P1/P2/P2/P3)');
    for (const vp of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true })); } catch {} });
      const page = await ctx.newPage();
      const errors = [];
      const badRes = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
      page.on('response', (r) => { if (r.status() >= 400) badRes.push(`${r.status()} ${new URL(r.url()).pathname}`); });

      const res = await page.goto(base + '/demo', { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="home-demo-row-demo-riv"]', { timeout: 20000 });
      const initCheck = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('.home-strip-ls li[data-testid^="home-demo-row-"]')];
        const allButtons = rows.length > 0 && rows.every((li) => {
          const b = li.querySelector('button.home-strip-rw');
          return b && getComputedStyle(b).cursor === 'pointer';
        });
        const body = document.body.innerText;
        return {
          path: location.pathname,
          hasLogin: !!document.querySelector('[data-testid="login-page"]'),
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          rowCount: rows.length,
          allButtons,
          hasCreditsBtn: body.includes('Use Solvarium credits') || !!document.querySelector('[data-testid="cbill-mode-credits"]'),
          hasByokBtn: body.includes('Use my API key') || !!document.querySelector('[data-testid="cbill-mode-byok"]'),
          hasCfgBtn: !!document.querySelector('[data-testid="home-cmp-configure"]'),
        };
      });
      ok(res && res.status() === 200 && initCheck.path === '/demo' && !initCheck.hasLogin, `/demo loads pristine without /login redirect (${vp.name})`, `rows=${initCheck.rowCount}`);
      ok(initCheck.allButtons && initCheck.rowCount >= 4, `P1: all Demos & templates rows are interactive cursor:pointer buttons (${vp.name})`, `${initCheck.rowCount} rows`);
      ok(!initCheck.hasCreditsBtn && !initCheck.hasByokBtn && initCheck.hasCfgBtn, `P3: billing/API-key prompts hidden on initial /demo home (${vp.name})`, `cfgBtn=${initCheck.hasCfgBtn}`);
      ok(initCheck.overflow <= 2, `/demo initial zero horizontal overflow (${vp.name})`, `overflow=${initCheck.overflow}px`);

      if (vp.name === 'desktop') {
        let dialogCount = 0;
        page.on('dialog', async (d) => { dialogCount++; await d.dismiss(); });

        // UX: Demos & templates row 1 must be above the fold at 1440x900
        const firstBox = await page.locator('[data-testid="home-demo-row-demo-riv"] button').boundingBox();
        ok(firstBox && firstBox.y + firstBox.height <= 900, 'UX: Demos & templates row 1 sits above the fold (bottom <= 900)', `bottom=${firstBox ? Math.round(firstBox.y + firstBox.height) : 'null'}px`);

        // P1: trusted click on DEMO-RIV opens Riverside Depot, updates #p=DEMO-RIV, renders activities, F9 computes
        await page.locator('[data-testid="home-demo-row-demo-riv"] button').click();
        await page.waitForFunction(() => location.hash.includes('p=DEMO-RIV') && document.body.innerText.includes('Riverside Depot'), { timeout: 25000 });
        await page.keyboard.press('F9');
        await page.waitForTimeout(400);
        const afterRiv = await page.evaluate(() => ({ hash: location.hash, overflow: document.documentElement.scrollWidth - window.innerWidth }));
        ok(afterRiv.hash.includes('p=DEMO-RIV'), 'P1: trusted click loads Riverside Depot & updates #p=DEMO-RIV + F9', `${afterRiv.hash}`);
        ok(afterRiv.overflow <= 2, 'P1: zero horizontal overflow after opening DEMO-RIV', `overflow=${afterRiv.overflow}px`);

        // P2: clicking Simple pill switches to Simple mode and updates hash; clicking Full returns to Full
        await page.waitForSelector('[data-testid="simple-switch-simple"]', { timeout: 15000 });
        await page.locator('[data-testid="simple-switch-simple"]').click();
        await page.waitForFunction(() => location.hash.includes('mode=simple'), { timeout: 15000 });
        ok(true, 'P2: clicking Simple pill activates Simple mode & updates hash', await page.evaluate(() => location.hash));
        await page.locator('[data-testid="simple-switch-full"]').click();
        await page.waitForFunction(() => !location.hash.includes('mode=simple'), { timeout: 15000 });

        // P1: verify leaving /demo after interaction is NOT blocked by beforeunload
        await page.goto(base + '/', { waitUntil: 'networkidle' });
        ok(dialogCount === 0 && page.url() === base + '/', 'P1: leaving /demo after F9 is not blocked by beforeunload dialog', `dialogs=${dialogCount}`);

        // P2: revisit #1 to /demo in the SAME browser context starts pristine (no calc report, no Run 2/3, no Suggested layout, no Recovered, visible Restore button)
        await page.goto(base + '/demo', { waitUntil: 'networkidle' });
        await page.waitForSelector('[data-testid="home-demo-row-demo-riv"]', { timeout: 25000 });
        const ret1 = await page.evaluate(() => {
          const body = document.body.innerText;
          const restore = document.querySelector('[data-testid="home-demo-restore"]');
          const rect = restore ? restore.getBoundingClientRect() : null;
          return {
            hasRecovered: body.includes('Recovered '),
            hasCalcReport: body.includes('Calculation report'),
            hasRunLeak: /Run [2-9]\b/.test(body),
            hasSuggestedLayout: body.includes('Suggested layout'),
            restoreVisible: !!(rect && rect.width > 0 && rect.height > 0),
          };
        });
        ok(!ret1.hasRecovered && !ret1.hasCalcReport && !ret1.hasRunLeak && !ret1.hasSuggestedLayout && ret1.restoreVisible, 'P2: revisit #1 starts pristine with visible Restore button and zero leaked calc/layout state', JSON.stringify(ret1));

        // P1: trusted click on a DIFFERENT demo (SP-ROAD-1) under returning multi-session storage opens cleanly
        await page.locator('[data-testid="home-demo-row-demo-spider-1"] button').click();
        await page.waitForFunction(() => location.hash.includes('p=SP-ROAD-1'), { timeout: 25000 });
        const bridgeRows = page.locator('[data-testid="gantt-scroll"] [data-gt-table][data-aid]');
        const bridgeBars = page.locator('[data-testid^="gt-bar-"]:visible');
        await bridgeBars.first().waitFor({ timeout: 15000 });
        ok(await bridgeRows.count() > 0 && await bridgeBars.count() > 0 && !await page.getByTestId('gantt-empty').count(), 'P1: SP-ROAD-1 renders activities and bars under returning storage', await page.evaluate(() => location.hash));

        // P1: revisit #2 -> trusted click on DEMO-RIV again after pressing F9 on blank draft still opens cleanly
        await page.goto(base + '/demo', { waitUntil: 'networkidle' });
        await page.waitForSelector('[data-testid="home-demo-row-demo-riv"]', { timeout: 25000 });
        await page.keyboard.press('F9');
        await page.waitForTimeout(300);
        await page.locator('[data-testid="home-demo-row-demo-riv"] button').click();
        await page.waitForFunction(() => location.hash.includes('p=DEMO-RIV'), { timeout: 25000 });
        ok(true, 'P1: revisit #2 after F9 on blank draft -> DEMO-RIV click still opens cleanly', await page.evaluate(() => location.hash));

        // P3: deep link /demo?r=F75&mode=simple visibly opens F75 AND survives reload
        await page.goto(base + '/demo?r=F75&mode=simple', { waitUntil: 'networkidle' });
        await page.waitForFunction(() => location.hash.includes('mode=simple') && location.hash.includes('r=F75') && document.body.innerText.includes('F75'), { timeout: 20000 });
        const deep1 = await page.evaluate(() => location.hash);
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForFunction(() => location.hash.includes('mode=simple') && location.hash.includes('r=F75') && document.body.innerText.includes('F75'), { timeout: 20000 });
        const deep2 = await page.evaluate(() => location.hash);
        ok(deep1.includes('mode=simple') && deep1.includes('r=F75') && deep2.includes('mode=simple') && deep2.includes('r=F75'), 'P3: /demo?r=F75&mode=simple visibly opens F75 and survives reload', `${deep1} -> ${deep2}`);
      }

      ok(errors.length === 0, `/demo zero console/page errors (${vp.name})`, errors.join('; '));
      await ctx.close();
    }

    console.log('\n[5] Sign-in route (/login)');
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errors = [];
      const badRes = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
      page.on('response', (r) => { if (r.status() >= 400) badRes.push(`${r.status()} ${new URL(r.url()).pathname}`); });
      const res = await page.goto(base + '/login', { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-testid="login-page"]', { timeout: 10000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const nonAuthErrors = errors.filter((e) => !/status of 401 \(Unauthorized\)/.test(e));
      ok(res && res.status() === 200, 'GET /login HTTP 200 and renders sign-in form', `overflow=${overflow}px`);
      ok(nonAuthErrors.length === 0, 'GET /login zero unexpected console/page errors', nonAuthErrors.join('; '));
      await ctx.close();
    }
  } finally {
    await browser.close();
    if (proxy) proxy.close();
    if (srv) srv.kill('SIGTERM');
    if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  }

  if (fails.length) {
    console.error(`\nFAILED (${fails.length}):\n- ${fails.join('\n- ')}`);
    process.exit(1);
  }
  console.log('\nALL PUBLIC LANDING, DOCS, DEMO, LOGIN & AUTH E2E CHECKS PASSED 100%');
}

run().catch((e) => { console.error(e); process.exit(1); });
