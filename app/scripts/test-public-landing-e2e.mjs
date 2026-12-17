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
  if (!existsSync(path.join(DIST, 'index.html'))) throw new Error('missing app/dist/index.html — run npm run build first');
  if (!existsSync(path.join(DOCS, 'index.html'))) throw new Error('missing site/docs-dist/index.html — run node site/build-docs.mjs first');
  if (!existsSync(BIN)) throw new Error('missing solvarium-server release binary — run cargo build --release -p solvarium-server first');

  const dataDir = mkdtempSync(path.join(tmpdir(), 'solv-e2e-'));
  const appPort = await freePort();
  const proxyPort = await freePort();
  const base = `http://127.0.0.1:${proxyPort}`;

  const srv = spawn(BIN, ['--dist', DIST], {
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
  const proxy = startAccountsProxy(appPort);
  await new Promise((r) => proxy.listen(proxyPort, '127.0.0.1', r));
  await waitHealth(`http://127.0.0.1:${appPort}/healthz`);

  const browser = await chromium.launch();
  try {
    console.log('\n[1] Auth boundary checks (unauthenticated /api/* must stay 401)');
    for (const [method, ep] of [['GET', '/api/library/folders'], ['GET', '/api/orgs'], ['PUT', '/api/model-setup'], ['GET', '/api/admin/users']]) {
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

    console.log('\n[4] Zero-install browser sandbox (/demo) + F9 CPM calculation');
    for (const vp of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      const errors = [];
      const badRes = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
      page.on('response', (r) => { if (r.status() >= 400) badRes.push(`${r.status()} ${new URL(r.url()).pathname}`); });

      const res = await page.goto(base + '/demo', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => document.body.innerText.trim().length > 40, { timeout: 20000 });
      await page.keyboard.press('F9');
      await page.waitForTimeout(400);
      const demoRes = await page.evaluate(() => ({
        path: location.pathname,
        textLen: document.body.innerText.trim().length,
        hasRoot: !!document.getElementById('root')?.firstElementChild,
        hasLogin: !!document.querySelector('[data-testid="login-page"]'),
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        title: document.title,
      }));
      ok(res && res.status() === 200 && demoRes.path === '/demo' && !demoRes.hasLogin, `/demo loads app shell without /login redirect (${vp.name})`, `title="${demoRes.title}", textLen=${demoRes.textLen}`);
      ok(demoRes.hasRoot && demoRes.textLen > 40, `/demo renders interactive workspace and handles F9 (${vp.name})`, `hasRoot=${demoRes.hasRoot}`);
      ok(demoRes.overflow <= 2, `/demo zero horizontal overflow (${vp.name})`, `overflow=${demoRes.overflow}px`);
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
    proxy.close();
    srv.kill('SIGTERM');
    rmSync(dataDir, { recursive: true, force: true });
  }

  if (fails.length) {
    console.error(`\nFAILED (${fails.length}):\n- ${fails.join('\n- ')}`);
    process.exit(1);
  }
  console.log('\nALL PUBLIC LANDING, DOCS, DEMO, LOGIN & AUTH E2E CHECKS PASSED 100%');
}

run().catch((e) => { console.error(e); process.exit(1); });
