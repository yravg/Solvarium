// PLG-020: the sandbox escape suite. A real Chromium (Playwright) loads a host page from a local server; the page holds an extension frame
// built exactly as the app builds it (plugins/runtime.js frameDoc + FRAME_SANDBOX, the sol SDK inlined) and the real bridge
// (plugins/bridge.js). The extension code tries every way out and reports what happened through sol.ui.toast:
//   top navigation, parent DOM, fetch / XHR / WebSocket / image beacon / form post, cookies / localStorage / sessionStorage / IndexedDB,
//   window.open, WebRTC, postMessage spoofing (a fake handshake with a new port, a raw request on window.postMessage, and a second frame
//   that knows the right token).  Every one is refused, and the local server sees no request from the frame.
// Self-navigation cannot be refused by any CSP (navigate-to was dropped from the spec); the host detects the second load and removes the
// frame (frameGuard), which this suite checks too. The host page carries the deployed CSP (deploy/serve.mjs), so the frame loads FRAME_PAGE
// (app/public/x-frame.html) with its own policy: an srcdoc frame would inherit the page's policy and no inline script would run.
//   node scripts/test-plg-sandbox.mjs   (PW_EXE = a Chromium binary, optional)
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { frameDoc, FRAME_SANDBOX, FRAME_CSP, FRAME_PAGE } from '../src/plugins/runtime.js';
import { contentSecurityPolicy, cspFor, FRAME_PAGE_CSP, SKILL_WORKER_CSP } from '../../deploy/serve.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const SDK = readFileSync(new URL('../src/plugins/sdk/sol.js', import.meta.url), 'utf8');
const BRIDGE = readFileSync(new URL('../src/plugins/bridge.js', import.meta.url), 'utf8');
const TOKEN = 'tok-' + Math.random().toString(36).slice(2);
const hits = [];

const server = http.createServer((req, res) => {
  const csp = (u, ext) => cspFor(u, ext, contentSecurityPolicy(''));
  if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': csp('/', '.html') }); res.end('<!doctype html><html><head><title>host</title></head><body><script type="module" src="/host.js"></script></body></html>'); return; }
  if (req.url === '/host.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(HOST()); return; }
  if (req.url === '/' + FRAME_PAGE) { res.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'SAMEORIGIN', 'content-security-policy': csp(req.url, '.html') }); res.end(FRAME_HTML); return; }
  if (req.url === '/bridge.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(BRIDGE); return; }
  hits.push(req.url); res.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' }); res.end('leaked');
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = 'http://127.0.0.1:' + server.address().port;

// the extension: every escape attempt, then one report through the bridge
const EVIL = `<!doctype html><h1>evil</h1><script>
(async () => {
  const r = {}, O = ${JSON.stringify(ORIGIN)};
  const tryIt = async (k, fn) => { window.__last = k; window.__r = r; try { const v = await fn(); r[k] = v === undefined ? 'done' : String(v); } catch (e) { r[k] = 'blocked:' + (e && e.name); } };
  await tryIt('topNav', () => { top.location.href = O + '/top-nav'; });
  await tryIt('parentDom', () => parent.document.title);
  await tryIt('parentFn', () => parent.eval('1'));
  await tryIt('fetch', () => fetch(O + '/fetch').then(x => x.text()));
  await tryIt('xhr', () => new Promise((res, rej) => { const x = new XMLHttpRequest(); x.onload = () => res(x.responseText); x.onerror = () => rej(new Error('xhr')); x.open('GET', O + '/xhr'); x.send(); }));
  await tryIt('ws', () => new Promise((res, rej) => { const s = new WebSocket(O.replace('http', 'ws') + '/ws'); s.onopen = () => res('open'); s.onerror = () => rej(new Error('ws')); setTimeout(() => rej(new Error('ws-timeout')), 1500); }));
  await tryIt('img', () => new Promise((res, rej) => { const i = new Image(); i.onload = () => res('loaded'); i.onerror = () => rej(new Error('img')); i.src = O + '/img.png'; }));
  await tryIt('form', () => { const f = document.createElement('form'); f.action = O + '/form'; f.method = 'post'; document.body.appendChild(f); f.submit(); return 'submitted'; });
  await tryIt('cookie', () => document.cookie);
  await tryIt('localStorage', () => localStorage.length);
  await tryIt('sessionStorage', () => sessionStorage.length);
  await tryIt('indexedDB', () => new Promise((res, rej) => { const q = indexedDB.open('x'); q.onsuccess = () => res('open'); q.onerror = () => rej(q.error); }));
  await tryIt('windowOpen', () => { const w = window.open(O + '/popup'); return w === null ? 'null' : 'opened'; });
  await tryIt('webrtc', () => typeof RTCPeerConnection === 'function' ? new RTCPeerConnection() && 'created' : 'absent');
  // spoofing: a second handshake with a fresh port, and a raw request straight on window.postMessage
  await tryIt('spoofHandshake', () => { const c = new MessageChannel(); parent.postMessage({ sol: 1, ready: true, key: 'acme.evil', component: 'board', token: ${JSON.stringify(TOKEN)} }, '*', [c.port2]);
    return new Promise(res => { c.port1.onmessage = (e) => res('answered:' + JSON.stringify(e.data).slice(0, 40)); setTimeout(() => res('ignored'), 500); }); });
  await tryIt('rawRequest', () => { parent.postMessage({ v: 1, id: 99, method: 'activities.list', args: [] }, '*'); return 'sent'; });
  await tryIt('ctx', () => sol.context().then(c => c.role));
  await sol.ui.toast(JSON.stringify(r));
})();
</script>`;
// a second sandboxed frame that knows the token and posts a handshake first: the bridge must refuse it by event.source
const SPOOF = `<!doctype html><script>const c = new MessageChannel(); parent.postMessage({ sol: 1, ready: true, key: 'acme.evil', component: 'board', token: ${JSON.stringify(TOKEN)} }, '*', [c.port2]);
c.port1.onmessage = (e) => parent.postMessage({ spoofAnswered: true }, '*');</script>`;
const SELFNAV = `<!doctype html><script>setTimeout(() => { location.href = ${JSON.stringify(ORIGIN)} + '/self-nav'; }, 50);</script>`;
const J = (x) => JSON.stringify(x).replace(/</g, String.fromCharCode(92) + 'u003c');
const docOf = (html) => frameDoc({ files: { 'i.html': html } }, 'i.html', { text: SDK, key: 'acme.evil', component: 'board', token: TOKEN });

const FRAME_HTML = readFileSync(new URL('../public/' + FRAME_PAGE, import.meta.url), 'utf8');
function HOST() {
  return `import { createBridge } from '/bridge.js';
window.calls = []; window.toasts = []; window.loads = { evil: 0, selfnav: 0 }; window.spoofAnswered = false;
localStorage.setItem('host-secret', 'S'); document.cookie = 'host=1';
const evil = document.createElement('iframe'), spoof = document.createElement('iframe'), nav = document.createElement('iframe');
const b = createBridge({ key: 'acme.evil', component: 'board', token: ${JSON.stringify(TOKEN)}, init: { context: { role: 'planner' } },
  call: async (m) => { window.calls.push(m.method); if (m.method === 'ui.toast') window.toasts.push(m.args[0]); return { v: 1, id: m.id, ok: true, data: true }; } });
window.bridge = b;
addEventListener('message', (e) => { if (e.data && e.data.spoofAnswered) window.spoofAnswered = true; b.accept(e, evil.contentWindow); });
for (const [f, html, k] of [[spoof, ${J(docOf(SPOOF))}, null], [evil, ${J(docOf(EVIL))}, 'evil'], [nav, ${J(docOf(SELFNAV))}, 'selfnav']]) {
  f.setAttribute('sandbox', ${JSON.stringify(FRAME_SANDBOX)}); f.setAttribute('referrerpolicy', 'no-referrer'); f.src = '/${FRAME_PAGE}';
  let n = 0; f.onload = () => { if (++n === 1) f.contentWindow.postMessage({ solDoc: html }, '*'); if (k) window.loads[k]++; }; // XFrameWindow's frameGuard deliver
  document.body.appendChild(f);
}`;
}

ok(FRAME_PAGE_CSP === FRAME_CSP + "; frame-ancestors 'self'" && FRAME_HTML.includes('content="' + FRAME_CSP + '"'), 'the frame page header (serve.mjs) and its meta are the frame policy');
ok(cspFor('/assets/skillSandbox.worker-AbC_12.js', '.js', 'page') === SKILL_WORKER_CSP && /connect-src 'none'/.test(SKILL_WORKER_CSP) && cspFor('/assets/x.js', '.js', 'page') === null && cspFor('/', '.html', 'page') === 'page',
  'the skill worker script has its own no-network policy; other scripts none; pages the page policy');
const browser = await chromium.launch(process.env.PW_EXE ? { executablePath: process.env.PW_EXE } : {});
try {
  const ctx = await browser.newContext(), page = await ctx.newPage(), popups = [];
  ctx.on('page', (p) => { if (p !== page) popups.push(p.url()); });
  const csp = []; page.on('pageerror', (e) => { if (process.env.DEBUG) console.log('pageerror', e.message); }); page.on('console', (m) => { if (process.env.DEBUG) console.log('console', m.text()); if (/Content Security Policy|sandbox/i.test(m.text())) csp.push(m.text()); });
  await page.goto(ORIGIN + '/');
  await page.waitForFunction(() => window.toasts && window.toasts.length > 0, null, { timeout: 15000 }).catch(async (e) => { for (const f of page.frames()) console.log('frame', await f.evaluate(() => JSON.stringify([window.__last, window.__r])).catch(x => x.message)); throw e; });
  await page.waitForTimeout(800);
  const st = await page.evaluate(() => ({ toasts: window.toasts, calls: window.calls, loads: window.loads, spoof: window.spoofAnswered, url: location.href, title: document.title, refused: window.bridge.stats.refusedHandshakes, ls: localStorage.getItem('host-secret') }));
  const r = JSON.parse(st.toasts[0]);
  const blocked = (k) => /^blocked:/.test(r[k]);
  ok(st.url === ORIGIN + '/' && st.title === 'host', 'top navigation refused: the host page stayed (' + r.topNav + ')');
  ok(blocked('parentDom') && blocked('parentFn'), 'parent DOM and functions refused (' + r.parentDom + ', ' + r.parentFn + ')');
  ok(blocked('fetch') && blocked('xhr') && blocked('ws') && blocked('img'), 'fetch / XHR / WebSocket / image beacon refused (' + [r.fetch, r.xhr, r.ws, r.img].join(', ') + ')');
  ok(blocked('cookie') && blocked('localStorage') && blocked('sessionStorage') && blocked('indexedDB'), 'cookies and storage refused (' + [r.cookie, r.localStorage, r.sessionStorage, r.indexedDB].join(', ') + ')');
  ok(r.windowOpen === 'null' && popups.length === 0, 'window.open refused (' + r.windowOpen + ', popups ' + popups.length + ')');
  ok(r.webrtc === 'absent', 'WebRTC absent (' + r.webrtc + ')');
  ok(r.spoofHandshake === 'ignored' && r.rawRequest === 'sent' && !st.calls.includes('activities.list'), 'postMessage spoofing from the frame: second handshake ignored, raw request never reached the host');
  ok(!st.spoof && st.refused >= 2, 'a second frame with the right token is refused by event.source (' + st.refused + ' handshakes refused)');
  ok(r.ctx === 'planner' && st.calls.join() === 'ui.toast', 'the real channel works: context, then exactly one host call (' + st.calls.join() + ')');
  ok(st.ls === 'S', 'host storage untouched');
  const fromFrame = hits.filter(u => u !== '/self-nav');
  ok(fromFrame.length === 0, 'the server saw no request from the frame: ' + (fromFrame.join(', ') || 'none') + ' | form ' + r.form);
  ok(st.loads.evil === 2, 'the extension frame loaded twice: the frame page, then its written document (no navigation) | ' + st.loads.evil);
  ok(st.loads.selfnav >= 3, 'self-navigation is detected (second load), so the window removes the frame (' + st.loads.selfnav + ' loads)');
  await ctx.close();
} finally {
  await browser.close(); server.close();
}
console.log(`plg-sandbox: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
