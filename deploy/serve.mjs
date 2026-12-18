#!/usr/bin/env node
// Production server for the SchedMate web build (the container's only process).
//
//   node deploy/serve.mjs                      serve app/dist on 0.0.0.0:33033
//   node deploy/serve.mjs --precompress [dir]  write .br / .gz next to the build's compressible files, then exit
//
// Why this and not `vite preview`: preview is a development tool. It needs vite and every devDependency installed
// in the runtime image, sends no compression, no long cache for hashed files and no security headers. This file
// has no npm dependency (node:http only), serves dist/ with brotli / gzip and immutable caching for /assets/*,
// and mounts the SAME API modules the dev and preview servers mount (app/modelsetup.mjs, app/library.mjs, app/storagetargets.mjs,
// app/webviewer.mjs), so what runs in production is the code that is tested in development. See docs/ops/DEPLOY.md.
// The storage-targets and web-viewer planner APIs (/api/storage-targets, /api/web-viewer) answer only when modelSetupWriteAllowed() does, for every
// method (admin token, front-door password, or a private-network client); their files live in SCHEDMATE_DATA_DIR. The sites a planner publishes are
// public pages under /view/<slug> with their own sign-in (behind the front door's basic auth too, unless the proxy exempts /view/).
//
// Environment (all optional):
//   PORT / HOST                  listen address, default 33033 on 127.0.0.1 (Docker: HOST=0.0.0.0)
//   SCHEDMATE_APP_DIR            where app/ lives (dist/, modelsetup.mjs, library.mjs); default ../app next to this file
//   SCHEDMATE_DATA_DIR           where model-setup.local.json (provider keys) is kept; default <app>/ (the dev place).
//                                The container sets /data, a volume, so keys survive a restart and are never in the image.
//   SCHEDMATE_LIBRARY_DIR        the folder-library API (/api/library) is OFF unless this names a mounted folder
//                                (several: separated by the OS path delimiter).
//   SCHEDMATE_COMMIT             commit stamp for /healthz (the footer's copy is baked into the JS at build time)
import http from 'node:http';
import { createReadStream, existsSync, mkdirSync } from 'node:fs';
import { readdir, stat, readFile, writeFile } from 'node:fs/promises';
import { createGzip, brotliCompress, gzip, constants as zc } from 'node:zlib';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { timingSafeEqual } from 'node:crypto';
import { handleSolverPluginRoute } from '../plugins/solver-sdk/runtime/nodeSolverHost.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.wasm': 'application/wasm', '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.sm': 'text/plain; charset=utf-8', '.xer': 'text/plain; charset=utf-8',
};
// Worth compressing (text-like). Images and fonts such as woff2 are already compressed.
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.wasm', '.map', '.txt', '.md', '.csv', '.xml', '.sm', '.xer', '.ttf', '.otf']);
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'SAMEORIGIN',
};
// QA-06: the page's Content-Security-Policy, sent on HTML responses only (a module worker takes the policy of its own response, and the
// skill sandbox worker compiles the user's skill code). Scripts: this origin, plus the one inline script of the F65 published-page preview
// (an srcdoc frame inherits this policy), allowed by its hash. Styles: inline style attributes of the report HTML and Google Fonts.
// connect-src: the static build calls model providers straight from the browser (any https host, or a local Ollama / LM Studio).
// SCHEDMATE_CSP_SCRIPT_HASHES adds hashes ("sha256-..." separated by spaces) when the published-page script changes.
export const VIEWER_SCRIPT_HASH = "'sha256-dF66btxlfi40m79iyz0CgbEjAZn+j2tATspsA4VUIPY='"; // app/src/workspace/logic/publish.js viewerScript(); test:security checks it
export function contentSecurityPolicy(extraHashes = process.env.SCHEDMATE_CSP_SCRIPT_HASHES || '') {
  const hashes = [VIEWER_SCRIPT_HASH, ...String(extraHashes).split(/\s+/).filter(h => /^'?sha(256|384|512)-[A-Za-z0-9+/=]+'?$/.test(h)).map(h => (h.startsWith("'") ? h : "'" + h + "'"))];
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval' " + hashes.join(' '),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self' https: http://localhost:* http://127.0.0.1:*",
    "worker-src 'self' blob:",
    "frame-src 'self' blob: data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; ');
}

// PLG-020: the extension frame page (app/public/x-frame.html) gets its own policy, the frame's (app/src/plugins/runtime.js FRAME_CSP, which
// test:plg-sandbox compares): inline scripts run, nothing connects. The skill sandbox worker gets one too: it compiles third-party code, so
// no network and no script from elsewhere (a dynamic import of another origin), eval for the compiled skill only.
export const FRAME_PAGE_CSP = "default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; frame-ancestors 'self'";
// F182: the GridCraft frame page (app/public/gridcraft/index.html, built from upstream by scripts/build-gridcraft.mjs). Upstream's trunk page has an
// inline module script that starts the wasm, so it needs 'unsafe-inline' and 'wasm-unsafe-eval'. Only this path gets them; the app page keeps its
// stricter policy. Nothing connects out (the wasm is fetched from this origin) and only the app page may frame it.
export const GRIDCRAFT_CSP = "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; form-action 'none'; base-uri 'self'; frame-ancestors 'self'";
export const SKILL_WORKER_CSP = "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'";
// IFC / BIM 3D (owner 2026-11-04: engine in a worker): the CadCraft IFC engine compiles wasm, so it runs in its own module worker
// (app/src/bim/ifc.worker.js) with this policy; scripts and the wasm come from this origin only.
export const IFC_WORKER_CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self' blob:";
// OCR-01: the tesseract.js worker (app/public/ocr/worker.min.js, self-hosted by app/scripts/ocr-assets.mjs) compiles wasm; like the IFC
// worker it gets its own policy, and its core and language data come from this origin only.
export const OCR_WORKER_CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' data:";
export const PUBLIC_SITE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'self'; frame-ancestors 'self'";
/** The Content-Security-Policy header for a served path (pageCsp for any other HTML file, else null). */
export function cspFor(urlPath, ext, pageCsp) {
  if (urlPath === '/x-frame.html') return FRAME_PAGE_CSP;
  if (/^\/(gridcraft|pdfcraft)\/(index\.html)?$/.test(urlPath)) return GRIDCRAFT_CSP; // F199 PdfCraft: the same upstream family, the same frame needs
  if (/^\/assets\/skillSandbox\.worker-[\w-]+\.js$/.test(urlPath)) return SKILL_WORKER_CSP;
  if (/^\/assets\/ifc\.worker-[\w-]+\.js$/.test(urlPath)) return IFC_WORKER_CSP;
  if (urlPath === '/ocr/worker.min.js') return OCR_WORKER_CSP;
  return ext === '.html' ? pageCsp : null;
}

// QA-22: the model setup API stores provider keys. It must not rely on the front door alone: a write (PUT / test / chat) is let through when
//   SCHEDMATE_ADMIN_TOKEN is set and the request carries it (x-schedmate-admin-token), else
//   SCHEDMATE_FRONT_AUTH=on (compose passes AUTH_MODE: caddy has checked the basic-auth password), else
//   SCHEDMATE_FRONT_AUTH=accounts (caddy has checked the session and says whether the user is an instance admin), else
//   the client is on this machine or a private network (X-Forwarded-For from the proxy, else the socket): AUTH_MODE=off on 127.0.0.1.
const privateIp = (ip) => {
  let a = String(ip || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(a)) { const [x, y] = a.split('.').map(Number); return x === 127 || x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168); }
  return a === '::1' || /^f[cd]/.test(a);
};
const loopbackIp = (ip) => { const a = String(ip || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:/, ''); return a === '::1' || /^127\./.test(a); };
export const DEFAULT_HOST = '127.0.0.1'; // the Docker image sets HOST=0.0.0.0 (deploy/Dockerfile)
export const LOCAL_ONLY = /^\/api\/(agents\/cli(\/|$)|fs\/(pick-folder|grants|list|read)$)/;
export function modelSetupWriteAllowed(req, env = process.env) {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  if (env.SCHEDMATE_ADMIN_TOKEN) {
    const got = Buffer.from(String(req.headers['x-schedmate-admin-token'] || '')), want = Buffer.from(env.SCHEDMATE_ADMIN_TOKEN);
    return got.length === want.length && timingSafeEqual(got, want);
  }
  // AUTH_MODE=accounts: caddy's forward_auth set x-solv-admin from /api/auth/gate (SCHEDMATE_ADMIN_EMAILS) and dropped any copy the client sent
  if (env.SCHEDMATE_FRONT_AUTH === 'accounts') return req.headers['x-solv-admin'] === '1';
  if (env.SCHEDMATE_FRONT_AUTH === 'on') return true;
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!xff.length) return (env.SCHEDMATE_DIRECT_PRIVATE === '1' ? privateIp : loopbackIp)(req.socket && req.socket.remoteAddress); // direct: this machine only; in the image (SCHEDMATE_DIRECT_PRIVATE=1) the Docker gateway is private and the port binding is the guard
  return privateIp(xff[xff.length - 1]) && privateIp(req.socket && req.socket.remoteAddress); // behind caddy: deploy.sh binds AUTH_MODE=off to 127.0.0.1
}
export function libraryAccessAllowed(req, env = process.env) {
  if (env.SCHEDMATE_ADMIN_TOKEN) return modelSetupWriteAllowed({ method: 'POST', headers: req.headers, socket: req.socket }, env);
  if (env.SCHEDMATE_FRONT_AUTH === 'accounts') return req.headers['x-solv-admin'] === '1' || req.headers['x-solv-library'] === '1';
  return modelSetupWriteAllowed({ method: 'POST', headers: req.headers, socket: req.socket }, env);
}

export function acceptedEncodings(header = '') {
  const out = new Set();
  for (const part of String(header).split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    const q = params.map(p => p.trim()).find(p => p.startsWith('q='));
    if (name && !(q && Number(q.slice(2)) === 0)) out.add(name.trim());
  }
  return out;
}

/** Hashed build output (/assets/<name>-<hash>.js) never changes under the same name: cache it for a year. Everything else revalidates. */
export function cacheControlFor(pathname) {
  return pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
}

/** Absolute file inside root for a URL path, or null (traversal, NUL bytes, bad escapes). */
export function safeJoin(root, pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { return null; }
  if (p.includes('\0')) return null;
  const full = path.resolve(root, '.' + path.posix.normalize('/' + p));
  return full === root || full.startsWith(root + path.sep) ? full : null;
}

async function statFile(f) {
  try { const s = await stat(f); return s.isFile() ? s : null; } catch { return null; }
}

/** Captures the connect-style handler a Vite plugin registers on a preview server, so the plugin file is reused unchanged. */
function middlewareOf(plugin) {
  let handler = null;
  plugin.configurePreviewServer({ middlewares: { use(fn) { handler = fn; } } });
  return handler;
}

export async function createApp(opts = {}) {
  const appDir = path.resolve(opts.appDir || process.env.SCHEDMATE_APP_DIR || path.join(HERE, '..', 'app'));
  const root = path.resolve(opts.dist || path.join(appDir, 'dist'));
  const pickDir = (explicit, envKey, candidates) => {
    const first = explicit || process.env[envKey];
    if (first && existsSync(path.join(path.resolve(first), 'index.html'))) return path.resolve(first);
    for (const c of candidates) if (existsSync(path.join(c, 'index.html'))) return c;
    return null;
  };
  const siteDir = pickDir(opts.siteDir, 'SCHEDMATE_SITE_DIR', [path.join(root, '..', 'site'), path.join(HERE, '..', 'site', 'public')]);
  const docsDir = pickDir(opts.docsDir, 'SCHEDMATE_DOCS_DIR', [path.join(root, '..', 'docs'), path.join(HERE, '..', 'site', 'docs-dist')]);
  const dataDir = opts.dataDir || process.env.SCHEDMATE_DATA_DIR || '';
  const libraryDir = opts.libraryDir ?? process.env.SCHEDMATE_LIBRARY_DIR ?? '';
  if (!existsSync(path.join(root, 'index.html'))) throw new Error('no build at ' + root + ' (run npm run build in app/)');

  const imp = async (f) => (opts.modules && opts.modules[f]) || import(pathToFileURL(path.join(appDir, f)).href); // modules: the desktop sidecar's bundle hands them over
  const { modelSetupMiddleware } = await imp('modelsetup.mjs');
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const modelFile = dataDir ? path.join(dataDir, 'model-setup.local.json') : undefined;
  const modelApi = modelSetupMiddleware(modelFile);
  // F67 server routes (storage targets, hosted web viewer): their local-only guard is replaced by the model setup rule, with the method forced to a write
  const { storageTargetsMiddleware } = await imp('storagetargets.mjs');
  const { webViewerMiddleware } = await imp('webviewer.mjs');
  const plannerAllowed = (req) => modelSetupWriteAllowed({ method: 'POST', headers: req.headers, socket: req.socket });
  const targetsApi = storageTargetsMiddleware(dataDir ? path.join(dataDir, 'storage-targets.local.json') : undefined, {}, plannerAllowed);
  const viewerApi = webViewerMiddleware(dataDir ? path.join(dataDir, 'web-viewer.local.json') : undefined, plannerAllowed);
  // PLG-051: /mcp answers a connection token; the connections and the tab relay (/api/mcp/) are planner endpoints like the model setup
  const mcpMod = opts.modules && !opts.modules['mcpserver.mjs'] ? null : await imp('mcpserver.mjs'); // the desktop sidecar does not bundle it yet: off there
  const mcpApi = mcpMod && mcpMod.mcpMiddleware(dataDir ? { file: path.join(dataDir, 'mcp.local.json') } : {});

  // The folder library lists server-side files. It is only mounted when a folder was handed over explicitly.
  let libraryApi = null;
  if (libraryDir) {
    process.env.SCHEDMATE_LIBRARY_DIR = libraryDir;
    libraryApi = middlewareOf((await imp('library.mjs')).folderLibrary);
  }

  const csp = contentSecurityPolicy();
  const { buildInfo } = await imp('buildinfo.mjs');
  const info = buildInfo();

  const sendJson = (res, code, j) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
    res.end(JSON.stringify(j));
  };

  async function serveStatic(req, res, pathname, dir = root, { spaFallback = true, customCsp = csp } = {}) {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
    let file = safeJoin(dir, pathname);
    if (!file) { res.writeHead(400); return res.end('bad path'); }
    let st = await statFile(file);
    if (!st && pathname.endsWith('/')) { file = path.join(file, 'index.html'); st = await statFile(file); }
    let urlPath = pathname;
    if (!st) {
      if (!spaFallback || path.extname(pathname)) { res.writeHead(404, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS }); return res.end('not found'); }
      file = path.join(dir, 'index.html'); st = await statFile(file); urlPath = '/index.html';
    }
    const ext = path.extname(file).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const headers = { 'Content-Type': type, 'Cache-Control': cacheControlFor(urlPath), ...SECURITY_HEADERS, ...(cspFor(urlPath, ext, customCsp) ? { 'Content-Security-Policy': cspFor(urlPath, ext, customCsp) } : {}) };
    let src = file, size = st.size, mtime = st.mtimeMs, enc = '', stream = false;
    if (COMPRESSIBLE.has(ext) && st.size > 256) {
      headers.Vary = 'Accept-Encoding';
      const accept = acceptedEncodings(req.headers['accept-encoding']);
      for (const [name, suffix] of [['br', '.br'], ['gzip', '.gz']]) {
        if (!enc && accept.has(name)) {
          const pre = await statFile(file + suffix);
          if (pre && pre.size < st.size) { src = file + suffix; size = pre.size; mtime = pre.mtimeMs; enc = name; }
        }
      }
      if (!enc && accept.has('gzip')) { enc = 'gzip'; stream = true; } // not precompressed (uploads, a build served without --precompress)
    }
    if (enc) headers['Content-Encoding'] = enc;
    headers.ETag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}${enc ? '-' + enc : ''}"`;
    headers['Last-Modified'] = new Date(mtime).toUTCString();
    const inm = req.headers['if-none-match'];
    if (inm && inm.split(',').map(s => s.trim()).includes(headers.ETag)) { res.writeHead(304, headers); return res.end(); }
    if (!stream) headers['Content-Length'] = size;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    const rs = createReadStream(src);
    rs.on('error', () => res.destroy());
    (stream ? rs.pipe(createGzip({ level: 5 })) : rs).pipe(res);
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://local');
    const pathname = url.pathname;
    const fail = (e) => { console.error('request failed:', req.method, pathname, e && e.message); if (!res.headersSent) sendJson(res, 500, { error: 'server error' }); else res.destroy(); };
    try {
      if (opts.hostPattern && !opts.hostPattern.test(req.headers.host || '')) return sendJson(res, 403, { error: 'bad host' }); // desktop: no DNS rebinding
      if (pathname === '/healthz') return sendJson(res, 200, { ok: true, version: info.version, commit: info.commit, localCli: !!opts.cliApi });
      if (LOCAL_ONLY.test(pathname)) { // HOD OD-Q2: terminals and folder pickers run only on this computer; the desktop hands its own cliApi in
        if (opts.cliApi) return Promise.resolve(opts.cliApi(req, res, () => sendJson(res, 404, { error: 'not found' }))).catch(fail);
        return sendJson(res, 501, { error: 'local_only', detail: 'The CLI Terminal and folder picker run in Solvarium Desktop or on this computer (start.bat), not on a hosted server.' });
      }
      if (pathname.startsWith('/api/library')) {
        if (req.headers['sec-fetch-site'] === 'cross-site') return sendJson(res, 403, { error: 'cross-site' });
        if (!libraryApi || !libraryAccessAllowed(req)) return sendJson(res, 404, { error: 'folder library is off on this server' });
        return libraryApi(req, res, () => sendJson(res, 404, { error: 'not found' }));
      }
      const notFound = () => sendJson(res, 404, { error: 'not found' });
      if (opts.desktopApi && pathname.startsWith('/api/desktop/')) return Promise.resolve(opts.desktopApi(req, res, pathname)).catch(fail); // RS-DESK.3 updater
      if (pathname.startsWith('/api/storage-targets')) return Promise.resolve(targetsApi(req, res, notFound)).catch(fail);
      if (pathname.startsWith('/api/web-viewer') || pathname.startsWith('/view/')) return Promise.resolve(viewerApi(req, res, notFound)).catch(fail);
      if (pathname === '/mcp' || pathname.startsWith('/api/mcp/')) {
        if (!mcpApi) return sendJson(res, 404, { error: 'MCP is off on this server' });
        if (pathname !== '/mcp' && !plannerAllowed(req)) return sendJson(res, 403, { error: 'The agent connections need the admin token (SCHEDMATE_ADMIN_TOKEN), the password at the front door (AUTH_MODE=on) or an admin account (AUTH_MODE=accounts).' });
        return Promise.resolve(mcpApi(req, res, notFound)).catch(fail);
      }
      if (pathname === '/api/plugins/solver/list' || pathname === '/api/plugins/solver/run') {
        return Promise.resolve(handleSolverPluginRoute(req, res, pathname, sendJson)).catch(fail);
      }
      if (pathname.startsWith('/api/')) {
        if ((pathname.startsWith('/api/model-setup') || pathname === '/api/llm/chat') && !modelSetupWriteAllowed(req)) {
          return sendJson(res, 403, { error: 'Changing the model setup needs the admin token (SCHEDMATE_ADMIN_TOKEN), the password at the front door (AUTH_MODE=on) or an admin account (AUTH_MODE=accounts).' });
        }
        return Promise.resolve(modelApi(req, res, () => sendJson(res, 404, { error: 'not found' }))).catch(fail);
      }
      if (pathname === '/_landing' || pathname === '/_landing/') {
        if (!siteDir) return sendJson(res, 404, { error: 'landing page not found' });
        if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
        return readFile(path.join(siteDir, 'index.html'), 'utf8').then((raw) => {
          const html = raw
            .replaceAll('href="assets/', 'href="/site/assets/')
            .replaceAll('src="assets/', 'src="/site/assets/')
            .replaceAll('content="assets/', 'content="/site/assets/')
            .replaceAll('href="privacy.html"', 'href="/site/privacy.html"');
          const buf = Buffer.from(html, 'utf8');
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Length': buf.length, 'Content-Security-Policy': PUBLIC_SITE_CSP, ...SECURITY_HEADERS });
          res.end(req.method === 'HEAD' ? undefined : buf);
        }).catch(fail);
      }
      if (pathname === '/site') { res.writeHead(301, { Location: '/site/' }); return res.end(); }
      if (pathname.startsWith('/site/')) {
        if (!siteDir) return sendJson(res, 404, { error: 'site directory not found' });
        const sub = pathname.slice('/site'.length) || '/';
        return serveStatic(req, res, sub === '/' ? '/index.html' : sub, siteDir, { spaFallback: false, customCsp: PUBLIC_SITE_CSP }).catch(fail);
      }
      if (pathname === '/help' || pathname === '/help/' || pathname === '/howto' || pathname === '/howto/') {
        const referer = String(req.headers.referer || '');
        const fromDemo = /\/demo(?:\/|\?|#|$)/.test(referer);
        const cookie = String(req.headers.cookie || '');
        const hasSession = /(?:^|;\s*)sm_session=([^;]+)/.test(cookie);
        res.writeHead(302, { Location: fromDemo ? '/demo?r=220' : (hasSession ? '/?r=220' : '/docs/') });
        return res.end();
      }
      if (pathname === '/docs' || pathname.startsWith('/docs/')) {
        if (!docsDir) return sendJson(res, 404, { error: 'docs directory not found' });
        const sub = pathname.slice('/docs'.length) || '/';
        return serveStatic(req, res, sub === '/' ? '/index.html' : sub, docsDir, { spaFallback: false, customCsp: PUBLIC_SITE_CSP }).catch(fail);
      }
      serveStatic(req, res, pathname).catch(fail);
    } catch (e) { fail(e); }
  });
  server.keepAliveTimeout = 65_000;
  server.info = { root, appDir, dataDir, libraryOn: !!libraryApi, ...info };
  return server;
}

/** Write <file>.br and <file>.gz for the build's text files (build stage of the Dockerfile; run once on the finished dist/). */
export async function precompress(dir, { only = (rel) => rel === 'index.html' || rel.startsWith('assets/') || !rel.includes('/') } = {}) {
  const br = promisify(brotliCompress), gz = promisify(gzip);
  let files = 0, saved = 0;
  async function walk(d) {
    for (const e of await readdir(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) { await walk(full); continue; }
      const rel = path.relative(dir, full).split(path.sep).join('/');
      if (!COMPRESSIBLE.has(path.extname(e.name).toLowerCase()) || /\.(br|gz)$/.test(e.name) || !only(rel)) continue;
      const buf = await readFile(full);
      if (buf.length <= 256) continue;
      const [b, g] = await Promise.all([
        br(buf, { params: { [zc.BROTLI_PARAM_QUALITY]: 11, [zc.BROTLI_PARAM_SIZE_HINT]: buf.length } }),
        gz(buf, { level: 9 }),
      ]);
      await Promise.all([writeFile(full + '.br', b), writeFile(full + '.gz', g)]);
      files++; saved += buf.length - b.length;
    }
  }
  await walk(dir);
  return { files, saved };
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--precompress') {
    const dir = path.resolve(args[1] || path.join(process.env.SCHEDMATE_APP_DIR || path.join(HERE, '..', 'app'), 'dist'));
    const r = await precompress(dir);
    console.log(`precompressed ${r.files} files in ${dir} (brotli saves ${(r.saved / 1024).toFixed(0)} KB)`);
    return;
  }
  process.umask(0o077); // the keys file (model-setup.local.json) is created readable by this user only
  const port = Number(process.env.PORT || 33033), host = process.env.HOST || DEFAULT_HOST;
  const server = await createApp();
  const i = server.info;
  server.listen(port, host, () => {
    console.log(`Solvarium ${i.version} (${i.commit}) on http://${host}:${port}  dist=${i.root}  data=${i.dataDir || '(app dir)'}  library=${i.libraryOn ? process.env.SCHEDMATE_LIBRARY_DIR : 'off'}`);
  });
  const stop = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
