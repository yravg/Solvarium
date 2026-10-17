// RS-DESK.3: the desktop app's updater, mounted by sidecar/server.mjs under /api/desktop/update. It reads the RS-SVC.1 release feed
// (GET /v1/apps/release_info, app id "solvarium"), offers a newer version, downloads the installer into <data dir>/updates and keeps it only
// when its size and SHA-256 match the feed, then starts it and exits with code 75, which tells src/main.rs to close the window.
//   GET  /api/desktop/update            { enabled, current, platform, state, latest, error }   (checks the feed at most every 6 h)
//   POST /api/desktop/update/check      check now
//   POST /api/desktop/update/download   start the download of the offered version
//   POST /api/desktop/update/install    start the verified installer and quit
// Off (enabled: false) without a feed URL (SOLVARIUM_UPDATE_FEED, baked into the release build by main.rs) or on an OS without an installer
// step yet. The feed is a trust boundary: its answer goes through the same checks the server applies (cleanApp). URLs must be https; plain
// http only to a loopback host (the tests). POSTs need a same-origin JSON request, so another website cannot start a download or install.
// ponytail: integrity is TLS + the feed's SHA-256; a signature check of the installer comes with code signing (RS-DESK.4).
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { cleanApp } from '../../../../server/releases.mjs';

export const EXIT_FOR_INSTALL = 75;
const APP_ID = 'solvarium', RECHECK_MS = 6 * 3600 * 1000, MAX_FEED = 1024 * 1024;
const OS = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform], ARCH = { x64: 'x86_64', arm64: 'aarch64' }[process.arch];

export function allowedUrl(u) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' || (x.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(x.hostname));
  } catch { return false; }
}

/** Semantic version precedence: -1, 0 or 1. Build metadata (+...) is ignored, a pre-release sorts before its release. */
export function compareVersions(a, b) {
  const parse = (v) => { const [core, pre] = String(v).split('+')[0].split(/-(.*)/s); return { n: core.split('.').map(Number), pre: pre ? pre.split('.') : [] }; };
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] < y.n[i] ? -1 : 1;
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i], q = y.pre[i];
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1;
    if (p === q) continue;
    const pn = /^\d+$/.test(p), qn = /^\d+$/.test(q);
    if (pn && qn) return Number(p) < Number(q) ? -1 : 1;
    if (pn !== qn) return pn ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

// fetch says only "fetch failed"; the cause names what went wrong (ENOTFOUND, ECONNREFUSED, a certificate error)
const why = (e, what) => e.name === 'TimeoutError' ? what + ' did not answer' : e.message === 'fetch failed' ? 'no connection to ' + what + (e.cause && e.cause.code ? ' (' + e.cause.code + ')' : '') : e.message;

const sameOrigin = (req) => {
  const host = req.headers.host || '', site = req.headers['sec-fetch-site'], origin = req.headers.origin;
  return (!site || site === 'same-origin') && (!origin || origin === 'http://' + host) && /^application\/json\b/i.test(req.headers['content-type'] || '');
};

export function updateApi({ dataDir, current, feed = '', platform = OS && ARCH ? OS + '-' + ARCH : '', fetchImpl = fetch, exit = (c) => process.exit(c), launch } = {}) {
  const enabled = !!(feed && allowedUrl(feed) && platform.startsWith('windows-') && dataDir && current);
  const dir = path.join(dataDir || '.', 'updates');
  const s = { state: 'idle', latest: null, error: null, checkedAt: 0, file: null };
  const view = () => ({ enabled, current, platform, state: s.state, error: s.error,
    latest: s.latest && { version: s.latest.version, published_at: s.latest.published_at, release_notes_url: s.latest.release_notes_url, size: s.latest.size } });

  async function check() {
    if (s.state === 'downloading') return;
    s.checkedAt = Date.now(); s.error = null;
    try {
      const r = await fetchImpl(feed, { signal: AbortSignal.timeout(15_000), headers: { accept: 'application/json' } });
      if (!r.ok) throw new Error('the release feed answered ' + r.status);
      const text = await r.text();
      if (text.length > MAX_FEED) throw new Error('the release feed is too large');
      const doc = JSON.parse(text), apps = doc && Array.isArray(doc.apps) ? doc.apps : [];
      const app = apps.map(cleanApp).find(a => a && a.id === APP_ID), pl = app && app.platforms[platform];
      if (!pl || !allowedUrl(pl.url) || compareVersions(app.version, current) <= 0) { s.latest = null; s.state = 'current'; return; }
      if (!s.latest || s.latest.version !== app.version) { s.latest = { version: app.version, published_at: app.published_at, release_notes_url: app.release_notes_url, ...pl }; s.file = null; }
      s.state = s.file ? 'ready' : 'available';
    } catch (e) { s.state = 'error'; s.error = e instanceof SyntaxError ? 'the release feed is not JSON' : why(e, 'the release feed'); }
  }

  async function download() {
    const want = s.latest, ext = path.extname(new URL(want.url).pathname).toLowerCase();
    if (!['.exe', '.msi'].includes(ext)) throw new Error('the installer is not an .exe or .msi');
    await rm(dir, { recursive: true, force: true }); // only the newest installer is kept
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `Solvarium-${want.version}-setup${ext}`), part = file + '.part';
    const r = await fetchImpl(want.url, { signal: AbortSignal.timeout(30 * 60_000) });
    if (!r.ok || !r.body) throw new Error('the download answered ' + r.status);
    if (!allowedUrl(r.url || want.url)) throw new Error('the download was redirected to a URL that is not https');
    const hash = createHash('sha256'), out = createWriteStream(part);
    let n = 0;
    try {
      for await (const chunk of r.body) {
        n += chunk.length;
        if (n > want.size) throw new Error('the download is larger than the release feed says');
        hash.update(chunk);
        if (!out.write(chunk)) await new Promise(ok => out.once('drain', ok));
      }
      await new Promise((ok, no) => out.end(e => (e ? no(e) : ok())));
    } catch (e) { out.destroy(); await rm(part, { force: true }); throw e; }
    if (n !== want.size || hash.digest('hex') !== want.sha256) { await rm(part, { force: true }); throw new Error('the download does not match the release feed (size or SHA-256); it was deleted'); }
    await rename(part, file);
    return file;
  }

  const startInstaller = launch || ((file) => {
    const [cmd, args] = file.endsWith('.msi') ? ['msiexec', ['/i', file]] : [file, []];
    spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', e => console.error('installer: ' + e.message)).unref();
  });

  const send = (res, code, j) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(j)); };

  return async function handle(req, res, pathname) {
    const action = pathname.slice('/api/desktop/update'.length);
    if (!['', '/check', '/download', '/install'].includes(action)) return send(res, 404, { error: 'not found' });
    if (!action) {
      if (req.method !== 'GET') return send(res, 405, { error: 'GET only' });
      if (enabled && s.state !== 'downloading' && Date.now() - s.checkedAt > RECHECK_MS) await check();
      return send(res, 200, view());
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
    if (!sameOrigin(req)) return send(res, 403, { error: 'cross-site' });
    if (!enabled) return send(res, 409, { error: 'updates are off in this build' });
    if (action === '/check') { await check(); return send(res, 200, view()); }
    if (action === '/download') {
      if (!s.latest || (s.state !== 'available' && s.state !== 'error')) return send(res, 409, { error: 'no update to download', ...view() });
      s.state = 'downloading'; s.error = null;
      download().then(f => { s.file = f; s.state = 'ready'; }, e => { s.state = 'error'; s.error = why(e, 'the download server'); });
      return send(res, 202, view());
    }
    if (s.state !== 'ready' || !s.file) return send(res, 409, { error: 'the installer is not downloaded and checked yet', ...view() });
    try { startInstaller(s.file); } catch (e) { s.state = 'error'; s.error = 'the installer did not start: ' + e.message; return send(res, 500, view()); }
    res.on('finish', () => exit(EXIT_FOR_INSTALL));
    return send(res, 200, { ...view(), state: 'installing' });
  };
}
