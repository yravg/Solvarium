// PLG-020: the extension bridge in node with MessageChannel ports and a fake clock. The handshake takes only this frame's message (source,
// opaque origin, channel token, key, window, one port); requests { v, id, method, args } reach the guard + host and answer on the port;
// events are coalesced to 20 a second; a closed port rejects every pending call; crash containment (silent 10 s, 50 errors a minute);
// the SDK (plugins/sdk/sol.js) stays under 6 KB and boots in a frame-like global.   node scripts/test-plg-bridge.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as E from '../src/engine/engine.js';
import { createHost } from '../src/plugins/host.js';
import { guardHost } from '../src/plugins/guard.js';
import { createBridge, withDownloadConsent, channelToken, FLUSH_MS } from '../src/plugins/bridge.js';
import { makeSol, SolError } from '../src/plugins/sdk/sol.js';
import { frameDoc } from '../src/plugins/runtime.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, key: i => Object.keys(m)[i] ?? null, get length() { return Object.keys(m).length; } }; };
globalThis.localStorage = memStore();
const tick = (ms = 5) => new Promise(r => setTimeout(r, ms));
const SDK_TEXT = readFileSync(new URL('../src/plugins/sdk/sol.js', import.meta.url), 'utf8');

const stubApp = () => {
  const P = E.buildConstruction();
  P.ext = { F49: { fields: [{ code: 'TRADE', name: 'Trade', type: 'text' }], values: {} } };
  return { E, project: P, baseline: E.solveCPM(P), commits: [], state: { startDate: '2024-07-15', tab: 'gantt', role: 'planner', selection: null },
    setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); }, toastUndo() {},
    wsCommit(p, label) { this.project = p; this.baseline = E.solveCPM(p); this.commits.push(label); return { ok: true }; },
    wsSetExt(id, data, label) { this.project = { ...this.project, ext: { ...(this.project.ext || {}), [id]: data } }; this.commits.push(label); return { ok: true }; } };
};
const REC = { key: 'acme.board', version: '1.0.0', manifest: { key: 'acme.board', name: 'Board', version: '1.0.0', scopes: ['schedule:read', 'schedule:write', 'storage:device', 'files:export'] } };

// a fake clock + timers the bridge is given
const clock = () => {
  let t = 0, seq = 0; const timers = new Map();
  const add = (fn, ms, every) => { const id = ++seq; timers.set(id, { fn, at: t + ms, every }); return id; };
  return { now: () => t, setTimeout: (fn, ms) => add(fn, ms, 0), clearTimeout: (id) => timers.delete(id), setInterval: (fn, ms) => add(fn, ms, ms), clearInterval: (id) => timers.delete(id),
    advance(ms) { const end = t + ms; for (;;) { const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0]; if (!next || next[1].at > end) break; t = next[1].at; const [id, x] = next; if (x.every) x.at += x.every; else timers.delete(id); x.fn(); } t = end; } };
};

// ---------- SDK size and shape ----------
ok(Buffer.byteLength(SDK_TEXT) < 6 * 1024, 'sol.js is under 6 KB (' + Buffer.byteLength(SDK_TEXT) + ' bytes)');
ok(!/^\s*import\s/m.test(SDK_TEXT), 'sol.js has no imports (it is inlined into the frame)');

// ---------- a connected pair: frame SDK <-> bridge <-> guard <-> host ----------
const connect = (o = {}) => {
  const app = o.app || stubApp(), token = channelToken(), frameWin = { name: 'frame' };
  const host = createHost(app, REC, o.hostOpts || {}), guard = guardHost(host, REC, { app, audit: () => {} });
  const crashes = [];
  const b = createBridge({ call: o.call || guard.call, key: REC.key, component: 'board', token, init: { context: { role: 'planner' }, theme: { accent: '#0f766e' } }, onCrash: (r) => crashes.push(r), ...(o.timers || {}) });
  const ch = new MessageChannel(), sol = makeSol((m) => ch.port1.postMessage(m), { timeoutMs: o.timeoutMs });
  ch.port1.onmessage = (e) => { const m = e.data; if (m && m.closed) sol._close(); else sol._receive(m); };
  const hello = { source: frameWin, origin: 'null', data: { sol: 1, ready: true, key: REC.key, component: 'board', token }, ports: [ch.port2] };
  return { app, b, sol, ch, hello, frameWin, token, crashes };
};

// ---------- handshake: only this frame ----------
{
  const c = connect();
  const base = c.hello;
  ok(!c.b.accept({ ...base, source: { name: 'other' } }, c.frameWin), 'refused: a message from another window');
  ok(!c.b.accept({ ...base, origin: 'http://localhost:33033' }, c.frameWin), 'refused: a non-opaque origin (the page itself or a same-origin frame)');
  ok(!c.b.accept({ ...base, data: { ...base.data, token: 'guess' } }, c.frameWin), 'refused: a wrong channel token');
  ok(!c.b.accept({ ...base, data: { ...base.data, key: 'evil.ext' } }, c.frameWin), 'refused: another extension key');
  ok(!c.b.accept({ ...base, data: { ...base.data, component: 'other' } }, c.frameWin), 'refused: another window id');
  ok(!c.b.accept({ ...base, ports: [] }, c.frameWin), 'refused: no port');
  ok(!c.b.accept({ ...base, data: { v: 1, id: 1, method: 'activities.list' } }, c.frameWin) && c.b.stats.refusedHandshakes === 6, 'a raw request on window.postMessage is not a handshake');
  ok(c.b.accept(base, c.frameWin) && c.b.connected(), 'accepted: the right frame');
  ok(!c.b.accept(base, c.frameWin), 'refused: a second handshake');
  const ctx = await c.sol.context();
  ok(ctx.role === 'planner' && c.sol.theme.accent === '#0f766e', 'init payload: context and theme');

  // ---------- requests ----------
  const acts = await c.sol.activities.list({ wbs: c.app.project.activities[0].wbs });
  ok(Array.isArray(acts) && acts.length > 0 && acts.every(a => a.wbs === c.app.project.activities[0].wbs), 'sol.activities.list answers through the port');
  const one = await c.sol.activities.get('A4');
  ok(one.id === 'A4', 'sol.activities.get');
  let err = null; try { await c.sol.activities.get('NOPE'); } catch (e) { err = e; }
  ok(err instanceof SolError && err.code === 'NOT_FOUND', 'a host refusal arrives as SolError with its code');
  err = null; try { await c.sol.changes.propose({ label: 'x', edits: [] }); } catch (e) { err = e; }
  ok(err && err.code === 'SCOPE_DENIED', 'the guard runs on bridge calls (no schedule:propose) -> ' + (err && err.code));
  const r = await c.sol.changes.transaction('Tag', async (tx) => { tx.fields.set('A4', 'TRADE', 'Concrete'); tx.activities.update('A5', { dur: 6 }); });
  ok(r.ok && c.app.commits.length === 1 && c.app.project.ext.F49.values.A4.TRADE === 'Concrete', 'transaction: recorded ops = one commit');
  err = null; try { await c.sol.changes.transaction('Boom', async (tx) => { tx.activities.update('A5', { dur: 9 }); throw new Error('stop'); }); } catch (e) { err = e; }
  ok(err && err.message === 'stop' && c.app.commits.length === 1, 'transaction: a throw in the callback sends nothing');
  const col = c.sol.storage.collection('notes'), ins = await col.insert({ text: 'hi' }), back = await col.find({ text: 'hi' });
  ok(ins.id && back.length === 1 && back[0].id === ins.id, 'storage.collection handle over the port');
  ok(typeof c.sol.then === 'undefined' && typeof c.sol.activities.then === 'undefined', 'sol is not a thenable (await sol stays sol)');
  err = null; try { await c.sol.activities.list(() => 1); } catch (e) { err = e; }
  ok(err && err.code === 'VALIDATION', 'a function argument cannot be sent -> VALIDATION');

  // ---------- events, coalesced (real time: FLUSH_MS) ----------
  const got = []; const off = c.sol.on('selection.changed', (d) => got.push(d));
  for (let i = 0; i < 100; i++) c.b.emit('selection.changed', ['A' + i]);
  await tick(FLUSH_MS * 3);
  ok(got.length >= 1 && got.length <= 2 && got[got.length - 1][0] === 'A99', '100 events in a burst arrive coalesced, the latest wins (' + got.length + ')');
  off(); c.b.emit('selection.changed', ['B']); await tick(FLUSH_MS * 2);
  ok(got.length <= 2, 'off() unsubscribes');

  // ---------- close: pending calls reject ----------
  const slow = connect({ call: () => new Promise(() => {}) });
  slow.b.accept(slow.hello, slow.frameWin);
  const p = slow.sol.activities.list().then(() => 'resolved', (e) => e.code);
  await tick(); ok(slow.sol._pending() === 1, 'a call is pending');
  slow.b.close(); await tick(20);
  ok(await p === 'INTERNAL' && slow.sol._pending() === 0, 'the port closed rejects every pending call');
  let late = null; try { await slow.sol.activities.list(); } catch (e) { late = e.code; }
  ok(late === 'INTERNAL', 'a call after close is refused at once');
  // ---------- SDK timeout ----------
  const hung = connect({ call: () => new Promise(() => {}), timeoutMs: 30 });
  hung.b.accept(hung.hello, hung.frameWin);
  let to = null; try { await hung.sol.activities.list(); } catch (e) { to = e.code; }
  ok(to === 'TIMEOUT', 'an unanswered call times out with TIMEOUT');
  for (const x of [c, slow, hung]) { x.b.close(); x.ch.port1.close(); }
}

// ---------- coalescing with a fake clock: at most 20 flushes a second ----------
{
  const k = clock(), sent = [];
  const b = createBridge({ call: async () => ({}), key: 'k.k', component: 'w', token: 't', ...k });
  const port = { postMessage: (m) => sent.push(m), close() {} };
  ok(b.accept({ source: 1, origin: 'null', data: { sol: 1, ready: true, key: 'k.k', component: 'w', token: 't' }, ports: [port] }, 1), 'fake port accepted');
  sent.length = 0;
  for (let ms = 0; ms < 1000; ms++) { b.emit('view.changed', { ms }); b.emit('data.changed', { kind: ms % 2 ? 'activity' : 'link', ids: ['A' + (ms % 3)] }); k.advance(1); }
  k.advance(100);
  const views = sent.filter(m => m.event === 'view.changed'), datas = sent.filter(m => m.event === 'data.changed');
  ok(views.length <= 21 && views.length >= 19, '1000 view events in 1 s -> ' + views.length + ' messages (20 a second)');
  ok(views[views.length - 1].data.ms === 999, 'the last view event is delivered');
  ok(datas.every(m => Array.isArray(m.data.ids)) && datas.some(m => m.data.ids.length === 3 && Array.isArray(m.data.kind)), 'data.changed merges ids and kinds');

  // ---------- crash containment ----------
  const crashes = [];
  const b2 = createBridge({ call: async () => ({}), key: 'k.k', component: 'w', token: 't', onCrash: (r) => crashes.push(r), ...k });
  const port2 = { onmessage: null, postMessage() {}, close() {} };
  b2.accept({ source: 1, origin: 'null', data: { sol: 1, ready: true, key: 'k.k', component: 'w', token: 't' }, ports: [port2] }, 1);
  for (let i = 0; i < 6; i++) { k.advance(2000); await port2.onmessage({ data: { v: 1, ping: 1 } }); }
  ok(crashes.length === 0, 'a frame that pings every 2 s stays alive');
  k.advance(10500);
  ok(crashes.join() === 'silent' && b2.crashed() === 'silent', 'silent for 10 s -> Extension stopped (silent)');
  k.advance(20000); ok(crashes.length === 1, 'onCrash fires once');
  const crashes3 = [];
  const b3 = createBridge({ call: async () => { throw new Error('never'); }, key: 'k.k', component: 'w', token: 't', onCrash: (r) => crashes3.push(r), ...k });
  const port3 = { onmessage: null, postMessage() {}, close() {} };
  b3.accept({ source: 1, origin: 'null', data: { sol: 1, ready: true, key: 'k.k', component: 'w', token: 't' }, ports: [port3] }, 1);
  for (let i = 0; i < 49; i++) await port3.onmessage({ data: { v: 1, crash: 'error', message: 'x' } });
  ok(crashes3.length === 0, '49 errors in a minute: still running');
  await port3.onmessage({ data: { v: 1, crash: 'error', message: 'x' } });
  ok(crashes3.join() === 'errors', '50 uncaught errors in a minute -> Extension stopped (errors)');
  let called = false; const b4 = createBridge({ call: async () => { called = true; return {}; }, key: 'k.k', component: 'w', token: 't', ...k });
  const port4 = { onmessage: null, postMessage() {}, close() {} };
  b4.accept({ source: 1, origin: 'null', data: { sol: 1, ready: true, key: 'k.k', component: 'w', token: 't' }, ports: [port4] }, 1);
  k.advance(11000); await port4.onmessage({ data: { v: 1, id: 1, method: 'activities.list', args: [] } });
  ok(!called, 'a stopped frame gets no more host calls');
}

// ---------- files.download needs the host's own consent ----------
{
  let gestureSeen = null; const gesture = { on: false };
  const call = async (m) => { gestureSeen = gesture.on; return { v: 1, id: m.id, ok: true, data: true }; };
  const no = await withDownloadConsent(call, { confirm: async () => false, gesture })({ v: 1, id: 1, method: 'files.download', args: [{ name: 'a.csv', data: 'x' }] });
  ok(!no.ok && gestureSeen === null, 'download refused when the user says no; the host is not called');
  const yes = await withDownloadConsent(call, { confirm: async (n) => n === 'a.csv', gesture })({ v: 1, id: 2, method: 'files.download', args: [{ name: 'a.csv', data: 'x' }] });
  ok(yes.ok && gestureSeen === true && gesture.on === false, 'download after Save: the gesture is on only during the call');
  const app = stubApp(), host = createHost(app, REC, { userGesture: () => gesture.on });
  const r = await host.call({ v: 1, id: 3, method: 'files.download', args: [{ name: 'a.csv', data: 'x' }] });
  ok(!r.ok && /click/.test(r.error.message), 'without the consent wrapper the host refuses the download');
}

// ---------- the frame document boots the SDK in a frame-like global ----------
{
  const rec = { files: { 'index.html': '<!doctype html><h1>Board</h1><script>sol.activities.list()</script>' } };
  const doc = frameDoc(rec, 'index.html', { text: SDK_TEXT, key: 'acme.board', component: 'board', token: 'abc</script>' });
  const first = doc.indexOf('<script>'), pkg = doc.indexOf('<h1>Board');
  ok(first > doc.indexOf('Content-Security-Policy') && first < pkg, 'frameDoc: CSP meta, then the SDK, then the package');
  ok(!doc.slice(first, pkg).includes('abc</script>') && doc.includes('abc\\u003c/script>'), 'frameDoc: the config cannot close the script tag');
  const script = doc.slice(first + 8, doc.indexOf('</script>', first));
  const posted = [], listeners = {};
  const win = { addEventListener: (t, f) => { listeners[t] = f; }, RTCPeerConnection: function () {}, parent: { postMessage: (m, origin, ports) => posted.push({ m, origin, ports }) } };
  const ctx = vm.createContext({ window: win, MessageChannel, setInterval: () => 0, setTimeout, clearTimeout, Proxy, Promise, Map, Set, Object, String, Error, JSON });
  vm.runInContext(script, ctx);
  ok(posted.length === 1 && posted[0].m.sol === 1 && posted[0].m.ready && posted[0].m.key === 'acme.board' && posted[0].m.token === 'abc</script>' && posted[0].ports.length === 1, 'the SDK posts the handshake with one port');
  ok(win.RTCPeerConnection === undefined, 'WebRTC constructors are removed before the package runs');
  ok(win.sol && typeof win.sol.on === 'function' && typeof listeners.error === 'function' && typeof listeners.unhandledrejection === 'function', 'window.sol is defined; uncaught errors are reported');
  posted[0].ports[0].close();
}

console.log(`plg-bridge: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
