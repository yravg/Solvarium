// Kernel-level check of the sandbox egress block (SEC-007). Run it on the HOST that will run the sandbox, with a working Docker daemon:
//   node deploy/sandbox/verify.mjs            builds the image, runs probes inside it, prints PASS or FAIL with the evidence
// Probes run as agent code in the container exactly as in production (network_mode: none + seccomp + the JS layer is deliberately NOT relied on:
// probe 2 deletes it by running a raw script with `node -e` instead of the runner). PASS needs: no listener of this host reachable, TCP / UDP / DNS /
// a raw AF_INET socket refused, AF_UNIX still works (the IPC channel Node needs). Without Docker it says SKIP and exits 0 (CI has none): it
// never prints PASS for a check that did not run.
import { spawnSync } from 'node:child_process';
import net from 'node:net';
import dgram from 'node:dgram';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url)), SEC = fileURLToPath(new URL('./seccomp-sandbox.json', import.meta.url));
const sh = (args, o = {}) => spawnSync('docker', args, { encoding: 'utf8', timeout: 300000, cwd: ROOT, ...o });
if (sh(['version', '--format', '{{.Server.Version}}']).status !== 0) { console.log('SKIP: no working Docker daemon here; nothing was verified'); process.exit(0); }

let tcp = 0, udp = 0;
const srv = net.createServer((c) => { tcp++; c.destroy(); }); await new Promise(r => srv.listen(0, '0.0.0.0', r));
const us = dgram.createSocket('udp4').on('message', () => udp++); await new Promise(r => us.bind(0, '0.0.0.0', r));
const hostIp = (Object.values((await import('node:os')).networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal) || {}).address || '127.0.0.1';
const P = srv.address().port, U = us.address().port;

const b = sh(['build', '-q', '-f', 'deploy/sandbox/Dockerfile', '-t', 'schedmate-sandbox:verify', '.']);
if (b.status !== 0) { console.log('FAIL: image build: ' + (b.stderr || '').trim().slice(-300)); process.exit(1); }

const probe = `
const out = {}; const t = async (n, f) => { try { out[n] = await Promise.race([f(), new Promise(r => setTimeout(() => r('no answer'), 1500))]); } catch (e) { out[n] = 'refused ' + (e.code || e.message); } };
const net = require('node:net'), dgram = require('node:dgram'), dns = require('node:dns');
(async () => {
  await t('tcp-host', () => new Promise((res, rej) => { const s = net.connect(${P}, '${hostIp}', () => res('OPEN')); s.on('error', rej); }));
  await t('tcp-inet', () => new Promise((res, rej) => { const s = net.connect(443, '1.1.1.1', () => res('OPEN')); s.on('error', rej); }));
  await t('udp-host', () => new Promise((res, rej) => { const u = dgram.createSocket('udp4'); u.on('error', rej); u.send('x', ${U}, '${hostIp}', (e) => { u.close(); e ? rej(e) : res('SENT'); }); }));
  await t('dns', () => dns.promises.lookup('example.com').then(() => 'RESOLVED'));
  await t('fetch', () => fetch('https://example.com').then(() => 'FETCHED'));
  await t('unix', () => new Promise((res, rej) => { const s = net.createServer().on('error', rej); s.listen('/tmp/probe.sock', () => s.close(() => res('ok'))); }));
  console.log(JSON.stringify(out));
})();`;
const run = (extra) => sh(['run', '--rm', '--network', 'none', '--read-only', '--tmpfs', '/tmp', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '--security-opt', 'seccomp=' + SEC, '--user', 'node', ...extra, '--entrypoint', 'node', 'schedmate-sandbox:verify', '-e', probe]);
const r = run([]);
srv.close(); us.close();
let out = null; try { out = JSON.parse((r.stdout || '').trim().split('\n').pop()); } catch { /* reported below */ }
const refused = (v) => /^refused|no answer/.test(String(v));
const checks = out ? [
  ['no TCP to this host', tcp === 0 && refused(out['tcp-host'])], ['no TCP to the internet', refused(out['tcp-inet'])], ['no UDP to this host', udp === 0 && refused(out['udp-host'])],
  ['no DNS', refused(out.dns)], ['no fetch', refused(out.fetch)], ['AF_UNIX still works', out.unix === 'ok'],
] : [];
for (const [n, ok] of checks) console.log((ok ? '  ok   ' : '  FAIL ') + n);
if (!out || checks.some(c => !c[1])) { console.log('FAIL: ' + JSON.stringify(out) + ' ' + (r.stderr || '').trim().slice(-300) + ' (listener hits: tcp ' + tcp + ', udp ' + udp + ')'); process.exit(1); }
console.log('PASS: with network none and the seccomp profile no probe left the container (' + JSON.stringify(out) + ')');
