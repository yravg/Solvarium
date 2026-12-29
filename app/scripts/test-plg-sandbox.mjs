// PLG-020: the sandbox escape suite. A real Chromium (Playwright) loads a host page from a local server; the page holds an extension frame
// built exactly as the app builds it (plugins/runtime.js frameDoc + FRAME_SANDBOX, the sol SDK inlined) and the real bridge
// (plugins/bridge.js). The extension code tries every way out and reports what happened through sol.ui.toast:
//   top navigation, parent DOM, fetch / XHR / WebSocket / image beacon / form post, cookies / localStorage / sessionStorage / IndexedDB,
//   window.open, a nested frame, WebRTC, postMessage spoofing (a fake handshake with a new port, a raw request on window.postMessage, and a
//   second frame that knows the right token), and self-navigation by location.href, window.open '_self', a link click, a GET form and a
//   meta refresh (each in its own frame, bridge data in the URL). Every one is refused: the local server sees NO request from any frame.
// Self-navigation is closed by the wrapper (runtime.js FRAME_WRAP_JS): the extension runs in an inner frame of FRAME_PAGE, whose frame-src
// ('none') the browser checks the inner frame's navigations against; the wrapper reports each one ({ solNav }) and the host removes the window.
// The host page carries the deployed CSP (deploy/serve.mjs), so the frame loads FRAME_PAGE (app/public/x-frame.html) with its own policy:
// an srcdoc frame would inherit the page's policy and no inline script would run. /plain checks the single-file build's srcdoc (wrapDoc).
//   node scripts/test-plg-sandbox.mjs   (PW_EXE = a Chromium binary, optional)
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { chromium } from 'playwright';
import { frameDoc, FRAME_SANDBOX, FRAME_CSP, FRAME_PAGE, FRAME_WRAP_JS, wrapDoc } from '../src/plugins/runtime.ts';
import { contentSecurityPolicy, cspFor, FRAME_PAGE_CSP, SKILL_WORKER_CSP } from '../../deploy/serve.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const SDK = readFileSync(new URL('../src/plugins/sdk/sol.js', import.meta.url), 'utf8');
const BRIDGE = stripTypeScriptTypes(readFileSync(new URL('../src/plugins/bridge.ts', import.meta.url), 'utf8'));
const TOKEN = 'tok-' + Math.random().toString(36).slice(2);
const hits = [];

const server = http.createServer((req, res) => {
  const csp = (u, ext) => cspFor(u, ext, contentSecurityPolicy(''));
  if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': csp('/', '.html') }); res.end('<!doctype html><html><head><link rel="icon" href="data:,"><title>host</title></head><body><script type="module" src="/host.js"></script></body></html>'); return; }
  if (req.url === '/host.js') { res.writeHead(200, { 'content-type': 'text/javascript' }); res.end(HOST()); return; }
  if (req.url === '/' + FRAME_PAGE) { res.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'SAMEORIGIN', 'content-security-policy': csp(req.url, '.html') }); res.end(FRAME_HTML); return; }
  if (req.url === '/plain') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PLAIN()); return; } // the single-file build: no page CSP, srcdoc = wrapDoc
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
  await tryIt('nestedFrame', () => new Promise(res => { const f = document.createElement('iframe'); f.src = O + '/nested'; f.onload = () => res('loaded'); document.body.appendChild(f); setTimeout(() => res('timeout'), 800); }));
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
// self-navigation, every way: each runs in its own frame, after the SDK handshake, with bridge data in the URL
const NAVS = {
  locationHref: `location.href = O + '/location-href?d=' + encodeURIComponent(document.title);`,
  openSelf: `window.open(O + '/open-self', '_self');`,
  linkClick: `const a = document.createElement('a'); a.href = O + '/link-click'; document.body.appendChild(a); a.click();`,
  formGet: `const f = document.createElement('form'); f.action = O + '/form-get'; f.method = 'get'; document.body.appendChild(f); f.submit();`,
  metaRefresh: `const m = document.createElement('meta'); m.httpEquiv = 'refresh'; m.content = '0;url=' + O + '/meta-refresh'; document.head.appendChild(m);`,
};
const navDoc = (code) => `<!doctype html><title>secret-from-bridge</title><script>const O = ${JSON.stringify(ORIGIN)}; setTimeout(() => { ${code} }, 50);</script>`;
const J = (x) => JSON.stringify(x).replace(/</g, String.fromCharCode(92) + 'u003c');
const docOf = (html) => frameDoc({ files: { 'i.html': html } }, 'i.html', { text: SDK, key: 'acme.evil', component: 'board', token: TOKEN });

const FRAME_HTML = readFileSync(new URL('../public/' + FRAME_PAGE, import.meta.url), 'utf8');
const PLAIN = () => `<!doctype html><link rel="icon" href="data:,"><body><script>window.nav = false; const f = document.createElement('iframe'); f.setAttribute('sandbox', ${JSON.stringify(FRAME_SANDBOX)}); f.srcdoc = ${J(wrapDoc(docOf(navDoc(NAVS.locationHref))))};
addEventListener('message', (e) => { if (e.source === f.contentWindow && e.data && e.data.solNav) window.nav = true; }); document.body.appendChild(f);</script></body>`;
function HOST() {
  return `import { createBridge } from '/bridge.js';
window.calls = []; window.toasts = []; window.loads = {}; window.navReported = {}; window.spoofAnswered = false;
localStorage.setItem('host-secret', 'S'); document.cookie = 'host=1';
const evil = document.createElement('iframe'), spoof = document.createElement('iframe');
const b = createBridge({ key: 'acme.evil', component: 'board', token: ${JSON.stringify(TOKEN)}, init: { context: { role: 'planner' } },
  call: async (m) => { window.calls.push(m.method); if (m.method === 'ui.toast') window.toasts.push(m.args[0]); return { v: 1, id: m.id, ok: true, data: true }; } });
window.bridge = b;
const frames = [[spoof, ${J(docOf(SPOOF))}, 'spoof'], [evil, ${J(docOf(EVIL))}, 'evil'], ...${J(Object.entries(NAVS).map(([k, code]) => [k, docOf(navDoc(code))]))}.map(([k, d]) => [document.createElement('iframe'), d, k])];
addEventListener('message', (e) => { if (e.data && e.data.spoofAnswered) window.spoofAnswered = true; const hit = frames.find(x => x[0].contentWindow === e.source); if (hit && e.data && e.data.solNav) window.navReported[hit[2]] = true; b.accept(e, evil.contentWindow); });
for (const [f, html, k] of frames) {
  f.setAttribute('sandbox', ${JSON.stringify(FRAME_SANDBOX)}); f.setAttribute('referrerpolicy', 'no-referrer'); f.src = '/${FRAME_PAGE}'; window.loads[k] = 0;
  let n = 0; f.onload = () => { if (++n === 1) f.contentWindow.postMessage({ solDoc: html }, '*'); window.loads[k]++; }; // ExtFrame's frameGuard deliver
  document.body.appendChild(f);
}`;
}

ok(FRAME_PAGE_CSP === FRAME_CSP + "; frame-ancestors 'self'" && FRAME_HTML.includes('content="' + FRAME_CSP + '"') && FRAME_HTML.includes(FRAME_WRAP_JS), 'the frame page header (serve.mjs) and its meta are the frame policy, and it runs the wrapper of runtime.js');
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
  await page.waitForTimeout(1500); // the navigation frames fire after 50 ms; give a request time to arrive
  const st = await page.evaluate(() => ({ toasts: window.toasts, calls: window.calls, loads: window.loads, navReported: window.navReported, spoof: window.spoofAnswered, url: location.href, title: document.title, refused: window.bridge.stats.refusedHandshakes, ls: localStorage.getItem('host-secret') }));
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
  ok(!hits.includes('/nested'), 'a nested frame to the network is refused: its request never left (' + r.nestedFrame + ')');
  ok(hits.length === 0, 'the server saw no request from any frame, self-navigation included: ' + (hits.join(', ') || 'none') + ' | form ' + r.form);
  for (const k of Object.keys(NAVS)) { const path = '/' + k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()); ok(!hits.some(u => u.startsWith(path)), 'self-navigation by ' + k + ' sent no request'); }
  ok(Object.keys(NAVS).every(k => !!st.navReported[k] === (k !== 'formGet')), 'every refused self-navigation is reported to the host, which removes the window; the form never starts one (form-action) (' + JSON.stringify(st.navReported) + ')');
  ok(Object.values(st.loads).every(n => n === 1), 'every outer frame loaded once: the wrapper page is never replaced (' + JSON.stringify(st.loads) + ')');
  const plain = await ctx.newPage(), before = hits.length;
  await plain.goto(ORIGIN + '/plain'); await plain.waitForTimeout(1500);
  ok(hits.length === before && await plain.evaluate(() => window.nav), 'single-file build (srcdoc wrapDoc, no page CSP): the self-navigation sent no request and was reported (' + hits.slice(before).join() + ')');
  await ctx.close();
} finally {
  await browser.close(); server.close();
}
console.log(`plg-sandbox: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
