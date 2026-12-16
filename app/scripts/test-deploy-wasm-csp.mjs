import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(APP, '..');
const serve = await import(pathToFileURL(path.join(ROOT, 'deploy', 'serve.mjs')).href);

let passed = 0, failed = 0;
function ok(cond, msg, detail = '') {
  if (cond) { passed++; console.log('  PASS  ' + msg); }
  else { failed++; console.error('  FAIL  ' + msg + (detail ? ' :: ' + detail : '')); }
}

function scriptSrcTokens(csp) {
  const dir = String(csp || '').split(';').map(s => s.trim()).find(s => s.startsWith('script-src ')) || '';
  return dir.split(/\s+/).slice(1);
}

const pageCsp = serve.contentSecurityPolicy('');
const tokens = scriptSrcTokens(pageCsp);
ok(tokens.includes("'self'"), "contentSecurityPolicy script-src includes 'self'", pageCsp);
ok(tokens.includes("'wasm-unsafe-eval'"), "contentSecurityPolicy script-src includes 'wasm-unsafe-eval'", pageCsp);
ok(!tokens.includes("'unsafe-eval'"), "contentSecurityPolicy script-src excludes 'unsafe-eval'", pageCsp);
ok(!tokens.includes("'unsafe-inline'"), "contentSecurityPolicy script-src excludes 'unsafe-inline'", pageCsp);
ok(!scriptSrcTokens(serve.FRAME_PAGE_CSP).includes("'wasm-unsafe-eval'"), "FRAME_PAGE_CSP still excludes 'wasm-unsafe-eval'");

const tmp = mkdtempSync(path.join(process.env.TMPDIR || tmpdir(), 'wasm-csp-'));
const dist = path.join(tmp, 'dist');
mkdirSync(dist, { recursive: true });
writeFileSync(path.join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
const srv = await serve.createApp({ appDir: APP, dist, dataDir: path.join(tmp, 'data'), libraryDir: '' });
await new Promise(r => srv.listen(0, '127.0.0.1', r));
try {
  const res = await fetch(`http://127.0.0.1:${srv.address().port}/`);
  const hdr = res.headers.get('content-security-policy') || '';
  const liveTokens = scriptSrcTokens(hdr);
  ok(res.status === 200, 'serve.mjs returns HTTP 200 for /', String(res.status));
  ok(liveTokens.includes("'wasm-unsafe-eval'"), "live HTTP CSP header script-src includes 'wasm-unsafe-eval'", hdr);
  ok(!liveTokens.includes("'unsafe-eval'"), "live HTTP CSP header script-src excludes 'unsafe-eval'", hdr);
} finally {
  srv.closeAllConnections();
  srv.close();
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`\ndeploy-wasm-csp: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
