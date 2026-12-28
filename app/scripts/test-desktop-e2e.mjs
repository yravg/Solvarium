// RS-DESK.4 end-to-end test of the built Windows installer (cargo tauri build): silent NSIS install into a temp folder, the installed app
// starts its local server (data in a temp SOLVARIUM_DATA_DIR, never the user's app data), serves the app, offers a signed update from a local
// https feed (self-signed certificate via NODE_EXTRA_CA_CERTS), downloads and checks it, "install" makes the whole app quit (sidecar exit 75 ->
// main.rs), a normal close kills the server, and the silent uninstall removes it. dist ships once (main exe small, dist next to it).
// Needs: Windows, the NSIS installer (DESKTOP_INSTALLER or engine-rs/.../target/release/bundle/nsis/*-setup.exe), openssl (Git for Windows has
// one). SKIPS (exit 0) without them, and when Solvarium is already installed for this user (it would replace that install).
// Usage: node scripts/test-desktop-e2e.mjs   (CI: .github/workflows/desktop.yml after the build)
import { spawn, execFileSync } from 'node:child_process';
import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import https from 'node:https';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, copyFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { platformEntry, publicKeyB64 } from '../../engine-rs/crates/solvarium-desktop/sidecar/release-sign.mjs';

const CRATE = fileURLToPath(new URL('../../engine-rs/crates/solvarium-desktop/', import.meta.url));
const skip = (why) => { console.log('SKIP  desktop e2e: ' + why); process.exit(0); };
if (process.platform !== 'win32') skip('Windows only');
const nsisDir = path.join(CRATE, 'target/release/bundle/nsis');
const installer = process.env.DESKTOP_INSTALLER || (existsSync(nsisDir) && readdirSync(nsisDir).filter(f => /-setup\.exe$/.test(f)).map(f => path.join(nsisDir, f))[0]);
if (!installer || !existsSync(installer)) skip('no NSIS installer (run cargo tauri build in ' + CRATE + ')');
const UNINSTALL_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Solvarium';
const regHas = () => { try { execFileSync('reg', ['query', UNINSTALL_KEY], { stdio: 'pipe' }); return true; } catch { return false; } };
if (regHas()) skip('Solvarium is installed for this user; this test would replace that install');
let openssl = 'openssl';
try { execFileSync(openssl, ['version'], { stdio: 'pipe' }); } catch {
  openssl = 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe';
  if (!existsSync(openssl)) skip('no openssl for the test certificate');
}

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ok ' : '  x ') + m); if (!c) fails++; };
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const v = await f(); if (v) return v; await wait(200); } return null; };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const portOpen = async (port) => { try { await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(1000) }); return true; } catch { return false; } };

const tmp = mkdtempSync(path.join(tmpdir(), 'desk-e2e-')), dir = path.join(tmp, 'app'), data = path.join(tmp, 'data');
let feedServer = null, app = null;
try {
  // install
  execFileSync(installer, ['/S', '/D=' + dir], { stdio: 'inherit' });
  const exe = existsSync(dir) && readdirSync(dir).find(f => /\.exe$/i.test(f) && !/^(uninstall|solvarium-server|solvarium-mcp)/i.test(f));
  ok(!!exe && existsSync(path.join(dir, 'solvarium-server.exe')) && existsSync(path.join(dir, 'solvarium-mcp.exe')) && existsSync(path.join(dir, 'dist', 'index.html')), 'silent install: app, solvarium-server, solvarium-mcp and dist in ' + dir + ': ' + (existsSync(dir) ? readdirSync(dir).join(', ') : 'missing'));
  ok(existsSync(path.join(dir, 'solvarium-mcp.exe')) && /solvarium-mcp/.test(execFileSync(path.join(dir, 'solvarium-mcp.exe'), ['--help'], { encoding: 'utf8' })), 'installed solvarium-mcp.exe responds to --help');
  ok(!!exe && statSync(path.join(dir, exe)).size < 40 * 1048576, 'dist ships once: the main exe embeds only the start page (' + (exe ? (statSync(path.join(dir, exe)).size / 1048576).toFixed(1) : '?') + ' MB)');
  ok(regHas(), 'uninstall entry registered');

  // a local https release feed with a signed 0.1.1 (the "installer" is a copy of whoami.exe: it runs and exits)
  const curVer = JSON.parse(readFileSync(path.join(CRATE, 'tauri.conf.json'), 'utf8')).version;
  const nextVer = curVer.replace(/(\d+)$/, (m) => String(Number(m) + 1));
  const nextSetup = `Solvarium-${nextVer}-setup.exe`;
  execFileSync(openssl, ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', path.join(tmp, 'ca-k.pem'), '-out', path.join(tmp, 'ca.pem'),
    '-days', '1', '-subj', '/CN=Solvarium Test CA', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign'], { stdio: 'pipe' });
  execFileSync(openssl, ['req', '-new', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', path.join(tmp, 'k.pem'), '-out', path.join(tmp, 'leaf.csr'),
    '-subj', '/CN=127.0.0.1'], { stdio: 'pipe' });
  writeFileSync(path.join(tmp, 'ext.cnf'), 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:127.0.0.1\n');
  execFileSync(openssl, ['x509', '-req', '-in', path.join(tmp, 'leaf.csr'), '-CA', path.join(tmp, 'ca.pem'), '-CAkey', path.join(tmp, 'ca-k.pem'), '-CAcreateserial',
    '-out', path.join(tmp, 'c.pem'), '-days', '1', '-extfile', path.join(tmp, 'ext.cnf')], { stdio: 'pipe' });
  const fake = path.join(tmp, 'fake-setup.exe');
  copyFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'whoami.exe'), fake);
  const bytes = readFileSync(fake), key = generateKeyPairSync('ed25519').privateKey;
  let feedUrl = '';
  feedServer = https.createServer({ key: readFileSync(path.join(tmp, 'k.pem')), cert: readFileSync(path.join(tmp, 'c.pem')) }, (req, res) => {
    if (req.url === '/feed') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ apps: [{ id: 'solvarium', name: 'Solvarium', version: nextVer, published_at: '2026-10-17T08:00:00Z',
        platforms: { 'windows-x86_64': platformEntry({ key: createPrivateKey(key.export({ format: 'pem', type: 'pkcs8' })), version: nextVer, platform: 'windows-x86_64', url: feedUrl + nextSetup, bytes }) } }] }));
    }
    if (req.url === '/' + nextSetup) { res.writeHead(200); return res.end(bytes); }
    res.writeHead(404); res.end();
  });
  await new Promise(r => feedServer.listen(0, '127.0.0.1', r));
  feedUrl = `https://127.0.0.1:${feedServer.address().port}/`;

  // run the installed app
  const launch = () => spawn(path.join(dir, exe), [], { env: { ...process.env, SOLVARIUM_DATA_DIR: data, SOLVARIUM_UPDATE_FEED: feedUrl + 'feed', SOLVARIUM_UPDATE_PUBKEY: publicKeyB64(key), NODE_EXTRA_CA_CERTS: path.join(tmp, 'ca.pem') }, stdio: 'ignore' });
  app = launch();
  app.done = new Promise(r => app.on('exit', (code) => r(code)));
  const port = await until(async () => { try { const p = Number(readFileSync(path.join(data, 'server-port'), 'utf8')); return (await portOpen(p)) && p; } catch { return null; } }, 30000);
  ok(!!port, 'the installed app starts its server on the port saved in SOLVARIUM_DATA_DIR: ' + port + (port ? '' : ' log: ' + (existsSync(path.join(data, 'server.log')) ? readFileSync(path.join(data, 'server.log'), 'utf8') : 'none')));
  if (!port) throw new Error('no server');
  const base = `http://127.0.0.1:${port}`;
  ok(/<div id="root">/.test(await (await fetch(base + '/')).text()), 'serves the app from the installed dist');
  let u = await (await fetch(base + '/api/desktop/update')).json();
  ok(u.enabled && u.current === curVer && u.state === 'available' && u.latest?.version === nextVer, 'signed update offered over https, current version from the app: ' + JSON.stringify(u));
  const post = (a) => fetch(base + '/api/desktop/update/' + a, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  ok((await post('download')).status === 202, 'download starts');
  u = await until(async () => { const x = await (await fetch(base + '/api/desktop/update')).json(); return x.state !== 'downloading' && x; }, 30000);
  ok(u?.state === 'ready' && readFileSync(path.join(data, 'updates', nextSetup)).equals(bytes), 'download checked and kept: ' + u?.state + ' ' + (u?.error || ''));
  const sidecarPid = Number(execFileSync('powershell', ['-NoProfile', '-Command', `(Get-NetTCPConnection -LocalPort ${port} -State Listen).OwningProcess`], { encoding: 'utf8' }).trim());
  ok((await post('install')).status === 200, 'install accepted');
  const code = await Promise.race([app.done, wait(15000).then(() => 'still running')]);
  ok(code === 0 && !(await portOpen(port)) && !alive(sidecarPid), 'the whole app quits after starting the installer (sidecar exit 75 -> main.rs): exit ' + code);

  // a normal close (WM_CLOSE) stops the server too
  app = launch();
  app.done = new Promise(r => app.on('exit', (c) => r(c)));
  ok(!!(await until(() => portOpen(port), 30000)), 'second start reuses the saved port ' + port);
  execFileSync('taskkill', ['/PID', String(app.pid)], { stdio: 'pipe' });
  await Promise.race([app.done, wait(15000)]);
  ok(!!(await until(async () => !(await portOpen(port)), 10000)), 'closing the window stops the server');
} catch (e) {
  ok(false, 'e2e aborted: ' + e.message);
} finally {
  if (app && app.exitCode === null && alive(app.pid)) execFileSync('taskkill', ['/F', '/T', '/PID', String(app.pid)], { stdio: 'pipe' });
  if (feedServer) feedServer.close();
  const un = path.join(dir, 'uninstall.exe');
  if (existsSync(un)) {
    execFileSync(un, ['/S'], { stdio: 'inherit' });
    await until(() => !regHas(), 30000);
    ok(!regHas(), 'silent uninstall removes the uninstall entry');
  }
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
console.log(fails ? `FAIL  desktop e2e: ${fails} of ${n} checks failed` : `PASS  desktop e2e: ${n} checks`);
process.exitCode = fails ? 1 : 0;
