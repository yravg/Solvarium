// RS-SVC.1 release feed for the desktop app and its launcher (modelled on the craft-launcher feed, nothing copied):
//   GET /v1/apps/release_info -> { apps: [{ id, name, version, published_at, release_notes_url, platforms: { '<os>-<arch>': { url, sha256, size, sig? } } }] }
// sig (RS-DESK.4): the release key's Ed25519 signature of the installer (engine-rs/crates/solvarium-desktop/sidecar/release-sign.mjs); the desktop updater requires it.
// Public and read-only. The source is releases.json in SCHEDMATE_DATA_DIR, written by the release job in exactly that shape; no file, no
// data dir or an unreadable file answers { apps: [] }. The file is a trust boundary: every entry is checked, a malformed one is dropped
// (an app without one valid platform too), and neither the path nor a parse error reaches the response (server log only).
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { securityHeaders } from './hardening.mjs';

const MAX_FILE = 1024 * 1024;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/, VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]{1,64})?$/;
const PLATFORM = /^(?:windows|macos|linux)-(?:x86_64|aarch64)$/, SHA256 = /^[0-9a-f]{64}$/i, SIG = /^[A-Za-z0-9+/]{86}==$/; // sig: base64 Ed25519 (RS-DESK.4)
const httpsUrl = (u) => { try { return typeof u === 'string' && u.length <= 2048 && new URL(u).protocol === 'https:' ? u : null; } catch { return null; } };
const isoDate = (d) => { const t = typeof d === 'string' ? Date.parse(d) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : null; };
const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);

export function cleanApp(a) {
  if (!obj(a) || !ID.test(a.id) || typeof a.name !== 'string' || !a.name.trim() || a.name.length > 100 || !VERSION.test(a.version)) return null;
  const published_at = isoDate(a.published_at);
  if (!published_at || !obj(a.platforms)) return null;
  const platforms = {};
  for (const [k, p] of Object.entries(a.platforms)) {
    const url = obj(p) && httpsUrl(p.url);
    if (!PLATFORM.test(k) || !url || !SHA256.test(p.sha256) || !Number.isSafeInteger(p.size) || p.size <= 0 || (p.sig !== undefined && !SIG.test(p.sig))) continue;
    platforms[k] = { url, sha256: p.sha256.toLowerCase(), size: p.size, ...(p.sig ? { sig: p.sig } : {}) };
  }
  if (!Object.keys(platforms).length) return null;
  return { id: a.id, name: a.name.trim(), version: a.version, published_at, release_notes_url: httpsUrl(a.release_notes_url), platforms };
}

async function readReleases(dataDir) {
  if (!dataDir) return { apps: [] };
  let text;
  try { text = await readFile(join(dataDir, 'releases.json'), 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT') console.error('release feed: cannot read releases.json:', e.code);
    return { apps: [] };
  }
  let doc;
  try { doc = text.length <= MAX_FILE ? JSON.parse(text) : null; } catch { doc = null; }
  if (!obj(doc) || !Array.isArray(doc.apps)) { console.error('release feed: releases.json is not { apps: [...] }'); return { apps: [] }; }
  const seen = new Set();
  return { apps: doc.apps.map(cleanApp).filter(a => a && !seen.has(a.id) && seen.add(a.id)) };
}

export function releaseRoutes({ env = process.env } = {}) {
  return [['GET', /^\/v1\/apps\/release_info$/, async ({ res }) => {
    const out = await readReleases(env.SCHEDMATE_DATA_DIR);
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300', ...securityHeaders() });
    res.end(JSON.stringify(out));
  }]];
}
