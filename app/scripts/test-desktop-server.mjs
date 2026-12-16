// RS-DESK.2 the desktop app's local server (engine-rs/crates/solvarium-desktop/sidecar/server.mjs = deploy/serve.mjs with the app's API
// modules, the Tauri sidecar): bundled exactly as the SEA build bundles it, started with node (or DESKTOP_SERVER_EXE=<the built SEA>) on a free 127.0.0.1 port and a temp data dir.
// /healthz, the page, model setup with keys hidden and kept in the data dir, cross-site 403, a foreign Host 403 (DNS rebinding),
// the library from <data>/library.json, the updater route (RS-DESK.3, test:desktop-update has its logic), exit when the parent closes stdin, and no start on a non-loopback address. Usage: npm run test:desktop-server
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const DEFAULT_RUST_EXE = fileURLToPath(new URL('../../engine-rs/target/release/solvarium-server' + (process.platform === 'win32' ? '.exe' : ''), import.meta.url));
const EXE = process.env.DESKTOP_SERVER_EXE || (existsSync(DEFAULT_RUST_EXE) ? DEFAULT_RUST_EXE : ''); // native Rust solvarium-server binary (RSF-22) or JS fallback
const SIDE = fileURLToPath(new URL('../../engine-rs/crates/solvarium-desktop/sidecar/', import.meta.url));
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  x ' + m); } };

const tmp = mkdtempSync(path.join(tmpdir(), 'desk-'));
const dist = path.join(tmp, 'dist'), data = path.join(tmp, 'data'), lib = path.join(tmp, 'lib');
for (const d of [dist, data, lib]) mkdirSync(d, { recursive: true });
writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>desk</title>');
writeFileSync(path.join(lib, 'plan.xer'), 'ERMHDR');
writeFileSync(path.join(data, 'library.json'), JSON.stringify({ folders: [lib] }));
const bundleFile = path.join(tmp, 'server.cjs');
await (await import(pathToFileURL(SIDE + 'build.mjs').href)).bundle(bundleFile);
ok(existsSync(bundleFile), 'sidecar bundles into one file');

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const start = (env) => {
  const ch = spawn(EXE || process.execPath, EXE ? [] : [bundleFile], { env: { PATH: process.env.PATH, SCHEDMATE_DATA_DIR: data, SCHEDMATE_DIST_DIR: dist, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  ch.out = ''; ch.stdout.on('data', d => { ch.out += d; }); ch.stderr.on('data', d => { ch.out += d; });
  ch.done = new Promise(r => ch.on('exit', code => r(code)));
  return ch;
};

// refuses a non-loopback address
for (const HOST of ['0.0.0.0', '192.168.1.5', '::']) {
  const ch = start({ HOST, PORT: String(await freePort()) });
  const code = await Promise.race([ch.done, new Promise(r => setTimeout(() => r('still running'), 8000))]);
  if (code === 'still running') ch.kill();
  ok(code !== 0 && code !== 'still running' && /loopback/.test(ch.out), 'refuses to bind ' + HOST + ': ' + code + ' ' + ch.out.trim());
}

const port = await freePort(), base = 'http://127.0.0.1:' + port;
const ch = start({ HOST: '127.0.0.1', PORT: String(port) });
try {
  let up = false;
  for (let i = 0; i < 100 && !up; i++) { try { up = (await fetch(base + '/healthz')).ok; } catch { await new Promise(r => setTimeout(r, 100)); } }
  ok(up, '/healthz answers: ' + ch.out);
  const h = await (await fetch(base + '/healthz')).json();
  ok(h.ok === true && typeof h.version === 'string' && h.version !== 'dev', '/healthz carries the build version baked into the bundle: ' + JSON.stringify(h));
  ok(/desk/.test(await (await fetch(base + '/')).text()), 'serves the dist named by SCHEDMATE_DIST_DIR');

  const KEY = 'sk-desktop-test-1234567890abcd';
  let r = await fetch(base + '/api/model-setup', { method: 'PUT', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ provider: { id: 'openrouter', apiKey: KEY } }) });
  let t = await r.text();
  ok(r.status === 200 && !t.includes(KEY) && JSON.parse(t).providers.openrouter.keySet === true, 'PUT a key from the page origin: saved, answer has keySet and no key');
  t = await (await fetch(base + '/api/model-setup')).text();
  ok(!t.includes(KEY) && JSON.parse(t).providers.openrouter.keyHint, 'GET /api/model-setup hides the key (hint only)');
  ok(readFileSync(path.join(data, 'model-setup.local.json'), 'utf8').includes(KEY), 'the key lives in the data dir (SCHEDMATE_DATA_DIR)');

  r = await fetch(base + '/api/model-setup', { method: 'PUT', headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' }, body: JSON.stringify({ on: true }) });
  ok(r.status === 403, 'cross-site PUT -> 403: ' + r.status);
  r = await fetch(base + '/api/library', { headers: { 'sec-fetch-site': 'cross-site' } });
  ok(r.status === 403, 'cross-site library read -> 403: ' + r.status);
  const raw = (host) => new Promise((resolve, reject) => {
    const s = net.connect(port, '127.0.0.1', () => s.write(`GET /healthz HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`));
    let b = ''; s.on('data', d => { b += d; }); s.on('end', () => resolve(b.split('\r\n')[0])); s.on('error', reject);
  });
  for (const host of ['evil.example:' + port, 'evil.example', '127.0.0.1:' + (port + 1)]) {
    const line = await raw(host);
    ok(/^HTTP\/1\.1 403/.test(line), 'foreign Host ' + host + ' -> 403 (DNS rebinding): ' + line);
  }
  ok(/^HTTP\/1\.1 200/.test(await raw('localhost:' + port)), 'Host localhost:<port> is accepted');

  const L = await (await fetch(base + '/api/library')).json();
  ok(L.files?.some(f => f.rel === 'plan.xer'), 'library folders come from <data>/library.json: ' + JSON.stringify(L).slice(0, 160));

  const U = await (await fetch(base + '/api/desktop/update')).json();
  ok(U.enabled === false && U.state === 'idle', 'RS-DESK.3 updater mounted, off without SOLVARIUM_UPDATE_FEED: ' + JSON.stringify(U));

  ch.stdin.end();
  const code = await Promise.race([ch.done, new Promise(r => setTimeout(() => r('still running'), 8000))]);
  ok(code === 0, 'exits when the parent closes stdin (the desktop app ended or crashed): ' + code);
} finally {
  if (ch.exitCode === null) ch.kill();
  await ch.done;
  rmSync(tmp, { recursive: true, force: true });
}

console.log(fails ? `FAIL  desktop server: ${fails} of ${n} checks failed` : `PASS  desktop server: ${n} checks`);
process.exitCode = fails ? 1 : 0; // no process.exit: open fetch sockets trip a libuv assert on Windows
