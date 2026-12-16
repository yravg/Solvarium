// RSF-W3 (RSF-17..RSF-23): side-by-side static serving, precompression, CSP, ETag/304, traversal,
// SPA fallback, local planner, and --healthcheck parity between Rust `solvarium-server --dist` and Node `deploy/serve.mjs`.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { brotliCompressSync, gzipSync, gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(APP, '..');
const RUST_BIN = path.join(REPO, 'engine-rs', 'target', 'release', 'solvarium-server' + (process.platform === 'win32' ? '.exe' : ''));
if (!existsSync(RUST_BIN)) {
  console.error('FAIL  missing Rust binary: ' + RUST_BIN);
  process.exit(1);
}

const serveMod = await import(pathToFileURL(path.join(REPO, 'deploy', 'serve.mjs')).href);

let passed = 0, failed = 0;
function ok(cond, msg, detail = '') {
  if (cond) { passed++; console.log('  PASS  ' + msg); }
  else { failed++; console.error('  FAIL  ' + msg + (detail ? ' :: ' + detail : '')); }
}

const freePort = () => new Promise(r => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => r(p));
  });
});

const tmp = mkdtempSync(path.join(tmpdir(), 'rsf-w3-'));
const dist = path.join(tmp, 'dist');
const dataNode = path.join(tmp, 'data-node');
const dataRust = path.join(tmp, 'data-rust');
for (const d of [dist, path.join(dist, 'assets'), path.join(dist, 'gridcraft'), path.join(dist, 'ocr'), dataNode, dataRust]) {
  mkdirSync(d, { recursive: true });
}

const indexHtml = '<!doctype html><title>Solvarium W3</title><div id="root">' + 'x'.repeat(512) + '</div>';
const assetJs = 'export const x = "' + 'hello-solvarium-'.repeat(40) + '";\n';
const onTheFlyJs = 'export const y = "' + 'uncompressed-only-'.repeat(40) + '";\n';
const wasmBytes = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

writeFileSync(path.join(dist, 'index.html'), indexHtml);
writeFileSync(path.join(dist, 'x-frame.html'), '<!doctype html><script>1</script>');
writeFileSync(path.join(dist, 'gridcraft', 'index.html'), '<!doctype html><title>gc</title>');
writeFileSync(path.join(dist, 'ocr', 'worker.min.js'), 'self.onmessage=()=>{};');
writeFileSync(path.join(dist, 'assets', 'app-abc123.js'), assetJs);
writeFileSync(path.join(dist, 'assets', 'app-abc123.js.br'), brotliCompressSync(Buffer.from(assetJs)));
writeFileSync(path.join(dist, 'assets', 'app-abc123.js.gz'), gzipSync(Buffer.from(assetJs)));
writeFileSync(path.join(dist, 'assets', 'raw-xyz789.js'), onTheFlyJs);
writeFileSync(path.join(dist, 'assets', 'skillSandbox.worker-abc123.js'), 'self.onmessage=()=>{};');
writeFileSync(path.join(dist, 'assets', 'ifc.worker-def456.js'), 'self.onmessage=()=>{};');
writeFileSync(path.join(dist, 'assets', 'engine-001.wasm'), wasmBytes);

const nodeSrv = await serveMod.createApp({ appDir: APP, dist, dataDir: dataNode, libraryDir: '' });
await new Promise(r => nodeSrv.listen(0, '127.0.0.1', r));
const nodeBase = `http://127.0.0.1:${nodeSrv.address().port}`;

const rustPort = await freePort();
const rustBase = `http://127.0.0.1:${rustPort}`;
const rustProc = spawn(RUST_BIN, ['--dist', dist], {
  env: { ...process.env, HOST: '127.0.0.1', PORT: String(rustPort), SCHEDMATE_DATA_DIR: dataRust, SCHEDMATE_COMMIT: 'abcdef1234567' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let rustLog = '';
rustProc.stdout.on('data', d => { rustLog += d; });
rustProc.stderr.on('data', d => { rustLog += d; });

try {
  let up = false;
  for (let i = 0; i < 80 && !up; i++) {
    try { up = (await fetch(rustBase + '/healthz')).ok; } catch { await new Promise(r => setTimeout(r, 100)); }
  }
  ok(up, 'Rust solvarium-server --dist started and answered /healthz', rustLog);

  const [nh, rh] = await Promise.all([fetch(nodeBase + '/healthz'), fetch(rustBase + '/healthz')]);
  const [nhj, rhj] = await Promise.all([nh.json(), rh.json()]);
  ok(nh.status === 200 && rh.status === 200 && rhj.ok === true && rhj.commit === 'abcdef1', '/healthz status and JSON shape match', JSON.stringify(rhj));

  for (const p of ['/', '/x-frame.html', '/gridcraft/index.html', '/assets/skillSandbox.worker-abc123.js', '/assets/ifc.worker-def456.js', '/ocr/worker.min.js', '/assets/app-abc123.js', '/assets/engine-001.wasm', '/spa/route/without/ext', '/missing/file.js']) {
    const [nr, rr] = await Promise.all([
      fetch(nodeBase + p, { headers: { 'accept-encoding': 'identity' } }),
      fetch(rustBase + p, { headers: { 'accept-encoding': 'identity' } }),
    ]);
    ok(nr.status === rr.status, `status parity for ${p} (${rr.status})`, `node=${nr.status} rust=${rr.status}`);
    ok(nr.headers.get('content-type') === rr.headers.get('content-type'), `content-type parity for ${p}`, `node=${nr.headers.get('content-type')} rust=${rr.headers.get('content-type')}`);
    ok(nr.headers.get('content-security-policy') === rr.headers.get('content-security-policy'), `exact CSP parity for ${p}`, `node=${nr.headers.get('content-security-policy')} rust=${rr.headers.get('content-security-policy')}`);
    ok(nr.headers.get('cache-control') === rr.headers.get('cache-control'), `cache-control parity for ${p}`, `node=${nr.headers.get('cache-control')} rust=${rr.headers.get('cache-control')}`);
    ok(rr.headers.get('x-content-type-options') === 'nosniff' && rr.headers.get('x-frame-options') === 'SAMEORIGIN', `security headers present for ${p}`);
  }

  // Precompressed .br and .gz + on-the-fly gzip + 304 ETag
  const brRes = await fetch(rustBase + '/assets/app-abc123.js', { headers: { 'accept-encoding': 'br, gzip' } });
  ok(brRes.status === 200 && brRes.headers.get('content-encoding') === 'br' && brRes.headers.get('vary') === 'Accept-Encoding', 'serves precompressed .br with Vary: Accept-Encoding');
  const etag = brRes.headers.get('etag');
  ok(typeof etag === 'string' && etag.startsWith('W/"') && etag.endsWith('-br"'), 'weak ETag includes encoding suffix', String(etag));
  const res304 = await fetch(rustBase + '/assets/app-abc123.js', { headers: { 'accept-encoding': 'br, gzip', 'if-none-match': etag } });
  ok(res304.status === 304, 'If-None-Match returns 304 Not Modified', String(res304.status));

  const gzPre = await fetch(rustBase + '/assets/app-abc123.js', { headers: { 'accept-encoding': 'gzip' } });
  ok(gzPre.status === 200 && gzPre.headers.get('content-encoding') === 'gzip', 'serves precompressed .gz when br not accepted');

  const gzLive = await fetch(rustBase + '/assets/raw-xyz789.js', { headers: { 'accept-encoding': 'gzip' } });
  ok(gzLive.status === 200 && gzLive.headers.get('content-encoding') === 'gzip' && (await gzLive.text()) === onTheFlyJs, 'on-the-fly gzip fallback decompresses identically');

  // Traversal & NUL refusal (raw TCP so fetch() does not normalize /%2e%2e before sending)
  const rawStatus = (rawPath) => new Promise((resolve, reject) => {
    const s = net.connect(rustPort, '127.0.0.1', () => s.write(`GET ${rawPath} HTTP/1.1\r\nHost: 127.0.0.1:${rustPort}\r\nConnection: close\r\n\r\n`));
    let b = ''; s.on('data', d => { b += d; }); s.on('end', () => resolve(Number((/^HTTP\/1\.1 (\d+)/.exec(b) || [])[1] || 0))); s.on('error', reject);
  });
  const trav = await rawStatus('/%2e%2e/secret');
  const nul = await rawStatus('/a%00b.html');
  ok(trav === 400 && nul === 400, 'path traversal and NUL bytes refused with 400', `trav=${trav} nul=${nul}`);

  // Local planner routes
  const loc = await fetch(rustBase + '/api/agents/cli');
  ok(loc.status === 501, 'LOCAL_ONLY /api/agents/cli returns 501', String(loc.status));

  const putSt = await fetch(rustBase + '/api/storage-targets', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ target: { id: 't1', name: 'Primary', kind: 'local' } }),
  });
  ok(putSt.status === 200 && (await putSt.json()).targets.length === 1, 'PUT /api/storage-targets persists target');

  const putWv = await fetch(rustBase + '/api/web-viewer/demo', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Demo Site', round: 1, returns: [] }),
  });
  ok(putWv.status === 200, 'PUT /api/web-viewer/demo saves site');
  const viewPage = await fetch(rustBase + '/view/demo');
  ok(viewPage.status === 200 && (await viewPage.text()).includes('Demo Site'), 'GET /view/demo renders saved site');

  // Built-in --healthcheck flag
  const hc = spawnSync(RUST_BIN, ['--healthcheck'], { env: { ...process.env, PORT: String(rustPort) } });
  ok(hc.status === 0, 'solvarium-server --healthcheck exits 0 against live server', String(hc.status));
} finally {
  rustProc.kill();
  nodeSrv.closeAllConnections();
  nodeSrv.close();
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\ntest-rsf-w3-static: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
