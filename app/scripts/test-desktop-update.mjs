// RS-DESK.3 the desktop updater (engine-rs/crates/solvarium-desktop/sidecar/update.mjs) against a local release feed and download server:
// version order, URL rule, off without a feed or on a non-Windows platform, a newer version offered and an equal / older one not, a feed
// entry that breaks the server's rules ignored, same-origin JSON POSTs only, download kept only when size and SHA-256 match, an oversized
// or wrong download deleted, install starts the checked file and exits with 75 (main.rs then quits). RS-DESK.4: off without the release
// public key; an unsigned entry, another key's signature or a signature of another version is not offered; release-sign.mjs makes entries
// that pass, and refuses to overwrite a key file. Usage: npm run test:desktop-update
import http from 'node:http';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compareVersions, allowedUrl, updateApi, EXIT_FOR_INSTALL, signedMessage, publicKeyFrom } from '../../engine-rs/crates/solvarium-desktop/sidecar/update.mjs';
import { platformEntry, publicKeyB64 } from '../../engine-rs/crates/solvarium-desktop/sidecar/release-sign.mjs';

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  x ' + m); } };

// version order (semver precedence)
for (const [a, b, want] of [['1.2.3', '1.2.3', 0], ['1.2.4', '1.2.3', 1], ['1.10.0', '1.9.9', 1], ['2.0.0', '10.0.0', -1], ['1.0.0-rc.1', '1.0.0', -1],
  ['1.0.0-alpha', '1.0.0-alpha.1', -1], ['1.0.0-alpha.2', '1.0.0-alpha.10', -1], ['1.0.0-alpha.1', '1.0.0-alpha.beta', -1], ['1.0.0-beta', '1.0.0-alpha', 1], ['1.0.0+b7', '1.0.0', 0]]) {
  ok(compareVersions(a, b) === want && compareVersions(b, a) === -want, `compareVersions(${a}, ${b}) = ${want}: ${compareVersions(a, b)}`);
}
ok(allowedUrl('https://x.example/a.exe') && allowedUrl('http://127.0.0.1:9/a') && !allowedUrl('http://x.example/a.exe') && !allowedUrl('file:///c:/a.exe') && !allowedUrl('nope'),
  'URLs: https, or http to a loopback host only');

// the release feed and download server
const BIN = Buffer.from('MZ fake installer '.repeat(5000)), SHA = createHash('sha256').update(BIN).digest('hex');
let feed = null;
const files = http.createServer((req, res) => {
  if (req.url === '/feed') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(typeof feed === 'string' ? feed : JSON.stringify(feed)); }
  if (req.url.startsWith('/Solvarium')) { res.writeHead(200); return res.end(req.url.includes('big') ? Buffer.concat([BIN, BIN]) : req.url.includes('bad') ? Buffer.from(BIN).fill(65, 0, 2) : BIN); }
  res.writeHead(404); res.end();
});
await new Promise(r => files.listen(0, '127.0.0.1', r));
const srv = 'http://127.0.0.1:' + files.address().port;
const KEY = generateKeyPairSync('ed25519').privateKey, OTHER = generateKeyPairSync('ed25519').privateKey, PUB = publicKeyB64(KEY);
const sigOf = (version, key = KEY) => sign(null, signedMessage(version, 'windows-x86_64', SHA), key).toString('base64');
const release = (version, file = 'Solvarium-setup.exe', extra = {}) => ({ apps: [{ id: 'solvarium', name: 'Solvarium', version, published_at: '2026-10-17T08:00:00Z',
  platforms: { 'windows-x86_64': { url: 'https://example.invalid/' + file, sha256: SHA, size: BIN.length, sig: sigOf(version), ...extra } } }] });
// cleanApp only passes https URLs; the tests swap in the local http URL after the server-side check by serving it through fetchImpl
const fetchImpl = (u, o) => fetch(String(u).replace('https://example.invalid/', srv + '/'), o);

const tmp = mkdtempSync(path.join(tmpdir(), 'desk-upd-'));
const mount = async (opts) => {
  const h = updateApi({ dataDir: tmp, current: '1.2.3', feed: srv + '/feed', pubkey: PUB, platform: 'windows-x86_64', fetchImpl, ...opts });
  const s = http.createServer((req, res) => h(req, res, new URL(req.url, 'http://x').pathname));
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + s.address().port;
  const post = (a, headers = { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }) => fetch(base + '/api/desktop/update/' + a, { method: 'POST', headers, body: '{}' });
  const get = async () => (await fetch(base + '/api/desktop/update')).json();
  return { s, base, post, get };
};
const waitDone = async (get) => { let u; for (let i = 0; i < 100; i++) { u = await get(); if (u.state !== 'downloading') return u; await new Promise(r => setTimeout(r, 50)); } return u; };

try {
  // off: no feed, a non-Windows platform, no current version
  for (const [label, o] of [['no feed', { feed: '' }], ['http feed to another host', { feed: 'http://example.com/feed' }], ['macOS', { platform: 'macos-aarch64' }], ['no version', { current: '' }],
    ['no release key', { pubkey: '' }], ['a malformed release key', { pubkey: 'abc=' }], ['a key of 31 bytes', { pubkey: Buffer.alloc(31, 1).toString('base64').padEnd(44, '=') }]]) {
    const m = await mount(o);
    const u = await m.get(), r = await m.post('check');
    ok(u.enabled === false && u.latest === null && r.status === 409, `off with ${label}: ${JSON.stringify(u)} POST ${r.status}`);
    m.s.close();
  }

  // equal and older versions are not offered; an entry the server would drop is ignored; a broken feed is an error
  for (const [label, f, state] of [['same version', release('1.2.3'), 'current'], ['older version', release('1.0.9'), 'current'], ['bad sha256', release('9.0.0', 'Solvarium-setup.exe', { sha256: 'xyz' }), 'current'],
    ['other app id', { apps: [{ ...release('9.0.0').apps[0], id: 'launcher' }] }, 'current'], ['not JSON', '<html>', 'error'],
    ['unsigned', release('9.0.0', 'Solvarium-setup.exe', { sig: undefined }), 'error'], ['signed by another key', release('9.0.0', 'Solvarium-setup.exe', { sig: sigOf('9.0.0', OTHER) }), 'error'],
    ['signature of an old version relabelled', release('9.0.0', 'Solvarium-setup.exe', { sig: sigOf('1.2.2') }), 'error']]) {
    feed = f;
    const m = await mount();
    const u = await m.get();
    ok(u.enabled && u.state === state && u.latest === null && (!/sign/.test(label) || /not signed with the Solvarium release key/.test(u.error)), `${label}: ${u.state} ${u.error || ''}`);
    m.s.close();
  }

  // a newer version: offered, POSTs same-origin JSON only, download checked, install starts it and exits 75
  feed = release('1.3.0', 'Solvarium-1.3.0-setup.exe');
  let launched = null, exitCode = null;
  const m = await mount({ launch: (f) => { launched = f; }, exit: (c) => { exitCode = c; } });
  let u = await m.get();
  ok(u.state === 'available' && u.latest.version === '1.3.0' && u.latest.size === BIN.length && u.current === '1.2.3', 'newer version offered: ' + JSON.stringify(u));
  ok(!JSON.stringify(u).includes('example.invalid') && !('sha256' in u.latest), 'the page sees no download URL or hash');
  for (const [label, headers] of [['cross-site', { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' }], ['other origin', { 'content-type': 'application/json', origin: 'https://evil.example' }],
    ['form post', { 'content-type': 'application/x-www-form-urlencoded' }]]) {
    ok((await m.post('download', headers)).status === 403, label + ' download -> 403');
  }
  ok((await m.post('install')).status === 409 && launched === null, 'install before a checked download -> 409');
  ok((await fetch(m.base + '/api/desktop/update/download')).status === 405 && (await m.post('nope')).status === 404, 'GET on an action 405, unknown action 404');
  ok((await m.post('download')).status === 202, 'download starts (202)');
  u = await waitDone(m.get);
  const kept = path.join(tmp, 'updates', 'Solvarium-1.3.0-setup.exe');
  ok(u.state === 'ready' && existsSync(kept) && readFileSync(kept).equals(BIN) && readdirSync(path.join(tmp, 'updates')).length === 1, 'download checked and kept: ' + u.state + ' ' + (u.error || ''));
  const r = await m.post('install'), j = await r.json();
  await new Promise(ok2 => setTimeout(ok2, 50));
  ok(r.status === 200 && j.state === 'installing' && launched === kept && exitCode === EXIT_FOR_INSTALL, `install starts the checked file and exits ${EXIT_FOR_INSTALL}: ${r.status} ${launched} ${exitCode}`);
  m.s.close();

  // a download that does not match is deleted; one larger than the feed says is cut off
  for (const [label, name] of [['wrong bytes', 'Solvarium-bad.exe'], ['too large', 'Solvarium-big.exe']]) {
    feed = release('1.4.0', name);
    const m2 = await mount({ launch: () => { launched = 'WRONG'; } });
    await m2.get(); await m2.post('download');
    const u2 = await waitDone(m2.get);
    const left = existsSync(path.join(tmp, 'updates')) ? readdirSync(path.join(tmp, 'updates')) : [];
    ok(u2.state === 'error' && /SHA-256|larger/.test(u2.error) && left.length === 0, `${label}: refused and deleted: ${u2.state} ${u2.error} ${left}`);
    ok((await m2.post('install')).status === 409 && launched !== 'WRONG', label + ': install refused');
    m2.s.close();
  }

  // an unreachable download server is named, not "fetch failed"
  feed = release('1.6.0', 'Solvarium-setup.exe');
  const closed = http.createServer(); await new Promise(r => closed.listen(0, '127.0.0.1', r)); const gone = closed.address().port; closed.close();
  const m4 = await mount({ fetchImpl: (u, o) => (String(u).includes('example.invalid') ? fetch('http://127.0.0.1:' + gone + '/x', o) : fetchImpl(u, o)) });
  await m4.get(); await m4.post('download');
  const u4 = await waitDone(m4.get);
  ok(u4.state === 'error' && /^no connection to the download server \(ECONNREFUSED\)$/.test(u4.error), 'unreachable download server: ' + u4.error);
  m4.s.close();

  // only .exe / .msi
  feed = release('1.5.0', 'Solvarium-setup.bat');
  const m3 = await mount();
  await m3.get(); await m3.post('download');
  const u3 = await waitDone(m3.get);
  ok(u3.state === 'error' && /\.exe or \.msi/.test(u3.error), 'a .bat download is refused: ' + u3.error);
  m3.s.close();
  // release-sign.mjs: keygen writes an owner-only key and prints its public half, entry makes a platform entry the updater accepts
  const SIGNER = path.resolve('../engine-rs/crates/solvarium-desktop/sidecar/release-sign.mjs'), keyFile = path.join(tmp, 'release.pem'), inst = path.join(tmp, 'inst.exe');
  const pub = execFileSync(process.execPath, [SIGNER, 'keygen', keyFile], { encoding: 'utf8' }).trim();
  ok(publicKeyFrom(pub) && readFileSync(keyFile, 'utf8').includes('PRIVATE KEY'), 'keygen: private key file and a public key: ' + pub);
  let refused = false; try { execFileSync(process.execPath, [SIGNER, 'keygen', keyFile], { stdio: 'pipe' }); } catch (e) { refused = /orphan/.test(e.stderr); }
  ok(refused, 'keygen refuses to overwrite a key file');
  writeFileSync(inst, BIN);
  const entry = JSON.parse(execFileSync(process.execPath, [SIGNER, 'entry', '--key', keyFile, '--version', '2.0.0', '--platform', 'windows-x86_64', '--url', 'https://example.invalid/Solvarium-2.0.0-setup.exe', inst], { encoding: 'utf8' }));
  ok(entry.sha256 === SHA && entry.size === BIN.length && entry.url.endsWith('2.0.0-setup.exe'), 'entry: hash and size of the file');
  feed = { apps: [{ id: 'solvarium', name: 'Solvarium', version: '2.0.0', published_at: '2026-10-17T08:00:00Z', platforms: { 'windows-x86_64': entry } }] };
  const m5 = await mount({ pubkey: pub });
  const u5 = await m5.get();
  ok(u5.state === 'available' && u5.latest.version === '2.0.0', 'an entry from release-sign.mjs is offered: ' + u5.state + ' ' + (u5.error || ''));
  m5.s.close();
  ok(platformEntry({ key: KEY, version: '1.0.0', platform: 'windows-x86_64', url: 'https://x/y.exe', bytes: BIN }).sig === sigOf('1.0.0'), 'platformEntry signs signedMessage');

  // desktop-latest.json manifest mode works on macOS / Linux / unsigned Windows with graceful offline fallback
  feed = {
    version: '1.5.0',
    tag: 'v1.5.0',
    publishedAt: '2026-12-28T12:00:00Z',
    assets: {
      'Solvarium-Desktop-1.5.0-mac-universal.dmg': { size: 99999, sha256: SHA, url: 'https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-1.5.0-mac-universal.dmg' },
      'Solvarium-Desktop-1.5.0-setup.exe': { size: 88888, sha256: SHA, url: 'https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-1.5.0-setup.exe' },
      'Solvarium-Desktop-1.5.0-x86_64.AppImage': { size: 77777, sha256: SHA, url: 'https://github.com/yravg/Solvarium/releases/download/v1.5.0/Solvarium-Desktop-1.5.0-x86_64.AppImage' },
    },
  };
  const mMac = await mount({ feed: '', pubkey: '', manifest: srv + '/feed', platform: 'macos-aarch64', current: '1.4.0' });
  const uMac = await mMac.get();
  ok(uMac.enabled === true && uMac.mode === 'manifest' && uMac.canInstall === false && uMac.state === 'available'
    && uMac.latest?.version === '1.5.0' && uMac.latest?.asset_name === 'Solvarium-Desktop-1.5.0-mac-universal.dmg'
    && uMac.latest?.release_notes_url === 'https://github.com/yravg/Solvarium/releases/tag/v1.5.0',
    'manifest mode offers universal macOS DMG with GitHub release notes: ' + JSON.stringify(uMac));
  ok((await mMac.post('download')).status === 409, 'manifest mode refuses unsigned automatic download/install (409)');
  mMac.s.close();

  const mOff = await mount({ feed: '', pubkey: '', manifest: 'http://127.0.0.1:' + gone + '/desktop-latest.json', platform: 'macos-aarch64', current: '1.4.0' });
  const uOff = await mOff.get();
  ok(uOff.enabled === true && uOff.mode === 'manifest' && uOff.state === 'offline' && uOff.latest === null,
    'manifest mode falls back gracefully when offline: ' + JSON.stringify(uOff));
  mOff.s.close();

} finally {
  files.close();
  rmSync(tmp, { recursive: true, force: true });
}

console.log(fails ? `FAIL  desktop update: ${fails} of ${n} checks failed` : `PASS  desktop update: ${n} checks`);
process.exitCode = fails ? 1 : 0;
