// RS-DESK.3: the desktop app's updater, mounted by sidecar/server.mjs under /api/desktop/update. It reads the RS-SVC.1 release feed
// (GET /v1/apps/release_info, app id "solvarium"), offers a newer version, downloads the installer into <data dir>/updates and keeps it only
// when its size and SHA-256 match the feed, then starts it and exits with code 75, which tells src/main.rs to close the window.
//   GET  /api/desktop/update            { enabled, current, platform, state, latest, error }   (checks the feed at most every 6 h)
//   POST /api/desktop/update/check      check now
//   POST /api/desktop/update/download   start the download of the offered version
//   POST /api/desktop/update/install    start the verified installer and quit
// Off (enabled: false) without a feed URL and a release public key (SOLVARIUM_UPDATE_FEED, SOLVARIUM_UPDATE_PUBKEY, baked into the release
// build by main.rs) or on an OS without an installer step yet. RS-DESK.4: a release is offered only when its platform entry carries the release
// key's Ed25519 signature of signedMessage(version, platform, sha256) (sidecar/release-sign.mjs makes it), so a feed server that is broken into
// cannot offer its own installer: the download must match the signed hash. The feed is a trust boundary: its answer goes through the same checks the server applies (cleanApp). URLs must be https; plain
// http only to a loopback host (the tests). POSTs need a same-origin JSON request, so another website cannot start a download or install.
import { createHash, createPublicKey, verify } from 'node:crypto';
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

/** The bytes the release key signs: app, version and platform are bound in, so an old signed installer cannot be relabelled as new. */
export const signedMessage = (version, platform, sha256) => Buffer.from(`${APP_ID}-update
${version}
${platform}
${sha256}`);
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');
/** A raw 32-byte Ed25519 public key in base64 as a KeyObject, else null. */
export function publicKeyFrom(b64) {
  const raw = typeof b64 === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(b64) ? Buffer.from(b64, 'base64') : null;
  try { return raw && raw.length === 32 ? createPublicKey({ key: Buffer.concat([SPKI_ED25519, raw]), format: 'der', type: 'spki' }) : null; } catch { return null; }
}

const sameOrigin = (req) => {
  const host = req.headers.host || '', site = req.headers['sec-fetch-site'], origin = req.headers.origin;
  return (!site || site === 'same-origin') && (!origin || origin === 'http://' + host) && /^application\/json\b/i.test(req.headers['content-type'] || '');
};

const isDisabledFlag = (raw) => ['', '0', 'off', 'none', 'false'].includes(String(raw || '').trim().toLowerCase());

function scoreManifestAsset(name, platform) {
  const lower = String(name).toLowerCase();
  if (platform.startsWith('macos-')) {
    if (lower.endsWith('-mac-universal.dmg')) return 100;
    if (lower === 'solvarium-desktop-mac.dmg') return 90;
    if (platform.endsWith('aarch64') && (lower.endsWith('-mac-arm64.dmg') || (lower.includes('aarch64') && lower.endsWith('.dmg')))) return 85;
    if (platform.endsWith('x86_64') && (lower.endsWith('-mac-x64.dmg') || (lower.includes('x86_64') && lower.endsWith('.dmg')))) return 85;
    return lower.endsWith('.dmg') ? 50 : 0;
  }
  if (platform.startsWith('windows-')) {
    if (lower.endsWith('-setup.exe') && lower !== 'solvarium-desktop-setup.exe') return 100;
    if (lower === 'solvarium-desktop-setup.exe') return 90;
    if (lower.endsWith('.msi')) return 70;
    return lower.endsWith('.exe') ? 50 : 0;
  }
  if (platform.startsWith('linux-')) {
    if (lower.endsWith('.appimage') && lower !== 'solvarium-desktop-x86_64.appimage') return 100;
    if (lower.endsWith('.appimage')) return 90;
    return lower.endsWith('.deb') ? 80 : 0;
  }
  return 0;
}

export function selectManifestAsset(assets, platform) {
  if (!assets || typeof assets !== 'object') return null;
  let best = null;
  for (const [name, meta] of Object.entries(assets)) {
    const score = scoreManifestAsset(name, platform);
    if (!score || !meta || typeof meta.url !== 'string' || !allowedUrl(meta.url)) continue;
    const cand = { name, url: meta.url, size: Number(meta.size) || 0, sha256: String(meta.sha256 || '').toLowerCase() };
    if (!best || score > best.score || (score === best.score && cand.name < best.asset.name)) best = { score, asset: cand };
  }
  return best ? best.asset : null;
}

function deriveGithubReleaseUrl(candidateUrl, tag) {
  if (!tag) return null;
  try {
    const u = new URL(candidateUrl);
    if (u.protocol !== 'https:' || u.hostname !== 'github.com') return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length < 3 || parts[2] !== 'releases') return null;
    return `https://github.com/${parts[0]}/${parts[1]}/releases/tag/${tag}`;
  } catch { return null; }
}

export function updateApi({ dataDir, current, feed = '', pubkey = '', manifest = '', platform = OS && ARCH ? OS + '-' + ARCH : '', fetchImpl = fetch, exit = (c) => process.exit(c), launch } = {}) {
  const key = publicKeyFrom(pubkey);
  const signedEnabled = !!(feed && allowedUrl(feed) && key && platform.startsWith('windows-') && dataDir && current);
  const manifestUrl = String(manifest || '').trim();
  const manifestEnabled = !signedEnabled && !isDisabledFlag(manifestUrl) && allowedUrl(manifestUrl) && !!current;
  const mode = signedEnabled ? 'signed' : manifestEnabled ? 'manifest' : 'off';
  const enabled = mode !== 'off';
  const dir = path.join(dataDir || '.', 'updates');
  const s = { state: 'idle', latest: null, error: null, checkedAt: 0, file: null };
  const view = () => ({
    enabled,
    mode,
    canInstall: mode === 'signed',
    current,
    platform,
    state: s.state,
    error: s.error,
    latest: s.latest && (mode === 'manifest'
      ? { version: s.latest.version, tag: s.latest.tag, published_at: s.latest.published_at, release_notes_url: s.latest.release_notes_url, download_url: s.latest.url, asset_name: s.latest.asset_name, size: s.latest.size }
      : { version: s.latest.version, published_at: s.latest.published_at, release_notes_url: s.latest.release_notes_url, size: s.latest.size }),
  });

  async function checkManifest() {
    s.checkedAt = Date.now(); s.error = null;
    try {
      const r = await fetchImpl(manifestUrl, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } });
      if (r.url && !allowedUrl(r.url)) { s.latest = null; s.state = 'error'; s.error = 'Update manifest redirected to an insecure URL'; return; }
      if (!r.ok) { s.latest = null; s.state = r.status === 404 ? 'current' : 'offline'; s.error = r.status === 404 ? null : 'Update server answered HTTP ' + r.status; return; }
      const text = await r.text();
      if (text.length > MAX_FEED) { s.latest = null; s.state = 'error'; s.error = 'Update manifest is too large'; return; }
      const doc = JSON.parse(text);
      const version = String(doc && doc.version || '').trim().replace(/^v/, '');
      if (!version || compareVersions(version, current) <= 0) { s.latest = null; s.state = 'current'; return; }
      const tag = String(doc.tag || '').trim() || ('v' + version);
      const asset = selectManifestAsset(doc.assets, platform);
      const explicitNotes = [doc.releaseNotesUrl, doc.release_notes_url].find((u) => typeof u === 'string' && allowedUrl(u)) || null;
      const releaseNotesUrl = explicitNotes || (asset && deriveGithubReleaseUrl(asset.url, tag)) || deriveGithubReleaseUrl(manifestUrl, tag) || null;
      const downloadUrl = (asset && asset.url) || releaseNotesUrl || '';
      if (!allowedUrl(downloadUrl)) { s.latest = null; s.state = 'current'; return; }
      s.latest = { version, tag, published_at: doc.publishedAt || doc.published_at || null, release_notes_url: releaseNotesUrl, asset_name: asset ? asset.name : null, url: downloadUrl, size: asset ? asset.size : 0, sha256: asset ? asset.sha256 : '' };
      s.file = null;
      s.state = 'available';
    } catch (e) {
      s.latest = null;
      if (e instanceof SyntaxError) { s.state = 'error'; s.error = 'Update manifest is not valid JSON'; }
      else { s.state = 'offline'; s.error = 'Could not reach the update server (offline)'; }
    }
  }

  async function check() {
    if (mode === 'manifest') return checkManifest();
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
      if (!pl.sig || !verify(null, signedMessage(app.version, platform, pl.sha256), key, Buffer.from(pl.sig, 'base64'))) {
        s.latest = null; s.state = 'error'; s.error = `release ${app.version} is not signed with the Solvarium release key; it is not offered`; console.error('updater: ' + s.error); return;
      }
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
    if (mode !== 'signed') return send(res, 409, { error: 'automatic install requires a signed release feed; download the installer from GitHub Releases' });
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
