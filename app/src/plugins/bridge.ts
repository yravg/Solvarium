// PLG-020: the host end of an extension window's MessageChannel (PRD 6.4). Pure apart from the timers it is given, so node tests drive it
// with fake ports and a fake clock (test:plg-bridge).
//
//   const b = createBridge({ call, key, component, token, init (object or () => object), onCrash, now, setTimeout, clearTimeout, setInterval, clearInterval })
//   window.addEventListener('message', (e) => b.accept(e, frame.contentWindow))   the handshake; true once accepted
//   b.emit('selection.changed', ids)   host -> frame events, coalesced: at most one flush per 50 ms (20 a second), latest data per event
//   b.close()                          the frame's pending calls reject, the port closes
//
// The handshake is accepted only when ALL hold: the message comes from this frame's window (event.source), its origin is the opaque 'null'
// of a sandboxed frame, it carries the channel token the host wrote into this frame's document, the extension key and the window id
// match, and it hands over exactly one port. Anything else (another frame, the page itself, a second handshake) is ignored.
// Requests on the port go to `call` (plugins/guard.js in front of plugins/host.js) and the answer goes back on the port.
// Crash containment (PRD 6.3): the frame's SDK pings every 2 s and reports uncaught errors. Silent for silentMs (10 s) or maxErrors (50)
// errors within a minute means onCrash(reason) once; the window shows "Extension stopped" with Reload and Report.
export interface BridgeOptions {
  call: (msg: Record<string, any>) => Promise<any>;
  key?: string;
  component?: string;
  token?: string;
  init?: Record<string, any> | (() => Record<string, any>);
  onCrash?: (reason: 'silent' | 'errors') => void;
  now?: () => number;
  setTimeout?: (fn: () => void, ms: number) => any;
  clearTimeout?: (handle: any) => void;
  setInterval?: (fn: () => void, ms: number) => any;
  clearInterval?: (handle: any) => void;
  silentMs?: number;
  maxErrors?: number;
}

export interface BridgeHandle {
  accept(e: MessageEvent | any, frameWindow: Window | null): boolean;
  emit(event: string, data: any): void;
  close(): void;
  connected(): boolean;
  crashed(): 'silent' | 'errors' | null;
  stats: { calls: number; events: number; refusedHandshakes: number };
}

export const FLUSH_MS = 50, SILENT_MS = 10000, MAX_ERRORS = 50;

export function createBridge(o: BridgeOptions): BridgeHandle {
  // the browser timers must be called unbound (T.si(...) with this = T is an "Illegal invocation")
  const now = o.now || (() => Date.now()), T = { st: o.setTimeout || ((f: () => void, ms: number) => setTimeout(f, ms)), ct: o.clearTimeout || ((h: any) => clearTimeout(h)), si: o.setInterval || ((f: () => void, ms: number) => setInterval(f, ms)), ci: o.clearInterval || ((h: any) => clearInterval(h)) };
  const silentMs = o.silentMs || SILENT_MS, maxErrors = o.maxErrors || MAX_ERRORS;
  let port: MessagePort | null = null, closed = false, crashed: 'silent' | 'errors' | null = null, lastSeen = now(), errors: number[] = [], flushAt = 0, flushTimer: any = null, watch: any = null;
  const queue = new Map<string, any>();
  const stats = { calls: 0, events: 0, refusedHandshakes: 0 };

  const crash = (reason: 'silent' | 'errors') => { if (crashed || closed) return; crashed = reason; stop(); if (o.onCrash) o.onCrash(reason); };
  const post = (m: any) => { if (!port || closed) return false; try { port.postMessage(m); return true; } catch { return false; } };
  const stop = () => { if (watch) T.ci(watch); watch = null; if (flushTimer) T.ct(flushTimer); flushTimer = null; if (port) { port.postMessage({ closed: true }); port.close(); } }; // a closed port drops the message, it does not throw

  async function onMessage(e: MessageEvent) {
    const m = e && e.data;
    if (crashed || closed || !m || m.v !== 1) return;
    lastSeen = now();
    if (m.ping) return;
    if (m.crash) { const t = now(); errors = errors.filter((x) => t - x < 60000); errors.push(t); if (errors.length >= maxErrors) crash('errors'); return; }
    if (typeof m.method !== 'string') return;
    stats.calls++;
    let answer: any;
    try { answer = await o.call(m); } catch (err: any) { answer = { v: 1, id: m.id, ok: false, error: { code: 'INTERNAL', message: (err && err.message) || String(err) } }; }
    if (!post(answer)) post({ v: 1, id: m.id, ok: false, error: { code: 'INTERNAL', message: 'the answer could not be sent to the extension' } });
  }

  function accept(e: any, frameWindow: Window | null): boolean {
    const d = e && e.data;
    if (!d || d.sol !== 1 || !d.ready) return false; // not an SDK handshake: not ours to judge
    const good = !port && !closed && frameWindow && e.source === frameWindow && e.origin === 'null' && d.token === o.token && d.key === o.key && d.component === o.component && e.ports && e.ports.length === 1;
    if (!good) { stats.refusedHandshakes++; return false; }
    port = e.ports[0];
    port!.onmessage = onMessage;
    if (typeof port!.start === 'function') port!.start();
    lastSeen = now();
    watch = T.si(() => { if (now() - lastSeen >= silentMs) crash('silent'); }, 1000);
    post({ v: 1, init: typeof o.init === 'function' ? o.init() : (o.init || {}) });
    return true;
  }

  const merge = (name: string, prev: any, data: any) => {
    if (name !== 'data.changed' || !prev) return data; // the latest selection / view / theme wins
    const ids = [...new Set([...(prev.ids || []), ...((data && data.ids) || [])])], kinds = [...new Set([prev.kind, data && data.kind].flat().filter(Boolean))];
    return { kind: kinds.length === 1 ? kinds[0] : kinds, ids };
  };
  const flush = () => {
    flushTimer = null; flushAt = now();
    for (const [event, data] of queue) { if (post({ v: 1, event, data })) stats.events++; }
    queue.clear();
  };
  function emit(event: string, data: any) {
    if (!port || closed || crashed) return;
    queue.set(event, merge(event, queue.get(event), data));
    if (flushTimer) return;
    const wait = FLUSH_MS - (now() - flushAt);
    if (wait <= 0) flush(); else flushTimer = T.st(flush, wait);
  }

  return {
    accept, emit,
    close() { if (closed) return; stop(); closed = true; },
    connected: () => !!port && !closed && !crashed,
    crashed: () => crashed,
    stats,
  };
}

/** files.download from a frame: the host asks first (its own dialog, so the click is a real one on the host page), then lets the call through. */
export function withDownloadConsent(call: (msg: Record<string, any>) => Promise<any>, { confirm, gesture }: { confirm: (name: string) => Promise<boolean>; gesture: { on: boolean } }) {
  return async (msg: Record<string, any>) => {
    if (!msg || msg.method !== 'files.download') return call(msg);
    const f = Array.isArray(msg.args) && msg.args[0];
    const yes = await confirm(f && typeof f.name === 'string' ? f.name : '');
    if (!yes) return { v: 1, id: msg.id, ok: false, error: { code: 'SCOPE_DENIED', message: 'the user did not save the file' } };
    gesture.on = true;
    try { return await call(msg); } finally { gesture.on = false; }
  };
}

/** A fresh channel token for one frame document (not a secret from the frame, a secret from every other frame). */
export const channelToken = (): string => {
  const b = new Uint8Array(16); globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
};
